package dev.aven2.home.stage

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.ui.Look
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.hypot
import kotlin.math.max

/** What the line says (src/home/note.ts): the word on its button and what comes back with a press on it (both empty: it only says something); the widget it is about; done: it is so now, which its tick says; how long it stays, in ms. */
class NoteTold(val id: String, val title: String, val sub: String, val button: String, val about: String, val done: Boolean, val ms: Double) {
  /** The workout that is under way: it stays as long as that and the widgets do, and all of it is its button. */
  val live get() = id == LIVE
  companion object { const val LIVE = "live" }
}

/**
 * The one line over the bar that says what was just done, with Undo. It begins as its tick and opens into the line, so it is glass from
 * its first picture. A finger can pull it down and let it go. It is the sketch's one Undo (shared.js), in the same places.
 */
class Note(private val stage: HomeStage, private val look: Look, springs: Springs) {
  /** 0 nothing, 1 the whole line; its button, pressed. */
  val p = springs.spring(0f, "note"); val press = springs.spring(0f, "press")
  private val drop = springs.spring(0f, 0.40f); private val high = springs.spring(0f, "move")
  var told: NoteTold? = null; private set
  private var since = 0.0; private var until = 0.0
  val on get() = p.t > 0f; val up get() = told != null
  /** How large it is drawn while it is still its tick, how wide it is at full size, and where its top is then. */
  val scale get() = if (whole) 1f else sm(0f, 0.30f, p.v); val wide get() = mix(HIGH, f.w - 2 * SIDE, if (whole) 1f else sm(0.12f, 1f, p.v)); val top get() = high.v + drop.v
  /** Its glass on the screen. */
  val box = FloatArray(4)
  private val f get() = stage.frame
  /**
   * It comes on the glass that is there already: the pill's, or that of the pop-up which has just become the pill again. Then only what stands on it comes and goes, and the pill's own
   * words make way (clear). Where no pill stands it is a tick first, that grows into the line and goes back into it.
   */
  var whole = false; private set
  private var pill = false; private val rests get() = pill && abs(top - (f.foot - HIGH)) < 0.5f
  /** How much glass of its own it needs. And how much of the pill's own words is left under it. */
  val glass get() = if (!whole) 1f else if (rests) 0f else if (on) 1f else sm(0f, 0.35f, p.v)
  val clear get() = if (whole && abs(drop.v) < 0.5f) 1 - sm(0f, 0.45f, p.v) else 1f

  /** clear: the widget it is about, where that stands on the screen: the line keeps off it. */
  fun say(t: NoteTold, now: Double, clear: FloatArray?, out: Boolean = false) {
    val new = told == null; told = t; since = now; until = now + t.ms; if (new) { drop.at(0f); high.at(place(clear)); whole = out || rests; if (out) p.at(1f) } else drop.to(0f, 0.40f); p.to(1f, look.spring("note")[0]); if (!t.live) stage.feel(5)
  }
  private fun place(clear: FloatArray?): Float { val y = f.foot - HIGH; return if (clear != null && clear[1] + clear[3] > y - 4 && clear[1] < y + HIGH) max(f.top + 96, clear[1] - 12 - HIGH) else y }
  fun hide() { if (!on) return; whole = rests && (whole || p.v > 0.9f); press.aim(0f); p.to(0f, look.spring("noteOut")[0]) }
  fun shut() { p.at(0f); drop.at(0f); press.at(0f); told = null; whole = false; held = false; pulled = false }
  /** So long, in ms, until its time is over. */
  fun left(now: Double) = if (on) max(1.0, until - now) else 1e9
  /** pill: that stands there, at rest. out: the glass it takes over, while that is still on its way. still: the widgets are at rest, so where the one it is about stands counts. */
  fun step(now: Double, still: Boolean, clear: FloatArray?, pill: Boolean, out: FloatArray?) {
    this.pill = pill
    if (told == null) return; if (on && now >= until && !held) hide(); if (!on && p.v <= 0.0005f) return shut()
    if (on && still) high.aim(place(clear)); val s = scale; box[0] = f.px(SIDE + HIGH / 2 * (1 - s)); box[1] = f.px(top + HIGH / 2 * (1 - s)); box[2] = f.px(wide * s); box[3] = f.px(HIGH * s); if (whole && out != null) out.copyInto(box)
  }

  // ---------- the finger ----------
  private val trace = Trace(); private var held = false; private var pulled = false; private var button = false; private var x0 = 0f; private var y0 = 0f; private var from = 0f
  private fun inside(x: Float, y: Float) = x >= box[0] - 4 && x < box[0] + box[2] + 4 && y >= box[1] - 4 && y < box[1] + box[3] + 4
  private fun onButton(x: Float, y: Float) = told?.button?.isNotEmpty() == true && inside(x, y) && (told!!.live || x > box[0] + box[2] - BUTTON - 16)
  /** True when this finger is its. */
  fun down(x: Float, y: Float, t: Double): Boolean {
    if (!on || !inside(x, y)) return false; held = true; pulled = false; x0 = x; y0 = y; from = drop.v; trace.start(x, y, t); button = p.v > 0.7f && onButton(x, y); if (button) press.to(1f); return true
  }
  fun move(x: Float, y: Float, t: Double) {
    trace.add(x, y, t); if (!pulled) { if (hypot(x - x0, y - y0) < 7) return; pulled = true; button = false; press.aim(0f); y0 = y }
    val d = from + y - y0; drop.hold(if (d > 0) d else -14 * (1 - exp(d / 40)))
  }
  /** "undo:…" when he has taken it back, "heard:…" when he has sent the line away, "live" to go back to his workout. */
  fun lift(x: Float, y: Float, t: Double, ok: Boolean): String? {
    held = false; press.aim(0f); val h = told ?: return null; val v = trace.vy(t)
    if (pulled) { pulled = false; if (ok && !h.live && (v > 400 || (v > -200 && drop.v > 24))) { drop.to(drop.v + 40, 0.34f, clamp(v, 0f, 2400f)); hide(); return "heard:${h.id}" }; drop.to(0f, 0.40f, if (ok) clamp(v, -2000f, 2000f) else 0f); return null }
    if (!ok || !button || !onButton(x, y) || t - since < 420 || !on) return null; stage.feel(8); if (h.live) return NoteTold.LIVE; hide(); return "undo:${h.id}"
  }

  companion object { /** How high the line is, how far from the screen's sides, and how wide its button. */ const val HIGH = 64f; const val SIDE = 14f; const val BUTTON = 84f }
}
