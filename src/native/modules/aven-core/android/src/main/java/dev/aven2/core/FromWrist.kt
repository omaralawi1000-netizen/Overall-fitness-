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
 * A note: `{id, at, workoutId, command, params, restOf?, undoes?, exerciseId?, shown?}`. `at` is in the phone's clock; the last two come
 * with a Done: the exercise and the numbers the watch showed him, for when the phone no longer has the workout open.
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
    // finished there, and a set done on the phone after that: he went on
    if (command == "workout.finish" && Rules.setsOf(state).any { s -> s.optJSONObject("done")?.let { Rules.num(it.opt("atWall"))!! > at + 1000 } == true }) return null
    if (command == "undo.last") {
      val undo = state.optJSONArray("undo") ?: return null
      val last = undo.optJSONObject(undo.length() - 1)
      if (last?.optString("command") != "set.done" || last.optString("setId") != note.optString("undoes") || newer(state, note, at)) return null
    }
    return JSONObject().put("requestId", note.optString("id")).put("command", command).put("source", "watch")
      .put("workoutId", note.getString("workoutId")).put("forRev", state.getLong("rev")).put("params", note.optJSONObject("params") ?: JSONObject())
      .put("atWall", Rules.n(at)).put("atMono", Rules.n(maxOf(0.0, at - offset))).also { if (boot != null) it.put("boot", boot) }
  }

  /**
   * A set he really did lands in its own workout, whatever has happened to that since: finished on the phone before the two met,
   * forgotten and closed, another one begun, the sets done in another order there, the exercise swapped. The line goes to history
   * as any other and never touches a rest that is running. Null when there is nothing (more) to say.
   * `lastSeq`: the last line the phone has of that workout; `doneSeq`: the line of the Done this note takes back.
   */
  fun late(state: JSONObject?, note: JSONObject, lastSeq: Long, doneSeq: Long?, nowWall: Double, offset: Double): Late? {
    val mine = state?.takeIf { it.optString("workoutId") == note.optString("workoutId") }
    // the phone's own part lost it (its data was cleared), but history may have it: a number above any it can have used
    val seq = (maxOf(mine?.getLong("seq") ?: 0, lastSeq).takeIf { it > 0 } ?: (nowWall / 1000).toLong()) + 1
    if (note.optString("workoutId") == PRETEND) return null
    val running = mine?.optString("status") == "running"
    val at = minOf(Rules.num(note.opt("at")) ?: return null, nowWall)
    val params = note.optJSONObject("params") ?: JSONObject()
    val command = note.optString("command")
    val effect = JSONObject()
    val next = mine?.let { Rules.copy(it).put("seq", seq).put("rev", it.getLong("rev") + 1) }
    fun change(id: String, how: (JSONObject) -> Unit) { next?.let { n -> Rules.setsOf(n).firstOrNull { it.getString("id") == id }?.let(how) } }
    when (command) {
      "set.done" -> {
        val id = params.optString("setId").ifEmpty { return null }
        val set = mine?.let { m -> Rules.setsOf(m).firstOrNull { it.getString("id") == id } }
        val exercise = note.optString("exerciseId").ifEmpty { set?.getString("exerciseId") }
        val same = set != null && set.getString("exerciseId") == exercise
        val logged = listOf(params, note.optJSONObject("shown"), set?.getJSONObject("plan")).firstNotNullOfOrNull { numbers(it) } ?: return null
        logged.put("atWall", Rules.n(at))
        effect.put("setId", id).put("logged", logged)
        if (exercise != null) effect.put("exerciseId", exercise)
        // done here already: he may have taken that one out in the app since, so history says whether it counts once more
        if (same && !set!!.has("done")) change(id) { it.put("done", Rules.copy(logged)).remove("out") }
        // that was the last one left: nothing to rest for any more
        val rest = next?.optJSONObject("rest")
        if (running && rest != null && Rules.nextSet(Rules.setsOf(next)) == null) {
          next.put("rest", JSONObject.NULL); effect.put("rest", JSONObject.NULL)
          if (rest.optString("phase") == "running") effect.put("cancel", rest.getString("ticket"))
        }
      }
      "undo.last" -> {
        val id = note.optString("undoes")
        if (doneSeq == null || mine != null && Rules.setsOf(mine).none { it.getString("id") == id && it.has("done") } || newer(mine, note, at)) return null
        effect.put("undoes", doneSeq).put("undid", "set.done").put("setId", id)
        change(id) { it.remove("done") }
        next?.put("undo", JSONArray().also { u -> val was = next.getJSONArray("undo"); for (i in 0 until was.length()) was.getJSONObject(i).let { if (it.optString("setId") != id) u.put(it) } })
        next?.optJSONObject("rest")?.takeIf { running && it.optString("afterSetId") == id }?.let {
          next.put("rest", JSONObject.NULL); effect.put("rest", JSONObject.NULL)
          if (it.optString("phase") == "running") effect.put("cancel", it.getString("ticket"))
        }
      }
      // closed here because it was forgotten, while he trained on with the watch: history still has it open. Over already: nothing happens
      "workout.finish" -> {
        if (running) return null
        effect.put("rest", JSONObject.NULL).put("ended", "finished").put("end", params.optString("end", "now"))
      }
      else -> return null
    }
    val line = JSONObject().put("kind", "aven.journal-line").put("format", Rules.JOURNAL_FORMAT).put("workoutId", note.getString("workoutId"))
      .put("seq", seq).put("rev", next?.getLong("rev") ?: seq).put("requestId", note.optString("id")).put("source", "watch").put("command", command)
      .put("atWall", Rules.n(at)).put("atMono", Rules.n(maxOf(0.0, at - offset))).put("effect", effect)
    return Late(line, next)
  }
  /** The workout of `tools/native-app/watch.mjs`: it is only on the watch. */
  private const val PRETEND = "pretend"
  /** The set he takes back there was done once more here since: that is another Done. */
  private fun newer(state: JSONObject?, note: JSONObject, at: Double) = state != null &&
    Rules.setsOf(state).firstOrNull { it.getString("id") == note.optString("undoes") }?.optJSONObject("done")?.let { Rules.num(it.opt("atWall"))!! > at + 1000 } == true
  class Late(val line: JSONObject, val state: JSONObject?)
  private fun numbers(from: JSONObject?): JSONObject? = JSONObject().also { o -> for (k in Rules.NUMBER_KEYS) Rules.num(from?.opt(k))?.takeIf { d ->
    Rules.LIMITS.getValue(k).let { d >= it.min && d <= it.max } }?.let { o.put(k, Rules.n(it)) } }.takeIf { it.length() > 0 }

  /** Whether the open workout can take this Done as it is: this set is the next one there, and still the same exercise. */
  fun fits(state: JSONObject?, note: JSONObject): Boolean {
    if (note.optString("command") != "set.done") return true
    val next = state?.let { Rules.nextSet(Rules.setsOf(it)) } ?: return false
    return next.getString("id") == note.optJSONObject("params")?.optString("setId") && (!note.has("exerciseId") || next.getString("exerciseId") == note.optString("exerciseId"))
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
