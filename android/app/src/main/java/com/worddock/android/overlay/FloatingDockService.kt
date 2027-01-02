package com.worddock.android.overlay

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.text.Editable
import android.text.TextWatcher
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.ImageButton
import android.widget.ProgressBar
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.worddock.android.R
import com.worddock.android.WordDockApp
import com.worddock.android.data.LanguageRegistry
import com.worddock.android.data.TextNormalizer
import com.worddock.android.model.WordEntry
import com.worddock.android.model.WordSource
import com.worddock.android.ui.EntriesAdapter
import com.worddock.android.ui.MainActivity
import com.worddock.android.ui.SettingsActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlin.math.abs

class FloatingDockService : Service() {

    companion object {
        const val ACTION_START = "com.worddock.android.action.START"
        const val ACTION_STOP = "com.worddock.android.action.STOP"
        const val ACTION_SHOW_HISTORY = "com.worddock.android.action.SHOW_HISTORY"
        const val ACTION_SHOW_QUICK_BUBBLE = "com.worddock.android.action.SHOW_QUICK_BUBBLE"
        const val ACTION_CHECK_CLIPBOARD = "com.worddock.android.action.CHECK_CLIPBOARD"
        const val EXTRA_TEXT = "extra_text"
        const val EXTRA_SOURCE_LABEL = "extra_source_label"

        private const val CHANNEL_ID = "worddock_floating_channel"
        private const val NOTIF_ID = 37621
        private const val QUICK_BUBBLE_SPEAK_TAG = "quick-bubble"

        @Volatile
        var isRunning: Boolean = false
            private set

        fun start(context: Context, openHistory: Boolean = false) {
            if (!Settings.canDrawOverlays(context)) return
            val intent = Intent(context, FloatingDockService::class.java).apply {
                action = if (openHistory) ACTION_SHOW_HISTORY else ACTION_START
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            context.startService(
                Intent(context, FloatingDockService::class.java).apply { action = ACTION_STOP }
            )
        }

        fun showQuickBubbleFromOutside(context: Context, text: String, sourceLabel: String) {
            if (!Settings.canDrawOverlays(context)) return
            val intent = Intent(context, FloatingDockService::class.java).apply {
                action = ACTION_SHOW_QUICK_BUBBLE
                putExtra(EXTRA_TEXT, text)
                putExtra(EXTRA_SOURCE_LABEL, sourceLabel)
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun triggerClipboardCheckFromOutside(context: Context, sourceLabel: String) {
            if (!Settings.canDrawOverlays(context)) return
            val intent = Intent(context, FloatingDockService::class.java).apply {
                action = ACTION_CHECK_CLIPBOARD
                putExtra(EXTRA_SOURCE_LABEL, sourceLabel)
            }
            ContextCompat.startForegroundService(context, intent)
        }
    }

    private lateinit var windowManager: WindowManager
    private lateinit var themedContext: Context
    private val mainHandler = Handler(Looper.getMainLooper())
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var ballView: View? = null
    private var ballParams: WindowManager.LayoutParams? = null
    private var tvBallCount: TextView? = null

    private var dragPreviewView: View? = null
    private var tvDragHint: TextView? = null
    private var tvDragSnippet: TextView? = null

    private var quickBubbleView: View? = null
    private var quickBubbleAutoHideRunnable: Runnable? = null
    private var quickTranslateJob: Job? = null
    private var activeQuickBubbleSpeakBtn: TextView? = null
    private var activeQuickCardSpeakBtn: TextView? = null
    private var activeQuickCardSpeakIdleLabel: String = "🔊 朗读原文"

    private var panelView: View? = null
    private var adapter: EntriesAdapter? = null
    private var filterStarredOnly = false
    private var searchQuery = ""

    private var clipboardProbeView: View? = null
    private var clipboardCheckRunnable: Runnable? = null

    private val app: WordDockApp
        get() = WordDockApp.instance

    override fun onCreate() {
        super.onCreate()
        isRunning = true
        windowManager = getSystemService(WINDOW_SERVICE) as WindowManager
        themedContext = ContextThemeWrapper(this, R.style.Theme_WordDock)

        ensureNotificationChannel()
        startForeground(NOTIF_ID, buildNotification())

        if (Settings.canDrawOverlays(this)) {
            attachFloatingBall()
        } else {
            stopSelf()
            return
        }

        bindAudioStateListener()

        serviceScope.launch {
            app.store.entriesFlow.collectLatest { entries ->
                tvBallCount?.text = entries.size.toString()
                refreshPanelList(entries)
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_SHOW_HISTORY -> {
                if (Settings.canDrawOverlays(this)) {
                    if (ballView == null) attachFloatingBall()
                    hideQuickBubble()
                    showHistoryPanel()
                }
            }
            ACTION_SHOW_QUICK_BUBBLE -> {
                val text = TextNormalizer.normalize(intent.getStringExtra(EXTRA_TEXT))
                val sourceLabel = intent.getStringExtra(EXTRA_SOURCE_LABEL).orEmpty().ifBlank { "屏幕取词" }
                if (Settings.canDrawOverlays(this) && text.isNotBlank()) {
                    if (ballView == null) attachFloatingBall()
                    showQuickBubble(text, sourceLabel, autoTranslate = false)
                }
            }
            ACTION_CHECK_CLIPBOARD -> {
                val sourceLabel = intent.getStringExtra(EXTRA_SOURCE_LABEL).orEmpty().ifBlank { "剪贴板" }
                if (Settings.canDrawOverlays(this)) {
                    if (ballView == null) attachFloatingBall()
                    scheduleClipboardAutoBubble(sourceLabel)
                }
            }
            else -> {
                if (Settings.canDrawOverlays(this) && ballView == null) {
                    attachFloatingBall()
                }
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        isRunning = false
        clipboardCheckRunnable?.let { mainHandler.removeCallbacks(it) }
        clipboardCheckRunnable = null
        removeClipboardProbe()
        hideDragPreview()
        hideQuickBubble()
        hideHistoryPanel()
        detachFloatingBall()
        app.audioPlayer.setStateListener(null)
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun bindAudioStateListener() {
        app.audioPlayer.setStateListener { tag, _ ->
            mainHandler.post {
                adapter?.setPlaying(tag)
                activeQuickBubbleSpeakBtn?.text =
                    if (tag == QUICK_BUBBLE_SPEAK_TAG) "⏹ 停止" else "🔊 朗读"
                activeQuickCardSpeakBtn?.text =
                    if (tag == QUICK_BUBBLE_SPEAK_TAG) "⏹ 停止朗读" else activeQuickCardSpeakIdleLabel
            }
        }
    }

    private fun overlayType(): Int =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

    // -------------------------------------------------------------------------
    // Floating Ball (Tap = History, Long-Press = Clipboard Translate, Drag = Screen Capture / Snap)
    // -------------------------------------------------------------------------

    private fun attachFloatingBall() {
        if (ballView != null) return
        val dm = resources.displayMetrics
        val settings = app.store.getSettings()
        val startX = if (settings.ballSide == "left") 0 else dm.widthPixels
        val startY = (dm.heightPixels * settings.ballYFraction).toInt()

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = startX
            y = startY
        }

        val view = LayoutInflater.from(themedContext).inflate(R.layout.overlay_floating_ball, null)
        tvBallCount = view.findViewById(R.id.tvBallCount)
        tvBallCount?.text = app.store.getEntries().size.toString()

        var downRawX = 0f
        var downRawY = 0f
        var startParamX = 0
        var startParamY = 0
        var originX = startX
        var originY = startY
        var moved = false
        var longPressTriggered = false
        var dragCapturedText: String? = null
        var dragCapturedSource: String? = null
        var lastHitTestAt = 0L

        val touchSlop = (10 * dm.density).toInt()
        val edgeMargin = (46 * dm.density).toInt()

        val longPressRunnable = Runnable {
            if (!moved) {
                longPressTriggered = true
                view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                readClipboardViaFocusedProbe { clip ->
                    if (clip.isNotBlank() && TextNormalizer.hasTranslatableEnglish(clip)) {
                        showQuickBubble(clip, "剪贴板", autoTranslate = true)
                    } else if (clip.isNotBlank()) {
                        showQuickBubble(clip, "剪贴板", autoTranslate = true)
                    } else {
                        Toast.makeText(
                            this@FloatingDockService,
                            "剪贴板里还没有文字，复制英文后长按悬浮球即可直接翻译",
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            }
        }

        view.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    downRawX = event.rawX
                    downRawY = event.rawY
                    startParamX = params.x
                    startParamY = params.y
                    originX = params.x
                    originY = params.y
                    moved = false
                    longPressTriggered = false
                    dragCapturedText = null
                    dragCapturedSource = null
                    lastHitTestAt = 0L
                    mainHandler.removeCallbacks(longPressRunnable)
                    mainHandler.postDelayed(longPressRunnable, 480L)
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    if (longPressTriggered) return@setOnTouchListener true
                    val dx = (event.rawX - downRawX).toInt()
                    val dy = (event.rawY - downRawY).toInt()
                    if (!moved && (abs(dx) > touchSlop || abs(dy) > touchSlop)) {
                        moved = true
                        mainHandler.removeCallbacks(longPressRunnable)
                    }
                    if (moved) {
                        params.x = (startParamX + dx).coerceIn(0, (dm.widthPixels - view.width).coerceAtLeast(0))
                        params.y = (startParamY + dy).coerceIn(
                            (44 * dm.density).toInt(),
                            (dm.heightPixels - view.height - (44 * dm.density).toInt()).coerceAtLeast(0)
                        )
                        runCatching { windowManager.updateViewLayout(view, params) }

                        // Drag-to-capture when AccessibilityService is active and ball is pulled away from screen edge
                        val a11y = WordDockAccessibilityService.instance
                        if (a11y != null) {
                            val centerX = params.x + view.width / 2
                            val centerY = params.y + view.height / 2
                            if (centerX in edgeMargin..(dm.widthPixels - edgeMargin)) {
                                showDragPreview()
                                val now = System.currentTimeMillis()
                                if (now - lastHitTestAt >= 90L) {
                                    lastHitTestAt = now
                                    val hit = a11y.findEnglishTextAt(centerX, centerY)
                                    if (hit != null) {
                                        if (dragCapturedText == null) {
                                            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                                        }
                                        dragCapturedText = hit.first
                                        dragCapturedSource = hit.second
                                        view.setBackgroundResource(R.drawable.bg_floating_ball_active)
                                        updateDragPreview("松手查词 · ${hit.second}", hit.first)
                                    } else {
                                        dragCapturedText = null
                                        dragCapturedSource = null
                                        view.setBackgroundResource(R.drawable.bg_floating_ball)
                                        updateDragPreview("移到英文或中文段落上松手即可查词", null)
                                    }
                                }
                            } else {
                                dragCapturedText = null
                                dragCapturedSource = null
                                view.setBackgroundResource(R.drawable.bg_floating_ball)
                                hideDragPreview()
                            }
                        }
                    }
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    mainHandler.removeCallbacks(longPressRunnable)
                    hideDragPreview()
                    view.setBackgroundResource(R.drawable.bg_floating_ball)

                    if (longPressTriggered) return@setOnTouchListener true

                    if (!moved) {
                        hideQuickBubble()
                        showHistoryPanel()
                    } else if (dragCapturedText != null) {
                        // Snap floating ball back to its parked edge so drag-capture doesn't disturb user layout
                        params.x = originX
                        params.y = originY
                        runCatching { windowManager.updateViewLayout(view, params) }
                        showQuickBubble(
                            text = dragCapturedText!!,
                            sourceLabel = dragCapturedSource ?: "屏幕取词",
                            autoTranslate = true
                        )
                    } else {
                        val snapLeft = (params.x + view.width / 2) < dm.widthPixels / 2
                        params.x = if (snapLeft) 0 else (dm.widthPixels - view.width).coerceAtLeast(0)
                        runCatching { windowManager.updateViewLayout(view, params) }
                        val yFrac = params.y.toFloat() / dm.heightPixels.coerceAtLeast(1)
                        app.store.updateSettings {
                            it.copy(ballSide = if (snapLeft) "left" else "right", ballYFraction = yFrac)
                        }
                    }
                    true
                }
                else -> false
            }
        }

        ballView = view
        ballParams = params
        runCatching { windowManager.addView(view, params) }
    }

    private fun detachFloatingBall() {
        ballView?.let { v ->
            runCatching { windowManager.removeView(v) }
        }
        ballView = null
        ballParams = null
        tvBallCount = null
    }

    // -------------------------------------------------------------------------
    // Top Drag-to-Capture Live Preview Banner
    // -------------------------------------------------------------------------

    private fun showDragPreview() {
        if (dragPreviewView != null) return
        val dm = resources.displayMetrics
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = (52 * dm.density).toInt()
        }
        val view = LayoutInflater.from(themedContext).inflate(R.layout.overlay_drag_preview, null)
        tvDragHint = view.findViewById(R.id.tvDragHint)
        tvDragSnippet = view.findViewById(R.id.tvDragSnippet)
        dragPreviewView = view
        runCatching { windowManager.addView(view, params) }
    }

    private fun updateDragPreview(hint: String, snippet: String?) {
        tvDragHint?.text = hint
        if (!snippet.isNullOrBlank()) {
            tvDragSnippet?.text = snippet
            tvDragSnippet?.visibility = View.VISIBLE
        } else {
            tvDragSnippet?.visibility = View.GONE
        }
    }

    private fun hideDragPreview() {
        dragPreviewView?.let { v ->
            runCatching { windowManager.removeView(v) }
        }
        dragPreviewView = null
        tvDragHint = null
        tvDragSnippet = null
    }

    // -------------------------------------------------------------------------
    // Inline Floating Quick Pill & Result Card (over X / WeChat / Chrome / Kindle)
    // -------------------------------------------------------------------------

    private fun showQuickBubble(text: String, sourceLabel: String, autoTranslate: Boolean) {
        val cleanText = TextNormalizer.normalize(text)
        if (cleanText.isBlank()) return

        hideHistoryPanel()
        hideQuickBubble()
        bindAudioStateListener()

        val dm = resources.displayMetrics
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            y = (dm.heightPixels * 0.12f).toInt()
        }

        val view = LayoutInflater.from(themedContext).inflate(R.layout.overlay_quick_bubble, null)
        val pillContainer = view.findViewById<View>(R.id.quickPillContainer)
        val cardContainer = view.findViewById<View>(R.id.quickCardContainer)
        val btnBubbleTranslate = view.findViewById<TextView>(R.id.btnBubbleTranslate)
        val dividerBubbleSpeak = view.findViewById<View>(R.id.dividerBubbleSpeak)
        val btnBubbleSpeak = view.findViewById<TextView>(R.id.btnBubbleSpeak)
        val btnBubbleDismiss = view.findViewById<TextView>(R.id.btnBubbleDismiss)

        val tvQuickSource = view.findViewById<TextView>(R.id.tvQuickSource)
        val tvQuickBadge = view.findViewById<TextView>(R.id.tvQuickBadge)
        val btnQuickCardClose = view.findViewById<ImageButton>(R.id.btnQuickCardClose)
        val quickProgress = view.findViewById<ProgressBar>(R.id.quickProgress)
        val tvQuickTranslation = view.findViewById<TextView>(R.id.tvQuickTranslation)
        val tvQuickOriginal = view.findViewById<TextView>(R.id.tvQuickOriginal)
        val btnQuickHistory = view.findViewById<TextView>(R.id.btnQuickHistory)
        val btnQuickCopy = view.findViewById<TextView>(R.id.btnQuickCopy)
        val btnQuickSpeak = view.findViewById<TextView>(R.id.btnQuickSpeak)

        val settings = app.store.getSettings()
        val (srcLang, dstLang) = LanguageRegistry.resolveCaptureTargetLanguage(cleanText, settings)
        val nativeSource = LanguageRegistry.sameFamily(srcLang, settings.nativeLanguage)
        val dstInfo = LanguageRegistry.getInfo(dstLang)
        activeQuickCardSpeakIdleLabel = if (nativeSource) "🔊 朗读${dstInfo.shortLabel}" else "🔊 朗读原文"
        if (nativeSource) {
            dividerBubbleSpeak.visibility = View.GONE
            btnBubbleSpeak.visibility = View.GONE
            btnQuickCopy.text = "复制${dstInfo.shortLabel}"
            btnQuickSpeak.text = activeQuickCardSpeakIdleLabel
        }

        activeQuickBubbleSpeakBtn = btnBubbleSpeak
        activeQuickCardSpeakBtn = btnQuickSpeak
        var currentTranslation = ""

        view.setOnTouchListener { _, event ->
            if (event.action == MotionEvent.ACTION_OUTSIDE) {
                hideQuickBubble()
                true
            } else {
                false
            }
        }

        // Also allow swiping the floating quick result card right to dismiss
        var cardDownX = 0f
        var cardDownY = 0f
        var cardSwiping = false
        val cardSlop = (12 * dm.density)
        cardContainer.setOnTouchListener { v, ev ->
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    cardDownX = ev.rawX
                    cardDownY = ev.rawY
                    cardSwiping = false
                    false
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = ev.rawX - cardDownX
                    val dy = ev.rawY - cardDownY
                    if (!cardSwiping && dx > cardSlop && dx > abs(dy) * 1.5f) {
                        cardSwiping = true
                    }
                    if (cardSwiping) {
                        v.translationX = dx.coerceAtLeast(0f)
                        v.alpha = (1f - (dx / v.width.coerceAtLeast(1)) * 0.65f).coerceIn(0.25f, 1f)
                        true
                    } else {
                        false
                    }
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    if (!cardSwiping) return@setOnTouchListener false
                    val dx = (ev.rawX - cardDownX).coerceAtLeast(0f)
                    cardSwiping = false
                    if (dx > v.width * 0.25f) {
                        v.animate().translationX(v.width.toFloat() + 60f).alpha(0f).setDuration(150L)
                            .withEndAction { hideQuickBubble() }.start()
                    } else {
                        v.animate().translationX(0f).alpha(1f).setDuration(140L).start()
                    }
                    true
                }
                else -> false
            }
        }

        fun cancelAutoHide() {
            quickBubbleAutoHideRunnable?.let { mainHandler.removeCallbacks(it) }
            quickBubbleAutoHideRunnable = null
        }

        fun expandAndTranslate() {
            cancelAutoHide()
            pillContainer.visibility = View.GONE
            cardContainer.visibility = View.VISIBLE
            tvQuickSource.text = sourceLabel
            tvQuickOriginal.text = cleanText
            tvQuickBadge.text = "翻译中…"
            tvQuickTranslation.text = "正在翻译并收入词坞…"
            quickProgress.visibility = View.VISIBLE
            btnQuickCopy.visibility = View.GONE

            quickTranslateJob?.cancel()
            quickTranslateJob = serviceScope.launch {
                val (entry, duplicate) = app.captureAndTranslate(
                    cleanText,
                    WordSource(app = "overlay", label = sourceLabel)
                )
                quickProgress.visibility = View.GONE
                if (entry.status == WordEntry.STATUS_DONE) {
                    currentTranslation = entry.translation
                    tvQuickBadge.text = if (duplicate) "已在词坞" else "已存入"
                    tvQuickTranslation.text = entry.translation
                    btnQuickCopy.visibility = View.VISIBLE
                } else {
                    tvQuickBadge.text = "翻译失败"
                    tvQuickTranslation.text = entry.error.ifBlank { "翻译失败，请稍后重试" }
                    btnQuickCopy.visibility = View.GONE
                }
            }
        }

        btnBubbleTranslate.setOnClickListener { expandAndTranslate() }
        btnBubbleDismiss.setOnClickListener { hideQuickBubble() }
        btnQuickCardClose.setOnClickListener { hideQuickBubble() }

        val speakClick = View.OnClickListener {
            cancelAutoHide()
            val resolved = LanguageRegistry.resolveSpeakTarget(
                cleanText,
                currentTranslation,
                srcLang,
                dstLang,
                currentTranslation.isNotBlank(),
                settings.nativeLanguage
            )
            if (resolved == null) {
                Toast.makeText(this@FloatingDockService, "译文生成后即可朗读外语", Toast.LENGTH_SHORT).show()
                return@OnClickListener
            }
            serviceScope.launch {
                app.speakText(QUICK_BUBBLE_SPEAK_TAG, resolved.first, langCode = resolved.second) { msg ->
                    Toast.makeText(this@FloatingDockService, msg, Toast.LENGTH_SHORT).show()
                }
            }
        }
        btnBubbleSpeak.setOnClickListener(speakClick)
        btnQuickSpeak.setOnClickListener(speakClick)

        btnQuickCopy.setOnClickListener {
            if (currentTranslation.isNotBlank()) {
                copyToClipboard(currentTranslation)
                Toast.makeText(this, if (nativeSource) "已复制${dstInfo.shortLabel}" else "已复制译文", Toast.LENGTH_SHORT).show()
            }
        }

        btnQuickHistory.setOnClickListener {
            hideQuickBubble()
            showHistoryPanel()
        }

        quickBubbleView = view
        runCatching { windowManager.addView(view, params) }

        if (autoTranslate) {
            expandAndTranslate()
        } else {
            val hideRunnable = Runnable { hideQuickBubble() }
            quickBubbleAutoHideRunnable = hideRunnable
            mainHandler.postDelayed(hideRunnable, 10_000L)
        }
    }

    private fun hideQuickBubble() {
        quickBubbleAutoHideRunnable?.let { mainHandler.removeCallbacks(it) }
        quickBubbleAutoHideRunnable = null
        quickTranslateJob?.cancel()
        quickTranslateJob = null
        activeQuickBubbleSpeakBtn = null
        activeQuickCardSpeakBtn = null
        if (app.audioPlayer.isPlaying(QUICK_BUBBLE_SPEAK_TAG)) {
            app.audioPlayer.stop()
        }
        quickBubbleView?.let { v ->
            runCatching { windowManager.removeView(v) }
        }
        quickBubbleView = null
    }

    // -------------------------------------------------------------------------
    // Android 10-15 Focused Clipboard Probe (for "Copy / 复制" in X & WeChat + Long-Press)
    // -------------------------------------------------------------------------

    private fun scheduleClipboardAutoBubble(sourceLabel: String) {
        clipboardCheckRunnable?.let { mainHandler.removeCallbacks(it) }
        val runnable = Runnable {
            readClipboardViaFocusedProbe { clip ->
                val nativeLang = app.store.getSettings().nativeLanguage
                val fresh = app.clipboardAutoTrigger.consumeIfNew(clip, nativeLang)
                    ?: return@readClipboardViaFocusedProbe
                showQuickBubble(fresh, sourceLabel, autoTranslate = true)
            }
        }
        clipboardCheckRunnable = runnable
        // Wait briefly so X/WeChat finishes committing the copied text to ClipboardManager
        mainHandler.postDelayed(runnable, 220L)
    }

    private fun readClipboardViaFocusedProbe(onResult: (String) -> Unit) {
        if (panelView != null) {
            onResult(readClipboardText())
            return
        }
        removeClipboardProbe()
        var finished = false
        var timeoutRunnable: Runnable? = null

        fun finishRead() {
            if (finished) return
            finished = true
            timeoutRunnable?.let { mainHandler.removeCallbacks(it) }
            val text = readClipboardText()
            removeClipboardProbe()
            onResult(text)
        }

        val probe = object : View(themedContext) {
            override fun onWindowFocusChanged(hasWindowFocus: Boolean) {
                super.onWindowFocusChanged(hasWindowFocus)
                if (hasWindowFocus) {
                    post { finishRead() }
                }
            }
        }

        val params = WindowManager.LayoutParams(
            1,
            1,
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = 0
            y = 0
        }

        clipboardProbeView = probe
        val added = runCatching { windowManager.addView(probe, params) }.isSuccess
        if (!added) {
            clipboardProbeView = null
            onResult(readClipboardText())
            return
        }

        timeoutRunnable = Runnable { finishRead() }
        mainHandler.postDelayed(timeoutRunnable!!, 260L)
    }

    private fun removeClipboardProbe() {
        clipboardProbeView?.let { v ->
            runCatching { windowManager.removeView(v) }
        }
        clipboardProbeView = null
    }

    // -------------------------------------------------------------------------
    // History Overlay Panel (with auto-detected clipboard English banner)
    // -------------------------------------------------------------------------

    private fun showHistoryPanel() {
        if (panelView != null) return
        ballView?.visibility = View.GONE
        bindAudioStateListener()

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            overlayType(),
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_DIM_BEHIND,
            PixelFormat.TRANSLUCENT
        ).apply {
            dimAmount = 0.35f
            softInputMode = WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
        }

        val view = LayoutInflater.from(themedContext).inflate(R.layout.overlay_history_panel, null)
        val swipeRoot = view.findViewById<SwipeRightDismissLayout>(R.id.swipeDismissRoot)
        val scrim = view.findViewById<View>(R.id.overlayScrim)
        val sheet = view.findViewById<View>(R.id.overlaySheet)
        val btnClose = view.findViewById<ImageButton>(R.id.btnCloseOverlay)
        val btnSettings = view.findViewById<ImageButton>(R.id.btnOpenSettings)
        val btnPasteTranslate = view.findViewById<TextView>(R.id.btnPasteTranslate)
        val etQuickInput = view.findViewById<EditText>(R.id.etQuickInput)
        val spQuickTargetLang = view.findViewById<Spinner>(R.id.spQuickTargetLang)
        val btnQuickSend = view.findViewById<TextView>(R.id.btnQuickSend)
        val etSearch = view.findViewById<EditText>(R.id.etSearch)
        val chipAll = view.findViewById<TextView>(R.id.chipAll)
        val chipStarred = view.findViewById<TextView>(R.id.chipStarred)
        val rvEntries = view.findViewById<RecyclerView>(R.id.rvEntries)

        swipeRoot.targetSheet = sheet
        swipeRoot.scrimView = scrim
        swipeRoot.onDismiss = { hideHistoryPanel() }

        val langs = LanguageRegistry.SUPPORTED_LANGUAGES
        val langAdapter = ArrayAdapter(
            themedContext,
            android.R.layout.simple_spinner_dropdown_item,
            langs.map { it.spinnerLabel() }
        )
        spQuickTargetLang.adapter = langAdapter
        var selectedTargetLang = app.store.getSettings().composeTargetLanguage
        spQuickTargetLang.setSelection(
            langs.indexOfFirst { it.code == selectedTargetLang }.coerceAtLeast(0),
            false
        )
        spQuickTargetLang.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, v: View?, pos: Int, id: Long) {
                val chosen = langs[pos].code
                if (chosen != selectedTargetLang) {
                    selectedTargetLang = chosen
                    app.store.updateSettings { it.copy(composeTargetLanguage = chosen) }
                }
            }
            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }

        val entriesAdapter = EntriesAdapter(
            onSpeak = { entry ->
                val nativeLang = app.store.getSettings().nativeLanguage
                val resolved = LanguageRegistry.resolveSpeakTarget(
                    entry.text,
                    entry.translation,
                    entry.sourceLang,
                    entry.targetLang,
                    entry.status == WordEntry.STATUS_DONE,
                    nativeLang
                )
                if (resolved == null) {
                    Toast.makeText(this@FloatingDockService, "译文生成后即可朗读外语", Toast.LENGTH_SHORT).show()
                    return@EntriesAdapter
                }
                serviceScope.launch {
                    app.speakText(entry.id, resolved.first, langCode = resolved.second) { msg ->
                        Toast.makeText(this@FloatingDockService, msg, Toast.LENGTH_SHORT).show()
                    }
                }
            },
            onStar = { entry -> app.store.toggleStar(entry.id) },
            onCopy = { entry ->
                copyToClipboard(entry.translation)
                val nativeLang = app.store.getSettings().nativeLanguage
                val srcLang = entry.sourceLang.ifBlank { LanguageRegistry.detectLanguage(entry.text) }
                val nativeSource = LanguageRegistry.sameFamily(srcLang, nativeLang)
                val dstShort = entry.targetLang.takeIf { it.isNotBlank() }?.let { LanguageRegistry.getInfo(it).shortLabel }
                val msg = if (nativeSource && dstShort != null) "已复制$dstShort" else "已复制译文"
                Toast.makeText(this, msg, Toast.LENGTH_SHORT).show()
            },
            onRetry = { entry ->
                app.retryEntryAsync(entry.id)
                Toast.makeText(this, "正在重新翻译…", Toast.LENGTH_SHORT).show()
            },
            onDelete = { entry ->
                if (app.audioPlayer.isPlaying(entry.id)) app.audioPlayer.stop()
                app.store.deleteEntry(entry.id)
            }
        )
        adapter = entriesAdapter
        rvEntries.layoutManager = LinearLayoutManager(themedContext)
        rvEntries.adapter = entriesAdapter

        scrim.setOnClickListener { hideHistoryPanel() }
        btnClose.setOnClickListener { hideHistoryPanel() }
        btnSettings.setOnClickListener {
            hideHistoryPanel()
            val intent = Intent(this, SettingsActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        }

        fun submitQuickInput() {
            val raw = TextNormalizer.normalize(etQuickInput.text)
            if (raw.isEmpty() || !TextNormalizer.hasTranslatableText(raw)) {
                Toast.makeText(this, "请输入要翻译的文字", Toast.LENGTH_SHORT).show()
                return
            }
            etQuickInput.setText("")
            val targetInfo = LanguageRegistry.getInfo(selectedTargetLang)
            if (searchQuery.isNotEmpty() || filterStarredOnly) {
                searchQuery = ""
                filterStarredOnly = false
                etSearch.setText("")
            }
            serviceScope.launch {
                app.captureAndTranslate(
                    raw,
                    WordSource(app = "overlay", label = "译为${targetInfo.shortLabel}"),
                    targetLangOverride = selectedTargetLang
                )
                rvEntries.scrollToPosition(0)
            }
        }

        etQuickInput.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEND || actionId == EditorInfo.IME_ACTION_DONE) {
                submitQuickInput()
                true
            } else {
                false
            }
        }
        btnQuickSend.setOnClickListener { submitQuickInput() }

        btnPasteTranslate.setOnClickListener {
            val clipText = readClipboardText()
            if (clipText.isBlank()) {
                Toast.makeText(this, "剪贴板里没有可翻译的文字", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            app.clipboardAutoTrigger.markHandled(clipText)
            serviceScope.launch {
                Toast.makeText(this@FloatingDockService, "正在翻译剪贴板内容…", Toast.LENGTH_SHORT).show()
                app.captureAndTranslate(clipText, WordSource(app = "clipboard", label = "剪贴板"))
            }
        }

        etSearch.addTextChangedListener(object : TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) {}
            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                searchQuery = s?.toString().orEmpty()
                refreshPanelList(app.store.getEntries())
            }
            override fun afterTextChanged(s: Editable?) {}
        })

        fun updateChipStyles() {
            chipAll.setBackgroundResource(if (!filterStarredOnly) R.drawable.bg_chip_active else R.drawable.bg_chip_idle)
            chipAll.setTextColor(
                ContextCompat.getColor(themedContext, if (!filterStarredOnly) R.color.wd_paper else R.color.wd_ink_soft)
            )
            chipStarred.setBackgroundResource(if (filterStarredOnly) R.drawable.bg_chip_active else R.drawable.bg_chip_idle)
            chipStarred.setTextColor(
                ContextCompat.getColor(themedContext, if (filterStarredOnly) R.color.wd_paper else R.color.wd_ink_soft)
            )
        }
        chipAll.setOnClickListener {
            filterStarredOnly = false
            updateChipStyles()
            refreshPanelList(app.store.getEntries())
        }
        chipStarred.setOnClickListener {
            filterStarredOnly = true
            updateChipStyles()
            refreshPanelList(app.store.getEntries())
        }
        updateChipStyles()

        panelView = view
        runCatching { windowManager.addView(view, params) }
        refreshPanelList(app.store.getEntries())

        // Once the focusable history panel attaches, auto-translate newly copied foreign text immediately
        view.postDelayed({
            if (panelView !== view) return@postDelayed
            val nativeLang = app.store.getSettings().nativeLanguage
            val freshClip = app.clipboardAutoTrigger.consumeIfNew(readClipboardText(), nativeLang)
                ?: return@postDelayed
            serviceScope.launch {
                app.captureAndTranslate(freshClip, WordSource(app = "clipboard", label = "剪贴板"))
                rvEntries.scrollToPosition(0)
            }
        }, 140L)
    }

    private fun hideHistoryPanel() {
        panelView?.let { v ->
            runCatching { windowManager.removeView(v) }
        }
        panelView = null
        adapter = null
        searchQuery = ""
        filterStarredOnly = false
        ballView?.visibility = View.VISIBLE
    }

    private fun refreshPanelList(allEntries: List<WordEntry>) {
        val view = panelView ?: return
        val entriesAdapter = adapter ?: return
        val q = searchQuery.trim().lowercase()
        val starredCount = allEntries.count { it.starred }
        val filtered = allEntries.filter { entry ->
            if (filterStarredOnly && !entry.starred) return@filter false
            if (q.isNotEmpty()) {
                val hay = "${entry.text}\n${entry.translation}\n${entry.source.label}".lowercase()
                if (!hay.contains(q)) return@filter false
            }
            true
        }

        view.findViewById<TextView>(R.id.chipAll)?.text = "全部 ${allEntries.size}"
        view.findViewById<TextView>(R.id.chipStarred)?.text = "收藏 $starredCount"
        view.findViewById<TextView>(R.id.tvEmptyState)?.visibility =
            if (filtered.isEmpty()) View.VISIBLE else View.GONE

        entriesAdapter.submit(filtered, app.audioPlayer.currentTag)
    }

    private fun copyToClipboard(text: String) {
        app.clipboardAutoTrigger.markHandled(text)
        val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
        cm.setPrimaryClip(ClipData.newPlainText("WordDock", text))
    }

    private fun readClipboardText(): String {
        val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
        val clip = cm.primaryClip ?: return ""
        if (clip.itemCount == 0) return ""
        return TextNormalizer.normalize(clip.getItemAt(0).coerceToText(this))
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            val ch = NotificationChannel(
                CHANNEL_ID,
                "词坞悬浮球服务",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "保持词坞悬浮球常驻，支持拖动取词、自动浮框与历史词本"
                setShowBadge(false)
            }
            nm.createNotificationChannel(ch)
        }
    }

    private fun buildNotification(): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, FloatingDockService::class.java).apply { action = ACTION_STOP },
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_worddock_notif)
            .setContentTitle("词坞 WordDock 运行中")
            .setContentText("点击悬浮球看历史 · 拖动到英文上松手查词 · 长按翻译剪贴板")
            .setOngoing(true)
            .setContentIntent(openIntent)
            .addAction(0, "关闭悬浮球", stopIntent)
            .build()
    }
}
