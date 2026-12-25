package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.land.mix
import dev.aven2.home.land.sm

/**
 * One day of the graph on a page (or a month of the year's), that he points at: he taps it, or slides along the days. It is the one that is
 * lit, and its number and its name stand where the stretch's own stood (Far.kt draws both). The same one once more, a tap beside the graph or
 * another stretch, and those are back; and on its way back into the widget the page is always the widget's own again.
 */
class Pick(private val screen: HomeScreen) {
  private val on = screen.stage.springs.spring(0f, 0.26f); private val turn = screen.stage.springs.spring(1f, 0.16f); private val glide = screen.stage.springs.spring(0f, 0.18f)
  /** Which one: so many days ago, or MONTH and which of the twelve. */
  var now = NONE; private set; private var was = NONE
  /** The one whose words stand there, also while they go. */
  var said = NONE; private set
  private var newest = 0f; private val here get() = sm(0.55f, 1f, clamp(screen.widgets.page.v))
  /** How much there is of its words. */
  val v get() = on.v * here
  /** Everything about it that shows, for the pieces it is drawn on. */
  val shown get() = if (on.v == 0f && turn.v == 1f && was == NONE) 0f else on.v * 3 + turn.v * 7 + glide.v * 11 + now * 13f + was * 17f + here

  fun at(id: Int) { if (id == now) return; if (now == NONE && on.v < 0.02f) glide.at(newest); was = now; now = id; said = id; turn.at(0f); turn.to(1f); on.aim(1f); if (id < MONTH) glide.aim(id.toFloat()) }
  fun clear() { if (now == NONE) return; was = now; now = NONE; turn.at(0f); turn.to(1f); on.to(0f); glide.aim(newest) }
  /** Another page: there is nothing to go back from. */
  fun fresh() { now = NONE; was = NONE; on.at(0f); turn.at(1f); glide.at(newest) }
  /** The newest day there is, where a line ends. */
  fun ends(day: Float) { newest = day; if (now == NONE) { if (on.still) glide.at(day) else glide.aim(day) } }

  /** How bright one of them is: the one he points at, or else the last. */
  fun lit(id: Int, last: Boolean): Float { val own = if (last) 1f else 0f; return mix(own, mix(lit(was, id, own), lit(now, id, own), turn.v), here) }
  private fun lit(k: Int, id: Int, own: Float) = when (k) { NONE -> own; id -> 1f; else -> 0f }
  /** Where on a line its dot is, in days ago. */
  val dot get() = mix(newest, glide.v, here)

  companion object { const val NONE = -1; const val MONTH = 1000 }
}
