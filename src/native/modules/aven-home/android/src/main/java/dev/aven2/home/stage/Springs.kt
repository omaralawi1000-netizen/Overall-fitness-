package dev.aven2.home.stage

import dev.aven2.home.land.clamp
import dev.aven2.home.ui.Look
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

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
    val near = 1 + 0.01f * abs(t); if (abs(v - t) < 4e-4f * near && abs(vel) < 4e-3f * near) at(t)   // a number in the hundreds has no finer steps than that: it would stop just short of its end and never be still
  }
}

/** All the springs of Home. The ones that are told by name have their time and their swing in assets/look/look.json. calm: nothing swings. */
class Springs(private val look: Look, private val calm: Boolean = false) {
  private val all = ArrayList<Spring>()
  fun spring(v: Float, resp: Float = 0.38f, damp: Float = 1f) = Spring(v, resp, damp).also { all.add(it) }
  fun spring(v: Float, name: String) = look.spring(name).let { spring(v, it[0], if (calm) 1f else it[1]) }
  fun drop(s: Spring) { all.remove(s) }
  fun step(dt: Float) { for (i in all.indices) all[i].step(dt) }
  val still: Boolean get() { for (i in all.indices) if (!all[i].still) return false; return true }
}

/** Something longer than its place, rolled by a finger: it goes on by itself and gives a little at its end. now: how far it has come, in points. */
class Roll {
  var now = 0f; var most = 0f; var vel = 0f; private var going = false; private var back = false; private var top = false
  val still get() = !going
  /** Where it likes to come to rest: there nothing is cut by the buttons at the top. And the one it is on its way to. */
  private var stops = floatArrayOf(); private var aim = Float.NaN
  /** more: how much longer than its place it is. It may go on a little further, when that brings it to such a place. */
  fun fit(more: Float, stops: FloatArray) { this.stops = stops; most = if (more <= 0f) 0f else stops.firstOrNull { it >= more && it - more < ROOM } ?: more }
  fun at(x: Float) { now = x; vel = 0f; aim = Float.NaN; going = false; back = false; top = false }
  /** Under the finger, x: where it would be without an end. */
  fun hold(x: Float, tall: Float) { going = false; top = false; aim = Float.NaN; vel = 0f; now = if (x > most) most + (1 - 1 / ((x - most) * 0.55f / tall + 1)) * tall else max(0f, x) }
  fun go(v: Float) {
    vel = v; going = true; back = false; aim = Float.NaN; if (now < 0f || now > most) return; val to = now + v / SLOWS; if (to <= 0f || to >= most) return
    // between two of them it goes on to the one it was thrown at; past the last it stops where it stops. Let go without a push it stays, unless it is nearly there
    var a = 0f; var b = Float.NaN; for (s in stops) if (s <= to) a = s else { b = s; break }; if (b.isNaN()) { if (to - a > NEAR) return; b = a }
    val s = min(most, if (abs(v) < 120) { if (to - a < b - to) a else b } else if (v > 0) { if (a > now + 1 && to - a < b - to) a else b } else { if (b < now - 1 && b - to < to - a) b else a }); if (abs(v) < 120 && abs(s - now) > NEAR) return
    aim = s; val w = (s - now) * SLOWS; if (w * v > 0 && w / v in 0.55f..1.8f) vel = w else { back = true }
  }
  /** Back to its top by itself. */
  fun up() { aim = Float.NaN; going = true; back = true; vel = 0f; top = true }
  fun step(dt: Float) {
    if (!going || dt <= 0f) return
    if (!back && now in 0f..most) { val f = exp(-SLOWS * dt); now += vel * (1 - f) / SLOWS; vel *= f; if (abs(vel) < if (aim.isNaN()) 6f else 0.7f) { if (aim.isNaN()) { going = false; vel = 0f } else at(aim); return }; if (now in 0f..most) return }
    back = true; val end = if (top) 0f else if (!aim.isNaN() && now in 0f..most) aim else if (now > most) most else if (now < 0f) 0f else if (vel > 0) most else 0f; val w = (2 * PI).toFloat() / 0.42f; val n = max(1, ceil(dt / 0.004f).toInt()); val h = dt / n
    repeat(n) { vel += (-w * w * (now - end) - 2 * w * vel) * h; now += vel * h }; if (abs(now - end) < 0.2f && abs(vel) < 6f) at(end)
  }
  private companion object { const val SLOWS = 2.3f; const val NEAR = 36f; const val ROOM = 160f }   // as far as Android's own lists go with the same push
}

/** A wheel he turns, in lines: it goes on by itself and always comes to rest on one of them. turns: after the last line comes the first, so it never ends. */
class Reel(private val calm: Boolean = false) {
  private class Way(val to: Float, val a: Float, val b: Float, val k: Float) { var x = 0f }
  private var way: Way? = null; private var least = 0; private var most = 0; private var turns = false
  /** Where it stands. */
  var pos = 0f; private set
  fun set(least: Int, most: Int, at: Int, turns: Boolean = false) { this.least = least; this.most = most; this.turns = turns; at(at.toFloat()) }
  fun at(x: Float) { pos = x; way = null }
  /** Its lines have been told again, by so many further down: it stands, or goes on rolling, where the same line is now. */
  fun shift(by: Int, most: Int) { this.most = most; if (by == 0) return; pos += by; way = way?.let { m -> Way(m.to + by, m.a, m.b, m.k).also { it.x = m.x } }; val t = line(way?.to ?: pos); if (t.toFloat() != (way?.to ?: pos)) at(t.toFloat()) }
  private fun line(x: Float) = x.roundToInt().let { if (turns) it else it.coerceIn(least, most) }
  val rolls get() = way != null
  /** The line that is in the middle now, and the one it will come to rest on. */
  val near get() = line(pos); val aim get() = way?.to?.roundToInt() ?: near
  /** Under the finger; past an end it gives a little. */
  fun hold(x: Float) { way = null; pos = if (turns) x else if (x > most) most + (x - most) * 0.3f else if (x < least) least - (least - x) * 0.3f else x }
  /** A finger lands on it. True when that caught it on its way; one that was about to rest is there already. */
  fun stop(): Boolean { val m = way ?: return false; way = null; if (abs(m.to - pos) > 0.25f) return true; pos = m.to; return false }
  /** On to a line, where it comes to rest; v: how fast it is, in lines a second; k: how soon. */
  fun roll(to: Float, v: Float = 0f, k: Float = 0f) {
    val t = line(to).toFloat(); if (calm) return at(t); val d = abs(t - pos)
    val q = if (k > 0f) k else if (d <= 1.2f) 13f else clamp(1.7f * abs(v) / max(1f, d), 4.5f, 14f); val a = pos - t; way = Way(t, a, v + q * a, q)
  }
  fun step(dt: Float) { val m = way ?: return; m.x += dt; val y = (m.a + m.b * m.x) * exp(-m.k * m.x); pos = m.to + y; if (abs(y) < 0.004f && m.x > 0.05f) at(m.to) }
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
