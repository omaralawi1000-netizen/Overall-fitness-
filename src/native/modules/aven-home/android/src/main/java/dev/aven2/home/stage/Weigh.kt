package dev.aven2.home.stage

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.ui.Look
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** For the pop-up below: how far the wheel goes, in tenths; the decimal mark; what he weighed, how many days ago, oldest first; and which of those it is held up against, with the words for it (%: by how much). */
class WeighTold(val least: Int, val most: Int, val mark: Char, val was: FloatArray, val ago: FloatArray, val against: List<Against>) {
  class Against(val i: Int, val down: String, val up: String, val same: String)
  /** 819 is "81.9". */
  fun say(tenths: Int) = "${tenths / 10}$mark${tenths % 10}"
}

/**
 * The small pop-up where he scrolls to what he weighs. It is the widget itself: its glass grows over the lower part of the screen and its
 * number goes along into the middle of a wheel, a larger one above it. A tap on the number brings keys. All of it can be caught on its way.
 * It is the sketch's shared.js, part for part.
 */
class Weigh(private val stage: HomeStage, private val look: Look, springs: Springs, private val calm: Boolean = false) {
  /** 0 the widget, 1 the pop-up; and how far the keys are out. */
  val p = springs.spring(0f, "weigh"); val pad = springs.spring(0f, "keys")
  /** Done and the cross, pressed; a number that can't be shakes its head; how far the unit stands from the number while he types. */
  val go = springs.spring(0f, 0.26f); val cross = springs.spring(0f, 0.20f); val shake = springs.spring(0f, 0.12f); val wide = springs.spring(0f, 0.20f)
  /** So far it is pulled down as a whole, where its widget stands too high to be pulled back into. */
  private val drop = springs.spring(0f, 0.40f)
  var cell: Cell? = null; private set; var told: WeighTold? = null; private set
  /** Its glass on the screen. */
  val box = FloatArray(4); private val rest = FloatArray(4)
  val on get() = p.t > 0f; val up get() = cell != null
  /** The keys are out: a line blinks beside the number. */
  val types get() = on && pad.t > 0f
  /** Where the wheel stands, in tenths; the number the keys have made. */
  var pos = 0f; private set; var typed: String? = null; private set
  /** What he weighed when it opened (or has just put in); points for each kilo of the line. */
  var start = 0; private set; var zoom = 50f; private set
  /** Which key is pressed (-1: none). */
  var key = -1; private set
  private var least = 0; private var most = 0; private var tick = 0; private var felt = 0.0; private var new = false; private var leaves = false
  private class Rolling(val to: Float, val a: Float, val b: Float, val k: Float) { var x = 0f }
  private var rolling: Rolling? = null
  private val f get() = stage.frame

  val near get() = pos.roundToInt().coerceIn(least, most)
  /** What it says now, in tenths; nothing (0) when that is no weight. */
  private val value get() = typed?.let { ((it.replace(told!!.mark, '.').toFloatOrNull() ?: 0f) * 10).roundToInt() } ?: rolling?.to?.roundToInt() ?: near
  private fun fine(v: Int) = v in least..most
  val fine get() = fine(value)
  /** The weight its line ends at, in kilos (or pounds). */
  val level get() = if (typed == null) pos / 10 else (if (fine) value else start) / 10f
  /** The same for its words: always one that can be read. */
  val said get() = if (typed == null) near else if (fine) value else start

  // ---------- where it is ----------
  val high get() = mix(HIGH, TALL, pad.v); private val top get() = f.foot - high
  /** The middle of the wheel, under its upper edge. */
  val middle get() = mix(MIDDLE, HEAD + 34, pad.v)
  /** b: where its widget is in this picture. */
  fun place(b: FloatArray) {
    b.copyInto(rest); val q = p.v; val c = clamp(q); val l = mix(b[0], SIDE, q); val t = mix(b[1], top, q) + drop.v; val r = mix(b[0] + b[2], f.w - SIDE, c); val e = mix(b[1] + b[3], f.foot, c) + drop.v
    box[0] = f.px(l); box[1] = f.px(t); box[2] = f.px(r - l); box[3] = f.px(e - t)
  }

  // ---------- opening and closing ----------
  fun open(c: Cell, t: WeighTold) {
    if (on) return; if (p.v < 0.02f || c !== cell) { reset(); cell = c; told = t; least = t.least; most = t.most; start = (t.was.last() * 10).roundToInt().coerceIn(least, most); pos = start.toFloat(); tick = start; zoom = clamp(80 / max(0.8f, t.was.maxOf { abs(it - start / 10f) }), 8f, 60f) }
    p.damp = 1f; p.to(1f, look.spring("weigh")[0]); stage.feel(5)
  }
  /** v: thrown, at this speed. */
  fun close(v: Float? = null) {
    if (!on) return; val s = look.spring(if (v == null) "weighOut" else "weighThrow"); p.damp = if (calm) 1f else s[1]; p.to(0f, s[0], v ?: p.vel); if (!drop.still || drop.v != 0f) drop.to(0f); key = -1; go.aim(0f); cross.aim(0f)
    if (typed != null) typed = told!!.say(start) else if (rolling?.to != start.toFloat() && pos != start.toFloat()) roll(start.toFloat(), 0f, 14f)   // what he only looked at is not what he weighs: the number goes back with it
  }
  fun shut() { p.at(0f); reset() }
  private fun reset() { cell = null; typed = null; rolling = null; new = false; leaves = false; key = -1; zone = NOT; for (s in arrayOf(pad, drop, go, cross, shake)) s.at(0f) }
  /** The phone's Back: first the keys, then all of it. */
  fun back(): Boolean { if (!on) return false; if (pad.t > 0f) keysOff() else close(); return true }

  fun step(dt: Float, now: Double) {
    if (cell == null) return
    rolling?.let { m -> m.x += dt; val y = (m.a + m.b * m.x) * exp(-m.k * m.x); pos = m.to + y; if (abs(y) < 0.004f && m.x > 0.05f) { pos = m.to; rolling = null } }
    if (near != tick) { tick = near; if (on && pad.t == 0f && now - felt > 28) { felt = now; stage.feel(5) } }
    if (leaves && pad.still) { leaves = false; typed = null }; if (!on && p.v <= 0.0005f) { p.at(0f); reset() }
  }
  /** Something of it moves that isn't a spring. */
  val rolls get() = rolling != null
  /** The wheel rolls on to a number and comes to rest there; v: how fast it is, in numbers a second; k: how soon. */
  private fun roll(to: Float, v: Float = 0f, k: Float = 0f) {
    val t = to.roundToInt().coerceIn(least, most).toFloat(); val d = abs(t - pos); if (calm) { pos = t; rolling = null; return }
    val q = if (k > 0f) k else if (d <= 1.2f) 13f else clamp(1.7f * abs(v) / max(1f, d), 4.5f, 14f); val a = pos - t; rolling = Rolling(t, a, v + q * a, q)
  }

  // ---------- the keys ----------
  private fun keysOn() { pad.to(1f, look.spring("keys")[0]); rolling = null; pos = near.toFloat(); typed = told!!.say(near); new = true; leaves = false; wide.at(0f); stage.feel(5) }
  private fun keysOff() { if (pad.t == 0f) return; val v = if (fine) value else start; pad.to(0f, 0.36f); pos = v.toFloat(); tick = v; typed = told!!.say(v); leaves = true }
  /** 8 1 9 is 81.9: the mark comes by itself when a whole number would be too much. */
  private fun type(k: Int) {
    val mark = told!!.mark; var v = typed ?: ""; stage.feel(5)
    if (k == ERASE) v = v.dropLast(1) else {
      if (new) v = ""; val part = v.substringAfter(mark, ""); if (k == MARK && mark in v) return; if (part.isNotEmpty() && k != MARK) return
      if (k == MARK) v = if (v.isEmpty()) "0$mark" else "$v$mark" else { val d = DIGITS[k]; if (mark !in v && v.isNotEmpty() && (v.length >= 3 || "$v$d".toInt() * 10 > most)) v += mark; v = (if (v == "0") "" else v) + d }
    }; new = false; typed = v
  }
  /** Which key lies here, in its own points; the keys stand in three columns. */
  private fun keyAt(x: Float, y: Float): Int { val r = (y - KEYS) / KEY_H; if (r < 0 || r >= 4) return -1; val c = ((x - SIDE) / ((box[2] - 2 * SIDE + 8) / 3)).toInt().coerceIn(0, 2); return r.toInt() * 3 + c }
  /** Done: the weight he has put in, in tenths, or nothing when it can't be one. */
  private fun done(): Int? {
    val v = value; if (!fine(v)) { shake.damp = 0.22f; if (!calm) shake.at(0f).to(0f, 0.12f, 90f); stage.feel(14); return null }
    start = v; if (rolling != null) roll(v.toFloat(), 0f, 30f); if (typed != null) typed = told!!.say(v); stage.feel(12); close(); return v
  }

  // ---------- the finger ----------
  private val trace = Trace(); private var zone = NOT; private var how = NOT; private var pressed = false; private var caught = false; private var x0 = 0f; private var y0 = 0f; private var t0 = 0.0; private var w0 = 0f; private var p0 = 0f; private var low = false
  private fun inside(x: Float, y: Float) = x >= box[0] && x < box[0] + box[2] && y >= box[1] && y < box[1] + box[3]
  /** True when this finger is its. */
  fun down(x: Float, y: Float, t: Double): Boolean {
    val i = inside(x, y); if (!up || (!on && !i)) return false; val u = x - box[0]; val v = y - box[1]; x0 = x; y0 = y; t0 = t; how = NOT; caught = false; trace.start(x, y, t); p0 = p.v
    zone = if (!i) OUT else if (!on) EDGE else if (v < 56 && u > box[2] - 56) CROSS else if (v >= box[3] - FOOT) DONE else if (pad.t > 0f) keyAt(u, v).let { if (it < 0) EDGE else { key = it; KEY } } else if (v > HEAD) WHEEL else EDGE
    pressed = zone == DONE || zone == CROSS || zone == KEY; if (zone == DONE) { go.damp = 1f; go.to(1f, 0.16f) } else if (zone == CROSS) cross.to(1f, 0.14f)
    if (zone == WHEEL) { val m = rolling; caught = m != null && abs(m.to - pos) > 0.25f; if (m != null && !caught) pos = m.to; rolling = null; w0 = pos }; return true
  }
  /** How far a finger pulls it back into its widget. */
  private val way get() = rest[1] - top
  fun move(x: Float, y: Float, t: Double) {
    trace.add(x, y, t); val dy = y - y0
    if (zone == DONE || zone == CROSS || zone == KEY) { val u = x - box[0]; val v = y - box[1]; val on = when (zone) { DONE -> v > box[3] - FOOT - 14; CROSS -> v < 66 && u > box[2] - 66; else -> keyAt(u, v) == key }; if (on != pressed) { pressed = on; if (zone == DONE) go.to(if (on) 1f else 0f, 0.16f) else if (zone == CROSS) cross.to(if (on) 1f else 0f, 0.14f) }; return }
    if (how == NOT) { if (hypot(x - x0, dy) < 7) return; if (abs(x - x0) > abs(dy) * 1.2f) { how = ASIDE; return }; how = if (zone == WHEEL) WHEEL else EDGE; y0 = y; w0 = pos; p0 = min(p.v, 1f); low = way >= 120; if (how == EDGE) { p.t = 1f; if (!low) p.to(1f, 0.40f) }; return }
    if (how == WHEEL) { var q = w0 + dy / STEP; if (q > most) q = most + (q - most) * 0.3f; if (q < least) q = least - (least - q) * 0.3f; pos = q }
    else if (how == EDGE) if (low) { var q = p0 - dy / way; if (q > 1) q = 1 + 0.05f * (1 - exp(-(q - 1) * 6)); p.v = max(0f, q); p.vel = 0f; p.still = true } else drop.hold(if (dy > 0) dy else -14 * (1 - exp(dy / 40)))
  }
  /** The weight he has put in, in tenths, when that was it. */
  fun lift(x: Float, y: Float, t: Double, ok: Boolean): Int? {
    val z = zone; val h = how; val hit = pressed && ok; val k = key; zone = NOT; how = NOT; pressed = false; key = -1; val v = trace.vy(t)
    when (z) {
      DONE -> { go.damp = if (calm) 1f else 0.55f; go.to(0f, 0.26f); if (hit) return done() }
      CROSS -> { cross.to(0f, 0.20f); if (hit) { stage.feel(6); close() } }
      KEY -> if (hit) type(k)
      WHEEL -> { if (h == WHEEL) { val s = if (ok) v / STEP else 0f; roll(if (abs(s) < 1.2f) pos + s * 0.05f else pos + s * 0.30f, s) } else if (h != NOT || !ok || caught) roll(pos) else { val d = y - box[1] - middle; if (d < -34) roll(near + 1f, 0f, 11f) else if (d > 34) roll(near - 1f, 0f, 11f) else keysOn() } }
      else -> if (h == EDGE) pulled(if (ok) v else 0f) else if (h == NOT && ok && z == OUT && t - t0 < 700) { stage.feel(6); close() }
    }
    return null
  }
  private fun pulled(v: Float) {
    if (!low) { if (v > 450 || (v > -450 && drop.v + v * 0.12f > 96)) { if (pad.t > 0f && v < 900) keysOff() else close(); drop.to(0f, 0.40f, clamp(v, -3000f, 3000f)) } else drop.to(0f, 0.40f, v); return }
    val s = -v / way; if (v > 450 || (v > -450 && p.v + s * 0.16f < 0.62f)) { if (pad.t > 0f && v < 450 && p.v > 0.75f) { p.damp = 1f; p.to(1f, 0.40f); keysOff() } else close(if (v > 450) max(s, -9f) else null) } else { p.damp = 1f; p.to(1f, 0.40f, clamp(s, -4f, 4f)) }
  }

  companion object {
    /** From one number of the wheel to the next; its head; its foot with Done; how far it stays from the sides; how high it is, and with the keys. */
    const val STEP = 54f; const val HEAD = 50f; const val FOOT = 66f; const val SIDE = 14f; const val HIGH = 330f; const val TALL = 414f; const val MIDDLE = (HEAD + HIGH - FOOT) / 2 - 10
    /** The keys: where they begin, and from one row to the next. */
    const val KEYS = HEAD + 80; const val KEY_H = 52f; const val DIGITS = "123456789.0<"; const val MARK = 9; const val ERASE = 11
    private const val NOT = 0; private const val OUT = 1; private const val EDGE = 2; private const val WHEEL = 3; private const val DONE = 4; private const val CROSS = 5; private const val KEY = 6; private const val ASIDE = 7
  }
}
