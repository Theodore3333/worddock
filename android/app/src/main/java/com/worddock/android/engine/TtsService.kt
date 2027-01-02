package com.worddock.android.engine

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.worddock.android.data.LanguageRegistry
import com.worddock.android.data.TextNormalizer
import com.worddock.android.model.TtsSettings
import com.worddock.android.model.WordDockPresets
import com.worddock.android.model.WordDockSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.TimeUnit

sealed class TtsResult {
    data class AudioFile(val file: File, val provider: String, val voice: String, val bcp47: String = "en-US") : TtsResult()
    data class SystemSpeech(val text: String, val rate: Float, val bcp47: String = "en-US") : TtsResult()
}

class TtsService(
    private val cacheDir: File,
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .build(),
    private val edgeClient: EdgeTtsClient = EdgeTtsClient(client)
) {
    private val ttsCacheDir = File(cacheDir, "worddock-tts").apply { mkdirs() }

    suspend fun synthesize(text: String, settings: WordDockSettings, langCode: String? = null): TtsResult =
        withContext(Dispatchers.IO) {
            val normalized = TextNormalizer.normalize(text)
            if (normalized.isEmpty()) throw TtsException("没有可朗读的文字", "empty")
            if (normalized.length > WordDockPresets.MAX_TTS_LENGTH) {
                throw TtsException("选中文字过长，请缩短后再朗读", "too_long")
            }

            val spokenLang = if (!langCode.isNullOrBlank()) {
                LanguageRegistry.normalizeCode(langCode, LanguageRegistry.detectLanguage(normalized))
            } else {
                LanguageRegistry.detectLanguage(normalized)
            }
            val langInfo = LanguageRegistry.getInfo(spokenLang)
            val tts = settings.tts
            if (tts.engine == TtsSettings.TTS_SYSTEM) {
                return@withContext TtsResult.SystemSpeech(normalized, tts.rate, langInfo.bcp47)
            }

            if (tts.engine == TtsSettings.TTS_EDGE) {
                val voice = LanguageRegistry.resolveEdgeVoiceForLang(spokenLang, tts.edgeVoice)
                val key = "edge|$voice|${tts.rate}|$normalized"
                val cached = cachedFileFor(key)
                if (cached.exists() && cached.length() > 0) {
                    cached.setLastModified(System.currentTimeMillis())
                    return@withContext TtsResult.AudioFile(cached, TtsSettings.TTS_EDGE, voice, langInfo.bcp47)
                }
                val chunks = TranslatorService.chunkParagraph(normalized, 800)
                val out = ByteArrayOutputStream()
                for (chunk in chunks) {
                    out.write(edgeClient.synthesize(chunk, voice, tts.rate))
                }
                val bytes = out.toByteArray()
                if (bytes.isEmpty()) throw TtsException("免费神经语音未返回音频", "empty_audio")
                writeCacheFile(cached, bytes)
                return@withContext TtsResult.AudioFile(cached, TtsSettings.TTS_EDGE, voice, langInfo.bcp47)
            }

            if (tts.engine == TtsSettings.TTS_OPENAI) {
                val baseURL = tts.openai.baseURL.ifBlank { settings.openai.baseURL }.ifBlank { "https://api.openai.com/v1" }
                val apiKey = tts.openai.apiKey.ifBlank { settings.openai.apiKey }
                val model = tts.openai.model.ifBlank { "gpt-4o-mini-tts" }
                val voice = tts.openai.voice.ifBlank { "coral" }
                val key = "openai|$baseURL|$model|$voice|${tts.rate}|$normalized"
                val cached = cachedFileFor(key)
                if (cached.exists() && cached.length() > 0) {
                    cached.setLastModified(System.currentTimeMillis())
                    return@withContext TtsResult.AudioFile(cached, TtsSettings.TTS_OPENAI, voice, langInfo.bcp47)
                }
                val bytes = requestOpenAiTts(normalized, baseURL, apiKey, model, voice, tts.rate)
                writeCacheFile(cached, bytes)
                return@withContext TtsResult.AudioFile(cached, TtsSettings.TTS_OPENAI, voice, langInfo.bcp47)
            }

            TtsResult.SystemSpeech(normalized, tts.rate, langInfo.bcp47)
        }

    private fun requestOpenAiTts(
        text: String,
        baseURL: String,
        apiKey: String,
        model: String,
        voice: String,
        rate: Float
    ): ByteArray {
        val cleanBase = baseURL.trimEnd('/')
        val endpoint = if (cleanBase.endsWith("/audio/speech", ignoreCase = true)) {
            cleanBase
        } else {
            "$cleanBase/audio/speech"
        }
        val isLocal = endpoint.contains("127.0.0.1") || endpoint.contains("localhost")
        if (apiKey.isBlank() && !isLocal) {
            throw TtsException("请先填写 OpenAI 语音 API Key（或在上方配置 OpenAI 翻译 Key）。", "config")
        }

        val payload = JSONObject().apply {
            put("model", model)
            put("input", text)
            put("voice", voice)
            put("response_format", "mp3")
            put("speed", rate.toDouble().coerceIn(0.25, 4.0))
        }
        val reqBuilder = Request.Builder()
            .url(endpoint)
            .header("Content-Type", "application/json")
            .header("Accept", "audio/mpeg")
            .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
        if (apiKey.isNotBlank()) reqBuilder.header("Authorization", "Bearer $apiKey")

        try {
            client.newCall(reqBuilder.build()).execute().use { resp ->
                if (!resp.isSuccessful) {
                    val code = resp.code
                    val msg = when (code) {
                        401 -> "语音 API Key 无效（401）"
                        402 -> "语音账户余额不足（402）"
                        404 -> "语音接口地址或模型不存在（404）"
                        429 -> "语音服务请求过于频繁（429）"
                        else -> "OpenAI 语音合成失败（$code）"
                    }
                    throw TtsException(msg, "http_$code")
                }
                val bytes = resp.body?.bytes() ?: ByteArray(0)
                if (bytes.isEmpty()) throw TtsException("语音服务返回空音频", "empty_audio")
                return bytes
            }
        } catch (e: TtsException) {
            throw e
        } catch (e: IOException) {
            throw TtsException("无法连接 OpenAI 语音服务，请检查网络", "network")
        }
    }

    private fun cachedFileFor(key: String): File {
        val digest = MessageDigest.getInstance("SHA-256").digest(key.toByteArray(Charsets.UTF_8))
        val hex = digest.joinToString("") { "%02x".format(it) }.take(32)
        return File(ttsCacheDir, "$hex.mp3")
    }

    private fun writeCacheFile(target: File, bytes: ByteArray) {
        ttsCacheDir.mkdirs()
        val tmp = File(ttsCacheDir, "${target.name}.tmp")
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(target)) {
            target.writeBytes(bytes)
            tmp.delete()
        }
        trimCache()
    }

    private fun trimCache() {
        val files = ttsCacheDir.listFiles { f -> f.extension == "mp3" } ?: return
        if (files.size <= 40) return
        files.sortedBy { it.lastModified() }
            .take(files.size - 40)
            .forEach { it.delete() }
    }
}

class WordDockAudioPlayer(context: Context) {
    private val appContext = context.applicationContext
    private var mediaPlayer: MediaPlayer? = null
    private var systemTts: TextToSpeech? = null
    @Volatile
    private var systemTtsReady = false

    @Volatile
    var currentTag: String? = null
        private set

    private var onStateChanged: ((tag: String?, playing: Boolean) -> Unit)? = null

    init {
        systemTts = TextToSpeech(appContext) { status ->
            if (status == TextToSpeech.SUCCESS) {
                systemTts?.language = Locale.US
                systemTtsReady = true
            }
        }
    }

    fun setStateListener(listener: ((tag: String?, playing: Boolean) -> Unit)?) {
        onStateChanged = listener
    }

    fun isPlaying(tag: String): Boolean = currentTag == tag

    fun stop() {
        val prev = currentTag
        currentTag = null
        runCatching {
            mediaPlayer?.apply {
                setOnCompletionListener(null)
                setOnErrorListener(null)
                if (isPlaying) stop()
                release()
            }
        }
        mediaPlayer = null
        runCatching { systemTts?.stop() }
        if (prev != null) onStateChanged?.invoke(null, false)
    }

    fun playAudioFile(tag: String, file: File, onError: (String) -> Unit = {}) {
        stop()
        currentTag = tag
        onStateChanged?.invoke(tag, true)
        try {
            val mp = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                setDataSource(file.absolutePath)
                setOnCompletionListener {
                    if (currentTag == tag) {
                        currentTag = null
                        onStateChanged?.invoke(null, false)
                    }
                    release()
                    if (mediaPlayer === this) mediaPlayer = null
                }
                setOnErrorListener { _, _, _ ->
                    if (currentTag == tag) {
                        currentTag = null
                        onStateChanged?.invoke(null, false)
                    }
                    release()
                    if (mediaPlayer === this) mediaPlayer = null
                    onError("音频播放失败")
                    true
                }
                prepare()
                start()
            }
            mediaPlayer = mp
        } catch (e: Exception) {
            stop()
            onError("音频播放失败")
        }
    }

    fun playSystemSpeech(
        tag: String,
        text: String,
        rate: Float,
        bcp47: String = "en-US",
        onError: (String) -> Unit = {}
    ) {
        stop()
        val tts = systemTts
        if (tts == null || !systemTtsReady) {
            onError("系统离线语音尚未就绪")
            return
        }
        currentTag = tag
        onStateChanged?.invoke(tag, true)
        runCatching { tts.language = Locale.forLanguageTag(bcp47) }
        tts.setSpeechRate(rate.coerceIn(0.6f, 1.6f))
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}
            override fun onDone(utteranceId: String?) {
                if (currentTag == tag) {
                    currentTag = null
                    onStateChanged?.invoke(null, false)
                }
            }

            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                if (currentTag == tag) {
                    currentTag = null
                    onStateChanged?.invoke(null, false)
                }
            }
        })
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, tag)
    }
}
