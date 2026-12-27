package dev.aven2.home.ui

import dev.aven2.home.land.mix
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

/** One way of setting words, in points: how large, how far apart its lines, how heavy, how far apart its letters (in parts of the size), and whether all its digits are equally wide, for numbers that run. */
class TypeStyle(val size: Float, val line: Float, val weight: Int, val track: Float, val even: Boolean)

enum class Tone { INK, INK2, MARK, AXIS, SOFT, LAND, LAND2, HALO, PLACE, PLACE2, BUTTON, BUTTON_INK, BUTTON_SOFT, CARD, RULE, ON_DONE, SLEEP, HEART, STEPS, FIT, BODY, FOOD, DONE, LIGHT, REM, DEEP, LINK, SLEEP_OLD, STEPS_OLD, FROST, THUMB, THUMB_INK, LIFT, GROUND }

/** Everything about how it looks that isn't drawn by the shaders: assets/look/look.json, read once. */
class Look(json: String) {
  private val o = JSONObject(json)
  private fun four(s: String) = FloatArray(4) { if (it * 2 + 2 < s.length) s.substring(it * 2 + 1, it * 2 + 3).toInt(16) / 255f else 1f }
  private fun pair(a: JSONArray) = arrayOf(four(a.getString(0)), four(a.getString(1)))
  private val colours = o.getJSONObject("colour").let { c -> Array(Tone.entries.size) { i -> pair(c.getJSONArray(Tone.entries[i].name.lowercase().split('_').let { w -> w[0] + w.drop(1).joinToString("") { it.replaceFirstChar(Char::uppercase) } })) } }
  private val tints = o.getJSONObject("tint").let { t -> t.keys().asSequence().associateWith { pair(t.getJSONArray(it)) } }
  private val types = o.getJSONObject("type").let { t -> t.keys().asSequence().associateWith { k -> t.getJSONArray(k).let { TypeStyle(it.getDouble(0).toFloat(), it.getDouble(1).toFloat(), it.getInt(2), it.getDouble(3).toFloat(), it.optInt(4) == 1) } } }
  private val springs = o.getJSONObject("spring").let { t -> t.keys().asSequence().associateWith { k -> t.getJSONArray(k).let { floatArrayOf(it.getDouble(0).toFloat(), it.getDouble(1).toFloat()) } } }
  private fun numbers(of: String) = o.getJSONObject(of).let { t -> t.keys().asSequence().associateWith { t.getDouble(it).toFloat() } }
  private val sizes = numbers("size"); private val glasses = numbers("glass")

  fun type(name: String) = types.getValue(name)
  fun size(name: String) = sizes.getValue(name)
  fun glass(name: String) = glasses.getValue(name)
  /** How long it takes and how much it swings. */
  fun spring(name: String): FloatArray = springs.getValue(name)
  /** The colour a widget breathes into its glass, r g b. */
  fun tint(id: String, day: Float, out: FloatArray, at: Int = 0) { val c = tints[id] ?: tints.getValue("steps"); for (i in 0..2) out[at + i] = mix(c[1][i], c[0][i], day) }
  /** day: 1 on light glass, 0 on dark; o: how much of it there is. */
  fun argb(t: Tone, day: Float, o: Float = 1f): Int {
    val c = colours[t.ordinal]
    fun v(i: Int) = mix(c[1][i], c[0][i], day)
    fun b(x: Float) = (x * 255).roundToInt().coerceIn(0, 255)
    return (b(v(3) * o) shl 24) or (b(v(0)) shl 16) or (b(v(1)) shl 8) or b(v(2))
  }
}
