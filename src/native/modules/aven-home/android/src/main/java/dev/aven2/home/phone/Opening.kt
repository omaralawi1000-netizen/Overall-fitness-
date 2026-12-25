package dev.aven2.home.phone

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.view.View
import android.view.ViewGroup
import dev.aven2.home.land.Place
import dev.aven2.home.land.Sky
import dev.aven2.home.land.clamp
import java.io.InputStream
import java.util.concurrent.Executor
import kotlin.math.max

/**
 * What stands there until the land is lit: a still of this place, mixed from the two whose sun stands nearest to the real one. The first
 * time ever that takes a moment longer, because the phone has to learn the land's programs. It gives way softly, and is gone for good.
 */
@SuppressLint("ViewConstructor")
internal class Opening(context: Context, place: Place, worker: Executor, open: (String) -> InputStream) : View(context) {
  private var stills: List<Pair<Bitmap, Float>> = emptyList(); private val paint = Paint(Paint.FILTER_BITMAP_FLAG); private val to = Matrix(); private var done = false

  init {
    val sun = Sky.sun(System.currentTimeMillis().toDouble(), 56.2, 10.2); val half = if (sun.az < 180) "a" else "p"; val b = SUNS.indexOfFirst { it >= sun.el }.let { if (it < 0) SUNS.lastIndex else it }; val a = max(0, b - 1)
    val t = if (a == b) 1f else clamp((sun.el - SUNS[a]) / (SUNS[b] - SUNS[a])); fun name(i: Int) = "${place.prefix}_s_${if (i == 0) "n" else if (i == SUNS.lastIndex) "d" else "$half$i"}.webp"
    worker.execute {
      try {
        val got = (if (t > 0.97f) listOf(b to 1f) else if (t < 0.03f) listOf(a to 1f) else listOf(a to 1f, b to t)).mapNotNull { (i, o) -> open(name(i)).use { BitmapFactory.decodeStream(it) }?.let { it to o } }
        post { if (!done) { stills = got; invalidate() } }
      } catch (_: Exception) {}   // without it, it is dark until the land is lit
    }
  }
  override fun onDraw(c: Canvas) {
    for ((p, o) in stills) { val k = max(width.toFloat() / p.width, height.toFloat() / p.height); to.setScale(k, k); to.postTranslate((width - p.width * k) / 2, (height - p.height * k) / 2); paint.alpha = (o * 255).toInt(); c.drawBitmap(p, to, paint) }
  }
  /** The land is lit. */
  fun leave() { if (done) return; done = true; animate().alpha(0f).setDuration(260).withEndAction { stills = emptyList(); (parent as? ViewGroup)?.removeView(this) } }
  override fun hasOverlappingRendering() = false

  private companion object { /** The heights of the sun the stills were taken at; the first by night, the last by day, the others once before noon and once after. */ val SUNS = floatArrayOf(-14f, -8f, -5f, -2.5f, -0.5f, 2f, 5f, 9f, 22f) }
}
