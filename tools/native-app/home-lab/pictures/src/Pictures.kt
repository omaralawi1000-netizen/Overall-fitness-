package dev.aven2.home.lab

import dev.aven2.home.land.Gl
import dev.aven2.home.land.Land
import dev.aven2.home.land.LandInput
import dev.aven2.home.land.LandLook
import dev.aven2.home.land.Pic
import java.awt.image.BufferedImage
import java.io.File
import java.nio.ByteBuffer
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import org.json.JSONObject
import javax.imageio.ImageIO

private fun pic(f: File): Pic {
  val im = ImageIO.read(f) ?: error("can't read $f"); val w = im.width; val h = im.height; val b = ByteBuffer.allocateDirect(w * h * 4); val px = IntArray(w); val r = im.raster; val n = r.numBands; val row = IntArray(w * n)
  for (y in 0 until h) if (r.sampleModel.dataType == 0 && im.type != BufferedImage.TYPE_BYTE_INDEXED && im.type != BufferedImage.TYPE_BYTE_BINARY) {   // as the file has it: Java would bend plain grey pictures on the way to colour
    r.getPixels(0, y, w, 1, row); for (x in 0 until w) for (c in 0..3) b.put((if (c == 3) (if (n == 4) row[x * n + 3] else 255) else row[x * n + (if (n < 3) 0 else c)]).toByte())
  } else { im.getRGB(0, y, w, 1, px, 0, w); for (p in px) b.put((p shr 16).toByte()).put((p shr 8).toByte()).put(p.toByte()).put((p ushr 24).toByte()) }
  b.flip(); return Pic(w, h, b)
}

/** What the shaders were told here against what the sketch told its own (sketch-pictures.cjs wrote it down). */
private fun compare(land: Land, told: JSONObject) {
  for (n in told.keys()) {
    val a = told.getJSONArray(n); val b = land.u.told(n); if (b == null) { println("  $n: not told, sketch ${a.toString().take(80)}"); continue }
    val worst = (0 until min(a.length(), b.size)).maxByOrNull { abs(a.getDouble(it) - b[it]) / max(1.0, abs(a.getDouble(it))) } ?: continue; val x = a.getDouble(worst)
    if (a.length() != b.size || abs(x - b[worst]) > 2e-3 * max(0.05, abs(x))) println("  $n[$worst]: ${b[worst]}, sketch $x" + if (a.length() != b.size) " (${b.size} numbers, sketch ${a.length()})" else "")
  }
}

/** pictures <the sketch's www folder> <where to put them> <width> <height> <pixels a point> <place:sun[:azimuth[:hour]]> ... */
fun main(a: Array<String>) {
  val (www, out) = a; val w = a[2].toInt(); val h = a[3].toInt(); val d = a[4].toFloat(); val dir = File(System.getProperty("land")); val gl = DeskGl()
  println(gl.getString(Gl.RENDERER)); File(out).mkdirs()
  val type = DeskType(File(System.getProperty("fonts"))); val look = LandLook(File(dir, "land.vert").readText(), File(dir, "land.frag").readText(), File(dir, "places.json").readText())
  val land = Land(gl, look, { pic(File(www, it)) }, type, null, { it.run() }); land.size(w, h, w / d, d)
  val t = gl.genTexture(); val fb = gl.genFramebuffer(); gl.activeTexture(15); gl.bindTexture(Gl.TEX2D, t); gl.texStorage2D(Gl.TEX2D, 1, Gl.RGBA8, w, h); gl.bindFramebuffer(Gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(Gl.COLOR0, t)
  val input = LandInput().apply { sceneMs = 1798113600000.0 }
  for (s in a.drop(5)) {
    val q = s.split(':'); val i = look.places.indexOfFirst { it.prefix == q[0] }
    land.still = Land.Still(i, q[1].toFloat(), q.getOrNull(2)?.toFloat() ?: 220f, moonEl = -10f, hour = q.getOrNull(3)?.toFloat() ?: 12f, aurora = 0f, season = 0)
    val told = File(System.getProperty("sketch", "-"), "${s.replace(':', '_')}.json").takeIf { it.exists() }?.let { JSONObject(it.readText()).getJSONObject("told") }
    told?.keys()?.forEach { n -> input.set(n, told.getJSONArray(n).let { a -> FloatArray(a.length()) { a.getDouble(it).toFloat() } }) }
    val t0 = System.nanoTime(); var n = 0; do { land.frame(n * 16.0, input, fb) } while (land.shown != i && ++n < 50); check(land.shown == i) { "nothing drawn" }
    gl.finish(); val e = gl.getError(); val b = ByteBuffer.allocateDirect(w * h * 4); gl.bindFramebuffer(Gl.FRAMEBUFFER, fb); gl.readPixels(0, 0, w, h, b)
    val im = BufferedImage(w, h, BufferedImage.TYPE_INT_RGB); for (y in 0 until h) for (x in 0 until w) { val o = ((h - 1 - y) * w + x) * 4; im.setRGB(x, y, (b.get(o).toInt() and 255 shl 16) or (b.get(o + 1).toInt() and 255 shl 8) or (b.get(o + 2).toInt() and 255)) }
    ImageIO.write(im, "png", File(out, "${s.replace(':', '_')}.png")); println("$s ${(System.nanoTime() - t0) / 1000000} ms, error $e"); told?.let { compare(land, it) }
  }
}
