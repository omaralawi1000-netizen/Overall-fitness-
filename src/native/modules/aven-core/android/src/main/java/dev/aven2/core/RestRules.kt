package dev.aven2.core

import org.json.JSONObject

/**
 * What to do about the rest the app says is running (Rest.kt), decided apart from Android so it can be tested on its own
 * (RestRulesTest). A rest is `{id, endsAt, title, over, next}` as the app sends it, saved with a `phase`: "running", or
 * "over" once it has rung or was left quiet, so one rest can never ring twice.
 *
 * `endsAt` is ordinary clock time, the same number the workout screen counts to, so phone and screen always agree.
 */
object RestRules {
  /** Found over by accident (the app opened, the phone started): after this long it is no longer worth a sound. */
  const val LATE_MS = 20_000L
  /** Its own alarm came late: still worth saying while the workout screen also says "Go" (RestBar.tsx, OVER_MS). */
  const val OVER_MS = 180_000L
  /** A new rest whose end passed between the tap and here. */
  private const val ON_THE_WAY_MS = 2_000L
  /** A timer may land a hair before the clock says so. */
  private const val HAIR_MS = 50L
  private const val TICKET = "rest|"

  /** NOTHING: leave it. WAIT: arm the alarm and show the countdown. RING: say it is over. QUIET: over, without a sound. */
  enum class Act { NOTHING, WAIT, RING, QUIET }
  class Step(val rest: JSONObject?, val act: Act)

  /** What the app sent, checked; null if it is not a rest. */
  fun read(o: JSONObject): JSONObject? {
    val id = o.opt("id") as? String
    val endsAt = o.opt("endsAt") as? Number
    if (id.isNullOrEmpty() || endsAt == null) return null
    val out = JSONObject().put("id", id).put("endsAt", endsAt.toLong())
    for (k in listOf("title", "over", "next")) out.put(k, o.opt(k) as? String ?: "")
    return out
  }

  /** Each end time has its own alarm, so a rest made longer or shorter never meets its own old alarm. */
  fun ticket(rest: JSONObject) = TICKET + rest.getString("id") + "|" + rest.getLong("endsAt")
  fun owns(ticket: String) = ticket.startsWith(TICKET)
  fun running(rest: JSONObject?) = rest != null && rest.optString("phase") == "running"

  /** The app says which rest is running now (null: none). */
  fun follow(saved: JSONObject?, asked: JSONObject?, now: Long): Step {
    asked ?: return Step(null, Act.NOTHING)
    if (saved != null && ticket(saved) == ticket(asked)) {
      val fresh = JSONObject(asked.toString()).put("phase", saved.optString("phase")) // the next set's words may have changed
      return due(fresh, now, LATE_MS)
    }
    // the running rest, moved (−15 may end it), is never lost on the way here; any other that was over well before the app
    // told of it was seen on the screen, and is never a late surprise
    val same = saved != null && saved.getString("id") == asked.getString("id")
    if (same && !running(saved) && asked.getLong("endsAt") <= now) return Step(phase(asked, "over"), Act.QUIET) // −15 twice
    return due(phase(asked, "running"), now, if (same) LATE_MS else ON_THE_WAY_MS)
  }

  /** Its alarm or timer went off, or a way back in found it: is it over, and is that still worth a sound? */
  fun due(saved: JSONObject?, now: Long, lateMs: Long): Step {
    if (saved == null || !running(saved)) return Step(saved, Act.NOTHING)
    val past = now - saved.getLong("endsAt")
    if (past < -HAIR_MS) return Step(saved, Act.WAIT)
    return Step(phase(saved, "over"), if (past <= lateMs) Act.RING else Act.QUIET)
  }

  private fun phase(rest: JSONObject, phase: String) = JSONObject(rest.toString()).put("phase", phase)
}
