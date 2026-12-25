package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import kotlin.math.max
import org.json.JSONObject

/** His weight over four weeks, only the days he stood on the scale. */
class Weight(kit: Kit, o: JSONObject) : Face(kit, o.getString("title"), "scale") {
  override val tone = Tone.BODY; override val graph = 220f
  override val v = kit.words(o.getString("value"), "number"); private val u = kit.words(o.getString("unit"), "unit"); private val change = kit.words(o.getString("change"), "mid"); private val since = kit.words(o.getString("since"), "sub"); override val say = o.optString("say").takeIf { it.isNotEmpty() }?.let { kit.words(it, "text", 330f) }
  private val first = kit.words(o.getString("first"), "miniBold"); private val dates = o.getJSONArray("dates").let { a -> Array(a.length()) { kit.words(a.getString(it), if (it == a.length() - 1) "miniBold" else "mini") } }
  private val ago = o.getJSONArray("points").let { a -> FloatArray(a.length()) { a.getJSONArray(it).getDouble(0).toFloat() } }; private val kg = o.getJSONArray("points").let { a -> FloatArray(a.length()) { a.getJSONArray(it).getDouble(1).toFloat() } }
  private val p2 = FloatArray(ago.size * 2); private val line = kit.shape(); private val plus = kit.icon("plus"); private val hi = kg.max(); private val lo = kg.min()

  override fun paint(pen: Pen, w: Float, h: Float, p: Float) {
    val z = snug; val hero = spots.hero; val y = valueY(h); val q = goes(1 - edit, p, 0.4f); val s = 1 - 0.04f * low
    val cx = w - 28; val cy = 28 - 1.2f * low; pen.box(cx - 17 * s, cy - 17 * s, 34 * s, 34 * s, 17 * s, Tone.INK, 0.10f * q); pen.icon(plus, cx - 9 * s, cy - 9 * s, 18 * s, Tone.INK, q, 2.1f)
    head(pen, p); pair(pen, v, u, h, p, 4f); beside(pen, change, since, w, h, p); saying(pen, say, h, p)
    val st = (screen - 48) / 30; val y0 = mix(by(h - 39 * z + 1.5f * low, 52 * k, 50 * k, 76 * k), hero + 30, p); val y1 = mix(by(h - 22 * z, y - 16, y - 18, y - 54), hero + 160, p); val x0 = by(rest - 72, 20f, 20f, 20f); fun x(d: Float) = mix(x0 + (28 - d) / 28 * (w - 22 - x0), (24 + st * (29.5f - d)) * w / screen, p)
    for (i in ago.indices) { p2[i * 2] = x(ago[i]); p2[i * 2 + 1] = y0 + (hi - kg[i]) / max(0.4f, hi - lo) * (y1 - y0) }
    line.through(p2, ago.size); pen.line(line, 2.4f, Tone.BODY); val e = ago.size * 2 - 2; pen.dot(p2[e], p2[e + 1], mix(by(4f, 5f, 5f, 5f), 5.5f, p), Tone.BODY)
    val o = comes(on(0f, 0f, 0f, 1f), p); val side = mix(18f, 24f, p); val ay = mix(y - 36, hero + 184, p); pen.box(side, ay - 0.5f, w - 2 * side, 1f, 0f, Tone.AXIS, o)
    pen.put(first, max(side, p2[0] - first.w / 2), y0 - 27, Tone.INK, o)
    for (i in dates.indices) { val t = dates[i]; val last = i == dates.lastIndex; pen.put(t, clamp(mix(20 + (i * 7) / 28f * (w - 40), (24 + st * (29.5f - (28 - i * 7))) * w / screen, p) - t.w / 2, side, w - side - t.w), ay + 7, if (last) Tone.INK else Tone.INK2, o) }
  }
}
