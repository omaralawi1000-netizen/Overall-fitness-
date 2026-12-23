package dev.aven2.core

import org.json.JSONObject

/**
 * What is said after a rest he missed, and when (docs/workout.md, "Still talking"). Pure: from the saved workout and the
 * last sign of him, nothing else. Twice at most, then quiet until he does something.
 */
object Nudge {
  /** "Rest over" itself, which is the rest's own alarm and not in here; the same once more; "Still training?". */
  const val OVER = 0
  const val AGAIN = 1
  const val ASK = 2

  /** Long enough to walk over, do the set and tap Done: it must not go off in the middle of a set done on time. */
  private const val AGAIN_MS = 120_000.0
  private const val ASK_MS = 300_000.0
  /** Every set is done: room to stretch, or to add one. */
  private const val FINISH_MS = 600_000.0
  private const val SEC_PER_M = 0.5

  class Step(val n: Int, val at: Double)

  /** The steps still to come for this workout as it is, counted from the end of its rest or the last sign of him (`since`), whichever is later. */
  fun steps(state: JSONObject, since: Double): List<Step> {
    val sets = Rules.setsOf(state)
    // before the first set he may be warming up; paused is his own word for not now
    if (state.opt("paused") == true || sets.none { it.has("done") }) return emptyList()
    val next = Rules.nextSet(sets) ?: return listOf(Step(ASK, since + FINISH_MS))
    val rest = state.optJSONObject("rest")
    if (rest != null && rest.getString("phase") != "settled") return emptyList()
    val plan = next.getJSONObject("plan")
    val takes = 1000 * (Rules.num(plan.opt("durationSec")) ?: ((Rules.num(plan.opt("distanceM")) ?: 0.0) * SEC_PER_M))
    val from = maxOf(since, Rules.num(rest?.opt("endsAtWall")) ?: 0.0) + takes
    // no rest: he skipped it to go on, so only the question is left
    return if (rest == null) listOf(Step(ASK, from + ASK_MS)) else listOf(Step(AGAIN, from + AGAIN_MS), Step(ASK, from + ASK_MS))
  }
}
