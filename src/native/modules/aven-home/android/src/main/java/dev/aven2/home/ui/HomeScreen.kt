package dev.aven2.home.ui

import dev.aven2.home.land.LandInput
import dev.aven2.home.land.LandLook
import dev.aven2.home.land.Type
import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.stage.Cell
import dev.aven2.home.stage.Cells
import dev.aven2.home.stage.DayPlan
import dev.aven2.home.stage.Frame
import dev.aven2.home.stage.HomeStage
import dev.aven2.home.stage.NoteTold
import dev.aven2.home.stage.Panes
import dev.aven2.home.stage.Spot
import dev.aven2.home.stage.Trace
import dev.aven2.home.stage.Widgets
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sign

/** The page's own rows: they hang on the widget's lower edge and grow as wide as it does. */
class PagePiece(val id: String, private val face: () -> Face, page: Page, private val screen: HomeScreen) : Piece() {
  private var day = 1f; private val turn = Turn(screen.stage.springs, page); val page get() = turn.now
  fun tell(v: Page, soft: Boolean) { turn.to(v, soft && o > 0.01f); again() }
  fun step() {
    val s = screen.widgets; val c = s.openedIn; val p = if (id == s.opened && c != null) clamp(s.page.v) else 0f; if (p <= 0.002f) { o = 0f; return }; day = sm(0.3f, 0.7f, screen.stage.day.v)
    val b = s.over; val z = s.scale; size = z * clamp(b[2] / z / screen.stage.frame.w, 0.2f, 1f); x = b[0]; y = b[1] - s.lifted + z * (mix(c!!.high / z, face().spots.h, 1 - (1 - p).pow(1.5f)) - s.rolled); o = sm(0.02f, 0.30f, p) * sm(0.02f, 0.5f, s.whole.v); shows(day, turn.step())   // (a pop-up is the page's own top: its rows come when he pulls it up to a whole page)
  }
  /** How much longer the page is than the room over its bar. */
  val more get() = max(0f, face().spots.h + page.h + 8 - screen.stage.frame.bar)
  override fun draw(pen: Pen) { pen.day = day; turn.draw(pen, screen.stage.frame.w, page.h) { it.draw(pen) } }
}

/** The buttons that float over what he scrolls: where each of them is (x, y, width, height, corner, how much of it there is), in points. What passes under them is soft there; everywhere else it is whole, to the screen's edges. */
class Under {
  val box = FloatArray(6 * 6); var n = 0; private set
  internal fun clear() { n = 0 }
  internal fun put(x: Float, y: Float, w: Float, h: Float, r: Float, o: Float) { if (o <= 0.004f) return; val k = n++ * 6; box[k] = x; box[k + 1] = y; box[k + 2] = w; box[k + 3] = h; box[k + 4] = r; box[k + 5] = min(1f, o) }
  internal fun put(q: Piece, w: Float) = put(q.x, q.y, w * q.size, 48 * q.size, 24 * q.size, q.o)
}
/** The big number as the page behind a pop-up has it: the land draws the real one, and that can't be made soft from here. */
class Figure(private val screen: HomeScreen) : Piece() {
  private val shape = screen.kit.shape()
  override fun draw(pen: Pen) { val d = screen.stage.number.digits(); if (d.isEmpty()) return; screen.number.lib.between(shape, d, d, 0f); pen.white(shape, 1f, screen.stage.number.ink) }
}
/** What the page is about, once its own name has gone up out of sight: a small button at the top that brings its beginning back. */
class NameButton(private val screen: HomeScreen) : Piece() {
  private var day = 1f; private var name: Words? = null; val wide get() = (name?.w ?: 0f) + 40
  fun step() { val s = screen.widgets; val t = screen.openTitle; o = if (t.isEmpty() || !screen.stage.through) 0f else screen.numberGone.let { sm(it - 14, it + 10, s.rolled) } * sm(0.6f, 0.9f, clamp(s.page.v)) * s.whole.v; if (o <= 0f) return; if (name?.text != t) { name = pen(t); again() }; day = sm(0.3f, 0.7f, screen.stage.day.v); size = mix(0.86f, 1f, o); x = 14f; y = screen.stage.frame.top + 36 + 24 * (1 - size); shows(day) }
  private fun pen(t: String) = screen.kit.cut(t, "head2", screen.stage.frame.w - 190)
  fun hit(px: Float, py: Float) = o > 0.6f && px > x - 6 && px < x + wide + 6 && py > y - 8 && py < y + 56
  override fun draw(pen: Pen) { pen.day = day; pen.raised(0f, 0f, wide, 48f, 24f); name?.let { pen.put(it, 20f, 13f, Tone.INK) } }
}

/** The way back from a page or a pop-up. */
class ClosePiece(private val screen: HomeScreen) : Piece() {
  private var day = 1f
  fun step() { val s = screen.widgets; val p = if (s.opened != null) clamp(s.page.v) else 0f; day = sm(0.3f, 0.7f, screen.stage.day.v); val f = screen.stage.frame; val u = s.whole.v; o = sm(0.45f, 0.80f, p); size = mix(0.8f, 1f, o); x = mix(s.popRight - 54, f.w - 62, u) + 24 * (1 - size); y = mix(s.popTop + 6, f.top + 36, u) + 24 * (1 - size); shows(day) }
  fun hit(px: Float, py: Float) = o > 0.3f && px > x - 8 && py > y - 8 && py < y + 58
  override fun draw(pen: Pen) { pen.day = day; pen.raised(0f, 0f, 48f, 48f, 24f); pen.icon(pen.kit.icon("x"), 14f, 14f, 20f, Tone.INK, 1f, 2f) }
}
/** A page's own bar: which stretch of time it shows, and the Coach. It comes when the page's edge has passed it. */
class SpanBar(private val screen: HomeScreen) : Piece() {
  private var day = 1f; private var spans: List<String> = emptyList(); val names get() = if (o > 0.6f) spans else emptyList(); val on = screen.stage.springs.spring(0f, 0.42f); private val here = screen.stage.springs.spring(0f, 0.30f); private val f get() = screen.stage.frame; private val each get() = (f.w - 108) / spans.size
  /** Which one is shown; and where the page is between two of them. On its way back into the widget it is the widget's own again. */
  var at = 0; private set
  val v get() = if (spans.isEmpty()) 0f else on.v * sm(0.55f, 1f, clamp(screen.widgets.page.v))
  /** open: its page opens now. The stretches may come a moment later: they are only worked out for a page that is open. */
  fun set(of: List<String>, open: Boolean = false) { if (open) { screen.pick.fresh(); at = 0; on.at(0f); here.at(if (of.isEmpty()) 0f else 1f) } else { if (of == spans) return; if (at >= of.size) { at = 0; on.at(0f) }; here.to(if (of.isEmpty()) 0f else 1f) }; spans = of; again() }
  fun step() { val s = screen.widgets; val b = s.over; o = if (s.opened == null || spans.isEmpty()) 0f else clamp(here.v) * sm(f.bar - 12, f.bar + 6, b[1] + b[3]) * (if (s.comes) sm(0.30f, 0.62f, s.page.v) else clamp(s.page.v * 3)) * sm(0.35f, 1f, s.whole.v); day = sm(0.3f, 0.7f, screen.stage.day.v); x = 0f; y = f.bar; shows(day, on.v) }
  /** True when the finger was on it. */
  fun tap(x: Float, y: Float): Boolean { if (o < 0.6f || y < f.bar || y > f.bar + 60 || x < 14 || x > f.w - 84) return false; val i = ((x - 19) / each).toInt().coerceIn(0, spans.size - 1); if (i != at) { at = i; screen.about?.let(screen::farOf)?.go(i, on.v); screen.pick.clear(); on.to(i.toFloat()); again(); screen.stage.feel(5); if (screen.widgets.rolled > 1f) screen.widgets.roll.up() }; return true }
  fun coachAt(x: Float, y: Float) = o >= 0.6f && y >= f.bar && x > f.w - 80
  override fun draw(pen: Pen) {
    pen.day = day; pen.raised(14f, 0f, f.w - 98, 60f, 30f); pen.box(19 + on.v * each, 5f, each, 50f, 25f, Tone.THUMB)
    spans.forEachIndexed { i, s -> val w = pen.kit.words(s, if (i == at) "spanOn" else "span"); pen.put(w, 19 + (i + 0.5f) * each - w.w / 2, 20f, if (i == at) Tone.THUMB_INK else Tone.INK2) }
    val m = f.w - 44; pen.raised(m - 30, 0f, 60f, 60f, 30f); pen.icon(pen.kit.icon("coach"), m - 11.5f, 10.5f, 23f, Tone.INK2, 1f, pen.look.size("icon")); val w = pen.kit.words(screen.coach, "tab"); pen.put(w, m - w.w / 2, 36.5f, Tone.INK2)
  }
}

/**
 * Home, whole, without a single view: what is on it, where everything is in this picture and what the finger does to it. The phone's
 * views and the pictures on a computer both draw exactly this.
 */
class HomeScreen(val kit: Kit, private val places: LandLook, type: Type, digits: String, calm: Boolean = false) {
  val stage = HomeStage(places, kit.look, type, calm); val widgets = Widgets(stage, kit.look, stage.springs, calm); private val cells = widgets.cells; val panes = Panes(stage, widgets, kit.look); val words = HomeWords(kit, stage, widgets); internal val tools = Tools(kit)
  /** What stands on each widget there is something to say for, out in the list or not. */
  val faces = LinkedHashMap<String, FacePiece>(); val dots = List(Dots.MOST) { Dots(this) }; val pages = LinkedHashMap<String, PagePiece>()
  val number = NumberPage(this, digits); val close = ClosePiece(this); val pick = Pick(this); val span = SpanBar(this); val named = NameButton(this); val figure = Figure(this); /** The same on Home, and on the page that is open. */ val underHome = Under(); val underPage = Under(); val editBar = EditBar(this); val addRow = AddRow(this); val plus = AddPlus(this); val tray = Tray(this); val writing = PagePlus(this); val weigh = WeighPiece(this); val small = SmallPiece(this); val note = NotePiece(this); internal var coach = ""; private set; private val fars = HashMap<String, Far>(); private val farTold = HashMap<String, JSONObject>()
  /** The same for somebody who can't see it. */
  val read = Read(this)
  /** What lies on the glass of the page that is open and is cut to its shape; and what stands over that. */
  val onPage: List<Piece> get() = if (number.on) listOf(number.body) else listOfNotNull(pages[widgets.opened], faces[widgets.opened]); val overPage: List<Piece> get() = if (number.on) listOf(number.digits, named, close, writing, span) else listOf(named, close, writing, span)
  /** What lies on the bar's glass, and the widgets with the row under them. */
  val onBar = listOf<Piece>(words.bar, words.done, editBar)
  /** Goes up when there are other widgets than before. */
  var built = 0; private set
  /** Where the words on the widgets begin to dissolve: at the pill's foot while they come out of it, then at the bar. */
  val edge get() = stage.frame.let { if (stage.through) mix(it.foot - 13, it.h + 60, sm(0.5f, 0.9f, stage.list.v)) else mix(it.foot - 13, it.bar, sm(0.85f, 1f, stage.list.v)) }
  /** The same on a page: at the bar, and, once it has been rolled, at the top (18 further down it is whole). */
  val pageEnd get() = if (span.o > 0f && !stage.through) mix(stage.frame.h + FADE, stage.frame.bar, sm(0f, 0.4f, span.o)) else 1e4f
  val pageTop get() = if (widgets.rolled > 0.5f && !stage.through) widgets.over[1] + stage.frame.top + 74 else -1e4f
  private val saidOf = HashMap<String, String>(); internal var day = JSONObject(); private set; private var had = ""; private var hadFrame: Frame? = null; private var last = 0.0
  fun titleOf(id: String) = faces[id]?.face?.title ?: ""
  private fun spotsOf(id: String) = if (number.on) number.spots else faces[id]?.face?.spots
  /** How far the page that opens can be rolled, and where it likes to rest: with its number, or the words after it, whole under the buttons at the top. */
  private fun rolls(id: String) { val q = spotsOf(id); val y = stage.frame.top; widgets.roll.fit(if (number.on) number.more else pages[id]?.more ?: 0f, if (q == null || !stage.through) floatArrayOf() else floatArrayOf(max(0f, q.number[1] - y - 122), max(0f, q.say[1] - y - 88))) }
  /** So far has the page gone up when its number has passed the button with its name. */
  internal val numberGone get() = (widgets.opened?.let(::spotsOf)?.number?.get(1) ?: 0f) - 2 - stage.frame.top
  internal val openTitle get() = if (widgets.opened == null) "" else if (number.on) number.title else titleOf(widgets.opened!!)
  /** Which buttons float over something now. */
  private fun under() {
    val f = stage.frame; val h = underHome; h.clear(); val p = underPage; p.clear(); if (!stage.through) return; val on = stage.glass.v * sm(0f, 0.04f, stage.list.v); val w = widgets
    h.put(14f, f.bar, f.w - 98, 60f, 30f, on); h.put(f.w - 74, f.bar, 60f, 60f, 30f, on)
    figure.o = stage.shown * stage.number.under(stage.up, true) * (1 - stage.number.hide.v); if (w.opened == null) return; p.put(named, named.wide); p.put(close, 48f); p.put(writing, 48f); p.put(14f, span.y, f.w - 98, 60f, 30f, span.o); p.put(f.w - 74, span.y, 60f, 60f, 30f, span.o)
  }

  // ---------- what it shows ----------
  /** One place in the list as it is kept: the widgets in it, how large, in which column. */
  private class Kept(val k: List<String>, val size: Int, val col: Int)
  private var kept: List<Kept> = emptyList(); private var given = ""; private var due: String? = null
  /** He has changed his widgets: the list as it is now, to be kept and told again next time. */
  var onKeep: (String) -> Unit = {}
  init { cells.keep = { keep() } }
  /** Widgets nothing is known for today aren't shown, but keep their place. */
  private fun keep() {
    cells.settle(); val out = cells.all.map { c -> Kept(c.keys.drop(c.at) + c.keys.take(c.at), c.size, c.col) }.toMutableList(); val all = out.flatMap { it.k }.toSet()
    kept.forEachIndexed { i, o -> val lost = o.k.filter { it !in all && it !in faces }; if (lost.isEmpty()) return@forEachIndexed; val j = out.indexOfFirst { n -> n.k.any { it in o.k } }; if (j >= 0) out[j] = Kept(out[j].k + lost, out[j].size, out[j].col) else out.add(i.coerceAtMost(out.size), Kept(lost, o.size, o.col)) }
    kept = out; given = text(); onKeep(given)
  }
  private fun text() = JSONArray(kept.map { c -> JSONObject().put("k", JSONArray(c.k)).put("s", c.size).put("c", c.col).put("p", JSONArray(c.k.filter { it in cells.pops })) }).toString()
  private fun load(list: JSONArray) {
    cells.pops.clear(); val seen = HashSet<String>(); fun JSONArray.words() = List(length()) { getString(it) }
    kept = List(list.length()) { list.getJSONObject(it).let { c -> c.optJSONArray("p")?.let { p -> cells.pops.addAll(p.words()) }; Kept(c.getJSONArray("k").words().filter(seen::add), c.getInt("s").coerceIn(0, 3), c.optInt("c").coerceIn(0, 1)) } }.filter { it.k.isNotEmpty() }; given = text()
    cells.load(kept.mapNotNull { c -> c.k.filter { it in faces }.takeIf { it.isNotEmpty() }?.let { Triple(it, c.size, c.col) } })
  }

  /** data: see docs/native-app.md, "What Home is told". */
  fun set(frame: Frame, data: String) {
    if (data == had && frame === hadFrame) return; val turned = frame !== hadFrame; had = data; hadFrame = frame; kit.screen = frame.w; val o = JSONObject(data); val t = Told(o); val w = o.getJSONObject("widgets"); w.optJSONObject("weight")?.let(::newest); val order = o.getJSONArray("all").let { a -> List(a.length()) { a.getString(it) } }.filter { w.has(it) }
    night = o.getJSONArray("moments").getJSONObject(0).optString("page") == "sleep"; val place = places.places.find { it.prefix == o.optString("place") } ?: places.places[0]; stage.set(frame, place, DayPlan(t.base, t.now, DoubleArray(5) { t.moments[it].hour }, t.moments.map { it.moment }, t.lat, t.lon, t.hour, t.moments.map { it.key })); words.set(t, turned); run = t.run; if (widgets.live != (run != null)) { widgets.live = run != null; if (!turned) widgets.relist() }; coach = t.tabs[4]; done = o.optJSONObject("finished")?.let { q -> doneAt = q.getDouble("at"); q.getString("id").takeIf { it != o.optString("flown") } }; stage.knows = o.optBoolean("knows", true); stage.hints = t.moments[t.now].tip.isNotEmpty()
    val had = faces.keys.toList(); val new = LinkedHashMap<String, Face>(); val same = HashSet<String>()
    for (k in order) { val s = w.getJSONObject(k).toString(); if (!turned && k in faces && saidOf[k] == s) { new[k] = faces.getValue(k).face; same.add(k) } else face(k, w.getJSONObject(k))?.let { new[k] = it; saidOf[k] = s } }   // what says the same as before stays as it is
    faces.keys.retainAll(new.keys); for ((k, f) in new) { if (k in same) continue; f.stand(frame.top); f.far = fars[k]; faces.getOrPut(k) { FacePiece(k, f, this) }.tell(f, !turned) }; val other = faces.keys.toList() != had; day = o; number.again(o)
    pages.keys.retainAll(new.keys); for (k in new.keys) { if (k in same) continue; val q = w.getJSONObject(k).optJSONArray("page"); if (q == null) pages.remove(k) else Page(kit, q, frame.w).let { g -> pages.getOrPut(k) { PagePiece(k, { faces.getValue(k).face }, g, this) }.tell(g, !turned) } }
    EditWords(o.getJSONObject("edit")).let { editBar.words = it; addRow.words = it; tray.words = it; words.doneWord = it.done; weigh.done = it.done }; smalls = o.optJSONObject("small"); widgets.small.told?.let { h -> smalls?.let { q -> q.keys().asSequence().map(q::getJSONObject).find { it.getString("what") == h.what } }?.let { widgets.small.again(small.read(it)) } }; widgets.opened?.let(::rolls); cells.every = new.keys.toList(); tray.fresh(); if (other) built++
    val list = (o.optJSONArray("list") ?: o.getJSONArray("first")).toString(); if (other || list != from) { from = list; due = list }; if (due != null && (calm || turned)) settle() else if (turned) stage.set(rests = widgets.set(frame))
  }

  // ---------- what he sets or writes down himself, in the small pop-up ----------
  private var smalls: JSONObject? = null
  /** out: what it grows out of, on the screen; faint: that is no glass yet, but a number on the land. */
  private fun small(key: String, out: FloatArray, faint: Boolean = false, of: Far.Open? = null, row: HomeWords.Row? = null, plus: Float = 0f): Boolean { val q = smalls?.optJSONObject(key) ?: return false; val t = small.read(if (of == null) q else JSONObject(q.toString()).put("what", of.what).put("sub", of.sub).put("lines", of.lines)); widgets.small.open(t, small.lay(t, row), out, faint, row != null, plus); return true }
  /** Out of the pill: all of it grows. */
  private fun fromPill(key: String): Boolean { val f = stage.frame; return small(key, floatArrayOf(14f, stage.listTop, f.w - 28, f.foot - stage.listTop), row = words.row) }
  /** What can be written down on the page that is open: a night nobody measured, something he did without the app, what he weighs. */
  internal val writes get() = when (about) { "sleep" -> "night"; "week" -> "did"; "weight" -> "weight"; else -> null }?.takeIf { if (it == "weight") scale != null else smalls?.has(it) == true }
  /** The widget with his weight, when it is out and can be told: the small pop-up for it is that widget itself. */
  private val scale get() = cells.all.find { it.id == "weight" && (faces["weight"]?.face as? Trend)?.weigh != null }
  private var weighs = false
  /** It opens as soon as that widget stands whole in sight and nothing lies over it. */
  private fun toScale(): Boolean { val c = scale ?: return false; val n = stage.list.t.roundToInt(); if (n < 1 || !c.whole.getOrElse(n) { true }) stage.rest((1..stage.last).firstOrNull { c.whole.getOrElse(it) { true } } ?: return false); weighs = true; stage.feel(5); return true }
  // ---------- one day of the graph on a page ----------
  /** Where the finger is on the graph of the page that is open, from the graph's own left side; null: it isn't on it. */
  private fun onGraph(px: Float, py: Float): Float? {
    val id = about ?: return null; if (fars[id] == null || widgets.page.t < 1f || widgets.page.v < 0.9f || span.o > 0.6f && py > stage.frame.bar) return null; val q: Piece = if (number.on) number.body else faces[id] ?: return null; val s = (if (number.on) number.spots else faces[id]?.face?.spots) ?: return null
    val z = if (number.on) 1f else widgets.scale; val y = (py - q.y) / z; return if (y > s.hero - 14 && y < s.number[1] + 2 && widgets.inside(px, py)) (px - q.x) / z else null
  }
  private val across get() = if (number.on) stage.frame.w else widgets.over[2] / widgets.scale
  /** False: there was nothing to point at. */
  private fun point(x: Float, tap: Boolean): Boolean {
    val f = fars[about] ?: return false; if (tap) f.free(x, across, span.at)?.let { n -> val q = if (number.on) number.body else faces.getValue(about!!); val z = if (number.on) 1f else widgets.scale; val s = Far.PLUS * z; stage.feel(6); return small("night", floatArrayOf(q.x + f.middle(n.day) * z - s / 2, q.y + f.plusAt * z - s / 2, s, s), of = n, plus = s / 2) }
    val id = f.near(x, across, span.at) ?: return false; if (id == pick.now) { if (tap) { stage.feel(4); pick.clear() } } else { stage.feel(4); pick.at(id) }; return true
  }
  private fun write() { when (val k = writes) { null -> {}; "weight" -> if (toScale()) widgets.close(); else -> small(k, writing.box, plus = PagePlus.ICON) } }

  // ---------- what was done, said in one line ----------
  private var run: Told.Run? = null
  /** How long his workout lasts, or what is left of the rest, and how far he is. */
  internal val running get() = run?.more(clock)
  private var clock = 0.0
  /** Up among his widgets the pill is gone: the workout that is under way goes on in the line over the bar, with its rest. What was just done comes first there. */
  private fun live(now: Double) {
    val r = run; val w = widgets; val n = w.note; val to = r != null && stage.list.t >= 1f && w.opened == null && !w.weigh.up && !w.small.up && !cells.editing && cells.tray.t == 0f
    if (to && (!n.on || (n.told!!.live && n.told!!.title != r!!.name))) n.say(NoteTold(NoteTold.LIVE, r!!.name, r.more(clock), r.go, "", false, FOR_EVER), now, null) else if (!to && n.on && n.told!!.live) n.hide()
  }
  fun note(t: NoteTold?, now: Double) { if (t == null) { owed = null; if (widgets.note.told?.live != true) widgets.note.hide() } else if (widgets.small.leaves) owed = t else widgets.note.say(t, now, about(t.about)) }
  /** What was saved in a small pop-up is said when that is empty again: out of its own glass where that is the pill's, else over the bar. */
  private var owed: NoteTold? = null
  private fun pays(now: Double) { val t = owed ?: return; val m = widgets.small; if (m.leaves && !m.empty) return; owed = null; val into = m.leaves && m.row && !widgets.note.up; if (into) m.give(); widgets.note.say(t, now, about(t.about), into) }
  /** Where the widget with that on it stands, when he can see it. */
  private fun about(id: String) = if (widgets.opened != null || stage.list.t < 1f) null else cells.all.find { it.id == id && it.o > 0.5f }?.box

  // ---------- what he weighs ----------
  /** What he has just put in, in tenths, until the day that is told knows it too: his widget has it at once. */
  private var just = -1; private var justAt = 0.0
  private fun newest(o: JSONObject) {
    val g = o.optJSONObject("weigh"); if (just < 0 || g == null) return; val was = g.getJSONArray("was"); val points = o.getJSONArray("points"); val n = was.length() - 1; val day = points.getJSONArray(n); val now = just / 10.0; val at = if (day.getDouble(0) == 0.0) n else n + 1
    if (at == n && (was.getDouble(n) * 10).roundToInt() == just) { just = -1; return }; points.put(at, JSONArray(listOf(0.0, now * day.getDouble(1) / was.getDouble(n)))); was.put(at, now)
    val say = "${just / 10}${g.getString("mark")}${just % 10}"; o.put("value", say).put("tile", "$say ${o.getString("unit")}")
  }
  private fun again() { val d = had; had = ""; set(stage.frame, d) }
  /** Today's own number once more is nothing new. */
  private fun weighed(v: Int): String? { widgets.weigh.told?.let { if (it.done == v) return null }; just = v; justAt = last; again(); return "weigh:${v / 10}.${v % 10}" }

  /** Longer stretches of time for the page that is open (docs/native-app.md, "What Home is told"); nothing: it has none. */
  fun far(id: String, o: JSONObject?) {
    val f = o?.let { Far(kit, it, pick) }; f?.ago?.lastOrNull()?.let(pick::ends); if (f == null) { fars.remove(id); farTold.remove(id) } else { fars[id] = f; farTold[id] = o }
    faces[id]?.let { it.face.far = f; it.fresh() }; number.far(id, f); if (id == about) span.set(f?.names ?: emptyList())
  }
  internal fun farOf(id: String) = fars[id]; internal fun toldFar(id: String) = farTold[id]
  /** The widget the open page is about. */
  val about get() = if (widgets.opened == null) null else if (number.on) number.name.takeIf { number.whole } else widgets.opened
  /** Its page opens: whoever tells the day tells what it has of a longer time. */
  var onOpen: (String) -> Unit = {}

  /** Where the land of a place begins against the sky (Land.onRidge): what flies to the number's place goes down behind it. */
  val ridges = HashMap<Int, FloatArray>(); var breath: () -> Float = { 1f }

  // ---------- to the next place: after a workout, or when he holds the land ----------
  /** He goes there as soon as the way stands ready. after: the workout it is for, or nothing. */
  private class Wish(val after: String?, val from: Double); private var wish: Wish? = null; /** The place he can set out for, and the one that stands ready to its last picture (their numbers). */ private var way = -1; private var ready = -1
  /** The workout he has just done, until he has been taken to the next place for it. */
  private var done: String? = null; private var doneAt = 0.0
  /** What of the day decides where Home stands: which moment is now, a workout under way, the one last finished. */
  val at get() = "${stage.plan.now} ${run != null} $doneAt"
  /** He is off to another place: which, and after which workout. */
  var onTrip: (String, String?) -> Unit = { _, _ -> }
  /** The place that has to be made ready (its number); all of it, because he is about to go there, or only the way; and is he waiting for it? */
  val ahead get() = stage.flight?.to?.index ?: nextPlace; val sets get() = stage.flight != null || wish != null || done != null || leans(250); val hurry get() = wish != null || stage.flight?.there == false || leans(250)
  private val nextPlace get() = (stage.place.index + 1) % places.places.size
  /** How far that place is: 0 not yet, 1 he can set out for it, 2 it stands ready to its last picture, -1 it can't be had. */
  fun next(place: Int, how: Int) {
    way = if (how > 0) place else -1; ready = if (how == 2) place else -1; stage.flight?.let { if (how == 2) it.there = true else if (how < 0 && !it.there) it.back = true }
    if (how < 0) { done = null; if (wish != null) { wish = null; stage.number.loose.to(0f) } }
  }
  private fun ask(after: String?, now: Double) { wish = Wish(after, now); stage.number.loose.to(1f) }
  /** Which workout the trip he is on is for; and whether anybody knows of it yet: only when he is sure to get there. */
  private var after: String? = null; private var said = true
  private fun trip(now: Double, wall: Double) {
    stage.flight?.let { if (it.there && !said) { said = true; if (done == after) done = null; onTrip(it.to.prefix, after) }; return }; if (done != null && wall - doneAt > FRESH) done = null
    val quiet = (mine == NONE || mine == HELD) && widgets.opened == null && !widgets.weigh.up && !widgets.small.up && !cells.editing && cells.tray.v == 0f && stage.list.t == 0f && stage.list.v < 0.01f && stage.pull.v < 0.01f && stage.words.v > 0.99f; val w = wish
    if (w != null && !quiet) { wish = null; stage.number.loose.to(0f) } else if (w == null && quiet && done != null) ask(done, now)
    else if (w != null && way == nextPlace && now - w.from > (if (w.after != null) 700 else 200)) { wish = null; done = null; after = w.after; said = false; stage.fly(places.places[way], ready == way) }
  }

  private var from = ""
  /** Nothing of his is open or in his hand: the list may become another one. */
  private val calm get() = !cells.editing && cells.act == null && widgets.opened == null && !widgets.weigh.up && mine == NONE && cells.tray.v == 0f
  private fun settle() { val l = JSONArray(due ?: return); due = null; if (!cells.editing && widgets.opened == null && !widgets.weigh.up) load(l); stage.set(rests = widgets.set(stage.frame)) }
  internal fun face(id: String, o: JSONObject): Face? = if (o.has("none")) (when (id) { "week" -> "week" to Tone.DONE; "sleep" -> "moon" to Tone.SLEEP; "weight" -> "scale" to Tone.BODY; "food" -> "food" to Tone.FOOD; "steps" -> "steps" to Tone.STEPS; "heart" -> "heart" to Tone.HEART; else -> null })?.let { (sign, tone) -> Empty(kit, o, sign, tone).also { it.tile = o.optString("tile") } } else when (id) { "week" -> Week(kit, o); "sleep" -> if (o.has("stages")) Sleep(kit, o) else Bars(kit, o, "moon", Tone.SLEEP, Tone.SLEEP_OLD); "weight" -> Trend(kit, o, "scale", Tone.BODY, true); "heart" -> Trend(kit, o, "heart", Tone.HEART, false); "food" -> Food(kit, o); "steps" -> Bars(kit, o, "steps", Tone.STEPS, Tone.STEPS_OLD); else -> null }?.also { it.tile = o.optString("tile") }

  // ---------- one picture ----------
  private var sum = 0f; private var quiet = 0
  /** Nothing on the screen has moved for a while: it needn't be asked for a new picture until something happens. */
  val resting get() = quiet > if (widgets.weigh.types) 2 else 20
  /** At rest: so long, in ms, until it has to look again whether something is new. */
  fun beat(now: Double) = min(if (widgets.weigh.types) (WeighPiece.BLINK - now % WeighPiece.BLINK).toLong() + 1 else 1000L, widgets.note.left(now).toLong() + 1)
  /** It has just come to stand still: now what is read aloud is known. */
  val settled get() = quiet == 3
  /** Something on it is another than in the picture before: it has to be drawn. */
  val changed get() = quiet == 0
  private fun rest() {
    var s = 0f; var i = 1; fun add(q: Piece) { s += (q.x + 1.7f * q.y + 90 * q.o + 70 * q.size + 13 * q.mark) * i++ }; for (q in words.below) add(q); for (q in onBar) add(q); for (q in faces.values) add(q); for (q in dots) add(q); for (q in pages.values) add(q); add(number.body); add(number.digits); add(close); add(span); add(addRow); add(plus); add(tray); add(weigh); add(writing); add(named); add(small); add(small.digits); add(note)
    if (stage.alive || s != sum || mine != NONE) quiet = 0 else quiet++; sum = s
  }
  /** now: ms on the screen's clock; wall: the real time. */
  fun tick(now: Double, wall: Double) {
    val dt = if (last == 0.0) 0f else clamp(((now - last) / 1000).toFloat(), 0f, 0.05f); (if (night && stage.moment == 0) 0f else 1f).let { if (last == 0.0) apart.at(it) else apart.aim(it) }; last = now; if (due != null && calm) settle(); if (just >= 0 && now - justAt > 10000) { just = -1; again() }; next?.let { if (widgets.opened == null && !widgets.weigh.up) { next = null; if (it in cells.all) open(it) } }
    if (weighs && widgets.page.t == 0f && widgets.page.v < 0.02f && stage.list.t >= 1f && abs(stage.list.v - stage.list.t) < 0.1f) { weighs = false; if (widgets.opened != null) widgets.page.at(0f); widgets.step(0f, now); scale?.let { c -> (faces.getValue(c.id).face as Trend).weigh?.let { widgets.weigh.open(c, it) } } }
    stage.stays(widgets.opened != null || widgets.weigh.up || widgets.small.up || cells.editing || cells.tray.v > 0f, now); stage.tick(now, wall); trip(now, wall); waited(now); atEdge(now); number.step(); small.digits.make(); pays(now); widgets.step(dt, now); number.body.step(); number.digits.step(); words.step(dt, wall); editBar.step(dt); addRow.step(); plus.step(); tray.step(); panes.step(barPress = barDown.v, coachPress = coachDown.v); stand(); weigh.step(now); for (p in pages.values) p.step(); close.step(); writing.step(); span.step(); named.step(); under(); small.step(); small.digits.step(); if (widgets.weigh.on || widgets.small.on || cells.editing) widgets.note.hide(); clock = wall; live(now); widgets.note.step(now, stage.list.still, widgets.note.told?.let { about(it.about) }, stage.list.v < 0.02f && stage.pillOn > 0.98f && !widgets.small.up, widgets.small.takeIf { it.given }?.box); note.step(dt); words.under = span.o; rest()
  }
  private val used = HashSet<String>()
  /** Every face goes to the widget it stands on; of a stack that is being turned two are seen. */
  private fun stand() {
    used.clear(); widgets.lead?.let { stand(it) }; for (c in widgets.shown) if (c !== widgets.lead && c in cells.all) stand(c); for (c in cells.going) stand(c); for (q in faces.values) if (q.id !in used) q.gone(); var n = 0; for (c in cells.all) if (c.keys.size > 1 && c !== widgets.lead && n < dots.size) dots[n++].on(c); while (n < dots.size) dots[n++].on(null)
  }
  private fun stand(c: Cell) {
    val s = if (c === widgets.openedIn) 0f else c.slid.v; val turns = abs(s) > 0.3f && c.keys.size > 1; val own = c in cells.all; if (used.add(c.id)) faces[c.id]?.on(c, if (turns) s else 0f, own)
    if (turns) { val k = c.turn(if (s < 0) 1 else -1); if (used.add(k)) faces[k]?.on(c, s + (if (s < 0) 1 else -1) * (c.box[2] + 12), false) }
  }
  fun tell(o: LandInput, s: Float, now: Double, glass: Boolean) { stage.tell(o, s, now); if (glass) { panes.tell(o); o.holeN = 0; o.hidden = false } else { panes.hides(o); o.boxN[0] = 0f; o.boxN[1] = -1f; o.barA.fill(0f); o.pillM[1] = 0f; o.ground[2] = 0f; o.dim[0] = 0f } }

  // ---------- the finger ----------
  private var mine = NONE; /** It went down on a graph; and it slides along it. */ private var graph = false; private var along = false; private var cell: Cell? = null; private var minus = false; private var button = false; /** The button he put his finger on had stood there for a while. */ private var sure = true; private var moved = false; private var caught = false; private var x0 = 0f; private var y0 = 0f; private var lx = 0f; private var ly = 0f; private var t0 = 0.0; private var s0 = 0f; private var x1 = 0f; private var tile = -1; private var next: Cell? = null
  /** Is how long he slept the big number of his morning? Then his Sleep widget doesn't say it a second time beside it. */
  private var night = false; private val apart = stage.springs.spring(1f, 0.34f); val slept get() = apart.v
  private val trace = Trace(); private val barDown = stage.springs.spring(0f, 0.14f); private val coachDown = stage.springs.spring(0f, 0.14f); private val quick = kit.look.spring("press")[0]; private val slow = kit.look.spring("pressOut")[0]
  private fun grabs(c: Cell, mode: Int, x: Float, y: Float, t: Double, from: Float = Float.NaN) { out(); stage.leave(); cells.take(c, mode, x, y - stage.listTop, t, from); mine = GRAB; edgeT = t }
  fun down(x: Float, y: Float, t: Double) {
    val f = stage.frame; val w = widgets; button = false; sure = words.sure; graph = false; along = false; cell = null; minus = false; moved = false; caught = false; x0 = x; y0 = y; lx = x; ly = y; t0 = t; trace.start(x, y, t); next = null; weighs = false
    if (w.small.down(x, y, t)) { mine = SMALL; return }; if (w.note.down(x, y, t)) { mine = NOTE; return }; if (w.weigh.down(x, y, t)) { mine = WEIGH; return }; if (w.opened != null && w.down(x, y, t)) { mine = PAGE; button = close.hit(x, y); minus = writing.hit(x, y); graph = !button && !minus && onGraph(x, y) != null; return }
    if (cells.tray.t > 0f) { mine = TRAY; button = x > f.w - 68 && y < f.top + 92; tile = tray.press(x, y); if (button) panes.add.to(1f, 0.14f); return }
    if (y > f.bar) { mine = BAR; (if (x > f.w - 80) coachDown else barDown).to(1f, 0.14f); return }
    val high = f.top + 28 - stage.up; if (x > f.w - 68 && y > high && y < high + 64) { mine = if (cells.editing) ADD else YOU; (if (mine == ADD) panes.add else w.you).to(1f, 0.14f); return }
    if (stage.flight != null) { stage.hurry(); mine = TRIP; button = y > f.pillY && y < f.foot && x > f.w - 112 && words.goes; return }
    if (!cells.editing && stage.list.v < 0.1f && y > f.pillY && y < f.foot && stage.turnsRound(t)) { mine = CAUGHT; stage.feel(5); return }
    if (cells.editing && addRow.hit(x, y)) { mine = ROW; w.row.to(1f, 0.14f) } else mine = LIST; if (cells.editing) w.cornerAt(x, y)?.let { stage.feel(6); grabs(it, Cells.SIZE, x, y, t); return }
    val c = if (mine == LIST) w.at(x, y) else null; cell = c; caught = !stage.list.still && abs(stage.list.v - stage.list.t) > 0.04f; minus = c != null && cells.editing && faces[c.id]?.onMinus(x, y) == true; stage.down(x, y, t, c != null || (y > stage.listTop && !words.bare))
    if (c != null && !cells.editing) { c.press.to(1f, quick); if (!c.slid.still && c.keys.size > 1) { slides(c, x) } else { cells.resting = c; cells.pre.at(0f) } }   // a stack can be caught while it turns
  }
  private fun slides(c: Cell, x: Float) { mine = SLIDE; x1 = x; s0 = c.slid.v; out(); stage.leave(); c.slid.hold(s0); c.slid.t = 0f }
  private fun slide(x: Float) {
    val c = cell ?: return; val w = c.rest + 12; var v = s0 + x - x1; if (abs(v) > w) { val k = sign(v) * w; c.slid.v = v; c.slid.t = k; cells.turned(c); s0 -= k; v -= k; stage.feel(5) }; c.slid.hold(v); c.slid.t = 0f
  }
  fun move(x: Float, y: Float, t: Double) {
    lx = x; ly = y; trace.add(x, y, t); if (mine == SMALL) return widgets.small.move(x, y, t); if (mine == NOTE) return widgets.note.move(x, y, t); if (mine == WEIGH) return widgets.weigh.move(x, y, t); if (mine == PAGE) { if (graph && !along && !widgets.busy && hypot(x - x0, y - y0) >= 7 && abs(y - y0) < abs(x - x0) * 0.8f) along = true; if (!along) return widgets.move(x, y, t); val q = if (number.on) number.body.x else faces[about]?.x ?: return; point((x - q) / (if (number.on) 1f else widgets.scale), false); return }; if (mine == GRAB) return grab(t); if (mine == SLIDE) return slide(x)
    val dx = x - x0; val dy = y - y0; val c = cell
    if (!moved && hypot(dx, dy) >= 7) { moved = true; out(); val across = abs(dy) < abs(dx) * 0.8f
      if (mine == LIST && c != null && across) { if (cells.editing) { grabs(c, Cells.MOVE, x0, y0, t); return grab(t) }; if (c.keys.size > 1) { slides(c, x0 + 7 * sign(dx)); slide(x); return } } }
    if (mine == LIST || mine == ROW) stage.move(x, y, t)
  }
  private fun grab(t: Double) { if (cells.mode == Cells.SIZE) cells.sizeTo(lx, ly - stage.listTop) else if (cells.mode == Cells.MOVE) cells.moveTo(lx, ly - stage.listTop, t) }
  /** Nothing is pressed any more. */
  private fun out() { cell?.press?.aim(0f, slow); if (cells.resting != null) cells.pre.to(0f, slow); for (s in arrayOf(panes.add, widgets.you, widgets.row, barDown, coachDown)) s.aim(0f, slow); tray.letGo() }
  /** For so many ms a finger has been resting on the land. */
  private fun leans(ms: Int) = cell == null && mine == LIST && !moved && !cells.editing && last - t0 > ms && y0 < stage.frame.pillY - 38 && stage.pressing && stage.list.v < 0.01f && stage.ofBefore < 0 && widgets.opened == null
  /** A finger that stays where it is: first the widget rises a little to it, then it is his to change. */
  private fun waited(now: Double) {
    if (leans(520)) { stage.feel(16); stage.leave(); mine = HELD; if (wish == null) ask(null, now); return }   // held, the land takes him on
    val c = cell ?: return; if (mine != LIST || moved || minus || c !in cells.all || stage.list.v < 0.5f) return; val far = now - t0
    if (cells.editing) { if (far > 150) { stage.feel(8); grabs(c, Cells.MOVE, lx, ly, now) }; return }
    if (far > 170 && cells.pre.t == 0f) cells.pre.to(1f, 0.44f); if (far <= 450) return; val up = 0.30f * cells.pre.v; val corner = widgets.cornerAt(lx, ly) === c; edit(c, true); grabs(c, if (corner) Cells.SIZE else Cells.MOVE, lx, ly, now, up)
  }
  private var edgeT = 0.0
  /** In his hand: near an end of the screen the list goes on by itself, and what he holds stays under the finger. */
  private fun atEdge(now: Double) {
    if (mine != GRAB || cells.mode == 0) return; val f = stage.frame; val l = stage.list; val dir = if (cells.over != null) 0 else if (ly > f.bar - 26) 1 else if (ly < f.top + 84) -1 else 0
    if (dir == 0) edgeT = now else if (now - edgeT > 380 && l.still) { val to = (l.t.roundToInt() + dir).coerceIn(1, stage.last); if (to.toFloat() != l.t) l.to(to.toFloat(), 0.52f); edgeT = now + 260 }
    if (!l.still || !stage.jog.still) grab(now)
  }
  /** What was tapped, for whoever has to do something about it: "you", "go", "coach", "tab2" (Home itself, "tab0", only right after another), "said" (a sentence of the Coach's), "first:weight" (a widget with nothing in it yet), "add:weight" (its button for a new one), or nothing. */
  fun lift(x: Float, y: Float, t: Double, ok: Boolean = true): String? {
    val was = mine; val c = cell; val b = button; val low = minus; val i = tile; out(); mine = NONE; cell = null; val f = stage.frame; val w = widgets; val tap = ok && !moved && t - t0 < 700
    when (was) {
      GRAB -> if (ok) cells.drop(trace.vx(t), trace.vy(t), t) else cells.drop(0f, 0f, t)
      SLIDE -> c?.let { val s = it.slid; val d = it.rest + 12; val v = trace.vx(t); val to = if (ok && (abs(s.v) > d * 0.34f || (abs(v) > 260 && v * s.v > 0))) sign(s.v) * d else 0f; s.to(to, 0.38f, v); if (to != 0f) stage.feel(6) }
      PAGE -> { if (!w.lift(x, y, t, ok && !along)) return null; val at = if (graph) onGraph(x, y) else null; if (b) { stage.feel(6); w.close() } else if (low) write() else if (named.hit(x, y)) { stage.feel(5); w.roll.up() } else if (w.page.v < 0.9f || w.page.t == 0f) return null else if (at != null && point(at, true)) return null else if (w.isPop) { if (w.inside(x, y)) w.full() else { stage.feel(5); w.close() } } else if (span.coachAt(x, y)) return "coach" else if (!span.tap(x, y)) pick.clear() }
      SMALL -> return w.small.lift(x, y, t, ok); NOTE -> return w.note.lift(x, y, t, ok)
      WEIGH -> return w.weigh.lift(x, y, t, ok)?.let(::weighed)
      TRAY -> if (tap) { if (i >= 0) pick(i) else if (b || !w.inside(x, y)) { stage.feel(5); cells.shutTray() } }
      YOU -> { if (tap) stage.shutBefore(); return if (tap) "you" else null }
      ADD, ROW -> { if (was == ROW) stage.lift(x, y, t, ok); if (tap) { w.fromRow = was == ROW; cells.openTray() } }
      BAR -> if (tap && y > f.bar - 6) return onBar(x, y, t)
      TRIP -> if (tap && b) return "go"
      LIST -> { val still = stage.lift(x, y, t, ok); if (!still || !tap) return null
        if (stage.list.v < 0.02f) { if (stage.track.target != stage.plan.now && words.onDate(x, y)) { stage.feel(5); stage.go(stage.plan.now); return null }; val d = words.onDot(x, y); if (d >= 0) { stage.feel(5); stage.go(d); return null } }
        if (cells.editing) { if (c == null) leave(t) else if (low) cells.takeAway(c) else { stage.feel(5); cells.chosen = c }; return null }
        if (caught) return null; if (c == null && stage.up < 10 && stage.list.v < 0.02f && widgets.opened == null && !widgets.weigh.up && words.onSay(x, y)) { stage.feel(5); return "said" }; if (c == null && stage.up < 10 && widgets.opened == null && !widgets.weigh.up && stage.hitsNumber(x, y) && (if (stage.track.near == SmallPiece.NIGHT && small("alarm", FloatArray(4).also { Digits.round(stage.number.digits(), it) }, true)) return null else true) && number.make(stage.track.near, day)) { rolls(""); widgets.openNumber(number.name); span.set(fars[about]?.names ?: emptyList(), true); about?.let(onOpen); return null }; if (c != null) { val g = faces[c.id]?.face; if (g is Empty) { stage.feel(5); return if (c.id == "sleep" && small("night", c.box.copyOf())) null else "first:${c.id}" }; if (g?.adds == true && x > c.box[0] + c.box[2] - 52 && y < c.box[1] + 52) { (g as? Trend)?.weigh?.let { widgets.weigh.open(c, it); return null }; stage.feel(5); return "add:${c.id}" }; open(c); return null }; if (stage.list.v > 0.5f) { stage.feel(5); stage.rest(0); return null }
        if (stage.list.v < 0.1f && y > f.pillY && y < f.foot && !words.bare) { if (words.runs) return if (sure && words.sure) "go" else null; if (x > f.w - 112 && words.goes) return if (!sure || !words.sure) null else if (words.sets == "weight" && toScale()) null else if (words.sets != "weight" && fromPill(words.sets)) null else "go"; if (sure && words.sure && words.asks.isNotEmpty() && fromPill(words.asks)) return null; stage.rest(1) } }
    }
    return null
  }
  /** When another tab was last chosen here. The app is on its way there for a moment, and Home tapped right after it means: no, stay here. */
  private var leaves = -1e9
  private fun onBar(x: Float, y: Float, t: Double): String? {
    val f = stage.frame; if (cells.editing) { if (x > f.w - 80) { stage.feel(8); leave(t) } else { val how = editBar.tap(x, y); val id = editBar.chosen; if (how > 0 && id != null) { if (how == 1) cells.pops.add(id) else cells.pops.remove(id); stage.feel(6); keep() } }; return null }
    if (x > f.w - 80) return "coach"; val i = ((x - 19) / ((f.w - 108) / 4)).toInt().coerceIn(0, 3); stage.feel(5); if (i != words.tab || t - leaves < LEAVES) { leaves = t; return "tab$i" }; if (stage.list.t >= 1f) stage.rest(0) else if (stage.ofBefore >= 0 || stage.track.target != stage.plan.now) stage.go(stage.plan.now) else stage.rest(1); return null
  }
  private fun pick(i: Int) { val top = stage.listTop; val f = stage.frame; val o = widgets.over; val a = tray.spot(i); cells.add(tray.id(i), Spot(a.x, a.y - top, a.w, a.h), Spot(o[0], o[1] - top, o[2], o[3]), (f.top + 118 + f.foot) / 2 - top) }
  /** He starts to change his widgets, and is done with it. */
  fun edit(c: Cell?, byHand: Boolean) { if (cells.editing) return; for (q in cells.all) q.press.to(0f, 0.3f); cells.start(c, byHand); stage.least = 1; if (stage.list.t < 1f) stage.rest(1); widgets.relist() }
  private fun leave(t: Double) { if (!cells.editing) return; if (mine == GRAB) mine = NONE; cells.end(t); stage.least = 0; widgets.relist() }

  fun open(c: Cell) {
    if (widgets.weigh.up) { if (!widgets.weigh.on) next = c; return }; val fresh = widgets.opened == null
    if (widgets.opened != null) { if (widgets.page.t == 0f && c !== widgets.openedIn) { next = c; return } } else { span.set(fars[c.id]?.names ?: emptyList(), true); rolls(c.id) }; widgets.open(c, faces.getValue(c.id).face.spots.h); if (fresh) onOpen(c.id)
  }
  /** The phone's Back: true when there was something of Home's to go back from. */
  fun back(): Boolean {
    if (widgets.small.back() || widgets.weigh.back()) return true; if (widgets.opened != null && widgets.page.t > 0f) widgets.close() else if (cells.tray.t > 0f) cells.shutTray() else if (cells.editing) leave(last) else if (stage.list.t > 0f) stage.rest(0) else if (stage.ofBefore >= 0) stage.shutBefore() else return false; return true
  }

  /** What stands open over the land, and closes first when he goes back: a page (or a pop-up), his changing the widgets or his weight, the widgets. */
  val layer get() = if (widgets.opened != null && widgets.page.t > 0f) "page" else if (cells.editing || cells.tray.t > 0f || widgets.weigh.on || widgets.small.on) "edit" else if (stage.list.t > 0.5f) "widgets" else if (stage.ofBefore >= 0) "past" else null
  /** Told something new while nobody could see it: it stands there at once when he is back, instead of the old words going first. A trip to another place he does see. */
  fun catchUp(now: Double, wall: Double) {
    if (had.isEmpty() || wish != null || stage.flight != null || !stage.calmed) return; val d = done; done = null; val f = stage.feel; stage.feel = {}
    for (i in CAUGHT_UP downTo 1) tick(now - i * 50, wall - i * 50); stage.feel = f; done = d
  }
  /** He has been somewhere else: everything is put away at once, and it opens at now. */
  fun fresh() {
    if (had.isEmpty()) return; if (mine != NONE) lift(lx, ly, last, false); if (cells.editing) leave(last); next = null; wish = null; weighs = false; widgets.shut(); for (s in arrayOf(barDown, coachDown, panes.add, widgets.you, widgets.row)) s.at(0f); load(JSONArray(due ?: given)); due = null; val r = widgets.set(stage.frame); stage.fresh(); stage.set(rests = r)
  }

  companion object { private const val FOR_EVER = 1e12; /** So far it takes words to dissolve. */ const val FADE = 13f; /** So many twentieths of a second is everything done changing after. */ private const val CAUGHT_UP = 30; private const val NONE = 0; private const val LIST = 1; private const val PAGE = 2; private const val YOU = 3; private const val BAR = 4; private const val TRAY = 5; private const val ADD = 6; private const val ROW = 7; private const val GRAB = 8; private const val SLIDE = 9; private const val TRIP = 10; private const val HELD = 11; private const val WEIGH = 12; private const val SMALL = 13; private const val NOTE = 14; private const val CAUGHT = 15; private const val LEAVES = 600.0; /** So long after a workout it still takes him on, in ms. */ private const val FRESH = 45 * 60_000.0 }
}
