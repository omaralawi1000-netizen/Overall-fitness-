package dev.aven2.home.land

import java.util.Calendar
import java.util.TimeZone
import kotlin.math.PI
import kotlin.math.acos
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.tan

private const val RAD = PI / 180

/** Where the sun and the moon really are. The formulas are the usual low-precision ones, well under a degree off. */
object Sky {
  class Sun(@JvmField var el: Float = 0f, @JvmField var az: Float = 0f)
  /** inc: 0 full, pi new; lst: how far the sky has turned, degrees. */
  class Moon(@JvmField var el: Float = 0f, @JvmField var az: Float = 0f, @JvmField var inc: Float = 0f, @JvmField var lst: Float = 0f) { val frac get() = (1 + cos(inc)) / 2 }

  fun sun(ms: Double, lat: Double, lon: Double, out: Sun = Sun()): Sun {
    val n = ms / 86400000 + 2440587.5 - 2451545.0
    val l = (280.46 + 0.9856474 * n) % 360; val g = ((357.528 + 0.9856003 * n) % 360) * RAD
    val lam = (l + 1.915 * sin(g) + 0.020 * sin(2 * g)) * RAD; val eps = (23.439 - 0.0000004 * n) * RAD
    val ra = atan2(cos(eps) * sin(lam), cos(lam)); val dec = asin(sin(eps) * sin(lam))
    val gmst = (18.697374558 + 24.06570982441908 * n) % 24
    val h = (gmst * 15 + lon) * RAD - ra; val la = lat * RAD
    val el = asin(sin(la) * sin(dec) + cos(la) * cos(dec) * cos(h))
    val az = atan2(-sin(h), tan(dec) * cos(la) - sin(la) * cos(h)) / RAD
    out.el = (el / RAD).toFloat(); out.az = ((az + 360) % 360).toFloat(); return out
  }

  fun moon(ms: Double, lat: Double, lon: Double, out: Moon = Moon()): Moon {
    val d = ms / 86400000 - 0.5 + 2440588 - 2451545; val e = RAD * 23.4397
    fun ra(l: Double, b: Double) = atan2(sin(l) * cos(e) - tan(b) * sin(e), cos(l))
    fun de(l: Double, b: Double) = asin(sin(b) * cos(e) + cos(b) * sin(e) * sin(l))
    val bigL = RAD * (218.316 + 13.176396 * d); val m = RAD * (134.963 + 13.064993 * d); val f = RAD * (93.272 + 13.229350 * d)
    val l = bigL + RAD * 6.289 * sin(m); val b = RAD * 5.128 * sin(f); val dist = 385001 - 20905 * cos(m)
    val mra = ra(l, b); val mdec = de(l, b)
    val ms2 = RAD * (357.5291 + 0.98560028 * d); val c = RAD * (1.9148 * sin(ms2) + 0.02 * sin(2 * ms2) + 0.0003 * sin(3 * ms2))
    val ls = ms2 + c + RAD * 102.9372 + PI; val sra = ra(ls, 0.0); val sdec = de(ls, 0.0)
    val h = RAD * (280.16 + 360.9856235 * d) + RAD * lon - mra; val phi = RAD * lat
    val el = asin(sin(phi) * sin(mdec) + cos(phi) * cos(mdec) * cos(h))
    val az = atan2(sin(h), cos(h) * sin(phi) - tan(mdec) * cos(phi)) / RAD + 180
    val sdist = 149598000.0
    val ph = acos((sin(sdec) * sin(mdec) + cos(sdec) * cos(mdec) * cos(sra - mra)).coerceIn(-1.0, 1.0))
    out.el = (el / RAD).toFloat(); out.az = ((az + 360) % 360).toFloat(); out.inc = atan2(sdist * sin(ph), dist - sdist * cos(ph)).toFloat()
    out.lst = (((280.16 + 360.9856235 * d + lon) % 360 + 360) % 360).toFloat(); return out
  }

  // the band of the Milky Way and the brightest stars, with how much each is worth in the picture
  private lateinit var band: Array<DoubleArray>
  fun stars(bright: Array<FloatArray>) {
    val aG = 192.85948 * RAD; val dG = 27.12825 * RAD; val out = ArrayList<DoubleArray>()
    for (l in 0 until 360 step 4) {
      val x = (122.93192 - l) * RAD; val d = asin(cos(dG) * cos(x)); val a = aG + atan2(sin(x), -sin(dG) * cos(x))
      val w = 0.25 + 0.75 * (0.5 + 0.5 * cos(l * RAD)).pow(1.5) + 0.5 * exp(-((l - 290) / 30.0).pow(2))
      out.add(doubleArrayOf(cos(d) * cos(a), cos(d) * sin(a), sin(d), w))
    }
    for (s in bright) { val a = s[0] * RAD; val d = s[1] * RAD; out.add(doubleArrayOf(cos(d) * cos(a), cos(d) * sin(a), sin(d), 0.35 * (1 + 0.6 * (1.5 - s[2])))) }
    band = out.toTypedArray()
  }
  private val sum = DoubleArray(2)
  /** Adds to sum what stands over the land that way at one time of the night: all of it, and the Milky Way alone. */
  private fun score(lat: Double, lst: Double, az: Double, hz: Double, asp: Double, line: FloatArray?) {
    val f = 0.5 * asp / tan(PI / 6); val tp = (hz - 0.5) / f; val cp = 1 / hypot(1.0, tp); val spi = tp * cp
    val sl = sin(lat); val cl = cos(lat); val sL = sin(lst); val cL = cos(lst); val sa = sin(az); val ca = cos(az)
    for ((k, s) in band.withIndex()) {
      val (x, y, z, w) = s; val a = x * cL + y * sL; val b = x * sL - y * cL; val e = -b; val n = -a * sl + z * cl; val up = a * cl + z * sl
      if (up < 0.05) continue
      val fw = e * sa + n * ca; val rt = e * ca - n * sa; val zc = fw * cp + up * spi; val yc = up * cp - fw * spi
      if (zc <= 0) continue
      val px = 0.5 + rt * f / zc / asp; val py = 0.5 - yc * f / zc
      if (px <= 0.04 || px >= 0.96 || py <= 0.26) continue
      val top = if (line == null) hz else line[floor(px * line.size).toInt()] - 0.012
      if (py < top) { val v = w * exp(-0.08 / up); sum[0] += v; if (k < BAND) sum[1] += v }
    }
  }
  /**
   * Which way the camera faces tonight: where most of the sky's best stands over this place's land, from nine in the evening to three.
   * It knows the night (lst: how far the sky has turned at 21:00), never the time he opens Home, or the same night gets two skies.
   * Two ways that are as good as each other: the one that shows more of the Milky Way before midnight, while he is up.
   */
  fun nightView(p: Place, homeLat: Float, lst: Double, north: Boolean, asp: Float, line: FloatArray?): Float {
    if (north) return if (p.view > 90 && p.view < 270) 0f else p.view
    val lat = (p.lat ?: homeLat) * RAD; val all = DoubleArray(15); val milky = DoubleArray(15); fun az(i: Int) = (p.view + i * 10 - 70 + 360) % 360
    for (i in all.indices) { sum[0] = 0.5 * cos((i * 10 - 70) * RAD); sum[1] = 0.0; for (h in 0..6 step 2) { score(lat, (lst + 15.041 * h) * RAD, az(i) * RAD, p.hz.toDouble(), asp.toDouble(), line); if (h == 2) milky[i] = sum[1] }; all[i] = sum[0] }
    val good = all.max() * ALIKE; return az(all.indices.filter { all[it] >= good }.maxWith(compareBy({ milky[it] }, { all[it] })))
  }
  private const val BAND = 90; private const val ALIKE = 0.9

  /** The night a time belongs to, from noon to noon by his own clock: its number, and how far the sky has turned at nine that evening. */
  class Night(val n: Long, val lst: Double)
  fun night(ms: Double, zone: TimeZone, lon: Double): Night {
    val n = floor((ms + zone.getOffset(ms.toLong())) / 86400000 - 0.5).toLong(); val noon = n * 86400000 + 43200000; val at = noon - zone.getOffset(noon) + 9 * 3600000   // (the clock may be changed during the night)
    return Night(n, ((280.16 + 360.9856235 * (at / 86400000.0 - 0.5 + 2440588 - 2451545) + lon) % 360 + 360) % 360)
  }

  /** 0 winter, 1 spring, 2 summer, 3 autumn */
  fun season(ms: Double, zone: TimeZone, lat: Float): Int { var m = Calendar.getInstance(zone).apply { timeInMillis = ms.toLong() }.get(Calendar.MONTH); if (lat < 0) m = (m + 6) % 12; return if (m < 2 || m == 11) 0 else if (m < 5) 1 else if (m < 8) 2 else 3 }

  /** Tonight's aurora here: a seed of the night and the place. 2 bright, 1 a low arc, 0 none. */
  fun aurora(p: Place, night: Long): Float {
    var ph = 0.0; for (ch in p.prefix) ph = ph * 31 + ch.code
    val x = sin(night * 12.9898 + ph * 0.7823) * 43758.5453; val hs = x - floor(x)
    return when { p.aur >= 2 -> if (hs < 0.08) 2f else if (hs < 0.40) 1f else 0f; p.aur >= 1 -> if (hs < 0.02) 2f else if (hs < 0.12) 1f else 0f; else -> 0f }
  }
}

/** The sun and the moon keep clear of the big number and the words beside it: height and hour are real, they only step aside. W, H: the screen in points. */
class SkyPlace(private val w: Float, private val h: Float) {
  private val tall = maxOf(1f, (w / h) / LAND_ASPECT)
  private fun y(v: Float) = ((v - 0.5f) * tall + 0.5f) * h
  private fun words(p: Place): Float {
    val b = y(p.stand.base); val cap = minOf(0.262f * h, y(0.449f) - 125, w * 0.62f)
    return maxOf(b - minOf(0.81f * cap, b - 125) - (if (p.prefix == "tr") 0.034f * h else 0f), 172 + 24 * clamp((h - 720) / 172))
  }
  private fun seenX(x: Float, p: Place) = 0.5f + (x + p.panX - 0.5f) * p.zoom
  private fun seenY(v: Float, p: Place) = p.hz + (v + p.panY - p.hz) * p.zoom
  private fun picX(x: Float, p: Place) = (x - 0.5f) / p.zoom + 0.5f - p.panX
  private fun picY(v: Float, p: Place) = (v - p.hz) / p.zoom + p.hz - p.panY
  private fun beside(v: Float, x: Float, p: Place) = 0.955f + (x - 0.955f) * sm(92f, 110f, y(v) - words(p))
  fun moonY(v: Float, p: Place) = picY(maxOf(seenY(v, p), ((words(p) + 88) / h - 0.5f) / tall + 0.5f), p)
  fun moonX(x: Float, v: Float, p: Place) = picX(maxOf(seenX(x, p), beside(seenY(v, p), 0.885f, p)), p)
  fun sunX(x: Float, el: Float, p: Place): Float {
    val t = sm(1.5f, 5f, el)
    val to = if (x < 0.499f) picX(minOf(seenX(x, p), 0.02f), p) else picX(maxOf(seenX(x, p), beside(seenY(p.hz - el * 0.018f, p), 0.84f, p)), p)
    return x + (to - x) * t
  }
}
const val LAND_ASPECT = 1440f / 3120f
