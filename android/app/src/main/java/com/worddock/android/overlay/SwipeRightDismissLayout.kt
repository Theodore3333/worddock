package com.worddock.android.overlay

import android.content.Context
import android.util.AttributeSet
import android.view.MotionEvent
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.widget.FrameLayout
import kotlin.math.abs

/**
 * Overlay container that lets the user swipe right anywhere on the expanded sheet
 * to smoothly collapse and dismiss the floating panel, without interfering with
 * vertical RecyclerView scrolling or taps on inputs/buttons.
 */
class SwipeRightDismissLayout @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : FrameLayout(context, attrs, defStyleAttr) {

    var targetSheet: View? = null
    var scrimView: View? = null
    var onDismiss: (() -> Unit)? = null

    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop
    private val minFlingVelocityPx = 850f * resources.displayMetrics.density

    private var downRawX = 0f
    private var downRawY = 0f
    private var isDragging = false
    private var velocityTracker: VelocityTracker? = null

    override fun onInterceptTouchEvent(ev: MotionEvent): Boolean {
        when (ev.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downRawX = ev.rawX
                downRawY = ev.rawY
                isDragging = false
                recycleTracker()
                velocityTracker = VelocityTracker.obtain().apply { addMovement(ev) }
            }
            MotionEvent.ACTION_MOVE -> {
                velocityTracker?.addMovement(ev)
                val dx = ev.rawX - downRawX
                val dy = ev.rawY - downRawY
                if (dx > touchSlop * 1.4f && dx > abs(dy) * 1.5f) {
                    isDragging = true
                    parent?.requestDisallowInterceptTouchEvent(true)
                    return true
                }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                isDragging = false
                recycleTracker()
            }
        }
        return super.onInterceptTouchEvent(ev)
    }

    override fun onTouchEvent(ev: MotionEvent): Boolean {
        if (!isDragging) return super.onTouchEvent(ev)
        val sheet = targetSheet ?: return super.onTouchEvent(ev)
        val w = sheet.width.coerceAtLeast(1).toFloat()

        when (ev.actionMasked) {
            MotionEvent.ACTION_MOVE -> {
                velocityTracker?.addMovement(ev)
                val dx = (ev.rawX - downRawX).coerceAtLeast(0f)
                sheet.translationX = dx
                scrimView?.alpha = (1f - (dx / w) * 0.72f).coerceIn(0.18f, 1f)
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                velocityTracker?.addMovement(ev)
                velocityTracker?.computeCurrentVelocity(1000)
                val vx = velocityTracker?.xVelocity ?: 0f
                val dx = (ev.rawX - downRawX).coerceAtLeast(0f)
                isDragging = false
                recycleTracker()

                if (dx > w * 0.25f || vx > minFlingVelocityPx) {
                    sheet.animate()
                        .translationX(w + 40f)
                        .setDuration(160L)
                        .withEndAction { onDismiss?.invoke() }
                        .start()
                    scrimView?.animate()?.alpha(0f)?.setDuration(150L)?.start()
                } else {
                    sheet.animate()
                        .translationX(0f)
                        .setDuration(150L)
                        .start()
                    scrimView?.animate()?.alpha(1f)?.setDuration(150L)?.start()
                }
                return true
            }
        }
        return super.onTouchEvent(ev)
    }

    private fun recycleTracker() {
        velocityTracker?.recycle()
        velocityTracker = null
    }
}
