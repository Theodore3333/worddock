package com.worddock.android.data

object TextNormalizer {
    private val INVISIBLE_REGEX = Regex("[\u200B-\u200D\uFEFF\u2060]")
    private val HORIZONTAL_WS = Regex("[ \\t\\f\\u000B]+")
    private val MULTI_NEWLINES = Regex("\\n{3,}")
    private val ENGLISH_WORD = Regex("[A-Za-z]{2,}")
    private val CHINESE_CHAR = Regex("[\\u4e00-\\u9fff]")
    private val LATIN_CHAR = Regex("[A-Za-z]")
    private val BARE_URL = Regex("^https?://\\S+$", RegexOption.IGNORE_CASE)

    fun normalize(input: CharSequence?): String {
        if (input == null) return ""
        val cleaned = input.toString()
            .replace('\u00A0', ' ')
            .replace(INVISIBLE_REGEX, "")
            .replace("\r\n", "\n")
            .replace('\r', '\n')
            .replace(HORIZONTAL_WS, " ")

        return cleaned
            .split("\n")
            .joinToString("\n") { it.trim() }
            .replace(MULTI_NEWLINES, "\n\n")
            .trim()
    }

    fun hasTranslatableEnglish(text: String): Boolean =
        text.isNotEmpty() && ENGLISH_WORD.containsMatchIn(text)

    fun hasChinese(text: String): Boolean =
        text.isNotEmpty() && CHINESE_CHAR.containsMatchIn(text)

    fun hasTranslatableText(text: String): Boolean =
        LanguageRegistry.hasTranslatableText(text)

    fun isChineseToEnglish(text: String): Boolean {
        if (text.isEmpty()) return false
        val zhCount = CHINESE_CHAR.findAll(text).count()
        if (zhCount == 0) return false
        val enCount = LATIN_CHAR.findAll(text).count()
        return zhCount * 3 >= enCount
    }

    fun speakableEnglishFor(original: String, translation: String, isDone: Boolean): String? {
        return if (isChineseToEnglish(original)) {
            if (isDone && translation.isNotBlank()) translation else null
        } else {
            original.takeIf { it.isNotBlank() }
        }
    }

    fun isBareUrl(text: String): Boolean =
        BARE_URL.matches(text.trim())

    fun isSingleWord(text: String): Boolean {
        val visible = text.trim()
        if (isChineseToEnglish(visible)) return false
        return visible.isNotEmpty() && visible.length <= 32 && !visible.any { it.isWhitespace() }
    }
}

/**
 * Deduplicates clipboard auto-translation across FloatingDockService and MainActivity
 * so newly copied foreign text translates immediately once without re-triggering on stale text.
 */
class ClipboardAutoTrigger {
    @Volatile
    private var lastHandled: String = ""

    fun markHandled(raw: CharSequence?) {
        val clean = TextNormalizer.normalize(raw)
        if (clean.isNotEmpty()) {
            lastHandled = clean
        }
    }

    fun consumeIfNew(raw: CharSequence?, nativeLanguage: String = LanguageRegistry.DEFAULT_NATIVE_LANGUAGE): String? {
        val clean = TextNormalizer.normalize(raw)
        if (clean.isEmpty() || clean.length > 2000) return null
        if (TextNormalizer.isBareUrl(clean)) return null
        if (!LanguageRegistry.hasTranslatableText(clean)) return null
        val detected = LanguageRegistry.detectLanguage(clean)
        if (LanguageRegistry.sameFamily(detected, nativeLanguage)) return null
        if (clean == lastHandled) return null
        lastHandled = clean
        return clean
    }
}
