package dev.aven2.home.stage

import dev.aven2.home.land.clamp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max

/**
 * Everything that moves on Home is one of these, so it can be caught and turned round at any moment and goes on with the
 * speed it had. resp: about how long it takes, in seconds; damp: 1 never swings past, less does.
 */
class Spring internal constructor(v: Float, var resp: Float, var damp: Float) {
  var v = v; var t = v; var vel = 0f; var still = true
  /** The most it may move in a second (0: no limit). */
  var cap = 0f
  fun to(t: Float, r: Float = resp, vel: Float = this.vel): Spring { resp = r; this.t = t; this.vel = vel; still = false; return this }
  fun at(x: Float): Spring { v = x; t = x; vel = 0f; still = true; return this }
  /** Under a finger: it is where the finger says, and doesn't move by itself. */
  fun hold(x: Float) { v = x; t = x; vel = 0f; still = true }
  fun aim(t: Float, r: Float = resp) { if (this.t != t) to(t, r) }
  fun step(dt: Float) {
    if (still || dt <= 0f) return
    val w = (2 * PI).toFloat() / resp; val n = max(1, ceil(dt / 0.004f).toInt()); val h = dt / n
    repeat(n) { vel += (-w * w * (v - t) - 2 * damp * w * vel) * h; if (cap > 0f) vel = clamp(vel, -cap, cap); v += vel * h }
    if (abs(v - t) < 4e-4f && abs(vel) < 4e-3f) at(t)
  }
}

class Springs {
  private val all = ArrayList<Spring>()
  fun spring(v: Float, resp: Float = 0.38f, damp: Float = 1f) = Spring(v, resp, damp).also { all.add(it) }
  fun drop(s: Spring) { all.remove(s) }
  fun step(dt: Float) { for (i in all.indices) all[i].step(dt) }
  val still: Boolean get() { for (i in all.indices) if (!all[i].still) return false; return true }
}

/** The last moment of a finger's way, to know how fast it lets go. */
class Trace {
  private val t = DoubleArray(24); private val x = FloatArray(24); private val y = FloatArray(24); private var n = 0
  fun start(px: Float, py: Float, now: Double) { n = 0; add(px, py, now) }
  fun add(px: Float, py: Float, now: Double) { if (n == t.size) { for (i in 1 until n) { t[i - 1] = t[i]; x[i - 1] = x[i]; y[i - 1] = y[i] }; n-- }; t[n] = now; x[n] = px; y[n] = py; n++ }
  /** Points a second, over the last 90 ms; 0 when it had come to a stop. */
  private fun speed(v: FloatArray, now: Double): Float { if (n < 2 || now - t[n - 1] > 70) return 0f; var a = n - 1; while (a > 0 && t[n - 1] - t[a - 1] <= 90) a--; if (a == n - 1) a--; return ((v[n - 1] - v[a]) / max(1.0, t[n - 1] - t[a]) * 1000).toFloat() }
  fun vx(now: Double) = speed(x, now)
  fun vy(now: Double) = speed(y, now)
}
