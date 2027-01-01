package dev.aven2.home.land

import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executor
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** A picture taken out of its file: four bytes a pixel, top row first. */
class Pic(val w: Int, val h: Int, val rgba: ByteBuffer, val free: () -> Unit = {})
/** Where the pictures of the places are. Called away from the drawing. */
fun interface PicSource { fun open(name: String): Pic }

class Tex(val id: Int, val w: Int, val h: Int, val skyline: FloatArray? = null, /** The same, finely: its very edge (RIDGE columns); where the number stands in front of the water and behind the rocks, those rocks' (1: none there). */ val ridge: FloatArray? = null)

/** The pictures of one place, on the chip. */
class PlaceTex(val place: Place) {
  lateinit var dawn: Tex; lateinit var day: Tex; lateinit var dusk: Tex; lateinit var depth: Tex; lateinit var mask: Tex; lateinit var axis: Tex; lateinit var grad: Tex; lateinit var night: Tex
  var nplate: Tex? = null; var sky: Tex? = null; val codeClouds get() = place.sky.isNotEmpty() && sky == null
  val aspect get() = day.w.toFloat() / day.h
}

/** Brings the pictures in: unpacked on another thread, laid on the chip a strip at a time, so loading the next place is never felt. */
class PictureLoader(private val gl: Gl, private val src: PicSource, private val worker: Executor) {
  enum class Kind { PHOTO, MASK, AXIS, NEAREST, LINEAR, SKY }
  private class Job(val name: String, val kind: Kind, val pic: Pic, val done: (Tex) -> Unit, val low: FloatArray?, val edge: FloatArray?, val fix: ((Pic) -> Unit)?) { var tex = 0; var y = 0 }
  private val arrived = ConcurrentLinkedQueue<() -> Unit>(); private val queue = ArrayDeque<Job>()
  private val asked = AtomicInteger()
  /** Pictures that were asked for and don't lie on the chip yet. */
  val brings get() = asked.get() > 0
  /** Goes up with every picture that is laid down. */
  var laid = 0; private set
  private fun off(what: () -> Unit) { asked.decrementAndGet(); laid++; what() }

  fun load(name: String, kind: Kind, fix: ((Pic) -> Unit)? = null, failed: () -> Unit = {}, rocks: Boolean = false, done: (Tex) -> Unit) { asked.incrementAndGet(); worker.execute {
    try {
      val p = src.open(name).let { if (kind == Kind.AXIS) Noise.under(it) else it }; fix?.invoke(p); val low = if (kind == Kind.MASK) skyline(p) else null; val edge = if (kind == Kind.MASK) ridge(p, rocks) else null
      arrived.add { queue.addLast(Job(name, kind, p, done, low, edge, fix)) }
    } catch (e: Exception) { arrived.add { off(failed) } }
  } }

  /** room: how many bytes this frame may carry. */
  fun step(room0: Int) {
    var room = room0; if (room > 0) later?.let { later = null; it() }; while (true) (arrived.poll() ?: break)()
    while (queue.isNotEmpty() && room > 0) {
      val j = queue.first(); val w = j.pic.w; val h = j.pic.h; val near = j.kind == Kind.NEAREST || j.kind == Kind.AXIS; val mip = !near && j.kind != Kind.LINEAR
      gl.activeTexture(15)   // a spare unit; every draw binds its own first
      if (j.tex == 0) {
        j.tex = gl.genTexture(); gl.bindTexture(Gl.TEX2D, j.tex); gl.texStorage2D(Gl.TEX2D, if (mip) levels(w, h) else 1, Gl.RGBA8, w, h)
        params(Gl.TEX2D, if (mip) Gl.LINEAR_MIPMAP_LINEAR else if (near) Gl.NEAREST else Gl.LINEAR, if (near) Gl.NEAREST else Gl.LINEAR,
          if (j.kind == Kind.SKY) Gl.REPEAT else if (j.kind == Kind.PHOTO) Gl.MIRROR else Gl.CLAMP, if (j.kind == Kind.PHOTO) Gl.MIRROR else Gl.CLAMP)
      } else gl.bindTexture(Gl.TEX2D, j.tex)
      if (j.y < h) {
        val n = min(h - j.y, max(32, room / (w * 4))); j.pic.rgba.position(j.y * w * 4)
        gl.texSubImage2D(Gl.TEX2D, 0, j.y, w, n, Gl.RGBA, Gl.UNSIGNED_BYTE, j.pic.rgba); j.y += n; room -= n * w * 4
        if (mip || j.y < h) continue
      } else if (mip) { gl.generateMipmap(Gl.TEX2D); room -= w * h }
      queue.removeFirst(); j.pic.free(); off { j.done(Tex(j.tex, w, h, j.low, j.edge)) }
    }
  }

  /** One picture of several strips below each other, each a layer, of which two channels count. Unpacked elsewhere, laid down a strip at a time. */
  fun strips(name: String, high: Int, failed: () -> Unit, done: (Int) -> Unit) { asked.incrementAndGet(); worker.execute {
    try {
      val p = src.open(name); val n = p.h / high; val two = ByteBuffer.allocateDirect(p.w * p.h * 2); for (i in 0 until p.w * p.h) { two.put(p.rgba.get(i * 4)); two.put(p.rgba.get(i * 4 + 1)) }; val w = p.w; p.free(); var id = 0
      fun lay(k: Int) {
        gl.activeTexture(15); if (k == 0) { id = gl.genTexture(); gl.bindTexture(Gl.TEX_ARRAY, id); gl.texStorage3D(Gl.TEX_ARRAY, levels(w, high) - 2, Gl.RG8, w, high, n); params(Gl.TEX_ARRAY, Gl.LINEAR_MIPMAP_LINEAR, Gl.LINEAR, Gl.REPEAT, Gl.CLAMP) } else gl.bindTexture(Gl.TEX_ARRAY, id)
        if (k == n) { gl.generateMipmap(Gl.TEX_ARRAY); off { done(id) }; return }; two.position(k * w * high * 2); gl.texSubImage3D(Gl.TEX_ARRAY, 0, 0, k, w, high, 1, Gl.RG, Gl.UNSIGNED_BYTE, two); later = { lay(k + 1) }
      }
      arrived.add { lay(0) }
    } catch (e: Exception) { arrived.add { off(failed) } }
  } }
  private var later: (() -> Unit)? = null

  fun place(p: Place, sky: (String, (Tex?) -> Unit) -> Unit, failed: () -> Unit, done: (PlaceTex) -> Unit) {
    val t = PlaceTex(p); var left = 8 + (if (p.nightPlate) 1 else 0) + (if (p.sky.isNotEmpty()) 1 else 0); var lost = false
    fun got() { if (--left == 0 && !lost) done(t) }
    fun part(name: String, kind: Kind, fix: ((Pic) -> Unit)? = null, put: (Tex) -> Unit) = load("${p.prefix}_$name", kind, fix, { if (!lost) { lost = true; failed() } }, p.stand.behind > 0) { put(it); got() }
    part("dawn.jpg", Kind.PHOTO) { t.dawn = it }; part("day.jpg", Kind.PHOTO) { t.day = it }; part("dusk.jpg", Kind.PHOTO) { t.dusk = it }
    part("depth.jpg", Kind.PHOTO, p.trunk?.let { { pic: Pic -> trunk(pic, it) } }) { t.depth = it }
    part("mask.png", Kind.MASK, p.solid?.let { { pic: Pic -> solid(pic, it) } }) { t.mask = it }
    part("axis.png", Kind.AXIS) { t.axis = it }; part("skygrad.png", Kind.LINEAR) { t.grad = it }; part("night.png", Kind.LINEAR) { t.night = it }
    if (p.nightPlate) part("nightplate.jpg", Kind.PHOTO) { t.nplate = it }
    if (p.sky.isNotEmpty()) sky(p.sky) { t.sky = it; got() }   // no sky: the clouds in code stand in
  }

  fun params(target: Int, min: Int, mag: Int, s: Int, t: Int) { gl.texParameteri(target, Gl.MIN_FILTER, min); gl.texParameteri(target, Gl.MAG_FILTER, mag); gl.texParameteri(target, Gl.WRAP_S, s); gl.texParameteri(target, Gl.WRAP_T, t) }

  companion object {
    fun levels(w: Int, h: Int) = 32 - Integer.numberOfLeadingZeros(max(w, h))
    /** Where the land begins in each column (from the top, 0 to 1), out of the mask made 32 times smaller. */
    private fun skyline(p: Pic): FloatArray {
      val w = max(1, p.w shr 5); val h = max(1, p.h shr 5); val out = FloatArray(w); val b = p.rgba
      for (x in 0 until w) { var y = 0
        while (y < h) { var s = 0; for (v in 0 until 32 step 4) for (u in 0 until 32 step 4) s += b.get((min(p.h - 1, y * 32 + v) * p.w + min(p.w - 1, x * 32 + u)) * 4).toInt() and 255; if (s < 128 * 64) break; y++ }
        out[x] = y.toFloat() / h }
      return out
    }
    const val RIDGE = 360
    /** The first point of land from the top in each of so many columns, 0 to 1. rocks: water isn't land. */
    private fun ridge(p: Pic, rocks: Boolean) = FloatArray(RIDGE) { i ->
      val x = (((i + 0.5f) / RIDGE) * p.w).toInt(); fun at(y: Int, c: Int) = p.rgba.get((y * p.w + x) * 4 + c).toInt() and 255
      fun sky(y: Int) = at(y, 0) + (if (rocks) at(y, 1) else 0) >= 128
      var y = 0; while (y < p.h && sky(y)) y += 8; y = min(y, p.h - 1); while (y > 0 && !sky(y - 1)) y--; y.toFloat() / p.h
    }
    /** A near trunk whose upper half the depth picture put far away, so the mist lay over it like a pale patch. */
    private fun trunk(p: Pic, t: FloatArray) {
      val n = (t[4] * p.w).roundToInt(); var y = 0
      while (y + 16 <= t[5] * p.h) { val k = (y + 8f) / p.h - 0.5f; val x0 = ((t[0] + t[1] * k + t[2] * k * k + t[3] * k * k * k) * p.w).roundToInt()
        for (v in y until y + 16) for (x in max(0, x0) until min(p.w, x0 + n)) for (c in 0..3) p.rgba.put((v * p.w + x) * 4 + c, t[6].toInt().toByte()); y += 16 }
    }
    /** A spot inside the rock that the mask took for water: the sun glittered through it like a hole. */
    private fun solid(p: Pic, r: FloatArray) { for (y in (r[1] * p.h).roundToInt() until (r[3] * p.h).roundToInt()) for (x in (r[0] * p.w).roundToInt() until (r[2] * p.w).roundToInt()) for (c in 0..3) p.rgba.put((y * p.w + x) * 4 + c, if (c == 3) -1 else 0) }
  }
}
