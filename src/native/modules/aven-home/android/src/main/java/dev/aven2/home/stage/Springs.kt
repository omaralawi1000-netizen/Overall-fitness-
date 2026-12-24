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
