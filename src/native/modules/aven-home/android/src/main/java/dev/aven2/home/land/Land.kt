package dev.aven2.home.land

import java.util.Calendar
import java.util.TimeZone
import java.util.concurrent.Executor
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.round
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.tan
import kotlin.math.tanh

/**
 * Home's land: the place he is at, with its sky, weather and light at this hour, the big number standing in it, and (when asked)
 * the glass on top. Everything it looks like comes from the sketch (assets/land); this class only works out, for each picture,
 * what the shaders have to be told. It is the sketch's places.js, part for part, so a change there can be followed here.
 *
 * All of it runs on the drawing thread. A picture is made in two passes: the place itself with two pixels a point into a picture
 * the water can mirror next time, then the finishing pass at the screen's own pixels.
 */
class Land(private val gl: Gl, val look: LandLook, src: PicSource, private val type: Type, private val store: Program.Store?, worker: Executor, private val zone: TimeZone = TimeZone.getDefault()) {
  /** Test pictures: an hour, a sun or a weather that is asked for instead of the real one, and a clock that stands. */
  class Still(var place: Int, val sunEl: Float, val sunAz: Float = 180f, val moonEl: Float? = null, val moonAz: Float = 180f, val moonInc: Float = 0f, val lst: Float = 0f, val time: Float = 60f, val weather: String = "Clear", val aurora: Float? = null, val hour: Float? = null, val season: Int? = null)

  private class Buf(val t: Int, val fb: Int)
  private class Scene(val place: Place, val w: Int, val h: Int, val b: Array<Buf>, val pos: Int, val half: Boolean, val soft: Array<Buf>, /** The same for the picture with the whole number (pair). */ val softer: Array<Buf>) { var i = 0; var n = 0 }
  private class NightView(val key: Long, val v: Float)

  private val parallel = "GL_KHR_parallel_shader_compile" in gl.getString(Gl.EXTENSIONS)
  private var half = "GL_EXT_color_buffer_half_float" in gl.getString(Gl.EXTENSIONS) || "GL_EXT_color_buffer_float" in gl.getString(Gl.EXTENSIONS)
  internal val u = Uniforms(); private val load = PictureLoader(gl, src, worker); private val number = NumberLayer(gl, type, load)
  private val finish = Program(gl, "post", look.vs, look.source(listOf("POST")), store)
  private val programs = HashMap<String, Program>()
  private val here = arrayOfNulls<PlaceTex>(look.places.size); private val coming = BooleanArray(look.places.size)
  private val skies = HashMap<String, Tex>(); private var orbit = 0; private var overcast: Tex? = null; private var milky: Tex? = null; private var aurora: Tex? = null; private var stars: Tex? = null
  private val bs = FloatArray(120); private val bsc = FloatArray(32); private var noPast = 0
  private val scenes = ArrayList<Scene>(2); private var night: NightView? = null
  private var w = 1; private var h = 1; private var wide = 412f; private var density = 1f
  val weather = Weather(); var goal: Weather = look.weather.getValue("Clear")
  var still: Still? = null
  private val sun = Sky.Sun(); private val moon = Sky.Moon()
  private var clock = 0f; private var lastNow = 0.0; private var pace = 1f; private var windX = 0f; private var windY = 0f; private var driftFrom = -1f
  private var flashAt = -99f; private var nextBolt = 0f; private var places: SkyPlace? = null; private var sceneTurn = false
  private val tilt = FloatArray(6); var tiltX = Float.NaN; var tiltY = 0f   // how the phone is held, degrees
  private val v3 = FloatArray(3); private var lat = 56.2f; private var tonight = Sky.Night(0, 0.0)

  /** The last picture showed the place once more as it was, so it cost little; hid: all of it lay under glass, and only what shines through that glass was made. */
  var again = false; private set
  var hid = false; private set
  /** The earlier numbers' pictures are still being made, one with each picture of the land. */
  var waits = false; private set
  /** Pictures are still on their way (the Milky Way, the stars, the clouds): it must not go to sleep before they are in, or they are missing until he touches it. */
  val brings get() = load.brings
  private var laid = 0; private var seen = 0.0
  /** He sees it from now on: it lives for a while, as after a touch. */
  fun seen(now: Double) { seen = now }
  /** A movement of the glass has only just begun, and the land was at rest: the place stays as it was a moment longer, so the start of the movement has the chip to itself, and then wakes softly. */
  var holds = false
  /** The first whole picture has been drawn. */
  var drew = false; private set
  /** The place in the last picture: the one before, for as long as the new one's pictures are on their way. */
  var shown = -1; private set

  init {
    Sky.stars(look.stars)
    look.stars.forEachIndexed { i, s -> val a = s[0] * PI / 180; val d = s[1] * PI / 180; bs[i * 4] = (cos(d) * cos(a)).toFloat(); bs[i * 4 + 1] = (cos(d) * sin(a)).toFloat(); bs[i * 4 + 2] = sin(d).toFloat(); bs[i * 4 + 3] = s[2]; bsc[i] = s[3] }
    orbit = gl.genTexture(); gl.activeTexture(15); gl.bindTexture(Gl.TEX2D, orbit); gl.texStorage2D(Gl.TEX2D, 1, Gl.RGBA8, 1, 1)
    gl.texSubImage2D(Gl.TEX2D, 0, 0, 1, 1, Gl.RGBA, Gl.UNSIGNED_BYTE, java.nio.ByteBuffer.allocateDirect(4).apply { put(byteArrayOf(8, 12, 32, -1)); position(0) }); load.params(Gl.TEX2D, Gl.NEAREST, Gl.NEAREST, Gl.CLAMP, Gl.CLAMP)
    noPast = gl.genTexture(); gl.bindTexture(Gl.TEX_ARRAY, noPast); gl.texStorage3D(Gl.TEX_ARRAY, 1, Gl.R8, 4, 4, 1); load.params(Gl.TEX_ARRAY, Gl.NEAREST, Gl.NEAREST, Gl.CLAMP, Gl.CLAMP)
    gl.pixelStorei(Gl.UNPACK_ALIGNMENT, 4)
    u.i("uZero", 0); u.f("uOAspect", 1f); u.f("uOHz", 0.45f); u.f("uFly", 0f); u.f("uNight", 0f); u.f("uWho", 0f); u.fv("uBS", 4, bs); u.fv("uBSC", 4, bsc)
    Flight.none(u); u.i("uBk", BANKS)
    u.f("uFree", 0f, 0f, 0f, 0f); u.f("uInkE", -1e5f, 1f); u.f("uAirN", 0f); u.f("uNumS", 1f); u.f("uNear", 0f, 0f); u.f("uPuff", 0f); u.f("uHk", 1f, 1f, 1f, 1f); u.f("uHq", 1f, 1f, 1f, 1f)
    u.fv("uTk2", 4, FloatArray(8)); u.fv("uTrk", 4, look.wood.flatMap { it.toList() }.toFloatArray())
    load.load("sky_overcast.jpg", PictureLoader.Kind.SKY) { overcast = it }; load.load("sky_mw_eq.jpg", PictureLoader.Kind.LINEAR) { milky = it }
    load.load("sky_stars.png", PictureLoader.Kind.NEAREST) { stars = it }; load.load("sky_aurora.jpg", PictureLoader.Kind.SKY) { aurora = it }
  }

  /** px: the surface; points: its width as the screen counts it. */
  fun size(pxW: Int, pxH: Int, points: Float, d: Float) { w = pxW; h = pxH; wide = points; density = d; places = SkyPlace(points, pxH / (pxW / points)) }

  private fun program(p: Place, code: Boolean): Program { val f = p.features(true, code); val key = f.joinToString(" "); return programs.getOrPut(key) { Program(gl, key, look.vs, look.source(f), store) } }
  /** This place first: its pictures are read while the app is still finding his day. */
  fun early(i: Int) { if (!drew) want(i) }
  private fun want(i: Int) {
    if (here[i] != null || coming[i]) return; coming[i] = true
    load.place(look.places[i], { name, put -> skies[name]?.let(put) ?: load.load("sky_$name.jpg", PictureLoader.Kind.SKY, null, { put(null) }) { skies[name] = it; put(it) } }, { coming[i] = false; lost = i }) { here[i] = it; coming[i] = false; it.mask.ridge?.let { r -> onRidge(i, r) }; if (drew && flight == null && i != home && !(all && i == next)) tidy() }   // (nobody waits for it any more)
  }
  /** Where a place's land begins against the sky, as soon as its pictures are there (PictureLoader.RIDGE columns, from the top, 0 to 1). */
  var onRidge: (Int, FloatArray) -> Unit = { _, _ -> }
  /** The place comes a little nearer and goes back, all the time (breathe in land.frag): how large it is drawn now. */
  @Volatile var breath = 1f; private set

  // ---------- the trip to the next place ----------
  private var home = -1; private var next = -1; private var all = false; private var nextReady = false; private var lost = -1; private var banks = 0; private var banksAsked = false; private var flight: Flight? = null; private var flew = false; private val sunA = FloatArray(2); private val sunB = FloatArray(2)
  /**
   * Ahead of time, one small step at a time (room: how many bytes it may carry): the way to the place he goes to next, which is the clouds
   * and the program that draws it; and when all of it is wanted its pictures too, and the place drawn once, unseen, so that on the way
   * nothing has to be made any more. 0: not yet; 1: he can set out, the place itself follows; 2: it stands ready to its last picture;
   * -1: it can't be had. What was made for another place is let go.
   */
  fun prepare(i: Int, all: Boolean, room: Int): Int {
    if (i != next || all != this.all) { next = i; this.all = all; nextReady = false; lost = -1; if (drew && flight == null) tidy() }; if (!drew) return 0; if (nextReady) return 2
    if (all) want(i); clouds(); load.step(room); if (lost >= 0) return -1; if (banks == 0 || !program(look.places[i], here[i]?.codeClouds == true).ready(parallel)) return 0; val t = here[i]; if (!all || t == null) return 1
    if (flight != null) Flight.none(u); val s = scene(t.place); place(t); smaller(s); u.i("uNumL", 6); val past = pastUnit(t.place); u.i("uPstT", past); gl.activeTexture(past); gl.bindTexture(Gl.TEX_ARRAY, noPast); inside(t, program(t.place, t.codeClouds), s); nextReady = true; return 2
  }
  /** The clouds: four long strips, cut out of the places' own skies. */
  private fun clouds() {
    if (banksAsked) return; banksAsked = true
    load.strips("banks.jpg", 384, { lost = look.places.size; banksAsked = false }) { banks = it }
  }
  /** Where the sun stands on the screen in this place, or at night the moon, and how much it lights. */
  private fun lamp(p: Place, aspect: Float, out: FloatArray) {
    val sp = places!!; val el = sun.el; val day = sm(-9f, -5f, el); val x: Float
    if (day > 0.5f) { x = sp.sunX(0.5f + p.lit * max(0.2f, abs(sun.az - 180)) / 110, el, p); out[1] = 2 * day - 1 } else { x = sp.moonX(0.5f + p.lit * abs(moon.az - 180) / 110, sp.moonY(p.hz - (p.hz - 0.335f) * tanh(max(moon.el, -3f) / 14), p), p); out[1] = (1 - 2 * day) * sm(-1.5f, 5f, moon.el) * moon.frac }
    out[0] = 0.5f + (x + p.panX - 0.5f) * p.zoom * max(1f, aspect * h / w)
  }
  /** The pictures of every place are let go but the one that is seen, the one he is at and, when it is wanted, the next. */
  private fun tidy() {
    val keep = setOf(shown, home, if (all) next else -1)
    for (i in here.indices) { val t = here[i] ?: continue; if (i in keep) continue; for (x in listOfNotNull(t.dawn, t.day, t.dusk, t.depth, t.mask, t.axis, t.grad, t.night, t.nplate)) gl.deleteTexture(x.id); here[i] = null }
    scenes.filter { it.place.index !in keep }.forEach(::free); val used = keep.mapNotNull { look.places.getOrNull(it)?.sky }
    skies.entries.removeAll { (n, t) -> (n !in used).also { gone -> if (gone) gl.deleteTexture(t.id) } }
  }

  private fun free(s: Scene) { for (b in s.b + s.soft + s.softer) { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.fb) }; if (s.pos != 0) gl.deleteTexture(s.pos); scenes.remove(s) }
  private fun scene(p: Place): Scene {
    val k = min(1f, (if (density > 3.2f) 2.25f else 2f) / max(0.1f, w / wide)); val sw = max(1, (w * k).roundToInt()); val sh = max(1, (h * k).roundToInt())
    scenes.find { it.place === p && it.w == sw && it.h == sh }?.let { return it }
    scenes.filter { it.place === p }.forEach(::free); if (scenes.size >= 2) free(scenes[0])
    gl.activeTexture(14); val pos = if (half) gl.genTexture().also { gl.bindTexture(Gl.TEX2D, it); gl.texStorage2D(Gl.TEX2D, 1, Gl.RG16F, sw, sh); load.params(Gl.TEX2D, Gl.LINEAR, Gl.LINEAR, Gl.CLAMP, Gl.CLAMP) } else 0
    var fine = true
    val b = Array(3) { val t = gl.genTexture(); gl.bindTexture(Gl.TEX2D, t); gl.texStorage2D(Gl.TEX2D, PictureLoader.levels(sw, sh), if (half) Gl.RGBA16F else Gl.RGBA8, sw, sh); load.params(Gl.TEX2D, Gl.LINEAR_MIPMAP_LINEAR, Gl.LINEAR, Gl.CLAMP, Gl.CLAMP)
      val f = gl.genFramebuffer(); gl.bindFramebuffer(Gl.FRAMEBUFFER, f); gl.framebufferTexture2D(Gl.COLOR0, t); if (pos != 0) { gl.framebufferTexture2D(Gl.COLOR0 + 1, pos); gl.drawBuffers(2) }
      if (it == 0) fine = gl.checkFramebuffer() == Gl.COMPLETE; Buf(t, f) }
    fun soft() = Array(SOFTS) { val t = gl.genTexture(); gl.bindTexture(Gl.TEX2D, t); gl.texStorage2D(Gl.TEX2D, 1, if (half) Gl.RGBA16F else Gl.RGBA8, small(sw, it), small(sh, it)); load.params(Gl.TEX2D, Gl.LINEAR, Gl.LINEAR, Gl.CLAMP, Gl.CLAMP)
      val f = gl.genFramebuffer(); gl.bindFramebuffer(Gl.FRAMEBUFFER, f); gl.framebufferTexture2D(Gl.COLOR0, t); Buf(t, f) }
    gl.bindFramebuffer(Gl.FRAMEBUFFER, 0); val s = Scene(p, sw, sh, b, pos, half, soft(), soft()); gl.bindFramebuffer(Gl.FRAMEBUFFER, 0); scenes.add(s)
    if (!fine && half) { free(s); half = false; return scene(p) }   // a chip that can't draw into the finer kind gets the plain one
    return s
  }
  private fun bind(unit: Int, name: String, t: Int) { gl.activeTexture(unit); gl.bindTexture(Gl.TEX2D, t); u.i(name, unit) }
  private fun lerpSteps(x: Float, xs: FloatArray, ys: FloatArray): Float { for (i in 0 until xs.size - 1) if (x >= xs[i] && x <= xs[i + 1]) return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i]); return 1f }

  /** One picture into the surface that is current. now: milliseconds. False: the place isn't there yet, nothing was drawn. */
  fun frame(now: Double, input: LandInput, target: Int = 0): Boolean {
    load.step(if (!drew || still != null) 1_000_000_000 else if (input.moving) 0 else 1_100_000)
    val at = still?.place ?: input.place; home = at; want(at); val from = here[at] ?: here.firstNotNullOfOrNull { it } ?: return false
    val off = if (banks != 0) look.places.getOrNull(input.flyTo) else null; val to = off?.let { here[it.index] }
    if (off == null) flight = null else { if (flight?.let { it.from === from.place && it.to === off } != true) flight = Flight(from.place, off, input.calm); flight!!.let { it.at(if (to == null) min(input.flyQ, it.stays) else input.flyQ, input.flyMore) } }
    val f = flight; val old = if (f != null && f.x > 0) scenes.find { it.place === from.place && it.n > 0 } else null; val t = if (old != null) to!! else from   // from here on the next place is drawn, and the old one is its last picture
    val pr = program(t.place, t.codeClouds); if (!finish.ready(parallel) || !pr.ready(parallel)) return false
    val dt = clamp(((now - lastNow) / 1000).toFloat(), 0f, 0.1f); lastNow = now; input.tell(u)
    live(dt, now, input); light(dt, input); place(t)
    if (f != null) { flew = true; lamp(from.place, from.aspect, sunA); lamp(f.to, to?.aspect ?: LAND_ASPECT, sunB); if (f.tell(u, look, w, h, input.mir[0] / h, sun.el, sunA, sunB)) { gl.activeTexture(BANKS); gl.bindTexture(Gl.TEX_ARRAY, banks) } } else if (flew) { flew = false; Flight.none(u); rest = now }
    draw(t, pr, input, target, f, old)
    shown = t.place.index; laid = load.laid; if (!drew) { seen = now; drew = true; tidy() }
    if (rest > 0 && now - rest > 1200 && !input.moving) { rest = 0.0; if (next == shown) { next = -1; all = false; nextReady = false }; tidy() }   // arrived: the place he came from is let go
    return true
  }

  /** The land lives for a while after a touch, or since he sees it, then it slows to a stop: 24 s awake and 9 s to come to rest, less where little of it is seen, and at once under a page that covers it. */
  private fun live(dt: Float, now: Double, input: LandInput) {
    val since = now - max(input.stirred.toDouble(), seen); val goal = if (holds || input.hidden) 0f else if (input.moving) 1f else 1 - sm(1000 * input.awake, 1375 * input.awake, since.toFloat())
    pace += clamp(goal - pace, -dt / 0.6f, dt / 0.9f); clock += dt * pace
    if (!tiltX.isNaN()) { val v = tilt; if (v[5] == 0f) { v[2] = tiltX; v[3] = tiltY; v[5] = 1f }
      val a = 1 - exp(-dt / 8); val b = 1 - exp(-dt / 0.3f); v[2] += (tiltX - v[2]) * a; v[3] += (tiltY - v[3]) * a
      v[0] += (0.016f * tanh((tiltX - v[2]) / 25) - v[0]) * b; v[1] += (0.005f * tanh((tiltY - v[3]) / 25) - v[1]) * b }
  }
  val resting get() = pace == 0f
  /** Nobody sees it: it stands, and wakes softly. */
  fun rest() { pace = 0f }

  private var twi = 0f; private var nl = 0f; private var ns = 0f; private var tDay = 0f; private var hour = 12f; private var moonRaw = 0f; private var dx = 0f; private var dy = 0f; private var ms = 0.0
  /** Where the sun and the moon stand, how dark it is, what the weather does. */
  private fun light(dt: Float, input: LandInput) {
    lat = input.lat
    val s = still; ms = input.sceneMs; tonight = Sky.night(ms, zone, round(input.lon.toDouble())); val time = s?.time ?: clock
    if (s != null) { sun.el = s.sunEl; sun.az = s.sunAz } else Sky.sun(ms, input.lat.toDouble(), input.lon.toDouble(), sun).also { it.el = min(it.el, input.sunTop) }
    if (s?.moonEl != null) { moon.el = s.moonEl; moon.az = s.moonAz; moon.inc = s.moonInc; moon.lst = s.lst } else Sky.moon(ms, input.lat.toDouble(), input.lon.toDouble(), moon)
    val el = sun.el; tDay = sm(1f, 9f, el); twi = sm(0.5f, -3.5f, el); nl = sm(-2.5f, -9f, el); ns = sm(-1f, -11f, el)
    hour = s?.hour ?: Calendar.getInstance(zone).let { it.timeInMillis = ms.toLong(); it.get(Calendar.HOUR_OF_DAY) + it.get(Calendar.MINUTE) / 60f }
    val season = s?.season ?: Sky.season(ms, zone, input.lat); val c = weather
    var g = if (s != null) look.weather[s.weather] ?: goal else goal
    val climate = look.places[s?.place ?: input.place].climate   // no snow on the island or the dunes
    if (climate == "tropic" && g.snow > 0.05f) g = Weather(g.cloud, max(g.rain, 0.8f * g.snow / 0.85f), 0f, g.fog, g.storm, g.wind)
    if (climate == "desert") {
      if (g.snow > 0.05f) g = Weather(min(g.cloud, 0.25f), g.rain, 0f, 0f, g.storm, max(g.wind, 0.85f))
      if (g.storm > 0.3f) g = Weather(0.8f, 0f, g.snow, g.fog, 0.6f, 1f) else if (g.rain > 0.05f) g = Weather(min(g.cloud, 0.6f), 0f, g.snow, 0f, g.storm, g.wind)
    }
    val k = if (s != null) 1f else 1 - exp(-dt / 2.5f)
    c.cloud += (g.cloud - c.cloud) * k; c.rain += (g.rain - c.rain) * k; c.snow += (g.snow - c.snow) * k; c.fog += (g.fog - c.fog) * k; c.storm += (g.storm - c.storm) * k; c.wind += (g.wind - c.wind) * k; c.clear += (g.clear - c.clear) * k
    if (c.storm > 0.3f && time > nextBolt) { flashAt = time; nextBolt = time + 3 + (Math.random() * 7).toFloat() }
    val ft = time - flashAt; val flash = if (s == null && ft >= 0 && ft < 0.6f) (exp(-ft * 9) + 0.6f * exp(-abs(ft - 0.18f) * 30)) * c.storm else 0f
    if (s != null) { windX = time * (0.010f + 0.058f * c.wind); windY = -time * 0.006f } else { val ck = input.cloudSpeed - 1 + pace; windX += dt * ck * (0.010f + 0.058f * c.wind); windY -= dt * ck * 0.006f }
    u.f("uDusk", sm(150f, 210f, sun.az)); u.f("uCloudOff", windX, windY); u.f("uMixS", sm(-2.5f, 4.5f, el)); u.f("uTime", time); breath = 1 + 0.025f * (0.5f + 0.5f * sin(time * 0.035f))
    u.f("uEl", el); u.f("uTwi", twi); u.f("uNL", nl); u.f("uNS", ns); u.f("uDeep", sm(-12f, -18f, el)); u.f("uHour", hour)
    moonRaw = moon.frac.pow(1.6f) * sm(-2f, 12f, moon.el); u.f("uM", moonRaw * (1 - 0.55f * c.cloud) * ns); u.f("uMoonAmb", 1 - sm(2f, 10f, moon.el))
    u.f("uWinOn", lerpSteps(hour, WIN_H, WIN_V)); u.f("uLampOn", max(sm(1f, -1f, el), c.fog * 0.6f))
    val tw = (2 * PI).toFloat(); if (driftFrom < 0 && drew) driftFrom = time; val dk = if (s != null || driftFrom < 0) 0f else sm(0f, 12f, time - driftFrom)
    dx = (0.009f * sin(time * tw / 34) + 0.003f * sin(time * tw / 21 + 2)) * dk; dy = (0.0035f * sin(time * tw / 27 + 1) + 0.001f * sin(time * tw / 17 + 0.4f)) * dk; if (s == null) { dx += tilt[0]; dy += tilt[1] }
    u.f("uPulseT", -1f); u.f("uCloud", c.cloud); u.f("uRain", c.rain); u.f("uSnow", c.snow); u.f("uFog", c.fog); u.f("uStorm", c.storm); u.f("uWind", c.wind); u.f("uFlash", flash); u.f("uClear", c.clear)
    u.f("uSunEl", max(-0.1f, el * 0.018f)); u.f("uWarm", sm(-6f, 1f, el) * (1 - sm(3f, 16f, el))); u.f("uLight", sm(-7f, 8f, el))
    u.f("uCold", if (season == 0) 1f else if (season == 1) 0.25f else 0f); u.f("uAutumn", if (season == 3) 1f else 0f)
  }

  /** Everything that belongs to one place. */
  private fun place(t: PlaceTex) {
    val p = t.place; val el = sun.el; val c = weather; val s = still; val sp = places!!
    u.f("uMixT", p.dayEl?.let { sm(it[0], it[1], el) } ?: tDay)   // (under the trees it stays day until the sun is nearly down)
    bind(0, "uA0", t.dawn.id); bind(1, "uA1", t.day.id); bind(2, "uAD", t.depth.id); bind(7, "uA2", t.dusk.id); bind(3, "uAM", t.mask.id); bind(4, "uAX", t.axis.id); bind(5, "uAG", t.grad.id); bind(6, "uO", orbit)
    u.f("uHz", p.hz); u.f("uImgAspect", t.aspect); u.f("uBody", p.body); u.f("uMirror", p.mirror); u.f("uWave", p.wave); u.f("uSwell", p.swell); u.f("uCaustic", p.caustic)
    u.f("uLights", p.lights); u.f("uSand", p.sand); u.f("uHeat", p.heat); u.f("uRefl", p.refl); u.f("uNFlat", p.nightFlat); u.f("uNGain", p.nightGain); u.f("uMoonGain", p.moonGain); u.f("uNDet", p.nightDet)
    u.f3("uNZen", p.zen); u.f3("uNHor", p.hor); u.f("uAirG", p.air[0], p.air[1]); u.f("uGrain", p.grain)
    for (j in 0..2) { var v = GRADE[0][j + 1]; for (i in 1 until GRADE.size) if (el > GRADE[i - 1][0]) v = mix(GRADE[i - 1][j + 1], GRADE[i][j + 1], min(1f, (el - GRADE[i - 1][0]) / (GRADE[i][0] - GRADE[i - 1][0]))); v3[j] = v * p.grade }
    u.f3("uGrade", v3); u.f("uPiv", p.piv); u.f("uIce", p.ice); u.f("uLift", p.lift + p.lowLift * sm(-2f, 1f, el) * (1 - sm(5f, 12f, el))); u.f("uWisp", if (p.sky == "cirrus") 1f else 0f); u.f("uAnvil", if (p.sky == "anvil") 1f else 0f)
    val d = p.dusk; u.f("uDkOn", if (d != null) 1f else 0f); u.f("uDkP", d?.p ?: 0f); u.f("uDkThin", d?.thin ?: 0f)
    if (d != null) { u.f3("uDkCL", d.cl); u.f3("uDkCH", d.ch); u.f3("uDkW", d.w); u.f3("uDkS", d.s); u.f3("uDkZ", d.z); u.f3("uDkM", d.m); u.f3("uDkH", d.h); u.f3("uDkB", d.b); u.f3("uDkT", d.t) }
    else { u.f("uDkCL", 1.05f, 0.96f, 0.80f); u.f("uDkCH", 1f, 0.76f, 0.84f); u.f("uDkW", 0.3f, 0f, 0f) }
    u.f("uFalls", p.falls); u.f("uSteam", p.steam); u.f("uMote", p.mote[0], p.mote[1]); u.f("uEv", 0f, 0f, 0f, 0f); u.f("uSpot", p.spot[0], p.spot[1])
    u.f("uStars", if (stars != null) sm(-4.5f, -12f, el) * (1 - 0.22f * moonRaw) * p.starCap else 0f)
    val mNow = moonRaw * (1 - 0.55f * c.cloud) * ns
    u.f("uMW", if (milky != null && p.cityGlow == 0f) (1 - 0.6f * p.dome) * (1 - 0.40f * sm(0f, 0.25f, mNow)) * sm(-13f, -17f, el) * (1 - sm(0.25f, 0.40f, c.cloud)) * (1 - c.fog) * (1 - c.rain) else 0f)
    bind(12, "uMWT", milky?.id ?: orbit); bind(13, "uAUT", aurora?.id ?: orbit); bind(15, "uStarG", stars?.id ?: orbit)
    val tier = s?.aurora ?: Sky.aurora(p, tonight.n); val dark = sm(-10f, -15f, el) * (1 - sm(0.5f, 0.85f, c.cloud)) * (1 - c.fog) * (1 - 0.6f * moonRaw)
    val a0 = if (tier >= 2) 1f else if (tier >= 1) 0.40f else if (tier > 0) 0.30f else 0f; val a1 = if (tier >= 2) 1f else if (tier >= 1) 0.55f else if (tier > 0) 0.35f else 1f
    val north = tier > 0 && p.aur >= 1; val key = (p.index.toLong() shl 40) or tonight.n
    val view = if (north || s != null) Sky.nightView(p, lat, if (s == null) tonight.lst else moon.lst + 15.041 * (9 - (hour + 12) % 24), north, t.aspect, t.mask.skyline)
      else night?.takeIf { it.key == key }?.v ?: Sky.nightView(p, round(lat), tonight.lst, false, t.aspect, t.mask.skyline).also { night = NightView(key, it) }
    val r = (PI / 180).toFloat(); val la = (p.lat ?: lat) * r; val ls = moon.lst * r; val va = view * r
    u.f("uSkyA", sin(la), cos(la), sin(ls), cos(ls)); u.f("uSkyB", sin(va), cos(va), 0.5f * t.aspect / tan((PI / 6).toFloat()), 0f)
    u.f("uAur", if (aurora != null) a0 * dark * sm(-0.2f, 0.6f, cos(va)) else 0f, a1, if (tier >= 2) 1f else 0f, p.auLift)
    u.f("uTrain", p.train * (if (hour >= 1 && hour < 5) 0.5f else 1f)); u.f("uSpill", p.spill); u.f("uForest", p.forest); u.f("uStreak", p.streak)
    u.f("uDrift", p.lean * tanh(dx * p.par / p.lean), 0.005f * tanh(dy * p.par / 0.005f))
    val sunX = sp.sunX(0.5f + p.lit * max(0.2f, abs(sun.az - 180)) / 110, el, p); u.f("uSunX", sunX)
    val my = sp.moonY(p.hz - (p.hz - 0.335f) * tanh(max(moon.el, -3f) / 14), p); val mx = sp.moonX(0.5f + p.lit * abs(moon.az - 180) / 110, my, p)
    u.f("uMoon", mx, my, 0.0118f / p.zoom); u.f("uMoonVis", sm(-1.5f, 1.5f, moon.el) * sm(-0.06f, 0.02f, mx) * (1 - sm(0.98f, 1.06f, mx)))
    val lx = (sunX - mx) * t.aspect; val ly = -((p.hz - el * 0.018f) - my); val ll = hypot(lx, ly).let { if (it == 0f) 1f else it }; u.f("uMoonPh", lx / ll, ly / ll, moon.inc)
    u.f("uPZ", p.zoom, p.panX, p.panY); bind(10, "uNT", t.night.id); bind(11, "uNP", t.nplate?.id ?: t.day.id); u.f("uNPOn", if (t.nplate != null) 1f else 0f)
    u.f("uStarMir", p.starMir); u.f("uCityGlow", (p.cityGlow + p.dome) * sm(1f, -5f, el) * (0.55f + 0.45f * c.cloud)); u.f("uTurb", p.turb); u.f("uLightSet", p.lightSet)
    u.f("uBeacon", if (p.beacon != null) 1f else 0f); if (p.beacon != null) u.f("uBeam", p.beacon[0], p.beacon[1])
    val sky = t.sky; val o = overcast; bind(8, "uSkyP", sky?.id ?: orbit); u.f("uSkyOn", if (sky != null) 1f else 0f); u.f("uSkyAsp", if (sky != null) sky.w.toFloat() / sky.h else 1.5f)
    bind(9, "uSkyO", o?.id ?: sky?.id ?: orbit); u.f("uOvcOn", if (o != null) 1f else 0f); u.f("uOvcAsp", if (o != null) o.w.toFloat() / o.h else 1.5f); u.f("uSkyU", windX * 0.17f + p.skyOff)
  }

  private var rest = 0.0
  /** The earlier numbers' pictures lie where this place has room for them. */
  private fun pastUnit(p: Place) = if (p.nightPlate) 13 else 11
  /** From here on this many pixels are drawn: those of the place's own picture. */
  private fun smaller(s: Scene) { val kl = log2(s.w.toFloat() / w); u.f("uDith8", if (s.half) 0f else 1f); u.f("uSk", s.w.toFloat() / w); u.f("uSkL", kl); u.f("uRes", s.w.toFloat(), s.h.toFloat()); u.f("uNumLo", -kl) }
  /** The place itself, into its next picture. The one before stays, for its water to mirror. */
  private fun inside(t: PlaceTex, pr: Program, s: Scene, mirror: Int = s.i, to: Int = 1 - s.i, into: Array<Buf> = s.soft) {
    val k = s.w.toFloat() / w; gl.viewport(0, 0, s.w, s.h); bind(14, "uMirT", s.b[mirror].t); gl.bindFramebuffer(Gl.FRAMEBUFFER, s.b[to].fb); gl.discard(if (s.pos != 0) 2 else 1, false)
    pr.use(u, k); gl.drawTriangles(3); painted++
    gl.activeTexture(14); gl.bindTexture(Gl.TEX2D, s.b[to].t); gl.generateMipmap(Gl.TEX2D)
    soften.ready(false); var from = s.b[to].t
    into.forEachIndexed { i, b -> val a = small(s.w, i); val c = small(s.h, i); gl.bindFramebuffer(Gl.FRAMEBUFFER, b.fb); gl.discard(1, false); gl.viewport(0, 0, a, c); bind(14, "uPic", from); u.f("uInto", a.toFloat(), c.toFloat()); soften.use(u, 1f); gl.drawTriangles(3); from = b.t }
  }
  /**
   * The place in a quarter, an eighth, a sixteenth and a thirty-second of its size, each a picture of its own. What lies behind glass is blurred from these and never
   * from the sizes the chip makes itself: his Samsung and the OnePlus gave the sharp picture back for them, so the glass showed thirteen torn mountains instead of haze (30 Dec).
   */
  private val soften by lazy { Program(gl, "soften", look.vs, SOFTEN, store) }
  private fun small(px: Int, i: Int) = max(1, px shr (i + FIRST))
  /** The one that is as soft as level l of a picture's own sizes. */
  private fun Scene.at(l: Float, of: Array<Buf> = soft) = of[((l + 0.4f).toInt() - FIRST).coerceIn(0, SOFTS - 1)].t
  private fun draw(t: PlaceTex, pr: Program, input: LandInput, target: Int, f: Flight?, old: Scene?) {
    val p = t.place; val s = scene(p); val px = w / wide; smaller(s); u.f("uNLFade", 1f); u.f("uInkS", if (input.frost[0] > 0) 1f else 0f)
    number.pictures(u, input, wide, density, px)
    val pastUnit = pastUnit(p); val past = input.past.isNotEmpty() && number.past(input.past, pastUnit); waits = input.past.isNotEmpty() && !past; if (!past) { u.f("uPsq", 0f, 0f, 0f, 0f); gl.activeTexture(pastUnit); gl.bindTexture(Gl.TEX_ARRAY, noPast) }
    val both = both === s && holds; numbered(input, px, if (both) 1f else input.echo); u.i("uPstT", pastUnit)
    again = both || (pair && pairing) || (still == null && f == null && s.n > 1 && input.glassOnly && (holds || sceneTurn) && laid == load.laid); sceneTurn = !again   // its last picture once more, under glass that has moved on
    if (!again) { part(); repeat(if (s.n == 0 || still != null) 2 else 1) { inside(t, pr, s); s.i = 1 - s.i; s.n++ } }   // twice the first time, so its water mirrors this very picture
    if (pair && f == null && input.echo == 0f && !waits) { numbered(input, px, 1f, 0f); if (!pairing) { inside(t, pr, s, to = 2, into = s.softer); pairing = true } else { inside(t, pr, s, mirror = 2, into = s.softer); pairing = false; this.both = s }; numbered(input, px, 1f) }; pair = false   // in two pictures, so that its water mirrors the number too
    u.f("uRes", w.toFloat(), h.toFloat()); u.f("uNumLo", 0f); gl.viewport(0, 0, w, h)
    if (past) number.past(input.past, 13) else { gl.activeTexture(13); gl.bindTexture(Gl.TEX_ARRAY, noPast) }; u.i("uPstT", 13)   // (unit 11 is the city's night photo here)
    bind(6, "uO", orbit); bind(4, "uScene", s.b[s.i].t); bind(10, "uAX", t.axis.id); bind(9, "uNumL", number.tex); bind(12, "uPos", if (s.pos != 0) s.pos else orbit); u.f("uPosOn", if (s.pos != 0) 1f else 0f); u.f("uPs", s.w.toFloat(), s.h.toFloat())
    u.f("uSkyful", if (p.skyless) 0f else 1f); u.f("uGaps", if (p.gaps) 1f else 0f); u.f("uDet", input.detail); u.f("uMelt", if (old != null) 1 - f!!.x else if (both) -input.echo else 0f); bind(14, "uPrev", old?.let { it.b[it.i].t } ?: if (both) s.b[1 - s.i].t else orbit)
    last = s; lastOld = old; hid = input.hidden; if (hid) return
    gl.bindFramebuffer(Gl.FRAMEBUFFER, target); gl.discard(1, target == 0); if (input.holeN == 0 || !under.ready(false)) { finish.use(u, 1f); gl.drawTriangles(3); return }
    holes.set(input, w, h); bind(4, "uScene", s.at(3 + log2(s.w.toFloat() / w))); under.use(u, 1f); holes.each { x, y, a, b -> gl.only(x, h - y - b, a, b); gl.drawTriangles(3) }; bind(4, "uScene", s.b[s.i].t); finish.use(u, 1f); holes.around { x, y, a, b -> gl.only(x, h - y - b, a, b); gl.drawTriangles(3) }; gl.all()
  }
  /** The number into its own picture: e, how much there is of it and of its light on the land; own, of its digits. */
  private fun numbered(input: LandInput, px: Float, e: Float, own: Float = input.numE[1]) {
    u.f("uNumA", input.numA[0], input.numA[1] * e, input.numA[2], input.numA[3]); u.f("uNumB", input.numB[0], input.numB[1] * e, input.numB[2], input.numB[3]); u.f("uNumE", input.numE[0], if (e > 0f) min(1f, own / e) else 0f)
    number.draw(u, input, w, px, e); gl.bindVertexArray(0); bind(6, "uNumL", number.tex)
  }
  /**
   * While a page lies over the place the number is on that page, and the place stands without it. Ahead of its coming back the place is drawn once more with the whole number's
   * reflection and light in it, while nothing moves (pair, asked for by whoever knows that). On the way back the one only fades into the other, and the place itself isn't drawn:
   * for a chip that has rested that is 39 ms of work in the middle of the movement (OnePlus, 31 Dec).
   */
  var pair = false; private var both: Scene? = null
  /** How often the place itself has been painted, for measuring. */
  @Volatile var painted = 0; private set
  /** Half of that is done: it wants to be asked once more. */
  var pairing = false; private set
  /** Both are there. */
  val paired get() = both != null
  /** The number is another one or stands somewhere else. */
  fun part() { both = null; pairing = false }
  private var last: Scene? = null; private var lastOld: Scene? = null; private val holes = Holes(); private val under by lazy { Program(gl, "under", look.vs, Holes.UNDER, store) }

  /** What lies behind the screen's own glass, as it was just drawn: the same picture once more, small and soft, for the views to lay under
   *  their glass. radius: how soft, in points, the middle of the glass and its rim look. */
  fun frost(sheet: Sheet, target: Int, soft: Float, rim: Float) {
    val s = last ?: return; gl.bindFramebuffer(Gl.FRAMEBUFFER, target); gl.discard(1, target == 0)
    fun part(x: Int, pw: Int, ph: Int, r: Float) { val k = s.w.toFloat() / pw; val l = log2(max(1f, r * s.w / wide * 0.62f)); bind(4, "uScene", s.at(l)); lastOld?.let { bind(14, "uPrev", it.at(l + 1)) } ?: both?.let { bind(14, "uPrev", s.at(l, s.softer)) }; gl.viewport(x, 0, pw, ph); u.f("uAt", x.toFloat(), 0f); u.f("uRes", pw.toFloat(), ph.toFloat()); u.f("uSk", k); u.f("uSkL", log2(k)); u.f("uGx", 0f, pw / wide, 0f, 0f); u.f("uHz2", r, 0f, 0f, r); behind.use(u, pw / w.toFloat()); gl.drawTriangles(3) }
    part(0, sheet.softW, sheet.softH, soft); part(sheet.rimX, sheet.rimW, sheet.rimH, rim)
  }
  private val behind by lazy { Program(gl, "frost", look.vs, look.source(listOf("POST", "FROST")), store) }
  /** Ready to draw what lies behind the glass? (its program is made after the land's own, so the first picture never waits for it) */
  fun frostReady() = drew && behind.ready(parallel)
  val elevation get() = sun.el

  private companion object {
    /** The clouds of a trip have a picture place of their own. On number 5 they shared it with the sky's colours, which end at their edge, and a phone's chip then let the clouds end there too. */
    const val BANKS = 16
    /** The first of a place's softened pictures is so many halvings small; how many there are. */
    const val FIRST = 2; const val SOFTS = 4
    /** Each pixel is all the ones it stands for, evenly: sixteen in the first step, four in the next ones. */
    const val SOFTEN = "#version 300 es\nprecision highp float; uniform sampler2D uPic; uniform vec2 uInto; out vec4 o;\nvoid main() { vec2 p = gl_FragCoord.xy; vec3 e = vec3(0.25, -0.25, 0.0); o = 0.25 * (texture(uPic, (p + e.xx) / uInto) + texture(uPic, (p + e.xy) / uInto) + texture(uPic, (p + e.yx) / uInto) + texture(uPic, (p + e.yy) / uInto)); }\n"
    // city windows on a clock: all on from 19:00 to 22:30, a fifth at four in the morning
    val WIN_H = floatArrayOf(0f, 1f, 4f, 6.5f, 8f, 17f, 19f, 22.5f, 24f); val WIN_V = floatArrayOf(0.5f, 0.35f, 0.2f, 0.45f, 0.6f, 0.85f, 1f, 1f, 0.5f)
    // the film grade by the sun's height: day, dusk, blue hour, none at night
    val GRADE = arrayOf(floatArrayOf(-12f, 0f, 0f, 0f), floatArrayOf(-6f, 0.50f, 0.60f, 0.21f), floatArrayOf(3f, 0.88f, 0.80f, 0.42f), floatArrayOf(12f, 1.12f, 0.80f, 0.42f))
  }
}

/** How the pictures behind the glass share one sheet: the soft one at an eighth of the screen's pixels, beside it the rim's at a quarter. */
class Sheet(w: Int, h: Int) {
  val softW = (w + 7) / 8; val softH = (h + 7) / 8; val rimX = softW + 2; val rimW = (w + 3) / 4; val rimH = (h + 3) / 4
  val width = rimX + rimW; val height = rimH
}
