package dev.aven2.home.ui

import dev.aven2.home.land.LAND_ASPECT
import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.stage.Frame
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min

/**
 * What the big number opens: the page it is about. The glass starts where the number stands and the page lies still behind it, as
 * behind a window; the number's own digits fly to their place on it. Back is the same way back. Where the page counts something
 * else (the week behind "3 sessions"), the number goes down behind the land instead, as it does for any page.
 */
class NumberPage(private val screen: HomeScreen, digits: String) {
  internal val lib by lazy { Digits(digits) }; private val stage get() = screen.stage; private val s get() = screen.widgets; private val kit get() = screen.kit
  private class Sheet(val face: Face, val page: Page?)
  private var turn: Turn<Sheet>? = null; private var had = ""; private var hadFrame: Frame? = null; private val face get() = turn?.now?.face; private val page get() = turn?.now?.page; private var of = -1; private var land: List<Digits.Ink> = emptyList(); private var ends: List<Digits.Ink> = emptyList()
  /** What it is about. */
  var name = ""; private set
  /** Is the page that is open the number's? */
  val on get() = s.opened != null && s.fromNumber
  /** The same digits on both sides. */
  private var same = false; private var written: List<Digits.Ink> = emptyList(); private val q get() = if (on) clamp(s.page.v) else 0f
  val tall get() = face?.spots?.h ?: 0f; val more get() = max(0f, tall + (page?.h ?: 0f) + 8 - stage.frame.bar)

  /** i: which moment of the day. False: there is nothing to open. */
  fun make(i: Int, told: JSONObject): Boolean {
    val m = told.getJSONArray("moments").getJSONObject(i); val id = m.optString("page"); if (id.isEmpty()) return false; val o = if (id == "lift") told.optJSONObject("lift") else told.getJSONObject("widgets").optJSONObject(id); if (o == null || o.has("none")) return false
    val lead = m.optJSONObject("lead"); val w = if (lead == null) o else JSONObject(o.toString()).apply { put("value", m.getString("number")); put("unit", lead.getString("unit")); put("sub", lead.getString("sub")); remove("unitMore") }
    val f = if (id == "lift") Lift(kit, w) else screen.face(id, w) ?: return false; val again = on && name == id; of = i; name = id; show(f, w, id != "lift" && lead == null, again); return true
  }
  /** It is that widget's own page, with nothing on it that is only about the number: then it has the longer stretches of time too. */
  var whole = false; private set
  internal val title get() = face?.title ?: ""
  /** Where its graph stands. */
  val spots get() = face?.spots
  fun far(id: String, f: Far?) { if (on && whole && id == name) { face?.far = f; body.fresh() } }
  /** The day has been told again while it is open. Its number may be about something else by now (he has just written that workout down): then what lies open stays, as that widget's own page. */
  fun again(told: JSONObject) {
    if (!on) return; if (told.getJSONArray("moments").getJSONObject(of).optString("page") == name) { make(of, told); return }; val o = told.getJSONObject("widgets").optJSONObject(name)?.takeIf { !it.has("none") } ?: return; show(screen.face(name, o) ?: return, o, true, true)
  }
  /** again: it lies open and says something new, so the old goes over into it; what says the same stays as it is. */
  private fun show(f: Face, o: JSONObject, all: Boolean, again: Boolean) {
    val s = "$name$all$o"; if (again && s == had && stage.frame === hadFrame) return; val soft = again && stage.frame === hadFrame && body.o > 0.5f; had = s; hadFrame = stage.frame; f.stand(stage.frame.top); f.far = if (all) screen.farOf(name) else null; whole = all
    val q = Sheet(f, o.optJSONArray("page")?.let { Page(kit, it, stage.frame.w) }); val t = turn; if (t == null) turn = Turn(stage.springs, q) else t.to(q, soft); body.fresh(); aim()
  }
  private fun aim() { val f = face ?: return; val t = f.figures; written = lib.of(kit, "number", t, f.spots.number[0], Pen.base(kit.look.type("number"), f.spots.number[1], stage.frame.density)); look() }
  private fun look() {
    val now = if (stage.track.near == of) stage.number.digits() else emptyList(); if (now.isNotEmpty()) land = now; ends = written; val was = same; fun alike() = land.size == ends.size && land.indices.all { land[it].ch == ends[it].ch }
    if (!alike()) { land = land.filter { !it.mark }; ends = ends.filter { !it.mark } }   // a point only one of them has, as in 1,780
    same = now.isNotEmpty() && alike(); if (was && !same && s.page.v > 0.9f) stage.number.hide.at(1f)
  }

  /** They stand exactly on the land's own digits before they change places with them, and exactly on the written ones at the other end: never two numbers beside each other. */
  private fun wayOf(q: Float) = Digits.ahead((q - 0.02f) / 0.965f)   // ahead of its page: small before the words under it come, and they are away before it grows
  /** Their reflection in the water and their light on the land, meanwhile. */
  internal fun echo(q: Float) = 1 - sm(0.02f, 0.40f, q)
  /** Before the widgets take their step. */
  fun step() { if (!on) { s.flies = false; stage.shown = 1f; stage.echo = 1f; stage.said = 1f; same = false; return }; look(); Digits.round(land, s.home); s.flies = same; stage.shown = if (same) 1 - sm(0.01f, 0.02f, q) else 1f; stage.echo = if (same) echo(q) else 1f; stage.said = 1 - sm(0f, 0.10f, q) }
  /** Its words and rows, still in their place. */
  val body = Body()
  inner class Body internal constructor() : Piece() {
    private var day = 1f; private var graph = 0f; private var words = 0f; private var figure = 0f; private var push = 0f; private var sink = 0f
    internal fun fresh() = again()
    internal fun step() { if (!on) { o = 0f; return }; val q = q; day = sm(0.3f, 0.7f, stage.day.v); o = sm(0.26f, 0.62f, q); x = 0f; y = 26 * (1 - q) * (1 - q) - s.rolled; val late = if (s.comes) sm(0.82f, 0.97f, q) else sm(0.80f, 0.98f, q); graph = sm(0.46f, 0.84f, q); words = late; figure = if (same) sm(0.986f, 0.992f, q) else late
      val way = if (same) 1 - wayOf(q) else 0f; push = if (way > 0f) way * (land.last().right - ends.last().right) else 0f; sink = if (way > 0f) way * (land[0].y - ends[0].y) else 0f; val at = if (whole) screen.span.v else 0f; face?.at = at; face?.picked = if (whole) screen.pick.v else 0f; shows(day, graph, words, figure, push, sink, at, if (whole) screen.pick.shown else 0f, turn?.step() ?: 1f) }
    override fun draw(pen: Pen) { val t = turn ?: return; pen.day = day; t.draw(pen, stage.frame.w, tall + (page?.h ?: 0f)) { it.face.lead(pen, stage.frame.w, graph, words, figure, push, sink); pen.into(0f, it.face.spots.h) { it.page?.draw(pen) } } }
  }
  private val ground = kit.shape()
  /** Digits on their way, with the land still in front of them. sunk: how far it has gone down, 0 to 1; land: where they stand on it. */
  internal fun behind(pen: Pen, sunk: Float, land: List<Digits.Ink>, draw: () -> Unit) {
    val r = screen.ridges[stage.place.index]; if (sunk >= 1f || r == null) return draw(); val f = stage.frame; lay(r, sunk * f.cap * 0.9f); pen.board.without(ground, 0f, land.minOf { it.y - it.h } - 20, f.w, f.cap * 2.2f, draw)
  }
  /** The land in front of the number, from its edge against the sky on down; where the number stands in front of it, from the rocks before it and from the line it stands on. It sinks away as the digits come out from behind it, and rises before them on their way back. */
  private fun lay(r: FloatArray, down: Float) {
    val f = stage.frame; val p = stage.place; val foot = stage.number.ends; val rocks = p.stand.behind > 0; val z = p.zoom * screen.breath(); val a = (f.w / f.h) / LAND_ASPECT; ground.clear(); ground.move(-9f, f.h * 2)
    for (i in r.indices) { val u = (i + 0.5f) / r.size; val x = ((u + p.panX - 0.5f) * z / minOf(1f, a) + 0.5f) * f.w; if (x < -8 || x > f.w + 8) continue; val y = f.y((r[i] + p.panY - p.hz) * z + p.hz); ground.line(x, (if (!p.stand.front) y else if (rocks) min(y, foot) else foot) + down) }
    ground.line(f.w + 9, f.h * 2); ground.close()
  }
  /** The digits on their way. */
  val digits = Flight()
  inner class Flight internal constructor() : Piece() {
    private val shape = kit.shape(); private var sunk = 1f; private var way = 0f; private var day = 1f; private var up = 0f
    internal fun step() { val q = q; o = if (!on || !same) 0f else sm(0f, 0.01f, q) * (1 - sm(0.993f, 0.998f, q)) * (1 - sm(0f, 0.4f, screen.span.v)) * (1 - sm(0f, 0.4f, screen.pick.v)); if (o <= 0f) return; way = wayOf(q); day = sm(0.3f, 0.7f, stage.day.v); x = 0f; y = 0f; up = s.rolled; sunk = sm(0f, 0.42f, way); shows(way, day, up, land[0].x, land[0].y) }
    override fun draw(pen: Pen) { if (land.size != ends.size) return; lib.between(shape, land, if (up == 0f) ends else ends.map { Digits.Ink(it.ch, it.x, it.w, it.y - up, it.h) }, way); pen.day = day; val white = 1 - sm(0.36f, 0.54f, way)   // the land's own colour until its page is behind it
      behind(pen, sunk, land) { pen.white(shape, white, stage.number.ink) }
    }
  }
}
