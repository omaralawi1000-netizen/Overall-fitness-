package dev.aven2.home.lab

import dev.aven2.home.land.Face
import dev.aven2.home.land.Type
import java.awt.BasicStroke
import java.awt.Color
import java.awt.Font
import java.awt.RenderingHints
import java.awt.font.FontRenderContext
import java.awt.geom.AffineTransform
import java.awt.geom.Ellipse2D
import java.awt.image.BufferedImage
import java.awt.image.DataBufferByte
import java.io.File
import java.nio.ByteBuffer

/** The fonts, drawn by Java on a computer. */
class DeskType(dir: File) : Type {
  private val fonts = listOf("tall_a", "tall_b", "tall_c", "geist").map { Font.createFont(Font.TRUETYPE_FONT, File(dir, "$it.ttf")) }
  private val frc = FontRenderContext(null, true, true)
  private fun of(face: Face, size: Float) = fonts[face.ordinal].deriveFont(size)
  override fun width(face: Face, size: Float, ch: Char) = of(face, size).createGlyphVector(frc, "$ch").getGlyphMetrics(0).advanceX
  override fun inkLeft(face: Face, size: Float, ch: Char) = of(face, size).createGlyphVector(frc, "$ch").visualBounds.minX.toFloat()
  override fun inkRight(face: Face, size: Float, ch: Char) = of(face, size).createGlyphVector(frc, "$ch").visualBounds.maxX.toFloat()
  override fun draw(w: Int, h: Int, signs: List<Type.Sign>): ByteBuffer {
    val im = BufferedImage(w, h, BufferedImage.TYPE_BYTE_GRAY); val g = im.createGraphics(); g.color = Color.WHITE; g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON); g.setRenderingHint(RenderingHints.KEY_STROKE_CONTROL, RenderingHints.VALUE_STROKE_PURE)
    for (s in signs) {
      if (s.r > 0) { g.fill(Ellipse2D.Float(s.x - s.r, s.y - s.r, 2 * s.r, 2 * s.r)); continue }
      val o = AffineTransform.getTranslateInstance(s.x.toDouble(), s.y.toDouble()).createTransformedShape(of(s.face, s.size).createGlyphVector(frc, "${s.ch}").outline)
      g.fill(o); if (s.stroke > 0) { g.stroke = BasicStroke(s.stroke, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND); g.draw(o) }
    }
    val b = (im.raster.dataBuffer as DataBufferByte).data; return ByteBuffer.allocateDirect(b.size).put(b).flip()
  }
}
