package dev.aven2.home.land

import java.nio.ByteBuffer
import kotlin.math.roundToInt

/**
 * The soft noise clouds, waves and mist are made of, worked out once: 256 by 256 numbers, each kept with its neighbours to the right,
 * below and across, so the chip finds the four it needs with one look (vn in land.frag). It lies under the one row of a place's axis picture.
 */
internal object Noise {
  private const val N = 256
  private val made: ByteArray by lazy { val h = FloatArray(N * N) { one(it % N, it / N) }; ByteArray(N * N * 4).also { b -> for (y in 0 until N) for (x in 0 until N) { val x1 = (x + 1) % N; val y1 = (y + 1) % N; val o = (y * N + x) * 4; b[o] = byte(h[y * N + x]); b[o + 1] = byte(h[y * N + x1]); b[o + 2] = byte(h[y1 * N + x]); b[o + 3] = byte(h[y1 * N + x1]) } } }
  private fun byte(v: Float) = (v * 255).roundToInt().toByte()
  private fun part(v: Float) = v - kotlin.math.floor(v)
  /** h12 of the shaders, number for number. */
  private fun one(x: Int, y: Int): Float { val a = part(x * 0.1031f); val b = part(y * 0.1031f); val c = a; val d = a * (b + 33.33f) + b * (c + 33.33f) + c * (a + 33.33f); return part((a + d + b + d) * (c + d)) }
  /** The same picture with the noise under it. */
  fun under(p: Pic): Pic {
    require(p.w >= N && p.h == 1) { "an axis picture of ${p.w} by ${p.h}" }; val b = ByteBuffer.allocateDirect(p.w * (N + 1) * 4); for (i in 0 until p.w * 4) b.put(i, p.rgba.get(i)); for (y in 0 until N) { b.position((y + 1) * p.w * 4); b.put(made, y * N * 4, N * 4) }; b.position(0); p.free(); return Pic(p.w, N + 1, b)
  }
}
