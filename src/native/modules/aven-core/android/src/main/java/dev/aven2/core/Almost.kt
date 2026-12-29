package dev.aven2.core

import android.content.Context
import org.json.JSONObject

/**
 * Ten seconds left of a rest: two short buzzes and nothing on the screen, so he can get in place without looking (Omar, 29 Dec: "Feel it
 * without looking"). With the set's one and Rest over's three it counts one, two, three. It goes by the same rules as Rest over
 * (Ring.almost). Worked out from the saved workout on every way back in, so a longer, shorter, skipped or paused rest is right by itself.
 */
object Almost {
  const val BEFORE_MS = 10_000L
  /** In a shorter rest than this it would come right after the set's own. */
  private const val SHORTEST_SEC = 30.0
  /** Woken later than this it would run into Rest over. */
  private const val TOO_LATE_MS = 4_000L
  /** The end of the rest it was said for, on the time since boot. */
  private const val SAID = "almost"

  private val alarm = OnTheMinute(CoreReceiver.ALMOST)

  /** The running rest it is still to be said for. */
  private fun rest(context: Context): JSONObject? {
    val rest = Core.open(context)?.optJSONObject("rest")?.takeIf { it.getString("phase") == "running" && Rules.num(it.get("totalSec"))!! >= SHORTEST_SEC } ?: return null
    // changing the next set's numbers hands the same rest over once more, a moment off
    val said = Core.store(context).meta(SAID)?.toLongOrNull()
    return rest.takeIf { said == null || Math.abs(said - ends(it)) > 2_000 }
  }
  private fun ends(rest: JSONObject) = Rules.num(rest.get("endsAtMono"))!!.toLong()

  /** How long until it is due, for the service's own timer; null when there is nothing to say. */
  fun wait(context: Context): Long? = rest(context)?.let { ends(it) - BEFORE_MS - Core.mono() }?.takeIf { it > TOO_LATE_MS - BEFORE_MS }?.coerceAtLeast(0)

  /** Say it when it is due, and set the alarm when it isn't yet. */
  fun check(context: Context) = synchronized(Core) {
    val rest = rest(context)
    val left = rest?.let { ends(it) - Core.mono() } ?: 0
    // a timer can be a hair early
    if (left > BEFORE_MS + 100) { alarm.set(context, Rules.num(rest!!.get("endsAtWall"))!!.toLong() - BEFORE_MS); return@synchronized }
    alarm.set(context, null)
    if (rest == null || left < TOO_LATE_MS) return@synchronized
    Core.store(context).setMeta(SAID, ends(rest).toString())
    Ring.almost(context, left)
  }

  fun fired(context: Context) { alarm.spent(); check(context) }
}
