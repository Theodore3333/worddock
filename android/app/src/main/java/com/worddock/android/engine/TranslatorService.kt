package com.worddock.android.engine

import com.google.gson.JsonParser
import com.worddock.android.data.LanguageRegistry
import com.worddock.android.data.TextNormalizer
import com.worddock.android.model.WordDockPresets
import com.worddock.android.model.WordDockSettings
import com.worddock.android.model.WordEntry
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.SocketTimeoutException
import java.util.concurrent.TimeUnit

class TranslationException(message: String, val code: String = "translation") : Exception(message)

class TranslatorService(
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .build()
) {
    companion object {
        const val MYMEMORY_ENDPOINT = "https://api.mymemory.translated.net/get"
        const val FREE_CHUNK_CHARS = 420
        val SYSTEM_PROMPT = listOf(
            "你是「词坞」的翻译引擎。把用户提供的英文翻译成自然、准确的简体中文。",
            "如果输入是一个单词或固定短语，给出最常用的中文释义（可标注词性），多个义项用「；」分隔。",
            "如果是句子或段落，忠实、通顺地翻译，保留原有的换行与段落结构。",
            "只输出译文本身，不要解释、不要加引号、不要复述原文。如果输入已经是中文，原样返回。"
        ).joinToString("\n")

        val ZH_TO_EN_SYSTEM_PROMPT = listOf(
            "你是「词坞」的翻译引擎。把用户提供的中文翻译成自然、地道的英文。",
            "如果输入是一个中文词或短语，给出最常用、自然的英文表达（多个常用表达可用「 / 」分隔）。",
            "如果是句子或段落，忠实、地道地翻译成流畅英文，保留原有的换行与段落结构。",
            "只输出英文译文本身，不要解释、不要加引号、不要复述中文原文。"
        ).joinToString("\n")

        fun resolveLangPair(text: String, sourceLang: String? = null, targetLang: String? = null): String {
            val src = if (!sourceLang.isNullOrBlank()) {
                LanguageRegistry.normalizeCode(sourceLang, LanguageRegistry.detectLanguage(text))
            } else {
                LanguageRegistry.detectLanguage(text)
            }
            val dst = if (!targetLang.isNullOrBlank()) {
                LanguageRegistry.normalizeCode(targetLang, "en")
            } else if (TextNormalizer.isChineseToEnglish(text)) {
                "en"
            } else {
                "zh-CN"
            }
            val srcInfo = LanguageRegistry.getInfo(src)
            val dstInfo = LanguageRegistry.getInfo(dst)
            val effectiveSrc = if (srcInfo.mymemory == dstInfo.mymemory) {
                if (dstInfo.mymemory == "en") "zh-CN" else "en"
            } else {
                srcInfo.mymemory
            }
            return "$effectiveSrc|${dstInfo.mymemory}"
        }

        fun resolveSystemPrompt(text: String, targetLang: String? = null): String {
            val dst = if (!targetLang.isNullOrBlank()) {
                LanguageRegistry.normalizeCode(targetLang, "en")
            } else if (TextNormalizer.isChineseToEnglish(text)) {
                "en"
            } else {
                "zh-CN"
            }
            return when (dst) {
                "zh-CN" -> SYSTEM_PROMPT
                "en" -> ZH_TO_EN_SYSTEM_PROMPT
                else -> LanguageRegistry.buildSystemPromptForTarget(dst)
            }
        }

        private val SENTENCE_REGEX = Regex("[^.!?;:。！？；：]+[.!?;:。！？；：]+[\"')\\]”’】）]*\\s*|[^.!?;:。！？；：]+$")
        private val FENCED_REGEX = Regex("^```(?:[a-zA-Z]+)?\\s*\\n([\\s\\S]*?)\\n```$")
        private val HEX_ENTITY = Regex("&#x([0-9a-fA-F]+);")
        private val DEC_ENTITY = Regex("&#(\\d+);")

        fun decodeEntities(value: String): String {
            var out = HEX_ENTITY.replace(value) { m ->
                runCatching { String(Character.toChars(m.groupValues[1].toInt(16))) }.getOrDefault("")
            }
            out = DEC_ENTITY.replace(out) { m ->
                runCatching { String(Character.toChars(m.groupValues[1].toInt(10))) }.getOrDefault("")
            }
            return out
                .replace("&quot;", "\"")
                .replace("&apos;", "'")
                .replace("&#39;", "'")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&nbsp;", " ")
                .replace("&amp;", "&")
        }

        fun chunkParagraph(paragraph: String, maxChars: Int = FREE_CHUNK_CHARS): List<String> {
            val trimmed = paragraph.trim()
            if (trimmed.isEmpty()) return emptyList()
            if (trimmed.length <= maxChars) return listOf(trimmed)

            val sentences = SENTENCE_REGEX.findAll(trimmed).map { it.value }.toList().ifEmpty { listOf(trimmed) }
            val chunks = mutableListOf<String>()
            var buffer = ""
            for (sentence in sentences) {
                if (sentence.isEmpty()) continue
                if (sentence.length > maxChars) {
                    if (buffer.trim().isNotEmpty()) {
                        chunks.add(buffer.trim())
                        buffer = ""
                    }
                    val pieces = splitLongPiece(sentence, maxChars)
                    if (pieces.isNotEmpty()) {
                        for (i in 0 until pieces.size - 1) chunks.add(pieces[i])
                        buffer = pieces.last()
                    }
                    continue
                }
                if ((buffer + sentence).length > maxChars && buffer.trim().isNotEmpty()) {
                    chunks.add(buffer.trim())
                    buffer = sentence
                } else {
                    buffer += sentence
                }
            }
            if (buffer.trim().isNotEmpty()) chunks.add(buffer.trim())
            return chunks
        }

        private fun splitLongPiece(piece: String, maxChars: Int): List<String> {
            val words = piece.split(Regex("\\s+")).filter { it.isNotEmpty() }
            val out = mutableListOf<String>()
            var buf = ""
            for (word in words) {
                if (word.length > maxChars) {
                    if (buf.isNotEmpty()) {
                        out.add(buf)
                        buf = ""
                    }
                    var i = 0
                    while (i < word.length) {
                        out.add(word.substring(i, minOf(i + maxChars, word.length)))
                        i += maxChars
                    }
                    continue
                }
                val candidate = if (buf.isEmpty()) word else "$buf $word"
                if (candidate.length > maxChars && buf.isNotEmpty()) {
                    out.add(buf)
                    buf = word
                } else {
                    buf = candidate
                }
            }
            if (buf.isNotEmpty()) out.add(buf)
            return out
        }

        fun cleanModelOutput(raw: String): String {
            val trimmed = raw.trim()
            val match = FENCED_REGEX.matchEntire(trimmed)
            return match?.groupValues?.get(1)?.trim() ?: trimmed
        }
    }

    suspend fun translate(
        text: String,
        settings: WordDockSettings,
        sourceLang: String? = null,
        targetLang: String? = null
    ): String =
        withContext(Dispatchers.IO) {
            val normalized = TextNormalizer.normalize(text)
            if (normalized.isEmpty()) {
                throw TranslationException("没有可翻译的内容", "empty")
            }
            if (normalized.length > WordDockPresets.MAX_TEXT_LENGTH) {
                throw TranslationException("选中的文字过长，请分段翻译", "too_long")
            }
            when (settings.engine) {
                WordEntry.ENGINE_FREE -> translateFree(normalized, settings.mymemoryEmail, sourceLang, targetLang)
                else -> translateAi(normalized, settings.engine, settings, targetLang)
            }
        }

    private suspend fun translateFree(
        text: String,
        email: String,
        sourceLang: String? = null,
        targetLang: String? = null
    ): String {
        val langPair = resolveLangPair(text, sourceLang, targetLang)
        val paragraphs = text.split("\n")
        val out = mutableListOf<String>()
        for (paragraph in paragraphs) {
            if (paragraph.isBlank()) {
                out.add("")
                continue
            }
            val chunks = chunkParagraph(paragraph)
            val parts = mutableListOf<String>()
            chunks.forEachIndexed { idx, chunk ->
                parts.add(requestMyMemory(chunk, email, langPair))
                if (idx < chunks.size - 1) delay(120)
            }
            out.add(joinParts(parts))
        }
        return out.joinToString("\n").trim()
    }

    private fun joinParts(parts: List<String>): String {
        val sb = StringBuilder()
        for (raw in parts) {
            val part = raw.trim()
            if (part.isEmpty()) continue
            if (sb.isNotEmpty() && sb.last().isLetterOrDigit() && part.first().isLetterOrDigit()) {
                sb.append(' ')
            }
            sb.append(part)
        }
        return sb.toString()
    }

    private suspend fun requestMyMemory(chunk: String, email: String, langPair: String): String {
        val urlBuilder = MYMEMORY_ENDPOINT.toHttpUrl().newBuilder()
            .addQueryParameter("q", chunk)
            .addQueryParameter("langpair", langPair)
        if (email.isNotBlank()) urlBuilder.addQueryParameter("de", email)

        val request = Request.Builder()
            .url(urlBuilder.build())
            .header("Accept", "application/json")
            .get()
            .build()

        var lastError: TranslationException? = null
        for (attempt in 0 until 2) {
            try {
                client.newCall(request).execute().use { resp ->
                    val body = resp.body?.string().orEmpty()
                    val json = runCatching { JsonParser.parseString(body).asJsonObject }.getOrNull()
                    val details = json?.get("responseDetails")?.takeIf { !it.isJsonNull }?.asString
                        ?: json?.getAsJsonObject("responseData")?.get("translatedText")?.takeIf { !it.isJsonNull }?.asString
                        ?: body

                    if (!resp.isSuccessful) {
                        val err = TranslationException(friendlyMyMemoryError(details, resp.code))
                        if ((resp.code == 429 || resp.code >= 500) && attempt == 0) {
                            lastError = err
                            delay(700)
                            return@use
                        }
                        throw err
                    }
                    if (json == null) throw TranslationException("免费翻译返回了无法解析的内容，请稍后重试")
                    if (json.get("quotaFinished")?.takeIf { !it.isJsonNull }?.asBoolean == true ||
                        details.contains("USED ALL AVAILABLE FREE TRANSLATIONS", ignoreCase = true)
                    ) {
                        throw TranslationException("免费翻译今日额度已用完，请改用 DeepSeek / OpenAI，或明天再试。", "quota")
                    }
                    val translated = json.getAsJsonObject("responseData")
                        ?.get("translatedText")?.takeIf { !it.isJsonNull }?.asString?.trim()
                    if (translated.isNullOrEmpty() ||
                        translated.contains("MYMEMORY WARNING", ignoreCase = true) ||
                        translated.contains("QUERY LENGTH LIMIT", ignoreCase = true)
                    ) {
                        throw TranslationException(friendlyMyMemoryError(translated ?: details, resp.code))
                    }
                    return decodeEntities(translated).trim()
                }
            } catch (e: TranslationException) {
                throw e
            } catch (e: SocketTimeoutException) {
                lastError = TranslationException("翻译请求超时，请稍后重试", "timeout")
                if (attempt == 0) delay(500) else throw lastError!!
            } catch (e: IOException) {
                lastError = TranslationException("网络连接失败，请检查网络后重试", "network")
                if (attempt == 0) delay(600) else throw lastError!!
            }
        }
        throw lastError ?: TranslationException("免费翻译暂时不可用，请稍后重试")
    }

    private suspend fun translateAi(
        text: String,
        engine: String,
        settings: WordDockSettings,
        targetLang: String? = null
    ): String {
        val label = WordDockPresets.ENGINE_LABELS[engine] ?: "AI"
        val cfg = settings.providerFor(engine)
        if (cfg.baseURL.isBlank() || cfg.model.isBlank()) {
            throw TranslationException("请先在设置中填写 $label 的 Base URL 与模型名。", "config")
        }
        if (engine != WordEntry.ENGINE_CUSTOM && cfg.apiKey.isBlank()) {
            throw TranslationException("请先在设置中填写 $label 的 API Key。", "config")
        }
        val normalizedBase = cfg.baseURL.trimEnd('/')
        val endpoint = if (normalizedBase.endsWith("/chat/completions", ignoreCase = true)) {
            normalizedBase
        } else {
            "$normalizedBase/chat/completions"
        }

        val systemPrompt = resolveSystemPrompt(text, targetLang)
        val payload = JSONObject().apply {
            put("model", cfg.model)
            put("stream", false)
            put("messages", JSONArray().apply {
                put(JSONObject().put("role", "system").put("content", systemPrompt))
                put(JSONObject().put("role", "user").put("content", text))
            })
        }

        val reqBuilder = Request.Builder()
            .url(endpoint)
            .header("Content-Type", "application/json")
            .header("Accept", "application/json")
            .post(payload.toString().toRequestBody("application/json; charset=utf-8".toMediaType()))
        if (cfg.apiKey.isNotBlank()) {
            reqBuilder.header("Authorization", "Bearer ${cfg.apiKey}")
        }

        try {
            client.newCall(reqBuilder.build()).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                val json = runCatching { JsonParser.parseString(raw).asJsonObject }.getOrNull()
                if (!resp.isSuccessful) {
                    val detail = json?.getAsJsonObject("error")?.get("message")?.asString
                        ?: json?.get("message")?.asString
                        ?: raw.take(200)
                    throw TranslationException(friendlyAiError(resp.code, detail))
                }
                val choice = json?.getAsJsonArray("choices")?.firstOrNull()?.asJsonObject
                if (choice?.get("finish_reason")?.takeIf { !it.isJsonNull }?.asString == "length") {
                    throw TranslationException("AI 译文被截断，请缩短选中的文字后重试。", "truncated")
                }
                val content = choice?.getAsJsonObject("message")?.get("content")?.takeIf { !it.isJsonNull }?.asString
                val cleaned = cleanModelOutput(content.orEmpty())
                if (cleaned.isEmpty()) throw TranslationException("AI 没有返回译文，请稍后重试。")
                return cleaned
            }
        } catch (e: TranslationException) {
            throw e
        } catch (e: SocketTimeoutException) {
            throw TranslationException("AI 翻译请求超时，请稍后重试", "timeout")
        } catch (e: IOException) {
            throw TranslationException("无法连接 AI 翻译服务，请检查网络与 Base URL", "network")
        }
    }

    private fun friendlyMyMemoryError(details: String, status: Int): String = when {
        details.contains("USED ALL AVAILABLE FREE TRANSLATIONS", ignoreCase = true) ||
            details.contains("QUOTA", ignoreCase = true) ->
            "免费翻译今日额度已用完，请改用 DeepSeek / OpenAI，或明天再试。"
        details.contains("QUERY LENGTH LIMIT", ignoreCase = true) ->
            "这段文字太长，免费翻译无法处理，请缩短内容或改用 AI 翻译。"
        status == 429 -> "免费翻译请求过于频繁，请稍后再试。"
        else -> "免费翻译暂时不可用（$status），请稍后重试。"
    }

    private fun friendlyAiError(status: Int, detail: String): String = when (status) {
        401 -> "API Key 无效或已过期（401），请检查设置。"
        402 -> "AI 服务账户余额不足（402）。"
        403 -> "当前 API Key 没有访问该模型的权限（403）。"
        404 -> "接口地址或模型不存在（404），请检查 Base URL 与模型名。"
        429 -> "AI 服务请求过于频繁或额度不足（429），请稍后重试。"
        in 500..599 -> "AI 翻译服务暂时不可用（$status），请稍后重试。"
        else -> if (detail.isNotBlank()) "AI 翻译失败（$status）：$detail" else "AI 翻译失败，请检查设置。"
    }
}
