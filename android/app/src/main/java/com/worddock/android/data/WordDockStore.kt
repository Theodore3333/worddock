package com.worddock.android.data

import com.google.gson.Gson
import com.google.gson.GsonBuilder
import com.worddock.android.model.WordDockSettings
import com.worddock.android.model.WordEntry
import com.worddock.android.model.WordSource
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File
import java.util.UUID

class WordDockStore(private val dataDir: File) {

    private data class EntriesEnvelope(
        val version: Int = 1,
        val entries: List<WordEntry> = emptyList()
    )

    private val gson: Gson = GsonBuilder().setPrettyPrinting().create()
    private val entriesFile = File(dataDir, "entries.json")
    private val settingsFile = File(dataDir, "settings.json")
    private val lock = Any()

    private val _entries = MutableStateFlow<List<WordEntry>>(emptyList())
    val entriesFlow: StateFlow<List<WordEntry>> = _entries.asStateFlow()

    private val _settings = MutableStateFlow(WordDockSettings().normalized())
    val settingsFlow: StateFlow<WordDockSettings> = _settings.asStateFlow()

    init {
        dataDir.mkdirs()
        loadSettings()
        loadEntries()
    }

    fun getEntries(): List<WordEntry> = _entries.value

    fun getEntry(id: String): WordEntry? = _entries.value.firstOrNull { it.id == id }

    fun findByText(text: String): WordEntry? {
        val normalized = TextNormalizer.normalize(text)
        if (normalized.isEmpty()) return null
        return _entries.value.firstOrNull { it.text == normalized }
    }

    fun getSettings(): WordDockSettings = _settings.value

    fun updateSettings(transform: (WordDockSettings) -> WordDockSettings): WordDockSettings {
        synchronized(lock) {
            val next = transform(_settings.value).normalized()
            _settings.value = next
            writeJsonAtomic(settingsFile, next)
            return next
        }
    }

    /**
     * Upsert an entry by normalized text (and targetLang when provided). Returns Pair(entry, isDuplicate).
     */
    fun upsertCapture(
        rawText: String,
        source: WordSource = WordSource(),
        sourceLang: String = "",
        targetLang: String = ""
    ): Pair<WordEntry, Boolean> {
        val text = TextNormalizer.normalize(rawText)
        val now = System.currentTimeMillis()
        synchronized(lock) {
            val existing = _entries.value.firstOrNull {
                it.text == text && (targetLang.isBlank() || it.targetLang.isBlank() || it.targetLang == targetLang)
            }
            if (existing != null) {
                val bumped = existing.copy(
                    capturedAt = now,
                    updatedAt = now,
                    sourceLang = existing.sourceLang.ifBlank { sourceLang },
                    targetLang = existing.targetLang.ifBlank { targetLang },
                    source = if (existing.source.label.isBlank() && source.label.isNotBlank()) source else existing.source
                )
                replaceLocked(bumped)
                return bumped to true
            }
            val created = WordEntry(
                id = UUID.randomUUID().toString(),
                text = text,
                translation = "",
                sourceLang = sourceLang,
                targetLang = targetLang,
                status = WordEntry.STATUS_PENDING,
                error = "",
                provider = _settings.value.engine,
                source = source,
                createdAt = now,
                updatedAt = now,
                capturedAt = now,
                starred = false
            )
            val next = (listOf(created) + _entries.value).sortedByDescending { it.capturedAt }
            _entries.value = next
            saveEntriesLocked(next)
            return created to false
        }
    }

    fun updateEntry(id: String, transform: (WordEntry) -> WordEntry): WordEntry? {
        synchronized(lock) {
            val existing = _entries.value.firstOrNull { it.id == id } ?: return null
            val updated = transform(existing).copy(updatedAt = System.currentTimeMillis())
            replaceLocked(updated)
            return updated
        }
    }

    fun toggleStar(id: String): WordEntry? = updateEntry(id) { it.copy(starred = !it.starred) }

    fun deleteEntry(id: String): Boolean {
        synchronized(lock) {
            val before = _entries.value
            val next = before.filterNot { it.id == id }
            if (next.size == before.size) return false
            _entries.value = next
            saveEntriesLocked(next)
            return true
        }
    }

    private fun replaceLocked(updated: WordEntry) {
        val next = _entries.value
            .map { if (it.id == updated.id) updated else it }
            .sortedByDescending { it.capturedAt }
        _entries.value = next
        saveEntriesLocked(next)
    }

    private fun loadSettings() {
        synchronized(lock) {
            if (!settingsFile.exists()) {
                val defaults = WordDockSettings().normalized()
                _settings.value = defaults
                writeJsonAtomic(settingsFile, defaults)
                return
            }
            val parsed = runCatching {
                gson.fromJson(settingsFile.readText(Charsets.UTF_8), WordDockSettings::class.java)
            }.getOrNull()
            if (parsed == null) {
                backupCorrupt(settingsFile)
                val defaults = WordDockSettings().normalized()
                _settings.value = defaults
                writeJsonAtomic(settingsFile, defaults)
            } else {
                _settings.value = parsed.normalized()
            }
        }
    }

    private fun loadEntries() {
        synchronized(lock) {
            if (!entriesFile.exists()) {
                _entries.value = emptyList()
                saveEntriesLocked(emptyList())
                return
            }
            val envelope = runCatching {
                gson.fromJson(entriesFile.readText(Charsets.UTF_8), EntriesEnvelope::class.java)
            }.getOrNull()
            if (envelope == null) {
                backupCorrupt(entriesFile)
                _entries.value = emptyList()
                saveEntriesLocked(emptyList())
                return
            }
            val seen = HashSet<String>()
            val cleaned = envelope.entries.mapNotNull { raw ->
                val text = TextNormalizer.normalize(raw.text)
                if (raw.id.isBlank() || text.isEmpty() || !seen.add(raw.id)) return@mapNotNull null
                val status = when (raw.status) {
                    WordEntry.STATUS_DONE ->
                        if (raw.translation.isBlank()) WordEntry.STATUS_ERROR else WordEntry.STATUS_DONE
                    WordEntry.STATUS_PENDING -> WordEntry.STATUS_ERROR
                    WordEntry.STATUS_ERROR -> WordEntry.STATUS_ERROR
                    else -> WordEntry.STATUS_DONE
                }
                val error = when {
                    status == WordEntry.STATUS_ERROR && raw.error.isBlank() -> "上次翻译未完成，请重试"
                    else -> raw.error.take(400)
                }
                raw.copy(text = text, translation = raw.translation.trim(), status = status, error = error)
            }.sortedByDescending { it.capturedAt }
            _entries.value = cleaned
        }
    }

    private fun saveEntriesLocked(list: List<WordEntry>) {
        writeJsonAtomic(entriesFile, EntriesEnvelope(version = 1, entries = list))
    }

    private fun writeJsonAtomic(file: File, value: Any) {
        dataDir.mkdirs()
        val temp = File(dataDir, "${file.name}.tmp")
        temp.writeText(gson.toJson(value) + "\n", Charsets.UTF_8)
        if (!temp.renameTo(file)) {
            file.writeText(temp.readText(Charsets.UTF_8), Charsets.UTF_8)
            temp.delete()
        }
    }

    private fun backupCorrupt(file: File) {
        runCatching {
            file.renameTo(File(dataDir, "${file.name}.corrupt-${System.currentTimeMillis()}"))
        }
    }
}
