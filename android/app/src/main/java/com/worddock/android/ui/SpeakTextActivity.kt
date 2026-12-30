package com.worddock.android.ui

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.ImageButton
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import com.worddock.android.R
import com.worddock.android.WordDockApp
import com.worddock.android.data.TextNormalizer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Compact floating speech pill launched from Android's text selection menu
 * (ACTION_PROCESS_TEXT -> "词坞朗读").
 */
class SpeakTextActivity : AppCompatActivity() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val app get() = WordDockApp.instance
    private val speakTag = "popup-speak"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_popup_speak)

        val text = TextNormalizer.normalize(intent?.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT))
        if (text.isEmpty()) {
            Toast.makeText(this, "没有可朗读的文字", Toast.LENGTH_SHORT).show()
            finish()
            return
        }

        val scrim = findViewById<View>(R.id.speakScrim)
        val progress = findViewById<ProgressBar>(R.id.speakProgress)
        val tvStatus = findViewById<TextView>(R.id.tvSpeakStatus)
        val tvPreview = findViewById<TextView>(R.id.tvSpeakPreview)
        val btnToggle = findViewById<TextView>(R.id.btnSpeakToggle)
        val btnToTranslate = findViewById<TextView>(R.id.btnSpeakTranslate)
        val btnClose = findViewById<ImageButton>(R.id.btnSpeakClose)

        tvPreview.text = text
        tvStatus.text = "正在合成神经网络人声…"
        progress.visibility = View.VISIBLE

        scrim.setOnClickListener {
            app.audioPlayer.stop()
            finish()
        }
        btnClose.setOnClickListener {
            app.audioPlayer.stop()
            finish()
        }

        app.audioPlayer.setStateListener { tag, playing ->
            runOnUiThread {
                progress.visibility = View.GONE
                if (tag == speakTag && playing) {
                    tvStatus.text = "正在朗读…"
                    btnToggle.text = "⏹ 停止"
                } else {
                    tvStatus.text = "朗读完成"
                    btnToggle.text = "🔊 重听"
                }
            }
        }

        btnToggle.setOnClickListener {
            if (app.audioPlayer.isPlaying(speakTag)) {
                app.audioPlayer.stop()
            } else {
                progress.visibility = View.VISIBLE
                tvStatus.text = "正在合成神经网络人声…"
                scope.launch {
                    app.speakText(speakTag, text) { msg ->
                        Toast.makeText(this@SpeakTextActivity, msg, Toast.LENGTH_SHORT).show()
                    }
                }
            }
        }

        btnToTranslate.setOnClickListener {
            app.audioPlayer.stop()
            startActivity(
                Intent(this, TranslateTextActivity::class.java).apply {
                    action = Intent.ACTION_PROCESS_TEXT
                    putExtra(Intent.EXTRA_PROCESS_TEXT, text)
                }
            )
            finish()
        }

        scope.launch {
            app.speakText(speakTag, text) { msg ->
                Toast.makeText(this@SpeakTextActivity, msg, Toast.LENGTH_SHORT).show()
            }
        }
    }

    override fun onDestroy() {
        app.audioPlayer.setStateListener(null)
        scope.cancel()
        super.onDestroy()
    }
}
