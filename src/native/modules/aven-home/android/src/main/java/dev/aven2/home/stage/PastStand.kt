package dev.aven2.home.stage

import dev.aven2.home.land.LandInput
import dev.aven2.home.land.LandLook
import dev.aven2.home.land.NumText
import dev.aven2.home.land.Place
import dev.aven2.home.land.Type
import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/** What the number was on a day before, and which day that was. */
class Before(val number: String, val day: String)

/**
 * The same number on the days before, nearest first: up to three, drawn out of the ground before him by a finger that pulls down, each
 * further off and so smaller. They stand on the same three spots of ground in every place; a wide one moves its neighbours along.
 */
class PastStand(private val look: LandLook, private val type: Type, private val calm: Boolean) {
  /** x: its middle; y: the ground it stands on; up: how far it is out of it. */
  class Spot { var x = 0f; var y = 0f; var w = 0f; var h = 0f; var up = 0f; var hid = true; var layer = 0; var day = "" }
  val spots = Array(MOST) { Spot() }
  private var texts: List<NumText> = emptyList(); private var frame = Frame(412f, 892f, 3f); private var place: Place = look.places[0]; private var cap = 450f; private var thin = -1; private var moments: List<Moment> = emptyList(); private var words = ""
  private var give = 1f; private var most = 0f
  /** The land may draw their pictures now: once the opening is over, or when he pulls. */
  var ready = false
  fun has(i: Int) = i in moments.indices && moments[i].before.isNotEmpty()

  /** One picture for each number that differs, for all the moments, so going from one to another draws none. */
  fun set(frame: Frame, place: Place, moments: List<Moment>, hour: Char, of: Int) {
    val c = (150 * min(frame.density, 3f)).roundToInt().toFloat(); val all = moments.flatMap { it.before }.map { it.number }.distinct(); val key = all.joinToString("|") + hour
    this.moments = moments; this.frame = frame; this.place = place; if (key != words || c != cap || place.stand.thin != thin) { words = key; cap = c; thin = place.stand.thin; texts = all.map { NumText.past(type, it, c, thin, hour) } }
    if (of >= 0) stand(of)
  }
  /** Those of this moment take their places: all three fit, or they stand a little closer. */
  fun stand(i: Int) { if (!has(i)) return; put(i, 0f, 1f); val n = min(MOST, moments[i].before.size); for ((shift, tight) in CLOSER) if ((0 until n).any { spots[it].hid }) put(i, shift, tight) }
  private fun put(i: Int, shift: Float, tight: Float) {
    val list = moments[i].before; val feet = place.feet; val f = frame; val wide = list.any { ':' in it.number || it.number.length > 4 }; val side = if (feet[1][0] > feet[0][0]) 1 else -1; var end = 0f
    for (k in spots.indices) {
      val s = spots[k]; val b = list.getOrNull(k); val at = feet[k]; val g = f.w * 0.05f * tight / (1 + 0.78f * k); s.layer = if (b == null) 0 else max(0, texts.indexOfFirst { it.text == b.number }); s.day = b?.day ?: ""; s.h = at[2] * f.h * (if (wide) 0.80f else 1f); s.w = (if (b == null) 1f else texts[s.layer].w) * s.h
      val x = (at[0] - side * shift * (1 - k / 5f)) * f.w; s.x = if (k == 0) clamp(x + (if (wide && side < 0) f.w * 0.10f else 0f), 20 + s.w / 2, f.w - 24 - s.w / 2) else if (side < 0) min(x, end - g - s.w / 2) else max(x, end + g + s.w / 2)
      end = s.x + side * s.w / 2; s.y = f.y(at[1]); s.hid = b == null || s.x - s.w / 2 < 12 || s.x + s.w / 2 > f.w - 12
    }
  }
  /** pull: how far he has drawn them, 1 all the way; past that they give a little. */
  fun step(pull: Float) { most = 0f; give = 1 + max(0f, pull - 1) * 0.7f; for (k in spots.indices) { val s = spots[k]; s.up = if (s.hid) 0f else sm(0f, 1f, (pull - 0.06f - k * 0.25f) / 0.44f); most = max(most, s.up) } }

  /** s: pixels a point; elev: how high the sun is. */
  fun tell(o: LandInput, s: Float, elev: Float) {
    if (!ready || texts.isEmpty()) { o.past = emptyList(); o.pastQ[3] = 0f; return }; o.past = texts; val p = place
    for (k in 0..4) { val q = spots[min(k, MOST - 1)]; val a = k * 4; o.pastA[a] = q.layer.toFloat(); o.pastA[a + 1] = (q.x - q.w * give / 2) * s; o.pastA[a + 2] = q.y * s; o.pastA[a + 3] = q.h * give * s
      val on = k < MOST; o.pastB[a] = if (!on) 0f else if (calm) 1f else q.up; o.pastB[a + 1] = if (!on || q.hid) 0f else if (calm) q.up else sm(0f, 0.12f, q.up); o.pastB[a + 2] = if (on) q.w * give * s else 0f; o.pastB[a + 3] = if (on) k * 0.055f else 0f }
    o.pastQ[0] = sm(0f, -7f, elev); o.pastQ[1] = if (p.dry > 0) 0f else 0.80f; o.pastQ[2] = p.dry; o.pastQ[3] = most; o.pastBox[0] = NumText.PAST_W; o.pastBox[1] = NumText.PAST_H; o.pastBox[2] = cap; o.pastBox[3] = p.shade
    o.pastI[0] = if (p.prefix == "gs") 0.8f * sm(3f, 8f, elev) else 0f   // on white cloud in full day they are the blue of the sky
  }
  companion object { const val MOST = 3; private val CLOSER = arrayOf(0.04f to 0.7f, 0.08f to 0.4f) }
}
