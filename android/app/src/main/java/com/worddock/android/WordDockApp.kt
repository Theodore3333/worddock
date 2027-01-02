package com.worddock.android

import android.app.Application
import com.worddock.android.data.ClipboardAutoTrigger
import com.worddock.android.data.LanguageRegistry
import com.worddock.android.data.WordDockStore
import com.worddock.android.engine.TranslatorService
import com.worddock.android.engine.TtsResult
import com.worddock.android.engine.TtsService
import com.worddock.android.engine.WordDockAudioPlayer
import com.worddock.android.model.WordDockSettings
import com.worddock.android.model.WordEntry
import com.worddock.android.model.WordSource
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class WordDockApp : Application() {

    lateinit var store: WordDockStore
        private set
    lateinit var translator: TranslatorService
        private set
    lateinit var ttsService: TtsService
        private set
    lateinit var audioPlayer: WordDockAudioPlayer
        private set

    val clipboardAutoTrigger = ClipboardAutoTrigger()
    val appScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    override fun onCreate() {
        super.onCreate()
        instance = this
        store = WordDockStore(filesDir)
        translator = TranslatorService()
        ttsService = TtsService(cacheDir)
        audioPlayer = WordDockAudioPlayer(this)
    }

    /**
     * Capture & translate text, returning Pair(entry, isDuplicate).
     * When targetLangOverride is null, foreign text translates into settings.nativeLanguage
     * and native text translates into settings.composeTargetLanguage.
     */
    suspend fun captureAndTranslate(
        rawText: String,
        source: WordSource = WordSource(),
        targetLangOverride: String? = null
    ): Pair<WordEntry, Boolean> {
        val settings = store.getSettings()
        val (srcLang, dstLang) = if (!targetLangOverride.isNullOrBlank()) {
            LanguageRegistry.detectLanguage(rawText) to
                LanguageRegistry.normalizeCode(targetLangOverride, settings.composeTargetLanguage)
        } else {
            LanguageRegistry.resolveCaptureTargetLanguage(rawText, settings)
        }

        val (entry, duplicate) = store.upsertCapture(rawText, source, srcLang, dstLang)
        if (duplicate && entry.status == WordEntry.STATUS_DONE && entry.translation.isNotBlank()) {
            return entry to true
        }
        store.updateEntry(entry.id) {
            it.copy(
                status = WordEntry.STATUS_PENDING,
                error = "",
                sourceLang = srcLang,
                targetLang = dstLang,
                provider = settings.engine
            )
        }
        return try {
            val translation = translator.translate(entry.text, settings, srcLang, dstLang)
            val done = store.updateEntry(entry.id) {
                it.copy(
                    translation = translation,
                    sourceLang = srcLang,
                    targetLang = dstLang,
                    status = WordEntry.STATUS_DONE,
                    error = "",
                    provider = settings.engine
                )
            } ?: entry.copy(translation = translation, sourceLang = srcLang, targetLang = dstLang, status = WordEntry.STATUS_DONE)
            done to duplicate
        } catch (e: Exception) {
            val failed = store.updateEntry(entry.id) {
                it.copy(
                    status = WordEntry.STATUS_ERROR,
                    error = e.message ?: "翻译失败，请重试",
                    provider = settings.engine
                )
            } ?: entry.copy(status = WordEntry.STATUS_ERROR, error = e.message ?: "翻译失败")
            failed to duplicate
        }
    }

    fun retryEntryAsync(id: String) {
        val entry = store.getEntry(id) ?: return
        appScope.launch {
            val settings = store.getSettings()
            val (srcLang, dstLang) = if (entry.targetLang.isNotBlank()) {
                entry.sourceLang.ifBlank { LanguageRegistry.detectLanguage(entry.text) } to entry.targetLang
            } else {
                LanguageRegistry.resolveCaptureTargetLanguage(entry.text, settings)
            }
            store.updateEntry(id) {
                it.copy(status = WordEntry.STATUS_PENDING, error = "", provider = settings.engine)
            }
            try {
                val translation = translator.translate(entry.text, settings, srcLang, dstLang)
                store.updateEntry(id) {
                    it.copy(
                        translation = translation,
                        sourceLang = srcLang,
                        targetLang = dstLang,
                        status = WordEntry.STATUS_DONE,
                        error = ""
                    )
                }
            } catch (e: Exception) {
                store.updateEntry(id) {
                    it.copy(status = WordEntry.STATUS_ERROR, error = e.message ?: "翻译失败，请重试")
                }
            }
        }
    }

    suspend fun speakText(
        tag: String,
        text: String,
        settingsOverride: WordDockSettings? = null,
        langCode: String? = null,
        onFallbackMessage: (String) -> Unit = {}
    ) {
        if (audioPlayer.isPlaying(tag)) {
            audioPlayer.stop()
            return
        }
        val settings = settingsOverride ?: store.getSettings()
        val resolvedLang = langCode?.takeIf { it.isNotBlank() } ?: LanguageRegistry.detectLanguage(text)
        val bcp47 = LanguageRegistry.getInfo(resolvedLang).bcp47
        try {
            when (val res = ttsService.synthesize(text, settings, resolvedLang)) {
                is TtsResult.AudioFile -> audioPlayer.playAudioFile(tag, res.file) { err ->
                    onFallbackMessage("$err，已回退系统语音")
                    audioPlayer.playSystemSpeech(tag, text, settings.tts.rate, res.bcp47)
                }
                is TtsResult.SystemSpeech -> audioPlayer.playSystemSpeech(tag, res.text, res.rate, res.bcp47, onFallbackMessage)
            }
        } catch (e: Exception) {
            onFallbackMessage("${e.message ?: "在线语音暂不可用"}，已回退系统语音")
            audioPlayer.playSystemSpeech(tag, text, settings.tts.rate, bcp47)
        }
    }

    companion object {
        @Volatile
        lateinit var instance: WordDockApp
            private set
    }
}
