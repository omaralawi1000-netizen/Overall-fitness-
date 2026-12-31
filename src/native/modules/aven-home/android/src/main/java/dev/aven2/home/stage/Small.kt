package dev.aven2.home.stage

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.ui.Look
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min

/** One of its wheels. least: the minutes its first line stands for; step: from one line to the next; at: the line it stands on; turns: after the last line comes the first. */
class WheelTold(val name: String, val least: Int, val step: Int, val rows: List<String>, val at: Int, val turns: Boolean)
/** What a small pop-up sets or writes down (src/home/small.ts): what goes back in front of what he chose; its words; what there is to pick from, with the line the wheel stands on for each; and what it comes to, the strong part and the rest (empty: that can't be). */
class SmallTold(val what: String, val title: String, val sub: String, val ok: String, val chips: List<Chip>, val pick: Int, val wheels: List<WheelTold>, val sums: List<Pair<String, String>>, /** what helps him answer: a name and what it is; those of what he has picked stand first */ val lines: List<Pair<String, String>>) { class Chip(val id: String, val name: String, val at: Int, val lines: List<Pair<String, String>>) }
/** Where that stands in it, from its own top left: each thing to pick (x, y, width, height), what helps him answer, what it comes to, the top of its wheels, how high all of it is and how wide. */
class SmallLay(val chips: List<FloatArray>, val lines: Float, val sum: Float, val wheels: Float, val high: Float, val wide: Float)

/**
 * A small pop-up for one thing he sets or writes down himself: the alarm, a night nobody measured, something he did without the app.
 * One little glass that grows out of what was tapped, over whatever is open, and goes back into it. All of it can be caught on its way.
 * It is the sketch's menu.js, part for part.
 */
class Small(private val stage: HomeStage, private val look: Look, springs: Springs, private val calm: Boolean = false) {
  /** 0 what it grows out of, 1 the pop-up. */
  val p = springs.spring(0f, "small")
  /** Save and the cross, pressed; something that can't be shakes its head; how far the colour has gone from the last pick to this one. */
  val go = springs.spring(0f, 0.26f); val cross = springs.spring(0f, 0.20f); val shake = springs.spring(0f, 0.12f); val chose = springs.spring(1f, 0.16f)
  private val drop = springs.spring(0f, 0.40f)
  var told: SmallTold? = null; private set; var lay = SmallLay(emptyList(), 0f, 0f, 0f, 0f, 0f); private set
  val reels = List(2) { Reel(calm) }; private val ticks = IntArray(2); private var felt = 0.0
  var pick = 0; private set; var before = 0; private set
  /** It grows out of the land and not out of a button: its glass comes with it. */
  var faint = false; private set
  /** It is the pill itself that grows: its glass, its words and its button become the pop-up's own. */
  var row = false; private set
  /** It grows out of a plus: how large that is drawn; 0: out of something else. */
  var plus = 0f; private set
  /** What it grows out of, where it will stand, and its glass now. */
  val from = FloatArray(4); val goal = FloatArray(4); val box = FloatArray(4)
  val on get() = p.t > 0f; val up get() = told != null
  val corner get() = mix(if (row) look.size("pillCorner") else min(24f, from[3] / 2), look.size("corner"), clamp(p.v))
  /** How much there is of its glass, and of what stands on it. */
  val seen get() = if (given) 0f else if (faint) sm(0.03f, 0.36f, p.v) else if (plus > 0f) sm(0f, 0.006f, p.v) else 1f; val said get() = if (row) sm(0.30f, 0.85f, p.v) else if (faint) sm(0.35f, 0.90f, p.v) else sm(0.12f, 0.70f, p.v)
  /** How much of the pill's own words is on the pill, while it is the pop-up: none, until it is back with something new to say. */
  val back get() = if (!up || !row) 1f else if (saved) (1 - sm(0f, 0.17f, p.v)) * (1 - holds) else 0f
  /** What he set is on its way: the old words don't come back. */
  val kept get() = saved
  /** Saved, and on its way back. */
  val leaves get() = up && saved
  /** The line that says so has taken its glass over, on the last bit of the way (Note.box): it goes on without. */
  var given = false; private set
  /** What he wrote down keeps its name on the glass until that line comes, so it is never an empty shape: 1 it stands there, 0 it is gone. */
  var holds = 0f; private set
  /** From here on only that name stands on it, and the line can come. */
  val empty get() = leaves && p.v < EMPTY
  fun give() { given = true }
  /** So long, in seconds, it has stood in the pill's place, waiting for that line. */
  private var waited = 0f; private val waits get() = row && saved && !given && !on && waited < PATIENCE && told?.what?.startsWith("alarm") != true
  private val f get() = stage.frame
  private var turned = false; private var saved = false

  /** Which line of a wheel is in the middle; next: the one it will come to rest on. */
  fun line(i: Int, next: Boolean = false): Int { val r = reels[i]; return Math.floorMod(if (next) r.aim else r.near, told!!.wheels[i].rows.size) }
  private fun sumAt(next: Boolean): Pair<String, String>? { val t = told ?: return null; return if (t.sums.isEmpty()) null else t.sums.getOrNull(if (t.wheels.size == 1) line(0, next) else Math.floorMod(line(1, next) - line(0, next), t.wheels[1].rows.size)) }
  /** What it comes to now, for its words. */
  val sum get() = sumAt(false)
  val fine get() = sumAt(true)?.first != ""
  /** Something of it moves that isn't a spring. */
  val rolls get() = up && (waits || holds > 0f || reels[0].rolls || reels[1].rolls)

  /** One of its wheels so many lines further, without a finger. */
  fun turn(i: Int, by: Int) { if (!on || i !in told!!.wheels.indices) return; turned = true; reels[i].roll(reels[i].aim + by.toFloat(), 0f, 12f) }

  // ---------- opening and closing ----------
  /** o: what it grows out of. */
  fun open(t: SmallTold, l: SmallLay, o: FloatArray, faint: Boolean, row: Boolean = false, plus: Float = 0f) {
    if (up) shut(); told = t; lay = l; this.faint = faint; this.row = row; this.plus = plus; o.copyInto(from); pick = t.pick; before = pick; chose.at(1f); t.wheels.forEachIndexed { i, w -> reels[i].set(0, w.rows.size - 1, w.at, w.turns); ticks[i] = reels[i].near }
    p.damp = 1f; p.to(1f, look.spring("small")[0]); place(); stage.feel(5)
  }
  /**
   * The day has been told again: the same lines may come to something else by now, and the first of them may have gone by (an hour he can
   * no longer wake up at). Always, for the number on the land: that is told again too, and its digits have to be the same at both ends.
   */
  fun again(t: SmallTold?) {
    val h = told ?: return; if ((!on && !faint) || t == null || t.what != h.what || t.lines.size != h.lines.size || t.sums.isEmpty() != h.sums.isEmpty() || t.chips.map { it.id } != h.chips.map { it.id } || t.wheels.size != h.wheels.size) return
    val by = t.wheels.zip(h.wheels) { a, b -> if (a.step != b.step || a.turns != b.turns || (a.least - b.least) % a.step != 0 || (a.turns && a.rows != b.rows)) return; (b.least - a.least) / a.step }
    told = t; for ((i, k) in by.withIndex()) { reels[i].shift(k, t.wheels[i].rows.size - 1); ticks[i] = reels[i].near }
  }
  fun close(v: Float = 0f) {
    if (!on) return; p.damp = 1f; p.to(0f, look.spring("smallOut")[0], min(p.vel, 0f) - v); if (!drop.still || drop.v != 0f) drop.to(0f); go.aim(0f); cross.aim(0f)
    if (faint && !saved) { val at = told!!.wheels[0].at; if (reels[0].aim != at || (!reels[0].rolls && reels[0].pos != at.toFloat())) reels[0].roll(at.toFloat(), 0f, 14f) }   // what he only looked at isn't set: the number goes back as it came
  }
  fun shut() { p.at(0f); told = null; saved = false; given = false; waited = 0f; holds = 0f; turned = false; zone = NOT; for (s in arrayOf(drop, go, cross, shake)) s.at(0f); for (r in reels) r.at(r.pos) }
  fun back(): Boolean { if (!on) return false; close(); return true }

  fun step(dt: Float, now: Double) {
    if (told == null) return; for (i in told!!.wheels.indices) { reels[i].step(dt); val n = reels[i].near; if (n != ticks[i]) { ticks[i] = n; if (on && now - felt > 28) { felt = now; stage.feel(5) } } }
    holds = if (waits) 1f else max(0f, holds - dt / 0.06f)
    if (!on && p.v <= 0.0005f) { if (!waits && holds <= 0f) return shut(); waited += dt }; place()
  }
  private fun place() {
    // it stands over what it came out of, out of the land in the middle; it never hangs past a side or below the bar
    val wide = lay.wide; val side = look.size("side"); val q = p.v; val c = clamp(q)
    goal[0] = f.px(if (faint) (f.w - wide) / 2 else if (from[1] < f.top + 60) f.w - side - wide else max(side, min(from[0] + from[2] / 2 - wide / 2, f.w - side - wide))); goal[1] = f.px(max(f.top + 12, min(from[1], f.foot - lay.high))); goal[2] = wide; goal[3] = lay.high
    for (j in 0..3) box[j] = f.px(mix(from[j], goal[j], if (j < 2) c else max(0f, q)) + if (j == 1) drop.v else 0f)
  }

  // ---------- the finger ----------
  private val trace = Trace(); private var zone = NOT; private var how = NOT; private var pressed = false; private var caught = false; private var x0 = 0f; private var y0 = 0f; private var t0 = 0.0; private var w0 = 0f
  private fun inside(x: Float, y: Float) = x >= box[0] && x < box[0] + box[2] && y >= box[1] && y < box[1] + box[3]
  private fun chipAt(x: Float, y: Float) = lay.chips.indexOfFirst { x >= it[0] - 3 && x < it[0] + it[2] + 3 && y >= it[1] - 3 && y < it[1] + it[3] + 3 }
  private fun onSave(x: Float, y: Float, more: Float = 0f) = y > lay.high - SAVE - more && y < lay.high + more && x > -more && x < box[2] + more
  private fun onCross(x: Float, y: Float, more: Float = 0f) = x > box[2] - 56 - more && y < 56 + more
  /** True when this finger is its. */
  fun down(x: Float, y: Float, t: Double): Boolean {
    val i = inside(x, y); if (!up || (!on && !i)) return false; val u = x - box[0]; val v = y - box[1]; val n = told!!.wheels.size; x0 = x; y0 = y; t0 = t; how = NOT; caught = false; trace.start(x, y, t); val chip = chipAt(u, v)
    zone = if (!i) OUT else if (!on || p.v < 0.5f) EDGE else if (onSave(u, v)) DONE else if (onCross(u, v)) CROSS else if (chip >= 0) CHIP + chip else if (v > lay.wheels && v < lay.wheels + WHEELS) WHEEL + ((u - 12) / (box[2] - 24) * n).toInt().coerceIn(0, n - 1) else EDGE
    pressed = zone == DONE || zone == CROSS || zone >= CHIP; if (zone == DONE) { go.damp = 1f; go.to(1f, 0.16f) } else if (zone == CROSS) cross.to(1f, 0.14f); if (zone in WHEEL until CHIP) { val r = reels[zone - WHEEL]; caught = r.stop(); w0 = r.pos }; return true
  }
  fun move(x: Float, y: Float, t: Double) {
    trace.add(x, y, t); val dy = y - y0; val u = x - box[0]; val v = y - box[1]
    if (zone == DONE) { val on = onSave(u, v, 14f); if (on != pressed) { pressed = on; go.to(if (on) 1f else 0f, 0.16f) }; return }; if (zone == CROSS) { val on = onCross(u, v, 10f); if (on != pressed) { pressed = on; cross.to(if (on) 1f else 0f, 0.14f) }; return }; if (zone >= CHIP) { pressed = chipAt(u, v) == zone - CHIP; return }
    if (how == NOT) { if (hypot(x - x0, dy) < 6) return; if (abs(x - x0) > abs(dy) * 1.2f) { how = ASIDE; return }; how = zone; y0 = y; if (zone >= WHEEL) { w0 = reels[zone - WHEEL].pos; turned = true } else if (zone == EDGE && !on) { p.damp = 1f; p.to(1f, 0.40f) }; return }   // pulled at while it goes, it comes back
    if (how >= WHEEL) reels[how - WHEEL].hold(w0 - dy / ROW) else if (how == EDGE) drop.hold(if (dy > 0) dy else -14 * (1 - exp(dy / 40)))
  }
  /** What he has set or written down, when that was it: SmallTold.what, then where each wheel stands, in minutes, then what he picked. */
  fun lift(x: Float, y: Float, t: Double, ok: Boolean): String? {
    val z = zone; val h = how; val hit = pressed && ok; zone = NOT; how = NOT; pressed = false; val v = trace.vy(t); if (told == null) return null
    if (z == DONE) { go.damp = if (calm) 1f else 0.55f; go.to(0f, 0.26f); if (hit) return done() }
    else if (z == CROSS) { cross.to(0f, 0.20f); if (hit) { stage.feel(6); close() } }
    else if (z >= CHIP) { if (hit && z - CHIP != pick) { before = pick; pick = z - CHIP; chose.at(0f).to(1f); stage.feel(5); if (!turned) reels[0].roll(told!!.chips[pick].at.toFloat(), 0f, 9f) } }
    else if (z >= WHEEL) { val r = reels[z - WHEEL]; if (h == z) { val s = if (ok) -v / ROW else 0f; r.roll(r.pos + s * 0.28f, s) } else if (h != NOT || !ok || caught) r.roll(r.pos) else { val d = y - box[1] - lay.wheels - MIDDLE; turned = true; r.roll(r.near + if (d < -16) -1f else if (d > 16) 1f else 0f, 0f, 12f) } }
    else if (h == EDGE) { if (ok && (v > 450 || (v > -450 && drop.v + v * 0.12f > 96))) close(); drop.to(0f, 0.40f, if (ok) clamp(v, -3000f, 3000f) else 0f) }
    else if (h == NOT && ok && z == OUT && t - t0 < 700) { stage.feel(5); close() }
    return null
  }
  private fun done(): String? {
    val s = told!!; if (!fine) { shake.damp = 0.22f; if (!calm) shake.at(0f).to(0f, 0.12f, 90f); stage.feel(14); return null }
    val out = s.what + s.wheels.indices.joinToString("") { ":${s.wheels[it].least + line(it, true) * s.wheels[it].step}" } + (s.chips.getOrNull(pick)?.let { ":${it.id}" } ?: ""); for (i in s.wheels.indices) reels[i].let { if (it.rolls) it.roll(it.aim.toFloat(), 0f, 30f) }
    saved = true; stage.feel(12); close(); return out
  }

  companion object {
    /** From one line of a wheel to the next; how high the wheels are, and where in that their middle is; the foot with Save. */
    const val EMPTY = 0.35f; private const val PATIENCE = 0.9f; const val ROW = 38f; const val WHEELS = 150f; const val MIDDLE = 85f; const val SAVE = 66f
    private const val NOT = 0; private const val OUT = 1; private const val EDGE = 2; private const val DONE = 3; private const val ASIDE = 4; private const val CROSS = 5; private const val WHEEL = 10; private const val CHIP = 20
  }
}
