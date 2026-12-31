package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.stage.Cell
import dev.aven2.home.stage.Cells
import dev.aven2.home.stage.SMALL
import dev.aven2.home.stage.Spot
import dev.aven2.home.stage.WIDE
import dev.aven2.home.stage.Widgets
import org.json.JSONObject
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

/** What is said while he changes his widgets. */
class EditWords(o: JSONObject) {
  val sizes = o.getJSONArray("sizes").let { a -> List(a.length()) { a.getString(it) } }
  val move: String = o.getString("move"); val stack: String = o.getString("stack"); val opens: String = o.getString("opens"); val pop: String = o.getString("pop"); val full: String = o.getString("full"); val fullShort: String = o.getString("fullShort")
  val hint = o.getJSONArray("hint").let { it.getString(0) to it.getString(1) }; val add: String = o.getString("add"); val more: String = o.getString("more"); val done: String = o.getString("done")
}

/** The tools on each widget while he changes them: the minus in the place of its icon, and the corner to pull, a short line on the glass's rim. */
class Tools(kit: Kit) {
  private val minus = kit.icon("minus"); private val rim = kit.shape()
  fun minus(pen: Pen, o: Float, edit: Float, low: Float) { val s = 0.6f + 0.4f * edit; val z = s * (1 - 0.13f * low); val x = 26 - 3 * z; val y = 24 - 4.5f * low; pen.dot(x, y, 12 * z, Tone.BUTTON, o); pen.icon(minus, x - 7.5f * z, y - 7.5f * z, 15 * z, Tone.BUTTON_INK, o, 2.8f) }
  /** mark: 0 round the corner, 1 slid in along the rim. */
  fun grip(pen: Pen, w: Float, h: Float, left: Boolean, mark: Float, long: Float, o: Float) {
    if (o <= 0.004f) return; val i = 3f; val r = 27f; val arc = r * PI.toFloat() / 2; val mid = mix(28 + arc / 2, 28 + arc + 28, mark); rim.clear()
    for (n in 0..STEPS) { val s = mid - long / 2 + long * n / STEPS; val x: Float; val y: Float   // along the rim: down the side, round the corner, then along the bottom
      if (s < 28) { x = w - i; y = h - i - r - 28 + s } else if (s < 28 + arc) { val a = (s - 28) / r; x = w - i - r + r * cos(a); y = h - i - r + r * sin(a) } else { x = w - i - r - (s - 28 - arc); y = h - i }
      val q = if (left) w - x else x; if (n == 0) rim.move(q, y) else rim.line(q, y) }
    pen.line(rim, 4f, Tone.INK, o)
  }
  private companion object { const val STEPS = 14 }
}

/** The bar while he changes them: what is in his hand, or how the one he chose opens. */
class EditBar(private val screen: HomeScreen) : Piece() {
  private class Said(val a: Words, val b: Words?)
  private val v = Voice<Said>(); private val kit = screen.kit; private val pops = screen.stage.springs.spring(1f, 0.28f); private val choice = screen.stage.springs.spring(0f, 0.20f); private var day = 1f; private var wide = 186f; var words: EditWords? = null
  /** The one he chose, when it can open either way. */
  val chosen get() = screen.widgets.cells.let { c -> c.chosen?.takeIf { it in c.all && c.mode == 0 }?.id }
  fun step(dt: Float) {
    val t = words ?: return; val c = screen.widgets.cells; val f = screen.stage.frame; o = clamp(screen.stage.glass.v) * screen.widgets.lit * sm(0.35f, 1f, c.edit.v); if (!c.editing && c.edit.v <= 0f) return; val k = chosen; day = sm(0.3f, 0.7f, screen.stage.day.v); x = 14f; y = f.bar; wide = if (f.w <= 400) 142f else 186f
    val on = c.over; val a = when { c.mode == Cells.MOVE -> if (on != null && c.armed) t.stack else t.move; c.mode == Cells.SIZE -> t.sizes[c.act?.size ?: 0]; k != null -> screen.titleOf(k); else -> t.hint.first }; val b = if (c.mode != 0) null else if (k != null) t.opens else t.hint.second
    if (v.step(a, 0, true, dt) { Said(kit.words(a, "head3"), b?.let { kit.words(it, "toolSay") }) }) again(); if (k != null) { val to = if (k in c.pops) 0f else 1f; if (choice.v < 0.02f) pops.at(to) else pops.aim(to) }; choice.aim(if (k != null && !v.going) 1f else 0f); shows(v.seen, pops.v, choice.v, day, wide)
  }
  /** 1: as a pop-up, 2: as a whole page, 0: neither was tapped. */
  fun tap(x: Float, y: Float): Int { val f = screen.stage.frame; val r = f.w - 84 - 7; return if (chosen == null || y < f.bar || y > f.bar + 60 || x < r - wide || x > r) 0 else if (x < r - wide / 2) 1 else 2 }
  override fun draw(pen: Pen) {
    pen.day = day; val t = words ?: return; val f = screen.stage.frame; val s = v.now; if (s != null) { val left = if (f.w <= 400) 17f else 20f; if (s.b == null) pen.put(s.a, left, 20f, Tone.INK, v.seen) else { pen.put(s.a, left, 11f, Tone.INK, v.seen); pen.put(s.b, left, 31f, Tone.INK2, v.seen) } }
    val o = choice.v; if (o <= 0.004f) return; val x = f.w - 98 - 7 - wide; val h = wide / 2; pen.box(x, 7f, wide, 46f, 23f, Tone.SOFT, o); pen.box(x + 3 + pops.v * (h - 3), 10f, h - 3, 40f, 20f, Tone.BUTTON, o)
    fun half(w: Words, i: Int) { val q = if (i == 0) 1 - pops.v else pops.v; val at = x + (i + 0.5f) * h - w.w / 2; pen.put(w, at, 7f, Tone.INK, o * (1 - q)); pen.put(w, at, 7f, Tone.BUTTON_INK, o * q) }
    half(kit.words(t.pop, "choice"), 0); half(kit.words(if (f.w <= 400) t.fullShort else t.full, "choice"), 1)
  }
}

/** The last row of the list while he changes it. */
class AddRow(private val screen: HomeScreen) : Piece() {
  private var day = 1f; private val at = FloatArray(4); private val plus = screen.kit.icon("plus"); var words: EditWords? = null
  fun step() { o = screen.widgets.rowOn * screen.widgets.lit; if (o <= 0f) return; screen.widgets.rowAt(at); x = at[0]; y = at[1]; day = sm(0.3f, 0.7f, screen.stage.day.v); shows(day) }
  fun hit(px: Float, py: Float) = o > 0.5f && px >= x && px < x + at[2] && py >= y && py < y + at[3]
  override fun draw(pen: Pen) { pen.day = day; val w = screen.kit.words((words ?: return).add, "add"); val x0 = (at[2] - w.w - 28) / 2; pen.icon(plus, x0, 16.5f, 19f, Tone.INK, 1f, 2.3f); pen.put(w, x0 + 28, 16f) }
}

/** The plus on the round button at the top while he changes them; over the open panel it has turned into its cross. */
class AddPlus(private val screen: HomeScreen) : Piece() {
  private var day = 1f; private val line = screen.kit.shape(); private var turn = 0f
  fun step() {
    val w = screen.widgets; val f = screen.stage.frame; val tr = clamp(w.cells.tray.v); val open = w.onTop == Widgets.TRAY; val e = sm(0.1f, 0.9f, w.cells.edit.v); x = f.w - 62; y = f.top + 36 - if (open) 0f else screen.stage.up; turn = tr; day = if (open) sm(0.3f, 0.7f, screen.stage.day.v) else screen.stage.dayAt(f.w - 38)
    o = clamp(screen.stage.words.v) * e * w.more * if (open) (if (w.fromRow) sm(0.45f, 1f, tr) else 1f) else w.free(y, 48f); shows(turn, day)
  }
  override fun draw(pen: Pen) { pen.day = day; val a = turn * PI.toFloat() / 4; val r = 7f; line.clear(); for (i in 0..1) { val b = a + i * PI.toFloat() / 2; line.move(24 - r * cos(b), 24 - r * sin(b)); line.line(24 + r * cos(b), 24 + r * sin(b)) }; pen.line(line, 2f, Tone.INK) }
}

/** The panel with the widgets that aren't out. */
class Tray(private val screen: HomeScreen) : Piece() {
  private class Tile(val id: String, val sign: Drawing?, val tone: Tone, val name: Words, val value: Words)
  private val kit = screen.kit; private var tiles: List<Tile> = emptyList(); private var of: List<String> = emptyList(); private var day = 1f; private var down = -1; private var high = 54f; var words: EditWords? = null
  private val wide get() = (screen.stage.frame.w - 44 - 6) / 2
  fun fresh() { of = emptyList() }
  fun step() {
    val w = screen.widgets; val c = w.cells; val fl = w.lead != null && w.lead === c.flying; o = if (w.onTop == Widgets.TRAY) sm(0.35f, 0.92f, c.tray.v) else if (fl) 1 - sm(0f, 0.35f, c.fly.v) else 0f; if (o <= 0f) return
    if (c.left != of) { of = c.left; tiles = of.map { k -> val f = screen.faces.getValue(k).face; Tile(k, f.sign, f.tone, kit.words(f.title, "tray"), kit.words(f.tile, "small")) }; again() }
    x = w.over[0]; y = w.over[1]; day = sm(0.3f, 0.7f, screen.stage.day.v); high = w.tileH - 6; shows(day, down.toFloat(), high)
  }
  private fun left(i: Int) = 8 + (i % 2) * (wide + 6); private fun top(i: Int) = 54 + (i / 2) * (high + 6)
  /** Which tile lies under the finger (-1: none); it shows that it is touched. */
  fun press(px: Float, py: Float): Int { down = if (screen.widgets.cells.tray.v < 0.6f) -1 else tiles.indices.indexOfFirst { val a = px - x - left(it); val b = py - y - top(it); a >= 0 && a < wide && b >= 0 && b < high }; return down }
  fun letGo() { down = -1 }
  fun id(i: Int) = tiles[i].id
  fun spot(i: Int) = Spot(x + left(i), y + top(i), wide, high)
  override fun draw(pen: Pen) {
    pen.day = day; pen.put(kit.words((words ?: return).more, "head2"), 18f, 14f)
    tiles.forEachIndexed { i, t -> val a = left(i); val b = top(i); pen.box(a, b, wide, high, 20f, if (i == down) Tone.MARK else Tone.SOFT); val m = b + high / 2; t.sign?.let { pen.icon(it, a + 13, m - 9, 18f, t.tone, 1f, pen.look.size("iconSmall")) }; pen.put(t.name, a + 41, m - 18.5f); pen.put(t.value, a + 41, m + 0.5f, Tone.INK2) }
  }
}

/** How many lie in one stack and which of them is in front, along the foot of its glass: it stands still while they slide by. A small one has no room for it; there the edges under it say so. */
class Dots(private val screen: HomeScreen) : Piece() {
  private var day = 1f; private var many = 0; private var at = 0f
  fun on(c: Cell?) {
    val s = screen.widgets; val e = if (c == null) 1f else clamp(s.cells.edit.v); if (c == null || e >= 1f || c === s.openedIn || c === s.weigh.cell) { o = 0f; return }
    many = c.keys.size; at = c.at - c.slid.v / (c.rest + 12); day = sm(0.3f, 0.7f, screen.stage.day.v); x = c.box[0] + (c.rest - many * STEP) / 2; y = c.box[1] + c.high - 10; o = c.o * c.said * clamp(c.stack.v) * (1 - e) * (1 - c.part[SMALL]); shows(many.toFloat(), at, day)
  }
  override fun draw(pen: Pen) { pen.day = day; for (i in 0 until many) { val d = abs(((i - at) % many + many * 1.5f) % many - many / 2f); pen.dot((i + 0.5f) * STEP, 4f, 2f, Tone.INK, mix(0.85f, 0.28f, clamp(d))) } }
  companion object { private const val STEP = 8f; const val MOST = 3 }
}

/** What stands on one widget, on its way to its page and back, in whatever size its glass has just now. */
class FacePiece(val id: String, face: Face, private val screen: HomeScreen) : Piece() {
  private val turn = Turn(screen.stage.springs, face); val face get() = turn.now
  /** It says something new: the old goes over into it, unless nobody sees it or the small pop-up has its number and hands it back. */
  fun tell(v: Face, soft: Boolean) { turn.to(v, soft && o > 0.01f && cell !== screen.widgets.weigh.cell); again() }
  /** The place in the list it stands on now. */
  var cell: Cell? = null; private set
  private var says = 1f; private var p = 0f; private var w = 0f; private var h = 0f; private var day = 1f; private var rest = 0f; private var edit = 0f; private var own = 1f; private var minus = 0f; private var grip = 0f; private var at = 0f; private var long = 34f; private var left = false; private val part = FloatArray(4)
  fun gone() { o = 0f; cell = null }
  fun fresh() = again()
  /** Where what the small pop-up takes along stands on his weight's widget. */
  fun weight(pen: Pen) = (face as? Trend)?.stand(pen, part, w, h, screen.widgets.k, screen.stage.frame.w, rest)
  /** dx: how far it is slid aside in its stack; tools: may it show the minus and the corner. */
  fun on(c: Cell, dx: Float, tools: Boolean) {
    cell = c; val s = screen.widgets; val e = clamp(s.cells.edit.v); val open = c === s.openedIn; val b = c.box; p = if (open) clamp(s.page.v) else 0f; size = if (open) s.scale else 1f; w = b[2] / size; h = c.high / size; rest = c.rest; day = sm(0.3f, 0.7f, screen.stage.day.v); edit = e * (1 - sm(0.05f, 0.40f, s.cells.tray.v));   // behind the panel with the others the minus makes way for the widget's own sign again
    c.part.copyInto(part); face.at = if (open) screen.span.v else 0f; face.picked = if (open) screen.pick.v else 0f; val gone = c === s.weigh.cell; (face as? Trend)?.taken = gone
    x = b[0] + dx; y = b[1] - if (open) s.rolled * size + s.lifted else 0f; o = if (open) clamp(screen.stage.glass.v) else c.o * c.said; if (dx != 0f) { from = max(0f, -dx); to = b[2] - max(0f, dx) } else { from = Float.NaN; to = Float.NaN }
    val k = s.cells; minus = 0f; grip = 0f; if (tools && e > 0f && !open) { if (k.all.size > 1 || c.keys.size > 1) minus = e * (if (k.mode != 0) 0.35f else 1f) * (1 - sm(0f, 0.3f, k.tray.v)); grip = e * if (k.mode == Cells.MOVE) 0.25f else 1f; at = clamp(c.mark.v); long = if (k.act === c && k.mode == Cells.SIZE) 40f else 34f; left = k.cornerLeft(c) }
    face.aside = if (left && grip > 0f) 9 * edit * (part[0] + part[1]) else 0f; own = sm(0.28f, 0.90f, c.fresh.v); says = screen.slept; shows(says, w, h, p, day, rest, edit, minus, grip, at, long, face.at, if (open) screen.pick.shown else 0f, if (left) 1f else 0f, if (gone) 1f else 0f, own, turn.step(), part[0], part[1], part[2], part[3])
  }
  /** Is the finger on its minus? */
  fun onMinus(px: Float, py: Float) = minus > 0.6f && px - x < 48 && py - y < 46
  override fun draw(pen: Pen) {
    pen.day = day; val all = pen.all; pen.all = all * own; turn.draw(pen, w, h + if (p > 0f) face.spots.h else 0f) { it.draw(pen, part, w, h, p, screen.widgets.k, screen.stage.frame.w, rest, says, edit) }; pen.all = all
    if (minus > 0f) screen.tools.minus(pen, minus, edit, screen.widgets.lowOf(h) * part[SMALL]); if (grip > 0f) screen.tools.grip(pen, w, h, left, at, long, grip)
  }
}
