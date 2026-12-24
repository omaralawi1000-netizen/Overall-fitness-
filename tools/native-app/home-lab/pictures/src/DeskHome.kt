package dev.aven2.home.lab

import dev.aven2.home.land.LandInput
import dev.aven2.home.land.LandLook
import dev.aven2.home.land.Sheet
import dev.aven2.home.stage.Frame
import dev.aven2.home.stage.Panes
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
import org.jetbrains.skia.Rect
import org.jetbrains.skia.RuntimeEffect
import org.jetbrains.skia.RuntimeShaderBuilder
import org.jetbrains.skia.SamplingMode
import org.jetbrains.skia.Shader
import java.io.File

/** Home whole, on a computer: the app's own stage, glass, words and widgets, laid over a picture of the land. */
class DeskHome(look: LandLook, type: DeskType, assets: File, private val data: String) {
  private val kit = DeskKit(Look(File(assets, "look/look.json").readText()), File(assets, "look/shapes.json").readText(), File(assets, "fonts/geist.ttf")); val home = HomeScreen(kit, look, type); private val pen = Pen(kit)
  private val glass: Map<String, RuntimeEffect>
  init { val (common, parts) = File(assets, "glass/glass.agsl").readText().split("//# ").let { it[0] to it.drop(1) }; glass = parts.associate { it.substringBefore(':') to RuntimeEffect.makeForShader(common + it.substringAfter('\n')) } }
  private var t = 0.0; private var wall = 0.0

  fun set(place: String, hour: Double, w: Int, h: Int, d: Float) {
    val o = org.json.JSONObject(data); o.put("place", place); val now = if (hour < 10) 0 else if (hour < 14) 1 else if (hour < 17.5) 2 else if (hour < 21.5) 3 else 4; o.put("now", now); o.getJSONArray("moments").getJSONObject(now).put("hour", hour)
    wall = o.getDouble("base") + hour * 3600e3; home.set(Frame(w / d, h / d, d), o.toString())
  }
  fun run(ms: Int) { repeat(ms / 8) { t += 8.0; wall += 8.0; home.tick(t, wall) } }
  fun tell(o: LandInput, d: Float, glass: Boolean) = home.tell(o, d, t, glass)

  private fun image(rgba: ByteArray, w: Int, h: Int) = Image.makeRaster(ImageInfo(w, h, ColorType.RGBA_8888, ColorAlphaType.OPAQUE), rgba, w * 4)
  /** land, behind: rows from the top, four bytes a pixel. */
  fun draw(land: ByteArray, w: Int, h: Int, behind: ByteArray, sheet: Sheet, d: Float, to: File) {
    val bm = Bitmap().apply { allocPixels(ImageInfo(w, h, ColorType.RGBA_8888, ColorAlphaType.PREMUL)) }; val c = Canvas(bm); c.drawImage(image(land, w, h), 0f, 0f)
    val under = image(behind, sheet.width, sheet.height).makeShader(FilterTileMode.CLAMP, FilterTileMode.CLAMP, SamplingMode.LINEAR); val all = Rect.makeWH(w.toFloat(), h.toFloat()); val p = home.panes
    fun lay(name: String, rect: Rect = all, tell: (Panes.Told) -> Unit) { val b = RuntimeShaderBuilder(glass.getValue(name)); tell { n, v -> b.uniform(n, v) }; b.child("behind", under); c.drawRect(rect, Paint().apply { shader = b.makeShader() }) }
    fun put(q: Piece) { if (q.o <= 0.004f) return; c.save(); c.scale(d, d); pen.board = DeskBoard(c); pen.density = d; pen.all = q.o; pen.board.move(q.x, q.y); if (q.size != 1f) pen.board.scale(q.size); q.draw(pen); c.restore() }
    lay("shade") { p.shade(it, sheet) }; if (p.liquid) lay("many") { p.many(it, sheet) }; for (i in (if (p.liquid) p.widgetsN else 0) until p.n) lay("one") { p.one(i, it, sheet) }
    val open = home.widgets.opened; for (q in home.words.below) put(q); DeskBoard(c).melt(w.toFloat(), 0f, -1f, home.edge * d, (home.edge + HomeScreen.FADE) * d) { for (f in home.faces) if (f.cell !== open) put(f) }; lay("bar") { p.bar(it, sheet) }; put(home.words.top)
    if (p.over) { lay("shade") { p.overShade(it, sheet) }; lay("one") { p.over(it, sheet) }; val b = p.overBox; c.save(); c.clipRRect(org.jetbrains.skia.RRect.makeXYWH(b[0] - b[2], b[1] - b[3], 2 * b[2], 2 * b[3], p.overForm[0]), true); DeskBoard(c).melt(w.toFloat(), home.pageTop * d, (home.pageTop + 18) * d, home.pageEnd * d, (home.pageEnd + HomeScreen.FADE) * d) { for (g in home.pages) put(g); for (f in home.faces) if (f.cell === open) put(f) }; c.restore(); put(home.close); put(home.span) }
    to.writeBytes(Image.makeFromBitmap(bm).encodeToData(EncodedImageFormat.PNG)!!.bytes)
  }
}
