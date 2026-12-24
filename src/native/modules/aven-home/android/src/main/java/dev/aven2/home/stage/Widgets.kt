package dev.aven2.home.stage

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.ui.Look
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

const val SMALL = 0; const val SQUARE = 1; const val WIDE = 2; const val BIG = 3

/** One of his widgets: what it shows, how large it is, and which column it likes. */
class Cell(val id: String, val size: Int, val col: Int, springs: Springs) {
  val press = springs.spring(0f, 0.16f)
  /** Where it lies in the list: across from the screen's left side, down from the first widget's top edge. */
  var x = 0f; var y = 0f; var w = 0f; var h = 0f; internal var whole = BooleanArray(0)
  /** Its glass on the screen in this picture (left, top, width, height), how much of the glass there is, and of the words on it. */
  val box = FloatArray(4); var o = 0f; var said = 0f; var open = false
}

/**
 * Home's list of widgets: where they lie, where the list comes to rest, and the one that grows into a page.
 * A page is the widget itself: it goes from its place to the whole screen on one spring, and a finger can take that spring at any moment.
 */
class Widgets(private val stage: HomeStage, private val look: Look, springs: Springs) {
  val cells = ArrayList<Cell>(); private val springs = springs
  var opened: Cell? = null; private set
  /** 0 the widget, 1 its page. */
  val page = springs.spring(0f, look.spring("open")[0])
  /** 0 the pill still holds them together, 1 each is a drop of its own. */
  val part = springs.spring(0f, look.spring("part")[0], look.spring("part")[1]); private var parted = false
  /** The screen's own things, pressed: You, the Coach. */
  val you = springs.spring(0f, 0.16f)
  /** How wide and how tall each size is. */
  val wide = FloatArray(4); val tall = FloatArray(4); var k = 1f; private set
  private val f get() = stage.frame; private val gap = look.size("gap"); private val side = look.size("side")
  /** How far the page has been rolled, and how much of that is still to be seen while it goes back into its widget. */
  val roll = Roll(); val rolled get() = if (page.t > 0f || roll.now < 0f) roll.now else roll.now * clamp(page.v * 1.25f - 0.22f)
  /** The page's glass on the screen, while there is one. */
  val over = FloatArray(4)

  fun set(frame: Frame, list: List<Triple<String, Int, Int>>): FloatArray {
    if (cells.size != list.size || cells.indices.any { cells[it].id != list[it].first || cells[it].size != list[it].second || cells[it].col != list[it].third }) { for (c in cells) springs.drop(c.press); cells.clear(); for ((id, s, c) in list) cells.add(Cell(id, s, c, springs)) }
    k = clamp((frame.foot - 150 - 3 * gap) / 633, 0.72f, 1.05f); val t = 202 * k; val s = (t - gap) / 2; val w = 168 * k; tall[SMALL] = s; tall[SQUARE] = t; tall[WIDE] = w; tall[BIG] = w + gap + s
    val half = floor((frame.w - 2 * side - gap) / 2); wide[SMALL] = half; wide[SQUARE] = half; wide[WIDE] = frame.w - 2 * side; wide[BIG] = wide[WIDE]
    pack(frame); return rests(frame)
  }
  /** Everything rises: a half one goes to the column that ends higher up, a wide one across both; what would leave a hole over a wide one goes under it. */
  private fun pack(f: Frame) {
    val q = ArrayList(cells); val n = FloatArray(2); val at = FloatArray(2); fun tallOf(c: Cell) = tall[c.size] + gap
    fun put(c: Cell, col: Int) { c.w = wide[c.size]; c.h = tall[c.size]; val top = if (col < 0) max(at[0], at[1]) else at[col]; c.y = top; c.x = if ((if (col < 0) c.col else col) > 0) f.w - side - c.w else side; if (col < 0) { at[0] = top + c.h + gap; at[1] = at[0] } else at[col] += c.h + gap }
    while (q.isNotEmpty()) {
      val c = q.removeAt(0); if (c.size < WIDE) { val i = if (abs(n[0] - n[1]) < 1) c.col else if (n[0] < n[1]) 0 else 1; n[i] += tallOf(c); put(c, i); continue }
      if (abs(n[0] - n[1]) > 1) { val i = if (n[0] < n[1]) 0 else 1; val room = abs(n[0] - n[1]) + 1; val j = q.indexOfFirst { it.size < WIDE && tallOf(it) <= room }; if (j >= 0) { val o = q.removeAt(j); n[i] += tallOf(o); put(o, i); q.add(0, c); continue } }
      put(c, -1); n[0] = max(n[0], n[1]) + tallOf(c); n[1] = n[0]
    }
  }
  /** How far the list goes up at each place it rests: the pill, the first ones low over the land, up under the small number, and on from there; always whole widgets, the lowest one's edge just over the bar. */
  private fun rests(f: Frame): FloatArray {
    val ends = cells.map { it.y + it.h }.sorted(); val end = ends.lastOrNull() ?: 0f; fun fit(most: Float) = ends.lastOrNull { it <= most + 1 } ?: ends.firstOrNull() ?: 64f
    val b = arrayListOf(fit(f.foot - (f.y(0.548f) + 12))); val high = fit(f.foot - (f.head + NumberStand.HANG + f.cap * NumberStand.SMALL + 4)); if (high > b[0] + 1) b.add(high)
    while (b.last() < end - 1) { val was = b.last(); val y0 = cells.filter { it.y + it.h > was + 1 }.minOf { it.y }; val to = fit(y0 + f.foot - f.top - 44); b.add(if (to > was + 1) to else ends.first { it > was + 1 }) }
    for (c in cells) c.whole = BooleanArray(b.size + 1) { val n = max(0, it - 1); c.y + c.h <= b[n] + 1 && (n < 1 || f.foot - b[n] + c.y > f.top + 30) }
    return FloatArray(b.size + 1) { if (it == 0) 0f else b[it - 1] - 64 }.also { if (it[1] < 40) it[1] = 40f }
  }

  // ---------- one picture ----------
  private fun seen(c: Cell): Float {   // which ones are whole at the rest it is at; the others come in at once on the way there, and go as they are cut off at the top
    val w = clamp(stage.list.v, 0f, stage.last.toFloat()); val n = min(floor(w).toInt(), stage.last - 1); val q = w - n; val a = c.whole.getOrElse(n) { true }; val b = c.whole.getOrElse(n + 1) { true }
    return if (a && b) 1f else if (a) 1 - sm(0.45f, 0.92f, q) else if (b) sm(0.004f, 0.09f, q) else 0f
  }
  private fun place(c: Cell, out: FloatArray) {
    val slow = clamp(c.y / 170, 0f, 4f); val last = stage.last.toFloat(); val late = (stage.upOf(clamp(stage.list.v, 0f, last)) - stage.upOf(clamp(stage.trail.v, 0f, last))) * 0.10f * slow
    out[0] = c.x; out[1] = c.y + stage.listTop + clamp(late, -14f, 14f); out[2] = c.w; out[3] = c.h
  }
  /** First as wide as the phone, then on up and down: its neighbours are covered from the side, those above and below from their edge. */
  private fun grow(p: Float) { val q = 1 - (1 - clamp(p)).pow(2.2f); over[0] = f.px(mix(home[0], 0f, q)); over[1] = f.px(mix(home[1], 0f, p)); over[2] = f.px(mix(home[2], f.w, q)); over[3] = f.px(mix(home[3], f.h, p)) }
  private val home = FloatArray(4)

  fun step(dt: Float) {
    roll.step(dt); val up = stage.list.v > (if (parted) 0.54f else 0.64f); if (up != parted) { parted = up; stage.feel(5); val s = look.spring(if (up) "part" else "join"); part.damp = s[1]; part.to(if (up) 1f else 0f, s[0]) }
    val o = opened; if (o != null && page.t == 0f && page.still) { o.open = false; opened = null }
    val glass = clamp(stage.glass.v); val w01 = clamp(stage.list.v); val top = stage.listTop
    for (c in cells) {
      place(c, c.box); if (c === opened) { c.box.copyInto(home); grow(page.v); over.copyInto(c.box); c.o = glass; c.said = 1f; continue }
      val y = c.box[1]; for (i in 0..3) c.box[i] = f.px(c.box[i]); var a = glass * seen(c); if (y + c.h < f.top + 110) a *= sm(f.top + 52, f.top + 118, y + c.h); if (y > f.bar + 24) a = 0f
      val far = clamp((y - top) / 420); c.o = a; c.said = if (w01 >= 1) 1f else sm(0.09f + 0.30f * far, 0.40f + 0.42f * far, w01)
    }
  }
  val covered get() = opened != null && page.t > 0
  /** How round the page's corners still are. */
  val corner get() = look.size("corner") * (1 - sm(0.80f, 1f, page.v))
  /** Is there still room for a word here, or has the growing page reached it? */
  fun free(y: Float, h: Float = 26f, right: Float = 999f) = if (opened == null) 1f else 1 - sm(-6f, 20f, y + h - over[1]) * sm(-10f, 12f, right - over[0]) * sm(-2f, 26f, over[1] + over[3] - y)

  // ---------- opening and closing ----------
  fun at(x: Float, y: Float): Cell? = if (stage.list.v < 0.3f) null else cells.lastOrNull { it.o > 0.5f && x >= it.box[0] && x < it.box[0] + it.box[2] && y >= it.box[1] && y < it.box[1] + it.box[3] && y < f.bar }
  fun open(c: Cell) {
    if (opened != null && opened !== c) return; if (opened == null) { opened?.open = false; opened = c; c.open = true; page.at(0f); roll.at(0f) }
    val s = look.spring("open"); page.damp = s[1]; page.to(1f, s[0]); stage.feel(6)
  }
  fun close(vel: Float = page.vel) { if (opened == null) return; val s = look.spring("close"); page.damp = s[1]; page.to(0f, s[0], vel) }

  // ---------- the finger on a page: it holds the page's own spring, on the way up, on the way down and when it stands ----------
  private var held = false; private var dragging = false; private var rolling = false; private var r0 = 0f; private var after = false; private var px = 0f; private var py = 0f; private var p0 = 0f; private val trace = Trace(); private val way get() = f.h * 0.62f
  /** True when this finger belongs to the page. */
  fun down(x: Float, y: Float, t: Double): Boolean {
    if (opened == null || (page.t == 0f && !inside(x, y))) return false; held = true; dragging = false; after = false; rolling = !roll.still; if (rolling) { r0 = roll.now; roll.at(r0) }; px = x; py = y; trace.start(x, y, t); return true
  }
  private fun inside(x: Float, y: Float) = x >= over[0] && x < over[0] + over[2] && y >= over[1] && y < over[1] + over[3]
  fun move(x: Float, y: Float, t: Double) {
    if (!held) return; trace.add(x, y, t); val dx = x - px; val dy = y - py
    if (rolling) { val r = r0 - dy; if (r >= 0f || page.v < 0.999f) { roll.hold(r, f.h); return }; roll.at(0f); rolling = false; dragging = true; after = true; py = y; p0 = page.v; return }   // rolled back to its top, the same finger goes on and takes the page along
    if (!dragging) {
      if (hypot(dx, dy) < 7 || abs(dy) < abs(dx) * 0.8f) return
      if (page.v > 0.999f && page.t > 0f && (dy < 0 || roll.now > 0.5f)) { if (roll.most <= 0f && dy < 0) return; rolling = true; r0 = roll.now; py = y; return }
      dragging = true; py = y; p0 = page.v
    }
    page.hold(clamp(p0 - (y - py) / way, 0.02f, 1f))
  }
  /** True when it was a tap. */
  fun lift(x: Float, y: Float, t: Double, ok: Boolean = true): Boolean {
    if (!held) return false; held = false; if (rolling) { rolling = false; roll.go(clamp(-trace.vy(t), -7000f, 7000f)); return false }; if (!dragging) return ok
    dragging = false; val w = -trace.vy(t) / way; if (after && page.v > 0.9f) { val s = look.spring("catch"); page.damp = s[1]; page.to(1f, s[0], max(w, -0.7f)) } else if (w < -0.7f || (w < 0.5f && page.v < (if (p0 < 0.5f) 0.5f else 0.80f))) close(w) else { val s = look.spring("catch"); page.damp = s[1]; page.to(1f, s[0], w) }
    return false
  }
  val holding get() = dragging
}
