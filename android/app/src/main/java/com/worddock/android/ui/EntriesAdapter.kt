package com.worddock.android.ui

import android.graphics.Typeface
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageButton
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.recyclerview.widget.RecyclerView
import com.worddock.android.R
import com.worddock.android.WordDockApp
import com.worddock.android.data.LanguageRegistry
import com.worddock.android.data.TextNormalizer
import com.worddock.android.model.WordDockPresets
import com.worddock.android.model.WordEntry
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

class EntriesAdapter(
    private val onSpeak: (WordEntry) -> Unit,
    private val onStar: (WordEntry) -> Unit,
    private val onCopy: (WordEntry) -> Unit,
    private val onRetry: (WordEntry) -> Unit,
    private val onDelete: (WordEntry) -> Unit
) : RecyclerView.Adapter<EntriesAdapter.EntryHolder>() {

    private var items: List<WordEntry> = emptyList()
    private var playingId: String? = null
    private var confirmDeleteId: String? = null
    private val timeFmt = SimpleDateFormat("HH:mm", Locale.getDefault())
    private val dateFmt = SimpleDateFormat("M月d日", Locale.getDefault())

    fun submit(entries: List<WordEntry>, activePlayingId: String?) {
        items = entries
        playingId = activePlayingId
        if (confirmDeleteId != null && entries.none { it.id == confirmDeleteId }) {
            confirmDeleteId = null
        }
        notifyDataSetChanged()
    }

    fun setPlaying(activePlayingId: String?) {
        if (playingId == activePlayingId) return
        playingId = activePlayingId
        notifyDataSetChanged()
    }

    override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): EntryHolder {
        val view = LayoutInflater.from(parent.context).inflate(R.layout.item_word_entry, parent, false)
        return EntryHolder(view)
    }

    override fun getItemCount(): Int = items.size

    override fun onBindViewHolder(holder: EntryHolder, position: Int) {
        val entry = items[position]
        val ctx = holder.itemView.context

        val nativeLang = WordDockApp.instance.store.getSettings().nativeLanguage
        val srcLang = entry.sourceLang.ifBlank { LanguageRegistry.detectLanguage(entry.text) }
        val nativeSource = LanguageRegistry.sameFamily(srcLang, nativeLang)
        holder.tvOriginal.text = entry.text
        if (nativeSource) {
            holder.tvOriginal.typeface = Typeface.DEFAULT_BOLD
            holder.tvOriginal.textSize = 15f
        } else {
            holder.tvOriginal.typeface = Typeface.SERIF
            holder.tvOriginal.textSize = if (TextNormalizer.isSingleWord(entry.text)) 21f else 16f
        }

        when (entry.status) {
            WordEntry.STATUS_DONE -> {
                holder.tvTranslation.text = entry.translation
                if (nativeSource) {
                    holder.tvTranslation.typeface = Typeface.SERIF
                    holder.tvTranslation.textSize = 15.5f
                    holder.tvTranslation.setTextColor(ContextCompat.getColor(ctx, R.color.wd_ink))
                } else {
                    holder.tvTranslation.typeface = Typeface.DEFAULT
                    holder.tvTranslation.textSize = 13.5f
                    holder.tvTranslation.setTextColor(ContextCompat.getColor(ctx, R.color.wd_ink_soft))
                }
                val dstShort = entry.targetLang.takeIf { it.isNotBlank() }?.let { LanguageRegistry.getInfo(it).shortLabel }
                holder.btnCopy.contentDescription = if (nativeSource && dstShort != null) "复制$dstShort" else "复制译文"
                holder.btnCopy.visibility = View.VISIBLE
                holder.btnRetry.visibility = View.GONE
            }
            WordEntry.STATUS_PENDING -> {
                holder.tvTranslation.typeface = Typeface.DEFAULT
                holder.tvTranslation.textSize = 13.5f
                holder.tvTranslation.text = "正在翻译…"
                holder.tvTranslation.setTextColor(ContextCompat.getColor(ctx, R.color.wd_muted))
                holder.btnCopy.visibility = View.GONE
                holder.btnRetry.visibility = View.GONE
            }
            else -> {
                holder.tvTranslation.typeface = Typeface.DEFAULT
                holder.tvTranslation.textSize = 13.5f
                holder.tvTranslation.text = "翻译失败：${entry.error.ifBlank { "请重试" }}"
                holder.tvTranslation.setTextColor(ContextCompat.getColor(ctx, R.color.wd_danger))
                holder.btnCopy.visibility = View.GONE
                holder.btnRetry.visibility = View.VISIBLE
            }
        }

        val engineLabel = WordDockPresets.ENGINE_LABELS[entry.provider] ?: "翻译"
        val sourcePart = entry.source.label.ifBlank { engineLabel }
        holder.tvMeta.text = "$sourcePart · ${formatTime(entry.capturedAt)}"

        val isStarred = entry.starred
        holder.btnStar.setImageResource(if (isStarred) R.drawable.ic_star_filled else R.drawable.ic_star_outline)
        holder.btnStar.setColorFilter(
            ContextCompat.getColor(ctx, if (isStarred) R.color.wd_gold else R.color.wd_muted)
        )

        val isSpeaking = playingId == entry.id
        holder.btnSpeak.setImageResource(if (isSpeaking) R.drawable.ic_stop else R.drawable.ic_volume)
        holder.btnSpeak.setColorFilter(
            ContextCompat.getColor(ctx, if (isSpeaking) R.color.wd_green else R.color.wd_muted)
        )

        val isConfirm = confirmDeleteId == entry.id
        holder.btnDelete.visibility = if (isConfirm) View.GONE else View.VISIBLE
        holder.tvConfirmDelete.visibility = if (isConfirm) View.VISIBLE else View.GONE

        holder.btnSpeak.setOnClickListener { onSpeak(entry) }
        holder.btnStar.setOnClickListener { onStar(entry) }
        holder.btnCopy.setOnClickListener { onCopy(entry) }
        holder.btnRetry.setOnClickListener { onRetry(entry) }
        holder.btnDelete.setOnClickListener {
            confirmDeleteId = entry.id
            notifyDataSetChanged()
        }
        holder.tvConfirmDelete.setOnClickListener {
            confirmDeleteId = null
            onDelete(entry)
        }
    }

    private fun formatTime(ts: Long): String {
        val now = Calendar.getInstance()
        val cal = Calendar.getInstance().apply { timeInMillis = ts }
        val sameDay = now.get(Calendar.YEAR) == cal.get(Calendar.YEAR) &&
            now.get(Calendar.DAY_OF_YEAR) == cal.get(Calendar.DAY_OF_YEAR)
        return if (sameDay) "今天 ${timeFmt.format(Date(ts))}"
        else "${dateFmt.format(Date(ts))} ${timeFmt.format(Date(ts))}"
    }

    class EntryHolder(view: View) : RecyclerView.ViewHolder(view) {
        val tvOriginal: TextView = view.findViewById(R.id.tvOriginal)
        val tvTranslation: TextView = view.findViewById(R.id.tvTranslation)
        val tvMeta: TextView = view.findViewById(R.id.tvMeta)
        val btnStar: ImageButton = view.findViewById(R.id.btnStar)
        val btnSpeak: ImageButton = view.findViewById(R.id.btnSpeak)
        val btnCopy: ImageButton = view.findViewById(R.id.btnCopy)
        val btnRetry: ImageButton = view.findViewById(R.id.btnRetry)
        val btnDelete: ImageButton = view.findViewById(R.id.btnDelete)
        val tvConfirmDelete: TextView = view.findViewById(R.id.tvConfirmDelete)
    }
}
