package dev.aven2.homelab

import android.os.SystemClock
import android.view.Choreographer
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View

/** A finger that does exactly the same thing on every way of drawing Home: down, along these points, up. Points as on the screen. */
class Finger(private val on: View, private val density: Float) {
  /** One place on the way: at (ms after down), x, y. */
  class At(val ms: Float, val x: Float, val y: Float)
  /** Along the way with one new place per picture, as a phone hands them out; then done. hold: how long it lies still before it lets go. */
  fun go(way: List<At>, hold: Float = 0f, done: () -> Unit) {
    val clock = Choreographer.getInstance(); val begun = SystemClock.uptimeMillis(); send(MotionEvent.ACTION_DOWN, begun, begun, way[0].x, way[0].y)
    clock.postFrameCallback(object : Choreographer.FrameCallback {
      override fun doFrame(t: Long) {
        val now = SystemClock.uptimeMillis(); val ms = (now - begun).toFloat(); val i = way.indexOfFirst { it.ms >= ms }
        if (i < 0) { val l = way.last(); if (ms < l.ms + hold) { send(MotionEvent.ACTION_MOVE, begun, now, l.x, l.y); clock.postFrameCallback(this); return }; send(MotionEvent.ACTION_UP, begun, now, l.x, l.y); done(); return }
        if (i > 0) { val a = way[i - 1]; val b = way[i]; val k = (ms - a.ms) / (b.ms - a.ms); send(MotionEvent.ACTION_MOVE, begun, now, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k) }
        clock.postFrameCallback(this)
      }
    })
  }
  private fun send(what: Int, down: Long, at: Long, x: Float, y: Float) { val e = MotionEvent.obtain(down, at, what, x * density, y * density, 1f, 0.1f, 0, 1f, 1f, 1, 0); e.source = InputDevice.SOURCE_TOUCHSCREEN; on.dispatchTouchEvent(e); e.recycle() }
}
