package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.stage.Weigh
import dev.aven2.home.stage.WeighTold
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sign
import kotlin.math.sin

/** What stands on the small pop-up for his weight (stage/Weigh.kt): everything the widget had goes to its place in it, and the wheel, the keys and Done come. */
class WeighPiece(private val screen: HomeScreen) : Piece() {
  private val kit = screen.kit; private val g = screen.widgets.weigh; private val line = kit.shape(); private val plus = kit.shape(); private val erase = kit.icon("erase")
  private var w = 0f; private var h = 0f; private var day = 1f; private var q = FloatArray(0); private var calm = q; private var calmOf = q; var done = ""
  private val stands get() = g.cell?.let { screen.faces[it.id] }
  private var blink = true
  fun step(now: Double) {
    val s = stands; if (s == null) { o = 0f; return }; val b = g.box; x = b[0]; y = b[1]; w = b[2]; h = b[3]; o = clamp(screen.stage.glass.v); day = sm(0.3f, 0.7f, screen.stage.day.v)
    val to = right(g.typed); if (g.typed != null && g.p.v > 0.99f) { if (g.wide.v == 0f) g.wide.at(to) else g.wide.aim(to) } else g.wide.at(0f); blink = !g.types || now % (2 * BLINK) < BLINK
    shows(day, if (blink) 1f else 0f, w, h, g.p.v, g.pad.v, g.go.v, g.cross.v, g.shake.v, g.pos, g.wide.v, (g.typed ?: "-").hashCode().toFloat(), g.key.toFloat(), s.mark.toFloat())
  }
  private fun wide(t: String) = kit.words(t, "wheel").w
  /** The widest that will stand there: 88.8, and with a hundred 100.0. */
  private val room get() = mix(wide("88.8"), wide("100.0"), if (g.typed != null) 0f else clamp(g.pos - 999))
  /** So far to the right of the number's middle its unit stands. */
  private fun right(t: String?) = (if (t != null) wide(t) else room) / 2 + mix(6f, 13f, if (t != null) g.pad.v else 0f)

  override fun draw(pen: Pen) {
    val told = g.told ?: return; val t = stands?.weight(pen) ?: return; pen.day = day; val c = clamp(g.p.v); val k = g.pad.v
    fun m(a: Float, b: Float) = mix(a, b, c)
    fun late(a: Float, b: Float) = sm(a, b, c)
    val rise = (1 - late(0.42f, 0.95f)) * 14; val full = screen.stage.frame.w - 2 * Weigh.SIDE
    val cap = 0.71f * SIZE; val y0 = g.middle; val typed = g.typed; val own = typed ?: told.say(g.near); val s0 = t.size / SIZE; val foot = pen.foot("wheel"); val unit = kit.words(t.unit.text, "unitStrong"); val nx = mix(full - 18 - unit.w - 6 - room / 2, full / 2 - (unit.w + 6) / 2, k); val wide = wide(own.ifEmpty { "0" })
    // where the number is now: the wheel and the line hang on it, so all of it is one movement
    val zN = m(t.size, SIZE) / SIZE; val xN = m(t.x, nx - wide / 2); val yN = m(t.base, y0 + cap / 2) - cap * zN / 2; val cN = xN + wide * zN / 2; val kx = m(t.unitX, nx + if (typed != null && c > 0.99f) g.wide.v else right(typed))
    weeks(pen, t, c, k, full, xN, kx + unit.w * m(0.7f, 1f), yN, cap * zN, m(t.x, full - 18 - unit.w - 6 - room) - 24, m(t.base - cap * s0 / 2, Weigh.MIDDLE))
    // the head: the widget's own name and button, the plus turned into a cross
    val low = t.low * (1 - c); t.sign?.let { pen.icon(it, 17f, 15 - low, 18f, t.tone, 1f, pen.look.size("iconSmall")) }; pen.put(t.name, 42f, 14 - low, Tone.INK, 1f, 15 / 28f)
    val s = 1 - 0.04f * low; val cx = w - 28; val cy = 28 - 1.2f * low; pen.box(cx - 17 * s, cy - 17 * s, 34 * s, 34 * s, 17 * s, Tone.INK, 0.10f + 0.12f * g.cross.v); val a = (PI / 4).toFloat() * sm(0f, 1f, c); val dx = 5.25f * s * cos(a); val dy = 5.25f * s * sin(a)
    plus.clear(); plus.move(cx - dx, cy - dy); plus.line(cx + dx, cy + dy); plus.move(cx + dy, cy - dx); plus.line(cx - dy, cy + dx); pen.line(plus, 1.575f, Tone.INK)
    // the wheel: the number in the middle, the others smaller and fainter the further they are from it
    fun number(text: String, x: Float, base: Float, size: Float, o: Float) {
      val z = size / SIZE; pen.put(kit.words(text, "wheel"), x, base - foot * z, Tone.INK, o, z)
    }
    val near = g.near; val room = clamp((Weigh.HIGH - Weigh.HEAD - Weigh.FOOT) / 214, 0.8f, 1f) * mix(0.72f, 1f, late(0.4f, 1f))
    for (j in -3..3) {
      val i = near + j; if (i < told.least || i > told.most || (j == 0 && typed != null)) continue; val d = i - g.pos; val ad = abs(d); val z = if (ad <= 1) mix(1f, 0.52f, sm(0f, 1f, ad)) else mix(0.52f, 0.40f, clamp(ad - 1)); val up = sign(d) * (if (ad <= 1) 60 * ad else 60 + (ad - 1) * 39) * room; val text = told.say(i); val wi = wide(text)
      val o = if (ad <= 1) mix(1f, 0.46f, ad.pow(0.7f)) else if (ad <= 2) mix(0.46f, 0.15f, ad - 1) else 0.15f * (1 - clamp((ad - 2) / 0.6f))
      if (ad < 0.5f) number(text, m(t.x, nx - wi * z / 2) + g.shake.v, m(t.base, y0 - up + cap * z / 2), m(t.size, SIZE * z), o)
      else pen.put(kit.words(text, "wheel"), cN - wi * z * zN / 2, yN - up * zN + cap * z * zN / 2 - foot * z * zN, Tone.INK, o * late(0.45f, 0.95f) * (1 - sm(0f, 0.45f, k)), z * zN)
    }
    if (typed != null && typed.isNotEmpty()) number(typed, m(t.x, nx - wide / 2) + g.shake.v, m(t.base, y0 + cap / 2), m(t.size, SIZE), 1f)
    val ub = m(t.unitBase, y0 + cap / 2) - pen.foot("unit") * m(0.7f, 1f); val a1 = sm(0f, 0.35f, c); pen.put(t.unit, kx + g.shake.v, ub, Tone.INK2, 1 - a1, m(0.7f, 1f)); pen.put(unit, kx + g.shake.v, ub, Tone.INK, a1, m(0.7f, 1f))   // beside the large number it is as strong as the number
    if (typed != null && g.pad.t > 0f && blink) pen.box(nx + (if (typed.isEmpty()) 0f else wide / 2) + 4, y0 - 22, 2.5f, 44f, 1.25f, Tone.INK, sm(0.6f, 1f, k) * late(0.9f, 1f))
    // what he sees while he scrolls: how it stands beside a week and four weeks ago
    val o = late(0.66f, 0.98f) * (1 - sm(0f, 0.4f, k))
    val left = nx - 0.27f * this.room - 32; fun said(e: WeighTold.Against): String { val by = ((g.said / 10f - told.was[e.i]) * 10).roundToInt(); return if (by == 0) e.same else (if (by < 0) e.down else e.up).replace("%", told.say(abs(by))) }
    // beside the wheel there is room for so much: what is longer breaks after the amount, and is then all there is to say
    val one = told.against.map { said(it).replace('\n', ' ') }.mapIndexed { i, s -> kit.words(s, if (i == 0) "head2" else "small") }; val said = if (one.isEmpty() || one[0].w <= left) one.filter { it.w <= left } else said(told.against[0]).split('\n').let { p -> if (p.size > 1) p.mapIndexed { i, s -> kit.words(s, if (i == 0) "head2" else "small") } else listOf(kit.words(p[0], "small")) }
    val y1 = h - Weigh.FOOT - (if (said.size > 1) 55 else 42) + rise; val free = cN - 0.27f * wide * zN - 18 - (said.maxOfOrNull { it.w } ?: 0f); val so = o * max(sm(0f, 12f, free), sm(0.985f, 1f, c)); said.forEachIndexed { i, n -> pen.put(n, 18f, y1 + 22 * i, if (i == 0) Tone.INK else Tone.INK2, so) }   // not before the wheel has left it room
    // the keys, and the one button
    val ko = sm(0.35f, 0.95f, k) * late(0.86f, 1f); if (ko > 0f) { val kw = (full - 2 * Weigh.SIDE - 16) / 3; for (i in 0..11) { val x = Weigh.SIDE + i % 3 * (kw + 8); val y = Weigh.KEYS + i / 3 * Weigh.KEY_H + (1 - k) * 18; if (i == g.key) pen.box(x, y, kw, 50f, 20f, Tone.SOFT, ko)
      if (i == Weigh.ERASE) pen.icon(erase, x + kw / 2 - 13, y + 12, 26f, Tone.INK, ko) else { val n = kit.words(if (i == Weigh.MARK) told.mark.toString() else Weigh.DIGITS[i].toString(), "key"); pen.put(n, x + (kw - n.w) / 2, y, Tone.INK, ko) } } }
    val z = 1 - 0.035f * g.go.v; val bw = w - 2 * Weigh.SIDE; pen.into(Weigh.SIDE + bw * (1 - z) / 2, h - Weigh.FOOT + 26 * (1 - z) + rise, z) { val on = late(0.42f, 0.95f); pen.box(0f, 0f, bw, 52f, 26f, Tone.BUTTON, on * if (typed != null && !g.fine) 0.4f else 1f); val n = kit.words(done, "done"); pen.put(n, (bw - n.w) / 2, 0f, Tone.BUTTON_INK, on) }
  }

  /**
   * The line of the weeks before: the widget's own, on its way to its place in here, and back into the widget with the new weight on its end. Its end is the number
   * he turns to, level with it. It goes past under the number, never through it, and always as one line in its own shape.
   */
  private fun weeks(pen: Pen, t: Trend.Stand, c: Float, k: Float, full: Float, xN: Float, xE: Float, yN: Float, tall: Float, end: Float, level: Float) {
    val told = g.told ?: return; val ago = told.ago; val old = if (ago.last() == 0f) ago.size - 1 else ago.size; val n = old + 1; if (q.size != n * 2) q = FloatArray(n * 2); val v = g.level; val go = sm(0f, 0.82f, c); val o = 1 - sm(0f, 0.4f, k)
    var most = 0f; var least = 0f; if (calmOf !== told.was) { calmOf = told.was; calm = Far.calm(told.was) }; val each = sm(5f, 13f, (end - 20) / max(1, old)); fun was(i: Int): Float { return mix(calm[i], told.was[i], each) }; for (i in 0 until old) { most = max(most, v - was(i)); least = min(least, v - was(i)) }; val zoom = min(g.zoom, min(if (most > 0) 46 / most else 99f, if (least < 0) 86 / -least else 99f)) * mix(0.55f, 1f, c)
    for (i in 0..old) { val a = if (i < old) ago[i] else 0f; val at = t.at(a); val px = if (i < old) 20 + (ago[0] - a) / ago[0] * (end - 20) else end; val py = if (i < old) level + (v - was(i)) * zoom else level; q[i * 2] = mix(t.line[at * 2], px, go); q[i * 2 + 1] = mix(t.line[at * 2 + 1], py, go) }
    val by = t.line[0] > t.unitX; if (by && old > 0) { val r = q[old * 2]; val k0 = (r - xE - 5) / max(1f, r - q[0]); if (k0 < 1) { val s = mix(1f, max(0.2f, k0), 1 - sm(0.16f, 0.44f, c)); for (i in 0 until old) q[i * 2] = r - (r - q[i * 2]) * s } }   // on the small widget the line stands beside the number: it draws in there while it is still under it, and only then comes up
    val x0 = xN - 4; val x1 = xE + 4; val under = yN + tall / 2 + 8; var dip = 0f; var top = 1e9f; for (i in 0..old) { dip = max(dip, sm(x0 - 46, x0 + 6, q[i * 2]) * (1 - sm(x1 - 6, x1 + 46, q[i * 2]))); top = min(top, q[i * 2 + 1]) }
    dip *= sm(0f, if (by) 0.16f else 0.10f, c) * (1 - sm(0.80f, 1f, c)); val flat = 1 - 0.55f * dip; val down = max(0f, under - top) * dip; for (i in 0..old) q[i * 2 + 1] = top + (q[i * 2 + 1] - top) * flat + down
    if (n > 1) { line.through(q, n, true); pen.line(line, mix(2.4f, 2.6f, c), t.tone, o) }; pen.dot(q[old * 2], q[old * 2 + 1], mix(t.dot, 6.5f, go), t.tone, o * if (n > 1) 1f else mix(t.alone, 1f, go))
  }
  companion object { private const val SIZE = 56f; /** So long, in ms, is the line beside the number there, and gone. */ const val BLINK = 550.0 }
}
