package dev.aven2.home.ui

import dev.aven2.home.land.mix
import org.json.JSONObject

/** One lift: the heaviest set of each of the last times, and the one that comes next as a ring at the end of a thinner line. No widget, only the page behind a training number. */
class Lift(kit: Kit, o: JSONObject) : Face(kit, o.getString("title"), null) {
  private class Top(val kg: Float, val n: Words, val day: Words)
  override val tone = Tone.STEPS; override val graph = 168f; override val v = kit.words(o.getString("value"), "number"); private val u = kit.words(o.getString("unit"), "unit"); private val change = kit.words(o.getString("change"), "mid"); private val than = kit.words(o.getString("than"), "sub"); override val say = o.optString("say").takeIf { it.isNotEmpty() }?.let { kit.words(it, "text", minOf(330f, kit.screen - 48)) }
  private val aim = o.getBoolean("aim"); private val tops = o.getJSONArray("tops").let { a -> List(a.length()) { i -> a.getJSONObject(i).let { val b = if (i == a.length() - 1) "miniBold" else "mini"; Top(it.getDouble("kg").toFloat(), kit.words(it.getString("n"), b), kit.words(it.getString("day"), b)) } } }
  private val least = tops.minOf { it.kg }; private val wide = maxOf(2.5f, tops.maxOf { it.kg } - least); private val road = kit.shape(); private val next = kit.shape()

  override fun paint(pen: Pen, w: Float, h: Float, p: Float) {
    val n = tops.size; val each = (w - 48) / n; val y0 = spots.hero; head(pen, p)
    fun x(i: Int) = 24 + each * (i + 0.5f)
    fun y(i: Int) = y0 + graph - 44 - (tops[i].kg - least) / wide * (graph - 84)
    said(pen) { pair(pen, v, u, h, p); beside(pen, change, than, w, h, p, unit = 1f); saying(pen, say, h, p) }
    fun way(s: Shape, a: Int, b: Int) { s.clear(); s.move(x(a), y(a)); for (i in a + 1..b) { val m = (x(i - 1) + x(i)) / 2; s.cubic(m, y(i - 1), m, y(i), x(i), y(i)) } }
    val done = if (aim) n - 2 else n - 1; if (done > 0) { way(road, 0, done); pen.line(road, 2.4f, tone) }; if (aim && n > 1) { way(next, n - 2, n - 1); pen.line(next, 2f, tone, 0.45f) }
    val step = if (n > 5) 2 else 1; for (i in tops.indices) { val t = tops[i]; val last = i == n - 1; if (last && aim) { pen.dot(x(i), y(i), 7.5f, Tone.CARD); pen.ring(x(i), y(i), 6f, 2.4f, tone) } else pen.dot(x(i), y(i), if (last) 6f else 4f, tone)
      val ink = if (last) Tone.INK else Tone.INK2; if (i == 0 || last || t.kg != tops[i - 1].kg) pen.put(t.n, x(i) - t.n.w / 2, y(i) - 28, ink); if ((n - 1 - i) % step == 0) over(pen) { pen.put(t.day, mix(x(i) - t.day.w / 2, w - 24 - t.day.w, if (x(i) + t.day.w / 2 > w - 24) 1f else 0f), y0 + graph - 22, ink) } }
  }
}
