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
    x = b[0]; y = b[1]; o = if (open) 1f else cell.o * cell.said; shows(w, h, p, day)
  }
  override fun draw(pen: Pen) { pen.day = day; face.draw(pen, cell.size, w, h, cell.h, p, screen.widgets.k, screen.stage.frame.w, cell.w, 1 - day) }
}
/** The page's own rows: they hang on the widget's lower edge and grow as wide as it does. */
class PagePiece(private val cell: Cell, private val face: Face, val page: Page, private val screen: HomeScreen) : Piece() {
  private var day = 1f
  fun step() {
    val open = cell === screen.widgets.opened; val p = if (open) clamp(screen.widgets.page.v) else 0f; if (p <= 0.002f) { o = 0f; return }; day = sm(0.3f, 0.7f, screen.stage.day.v)
    val b = cell.box; size = clamp(b[2] / screen.stage.frame.w, 0.2f, 1f); x = b[0]; y = b[1] + mix(cell.h, face.spots.h, 1 - (1 - p).pow(1.5f)); o = sm(0.02f, 0.30f, p); shows(day)
  }
  override fun draw(pen: Pen) { pen.day = day; page.draw(pen) }
}

/**
 * Home, whole, without a single view: what is on it, where everything is in this picture and what the finger does to it. The phone's
 * views and the pictures on a computer both draw exactly this.
 */
class HomeScreen(val kit: Kit, private val places: LandLook, type: Type, calm: Boolean = false) {
  val stage = HomeStage(places, type, calm); val widgets = Widgets(stage, kit.look, stage.springs); val panes = Panes(stage, widgets, kit.look); val words = HomeWords(kit, stage, widgets)
  var faces: List<FacePiece> = emptyList(); private set; var pages: List<PagePiece> = emptyList(); private set
  /** Goes up when there are other widgets than before. */
  var built = 0; private set
  private var had = ""; private var hadFrame: Frame? = null; private var last = 0.0

  /** data: see docs/native-app.md, "What Home is told". */
  fun set(frame: Frame, data: String) {
    if (data == had && frame === hadFrame) return; had = data; hadFrame = frame; val o = JSONObject(data); val t = Told(o); val list = o.getJSONArray("list").let { a -> List(a.length()) { a.getJSONArray(it).let { c -> Triple(c.getString(0), c.getInt(1), c.getInt(2)) } } }
    val place = places.places.find { it.prefix == o.getString("place") } ?: places.places[0]; val plan = DayPlan(t.base, t.now, DoubleArray(5) { t.moments[it].hour }, t.moments.map { it.moment }, t.lat, t.lon)
    stage.set(frame, place, plan); val rests = widgets.set(frame, list); stage.set(rests = rests); words.set(t); val w = o.getJSONObject("widgets"); val made = widgets.cells.associateWith { face(it.id, w.getJSONObject(it.id)).also { f -> f.stand(frame.top) } }
    faces = made.map { (c, f) -> FacePiece(c, f, this) }; pages = made.mapNotNull { (c, f) -> w.getJSONObject(c.id).optJSONArray("page")?.let { PagePiece(c, f, Page(kit, it, frame.w), this) } }; built++
  }
  private fun face(id: String, o: JSONObject): Face = when (id) { "week" -> Week(kit, o); "sleep" -> Sleep(kit, o); "weight" -> Weight(kit, o); "food" -> Food(kit, o); "steps" -> Steps(kit, o); else -> error("no widget called $id") }

  /** now: ms on the screen's clock; wall: the real time. */
  fun tick(now: Double, wall: Double) {
    val dt = if (last == 0.0) 0f else clamp(((now - last) / 1000).toFloat(), 0f, 0.05f); last = now
    stage.tick(now, wall); widgets.step(); words.step(dt); panes.step(coachPress = 0f); for (f in faces) f.step(); for (p in pages) p.step()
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
      PAGE -> { if (widgets.lift(x, y, t, ok) && b) widgets.close(); return null }
      YOU -> { widgets.you.to(0f, 0.30f); return if (ok) "you" else null }
      LIST -> { val tap = stage.lift(x, y, t, ok); c?.press?.to(0f, kit.look.spring("pressOut")[0]); if (!tap) return null
        if (c != null) { widgets.open(c); return null }; val f = stage.frame; if (stage.list.v < 0.1f && y > f.pillY && y < f.foot && x > f.w - 112) return "go"; if (stage.list.v < 0.1f && y > f.pillY && y < f.foot) stage.rest(1) }
    }
    return null
  }
  /** The phone's Back: true when there was something of Home's to go back from. */
  fun back(): Boolean { if (widgets.opened != null) { widgets.close(); return true }; if (stage.list.t > 0f) { stage.rest(0); return true }; return false }

  private companion object { const val NONE = 0; const val LIST = 1; const val PAGE = 2; const val YOU = 3 }
}
