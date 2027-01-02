package com.worddock.android.model

data class VoiceOption(
    val id: String,
    val label: String,
    val lang: String = "en-US"
)

data class WordSource(
    val app: String = "",
    val label: String = ""
)

data class WordEntry(
    val id: String,
    val text: String,
    val translation: String = "",
    val sourceLang: String = "",
    val targetLang: String = "",
    val status: String = STATUS_PENDING,
    val error: String = "",
    val provider: String = ENGINE_FREE,
    val source: WordSource = WordSource(),
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val capturedAt: Long = System.currentTimeMillis(),
    val starred: Boolean = false
) {
    companion object {
        const val STATUS_PENDING = "pending"
        const val STATUS_DONE = "done"
        const val STATUS_ERROR = "error"

        const val ENGINE_FREE = "free"
        const val ENGINE_DEEPSEEK = "deepseek"
        const val ENGINE_OPENAI = "openai"
        const val ENGINE_CUSTOM = "custom"
    }
}

data class ProviderConfig(
    val baseURL: String = "",
    val apiKey: String = "",
    val model: String = ""
)

data class OpenAiTtsConfig(
    val baseURL: String = "",
    val apiKey: String = "",
    val model: String = "gpt-4o-mini-tts",
    val voice: String = "coral"
)

data class TtsSettings(
    val engine: String = TTS_EDGE,
    val rate: Float = 1.0f,
    val edgeVoice: String = DEFAULT_EDGE_VOICE,
    val openai: OpenAiTtsConfig = OpenAiTtsConfig()
) {
    companion object {
        const val TTS_EDGE = "edge"
        const val TTS_OPENAI = "openai"
        const val TTS_SYSTEM = "system"
        const val DEFAULT_EDGE_VOICE = "en-US-EmmaMultilingualNeural"
        const val MIN_RATE = 0.6f
        const val MAX_RATE = 1.6f
    }
}

data class WordDockSettings(
    val engine: String = WordEntry.ENGINE_FREE,
    val deepseek: ProviderConfig = ProviderConfig(
        baseURL = "https://api.deepseek.com",
        apiKey = "",
        model = "deepseek-chat"
    ),
    val openai: ProviderConfig = ProviderConfig(
        baseURL = "https://api.openai.com/v1",
        apiKey = "",
        model = "gpt-4o-mini"
    ),
    val custom: ProviderConfig = ProviderConfig(
        baseURL = "",
        apiKey = "",
        model = ""
    ),
    val mymemoryEmail: String = "",
    val nativeLanguage: String = "zh-CN",
    val composeTargetLanguage: String = "en",
    val languageConfigured: Boolean = false,
    val tts: TtsSettings = TtsSettings(),
    val ballSide: String = "right",
    val ballYFraction: Float = 0.38f
) {
    fun normalized(): WordDockSettings {
        val safeEngine = if (engine in setOf(
                WordEntry.ENGINE_FREE,
                WordEntry.ENGINE_DEEPSEEK,
                WordEntry.ENGINE_OPENAI,
                WordEntry.ENGINE_CUSTOM
            )
        ) engine else WordEntry.ENGINE_FREE

        val safeTtsEngine = if (tts.engine in setOf(
                TtsSettings.TTS_EDGE,
                TtsSettings.TTS_OPENAI,
                TtsSettings.TTS_SYSTEM
            )
        ) tts.engine else TtsSettings.TTS_EDGE

        val clampedRate = tts.rate.coerceIn(TtsSettings.MIN_RATE, TtsSettings.MAX_RATE)
        val safeEdgeVoice = tts.edgeVoice.trim().takeIf {
            Regex("^[A-Za-z0-9-]+$").matches(it)
        } ?: TtsSettings.DEFAULT_EDGE_VOICE

        return copy(
            engine = safeEngine,
            deepseek = deepseek.copy(
                baseURL = deepseek.baseURL.trim().ifEmpty { "https://api.deepseek.com" },
                apiKey = deepseek.apiKey.trim(),
                model = deepseek.model.trim().ifEmpty { "deepseek-chat" }
            ),
            openai = openai.copy(
                baseURL = openai.baseURL.trim().ifEmpty { "https://api.openai.com/v1" },
                apiKey = openai.apiKey.trim(),
                model = openai.model.trim().ifEmpty { "gpt-4o-mini" }
            ),
            custom = custom.copy(
                baseURL = custom.baseURL.trim(),
                apiKey = custom.apiKey.trim(),
                model = custom.model.trim()
            ),
            mymemoryEmail = mymemoryEmail.trim(),
            nativeLanguage = com.worddock.android.data.LanguageRegistry.normalizeCode(
                nativeLanguage,
                com.worddock.android.data.LanguageRegistry.DEFAULT_NATIVE_LANGUAGE
            ),
            composeTargetLanguage = com.worddock.android.data.LanguageRegistry.normalizeCode(
                composeTargetLanguage,
                com.worddock.android.data.LanguageRegistry.DEFAULT_COMPOSE_TARGET_LANGUAGE
            ),
            languageConfigured = languageConfigured,
            tts = TtsSettings(
                engine = safeTtsEngine,
                rate = kotlin.math.round(clampedRate * 100f) / 100f,
                edgeVoice = safeEdgeVoice,
                openai = OpenAiTtsConfig(
                    baseURL = tts.openai.baseURL.trim(),
                    apiKey = tts.openai.apiKey.trim(),
                    model = tts.openai.model.trim().ifEmpty { "gpt-4o-mini-tts" },
                    voice = tts.openai.voice.trim().ifEmpty { "coral" }
                )
            ),
            ballSide = if (ballSide == "left") "left" else "right",
            ballYFraction = ballYFraction.coerceIn(0.08f, 0.86f)
        )
    }

    fun providerFor(id: String): ProviderConfig = when (id) {
        WordEntry.ENGINE_DEEPSEEK -> deepseek
        WordEntry.ENGINE_OPENAI -> openai
        WordEntry.ENGINE_CUSTOM -> custom
        else -> ProviderConfig()
    }
}

object WordDockPresets {
    const val MAX_TEXT_LENGTH = 4000
    const val MAX_TTS_LENGTH = 2000

    val ENGINE_LABELS = mapOf(
        WordEntry.ENGINE_FREE to "免费翻译",
        WordEntry.ENGINE_DEEPSEEK to "DeepSeek",
        WordEntry.ENGINE_OPENAI to "OpenAI",
        WordEntry.ENGINE_CUSTOM to "自定义"
    )

    val TTS_ENGINE_LABELS = mapOf(
        TtsSettings.TTS_EDGE to "免费神经语音",
        TtsSettings.TTS_OPENAI to "OpenAI 兼容 TTS",
        TtsSettings.TTS_SYSTEM to "系统离线语音"
    )

    val EDGE_VOICES = listOf(
        VoiceOption("en-US-EmmaMultilingualNeural", "Emma · 美式女声（推荐）", "en-US"),
        VoiceOption("en-US-AndrewMultilingualNeural", "Andrew · 美式男声", "en-US"),
        VoiceOption("en-US-AriaNeural", "Aria · 美式女声（自然）", "en-US"),
        VoiceOption("en-US-JennyNeural", "Jenny · 美式女声（清晰）", "en-US"),
        VoiceOption("en-US-BrianMultilingualNeural", "Brian · 美式男声（沉稳）", "en-US"),
        VoiceOption("en-US-GuyNeural", "Guy · 美式男声（新闻）", "en-US"),
        VoiceOption("en-GB-SoniaNeural", "Sonia · 英式女声", "en-GB"),
        VoiceOption("en-GB-RyanNeural", "Ryan · 英式男声", "en-GB")
    )

    val OPENAI_VOICES = listOf(
        VoiceOption("coral", "Coral · 温暖自然（推荐）"),
        VoiceOption("nova", "Nova · 明亮清晰"),
        VoiceOption("alloy", "Alloy · 均衡中性"),
        VoiceOption("ash", "Ash · 清晰沉稳"),
        VoiceOption("echo", "Echo · 温和男声"),
        VoiceOption("sage", "Sage · 冷静知性"),
        VoiceOption("shimmer", "Shimmer · 轻柔女声"),
        VoiceOption("onyx", "Onyx · 低沉男声")
    )
}
