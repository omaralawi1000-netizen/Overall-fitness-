package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import org.json.JSONObject
import kotlin.math.max

/**
 * What the big number opens: the page it is about. The glass starts where the number stands and the page lies still behind it, as
 * behind a window; the number's own digits fly to their place on it. Back is the same way back. Where the page counts something
 * else (the week behind "3 sessions"), the number goes down behind the land instead, as it does for any page.
 */
class NumberPage(private val screen: HomeScreen, digits: String) {
  private val lib by lazy { Digits(digits) }; private val stage get() = screen.stage; private val s get() = screen.widgets; private val kit get() = screen.kit
  private var face: Face? = null; private var page: Page? = null; private var of = -1; private var land: List<Digits.Ink> = emptyList(); private var ends: List<Digits.Ink> = emptyList()
  /** Is the page that is open the number's? */
  val on get() = s.opened != null && s.fromNumber
  /** The same digits on both sides. */
  private var same = false; private var written: List<Digits.Ink> = emptyList(); private val q get() = if (on) clamp(s.page.v) else 0f
  val tall get() = face?.spots?.h ?: 0f; val more get() = max(0f, tall + (page?.h ?: 0f) + 8 - stage.frame.bar)

  /** i: which moment of the day. False: there is nothing to open. */
  fun make(i: Int, told: JSONObject): Boolean {
    val m = told.getJSONArray("moments").getJSONObject(i); val id = m.optString("page"); if (id.isEmpty()) return false; val o = if (id == "lift") told.optJSONObject("lift") else told.getJSONObject("widgets").optJSONObject(id); if (o == null || o.has("none")) return false
    val lead = m.optJSONObject("lead"); val w = if (lead == null) o else JSONObject(o.toString()).apply { put("value", m.getString("number")); put("unit", lead.getString("unit")); put("sub", lead.getString("sub")); remove("unitMore") }
    face = (if (id == "lift") Lift(kit, w) else screen.face(id, w) ?: return false).also { it.stand(stage.frame.top) }; page = o.optJSONArray("page")?.let { Page(kit, it, stage.frame.w) }; of = i; name = id; whole = id != "lift" && lead == null; face?.far = if (whole) screen.farOf(id) else null; body.fresh(); aim(); return true
  }
  /** What it is about. */
  var name = ""; private set
  /** It is that widget's own page, with nothing on it that is only about the number: then it has the longer stretches of time too. */
  var whole = false; private set
  fun far(id: String, f: Far?) { if (on && whole && id == name) { face?.far = f; body.fresh() } }
  /** The day has been told again while it is open. */
  fun again(told: JSONObject) { if (on) make(of, told) }
  private fun aim() { val f = face ?: return; val t = f.figures; written = lib.of(kit, "number", t, f.spots.number[0], Pen.base(kit.look.type("number"), f.spots.number[1], stage.frame.density)); look() }
  private fun look() {
    val now = if (stage.track.near == of) stage.number.digits() else emptyList(); if (now.isNotEmpty()) land = now; ends = written; val was = same; fun alike() = land.size == ends.size && land.indices.all { land[it].ch == ends[it].ch }
    if (!alike()) { land = land.filter { !it.mark }; ends = ends.filter { !it.mark } }   // a point only one of them has, as in 1,780
    same = now.isNotEmpty() && alike(); if (was && !same && s.page.v > 0.9f) stage.number.hide.at(1f)
  }
  /** Round the number, with room for the finger: where the glass begins. */
  private fun box(out: FloatArray) { if (land.isEmpty()) return; val a = land.minOf { it.x }; val b = land.maxOf { it.right }; val e = land.maxOf { it.y }; val h = land.maxOf { it.h }; out[0] = a - 16; out[1] = e - h - 16; out[2] = b - a + 32; out[3] = h + 32 }

  /** They stand exactly on the land's own digits before they change places with them, and exactly on the written ones at the other end: never two numbers beside each other. */
  private fun wayOf(q: Float) = clamp((q - 0.02f) / 0.965f)
  /** Before the widgets take their step. */
  fun step() { if (!on) { s.flies = false; stage.shown = 1f; stage.said = 1f; same = false; return }; look(); box(s.home); s.flies = same; stage.shown = if (same) 1 - sm(0.01f, 0.02f, q) else 1f; stage.said = 1 - sm(0f, 0.10f, q) }
  /** Its words and rows, still in their place. */
  val body = Body()
  inner class Body internal constructor() : Piece() {
    private var day = 1f; private var graph = 0f; private var words = 0f; private var figure = 0f; private var push = 0f; private var sink = 0f
    internal fun fresh() = again()
    internal fun step() { if (!on) { o = 0f; return }; val q = q; day = sm(0.3f, 0.7f, stage.day.v); o = sm(0.14f, 0.60f, q); x = 0f; y = 26 * (1 - q) * (1 - q) - s.rolled; val late = sm(0.74f, 0.97f, q); graph = sm(0.36f, 0.80f, q); words = late; figure = if (same) sm(0.986f, 0.992f, q) else late
      val way = if (same) 1 - wayOf(q) else 0f; push = if (way > 0f) way * (land.last().right - ends.last().right) else 0f; sink = if (way > 0f) way * (land[0].y - ends[0].y) else 0f; val at = if (whole) screen.span.v else 0f; face?.at = at; shows(day, graph, words, figure, push, sink, at) }
    override fun draw(pen: Pen) { val f = face ?: return; pen.day = day; f.lead(pen, stage.frame.w, graph, words, figure, push, sink); pen.into(0f, f.spots.h) { page?.draw(pen) } }
  }
  /** The digits on their way. */
  val digits = Flight()
  inner class Flight internal constructor() : Piece() {
    private val shape = kit.shape(); private var way = 0f; private var day = 1f; private var up = 0f
    internal fun step() { val q = q; o = if (!on || !same) 0f else sm(0f, 0.01f, q) * (1 - sm(0.993f, 0.998f, q)) * (1 - sm(0f, 0.4f, screen.span.v)); if (o <= 0f) return; way = wayOf(q); day = sm(0.3f, 0.7f, stage.day.v); x = 0f; y = 0f; up = s.rolled; shows(way, day, up, land[0].x, land[0].y) }
    override fun draw(pen: Pen) { if (land.size != ends.size) return; lib.between(shape, land, if (up == 0f) ends else ends.map { Digits.Ink(it.ch, it.x, it.w, it.y - up, it.h) }, way); pen.day = day; pen.white(shape, 1 - sm(0.06f, 0.20f, way)) }
  }
}
