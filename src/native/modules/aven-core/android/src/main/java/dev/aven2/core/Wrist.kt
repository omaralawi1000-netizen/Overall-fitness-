package dev.aven2.core

import android.content.Context
import org.json.JSONObject

/**
 * The wrist's way in to the core (Stage 0, the watch proving step; docs/native-app.md). One message from the watch app
 * is one request of the contracts' envelope, from the source "watch"; the reply is the core's own answer plus the little
 * the watch shows (the next set and the rest). It knows nothing of how the message travelled, so the test door drives
 * exactly this with adb, and test builds' Data Layer listener (src/testdoor/java/.../WristListener.kt) carries it to
 * and from his watch.
 *
 * The watch keeps a Done it could not send and sends it again, with the same requestId, when the phone is back; the
 * core's requestId answers (journal.ts) make that safe: the same Done counts once, and one made stale meanwhile is refused.
 */
object Wrist {
  const val CMD = "/aven/cmd"
  const val ANSWER = "/aven/answer"

  /** `{"ask":"state"}` only reads; anything with a command is handled first. */
  fun handle(context: Context, msg: JSONObject): JSONObject {
    val out = JSONObject().put("for", msg.optString("requestId", "state"))
    if (msg.has("command")) out.put("answer", Core.handle(context, JSONObject(msg.toString()).put("source", "watch")))
    return out.put("state", summary(Core.store(context).state()) ?: JSONObject.NULL)
  }

  /** What the watch shows: which workout, its revision (sent back with the next Done), the next set and the rest. */
  fun summary(state: JSONObject?): JSONObject? {
    state ?: return null
    val sets = state.getJSONArray("sets")
    val all = (0 until sets.length()).map { sets.getJSONObject(it) }
    val next = all.firstOrNull { !it.has("done") }
    val out = JSONObject().put("workoutId", state.getString("workoutId")).put("rev", state.getLong("rev"))
      .put("status", state.getString("status")).put("done", all.count { it.has("done") }).put("of", all.size)
    if (next != null) out.put("next", JSONObject().put("setId", next.getString("id")).put("exercise", next.optString("exercise")))
    state.optJSONObject("rest")?.let { r ->
      out.put("rest", JSONObject().put("phase", r.optString("phase")).put("endsAtWall", r.opt("endsAtWall") ?: JSONObject.NULL))
    }
    return out
  }
}
