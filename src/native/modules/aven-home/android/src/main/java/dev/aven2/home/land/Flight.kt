package dev.aven2.home.land

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.log2
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/**
 * The trip to the next place: clouds come in under the number, the land is lost in the haze behind them, and the next one stands up out of
 * it. The number stays and is only carried from the one line to the other. at() says how far everything is; the screen asks it for the words
 * and the number, the land for the picture (tell). It is the sketch's flight() and bindFlight().
 */
class Flight(val from: Place, val to: Place, /** Nothing moves: the land dissolves and the next one comes. */ private val calm: Boolean = false) {
  /** How far the trip is, 0 to 1. */
  var q = 0f; private set
  /** How much of the next place there is; how much of the land is lost in the haze; how near the clouds are. */
  var x = 0f; private set; var gone = 0f; private set; var near = 0f; private set
  /** From here on the words take the colour that reads in the next place: among trees there is no sky, so there it is sooner or later. */
  val half = if (from.skyless) 0.39f else if (to.skyless) 0.56f else 0.5f
  private val rowA = FloatArray(4 * ROWS); private val rowB = FloatArray(4 * ROWS); private var z0 = 1f; private val c = FloatArray(13)

  /** The next place stands ready. Until then he stays among the clouds, which go on passing under him; back: it can't be had, and he comes back to where he was. */
  var there = true; var back = false
  /** So far it goes without the next place. */
  val stays = if (from.skyless) 0.27f else 0.37f
  /** So much further the clouds have come while he waited there. */
  var more = 0f; private set; private var v = 1f

  /** dt seconds on; rush: 1 is twice as fast. */
  fun go(dt: Float, rush: Float) {
    v = if (back) max(-1f, v - dt / 0.4f) else min(if (there) 1f else clamp((stays - q) / 0.10f), v + dt / 0.5f); at(q + v * dt / LASTS * (1 + rush), more + (1 - v) * dt * PASSES)
  }
  fun at(q: Float, more: Float = 0f) {
    this.q = clamp(q); this.more = more; x = if (from.skyless) sm(0.28f, 0.50f, q) else if (to.skyless) sm(0.44f, 0.68f, q) else sm(0.38f, 0.58f, q)
    gone = if (x > 0) 1 - (if (to.skyless) sm(0.60f, 0.84f, q) else sm(0.50f, 0.73f, q)) else sm(0.24f, 0.38f, q); near = if (calm) 0f else sm(0.12f, 0.30f, q) * (1 - sm(0.78f, 0.94f, q))
  }
  /** Something that is a in the one place and b in the other. */
  fun way(a: Float, b: Float, s: Float = 0.2f, e: Float = 0.8f) = mix(a, b, sm(s, e, q))

  /** foot: the line the number stands on now, as a part of the screen's height; sunA, sunB: where the sun or the moon stands in the two places, how much it lights. False: without clouds. */
  fun tell(u: Uniforms, look: LandLook, w: Int, h: Int, foot: Float, el: Float, sunA: FloatArray, sunB: FloatArray): Boolean {
    val tall = max(1f, w.toFloat() / h / LAND_ASPECT); val hA = (from.hz - 0.5f) * tall + 0.5f; val hB = (to.hz - 0.5f) * tall + 0.5f; u.f("uVe", gone, 0f, 0f, 0f); if (calm) { u.f("uFlP", foot, 1f, gone, hA); return false }
    val e = q * q * q * (q * (q * 6 - 15) + 10); val go = mix(e, q, 0.25f); val ph = 6.5f * go + more; val yo = 0.74f * sm(0.54f, 0.93f, q); val zo = if (yo < 0.001f) 99f else HC / yo   // it gathers way and comes to rest
    val tow = sm(0.20f, 0.42f, q) * (1 - sm(0.60f, 0.80f, q)); val air = 0.85f * sm(0.14f, 0.36f, q) * (1 - sm(0.60f, 0.82f, q))
    val zA = 1 + 0.10f * go; if (x == 0f) z0 = zA; if (x > 0) u.f("uCam", 1 - 0.05f * (1 - go), -0.06f * (1 - go)) else u.f("uCam", zA, 0.10f * go); u.f("uFlP", foot, zA / z0, gone, hA)
    val sea = foot + 0.05f; val hz = if (q < 0.5f) mix(hA, sea, sm(0.08f, 0.36f, q)) else mix(sea, hB, sm(0.62f, 0.92f, q))   // the sea of clouds lies just under the number
    val k = clamp(q / 0.30f); val front = mix(1.08f, hz + 0.05f, 0.55f * k + 0.45f * sm(0f, 1f, k)); val zc = HC / max(0.045f, front - hz)   // how far the clouds have come: from the bottom edge up to the horizon
    var n = 0; val at = ph / DZ; val k0 = floor(at); val fr = at - k0
    for (i in 0 until ROWS) {
      val z = (i + 0.62f - fr) * DZ; if (z < 0.5f) continue
      val up = (1 - sm(zc * 0.76f, zc * 1.12f, z)) * (1 - sm(zo - 1.2f, zo + 1.2f, z)); val al = up * sm(0.5f, 0.85f, z) * (1 - sm(7.4f, 9f, z)) * sm(0f, 0.05f, q); if (al < 0.004f) continue
      val r = k0 + i; val s = HS / z * (0.4f + 0.6f * up); val wide = 5.3333f * HS / z; val far = sm(0.5f, 8f, z); val a = n++ * 4
      rowA[a] = hz + HC / z; rowA[a + 1] = s; rowA[a + 2] = floor(rnd(r + 3.1f) * 4); rowA[a + 3] = rnd(r); rowB[a] = (if (rnd(r + 7.7f) < 0.5f) -1 else 1) / wide; rowB[a + 1] = log2(2048 / (wide * h)) + 0.9f * (1 - sm(0.6f, 1.3f, z)); rowB[a + 2] = al; rowB[a + 3] = 0.86f * far * (2 - far)
    }
    u.i("uFlN", n); u.fv("uRa", 4, rowA); u.fv("uRb", 4, rowB); u.f("uTw", sm(0f, 0.5f, tow), foot + 0.117f + (1 - tow) * 0.16f, 1 / (1 + 0.02f * ph), log2(2048 / (1.38667f * h))); u.f("uVe", gone, air, 0f, 0f)
    // the clouds' colours by the height of the sun: lit tops, shade, the air at the horizon, the glow of the sun or the moon, its strength
    val p = look.clouds; var i = 0; while (i < p.size - 2 && el > p[i + 1][0]) i++; val t = sm(p[i][0], p[i + 1][0], el); for (j in c.indices) c[j] = mix(p[i][j + 1], p[i + 1][j + 1], t)
    val over = clamp((abs(sunA[0] - sunB[0]) - 0.12f) / 0.2f); u.f("uSn", mix(sunA[0], sunB[0], x), c[12] * mix(sunA[1], sunB[1], x) * (1 - over * 4 * x * (1 - x)), ph * 0.3f, 0f)
    for ((j, name) in COLOURS.withIndex()) u.f(name, c[j * 3], c[j * 3 + 1], c[j * 3 + 2]); return true
  }
  private fun rnd(n: Float): Float { val v = sin(n * 127.1) * 43758.5453; return (v - floor(v)).toFloat() }

  companion object {
    /** So long it lasts, in seconds, when nobody hurries it. */
    const val LASTS = 3.4f
    /** How fast the clouds pass among them, in rows a second. */
    private const val PASSES = 2.8f
    private const val HC = 0.56f; private const val HS = 0.27f; private const val DZ = 0.42f; private const val ROWS = 22; private val COLOURS = arrayOf("uCl", "uCs", "uCh", "uCg")
    /** The land as it is when nobody travels. */
    fun none(u: Uniforms) { u.f("uCam", 1f, 0f); u.i("uFlN", 0); u.f("uTw", 0f, 0f, 1f, 0f); u.f("uFlP", 0f, 1f, 0f, 0.5f); u.f("uVe", 0f, 0f, 0f, 0f); u.f("uSn", 0f, 0f, 0f, 0f) }
  }
}
