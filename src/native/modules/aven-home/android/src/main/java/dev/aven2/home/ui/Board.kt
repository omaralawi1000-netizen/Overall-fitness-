package dev.aven2.home.ui

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min

/** What everything of Home is drawn on: the phone's canvas, or a picture on a computer. All in points. */
interface Board {
  fun push(); fun pop()
  fun move(x: Float, y: Float); fun scale(s: Float)
  fun clip(x: Float, y: Float, w: Float, h: Float, r: Float = 0f)
  /** base: where the letters stand. halo: a soft shadow behind them, how wide (0: none) and in which colour. */
  fun line(l: Words.Line, x: Float, base: Float, argb: Int, halo: Float = 0f, haloArgb: Int = 0)
  fun box(x: Float, y: Float, w: Float, h: Float, r: Float, argb: Int)
  fun ring(x: Float, y: Float, r: Float, wide: Float, argb: Int)
  fun dot(x: Float, y: Float, r: Float, argb: Int)
  fun fill(s: Shape, argb: Int)
  fun stroke(s: Shape, wide: Float, argb: Int)
  /** A soft shadow round a box that lets the light through: only outside it, down lower, blur wide. */
  fun shade(x: Float, y: Float, w: Float, h: Float, r: Float, down: Float, blur: Float, argb: Int)
  /**
   * What is drawn is whole between a1 and b0 and dissolves on its way up to a0 and down to b1; a1 below 0: nothing happens at the top.
   * Around the views it is in pixels, wide pixels across; draw is called once for each part. even: at the same pace all the way.
   */
  fun melt(wide: Float, a0: Float, a1: Float, b0: Float, b1: Float, even: Boolean = false, draw: () -> Unit)
  /** What is drawn, all of it inside this box, but not where this shape lies. */
  fun without(s: Shape, x: Float, y: Float, w: Float, h: Float, draw: () -> Unit)
  /** One thing goes over into another inside this box, q of the way: what both of them show doesn't change. */
  fun turn(x: Float, y: Float, w: Float, h: Float, q: Float, old: () -> Unit, new: () -> Unit)
}

/** A line that can be drawn: points in the order they come. */
abstract class Shape {
  abstract fun clear(holes: Boolean = false); abstract fun move(x: Float, y: Float); abstract fun line(x: Float, y: Float)
  abstract fun cubic(ax: Float, ay: Float, bx: Float, by: Float, x: Float, y: Float); abstract fun close()
  /** A soft line through these points (x, y, x, y ...). calm: on its last stretch it goes no higher and no lower than its ends. */
  fun through(p: FloatArray, n: Int, calm: Boolean = false) {
    clear(); move(p[0], p[1])
    fun x(k: Int) = p[k.coerceIn(0, n - 1) * 2]
    fun y(k: Int) = p[k.coerceIn(0, n - 1) * 2 + 1]
    for (i in 0 until n - 1) {
      val a = min(y(i), y(i + 1)); val b = max(y(i), y(i + 1)); fun held(v: Float) = if (calm && i == n - 2) v.coerceIn(a, b) else v
      cubic(x(i) + (x(i + 1) - x(i - 1)) / 6, held(y(i) + (y(i + 1) - y(i - 1)) / 6), x(i + 1) - (x(i + 2) - x(i)) / 6, held(y(i + 1) - (y(i + 2) - y(i)) / 6), x(i + 1), y(i + 1))
    }
  }
}

/** Words that have been measured: one line or more. */
class Words(val text: String, val style: TypeStyle, val lines: List<Line>) {
  class Line(val text: String, val style: TypeStyle, val w: Float, val made: Any?)
  val w = lines.maxOf { it.w }; val h get() = style.line * lines.size
}

/** An icon or a training figure: everything it consists of, on a field of 24 by 24. */
class Drawing(val parts: List<Part>) { class Part(val shape: Shape, val line: Boolean, val o: Float) }

/** Makes what the board draws, and keeps it. */
abstract class Kit(val look: Look, shapes: String) {
  /** A line in the app's own letters. made: whatever the board needs to draw it. */
  protected abstract fun set(text: String, style: TypeStyle): Words.Line
  abstract fun shape(): Shape
  /** How wide the phone is, in points. */
  var screen = 412f
  private val all = JSONObject(shapes); private val drawn = HashMap<String, Drawing>(); private val said = HashMap<String, Words>()

  fun icon(name: String) = drawing("icon", name)
  fun figure(name: String) = drawing("figure", name)
  private fun drawing(kind: String, name: String) = drawn.getOrPut("$kind $name") {
    val a: JSONArray = all.getJSONObject(kind).getJSONArray(name)
    Drawing(List(a.length()) { i -> val p = a.getJSONArray(i); Drawing.Part(shape().also { it.clear(p.getString(0) == "e"); Svg.read(p.getString(2), it) }, p.getString(0) == "s", p.getDouble(1).toFloat()) })
  }
  /** wide: where a line has to end; then its lines are made about equally long. */
  fun words(text: String, type: String, wide: Float = 1e6f): Words {
    if (said.size > 600) said.clear()   // numbers that ran by under the finger
    return said.getOrPut("$type|${wide.toInt()}|$text") { val s = look.type(type); Words(text, s, text.split('\n').flatMap { t -> val one = set(t, s); if (one.w <= wide) listOf(one) else split(t, s, wide) }) }
  }
  /** One line that is never longer than this: a name people type themselves ends in "…" where it would run into something. */
  fun cut(text: String, type: String, wide: Float): Words {
    val all = words(text, type); if (all.w <= wide) return all
    var a = 0; var b = text.length; while (a < b - 1) { val m = (a + b) / 2; if (words(text.take(m).trimEnd() + "…", type).w <= wide) a = m else b = m }; return words(text.take(a).trimEnd() + "…", type)
  }
  /** Several rows that go round something in their upper right: the first [of] end at [narrow], the others at [wide]. A last row with hardly anything in it takes a word or two from those above. */
  fun flow(text: String, type: String, narrow: Float, of: Int, wide: Float): Words = said.getOrPut("$type|${narrow.toInt()}/$of/${wide.toInt()}|$text") {
    val s = look.type(type); val w = text.split(' ')
    fun fill(k: Float): List<String> { val out = ArrayList<String>(); var now = ""; for (x in w) { val n = if (now.isEmpty()) x else "$now $x"; if (now.isNotEmpty() && set(n, s).w > k * (if (out.size < of) narrow else wide)) { out.add(now); now = x } else now = n }; out.add(now); return out }
    var rows = fill(1f); var k = 1f; while (k > 0.86f && rows.size > 1 && set(rows.last(), s).w < 0.42f * wide) { k -= 0.02f; val r = fill(k); if (r.size > rows.size) break; rows = r }
    Words(text, s, rows.map { set(it, s) })
  }
  private fun split(t: String, s: TypeStyle, wide: Float): List<Words.Line> {
    val w = t.split(' '); fun fill(most: Float): List<String> { val out = ArrayList<String>(); var now = ""; for (x in w) { val n = if (now.isEmpty()) x else "$now $x"; if (now.isNotEmpty() && set(n, s).w > most) { out.add(now); now = x } else now = n }; out.add(now); return out }
    val n = fill(wide).size; var lo = wide / 3; var hi = wide; repeat(9) { val m = (lo + hi) / 2; if (fill(m).let { l -> l.size <= n && l.all { set(it, s).w <= m + 0.5f } }) hi = m else lo = m }
    return fill(hi).map { set(it, s) }
  }
}
