package dev.aven2.home.land

import kotlin.math.ceil
import kotlin.math.floor

/** Cuts the screen into what has to be finished with care and what lies unseen under glass, in whole pixels. */
internal class Holes {
  private val at = IntArray(4 * LandInput.HOLES); private val ys = IntArray(2 * LandInput.HOLES + 2); private val order = IntArray(LandInput.HOLES); private var n = 0; private var w = 0; private var h = 0

  fun set(o: LandInput, w: Int, h: Int) {
    this.w = w; this.h = h; n = 0
    for (i in 0 until o.holeN) {
      val q = n * 4; val f = o.holes; at[q] = ceil(f[i * 4]).toInt().coerceIn(0, w); at[q + 1] = ceil(f[i * 4 + 1]).toInt().coerceIn(0, h); at[q + 2] = floor(f[i * 4 + 2]).toInt().coerceIn(0, w); at[q + 3] = floor(f[i * 4 + 3]).toInt().coerceIn(0, h)
      if (at[q + 2] > at[q] && at[q + 3] > at[q + 1]) n++
    }
  }
  /** Every part of the screen outside them, once: x, y from the top, width, height. */
  fun around(draw: (Int, Int, Int, Int) -> Unit) {
    var k = 0; ys[k++] = 0; ys[k++] = h; for (i in 0 until n) { ys[k++] = at[i * 4 + 1]; ys[k++] = at[i * 4 + 3] }; ys.sort(0, k)
    for (j in 1 until k) {
      val y0 = ys[j - 1]; val y1 = ys[j]; if (y1 <= y0) continue
      var m = 0; for (i in 0 until n) if (at[i * 4 + 1] <= y0 && at[i * 4 + 3] >= y1) { var p = m++; while (p > 0 && at[order[p - 1] * 4] > at[i * 4]) { order[p] = order[p - 1]; p-- }; order[p] = i }   // those across this strip, from the left
      var x = 0; for (p in 0 until m) { val i = order[p] * 4; if (at[i] > x) draw(x, y0, at[i] - x, y1 - y0); x = maxOf(x, at[i + 2]) }; if (x < w) draw(x, y0, w - x, y1 - y0)
    }
  }
  fun each(draw: (Int, Int, Int, Int) -> Unit) { for (i in 0 until n) draw(at[i * 4], at[i * 4 + 1], at[i * 4 + 2] - at[i * 4], at[i * 4 + 3] - at[i * 4 + 1]) }
  companion object {
    /** What is drawn in them: the place as it is, soft, for the one picture in which glass that jumps away may let it be seen. */
    const val UNDER = "#version 300 es\nprecision highp float; uniform sampler2D uScene; uniform vec2 uRes; uniform float uSkL; out vec4 o;\nvoid main() { o = vec4(textureLod(uScene, gl_FragCoord.xy / uRes, 3.0 + uSkL).rgb, 1.0); }\n"
  }
}
