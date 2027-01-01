package dev.aven2.home.stage

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sign

const val SMALL = 0; const val SQUARE = 1; const val WIDE = 2; const val BIG = 3

/** A place in the list, in points: across from the screen's left side, down from the first widget's top edge. */
class Spot(@JvmField var x: Float = 0f, @JvmField var y: Float = 0f, @JvmField var w: Float = 0f, @JvmField var h: Float = 0f) {
  /** In which column (-1: across both), and whether it hangs on the right side. */
  @JvmField var col = -1; @JvmField var right = false
  fun set(o: Spot) { x = o.x; y = o.y; w = o.w; h = o.h; col = o.col; right = o.right }
  fun copy() = Spot().also { it.set(this) }
}

/** One spot in the list: the widgets in it (more than one is a stack), its size, and how far it still is from where it belongs. */
class Cell internal constructor(val keys: ArrayList<String>, size: Int, col: Int, private val springs: Springs, private val calm: Boolean) {
  var size = size; internal set; var col = col; internal set; var at = 0; internal set
  /** The widget that lies in front. */
  val id get() = keys[at]
  /** What another one of the stack would show: d 1 the next, -1 the one before. */
  fun turn(d: Int) = keys[(at + d + keys.size) % keys.size]

  // place and size, each on a spring of its own, all alike, so the gaps between them never change on the way
  internal val ox = own(); internal val oy = own(); internal val ow = own(); internal val oh = own(); internal val four = arrayOf(ox, oy, ow, oh); internal var hand = 0
  private fun own() = springs.spring(0f, "move")
  /** Is it there; is it a stack; how far the front one is slid aside; how far it is pressed; is another one held over it. */
  val there = springs.spring(1f, "there"); val stack = springs.spring(if (keys.size > 1) 1f else 0f, "stack"); val slid = springs.spring(0f, "slide"); val press = springs.spring(0f, "press"); val lit = springs.spring(0f, 0.24f)
  /** The one in front has just come there because the one before it was taken away: its words come when the other's have gone. */
  val fresh = springs.spring(1f, 0.34f); internal val narrow = springs.spring(0f, 0.24f); internal val ghost = springs.spring(1f, 0.12f)
  /** Where its mark is: at its corner (0), or in along the rim, away from the screen's edge (1). */
  val mark = springs.spring(if (size >= WIDE) 1f else 0f, 0.34f)
  internal fun forget() { for (s in four) springs.drop(s); for (s in arrayOf(there, stack, slid, press, lit, fresh, narrow, ghost, mark)) springs.drop(s) }

  /** Where it belongs with the sizes they all have just now; where it is; and its left side and width before a neighbour made it narrow. */
  internal val home = Spot(); val now = Spot(14f, 0f, 100f, 100f); internal var fullX = 14f; internal var fullW = 100f
  /** How much of each of the four sizes it is just now. */
  val part = FloatArray(4)
  internal var from = FloatArray(4); internal var let: FloatArray? = null; internal var len = 0f; internal var dirW = 0f; internal var dirH = 0f
  internal var side = 0; internal var out = 0; internal val held = Spot(); internal var inn: Boolean? = null; internal var under: Cell? = null; internal var rides = false; internal var alone = false
  internal val was = Spot(); internal var hadWas = false; internal val left4 = FloatArray(4); internal var round = -1.0; internal var late = 0; internal var far = Float.NaN; internal var stuck = 0.0
  /** The first of the places where the list rests at which it is there down to its foot. */
  var comes = 0
  /** At which of the places where the list rests it is whole. */
  internal var whole = BooleanArray(0)

  /** Its glass on the screen in this picture (left, top, width, height), how much of it there is, of the words on it, and how far those below it look out from under it. */
  val box = FloatArray(4); var o = 0f; var said = 0f; var peek = 0f; var open = false
  /** How wide and how high it stands in the list, also while it is open. */
  var rest = 0f; var high = 0f
}

/**
 * The widgets he shapes himself: hold one and they are his to change. Pull a corner and it grows through its sizes, drag it and it moves,
 * put one on another and they are a stack. The others make room at once and nobody ever lies under another.
 * It is the sketch's cells.js, part for part; every place is counted in the list itself, the screen says where the list is just now.
 */
class Cells(private val springs: Springs, private val gap: Float, private val rim: Float, private val calm: Boolean) {
  val all = ArrayList<Cell>()
  /** On their way out: taken away, or lying under the one that was put on them. */
  val going = ArrayList<Cell>()
  /** Those that open as a small pop-up instead of a whole page. */
  val pops = HashSet<String>()
  /** All there are. */
  var every: List<String> = emptyList()
  /** The one in his hand; a finger that rests on one; he is changing them; the panel with the others; one on its way out of it. */
  val lift = springs.spring(0f, "lift"); val pre = springs.spring(0f, 0.34f); val edit = springs.spring(0f, "edit"); val tray = springs.spring(0f, "panel"); val fly = springs.spring(1f, "panel")
  var act: Cell? = null; private set; var resting: Cell? = null; var chosen: Cell? = null; var flying: Cell? = null; private set; var editing = false; private set
  /** What he does with the one in his hand. */
  var mode = 0; private set
  /** The one it is held over, and whether letting go would stack them. */
  var over: Cell? = null; private set; var armed = false; private set; private var overAt = 0.0
  /** Those in the panel, as they were when it opened. */
  var left: List<String> = emptyList(); private set
  /** The panel, and the tile in it, that the flying one came from. */
  val from = Spot(); val tile = Spot()
  private var solid: Cell? = null; private var plan = Plan(emptyList(), 0f); private var time = 0.0; private var began = 0.0
  /** Something for the hand; there is something to keep. */
  var feel: (Int) -> Unit = {}; var keep: () -> Unit = {}
  /** The list is another one now, and this is the widget he had in his hand. */
  var landed: (Cell?) -> Unit = {}

  val wide = FloatArray(4); val tall = FloatArray(4); private var w = 412f; private var half = 186f; private var full = 384f
  private class Plan(val out: List<Pair<Cell, Int>>, val h: Float) { fun col(c: Cell) = out.first { it.first === c }.second }
  /** How long the whole list is. */
  val length get() = plan.h
  val soft = if (calm) 1f else 0.82f

  fun cell(id: String) = all.find { id in it.keys }
  fun unused() = every.filter { k -> all.none { k in it.keys } }
  /** One cell for each: its widgets, its size, its column. */
  fun load(list: List<Triple<List<String>, Int, Int>>) { for (c in all) c.forget(); for (g in going) g.forget(); all.clear(); going.clear(); for ((k, s, c) in list) all.add(Cell(ArrayList(k), s, c, springs, calm)); reset() }
  private fun reset() { for (s in arrayOf(lift, pre, edit, tray)) s.at(0f); fly.at(1f); act = null; solid = null; resting = null; over = null; armed = false; flying = null; chosen = null; editing = false; mode = 0 }
  /** The columns they have come to stand in, to be kept with the rest. */
  fun settle() { for ((c, k) in plan.out) if (k >= 0) c.col = k }

  fun size(w: Float, tall: FloatArray) {
    this.w = w; half = floor((w - 2 * rim - gap) / 2); full = w - 2 * rim; wide[SMALL] = half; wide[SQUARE] = half; wide[WIDE] = full; wide[BIG] = full; tall.copyInto(this.tall)
    for (c in all) { for (s in c.four) s.at(0f); c.narrow.at(0f); c.ghost.at(1f); c.out = 0; c.len = 0f; one(c.size, c.part) }; solid = null; plan = pack(all); places()
  }
  private fun one(s: Int, to: FloatArray) { for (i in 0..3) to[i] = if (i == s) 1f else 0f }
  /** How much of each size it is just now. In his hand its width and height say so; changing by itself it goes straight from the one to the other. */
  private fun parts(c: Cell) {
    val w = c.now.w; val h = c.now.h; val p = c.part
    if (act === c && mode == SIZE) { val u = clamp((w - half) / (full - half)); val lo = mix(tall[0], tall[2], u); val hi = mix(tall[1], tall[3], u); val v = clamp((h - lo) / (hi - lo)); p[0] = (1 - u) * (1 - v); p[1] = (1 - u) * v; p[2] = u * (1 - v); p[3] = u * v; return }
    if (c.len == 0f || (c.ow.still && c.oh.still)) { c.len = 0f; one(c.size, p); return }
    val k = clamp((c.ow.v * c.dirW + c.oh.v * c.dirH) / c.len); for (i in 0..3) p[i] = mix(if (i == c.size) 1f else 0f, c.from[i], k)
  }
  /** Everything rises: a half one goes to the column that ends higher up, a wide one across both. Over a wide one there is never a hole: what would leave one goes under it. */
  private fun pack(list: List<Cell>): Plan {
    val q = ArrayList(list); val out = ArrayList<Pair<Cell, Int>>(list.size); val n = FloatArray(2); fun hi(c: Cell) = tall[c.size] + gap
    while (q.isNotEmpty()) {
      val c = q.removeAt(0); if (c.size < WIDE) { val k = if (abs(n[0] - n[1]) < 1) c.col else if (n[0] < n[1]) 0 else 1; n[k] += hi(c); out.add(c to k); continue }
      if (abs(n[0] - n[1]) > 1) { val k = if (n[0] < n[1]) 0 else 1; val room = abs(n[0] - n[1]) + 1; val i = q.indexOfFirst { it.size < WIDE && hi(it) <= room }; if (i >= 0) { val o = q.removeAt(i); n[k] += hi(o); out.add(o to k); q.add(0, c); continue } }   // a hole beside one that stands alone: the next that fits comes up into it
      out.add(c to -1); n[0] = max(n[0], n[1]) + hi(c); n[1] = n[0]
    }
    return Plan(out, max(n[0], n[1]) - gap)
  }
  /** Where they are with the sizes they have just now (still: at rest). */
  private inline fun where(p: Plan, still: Boolean, put: (Cell, Float, Float, Float, Float, Int, Boolean) -> Unit) {
    var y0 = 0f; var y1 = 0f
    for (i in p.out.indices) { val (c, k) = p.out[i]; val w = wide[c.size] + if (still) 0f else c.ow.v; val h = tall[c.size] + if (still) 0f else c.oh.v; val t = if (k < 0) max(y0, y1) else if (k == 0) y0 else y1; val right = (if (k < 0) c.col else k) > 0
      put(c, if (right) this.w - rim - w else rim, t, w, h, k, right); if (k < 0) { y0 = t + h + gap; y1 = y0 } else if (k == 0) y0 += h + gap else y1 += h + gap }
  }
  private fun spots(p: Plan, still: Boolean) = HashMap<Cell, Spot>().also { m -> where(p, still) { c, x, y, w, h, k, r -> m[c] = Spot(x, y, w, h).also { it.col = k; it.right = r } } }
  /** Where each one is when everything has come to rest. */
  fun atRest(): Map<Cell, Spot> = spots(plan, true)
  private fun places() {
    where(plan, false) { c, x, y, w, h, k, r -> val b = c.home; b.x = x; b.y = y; b.w = w; b.h = h; b.col = k; b.right = r; val n = c.now; c.fullX = x + c.ox.v; n.y = y + c.oy.v; c.fullW = w; n.h = h; n.w = max(0f, w - c.narrow.v); n.x = c.fullX + if (c.side == 1) w - n.w else 0f }
    for (g in going) if (g.rides) g.under?.home?.let { g.now.x = it.x + g.ox.v; g.now.y = it.y + g.oy.v }
  }
  private class Was(val x: Float, val y: Float, val w: Float, val h: Float, val size: Int, val part: FloatArray)
  /** Change something: everything goes on from exactly where it is, at the speed it has. */
  private fun reflow(resp: Float = 0.40f, change: () -> Unit) {
    places(); val was = HashMap<Cell, Was>(); for (c in all) { parts(c); was[c] = Was(c.fullX, c.now.y, c.fullW, c.now.h, c.size, c.part.copyOf()) }; change(); plan = pack(all)
    for (c in all) { val o = was[c] ?: continue; c.ow.v = o.w - wide[c.size]; c.oh.v = o.h - tall[c.size] }
    val r = spots(plan, false); fun go(s: Spring) { s.t = 0f; s.resp = resp; s.damp = 0.86f; s.still = false; if (calm) s.at(0f) }
    for (g in going) { val b = r[g.under] ?: continue; g.ox.v = g.now.x - b.x; g.oy.v = g.now.y - b.y; g.rides = true; go(g.ox); go(g.oy) }
    for (c in all) {
      val o = was[c] ?: continue; val b = r.getValue(c); if (c.hand != MOVE) { c.ox.v = o.x - b.x; c.oy.v = o.y - b.y }
      if ((o.size != c.size || c.let != null) && c.hand != SIZE) { val a = c.ow.v; val d = c.oh.v; c.from = c.let ?: o.part; c.let = null; c.len = abs(a) + abs(d); c.dirW = sign(a); c.dirH = sign(d); if (c.len < 0.5f) c.len = 0f }
      for (i in 0..3) { if (c.hand == (if (i < 2) MOVE else SIZE)) continue; val s = c.four[i]; if (abs(s.v) < 1e-3f && abs(s.vel) < 1e-3f) s.at(0f) else go(s) }
    }
    crossing(was); places()
  }

  // ---------- making room ----------
  // The one he pulls pushes its neighbour narrow; the neighbour slips down through what is left and opens again under it. Whoever would run into another one waits until that one is out of the way.
  // Only the one that has to get past another, where there is no way round, steps out of its old place and in again at its new one, as the small words do
  private fun lies(a: Spot, b: Spot, g: Float) = min(min(a.x + a.w, b.x + b.w) - max(a.x, b.x), min(a.y + a.h, b.y + b.h) - max(a.y, b.y)) + g
  /** How much of it is to be seen: not while it steps from one place to another, nor while there is hardly any of it. */
  fun seen(c: Cell) = clamp(c.ghost.v) * if (c.narrow.v > 1) sm(0.28f * half, 0.66f * half, c.now.w) else 1f
  private fun loose(c: Cell) = c !== act && c !== flying
  private fun firm(c: Cell) = c === solid || (c === act && mode == 0)   // the one he pulls, or the one that lands
  private fun crossing(was: Map<Cell, Was>) {   // who has to get past whom
    began = time; for (c in all) c.late = 0; if (calm) return; val t = spots(plan, true); val m = Spot(); val n = Spot()
    fun way(a0: Float, an: Float, b0: Float, bn: Float) = min(a0 + an, b0 + bn) - max(a0, b0) > 4
    fun mid(o: Was, s: Spot, u: Float, to: Spot) { to.x = mix(o.x, s.x, u); to.y = mix(o.y, s.y, u); to.w = mix(o.w, s.w, u); to.h = mix(o.h, s.h, u) }
    for (i in all.indices) for (j in i + 1 until all.size) {
      val a = all[i]; val b = all[j]; val fa = was[a] ?: continue; val fb = was[b] ?: continue; if ((!loose(a) && !firm(a)) || (!loose(b) && !firm(b)) || a.out != 0 || b.out != 0) continue
      val ta = t.getValue(a); val tb = t.getValue(b); val fx = way(fa.x, fa.w, fb.x, fb.w); val tx = way(ta.x, ta.w, tb.x, tb.w); val fy = way(fa.y, fa.h, fb.y, fb.h); val ty = way(ta.y, ta.h, tb.y, tb.h)
      var run = 0f; if (a !== solid && b !== solid) for (k in 1..9) { mid(fa, ta, k / 10f, m); mid(fb, tb, k / 10f, n); run = max(run, lies(m, n, 0f)) }
      val past = run > 40 || (fx && tx && !fy && (fa.y < fb.y) != (ta.y < tb.y)) || (!fx && !tx && fy && ty && (fa.x < fb.x) != (ta.x < tb.x)); if (!past) continue
      fun far(f: Was, g: Spot) = abs(f.x - g.x) + abs(f.y - g.y) - 0.002f * g.w * g.h
      stepOut(if (!loose(a)) b else if (!loose(b)) a else if (far(fa, ta) >= far(fb, tb)) a else b)
    }
  }
  private fun stepOut(c: Cell) { if (c.out != 0 || !loose(c)) return; c.out = 1; c.held.x = c.fullX; c.held.y = c.now.y; c.held.w = c.fullW; c.held.h = c.now.h; c.ghost.to(0f, 0.13f) }
  private fun toSide(c: Cell, k: Int) { if (k == c.side) return; if (c.narrow.v > 0) { c.ox.v += (if (c.side == 1) 1 else -1) * c.narrow.v; c.ox.still = false }; c.side = k }   // which of its edges stands still while it is narrow
  private fun set(s: Spring, v: Float) { s.v = v; s.vel = 0f; s.still = false }
  private fun free(c: Cell, v: Float) { c.narrow.to(v, if (v > c.narrow.v) 0.15f else 0.30f) }
  private val was = Spot()
  private fun giveRoom(t: Double) {   // after the springs, before anything is drawn
    val g = gap; var a = solid
    if (a != null && mode == 0 && (act !== a || a.four.all { it.still }) && all.all { it.narrow.still && it.narrow.v < 0.5f }) solid = null; if (a != null && a !in all) solid = null; a = solid
    for (c in all) if (c.out == 1) {   // out of the old place, where it stood
      if (c.ghost.v > 0.06f) { set(c.ow, c.held.w - wide[c.size]); set(c.oh, c.held.h - tall[c.size]); places(); set(c.ox, c.held.x - c.home.x); set(c.oy, c.held.y - c.home.y) } else { c.out = 2; c.ghost.at(0f); for (s in c.four) s.at(0f); c.narrow.at(0f); c.len = 0f; c.inn = false; c.side = if (c.home.right) 1 else 0 }
      places()
    }
    if (all.any { it.out == 1 && it.ghost.v > 0.35f }) for (c in all) if (c !== a && c.out == 0 && loose(c) && c.round == began) for (i in 0..3) set(c.four[i], c.left4[i]); places()
    for (n in 0 until 2) {
      if (a == null) { for (c in all) if (c.narrow.t != 0f) free(c, 0f) } else for (c in all) {   // the one he pulls, and whoever stands beside it
        if (c === a || c.out == 2 || !loose(c)) continue; val p = a.now; val r = c.now
        if (c.out != 0) { val s = c.side; val d = if (s == 1) p.x + p.w + g - c.fullX else c.fullX + c.fullW + g - p.x; if (s != (if (a.home.right) 1 else 0) && d > c.narrow.v && r.y + r.h > p.y - g && r.y < p.y + p.h + g) { set(c.narrow, min(d, c.fullW)); c.narrow.t = c.narrow.v }; continue }
        val m = if (c.inn == true) 7f else 0.5f; if (!(r.y + r.h > p.y - g + m && r.y < p.y + p.h + g - m)) { if (c.inn == true || c.narrow.t != 0f) { c.inn = false; free(c, 0f) }; toSide(c, if (c.home.right) 1 else 0); continue }
        val mine = if (a.home.right) 1 else 0; fun away() { val q = if (c.hadWas) c.was else r; set(c.oy, (if (q.y + q.h / 2 < p.y + p.h / 2) p.y - g - r.h else p.y + p.h + g) - c.home.y) }
        if (c.inn == null) { val q = if (c.hadWas) c.was else r; val z = if (a.hadWas) a.was else p; val s = if (q.x + q.w / 2 > z.x + z.w / 2) 1 else 0; c.inn = min(q.y + q.h, z.y + z.h) - max(q.y, z.y) > -g + 1 && (if (s == 1) q.x - z.x - z.w else z.x - q.x - q.w) > g - 2; if (c.inn == true) toSide(c, s) }
        if (c.side == mine) { c.inn = false; free(c, 0f); away(); continue }
        val have = if (c.side == 1) c.fullX + c.fullW - (p.x + p.w + g) else p.x - g - c.fullX; val need = clamp(c.fullW - have, 0f, c.fullW)
        if (calm) { set(c.narrow, need); c.narrow.t = need; c.inn = true; continue }
        if (c.inn == true) { if (need >= c.narrow.v) set(c.narrow, need); c.narrow.t = need; c.narrow.resp = 0.2f; c.narrow.still = false }
        else if (have >= 0.40f * half && c.narrow.v >= need - 1.5f) { c.inn = true; if (need > c.narrow.v) set(c.narrow, need); c.narrow.t = need; c.narrow.still = false }
        else { if (have >= 0.40f * half || need < c.narrow.t) free(c, need); away() }
      }
      places(); if (calm) break
      for (i in all.indices) for (j in i + 1 until all.size) {   // the others among themselves
        val x = all[i]; val y = all[j]; if (x.out != 0 || y.out != 0 || x === a || y === a || !loose(x) || !loose(y) || !x.hadWas || !y.hadWas) continue; val p = x.now; val q = y.now; if (lies(p, q, g) < 0.6f) continue
        val p1 = x.was; val q1 = y.was; val sx = max(q1.x - p1.x - p1.w, p1.x - q1.x - q1.w); val sy = max(q1.y - p1.y - p1.h, p1.y - q1.y - q1.h)
        if (sy >= sx) { val first = abs(p.y - p1.y) >= abs(q.y - q1.y); val c = if (first) x else y; val r = c.now; val o = if (first) q else p; val v = (if (c.was.y < (if (first) q1 else p1).y) o.y - g - r.h else o.y + o.h + g) - c.home.y; if (abs(v) <= abs(c.oy.v) + 260) { set(c.oy, v); c.late++ } }
        else { val l = if (p1.x < q1.x) x else y; val r = if (l === x) y else x; val gl = l.now; val gr = r.now; val dl = gl.x + gl.w - l.was.x - l.was.w; val dr = r.was.x - gr.x
          if (dl >= dr) { val v = gr.x - g - gl.x - gl.w; if (l.ow.v < -1) set(l.ow, l.ow.v + v) else set(l.ox, l.ox.v + v); l.late++ } else { val v = gl.x + gl.w + g - gr.x; if (r.ow.v < -1 && r.home.right) set(r.ow, r.ow.v - v) else set(r.ox, r.ox.v + v); r.late++ } }
        places()
      }
    }
    for (c in all) {
      if (c.out == 2) { var busy = 0f; for (o in all) if (o !== c && !(o.out == 2 && all.indexOf(o) < all.indexOf(c)) && o !== flying && (o !== act || firm(o))) busy = max(busy, lies(c.now, o.now, 0f)); if (busy < 2) { c.out = 0; c.oy.v = -12f; c.oy.vel = 0f; c.oy.t = 0f; c.oy.resp = 0.34f; c.oy.still = false; c.ghost.to(1f, 0.24f); feel(4) } }
      else if (c.out == 0 && !calm && loose(c)) {   // and should two ever meet all the same, the one that gives way isn't seen there
        val far = abs(c.ox.v) + abs(c.oy.v); var m = 0f; for (o in all) if (o !== c && o.out == 0 && o !== flying && (o === a || (loose(o) && abs(o.ox.v) + abs(o.oy.v) < far))) m = max(m, lies(c.now, o.now, 0f))
        val stuck = far > 24 && far > (if (c.far.isNaN()) 1e9f else c.far) - 0.4f; c.far = far; if (!stuck) c.stuck = t
        if (mode == 0 && (t - c.stuck > 110 || (c.late > 60 && t - began > 1100))) { c.late = 0; c.stuck = t; stepOut(c) } else if (m > 2.5f && c.ghost.t != 0f) c.ghost.to(0f, 0.10f) else if (m <= 0 && c.ghost.t == 0f) c.ghost.to(1f, 0.24f)
      }
    }
    places(); for (c in all) { c.was.set(c.now); c.hadWas = true; for (i in 0..3) c.left4[i] = c.four[i].v; c.round = began }
  }

  // ---------- in his hand ----------
  private fun held(c: Cell) = if (act === c) lift.v else if (resting === c) 0.30f * pre.v else 0f
  private fun heldAny() = if (act != null) lift.v else if (resting != null) 0.30f * pre.v else 0f
  private fun swell(c: Cell): Float { if (calm) return 0f; val h = held(c); val k = if (mode == SIZE && act === c) 0.25f else 1f; return 6.5f * h * k - 1.6f * c.press.v * clamp(1 - 3 * h) + 5 * c.lit.v - 7 * (1 - clamp(c.ghost.v)) - if (h != 0f) 0f else 1.8f * heldAny() + 1.2f * edit.v }
  /** Its glass, in the list. */
  fun glass(c: Cell, out: FloatArray) { val r = c.now; val e = swell(c); val up = if (calm) 0f else (if (mode == SIZE) 2 else 5) * held(c); out[0] = r.x - e; out[1] = r.y - e - up; out[2] = r.w + 2 * e; out[3] = r.h + 2 * e }
  fun start(c: Cell?, byHand: Boolean) { editing = true; resting = null; chosen = c; edit.to(1f, 0.30f); if (byHand) feel(16) }
  fun end(t: Double) { if (!editing) return; if (mode != 0) drop(0f, 0f, t); editing = false; chosen = null; shutTray(); edit.to(0f, 0.26f); keep() }

  private class Grab(val x: Float, val y: Float) {
    var right = false; var t0 = false; var w0 = false; var h0 = 0f; var y0 = 0f; var e = 0f; var uE = Float.NaN; var vE = 0f; var size = 0; var list: List<Pair<Cell, Int>> = emptyList()
    var w = 0f; var h = 0f; var t = 0.0; var sig = -1; var px = Float.NaN; var py = 0f; var best: Best? = null
  }
  private class Best(val d: Float, val col: Int, val list: List<Cell>, val sig: Int)
  private var g = Grab(0f, 0f)
  /** It is in his hand. x, y: the finger, in the list. from: how far it had already risen under the resting finger. */
  fun take(c: Cell, mode: Int, x: Float, y: Float, t: Double, from: Float = Float.NaN) {
    time = t; if (!from.isNaN()) lift.at(from) else if (act != null && act !== c) lift.at(0f); places(); act = c; chosen = c; this.mode = mode; over = null; armed = false; val r = c.now; c.hand = mode; lift.to(1f, if (mode == SIZE) 0.24f else 0.36f); lift.damp = if (calm) 1f else 0.74f; solid = if (mode == SIZE) c else null; c.out = 0; c.ghost.to(1f, 0.12f); c.narrow.to(0f, 0.2f)
    for (o in all) { o.inn = null; if (solid == null && o.narrow.t != 0f) o.narrow.to(0f, 0.3f) }
    g = if (mode == SIZE) Grab((if (c.home.right) r.x else r.x + r.w) - x, r.y + r.h - y).also { it.right = c.home.right; it.t0 = c.size % 2 == 1; it.w0 = c.size >= WIDE; it.h0 = tall[c.size]; it.y0 = y; it.e = r.h - tall[c.size]; it.size = c.size; it.list = all.map { o -> o to plan.col(o).let { k -> if (k >= 0) k else o.col } } } else Grab(r.x - x, r.y - y).also { it.w = r.w; it.h = r.h }
  }
  private fun give(x: Float, s: Float) = (1 - 1 / (x * 0.55f / s + 1)) * s   // pulled past its end: it gives, stiffer and stiffer
  /** The corner stays under the finger; at a quarter of the way to the next size the others already know. */
  fun sizeTo(x: Float, y: Float) {
    val c = act ?: return; val sx = x + g.x; var w = if (g.right) this.w - rim - sx else sx - rim; val u = (w - half) / (full - half); val uc = clamp(u); val lo = mix(tall[0], tall[2], uc); val hi = mix(tall[1], tall[3], uc); val dy = y - g.y0; val dl = lo - g.h0; val dh = hi - g.h0; val a0 = min(0f, if (g.t0) dh else dl); val a1 = max(0f, if (g.t0) dh else dl)
    // pulled to the side only, a tall one stays a tall one; pulled to where another size has its corner, it is that size
    val v0 = if (g.t0) (if (dy > a1) 1 + (dy - a1) / (hi - lo) else if (dy < a0) 1 - (a0 - dy) / max(20f, a0 - dl) else 1f) else if (dy < a0) (dy - a0) / (hi - lo) else if (dy > a1) (dy - a1) / max(20f, dh - a1) else 0f
    var h = lo + v0 * (hi - lo) + g.e; val v = (h - lo) / (hi - lo); val vc = clamp(v); val isW = c.size >= WIDE; val isT = c.size % 2 == 1
    if (g.uE.isNaN()) { g.uE = if (isW) 1f else 0f; g.vE = if (isT) 1f else 0f }; g.uE = if (isW) max(g.uE, uc) else min(g.uE, uc); g.vE = if (isT) max(g.vE, vc) else min(g.vE, vc)
    val w2 = if (isW) !(u < g.uE - 0.25f) else u > g.uE + 0.25f; val tq = if (w2 == g.w0) 0.28f else 0.45f; val t2 = if (isT) !(v < g.vE - tq) else v > g.vE + tq; val want = (if (w2) 2 else 0) + if (t2) 1 else 0
    if (want != c.size) { reflow { c.size = want; sameSide(c) }; if (w2 != isW) g.uE = uc; if (t2 != isT) g.vE = vc; c.mark.to(if (want >= WIDE) 1f else 0f); feel(6) }
    if (w > full) w = full + give(w - full, 14f); if (w < half) w = half - give(half - w, 16f); if (h > hi) h = hi + give(h - hi, 18f); if (h < lo) h = lo - give(lo - h, 12f)
    c.ow.hold(w - wide[c.size]); c.oh.hold(h - tall[c.size]); places()
  }
  /** Of two that could stand either way, each stays on its own side. Back at the size it had, everything stands as it stood. */
  private fun sameSide(c: Cell) {
    if (c.size == g.size && g.list.size == all.size && g.list.all { it.first in all }) { for ((o, k) in g.list) o.col = k; val l = g.list.map { it.first }; all.clear(); all.addAll(l); return }
    for (o in all) if (o !== c && o.size < WIDE) o.col = if (o.fullX + o.fullW / 2 > w / 2) 1 else 0
    fun cost(l: List<Cell>): Float { var v = 0f; where(pack(l), true) { o, x, y, w, _, _, _ -> if (o !== c) { val dx = abs(x + w / 2 - o.fullX - o.fullW / 2); v += dx + abs(y - o.now.y) + if (dx > 110) 160 else 0 } }; return v }
    var best = cost(all) - 60; var to: List<Cell>? = null
    for (i in all.indices) for (j in i + 1 until min(all.size, i + 4)) { val a = all[i]; val b = all[j]; if (a === c || b === c || (a.size >= WIDE && b.size >= WIDE)) continue; val l = ArrayList(all); l[i] = b; l[j] = a; val v = cost(l); if (v < best) { best = v; to = l } }
    to?.let { all.clear(); all.addAll(it) }
  }
  /** It goes with the finger; the others leave the place it is over, once it stays there for a moment. Over the middle of another one they are about to be stacked. */
  fun moveTo(x: Float, y: Float, t: Double) {
    val c = act ?: return; time = t; val px = x + g.x; val py = y + g.y; val cx = px + c.now.w / 2; val cy = py + c.now.h / 2; g.px = px; g.py = py; var on: Cell? = null
    for (o in all) if (o !== c) { val m = o.now; if (abs(cx - m.x - m.w / 2) < min(0.24f * m.w, 46f) && abs(cy - m.y - m.h / 2) < min(0.32f * m.h, 40f)) on = o }
    if (on !== over) { over?.lit?.to(0f); over = on; overAt = t; armed = false }
    if (on != null) { g.sig = -1; g.best = null } else {
      val rest = all.filter { it !== c }; val i0 = all.indexOf(c); val k0 = c.col; fun off(l: List<Cell>): Float { var d = 0f; where(pack(l), true) { o, sx, sy, w, h, _, _ -> if (o === c) d = hypot(cx - sx - w / 2, cy - sy - h / 2) }; return d }
      val d0 = off(all); var best: Best? = null; for (i in 0..rest.size) for (k in if (c.size < WIDE) 0..1 else k0..k0) { val l = ArrayList(rest); l.add(i, c); c.col = k; val d = off(l); if (best == null || d < best.d - 0.5f) best = Best(d, k, l, i * 2 + k) }; c.col = k0
      if (best != null && best.d < d0 - 16 && best.sig != i0 * 2 + k0) { if (g.sig != best.sig) { g.sig = best.sig; g.t = t }; g.best = best } else { g.sig = -1; g.best = null }
    }
    carry()
  }
  private fun carry() { val c = act ?: return; if (g.px.isNaN()) return; where(plan, false) { o, x, y, _, _, _, _ -> if (o === c) { c.ox.hold(g.px - x); c.oy.hold(g.py - y) } }; places() }
  /** Held still for a moment: that is what he means. */
  private fun wait(t: Double) {
    val c = act ?: return; if (mode != MOVE) return; val o = over; if (o != null && !armed && t - overAt > 280) { armed = true; o.lit.to(1f); feel(12) }
    val b = g.best; if (b != null && t - g.t > 170) { g.best = null; g.sig = -1; reflow { c.col = b.col; all.clear(); all.addAll(b.list) }; feel(5); carry() }
  }
  /** Let go: it lands in its place with the speed it had. */
  fun drop(vx: Float, vy: Float, t: Double) {
    val c = act ?: return; val m = mode; if (m == 0) return; time = t; if (m == SIZE) { parts(c); c.let = c.part.copyOf() }; c.hand = 0; mode = 0; val o = over; over = null
    if (m == MOVE && o != null && armed) {
      o.lit.to(0f, 0.4f); going.add(o); o.under = c; reflow { all.remove(c); all[all.indexOf(o)] = c; c.size = o.size; c.col = o.col; val k = c.keys.drop(c.at) + c.keys.take(c.at) + o.keys.drop(o.at) + o.keys.take(o.at); c.keys.clear(); c.keys.addAll(k); c.at = 0 }; c.stack.damp = soft; c.stack.to(1f, 0.44f); c.mark.to(if (c.size >= WIDE) 1f else 0f); feel(14)
    } else { o?.lit?.to(0f); if (calm) for (s in c.four) s.at(0f) else reflow(if (m == SIZE) 0.36f else 0.40f) {}; feel(if (m == SIZE) 6 else 8) }
    armed = false; if (!calm) { if (m == MOVE) { c.ox.vel = clamp(vx, -FAST, FAST); c.oy.vel = clamp(vy, -FAST, FAST) }; for (s in c.four) { s.still = false; if (m == SIZE) s.damp = 0.80f } }; lift.to(0f, 0.36f); lift.damp = 1f; keep(); landed(c)
  }
  /** The way to close the gap that moves the others the least. */
  private fun closeUp(c: Cell) {
    val at = all.indexOf(c); val old = all.associateWith { it.home.copy() }; val rest = all.filter { it !== c }; val n = rest.size; val col = if (c.home.right) 1 else 0; var bestV = Float.NaN; var bestL: List<Cell> = rest; var bestP: Cell? = null
    fun look(p: Cell?) { val l = ArrayList(rest); val had = p?.col ?: 0; if (p != null) { l.remove(p); l.add(min(at, l.size), p); if (p.size < WIDE) p.col = col }; val q = pack(l); var v = 0.6f * q.h * n; where(q, true) { o, x, y, _, _, _, _ -> val a = old.getValue(o); v += hypot(a.x - x, a.y - y) + if (abs(a.x - x) > 40) 90 else 0 }; if (p != null) p.col = had; if (bestV.isNaN() || v < bestV - 1) { bestV = v; bestL = l; bestP = p } }
    look(null); for (i in at until min(n, at + 6)) look(rest[i]); bestP?.let { if (it.size < WIDE) it.col = col }; all.clear(); all.addAll(bestL)
  }
  /** Back into the panel: it draws itself together and is gone, the others close the gap. Of a stack only the front one goes. */
  fun takeAway(c: Cell) {
    if (chosen === c) chosen = null
    if (c.keys.size > 1) { val q = Cell(arrayListOf(c.id), c.size, c.col, springs, calm); q.now.set(c.now); one(q.size, q.part); q.there.to(0f, 0.24f); q.alone = true; going.add(0, q); c.keys.removeAt(c.at); c.at %= c.keys.size; c.fresh.at(0f).to(1f, 0.34f); if (c.keys.size < 2) { c.stack.damp = 1f; c.stack.to(0f, 0.30f) }; feel(10); keep(); return }
    if (all.size < 2) return; c.there.to(0f, 0.24f); going.add(c); reflow(0.42f) { closeUp(c) }; feel(10); keep(); landed(null)
  }
  fun openTray() { left = unused(); if (left.isEmpty()) return; chosen = null; tray.damp = 1f; tray.to(1f, 0.46f); feel(8) }
  fun shutTray() { if (tray.t != 0f) tray.to(0f, 0.38f) }
  /** It flies out of the panel to its place, and the panel's glass goes with it. from: its tile, sheet: the panel, midY: where he is looking, all in the list. */
  fun add(k: String, from: Spot, sheet: Spot, midY: Float) {
    val n = Cell(arrayListOf(k), SQUARE, 0, springs, calm); var bestD = Float.NaN; var best: List<Cell> = all; for (i in 0..all.size) { val l = ArrayList(all); l.add(i, n); where(pack(l), true) { o, _, y, _, h, _, _ -> if (o === n) { val d = abs(y + h / 2 - midY); if (bestD.isNaN() || d < bestD - 1) { bestD = d; best = l } } } }
    this.from.set(sheet); tile.set(from); val to = ArrayList(best); reflow(0.46f) { all.clear(); all.addAll(to) }; n.ow.v = from.w - wide[n.size]; n.oh.v = from.h - tall[n.size]; n.from = floatArrayOf(1f, 0f, 0f, 0f); n.len = abs(n.ow.v) + abs(n.oh.v); n.dirW = sign(n.ow.v); n.dirH = sign(n.oh.v); val b = spots(plan, false).getValue(n); n.ox.v = from.x - b.x; n.oy.v = from.y - b.y
    for (s in n.four) { s.t = 0f; s.resp = 0.46f; s.damp = 1f; s.still = false; if (calm) s.at(0f) }; flying = n; chosen = n; fly.at(0f); fly.to(1f, 0.46f); tray.at(0f); places(); feel(12); keep(); landed(n)
  }

  // ---------- a stack: what lies under the front one comes round as he slides it ----------
  fun turned(c: Cell) { if (abs(c.slid.t) < 1) return; val d = if (c.slid.t > 0) -1 else 1; c.at = (c.at + d + c.keys.size) % c.keys.size; c.slid.v -= c.slid.t; c.slid.t = 0f; c.slid.still = c.slid.v == 0f && c.slid.vel == 0f; keep() }

  /** Does anything of all this move? */
  val busy: Boolean get() { if (!lift.still || !tray.still || !fly.still || !edit.still || !pre.still || mode != 0 || going.isNotEmpty() || tray.t > 0) return true; for (c in all) if (c.four.any { !it.still } || !c.slid.still || !c.narrow.still || !c.ghost.still || !c.mark.still || !c.there.still || !c.fresh.still || !c.stack.still || c.out != 0) return true; return false }
  /** After the springs. */
  fun tick(t: Double) {
    time = t; if (mode == MOVE) { wait(t); carry() }; places(); giveRoom(t)
    act?.let { if (mode == 0 && lift.v < 0.01f && lift.still && abs(it.ox.v) < 0.5f && abs(it.oy.v) < 0.5f) act = null }; if (resting != null && pre.t == 0f && pre.v < 0.004f) resting = null; flying?.let { if (fly.still && it.ox.still && it.oy.still) flying = null }
    for (c in all) if (abs(c.slid.t) > 1 && abs(c.slid.v - c.slid.t) < 0.6f && abs(c.slid.vel) < 30) { c.slid.at(c.slid.t); turned(c) }
    for (i in going.indices.reversed()) { val q = going[i]; val u = q.under; if (if (u != null) hypot(u.ox.v, u.oy.v) < 3 && abs(u.ow.v) + abs(u.oh.v) < 3 else q.there.v < 0.01f) { going.removeAt(i); q.forget() } }
    for (c in all) parts(c)
  }
  // the mark of the corner he can pull: on the glass's rim, on the outer corner at the bottom. A wide one has that corner at the edge of the screen, where a swipe means Back on Android: there it slides in along the rim
  /** How far the finger is from its corner. r: where its glass is on the screen. */
  fun toCorner(c: Cell, r: FloatArray, x: Float, y: Float): Float {
    val left = c.home.right && c.size < WIDE; val b = r[1] + r[3]; val dy = (y - b + 8) * if (y > b - 8) 1.5f else 1f; val d = clamp(c.mark.v) * MARK; val mx = if (left) r[0] + d else r[0] + r[2] - d
    return min(hypot(x - (if (left) r[0] + 9 else r[0] + r[2] - 9), dy), if (c.mark.v > 0.4f) hypot(max(0f, abs(x - mx) - 18), dy * 1.2f) else 1e3f)
  }
  /** Does it hang on the right side, so that its corner is at its left? */
  fun cornerLeft(c: Cell) = c.home.right && c.size < WIDE

  companion object { const val MARK = 58f; const val MOVE = 1; const val SIZE = 2; private const val FAST = 1600f }
}
