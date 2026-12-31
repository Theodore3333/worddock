package com.worddock.android.ui

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.ImageButton
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.LinearLayoutManager
import androidx.recyclerview.widget.RecyclerView
import com.worddock.android.R
import com.worddock.android.WordDockApp
import com.worddock.android.model.WordSource
import com.worddock.android.overlay.FloatingDockService
import com.worddock.android.overlay.WordDockAccessibilityService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

class MainActivity : AppCompatActivity() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val app get() = WordDockApp.instance

    private lateinit var tvStatusTitle: TextView
    private lateinit var tvStatusDesc: TextView
    private lateinit var btnFloatingToggle: TextView
    private lateinit var btnMinimizeToBall: TextView
    private lateinit var tvA11yBadge: TextView
    private lateinit var tvA11yDesc: TextView
    private lateinit var btnEnableA11y: TextView
    private lateinit var tvHistoryCount: TextView
    private lateinit var tvEmpty: TextView
    private lateinit var rvEntries: RecyclerView
    private lateinit var adapter: EntriesAdapter

    private val notifPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) {
        tryStartFloatingBall()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        tvStatusTitle = findViewById(R.id.tvStatusTitle)
        tvStatusDesc = findViewById(R.id.tvStatusDesc)
        btnFloatingToggle = findViewById(R.id.btnFloatingToggle)
        btnMinimizeToBall = findViewById(R.id.btnMinimizeToBall)
        tvA11yBadge = findViewById(R.id.tvA11yBadge)
        tvA11yDesc = findViewById(R.id.tvA11yDesc)
        btnEnableA11y = findViewById(R.id.btnEnableA11y)
        tvHistoryCount = findViewById(R.id.tvHistoryCount)
        tvEmpty = findViewById(R.id.tvMainEmpty)
        val btnSettings = findViewById<ImageButton>(R.id.btnMainSettings)
        rvEntries = findViewById(R.id.rvMainEntries)

        adapter = EntriesAdapter(
            onSpeak = { entry ->
                scope.launch {
                    app.speakText(entry.id, entry.text) { msg ->
                        Toast.makeText(this@MainActivity, msg, Toast.LENGTH_SHORT).show()
                    }
                }
            },
            onStar = { entry -> app.store.toggleStar(entry.id) },
            onCopy = { entry ->
                app.clipboardAutoTrigger.markHandled(entry.translation)
                val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("WordDock", entry.translation))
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
        rvEntries.layoutManager = LinearLayoutManager(this)
        rvEntries.adapter = adapter

        btnSettings.setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }

        btnFloatingToggle.setOnClickListener {
            if (!Settings.canDrawOverlays(this)) {
                requestOverlayPermission()
            } else if (FloatingDockService.isRunning) {
                FloatingDockService.stop(this)
                btnFloatingToggle.postDelayed({ refreshStatusCards() }, 200)
            } else {
                requestNotifAndStartBall()
            }
        }

        btnMinimizeToBall.setOnClickListener {
            if (!Settings.canDrawOverlays(this)) {
                requestOverlayPermission()
                return@setOnClickListener
            }
            if (!FloatingDockService.isRunning) {
                FloatingDockService.start(this)
            }
            moveTaskToBack(true)
        }

        btnEnableA11y.setOnClickListener {
            runCatching {
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                Toast.makeText(
                    this,
                    "在「已下载的应用」里找到「词坞快捷取词」并开启即可",
                    Toast.LENGTH_LONG
                ).show()
            }.onFailure {
                Toast.makeText(this, "请前往系统设置 → 无障碍 → 开启「词坞快捷取词」", Toast.LENGTH_LONG).show()
            }
        }

        scope.launch {
            app.store.entriesFlow.collectLatest { entries ->
                tvHistoryCount.text = "共 ${entries.size} 条历史记录"
                tvEmpty.visibility = if (entries.isEmpty()) View.VISIBLE else View.GONE
                adapter.submit(entries, app.audioPlayer.currentTag)
            }
        }

        if (Settings.canDrawOverlays(this) && !FloatingDockService.isRunning) {
            FloatingDockService.start(this)
        }
    }

    override fun onResume() {
        super.onResume()
        app.audioPlayer.setStateListener { tag, _ ->
            runOnUiThread { adapter.setPlaying(tag) }
        }
        if (Settings.canDrawOverlays(this) && !FloatingDockService.isRunning) {
            FloatingDockService.start(this)
        }
        refreshStatusCards()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (!hasFocus) return
        val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
        val clip = cm.primaryClip ?: return
        if (clip.itemCount == 0) return
        val raw = clip.getItemAt(0).coerceToText(this)
        val fresh = app.clipboardAutoTrigger.consumeIfNew(raw) ?: return
        scope.launch {
            app.captureAndTranslate(fresh, WordSource(app = "clipboard", label = "剪贴板"))
            rvEntries.scrollToPosition(0)
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun refreshStatusCards() {
        val granted = Settings.canDrawOverlays(this)
        val running = FloatingDockService.isRunning
        when {
            !granted -> {
                tvStatusTitle.text = "需要开启悬浮窗权限"
                tvStatusDesc.text = "授权后词坞会化作屏幕边缘的墨绿悬浮球；点击看历史、长按翻译剪贴板、拖动可直接屏幕取词。"
                btnFloatingToggle.text = "去开启悬浮窗权限"
                btnMinimizeToBall.visibility = View.GONE
            }
            running -> {
                tvStatusTitle.text = "词坞悬浮球已贴边运行"
                tvStatusDesc.text = "轻点看历史词本 · 长按直接翻译剪贴板 · 拖到任意英文上松手查词。"
                btnFloatingToggle.text = "关闭悬浮球"
                btnMinimizeToBall.visibility = View.VISIBLE
            }
            else -> {
                tvStatusTitle.text = "悬浮球已暂停"
                tvStatusDesc.text = "点击下方按钮重新在屏幕侧边显示词坞悬浮球。"
                btnFloatingToggle.text = "开启词坞悬浮球"
                btnMinimizeToBall.visibility = View.GONE
            }
        }

        val a11yEnabled = WordDockAccessibilityService.isEnabled(this)
        if (a11yEnabled) {
            tvA11yBadge.text = "已开启 ✓"
            tvA11yBadge.setBackgroundResource(R.drawable.bg_chip_active)
            tvA11yBadge.setTextColor(ContextCompat.getColor(this, R.color.wd_cream))
            tvA11yDesc.text = "已就绪！在 X、微信、Chrome 里把悬浮球拖到英文上松手即可查词，或划词/点「复制」自动弹深绿浮框。"
            btnEnableA11y.visibility = View.GONE
        } else {
            tvA11yBadge.text = "推荐开启"
            tvA11yBadge.setBackgroundResource(R.drawable.bg_btn_soft)
            tvA11yBadge.setTextColor(ContextCompat.getColor(this, R.color.wd_green))
            tvA11yDesc.text = "开启后：① 把悬浮球拖到 X、微信、Chrome 任意英文上松手即查；② 划词或点「复制」自动弹深绿浮框（无需再点 Chrome 更多菜单）。"
            btnEnableA11y.visibility = View.VISIBLE
        }
    }

    private fun requestOverlayPermission() {
        val intent = Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:$packageName")
        )
        startActivity(intent)
        Toast.makeText(this, "请允许「词坞」显示在其他应用上层", Toast.LENGTH_LONG).show()
    }

    private fun requestNotifAndStartBall() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED
        ) {
            notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            tryStartFloatingBall()
        }
    }

    private fun tryStartFloatingBall() {
        if (Settings.canDrawOverlays(this)) {
            FloatingDockService.start(this)
            btnFloatingToggle.postDelayed({ refreshStatusCards() }, 200)
        }
    }
}
