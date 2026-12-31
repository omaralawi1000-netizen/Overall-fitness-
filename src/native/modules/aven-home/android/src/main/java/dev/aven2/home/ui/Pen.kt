package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import kotlin.math.round

/** The hand that draws a screen's words and lines: it knows how light the glass is and how much of everything there is just now. */
class Pen(val kit: Kit) {
  val look = kit.look; lateinit var board: Board
  /** Pixels a point: words begin on whole pixels, as everything does. */
  var density = 1f
  var day = 1f; var all = 1f
  fun px(v: Float) = round(v * density) / density
  fun ink(t: Tone, o: Float = 1f) = look.argb(t, day, clamp(o) * all)
  private fun gone(o: Float) = o * all <= 0.004f
  /** x, y: the top left of the first line; s: drawn smaller than it is set, never larger. */
  fun put(w: Words, x: Float, y: Float, tone: Tone = Tone.INK, o: Float = 1f, s: Float = 1f, halo: Float = 0f) {
    if (gone(o)) return; val c = ink(tone, o); val h = if (halo > 0) ink(Tone.HALO, o) else 0; val st = w.style; val up = round(UP * st.size * density) / density; val all = up + round(DOWN * st.size * density) / density
    val still = s == 1f; if (!still) { board.push(); board.move(px(x), px(y)); board.scale(s) }
    val ox = if (still) px(x) else 0f; val oy = if (still) px(y) else 0f
    for (i in w.lines.indices) board.line(w.lines[i], ox, oy + st.line * i + (st.line - all) / 2 + up, c, if (h ushr 24 == 0) 0f else halo, h)
    if (!still) board.pop()
  }
  fun box(x: Float, y: Float, w: Float, h: Float, r: Float, tone: Tone, o: Float = 1f) { if (!gone(o) && w > 0 && h > 0) board.box(x, y, w, h, r, ink(tone, o)) }
  /** A button that lies on a page: light frost, and a soft shadow round it. */
  fun raised(x: Float, y: Float, w: Float, h: Float, r: Float) { board.shade(x, y, w, h, r, 4f, 16f, ink(Tone.LIFT)); box(x, y, w, h, r, Tone.FROST) }
  fun dot(x: Float, y: Float, r: Float, tone: Tone, o: Float = 1f) { if (!gone(o) && r > 0) board.dot(x, y, r, ink(tone, o)) }
  fun ring(x: Float, y: Float, r: Float, wide: Float, tone: Tone, o: Float = 1f) { if (!gone(o)) board.ring(x, y, r, wide, ink(tone, o)) }
  fun line(s: Shape, wide: Float, tone: Tone, o: Float = 1f) { if (!gone(o)) board.stroke(s, wide, ink(tone, o)) }
  /** size: how large its field of 24 is drawn; wide: how thick its lines are on that field. */
  fun icon(d: Drawing, x: Float, y: Float, size: Float, tone: Tone, o: Float = 1f, wide: Float = 1.75f) {
    if (gone(o)) return; board.push(); board.move(px(x), px(y)); board.scale(size / 24)
    for (p in d.parts) if (p.line) board.stroke(p.shape, wide, ink(tone, o * p.o)) else board.fill(p.shape, ink(tone, o * p.o)); board.pop()
  }
  inline fun into(x: Float, y: Float, s: Float = 1f, draw: () -> Unit) { board.push(); board.move(x, y); if (s != 1f) board.scale(s); draw(); board.pop() }
  /** A shape on its way from the land's own light colour (red, green, blue) into the page's ink; o: how much of it is still the land's. */
  fun white(s: Shape, o: Float, land: FloatArray, a: Float = 1f) {
    val c = ink(Tone.INK)
    fun m(k: Int, w: Float) = mix((c ushr k and 255).toFloat(), w, o).toInt() shl k
    board.fill(s, ((mix((c ushr 24).toFloat(), 255 * all, o) * a).toInt() shl 24) or m(16, 255 * land[0]) or m(8, 255 * land[1]) or m(0, 255 * land[2]))
  }
  /** So far under the top of these words is the line their letters stand on. */
  fun foot(type: String) = base(look.type(type), 0f, density)
  companion object {
    private const val UP = 1.005f; private const val DOWN = 0.295f   // the letters' own height above and below the line they stand on
    /** The line the letters stand on, for words put at y. */
    fun base(st: TypeStyle, y: Float, density: Float): Float { val up = round(UP * st.size * density) / density; return round(y * density) / density + (st.line - up - round(DOWN * st.size * density) / density) / 2 + up }
  }   // the letters' own height above and below the line they stand on
}
