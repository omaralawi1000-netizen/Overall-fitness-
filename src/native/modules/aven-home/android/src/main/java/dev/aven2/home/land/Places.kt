package dev.aven2.home.land

import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min

internal fun JSONArray.floats() = FloatArray(length()) { getDouble(it).toFloat() }
internal fun JSONObject.fl(k: String, or: Float = 0f) = if (isNull(k)) or else optDouble(k, or.toDouble()).toFloat()
internal fun clamp(x: Float, a: Float = 0f, b: Float = 1f) = max(a, min(b, x))
internal fun mix(a: Float, b: Float, t: Float) = a + (b - a) * t
/** 0 at a, 1 at b, soft at both ends. */
internal fun sm(a: Float, b: Float, x: Float): Float { val t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }

/** One of the 13 places, as the sketch describes it (assets/land/places.json, written by tools/native-app/home-lab/export-land.cjs). */
class Place(j: JSONObject, val index: Int) {
  val name: String = j.getString("name"); val prefix: String = j.getString("prefix")
  val body = j.fl("body"); val mirror = j.fl("mirror"); val wave = j.fl("wave"); val swell = j.fl("swell"); val caustic = j.fl("caustic")
  val lights = j.fl("lights"); val sand = j.fl("sand"); val heat = j.fl("heat"); val refl = j.fl("refl"); val grain = j.fl("grain")
  val falls = j.fl("falls"); val steam = j.fl("steam"); val train = j.fl("train"); val spill = j.fl("spill"); val forest = j.fl("forest")
  val par = j.fl("par", 1f); val streak = j.fl("streak"); val lean = j.fl("lean"); val lit = j.fl("lit"); val hz = j.fl("hz")
  val starMir = j.fl("starMir"); val aur = j.fl("aur"); val cityGlow = j.fl("cityGlow"); val dome = j.fl("dome"); val turb = j.fl("turb")
  val starCap = j.fl("starCap"); val lightSet = j.fl("lightSet"); val nightPlate = j.fl("nightPlate") > 0; val auLift = j.fl("auLift")
  val view = j.fl("view"); val nightFlat = j.fl("nightFlat"); val nightGain = j.fl("nightGain"); val nightDet = j.fl("nightDet"); val grade = j.fl("grade")
  val piv = j.fl("piv", 0.45f); val ice = j.fl("ice"); val lift = j.fl("lift"); val lowLift = j.fl("lowLift"); val moonGain = j.fl("moonGain", 1f)
  val wet = j.fl("wet") > 0; val gaps = j.fl("gaps") > 0; val skyless = j.fl("skyless") > 0
  val lat: Float? = if (j.isNull("lat")) null else j.fl("lat")
  val spot = j.getJSONArray("spot").floats(); val mote = j.getJSONArray("mote").floats(); val beacon = j.optJSONArray("beacon")?.floats()
  val climate: String = j.optString("climate"); val moment: String = j.optString("moment"); val sky: String = j.optString("sky"); val skyOff = j.fl("skyOff")
  val dayEl = j.optJSONArray("dayEl")?.floats(); val trunk = j.optJSONArray("trunk")?.floats(); val solid = j.optJSONArray("solid")?.floats()
  val zen: FloatArray; val hor: FloatArray; val air: FloatArray
  val dusk: Dusk? = j.optJSONObject("dusk")?.let { Dusk(it) }
  // how the screen in front frames it
  @Volatile var zoom = j.fl("zoom", 1f); @Volatile var panX = j.getJSONArray("pan").getDouble(0).toFloat(); @Volatile var panY = j.getJSONArray("pan").getDouble(1).toFloat()
  // where Home's number stands on it
  val stand = Stand(j.getJSONObject("stand")); val feet = j.getJSONArray("feet").let { a -> Array(a.length()) { a.getJSONArray(it).floats() } }
  val dry = j.fl("dry"); val shade = j.fl("shade"); val darkGround = j.fl("darkGround") > 0
  // the colour of the words and the measured light, by the height of the sun
  val ink = j.getJSONObject("ink"); val inkFrom = ink.fl("from"); val inkLight = ink.getJSONArray("light").floats(); val inkDark = ink.getJSONArray("dark").floats(); val inkBoost = ink.fl("boost")
  val light = j.getJSONArray("light").let { a -> Array(a.length()) { k -> a.getJSONArray(k).let { b -> Array(b.length()) { b.getJSONArray(it).floats() } } } }

  init { val n = j.getJSONObject("nsky"); zen = n.getJSONArray("zen").floats(); hor = n.getJSONArray("hor").floats(); air = n.getJSONArray("air").floats() }

  class Dusk(private val j: JSONObject) {
    private fun a(k: String) = j.getJSONArray(k).floats()
    val s = a("s"); val z = a("z"); val m = a("m"); val h = a("h"); val b = a("b"); val t = a("t"); val cl = a("cl"); val ch = a("ch"); val w = a("w"); val p = j.fl("p"); val thin = j.fl("thin")
  }
  /** base: the line the number stands on; low: where the sky ends; front: the land would hide it, so it stands in front. */
  class Stand(j: JSONObject) {
    val base = j.fl("base"); val low = j.fl("low"); val front = j.fl("front") > 0; val soft = j.fl("soft"); val mir = j.fl("mir"); val behind = j.fl("behind")
    val up = j.fl("up"); val dx = j.fl("dx"); val dxs = j.fl("dxs"); val thin = j.optInt("thin"); val lab = j.fl("lab"); val ink: String = j.optString("ink"); val wood = j.has("wood")
  }

  /** Only what this place has goes into its program. lite: without the night, so it is ready sooner. */
  fun features(full: Boolean, codeClouds: Boolean): List<String> = buildList {
    if (!skyless) add("F_SKY"); if (full && !skyless) add("F_NL"); if (wet) add("F_WATER"); if (body > 0) add("F_BODY"); if (aur > 0) add("F_AUR"); if (train > 0) add("F_TRAIN")
    if (falls > 0) add("F_FALLS"); if (steam > 0) add("F_STEAM"); if (spill > 0) add("F_SPILL"); if (forest > 0) add("F_FOREST"); if (sand > 0) add("F_SAND"); if (grain > 0) add("F_GRAIN")
    if (turb > 0) add("F_TURB"); if (ice > 0) add("F_ICE"); if (beacon != null) add("F_BEACON"); if (lights > 0 || nightPlate) add("F_CITY"); if (lightSet == 1f) add("F_SHORE")
    if (lightSet == 2f) add("F_VILLAGE"); if (caustic > 0) add("F_CAUSTIC"); if (heat > 0) add("F_HEAT"); if (nightDet > 0) add("F_NDET"); if (codeClouds) add("F_CODECLOUDS"); if (gaps) add("F_GAPS")
  }
}

class Weather(var cloud: Float = 0.08f, var rain: Float = 0f, var snow: Float = 0f, var fog: Float = 0f, var storm: Float = 0f, var wind: Float = 0.2f, var clear: Float = 0f)

/** Everything the land looks like, read from the files the sketch exports. */
class LandLook(vert: String, frag: String, places: String) {
  val vs = vert; internal val fs = frag
  private val j = JSONObject(places)
  val places: List<Place> = j.getJSONArray("places").let { a -> List(a.length()) { Place(a.getJSONObject(it), it) } }
  val stars: Array<FloatArray> = j.getJSONArray("stars").let { a -> Array(a.length()) { a.getJSONArray(it).floats() } }
  val weather: Map<String, Weather> = j.getJSONObject("weather").let { w -> w.keys().asSequence().associateWith { k -> w.getJSONObject(k).let { Weather(it.fl("cloud"), it.fl("rain"), it.fl("snow"), it.fl("fog"), it.fl("storm"), it.fl("wind")) } } }
  /** kind, how long it lasts, the shortest and longest wait (seconds) */
  val moments: Map<String, FloatArray> = j.getJSONObject("moments").let { m -> m.keys().asSequence().associateWith { m.getJSONArray(it).floats() } }
  val wood: Array<FloatArray> = j.getJSONArray("wood").let { a -> Array(a.length()) { a.getJSONArray(it).floats() } }
  /** The clouds' colours on the way to the next place, by the height of the sun: that height; their lit tops, their shade, the air at the horizon, the glow of the sun or the moon (r g b each); how strong it glows. */
  val clouds = j.getJSONArray("clouds").let { a -> Array(a.length()) { k -> a.getJSONArray(k).let { b -> floatArrayOf(b.getDouble(0).toFloat()) + (1..4).flatMap { b.getJSONArray(it).floats().toList() } + b.getDouble(5).toFloat() } } }
  val inkLight = j.getJSONArray("inkLight").floats(); val inkDark = j.getJSONArray("inkDark").floats(); val sunSteps = j.getJSONArray("sunSteps").floats()
  /** The program's text with what it is for written at its top. */
  fun source(defs: List<String>): String { val i = fs.indexOf('\n'); return fs.substring(0, i + 1) + "#define NL(n) (n)\n" + defs.joinToString("") { "#define $it\n" } + fs.substring(i + 1) }
}
