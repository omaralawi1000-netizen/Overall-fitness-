package dev.aven2.home.ui

import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import kotlin.math.max
import kotlin.math.min
import org.json.JSONObject

/** Today and the six days before it, a bar each: his steps, or his nights where the watch tells no more than how long they were. A day nobody knows is a gap. */
class Bars(kit: Kit, o: JSONObject, sign: String, override val tone: Tone, private val old: Tone) : Face(kit, o.getString("title"), sign) {
  override val graph = 220f
  override val v = kit.words(o.getString("value"), "number"); private val u = kit.words(o.getString("unit"), "unit"); private val more = o.optString("unitMore").takeIf { it.isNotEmpty() }?.let { kit.words(it, "unit") }; private val usual = kit.words(o.getString("usual"), "mid"); private val than = kit.words(o.getString("than"), "sub"); private val brief = o.optString("brief").takeIf { it.isNotEmpty() }?.let { kit.words(it, "small") }; override val say = o.optString("say").takeIf { it.isNotEmpty() }?.let { kit.words(it, "text", minOf(330f, kit.screen - 48)) }
  private val past = o.optBoolean("old"); private val behind = o.has("back")   // its number isn't today's: paler, and with nothing new for a week no bar is lit
  private val days = o.getJSONArray("days").let { a -> FloatArray(a.length()) { a.getJSONObject(it).optDouble("n", 0.0).toFloat() } }; private val most = max(1f, days.max())
  private val day = o.getJSONArray("days").let { a -> Array(a.length()) { kit.words(a.getJSONObject(it).getString("day"), if (it == a.length() - 1) "miniBold" else "mini") } }
  private val n = o.getJSONArray("days").let { a -> Array(a.length()) { kit.words(a.getJSONObject(it).getString("words"), if (it == a.length() - 1) "miniBold" else "mini") } }

  override fun paint(pen: Pen, w: Float, h: Float, p: Float) {
    val y = valueY(h); head(pen, p); own(pen) { said(pen) { pair(pen, v, u, h, p, more = more, ink = if (past) Tone.INK2 else Tone.INK); beside(pen, usual, than, w, h, p, unit = 0f, brief = brief); saying(pen, say, h, p) } }
    val side = mix(18f, 24f, p); val st = (w - 2 * side) / 7; val on = on(0f, 1f, 1f, 1f); val lab = comes(on(0f, 0f, 0f, 1f), p)
    val base = mix(by(y - 10, y - 12, y - 12, y - 34), spots.hero + 184, p); val top = mix(by(h * 0.5f, 46 * k, 46 * k, max(66f, 70 * k)), spots.hero + 26, p); val bw = mix(by(14f, 15f, 30f, 30f), 28f, p); val round = mix(by(5f, 6f, 9f, 9f), 9f, p)
    if (far { bars(pen, w, base, base - top, at, tone, old, comes(0f, p)) }) return
    pen.box(side, base - 0.5f, w - 2 * side, 1f, 0f, Tone.AXIS, lab)
    for (i in days.indices) {
      val x = side + st * (i + 0.5f); val last = i == days.lastIndex && !behind; val grown = max(on, sm(0f, 0.16f + i * 0.012f, p)); val hh = max(3f, days[i] / most * (base - top)) * grown
      if (n[i].text.isNotEmpty()) { pen.box(x - bw / 2, base - hh, bw, hh, min(round, hh / 2), if (last) tone else old, max(on, sm(0.03f, 0.14f, p))); pen.put(n[i], x - n[i].w / 2, base - hh - 21, if (last) Tone.INK else Tone.INK2, lab) } else far?.gap(pen, 6 - i, x, base, comes(0f, p), true)
      pen.put(day[i], x - day[i].w / 2, base + 7, if (last) Tone.INK else Tone.INK2, lab)
    }
  }
}
