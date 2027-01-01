package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.stage.Small
import dev.aven2.home.stage.SmallLay
import dev.aven2.home.stage.SmallTold
import dev.aven2.home.stage.WheelTold
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import org.json.JSONArray
import org.json.JSONObject

/** What stands on a small pop-up (stage/Small.kt): its name and a way out, what there is to pick from, what it comes to, one or two wheels, and Save. */
class SmallPiece(private val screen: HomeScreen) : Piece() {
  private val kit = screen.kit; private val g = screen.widgets.small; private val stage get() = screen.stage; private var day = 1f; private var w = 0f; private var h = 0f; private val cross = kit.shape(); private var names: List<Words> = emptyList(); private var wide = kit.look.size("small"); private var room = wide - 2 * SIDE
  /** What stood on the pill it grew out of. */
  private var was: HomeWords.Row? = null
  /** The land draws the glass and something lies between: it brings a ground of its own. */
  var solid = false
  /** Its number is the land's own and is still on its way. */
  private var flies = false

  // ---------- what it is told ----------
  fun read(o: JSONObject): SmallTold {
    fun <T> all(a: JSONArray?, one: (Int) -> T) = List(a?.length() ?: 0) { one(it) }
    val c = o.optJSONArray("chips"); val a = o.getJSONArray("wheels"); val s = o.optJSONArray("sums"); fun pairs(a: JSONArray?) = all(a) { i -> a!!.getJSONArray(i).let { it.getString(0) to it.getString(1) } }
    return SmallTold(o.getString("what"), o.getString("title"), o.getString("sub"), o.getString("ok"), all(c) { i -> c!!.getJSONObject(i).let { SmallTold.Chip(it.getString("id"), it.getString("name"), it.getInt("at"), pairs(it.optJSONArray("lines"))) } }, o.optInt("pick"),
      all(a) { i -> a.getJSONObject(i).let { m -> val r = m.getJSONArray("rows"); WheelTold(m.getString("name"), m.getInt("least"), m.getInt("step"), all(r) { r.getString(it) }, m.getInt("at"), m.optBoolean("turns")) } }, pairs(s), pairs(o.optJSONArray("lines")))
  }
  /** What there is to pick stands in as few rows as it fits in, all about equally long; a name that is too long for half a row, or for the whole of its own, ends in "…". */
  fun lay(t: SmallTold, row: HomeWords.Row? = null): SmallLay {
    was = row; wide = if (row != null) stage.frame.w - 28 else kit.look.size("small"); room = wide - 2 * SIDE; var top = 68f; val out = ArrayList<FloatArray>()
    if (t.chips.isNotEmpty()) {
      val n = t.chips.size; fun long(k: IntRange) = k.sumOf { (names[it].w + 2 * PAD).toDouble() }.toFloat() + GAP * (k.count() - 1)
      names = t.chips.map { kit.words(it.name, "chip") }; if (long(0 until n) > room) names = t.chips.map { kit.cut(it.name, "chip", (room - GAP) / 2 - 2 * PAD) }
      /** From this one on in so many rows, the longest of them as short as it can be; null: that doesn't fit. */
      fun rows(i: Int, r: Int): List<IntRange>? = if (r == 1) listOf(i until n).takeIf { long(i until n) <= room } else (i + 1..n - r + 1).filter { long(i until it) <= room }.mapNotNull { j -> rows(j, r - 1)?.let { listOf(i until j) + it } }.minByOrNull { all -> all.maxOf { long(it) } }
      for (k in (1..n).firstNotNullOf { rows(0, it) }) { if (k.count() == 1) names = names.mapIndexed { i, w -> if (i == k.first) kit.cut(t.chips[i].name, "chip", room - 2 * PAD) else w }; val even = (room - GAP * (k.count() - 1)) / k.count(); val same = k.all { names[it].w + 2 * PAD <= even }; val more = (room - long(k)) / k.count(); var x = SIDE; for (i in k) { val b = if (same) even else names[i].w + 2 * PAD + more; out.add(floatArrayOf(x, top, b, 44f)); x += b + GAP }; top += 44 + GAP }
      top += 4
    }
    val lines = top; val n = t.lines.size + (t.chips.maxOfOrNull { it.lines.size } ?: 0); if (n > 0) top += n * LINE + 10; val wheels = top + if (t.sums.isEmpty()) 0f else 34f; return SmallLay(out, lines, top, wheels, wheels + Small.WHEELS + 70, wide)   // what it comes to stands over the wheel: the night's digits fly there, and never through its lines
  }

  // ---------- one picture ----------
  fun step() {
    if (!g.up) { o = 0f; return }; val b = g.box; x = b[0]; y = b[1]; w = b[2]; h = b[3]; o = clamp(stage.glass.v) * (if (g.given) g.holds else g.seen); day = sm(0.3f, 0.7f, stage.day.v); flies = digits.same && g.p.v < 0.997f
    shows(day, w, h, g.p.v, g.go.v, g.cross.v, g.shake.v, g.chose.v, g.pick.toFloat(), g.reels[0].pos, g.reels[1].pos, if (solid) 1f else 0f, g.holds, if (g.fine) 1f else 0f, if (flies) 1f else 0f, (g.sum?.second ?: "").hashCode().toFloat())
  }
  override fun draw(pen: Pen) {
    val t = g.told ?: return; val all = pen.all; val q = clamp(g.p.v); pen.day = day; pen.board.push(); if (solid && !g.given) pen.box(0f, 0f, w, h, g.corner, Tone.GROUND); if (g.plus > 0f) plus(pen, q); pen.board.clip(0f, 0f, max(1f, w), max(1f, h), max(0.1f, g.corner)); val mid = wide / 2
    // out of a button or a day it comes as a whole, small first; out of the pill it is its own size from the start
    val scale = if (g.row) 1f else max(0.05f, w / wide); if (scale != 1f) pen.board.scale(scale); val foot = h / scale
    val r = if (g.row) was else null; val stays = if (g.kept) 0f else 1f; val same = stays == 1f && r?.main?.text == t.title   // the same word at both ends stays that word
    if (r != null) { val o = (1 - sm(0f, 0.17f, q)) * stays;   // the button's own words are away before the pop-up's come, and the other way round
      if (!same) pen.put(r.main, mix(22f, 18f, q), mix(13f, 15f, q), Tone.INK, o); r.rest?.let { pen.put(it, mix(22f, 18f, q), mix(34f, 40f, q), Tone.INK2, o) } }
    val head = if (digits.same) sm(0.62f, 0.96f, g.p.v) * g.said else if (g.row) sm(0.19f, 0.46f, q) else g.said; if (same) { val n = kit.words(t.title, "head2"); val k = mix(r!!.main.style.size / n.style.size, 1f, q); pen.put(n, mix(22f, 18f, q), mix(13f, 15f, q) + n.style.line * (1 - k) / 2, Tone.INK, 1f, k) } else if (g.holds > 0f) { pen.put(kit.cut(t.title, "head2", wide - 76), mix(22f, 18f, q), mix(12f, 15f, q), Tone.INK, max(head, g.holds)); pen.put(kit.cut(t.sub, "small", wide - 76), mix(22f, 18f, q), mix(34f, 40f, q), Tone.INK2, max(head, g.holds)) }
    else pen.put(kit.cut(t.title, "head2", wide - 76), 18f, 15f, Tone.INK, head); if (g.holds <= 0f) pen.put(kit.cut(t.sub, "small", wide - 76), 18f, 40f, Tone.INK2, head); pen.all = all * g.said   // the night's digits come down past it first
    val cx = wide - 32; pen.box(cx - 17, 15f, 34f, 34f, 17f, Tone.INK, 0.10f + 0.12f * g.cross.v); cross.clear(); cross.move(cx - ARM, 32 - ARM); cross.line(cx + ARM, 32 + ARM); cross.move(cx + ARM, 32 - ARM); cross.line(cx - ARM, 32 + ARM); pen.line(cross, 1.575f, Tone.INK)
    // never behind Save while it is still low
    pen.board.push(); pen.board.clip(0f, 0f, wide, max(1f, foot - 66), 0.1f)
    g.lay.chips.forEachIndexed { i, c -> val on = if (i == g.pick) g.chose.v else if (i == g.before) 1 - g.chose.v else 0f; pen.box(c[0], c[1], c[2], c[3], 22f, Tone.SOFT, 1 - on); pen.box(c[0], c[1], c[2], c[3], 22f, Tone.BUTTON, on); val n = names[i]; val nx = c[0] + (c[2] - n.w) / 2; pen.put(n, nx, c[1], Tone.INK, 1 - on); pen.put(n, nx, c[1], Tone.BUTTON_INK, on) }
    val past = if (digits.same) head else 1f; val own = t.chips.maxOfOrNull { it.lines.size } ?: 0; t.chips.forEachIndexed { i, c -> val on = if (i == g.pick) sm(0.4f, 1f, g.chose.v) else if (i == g.before) 1 - sm(0f, 0.6f, g.chose.v) else 0f; if (on > 0f) c.lines.forEachIndexed { k, l -> line(pen, l, k, on * past) } }; t.lines.forEachIndexed { k, l -> line(pen, l, own + k, past) }
    val y0 = g.lay.wheels; val sh = g.shake.v; pen.box(SIDE, y0 + 65, room, 40f, 20f, Tone.SOFT); val each = room / t.wheels.size
    pen.into(sh, 0f) { pen.board.melt(wide, y0 + 18, y0 + 18 + FADE, y0 + 152 - FADE, y0 + 152, true) { t.wheels.forEachIndexed { i, q -> wheel(pen, q, g.reels[i].pos, SIDE + (i + 0.5f) * each, y0 + Small.MIDDLE) } } }
    t.wheels.forEachIndexed { i, q -> val n = kit.words(q.name, "wheelName"); pen.put(n, SIDE + (i + 0.5f) * each - n.w / 2, y0, Tone.INK2) }
    val y1 = g.lay.sum; g.sum?.let { (a, b) -> if (a.isNotEmpty()) { val m = kit.words(a, "sumBold"); val r = kit.words(b, "sum"); val x = mid - (m.w + r.w) / 2 + sh; val late = if (digits.same) sm(0.95f, 0.995f, g.p.v) else 1f; pen.put(r, x + m.w, y1, Tone.INK2, late)
      // while its digits are on their way only the letters between them stand there
      if (!flies) pen.put(m, x, y1) else LETTERS.findAll(a).drop(if (digits.carries) 1 else 0).forEach { val n = kit.words(it.value, "sumBold"); pen.put(n, x + kit.words(a.take(it.range.last + 1), "sumBold").w - n.w, y1, Tone.INK, late) } } }
    pen.board.pop(); pen.all = all; val z = 1 - 0.035f * g.go.v; val n = kit.words(t.ok, "save")
    // the pill's own button becomes Save, on its way to the whole width
    if (r?.go != null) { val x = mix(w - 91, SIDE, q); val y = foot - mix(57f, 62f, q); val b = mix(84f, room, q); val turn = sm(0.12f, 0.45f, q); val o = max(turn, stays)
      pen.into(x + b * (1 - z) / 2, y + 25 * (1 - z), z) { val fine = if (g.fine) 1f else 0.4f; if (r.quiet) pen.box(0f, 0f, b, 50f, 25f, Tone.BUTTON_SOFT, (1 - turn) * o); pen.box(0f, 0f, b, 50f, 25f, Tone.BUTTON, (if (r.quiet) turn else 1f) * fine * o); val one = r.go.text == n.text && !r.quiet && stays == 1f; if (!one) pen.put(r.go, (b - r.go.w) / 2, 0f, if (r.quiet) Tone.INK else Tone.BUTTON_INK, (1 - sm(0f, 0.5f, turn)) * stays); pen.put(n, (b - n.w) / 2, 0f, Tone.BUTTON_INK, if (one) 1f else sm(0.5f, 1f, turn)) } }
    else { val o = if (g.row) sm(0.20f, 0.60f, q) else g.said; pen.into(SIDE + room * (1 - z) / 2, foot - 62 + 25 * (1 - z), z) { pen.box(0f, 0f, room, 50f, 25f, Tone.BUTTON, (if (g.fine) 1f else 0.4f) * o); pen.put(n, (room - n.w) / 2, 0f, Tone.BUTTON_INK, o) } }
    pen.all = all; pen.board.pop()
  }
  /** On its way out of a plus and back into it, it is that plus: its glass is never an empty circle, and over the last of the way it gives way to the one that stands there. After Save on a day that was free there is none to go back to. */
  private fun plus(pen: Pen, q: Float) {
    val own = g.plus == PagePlus.ICON; if (if (own) screen.writes == null else g.kept) return; val all = pen.all; val s = g.plus * mix(1f, 1.5f, clamp(q / 0.3f)); pen.all = all * (1 - sm(0.06f, 0.32f, q))
    if (own) pen.raised(0f, 0f, w, h, g.corner) else pen.box(0f, 0f, w, h, g.corner, Tone.SOFT); pen.all = all * (1 - sm(0.03f, 0.26f, q)); pen.icon(kit.icon("plus"), (w - s) / 2, (h - s) / 2, s, if (own) Tone.INK else Tone.INK2, 1f, if (own) 2f else 2.1f); pen.all = all
  }
  /** One line of what helps him answer: its name at the left, what it is at the right. */
  private fun line(pen: Pen, l: Pair<String, String>, k: Int, o: Float) { val y = g.lay.lines + k * LINE; val a = kit.words(l.first, "small"); val b = kit.cut(l.second, "smallBold", wide - 36 - a.w - 12); pen.put(a, 18f, y, Tone.INK2, o); pen.put(b, wide - 18 - b.w, y, Tone.INK, o) }
  private fun wheel(pen: Pen, q: WheelTold, pos: Float, x: Float, y: Float) {
    val n = q.rows.size; val near = Math.round(pos)
    for (i in near - 3..near + 3) { if (!q.turns && i !in 0 until n) continue; val d = i - pos; val ad = abs(d); val o = if (ad < 1) mix(1f, 0.42f, ad) else mix(0.42f, 0f, clamp((ad - 1) / 1.4f)); val z = 1 - 0.16f * min(ad, 2.5f); val t = kit.words(q.rows[Math.floorMod(i, n)], "wheelRow"); pen.put(t, x - t.w * z / 2, y + d * Small.ROW * (1 - 0.05f * ad) - t.h * z / 2, Tone.INK, o, z) }
  }

  // ---------- the alarm: the night's own number flies into what the wheel comes to ----------
  /** The digits on their way, over the glass. */
  val digits = Flight()
  inner class Flight internal constructor() : Piece() {
    private val shape = kit.shape(); private var way = 0f; private var day = 1f; private var land: List<Digits.Ink> = emptyList(); private var ends: List<Digits.Ink> = emptyList(); private var told: Pair<String, String>? = null; private var gx = 0f; private var gy = 0f; private var hour: FloatArray? = null; private val hourTo = FloatArray(2); private var letter = ""
    /** The same number of digits at both ends. */
    var same = false; private set
    /** The small letter behind the hours goes along. */
    val carries get() = hour != null && letter.isNotEmpty()
    /** Before everything else takes its step: the land's own number makes way. */
    internal fun make() {
      if (!g.up || !g.faint) { o = 0f; same = false; told = null; return }; val now = if (stage.track.near == NIGHT) stage.number.digits().filter { !it.mark } else emptyList(); if (now.isNotEmpty()) { land = now; hour = stage.number.letter(); Digits.round(land, g.from) }
      val s = g.sum; if (s !== told || gx != g.goal[0] || gy != g.goal[1]) { told = s; gx = g.goal[0]; gy = g.goal[1]; ends = if (s == null) emptyList() else { val m = kit.words(s.first, "sumBold"); val r = kit.words(s.second, "sum"); val x = gx + wide / 2 - (m.w + r.w) / 2; LETTERS.find(s.first).let { l -> letter = l?.value ?: ""; if (l != null) { hourTo[0] = x + kit.words(s.first.take(l.range.last + 1), "sumBold").w - kit.words(letter, "sumBold").w; hourTo[1] = gy + g.lay.sum } }; screen.number.lib.of(kit, "sumBold", s.first, x, gy + Pen.base(m.style, g.lay.sum, stage.frame.density)) } }
      same = land.isNotEmpty() && land.size == ends.size; val q = g.p.v; stage.shown = if (same) 1 - sm(0.01f, 0.02f, q) else 1 - sm(0f, 0.30f, q); stage.echo = if (same) screen.number.echo(q) else stage.shown; stage.said = 1 - sm(0f, 0.30f, q)
    }
    internal fun step() { val q = g.p.v; o = if (!g.up || !same || q >= 0.997f) 0f else sm(0f, 0.01f, q); if (o <= 0f) return; way = Digits.ahead((q - 0.02f) / 0.965f); day = sm(0.3f, 0.7f, stage.day.v); shows(way, day, land[0].x, land[0].y, land[0].h, ends[0].x, ends.hashCode().toFloat()) }
    override fun draw(pen: Pen) { if (land.size != ends.size) return; pen.day = day; val lib = screen.number.lib; val white = 1 - sm(0.06f, 0.30f, way); val ink = stage.number.ink
      // a digit that isn't the same at both ends (the minute has changed meanwhile) turns into the other on the way, never where it lands
      val (alike, odd) = land.indices.partition { land[it].ch == ends[it].ch }; val turn = sm(0.40f, 0.70f, way)
      screen.number.behind(pen, sm(0.02f, 0.40f, way), land) {
        lib.between(shape, alike.map { land[it] }, alike.map { ends[it] }, way); pen.white(shape, white, ink)
        if (odd.isNotEmpty()) for (new in 0..1) { lib.between(shape, odd.map { land[it] }, odd.map { i -> ends[i].let { Digits.Ink(if (new == 1) it.ch else land[i].ch, it.x, it.w, it.y, it.h) } }, way); pen.white(shape, white, ink, if (new == 1) turn else 1 - turn) }
      }
      val l = hour; if (l != null && letter.isNotEmpty()) { val z = mix(l[2] / pen.look.type("sumBold").size, 1f, way); pen.put(kit.words(letter, "sumBold"), mix(l[0], hourTo[0], way), mix(l[1], hourTo[1] + pen.foot("sumBold"), way) - pen.foot("sumBold") * z, Tone.INK, mix(0.62f, 1f, sm(0f, 0.25f, way)), z) } }   // (on the land it is fainter)
  }
  companion object { private val LETTERS = Regex("\\p{L}+"); /** Half as wide as the cross. */ private const val ARM = 5.25f; private const val SIDE = 12f; private const val PAD = 12f; private const val GAP = 6f; private const val FADE = 45f; private const val LINE = 23f; /** The moment of the day whose number is the night to come. */ const val NIGHT = 4 }
}

/** The plus on a page, beside the way back: something of what it is about that he can write down himself. */
class PagePlus(private val screen: HomeScreen) : Piece() {
  private var day = 1f; val box = FloatArray(4)
  fun step() { val s = screen.widgets; val f = screen.stage.frame; val a = if (screen.writes != null) screen.close.o * sm(0.6f, 1f, s.whole.v) else 0f; o = a; size = mix(0.8f, 1f, a); x = f.w - 118 + 24 * (1 - size); y = f.top + 36 + 24 * (1 - size); day = sm(0.3f, 0.7f, screen.stage.day.v); box[0] = f.w - 118; box[1] = f.top + 36; box[2] = 48f; box[3] = 48f; shows(day) }
  fun hit(px: Float, py: Float) = o > 0.6f && px > box[0] - 6 && px < box[0] + 52 && py > box[1] - 8 && py < box[1] + 58
  override fun draw(pen: Pen) { pen.day = day; pen.raised(0f, 0f, 48f, 48f, 24f); pen.icon(pen.kit.icon("plus"), 14f, 14f, ICON, Tone.INK, 1f, 2f) }
  companion object { const val ICON = 20f }
}
