package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import org.json.JSONArray
import org.json.JSONObject

/**
 * Longer stretches of time on a widget's page (src/home/far.ts). The graph is one long strip and he steps back from it: the
 * seven bars of a week grow small and are the last of the month, the month becomes one bar of the year. at: which stretch, and
 * how far on the way to the next; 0 is the widget as it stands there by itself.
 */
class Far(private val kit: Kit, o: JSONObject, private val pick: Pick) {
  private class Span(val name: String, val days: Float, val value: Words?, val unit: Words?, val mid: Words?, val sub: Words?, val say: Words?, val first: Words?, val dates: List<Words>, val week: List<Pair<Words, Words>>, val usual: String)
  private fun JSONObject.w(k: String, type: String, wide: Float = 0f) = optString(k).takeIf { it.isNotEmpty() }?.let { if (wide > 0f) kit.words(it, type, wide) else kit.words(it, type) }
  private fun <T> JSONArray?.map(f: JSONArray.(Int) -> T) = this?.let { a -> List(a.length()) { a.f(it) } } ?: emptyList()
  private fun bold(i: Int, of: Int) = if (i == of - 1) "miniBold" else "mini"
  private val spans = o.getJSONArray("spans").map { i -> getJSONObject(i).let { s -> val d = s.optJSONArray("dates"); val k = s.optJSONArray("week"); Span(s.getString("name"), s.getDouble("days").toFloat(), s.w("value", "number"), s.w("unit", "unit"), s.w("mid", "mid"), s.w("sub", "sub"), s.w("say", "text", min(330f, kit.screen - 48)), s.w("first", "miniBold"),
    d.map { j -> kit.words(getString(j), bold(j, length())) }, k.map { j -> getJSONArray(j).let { q -> kit.words(q.getString(0), bold(j, 7)) to kit.words(q.getString(1), bold(j, 7)) } }, s.optString("usual")) } }
  /** What there is to choose from: one stretch alone is no choice. */
  val names = if (spans.size > 1) spans.map { it.name } else emptyList()
  /** Oldest first: how many days ago, and how much. */
  val ago = o.getJSONArray("points").let { a -> FloatArray(a.length()) { a.getJSONArray(it).getDouble(0).toFloat() } }; val v = o.getJSONArray("points").let { a -> FloatArray(a.length()) { a.getJSONArray(it).getDouble(1).toFloat() } }
  private val known = BooleanArray(400).also { for (a in ago) if (a >= 0 && a < it.size) it[a.toInt()] = true }
  private class Month(val from: Float, val to: Float, val v: Float, val name: Words, val said: Said?)
  /** What one of them says when he points at it: its number, which it is, and what stands after that (nothing: what its stretch says there). */
  private class Said(val words: String, val name: String, val sub: String)
  private val said = HashMap<Int, Said>().also { m -> o.optJSONArray("said")?.let { a -> for (i in 0 until a.length()) a.getJSONArray(i).let { m[it.getInt(0)] = Said(it.getString(1), it.getString(2), it.optString(3)) } } }; private val one: String = o.optString("one")
  /** A night nobody measured that he can still put in. */
  class Open(val day: Int, val what: String, val sub: String, val lines: JSONArray?)
  private val open = o.optJSONArray("open").map { i -> getJSONArray(i).let { Open(it.getInt(0), it.getString(1), it.getString(2), it.optJSONArray(3)) } }
  private val months = o.optJSONArray("months").map { i -> getJSONArray(i).let { Month(it.getDouble(0).toFloat(), it.getDouble(1).toFloat(), it.getDouble(2).toFloat(), kit.words(it.getString(3), bold(i, length())), it.optString(4).takeIf(String::isNotEmpty)?.let { w -> Said(w, it.getString(5), "") }) } }

  /** The stretch he is coming from, and how far he is on the way to the next. */
  private var i = 0; private var f = 0f; private val next get() = min(i + 1, spans.lastIndex)
  private fun stand(at: Float) { i = clamp(at, 0f, spans.lastIndex.toFloat()).toInt(); f = clamp(at - i) }
  private fun long(i: Int) = max(7f, spans[i].days)   // one night is the last of seven
  /** So many days fit beside each other: every moment on the way the same share larger than the one before. */
  private fun wide(a: Float, b: Float) = a * (b / a).pow(f)
  /** How much there is of the words of stretch j: the old ones are gone before the new ones come, and one that he only goes past says nothing. */
  private fun here(j: Int, at: Float) = if (past[j]) 0f else sm(0.55f, 1f, 1 - abs(at - j)); private val past = BooleanArray(spans.size)
  /** He has chosen stretch j; at: where the graph is just now. */
  fun go(j: Int, at: Float) { for (k in 1..spans.lastIndex) if (k == j) past[k] = false else if (here(k, at) < 0.02f) past[k] = true }

  /** The number and what stands round it; the one he points at takes its place. */
  fun words(pen: Pen, s: Spots, at: Float) {
    val p = pick.v; val gone = 1 - sm(0f, 0.40f, p); val q0 = spans[clamp(at, 0f, spans.lastIndex.toFloat()).roundToInt()]
    of(pick.said)?.let { d -> val o = sm(0.25f, 0.85f, p); if (o <= 0f) return@let; val y = 5 * (1 - o); val v = kit.words(d.words, "number"); pen.put(v, s.number[0], s.number[1] + y, Tone.INK, o); val u = if (pick.said >= Pick.MONTH) q0.unit else one.takeIf { it.isNotEmpty() }?.let { kit.words(it, "unit") }; u?.let { pen.put(it, s.number[0] + v.w + 8, s.unit[1] + y, Tone.INK2, o) }
      val m = kit.words(d.name, "mid"); pen.put(m, s.sub[0], s.sub[1] + 1 + y, Tone.INK, o, 17 / 22f); d.sub.ifEmpty { q0.usual }.takeIf { it.isNotEmpty() }?.let { pen.put(kit.words(it, "sub"), s.sub[0] + m.w * 17 / 22 + 5, s.sub[1] + y, Tone.INK2, o) } }
    for (j in 1..spans.lastIndex) { val o = here(j, at) * gone; if (o <= 0f) continue; val q = spans[j]; val y = 5 * (1 - o)
      q.value?.let { v -> pen.put(v, s.number[0], s.number[1] + y, Tone.INK, o); q.unit?.let { pen.put(it, s.number[0] + v.w + 8, s.unit[1] + y, Tone.INK2, o) } }
      q.mid?.let { m -> pen.put(m, s.sub[0], s.sub[1] + 1 + y, Tone.INK, o, 17 / 22f); q.sub?.let { pen.put(it, s.sub[0] + m.w * 17 / 22 + 5, s.sub[1] + y, Tone.INK2, o) } }
      q.say?.let { pen.put(it, s.say[0], s.say[1] + y, Tone.INK, o) } }
  }

  // ---------- what the finger is at ----------
  private fun of(id: Int) = if (id >= Pick.MONTH) months.getOrNull(id - Pick.MONTH)?.said else said[id]
  private val lines = spans.any { it.first != null }
  /** The one the finger is at, in stretch j, on a page so wide: the nearest that has something to say; none: there is none, or the stretch is a single night. */
  fun near(px: Float, w: Float, j: Int): Int? {
    if (spans[j].days < 2) return null; if (lines) { val n = spans[j].days; val st = (w - 2 * SIDE) / (n + 2); val d = n + 1.5f - (px - SIDE) / st; return ago.filter { it < n && it.toInt() in said }.minByOrNull { abs(it - d) }?.toInt() }
    lay(j.toFloat(), w); if (yearly(j)) return months.indices.filter { months[it].said != null }.minByOrNull { abs((x(months[it].from) + x(months[it].to)) / 2 - px) }?.let { it + Pick.MONTH }
    return ago.filter { it >= end(j) && it < long(j) + end(j) && it.toInt() in said }.minByOrNull { abs(x(it) - px) }?.toInt()
  }
  /** The night without a bar that the finger is on, if he can still put it in; where: how wide a day is there. */
  fun free(px: Float, w: Float, j: Int): Open? { if (lines || spans[j].days < 2 || yearly(j)) return null; lay(j.toFloat(), w); val slot = plot / n; return open.filter { it.day >= end(j) && it.day < long(j) + end(j) && !known[it.day] }.minByOrNull { abs(x(it.day.toFloat()) - px) }?.takeIf { abs(x(it.day.toFloat()) - px) <= max(slot / 2, 10f) } }
  /** The middle of a day in the stretch that was laid last. */
  fun middle(day: Int) = x(day.toFloat())
  /** The middle of those pluses, from the top of what they stand on. */
  var plusAt = 0f; private set
  /** A day nobody knows anything of; plus: he can still put it in. */
  private val plus = kit.icon("plus")
  fun gap(pen: Pen, day: Int, x: Float, base: Float, o: Float, wide: Boolean) { if (o <= 0f) return; if (wide && open.any { it.day == day }) { plusAt = base - PLUS / 2 - 6; pen.box(x - 14, base - 34, 28f, 28f, 14f, Tone.SOFT, o); pen.icon(plus, x - 7, base - 27, 14f, Tone.INK2, o, 2.1f) } else pen.dot(x, base - 6, 1.8f, Tone.MARK, o) }

  // ---------- one of something a day: bars ----------
  private val back = o.optDouble("back", 0.0).toFloat()   // nothing new for a week or longer: the first stretch ends so many days ago
  private val most = FloatArray(spans.size) { j -> if (yearly(j)) max(1f, months.maxOf { it.v }) else { var m = 1f; for (k in ago.indices) if (ago[k] < long(j) + end(j)) m = max(m, v[k]); m } }
  /** The longest day of each month. */
  private val peak = FloatArray(months.size) { m -> var p = months[m].v; for (k in ago.indices) if (ago[k] <= months[m].from && ago[k] >= months[m].to) p = max(p, v[k]); p }
  private fun yearly(j: Int) = months.isNotEmpty() && spans[j].days > 31
  /** Where a stretch ends, in days ago: the last day of the year's strip still lies ahead, because this month isn't over. */
  private fun end(j: Int) = if (yearly(j)) months.last().to else if (j == 0) back else 0f
  /** The day that is lit when he points at none: today, and none when there is nothing from it. */
  private fun newest(d: Int) = d == 0
  private fun days(j: Int) = if (yearly(j)) months[0].from + 1 - end(j) else long(j)
  private var plot = 0f; private var n = 7f; private var right = 0f
  private fun lay(at: Float, w: Float) { stand(at); plot = w - 2 * SIDE; val a = days(i); val b = days(next); n = wide(a, b); right = mix(end(i), end(next), if (a == b) f else (n - a) / (b - a)) }
  /** The middle of a day, so many days ago. */
  private fun x(day: Float) = SIDE + plot - (day + 0.5f - right) / n * plot
  private fun thick(slot: Float) = slot * mix(28f / (plot / 7), 0.64f, clamp((n - 7) / 23))
  /** Where the bar of today stands, for the night that grows into it: its left, how wide, how high. */
  fun last(at: Float, w: Float, room: Float): FloatArray { lay(at, w); val b = thick(plot / n); return floatArrayOf(x(0f) - b / 2, b, if (ago.isNotEmpty() && ago.last() == 0f) high(v.last(), room) else 0f) }
  private fun high(v: Float, room: Float) = max(3f, v / mix(most[i], most[next], f) * room)
  /** base: where the bars stand; room: how high the highest is; gaps: how much there is of the marks for days nobody knows; night: how much the one of today is still the night itself, free: where that begins; the others come up once it has gone past them. On the way to the year the days of a month draw together until they are its one bar, each month by itself with room beside it. */
  fun bars(pen: Pen, w: Float, base: Float, room: Float, at: Float, tone: Tone, old: Tone, gaps: Float = 1f, night: Float = 0f, free: Float = Float.MAX_VALUE, grown: Float = 1f) {
    lay(at, w); val slot = plot / n; pen.box(SIDE, base - 0.5f, plot, 1f, 0f, Tone.AXIS); val year = if (yearly(i)) 1f else if (yearly(next)) f else 0f; fun edge(c: Float) = sm(SIDE - slot / 2, SIDE + slot / 2, c + 0.01f)
    if (year < ONE) { val melt = sm(0.04f, ONE, year); val thin = thick(slot); val b = mix(thin, slot * MONTHS, melt); val beyond = if (melt > 0f) slot * 12 else 0f; var k = ago.lastIndex; var m = months.lastIndex; var cut = -1; val soft = sm(0.4f, 0.9f, melt)
      for (d in floor(right).toInt()..ceil(right + n).toInt()) { val raw = x(d.toFloat()); if (raw < SIDE - slot / 2 - beyond) break; while (m > 0 && months[m].from < d) m--; val own = months.getOrNull(m)?.takeIf { melt > 0f }; val c = own?.let { val mid = (x(it.from) + x(it.to)) / 2; mid + (raw - mid) * mix(1f, MONTHS, melt) } ?: raw; if (c < SIDE - slot / 2 || c > SIDE + plot) continue; while (k >= 0 && ago[k] < d) k--; val has = k >= 0 && ago[k] == d.toFloat(); if (!has && melt <= 0f) { if (d >= 0) gap(pen, d, c, base, gaps * edge(c) * (if (d == 0) 1 - night else 1f) * grown, slot > 30); continue }
        val today = d == 0; val up = if (grown < 1f && !today) sm(-2f, slot - thin, free - c - thin / 2) * sm(0.05f, 0.45f, grown) else 1f; val whole = own; val h = mix(if (has) high(v[k], room) * up else 0f, whole?.v?.let { if (it > 0f) high(it, room) else 0f } ?: 0f, melt); if (h <= 0f) continue
        // nearly one: what is left of a month gets the round corners its one bar has
        if (whole != null && soft > 0f && cut != m) { if (cut >= 0) pen.board.pop(); cut = m; val mid = (x(whole.from) + x(whole.to)) / 2; val half = (whole.from - whole.to + 1) * slot * mix(1f, MONTHS, melt) / 2; val l = max(SIDE, mid - half); val r = min(SIDE + plot, mid + half); val top = mix(high(peak[m], room), high(whole.v, room), melt); pen.board.push(); pen.board.clip(l, base - top, max(0.1f, r - l), top, min(9f, (r - l) / 2) * soft) }
        bar(pen, c - b / 2, base - h, b, h, min(9f, min(b, h) / 2) * (1 - melt), tone, old, mix(pick.lit(d, newest(d)), if (whole == null) 0f else pick.lit(Pick.MONTH + m, m == months.lastIndex), melt), edge(c) * up * if (today) 1 - night else 1f) }
      if (cut >= 0) pen.board.pop() }
    else { for ((k, m) in months.withIndex()) { if (m.v <= 0f) continue; val c = (x(m.from) + x(m.to)) / 2; val half = (m.from - m.to + 1) * slot * MONTHS / 2; val left = max(SIDE, c - half); val b = min(SIDE + plot, c + half) - left; if (b <= 0.5f) continue; val h = high(m.v, room); bar(pen, left, base - h, b, h, min(9f, b / 2), tone, old, pick.lit(Pick.MONTH + k, k == months.lastIndex), 1f) } }
    for (j in spans.indices) { val o = here(j, at); if (o <= 0f) continue; val q = spans[j]   // the words under and over them go before they would touch, and at the edge
      q.week.forEachIndexed { k, (name, much) -> val day = 6 - k + back.toInt(); val c = x(day.toFloat()); val lit = pick.lit(day, newest(day)); val e = o * out(c - name.w / 2); ink(pen, name, c - name.w / 2, base + 7, lit, e * sm(30f, 41f, slot)); if (much.text.isNotEmpty()) ink(pen, much, c - much.w / 2, base - high(v.getOrElse(ago.indexOfFirst { it == day.toFloat() }) { 0f }, room) - 21, lit, e * sm(37f, 43f, slot)) }
      if (yearly(j)) months.forEachIndexed { k, m -> if ((months.lastIndex - k) % 2 == 0) { val c = (x(m.from) + x(m.to)) / 2 - m.name.w / 2; ink(pen, m.name, c, base + 7, pick.lit(Pick.MONTH + k, k == months.lastIndex), o * out(c)) } } else dates(pen, q, q.days - 1, w, base, o) { x(it) } }
  }
  private fun out(left: Float) = sm(SIDE - 24, SIDE - 2, left)
  /** One goes dim while another is lit: never both half gone. */
  private fun bar(pen: Pen, x: Float, y: Float, w: Float, h: Float, r: Float, tone: Tone, old: Tone, lit: Float, o: Float) { if (lit < 1f) pen.box(x, y, w, h, r, old, o); if (lit > 0f) pen.box(x, y, w, h, r, tone, o * lit) }
  private fun ink(pen: Pen, t: Words, x: Float, y: Float, lit: Float, o: Float) { if (lit < 1f) pen.put(t, x, y, Tone.INK2, o * (1 - lit)); if (lit > 0f) pen.put(t, x, y, Tone.INK, o * lit) }
  /** long: how many days ago the first of them is. */
  private fun dates(pen: Pen, q: Span, long: Float, w: Float, base: Float, o: Float, x: (Float) -> Float) { val last = q.dates.lastIndex; if (last < 1) return; val each = x(0f) - x(long / last); q.dates.forEachIndexed { k, d -> val c = x(long * (last - k) / last); pen.put(d, clamp(c - d.w / 2, SIDE, w - SIDE - d.w), base + 7, if (k == last) Tone.INK else Tone.INK2, o * sm(SIDE - 30, SIDE - 3, c) * sm(d.w + 8, d.w + 18, each)) } }

  // ---------- something read now and then: a line ----------
  /** The same without the ups and downs from day to day (Trend.kt). */
  private val calm by lazy { calm(v) }; private val low = FloatArray(spans.size); private val top = FloatArray(spans.size); private val xy = FloatArray(ago.size * 2 + 2); private val curve = kit.shape()
  init { for (j in spans.indices) { var a = Float.MAX_VALUE; var b = -Float.MAX_VALUE; for (k in ago.indices) if (ago[k] < spans[j].days) { a = min(a, v[k]); b = max(b, v[k]) }; low[j] = a; top[j] = b } }
  /** y0, y1: between these the highest and the lowest stand; least: the smallest difference that fills them; base: the line under them. */
  fun line(pen: Pen, w: Float, y0: Float, y1: Float, base: Float, least: Float, at: Float, tone: Tone) {
    stand(at); val days = wide(spans[i].days + 2, spans[next].days + 2) - 2; val st = (w - 2 * SIDE) / (days + 2); fun x(d: Float) = SIDE + st * (days + 1.5f - d)
    val mid = mix(low[i] + top[i], low[next] + top[next], f) / 2; val span = mix(max(least, top[i] - low[i]), max(least, top[next] - low[next]), f); var a = ago.indexOfFirst { it < days }; if (a < 0) a = ago.lastIndex
    val count = ago.size - a; val each = if (count > 1) sm(5f, 13f, (x(ago.last()) - x(ago[a])) / (count - 1)) else 1f; fun y(k: Int) = y0 + (0.5f + (mid - mix(calm[k], v[k], each)) / span) * (y1 - y0)
    var m = 0
    // on the way the line runs on to the graph's edge; standing still it begins with the first one there is
    val on = sm(0f, 0.12f, f) * (1 - sm(0.88f, 1f, f)); if (a > 0 && on > 0f) { val g = (ago[a - 1] - days) / max(1e-3f, ago[a - 1] - ago[a]); xy[0] = mix(x(ago[a]), x(days), on); xy[1] = mix(y(a), mix(y(a - 1), y(a), g), on); m = 1 }
    for (k in a until ago.size) { xy[m * 2] = x(ago[k]); xy[m * 2 + 1] = y(k); m++ }
    if (m > 1) { curve.through(xy, m); pen.line(curve, 2.4f, tone) }; pen.box(SIDE, base - 0.5f, w - 2 * SIDE, 1f, 0f, Tone.AXIS)
    // the dot is at its end, or at the day he points at
    val g = min(pick.dot, ago[a]); var k = a; while (k < ago.lastIndex && ago[k + 1] >= g) k++; val next = min(k + 1, ago.lastIndex); val gx = x(g); val gy = if (next == k) y(k) else mix(y(k), y(next), (ago[k] - g) / (ago[k] - ago[next])); if (pick.v > 0f) pen.box(gx - 0.75f, y0 - 6, 1.5f, base - y0 + 6, 0.75f, Tone.AXIS, pick.v); pen.dot(gx, gy, 5.5f, tone)
    for (j in spans.indices) { val o = here(j, at); if (o <= 0f) continue; val q = spans[j]; q.first?.let { val l = max(SIDE, xy[0] - it.w / 2); pen.put(it, l, beside(xy, m, l, l + it.w), Tone.INK, o) }; dates(pen, q, q.days, w, base, o) { x(it) } }
  }
  companion object {
    /** A free day's plus: how large its circle is. */ const val PLUS = 28f
    private const val SIDE = 24f
    /** So far on the way to the year the days of a month have become one bar. */
    private const val ONE = 0.52f
    /** How much of its room a month's bar takes. */
    private const val MONTHS = 0.64f
    /** How high the first one's number stands (from l to r) so that the line never goes through it: over the line, or under it where that climbs away. */
    fun beside(xy: FloatArray, n: Int, l: Float, r: Float): Float {
      var hi = xy[1]; var lo = xy[1]
      for (k in 1 until n) { val x0 = xy[k * 2 - 2]; val x1 = xy[k * 2]; if (x0 > r + 4) break; if (x1 < l - 4) continue; val y0 = xy[k * 2 - 1]; val y1 = xy[k * 2 + 1]; for (x in floatArrayOf(max(x0, l - 4), min(x1, r + 4))) { val y = mix(y0, y1, clamp((x - x0) / max(1e-3f, x1 - x0))); hi = min(hi, y); lo = max(lo, y) } }
      return if (xy[1] - hi > 9) lo + 7 else hi - 27
    }
    /** A line without the ups and downs from day to day: what is left to see of it where there is no room for them. Its ends are the real ones. */
    fun calm(v: FloatArray) = FloatArray(v.size) { i -> val r = minOf(4, i, v.size - 1 - i); var s = 0f; for (j in i - r..i + r) s += v[j]; s / (2 * r + 1) }
  }
}
