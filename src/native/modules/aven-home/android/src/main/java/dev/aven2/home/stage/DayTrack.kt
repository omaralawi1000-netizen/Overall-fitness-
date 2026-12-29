package dev.aven2.home.stage

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sign

/**
 * The day as a track with five stops. A swipe runs along the moments one by one. A jump further than that (a dot, the date,
 * back to now) doesn't leaf through the ones in between: the track gets the far moment as its next stop until it is there.
 */
class DayTrack(springs: Springs, private val last: Int = 4) {
  class Hop(val c: Int, val i: Int, val dir: Int) { var l = -1; var lo = 0f }
  val pos = springs.spring(0f, "day"); val shift = springs.spring(0f, 0.30f); val caught = springs.spring(1f, 0.24f)   // shift: what a number has to make up sideways when it turns round; caught: a number caught halfway, on its way out
  var hop: Hop? = null; private set
  var target = 0; private set
  var dragging = false
  /** How far one moment lies from the next: the finger's way, and the number's own small way sideways. */
  var span = 300f; var side = 25f

  fun who(k: Int): Int { val h = hop ?: return k; return if (k == h.c) h.c else if (k == h.c + h.dir) h.i else -1 }
  fun slot(i: Int): Int { val h = hop ?: return i; return if (i == h.c) h.c else if (i == h.i) h.c + h.dir else FAR }
  val low get() = hop?.let { min(it.c, it.c + it.dir) } ?: 0
  val high get() = if (hop != null) low + 1 else last
  val half get() = hop?.let { clamp((pos.v - it.c) * it.dir) } ?: 1f
  /** The moment that stands nearest. */
  val near get() = who(clamp(pos.v.roundToInt().toFloat(), low.toFloat(), high.toFloat()).toInt())
  val down get() = if (hop != null) K_JUMP else K_SWIPE

  fun at(i: Int) { hop = null; pos.at(i.toFloat()); target = i; shift.at(0f); caught.at(1f) }
  private fun leave(c: Int, i: Int, x: Float, xv: Float, off: Float) {   // number c, this far down and going at this speed, gives way to moment i
    val dir = sign((i - c).toFloat()).toInt(); hop = Hop(c, i, dir)
    pos.v = c + dir * x * K_JUMP; pos.vel = dir * xv * K_JUMP; pos.to((c + dir).toFloat(), if (abs(i - c) > 1) 0.72f else 0.55f); shift.at(off + (pos.v - c) * side); shift.to(0f)
  }
  fun go(to: Int, r: Float = 0.55f, vel: Float? = null) {
    val i = to.coerceIn(0, last); if (vel != null) pos.vel = vel; target = i; val h = hop
    if (h != null) {
      val e = h.c + h.dir; val f = half
      if (i == h.c || i == h.i) pos.to((if (i == h.c) h.c else e).toFloat(), r)
      else if (f < 0.5f) leave(h.c, i, f / K_JUMP, pos.vel * h.dir / K_JUMP, (h.c - pos.v) * side + shift.v)   // the one it was going to isn't up yet: another comes instead
      else leave(h.i, i, (1 - f) / K_JUMP, -pos.vel * h.dir / K_JUMP, (e - pos.v) * side + shift.v)   // it is: it turns round
      return
    }
    val c = clamp(pos.v, 0f, last.toFloat()).roundToInt(); val d = pos.v - c; val o = c + sign(d).toInt(); val x = (1 - abs(d)) / K_SWIPE; val lo = (o - pos.v) * side
    if (abs(i - pos.v) < 1.3f || abs(i - c) < 2) { pos.to(i.toFloat(), r); return }
    leave(c, i, abs(d) / K_SWIPE, pos.vel * sign(d) / K_SWIPE, (c - pos.v) * side + shift.v)
    if (abs(d) > 0.02f && x < 1 && o in 0..last && o != i) { hop!!.l = o; hop!!.lo = lo; caught.at(x); caught.to(1f) }
  }
  /** There: the track is the day again. */
  fun settle() { val h = hop ?: return; if (dragging || !pos.still) return; if (pos.t == (h.c + h.dir).toFloat()) { hop = null; pos.at(h.i.toFloat()) } else if (pos.t == h.c.toFloat()) hop = null }

  // ---------- under the finger ----------
  private var p0 = 0f; private var x0 = 0f
  fun take(x: Float) { dragging = true; x0 = x; p0 = loose(pos.v) }
  /** True when it went past the middle between two moments: that is felt. */
  fun drag(x: Float): Boolean {
    var p = p0 - (x - x0) / span
    hop?.let { h -> val e = h.c + h.dir; val f = (p - h.c) * h.dir; val d = (h.i - e).toFloat(); if (f >= 1) { p0 += d; p += d; pos.v += d; hop = null } else if (f <= 0) hop = null }   // a jump caught on the way: past its end the day goes on from there
    val over = if (p < 0) p else if (p > last) p - last else 0f
    if (over != 0f) p = (if (over < 0) 0f else last.toFloat()) + sign(over) * (abs(over) * 0.42f) / (1 + abs(over) * 1.6f)   // the ends of the day give a little, then hold (loose undoes it, for a catch out there)
    val was = pos.v.roundToInt(); pos.hold(p); return p.roundToInt() != was
  }
  /** Let go at this speed (points a second): to the moment on either side of it, keeping the finger's speed up to what lands softly. */
  fun drop(speed: Float) {
    dragging = false; val v = -speed / span; val a0 = floor(pos.v).toInt(); val to = (pos.v + v * 0.16f).roundToInt().coerceIn(a0, a0 + 1); val most = (2 * Math.PI).toFloat() / 0.52f * (abs(to - pos.v) * 1.3f + 0.1f)
    go(if (hop != null) who(to) else to, 0.52f, clamp(v, -most, most))
  }
  private fun loose(p: Float): Float { val o = if (p < 0) -p else if (p > last) p - last else 0f; return if (o != 0f) (if (p < 0) 0f else last.toFloat()) + sign(p) * (o / maxOf(0.05f, 0.42f - 1.6f * o)) else p }

  companion object { const val FAR = 99; const val K_SWIPE = 0.64f; const val K_JUMP = 0.45f }   // K: how far along a number is down behind the land, in a swipe and in a jump
}

/**
 * The light's own clock: even steps of what you see, not of time. Slow while the sun is low, quick through the night and the
 * flat of the day. Hours are counted from the midnight the day began with.
 */
class LightClock(springs: Springs) {
  private val m = DoubleArray(625); private var key = Double.NaN; private var from = 0.0; private val low = -20.0   // five-minute steps from 04:00 the day before
  val lite = Spring(0f, 0.42f, 1f)   // where the light is on that clock: it glides after the finger, it never jumps
  val ready get() = !key.isNaN()
  /** base: that midnight (ms); sun: how high it stands at a time. True when the day is another one than before. */
  fun day(base: Double, lat: Float, lon: Float, sun: (Double) -> Float): Boolean {
    val k = base + lat * 1000 + lon; if (k == key) return false
    val keep = if (ready) (from + unwarp(lite.v) * HOUR - base) / HOUR else null; key = k; from = base; m[0] = 0.0
    for (i in 0 until 624) { val e = sun(base + (low + (i + 0.5) / 12) * HOUR); m[i + 1] = m[i] + (0.16 + 1.25 * exp(-((e + 1.0) / 5.5).pow(2)) + 1.1 * exp(-((e + 7.0) / 2.2).pow(2)) + 0.22 * sm(-2f, 6f, e)) / 12 }
    if (keep != null) lite.at(warp(keep)); return true
  }
  fun warp(h: Double): Float { val x = ((h - low) * 12).coerceIn(0.0, 623.9999); val i = x.toInt(); return (m[i] + (m[i + 1] - m[i]) * (x - i)).toFloat() }
  fun unwarp(l: Float): Double { var a = 0; var b = 624; while (b - a > 1) { val c = (a + b) shr 1; if (m[c] <= l) a = c else b = c }; return low + (a + ((l - m[a]) / (m[a + 1] - m[a])).coerceIn(0.0, 1.0)) / 12 }
  val hour get() = unwarp(lite.v)

  // between two moments the ink has to change once: the light gets there halfway, where the words change hands
  private val bias = floatArrayOf(0.5f, 0.5f, 0.5f, 0.5f); private var biasKey: Any? = null
  fun bias(key: Any, hours: DoubleArray, light: (Double) -> Boolean) {
    if (biasKey == key) return; biasKey = key
    for (j in 0..3) { val a = warp(hours[j]); val b = warp(hours[j + 1]); val d = light(hours[j]); bias[j] = 0.5f; if (d == light(hours[j + 1])) continue
      var lo = 0f; var hi = 1f; repeat(12) { val c = (lo + hi) / 2; if (light(unwarp(mix(a, b, c))) == d) lo = c else hi = c }; bias[j] = clamp(lo, 0.15f, 0.85f) }
  }
  /** The light a place on the day's track asks for. */
  fun at(p: Float, track: DayTrack, hours: DoubleArray): Float {
    track.hop?.let { return mix(warp(hours[it.c]), warp(hours[it.i]), clamp((p - it.c) * it.dir)) }
    val i = clamp(floor(p), 0f, 3f).toInt(); val t = p - i; val a = warp(hours[i]); val b = warp(hours[i + 1])
    return mix(a, b, if (t < 0) t * 0.6f else if (t > 1) 1 + (t - 1) * 0.6f else t / ((1 / bias[i] - 2) * (1 - t) + 1))
  }
  companion object { const val HOUR = 3600e3 }
}
