package dev.aven2.homelab

import android.app.Activity
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Choreographer
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.widget.FrameLayout
import org.json.JSONObject

/**
 * How many pictures a second this phone lets an app draw at all: an almost empty screen with one small moving square, asking for speed
 * in every way Android knows, first untouched, then with a finger on it (measure.mjs puts it there when it reads TOUCH).
 */
class Probe(private val on: Activity, private val room: FrameLayout, private val done: (String) -> Unit) {
  private val hand = Handler(Looper.getMainLooper()); private val clock = Choreographer.getInstance(); private val out = JSONObject(); private var ticks = 0; private var from = 0L; private var last = 0L; private var running = true; private var land: SurfaceView? = null; private var ready = false; private var n = 0
  private val square = object : View(on) { private val p = Paint().apply { color = Color.WHITE }; override fun onDraw(c: Canvas) = c.drawRect(100f + n % 300, 300f, 160f + n % 300, 360f, p) }
  private val beat = object : Choreographer.FrameCallback { override fun doFrame(t: Long) { if (!running) return; n++; if (t >= from) { if (last == 0L) from = t else ticks++; last = t }; square.invalidate(); if (n % 2 == 0) land?.let { if (ready) paint(it.holder) }; clock.postFrameCallback(this) } }
  private val brush = Paint()
  private fun paint(h: SurfaceHolder) { val c = (if (Build.VERSION.SDK_INT >= 26) h.lockHardwareCanvas() else h.lockCanvas()) ?: return; brush.color = Color.rgb(40, 60, 90 + n % 60); c.drawPaint(brush); h.unlockCanvasAndPost(c) }

  private fun mode(fast: Boolean, rate: Float = 0f) { val w = on.window; val a = w.attributes; val d = if (Build.VERSION.SDK_INT >= 30) on.display else @Suppress("DEPRECATION") on.windowManager.defaultDisplay; val now = d!!.mode
    a.preferredDisplayModeId = if (fast) d.supportedModes.filter { it.physicalWidth == now.physicalWidth && it.physicalHeight == now.physicalHeight }.maxBy { it.refreshRate }.modeId else 0; a.preferredRefreshRate = rate; w.attributes = a }
  private fun asks(yes: Boolean) { if (Build.VERSION.SDK_INT >= 35) { square.requestedFrameRate = if (yes) View.REQUESTED_FRAME_RATE_CATEGORY_HIGH else View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT; on.window.isFrameRatePowerSavingsBalanced = !yes } }
  private fun under(yes: Boolean, rate: Float = 0f) {
    land?.let { room.removeView(it) }; land = null; ready = false; if (!yes) return
    land = SurfaceView(on).also { v -> v.holder.addCallback(object : SurfaceHolder.Callback { override fun surfaceCreated(h: SurfaceHolder) { if (rate > 0 && Build.VERSION.SDK_INT >= 30) h.surface.setFrameRate(rate, android.view.Surface.FRAME_RATE_COMPATIBILITY_DEFAULT); ready = true }; override fun surfaceChanged(h: SurfaceHolder, f: Int, w: Int, hh: Int) {}; override fun surfaceDestroyed(h: SurfaceHolder) { ready = false } }); room.addView(v, 0, FrameLayout.LayoutParams(-1, -1)) }
  }
  fun go() {
    room.removeAllViews(); room.addView(square, FrameLayout.LayoutParams(-1, -1)); clock.postFrameCallback(beat); val tries = listOf<Pair<String, () -> Unit>>(
      "nothing asked" to { mode(false); asks(false); under(false) }, "fastest mode" to { mode(true) }, "120 asked of the window" to { mode(false, 120f) }, "120 asked of the view" to { mode(false); asks(true) },
      "fastest mode, land at 60 under it" to { asks(false); mode(true); under(true) }, "the same, land asks 120" to { under(true, 120f) }, "the same, all asked" to { asks(true); mode(true, 0f) })
    var at = 300L; for (touched in listOf(false, true)) {
      if (touched) hand.postDelayed({ Log.i("HOMELAB", "TOUCH") }, at).also { at += 1500 }
      for ((name, set) in tries) { hand.postDelayed({ set(); last = 0; ticks = 0; from = System.nanoTime() + 900_000_000 }, at); at += 2900; hand.postDelayed({ if (last > from) out.put(if (touched) "$name, finger on it" else name, Math.round(ticks * 1e10 / (last - from)) / 10.0) }, at); at += 100 }
    }
    hand.postDelayed({ running = false; under(false); val d = if (Build.VERSION.SDK_INT >= 30) on.display else null; out.put("display", d?.refreshRate ?: 0f); done(out.toString()) }, at)
  }
}
