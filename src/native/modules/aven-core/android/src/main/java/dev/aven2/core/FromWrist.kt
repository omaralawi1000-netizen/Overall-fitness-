package dev.aven2.core

import org.json.JSONArray
import org.json.JSONObject

/**
 * One workout on two devices (docs/watch.md, "How the two stay one"). The watch keeps what he did there as notes: which set,
 * which change, and when. The phone turns each note into a request on the workout as it has it by then, and so does the watch
 * on its own copy, with these same rules, so both come to the same workout however long they were apart. A note never says
 * "for revision 7": it names the set or the rest it was made for, and one the workout has moved past does nothing.
 *
 * Pure, and compiled into the watch app too (src/watch), like Rules.
 *
 * A note: `{id, at, workoutId, command, params, restOf?, undoes?}`. `at` is in the phone's clock.
 */
object FromWrist {
  /** The note as a request on this workout, or null when it is about something that is no longer so. `offset`: ordinary clock minus time since boot. */
  fun request(state: JSONObject?, note: JSONObject, nowWall: Double, offset: Double, boot: Any? = null): JSONObject? {
    if (state == null || state.optString("status") != "running" || state.optString("workoutId") != note.optString("workoutId")) return null
    val command = note.optString("command")
    val at = minOf(Rules.num(note.opt("at")) ?: return null, nowWall)
    if (command == "rest.add" || command == "rest.skip") {
      if (state.optJSONObject("rest")?.optString("afterSetId") != note.optString("restOf")) return null
    }
    if (command == "undo.last") {
      val undo = state.optJSONArray("undo") ?: return null
      val last = undo.optJSONObject(undo.length() - 1)
      if (last?.optString("command") != "set.done" || last.optString("setId") != note.optString("undoes")) return null
    }
    return JSONObject().put("requestId", note.optString("id")).put("command", command).put("source", "watch")
      .put("workoutId", note.getString("workoutId")).put("forRev", state.getLong("rev")).put("params", note.optJSONObject("params") ?: JSONObject())
      .put("atWall", Rules.n(at)).put("atMono", Rules.n(maxOf(0.0, at - offset))).also { if (boot != null) it.put("boot", boot) }
  }

  /** The workout with these notes done on it, for the watch: what he did shows at once, whether or not the phone is there. */
  fun ahead(state: JSONObject?, notes: List<JSONObject>, nowWall: Double): JSONObject? = notes.fold(state) { s, note ->
    val offset = s?.optJSONObject("clock")?.let { Rules.num(it.opt("offset")) } ?: 0.0
    val q = request(s, note, nowWall, offset, s?.optJSONObject("clock")?.opt("boot")) ?: return@fold s
    (Rules.decide(s, q) as? Rules.Decision.Accepted)?.state ?: s
  }

  /** What the watch needs of the phone's workout. A whole one, but of what can be undone only the last Done. */
  fun slim(state: JSONObject?): JSONObject? {
    state ?: return null
    if (state.optString("status") != "running") return JSONObject().put("workoutId", state.getString("workoutId")).put("status", state.getString("status"))
      .put("lang", state.optString("lang", "en"))
    val undo = state.optJSONArray("undo")
    val last = undo?.optJSONObject(undo.length() - 1)?.takeIf { it.optString("command") == "set.done" }
    return Rules.copy(state).put("undo", JSONArray().also { if (last != null) it.put(Rules.copy(last)) })
  }
}
