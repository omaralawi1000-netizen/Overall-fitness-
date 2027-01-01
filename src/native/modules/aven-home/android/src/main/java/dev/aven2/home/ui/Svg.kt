package dev.aven2.home.ui

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan

/** Reads a path as pictures on the web write it. */
object Svg {
  fun read(d: String, to: Shape) {
    var i = 0; var x = 0f; var y = 0f; var x0 = 0f; var y0 = 0f; var cx = 0f; var cy = 0f; var was = ' '; var c = ' '
    fun gap() { while (i < d.length && (d[i] == ' ' || d[i] == ',' || d[i] == '\n')) i++ }
    fun flag(): Boolean { gap(); return d[i++] == '1' }
    fun num(): Float { gap(); val s = i; if (d[i] == '-' || d[i] == '+') i++; var dot = false; while (i < d.length && (d[i].isDigit() || (d[i] == '.' && !dot))) { if (d[i] == '.') dot = true; i++ }; if (i < d.length && d[i] == 'e') { i += 2; while (i < d.length && d[i].isDigit()) i++ }; return d.substring(s, i).toFloat() }
    while (true) {
      gap(); if (i >= d.length) break; if (d[i].isLetter()) c = d[i++] else if (c == 'M') c = 'L' else if (c == 'm') c = 'l'
      val rel = c.isLowerCase(); val ox = if (rel) x else 0f; val oy = if (rel) y else 0f; val up = c.uppercaseChar()
      when (up) {
        'M' -> { x = ox + num(); y = oy + num(); x0 = x; y0 = y; to.move(x, y) }
        'L' -> { x = ox + num(); y = oy + num(); to.line(x, y) }
        'H' -> { x = ox + num(); to.line(x, y) }
        'V' -> { y = oy + num(); to.line(x, y) }
        'C', 'S' -> { val ax: Float; val ay: Float; if (up == 'C') { ax = ox + num(); ay = oy + num() } else if (was == 'C' || was == 'S') { ax = 2 * x - cx; ay = 2 * y - cy } else { ax = x; ay = y }
          cx = ox + num(); cy = oy + num(); val ex = ox + num(); val ey = oy + num(); to.cubic(ax, ay, cx, cy, ex, ey); x = ex; y = ey }
        'Q' -> { val qx = ox + num(); val qy = oy + num(); val ex = ox + num(); val ey = oy + num(); to.cubic(x + (qx - x) * 2 / 3, y + (qy - y) * 2 / 3, ex + (qx - ex) * 2 / 3, ey + (qy - ey) * 2 / 3, ex, ey); x = ex; y = ey }
        'A' -> { val rx = num(); val ry = num(); num(); val large = flag(); val sweep = flag(); val ex = ox + num(); val ey = oy + num(); arc(to, x, y, rx, ry, large, sweep, ex, ey); x = ex; y = ey }
        'Z' -> { to.close(); x = x0; y = y0 }
        else -> error("path: $c in $d")
      }
      was = up
    }
  }
  private fun arc(to: Shape, x0: Float, y0: Float, rx0: Float, ry0: Float, large: Boolean, sweep: Boolean, x1: Float, y1: Float) {
    if (rx0 == 0f || ry0 == 0f) return to.line(x1, y1)
    var rx = abs(rx0); var ry = abs(ry0); val hx = (x0 - x1) / 2; val hy = (y0 - y1) / 2; val l = hx * hx / (rx * rx) + hy * hy / (ry * ry); if (l > 1) { rx *= sqrt(l); ry *= sqrt(l) }
    val q = max(0f, (rx * rx * ry * ry - rx * rx * hy * hy - ry * ry * hx * hx) / (rx * rx * hy * hy + ry * ry * hx * hx)); val k = (if (large == sweep) -1 else 1) * sqrt(q); val mx = k * rx * hy / ry; val my = -k * ry * hx / rx
    fun turn(ux: Float, uy: Float, vx: Float, vy: Float): Float { val a = acos(((ux * vx + uy * vy) / (hypot(ux, uy) * hypot(vx, vy))).coerceIn(-1f, 1f)); return if (ux * vy - uy * vx < 0) -a else a }
    val ax = (hx - mx) / rx; val ay = (hy - my) / ry; val a0 = turn(1f, 0f, ax, ay); var da = turn(ax, ay, (-hx - mx) / rx, (-hy - my) / ry); val full = (2 * PI).toFloat(); if (!sweep && da > 0) da -= full else if (sweep && da < 0) da += full
    val cx = mx + (x0 + x1) / 2; val cy = my + (y0 + y1) / 2; val n = ceil(abs(da) / (PI / 2 + 0.001)).toInt().coerceAtLeast(1); val s = da / n; val t = 4f / 3 * tan(s / 4)
    for (i in 0 until n) { val a = a0 + i * s; val b = a + s; val ca = cos(a); val sa = sin(a); val cb = cos(b); val sb = sin(b); to.cubic(cx + rx * (ca - t * sa), cy + ry * (sa + t * ca), cx + rx * (cb + t * sb), cy + ry * (sb - t * cb), if (i == n - 1) x1 else cx + rx * cb, if (i == n - 1) y1 else cy + ry * sb) }
  }
}
