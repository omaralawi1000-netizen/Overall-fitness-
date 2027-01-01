package dev.aven2.watch

import dev.aven2.core.Nudge
import dev.aven2.core.Rules
import org.json.JSONObject

/**
 * When the wrist says something, and what (docs/watch.md, "Buzzes"). Pure: from the workout alone. One light tick for a counted set
 * is said at the tap itself. "Still training?" is the phone's.
 */
object Moments {
    enum class Say(val late: Long) {
        /** two short: get to the bar */
        NEAR(5_000),
        /** nothing felt: tells the phone the watch has this one */
        HERE(9_000),
        /** three: go */
        GO(20_000),
        /** the same three, stronger, when he hasn't looked and hasn't pressed anything */
        AGAIN(10_000),
        /** four long: well over */
        LATE(60_000),
    }
    class Moment(val say: Say, val at: Double, val ends: Double)

    private const val SHORT_SEC = 30.0
    /** Another exercise next: time to walk over. Only in a rest long enough to have a middle. */
    private const val WALK_FROM_SEC = 60.0

    fun of(state: JSONObject?): List<Moment> {
        if (state == null || state.optString("status") != "running" || state.opt("paused") == true) return emptyList()
        val rest = state.optJSONObject("rest")?.takeIf { it.getString("phase") != "paused" } ?: return emptyList()
        val ends = Rules.num(rest.get("endsAtWall"))!!
        val total = Rules.num(rest.get("totalSec"))!!
        val sets = Rules.setsOf(state)
        val next = Rules.nextSet(sets)
        val before = sets.firstOrNull { it.getString("id") == rest.getString("afterSetId") }
        val walk = next != null && before != null && next.getString("exerciseId") != before.getString("exerciseId") && total >= WALK_FROM_SEC
        val out = ArrayList<Moment>()
        fun at(say: Say, t: Double) { out += Moment(say, t, ends) }
        if (total >= SHORT_SEC) at(Say.NEAR, ends - if (walk) 30_000 else 10_000)
        at(Say.HERE, ends - 10_000)
        at(Say.GO, ends)
        at(Say.AGAIN, ends + 20_000)
        // the phone's own rule for how long a set may take before he is late
        val over = Rules.copy(state).also { it.getJSONObject("rest").put("phase", "settled") }
        Nudge.steps(over, ends).firstOrNull { it.n == Nudge.AGAIN }?.let { at(Say.LATE, it.at) }
        return out.sortedBy { it.at }
    }

    /** A rest that came back because a Done was undone, and ran out meanwhile: it shows as over, and only "well over" is still said. */
    fun past(moments: List<Moment>, now: Double) = moments.filter { it.ends <= now && (it.say != Say.LATE || it.at <= now) }
}
