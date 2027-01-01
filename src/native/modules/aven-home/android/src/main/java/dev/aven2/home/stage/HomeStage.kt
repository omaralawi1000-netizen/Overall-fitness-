package dev.aven2.home.stage

import dev.aven2.home.land.*
import dev.aven2.home.ui.Look
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/** Today as Home shows it: the midnight it began with (ms), which moment is now, and the hour, words and number of each of the five. */
class DayPlan(val base: Double, val now: Int, val hours: DoubleArray, val moments: List<Moment>, val lat: Float, val lon: Float, /** the letter behind the hours of a number, in his own language */ val hour: Char = 'h', /** what each of them is about: that stays the same when their order changes */ val keys: List<String> = emptyList())

/**
 * Home's whole movement, without a single view: what the finger does to the day and to the list of widgets, where the light
 * is, where the number stands, how far everything is. The views and the land read it once for every picture.
 * It is the sketch's home.js, part for part.
 */
class HomeStage(private val look: LandLook, private val style: Look, type: Type, private val calm: Boolean = false) {
  val springs = Springs(style, calm); val track = DayTrack(springs); val light = LightClock(springs); val number = NumberStand(look, type, springs, track)
  val words = springs.spring(0f, "words"); val glass = springs.spring(0f, "glass")        // the words and the glass, coming in
  val pull = springs.spring(0f, "pull"); val before = PastStand(look, type, calm)       // the days before, drawn out of the ground
  private val pill = springs.spring(1f, 0.26f)                                         // the pill makes way for them
  private val none = springs.spring(0f, 0.34f)                                          // and there is none while there is nothing to do
  val list = springs.spring(0f, "list"); val lazy = springs.spring(0f, "listNear"); val trail = springs.spring(0f, "listFar"); val jog = springs.spring(0f, 0.44f)   // how far the widgets are up; two that come after it; what a change of the list moved, given back softly
  val day = springs.spring(1f, "light")                                                // light glass with dark words (1), or dark with white (0)
  private val top = springs.spring(0f, 0.44f)
  private val look3 = Array(6) { springs.spring(FIRST[it], 0.6f) }; private var looked = false   // the glass's own three numbers and the breath of sky in it, for this light
  val touch = springs.spring(0f, 0.18f); var touchX = 0f; var touchY = 0f

  var frame = Frame(412f, 892f, 3f); private set
  var plan = DayPlan(0.0, 0, DoubleArray(5), emptyList(), 56.2f, 10.2f); private set
  var place = look.places[0]; private set
  /** How far the list has gone up at each place it rests. */
  var rests = floatArrayOf(0f, 1f); private set
  val last get() = rests.size - 1
  /** What passes under a button or the bar can be blurred there, so it needn't dissolve before it: everything runs to the screen's edges. */
  var through = true
  /** While he changes his widgets they don't go back into the pill. */
  var least = 0
  var moment = 0; private set            // the moment the words are about
  var elev = 20f; private set; var bright = false; private set   // how high the sun is in the picture; is it light enough for dark words
  /** While the light turns, a line of it crosses the bar and the pill: from which side (1 from the right, -1 from the left). What stands on them takes its colour as the line goes by. */
  var side = 1f; private set; private var litBy = 0
  /** Will the words of the moment they are about be dark? And is the light that far yet? */
  var wanted = true; private set
  /** Whose days before are out, or coming (-1: nobody's); and does the sentence speak of them? */
  var ofBefore = -1; private set; var says = false; private set
  /** Said once, ever, in the place of the sentence, when he has looked for a while: that there are days to pull up. */
  var tips = false; private set; var knows = true; /** There is such a sentence now. */ var hints = true; var onTip: () -> Unit = {}; private var tipAt = 0.0; private var there = 0.0; private var lands = false; private val broke = BooleanArray(PastStand.MOST); private var brokeAt = 0.0
  val ripe get() = wanted == (day.t > 0.5f)
  private var time = -1.0; private var started = false; private var opened = false; private var lastHour = Double.NaN; private var rate = 0f; private var stay = false; var stirred = 0.0; private set
  private val sun = Sky.Sun(); private var keptOn = false; private var keptPlace: Place? = null
  private class Ring(val x: Float, val y: Float, val a: Float, val t: Double); private val rings = ArrayDeque<Ring>()

  private fun sunAt(h: Double) = Sky.sun(plan.base + h * LightClock.HOUR, plan.lat.toDouble(), plan.lon.toDouble(), sun).el

  /** Is there anything behind the glass yet? It comes in when there is. */
  var clear = true; set(v) { if (v && !field && started) glass.to(1f, 0.42f); field = v }
  fun set(frame: Frame = this.frame, place: Place = this.place, plan: DayPlan = this.plan, rests: FloatArray = this.rests) {
    val was = this.plan; val at = track.target
    // he stays at what he looks at: at now, or at the same moment, also when something done early has put them in another order
    val to = if (at == was.now) plan.now else was.keys.getOrNull(at)?.takeIf { it.isNotEmpty() }?.let { plan.keys.indexOf(it) }?.takeIf { it >= 0 } ?: at; val here = started && to != at && !track.dragging && track.hop == null && track.pos.still; if (here) stays(at, to)
    this.frame = frame; if (flight == null) this.place = place; this.plan = plan; this.rests = rests; ground(); light.day(plan.base, plan.lat, plan.lon) { Sky.sun(it, plan.lat.toDouble(), plan.lon.toDouble(), sun).el }
    if (!started && plan.moments.isNotEmpty()) { started = true; track.at(plan.now); moment = plan.now; light.lite.at(light.warp(plan.hours[plan.now])); elev = sunAt(light.hour); bright = elev >= place.inkFrom; day.at(if (bright) 1f else 0f); top.at(topAt()); round = if (calm || seen < 0) null else Round.of(plan.base, plan.hours[plan.now], seen)?.also { light.lite.at(light.warp(it.from)); elev = sunAt(light.hour); bright = elev >= place.inkFrom; day.at(if (bright) 1f else 0f); opened = true }
      number.hide.to(0f, if (round?.first == true) 1f else 0.75f); if (round?.first != true) words.to(1f, 0.45f); if (clear) glass.to(1f, 0.42f) }
    else if (to != at && !here && !track.dragging) track.go(to, 0.8f)
    if (here && at == was.now && was.base != plan.base) light.lite.at(light.warp(was.hours[was.now] - (plan.base - was.base) / LightClock.HOUR))   // another day's clock, the same light
    if (!list.still || list.v > last) list.at(clamp(list.v, 0f, last.toFloat())); top.to(topAt())
  }

  /** Where he stood until a moment ago, while its words may still be going, and where that is now: they stand there. */
  var former = -1; private set; var latter = -1; private set
  /** Breakfast has become lunch while he stands at now, or what he stands at is the second thing of the day and not the third: the land and its light stay as they are, the number changes where it stands, the words fade over. */
  private fun stays(at: Int, to: Int) { shutBefore(); number.stays(at, to); track.at(to); moment = to; former = at; latter = to }

  // ---------- the light comes round to now ----------
  /**
   * The light sets out from an earlier hour and runs to now, in so many seconds: from the hour he last looked, or, the first time in a
   * day, from before the day began. Then the big number is up at once and the words follow when the light has come round to them.
   */
  class Round private constructor(val from: Double, val lasts: Float, val first: Boolean) {
    internal var u = 0f
    /** A soft start and a long soft landing. */
    internal val way: Float get() { val x = u * u * (3 - 2 * u); return mix(x, 1 - (1 - u).pow(2.4f), 0.55f + 0.45f * u) }
    companion object {
      /** real: the hour it is now, on the day that begins at base (ms); seen: when he last looked (ms, 0 for never). Null: it was just now. */
      fun of(base: Double, real: Double, seen: Double): Round? { val h = (seen - base) / LightClock.HOUR; val gone = real - h; return if (h < 0) Round(if (real < 11) real - 9 else 5.0, 3.4f, true) else if (gone > 0.4) Round(h, clamp(0.9f + 0.13f * gone.toFloat(), 1f, 2f), false) else null }
    }
  }
  /** When he last looked at Home, in ms; 0: never; below that the light stands at now from the start. */
  var seen = -1.0
  /** The land is lit: before that its light doesn't set out, or it would be on its way behind the still that stands there. */
  var lit = true
  /** The words come, if they are waiting for the light. */
  fun speak() { if (words.t == 0f) words.to(1f, 0.45f) }
  private var round: Round? = null; private var hastens = false; val calmed get() = round == null
  /** The hour the light is at stands where the date does, while it runs. */
  val rounds get() = round.let { it != null && it.u < 0.935f }
  private fun round(dt: Float) {
    val r = round ?: return; if (!lit) return; val l = light.lite; val was = l.v; r.u = min(1f, r.u + dt / r.lasts); l.at(mix(light.warp(r.from), light.warp(plan.hours[plan.now]), r.way)); l.still = false; if (dt > 0) l.vel = (l.v - was) / dt
    if (r.u > 0.5f || (r.u > 0.25f && bright == nowBright())) speak(); if (r.u >= 1f) { l.vel = 0f; round = null }
  }
  /** A finger is never made to wait: the light hurries on at the speed it has. */
  private fun hasten() { if (round == null || !lit) return; round = null; hastens = true; if (words.t == 0f) words.to(1f, 0.40f) }

  // ---------- to the next place ----------
  /** While he is on his way. A finger on the land makes it go twice as fast. */
  var flight: Flight? = null; private set
  private var hurried = false; private var rush = 0f; private var down = false
  /** The place the number and the days before stand in: the next one as soon as there is anything of it. */
  private fun ground() { val p = flight?.let { if (it.x > 0) it.to else it.from } ?: place; number.set(frame, p, plan.moments, plan.hour); before.set(frame, p, plan.moments, plan.hour, ofBefore) }
  /** The land goes, the number stays. there: the next place stands ready to its last picture already. */
  fun fly(to: Place, there: Boolean) { shutBefore(); if (track.target != plan.now) track.go(plan.now); flight = Flight(place, to, calm).also { it.there = there; it.at(0f); number.flight = it }; hurried = false; rush = 0f; down = false }
  fun hurry() { hurried = true }
  private fun trip(dt: Float, now: Double) {
    val f = flight ?: return; val had = f.x > 0; if (hurried) rush = min(1f, rush + dt / 0.25f); f.go(dt, rush); if (f.back && f.q <= 0f) { flight = null; number.flight = null; number.loose.to(0f); return }; if (f.q > f.half) place = f.to; if (f.x > 0 && !had) ground()
    if (f.q > 0.93f && !down) { down = true; feel(10); if (!calm && f.to.dry == 0f) ring(frame.w / 2, frame.y(f.to.hz) + 0.035f * frame.h, 1.5f, now) }   // set down: felt, and on water a ring goes out from under it
    if (f.q >= 1) arrive()
  }
  private fun arrive() { val f = flight ?: return; flight = null; number.flight = null; number.loose.at(0f); if (f.there) place = f.to; ground() }

  // ---------- the list of widgets ----------
  private val t0 get() = frame.pillY
  /** The line under the small number: a list that comes higher takes the words and the number up with it. */
  private fun line() = frame.head + NumberStand.HANG + frame.cap * NumberStand.SMALL + 14
  private fun topAt() = min(rests[last], t0 - line())
  fun upOf(w: Float): Float { val n = clamp(floor(w), 0f, last - 1f).toInt(); return mix(rests[n], rests[n + 1], w - n) }
  private fun wOf(u: Float): Float { var n = 0; while (n < last - 1 && u > rests[n + 1]) n++; return n + (u - rests[n]) / (rests[n + 1] - rests[n]) }
  /** Past an end it goes on at the speed it came with and gives up softly. */
  private fun past(d: Float, speed: Float, most: Float) = if (d <= 0) 0f else most * (1 - exp(-speed * d / most))
  /** Where the first widget's top edge is on the screen. */
  val listTop: Float get() { val w = list.v; return t0 - upOf(clamp(w, 0f, last.toFloat())) + jog.v - past(w - last, 110f, 22f) + past(-w, 60f, 8f) }
  /** How much there is of the words over the number and of the round button: gone by the first rest that takes them up. */
  val heading: Float get() { if (!through) return 1f; val to = topAt() + 1; for (k in 1..last) if (rests[k] > to) return 1 - sm(0.1f, 0.55f, list.v - k + 1); return 1f }
  /** How far the title and the line of words have gone up with the list, past the first rest. */
  val up get() = max(0f, t0 - top.v - listTop)
  private fun carry(): Float {
    var m = 0; for (k in 1..last) if (t0 - rests[k] < frame.y(place.stand.base) + 12) { m = k; break }; if (m == 0) return 0f
    return clamp((upOf(list.v) - rests[m - 1]) / max(1f, min(rests[m], t0 - line()) - rests[m - 1]), -1f, 1.2f)
  }

  /** The list has got another shape: it stays where it is on the screen and glides to the nearest place where it rests, of those that show the widget he just changed whole (there). The number stays in the state it is in. */
  fun relist(to: FloatArray, there: BooleanArray? = null) {
    val at = listTop; val n = Math.round(clamp(list.t, 0f, last.toFloat())); val glides = !list.still; rests = to; val u = t0 - at; var m = 0; if (n > 0) { var best = Float.NaN; for (i in 1..last) { val d = abs(rests[i] - u) + if (there != null && !there.getOrElse(i) { false }) 1e5f else 0f; if (best.isNaN() || d < best) { best = d; m = i } } }
    if (glides) { list.v = clamp(wOf(u), 0f, last.toFloat()); list.t = m.toFloat() } else list.at(m.toFloat()); lazy.at(list.v); trail.at(list.v); jog.at(0f); val off = at - listTop; if (abs(off) > 0.05f) { jog.v = off; jog.to(0f, 0.44f) }; top.aim(topAt(), 0.44f)
  }

  // ---------- the finger ----------
  private var how = 0; private var px = 0f; private var py = 0f; private var u0 = 0f; private var p0 = 0f; private var w0 = 0f; private var goal = -1f; private var rx = 0f; private var ry = 0f; private var rt = 0.0; private var onNumber = false
  private val trace = Trace()
  /** Something for the hand to feel: how long, in milliseconds. */
  var feel: (Int) -> Unit = {}
  fun hitsNumber(x: Float, y: Float): Boolean { val i = track.near; val k = number.size; val left = number.x(i); return y > number.foot - frame.cap * k - 8 && y < number.foot + 6 && x > left - 14 && x < left + number.width(i) * k + 13 }
  fun down(x: Float, y: Float, t: Double, onGlass: Boolean) {
    stirred = t; how = 0; px = x; py = y; hasten(); trace.start(x, y, t); goal = if (!list.still) list.t else -1f; w0 = list.v; if (!list.still) list.hold(list.v)   // caught on the way
    touchX = x; touchY = y; if (onGlass) touch.to(1f, 0.10f)
    if (list.v < 0.5f && !onGlass) { ring(x, y, 1f, t); rx = x; ry = y; rt = t; onNumber = hitsNumber(x, y); if (onNumber) number.press.to(1f, 0.12f); if (ofBefore >= 0 && !pull.still) pull.hold(pull.v); if (track.pos.vel != 0f && abs(track.pos.v - track.pos.t) > 0.03f) { shutBefore(); track.take(x); how = DAY } }
  }
  fun move(x: Float, y: Float, t: Double) {
    stirred = t; trace.add(x, y, t); val dx = x - px; val dy = y - py; touchX = x; touchY = y
    if (rt != 0.0 && list.v < 0.5f && hypot(x - rx, (y - ry) * 1.6f) > 44 && t - rt > 85) { ring(x, y, 0.55f, t); rx = x; ry = y; rt = t }   // a finger drawn through the water leaves a wake
    if (how == 0 && hypot(dx, dy) >= 7) {
      val at = 7 / hypot(dx, dy); val sx = px + dx * at; val sy = py + dy * at   // it follows from where he set off: a quick flick on a slow phone is only a move or two
      calmDown(); if (abs(dy) >= abs(dx) * 0.8f || list.v > 0.5f) { if (list.v < 0.03f && track.hop == null && (pull.v > 0.01f || (dy > 0 && before.has(track.near)))) { how = PULL; p0 = pull.v; py = sy; if (ofBefore < 0) { ofBefore = track.near; before.stand(ofBefore); before.ready = true; learnt() }; return }; how = LIST; u0 = upOf(clamp(list.v, 0f, last.toFloat())); py = sy } else { how = DAY; shutBefore(); track.take(sx) }
    }
    if (how == DAY) { if (track.drag(x)) feel(5) }
    else if (how == PULL) { var v = max(0f, p0 + (y - py) / PULLS); if (v > 1) v = 1 + 0.10f * (1 - exp(1 - v)); if (v >= 0.995f && pull.v < 0.995f) feel(12); pull.hold(v) }
    else if (how == LIST) { var w = wOf(u0 - (y - py)); if (w > last) w = last + (w - last) * 0.7f; if (w < least) w = least + (w - least) * 0.35f; list.hold(w) }
  }
  private fun calmDown() { number.press.to(0f, 0.32f); touch.to(0f, 0.34f); onNumber = false }
  /** True when it was a tap. */
  fun lift(x: Float, y: Float, t: Double, ok: Boolean = true): Boolean {
    stirred = t; calmDown(); rt = 0.0; val h = how; how = 0
    if (h == DAY) { track.drop(trace.vx(t)); return false }
    if (h == PULL) { val v = trace.vy(t) / PULLS; if (pull.v + v * 0.14f > 0.62f) { lands = pull.v < 0.995f; pull.to(1f, 0.50f, clamp(v, 0f, 6f)) } else shutBefore(0.34f, clamp(v, -6f, 0f)); return false }
    if (h == LIST) {
      val v = trace.vy(t); val w = list.v; val from = if (goal >= 0) goal else Math.round(clamp(w0, 0f, last.toFloat())).toFloat(); val n = clamp(floor(clamp(if (v > 0) w - 1e-3f else w, 0f, last.toFloat())), 0f, last - 1f).toInt(); val room = rests[n + 1] - rests[n]; val far = w + (-v * 0.10f) / room
      val to = clamp(if (v < -320) floor(w + 1e-3f) + 1 else if (v > 320) kotlin.math.ceil(w - 1e-3f) - 1 else if (far > from) from + floor(far - from + 0.72f) else from - floor(from - far + 0.72f), least.toFloat(), last.toFloat())
      list.to(to, if (to > w) 0.46f else 0.42f, -v / room); return false
    }
    if (goal >= 0) list.to(goal, 0.44f); if (ofBefore >= 0) { shutBefore(0.42f); return false }; return ok
  }
  /** The finger has become something else's: whatever it had stopped goes on. */
  fun leave() { calmDown(); shutBefore(); rt = 0.0; how = 0; if (goal >= 0) { list.to(goal, 0.44f); goal = -1f } }
  fun go(i: Int) { shutBefore(); track.go(i, 0.6f) }
  /** The days before sink into the ground again. */
  fun shutBefore(r: Float = 0.34f, vel: Float = pull.vel) { if (ofBefore < 0) return; ofBefore = -1; says = false; lands = false; pull.to(0f, r, vel) }
  private fun learnt() { tips = false; if (!knows) { knows = true; onTip() } }
  fun rest(w: Int) { if (w > 0) shutBefore(); list.to(clamp(w.toFloat(), least.toFloat(), last.toFloat()), if (w > list.v) 0.46f else 0.42f) }
  private fun ring(x: Float, y: Float, a: Float, t: Double) { if (rings.size >= 6) rings.removeFirst(); rings.addLast(Ring(x, y, if (calm) a * 0.35f else a, t)) }

  /** He has been somewhere else: it opens at now and at rest, at once. */
  fun fresh() {
    if (!started) return; arrive(); round = null; number.loose.at(0f); how = 0; goal = -1f; rt = 0.0; onNumber = false; least = 0; stay = false; stirred = 0.0; wentFrom = -1; rings.clear(); ofBefore = -1; says = false; tips = false; there = 0.0; for (s in arrayOf(list, lazy, trail, jog, touch, pull, number.press, number.hide)) s.at(0f); for (s in arrayOf(words, pill)) s.at(1f); if (clear) glass.at(1f)
    track.dragging = false; track.at(plan.now); moment = plan.now; light.lite.at(light.warp(plan.hours[plan.now])); opened = false; looked = false; top.at(topAt())
  }

  // ---------- one picture ----------
  private fun light(h: Double): Boolean = sunAt(h) >= place.inkFrom
  // when the evening comes while Home is open, words and glass turn together, and never under a finger or while something moves
  private fun nowBright(): Boolean { if (keptPlace !== place || (how == 0 && list.still && track.pos.still)) { keptPlace = place; keptOn = light(plan.hours[plan.now]) }; return keptOn }
  /**
   * In a dark room no way through the day flashes: when it is dark outside and the light runs by itself from one hour to another (wrestling at half past six,
   * saved before breakfast), the sun comes no higher on its way than where it sets out or where it is going, or than a dim dusk, in which one night's stars can give way to another's (OnePlus, 31 Dec).
   */
  var sunTop = 90f; private set
  private fun dusk(dt: Float) { val runs = !track.dragging && round == null && !light.lite.still && !nowBright(); sunTop = if (runs) max(max(elev, sunAt(plan.hours[track.target])), DUSK) else min(90f, sunTop + 60 * dt) }
  private fun brightAt(i: Int) = if (i == plan.now) nowBright() else light(plan.hours[i])

  /** now: ms on the screen's clock; wall: the real time. */
  fun tick(now: Double, wall: Double) {
    if (!started) return; val dt = if (time < 0) 0f else clamp(((now - time) / 1000).toFloat(), 0f, 0.05f); time = now; plan.hours[plan.now] = (wall - plan.base) / LightClock.HOUR
    if (former >= 0 && (track.dragging || !track.pos.still)) former = -1; if (!track.dragging && !stay && track.target != plan.now && now - stirred > (if (list.t > 0.5f) READS else WAITS)) { wentFrom = track.target; wentAt = now; track.go(plan.now, 0.8f) }
    lazy.aim(list.v); trail.aim(list.v); springs.step(dt); track.settle(); trip(dt, now); before(now)
    light.bias(Triple(place.prefix, plan.now, plan.base), plan.hours) { light(it) }
    val g = light.at(track.pos.v, track, plan.hours); val l = light.lite
    if (round != null) round(dt) else if (l.still && abs(g - l.v) < 0.01f) l.at(g) else { l.t = g; l.still = false; l.resp = if (track.dragging) 0.16f else if (track.hop != null || hastens) 0.5f else 0.42f; l.cap = if (track.dragging || hastens) 10f else if (track.hop != null) 8f else 6f; l.step(dt) }; if (l.still) hastens = false
    val h = light.hour; rate = if (dt > 0 && !lastHour.isNaN()) ((h - lastHour) / dt).toFloat() else 0f; lastHour = h; dusk(dt); elev = min(sunAt(h), sunTop); val th = place.inkFrom
    if (track.dragging) { if (abs(track.pos.v - track.slot(moment)) > 0.54f) moment = track.near } else moment = track.target   // under the finger the words belong to the nearest moment; let go, and they belong to the one it is on its way to
    if (l.still || !opened) bright = if (moment == plan.now) nowBright() else elev >= th else if (if (bright) elev < th - 0.25f else elev > th + 0.25f) bright = !bright
    val want = brightAt(moment); if (!opened) { day.at(if (want) 1f else 0f); opened = true } else if (want != (day.t > 0.5f) && (if (want) elev > th - 1 else elev < th + 1)) turn(want, if (track.target == plan.now && track.hop == null && track.pos.still) 1.1f else 0.34f)   // slower when it is the evening itself that comes
    wanted = if (round != null) bright else want; if (day.still) litBy = moment
    glassFor(); guardStep(dt); number.unseen = shown < 1f; number.step(elev, up, carry()); while (rings.isNotEmpty() && now - rings.first().t > 4200) rings.removeFirst()
  }
  private fun before(now: Double) {
    val p = pull.v; val out = ofBefore >= 0; before.step(p); if (out) says = p > (if (says) 0.18f else 0.30f); if (lands && p > 0.85f) { lands = false; feel(12) }; if (out && how != PULL && now - stirred > WAITS) shutBefore(0.5f)
    pill.aim(if (if (how == PULL) p > 0.04f else pull.t > 0.5f || p > 0.16f) 0f else 1f, if (p > 0.2f && pull.t > 0f) 0.10f else 0.28f)
    for (k in broke.indices) { val s = before.spots[k]; if (s.up > 0.02f) { if (!broke[k] && now - brokeAt > 60) { broke[k] = true; brokeAt = now; if (place.dry == 0f && !calm) ring(s.x, s.y, RINGS[k], now) } } else if (s.up <= 0.001f) broke[k] = false }   // where one breaks the water it sends a ring
    if (there == 0.0 && words.v > 0.99f) { there = now; tipAt = 0.0 }; if (there > 0 && !before.ready && now - there > 700 && !moving) before.ready = true
    if (tips) { if (now > tipAt + 7000 || list.v > 0.01f || out) tips = false } else if (!knows && hints && there > 0 && !out && how == 0 && list.v < 0.01f && track.target == plan.now && before.has(plan.now) && now - max(there, stirred) > 6000) { tipAt = now; learnt(); tips = true }
  }
  /** The moment the words are about has nothing to do now: no pill, until the widgets are pulled up. */
  var bare = false; set(v) { if (v == field) return; field = v; none.aim(if (v) 1f else 0f); if (words.v < 0.02f || glass.v < 0.02f) none.at(none.t) }
  /** How far the dots have come down to the bar where no pill stands. */
  val sunk get() = none.v
  /** How much of the pill there is. */
  val pillOn get() = mix(pill.v * (1 - none.v), 1f, sm(0f, 0.1f, list.v))
  private fun turn(want: Boolean, r: Float) { if (day.still) side = (if (want) 1 else -1) * (track.hop?.dir?.toFloat() ?: if (moment < litBy) -1f else 1f); day.to(if (want) 1f else 0f, r) }
  /** Where that line is, in points; NaN while it stands. */
  val line get() = if (day.still || list.v > 0.3f) Float.NaN else if (side > 0) mix(frame.w + BAND, -BAND, day.v) else mix(-BAND, frame.w + BAND, day.v)
  /** 1: on light glass here, 0: on dark. */
  fun dayAt(x: Float): Float { val l = line; return if (l.isNaN()) sm(0.3f, 0.7f, day.v) else if ((x - l) * side > 0) 1f else 0f }
  /** The one glass (aven2/one-glass, version 3): how much the dark one lets through; the darkest behind the light one and how much of the place's light and dark it keeps; the breath of sky in the dark one. When it is really dark the sky gives it less of its blue and it lets more of the place through (his yes, 31 Dec, docs/DESIGN.md); at sunset and by day nothing of that. */
  private fun glassFor() {
    val r = place.light[if (light.hour % 24 < 12.2) 0 else 1]; val e = look.sunSteps; var i = 0; while (i < 7 && elev > e[i + 1]) i++; val q = clamp((elev - e[i]) / (e[i + 1] - e[i])); fun m(k: Int) = mix(r[i][k], r[i + 1][k], q)
    val hi = m(1); val lo = m(2); val l = 0.2126f * m(3) + 0.7152f * m(4) + 0.0722f * m(5); val k = min(2f, 0.9f / max(0.001f, max(m(3), max(m(4), m(5))) / l - 1))
    val n = sm(-4f, -9f, elev); val through = mix(1f, style.glass("nightThrough"), n); val blue = k * mix(1f, style.glass("nightBlue"), n)
    for (j in 0..5) { val v = when (j) { 0 -> through * min(style.glass("throughMost"), style.glass("through") / hi); 1 -> lo; 2 -> min(1f, style.glass("even") / max(hi - lo, 0.05f)); else -> style.glass("sky") * max(0f, 1 + (m(j) / l - 1) * blue) }; val s = look3[j]; if (!looked) s.at(v) else if (abs(s.t - v) > 2e-3f) s.to(v) }; looked = true   // in steps too small to see, so it can come to rest
  }
  /** What the glass is made of now: through, darkest, keep, sky r g b. */
  fun glassLook(out: FloatArray) { for (i in 0..5) out[i] = look3[i].v }

  /** It went back to now by itself: from which moment, and when. */
  private var wentFrom = -1; private var wentAt = 0.0
  /** A finger comes down on the pill just as it goes back: he meant what stood there, so it turns round. True when it did. */
  fun turnsRound(now: Double): Boolean { val i = wentFrom; if (i < 0 || track.target != plan.now || now - wentAt > CATCH) return false; wentFrom = -1; stirred = now; track.go(i, 0.4f); return true }
  /** Something is open over the day he looks at (a page, a pop-up, his changing the widgets): it doesn't go back to now meanwhile. */
  fun stays(on: Boolean, now: Double) { if (stay && !on) stirred = now; stay = on }
  /** A finger that hasn't moved yet: it may still be a tap. */
  val pressing get() = how == 0
  /** How much there is of the big number, and of the words beside it: less while its own digits are on their way to a page. */
  var shown = 1f; var said = 1f
  /** How much there still is of its reflection and its light on the land: they go as its digits fly off, and are back before those land. Never less than shown. */
  var echo = 1f
  val moving get() = how != 0 || flight != null || !springs.still || !light.lite.still || number.moving
  /** Rings on the water still run out, or the finger lies on the screen. */
  val alive get() = moving || rings.isNotEmpty() || touch.v > 0f
  /** Only what lies over the place moves, the place and its number stand: it may be drawn every other time. */
  val overOnly get() = flight == null && (how == LIST || !list.still || !lazy.still || !trail.still || (moving && how != DAY && track.pos.still && track.hop == null && light.lite.still && pull.still && !number.moving && rings.isEmpty()))

  // the top of the picture held just far enough that the words read: under dark ones its shadows are lifted, under white ones its highlights are held and it darkens a little
  private val guard = floatArrayOf(0f, 0f, 0f, 0.27f)
  private fun guardStep(dt: Float) { val g = strength() * sm(0f, 0.6f, words.v); val k = 1 - exp(-dt / 0.16f)
    for (j in 0..2) { val to = g * (if (bright) DARK_INK else LIGHT_INK)[j]; guard[j] = if (abs(to - guard[j]) < 0.002f) to else guard[j] + (to - guard[j]) * k } }
  private fun strength() = if (bright) max(steps(look.inkDark, place.inkDark, elev), if (place.inkFrom < 0) LOW_DARK * sm(3f, 0f, elev) else 0f) else if (elev < -5.5f) place.inkLight[0] * sm(-7.5f, -5.5f, elev) else steps(look.inkLight, place.inkLight, elev) * mix(1f, LOW_LIGHT, sm(-6.5f, 1f, elev))
  private fun steps(xs: FloatArray, ys: FloatArray, x: Float): Float { var i = 0; while (i < xs.size - 2 && x > xs[i + 1]) i++; return mix(ys[i], ys[i + 1], clamp((x - xs[i]) / (xs[i + 1] - xs[i]))) }

  /** Everything the land needs for this picture. s: the surface's pixels for each point. */
  fun tell(o: LandInput, s: Float, now: Double) {
    val seen = number.under(up, through); number.tell(o, s, seen, shown, pull.v); before.tell(o, s, elev)
    o.place = (flight?.from ?: place).index; o.flyTo = flight?.to?.index ?: -1; o.flyQ = flight?.q ?: 0f; o.flyMore = flight?.more ?: 0f; o.calm = calm; o.sceneMs = plan.base + light.hour * LightClock.HOUR; o.sunTop = sunTop; o.lat = plan.lat; o.lon = plan.lon; o.cloudSpeed = if (calm) 1f else 1 + 46 * clamp(rate / 5, -1f, 1f)
    o.echo = echo; o.moving = moving; o.glassOnly = overOnly; o.stirred = stirred.toLong(); o.awake = mix(24f, 8f, clamp(list.v)); val r = o.rings; r.fill(0f)
    rings.forEachIndexed { i, q -> val g = max(0.0, (now - q.t) / 1000).toFloat(); r[i * 4] = q.x * s; r[i * 4 + 1] = (frame.h - q.y) * s; r[i * 4 + 2] = g; r[i * 4 + 3] = q.a * sm(0f, 0.10f, g) * exp(-0.95f * g) * (1 - sm(3f, 4.2f, g)) }
    guard.copyInto(o.guard)
  }

  companion object { const val BAND = 44f; private const val DUSK = -7f; /** Untouched for so long, in ms, it goes back to now; longer while he reads what is on his widgets. And so long can that still be caught. */ private const val WAITS = 20000; private const val READS = 120000; private const val CATCH = 900; private const val DAY = 1; private const val LIST = 2; private const val PULL = 3; /** So far a finger pulls them all the way out. */ private const val PULLS = 104f; private val RINGS = floatArrayOf(1.1f, 0.8f, 0.6f); private val FIRST = floatArrayOf(0.5f, 0.2f, 0.4f, 0.05f, 0.05f, 0.05f)
    // with the sun low the sky is neither dark nor light, so the words need more of it than at noon or at night
    private const val LOW_DARK = 1.55f; private const val LOW_LIGHT = 1.4f
    private val DARK_INK = floatArrayOf(0.6f, 0f, 0f); private val LIGHT_INK = floatArrayOf(0f, 0.55f, 0.16f) }
}
