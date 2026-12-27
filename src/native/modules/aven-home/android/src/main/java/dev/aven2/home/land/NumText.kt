package dev.aven2.home.land

import java.nio.ByteBuffer

/** The four cuts of letters the land needs: three widths for the tall digits, and the app's own for the small letter in 7h40. */
enum class Face { TALL_A, TALL_B, TALL_C, TEXT }

/** Something that knows the fonts: how wide a sign is, where its ink begins and ends, and how to draw a row of them, white on black. */
interface Type {
  fun width(face: Face, size: Float, ch: Char): Float
  fun inkLeft(face: Face, size: Float, ch: Char): Float
  fun inkRight(face: Face, size: Float, ch: Char): Float
  /** One byte a pixel. */
  fun draw(w: Int, h: Int, signs: List<Sign>): ByteBuffer
  /** r > 0: a plain dot of that size instead of a letter; stroke: how much fatter its outline is drawn. */
  class Sign(val face: Face, val size: Float, val ch: Char, val x: Float, val y: Float, val stroke: Float = 0f, val r: Float = 0f)
}

/** One number: where each of its digits stands, measured once. In points; cap is how tall the digits are. */
class NumText private constructor(val text: String, val cap: Float, val signs: List<Type.Sign>, val g: Array<Glyph>, val w: Float) {
  class Glyph(val ch: Char, val x: Float, val w: Float, val left: Float, val right: Float, /** Behind the point: small and raised. */ val small: Boolean = false) { var cut = 0f }

  companion object {
    private fun big(t: String) = t.replace(Regex("[.,](?=\\d{3}$)"), "")
    private fun whole(t: String) = big(t).split('.', ',')[0]
    fun face(t: String, thin: Int): Face { val n = t.count { it.isDigit() }; return Face.entries[minOf(2, (if (':' in t || n > 3) 2 else if (n > 2) 1 else 0) + if (n > 2) thin else 0)] }

    /** hour: the letter behind the hours, in his own language. */
    fun of(type: Type, text: String, cap: Float, thin: Int, hour: Char): NumText {
      val size = cap / 0.788f; val f = face(big(text), thin); val ls = size * 0.012f; var x = 0f
      val signs = ArrayList<Type.Sign>(); val g = ArrayList<Glyph>()
      for (ch in whole(text)) {
        if (ch == ':') {   // hours and minutes: a small raised letter between them, so it can't be read as a clock
          val hs = minOf(27f, cap * 0.14f); val gap = cap * 0.045f; val w = type.width(Face.TEXT, hs, hour) + gap * 3.9f
          signs.add(Type.Sign(Face.TEXT, hs, hour, x + gap * 0.1f, cap * 0.08f + hs * 0.78f)); g.add(Glyph(ch, x, w, x + gap * 0.1f, x + w - gap * 2)); x += w; continue
        }
        val w = type.width(f, size, ch); signs.add(Type.Sign(f, size, ch, x, cap * 1.08f))
        g.add(Glyph(ch, x, w + ls, x + type.inkLeft(f, size, ch), x + type.inkRight(f, size, ch))); x += w + ls
      }
      val part = big(text).substring(whole(text).length)
      if (part.isNotEmpty()) {
        val s2 = size * 0.42f; x += cap * 0.035f
        for (ch in part) { val w = type.width(Face.TALL_A, s2, ch); signs.add(Type.Sign(Face.TALL_A, s2, ch, x, cap * 0.50f, cap * 0.008f)); g.add(Glyph(ch, x, w + ls, x + type.inkLeft(Face.TALL_A, s2, ch), x + type.inkRight(Face.TALL_A, s2, ch), true)); x += w + ls }
      }
      for (k in 0 until g.size - 1) g[k].cut = (g[k].right + g[k + 1].left) / 2
      return NumText(text, cap, signs, g.toTypedArray(), x - ls)
    }

    const val PAST_W = 1.86f; const val PAST_H = 1.2f
    /** A number from an earlier day, small. Its w is how wide it is in cap heights. */
    fun past(type: Type, text: String, cap: Float, thin: Int, hour: Char): NumText {
      val size = cap / 0.788f; val f = face(text, thin); var x = 0.22f * cap; val signs = ArrayList<Type.Sign>()
      for (ch in text) when (ch) {
        ':' -> { val hs = cap * 0.27f; val gap = cap * 0.05f; signs.add(Type.Sign(Face.TEXT, hs, hour, x + gap * 0.3f, cap * 0.10f + hs * 0.78f)); x += type.width(Face.TEXT, hs, hour) + gap * 2.2f }
        '.', ',' -> { signs.add(Type.Sign(f, 0f, ch, x + cap * 0.055f, cap * 1.055f, 0f, cap * 0.045f)); x += cap * 0.13f }   // the font's own point is gone at this size
        else -> { signs.add(Type.Sign(f, size, ch, x, cap * 1.10f)); x += type.width(f, size, ch) + size * 0.012f }
      }
      return NumText(text, cap, signs, emptyArray(), x / cap - 0.22f - 0.015f)
    }
  }
}
