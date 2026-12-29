package dev.aven2.home.lab

import dev.aven2.home.ui.Board
import dev.aven2.home.ui.Kit
import dev.aven2.home.ui.Look
import dev.aven2.home.ui.Shape
import dev.aven2.home.ui.TypeStyle
import dev.aven2.home.ui.Words
import org.jetbrains.skia.BlendMode
import org.jetbrains.skia.Canvas
import org.jetbrains.skia.ClipMode
import org.jetbrains.skia.Color4f
import org.jetbrains.skia.FilterBlurMode
import org.jetbrains.skia.FilterTileMode
import org.jetbrains.skia.Font
import org.jetbrains.skia.FontEdging
import org.jetbrains.skia.FontHinting
import org.jetbrains.skia.FontMgr
import org.jetbrains.skia.FontVariation
import org.jetbrains.skia.Gradient
import org.jetbrains.skia.MaskFilter
import org.jetbrains.skia.Paint
import org.jetbrains.skia.PaintMode
import org.jetbrains.skia.PaintStrokeCap
import org.jetbrains.skia.PaintStrokeJoin
import org.jetbrains.skia.Path
import org.jetbrains.skia.PathBuilder
import org.jetbrains.skia.PathFillMode
import org.jetbrains.skia.RRect
import org.jetbrains.skia.Rect
import org.jetbrains.skia.Shader
import org.jetbrains.skia.TextBlob
import org.jetbrains.skia.TextBlobBuilder
import org.jetbrains.skia.shaper.Shaper
import org.jetbrains.skia.shaper.ShapingOptions
import java.io.File

/** Home's words and lines on a computer, set by the same library that draws them on the phone. */
class DeskKit(look: Look, shapes: String, font: File) : Kit(look, shapes) {
  private val face = FontMgr.default.makeFromFile(font.path) ?: error("no $font"); private val fonts = HashMap<Pair<Int, Float>, Font>(); private val shaper = Shaper.make(); private val numbers = ShapingOptions.DEFAULT.withFeatures("tnum")
  class Drawn(val b: PathBuilder) : Shape() { override fun clear(holes: Boolean) { b.reset(); b.setFillType(if (holes) PathFillMode.EVEN_ODD else PathFillMode.WINDING) }
    override fun move(x: Float, y: Float) { b.moveTo(x, y) }; override fun line(x: Float, y: Float) { b.lineTo(x, y) }; override fun cubic(ax: Float, ay: Float, bx: Float, by: Float, x: Float, y: Float) { b.cubicTo(ax, ay, bx, by, x, y) }; override fun close() { b.closePath() }; val path: Path get() = b.snapshot() }
  override fun shape(): Shape = Drawn(PathBuilder())
  override fun set(text: String, style: TypeStyle): Words.Line {
    val f = fonts.getOrPut(style.weight to style.size) { Font(face.makeClone(FontVariation("wght", style.weight.toFloat())), style.size).apply { isSubpixel = true; hinting = FontHinting.NONE; edging = FontEdging.ANTI_ALIAS; isLinearMetrics = true } }
    if (text.isEmpty()) return Words.Line(text, style, 0f, null); val l = shaper.shapeLine(text, f, if (style.even) numbers else ShapingOptions.DEFAULT); val g = l.glyphs; val p = l.positions; val gap = style.track * style.size
    return Words.Line(text, style, l.width + gap * g.size, TextBlobBuilder().appendRunPosH(f, g, FloatArray(g.size) { p[it * 2] + it * gap }, 0f).build())
  }
}

class DeskBoard(private val c: Canvas) : Board {
  private val fill = Paint().apply { isAntiAlias = true }; private val line = Paint().apply { isAntiAlias = true; mode = PaintMode.STROKE; strokeCap = PaintStrokeCap.ROUND; strokeJoin = PaintStrokeJoin.ROUND }; private val soft = Paint().apply { isAntiAlias = true }
  override fun push() { c.save() }; override fun pop() { c.restore() }; override fun move(x: Float, y: Float) { c.translate(x, y) }; override fun scale(s: Float) { c.scale(s, s) }
  override fun clip(x: Float, y: Float, w: Float, h: Float, r: Float) { c.clipRRect(RRect.makeXYWH(x, y, w, h, r), true) }
  override fun line(l: Words.Line, x: Float, base: Float, argb: Int, halo: Float, haloArgb: Int) { val b = l.made as? TextBlob ?: return
    if (halo > 0) { soft.color = haloArgb; soft.maskFilter = MaskFilter.makeBlur(FilterBlurMode.NORMAL, halo / 2); c.drawTextBlob(b, x, base + 1, soft) }; fill.color = argb; c.drawTextBlob(b, x, base, fill) }
  override fun box(x: Float, y: Float, w: Float, h: Float, r: Float, argb: Int) { fill.color = argb; if (r > 0) c.drawRRect(RRect.makeXYWH(x, y, w, h, r), fill) else c.drawRect(Rect.makeXYWH(x, y, w, h), fill) }
  override fun dot(x: Float, y: Float, r: Float, argb: Int) { fill.color = argb; c.drawCircle(x, y, r, fill) }
  override fun ring(x: Float, y: Float, r: Float, wide: Float, argb: Int) { line.color = argb; line.strokeWidth = wide; c.drawCircle(x, y, r, line) }
  override fun fill(s: Shape, argb: Int) { fill.color = argb; c.drawPath((s as DeskKit.Drawn).path, fill) }
  override fun stroke(s: Shape, wide: Float, argb: Int) { line.color = argb; line.strokeWidth = wide; c.drawPath((s as DeskKit.Drawn).path, line) }
  override fun shade(x: Float, y: Float, w: Float, h: Float, r: Float, down: Float, blur: Float, argb: Int) { c.save(); c.clipRRect(RRect.makeXYWH(x, y, w, h, r), ClipMode.DIFFERENCE, true); soft.color = argb; soft.maskFilter = MaskFilter.makeBlur(FilterBlurMode.NORMAL, blur / 2); c.drawRRect(RRect.makeXYWH(x, y + down, w, h, r), soft); c.restore() }
  override fun melt(wide: Float, a0: Float, a1: Float, b0: Float, b1: Float, even: Boolean, draw: () -> Unit) { c.save(); c.clipRect(Rect.makeLTRB(0f, if (a1 > 0) a1 else -FAR, wide, b0)); draw(); c.restore(); strip(wide, b0, b1, even, draw); if (a1 > 0) strip(wide, a1, a0, even, draw) }
  private fun strip(wide: Float, a: Float, b: Float, even: Boolean, draw: () -> Unit) {
    val r = Rect.makeLTRB(0f, minOf(a, b), wide, maxOf(a, b)); c.save(); c.clipRect(r); c.saveLayer(r, null); draw()
    c.drawRect(r, Paint().apply { blendMode = BlendMode.DST_IN; shader = Shader.makeLinearGradient(0f, a, 0f, b, Gradient(Gradient.Colors(arrayOf(Color4f(-1), Color4f(if (even) 0x80ffffff.toInt() else 0x4dffffff), Color4f(0xffffff)), floatArrayOf(0f, if (even) 0.5f else 6 / 13f, 1f), FilterTileMode.CLAMP))) }); c.restore(); c.restore()
  }
  private val takes = Paint().apply { isAntiAlias = true; blendMode = BlendMode.DST_OUT }
  override fun without(s: Shape, x: Float, y: Float, w: Float, h: Float, draw: () -> Unit) { c.saveLayer(Rect.makeXYWH(x, y, w, h), null); draw(); c.drawPath((s as DeskKit.Drawn).path, takes); c.restore() }
  override fun turn(x: Float, y: Float, w: Float, h: Float, q: Float, old: () -> Unit, new: () -> Unit) {
    val r = Rect.makeXYWH(x, y, w, h); c.saveLayer(r, null); c.saveLayer(r, Paint().apply { alpha = ((1 - q) * 255).toInt() }); old(); c.restore(); c.saveLayer(r, Paint().apply { alpha = 255 - ((1 - q) * 255).toInt(); blendMode = BlendMode.PLUS }); new(); c.restore(); c.restore()
  }
  private companion object { const val FAR = 1e4f }
}
