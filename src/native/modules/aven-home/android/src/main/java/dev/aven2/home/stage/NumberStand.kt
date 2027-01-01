package dev.aven2.home.stage

import dev.aven2.home.land.*
import dev.aven2.home.ui.Digits
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** Where things are on this screen, in points. No phone shrinks the screen: bar, buttons and words are equally large on all of them, the widgets take what room there is. */
class Frame(val w: Float, val h: Float, val density: Float, /** What the phone keeps for itself: its clock at the top, its line at the bottom. */ val top: Float = 0f, bottom: Float = 0f) {
  val bar = h - 60 - max(14f, bottom + 6)   // the top of the bar at the bottom
  val foot = bar - 12               // where the widgets end
  val head = top + 111              // the line under the sentence
  val pillY = foot - 64
  val cap = min(0.262f * h, min(y(0.449f) - head - 14, w * 0.62f))   // how tall the digits are
  val span = min(w * 0.74f, 320f)   // the finger's way from one moment to the next
  /** A height in the place's picture, on the screen (a stubby screen crops the picture's top and bottom). */
  fun y(v: Float) = ((v - 0.5f) * max(1f, (w / h) / LAND_ASPECT) + 0.5f) * h
  val wide get() = max(1f, (w / h) / LAND_ASPECT)
  fun px(v: Float) = Math.round(v * density) / density
}

/** What stands on the land at one moment of the day. */
class Moment(val number: String, val unit: String, val label: String, /** The same number on the days before, nearest first. */ val before: List<Before> = emptyList())

/**
 * The big number: where it stands in this place, how large, and how far each of its digits has gone down behind the land.
 * It stays where it is, big and part of the place, until a widget would touch it. Then it makes itself small, in one straight
 * way for its foot and its size on the finger's own value, to the same spot under the sentence in every place, and goes on up
 * with the list.
 */
class NumberStand(private val look: LandLook, private val type: Type, springs: Springs, private val track: DayTrack) {
  class Slot { var on = false; var text: NumText? = null; var layer = 0; var k = 1f; var x = 0f; var skyX = 0f; var al = 0f; val d = FloatArray(8) }
  val a = Slot(); val b = Slot()
  val hide = springs.spring(1f, 0.9f); val press = springs.spring(0f, 0.26f); private val change = springs.spring(0f, "number")
  var frame = Frame(412f, 892f, 3f); private set
  var place = look.places[0]; private set
  /** Its own digits are away, on a page or in the alarm, or on their way: a new number is there at once, so they come back into that one and never into two. */
  var unseen = false
  /** While he is on his way to another place. The number is lifted off the line it stood on, carried, and set down on the next one. */
  var flight: Flight? = null
  /** Held, or on its way in a moment: it has come off its line. */
  val loose = springs.spring(0f, "loose")
  private fun way(e: Float = 0.8f, s: Float = 0.2f, of: (Place) -> Float) = flight?.let { it.way(of(it.from), of(it.to), s, e) } ?: of(place)
  private fun line(): Float { val b = way(if (flight?.from?.skyless == true) 0.56f else 0.8f) { frame.y(it.stand.base) }; val q = flight?.q ?: 0f; val up = max(loose.v, sm(0f, 0.14f, q)) * (1 - sm(0.70f, 0.94f, q)); return if (up == 0f && flight == null) b else frame.px(b - 10 * up) }
  private var moments: List<Moment> = emptyList(); private val texts = arrayOfNulls<NumText>(6); private val lay = intArrayOf(0, 1, 2, 3, 4); private var spare = 5; private var changing = -1
  private val labels = FloatArray(6) { 90f }; private var labelWas = 90f; private var hidUp = false
  private val gap = FloatArray(2)   // the open place between the forest's trunks, on this screen
  /** How much there is of it when it has gone up so far with the list: it stays until it comes under the phone's clock. through: or it is gone before its top is cut. */
  fun under(up: Float, through: Boolean): Float = if (through) sm(-6f, 26f, frame.head + HANG - up - frame.top) else 1 - sm(16f, 84f, up)
  /** 0: big, where it stands; 1: small, under the sentence. */
  var small = 0f; private set
  /** The line its foot is on now, and where that line is in this place. */
  var foot = 0f; private set
  var rest = 0f; private set
  var size = 1f; private set
  /** Where it stands in front of the land its foot ends on this line. */
  val ends get() = foot + 0.2f * frame.cap * sm(0.5f, 1f, small)
  private var drop = 0f

  fun set(frame: Frame, place: Place, moments: List<Moment>, hour: Char) {
    val redo = frame !== this.frame || place.stand.thin != this.place.stand.thin || hour != this.hour || texts[0] == null
    this.frame = frame; this.place = place; this.hour = hour; track.span = frame.span; track.side = frame.w * 0.06f
    if (redo) { changing = -1; change.at(0f); for (i in moments.indices) texts[lay[i]] = make(moments[i].number) }
    if (redo) woods()
    for (i in moments.indices) { val m = moments[i]; val wide = labels[i]; labels[i] = max(wide(m.unit, 27f), m.label.split('\n').maxOf { wide(it, 14f) }); if (!redo && this.moments.getOrNull(i)?.number != m.number) { renumber(i, m.number); if (changing == i && change.v == 0f) labelWas = wide } }
    this.moments = moments
  }
  private var hour = 'h'
  private fun make(n: String) = NumText.of(type, n, frame.cap, place.stand.thin, hour)
  private fun wide(s: String, size: Float): Float { var w = 0f; for (c in s) w += type.width(Face.TEXT, size, c); return w }

  /** Moment i is told where moment k was, and the number that stands there now goes over into the new one's own. */
  fun stays(k: Int, i: Int) {
    endChange(); if (k !in moments.indices || i !in moments.indices) return; val t = lay[i]; lay[i] = lay[k]; lay[k] = t; labels[i] = labels[k]
    val a = moments[k]; val b = moments[i]; moments = moments.toMutableList().also { it[i] = Moment(a.number, b.unit, b.label, b.before); it[k] = Moment(b.number, a.unit, a.label, a.before) }
  }
  /** The digits that differ set behind the land, their replacements rise; asked back midway, they turn round. */
  private fun renumber(i: Int, want: String) {
    if (changing == i) { if (texts[lay[i]]!!.text == want) { change.to(0f); return }; if (texts[spare]?.text == want) { change.to(1f); return } }
    if (changing >= 0) endChange(); if (texts[lay[i]]?.text == want) return
    if (texts[spare]?.text != want || texts[spare]?.cap != frame.cap) texts[spare] = make(want)
    if (track.near != i || unseen) { val o = lay[i]; lay[i] = spare; spare = o; return }   // nobody is looking at it
    changing = i; change.at(0f); change.to(1f, 0.62f)
  }
  private fun endChange() { if (changing < 0) return; if (change.t == 1f) { val o = lay[changing]; lay[changing] = spare; spare = o }; changing = -1; change.at(0f) }

  private fun edge(t: NumText?, end: Boolean) = if (t == null || t.g.isEmpty()) (if (end) 200f else 0f) else if (end) t.g.last().right else t.g[0].left
  private fun ink(i: Int, end: Boolean): Float {
    fun f(t: NumText?) = edge(t, end)
    val v = f(texts[lay[i]]); return if (changing == i) mix(v, f(texts[spare]), sm(0.2f, 0.8f, change.v)) else v
  }
  /** As far as its last digit is drawn, and a breath: what stands beside it stands as near to a 1 as to a 2. */
  fun width(i: Int) = ink(i, true) + 0.012f * frame.cap
  private fun woods() {
    val p = look.places.find { it.stand.wood } ?: return; val f = frame; val a = (f.w / f.h) / LAND_ASPECT; val y0 = f.y(p.stand.base)
    fun x(v: Float) = ((0.5f + (v + p.panX - 0.5f) * p.zoom - 0.5f) / min(1f, a) + 0.5f) * f.w
    for (j in 0..1) { var best = if (j == 0) -1e9f else 1e9f; val c = look.wood[j]
      for (h in floatArrayOf(0f, 0.5f, 0.95f)) { val v = ((y0 - f.cap * h) / f.h - 0.5f) / max(1f, a) + 0.5f; val t = (v - p.hz) / p.zoom + p.hz - p.panY - 0.5f; val e = x(c[0] + c[1] * t + c[2] * t * t + c[3] * t * t * t); best = if (j == 0) max(best, e) else min(best, e) }
      gap[j] = if (j == 0) best else best - 1 }
  }
  /** A long number, 1,947, is a little smaller, so it stays in the middle with its words beside it; so is one wider than the gap between the trunks. */
  private fun fit(i: Int) = way { fit(i, it.stand) }
  private fun fit(i: Int, s: Place.Stand, w: Float = ink(i, true) - ink(i, false)): Float { val most = if (s.wood) gap[1] - gap[0] - 4 else 0.56f * frame.w; return min(1f, min(max(most / w, if (s.wood) 0.70f else 0f), (frame.y(s.base) - frame.head - 14) / frame.cap)) }
  /** How far down there is nothing of it yet where it stands big: the words may go so far, and never move it. While it changes: where the new one will stand, so a sentence is laid out once. */
  fun head(i: Int): Float { val s = place.stand; val t = texts[if (changing == i && change.t == 1f) spare else lay[i]]; return frame.y(s.base) - frame.cap * fit(i, s, edge(t, true) - edge(t, false)) - (if (s.lab > 0f) 47f else 10f) }
  /** 1: its words stand on one line above it, where a cliff leaves no calm place beside it. */
  fun above(v: Float = small) = (1 - sm(0.1f, 0.9f, v)) * way(0.75f, 0.3f) { it.stand.lab }
  fun x(i: Int, k: Float = size, v: Float = small): Float {
    val l = ink(i, false); val r = ink(i, true); val f = frame; val wood = way { if (it.stand.wood) 1f else 0f }
    return max(20 - l * k, min((mix(f.w, gap[0] + gap[1], wood * (1 - v)) - (l + r) * k) / 2 + way { mix(it.stand.dx, it.stand.dxs, v) } * f.w, mix(0.96f, 0.92f, sm(-4f, 2f, elev)) * f.w - mix((if (changing == i) mix(labelWas, labels[i], sm(0.2f, 0.8f, change.v)) else labels[i]) + 13, 0f, above(v)) - width(i) * k))   // by day the sun keeps its place beside the words
  }
  private var elev = 0f

  // ---------- one picture ----------
  private fun part(x: Float, k: Int, n: Int): Float { val s = if (n > 1) 0.30f else 0f; return clamp(x * (1 + s) - s * k / max(1, n - 1)) }
  private fun fill(s: Slot, layer: Int, i: Int, k0: Int, x: Float, rise: Boolean, x0: Float?, extra: ((Int) -> Float)? = null, gone: Float = 0f) {   // x: 0 standing, 1 gone behind the land; rise: its first digits are the first up
    val t = texts[layer]; if (t == null || t.text.isEmpty()) { s.on = false; return }; val n = t.g.size; val hv = hide.v; val left = x0 ?: ((k0 - track.pos.v) * track.side + track.shift.v)
    s.on = true; s.text = t; s.layer = layer; s.k = size; s.skyX = left + x(i, fit(i), 0f); s.x = left + x(i)
    s.al = 1 - small * (1 - (1 - sm(0.05f, 0.8f, x)) * (1 - sm(0.10f, 0.95f, hv)) * (1 - sm(0f, 0.6f, gone)))
    for (q in 0 until min(8, n)) { val c = extra?.invoke(q) ?: 0f
      s.d[q] = if (c > 2 && small < 0.5f) 9f else mix(max(max(part(x, if (rise) n - 1 - q else q, n), part(hv, if (hidUp) n - 1 - q else q, n)), min(c, 1f)), 0.13f * sm(0f, 1f, max(x, hv)), small) }
  }
  /** elev: how high the sun is; up: how far the title and the words have gone up with the list; carry: how far a widget has pushed it (0 big, 1 small). */
  fun step(elev: Float, up: Float, carry: Float) {
    this.elev = elev; if (changing >= 0 && (unseen || change.still || abs(track.slot(changing) - track.pos.v) >= 0.5f)) endChange()
    val f = frame; val s = place.stand; val c = f.cap; val base = line(); drop = (if (s.front) 0f else f.y(s.low) - f.y(s.base)) + c * 1.03f; rest = base
    val near = track.near; val v = if (carry < 0.003f) 0f else ease(carry); small = if (v < 0.003f) 0f else v
    size = mix(fit(near), SMALL, small); foot = (if (small == 0f) base else mix(base, f.head + HANG + c * SMALL, small)) - up
    if (hide.v > 0.99f) hidUp = hide.t == 0f else if (hide.v < 0.0002f) hidUp = false
    val p = track.pos.v; val lo = track.low; val i0 = clamp(floor(p), lo.toFloat(), (track.high - 1).toFloat()).toInt(); val i1 = i0 + 1; val q = p - i0; val kk = track.down
    val ck = if (changing >= 0) track.slot(changing) else DayTrack.FAR
    if (abs(p - ck) < 0.5f) {
      val o = texts[lay[changing]]!!; val nw = texts[spare]!!; val x = abs(p - ck) / kk; val k0 = change.v
      fun same(k: Int) = o.g.size == nw.g.size && o.g[k].ch == nw.g[k].ch
      fill(a, lay[changing], changing, ck, x, false, null, { k -> if (same(k)) 9f else part(k0 / 0.58f, k, o.g.size) }, k0 * 1.2f)
      fill(b, spare, changing, ck, x, false, null, { k -> if (same(k)) 0f else 1 - part((k0 - 0.40f) / 0.60f, k, nw.g.size) }, (1 - k0) * 1.2f)
      return
    }
    val m0 = track.who(i0); val m1 = track.who(i1); val out = clamp(q / kk); val inn = clamp((1 - q) / kk)
    if (q < 0) fill(a, lay[m0], m0, i0, -q * 1.2f, false, null) else if (out < 1) fill(a, lay[m0], m0, i0, out, false, null) else a.on = false
    if (q > 1) fill(b, lay[m1], m1, i1, (q - 1) * 1.2f, false, null) else if (inn < 1) fill(b, lay[m1], m1, i1, inn, true, null) else b.on = false
    val h = track.hop; if (h != null && h.l >= 0) { if (track.caught.v > 0.995f || track.half > 0.54f) h.l = -1 else fill(if (h.dir > 0) b else a, lay[h.l], h.l, 0, track.caught.v, false, h.lo) }
  }
  private fun give(o: Float) = 0.01f * (1 - exp(-o * 0.5f / 0.01f))
  private fun ease(r: Float) = if (r <= 0) -give(-r) else if (r >= 1) 1 + give(r - 1) else mix(r, r * r * (3 - 2 * r), 0.5f)
  val moving get() = changing >= 0

  /** Tell the land where it stands. s: pixels a point; seen: how much of it there is (gone before its top is cut); pull: the days before, drawn out. */
  fun tell(o: LandInput, s: Float, seen: Float, shown: Float, pull: Float) {
    val f = frame; val c = f.cap; val st = place.stand; val d = f.density; val bh = ceil(c * 1.16f * d) / d * s; val bw = ceil(f.w * d) / d * s
    val y = foot - c * 1.08f * size + press.v * 3.5f; val y0 = rest - c * 1.08f + press.v * 3.5f; o.stripN = 0; o.stripCut = 1e6f
    for (k in 0..5) o.layers[k] = texts[k]
    tell(o, a, o.skyA, o.numA, s, y, y0, seen, bw, bh); tell(o, b, o.skyB, o.numB, s, y, y0, seen, bw, bh)
    val lift = 1 - sm(0f, 0.04f * f.h, rest - foot); fun t4(v: FloatArray, a: Float, b: Float, c: Float, d: Float) { v[0] = a; v[1] = b; v[2] = c; v[3] = d }
    t4(o.skyW, if (a.on) a.text!!.w * s else 1f, if (b.on) b.text!!.w * s else 1f, bh, rest * s); o.mir[0] = rest * s; o.mir[1] = lift; o.mir[2] = sm(0.35f, 1f, small)
    val low = flight?.let { it.x > 0 && foot > f.y(it.to.hz) } == true   // carried up from below where the next place's land begins: until it is past it, that land isn't in front of it
    t4(o.numF, if (st.front || low) 1f else 0f, ends * s, (if (st.soft == 0f) 0f else flight?.let { mix(min(0.012f, st.soft), st.soft, 1 - it.gone) } ?: st.soft) * (1 - sm(0f, 0.35f, small)) * f.h * s, st.mir * (1 - 0.9f * sm(0f, 0.6f, pull))); o.numFy[0] = if (st.behind > 0) f.y(st.behind) * s else 1e6f
    o.numW[0] = if (a.on) a.text!!.w * s * size else 1f; o.numW[1] = if (b.on) b.text!!.w * s * size else 1f; o.numW[2] = (if (place.prefix == "sf") mix(f.pillY - 78, 0.50f * f.h, sm(0f, 0.6f, pull)) else if (st.mir > 0) -1f else 0f) * s   // only the salt flat has open sky in its water; elsewhere just scraps of the number would show
    val gold = gold; val nt = night
    ink.copyInto(o.numInk)
    t4(o.numK, 0.96f, 0.10f, 0.85f, 0.10f * nt); o.pol[0] = 0.85f * sm(1f, 8f, elev); o.pol[1] = gold; o.numE[0] = mix(0.10f + 0.16f * gold, 0.62f, nt); o.numE[1] = shown
    val wood = if (st.wood) 1f else 0f; o.leaf[0] = wood * lift; o.leaf[1] = wood * lift * (1 - 0.8f * sm(0f, 0.6f, pull)); o.leaf[2] = if (st.wood) sm(0.02f, 0.24f, small) else 0f   // in the forest it stands in the leaves, between two trunks
  }
  private fun tell(o: LandInput, v: Slot, sky: FloatArray, num: FloatArray, s: Float, y: Float, y0: Float, seen: Float, bw: Float, bh: Float) {
    sky[0] = 0f; sky[1] = if (v.on) 1f else 0f; sky[2] = if (v.on) v.skyX * s else 0f; sky[3] = y0 * s
    num[0] = if (v.on) v.layer.toFloat() else 0f; num[1] = if (v.on) v.al * seen else 0f; num[2] = if (v.on) v.x * s else 0f; num[3] = y * s; if (!v.on) return
    val g = v.text!!.g; for (k in g.indices) { if (v.d[k] >= 1.5f || o.stripN >= 16) continue; val a = if (k > 0) g[k - 1].cut else 0f; val b = if (g[k].cut != 0f) g[k].cut else g[k].x + g[k].w + 20; val y1 = (y + v.d[k] * drop) * s; val q = o.stripN++ * 8; val t = o.strips
      t[q] = a * s; t[q + 1] = min(b * s, bw); t[q + 2] = (v.x + a * v.k) * s; t[q + 3] = y1; t[q + 4] = y1 + bh * v.k; t[q + 5] = v.layer.toFloat(); t[q + 6] = v.al * seen; t[q + 7] = v.k }
  }

  private val gold get() = sm(-3f, 1f, elev) * (1 - sm(4f, 9f, elev)); private val night get() = sm(0f, -7f, elev)
  /** The colour of its digits in this light: red, green, blue. */
  val ink = FloatArray(3) { 1f }; get() { val g = gold; val n = night; for (j in 0..2) field[j] = mix(mix(1f, GOLD[j], g), NIGHT[j], n); return field }

  /** The small letter behind the hours: its left side, the line it stands on, its size; nothing when it isn't hours. */
  fun letter(): FloatArray? {
    val t = texts[lay[track.near]] ?: return null; val v = if (a.on && a.text === t) a else if (b.on && b.text === t) b else return null; val i = t.g.indexOfFirst { it.ch == ':' }; if (i < 0) return null; val s = t.signs[i]
    return floatArrayOf(v.x + s.x * v.k, foot + press.v * 3.5f - (t.cap * 1.08f - s.y) * v.k, s.size * v.k)
  }
  /** The ink of the digits that stand there now, and of the point between them. */
  fun digits(): List<Digits.Ink> {
    val t = texts[lay[track.near]]; val v = if (a.on && a.text === t) a else if (b.on && b.text === t) b else return emptyList(); val c = frame.cap * v.k; val y = foot + press.v * 3.5f
    return t!!.g.filter { it.ch != ':' }.map { val w = (it.right - it.left) * v.k; Digits.Ink(it.ch, v.x + it.left * v.k, w, y - if (it.small) 0.58f * c else 0f, if (it.ch.isDigit()) 0.766f / 0.788f * c * (if (it.small) 0.42f else 1f) else w) }
  }

  companion object {
    const val SMALL = 0.476f; const val HANG = 28f   // how small it gets with the widgets up; how far it then stands under the sentence
    private val GOLD = floatArrayOf(1f, 0.955f, 0.89f); private val NIGHT = floatArrayOf(0.90f, 0.93f, 1.0f)
  }
}
