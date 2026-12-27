package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import kotlin.math.max
import kotlin.math.min
import org.json.JSONObject

/** Yesterday, today and what comes: up to five trainings, each with its own figure. */
class Week(kit: Kit, o: JSONObject) : Face(kit, o.getString("title"), "week") {
  override val tone = Tone.DONE; override val graph = 109f
  private val short = kit.words(o.getString("short"), "unit"); private val u = kit.words(o.getString("unit"), "unit"); private val half = (kit.screen - 40) / 2; private val shrunk = 22 / kit.look.type("number").size
  private val room = kit.screen - 56 - u.w; override val v = kit.cut(o.getString("value"), "number", room / 0.74f); private val fit = min(1f, room / v.w)   // on its page a long name is set a little smaller, and only a very long one is cut
  private val few = kit.cut(o.getString("value"), "number", (half - 36) / shrunk); private val both = few.w * shrunk + 5 + short.w * 0.7f <= half - 36
  private val sub = kit.words(o.getString("sub"), "sub"); override val say = o.optString("say").takeIf { it.isNotEmpty() }?.let { kit.words(it, "text", minOf(330f, kit.screen - 48)) }
  private class Day(val fig: Drawing, val day: Words, val name: Words, val brief: Words, val at: Words, val whole: Words, val one: Words, val about: Words, val state: String, val off: Int)
  private val days = o.getJSONArray("days").let { a -> List(a.length()) { i -> a.getJSONObject(i).let { Day(kit.figure(it.getString("figure")), kit.words(it.getString("day"), if (it.getInt("off") == 0) "tinyBold" else "tiny"), kit.cut(it.getString("name"), "row", kit.screen - 28 - 72 - 18 - 12 - kit.words(it.getString("about"), "tiny").w), kit.cut(it.getString("name"), "row", (half - 63 - 12) / 0.95f), kit.words(it.getString("when"), "tiny").let { t -> if (t.w <= half - 63 - 8) t else kit.cut(it.optString("brief", it.getString("when")), "tiny", half - 63 - 8) }, kit.words(it.getString("when"), "tiny"), kit.cut(it.getString("name"), "row", kit.screen - 28 - 56 - 18 - 8 - 10 - kit.words(it.getString("when"), "tiny").w - kit.words(it.getString("about"), "tiny").w), kit.words(it.getString("about"), "tiny"), it.getString("state"), it.getInt("off")) } } }

  /** A training's round sign: filled when it is done, ringed when it is today's. s: its size against 46. */
  private fun sign(pen: Pen, d: Day, x: Float, y: Float, s: Float, o: Float) {
    val r = 23 * s; when (d.state) { "done" -> pen.dot(x + r, y + r, r, Tone.DONE, o); "now" -> pen.ring(x + r, y + r, r - 1.1f * s, 2.2f * s, Tone.INK, o); else -> pen.dot(x + r, y + r, r, Tone.SOFT, o) }
    pen.icon(d.fig, x + r - 12.5f * s, y + r - 12.5f * s, 25 * s, if (d.state == "done") Tone.ON_DONE else if (d.state == "now") Tone.INK else Tone.INK2, o)
  }
  override fun paint(pen: Pen, w: Float, h: Float, p: Float) {
    val y = valueY(h); val q = fast(p); val first = max(0, days.indexOfFirst { it.state != "done" }); head(pen, p); val hero = spots.hero
    fun m(a: Float, b: Float) = mix(a, b, p)
    said(pen) {   // small: what comes next and when. Square: today and the next two. Wide: the five side by side. Big: the five under each other, with everything there is to say
      val s = 22 / v.style.size; val o = comes(on(1f, 0f, 0f, 0f), p); val low = p < 0.3f && part[0] > 0.5f; val word = if (low) few else v; pen.put(word, m(18f + aside, spots.number[0]), mix(y, spots.number[1] + (1 - fit) * (v.style.line / 2 + 0.355f * v.style.size), q), Tone.INK, o, m(s, fit))
      pen.put(if (low) short else u, m(18 + aside + word.w * m(s, fit) + 5, spots.unit[0] - v.w * (1 - fit)), mix(y + 6, spots.unit[1], q), Tone.INK2, if (!low) sm(0.36f, 0.8f, p) else if (both) o * (1 - sm(0.05f, 0.25f, p)) else 0f, m(0.7f, 1f))
      pen.put(sub, spots.sub[0], spots.sub[1], Tone.INK2, sm(0.30f, 0.8f, p)); if (say != null) pen.put(say, spots.say[0], spots.say[1], Tone.INK, sm(0.34f, 0.84f, p))
    }
    val n = max(3, days.size); val cw = (w - 20) / n; val cs = min(48f, h - 78); val gap = max(0f, h - 42 - cs - 24) / 3; val ns = if (202 * k < 180) 2 else 3; val rq = (h - 48) / ns; val cq = min(if (ns == 2) 42f else 38f, rq - 6); val rb = (h - 50) / n; val cb = min(44f, rb - 8); val from = min(max(0, days.size - ns), max(0, days.indexOfFirst { it.off == 0 })); val pw = (screen - 28) / n
    // on the way to the small or the wide one the names go first, and only then the signs set off: they'd pass over them. To the small one a sign goes aside before it goes up, round the title
    val go = part[0] + part[2]; val rows = 1 - sm(0.03f, 0.24f, go); val set = if (go > 0f && go < 1f) sm(0.14f, 1f, go) else go; val s0 = part[0] / max(go, 1e-3f); val aside = mix(set, sm(0.14f, 0.66f, go), s0); val up = mix(set, sm(0.46f, 1f, go), s0)
    fun by(a: Float, b: Float, c: Float, e: Float, set: Float): Float { val row = if (part[1] + part[3] > 0) (b * part[1] + e * part[3]) / (part[1] + part[3]) else b; return if (go > 0) mix(row, (a * part[0] + c * part[2]) / go, set) else row }
    val own = clamp(rest - 14 - (42 + name.w * 15 / 28 + 7), 28f, 34f)   // the sign on the small one: beside its title, never on it
    for ((i, d) in days.withIndex()) {
      val j = i - from; val here = if (j in 0 until ns) 1f else 0f; val mid = 10 + (i + 0.5f) * cw; val y1 = 42 + clamp(j.toFloat(), 0f, ns - 1f) * rq + (rq - cq) / 2; val y3 = 42 + i * rb + (rb - cb) / 2
      sign(pen, d, m(by(w - 14 - own, 14f, mid - cs / 2, 16f, aside), 14 + (i + 0.5f) * pw - 28), mix(by(11f, y1, 38 + gap, y3, up), hero + 12, q), m(by(own / 46, cq / 46, cs / 46, cb / 46, set), 56 / 46f), comes(on(if (i == first) 1f else 0f, here, 1f, 1f) * if (i == first) 1f else mix(1f, rows, sm(0f, 0.2f, part[0])), p))
      pen.put(d.day, m(mid, 14 + (i + 0.5f) * pw) - d.day.w / 2, mix(38 + gap + cs + 6 + gap * 0.4f, hero + 75, q), if (d.off == 0) Tone.INK else Tone.INK2, comes(on(0f, 0f, 1f, 0f), p))
      val lo = rows * on(0f, here, 0f, 1f) * (1 - sm(0f, 0.2f, p)); val tx = this.by(Float.NaN, 14 + cq + 11, Float.NaN, 16 + cb + 12); val cy = this.by(Float.NaN, y1 + cq / 2, Float.NaN, y3 + cb / 2)
      val line = part[3] * (1 - sm(36f, 42f, rb)); val word = if (part[1] > 0.5f) d.brief else if (line > 0.5f) d.one else d.name   // the big one on a short phone: when stands beside what, as the meals do in Food
      pen.put(word, tx, cy - 21 + 9.5f * (if ((if (part[1] > 0.5f) d.at else d.whole).text.isEmpty()) 1f else line), Tone.INK, lo, by(0.95f, 0.95f, 0.95f, 1f)); if ((if (part[1] > 0.5f) d.at else d.whole).text.isNotEmpty()) pen.put(if (part[1] > 0.5f) d.at else d.whole, tx + (word.w + 8) * line, cy + 1 - 9.5f * line, Tone.INK2, lo); pen.put(d.about, w - 18 - d.about.w, cy - 9, Tone.INK2, on(0f, 0f, 0f, 1f) * (1 - sm(0f, 0.2f, p)))
    }
  }
}
