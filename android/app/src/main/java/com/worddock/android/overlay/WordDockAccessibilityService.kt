package com.worddock.android.overlay

import android.accessibilityservice.AccessibilityService
import android.content.Context
import android.graphics.Rect
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import com.worddock.android.data.TextNormalizer

data class TextNodeCandidate(
    val text: String,
    val area: Long,
    val depth: Int
)

/**
 * Pure helper for choosing the best English text block under a screen point.
 * Extracted for JVM unit testing.
 */
object ScreenTextSelector {
    private val COPY_LABELS = setOf(
        "复制", "copy", "复制文字", "复制文本", "copy text", "copy link text", "复制消息", "复制全部"
    )

    fun isCopyActionLabel(label: CharSequence?): Boolean {
        if (label == null) return false
        val clean = label.toString().trim().lowercase()
        if (clean.isEmpty() || clean.length > 24) return false
        return clean in COPY_LABELS || clean.startsWith("复制") || clean == "copy"
    }

    fun pickBestCandidate(candidates: List<TextNodeCandidate>): String? {
        return candidates
            .filter { TextNormalizer.hasTranslatableEnglish(it.text) && it.text.length <= 2000 }
            .minWithOrNull(compareBy<TextNodeCandidate> { it.area }.thenByDescending { it.depth })
            ?.text
    }
}

/**
 * Lightweight accessibility service powering:
 * 1. Drag-the-floating-ball onto ANY English tweet/message/paragraph (works in X, WeChat, Chrome, Kindle, PDF).
 * 2. Automatic floating bubble when selecting English text in Chrome/articles or tapping "Copy / 复制" in X & WeChat.
 */
class WordDockAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile
        var instance: WordDockAccessibilityService? = null
            private set

        fun isEnabled(context: Context): Boolean {
            if (instance != null) return true
            val enabledServices = Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
            ) ?: return false
            val target = "${context.packageName}/${WordDockAccessibilityService::class.java.name}"
            val shortTarget = "${context.packageName}/.overlay.WordDockAccessibilityService"
            return enabledServices.split(':').any {
                it.equals(target, ignoreCase = true) || it.equals(shortTarget, ignoreCase = true)
            }
        }
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private var pendingSelectionRunnable: Runnable? = null
    private var lastSelectionText: String = ""
    private var lastSelectionAt: Long = 0L

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onDestroy() {
        pendingSelectionRunnable?.let { mainHandler.removeCallbacks(it) }
        pendingSelectionRunnable = null
        if (instance === this) instance = null
        super.onDestroy()
    }

    override fun onInterrupt() {}

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null) return
        val pkg = event.packageName?.toString().orEmpty()
        if (pkg.isBlank() || pkg == packageName) return

        when (event.eventType) {
            AccessibilityEvent.TYPE_VIEW_TEXT_SELECTION_CHANGED -> {
                handleTextSelection(event, pkg)
            }
            AccessibilityEvent.TYPE_VIEW_CLICKED -> {
                handleViewClicked(event, pkg)
            }
        }
    }

    private fun handleTextSelection(event: AccessibilityEvent, pkg: String) {
        val from = event.fromIndex
        val to = event.toIndex
        if (from < 0 || to <= from) return

        val rawFull = event.source?.text
            ?: event.text?.firstOrNull()
            ?: return
        val safeStart = from.coerceIn(0, rawFull.length)
        val safeEnd = to.coerceIn(safeStart, rawFull.length)
        if (safeEnd <= safeStart) return

        val selected = TextNormalizer.normalize(rawFull.subSequence(safeStart, safeEnd))
        if (selected.length < 2 || selected.length > 2000) return
        if (!TextNormalizer.hasTranslatableEnglish(selected)) return

        val now = System.currentTimeMillis()
        if (selected == lastSelectionText && now - lastSelectionAt < 1800) return

        // Debounce while the user drags selection handles so we pop once on the final phrase.
        pendingSelectionRunnable?.let { mainHandler.removeCallbacks(it) }
        val sourceLabel = friendlyAppLabel(pkg)
        val runnable = Runnable {
            lastSelectionText = selected
            lastSelectionAt = System.currentTimeMillis()
            FloatingDockService.showQuickBubbleFromOutside(
                context = this,
                text = selected,
                sourceLabel = sourceLabel
            )
        }
        pendingSelectionRunnable = runnable
        mainHandler.postDelayed(runnable, 320L)
    }

    private fun handleViewClicked(event: AccessibilityEvent, pkg: String) {
        val labels = mutableListOf<CharSequence?>()
        labels.add(event.contentDescription)
        event.text?.forEach { labels.add(it) }
        val src = event.source
        if (src != null) {
            labels.add(src.text)
            labels.add(src.contentDescription)
            // WeChat & custom popup menus often wrap the "复制" TextView inside a LinearLayout container
            val childCount = src.childCount.coerceAtMost(4)
            for (i in 0 until childCount) {
                val child = runCatching { src.getChild(i) }.getOrNull() ?: continue
                labels.add(child.text)
                labels.add(child.contentDescription)
            }
        }
        if (labels.none { ScreenTextSelector.isCopyActionLabel(it) }) return

        FloatingDockService.triggerClipboardCheckFromOutside(
            context = this,
            sourceLabel = friendlyAppLabel(pkg)
        )
    }

    /**
     * Find the tightest English text node at the given screen coordinate (x, y).
     * Works across X (Twitter), WeChat, Chrome, Kindle, Telegram, etc.
     */
    fun findEnglishTextAt(screenX: Int, screenY: Int): Pair<String, String>? {
        val allWindows = runCatching { windows }.getOrNull().orEmpty()
        val orderedRoots = mutableListOf<Pair<AccessibilityNodeInfo, String>>()

        for (window in allWindows.sortedByDescending { it.layer }) {
            val root = runCatching { window.root }.getOrNull() ?: continue
            val pkg = root.packageName?.toString().orEmpty()
            if (pkg == packageName || pkg == "com.android.systemui") continue
            orderedRoots.add(root to pkg)
        }
        if (orderedRoots.isEmpty()) {
            val active = rootInActiveWindow
            if (active != null && active.packageName?.toString() != packageName) {
                orderedRoots.add(active to active.packageName?.toString().orEmpty())
            }
        }

        val rect = Rect()
        for ((root, pkg) in orderedRoots) {
            val candidates = mutableListOf<TextNodeCandidate>()
            collectCandidates(root, screenX, screenY, 0, rect, candidates)
            val best = ScreenTextSelector.pickBestCandidate(candidates)
            if (best != null) {
                return best to friendlyAppLabel(pkg)
            }
        }
        return null
    }

    private fun collectCandidates(
        node: AccessibilityNodeInfo?,
        x: Int,
        y: Int,
        depth: Int,
        rect: Rect,
        out: MutableList<TextNodeCandidate>
    ) {
        if (node == null || depth > 42) return
        if (!node.isVisibleToUser) return

        node.getBoundsInScreen(rect)
        if (!rect.contains(x, y)) return

        val area = rect.width().toLong().coerceAtLeast(1L) * rect.height().toLong().coerceAtLeast(1L)
        val rawText = node.text?.takeIf { it.isNotBlank() } ?: node.contentDescription
        if (!rawText.isNullOrBlank()) {
            val normalized = TextNormalizer.normalize(rawText)
            if (normalized.length >= 2 && TextNormalizer.hasTranslatableEnglish(normalized)) {
                out.add(TextNodeCandidate(normalized, area, depth))
            }
        }

        val childCount = node.childCount
        for (i in 0 until childCount) {
            val child = runCatching { node.getChild(i) }.getOrNull()
            if (child != null) {
                collectCandidates(child, x, y, depth + 1, rect, out)
            }
        }
    }

    private fun friendlyAppLabel(pkg: String): String = when {
        pkg.contains("twitter", ignoreCase = true) -> "X"
        pkg.contains("tencent.mm", ignoreCase = true) -> "微信"
        pkg.contains("chrome", ignoreCase = true) -> "Chrome"
        pkg.contains("edge", ignoreCase = true) || pkg.contains("emmx", ignoreCase = true) -> "Edge"
        pkg.contains("kindle", ignoreCase = true) -> "Kindle"
        pkg.contains("telegram", ignoreCase = true) -> "Telegram"
        pkg.contains("reddit", ignoreCase = true) -> "Reddit"
        pkg.contains("xingin.xhs", ignoreCase = true) -> "小红书"
        pkg.isBlank() -> "屏幕取词"
        else -> runCatching {
            val ai = packageManager.getApplicationInfo(pkg, 0)
            packageManager.getApplicationLabel(ai).toString()
        }.getOrDefault("屏幕取词")
    }
}
