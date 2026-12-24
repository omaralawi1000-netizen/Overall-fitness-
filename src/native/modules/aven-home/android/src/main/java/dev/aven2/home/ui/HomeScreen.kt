package dev.aven2.home.ui

import dev.aven2.home.land.LandInput
import dev.aven2.home.land.LandLook
import dev.aven2.home.land.Place
import dev.aven2.home.land.Type
import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.stage.Cell
import dev.aven2.home.stage.DayPlan
import dev.aven2.home.stage.Frame
import dev.aven2.home.stage.HomeStage
import dev.aven2.home.stage.Panes
import dev.aven2.home.stage.Widgets
import org.json.JSONObject
import kotlin.math.pow

/** What stands on one widget, on its way to its page and back. */
class FacePiece(val cell: Cell, val face: Face, private val screen: HomeScreen) : Piece() {
  private var p = 0f; private var w = 0f; private var h = 0f; private var day = 1f
  fun step() {
    val b = cell.box; val open = cell === screen.widgets.opened; p = if (open) clamp(screen.widgets.page.v) else 0f; w = b[2]; h = b[3]; day = sm(0.3f, 0.7f, screen.stage.day.v)
    x = b[0]; y = b[1] - if (open) screen.widgets.rolled else 0f; o = if (open) 1f else cell.o * cell.said; shows(w, h, p, day)
  }
  override fun draw(pen: Pen) { pen.day = day; face.draw(pen, cell.size, w, cell.h, p, screen.widgets.k, screen.stage.frame.w, cell.w, 1 - day) }
}
/** The page's own rows: they hang on the widget's lower edge and grow as wide as it does. */
class PagePiece(val cell: Cell, private val face: Face, val page: Page, private val screen: HomeScreen) : Piece() {
  private var day = 1f
  fun step() {
    val open = cell === screen.widgets.opened; val p = if (open) clamp(screen.widgets.page.v) else 0f; if (p <= 0.002f) { o = 0f; return }; day = sm(0.3f, 0.7f, screen.stage.day.v)
    val b = cell.box; size = clamp(b[2] / screen.stage.frame.w, 0.2f, 1f); x = b[0]; y = b[1] + mix(cell.h, face.spots.h, 1 - (1 - p).pow(1.5f)) - screen.widgets.rolled; o = sm(0.02f, 0.30f, p); shows(day)
  }
  /** How much longer the page is than the room over its bar. */
  val more get() = maxOf(0f, face.spots.h + page.h + 8 - screen.stage.frame.bar)
  override fun draw(pen: Pen) { pen.day = day; page.draw(pen) }
}

/** The way back from a page. */
class ClosePiece(private val screen: HomeScreen) : Piece() {
  private var day = 1f
  fun step() { val p = if (screen.widgets.opened != null) clamp(screen.widgets.page.v) else 0f; day = sm(0.3f, 0.7f, screen.stage.day.v); val f = screen.stage.frame; o = sm(0.45f, 0.80f, p); size = mix(0.8f, 1f, o); x = f.w - 62 + 24 * (1 - size); y = f.top + 36 + 24 * (1 - size); shows(day) }
  override fun draw(pen: Pen) { pen.day = day; pen.raised(0f, 0f, 48f, 48f, 24f); pen.icon(pen.kit.icon("x"), 14f, 14f, 20f, Tone.INK, 1f, 2f) }
}
/** A page's own bar: which stretch of time it shows, and the Coach. It comes when the page's edge has passed it. */
class SpanBar(private val screen: HomeScreen) : Piece() {
  private var day = 1f; private var spans: List<String> = emptyList(); private var coach = ""; private val on = screen.stage.springs.spring(0f, 0.34f); private val f get() = screen.stage.frame; private val each get() = (f.w - 108) / spans.size
  /** Which one is shown. */
  var at = 0; private set
  fun set(of: List<String>, coach: String) { spans = of; this.coach = coach; at = 0; on.at(0f); again() }
  fun step() { val open = screen.widgets.opened; o = if (open == null || spans.isEmpty()) 0f else sm(f.bar - 12, f.bar + 6, open.box[1] + open.box[3]) * clamp(screen.widgets.page.v * 3); day = sm(0.3f, 0.7f, screen.stage.day.v); x = 0f; y = f.bar; shows(day, on.v) }
  /** True when the finger was on it. */
  fun tap(x: Float, y: Float): Boolean { if (o < 0.6f || y < f.bar || y > f.bar + 60 || x < 14 || x > f.w - 84) return false; val i = ((x - 19) / each).toInt().coerceIn(0, spans.size - 1); if (i != at) { at = i; on.to(i.toFloat()); again(); screen.stage.feel(5) }; return true }
  override fun draw(pen: Pen) {
    pen.day = day; pen.raised(14f, 0f, f.w - 98, 60f, 30f); pen.box(19 + on.v * each, 5f, each, 50f, 25f, Tone.THUMB)
    spans.forEachIndexed { i, s -> val w = pen.kit.words(s, if (i == at) "spanOn" else "span"); pen.put(w, 19 + (i + 0.5f) * each - w.w / 2, 20f, if (i == at) Tone.THUMB_INK else Tone.INK2) }
    val m = f.w - 44; pen.raised(m - 30, 0f, 60f, 60f, 30f); pen.icon(pen.kit.icon("coach"), m - 11.5f, 10.5f, 23f, Tone.INK2, 1f, pen.look.size("icon")); val w = pen.kit.words(coach, "tab"); pen.put(w, m - w.w / 2, 36.5f, Tone.INK2)
  }
}

/**
 * Home, whole, without a single view: what is on it, where everything is in this picture and what the finger does to it. The phone's
 * views and the pictures on a computer both draw exactly this.
 */
class HomeScreen(val kit: Kit, private val places: LandLook, type: Type, calm: Boolean = false) {
  val stage = HomeStage(places, type, calm); val widgets = Widgets(stage, kit.look, stage.springs); val panes = Panes(stage, widgets, kit.look); val words = HomeWords(kit, stage, widgets)
  var faces: List<FacePiece> = emptyList(); private set; var pages: List<PagePiece> = emptyList(); private set
  val close = ClosePiece(this); val span = SpanBar(this); private var spans: Map<String, List<String>> = emptyMap(); private var coach = ""
  /** Goes up when there are other widgets than before. */
  var built = 0; private set
  /** Where the words on the widgets begin to dissolve: at the pill's foot while they come out of it, then at the bar. */
  val edge get() = stage.frame.let { mix(it.foot - 13, it.bar, sm(0.85f, 1f, stage.list.v)) }
  /** The same on a page: at the bar, and, once it has been rolled, at the top (18 further down it is whole). */
  val pageEnd get() = widgets.over[1] + stage.frame.bar
  val pageTop get() = if (widgets.rolled > 0.5f) widgets.over[1] + stage.frame.top + 74 else -1e4f
  private var had = ""; private var hadFrame: Frame? = null; private var last = 0.0

  /** data: see docs/native-app.md, "What Home is told". */
  fun set(frame: Frame, data: String) {
    if (data == had && frame === hadFrame) return; had = data; hadFrame = frame; val o = JSONObject(data); val t = Told(o); val list = o.getJSONArray("list").let { a -> List(a.length()) { a.getJSONArray(it).let { c -> Triple(c.getString(0), c.getInt(1), c.getInt(2)) } } }
    val place = places.places.find { it.prefix == o.getString("place") } ?: places.places[0]; val plan = DayPlan(t.base, t.now, DoubleArray(5) { t.moments[it].hour }, t.moments.map { it.moment }, t.lat, t.lon)
    stage.set(frame, place, plan); val rests = widgets.set(frame, list); stage.set(rests = rests); words.set(t); val w = o.getJSONObject("widgets"); val made = widgets.cells.associateWith { face(it.id, w.getJSONObject(it.id)).also { f -> f.stand(frame.top) } }
    faces = made.map { (c, f) -> FacePiece(c, f, this) }; pages = made.mapNotNull { (c, f) -> w.getJSONObject(c.id).optJSONArray("page")?.let { PagePiece(c, f, Page(kit, it, frame.w), this) } }; coach = t.tabs[4]; spans = widgets.cells.associate { c -> c.id to (w.getJSONObject(c.id).optJSONArray("spans")?.let { a -> List(a.length()) { i -> a.getString(i) } } ?: emptyList()) }; built++
  }
  private fun face(id: String, o: JSONObject): Face = when (id) { "week" -> Week(kit, o); "sleep" -> Sleep(kit, o); "weight" -> Weight(kit, o); "food" -> Food(kit, o); "steps" -> Steps(kit, o); else -> error("no widget called $id") }

  private var sum = 0f; private var quiet = 0
  /** Nothing on the screen has moved for a while: it needn't be asked for a new picture until something happens. */
  val resting get() = quiet > 20
  private fun rest() {
    var s = 0f; var i = 1; fun add(q: Piece) { s += (q.x + 1.7f * q.y + 90 * q.o + 70 * q.size + 13 * q.mark) * i++ }; for (q in words.below) add(q); add(words.top); for (q in faces) add(q); for (q in pages) add(q); add(close); add(span)
    if (stage.alive || s != sum) quiet = 0 else quiet++; sum = s
  }
  /** now: ms on the screen's clock; wall: the real time. */
  fun tick(now: Double, wall: Double) {
    val dt = if (last == 0.0) 0f else clamp(((now - last) / 1000).toFloat(), 0f, 0.05f); last = now
    stage.tick(now, wall); widgets.step(dt); words.step(dt); panes.step(coachPress = 0f); for (f in faces) f.step(); for (p in pages) p.step(); close.step(); span.step(); rest()
  }
  fun tell(o: LandInput, s: Float, now: Double, glass: Boolean) { stage.tell(o, s, now); if (glass) panes.tell(o) else { o.boxN[0] = 0f; o.boxN[1] = -1f; o.barA.fill(0f); o.pillM[1] = 0f; o.ground[2] = 0f } }

  // ---------- the finger ----------
  private var mine = 0; private var cell: Cell? = null; private var button = false
  fun down(x: Float, y: Float, t: Double) {
    val f = stage.frame; button = false; cell = null
    if (widgets.opened != null) { mine = PAGE; button = x > f.w - 68 && y > f.top + 28 && y < f.top + 92; widgets.down(x, y, t); return }
    if (y > f.bar) { mine = NONE; return }
    mine = LIST; button = x > f.w - 68 && y > f.top + 28 - stage.up && y < f.top + 92 - stage.up; if (button) { widgets.you.to(1f, 0.10f); mine = YOU; return }
    cell = widgets.at(x, y); cell?.press?.to(1f, kit.look.spring("press")[0]); stage.down(x, y, t, cell != null || y > stage.listTop)
  }
  fun move(x: Float, y: Float, t: Double) { when (mine) { PAGE -> widgets.move(x, y, t); LIST -> { stage.move(x, y, t); if (!stage.pressing) out() } } }
  private fun out() { cell?.press?.let { if (it.t != 0f) it.to(0f, kit.look.spring("pressOut")[0]) } }
  /** What was tapped, for whoever has to do something about it: "you", "go", or nothing. */
  fun lift(x: Float, y: Float, t: Double, ok: Boolean = true): String? {
    val was = mine; mine = NONE; val c = cell; val b = button; cell = null
    when (was) {
      PAGE -> { if (widgets.lift(x, y, t, ok)) { if (b) widgets.close() else span.tap(x, y) }; return null }
      YOU -> { widgets.you.to(0f, 0.30f); return if (ok) "you" else null }
      LIST -> { val tap = stage.lift(x, y, t, ok); c?.press?.to(0f, kit.look.spring("pressOut")[0]); if (!tap) return null
        if (c != null) { open(c); return null }; val f = stage.frame; if (stage.list.v < 0.1f && y > f.pillY && y < f.foot && x > f.w - 112) return "go"; if (stage.list.v < 0.1f && y > f.pillY && y < f.foot) stage.rest(1) }
    }
    return null
  }
  fun open(c: Cell) { if (widgets.opened == null) span.set(spans[c.id] ?: emptyList(), coach); widgets.open(c); widgets.roll.most = pages.find { it.cell === c }?.more ?: 0f }
  /** The phone's Back: true when there was something of Home's to go back from. */
  fun back(): Boolean { if (widgets.opened != null) { widgets.close(); return true }; if (stage.list.t > 0f) { stage.rest(0); return true }; return false }

  companion object { /** So far it takes words to dissolve. */ const val FADE = 13f; private const val NONE = 0; private const val LIST = 1; private const val PAGE = 2; private const val YOU = 3 }
}
