package dev.aven2.home.ui

import org.json.JSONObject

/** A widget with nothing to read in it yet: its name, and one sentence about how it gets there (a few words on the smallest). A tap goes to where the first one is put in, never to an empty page. */
class Empty(kit: Kit, o: JSONObject, sign: String, override val tone: Tone) : Face(kit, o.getString("title"), sign) {
  override val graph = 0f; private val half = kit.words(o.getString("none"), "text", ((kit.screen - 40) / 2 - 34) / SMALLER); private val whole = kit.words(o.getString("none"), "text", (kit.screen - 28 - 36) / SMALLER); private val few = kit.words(o.getString("tile"), "text"); override val v get() = half; override val say: Words? = null

  override fun paint(pen: Pen, w: Float, h: Float, p: Float) {
    head(pen, p); fun at(q: Words) = h - 14 - q.h * SMALLER + low
    pen.put(few, 18f + aside, at(few), Tone.INK2, on(1f, 0f, 0f, 0f), SMALLER); pen.put(half, 18f + aside, at(half), Tone.INK2, on(0f, 1f, 0f, 0f), SMALLER); pen.put(whole, 18f, at(whole), Tone.INK2, on(0f, 0f, 1f, 1f), SMALLER)
  }
  private companion object { const val SMALLER = 0.72f }
}
