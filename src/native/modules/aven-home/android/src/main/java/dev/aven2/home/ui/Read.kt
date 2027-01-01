package dev.aven2.home.ui

import dev.aven2.home.stage.Cell
import dev.aven2.home.stage.Small
import dev.aven2.home.stage.Weigh
import dev.aven2.home.stage.Widgets
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Home for somebody who can't see it. It is a drawing, so what stands on it is told here: each thing with its words, what it is and
 * where it is, from the top down. The app says it to the phone's screen reader (src/native/home/Spoken.tsx), and what is chosen there
 * comes back as `act`: a finger on that same place, so there is one way for everything to happen.
 */
class Read(private val screen: HomeScreen) {
  /** kind: "text", "button", "wheel" (goes up and down); for "add", "close", "remove" and "number" the app has the word; now: where a wheel stands; on: it is the one that is chosen. */
  class Item(val id: String, val kind: String, val say: String, val x: Float, val y: Float, val w: Float, val h: Float, val now: String = "", val on: Boolean = false)
  private val s get() = screen.widgets; private val f get() = screen.stage.frame

  fun all(): List<Item> = ArrayList<Item>().apply {
    val day = screen.day; if (day.length() == 0) return@apply; val page = s.opened != null && s.page.t > 0f
    if (s.small.on) small(s.small) else if (s.weigh.on) weigh(s.weigh, day) else if (page) page(day) else if (s.cells.tray.t > 0f) tray() else if (s.cells.editing) edit() else if (screen.stage.list.t > 0.5f) widgets(day)
    else if (screen.stage.ofBefore < 0) { if (day.getJSONArray("moments").getJSONObject(screen.stage.moment).has("page")) { val b = FloatArray(4); Digits.round(screen.stage.number.digits(), b); add(Item("number", "number", "", b[0], b[1], b[2], b[3])) } }
  }
  fun text() = JSONArray(all().map { JSONObject().put("id", it.id).put("kind", it.kind).put("say", it.say).put("now", it.now).put("on", it.on).put("at", JSONArray(listOf(it.x, it.y, it.w, it.h).map { v -> v.roundToInt() })) }).toString()

  private fun MutableList<Item>.small(g: Small) {
    val t = g.told ?: return; val x = g.goal[0]; val y = g.goal[1]; val w = g.goal[2]; add(Item("title", "text", "${t.title}. ${t.sub}", x + 12, y + 10, w - 80, 50f)); add(Item("close", "close", "", x + w - 56, y + 8, 48f, 48f))
    g.lay.chips.forEachIndexed { i, c -> add(Item("chip$i", "button", t.chips[i].name, x + c[0], y + c[1], c[2], c[3], on = i == g.pick)) }
    (t.chips.getOrNull(g.pick)?.lines.orEmpty() + t.lines).joinToString(". ") { "${it.first}: ${it.second}" }.takeIf { it.isNotEmpty() }?.let { add(Item("lines", "text", it, x + 12, y + g.lay.lines, w - 24, 23f)) }
    g.sum?.let { (a, b) -> if (a.isNotEmpty()) add(Item("sum", "text", a + b, x + 12, y + g.lay.sum, w - 24, 30f)) }
    val each = (w - 24) / t.wheels.size; t.wheels.forEachIndexed { i, q -> add(Item("wheel$i", "wheel", q.name, x + 12 + i * each, y + g.lay.wheels, each, Small.WHEELS, q.rows[g.line(i, true)])) }
    add(Item("ok", "button", t.ok, x + 12, y + g.lay.high - 62, w - 24, 50f))
  }
  private fun MutableList<Item>.weigh(g: Weigh, day: JSONObject) {
    val t = g.told ?: return; val o = day.getJSONObject("widgets").getJSONObject("weight"); val x = g.box[0]; val y = g.box[1]; val w = g.box[2]; val h = g.box[3]; val unit = o.getString("unit")
    add(Item("title", "text", o.getString("title"), x + 12, y + 8, w - 80, 40f)); add(Item("close", "close", "", x + w - 56, y + 4, 48f, 48f))
    if (g.types) add(Item("typed", "text", "${g.typed ?: ""} $unit", x + 12, y + 56, w - 24, 66f)); if (g.types) for (i in 0..11) keyAt(x, y, w, i).let { (a, b) -> add(Item("key$i", if (i == Weigh.ERASE) "erase" else "button", if (i == Weigh.ERASE) "" else if (i == Weigh.MARK) t.mark.toString() else Weigh.DIGITS[i].toString(), a, b, (w - 40) / 3, 50f)) }
    else add(Item("weight", "wheel", o.getString("title"), x + 12, y + 60, w - 24, h - 60 - Weigh.FOOT - 60, "${t.say(g.said)} $unit"))
    if (!g.types) t.against.joinToString(". ") { g.beside(it).replace('\n', ' ') }.takeIf { it.isNotEmpty() }?.let { add(Item("sum", "text", it, x + 12, y + h - Weigh.FOOT - 56, w - 24, 48f)) }; add(Item("ok", "button", screen.weigh.done, x + 12, y + h - Weigh.FOOT, w - 24, 52f))
  }
  private fun keyAt(x: Float, y: Float, w: Float, i: Int) = x + Weigh.SIDE + i % 3 * ((w - 2 * Weigh.SIDE - 16) / 3 + 8) to y + Weigh.KEYS + i / 3 * Weigh.KEY_H
  private fun MutableList<Item>.page(day: JSONObject) {
    val id = if (screen.number.on) screen.number.name else s.opened!!; val o = (if (id == "lift") day.optJSONObject("lift") else day.getJSONObject("widgets").optJSONObject(id)) ?: return; val far = screen.span.at.takeIf { it > 0 }?.let { screen.toldFar(id)?.getJSONArray("spans")?.optJSONObject(it) }
    val said = listOf(if (far != null) "${o.getString("title")}. ${lines(far, FAR)}" else "${o.getString("title")}. ${lines(o, PAGE)}") + (o.optJSONArray("page")?.let { a -> List(a.length()) { card(a.getJSONObject(it)) } } ?: emptyList())
    // they share the room there is: where each stands exactly depends on how far it has been rolled, and all of them are to be reached
    val b = s.over; val top = max(b[1], f.top + 36) + 54; val foot = min(b[1] + b[3], f.bar - 8); val each = (foot - top) / said.size; val x = max(b[0], 14f); val w = min(b[2], f.w - 28); add(Item("close", "close", "", screen.close.x, screen.close.y, 48f, 48f)); if (screen.writes != null && !s.isPop) screen.writing.box.let { add(Item("add", "add", "", it[0], it[1], 48f, 48f)) }
    said.forEachIndexed { i, q -> add(Item("page$i", "text", q, x, top + i * each, w, each - 4)) }
    if (!s.isPop) screen.span.names.let { n -> val wide = (f.w - 108) / max(1, n.size); n.forEachIndexed { i, q -> add(Item("span$i", "button", q, 19 + i * wide, f.bar + 5, wide, 50f, on = i == screen.span.at)) } }
  }
  private fun card(c: JSONObject): String {
    fun one(o: JSONObject, a: String, b: String) = listOf(o.getString(a), o.optString(b), "${o.getString("value")} ${o.optString("unit")}".trim()).filter { it.isNotEmpty() }.joinToString(", ")
    c.optJSONArray("tiles")?.let { t -> return List(t.length()) { i -> t.getJSONObject(i).let { "${one(it, "title", "")}, ${it.optString("sub")}" } }.joinToString(". ") }
    val r = c.getJSONArray("rows"); return "${c.getString("title")}${c.optString("aside").let { if (it.isEmpty()) "" else ", $it" }}. ${List(r.length()) { one(r.getJSONObject(it), "name", "sub") }.joinToString(". ")}"
  }
  private fun MutableList<Item>.widgets(day: JSONObject) {
    for (c in inOrder()) { val o = day.getJSONObject("widgets").optJSONObject(c.id) ?: continue; val b = boxOf(c); val adds = screen.faces[c.id]?.face?.adds == true && b[3] > 60
      add(Item("open:${c.id}", "button", "${o.getString("title")}. ${lines(o, TILE)}", b[0], b[1], b[2] - if (adds) 52 else 0, b[3])); if (adds) add(Item("add:${c.id}", "add", o.getString("title"), b[0] + b[2] - 50, b[1] + 2, 48f, 48f)) }
    val n = s.note; if (n.on && n.told!!.live) add(Item("live", "button", "${n.told!!.title}. ${n.told!!.button}", n.box[0], n.box[1], n.box[2], n.box[3]))
  }
  private fun MutableList<Item>.edit() {
    for (c in inOrder()) { val b = boxOf(c); add(Item("remove:${c.id}", "remove", screen.titleOf(c.id), b[0], b[1], b[2], b[3])) }; val t = screen.editBar.words ?: return
    if (s.cells.unused().isNotEmpty()) { val b = FloatArray(4); if (s.rowOn > 0.5f) s.rowAt(b) else { b[0] = screen.plus.x; b[1] = screen.plus.y; b[2] = 48f; b[3] = 48f }; add(Item("more", "button", t.add, b[0], b[1], b[2], b[3])) }; add(Item("done", "button", t.done, f.w - 74, f.bar, 60f, 60f))
  }
  private fun MutableList<Item>.tray() { add(Item("close", "close", "", f.w - 68, f.top + 36, 54f, 54f)); s.cells.left.forEachIndexed { i, id -> screen.tray.spot(i).let { add(Item("tile$i", "button", "${screen.titleOf(id)}. ${screen.faces[id]?.face?.tile ?: ""}", it.x, it.y, it.w, it.h)) } } }
  private fun inOrder() = s.cells.all.sortedWith(compareBy({ it.box[1].roundToInt() }, { it.box[0] }))
  /** A widget further down stands at the foot of the screen for whoever hears it: it is there to be chosen too. */
  private fun boxOf(c: Cell): FloatArray { val b = c.box; val y = b[1].coerceIn(f.top + 36, f.bar - 40); return floatArrayOf(b[0], y, b[2], max(24f, min(b[1] + c.high, f.bar) - y)) }

  /** What belongs together in one breath, after each other. */
  private fun lines(o: JSONObject, of: List<List<String>>) = of.mapNotNull { k -> k.map { o.optString(it) }.filter { it.isNotEmpty() }.joinToString(" ").takeIf { it.isNotEmpty() }?.trimEnd('.') }.joinToString(". ").replace('\u00a0', ' ')

  /** What was chosen: one of `all`, or "up" (his widgets), "sooner" and "later" (another moment of the day). by: how many lines further, for a wheel. Comes back as from a finger (HomeScreen.lift). */
  fun act(id: String, by: Int, now: Double): String? {
    val st = screen.stage; later = null; when (id) { "up" -> { st.rest(1); return null }; "sooner", "later" -> { st.go((st.track.target + if (id == "later") 1 else -1).coerceIn(0, 4)); return null } }
    val q = all().find { it.id == id } ?: return null; if (q.kind == "wheel" && by != 0) { if (s.small.on) s.small.turn(id.last() - '0', by) else s.weigh.turn(by); return null }; if (q.kind == "text") return null
    val key = id.substringAfter(':', ""); val c = if (key.isEmpty()) null else s.cells.all.find { it.id == key }; if (c != null && !(c.whole.getOrElse(st.list.t.roundToInt()) { true })) { (1..st.last).firstOrNull { c.whole.getOrElse(it) { true } }?.let { st.rest(it); later = id }; return null }   // first it comes into sight
    val x: Float; val y: Float; if (q.kind == "remove") { x = q.x + 22; y = q.y + 22 } else { x = q.x + q.w / 2; y = q.y + q.h / 2 }; screen.down(x, y, now); return screen.lift(x, y, now + 40)
  }

  /** It was too far down to be chosen: the list is on its way there. */
  private var later: String? = null
  /** Everything has come to rest. */
  fun goOn(now: Double): String? { val id = later ?: return null; later = null; return act(id, 0, now) }

  private companion object {
    val COMPARED = listOf("usual", "change", "more", "than", "since")   // each widget has two of them
    /** Beside each other, what a widget says of itself, and what its page says. */
    val TILE = listOf(listOf("none"), listOf("value", "unit", "unitMore"), COMPARED, listOf("next", "about"))
    val PAGE = listOf(listOf("value", "unit", "unitMore"), COMPARED, listOf("from", "to", "until"), listOf("next", "about"), listOf("sub"), listOf("say"))
    val FAR = listOf(listOf("name"), listOf("value", "unit"), listOf("mid", "sub"), listOf("say"))
  }
}
