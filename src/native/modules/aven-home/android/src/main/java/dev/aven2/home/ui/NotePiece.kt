package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import dev.aven2.home.stage.Note
import dev.aven2.home.stage.NoteTold

/** What stands on the line that says what was done (stage/Note.kt): a tick, what it was, and Undo. */
class NotePiece(private val screen: HomeScreen) : Piece() {
  private class Said(val title: Words, val sub: Words?, val button: Words?, val tick: Boolean)
  private val kit = screen.kit; private val n = screen.widgets.note; private var v = Voice<Said>(); private var day = 1f; private var w = 0f; private var words = 0f; private var button = 0f; private var sub: Words? = null
  /** The land draws the glass: it brings a ground of its own. */
  var solid = false
  private fun set(t: NoteTold): Said {
    val b = t.button.isNotEmpty(); val room = screen.stage.frame.w - 2 * Note.SIDE - (if (t.done) TICKED else PLAIN) - (if (b) Note.BUTTON + 20 else PLAIN)
    return Said(kit.cut(t.title, "note", room), t.sub.takeIf { it.isNotEmpty() }?.let { kit.cut(it, "note2", room) }, if (b) kit.words(t.button, "noteGo") else null, t.done)
  }
  fun step(dt: Float) {
    val t = n.told; if (t == null) { o = 0f; if (v.key != null) v = Voice(); return }; if (v.step(t, 0, true, dt) { set(t) }) { sub = v.now?.sub; again() }
    // a workout's clock runs in it: that is no new line
    if (t.live && v.key === t) screen.running?.let { if (it != sub?.text) { sub = kit.words(it, "note2"); again() } }
    val q = n.p.v; size = n.scale; x = Note.SIDE + Note.HIGH / 2 * (1 - size); y = n.top + Note.HIGH / 2 * (1 - size); w = n.wide; o = clamp(screen.stage.glass.v); day = sm(0.3f, 0.7f, screen.stage.day.v); words = v.seen * sm(0.55f, 0.95f, q); button = v.seen * sm(0.70f, 1f, q)
    shows(w, day, words, button, n.press.v, v.off, if (solid) 1f else 0f)
  }
  override fun draw(pen: Pen) {
    val s = v.now ?: return; val mid = Note.HIGH / 2; pen.day = day; pen.board.push(); if (solid) pen.box(0f, 0f, w, Note.HIGH, mid, Tone.GROUND); pen.board.clip(0f, 0f, w, Note.HIGH, mid)
    if (s.tick) { val a = if (n.whole) words else 1f; val z = mix(0.6f, 1f, a); pen.into(mid * (1 - z), mid * (1 - z), z) { pen.dot(mid, mid, 18f, Tone.DONE, a); pen.icon(kit.icon("check"), mid - 10, mid - 10, 20f, Tone.ON_DONE, a, 2.4f) } }
    val x = if (s.tick) TICKED else PLAIN; pen.put(s.title, x, (if (sub == null) 22f else 13f) + v.off, Tone.INK, words); sub?.let { pen.put(it, x, 33 + v.off, Tone.INK2, words) }
    s.button?.let { b -> val z = 1 - 0.045f * n.press.v; pen.into(w - 8 - Note.BUTTON + Note.BUTTON * (1 - z) / 2, 8 + 24 * (1 - z), z) { pen.box(0f, 0f, Note.BUTTON, 48f, 24f, Tone.FROST, button); pen.put(b, (Note.BUTTON - b.w) / 2, 0f, Tone.INK, button) } }
    pen.board.pop()
  }
  private companion object { /** Where the words begin, behind a tick and without one. */ const val TICKED = 62f; const val PLAIN = 26f }
}
