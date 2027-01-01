package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/** Where the things that travel from a widget to its page end up there: x and y of the name, the number, its unit, the line under them, the sentence; where the graph begins; where the page's own rows begin. */
class Spots(top: Float, graph: Float, wide: Float, say: Words?) {
  val hero = top + 96; private val y = hero + graph; val title = floatArrayOf(24f, top + 44); val number = floatArrayOf(24f, y); val unit = floatArrayOf(24 + wide + 8, y + 27); val sub = floatArrayOf(24f, y + 60); val say = floatArrayOf(24f, y + 94); val h = y + 94 + (say?.h ?: -8f)
}

/**
 * What stands on a widget, for any size of its glass and for every moment on the way to its page (p: 0 the widget, 1 the page).
 * Nothing is swapped: each word and each bar has one place in every size, and travels between them.
 */
abstract class Face(protected val kit: Kit, val title: String, icon: String?) {
  protected val name = kit.words(title, "title"); val sign = icon?.let { kit.icon(it) }; abstract val tone: Tone
  /** It has a button of its own that puts in a new one. */
  open val adds = false
  protected abstract val v: Words; protected abstract val say: Words?
  /** Does its sentence take two lines? Then what stands over it moves up. */
  private val twice get() = (say?.lines?.size ?: 1) > 1
  /** How high its graph is on the page. */
  protected abstract val graph: Float
  lateinit var spots: Spots; private set
  /** The one thing it says of itself in the panel with the other widgets. */
  var tile = ""
  /** top: what the phone keeps for its clock. */
  fun stand(top: Float) { spots = Spots(top, graph, v.w, say) }
  /** How much of each of the four sizes it is just now (between two of them everything is on its way from the one to the other); how wide it stands at rest; how large everything on this phone is; is there nothing else on the screen that says how long he slept (1); the phone's width; is he changing them. */
  protected var part = floatArrayOf(0f, 1f, 0f, 0f); private set; protected var edit = 0f; protected var rest = 0f; protected var k = 1f; protected var alone = 1f; protected var screen = 412f
  protected var low = 0f   // a small one on a short phone: everything moves up a little

  /** w: how wide its glass is just now; h: how high the widget is, also while the glass is already growing into the page: the page's own words go down with it. */
  fun draw(pen: Pen, part: FloatArray, w: Float, h: Float, p: Float, k: Float, screen: Float, rest: Float, alone: Float, edit: Float) {
    sized(part, h, k, screen, rest, alone, edit); paint(pen, w, h, p)
  }
  protected fun sized(part: FloatArray, h: Float, k: Float, screen: Float, rest: Float, alone: Float, edit: Float) { this.part = part; this.edit = edit; this.k = k; this.screen = screen; this.rest = rest; this.alone = alone; low = 4 * clamp((79 - h) / 12, 0f, 1.4f) * part[0] }
  protected abstract fun paint(pen: Pen, w: Float, h: Float, p: Float)
  /** As the page behind the big number, where the digits come flying: how much there is of its graph and name, of the words round its number, and of the number itself; push: how far the unit still is to the right of its place, with the digits; sink: how far the words under them still are below theirs. */
  fun lead(pen: Pen, w: Float, graph: Float, words: Float, figure: Float, push: Float, sink: Float) {
    whole = pen.all; this.words = words; this.figure = figure; this.push = push; this.sink = sink; pen.all = whole * graph; draw(pen, WHOLE, w, spots.h, 1f, 1f, w, w, 0f, 0f); pen.all = whole
    if (figure < words) for ((q, x) in letters) pen.put(q, spots.number[0] + x + push * (x + q.w) / v.w, spots.number[1], Tone.INK, words * mine); whole = -1f; this.push = 0f; this.sink = 0f
  }
  /** The letters in its number (7 h 40): they don't fly with the digits, they come with the words, as far to the right as the digits before them still are. */
  private val letters by lazy { figures.indices.filter { figures[it].isLetter() }.map { i -> kit.words(figures[i].toString(), "number").let { it to kit.words(figures.take(i + 1), "number").w - it.w } } }
  private var whole = -1f; private var words = 1f; private var figure = 1f; private var push = 0f; private var sink = 0f
  private fun share(pen: Pen, o: Float, draw: () -> Unit) { if (whole < 0f) return draw(); val a = pen.all; pen.all = whole * o; draw(); pen.all = a }
  /** What stands round its number. */
  protected fun said(pen: Pen, draw: () -> Unit) = share(pen, words, draw)
  /** What stands right over its number, at the foot of the graph: gone before the digits pass there. */
  protected fun over(pen: Pen, draw: () -> Unit) { if (whole > 0f) share(pen, pen.all / whole * sm(0.55f, 0.95f, pen.all / whole), draw) else draw() }
  /** The number itself. */
  protected fun counted(pen: Pen, draw: () -> Unit) = share(pen, figure, draw)

  /** Longer stretches of time, once its page has asked for them; which one he is at (0: only this widget). */
  var far: Far? = null; var at = 0f; private val stretch get() = if (at > 0.001f || picked > 0.001f) far else null
  /** While he changes them the mark of a corner lies at the left of a widget on the right side: the words down there make room for it. */
  var aside = 0f
  /** How much of its words has made way for one day of it that he points at (Pick.kt). */
  var picked = 0f; private val mine get() = (1 - sm(0f, 0.45f, at)) * (1 - sm(0f, 0.40f, picked))
  /** What it says of its own stretch of time: it goes when he steps back to a longer one, and theirs come. */
  protected fun own(pen: Pen, draw: () -> Unit) { val b = stretch ?: return draw(); val a = pen.all; pen.all = a * mine; if (pen.all > 0f) draw(); pen.all = a; said(pen) { b.words(pen, spots, at) } }
  /** What is the same in every stretch: it makes way only for a day he points at. */
  protected fun now(pen: Pen, draw: () -> Unit) { val a = pen.all; pen.all = a * (1 - sm(0f, 0.40f, picked)); if (pen.all > 0f) draw(); pen.all = a }
  /** Its graph in the longer stretches; false: it is at its own. */
  protected fun far(draw: Far.() -> Unit): Boolean { (stretch ?: return false).draw(); return true }

  /** One value for each size (NaN: that size has none). */
  protected fun by(a: Float, b: Float, c: Float, d: Float): Float {
    var s = 0f; var o = 0f; fun add(v: Float, r: Float) { if (r > 0 && !v.isNaN()) { s += v * r; o += r } }; add(a, part[0]); add(b, part[1]); add(c, part[2]); add(d, part[3])
    return if (o > 0) s / o else if (!a.isNaN()) a else if (!b.isNaN()) b else if (!c.isNaN()) c else d
  }
  /** How much there is of something that only some sizes have. */
  protected fun on(a: Float, b: Float, c: Float, d: Float): Float { val o = a * part[0] + b * part[1] + c * part[2] + d * part[3]; return if (o > 0.999f) 1f else sm(0.30f, 0.95f, o) }
  /** On the page it is always there. */
  protected fun comes(o: Float, p: Float) = 1 - (1 - o) * (1 - sm(0.24f, 0.74f, p))
  /** Only on the widget. */
  protected fun goes(o: Float, p: Float, by: Float = 0.3f) = o * (1 - sm(0f, by, p))
  protected fun fast(p: Float) = 1 - (1 - clamp(p)).pow(1.5f)
  protected val snug get() = min(1f, k + 0.06f)
  protected fun valueY(h: Float, two: Boolean = twice) = by(h - 41 * snug + 0.75f * low, h - 62 * snug, h - 40 * snug, h - 70 * snug) - if (two) 19 * snug * part[3] else 0f
  protected fun secondY(h: Float) = h - 33 * snug
  protected fun sayY(h: Float) = h - 35 * snug

  protected fun head(pen: Pen, p: Float) {
    if (sign != null) pen.icon(sign, 17f, 15 - low, 18f, tone, goes(1 - edit, p), pen.look.size("iconSmall"))
    pen.put(name, mix(if (sign != null) 42f else 18 + 24 * edit, spots.title[0], p), mix(14 - low, spots.title[1], p), Tone.INK, 1f, mix(15 / 28f, 1f, p))
  }
  /** A small graph beside the name: never over it. */
  protected fun besideName(wide: Float) = max(rest - wide, 42 + name.w * 15 / 28 + 10)
  /** The number and its unit, the same in every widget. */
  protected fun pair(pen: Pen, v: Words, u: Words, h: Float, p: Float, gap: Float = 5f, two: Boolean = twice, more: Words? = null, y: Float = valueY(h, two), ink: Tone = Tone.INK) {
    val s = 22 / v.style.size; val q = fast(p); counted(pen) { pen.put(v, mix(18f + aside, spots.number[0], p), mix(y, spots.number[1], q), ink, 1f, mix(s, 1f, p)) }
    val x = mix(18 + aside + v.w * s + (if (u.text == "%") 3f else gap), spots.number[0] + v.w + 8, p) + push; val uy = mix(y + 6, spots.unit[1], q); val us = mix(0.7f, 1f, p); pen.put(u, x, uy, Tone.INK2, 1f, us)
    if (more != null) { val all = kit.words("${u.text} ${more.text}", "unit").w; val fits = if (18 + v.w * s + gap + all * 0.7f <= (screen - 40) / 2 - 16) 1f else 0f; pen.put(more, x + (all - more.w) * us, uy, Tone.INK2, comes(on(fits, fits, 1f, 1f), p), us) }   // the rest of its words: not on a half-wide one where they would come too near its edge
  }
  /** So far down are the words that go under the number. From the right of it, where they stand in one row, they go down first and then in under it, and out again first on the way back: never through what stands beside the number. */
  private fun down(p: Float) = 1 - (1 - clamp(p)).pow(mix(1.5f, 1.65f, clamp(part[2] + part[3])))
  /** How it compares: under the number in the square, on the right of it where there is room. On the page the two stand under the number. */
  protected fun beside(pen: Pen, v: Words, u: Words, w: Float, h: Float, p: Float, two: Boolean = twice, unit: Float = on(0f, 0f, 1f, 1f), brief: Words? = null) {
    val q = fast(p); val qy = down(p); val qx = mix(q, clamp(p).pow(1.7f), clamp(part[2] + part[3])); val y = valueY(h, two); val s = by(14 / 22f, 16 / 22f, 14 / 22f, 14 / 22f); val su = 14 / 17f; val x0 = w - 18 - unit * (u.w * su + 4) - v.w * s; val x = by(18f + aside, 18f + aside, x0, x0); val y0 = by(y, secondY(h), y + 5.5f, y + 5.5f); val sub = spots.sub[1] + sink
    val vx = mix(x, spots.sub[0], qx); val vs = mix(s, 17 / 22f, q)
    pen.put(v, vx, mix(y0, sub + 1, qy), Tone.INK, comes(on(0f, if (brief == null) 1f else 0f, 1f, 1f), p), vs); if (brief != null) pen.put(brief, 18f + aside, secondY(h), Tone.INK2, goes(on(0f, 1f, 0f, 0f), p, 0.25f))
    pen.put(u, vx + v.w * vs + mix(4f, 5f, q), mix(y0 + 0.5f, sub, qy), Tone.INK2, comes(unit, p), mix(su, 1f, q))
  }
  /** The Coach's line: it goes at the pace of the line above it, so the two never cross. */
  protected fun saying(pen: Pen, say: Words?, h: Float, p: Float, big: Float = 1f) {
    if (say == null) return; val q = fast(p); val o = comes(on(0f, 0f, 0f, big), p); val v = valueY(h); val y = by(v + 40, v + 48, v + 36, sayY(h) - if (twice) 19 * snug * part[3] else 0f)
    pen.put(say, mix(18f, spots.say[0], q), mix(y, spots.say[1], q) - (1 - o) * 6 + sink, Tone.INK, o, mix(0.75f, 1f, q))
  }
  protected fun same(a: Float, b: Float) = abs(a - b) < 1e-3f
  /** Its written number. */
  val figures get() = v.text
  private companion object { val WHOLE = floatArrayOf(0f, 0f, 1f, 0f) }
}
