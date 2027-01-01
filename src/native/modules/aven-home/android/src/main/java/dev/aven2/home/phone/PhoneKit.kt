package dev.aven2.home.phone

import android.content.res.AssetManager
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.fonts.Font
import android.graphics.text.TextRunShaper
import android.os.Build
import dev.aven2.home.ui.Board
import dev.aven2.home.ui.Kit
import dev.aven2.home.ui.Look
import dev.aven2.home.ui.Shape
import dev.aven2.home.ui.TypeStyle
import dev.aven2.home.ui.Words
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** Home's words and lines as the phone draws them. */
internal class PhoneKit(look: Look, shapes: String, private val assets: AssetManager) : Kit(look, shapes) {
  class Drawn : Shape() {
    val path = Path()
    override fun clear(holes: Boolean) { path.rewind(); path.fillType = if (holes) Path.FillType.EVEN_ODD else Path.FillType.WINDING }
    override fun move(x: Float, y: Float) = path.moveTo(x, y); override fun line(x: Float, y: Float) = path.lineTo(x, y)
    override fun cubic(ax: Float, ay: Float, bx: Float, by: Float, x: Float, y: Float) = path.cubicTo(ax, ay, bx, by, x, y); override fun close() = path.close()
  }
  override fun shape(): Shape = Drawn()

  /** A measured line: its letters and where each of them stands, so drawing it asks for no more thinking. */
  class Run(val font: Font, val ids: IntArray, val at: FloatArray)
  class Line(val text: String, val paint: Paint, val runs: List<Run>?)
  private val paints = HashMap<TypeStyle, Paint>(); private val faces = HashMap<Int, Typeface>()
  private fun face(weight: Int) = faces.getOrPut(weight) {
    if (Build.VERSION.SDK_INT >= 26) Typeface.Builder(assets, FONT).setFontVariationSettings("'wght' $weight").build() ?: Typeface.DEFAULT else Typeface.createFromAsset(assets, FONT)
  }
  private fun paint(s: TypeStyle) = paints.getOrPut(s) {
    Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG or Paint.LINEAR_TEXT_FLAG).apply { hinting = Paint.HINTING_OFF; typeface = face(s.weight); textSize = s.size; if (s.even) fontFeatureSettings = "tnum" }
  }
  override fun set(text: String, style: TypeStyle): Words.Line {
    val p = paint(style); if (text.isEmpty()) return Words.Line(text, style, 0f, null); val gap = style.track * style.size
    if (Build.VERSION.SDK_INT < 31) { p.letterSpacing = style.track; return Words.Line(text, style, p.measureText(text), Line(text, p, null)) }
    val g = TextRunShaper.shapeTextRun(text, 0, text.length, 0, text.length, 0f, 0f, false, p); val n = g.glyphCount(); val runs = ArrayList<Run>(1); var a = 0
    while (a < n) { val f = g.getFont(a); var b = a + 1; while (b < n && g.getFont(b) == f) b++; runs.add(Run(f, IntArray(b - a) { g.getGlyphId(a + it) }, FloatArray(2 * (b - a)) { val i = a + it / 2; if (it % 2 == 0) g.getGlyphX(i) + i * gap else g.getGlyphY(i) })); a = b }
    return Words.Line(text, style, g.advance + gap * n, Line(text, p, runs))
  }
  private companion object { const val FONT = "fonts/geist.ttf" }
}

/** The phone's canvas, in points. */
internal class PhoneBoard : Board {
  lateinit var c: Canvas
  private val fill = Paint(Paint.ANTI_ALIAS_FLAG); private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
  private val round = Path()
  override fun push() { c.save() }; override fun pop() { c.restore() }
  override fun move(x: Float, y: Float) = c.translate(x, y); override fun scale(s: Float) = c.scale(s, s)
  override fun clip(x: Float, y: Float, w: Float, h: Float, r: Float) { if (r <= 0) c.clipRect(x, y, x + w, y + h) else { round.rewind(); round.addRoundRect(x, y, x + w, y + h, r, r, Path.Direction.CW); c.clipPath(round) } }
  override fun line(l: Words.Line, x: Float, base: Float, argb: Int, halo: Float, haloArgb: Int) {
    val m = l.made as? PhoneKit.Line ?: return; val p = m.paint; p.color = argb; if (halo > 0) p.setShadowLayer(wide(halo), 0f, 1f, haloArgb)
    if (m.runs == null || Build.VERSION.SDK_INT < 31) c.drawText(m.text, x, base, p) else { c.save(); c.translate(x, base); for (r in m.runs) c.drawGlyphs(r.ids, 0, r.at, 0, r.ids.size, r.font, p); c.restore() }
    if (halo > 0) p.clearShadowLayer()
  }
  override fun box(x: Float, y: Float, w: Float, h: Float, r: Float, argb: Int) { fill.color = argb; if (r > 0) c.drawRoundRect(x, y, x + w, y + h, r, r, fill) else c.drawRect(x, y, x + w, y + h, fill) }
  override fun ring(x: Float, y: Float, r: Float, wide: Float, argb: Int) { line.color = argb; line.strokeWidth = wide; c.drawCircle(x, y, r, line) }
  override fun dot(x: Float, y: Float, r: Float, argb: Int) { fill.color = argb; c.drawCircle(x, y, r, fill) }
  override fun fill(s: Shape, argb: Int) { fill.color = argb; c.drawPath((s as PhoneKit.Drawn).path, fill) }
  override fun stroke(s: Shape, wide: Float, argb: Int) { line.color = argb; line.strokeWidth = wide; c.drawPath((s as PhoneKit.Drawn).path, line) }
  private val cast = Paint(Paint.ANTI_ALIAS_FLAG)
  override fun shade(x: Float, y: Float, w: Float, h: Float, r: Float, down: Float, blur: Float, argb: Int) {
    if (Build.VERSION.SDK_INT < 28) return   // older ones can't draw it on the chip
    // as faint as its shadow: a black one shows through where the soft edge is cut, a thin grey rim
    c.save(); round.rewind(); round.addRoundRect(x, y, x + w, y + h, r, r, Path.Direction.CW); c.clipOutPath(round); cast.color = argb; cast.setShadowLayer(wide(blur), 0f, down, argb); c.drawRoundRect(x, y, x + w, y + h, r, r, cast); c.restore()
  }
  /** Android counts a shadow's width its own way; this is the one that looks as wide as in the sketch. */
  private fun wide(blur: Float) = ((blur / 2 - 0.5f) / 0.57735f).coerceAtLeast(0.1f)
  override fun melt(wide: Float, a0: Float, a1: Float, b0: Float, b1: Float, even: Boolean, draw: () -> Unit) {
    val top = a1 > 0; c.save(); c.clipRect(0f, if (top) a1 else -FAR, wide, b0); draw(); c.restore(); strip(foot, wide, b0, b1, even, draw); if (top) strip(head, wide, a1, a0, even, draw)
  }
  private val takes = Paint(Paint.ANTI_ALIAS_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_OUT) }
  override fun without(s: Shape, x: Float, y: Float, w: Float, h: Float, draw: () -> Unit) { val n = c.saveLayer(x, y, x + w, y + h, null); draw(); c.drawPath((s as PhoneKit.Drawn).path, takes); c.restoreToCount(n) }
  private val adds = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.ADD) }; private val part = Paint()
  override fun turn(x: Float, y: Float, w: Float, h: Float, q: Float, old: () -> Unit, new: () -> Unit) {
    val n = c.saveLayer(x, y, x + w, y + h, null); part.alpha = ((1 - q) * 255).roundToInt(); c.saveLayer(x, y, x + w, y + h, part); old(); c.restore(); adds.alpha = 255 - part.alpha; c.saveLayer(x, y, x + w, y + h, adds); new(); c.restoreToCount(n)
  }
  private class Strip { val p = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN) }; var a = Float.NaN; var b = Float.NaN }
  private val foot = Strip(); private val head = Strip()
  /** Whole at a, gone at b. Cut like the rest beside it: a layer alone is rounded outwards, and the row of pixels they meet in would be drawn twice, a bright line. */
  private fun strip(s: Strip, wide: Float, a: Float, b: Float, even: Boolean, draw: () -> Unit) {
    val y0 = min(a, b); val y1 = max(a, b); val n = c.save(); c.clipRect(0f, y0, wide, y1); c.saveLayer(0f, y0, wide, y1, null); draw()
    if (a != s.a || b != s.b) { s.a = a; s.b = b; s.p.shader = LinearGradient(0f, a, 0f, b, intArrayOf(-1, if (even) 0x80ffffff.toInt() else 0x4dffffff, 0x00ffffff), floatArrayOf(0f, if (even) 0.5f else 6 / 13f, 1f), Shader.TileMode.CLAMP) }
    c.drawRect(-2f, y0 - 2, wide + 2, y1 + 2, s.p); c.restoreToCount(n)   // past the edges: a row it only half covers would stay whole
  }
  private companion object { const val FAR = 1e4f }
}
