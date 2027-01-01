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

/**
 * Home's widgets on the screen: where the list comes to rest, where each one is in this picture, and the one that grows into a page or a pop-up.
 * A page is the widget itself: it goes from its place to the whole screen on one spring, and a finger can take that spring at any moment.
 */
class Widgets(private val stage: HomeStage, private val look: Look, springs: Springs, calm: Boolean = false) {
  private val gap = look.size("gap"); private val side = look.size("side"); val cells = Cells(springs, gap, side, calm)
  /** The widget that is open, and the place in the list it grew out of. */
  var opened: String? = null; private set; var openedIn: Cell? = null; private set
  /** It is the page of the big number, not of a widget; and do the number's own digits fly to it? */
  var fromNumber = false; private set; var flies = false
  /** 0 the widget, 1 its page. */
  val page = springs.spring(0f, "open")
  /** 1 a whole page, 0 a small pop-up. It is one and the same page: the pop-up is its top, in a smaller glass. */
  val whole = springs.spring(1f, "full"); private val pop = FloatArray(4); private var popZ = 1f
  /** 0 the pill still holds them together, 1 each is a drop of its own. */
  val part = springs.spring(0f, "part"); private var parted = false
  /** The round button at the top, pressed. */
  val you = springs.spring(0f, "press")
  /** While he changes them, the row under the last one that brings another: where it is under the first one's top edge. */
  val foot = springs.spring(0f, "move"); val row = springs.spring(0f, "press")
  /** Did the panel grow out of that row, or out of the round button? */
  var fromRow = false
  /** How much there is of that row, and of the round button: less when every widget is out. */
  var rowOn = 0f; private set; var more = 1f; private set; private val r4 = FloatArray(4)
  /** How large everything on this phone is. */
  var k = 1f; private set
  private val f get() = stage.frame
  /** How far the page has been rolled, and how much of that is still to be seen while it goes back into its widget. */
  val roll = Roll(); val rolled get() = if (page.t > 0f || roll.now < 0f) roll.now else roll.now * clamp(page.v * 1.25f - 0.22f)
  /** The small pop-up where he scrolls to his weight, out of the widget with his weight. */
  val weigh = Weigh(stage, look, springs, calm)
  /** The small pop-up for one thing he sets or writes down, over whatever is open. */
  val small = Small(stage, look, springs, calm)
  /** The line that says what was done, with Undo, over all of that. */
  val note = Note(stage, look, springs)
  /** What lies over everything else: the page, that pop-up, the panel with the other widgets, or the one in his hand. */
  val over = FloatArray(4); var onTop = NOTHING; private set
  /** The one in his hand, or on its way out of the panel. */
  var lead: Cell? = null; private set
  /** In the order they lie on each other, the ones on their way out last. */
  val shown = ArrayList<Cell>()

  init { cells.feel = { stage.feel(it) }; cells.landed = { relist(it) } }
  /** The list has another shape now, and nobody holds it. of: the widget that has to be whole in sight where it comes to rest. */
  fun relist(of: Cell? = null) { if (cells.mode == 0) { val to = rests(); stage.relist(to, of?.whole) } }

  /** Everyone's place for this phone; gives back how far up the list rests. */
  fun set(frame: Frame): FloatArray {
    k = clamp((frame.foot - 150 - 3 * gap) / 633, 0.72f, 1.05f); val t = 202 * k; val s = (t - gap) / 2; val w = 168 * k; cells.size(frame.w, floatArrayOf(s, t, w, w + gap + s)); val r = rests(frame); foot.at(foot.t); return r
  }
  /** A workout is under way: its line stands over the bar while the list is up, so the list keeps that much higher. */
  var live = false
  /** How far the list goes up at each place it rests: the pill, the first ones low over the land, up under the small number, and on from there; always whole widgets, the lowest one's edge just over the bar. */
  fun rests(f: Frame = this.f): FloatArray {
    val low = f.foot - if (live) Note.HIGH + gap else 0f; val at = cells.atRest(); val ends = at.values.map { it.y + it.h }.sorted(); val end = ends.lastOrNull() ?: 0f; fun fit(most: Float, over: Float = 0f) = ends.lastOrNull { e -> e <= most + 1 && e > over + 1 && at.values.none { it.y < e - 1 && it.y + it.h > e + 1 } } ?: ends.lastOrNull { it <= most + 1 } ?: ends.firstOrNull() ?: 64f   // best where no widget is cut by the bar
    val b = arrayListOf(fit(low - (f.y(0.548f) + 12))); val high = fit(low - (f.head + NumberStand.HANG + f.cap * NumberStand.SMALL + 4), b[0]); if (high > b[0] + 1) b.add(high)
    while (b.last() < end - 1) { val was = b.last(); val y0 = at.values.filter { it.y + it.h > was + 1 }.minOf { it.y }; val to = fit(y0 + low - f.top - 44, was); b.add(if (to > was + 1) to else ends.first { it > was + 1 }) }
    foot.to(end + gap); if (cells.editing && cells.unused().isNotEmpty() && end + gap + ROW > b.last() + 1) b.add(end + gap + ROW)   // while he changes them: one short step on, to the row that brings another
    waits = FloatArray(b.size + 1) { m -> if (m < 2) 0f else (at.values.filter { it.y + it.h > b[m - 2] + 1 }.minOfOrNull { it.y } ?: 0f).let { y -> max(0f, f.h + 8 - (low + y - b[m - 2])) } }
    for ((c, r) in at) c.comes = b.indexOfFirst { r.y + r.h <= it + 1 } + 1
    for ((c, r) in at) c.whole = BooleanArray(b.size + 1) { val n = max(0, it - 1); r.y + r.h <= b[n] + 1 && (n < 1 || low - b[n] + r.y > f.top + 30) }
    return FloatArray(b.size + 1) { if (it == 0) 0f else b[it - 1] - 64 + f.foot - low }.also { if (it[1] < 40) it[1] = 40f }
  }

  /** So much lower than their place the next ones wait, at the rest before the one they belong to: just below the screen, so that nothing looks out behind the bar. */
  private var waits = FloatArray(0)
  private fun waits(c: Cell): Float { val by = waits.getOrElse(c.comes) { 0f }; if (by == 0f) return 0f; val left = 1 - clamp(stage.list.v - c.comes + 1); return by * left * left * (1 - clamp(cells.edit.v)) }

  // ---------- one picture ----------
  private fun seen(c: Cell): Float {   // which ones are whole at the rest it is at; the others come in at once on the way there, and go as they are cut off at the top. While he changes them they are all there
    if (stage.through) return 1f; val w = clamp(stage.list.v, 0f, stage.last.toFloat()); val n = min(floor(w).toInt(), stage.last - 1); val q = w - n; val a = c.whole.getOrElse(n) { true }; val b = c.whole.getOrElse(n + 1) { true }
    return mix(if (a && b) 1f else if (a) 1 - sm(0.45f, 0.92f, q) else if (b) sm(0.004f, 0.09f, q) else 0f, 1f, clamp(cells.edit.v))
  }
  /** Its glass on the screen. */
  private fun place(c: Cell, out: FloatArray) {
    cells.glass(c, out); val slow = clamp(c.home.y / 170, 0f, 4f); val last = stage.last.toFloat(); val late = (stage.upOf(clamp(stage.list.v, 0f, last)) - stage.upOf(clamp(stage.trail.v, 0f, last))) * 0.10f * slow * (1 - clamp(cells.edit.v)); out[1] += stage.listTop + clamp(late, -14f, 14f) + if (stage.through) waits(c) else 0f
  }
  /** Where the open one stands in the list. */
  val home = FloatArray(4); private var moved = false; var popRight = 0f; private set; var popTop = 0f; private set
  private fun wider(p: Float) = 1 - (1 - clamp(p)).pow(2.2f)
  /** First as wide as it will be, then on up and down: its neighbours are covered from the side, those above and below from their edge. */
  private fun grow(p: Float) {   // popRight, popTop: where its top right corner would be as a pop-up; the way out travels from there to the corner of the screen
    if (comes) { over[0] = -EDGE; over[1] = -EDGE; over[2] = f.w + 2 * EDGE; over[3] = f.h + 2 * EDGE; popRight = f.w; popTop = 0f; return }   // the number carries itself; the page comes up behind it all over, no card grows round it
    val u = whole.v; val x = mix(pop[0], 0f, u); val y = mix(pop[1], 0f, u); val w = mix(pop[2], f.w, u); val h = mix(pop[3], f.h, u); val swing = if (p > 1 && u < 0.5f) 9 * (p - 1) / 0.06f else 0f; val q = wider(p); val s = clamp(p)
    over[0] = f.px(mix(home[0], x, q)); over[1] = f.px(mix(home[1], y, s) - swing); over[2] = f.px(mix(home[2], w, q)); over[3] = f.px(mix(home[3], h, s))
    popRight = mix(home[0] + home[2], pop[0] + pop[2], q); popTop = mix(home[1], pop[1], s) - swing
  }
  /** How large the page's things are, and how much of its empty top the pop-up leaves out. */
  val scale get() = mix(1f, mix(popZ, 1f, whole.v), clamp(page.v)); val lifted get() = 26 * popZ * (1 - whole.v) * clamp(page.v)
  /** The page of the big number: it has no widget to grow out of. */
  val comes get() = fromNumber && stage.through
  /** How round the page's corners still are. */
  val corner get() = look.size("corner") * (1 - sm(0.80f, 1f, page.v) * sm(0.55f, 1f, whole.v))
  val isPop get() = opened != null && page.t > 0 && whole.t < 0.5f
  /** Everything else steps back a little behind a pop-up or the panel. */
  val dim get() = max(if (opened != null) clamp(page.v) * (1 - whole.v) else clamp(weigh.p.v), 0.7f * clamp(cells.tray.v)); val lit get() = 1 - dim * mix(0.46f, 0.34f, stage.day.v)
  /** How much of those below it a stack shows; less where it is low. */
  private fun peek(c: Cell) = c.stack.v * mix(12f, 7f, clamp(lowOf(c.now.h)) * c.part[SMALL])
  fun lowOf(h: Float) = clamp((79 - h) / 12, 0f, 1.4f)
  /** The panel, and the row and the round button it can grow out of. */
  fun tray(out: FloatArray) { val n = (cells.left.size + 1) / 2; val g = panel; g[0] = side; g[1] = f.top + 36; g[2] = f.w - 2 * side; g[3] = 58 + n * tileH + 8; if (fromRow) rowAt(from) else { from[0] = f.w - 62; from[1] = f.top + 36; from[2] = 48f; from[3] = 48f }; val q = cells.tray.v; for (i in 0..3) out[i] = mix(from[i], g[i], if (i % 2 == 0) wider(q) else q) }
  private val panel = FloatArray(4); private val from = FloatArray(4)
  /** How high a line of tiles is, with the room under it. */
  val tileH get() = clamp((f.foot - f.top - 36 - 72) / max(1, (cells.left.size + 1) / 2), 44f, 62f)
  fun rowAt(out: FloatArray) { out[0] = side; out[1] = stage.listTop + foot.v; out[2] = f.w - 2 * side; out[3] = ROW }

  /** Behind what opens the words of the others step back (lit) and their glass goes darker (Panes.darker), but stays whole: thinner, it would show the sharp place through itself. */
  fun step(dt: Float, now: Double) {
    val go = cells.busy; if (go || moved) cells.tick(now); moved = go
    roll.step(dt); weigh.step(dt, now); small.step(dt, now); val up = stage.list.v > (if (parted) 0.54f else 0.64f); if (up != parted) { parted = up; stage.feel(5); val s = look.spring(if (up) "part" else "join"); part.damp = s[1]; part.to(if (up) 1f else 0f, s[0]) }
    if (opened != null && page.t == 0f && page.still) { openedIn?.open = false; opened = null; openedIn = null; fromNumber = false }
    if (openedIn != null && openedIn !in cells.all) openedIn = opened?.let { cells.cell(it) }
    stage.number.hide.aim(if (opened != null && !flies && page.t > 0f && whole.t > 0.5f) 1f else 0f, if (page.t > 0f) 0.55f else 0.62f)   // a whole page takes the number's place: it sets behind the land, and rises again with the way back
    val act = cells.act?.takeIf { (cells.mode != 0 || cells.lift.v > 0.01f) && it in cells.all }; val fl = cells.flying?.takeIf { it in cells.all }; lead = fl ?: act; shown.clear(); for (c in cells.all) if (c !== lead) shown.add(c); shown.addAll(cells.going); lead?.let { shown.add(it) }
    onTop = if (opened != null) PAGE else if (weigh.up) WEIGH else if (cells.tray.v > 0.002f) TRAY else if (lead != null) HELD else NOTHING; if (onTop == TRAY) tray(over)
    val glass = clamp(stage.glass.v) * stage.pillOn; val w01 = clamp(stage.list.v); val top = stage.listTop; val dm = lit
    for (c in shown) {
      place(c, c.box); val b = c.box; c.peek = peek(c); b[3] -= c.peek; val out = c !in cells.all
      if (c === openedIn) { b.copyInto(home); c.high = b[3]; c.rest = b[2]; grow(page.v); over.copyInto(b); c.o = glass; c.said = 1f; continue }
      if (c === weigh.cell) { for (i in 0..3) b[i] = f.px(b[i]); c.high = b[3]; c.rest = b[2]; weigh.place(b); weigh.box.copyInto(over); c.o = glass; c.said = 1 - sm(0f, 0.13f, weigh.p.v); continue }
      if (out) { val s = 0.12f * (1 - clamp(c.there.v)); b[0] += b[2] * s / 2; b[1] += b[3] * s / 2; b[2] *= 1 - s; b[3] *= 1 - s }
      val y = b[1]; for (i in 0..3) b[i] = f.px(b[i]); c.high = b[3]; c.rest = b[2]; var a = glass * seen(c) * clamp(c.there.v) * cells.seen(c); c.under?.let { a *= clamp(hypot(it.ox.v, it.oy.v) / 60) }
      if (!stage.through && y + b[3] < f.top + 110 && cells.mode == 0) a *= sm(f.top + 52, f.top + 118, y + b[3]); if (y > (if (stage.through) f.h + 30 else f.bar + 24)) a = 0f
      if (cells.edit.v > 0f && c !== lead) a *= mix(1f, sm(f.top - 44, f.top - 2, y) * (1 - sm(f.bar - 26, f.bar - 6, y)), clamp(cells.edit.v))   // (they are all there now, but none runs up under the phone's clock, or looks out between the pill and Done)
      val far = clamp((y - top) / 420); c.o = a; c.said = dm * (if (c === fl) sm(0.12f, 0.6f, cells.fly.v) else if (c.alone) sm(0.50f, 0.95f, c.there.v) else 1f) * if (w01 >= 1) 1f else sm(0.09f + 0.30f * far, 0.40f + 0.42f * far, w01)
      if (c === lead) { b.copyInto(over); if (c === fl) { val q = clamp(cells.fly.v); val s = cells.from; over[0] = f.px(mix(s.x, b[0], q)); over[1] = f.px(mix(s.y + top, b[1], q)); over[2] = f.px(mix(s.w, b[2], q)); over[3] = f.px(mix(s.h, b[3], q)) } }   // its glass comes out of the whole panel, its words out of their tile
    }
    if (opened != null && openedIn == null) grow(page.v)
    val e = clamp(cells.edit.v); rowOn = 0f; if (e <= 0f) return; val spare = cells.unused().isNotEmpty(); val tr = clamp(cells.tray.v); more = if (spare || e < 0.5f) 1f else 0.4f; rowAt(r4)
    if (spare) rowOn = e * (1 - sm(f.bar - 44, f.bar - 20, r4[1])) * (if (fromRow) 1 - sm(0f, 0.12f, tr) else if (onTop == TRAY && inside(r4[0] + 40, r4[1] + 26)) 0f else 1f) * if (cells.mode != 0) 0.45f else 1f
  }
  /** How much of a word may be seen here: what lies on top may have reached it, and behind a pop-up all of them step back. The number's page comes up everywhere at once: they are away before its own words are there. */
  fun free(y: Float, h: Float = 26f, right: Float = 999f) = lit * (if (onTop == PAGE && fromNumber) 1 - sm(0.06f, 0.28f, page.v) else 1f) * if (onTop == NOTHING || comes) 1f else 1 - (if (fromNumber) sm(0f, 0.12f, page.v) else 1f) * sm(-6f, 20f, y + h - over[1]) * sm(-10f, 12f, right - over[0]) * sm(-2f, 26f, over[1] + over[3] - y)

  // ---------- opening and closing ----------
  fun at(x: Float, y: Float): Cell? = if (stage.list.v < 0.3f || y >= f.bar) null else cells.all.lastOrNull { it.o > 0.5f && x >= it.box[0] && x < it.box[0] + it.box[2] && y >= it.box[1] && y < it.box[1] + it.box[3] }
  /** The one whose corner lies under the finger: of two, the nearest. */
  fun cornerAt(x: Float, y: Float): Cell? = if (stage.list.v < 0.5f || y >= f.bar - 2) null else cells.all.filter { it.o > 0.5f }.minByOrNull { cells.toCorner(it, it.box, x, y) }?.takeIf { cells.toCorner(it, it.box, x, y) < 38 }
  /** tall: how high the widget's own part of its page is. */
  fun open(c: Cell, tall: Float) {
    if (opened != null && openedIn !== c) return; if (opened == null) {
      opened = c.id; openedIn = c; c.open = true; page.at(0f); roll.at(0f); val small = c.id in cells.pops; whole.at(if (small) 0f else 1f); if (small) { popZ = (f.w - 2 * side) / f.w; val h = (tall - 26) * popZ + 20; pop[0] = side; pop[1] = clamp(c.box[1] + c.box[3] / 2 - h / 2, f.top + 100, f.foot - h); pop[2] = f.w - 2 * side; pop[3] = h }
    }
    val s = look.spring(if (whole.t < 0.5f) "openPop" else "open"); page.damp = s[1]; page.to(1f, s[0]); stage.feel(6)
  }
  /** The page of the big number: always a whole one, out of the place where the number stands (home). */
  fun openNumber(id: String) { if (opened != null) return; opened = id; openedIn = null; fromNumber = true; page.at(0f); roll.at(0f); whole.at(1f); val s = look.spring("open"); page.damp = s[1]; page.to(1f, s[0]); stage.feel(6) }
  /** Shut at once, while nobody looks: the widgets are in the pill again. */
  fun shut() { openedIn?.open = false; opened = null; openedIn = null; fromNumber = false; held = false; dragging = false; rolling = false; rising = false; weigh.shut(); small.shut(); note.shut(); page.at(0f); whole.at(1f); roll.at(0f); parted = false; part.at(0f) }
  /** The same glass goes on to the whole page. */
  fun full(vel: Float = whole.vel) { if (!isPop) return; val s = look.spring("full"); whole.to(1f, s[0], vel); stage.feel(6) }
  fun close(vel: Float = page.vel) { if (opened == null) return; val s = look.spring(if (whole.v < 0.5f) "closePop" else "close"); page.damp = s[1]; page.to(0f, s[0], vel) }

  // ---------- the finger on a page: it holds the page's own spring, on the way up, on the way down and when it stands ----------
  private var held = false; private var dragging = false; private var rolling = false; private var rising = false; private var popped = false; private var r0 = 0f; private var after = false; private var px = 0f; private var py = 0f; private var p0 = 0f; private val trace = Trace()
  private val way get() = f.h * if (popped) 0.42f else 0.62f; private val rise get() = max(120f, pop[1])
  /** True when this finger belongs to the page. */
  fun down(x: Float, y: Float, t: Double): Boolean {
    if (opened == null || (page.t == 0f && !inside(x, y))) return false; held = true; dragging = false; after = false; rising = false; popped = whole.t < 0.5f || whole.v < 0.5f; rolling = !roll.still; if (rolling) { r0 = roll.now; roll.at(r0) }; px = x; py = y; trace.start(x, y, t); return true
  }
  fun inside(x: Float, y: Float) = x >= over[0] && x < over[0] + over[2] && y >= over[1] && y < over[1] + over[3]
  fun move(x: Float, y: Float, t: Double) {
    if (!held) return; trace.add(x, y, t); val dx = x - px; val dy = y - py
    if (rolling) { val r = r0 - dy; if (r >= 0f || page.v < 0.999f) { roll.hold(r, f.h); return }; roll.at(0f); rolling = false; dragging = true; after = true; py = y; p0 = page.v; return }   // rolled back to its top, the same finger goes on and takes the page along
    if (rising) { whole.hold(clamp(-dy / rise)); return }
    if (!dragging) {
      if (hypot(dx, dy) < 7 || abs(dy) < abs(dx) * 0.8f) return
      if (popped && dy < 0 && page.t > 0f && page.v > 0.9f) { rising = true; py = y; return }
      if (page.v > 0.999f && page.t > 0f && whole.v > 0.999f && (dy < 0 || roll.now > 0.5f)) { if (roll.most <= 0f && dy < 0) return; rolling = true; r0 = roll.now; py = y; return }
      dragging = true; py = y; p0 = min(1f, page.v)
    }
    page.hold(clamp(p0 - (y - py) / way, 0.02f, 1f))
  }
  /** True when it was a tap. */
  fun lift(x: Float, y: Float, t: Double, ok: Boolean = true): Boolean {
    if (!held) return false; held = false; if (rolling) { rolling = false; roll.go(clamp(-trace.vy(t), -7000f, 7000f)); return false }
    if (rising) { rising = false; val v = trace.vy(t); if (v < -300 || (whole.v > 0.25f && v < 200)) { whole.t = 0f; full(-v / rise) } else whole.to(0f, look.spring("closePop")[0], -v / rise); return false }; if (!dragging) return ok
    dragging = false; val w = -trace.vy(t) / way; if (after && page.v > 0.9f) { val s = look.spring("catch"); page.damp = s[1]; page.to(1f, s[0], max(w, -0.7f)) } else if (w < -0.7f || (w < 0.5f && page.v < (if (p0 < 0.5f) 0.5f else 0.80f))) close(w) else { val s = look.spring("catch"); page.damp = s[1]; page.to(1f, s[0], w) }
    return false
  }
  val holding get() = dragging || rising
  /** The finger moves the page itself. */
  val busy get() = holding || rolling

  companion object { /** How high the row is that brings another widget. */ const val ROW = 52f; /** So far outside the screen lies the edge of a page that has none. */ private const val EDGE = 24f; const val NOTHING = 0; const val PAGE = 1; const val TRAY = 2; const val HELD = 3; const val WEIGH = 4 }
}
