package com.worddock.android.ui

import android.os.Bundle
import android.view.View
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.ImageButton
import android.widget.RadioGroup
import android.widget.SeekBar
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import com.worddock.android.R
import com.worddock.android.WordDockApp
import com.worddock.android.data.LanguageRegistry
import com.worddock.android.model.OpenAiTtsConfig
import com.worddock.android.model.ProviderConfig
import com.worddock.android.model.TtsSettings
import com.worddock.android.model.WordDockPresets
import com.worddock.android.model.WordDockSettings
import com.worddock.android.model.WordEntry
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

class SettingsActivity : AppCompatActivity() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val app get() = WordDockApp.instance
    private var draft: WordDockSettings = WordDockSettings()

    private lateinit var spNativeLanguage: Spinner
    private lateinit var spComposeTargetLanguage: Spinner
    private lateinit var rgTranslate: RadioGroup
    private lateinit var aiFieldsContainer: View
    private lateinit var etBaseUrl: EditText
    private lateinit var etApiKey: EditText
    private lateinit var etModel: EditText
    private lateinit var tvTranslateTestResult: TextView

    private lateinit var rgTts: RadioGroup
    private lateinit var spVoice: Spinner
    private lateinit var voiceContainer: View
    private lateinit var sbRate: SeekBar
    private lateinit var tvRateValue: TextView
    private lateinit var btnPreviewVoice: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_settings)

        draft = app.store.getSettings()

        findViewById<ImageButton>(R.id.btnSettingsBack).setOnClickListener {
            saveDraft()
            finish()
        }

        spNativeLanguage = findViewById(R.id.spNativeLanguage)
        spComposeTargetLanguage = findViewById(R.id.spComposeTargetLanguage)
        rgTranslate = findViewById(R.id.rgTranslateEngine)
        aiFieldsContainer = findViewById(R.id.aiFieldsContainer)
        etBaseUrl = findViewById(R.id.etBaseUrl)
        etApiKey = findViewById(R.id.etApiKey)
        etModel = findViewById(R.id.etModel)
        tvTranslateTestResult = findViewById(R.id.tvTranslateTestResult)
        val btnTestTranslate = findViewById<TextView>(R.id.btnTestTranslate)

        rgTts = findViewById(R.id.rgTtsEngine)
        spVoice = findViewById(R.id.spVoice)
        voiceContainer = findViewById(R.id.voiceContainer)
        sbRate = findViewById(R.id.sbRate)
        tvRateValue = findViewById(R.id.tvRateValue)
        btnPreviewVoice = findViewById(R.id.btnPreviewVoice)
        val btnSave = findViewById<TextView>(R.id.btnSaveSettings)

        bindLanguageSpinners()
        bindTranslateRadio()
        bindTtsRadio()
        bindRateSlider()

        rgTranslate.setOnCheckedChangeListener { _, checkedId ->
            pullAiFieldsIntoDraft()
            draft = draft.copy(
                engine = when (checkedId) {
                    R.id.rbDeepSeek -> WordEntry.ENGINE_DEEPSEEK
                    R.id.rbOpenAi -> WordEntry.ENGINE_OPENAI
                    R.id.rbCustom -> WordEntry.ENGINE_CUSTOM
                    else -> WordEntry.ENGINE_FREE
                }
            )
            refreshAiFields()
        }

        rgTts.setOnCheckedChangeListener { _, checkedId ->
            draft = draft.copy(
                tts = draft.tts.copy(
                    engine = when (checkedId) {
                        R.id.rbTtsOpenAi -> TtsSettings.TTS_OPENAI
                        R.id.rbTtsSystem -> TtsSettings.TTS_SYSTEM
                        else -> TtsSettings.TTS_EDGE
                    }
                )
            )
            refreshVoiceSpinner()
        }

        btnTestTranslate.setOnClickListener {
            saveDraft()
            tvTranslateTestResult.visibility = View.VISIBLE
            tvTranslateTestResult.text = "正在测试当前翻译引擎…"
            scope.launch {
                try {
                    val cfg = app.store.getSettings()
                    val sample = if (cfg.nativeLanguage == "en") {
                        "La bibliothèque silencieuse sentait le vieux papier."
                    } else {
                        "The quiet library smelled of old paper."
                    }
                    val srcLang = if (cfg.nativeLanguage == "en") "fr" else "en"
                    val res = app.translator.translate(sample, cfg, srcLang, cfg.nativeLanguage)
                    tvTranslateTestResult.text = "测试成功：$res"
                } catch (e: Exception) {
                    tvTranslateTestResult.text = "测试失败：${e.message}"
                }
            }
        }

        val previewTag = "settings-preview"
        app.audioPlayer.setStateListener { tag, playing ->
            runOnUiThread {
                btnPreviewVoice.text = if (tag == previewTag && playing) "⏹ 停止试听" else "🎧 试听当前音色"
            }
        }
        btnPreviewVoice.setOnClickListener {
            saveDraft()
            scope.launch {
                app.speakText(
                    previewTag,
                    "The quiet library smelled of old paper and distant rain.",
                    app.store.getSettings()
                ) { msg ->
                    Toast.makeText(this@SettingsActivity, msg, Toast.LENGTH_SHORT).show()
                }
            }
        }

        btnSave.setOnClickListener {
            saveDraft()
            Toast.makeText(this, "设置已保存（仅存本机）", Toast.LENGTH_SHORT).show()
            finish()
        }
    }

    override fun onPause() {
        super.onPause()
        saveDraft()
    }

    override fun onDestroy() {
        app.audioPlayer.setStateListener(null)
        scope.cancel()
        super.onDestroy()
    }

    private fun bindLanguageSpinners() {
        val langs = LanguageRegistry.SUPPORTED_LANGUAGES
        val labels = langs.map { it.spinnerLabel() }

        spNativeLanguage.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, labels)
        spNativeLanguage.setSelection(
            langs.indexOfFirst { it.code == draft.nativeLanguage }.coerceAtLeast(0),
            false
        )
        spNativeLanguage.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, v: View?, pos: Int, id: Long) {
                draft = draft.copy(nativeLanguage = langs[pos].code, languageConfigured = true)
            }
            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }

        spComposeTargetLanguage.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, labels)
        spComposeTargetLanguage.setSelection(
            langs.indexOfFirst { it.code == draft.composeTargetLanguage }.coerceAtLeast(0),
            false
        )
        spComposeTargetLanguage.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, v: View?, pos: Int, id: Long) {
                draft = draft.copy(composeTargetLanguage = langs[pos].code)
            }
            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }
    }

    private fun bindTranslateRadio() {
        rgTranslate.check(
            when (draft.engine) {
                WordEntry.ENGINE_DEEPSEEK -> R.id.rbDeepSeek
                WordEntry.ENGINE_OPENAI -> R.id.rbOpenAi
                WordEntry.ENGINE_CUSTOM -> R.id.rbCustom
                else -> R.id.rbFree
            }
        )
        refreshAiFields()
    }

    private fun refreshAiFields() {
        if (draft.engine == WordEntry.ENGINE_FREE) {
            aiFieldsContainer.visibility = View.GONE
            return
        }
        aiFieldsContainer.visibility = View.VISIBLE
        val cfg = draft.providerFor(draft.engine)
        etBaseUrl.setText(cfg.baseURL)
        etApiKey.setText(cfg.apiKey)
        etModel.setText(cfg.model)
    }

    private fun pullAiFieldsIntoDraft() {
        if (draft.engine == WordEntry.ENGINE_FREE) return
        val updated = ProviderConfig(
            baseURL = etBaseUrl.text.toString().trim(),
            apiKey = etApiKey.text.toString().trim(),
            model = etModel.text.toString().trim()
        )
        draft = when (draft.engine) {
            WordEntry.ENGINE_DEEPSEEK -> draft.copy(deepseek = updated)
            WordEntry.ENGINE_OPENAI -> draft.copy(openai = updated)
            WordEntry.ENGINE_CUSTOM -> draft.copy(custom = updated)
            else -> draft
        }
    }

    private fun bindTtsRadio() {
        rgTts.check(
            when (draft.tts.engine) {
                TtsSettings.TTS_OPENAI -> R.id.rbTtsOpenAi
                TtsSettings.TTS_SYSTEM -> R.id.rbTtsSystem
                else -> R.id.rbTtsEdge
            }
        )
        refreshVoiceSpinner()
    }

    private fun refreshVoiceSpinner() {
        val voices = when (draft.tts.engine) {
            TtsSettings.TTS_EDGE -> WordDockPresets.EDGE_VOICES
            TtsSettings.TTS_OPENAI -> WordDockPresets.OPENAI_VOICES
            else -> emptyList()
        }
        if (voices.isEmpty()) {
            voiceContainer.visibility = View.GONE
            return
        }
        voiceContainer.visibility = View.VISIBLE
        val labels = voices.map { it.label }
        val spinnerAdapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, labels)
        spVoice.adapter = spinnerAdapter

        val currentVoice = if (draft.tts.engine == TtsSettings.TTS_EDGE) {
            draft.tts.edgeVoice
        } else {
            draft.tts.openai.voice
        }
        val selectedIndex = voices.indexOfFirst { it.id == currentVoice }.coerceAtLeast(0)
        spVoice.setSelection(selectedIndex)
        spVoice.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, pos: Int, id: Long) {
                val chosen = voices[pos].id
                draft = if (draft.tts.engine == TtsSettings.TTS_EDGE) {
                    draft.copy(tts = draft.tts.copy(edgeVoice = chosen))
                } else {
                    draft.copy(
                        tts = draft.tts.copy(
                            openai = OpenAiTtsConfig(
                                baseURL = draft.tts.openai.baseURL,
                                apiKey = draft.tts.openai.apiKey,
                                model = draft.tts.openai.model,
                                voice = chosen
                            )
                        )
                    )
                }
            }
            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }
    }

    private fun bindRateSlider() {
        sbRate.max = 20 // 0.60 .. 1.60 step 0.05
        val progress = ((draft.tts.rate - 0.6f) / 0.05f).roundToInt().coerceIn(0, 20)
        sbRate.progress = progress
        tvRateValue.text = formatRate(draft.tts.rate)
        sbRate.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(seekBar: SeekBar?, p: Int, fromUser: Boolean) {
                val rate = 0.6f + p * 0.05f
                draft = draft.copy(tts = draft.tts.copy(rate = rate))
                tvRateValue.text = formatRate(rate)
            }
            override fun onStartTrackingTouch(seekBar: SeekBar?) {}
            override fun onStopTrackingTouch(seekBar: SeekBar?) {}
        })
    }

    private fun formatRate(rate: Float): String =
        String.format("%.2fx", rate).replace("0x", "x")

    private fun saveDraft() {
        pullAiFieldsIntoDraft()
        app.store.updateSettings { draft }
    }
}
