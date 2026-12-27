package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import kotlin.math.max
import kotlin.math.min
import org.json.JSONArray
import org.json.JSONObject

/** What is eaten today: what is left of the calories, protein, carbs and fat, and in the big one the meals. */
class Food(kit: Kit, o: JSONObject) : Face(kit, o.getString("title"), "food") {
  override val tone = Tone.FOOD; override val graph = 88f
  override val v = kit.words(o.getString("value"), "number"); private val u = kit.words(o.getString("unit"), "unit"); private val more = o.optString("unitMore").takeIf { it.isNotEmpty() }?.let { kit.words(it, "unit") }; private val about = kit.words(o.getString("about"), "sub"); private val sub = kit.words(o.getString("sub"), "sub"); override val say = o.optString("say").takeIf { it.isNotEmpty() }?.let { kit.words(it, "text", minOf(330f, kit.screen - 48)) }
  private val next = kit.cut(o.getString("next"), "mid", (kit.screen - 28 - 18 - about.w * 14 / 17 - 4 - 18 - v.w * 22 / v.style.size - 5 - kit.words("${u.text} ${more?.text ?: ""}", "unit").w * 0.7f - 16) * 22 / 14)
  private val much = o.getDouble("much").toFloat(); private fun <T> each(a: JSONArray, f: (JSONObject) -> T) = List(a.length()) { f(a.getJSONObject(it)) }
  private class Macro(val name: Words, val n: Words, val of: Words, val much: Float); private val macros = each(o.getJSONArray("macros")) { Macro(kit.words(it.getString("name"), "tiny"), kit.words(it.getString("n"), "row"), kit.words(it.getString("of"), "tiny"), it.getDouble("much").toFloat()) }
  private class Meal(val name: Words, val what: Words, val kcal: Words, val eaten: Boolean); private val meals = each(o.getJSONArray("meals")) { Meal(kit.cut(it.getString("name"), "row", (kit.screen - 28 - 36 - 8 - 12 - kit.words(it.getString("what"), "tiny").w - kit.words(it.getString("kcal"), "small").w) / 0.94f), kit.words(it.getString("what"), "tiny"), kit.words(it.getString("kcal"), "small"), it.getBoolean("eaten")) }
  private val legend = max(72f, 18 + macros.maxOf { it.name.w } + 8)   // where the three bars of the square begin: past the longest name
  private val bar = arrayOf(Tone.BODY, Tone.FOOD, Tone.FIT)

  override fun paint(pen: Pen, w: Float, h: Float, p: Float) {
    val z = snug; val v0 = valueY(h); val y = by(v0, h - 40 * z, v0, h - 40 * z); val hero = spots.hero; val q = fast(p); head(pen, p); fun m(a: Float, b: Float) = mix(a, b, p)
    said(pen) { pair(pen, v, u, h, p, more = more, y = y) }
    run { val s = 14 / 22f; val su = 14 / 17f; val o = on(0f, 0f, 1f, 1f) * (1 - sm(0f, 0.25f, p)); val x = w - 18 - about.w * su - 4 - next.w * s; pen.put(next, x, y + 5.5f, Tone.INK, o, s); pen.put(about, x + next.w * s + 4, y + 5, Tone.INK2, o, su) }
    said(pen) { pen.put(sub, 24f, spots.sub[1], Tone.INK2, sm(0.24f, 0.74f, p)); if (say != null) pen.put(say, 24f, spots.say[1], Tone.INK, sm(0.34f, 0.84f, p)) }
    fun track(t: Tone, much: Float, x: Float, yy: Float, ww: Float, hh: Float, o: Float) { pen.box(x, yy, ww, hh, hh / 2, Tone.MARK, o); if (much > 0.002f) pen.box(x, yy, max(hh, ww * clamp(much)), hh, hh / 2, t, o) }
    run { val x = besideName(78f); track(Tone.FOOD, much, x, 21f, rest - 18 - x, 8f, on(1f, 0f, 0f, 0f) * (1 - sm(0f, 0.2f, p))) }   // small: how much of the day's calories is eaten
    // square: the three under each other, on one line each where the phone is short. Wide and big: side by side, as on Food. The page keeps them so
    val g3 = 16f; val cw = (w - 36 - 2 * g3) / 3; val pw = (w - 48 - 2 * g3) / 3; val foot = y - 6; val rs = min(40f, (foot - 42) / 3); val two = sm(29f, 32f, rs); val r0 = 42 + (foot - 42 - 3 * rs) / 2; val wy = 42 + max(0f, (y - 8 - 42 - 47) / 2); val bg = 46f; val on = comes(on(0f, 1f, 1f, 1f), p); val meal = (y - 10 - (bg + 54)) / 3
    val square = on(0f, 1f, 0f, 0f) > 0.99f; val hp = if (square) sm(0f, 0.58f, p) else p; val qy = if (square) sm(0.12f, 0.90f, p) else q; val nl = sm(0.50f, 0.96f, p)
    for (i in 0..2) {   // out of the square the three first draw in to a third each, on their own lines, and then rise beside each other: a number never crosses another bar
      val c = macros[i]; val x = 18 + i * (cw + g3); val px = 24 + i * (pw + g3); val wb = c.n.w; val ry = r0 + i * rs; val right = w - 18 - wb * 0.875f; val l1 = legend; val ow = on(0f, 0f, 1f, 1f); val room = clamp((by(0f, 0f, cw, cw) - wb * 0.875f - c.of.w - 3) / 4)
      val bx0 = by(18f, mix(l1, 18f, two), x, x); val bw0 = by(w - 36, mix(w - 18 - 34 - l1, w - 36, two), cw, cw); val bx = mix(bx0, px, hp); val bw = mix(bw0, pw, hp); val ya = by(ry, mix(ry + rs / 2 - 9, ry + 1, two), wy, bg); val yb = by(ry, mix(ry + rs / 2 - 9.5f, ry - 1, two), wy + 17, bg + 17); val xb = by(right, right, x, x); val ay = mix(ya, hero + 4, qy)
      pen.put(c.name, mix(by(18f, 18f, x, x), px, hp), ay, Tone.INK2, on)
      pen.put(c.n, if (square) mix(xb + bx + bw - bx0 - bw0, px, nl) else m(xb, px), if (square) mix(ay + yb - ya, hero + 22, nl) else mix(yb, hero + 22, q), Tone.INK, on, m(0.875f, 1f))
      pen.put(c.of, m(x + wb * 0.875f + 4, px + wb + 4), mix(by(wy, wy, wy + 18.5f, bg + 18.5f), hero + 25, q), Tone.INK2, if (square) sm(0.84f, 0.99f, p) else 1 - (1 - ow * room) * (1 - sm(0.3f, 0.8f, p)))
      track(bar[i], c.much, bx, mix(by(ry, mix(ry + rs / 2 - 3, ry + 22, two), wy + 40, bg + 40), hero + 53, qy), bw, m(6f, 8f), on)
      val e = meals.getOrNull(i) ?: continue; val my = bg + 54 + i * meal + meal / 2; val lo = on(0f, 0f, 0f, 1f) * (1 - sm(0f, 0.2f, p)); pen.put(e.name, 18f, my - 10.5f, if (e.eaten) Tone.INK else Tone.INK2, lo, 0.94f); pen.put(e.what, 18 + e.name.w * 0.94f + 8, my - 8, Tone.INK2, lo); pen.put(e.kcal, w - 18 - e.kcal.w, my - 9, Tone.INK2, lo)
    }
  }
}
