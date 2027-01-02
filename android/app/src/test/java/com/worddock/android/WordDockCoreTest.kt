package com.worddock.android

import com.worddock.android.data.ClipboardAutoTrigger
import com.worddock.android.data.LanguageRegistry
import com.worddock.android.data.TextNormalizer
import com.worddock.android.data.WordDockStore
import com.worddock.android.engine.EdgeTtsClient
import com.worddock.android.engine.TranslatorService
import com.worddock.android.model.TtsSettings
import com.worddock.android.model.WordDockSettings
import com.worddock.android.model.WordEntry
import com.worddock.android.model.WordSource
import com.worddock.android.overlay.ScreenTextSelector
import com.worddock.android.overlay.TextNodeCandidate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.file.Files

class WordDockCoreTest {

    @Test
    fun secMsGecV2MatchesReferenceVector() {
        // Exact cross-platform parity check against the verified desktop Node.js vector
        val token = EdgeTtsClient.generateSecMsGecV2(1700000000.0)
        assertEquals(
            "2CD23A2CA0B2595A-F3C846C370E05F9CC83ACC5F995C5F5D87A4D0F14CE8936A0F902E64099E38A2",
            token
        )
        assertEquals(token, EdgeTtsClient.generateSecMsGecV2(1700000099.0))
        assertNotEquals(token, EdgeTtsClient.generateSecMsGecV2(1700000400.0))
    }

    @Test
    fun ssmlEscapingAndRateFormatting() {
        assertEquals("+0%", EdgeTtsClient.formatEdgeRate(1.0f))
        assertEquals("-15%", EdgeTtsClient.formatEdgeRate(0.85f))
        assertEquals("+25%", EdgeTtsClient.formatEdgeRate(1.25f))
        assertEquals("en-GB", EdgeTtsClient.inferVoiceLang("en-GB-SoniaNeural"))

        val ssml = EdgeTtsClient.buildSsml("Tom & Jerry <1>", "en-GB-RyanNeural", 1.1f)
        assertTrue(ssml.contains("xml:lang='en-GB'"))
        assertTrue(ssml.contains("name='en-GB-RyanNeural'"))
        assertTrue(ssml.contains("rate='+10%'"))
        assertTrue(ssml.contains("Tom &amp; Jerry &lt;1&gt;"))
    }

    @Test
    fun textNormalizerCleansWhitespaceAndDetectsEnglish() {
        assertEquals("Hello world\n\nSecond line", TextNormalizer.normalize("  Hello\u00A0\u200B  world \r\n\r\n\r\n Second line "))
        assertTrue(TextNormalizer.hasTranslatableEnglish("bibliophile"))
        assertFalse(TextNormalizer.hasTranslatableEnglish("纯中文内容"))
        assertTrue(TextNormalizer.isSingleWord("serendipity"))
        assertFalse(TextNormalizer.isSingleWord("quiet library"))
    }

    @Test
    fun translatorChunkingAndEntityDecoding() {
        val longText = "The quiet library smelled of old paper and distant rain. ".repeat(20)
        val chunks = TranslatorService.chunkParagraph(longText, 300)
        assertTrue(chunks.size > 3)
        chunks.forEach { assertTrue(it.length <= 300) }

        assertEquals("Tom & \"Jerry\"'s", TranslatorService.decodeEntities("Tom &amp; &quot;Jerry&quot;&#39;s"))
        assertEquals("译文", TranslatorService.cleanModelOutput("```text\n译文\n```"))
    }

    @Test
    fun storeDeduplicatesPersistsAndRecovers() {
        val tempDir = Files.createTempDirectory("worddock-android-test").toFile()
        try {
            val store = WordDockStore(tempDir)
            val (first, dup1) = store.upsertCapture("  The quiet library. ", WordSource("chrome", "划词翻译"))
            assertFalse(dup1)
            store.updateEntry(first.id) {
                it.copy(translation = "安静的图书馆。", status = WordEntry.STATUS_DONE)
            }
            val (second, dup2) = store.upsertCapture("The quiet library.")
            assertTrue(dup2)
            assertEquals(first.id, second.id)
            assertEquals(1, store.getEntries().size)

            store.toggleStar(first.id)
            store.updateSettings {
                it.copy(
                    engine = WordEntry.ENGINE_DEEPSEEK,
                    tts = TtsSettings(engine = TtsSettings.TTS_EDGE, rate = 2.5f, edgeVoice = "en-GB-SoniaNeural")
                )
            }

            // Reload from disk
            val reloaded = WordDockStore(tempDir)
            assertEquals(1, reloaded.getEntries().size)
            assertTrue(reloaded.getEntries().first().starred)
            assertEquals("安静的图书馆。", reloaded.getEntries().first().translation)
            assertEquals(WordEntry.ENGINE_DEEPSEEK, reloaded.getSettings().engine)
            assertEquals(TtsSettings.MAX_RATE, reloaded.getSettings().tts.rate, 0.001f)
            assertEquals("en-GB-SoniaNeural", reloaded.getSettings().tts.edgeVoice)
        } finally {
            tempDir.deleteRecursively()
        }
    }

    @Test
    fun settingsNormalizationClampsInvalidValues() {
        val repaired = WordDockSettings(
            engine = "invalid",
            tts = TtsSettings(engine = "bogus", rate = 0.1f, edgeVoice = "bad voice!"),
            ballSide = "top",
            ballYFraction = 9.0f
        ).normalized()
        assertEquals(WordEntry.ENGINE_FREE, repaired.engine)
        assertEquals(TtsSettings.TTS_EDGE, repaired.tts.engine)
        assertEquals(TtsSettings.MIN_RATE, repaired.tts.rate, 0.001f)
        assertEquals(TtsSettings.DEFAULT_EDGE_VOICE, repaired.tts.edgeVoice)
        assertEquals("right", repaired.ballSide)
        assertTrue(repaired.ballYFraction <= 0.86f)
    }

    @Test
    fun screenTextSelectorRecognizesCopyButtonsAndPicksTightestEnglishNode() {
        assertTrue(ScreenTextSelector.isCopyActionLabel("复制"))
        assertTrue(ScreenTextSelector.isCopyActionLabel("Copy"))
        assertTrue(ScreenTextSelector.isCopyActionLabel("复制文字"))
        assertTrue(ScreenTextSelector.isCopyActionLabel("Copy text"))
        assertFalse(ScreenTextSelector.isCopyActionLabel("发送"))
        assertFalse(ScreenTextSelector.isCopyActionLabel("Cancel"))
        assertFalse(ScreenTextSelector.isCopyActionLabel(null))

        val picked = ScreenTextSelector.pickBestCandidate(
            listOf(
                TextNodeCandidate("Full parent container with lots of tweets and nav chrome", area = 900_000L, depth = 2),
                TextNodeCandidate("123456", area = 1_000L, depth = 10),
                TextNodeCandidate("The quiet library smelled of old paper.", area = 42_000L, depth = 8),
                TextNodeCandidate("A".repeat(2500), area = 5_000L, depth = 9)
            )
        )
        assertEquals("The quiet library smelled of old paper.", picked)

        val pickedChinese = ScreenTextSelector.pickBestCandidate(
            listOf(TextNodeCandidate("灵感总是在安静阅读时出现", area = 5_000L, depth = 4))
        )
        assertEquals("灵感总是在安静阅读时出现", pickedChinese)

        val none = ScreenTextSelector.pickBestCandidate(
            listOf(TextNodeCandidate("1234567890", area = 5_000L, depth = 4))
        )
        assertNull(none)
    }

    @Test
    fun clipboardAutoTriggerConsumesNewEnglishOnceAndSkipsUrlsAndChinese() {
        val trigger = ClipboardAutoTrigger()
        assertEquals("serendipity", trigger.consumeIfNew("  serendipity  "))
        // Same clipboard text must not re-trigger
        assertNull(trigger.consumeIfNew("serendipity"))
        // Non-English and bare URLs are ignored
        assertNull(trigger.consumeIfNew("纯中文翻译结果"))
        assertNull(trigger.consumeIfNew("https://x.com/user/status/123456"))
        // New English phrase triggers immediately
        assertEquals("quiet library", trigger.consumeIfNew("quiet   library"))
        // Marking WordDock's own copied text prevents self-triggering
        trigger.markHandled("self copied English")
        assertNull(trigger.consumeIfNew("self copied English"))
    }

    @Test
    fun bidirectionalChineseToEnglishDetectionAndSpeakableText() {
        assertTrue(TextNormalizer.hasChinese("安静的图书馆"))
        assertTrue(TextNormalizer.isChineseToEnglish("安静的图书馆"))
        assertTrue(TextNormalizer.isChineseToEnglish("用 DeepSeek 翻译这段话"))
        assertFalse(TextNormalizer.isChineseToEnglish("The quiet library smelled of old paper."))
        assertFalse(TextNormalizer.isChineseToEnglish("The quiet library (图书馆)"))

        assertEquals("zh-CN|en", TranslatorService.resolveLangPair("灵感总是在安静阅读时出现"))
        assertEquals("en|zh-CN", TranslatorService.resolveLangPair("serendipity"))
        assertEquals(TranslatorService.ZH_TO_EN_SYSTEM_PROMPT, TranslatorService.resolveSystemPrompt("安静的图书馆"))
        assertEquals(TranslatorService.SYSTEM_PROMPT, TranslatorService.resolveSystemPrompt("quiet library"))

        // Speaking a Chinese->English card should speak the translated English once done
        assertNull(TextNormalizer.speakableEnglishFor("安静的图书馆", "", isDone = false))
        assertEquals(
            "quiet library",
            TextNormalizer.speakableEnglishFor("安静的图书馆", "quiet library", isDone = true)
        )
        assertEquals(
            "serendipity",
            TextNormalizer.speakableEnglishFor("serendipity", "意外发现", isDone = true)
        )
    }

    @Test
    fun universalMultilingualDetectionVoiceRoutingAndTargetResolution() {
        assertEquals("ja", LanguageRegistry.detectLanguage("静かな図書館で本を読む"))
        assertEquals("ko", LanguageRegistry.detectLanguage("조용한 도서관에서 책을 읽다"))
        assertEquals("es", LanguageRegistry.detectLanguage("Hola, ¿cómo estás hoy?"))
        assertEquals("fr", LanguageRegistry.detectLanguage("Bonjour, merci beaucoup pour votre aide"))
        assertEquals("de", LanguageRegistry.detectLanguage("Guten Morgen, ich danke dir sehr"))
        assertEquals("ru", LanguageRegistry.detectLanguage("Привет, как дела"))
        assertEquals("ar", LanguageRegistry.detectLanguage("مرحبا كيف حالك"))
        assertEquals("en", LanguageRegistry.detectLanguage("The quiet library smelled of old paper."))

        // English user selecting Japanese -> translates to English
        val enSettings = WordDockSettings(nativeLanguage = "en", composeTargetLanguage = "es")
        assertEquals("ja" to "en", LanguageRegistry.resolveCaptureTargetLanguage("こんにちは世界", enSettings))

        // Chinese user selecting Spanish -> translates to Chinese
        val zhSettings = WordDockSettings(nativeLanguage = "zh-CN", composeTargetLanguage = "en")
        assertEquals("es" to "zh-CN", LanguageRegistry.resolveCaptureTargetLanguage("Hola, ¿cómo estás?", zhSettings))

        // Native Edge neural voices per language
        assertEquals("ja-JP-NanamiNeural", LanguageRegistry.resolveEdgeVoiceForLang("ja", "en-GB-SoniaNeural"))
        assertEquals("es-ES-ElviraNeural", LanguageRegistry.resolveEdgeVoiceForLang("es", "en-GB-SoniaNeural"))
        assertEquals("en-GB-SoniaNeural", LanguageRegistry.resolveEdgeVoiceForLang("en", "en-GB-SoniaNeural"))

        // Arbitrary target language pair & speak target
        assertEquals("zh-CN|ja", TranslatorService.resolveLangPair("你好", targetLang = "ja"))
        assertEquals("zh-CN|es", TranslatorService.resolveLangPair("你好", targetLang = "es"))
        assertEquals(
            "こんにちは" to "ja",
            LanguageRegistry.resolveSpeakTarget("你好", "こんにちは", "zh-CN", "ja", isDone = true, nativeLanguage = "zh-CN")
        )
        assertEquals(
            "Hola, ¿cómo estás?" to "es",
            LanguageRegistry.resolveSpeakTarget("Hola, ¿cómo estás?", "你好，你怎么样？", "es", "zh-CN", isDone = true, nativeLanguage = "zh-CN")
        )
    }
}
