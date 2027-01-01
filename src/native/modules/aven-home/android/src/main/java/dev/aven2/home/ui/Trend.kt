package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.stage.WeighTold
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt
import org.json.JSONObject

/**
 * Something that is read now and then, over some weeks (span, in days): his weight, his fitness, his pulse asleep. The
 * line goes through the days that have a reading, one reading is a dot; adds: it has a button to put in a new one.
 */
class Trend(kit: Kit, o: JSONObject, sign: String, override val tone: Tone, override val adds: Boolean) : Face(kit, o.getString("title"), sign) {
  override val graph = 220f; private val span = o.optDouble("span", 28.0).toFloat(); private val least = o.optDouble("least", 0.4).toFloat()
  override val v = kit.words(o.getString("value"), "number"); private val u = kit.words(o.getString("unit"), "unit"); private val change = kit.words(o.getString("change"), "mid"); private val since = kit.words(o.getString("since"), "sub"); override val say = o.optString("say").takeIf { it.isNotEmpty() }?.let { kit.words(it, "text", minOf(330f, kit.screen - 48)) }
  private val first = kit.words(o.getString("first"), "miniBold"); private val dates = o.getJSONArray("dates").let { a -> Array(a.length()) { kit.words(a.getString(it), if (it == a.length() - 1) "miniBold" else "mini") } }
  private val ago = o.getJSONArray("points").let { a -> FloatArray(a.length()) { a.getJSONArray(it).getDouble(0).toFloat() } }; private val kg = o.getJSONArray("points").let { a -> FloatArray(a.length()) { a.getJSONArray(it).getDouble(1).toFloat() } }
  private val calm = Far.calm(kg)
  /** For the small pop-up with a button's widget: what it can be told; none: that button asks for it elsewhere. */
  val weigh = o.optJSONObject("weigh")?.let { g -> val a = g.getJSONArray("against"); WeighTold((g.getDouble("least") * 10).roundToInt(), (g.getDouble("most") * 10).roundToInt(), g.getString("mark")[0], g.getJSONArray("was").let { w -> FloatArray(w.length()) { w.getDouble(it).toFloat() } }, ago, List(a.length()) { i -> a.getJSONObject(i).let { WeighTold.Against(it.getInt("i"), it.getString("down"), it.getString("up"), it.getString("same")) } }, if (g.has("done")) (g.getDouble("done") * 10).roundToInt() else -1) }
  /** That pop-up has taken its name, its number and its line along: only what is left behind is drawn here. */
  var taken = false
  private val p2 = FloatArray(ago.size * 2); private val line = kit.shape(); private val plus = kit.icon("plus"); private val mid = (kg.max() + kg.min()) / 2; private val wide = max(least, kg.max() - kg.min())

  /** Where that stands on the widget: the number's left side, the line it stands on, its size; its unit; the points of its line and how large the dot at its end is (alone: is it there when there is no line). */
  inner class Stand(val base: Float, val unitBase: Float, val dot: Float, val alone: Float) {
    val x = 18f; val size = 22f; val unitX = 18 + v.w * 22 / v.style.size + 4; val unit = u; val name = this@Trend.name; val sign = this@Trend.sign; val tone = this@Trend.tone; val low = this@Trend.low; val line = p2
    /** Which of its points is of that day; none: the nearest. */
    fun at(day: Float): Int { var j = 0; for (i in ago.indices) if (abs(ago[i] - day) <= abs(ago[j] - day)) j = i; return j }
  }
  fun stand(pen: Pen, part: FloatArray, w: Float, h: Float, k: Float, screen: Float, rest: Float): Stand {
    sized(part, h, k, screen, rest, 0f, 0f); lay(w, h, 0f); val y = valueY(h); return Stand(y + pen.foot("number") * 22 / v.style.size, y + 6 + pen.foot("unit") * 0.7f, by(4f, 5f, 5f, 5f), on(0f, 1f, 1f, 1f))
  }
  /** So wide is a day on the page; the highest and the lowest its line goes. */
  private val day get() = (screen - 48) / (span + 2)
  private fun top(h: Float, p: Float) = mix(by(if (adds) h - 39 * snug + 1.5f * low else 14 - low, (if (adds) 66 else 52) * k, (if (adds) 64 else 50) * k, 76 * k), spots.hero + 30, p)
  private fun foot(h: Float, p: Float): Float { val y = valueY(h); return mix(by(if (adds) h - 22 * snug else 33 - low, y - 16, y - 18, y - 54), spots.hero + 160, p) }
  /** On the small one the line stands beside the number, past its unit; without a button there is room for it beside the name. */
  private val small get() = if (adds) max(rest - 72, 18 + v.w * 22 / v.style.size + 4 + u.w * 0.7f + 9) else besideName(72f)
  private fun lay(w: Float, h: Float, p: Float) {
    val y0 = top(h, p); val y1 = foot(h, p); val x0 = by(small, 20f, 20f, 20f); val n = ago.size; val own = by(ago[0], ago[0], ago[0], span).let { if (n > 1) max(1f, it) else span }   // without dates under it the line begins with his first reading: a few days are a line too, not a stub
    fun x(d: Float) = mix(x0 + (own - d) / own * (w - 22 - x0), (24 + day * (span + 1.5f - d)) * w / screen, p)
    val every = if (n > 1) sm(5f, 13f, (x(ago[n - 1]) - x(ago[0])) / (n - 1)) else 1f; for (i in ago.indices) { p2[i * 2] = x(ago[i]); p2[i * 2 + 1] = y0 + (0.5f + (mid - mix(calm[i], kg[i], every)) / wide) * (y1 - y0) }
  }
  override fun paint(pen: Pen, w: Float, h: Float, p: Float) {
    val hero = spots.hero; val y = valueY(h); val q = goes(1 - edit, p, 0.4f); val s = 1 - 0.04f * low
    val cx = w - 28; val cy = 28 - 1.2f * low; if (adds && !taken) { pen.box(cx - 17 * s, cy - 17 * s, 34 * s, 34 * s, 17 * s, Tone.INK, 0.10f * q); pen.icon(plus, cx - 9 * s, cy - 9 * s, 18 * s, Tone.INK, q, 2.1f) }
    if (!taken) { head(pen, p); now(pen) { said(pen) { pair(pen, v, u, h, p, 4f) } } }; own(pen) { said(pen) { beside(pen, change, since, w, h, p); saying(pen, say, h, p) } }
    if (far { line(pen, w, top(h, p), foot(h, p), hero + 184, least, at, tone) }) return
    lay(w, h, p); val n = ago.size; if (!taken) { val clear = 1 - part[0] * (1 - sm(0.80f, 0.97f, w / max(1f, rest))) * (1 - p)   // a small one that is pushed narrow: its line would run into its number
      if (n > 1) { line.through(p2, n); pen.line(line, 2.4f, tone, clear) }; val e = n * 2 - 2; pen.dot(p2[e], p2[e + 1], mix(by(4f, 5f, 5f, 5f), 5.5f, p), tone, clear * if (n > 1) 1f else comes(on(0f, 1f, 1f, 1f), p)) }
    val o = comes(on(0f, 0f, 0f, 1f), p); val side = mix(18f, 24f, p); val ay = mix(y - 36, hero + 184, p); pen.box(side, ay - 0.5f, w - 2 * side, 1f, 0f, Tone.AXIS, o)
    val fx = max(side, p2[0] - first.w / 2); pen.put(first, fx, Far.beside(p2, n, fx, fx + first.w), Tone.INK, o)
    val step = 1f / max(1, dates.size - 1); for (i in dates.indices) { val t = dates[i]; val last = i == dates.lastIndex; pen.put(t, clamp(mix(20 + i * step * (w - 40), (24 + day * (1.5f + i * step * span)) * w / screen, p) - t.w / 2, side, w - side - t.w), ay + 7, if (last) Tone.INK else Tone.INK2, o) }
  }
}
