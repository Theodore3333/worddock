package com.worddock.android.data

object TextNormalizer {
    private val INVISIBLE_REGEX = Regex("[\u200B-\u200D\uFEFF\u2060]")
    private val HORIZONTAL_WS = Regex("[ \\t\\f\\u000B]+")
    private val MULTI_NEWLINES = Regex("\\n{3,}")
    private val ENGLISH_WORD = Regex("[A-Za-z]{2,}")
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

    fun isBareUrl(text: String): Boolean =
        BARE_URL.matches(text.trim())

    fun isSingleWord(text: String): Boolean {
        val visible = text.trim()
        return visible.isNotEmpty() && visible.length <= 32 && !visible.any { it.isWhitespace() }
    }
}

/**
 * Deduplicates clipboard auto-translation across FloatingDockService and MainActivity
 * so newly copied English translates immediately once without re-triggering on stale text.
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

    fun consumeIfNew(raw: CharSequence?): String? {
        val clean = TextNormalizer.normalize(raw)
        if (clean.isEmpty() || clean.length > 2000) return null
        if (TextNormalizer.isBareUrl(clean)) return null
        if (!TextNormalizer.hasTranslatableEnglish(clean)) return null
        if (clean == lastHandled) return null
        lastHandled = clean
        return clean
    }
}
