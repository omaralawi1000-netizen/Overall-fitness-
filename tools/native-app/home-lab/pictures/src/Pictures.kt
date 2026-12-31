package dev.aven2.home.lab

import dev.aven2.home.land.Gl
import dev.aven2.home.land.Land
import dev.aven2.home.land.LandInput
import dev.aven2.home.land.LandLook
import dev.aven2.home.land.Pic
import dev.aven2.home.land.Sheet
import dev.aven2.home.land.Sky
import dev.aven2.home.stage.DayPlan
import dev.aven2.home.stage.Frame
import dev.aven2.home.stage.HomeStage
import dev.aven2.home.stage.Moment
import dev.aven2.home.stage.NoteTold
import dev.aven2.home.ui.Look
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

/** What was just drawn, from its top row down. */
private fun read(gl: Gl, fb: Int, w: Int, h: Int): ByteArray {
  gl.finish(); val b = ByteBuffer.allocateDirect(w * h * 4); gl.bindFramebuffer(Gl.FRAMEBUFFER, fb); gl.readPixels(0, 0, w, h, b); val out = ByteArray(w * h * 4)
  for (y in 0 until h) { b.position((h - 1 - y) * w * 4); b.get(out, y * w * 4, w * 4) }; return out
}
private fun save(gl: Gl, fb: Int, w: Int, h: Int, to: File) {
  gl.finish(); val b = ByteBuffer.allocateDirect(w * h * 4); gl.bindFramebuffer(Gl.FRAMEBUFFER, fb); gl.readPixels(0, 0, w, h, b)
  val im = BufferedImage(w, h, BufferedImage.TYPE_INT_RGB); fun c(o: Int) = b.get(o).toInt() and 255
  for (y in 0 until h) for (x in 0 until w) { val o = ((h - 1 - y) * w + x) * 4; im.setRGB(x, y, (c(o) shl 16) or (c(o + 1) shl 8) or c(o + 2)) }
  ImageIO.write(im, "png", to)
}

/** The sketch's made-up day at this hour, on this app's own stage: what it tells the land. */
private fun stand(look: LandLook, style: Look, type: DeskType, place: Int, hour: Float, w: Int, h: Int, d: Float, list: Float, input: LandInput, told: JSONObject?) {
  val now = if (hour < 10) 0 else if (hour < 14) 1 else if (hour < 17.5) 2 else if (hour < 21.5) 3 else 4; val base = 1798066800000.0   // Thursday 24 December, midnight in Denmark
  val m = listOf(Moment("7:40", "min", "slept"), Moment(if (now > 1) "92" else "112", "g", if (now > 1) "protein\neaten" else "protein\nleft today"), Moment("65", "kg", "rows,\n8 reps"), Moment(if (now > 3) "150" else "58", "g", if (now > 3) "protein,\ngoal met" else if (now < 3) "protein left\nafter lunch" else "protein\nleft today"), Moment(if (hour > 23) "7:00" else "7:30", "min", if (hour > 23) "until\n06:30" else "sleep\nplanned"))
  val hours = doubleArrayOf(6.5, 12.0, 15 + 1 / 3.0, 19.0, 23.0); hours[now] = hour.toDouble()
  val s = HomeStage(look, style, type); val f = Frame(w / d, h / d, d); s.set(f, look.places[place], DayPlan(base, now, hours, m, 56.2f, 10.2f), floatArrayOf(0f, 300f, 560f))
  if (list > 0) s.list.at(list); var t = 0.0; repeat(400) { t += 16.0; s.tick(t, base + hour * 3600e3) }; s.tell(input, d, t); println("  sun ${s.elev}, number ${s.number.foot} at ${s.number.size}, strips ${input.stripN}")
  told?.optJSONArray("strips")?.let { a -> for (i in 0 until a.length()) { val q = a.getJSONArray(i); for (j in 0 until q.length()) if (abs(q.getDouble(j) - input.strips[i * 8 + j]) > 0.35) println("  digit $i[$j]: ${input.strips[i * 8 + j]}, sketch ${q.getDouble(j)}") } }
}

/** pictures <the sketch's www folder> <where to put them> <width> <height> <pixels a point> <place:sun[:azimuth[:hour[:how far the widgets are up]]]> ...
 *  -Dwhole: the land is finished under the glass too; -Dbare: the land by itself beside it. With -Dstage the number stands where this app's own stage puts it; without, everything the screen says is taken from the sketch. */
fun main(a: Array<String>) {
  val (www, out) = a; val w = a[2].toInt(); val h = a[3].toInt(); val d = a[4].toFloat(); val dir = File(System.getProperty("land")); val gl = DeskGl()
  println(gl.getString(Gl.RENDERER)); File(out).mkdirs()
  val type = DeskType(File(System.getProperty("fonts"))); val look = LandLook(File(dir, "land.vert").readText(), File(dir, "land.frag").readText(), File(dir, "places.json").readText())
  val land = Land(gl, look, { pic(File(www, it)) }, type, null, { it.run() }); land.size(w, h, w / d, d)
  val t = gl.genTexture(); val fb = gl.genFramebuffer(); gl.activeTexture(15); gl.bindTexture(Gl.TEX2D, t); gl.texStorage2D(Gl.TEX2D, 1, Gl.RGBA8, w, h); gl.bindFramebuffer(Gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(Gl.COLOR0, t)
  val sheet = Sheet(w, h); val sheetFb = gl.genFramebuffer(); gl.bindTexture(Gl.TEX2D, gl.genTexture().also { x -> gl.bindTexture(Gl.TEX2D, x); gl.texStorage2D(Gl.TEX2D, 1, Gl.RGBA8, sheet.width, sheet.height); gl.bindFramebuffer(Gl.FRAMEBUFFER, sheetFb); gl.framebufferTexture2D(Gl.COLOR0, x) })
  val input = LandInput().apply { sceneMs = 1798113600000.0 }
  System.getProperty("home")?.let { f ->   // Home whole: place:sun:azimuth:hour, then what is done one after the other: up=2, day=3, open=steps, close, wait=120 (ms); each "shot=name" is a picture
    val assets = dir.parentFile; var home: DeskHome? = null; var sky = false   // sky: the sun and the moon stand where they really do
    land.onRidge = { i, r -> home?.home?.ridges?.put(i, r) }
    for (s in a.drop(5)) { val k = s.substringBefore('='); val v = s.substringAfter('=', "")
      if (k == "at") { val q = v.split(':'); home = DeskHome(look, type, assets, File(f).readText()).also { it.home.breath = { land.breath } }; home.set(q[0], q[3].toDouble(), w, h, d); home.run(4000); land.still = Land.Still(look.places.indexOfFirst { it.prefix == q[0] }, q[1].toFloat(), q[2].toFloat(), moonEl = -10f, hour = q[3].toFloat(), aurora = 0f, season = 0); continue }
      if (k == "since") { val q = v.split(':'); home = DeskHome(look, type, assets, File(f).readText()).also { it.home.breath = { land.breath } }; home.home.stage.seen = home.midnight + q[2].toDouble() * 3600e3; home.set(q[0], q[1].toDouble(), w, h, d); home.run(8); sky = true; continue }   // since=place:hour:hour he last looked (-24: another day): it has just been opened, its light sets out from then
      val x = home!!; val hs = x.home
      when (k) { "up" -> { hs.stage.rest(v.toInt()); x.run(3000) }; "day" -> { hs.stage.go(v.toInt()); x.run(3000) }; "open" -> { hs.open(hs.widgets.cells.cell(v)!!) }; "close" -> hs.widgets.close(); "wait" -> x.run(v.toInt())
        "down", "move", "tap" -> { val q = if (v.contains(',')) v.split(',').map { it.toFloat() } else hs.widgets.cells.cell(v)!!.box.let { listOf(it[0] + it[2] / 2, it[1] + it[3] / 2) }; x.finger(k, q[0], q[1]) }; "lift" -> println("lift: ${x.lift()}"); "plus" -> { val b = hs.widgets.cells.cell(v)!!.box; x.finger("down", b[0] + b[2] - 28, b[1] + 28); println("plus: ${x.lift()}") }; "small" -> { hs.widgets.small.p.at(v.toFloat()); x.run(8) }; "weigh" -> { hs.widgets.weigh.p.at(v.toFloat()); x.run(8) }   // a real finger: down=steps or down=x,y, then move=x,y, then lift
        "corner" -> { val c = hs.widgets.cells.cell(v)!!; val b = c.box; x.finger("down", if (hs.widgets.cells.cornerLeft(c)) b[0] + 9 else b[0] + b[2] - (if (c.size >= 2) 58 else 9), b[1] + b[3] - 8) }; "edit" -> hs.edit(null, false); "pop" -> { if (v.isNotEmpty()) hs.widgets.cells.pops.add(v) }; "keep" -> println(x.kept); "read" -> hs.read.all().forEach { println("read ${it.id} [${it.kind}${if (it.on) ", on" else ""}] ${it.say} ${it.now} at ${it.x.toInt()},${it.y.toInt()} ${it.w.toInt()}x${it.h.toInt()}") }; "act" -> { val q = v.split('|'); println("act: ${x.act(q[0], q.getOrNull(1)?.toInt() ?: 0)}") }   // read: what the screen reader is told; act=id or act=id|3: chosen there
        "note" -> { val q = v.split('|'); x.note(NoteTold("n", q[0], q.getOrElse(1) { "" }, q.getOrElse(2) { "" }, q.getOrElse(3) { "" }, q.getOrElse(4) { "" }.isEmpty(), 10000.0)) }; "told" -> x.told(File(v).readText())   // what was done: note=title|under it|button|widget|- (nothing was done); told: the day once more, as another file has it
        "list" -> { hs.stage.list.at(v.toFloat()); x.run(8) }; "page" -> { hs.widgets.page.at(v.toFloat()); x.run(8) }; "span" -> { hs.span.on.at(v.toFloat()); x.run(8) }; "roll" -> { hs.widgets.roll.at(v.toFloat()); x.run(8) }
        "fly" -> { val i = look.places.indexOfFirst { it.prefix == v }; repeat(3) { x.tell(input, d, false); land.frame(it * 16.0, input, fb) }; var n = 0; while (land.prepare(i, true, 6_000_000) in 0..1 && ++n < 400) Unit; check(land.prepare(i, true, 6_000_000) == 2) { "$v can't be had" }; hs.stage.fly(look.places[i], System.getProperty("late") == null) }   // off to another place: then wait=1700 is half way
        "pair" -> { x.tell(input, d, false); input.holeN = 0; input.hidden = false; land.holds = true; repeat(2) { land.pair = true; land.frame(0.0, input, fb) }; check(land.paired) { "no pair" } }   // as LandThread does when a page has come to rest over the land: from here on the place itself isn't drawn again
        "shot" -> { repeat(2) { x.tell(input, d, false) }; val i = input.place; if (sky) { val m = home!!.midnight + hs.stage.light.hour * 3600e3; val s = Sky.sun(m, 56.2, 10.2); land.still = Land.Still(i, min(s.el, hs.stage.sunTop), s.az, moonEl = -10f, hour = (hs.stage.light.hour + 24).toFloat() % 24, aurora = 0f, season = 0) }; land.still!!.place = i; if (System.getProperty("whole") != null) { input.holeN = 0; input.hidden = false }; if (System.getProperty("same") != null) { input.guard.fill(0f); input.guard[3] = 0.27f }; var n = 0; do { land.frame(n * 16.0, input, fb) } while ((hs.stage.flight == null && land.shown != i || land.waits) && ++n < 50); val bare = read(gl, fb, w, h); System.getProperty("bare")?.let { save(gl, fb, w, h, File(out, "$v.land.png")) }; land.frost(sheet, sheetFb, hs.panes.soft, home!!.rim)
          x.draw(bare, w, h, read(gl, sheetFb, sheet.width, sheet.height), sheet, d, File(out, "$v.png")); println("$v ${hs.widgets.cells.all.map { "${it.keys} ${it.box.toList()}" }}") }
        else -> error("what is $k") } }
    return
  }
  for (s in a.drop(5)) {
    val q = s.split(':'); val i = look.places.indexOfFirst { it.prefix == q[0] }
    land.still = Land.Still(i, q[1].toFloat(), q.getOrNull(2)?.toFloat() ?: 220f, moonEl = -10f, hour = q.getOrNull(3)?.toFloat() ?: 12f, aurora = 0f, season = 0)
    val all = File(System.getProperty("sketch", "-"), "${s.replace(':', '_')}.json").takeIf { it.exists() }?.let { JSONObject(it.readText()) }; val told = all?.getJSONObject("told"); val own = System.getProperty("stage") != null
    told?.keys()?.forEach { n -> input.set(n, told.getJSONArray(n).let { a -> FloatArray(a.length()) { a.getDouble(it).toFloat() } }) }
    if (own) { stand(look, Look(File(dir.parentFile, "look/look.json").readText()), type, i, q.getOrNull(3)?.toFloat() ?: 12f, w, h, d, q.getOrNull(4)?.toFloat() ?: 0f, input, all); input.guard.fill(0f); input.guard[3] = 0.27f }
    val t0 = System.nanoTime(); var n = 0; do { land.frame(n * 16.0, input, fb) } while (land.shown != i && ++n < 50); check(land.shown == i) { "nothing drawn" }
    if (System.getProperty("clock") != null) { gl.spent.clear(); repeat(7) { land.frame((n + it) * 16.0, input, fb) }; gl.spent.forEach { (k, v) -> println("  %-24s %6.1f ms".format(k, v.sorted()[v.size / 2])) } }
    val name = s.replace(':', '_'); save(gl, fb, w, h, File(out, "$name.png")); println("$s ${(System.nanoTime() - t0) / 1000000} ms, error ${gl.getError()}"); told?.let { compare(land, it) }
    if (System.getProperty("frost") != null) {   // for glass.py: the land without its glass, and what lies behind that glass
      input.boxN[0] = 0f; input.boxN[1] = -1f; input.barA.fill(0f); input.pillM[1] = 0f; land.frame(n * 16.0, input, fb); save(gl, fb, w, h, File(out, "$name.land.png"))
      land.frost(sheet, sheetFb, 26 * (1 - 0.3f * input.light[0]), 5f); save(gl, sheetFb, sheet.width, sheet.height, File(out, "$name.sheet.png"))
    }
  }
}
