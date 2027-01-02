package com.worddock.android.data

import com.worddock.android.model.WordDockSettings

data class LanguageOption(
    val code: String,
    val name: String,
    val englishName: String,
    val shortLabel: String,
    val mymemory: String,
    val bcp47: String,
    val edgeVoice: String
) {
    fun spinnerLabel(): String =
        if (name == shortLabel) name else "$name · $shortLabel"
}

object LanguageRegistry {
    const val DEFAULT_NATIVE_LANGUAGE = "zh-CN"
    const val DEFAULT_COMPOSE_TARGET_LANGUAGE = "en"

    val SUPPORTED_LANGUAGES: List<LanguageOption> = listOf(
        LanguageOption("zh-CN", "简体中文", "Simplified Chinese", "中文", "zh-CN", "zh-CN", "zh-CN-XiaoxiaoNeural"),
        LanguageOption("en", "English", "English", "英语", "en", "en-US", "en-US-EmmaMultilingualNeural"),
        LanguageOption("ja", "日本語", "Japanese", "日语", "ja", "ja-JP", "ja-JP-NanamiNeural"),
        LanguageOption("es", "Español", "Spanish", "西班牙语", "es", "es-ES", "es-ES-ElviraNeural"),
        LanguageOption("ko", "한국어", "Korean", "韩语", "ko", "ko-KR", "ko-KR-SunHiNeural"),
        LanguageOption("fr", "Français", "French", "法语", "fr", "fr-FR", "fr-FR-DeniseNeural"),
        LanguageOption("de", "Deutsch", "German", "德语", "de", "de-DE", "de-DE-KatjaNeural"),
        LanguageOption("zh-TW", "繁體中文", "Traditional Chinese", "繁體中文", "zh-TW", "zh-TW", "zh-TW-HsiaoChenNeural"),
        LanguageOption("pt", "Português", "Portuguese", "葡萄牙语", "pt", "pt-BR", "pt-BR-FranciscaNeural"),
        LanguageOption("ru", "Русский", "Russian", "俄语", "ru", "ru-RU", "ru-RU-SvetlanaNeural"),
        LanguageOption("it", "Italiano", "Italian", "意大利语", "it", "it-IT", "it-IT-ElsaNeural"),
        LanguageOption("ar", "العربية", "Arabic", "阿拉伯语", "ar", "ar-SA", "ar-SA-ZariyahNeural")
    )

    private val BY_CODE = SUPPORTED_LANGUAGES.associateBy { it.code }
    private val KANA_REGEX = Regex("[\\u3040-\\u309f\\u30a0-\\u30ff]")
    private val HANGUL_REGEX = Regex("[\\uac00-\\ud7af\\u1100-\\u11ff]")
    private val ARABIC_REGEX = Regex("[\\u0600-\\u06ff]")
    private val CYRILLIC_REGEX = Regex("[\\u0400-\\u04ff]")
    private val CJK_REGEX = Regex("[\\u4e00-\\u9fff]")
    private val NON_ASCII_SCRIPT = Regex("[\\u3040-\\u30ff\\u3400-\\u9fff\\uac00-\\ud7af\\u0400-\\u04ff\\u0600-\\u06ff\\u0e00-\\u0e7f]")
    private val LATIN_WORD = Regex("[A-Za-zÀ-ÖØ-öø-ÿ]{2,}")
    private val LATIN_CHAR = Regex("[A-Za-zÀ-ÖØ-öø-ÿ]")
    private val WORD_TOKEN = Regex("[a-zà-öø-ÿ']+")
    private val TRADITIONAL_HINT = Regex("[繁體這為與點說裡邊國書學機時間會對開關現經還麼沒讓給聽話問題]")

    private val LATIN_STOPWORDS: Map<String, Set<String>> = mapOf(
        "es" to setOf(
            "el", "la", "los", "las", "una", "unos", "unas", "que", "por", "para", "con",
            "hola", "gracias", "buenos", "buenas", "como", "cómo", "esta", "está", "estás",
            "pero", "muy", "también", "porque", "cuando", "donde", "todo", "todos", "quiero", "soy"
        ),
        "fr" to setOf(
            "le", "les", "des", "une", "est", "sont", "pour", "dans", "avec", "mais", "pas",
            "bonjour", "merci", "vous", "nous", "sur", "très", "tout", "aussi", "être", "fait",
            "bien", "oui", "non", "cette", "comme", "beaucoup", "suis", "je"
        ),
        "de" to setOf(
            "der", "die", "das", "und", "ist", "nicht", "ich", "ein", "eine", "einen", "mit",
            "auf", "für", "danke", "hallo", "sehr", "aber", "oder", "wir", "sie", "auch", "wie",
            "gut", "bitte", "morgen", "haben", "sind"
        ),
        "pt" to setOf(
            "não", "você", "para", "com", "uma", "obrigado", "obrigada", "olá", "muito", "também",
            "está", "isso", "como", "tudo", "bem", "mais", "mas", "porque", "onde", "quando", "sou"
        ),
        "it" to setOf(
            "che", "non", "per", "sono", "della", "delle", "degli", "ciao", "grazie", "molto",
            "questo", "questa", "anche", "buongiorno", "buonasera", "con", "gli", "come", "tutto", "bene"
        )
    )

    fun normalizeCode(code: String?, fallback: String = DEFAULT_NATIVE_LANGUAGE): String {
        val raw = code?.trim().orEmpty()
        if (raw in BY_CODE) return raw
        val lower = raw.lowercase()
        SUPPORTED_LANGUAGES.firstOrNull { it.code.lowercase() == lower }?.let { return it.code }
        if (lower.startsWith("zh-hant") || lower.startsWith("zh-tw") || lower.startsWith("zh-hk")) {
            return "zh-TW"
        }
        if (lower.startsWith("zh")) return "zh-CN"
        val base = lower.split('-', '_').firstOrNull().orEmpty()
        if (base in BY_CODE) return base
        return fallback
    }

    fun getInfo(code: String?): LanguageOption =
        BY_CODE[normalizeCode(code, "en")] ?: SUPPORTED_LANGUAGES[1]

    fun sameFamily(a: String?, b: String?): Boolean {
        if (a.isNullOrBlank() || b.isNullOrBlank()) return false
        if (a == b) return true
        return a.startsWith("zh") && b.startsWith("zh")
    }

    fun hasTranslatableText(text: String): Boolean {
        if (text.isBlank()) return false
        if (NON_ASCII_SCRIPT.containsMatchIn(text)) return true
        return LATIN_WORD.containsMatchIn(text)
    }

    fun detectLanguage(text: String): String {
        val raw = text.trim()
        if (raw.isEmpty()) return "en"
        if (KANA_REGEX.containsMatchIn(raw)) return "ja"
        if (HANGUL_REGEX.containsMatchIn(raw)) return "ko"
        if (ARABIC_REGEX.containsMatchIn(raw)) return "ar"
        if (CYRILLIC_REGEX.containsMatchIn(raw)) return "ru"

        val zhCount = CJK_REGEX.findAll(raw).count()
        if (zhCount > 0) {
            val latinCount = LATIN_CHAR.findAll(raw).count()
            if (zhCount * 3 >= latinCount) {
                return if (TRADITIONAL_HINT.containsMatchIn(raw)) "zh-TW" else "zh-CN"
            }
        }

        val scores = mutableMapOf("es" to 0, "fr" to 0, "de" to 0, "pt" to 0, "it" to 0)
        if (Regex("[¿¡ñÑ]").containsMatchIn(raw)) scores["es"] = scores["es"]!! + 4
        if (Regex("[ßäöüÄÖÜ]").containsMatchIn(raw)) scores["de"] = scores["de"]!! + 4
        if (Regex("[ãõÃÕ]").containsMatchIn(raw)) scores["pt"] = scores["pt"]!! + 4
        if (Regex("[œæŒÆêèùûîï«»]").containsMatchIn(raw)) scores["fr"] = scores["fr"]!! + 3
        if (Regex("[çÇ]").containsMatchIn(raw)) {
            scores["fr"] = scores["fr"]!! + 1
            scores["pt"] = scores["pt"]!! + 1
        }
        if (Regex("[áéíóúÁÉÍÓÚ]").containsMatchIn(raw)) {
            scores["es"] = scores["es"]!! + 1
            scores["pt"] = scores["pt"]!! + 1
        }
        if (Regex("[àèìòùÀÈÌÒÙ]").containsMatchIn(raw)) {
            scores["it"] = scores["it"]!! + 1
        }

        for (match in WORD_TOKEN.findAll(raw.lowercase())) {
            val word = match.value
            for ((lang, set) in LATIN_STOPWORDS) {
                if (word in set) scores[lang] = scores[lang]!! + 2
            }
        }

        var bestLang = "en"
        var bestScore = 2
        for ((lang, score) in scores) {
            if (score > bestScore) {
                bestScore = score
                bestLang = lang
            }
        }
        return bestLang
    }

    fun resolveCaptureTargetLanguage(text: String, settings: WordDockSettings): Pair<String, String> {
        val nativeLang = normalizeCode(settings.nativeLanguage, DEFAULT_NATIVE_LANGUAGE)
        val composeLang = normalizeCode(settings.composeTargetLanguage, DEFAULT_COMPOSE_TARGET_LANGUAGE)
        val sourceLang = detectLanguage(text)
        if (!sameFamily(sourceLang, nativeLang)) {
            return sourceLang to nativeLang
        }
        if (!sameFamily(composeLang, nativeLang)) {
            return sourceLang to composeLang
        }
        val fallback = if (nativeLang == "en") "zh-CN" else "en"
        return sourceLang to fallback
    }

    fun resolveEdgeVoiceForLang(langCode: String?, preferredEnglishVoice: String): String {
        val norm = normalizeCode(langCode, "en")
        if (norm == "en" && preferredEnglishVoice.isNotBlank()) {
            return preferredEnglishVoice
        }
        return getInfo(norm).edgeVoice
    }

    fun resolveSpeakTarget(
        original: String,
        translation: String,
        sourceLang: String,
        targetLang: String,
        isDone: Boolean,
        nativeLanguage: String
    ): Pair<String, String>? {
        if (original.isBlank()) return null
        val nativeLang = normalizeCode(nativeLanguage, DEFAULT_NATIVE_LANGUAGE)
        val src = if (sourceLang.isNotBlank()) normalizeCode(sourceLang, detectLanguage(original)) else detectLanguage(original)
        val dst = if (targetLang.isNotBlank()) normalizeCode(targetLang, "") else ""

        return if (sameFamily(src, nativeLang)) {
            if (!isDone || translation.isBlank()) null
            else translation to (dst.ifBlank { detectLanguage(translation) })
        } else {
            original to src
        }
    }

    fun buildSystemPromptForTarget(targetLangCode: String): String {
        val info = getInfo(targetLangCode)
        return when (info.code) {
            "zh-CN" -> listOf(
                "你是「词坞」的翻译引擎。把用户提供的外语文本翻译成自然、准确的简体中文。",
                "如果输入是一个单词或固定短语，给出最常用的中文释义（可标注词性），多个义项用「；」分隔。",
                "如果是句子或段落，忠实、通顺地翻译，保留原有的换行与段落结构。",
                "只输出译文本身，不要解释、不要加引号、不要复述原文。"
            ).joinToString("\n")
            "zh-TW" -> listOf(
                "你是「詞塢」的翻譯引擎。把用戶提供的文本翻譯成自然、準確的繁體中文。",
                "如果輸入是一個單詞或短語，給出最常用的繁體中文釋義（可標註詞性），多個義項用「；」分隔。",
                "如果是句子或段落，忠實、通順地翻譯，保留原有的換行與段落結構。",
                "只輸出譯文本身，不要解釋、不要加引號、不要複述原文。"
            ).joinToString("\n")
            "en" -> listOf(
                "你是「词坞」的翻译引擎。把用户提供的文本翻译成自然、地道的英文。",
                "如果输入是一个词或短语，给出最常用、自然的英文表达（多个常用表达可用「 / 」分隔）。",
                "如果是句子或段落，忠实、地道地翻译成流畅英文，保留原有的换行与段落结构。",
                "只输出英文译文本身，不要解释、不要加引号、不要复述原文。"
            ).joinToString("\n")
            else -> listOf(
                "You are WordDock's translation engine. Translate the user's text into natural, idiomatic ${info.englishName} (${info.name}).",
                "If the input is a single word or short phrase, provide the most natural ${info.englishName} equivalent.",
                "If it is a sentence or paragraph, translate faithfully and fluently while preserving line breaks.",
                "Output ONLY the ${info.englishName} translation with no explanations, quotes, or original text."
            ).joinToString("\n")
        }
    }
}
