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
import android.os.IBinder
import android.provider.Settings
import android.text.Editable
import android.text.TextWatcher
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.EditText
import android.widget.ImageButton
import android.widget.TextView
import android.widget.Toast
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.worddock.android.R
import com.worddock.android.WordDockApp
import com.worddock.android.data.TextNormalizer
import com.worddock.android.model.WordEntry
import com.worddock.android.model.WordSource
import com.worddock.android.ui.EntriesAdapter
import com.worddock.android.ui.MainActivity
import com.worddock.android.ui.SettingsActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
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
        private const val CHANNEL_ID = "worddock_floating_channel"
        private const val NOTIF_ID = 37621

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
    }

    private lateinit var windowManager: WindowManager
    private lateinit var themedContext: Context
    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var ballView: View? = null
    private var ballParams: WindowManager.LayoutParams? = null
    private var tvBallCount: TextView? = null

    private var panelView: View? = null
    private var adapter: EntriesAdapter? = null
    private var filterStarredOnly = false
    private var searchQuery = ""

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
                    showHistoryPanel()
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
        hideHistoryPanel()
        detachFloatingBall()
        serviceScope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun overlayType(): Int =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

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
        var moved = false
        val touchSlop = (10 * dm.density).toInt()

        view.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    downRawX = event.rawX
                    downRawY = event.rawY
                    startParamX = params.x
                    startParamY = params.y
                    moved = false
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    val dx = (event.rawX - downRawX).toInt()
                    val dy = (event.rawY - downRawY).toInt()
                    if (abs(dx) > touchSlop || abs(dy) > touchSlop) moved = true
                    if (moved) {
                        params.x = (startParamX + dx).coerceIn(0, dm.widthPixels - view.width)
                        params.y = (startParamY + dy).coerceIn(
                            (48 * dm.density).toInt(),
                            dm.heightPixels - view.height - (48 * dm.density).toInt()
                        )
                        runCatching { windowManager.updateViewLayout(view, params) }
                    }
                    true
                }
                MotionEvent.ACTION_UP -> {
                    if (!moved) {
                        showHistoryPanel()
                    } else {
                        val snapLeft = (params.x + view.width / 2) < dm.widthPixels / 2
                        params.x = if (snapLeft) 0 else (dm.widthPixels - view.width)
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

    private fun showHistoryPanel() {
        if (panelView != null) return
        ballView?.visibility = View.GONE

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
        val scrim = view.findViewById<View>(R.id.overlayScrim)
        val btnClose = view.findViewById<ImageButton>(R.id.btnCloseOverlay)
        val btnSettings = view.findViewById<ImageButton>(R.id.btnOpenSettings)
        val btnPasteTranslate = view.findViewById<TextView>(R.id.btnPasteTranslate)
        val etQuickInput = view.findViewById<EditText>(R.id.etQuickInput)
        val btnQuickSend = view.findViewById<TextView>(R.id.btnQuickSend)
        val etSearch = view.findViewById<EditText>(R.id.etSearch)
        val chipAll = view.findViewById<TextView>(R.id.chipAll)
        val chipStarred = view.findViewById<TextView>(R.id.chipStarred)
        val rvEntries = view.findViewById<RecyclerView>(R.id.rvEntries)

        val entriesAdapter = EntriesAdapter(
            onSpeak = { entry ->
                serviceScope.launch {
                    app.speakText(entry.id, entry.text) { msg ->
                        Toast.makeText(this@FloatingDockService, msg, Toast.LENGTH_SHORT).show()
                    }
                }
            },
            onStar = { entry -> app.store.toggleStar(entry.id) },
            onCopy = { entry ->
                copyToClipboard(entry.translation)
                Toast.makeText(this, "已复制译文", Toast.LENGTH_SHORT).show()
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

        app.audioPlayer.setStateListener { tag, _ ->
            serviceScope.launch { entriesAdapter.setPlaying(tag) }
        }

        scrim.setOnClickListener { hideHistoryPanel() }
        btnClose.setOnClickListener { hideHistoryPanel() }
        btnSettings.setOnClickListener {
            hideHistoryPanel()
            val intent = Intent(this, SettingsActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        }

        btnQuickSend.setOnClickListener {
            val raw = TextNormalizer.normalize(etQuickInput.text)
            if (raw.isEmpty()) {
                Toast.makeText(this, "请输入或粘贴要翻译的英文", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            etQuickInput.setText("")
            serviceScope.launch {
                app.captureAndTranslate(raw, WordSource(app = "overlay", label = "手动查词"))
            }
        }

        btnPasteTranslate.setOnClickListener {
            val clipText = readClipboardText()
            if (clipText.isBlank()) {
                Toast.makeText(this, "剪贴板里没有可翻译的文字", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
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
                description = "保持词坞悬浮球常驻，随时查看历史翻译与划词查词"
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
            .setContentText("点击屏幕边缘悬浮球查看历史翻译，选中文字可点「词坞翻译 / 词坞朗读」")
            .setOngoing(true)
            .setContentIntent(openIntent)
            .addAction(0, "关闭悬浮球", stopIntent)
            .build()
    }
}
