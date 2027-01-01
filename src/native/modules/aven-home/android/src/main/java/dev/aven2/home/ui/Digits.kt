package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import org.json.JSONObject
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/**
 * The digits as outlines, for their way from the big number on the land into a written one: they can stand at any height, and their
 * lines keep one thickness all the way. Four drawings of each (tall, very tall, short, written) have the same points, so what is
 * between them is a mix. Cut from Roboto Flex by the sketch's digits.py; assets/look/digits.json, made by tools/native-app/home-lab/export-shapes.cjs.
 */
class Digits(json: String) {
  /** One digit on the screen: the left side and the width of its ink, the line it stands on, its height. */
  class Ink(val ch: Char, val x: Float, val w: Float, val y: Float, val h: Float) { val mark get() = !ch.isDigit(); val right get() = x + w }
  private class Cut(val ink: Float, val next: IntArray, val at: Array<FloatArray>)

  private val all = JSONObject(json); private val words = all.getJSONObject("words"); private val cap = words.getDouble("cap").toFloat(); private val made = arrayOfNulls<Cut>(10)
  private fun cut(ch: Char) = made[ch - '0'] ?: make(all.getJSONArray("cut").getJSONObject(ch - '0')).also { made[ch - '0'] = it }
  private fun make(o: JSONObject): Cut {
    val on = o.getString("on"); val n = on.length; val s = o.getString("at"); val ends = o.getJSONArray("ends"); val z = IntArray(ends.length()) { ends.getInt(it) }
    fun v(i: Int) = s.substring(i * 3, i * 3 + 3).toInt(36) / 20000f - 0.25f
    val four = List(4) { m -> flat(FloatArray(n * 2) { v(m * n * 2 + it) }, z, on) }; return Cut(o.getDouble("ink").toFloat(), four[0].second, Array(4) { four[it].first })
  }
  /** The outline as straight pieces, the same pieces in every drawing, and which point follows which. */
  private fun flat(p: FloatArray, ends: IntArray, on: String): Pair<FloatArray, IntArray> {
    val out = ArrayList<Float>(); val next = ArrayList<Int>(); var a = 0
    for (z in ends) {
      val n = z - a + 1; val start = out.size / 2; var cx = p[a * 2]; var cy = p[a * 2 + 1]; var i = 1; fun put(x: Float, y: Float) { next.add(out.size / 2 + 1); out.add(x); out.add(y) }
      while (i <= n) {
        val q = a + i % n; val k = a + (i + 1) % n; val qx = p[q * 2]; val qy = p[q * 2 + 1]; if (on[q] == '1') { put(cx, cy); cx = qx; cy = qy; i++; continue }
        val far = on[k] == '1'; val ex = if (far) p[k * 2] else (qx + p[k * 2]) / 2; val ey = if (far) p[k * 2 + 1] else (qy + p[k * 2 + 1]) / 2
        for (j in 0 until STEPS) { val t = j / STEPS.toFloat(); val u = 1 - t; put(u * u * cx + 2 * t * u * qx + t * t * ex, u * u * cy + 2 * t * u * qy + t * t * ey) }
        cx = ex; cy = ey; i += if (far) 2 else 1
      }
      next[next.size - 1] = start; a = z + 1
    }
    return out.toFloatArray() to next.toIntArray()
  }
  /** Where between the tall drawing and the short one a digit stands, for its height beside its width (1: as tall as it was drawn). */
  private fun lean(r: Float): Float { val q = 1 - (1 - LINE) * (1 - r) / (1 - SHORT); return clamp((q / r - 1) / (LINE / SHORT - 1), 0f, 1.25f) }
  /** Adds a digit; written: how far it is one of the words. */
  fun put(to: Shape, ch: Char, x: Float, w: Float, y: Float, h: Float, written: Float) {
    val g = cut(ch); val r = h / w * g.ink; val tall = g.at[0]; val b = if (r > 1) g.at[1] else g.at[2]; val end = g.at[3]; val t = if (r > 1) min(1.25f, (r - 1) / (LONG - 1)) else lean(r); val seen = BooleanArray(g.next.size)
    fun at(i: Int): Float { val v = tall[i] + (b[i] - tall[i]) * t; return v + (end[i] - v) * written }
    for (a in seen.indices) { if (seen[a]) continue; var i = a; do { seen[i] = true; val px = x + w * at(2 * i); val py = y - h * at(2 * i + 1); if (i == a) to.move(px, py) else to.line(px, py); i = g.next[i] } while (i != a); to.close() }
  }
  /** The digits of a written number whose first line begins at x and stands on base. */
  fun of(kit: Kit, type: String, text: String, x: Float, base: Float): List<Ink> {
    val s = kit.look.type(type).size; return text.indices.filter { text[it].isDigit() || text[it] == '.' || text[it] == ',' }.map { k -> val ch = text[k]; val box = words.getJSONArray(ch.toString()); val at = kit.words(text.take(k + 1), type).w - kit.words(ch.toString(), type).w; Ink(ch, x + at + box.getDouble(0).toFloat() * s, box.getDouble(1).toFloat() * s, base, (if (ch.isDigit()) cap else DOT) * s) }
  }
  /** All of them on their way from a to b, q: 0 to 1. Each is written once it is hardly taller than it will be. */
  fun between(to: Shape, a: List<Ink>, b: List<Ink>, q: Float) {
    to.clear(); for (i in a.indices) { val m = a[i]; val n = b[i]; val h = mix(m.h, n.h, q); if (n.mark) mark(to, n.ch, mix(m.x, n.x, q), mix(m.w, n.w, q), mix(m.y, n.y, q), h, q) else put(to, n.ch, mix(m.x, n.x, q), max(0.1f, mix(m.w, n.w, q)), mix(m.y, n.y, q), h, 1 - sm(n.h, n.h * 2.4f, h)) }
  }
  /** The point between them (round on the land, square in the words), and a comma's tail. */
  private fun mark(to: Shape, ch: Char, x: Float, w: Float, y: Float, h: Float, written: Float) {
    val r = (1 - written) / 2; val a = w * r; val b = h * r; val c = 0.4477f; val t = y - h; val e = x + w
    to.move(x + a, t); to.line(e - a, t); to.cubic(e - a * c, t, e, t + b * c, e, t + b); to.line(e, y - b); to.cubic(e, y - b * c, e - a * c, y, e - a, y); to.line(x + a, y); to.cubic(x + a * c, y, x, y - b * c, x, y - b); to.line(x, t + b); to.cubic(x, t + b * c, x + a * c, t, x + a, t); to.close()
    if (ch == ',') { to.move(x + w * 0.4f, y - h / 2); to.line(e, y - h / 2); to.line(e, y); to.line(x + w * 0.52f, y + h * 1.2f); to.line(x + w * 0.1f, y + h * 1.2f); to.close() }
  }
  companion object {
    private const val DOT = 0.141f; private const val STEPS = 8; private const val SHORT = 0.535f; private const val LINE = 0.96f; private const val LONG = 1.49f
    /** So far are digits that fly when what they fly to is at q: they are smaller before they are there, and never go through the words around their place. */
    fun ahead(q: Float) = 1 - (1 - clamp(q)).pow(1.6f)
    /** Round the number, with room for the finger: where a glass that comes out of it begins. */
    fun round(land: List<Ink>, out: FloatArray) { if (land.isEmpty()) return; val a = land.minOf { it.x }; val b = land.maxOf { it.right }; val e = land.maxOf { it.y }; val h = land.maxOf { it.h }; out[0] = a - 16; out[1] = e - h - 16; out[2] = b - a + 32; out[3] = h + 32 }
  }
}
