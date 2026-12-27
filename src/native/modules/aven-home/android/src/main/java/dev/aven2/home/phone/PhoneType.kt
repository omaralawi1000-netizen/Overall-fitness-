package dev.aven2.home.phone

import android.content.res.AssetManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Typeface
import dev.aven2.home.land.Face
import dev.aven2.home.land.Type
import java.nio.ByteBuffer

/** The big number's letters, measured and drawn by the phone. Asked by the screen's thread and by the land's, so each has a brush of its own. */
internal class PhoneType(assets: AssetManager) : Type {
  private val faces = arrayOf("tall_a", "tall_b", "tall_c", "geist").map { Typeface.createFromAsset(assets, "fonts/$it.ttf") }
  private class Brush { val p = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG or Paint.LINEAR_TEXT_FLAG).apply { hinting = Paint.HINTING_OFF; color = Color.WHITE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }; val path = Path(); val box = RectF() }
  private val brush = object : ThreadLocal<Brush>() { override fun initialValue() = Brush() }
  private fun of(face: Face, size: Float) = brush.get()!!.apply { p.typeface = faces[face.ordinal]; p.textSize = size }

  override fun width(face: Face, size: Float, ch: Char) = of(face, size).p.measureText(ch.toString())
  private fun ink(face: Face, size: Float, ch: Char): RectF { val b = of(face, size); b.p.getTextPath(ch.toString(), 0, 1, 0f, 0f, b.path); b.path.computeBounds(b.box, true); return b.box }
  override fun inkLeft(face: Face, size: Float, ch: Char) = ink(face, size, ch).left
  override fun inkRight(face: Face, size: Float, ch: Char) = ink(face, size, ch).right
  override fun draw(w: Int, h: Int, signs: List<Type.Sign>): ByteBuffer {
    val bm = Bitmap.createBitmap(w, h, Bitmap.Config.ALPHA_8); val c = Canvas(bm)
    for (s in signs) {
      val b = of(s.face, s.size); if (s.r > 0) { c.drawCircle(s.x, s.y, s.r, b.p); continue }
      b.p.getTextPath(s.ch.toString(), 0, 1, s.x, s.y, b.path); c.drawPath(b.path, b.p)
      if (s.stroke > 0) { b.p.style = Paint.Style.STROKE; b.p.strokeWidth = s.stroke; c.drawPath(b.path, b.p); b.p.style = Paint.Style.FILL }
    }
    val row = bm.rowBytes; val all = ByteBuffer.allocateDirect(row * h); bm.copyPixelsToBuffer(all); bm.recycle(); all.position(0); if (row == w) return all
    val out = ByteBuffer.allocateDirect(w * h); val line = ByteArray(w); for (y in 0 until h) { all.position(y * row); all.get(line); out.put(line) }; out.position(0); return out
  }
}
