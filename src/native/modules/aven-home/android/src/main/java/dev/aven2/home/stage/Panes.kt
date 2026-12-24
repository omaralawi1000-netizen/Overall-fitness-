package dev.aven2.home.stage

import dev.aven2.home.land.LandInput
import dev.aven2.home.land.Sheet
import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.ui.Look
import kotlin.math.max
import kotlin.math.min

/**
 * All the glass of one picture, in the screen's pixels: the widgets, the pill they come out of, the bar, the round button at the top and
 * the one that has grown into a page. Whoever draws it asks here: the views, with assets/glass/glass.agsl, or the land itself in its last pass.
 */
class Panes(private val stage: HomeStage, private val widgets: Widgets, private val look: Look) {
  fun interface Told { fun set(name: String, v: FloatArray) }

  /** The panes that lie next to each other: middle and half size; corner, how much of it there is, how far it is pressed, 1 a widget or 0 a button; its colour and how strong. The widgets come first. */
  val box = FloatArray(4 * MOST); val form = FloatArray(4 * MOST); val tint = FloatArray(4 * MOST); var widgetsN = 0; private set; var n = 0; private set
  /** The page: a pane that lies over everything else. */
  val overBox = FloatArray(4); val overForm = FloatArray(4); val overTint = FloatArray(4); var over = false; private set
  /** Do the widgets still hang together? */
  var liquid = true; private set
  private val colour = look.size("tint"); private var s = 1f; private var page = 0f; private var barOn = 0f
  private val pill = FloatArray(4); private val pillM = FloatArray(4); private val barR = FloatArray(4); private val barA = FloatArray(4); private val bar = FloatArray(4); private val coach = FloatArray(4); private val lens = FloatArray(4)
  private val gone = FloatArray(4); private val one = FloatArray(1); private val made = FloatArray(6); private val t3 = FloatArray(3); private val t4 = FloatArray(4); private val b4 = FloatArray(4); private val f4 = FloatArray(4); private val c4 = FloatArray(4)

  private fun put(i: Int, x: Float, y: Float, w: Float, h: Float, r: Float, o: Float, press: Float, kind: Float, id: String?) {
    val k = i * 4; box[k] = (x + w / 2) * s; box[k + 1] = (y + h / 2) * s; box[k + 2] = w / 2 * s; box[k + 3] = h / 2 * s; form[k] = max(0f, min(r, h / 2)) * s; form[k + 1] = o; form[k + 2] = clamp(press); form[k + 3] = kind
    if (id != null) { look.tint(id, stage.day.v, tint, k); tint[k + 3] = colour } else for (j in 0..3) tint[k + j] = 0f
  }
  /** lens: over which of the four tabs it lies; pressed: the bar and the Coach. */
  fun step(lensAt: Float = 0f, pillPress: Float = 0f, barPress: Float = 0f, coachPress: Float = 0f) {
    val f = stage.frame; s = f.density; val glass = clamp(stage.glass.v); val corner = look.size("corner"); val list = stage.list.v; val side = look.size("side"); val day = stage.day.v; n = 0; over = false
    for (c in widgets.cells) { val b = c.box
      if (c === widgets.opened) { over = true; page = clamp(widgets.page.v); overBox[0] = (b[0] + b[2] / 2) * s; overBox[1] = (b[1] + b[3] / 2) * s; overBox[2] = b[2] / 2 * s; overBox[3] = b[3] / 2 * s; overForm[0] = widgets.corner * s; overForm[1] = 1f; overForm[2] = c.press.v * (1 - page); overForm[3] = page; look.tint(c.id, day, overTint); overTint[3] = colour }
      else if (c.o > 0.004f && n < MOST - 1) put(n++, b[0], b[1], b[2], b[3], corner, c.o, c.press.v, 1f, c.id) }
    widgetsN = n; val z = 1.6f * widgets.you.v; val y = f.top + 36 - stage.up; val o = clamp(stage.words.v); if (o > 0.004f && y > -60) put(n++, f.w - 62 + z, y + z, 48 - 2 * z, 48 - 2 * z, 24 - z, o, widgets.you.v, 0f, null)
    // the pill they come out of
    val part = widgets.part.v; val top = stage.listTop; val foot = mix(f.foot, f.h + 40, max(sm(1f, 1.2f, list), sm(0f, 0.5f, part))); val g = pillPress * 2; liquid = part < 0.999f
    four(pill, f.w / 2 * s, (top + foot) / 2 * s, ((f.w - 2 * side) / 2 + g) * s, ((foot - top) / 2 + g * 0.8f) * s); four(pillM, (mix(look.size("pillCorner"), corner, sm(0.1f, 0.6f, list)) + g * 0.8f) * s, if (liquid) 1f else 0f, clamp(part), 0f)
    // the bar, the Coach beside it, and the soft light on the chosen tab
    val bh = look.size("bar") / 2; val bw = (f.w - 2 * side - 2 * bh - 10) / 2; val tw = (2 * bw - 10) / 4; val by = f.bar + bh; barOn = glass
    four(bar, (side + bw) * s, by * s, bw * s, bh * s); four(coach, (f.w - side - bh) * s, by * s, bh * s, bh * s); four(lens, (side + 5 + (0.5f + lensAt) * tw) * s, by * s, tw / 2 * s, (bh - 5) * s); four(barR, bh * s, bh * s, (bh - 5) * s, glass); four(barA, glass, glass, barPress, coachPress)
  }
  private fun four(v: FloatArray, a: Float, b: Float, c: Float, d: Float): FloatArray { v[0] = a; v[1] = b; v[2] = c; v[3] = d; return v }
  private fun one(v: Float): FloatArray { one[0] = v; return one }
  /** How soft the place behind the glass is, in points: a page's glass is softer. */
  val soft get() = mix(26f, 34f, if (over) page else 0f) * (1 - 0.3f * stage.day.v)

  // ---------- for the views' own glass: what each of the programs in glass.agsl has to be told ----------
  private fun light(t: Told, sheet: Sheet) {
    val f = stage.frame; val w = f.w * s; val h = f.h * s; val l = stage.line; stage.glassLook(made)
    t.set("uSoft", four(t4, sheet.softW / w, sheet.softH / h, 0f, sheet.softW.toFloat())); t.set("uRim", four(t4, sheet.rimW / w, sheet.rimH / h, sheet.rimX.toFloat(), sheet.rimW.toFloat())); t.set("uDeep", four(t4, (sheet.height - sheet.softH).toFloat(), sheet.softH.toFloat(), (sheet.height - sheet.rimH).toFloat(), sheet.rimH.toFloat()))
    t.set("uPx", one(s)); t.set("uDay", one(stage.day.v)); lamp[0] = mix(0.35f, 0.75f, sm(-5f, 0f, stage.elev)); t.set("uLamp", lamp); t.set("uCross", if (l.isNaN()) four(t4, 0f, 1f, 0f, 0f) else four(t4, l * s, HomeStage.BAND * s, stage.side, 0f))
    t.set("uGlass", four(t4, made[0], made[1], made[2], 0.5f)); for (i in 0..2) t3[i] = made[3 + i]; t.set("uAir", t3); t.set("uFinger", four(t4, stage.touchX * s, stage.touchY * s, stage.touch.v * 0.7f, 62 * s)); t.set("uEdge", one(f.bar * s)); t.set("uGrit", one(3 / 255f))
  }
  private val lamp = floatArrayOf(0f, -1f)
  fun shade(t: Told, sheet: Sheet) { light(t, sheet); t.set("uB", box); t.set("uM", form); t.set("uN", one(n.toFloat())); t.set("uPill", pill); t.set("uPillM", pillM); t.set("uBar", bar); t.set("uCoach", coach); t.set("uBarR", barR); t.set("uBarA", barA); t3[0] = 0.13f; t3[1] = 7 * s; t3[2] = 22 * s; t.set("uThrow", t3) }
  fun many(t: Told, sheet: Sheet) { light(t, sheet); t.set("uB", box); t.set("uM", form); t.set("uT", tint); t.set("uN", one(widgetsN.toFloat())); t.set("uPill", pill); t.set("uPillM", pillM) }
  fun one(i: Int, t: Told, sheet: Sheet) { light(t, sheet); for (j in 0..3) { b4[j] = box[i * 4 + j]; f4[j] = if (j < 3) form[i * 4 + j] else 0f; c4[j] = tint[i * 4 + j] }; t.set("uBox", b4); t.set("uIs", f4); t.set("uTint", c4); t.set("uKind", one(if (i < widgetsN) 0f else 1f)) }
  fun bar(t: Told, sheet: Sheet) { light(t, sheet); t.set("uB", box); t.set("uM", form); t.set("uT", tint); t.set("uN", one(widgetsN.toFloat())); t.set("uBar", bar); t.set("uCoach", coach); t.set("uLens", lens); t.set("uBarR", barR); t.set("uBarA", barA) }
  /** The page's own shadow on everything under it: it stands higher the further it comes, until it is the whole screen. */
  fun overShade(t: Told, sheet: Sheet) {
    light(t, sheet); val e = sm(0f, 0.35f, page) * (1 - sm(0.7f, 1f, page)); overBox.copyInto(wide); overForm.copyInto(wideM); wideM[3] = 0f; t.set("uB", wide); t.set("uM", wideM); t.set("uN", one(1f)); t.set("uPill", gone); t.set("uPillM", gone); t.set("uBar", bar); t.set("uCoach", coach); t.set("uBarR", barR); t.set("uBarA", gone)
    t3[0] = 0.13f + 0.24f * e; t3[1] = (7 + 7 * e) * s; t3[2] = (22 + 14 * e) * s; t.set("uThrow", t3)
  }
  private val wide = FloatArray(4 * MOST); private val wideM = FloatArray(4 * MOST)
  fun over(t: Told, sheet: Sheet) { light(t, sheet); t.set("uBox", overBox); t.set("uIs", overForm); t.set("uTint", overTint); t.set("uKind", one(2f)) }

  // ---------- for the land, when it draws the glass itself ----------
  fun tell(o: LandInput) {
    stage.glassLook(made); val f = stage.frame; var k = 0
    fun pane(b: FloatArray, m: FloatArray, c: FloatArray, at: Int, end: Float) { for (j in 0..3) { o.boxes[k * 4 + j] = b[at + j]; o.boxM[k * 4 + j] = if (j < 3) m[at + j] else 0f; o.boxT[k * 4 + j] = if (j < 3) c[at + j] else end }; k++ }
    for (i in 0 until n) pane(box, form, tint, i * 4, if (i < widgetsN) 1f else 0f); val top = if (over) k else -1; if (over) pane(overBox, overForm, overTint, 0, -page)
    var high = f.bar * s; for (i in 0 until widgetsN) high = min(high, box[i * 4 + 1] - box[i * 4 + 3]); if (over) high = min(high, overBox[1] - overBox[3])
    four(o.boxN, k.toFloat(), top.toFloat(), high, 84 * s); o.openA[0] = 1f; four(o.ground, f.bar * s, 60 * s, barOn, if (over) sm(0f, 0.35f, page) * (1 - sm(0.7f, 1f, page)) else 0f); four(o.glass, 26f, made[0], made[1], mix(26f, 34f, if (over) page else 0f)); o.keep[0] = made[2]; for (i in 0..2) o.glassSky[i] = made[3 + i]
    bar.copyInto(o.barBox); coach.copyInto(o.barBox, 4); four(t4, 0f, 1e5f * s, s, s).copyInto(o.barBox, 8); lens.copyInto(o.barBox, 12); four(o.barR, barR[0], barR[1], s, barR[2]); four(o.barA, barA[0], barA[1], 0f, barR[3]); four(o.barW, barA[2], barA[3], 0f, if (stage.line.isNaN()) 0f else stage.side)
    pill.copyInto(o.pill); pillM.copyInto(o.pillM); four(o.light, stage.day.v, s, mix(0.35f, 0.75f, sm(-5f, 0f, stage.elev)), -1f); o.touch[0] = stage.touchX * s; o.touch[1] = stage.touchY * s; o.touch[2] = stage.touch.v * 0.7f; o.top[0] = 0.5f; o.dim[0] = 0f; o.frost[0] = 0f
  }

  companion object { const val MOST = 12 }
}
