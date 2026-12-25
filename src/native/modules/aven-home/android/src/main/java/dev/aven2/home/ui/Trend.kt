package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import kotlin.math.max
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
  /** The same line without the ups and downs from day to day: what is left to see of it where there is no room for them. Its ends are the real ones. */
  private val calm = FloatArray(kg.size) { i -> val r = minOf(4, i, kg.size - 1 - i); var s = 0f; for (j in i - r..i + r) s += kg[j]; s / (2 * r + 1) }
  private val p2 = FloatArray(ago.size * 2); private val line = kit.shape(); private val plus = kit.icon("plus"); private val mid = (kg.max() + kg.min()) / 2; private val wide = max(least, kg.max() - kg.min())

  override fun paint(pen: Pen, w: Float, h: Float, p: Float) {
    val z = snug; val hero = spots.hero; val y = valueY(h); val q = goes(1 - edit, p, 0.4f); val s = 1 - 0.04f * low
    val cx = w - 28; val cy = 28 - 1.2f * low; if (adds) { pen.box(cx - 17 * s, cy - 17 * s, 34 * s, 34 * s, 17 * s, Tone.INK, 0.10f * q); pen.icon(plus, cx - 9 * s, cy - 9 * s, 18 * s, Tone.INK, q, 2.1f) }
    head(pen, p); said(pen) { pair(pen, v, u, h, p, 4f); beside(pen, change, since, w, h, p); saying(pen, say, h, p) }
    val st = (screen - 48) / (span + 2); val y0 = mix(by(h - 39 * z + 1.5f * low, 52 * k, 50 * k, 76 * k), hero + 30, p); val y1 = mix(by(h - 22 * z, y - 16, y - 18, y - 54), hero + 160, p); val x0 = by(rest - 72, 20f, 20f, 20f); fun x(d: Float) = mix(x0 + (span - d) / span * (w - 22 - x0), (24 + st * (span + 1.5f - d)) * w / screen, p)
    val n = ago.size; val every = if (n > 1) sm(5f, 13f, (x(ago[n - 1]) - x(ago[0])) / (n - 1)) else 1f
    for (i in ago.indices) { p2[i * 2] = x(ago[i]); p2[i * 2 + 1] = y0 + (0.5f + (mid - mix(calm[i], kg[i], every)) / wide) * (y1 - y0) }
    if (n > 1) { line.through(p2, n); pen.line(line, 2.4f, tone) }; val e = n * 2 - 2; pen.dot(p2[e], p2[e + 1], mix(by(4f, 5f, 5f, 5f), 5.5f, p), tone)
    val o = comes(on(0f, 0f, 0f, 1f), p); val side = mix(18f, 24f, p); val ay = mix(y - 36, hero + 184, p); pen.box(side, ay - 0.5f, w - 2 * side, 1f, 0f, Tone.AXIS, o)
    pen.put(first, max(side, p2[0] - first.w / 2), p2[1] - 27, Tone.INK, o)
    val step = 1f / max(1, dates.size - 1); for (i in dates.indices) { val t = dates[i]; val last = i == dates.lastIndex; pen.put(t, clamp(mix(20 + i * step * (w - 40), (24 + st * (1.5f + i * step * span)) * w / screen, p) - t.w / 2, side, w - side - t.w), ay + 7, if (last) Tone.INK else Tone.INK2, o) }
  }
}
