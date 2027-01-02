package com.worddock.android.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.ImageButton
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import com.worddock.android.R
import com.worddock.android.WordDockApp
import com.worddock.android.data.LanguageRegistry
import com.worddock.android.data.TextNormalizer
import com.worddock.android.model.WordEntry
import com.worddock.android.model.WordSource
import com.worddock.android.overlay.FloatingDockService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Translucent popup card launched directly from Android's system text selection menu
 * (ACTION_PROCESS_TEXT -> "词坞翻译") or Share sheet (ACTION_SEND -> "发送到词坞").
 */
class TranslateTextActivity : AppCompatActivity() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val app get() = WordDockApp.instance
    private var currentEntry: WordEntry? = null
    private var selectedText: String = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_popup_translate)

        val raw = when (intent?.action) {
            Intent.ACTION_PROCESS_TEXT -> intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)
            Intent.ACTION_SEND -> intent.getCharSequenceExtra(Intent.EXTRA_TEXT)
            else -> null
        }
        selectedText = TextNormalizer.normalize(raw)
        if (selectedText.isEmpty()) {
            Toast.makeText(this, "没有可翻译的文字", Toast.LENGTH_SHORT).show()
            finish()
            return
        }

        val scrim = findViewById<View>(R.id.popupScrim)
        val tvBadge = findViewById<TextView>(R.id.tvPopupBadge)
        val progress = findViewById<ProgressBar>(R.id.popupProgress)
        val tvTranslation = findViewById<TextView>(R.id.tvPopupTranslation)
        val tvOriginal = findViewById<TextView>(R.id.tvPopupOriginal)
        val btnClose = findViewById<ImageButton>(R.id.btnPopupClose)
        val btnSpeak = findViewById<TextView>(R.id.btnPopupSpeak)
        val btnCopy = findViewById<TextView>(R.id.btnPopupCopy)
        val btnOpenHistory = findViewById<TextView>(R.id.btnPopupHistory)

        tvOriginal.text = selectedText
        tvBadge.text = "翻译中…"
        tvTranslation.text = "正在翻译并收入词坞…"
        progress.visibility = View.VISIBLE

        scrim.setOnClickListener { finish() }
        btnClose.setOnClickListener { finish() }

        val settings = app.store.getSettings()
        val (srcLang, dstLang) = LanguageRegistry.resolveCaptureTargetLanguage(selectedText, settings)
        val nativeSource = LanguageRegistry.sameFamily(srcLang, settings.nativeLanguage)
        val dstInfo = LanguageRegistry.getInfo(dstLang)
        val speakTag = "popup-translate"
        val idleSpeakLabel = if (nativeSource) "🔊 朗读${dstInfo.shortLabel}" else "🔊 朗读原文"
        if (nativeSource) {
            btnCopy.text = "复制${dstInfo.shortLabel}"
            btnSpeak.text = idleSpeakLabel
        }
        app.audioPlayer.setStateListener { tag, _ ->
            runOnUiThread {
                btnSpeak.text = if (tag == speakTag) "⏹ 停止朗读" else idleSpeakLabel
            }
        }

        btnSpeak.setOnClickListener {
            val resolved = LanguageRegistry.resolveSpeakTarget(
                selectedText,
                currentEntry?.translation.orEmpty(),
                srcLang,
                dstLang,
                currentEntry?.status == WordEntry.STATUS_DONE,
                settings.nativeLanguage
            )
            if (resolved == null) {
                Toast.makeText(this@TranslateTextActivity, "译文生成后即可朗读外语", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            scope.launch {
                app.speakText(speakTag, resolved.first, langCode = resolved.second) { msg ->
                    Toast.makeText(this@TranslateTextActivity, msg, Toast.LENGTH_SHORT).show()
                }
            }
        }

        btnCopy.setOnClickListener {
            val trans = currentEntry?.translation.orEmpty()
            if (trans.isNotBlank()) {
                app.clipboardAutoTrigger.markHandled(trans)
                val cm = getSystemService(CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("WordDock", trans))
                Toast.makeText(this, if (nativeSource) "已复制${dstInfo.shortLabel}" else "已复制译文", Toast.LENGTH_SHORT).show()
            }
        }

        btnOpenHistory.setOnClickListener {
            if (Settings.canDrawOverlays(this)) {
                FloatingDockService.start(this, openHistory = true)
            } else {
                startActivity(Intent(this, MainActivity::class.java))
            }
            finish()
        }

        val sourceLabel = if (intent?.action == Intent.ACTION_SEND) "系统分享" else "划词翻译"
        scope.launch {
            val (entry, duplicate) = app.captureAndTranslate(
                selectedText,
                WordSource(app = "system", label = sourceLabel)
            )
            currentEntry = entry
            progress.visibility = View.GONE
            if (entry.status == WordEntry.STATUS_DONE) {
                tvBadge.text = if (duplicate) "已在词坞" else "已存入"
                tvTranslation.text = entry.translation
                btnCopy.visibility = View.VISIBLE
            } else {
                tvBadge.text = "翻译失败"
                tvTranslation.text = entry.error.ifBlank { "翻译失败，请稍后重试" }
                btnCopy.visibility = View.GONE
            }
        }
    }

    override fun onDestroy() {
        app.audioPlayer.setStateListener(null)
        scope.cancel()
        super.onDestroy()
    }
}
