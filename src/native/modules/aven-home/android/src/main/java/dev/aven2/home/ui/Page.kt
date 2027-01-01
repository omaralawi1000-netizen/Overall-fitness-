package dev.aven2.home.ui

import org.json.JSONArray
import org.json.JSONObject

/**
 * What a page has under the widget that grew into it: tiles two by two, and lists. Set once, as wide as the phone; while the page
 * grows it hangs on the widget's lower edge and comes with it.
 */
class Page(private val kit: Kit, cards: JSONArray, private val w: Float) {
  private class Tile(val sign: Drawing, val tone: Tone, val title: Words, val value: Words, val unit: Words, val sub: Words)
  private class Row(val name: Words, val sub: Words?, val value: Words)
  private sealed class Card(val y: Float, val h: Float) { class Two(y: Float, val a: List<Tile>) : Card(y, TILE); class Rows(y: Float, h: Float, val title: Words, val aside: Words?, val rows: List<Row>) : Card(y, h) }
  private val side = kit.look.size("side"); private val gap = kit.look.size("gap"); private val r = kit.look.size("corner"); private val all = ArrayList<Card>(); var h = 0f; private set

  init {
    var y = 20f; fun JSONObject.w(k: String, type: String) = optString(k).takeIf { it.isNotEmpty() }?.let { kit.words(it, type) }
    for (i in 0 until cards.length()) { val c = cards.getJSONObject(i); val t = c.optJSONArray("tiles")
      val k = if (t != null) Card.Two(y, List(t.length()) { j -> t.getJSONObject(j).let { Tile(kit.icon(it.getString("icon")), Tone.valueOf(it.getString("tone").uppercase()), kit.words(it.getString("title"), "head3"), kit.words(it.getString("value"), "tile"), kit.words(it.getString("unit"), "tileUnit"), kit.words(it.getString("sub"), "small")) } })
      else c.getJSONArray("rows").let { a -> Card.Rows(y, 16 + 22 + 8 + a.length() * ROW + 16, c.w("title", "head2")!!, c.w("aside", "small"), List(a.length()) { j -> a.getJSONObject(j).let { val v = kit.words(it.getString("value"), "row"); val room = w - 2 * side - 32 - v.w - 12; Row(kit.cut(it.getString("name"), "row", room), it.w("sub", "small"), v) } }) }
      all.add(k); y += k.h + gap }
    h = y
  }
  fun draw(pen: Pen) {
    for (c in all) when (c) {
      is Card.Two -> { val tw = (w - 2 * side - gap) / 2; c.a.forEachIndexed { i, t -> val x = side + i * (tw + gap); pen.box(x, c.y, tw, c.h, r, Tone.CARD); pen.icon(t.sign, x + 16, c.y + 15, 18f, t.tone, 1f, kit.look.size("iconSmall")); pen.put(t.title, x + 41, c.y + 14, Tone.INK)
        pen.put(t.value, x + 16, c.y + 44, Tone.INK); pen.put(t.unit, x + 16 + t.value.w + 5, c.y + 55, Tone.INK2); pen.put(t.sub, x + 16, c.y + 80, Tone.INK2) } }
      is Card.Rows -> { pen.box(side, c.y, w - 2 * side, c.h, r, Tone.CARD); pen.put(c.title, side + 16, c.y + 16, Tone.INK); c.aside?.let { pen.put(it, w - side - 16 - it.w, c.y + 19, Tone.INK2) }
        c.rows.forEachIndexed { i, q -> val y = c.y + 46 + i * ROW; if (i > 0) pen.box(side + 16, y, w - 2 * side - 32, 1f, 0f, Tone.RULE); val m = y + ROW / 2; if (q.sub == null) pen.put(q.name, side + 16, m - 11, Tone.INK) else { pen.put(q.name, side + 16, m - 20, Tone.INK); pen.put(q.sub, side + 16, m + 1.5f, Tone.INK2) }; pen.put(q.value, w - side - 16 - q.value.w, m - 11, Tone.INK) } }
    }
  }
  private companion object { const val TILE = 113f; const val ROW = 48f }
}
