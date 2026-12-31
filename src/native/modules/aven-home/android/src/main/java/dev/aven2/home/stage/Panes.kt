package dev.aven2.home.stage

import dev.aven2.home.land.LandInput
import dev.aven2.home.land.Sheet
import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.ui.Look
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** Some panes of glass that are drawn together, in the screen's pixels: middle and half size; corner, how much of it there is, how far it is pressed, and what it is (1 a widget in the list, 0 a button); its colour and how strong. */
class Heap {
  @JvmField val box = FloatArray(4 * MOST); @JvmField val form = FloatArray(4 * MOST); @JvmField val tint = FloatArray(4 * MOST); @JvmField var n = 0
  fun top(i: Int = 0) = box[i * 4 + 1] - box[i * 4 + 3]
  companion object { const val MOST = LandInput.PANES }
}

/**
 * All the glass of one picture: the widgets, the pill they come out of, the bar, the round button at the top, the one in his hand and
 * the one that has grown into a page. Whoever draws it asks here: the views, with assets/glass/glass.agsl, or the land itself in its last pass.
 */
class Panes(private val stage: HomeStage, private val widgets: Widgets, private val look: Look) {
  fun interface Told { fun set(name: String, v: FloatArray) }

  /** What lies next to each other: first the widgets (listN of them, a stack's lower ones last), then the round button. Over them the one in his hand, with its stack; over everything the page, the pop-up or the panel. */
  val list = Heap(); var listN = 0; private set; val hand = Heap(); val over = Heap()
  /** The small pop-up, over all of that; and how much darker it makes what lies under it. */
  val small = Heap(); var smallDark = 0f; private set
  /** The line that says what was done. */
  val note = Heap()
  /** Do the widgets still hang together? */
  var liquid = true; private set
  /** The round button at the top that brings the other widgets, pressed. */
  val add = stage.springs.spring(0f, "press")
  private val colour = look.size("tint"); private var s = 1f; private var page = 0f; private var thrown = 0f; private var raised = 0f; private var smallUp = 0f; private var noteUp = 0.35f; private var barOn = 0f; private var dim = 0f
  private val pill = FloatArray(4); private val pillM = FloatArray(4); private val barR = FloatArray(4); private val barA = FloatArray(4); private val bar = FloatArray(4); private val coach = FloatArray(4); private val lens = FloatArray(4)
  private val gone = FloatArray(4); private val one = FloatArray(1); private val made = FloatArray(6); private val t3 = FloatArray(3); private val t4 = FloatArray(4); private val b4 = FloatArray(4); private val f4 = FloatArray(4); private val c4 = FloatArray(4); private val other = FloatArray(3)

  private fun put(p: Heap, x: Float, y: Float, w: Float, h: Float, r: Float, o: Float, press: Float, kind: Float, c: Cell? = null) {
    if (p.n >= Heap.MOST) return; val k = p.n++ * 4; val b = p.box; val f = p.form; b[k] = (x + w / 2) * s; b[k + 1] = (y + h / 2) * s; b[k + 2] = w / 2 * s; b[k + 3] = h / 2 * s; f[k] = max(0f, min(r, h / 2)) * s; f[k + 1] = o; f[k + 2] = clamp(press); f[k + 3] = kind; breathe(c, p.tint, k)
  }
  private fun breathe(c: Cell?, to: FloatArray, k: Int) {
    if (c == null || colour == 0f) { for (j in 0..3) to[k + j] = 0f; return }; val day = stage.day.v; look.tint(c.id, day, to, k); to[k + 3] = colour; val sl = c.slid.v
    if (abs(sl) > 0.3f && c.keys.size > 1) { look.tint(c.turn(if (sl < 0) 1 else -1), day, other); val q = clamp(abs(sl) / (c.rest + 12)); for (j in 0..2) to[k + j] = mix(to[k + j], other[j], q) }
  }
  private fun lit(c: Cell) = c.press.v + 1.1f * c.lit.v + if (c === widgets.lead) 0.35f * widgets.cells.lift.v else 0f
  /** Those that look out from under a stack. */
  private fun under(p: Heap, c: Cell, b: FloatArray, o: Float, u1: Float, kind: Float) {
    if (u1 <= 0.01f || o <= 0.004f) return; val pk = c.peek / max(0.01f, c.stack.v) * u1; val li = lit(c) * 0.5f; put(p, b[0] + 13, b[1] + 20, b[2] - 26, b[3] - 20 + 0.5f * pk, look.size("under1"), o * 0.85f * sm(0.1f, 0.7f, u1), li, kind, c)
    if (c.keys.size > 2) put(p, b[0] + 27, b[1] + 20, b[2] - 54, b[3] - 20 + pk, look.size("under2"), o * 0.65f * sm(0.3f, 0.9f, u1), li, kind, c)
  }

  /** lens: over which of the four tabs it lies; pressed: the bar and the Coach. */
  fun step(lensAt: Float = 0f, pillPress: Float = 0f, barPress: Float = 0f, coachPress: Float = 0f) {
    val f = stage.frame; s = f.density; val glass = clamp(stage.glass.v); val corner = look.size("corner"); val up = stage.list.v; val side = look.size("side"); val w = widgets; val e = clamp(w.cells.edit.v); list.n = 0; hand.n = 0; over.n = 0; small.n = 0; note.n = 0; page = 0f; thrown = 0f; raised = if (w.lead == null) 0f else if (w.lead === w.cells.flying) 1 - sm(0.6f, 1f, w.cells.fly.v) else 0.6f * clamp(w.cells.lift.v); dim = w.dim * mix(look.glass("dim"), look.glass("dimByDay"), stage.day.v)
    for (c in w.shown) {
      if (c === w.openedIn) { val p = clamp(w.page.v); under(list, c, w.home, glass * (1 - sm(0f, 0.12f, p)), clamp(c.stack.v) * (1 - sm(0f, 0.12f, p)), 1f) }
      else if (c === w.weigh.cell) { val q = 1 - sm(0f, 0.12f, w.weigh.p.v); under(list, c, c.box, glass * q, clamp(c.stack.v) * q, 1f) }
      else if (c === w.lead) { val b = if (c === w.cells.flying) w.over else c.box; put(hand, b[0], b[1], b[2], b[3], corner, c.o, lit(c), 1f, c); if (c !== w.cells.flying) under(hand, c, b, c.o, clamp(c.stack.v), 1f) }
      else if (c.o > 0.004f) put(list, c.box[0], c.box[1], c.box[2], c.box[3], corner, c.o, lit(c), 1f, c)
    }
    if (w.rowOn > 0.004f) { w.rowAt(t4); put(list, t4[0], t4[1], t4[2], t4[3], look.size("row"), w.rowOn, w.row.v, 1f) }
    for (c in w.shown) if (c !== w.openedIn && c !== w.lead && c !== w.weigh.cell) under(list, c, c.box, c.o, clamp(c.stack.v), 1f); listN = list.n; val b = w.over
    when (w.onTop) {
      Widgets.PAGE -> { page = clamp(w.page.v); put(over, b[0], b[1], b[2], b[3], w.corner, if (w.comes) sm(0.10f, 0.62f, page) else if (w.fromNumber) sm(0.02f, 0.17f, page) else 1f, (w.openedIn?.press?.v ?: 0f) * (1 - page), page, w.openedIn); thrown = sm(0f, 0.35f, page) * (1 - sm(0.7f, 1f, page) * w.whole.v) }
      Widgets.WEIGH -> { page = clamp(w.weigh.p.v); put(over, b[0], b[1], b[2], b[3], corner, 1f, (w.weigh.cell?.press?.v ?: 0f) * (1 - page), 0f, w.weigh.cell); thrown = sm(0f, 0.35f, page) }
      Widgets.TRAY -> { page = clamp(w.cells.tray.v); put(over, b[0], b[1], b[2], b[3], mix(look.size(if (w.fromRow) "row" else "tray"), corner, page), 1f, 0f, 0f); thrown = sm(0f, 0.35f, page) }
    }
    val m = w.small; smallDark = 0f; noteUp = 0.35f; if (m.up && m.given) noteUp = mix(0.35f, sm(0f, 0.35f, m.p.v), clamp(m.p.v / Small.EMPTY)); if (m.up && (m.seen > 0f || m.given)) { val q = clamp(m.p.v); if (!m.given) put(small, m.box[0], m.box[1], m.box[2], m.box[3], m.corner, m.seen, 0f, 0f); smallUp = sm(0f, 0.35f, q); smallDark = q * mix(look.glass("dim"), look.glass("dimByDay"), stage.day.v) }
    val u = w.note; if (u.up && u.scale > 0f && u.glass > 0f) put(note, u.box[0], u.box[1], u.box[2], u.box[3], min(Note.HIGH, u.box[3]) / 2, glass * u.glass, 0f, 0f)
    val y = f.top + 36 - stage.up; if (y > -60) { val o = clamp(stage.words.v) * w.free(y, 48f); val y1 = o * stage.heading * (1 - sm(0f, 0.6f, e)); val a1 = if (w.onTop == Widgets.TRAY) 0f else o * sm(0.1f, 0.9f, e) * w.more; val z = 1.6f * max(w.you.v, add.v); if (max(y1, a1) > 0.004f) put(list, f.w - 62 + z, y + z, 48 - 2 * z, 48 - 2 * z, 24 - z, max(y1, a1), max(w.you.v, add.v), 0f) }
    // the pill they come out of
    val part = w.part.v; val top = stage.listTop; val foot = mix(f.foot, f.h + 40, max(sm(1f, 1.2f, up), sm(0f, 0.5f, part))); val g = pillPress * 2; liquid = part < 0.999f
    four(pill, f.w / 2 * s, (top + foot) / 2 * s, ((f.w - 2 * side) / 2 + g) * s, ((foot - top) / 2 + g * 0.8f) * s); four(pillM, (mix(look.size("pillCorner"), corner, sm(0.1f, 0.6f, up)) + g * 0.8f) * s, if (liquid) 1f else 0f, clamp(part), 0f); if (m.up && m.row) pill[1] = 9 * f.h * s   // it is the pop-up now
    // the bar, the Coach beside it, and the soft light on the chosen tab
    val bh = look.size("bar") / 2; val bw = (f.w - 2 * side - 2 * bh - 10) / 2; val tw = (2 * bw - 10) / 4; val by = f.bar + bh; barOn = glass
    four(bar, (side + bw) * s, by * s, bw * s, bh * s); four(coach, (f.w - side - bh) * s, by * s, bh * s, bh * s); four(lens, (side + 5 + (0.5f + lensAt) * tw) * s, by * s, tw / 2 * s, (bh - 5) * s); four(barR, bh * s, bh * s, (bh - 5) * s, glass * (1 - sm(0f, 0.6f, e))); four(barA, glass, glass, barPress, coachPress)
  }
  private fun four(v: FloatArray, a: Float, b: Float, c: Float, d: Float): FloatArray { v[0] = a; v[1] = b; v[2] = c; v[3] = d; return v }
  private fun one(v: Float): FloatArray { one[0] = v; return one }
  /** How soft the place behind the glass is, in points: a page's glass is softer. */
  val soft get() = blur * (1 - look.glass("blurLessByDay") * stage.day.v); private val blur get() = mix(look.glass("blur"), look.glass("blurPage"), page)
  /** How far the page behind it has gone soft: behind the page, the pop-up or the panel that opens; behind the small one. A whole page covers all of it in the end. */
  val veil get() = if (!veils || !stage.through || over.n == 0 || widgets.onTop == Widgets.PAGE && widgets.page.v > 0.9999f && widgets.whole.v > 0.9999f) 0f else page
  /** How soft it is then, in points, and how much of it there is: it comes in while it is still nearly sharp. */
  fun veilWide(q: Float) = mix(2f, look.glass("veil"), q); fun veilOf(q: Float) = sm(0f, 0.22f, q)
  private val veils = look.glass("veil") > 0f
  val veilSmall get() = if (veils && stage.through && small.n > 0) clamp(widgets.small.p.v) else 0f
  /** How much darker everything is that lies under a pop-up or the panel. */
  val darker get() = dim

  // ---------- for the views' own glass: what each of the programs in glass.agsl has to be told ----------
  private fun light(t: Told, sheet: Sheet, dim: Float, see: Float = 0f) {
    val f = stage.frame; val w = f.w * s; val h = f.h * s; val l = stage.line; stage.glassLook(made)
    t.set("uSoft", four(t4, sheet.softW / w, sheet.softH / h, 0f, sheet.softW.toFloat())); t.set("uRim", four(t4, sheet.rimW / w, sheet.rimH / h, sheet.rimX.toFloat(), sheet.rimW.toFloat())); t.set("uDeep", four(t4, (sheet.height - sheet.softH).toFloat(), sheet.softH.toFloat(), (sheet.height - sheet.rimH).toFloat(), sheet.rimH.toFloat()))
    t.set("uPx", one(s)); t.set("uDay", one(stage.day.v)); lamp[0] = mix(0.35f, 0.75f, sm(-5f, 0f, stage.elev)); t.set("uLamp", lamp); t.set("uCross", if (l.isNaN()) four(t4, 0f, 1f, 0f, 0f) else four(t4, l * s, HomeStage.BAND * s, stage.side, 0f))
    t.set("uGlass", four(t4, made[0], made[1], made[2], 0.5f)); for (i in 0..2) t3[i] = made[3 + i]; t.set("uAir", t3); t.set("uFinger", four(t4, stage.touchX * s, stage.touchY * s, stage.touch.v * 0.7f, 62 * s)); t.set("uEdge", one(if (stage.through) 1e6f else f.bar * s)); t.set("uSee", one(if (stage.through) see else 0f)); t.set("uGrit", one(3 / 255f)); t.set("uLeft", one(1 - dim))
  }
  private val lamp = floatArrayOf(0f, -1f)
  private fun heap(t: Told, p: Heap, n: Int, tints: Boolean) { t.set("uB", p.box); t.set("uM", p.form); if (tints) t.set("uT", p.tint); t.set("uN", one(n.toFloat())) }
  /** What the list and the bar throw; then what lies on them: it stands higher the further it comes, until it is the whole screen. */
  fun shade(t: Told, sheet: Sheet) { light(t, sheet, dim); heap(t, list, list.n, false); t.set("uPill", pill); t.set("uPillM", pillM); t.set("uBar", bar); t.set("uCoach", coach); t.set("uBarR", barR); t.set("uBarA", barA); throwing(t, 0f) }
  fun shadeOf(p: Heap, t: Told, sheet: Sheet) { light(t, sheet, 0f); heap(t, p, 1, false); t.set("uPill", gone); t.set("uPillM", gone); t.set("uBar", bar); t.set("uCoach", coach); t.set("uBarR", barR); t.set("uBarA", gone); throwing(t, if (p === hand) raised else if (p === small) smallUp else if (p === note) noteUp else thrown) }
  private fun throwing(t: Told, e: Float) { t3[0] = mix(look.glass("shadow"), look.glass("shadowLifted"), e); t3[1] = mix(look.glass("shadowDown"), look.glass("shadowDownLifted"), e) * s; t3[2] = mix(look.glass("shadowWide"), look.glass("shadowWideLifted"), e) * s; t.set("uThrow", t3) }
  fun many(t: Told, sheet: Sheet) { light(t, sheet, dim); heap(t, list, listN, true); t.set("uPill", pill); t.set("uPillM", pillM) }
  /** One of them by itself. kind: 0 a widget in the list, 1 the round button, 2 what lies over everything. */
  fun one(p: Heap, i: Int, t: Told, sheet: Sheet) {
    val high = p === over || p === small || p === note; val kind = if (high) 2f else if (p === list && i >= listN) 1f else 0f; light(t, sheet, if (high) 0f else dim); for (j in 0..3) { b4[j] = p.box[i * 4 + j]; f4[j] = if (j < 3 || p === over) p.form[i * 4 + j] else 0f; c4[j] = p.tint[i * 4 + j] }; t.set("uBox", b4); t.set("uIs", f4); t.set("uTint", c4); t.set("uKind", one(kind))
  }
  fun bar(t: Told, sheet: Sheet) { light(t, sheet, dim, mix(look.glass("seeBar"), look.glass("seeBarByDay"), stage.day.v) * sm(0f, 0.3f, stage.list.v)); heap(t, list, listN, true); t.set("uBar", bar); t.set("uCoach", coach); t.set("uLens", lens); t.set("uBarR", barR); t.set("uBarA", barA) }

  // ---------- for the land, when the views draw the glass ----------
  private val was = FloatArray(4 * LandInput.HOLES); private val edge = FloatArray(4)
  /**
   * Where the glass hides the land, so the land needn't be finished there. Always kept inside the glass, and further inside the faster
   * that edge moves: the land's picture may be on the screen a moment after the glass's.
   */
  fun hides(o: LandInput) {
    o.holeN = 0; o.hidden = false; var n = 0; val w = stage.frame.w * s; val h = stage.frame.h * s; val e = edge
    fun put(p: Heap, i: Int, inList: Boolean) {
      val k = i * 4; val b = p.box; val r = p.form[k]; if (n == LandInput.HOLES || p.form[k + 1] < 0.999f) return; e[0] = b[k] - b[k + 2]; e[1] = b[k + 1] - b[k + 3]; e[2] = b[k] + b[k + 2]; e[3] = b[k + 1] + b[k + 3]
      if (inList) { e[3] = min(e[3], stage.frame.bar * s); if (liquid) { val c = 0.3f * pillM[0]; e[0] = max(e[0], pill[0] - pill[2] + c); e[1] = max(e[1], pill[1] - pill[3] + c); e[2] = min(e[2], pill[0] + pill[2] - c); e[3] = min(e[3], pill[1] + pill[3] - c) } }
      val q = n++ * 4; val t = o.holeN * 4; val to = o.holes
      for (j in 0..3) { val d = abs(e[j] - was[q + j]); was[q + j] = e[j]; val far = if (r < 1f && d < 0.01f && (if (j < 2) e[j] <= 0f else e[j] >= if (j == 2) w else h)) 0f else 0.3f * r + 10 * s + 4 * d; to[t + j] = if (j < 2) max(0f, e[j] + far) else min(if (j == 2) w else h, e[j] - far) }
      if (to[t + 2] - to[t] < 24 * s || to[t + 3] - to[t + 1] < 24 * s) return; o.holeN++; if (to[t] <= 0f && to[t + 1] <= 0f && to[t + 2] >= w && to[t + 3] >= h) o.hidden = true
    }
    for (i in 0 until listN) put(list, i, true); for (i in 0 until hand.n) put(hand, i, false); for (i in 0 until over.n) put(over, i, false); for (i in 0 until small.n) put(small, i, false); for (i in 0 until note.n) put(note, i, false)
  }

  // ---------- for the land, when it draws the glass itself ----------
  fun tell(o: LandInput) {
    val over = if (this.over.n > 0) this.over else small   // over a page the small one brings its own ground
    stage.glassLook(made); val f = stage.frame; var k = 0; val held = over.n == 0 && hand.n > 0; val room = Heap.MOST - over.n - hand.n
    fun pane(p: Heap, i: Int, end: Float) { for (j in 0..3) { o.boxes[k * 4 + j] = p.box[i * 4 + j]; o.boxM[k * 4 + j] = if (j < 3) p.form[i * 4 + j] else 0f; o.boxT[k * 4 + j] = if (j < 3) p.tint[i * 4 + j] else end }; k++ }
    if (!held) for (i in 0 until hand.n) pane(hand, i, 1f); for (i in 0 until min(room, list.n)) pane(list, i, if (i < listN) 1f else 0f); if (held) for (i in 1 until hand.n) pane(hand, i, 1f); val top = if (over.n > 0 || held) k else -1; if (over.n > 0) pane(over, 0, if (widgets.onTop == Widgets.PAGE) -page else 1f) else if (held) pane(hand, 0, 1f)
    var high = f.bar * s; for (i in 0 until listN) high = min(high, list.top(i)); if (hand.n > 0) high = min(high, hand.top()); if (over.n > 0) high = min(high, over.top())
    four(o.boxN, k.toFloat(), top.toFloat(), high, 84 * s); o.openA[0] = if (held) hand.form[1] else if (over === small && small.n > 0) small.form[1] else 1f; four(o.ground, f.bar * s, 60 * s, barOn, if (held) raised else if (over === small) smallUp else thrown); four(o.glass, look.glass("blur"), made[0], made[1], blur); o.keep[0] = made[2]; for (i in 0..2) o.glassSky[i] = made[3 + i]
    bar.copyInto(o.barBox); coach.copyInto(o.barBox, 4); four(t4, 0f, 1e5f * s, s, s).copyInto(o.barBox, 8); lens.copyInto(o.barBox, 12); four(o.barR, barR[0], barR[1], s, barR[2]); four(o.barA, barA[0], barA[1], 0f, barR[3]); four(o.barW, barA[2], barA[3], 0f, if (stage.line.isNaN()) 0f else stage.side)
    pill.copyInto(o.pill); pillM.copyInto(o.pillM); four(o.light, stage.day.v, s, mix(0.35f, 0.75f, sm(-5f, 0f, stage.elev)), -1f); o.touch[0] = stage.touchX * s; o.touch[1] = stage.touchY * s; o.touch[2] = stage.touch.v * 0.7f; o.top[0] = 0.5f; o.dim[0] = dim; o.frost[0] = 0f
  }
}
