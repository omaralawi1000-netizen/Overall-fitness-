package dev.aven2.home.lab

import dev.aven2.home.land.LandInput
import dev.aven2.home.land.LandLook
import dev.aven2.home.land.Sheet
import dev.aven2.home.stage.Frame
import dev.aven2.home.stage.Heap
import dev.aven2.home.stage.NoteTold
import dev.aven2.home.stage.Panes
import dev.aven2.home.stage.Widgets
import dev.aven2.home.ui.HomeScreen
import dev.aven2.home.ui.Look
import dev.aven2.home.ui.Pen
import dev.aven2.home.ui.Piece
import org.jetbrains.skia.Bitmap
import org.jetbrains.skia.Canvas
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorType
import org.jetbrains.skia.EncodedImageFormat
import org.jetbrains.skia.FilterTileMode
import org.jetbrains.skia.Image
import org.jetbrains.skia.ImageInfo
import org.jetbrains.skia.Paint
import org.jetbrains.skia.RRect
import org.jetbrains.skia.Rect
import org.jetbrains.skia.RuntimeEffect
import org.jetbrains.skia.RuntimeShaderBuilder
import org.jetbrains.skia.SamplingMode
import org.jetbrains.skia.Shader
import java.io.File
import kotlin.math.max

/** Home whole, on a computer: the app's own stage, glass, words and widgets, laid over a picture of the land. */
class DeskHome(look: LandLook, type: DeskType, assets: File, private var data: String) {
  private val kit = DeskKit(Look(File(assets, "look/look.json").readText()), File(assets, "look/shapes.json").readText(), File(assets, "fonts/geist.ttf")); val home = HomeScreen(kit, look, type, File(assets, "look/digits.json").readText()); private val pen = Pen(kit)
  private val glass: Map<String, RuntimeEffect>
  init { val (common, parts) = File(assets, "glass/glass.agsl").readText().split("//# ").let { it[0] to it.drop(1) }; glass = parts.associate { it.substringBefore(':') to RuntimeEffect.makeForShader(common + it.substringAfter('\n')) } }
  private var t = 0.0; private var wall = 0.0; private var fx = 0f; private var fy = 0f; var kept = ""; init { home.onKeep = { kept = it }; val far = org.json.JSONObject(data).optJSONObject("far"); home.onOpen = { id -> home.far(id, far?.optJSONObject(id)) } }
  /** A finger; it takes 160 ms to where it moves, as a real one does. */
  fun finger(how: String, x: Float, y: Float) {
    when (how) { "move" -> { val x0 = fx; val y0 = fy; for (i in 1..20) { run(8); fx = x0 + (x - x0) * i / 20; fy = y0 + (y - y0) * i / 20; home.move(fx, fy, t) } }; "tap" -> { home.down(x, y, t); fx = x; fy = y; run(64); println("tap: ${lift()}") }; else -> { fx = x; fy = y; home.down(x, y, t) } }
  }
  fun act(id: String, by: Int) = home.read.act(id, by, t).also { run(1200) } ?: home.read.goOn(t).also { run(1200) }
  fun lift() = home.lift(fx, fy, t)
  fun note(q: NoteTold) = home.note(q, t)

  val midnight get() = org.json.JSONObject(data).getDouble("base")
  fun set(place: String, hour: Double, w: Int, h: Int, d: Float) {
    val o = org.json.JSONObject(data); o.put("place", place); val now = if (o.has("key")) o.getInt("now") else if (hour < 10) 0 else if (hour < 14) 1 else if (hour < 17.5) 2 else if (hour < 21.5) 3 else 4; o.put("now", now); if (!o.has("key")) o.getJSONArray("moments").getJSONObject(now).put("hour", hour)   // a real day (key) knows its own
    wall = o.getDouble("base") + hour * 3600e3; frame = Frame(w / d, h / d, d, System.getProperty("top")?.toFloat() ?: 0f); home.set(frame!!, o.toString())
  }
  private var frame: Frame? = null
  /** The day once more, with something new in it. */
  fun told(json: String) { val place = home.stage.place.prefix; data = json; home.set(frame!!, org.json.JSONObject(json).put("place", place).toString()) }
  fun run(ms: Int) { repeat(ms / 8) { t += 8.0; wall += 8.0; home.tick(t, wall) } }
  fun tell(o: LandInput, d: Float, glass: Boolean) = home.tell(o, d, t, glass)

  private fun image(rgba: ByteArray, w: Int, h: Int) = Image.makeRaster(ImageInfo(w, h, ColorType.RGBA_8888, ColorAlphaType.OPAQUE), rgba, w * 4)
  /** land, behind: rows from the top, four bytes a pixel. */
  fun draw(land: ByteArray, w: Int, h: Int, behind: ByteArray, sheet: Sheet, d: Float, to: File) {
    val bm = Bitmap().apply { allocPixels(ImageInfo(w, h, ColorType.RGBA_8888, ColorAlphaType.PREMUL)) }; val c = Canvas(bm); c.drawImage(image(land, w, h), 0f, 0f); val all = Rect.makeWH(w.toFloat(), h.toFloat()); val p = home.panes; if (p.darker > 0f) c.drawRect(all, Paint().apply { color = (p.darker * 255).toInt() shl 24 })
    val under = image(behind, sheet.width, sheet.height).makeShader(FilterTileMode.CLAMP, FilterTileMode.CLAMP, SamplingMode.LINEAR); val top = home.widgets.onTop; val lead = home.widgets.lead; val open = home.widgets.openedIn; val hem = DeskBoard(c); val weighs = home.widgets.weigh.cell?.let { home.faces[it.id] }
    fun lay(name: String, rect: Rect = all, tell: (Panes.Told) -> Unit) { val b = RuntimeShaderBuilder(glass.getValue(name)); tell { n, v -> b.uniform(n, v) }; b.child("behind", under); c.drawRect(rect, Paint().apply { shader = b.makeShader() }) }
    fun one(q: Heap, i: Int) = lay("one") { p.one(q, i, it, sheet) }
    fun stands(q: Heap) { if (q.n > 0) { lay("shade") { p.shadeOf(q, it, sheet) }; for (i in q.n - 1 downTo 0) one(q, i) } }
    fun put(q: Piece) { if (q.o <= 0.004f) return; c.save(); c.scale(d, d); pen.board = DeskBoard(c); pen.density = d; pen.all = q.o; pen.board.move(q.x, q.y); if (!q.from.isNaN()) c.clipRect(Rect.makeLTRB(q.from, -2000f, max(q.from, q.to), 2000f)); if (q.size != 1f) pen.board.scale(q.size); q.draw(pen); c.restore() }
    fun cut(r: Float, draw: () -> Unit) { val b = home.widgets.over; c.save(); c.clipRRect(RRect.makeXYWH(b[0] * d, b[1] * d, b[2] * d, b[3] * d, r * d), true); draw(); c.restore() }
    lay("shade") { p.shade(it, sheet) }; if (p.liquid) lay("many") { p.many(it, sheet) }; for (i in p.list.n - 1 downTo (if (p.liquid) p.listN else 0)) one(p.list, i)
    for (q in home.words.below) put(q); hem.melt(w.toFloat(), 0f, -1f, home.edge * d, (home.edge + HomeScreen.FADE) * d) { for (f in home.faces.values) if (f.cell == null || (f.cell !== open && f.cell !== lead && f !== weighs)) put(f); for (f in home.dots) put(f); put(home.addRow) }
    stands(p.hand); if (lead != null) { val face = { hem.melt(w.toFloat(), 0f, -1f, home.edge * d, (home.edge + HomeScreen.FADE) * d) { home.faces[lead.id]?.let { put(it) } } }; if (lead === home.widgets.cells.flying) cut(30f) { put(home.tray); face() } else face() }; lay("bar") { p.bar(it, sheet) }; for (q in home.onBar) put(q); stands(p.over)
    if (top == Widgets.PAGE) { cut(home.widgets.corner) { hem.melt(w.toFloat(), home.pageTop * d, (home.pageTop + 18) * d, home.pageEnd * d, (home.pageEnd + HomeScreen.FADE) * d) { for (q in home.onPage) put(q) } }; for (q in home.overPage) put(q) } else if (top == Widgets.TRAY) cut(30f) { put(home.tray) } else if (top == Widgets.WEIGH) { weighs?.let { put(it) }; put(home.weigh) }; put(home.plus)
    stands(p.note); put(home.note); if (p.small.n > 0) { val a = p.smallDark; if (a > 0f) c.drawRect(all, Paint().apply { color = (a * 255).toInt() shl 24 }); stands(p.small) }; put(home.small); put(home.small.digits)
    to.writeBytes(Image.makeFromBitmap(bm).encodeToData(EncodedImageFormat.PNG)!!.bytes)
  }
}
