package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import kotlin.math.max
import kotlin.math.min
import org.json.JSONObject

/** Last night: when he was in which sleep (REM on top, then light, then deep); awake is a gap. While the length is the big number on the land the widget only says how it compares; else it has both. */
class Sleep(kit: Kit, o: JSONObject) : Face(kit, o.getString("title"), "moon") {
  override val tone = Tone.SLEEP; override val graph = 194f
  override val v = kit.words(o.getString("value"), "number"); private val pre = kit.words(o.getString("pre"), "sub"); private val more = kit.words(o.getString("more"), "mid"); private val than = kit.words(o.getString("than"), "sub"); private val brief = o.optString("brief").takeIf { it.isNotEmpty() }?.let { kit.words(it, "small") }; override val say = o.optString("say").takeIf { it.isNotEmpty() }?.let { kit.words(it, "text", minOf(330f, kit.screen - 48)) }
  private val from = kit.words(o.getString("from"), "small"); private val to = kit.words(o.getString("to"), "small"); private val until = kit.words(o.getString("until"), "small")
  private val kinds = o.getJSONArray("kinds").let { a -> Array(3) { kit.words(a.getJSONArray(it).getString(0), "mini") } }; private val long = o.getJSONArray("kinds").let { a -> Array(3) { kit.words(a.getJSONArray(it).getString(1), "miniBold") } }
  private val stage = o.getJSONArray("stages").let { a -> IntArray(a.length()) { a.getJSONArray(it).getInt(0) } }; private val mins = o.getJSONArray("stages").let { a -> FloatArray(a.length()) { a.getJSONArray(it).getDouble(1).toFloat() } }; private val slept = mins.sum()

  override fun paint(pen: Pen, w: Float, h: Float, p: Float) {
    val e = alone; val hero = spots.hero; val s = 22 / v.style.size; val z = snug; val y0 = by(h - 41 * z, h - 62 * z, h - 40 * min(1f, k + 0.05f), h - 92 * z); val low = secondY(h); val e1 = sm(0.38f, 0.90f, e); head(pen, p)
    val g0 = by(13f, 44 * k, 40 * k + (1 - k) * 22, 44 * k + 4); var rh = mix(by(min(mix(8f, 11f, clamp((h - 78) / 20)), (y0 - g0 + 3) / 3), (y0 - g0 - 12) / 3, min(25.5f * k - (1 - k) * 10, (y0 - g0 - 6) / 3), (y0 - g0 - 12) / 3), 50f, p); var gy = mix(g0, hero + 6, p); var bh = mix(by(6.5f, 15 * k, 17 * k, 24 * k), 30f, p)
    var x0 = mix(by(besideName(84f), 18f, 68f, 68f), 82f, p); var x1 = w - mix(by(18f, 18f, 74f, 74f), 88f, p); var there = 1f
    // he steps back to the week: the night grows small and becomes the last of its bars
    if (far { val t = clamp(at); val room = graph - 56; val b = last(at, w, room); there = 1 - sm(0.55f, 0.95f, t); x0 = mix(x0, b[0], t); x1 = mix(x1, b[0] + b[1], t); gy = mix(gy, hero + graph - 36 - b[2], t); rh = mix(rh, b[2] / 3, t); bh = mix(bh, b[2] / 3, t); bars(pen, w, hero + graph - 36, room, at, tone, Tone.SLEEP_OLD, 1f, there, x0, t) } && there <= 0f) { own(pen) {}; return }
    val whole = pen.all; val u = (x1 - x0) / slept
    own(pen) { counted(pen) { pen.put(v, mix(18f + aside, spots.number[0], p), mix(y0 - 30 * (1 - e), spots.number[1], p), Tone.INK, mix(sm(0.16f, 0.52f, p), 1f, e1), mix(s, 1f, p)) }
    val q = fast(p); val nx = 18 + aside + v.w * s + 6; val pw = pre.w * 14 / 17 + 3.5f; val ax = mix(18f + aside, by(18f + aside, 18f + aside, nx + pw, nx + pw), e); val ay = mix(y0, by(y0, low, y0 + 6.5f, y0 + 6.5f), e); val fits = by(min(1f, (w - 34 - aside - 16 * edit) / more.w), min(1f, (w - 32 - aside) / more.w), 1f, 1f); val size = mix(fits, by(16 / 22f, 16 / 22f, 14 / 22f, 14 / 22f), e)   // (in the small one it keeps clear of the edge, and of the mark at the corner while he changes his widgets)
    said(pen) {
      pen.put(pre, nx + (24 - nx) * q, mix(y0 + 6.5f, spots.sub[1], q), Tone.INK2, sm(0.6f, 1f, e) * goes(on(0f, 0f, 1f, 1f), p, 0.25f), 14 / 17f)
      pen.put(more, mix(ax, spots.sub[0], q), mix(ay, spots.sub[1] + 1, q), Tone.INK, comes(mix(on(if (brief == null) 1f else 0f, 1f, 1f, 1f), on(0f, if (brief == null) 1f else 0f, 1f, 1f), sm(0.2f, 0.7f, e)), p), mix(size, 17 / 22f, q)); if (brief != null) pen.put(brief, 18f + aside, low, Tone.INK2, sm(0.6f, 1f, e) * goes(on(0f, 1f, 0f, 0f), p, 0.25f)); if (brief != null) pen.put(brief, 18f + aside, y0 + 5, Tone.INK, (1 - sm(0f, 0.4f, e)) * goes(on(1f, 0f, 0f, 0f), p, 0.25f))   // the small one, while the big number says how long: "1 h 15 less" has no room there to say less than what
      val tx = ax + more.w * size + 4.5f; val ty = ay + mix(6.5f, -0.8f, e); pen.put(than, mix(by(tx, 18f + aside, tx, tx), spots.sub[0] + more.w * 17 / 22 + 5, q), mix(by(ty, low, ty, ty), spots.sub[1], q), Tone.INK2, comes(mix(on(0f, 1f, 1f, 1f), on(0f, 0f, 1f, 1f), sm(0.2f, 0.6f, e)), p), mix(14 / 17f, 1f, p))
      saying(pen, say, h, p)
    } }
    pen.all = whole * (1 - sm(0f, 0.45f, at))
    run {   // the two times never go through the night itself
      val up = p < 0.4f; val right = w - 18; val on = on(0f, 0f, 1f, 1f); val t = if (up) on * (1 - sm(0f, 0.2f, p)) else sm(0.55f, 0.92f, p); val y = if (up) 15f else gy + 3 * rh + 4; val c = if (up) 1f else 12.5f / 14
      pen.put(from, if (up) right - until.w - to.w - from.w - 8 else x0, y, Tone.INK2, t, c); pen.put(to, right - until.w - to.w - 4, 15f, Tone.INK2, if (up) t else 0f); pen.put(until, if (up) right - until.w else x1 - until.w * c, y, Tone.INK2, t, c)
    }
    pen.all = whole * there
    val gap = mix(by(0.4f, 0.5f, 0.6f, 0.6f), 0.6f, p) * there; val round = mix(by(3.2f, 6f, 8f, 10f), 11f, p); fun row(i: Int) = gy + (if (stage[i] == 2) 0 else if (stage[i] == 1) 1 else 2) * rh + rh / 2
    var x = x0; for (i in 1 until stage.size) { x += mins[i - 1] * u; if (stage[i] == 0 || stage[i - 1] == 0) continue; val a = row(i - 1); val b = row(i); pen.box(x - 0.75f, min(a, b), 1.5f, max(a, b) - min(a, b), 0.75f, Tone.LINK) }
    x = x0; for (i in stage.indices) { val bw = max(1.6f * there, mins[i] * u - 2 * gap); if (stage[i] > 0) pen.box(x + gap, row(i) - bh / 2, bw, bh, min(bh / 2, min(round, bw / 2)), if (stage[i] == 2) Tone.REM else if (stage[i] == 1) Tone.LIGHT else Tone.DEEP); x += mins[i] * u }
    pen.all = whole * (1 - sm(0f, 0.45f, at)); val lab = comes(on(0f, 0f, 1f, 1f), p); val side = mix(18f, 24f, p); for (i in 0..2) { val y = gy + i * rh + rh / 2 - 9; pen.put(kinds[i], side, y, Tone.INK2, lab); pen.put(long[i], w - side - long[i].w, y, Tone.INK, lab) }
    pen.all = whole
  }
}
