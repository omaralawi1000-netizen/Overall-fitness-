package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.stage.Before
import dev.aven2.home.stage.DayTrack
import dev.aven2.home.stage.HomeStage
import dev.aven2.home.stage.Moment
import dev.aven2.home.stage.PastStand
import dev.aven2.home.stage.Widgets
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private fun JSONArray.words() = List(length()) { getString(it) }

/** What Home says today: ready words, so the screen only has to set them. See docs/native-app.md, "What Home is told". */
class Told(o: JSONObject) {
  class One(val hour: Double, val moment: Moment, val say: List<String>, /** What is said of the days before, and that they are there to be pulled up. */ val sayBefore: List<String>, val tip: List<String>, val line: String, val more: String, val go: String?, val quiet: Boolean, val later: String?, val done: Boolean, /** The widget whose small pop-up its button opens, or that pop-up's own name; empty: whoever told it has to do something about it. */ val sets: String = "", /** The small pop-up a tap on its words opens. */ val asks: String = "", /** Its sentence is the Coach's own: a tap on it opens what is behind it. */ val coach: Boolean = false, /** The sentences that go on from it: as many stand as there is room for. */ val then: List<String> = emptyList(), /** What it is about: "training". */ val key: String = "") { /** There is nothing to do now: no pill. */ val bare get() = line.isEmpty() }
  val date: String = o.getString("date"); val now = o.getInt("now"); val base = o.getDouble("base"); val lat = o.getDouble("lat").toFloat(); val lon = o.getDouble("lon").toFloat()
  val moments = o.getJSONArray("moments").let { a -> List(a.length()) { i -> a.getJSONObject(i).let { m -> val p = m.optJSONObject("past"); One(m.getDouble("hour"), Moment(m.getString("number"), m.getString("unit"), m.getString("label"), p?.getJSONArray("list")?.let { a -> List(a.length()) { k -> a.getJSONArray(k).let { b -> Before(b.getString(0), b.getString(1)) } } } ?: emptyList()), m.optJSONArray("say")?.words() ?: listOf(m.getString("say")), p?.getJSONArray("say")?.words() ?: emptyList(), p?.getJSONArray("tip")?.words() ?: emptyList(), m.getString("line"), m.getString("more"), m.optString("go").ifEmpty { null }, m.optBoolean("quiet"), m.optString("later").ifEmpty { null }, m.optBoolean("done"), m.optString("sets"), m.optString("asks"), m.optBoolean("coach"), m.optJSONArray("then")?.words() ?: emptyList(), m.optString("key")) } } }
  /** A workout that is under way takes now's pill: its name, how long it lasts or what is left of the rest, and how far he is. */
  class Run(val name: String, val sets: String, private val from: Double, private val stands: Boolean, private val restEnds: Double, val go: String, private val rest: String, private val paused: String) {
    fun one(m: One) = One(m.hour, m.moment, m.say, m.sayBefore, m.tip, name, "", go, true, null, false)
    fun more(wall: Double): String { val left = restEnds - wall; return (if (stands) paused else if (left > 0) "$rest ${clock(left + 999)}" else clock(wall - from)) + if (sets.isEmpty()) "" else ", $sets" }
    private fun clock(ms: Double): String { val s = max(0, (ms / 1000).toInt()); return if (s >= 3600) "%d:%02d:%02d".format(s / 3600, s / 60 % 60, s % 60) else "%d:%02d".format(s / 60, s % 60) }
  }
  val run = o.optJSONObject("running")?.let { r -> Run(r.getString("name"), r.optString("sets"), r.getDouble("from"), !r.isNull("stands"), r.optDouble("restEnds", 0.0), r.getString("go"), r.getString("rest"), r.getString("paused")) }
  private val under = run?.one(moments[now])
  /** What the pill has to say at this moment of the day. */
  fun pill(i: Int) = if (i == now && under != null) under else moments[i]
  val tabs = o.getJSONArray("tabs").let { a -> List(a.length()) { a.getString(it) } }
  private val away = o.getJSONObject("away")
  /** The letter behind the hours. */
  val hour = away.getString("h")[0]
  /** "in 3 h 15", "20 min ago", "now". */
  fun away(hours: Double): String {
    if (abs(hours) < 0.08) return away.getString("now"); val h = abs(hours); val m = max(5, (h * (if (h < 1) 12 else 4)).roundToInt() * (if (h < 1) 5 else 15)); val t = if (m < 60) "$m ${away.getString("min")}" else "${m / 60} ${away.getString("h")}" + if (m % 60 > 0) " ${m % 60}" else ""
    return away.getString(if (hours > 0) "in" else "ago").replace("%", t)
  }
}

/** Every word on Home that isn't on a widget: the date and the sentence, the unit beside the number, the five dots, the pill with its one button, the bar. */
class HomeWords(private val kit: Kit, private val stage: HomeStage, private val widgets: Widgets) {
  private var told: Told? = null; private var version = 0; private val f get() = stage.frame; private var cur = 0; private var may = false; private var lag = 0f
  /** Which tab the light in the bar lies on. */
  var tab = 0
  /** There is a button on the pill to press. */
  val goes get() = goOn.t > 0f
  /** It has stood there long enough to be the one he means: words that have just changed under his finger start nothing. */
  val sure get() = settles <= 0f
  private var settles = 0f
  /** A workout under way has the pill: all of it opens that workout, not only its button. */
  val runs get() = told?.let { it.run != null && cur == it.now } == true
  /** Which widget that button is about, or which of the small pop-ups (src/home/small.ts), when one of those does what it says. */
  val sets get() = told?.pill(cur)?.sets ?: ""
  /** Which one its words open. */
  val asks get() = told?.pill(cur)?.asks ?: ""
  /** Is the finger on the date, or on one of the dots (which)? */
  fun onDate(x: Float, y: Float) = x < 24 + (date.now?.main?.w ?: 60f) + 14 && y > f.top + 12 && y < f.top + 56
  /** Is it on a sentence of the Coach's that stands there now? */
  fun onSay(x: Float, y: Float) = told?.moments?.get(cur)?.coach == true && say.o > 0.5f && !stage.says && say.v.now?.let { w -> w.text.isNotEmpty() && x > 10 && x < 24 + w.w + 14 && y > say.y - 6 && y < say.y + max(48f, w.style.line * w.lines.size + 8) } == true
  fun onDot(x: Float, y: Float) = if (dots.o < 0.5f || y < dots.y - 7 || y > dots.y + 29 || abs(x - f.w / 2) > 64) -1 else ((x - f.w / 2 + 60) / 24).toInt().coerceIn(0, 4)
  /** What this place is like: does the ground above the pill stay dark by day? */
  private val darkGround get() = stage.place.darkGround
  private fun slot(about: Int) = stage.track.slot(if (about == stage.former) stage.latter else about)
  private fun side(about: Int) = slot(about).let { if (it == DayTrack.FAR) 0f else clamp(it - stage.track.pos.v, -1f, 1f) }

  private class Line(val main: Words, val rest: Words?)
  /** What stands on the pill now, for the pop-up that it becomes: its words, and its button. */
  class Row(val main: Words, val rest: Words?, val go: Words?, val quiet: Boolean)
  val row get() = pill.line?.let { Row(it.main, it.rest, go.text.takeIf { goes }, go.quiet) }
  /** The date; while the light is at another hour, that hour. */
  private val date = object : Piece() {
    val v = Voice<Line>(); private var txt = ""
    fun step(t: Told, dt: Float) {
      val real = t.moments[t.now].hour.let { stage.plan.hours.getOrElse(t.now) { _ -> it } }; val runs = stage.rounds; val off = runs || abs(stage.track.pos.v - stage.track.slot(t.now)) > 0.04f; val h = stage.light.hour.toDouble(); val m = if (abs(h - real) < 1 / 60.0) (real * 60 + 1e-6).toInt() else (h * 60).roundToInt()   // now is what the phone's own clock says: 10:14 until it is 10:15
      fun hour(): Line { val s = "%02d:%02d".format(m / 60 % 24, m % 60); return Line(kit.words(s, "date"), if (runs) null else kit.words(t.away(h - real), "dateMore")) }
      if (v.step(if (off) "hour" else t.date, 0, true, dt) { if (off) hour() else Line(kit.words(t.date, "date"), null) }) again()
      if (off && v.about == 0 && v.key == "hour") { now = hour(); val s = now!!.main.text + (now!!.rest?.text ?: ""); if (s != txt) { txt = s; again() } } else now = v.now
      x = 24f; y = f.top + 20 - stage.up + v.off; o = v.seen * high(); shows(if (stage.bright) 1f else 0f)
    }
    var now: Line? = null
    override fun draw(pen: Pen) { pen.day = if (stage.bright) 1f else 0f; val l = now ?: return; pen.put(l.main, 0f, 0f, Tone.PLACE, halo = 14f); if (l.rest != null) pen.put(l.rest, l.main.w + 8, 0f, Tone.PLACE, halo = 14f) }
  }
  /** Its one sentence, in the colour that reads in the light of the moment it is about: it waits for that light. */
  private val say = object : Piece() {
    val v = Voice<Words>(); private var dark = true
    /** The number has made itself small and stands under the first sentence: then only that one is there. */
    private var short = false; private var asked = ""; private var set: Words? = null; /** What found room after now's first sentence. */ var then = ""; private set
    private fun one(all: List<String>): Words { val wide = minOf(318f, f.w - 96); val l = all.map { kit.words(it, "say", wide) }; return l.firstOrNull { it.lines.size <= 2 } ?: l.last() }
    /** Everything the Coach says, in one breath: two rows in the usual type, else smaller and round the profile button, down to the number. Whole sentences wait behind the tap where it is full. */
    private fun lay(m: Told.One, room: Float): Pair<Words, Int> {
      for (n in m.then.size downTo 1) {
        val text = (listOf(m.say[0]) + m.then.take(n)).joinToString(" "); kit.words(text, "say", minOf(318f, f.w - 96)).let { if (it.lines.size <= 2) return it to n }
        for (type in listOf("say2", "say3")) kit.flow(text, type, minOf(372f, f.w - 98), 2, minOf(420f, f.w - 48)).let { if (it.h <= room) return it to n }
      }
      return one(m.say) to 0
    }
    private fun words(t: Told, m: Told.One): Words {
      val s = stage.number.small; if (s > 0.10f) short = true else if (s < 0.04f) short = false; val room = stage.number.head(cur) - f.top - 55; val key = "$version|$cur|$short|${room.toInt()}|${m.say}|${m.then}"
      if (key != asked || set == null) { asked = key; val (w, n) = lay(m, room); if (cur == t.now) then = m.then.take(n).joinToString(" "); set = if (short) one(m.say) else w }; return set!!
    }
    fun step(t: Told, dt: Float) {
      val m = t.moments[cur]; val other = if (stage.says && stage.ofBefore == cur) m.sayBefore else if (stage.tips && cur == t.now) m.tip else emptyList(); val own = words(t, m); val w = if (other.isEmpty()) own else one(other)
      if (v.step("$version|$cur|${stage.wanted}|${w.style.size}|${w.lines.joinToString("|") { it.text }}", cur, may, dt) { w }) { dark = stage.wanted; again() }
      val i = stage.words.v; x = 24f + v.way(side(v.about)); y = f.top + 55 - stage.up + (1 - i) * 8 + v.off; o = v.seen * i * high(max(80f, 31 + (v.now?.h ?: 0f)))
    }
    override fun draw(pen: Pen) { pen.day = if (dark) 1f else 0f; v.now?.let { pen.put(it, 0f, 0f, Tone.PLACE, halo = 14f) } }
  }
  /** No pill stands under the moment he looks at. */
  val bare get() = stage.bare && stage.list.v < 0.02f
  /** What stands after now's first sentence. */
  val then get() = say.then
  private fun high(tall: Float = 80f) = widgets.free(f.top + 24 - stage.up, tall, 342f) * if (stage.up > 130) 0f else stage.heading

  private class Unit(val sign: Words, val lines: List<Words>) { val all = sign.w + 8 + lines.sumOf { it.w.toDouble() }.toFloat() + 4 * (lines.size - 1) }
  /** What the number counts: beside it, or on one line above it where a cliff leaves no calm place. */
  private val unit = object : Piece() {
    val v = Voice<Unit>(); private var above = 0f; private var white = false; private var strong = false
    private fun up(i: Int): Float { val s = slot(i); return (1 - sm(0.05f, 0.45f, stage.number.hide.v)) * (if (s == DayTrack.FAR) 0f else 1 - sm(0.14f, 0.62f, abs(s - stage.track.pos.v) / stage.track.down)) }
    fun step(t: Told, dt: Float) {
      val n = stage.number; val near = stage.track.near; val m = t.moments[near].moment; if (v.about == near || v.about < 0 || v.about == stage.former || up(v.about) < 0.06f) { if (v.step("$near|${m.unit}|${m.label}", near, true, dt) { Unit(kit.words(m.unit, "sign"), m.label.split('\n').map { kit.words(it, "label") }) }) again() }
      val u = v.now ?: return; val i = if (v.about == stage.former) near else v.about; val k = n.size; val top = n.foot - f.cap * k; above = n.above(); val num = n.x(i); val end = num + n.width(i) * k; val calm = stage.place.stand.ink; val lt = calm == "lt" && stage.place.stand.lab == 0f && stage.flight.let { it == null || it.gone < 0.94f || it.from.skyless && it.q < it.half }
      white = lt || !stage.bright; strong = lt && stage.bright; val d = side(i) * f.w * 0.06f
      x = mix(end + 13, max(18f, end - u.all), sm(0.15f, 0.70f, above)) + d + stage.track.shift.v; val on = top - 1 - 40 * sm(0f, 0.5f, above); val foot = say.v.now?.let { f.top + 53 - stage.up + it.style.line * it.lines.size } ?: 0f
      y = max(on - 30 * kotlin.math.sin(Math.PI.toFloat() * above), min(on, foot)) + n.hide.v * 40 + v.off   // over the number in a bow, but not up into the sentence
      val clear = stage.flight?.let { val wide = say.v.now?.w ?: 0f; mix(sm(foot - 4, foot + 8, y), 1f, max(sm(wide + 28, wide + 40, x), max(1 - sm(0f, 0.08f, it.q), sm(0.86f, 1f, it.q)))) } ?: 1f   // carried past the sentence on a trip, it isn't there while they would touch
      o = (if (stage.lit) 1f else 0f) * clear * v.seen * up(i) * stage.words.v * stage.said * widgets.free(top - 2, 52f, end + 80 * (1 - above)) * stage.number.under(stage.up, stage.through); shows(above, if (white) 1f else 0f, if (strong) 1f else 0f)
    }
    override fun draw(pen: Pen) {
      val u = v.now ?: return; pen.day = if (white) 0f else 1f; val h = if (strong) 9f else 14f; pen.put(u.sign, 0f, 0f, Tone.PLACE, halo = h); val a = sm(0.15f, 0.70f, above); val b = sm(0.38f, 0.88f, above); var at = u.sign.w + 8
      u.lines.forEachIndexed { i, w -> pen.put(w, mix(0f, at, a), mix(17f + 17 * (i + 1), 9.5f, b), Tone.PLACE2, halo = h); at += w.w + 4 }
    }
  }
  /** Which day each of the numbers from before was, over its head. */
  private inner class DayOf(private val k: Int) : Piece() {
    private var w: Words? = null; private var dark = false
    fun step() {
      val s = stage.before.spots[k]; val a = sm(0.62f, 1f, s.up); o = a * stage.words.v; if (a <= 0f) return; if (w?.text != s.day) { w = kit.words(s.day, "label"); again() }; dark = stage.bright && stage.place.prefix == "gs"
      x = minOf(s.x - s.w / 2 + 1, f.w - 14 - w!!.w); y = s.y - s.h - 21 + (1 - a) * 6; shows(if (dark) 1f else 0f)
    }
    override fun draw(pen: Pen) { pen.day = if (dark) 1f else 0f; w?.let { pen.put(it, 0f, 0f, Tone.PLACE, halo = if (dark) 0f else 10f) } }
  }
  private val daysOf = List(PastStand.MOST) { DayOf(it) }
  /** The five moments of the day: only while he goes through them. At now there is nothing to choose, and nothing stands there. */
  private val dots = object : Piece() {
    private val c = FloatArray(5); private var white = false
    fun step(t: Told, dt: Float) {
      for (i in c.indices) { val s = stage.track.slot(i); val to = if (s == DayTrack.FAR) 0f else clamp(1 - abs(s - stage.track.pos.v)); c[i] = if (stage.former < 0 || abs(to - c[i]) < 0.004f) to else c[i] + (to - c[i]) * (1 - kotlin.math.exp(-dt / 0.09f)) }; white = !stage.bright || darkGround
      x = f.w / 2 - 60; y = f.pillY - 31 + 64 * stage.sunk - max(f.pillY - stage.listTop, 0f); val away = stage.track.slot(t.now).let { if (it == DayTrack.FAR) 1f else sm(0.02f, 0.30f, abs(it - stage.track.pos.v)) }; o = away * stage.words.v * (1 - (stage.flight?.near ?: 0f)) * widgets.free(f.pillY - 31, 36f, 340f) * (1 - sm(0.02f, 0.10f, stage.list.v)) * (1 - sm(0f, 0.08f, stage.pull.v)); shows(c[0], c[1], c[2], c[3], c[4], if (white) 1f else 0f, t.now.toFloat())
    }
    override fun draw(pen: Pen) { pen.day = if (white) 0f else 1f; for (i in c.indices) { val w = 6 + 12 * c[i]; pen.box(24f * i + 12 - w / 2, 15f, w, 6f, 3f, Tone.PLACE, mix(if (i <= (told?.now ?: 0)) 0.72f else 0.50f, 1f, c[i])) } }
  }
  /** Now's one thing to do, on the pill. */
  private val pill = object : Piece() {
    val v = Voice<Line>(); private var day = 1f; var on = 0f
    var line: Line? = null; private set; private var clock = ""
    fun step(t: Told, dt: Float, wall: Double) {
      val m = t.pill(cur); val run = t.run.takeIf { cur == t.now }; val room = f.w - 28 - 22 - (if (m.go != null) 103 else if (m.done) 52 else if (m.later != null) 74 else 22); fun more() = kit.cut(run?.more(wall) ?: m.more, "pill2", room)
      if (v.step("$version|$cur|${m.line}|${m.more}|$room", cur, may, dt, 0.03f) { Line(kit.cut(m.line, "pill", room), more()) }) { line = v.now; clock = ""; again() }
      if (run != null && v.about == cur && !v.going) more().let { if (it.text != clock) { clock = it.text; line = v.now?.let { l -> Line(l.main, it) }; again() } }
      on = stage.words.v * sm(0.5f, 1f, stage.glass.v) * stage.pillOn * (1 - sm(0.045f, 0.14f, stage.list.v)) * widgets.free(f.pillY, 64f, 340f) * widgets.small.back * widgets.note.clear; if (!v.going) day = stage.dayAt(106f)
      x = 36f + v.way(side(v.about)) * 0.6f; y = stage.listTop + 13 + v.off; o = v.seen * on; shows(day, room)
    }
    override fun draw(pen: Pen) { pen.day = day; val l = line ?: return; pen.put(l.main, 0f, 0f, Tone.INK); pen.put(l.rest!!, 0f, 21f, Tone.INK2) }
  }
  private val goOn = stage.springs.spring(0f, 0.28f)
  /** What stands at the pill's right where there is no button: the hour, or a tick. */
  private val later = object : Piece() {
    val v = Voice<Told.One>(); private var day = 1f
    fun step(t: Told, dt: Float) { val m = t.pill(cur); if (v.step("$version|$cur|${m.later}|${m.done}", cur, may && goOn.v < 0.06f, dt, 0.05f) { m }) again(); if (!v.going) day = stage.dayAt(f.w - 50); x = f.w - 36 + v.way(side(v.about)) * 0.6f; y = stage.listTop + 23 + v.off; o = v.seen * pill.on; shows(day) }
    override fun draw(pen: Pen) { pen.day = day; val m = v.now ?: return; if (m.later != null) { val w = kit.words(m.later, "later"); pen.put(w, -w.w, 0f, Tone.INK2) } else if (m.done) pen.icon(kit.icon("check"), -22f, -2f, 22f, Tone.INK2, 1f, 2f) }
  }
  private val go = object : Piece() {
    private val on = goOn; var text: Words? = null; private set; var quiet = false; private set; private var lab = 0f; private var day = 1f; val press = stage.springs.spring(0f, 0.12f)
    fun step(t: Told, dt: Float) {
      val m = t.pill(cur); val want = m.go != null && may && pill.v.about == cur && later.v.now?.let { it.later == null && !it.done || later.v.seen < 0.06f } != false
      if (want) { if (on.t == 0f && on.v < 0.03f) { text = kit.words(m.go!!, "go"); quiet = m.quiet; lab = 1f; again() }; on.aim(1f, 0.30f) } else on.aim(0f, 0.16f)
      if (want && text?.text != m.go) { lab = max(0f, lab - dt / 0.08f); if (lab == 0f) { text = kit.words(m.go!!, "go"); quiet = m.quiet } } else if (lab < 1) lab = minOf(1f, lab + dt / 0.14f)
      if (on.t > 0 || on.v < 0.02f) day = stage.dayAt(f.w - 63); size = mix(0.80f, 1f, on.v) * (1 - 0.045f * press.v); x = f.w - 105 + 42 * (1 - size); y = stage.listTop + 7 + 25 * (1 - size); o = sm(0f, 0.42f, on.v) * pill.on; shows(lab, day, if (quiet) 1f else 0f)
    }
    override fun draw(pen: Pen) { pen.day = day; pen.box(0f, 0f, 84f, 50f, 25f, if (quiet) Tone.BUTTON_SOFT else Tone.BUTTON); text?.let { pen.put(it, 42 - it.w / 2, 0f, if (quiet) Tone.INK else Tone.BUTTON_INK, lab) } }
  }
  private val you = object : Piece() {
    fun step() { x = f.w - 62; y = f.top + 36 - stage.up; o = stage.words.v * stage.heading * widgets.free(y, 48f) * (1 - sm(0f, 0.6f, widgets.cells.edit.v)) * (1 - sm(0.22f, 0.45f, if (widgets.opened != null) widgets.page.v else 0f) * widgets.whole.v); shows(stage.dayAt(f.w - 38)) }
    override fun draw(pen: Pen) { pen.day = stage.dayAt(f.w - 38); pen.icon(kit.icon("you"), 12f, 12f, 24f, Tone.INK, 1f, 1.9f) }
  }
  private val tabs = object : Piece() {
    private val days = FloatArray(6); private val icons = listOf("home", "train", "food", "heart", "coach")
    private fun mid(i: Int) = if (i == 4) f.w - 44 else 19 + (i + 0.5f) * (f.w - 108) / 4
    fun step() { for (i in 0..4) days[i] = stage.dayAt(mid(i)); days[5] = tab.toFloat(); x = 0f; y = f.bar; o = clamp(stage.glass.v) * widgets.lit * (1 - sm(0f, 0.6f, widgets.cells.edit.v)) * (1 - sm(0f, 0.25f, under)); shows(days[0], days[1], days[2], days[3], days[4], days[5]) }
    override fun draw(pen: Pen) { val t = told ?: return; for (i in 0..4) { pen.day = days[i]; val on = i == tab; val m = mid(i); val c = if (on) Tone.INK else Tone.INK2; pen.icon(kit.icon(icons[i]), m - 11.5f, 10.5f, 23f, c, 1f, kit.look.size("icon")); val w = kit.words(t.tabs[i], if (on) "tabOn" else "tab"); pen.put(w, m - w.w / 2, 36.5f, c) } }
  }
  var doneWord = ""
  /** How far a page's own bar has come over them. */
  var under = 0f
  /** While he changes his widgets the Coach's button is the way out. */
  private val out = object : Piece() {
    private var day = 1f
    fun step() { x = f.w - 74; y = f.bar; o = clamp(stage.glass.v) * widgets.lit * sm(0.35f, 1f, widgets.cells.edit.v); day = stage.dayAt(f.w - 44); shows(day) }
    override fun draw(pen: Pen) { pen.day = day; pen.icon(kit.icon("check"), 18.5f, 10.5f, 23f, Tone.INK, 1f, 2.3f); val w = kit.words(doneWord, "tabOn"); pen.put(w, 30 - w.w / 2, 36.5f, Tone.INK) }
  }
  /** The five tabs, and the way out; they lie over the widgets. */
  val bar: Piece get() = tabs; val done: Piece get() = out
  /** In the order they lie on each other. */
  val below = listOf<Piece>(date, say, unit) + daysOf + listOf(dots, pill, later, go, you)

  /** The same words again stand still; turned: there is another width to set them in. */
  fun set(t: Told, turned: Boolean) { val was = told?.pill(cur); val new = t.pill(stage.moment); val ran = runs; told = t; if (was != null && !(ran && t.run != null && stage.moment == t.now) && (was.go != new.go || was.line != new.line)) settles = SETTLES; stage.bare = new.bare; if (turned) version++ }
  /** So long, in seconds, do new words stand before their button counts. (Not the running workout: whatever its row says, it opens that workout.) */
  private val SETTLES = 0.5f
  /** wall: the real time. */
  fun step(dt: Float, wall: Double) {
    val t = told ?: return; cur = stage.moment; settles = max(0f, settles - dt); val fit = stage.ripe; lag = if (fit) 0f else lag + dt; may = stage.words.t > 0 && (fit || lag > 0.35f)
    stage.bare = t.pill(cur).bare; date.step(t, dt); say.step(t, dt); unit.step(t, dt); for (d in daysOf) d.step(); dots.step(t, dt); pill.step(t, dt, wall); later.step(t, dt); go.step(t, dt); you.step(); tabs.step(); out.step()
  }
}
