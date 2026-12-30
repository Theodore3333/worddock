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
import com.worddock.android.overlay.FloatingDockService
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
    private lateinit var tvHistoryCount: TextView
    private lateinit var tvEmpty: TextView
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
        tvHistoryCount = findViewById(R.id.tvHistoryCount)
        tvEmpty = findViewById(R.id.tvMainEmpty)
        val btnSettings = findViewById<ImageButton>(R.id.btnMainSettings)
        val rv = findViewById<RecyclerView>(R.id.rvMainEntries)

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
        rv.layoutManager = LinearLayoutManager(this)
        rv.adapter = adapter

        btnSettings.setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }

        btnFloatingToggle.setOnClickListener {
            if (!Settings.canDrawOverlays(this)) {
                requestOverlayPermission()
            } else if (FloatingDockService.isRunning) {
                FloatingDockService.stop(this)
                btnFloatingToggle.postDelayed({ refreshFloatingState() }, 200)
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

        scope.launch {
            app.store.entriesFlow.collectLatest { entries ->
                tvHistoryCount.text = "共 ${entries.size} 条历史记录"
                tvEmpty.visibility = if (entries.isEmpty()) View.VISIBLE else View.GONE
                adapter.submit(entries, app.audioPlayer.currentTag)
            }
        }

        // Auto-start floating ball when already granted so opening the app immediately brings up the floating button.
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
        refreshFloatingState()
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun refreshFloatingState() {
        val granted = Settings.canDrawOverlays(this)
        val running = FloatingDockService.isRunning
        when {
            !granted -> {
                tvStatusTitle.text = "需要开启悬浮窗权限"
                tvStatusDesc.text = "授权后词坞会化作屏幕边缘的墨绿悬浮球；任意 App 划词也可直接点「词坞翻译 / 词坞朗读」。"
                btnFloatingToggle.text = "去开启悬浮窗权限"
                btnMinimizeToBall.visibility = View.GONE
            }
            running -> {
                tvStatusTitle.text = "词坞悬浮球已贴边运行"
                tvStatusDesc.text = "点击悬浮球即可在任意阅读软件上方查看历史词本；选中英文点击「词坞翻译 / 词坞朗读」自动入本。"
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
            btnFloatingToggle.postDelayed({ refreshFloatingState() }, 200)
        }
    }
}
