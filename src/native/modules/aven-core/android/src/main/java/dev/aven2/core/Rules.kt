package dev.aven2.core

import org.json.JSONArray
import org.json.JSONObject

/**
 * The live workout's rules: `decide()` and `repair()` of src/contracts/journal.ts, with the request checks of
 * src/contracts/commands.ts, in Kotlin. Pure: no Android, no clock, no disk. The same state and request always give
 * the same answer, and the TypeScript reference gives the same answer too (both run
 * src/contracts/examples/journal-cases.json, and RulesTest replays the reference's own traces).
 *
 * States and lines are JSON objects in exactly the contract's shapes, so what is saved, sent to the app and compared
 * in tests is the contract itself, with nothing translated on the way.
 */
object Rules {
  const val JOURNAL_FORMAT = 1
  const val LATE_ALERT_MS = 20_000.0
  private const val MAX_SAFE = 9_007_199_254_740_991.0

  val NUMBER_KEYS = listOf("kg", "reps", "durationSec", "distanceM")

  class Lim(val min: Double, val max: Double, val int: Boolean)
  val LIMITS = mapOf(
    "kg" to Lim(0.0, 1000.0, false), "reps" to Lim(1.0, 500.0, true), "durationSec" to Lim(1.0, 86_400.0, true),
    "distanceM" to Lim(0.0, 1_000_000.0, false), "restAddSec" to Lim(1.0, 600.0, true),
  )

  private val SURFACES = setOf("screen", "lock", "watch", "coach", "voice", "system")
  private val PEOPLE = setOf("screen", "lock", "watch", "coach", "voice")
  private val PLANNERS = setOf("screen", "coach", "voice")

  private sealed class P(val optional: Boolean) {
    class Id(o: Boolean = false) : P(o)
    class Text(val min: Int, val max: Int, o: Boolean = false) : P(o)
    class Num(val lim: Lim, o: Boolean = false) : P(o)
    class One(val of: Set<String>, o: Boolean = false) : P(o)
    class Sets(o: Boolean = false) : P(o)
  }

  private class Spec(val from: Set<String>, val params: Map<String, P>)

  private val SPECS: Map<String, Spec> = mapOf(
    "workout.start" to Spec(PLANNERS, mapOf("title" to P.Text(1, 80), "routineId" to P.Id(true), "sets" to P.Sets())),
    "set.done" to Spec(PEOPLE, mapOf("setId" to P.Id())),
    "set.adjust" to Spec(PEOPLE, mapOf("setId" to P.Id(), "kg" to P.Num(LIMITS.getValue("kg"), true), "reps" to P.Num(LIMITS.getValue("reps"), true),
      "durationSec" to P.Num(LIMITS.getValue("durationSec"), true), "distanceM" to P.Num(LIMITS.getValue("distanceM"), true))),
    "rest.add" to Spec(PEOPLE, mapOf("sec" to P.Num(LIMITS.getValue("restAddSec")))),
    "rest.skip" to Spec(PEOPLE, emptyMap()),
    "undo.last" to Spec(PEOPLE, emptyMap()),
    "workout.edit" to Spec(PLANNERS, mapOf("sets" to P.Sets())),
    "workout.finish" to Spec(PEOPLE, emptyMap()),
    "rest.alarm" to Spec(setOf("system"), mapOf("ticket" to P.Id())),
    "rest.alerted" to Spec(setOf("system"), mapOf("ticket" to P.Id(), "how" to P.One(setOf("asked", "quiet")))),
  )

  // ── small JSON helpers ──
  fun num(v: Any?): Double? = if (v is Number && v !is Byte) v.toDouble().takeIf { it.isFinite() } else null
  private fun isInt(d: Double) = d.isFinite() && d == Math.floor(d)
  /** Integral numbers are written as integers, as JavaScript's JSON.stringify writes them. */
  fun n(d: Double): Any = if (isInt(d) && Math.abs(d) <= MAX_SAFE) d.toLong() else d
  fun copy(o: JSONObject): JSONObject = JSONObject(o.toString())
  fun copy(a: JSONArray): JSONArray = JSONArray(a.toString())
  private fun str(o: JSONObject, k: String): String? = o.opt(k) as? String
  private fun objects(a: JSONArray): List<JSONObject> = (0 until a.length()).map { a.getJSONObject(it) }
  private fun arrayOf(list: List<JSONObject>) = JSONArray().also { a -> list.forEach { a.put(it) } }

  // ── request checks (commands.ts readRequest / readParams) ──
  class Request(val o: JSONObject, val params: JSONObject) {
    val requestId: String get() = o.getString("requestId")
    val command: String get() = o.getString("command")
    val source: String get() = o.getString("source")
    val workoutId: String get() = o.getString("workoutId")
    val forRev: Double get() = num(o.get("forRev"))!!
    val atWall: Double get() = num(o.get("atWall"))!!
    val atMono: Double get() = num(o.get("atMono"))!!
  }

  private fun readParam(p: P, v: Any?): String? = when (p) {
    is P.Id -> if (v is String && v.isNotEmpty() && v.length <= 100) null else "not an id"
    is P.Text -> if (v is String && v.trim().length >= p.min && v.length <= p.max) null else "text of ${p.min}–${p.max} characters"
    is P.Num -> num(v).let { d -> if (d != null && d >= p.lim.min && d <= p.lim.max && (!p.lim.int || isInt(d))) null else "a number ${n(p.lim.min)}–${n(p.lim.max)}" }
    is P.One -> if (v is String && v in p.of) null else "one of ${p.of.joinToString()}"
    is P.Sets -> if (v is JSONArray) null else "a list of sets"
  }

  /** A live-workout request, checked; or why not. Engine commands and unknown ones are not the core's. */
  fun readRequest(raw: Any?): Pair<Request?, String?> {
    val o = raw as? JSONObject ?: return null to "not an object"
    val id = o.opt("requestId")
    if (id !is String || id.isEmpty() || id.length > 100) return null to "no request id"
    val command = o.opt("command") as? String
    val spec = SPECS[command] ?: return null to "$command is not a live-workout command"
    val source = o.opt("source")
    if (source !is String || source !in SURFACES) return null to "unknown source"
    if (source !in spec.from) return null to "$command cannot come from $source"
    if (num(o.opt("atWall")) == null) return null to "no wall-clock time"
    val workoutId = o.opt("workoutId")
    if (workoutId !is String || workoutId.isEmpty()) return null to "no workout id"
    val forRev = num(o.opt("forRev"))
    if (forRev == null || !isInt(forRev) || forRev < 0 || forRev > MAX_SAFE) return null to "no revision"
    val atMono = num(o.opt("atMono"))
    if (atMono == null || atMono < 0) return null to "no time-since-boot"
    val rawParams = o.opt("params").let { if (it == null || it == JSONObject.NULL) JSONObject() else it }
    val params = rawParams as? JSONObject ?: return null to "params must be an object"
    for (k in params.keys()) if (k !in spec.params) return null to "unknown parameter $k"
    for ((k, p) in spec.params) {
      if (!params.has(k)) { if (p.optional) continue; return null to "$k is missing" }
      readParam(p, params.get(k))?.let { return null to "$k: $it" }
    }
    return Request(o, params) to null
  }

  // ── sets (journal.ts readSets) ──
  private val SET_KEYS = setOf("id", "slotId", "exerciseId", "exercise", "type", "plan", "done", "restSec")

  private fun saneNumbers(raw: Any?, extra: Set<String> = emptySet()): String? {
    val o = raw as? JSONObject ?: return "is not an object"
    for (k in o.keys()) {
      if (k in extra) continue
      val lim = if (k in NUMBER_KEYS) LIMITS[k] else null
      lim ?: return "has unknown field $k"
      val d = num(o.get(k))
      if (d == null || d < lim.min || d > lim.max || (lim.int && !isInt(d))) return "$k is not sane"
    }
    return null
  }

  /** Check a list of sets handed to the core (start, edit). Unknown fields are refused, never carried. */
  fun readSets(raw: Any?): String? {
    val a = raw as? JSONArray ?: return "not a list"
    val ids = HashSet<String>()
    for (i in 0 until a.length()) {
      val at = "set ${i + 1}"
      val o = a.opt(i) as? JSONObject ?: return "$at: not an object"
      for (k in listOf("id", "slotId", "exerciseId", "exercise")) if ((str(o, k) ?: "").isEmpty()) return "$at: no $k"
      for (k in o.keys()) if (k !in SET_KEYS) return "$at: unknown field $k"
      if (!ids.add(o.getString("id"))) return "$at: id used twice"
      val type = o.opt("type")
      if (type != "warmup" && type != "working") return "$at: type must be warmup or working"
      val rest = num(o.opt("restSec"))
      if (rest == null || !isInt(rest) || rest < 0 || rest > 3600) return "$at: rest must be 0–3600 s"
      saneNumbers(o.opt("plan"))?.let { return "$at: plan $it" }
      if (o.has("done")) {
        val d = o.get("done")
        saneNumbers(d, setOf("atWall"))?.let { return "$at: done $it" }
        if (num((d as JSONObject).opt("atWall")) == null) return "$at: done has no time"
      }
    }
    val sets = objects(a)
    val seen = HashSet<String>()
    for ((i, s) in sets.withIndex()) {
      val prev = sets.getOrNull(i - 1)
      if (prev != null && prev.getString("slotId") == s.getString("slotId")) {
        if (prev.getString("exerciseId") != s.getString("exerciseId")) return "set ${i + 1}: one exercise slot holds two exercises"
        if (num(prev.get("restSec")) != num(s.get("restSec"))) return "set ${i + 1}: sets of one exercise have different rests"
        continue
      }
      if (!seen.add(s.getString("slotId"))) return "set ${i + 1}: comes back to an exercise after another one"
    }
    return null
  }

  // ── the decision (journal.ts decide) ──
  sealed class Decision {
    class Accepted(val line: JSONObject, val state: JSONObject) : Decision()
    class Refused(val reason: String, val detail: String? = null) : Decision()
  }

  private fun nextSet(sets: List<JSONObject>) = sets.firstOrNull { !it.has("done") }
  private fun hasNumber(x: JSONObject) = NUMBER_KEYS.any { num(x.opt(it)) != null }
  private fun ticketFor(workoutId: String, rev: Long) = "$workoutId#$rev"
  private fun refused(reason: String, detail: String? = null) = Decision.Refused(reason, detail)

  fun decide(state: JSONObject?, raw: Any?): Decision {
    val (q, error) = readRequest(raw)
    q ?: return refused("invalid", error)
    val p = q.params
    val workoutId = q.workoutId
    val atMono = q.atMono
    val atWall = q.atWall

    if (q.command == "workout.start") {
      if (state != null && state.getString("status") == "running") return refused("already_running")
      if (state != null && state.getString("workoutId") == workoutId) return refused("finished")
      if (q.forRev != 0.0) return refused("stale")
      readSets(p.get("sets"))?.let { return refused("bad_value", it) }
      val sets = p.getJSONArray("sets")
      if (objects(sets).any { it.has("done") }) return refused("bad_value", "a new workout has no sets done")
      val next = JSONObject().put("kind", "aven.workout-core").put("format", JOURNAL_FORMAT).put("workoutId", workoutId)
        .put("title", p.getString("title"))
      if (p.has("routineId")) next.put("routineId", p.getString("routineId"))
      next.put("rev", 1).put("seq", 1).put("status", "running").put("sets", copy(sets)).put("rest", JSONObject.NULL).put("undo", JSONArray())
      val effect = JSONObject().put("sets", copy(sets)).put("title", next.getString("title"))
      if (next.has("routineId")) effect.put("routineId", next.getString("routineId"))
      return accept(next, q, effect)
    }

    state ?: return refused("no_workout")
    if (state.getString("workoutId") != workoutId) return refused("other_workout")
    if (state.getString("status") == "finished") return refused("finished")
    val rest = state.optJSONObject("rest")
    val seq = state.getLong("seq")
    val stateRev = state.getLong("rev")

    // The rest timer's own lines are matched by ticket, not revision: an alarm is armed at one revision and fires later.
    if (q.command == "rest.alarm" || q.command == "rest.alerted") {
      if (rest == null || rest.getString("ticket") != p.getString("ticket")) return refused("old_ticket")
      if (q.command == "rest.alarm") {
        if (rest.getString("phase") != "running") return refused("no_rest", "already over")
        if (atMono < num(rest.get("endsAtMono"))!!) return refused("not_due")
        val next = copy(state).put("seq", seq + 1)
        val over = copy(rest).put("phase", "owed")
        next.put("rest", over)
        return accept(next, q, JSONObject().put("rest", copy(over)))
      }
      if (rest.getString("phase") != "owed") return refused("no_rest", "no alert owed")
      val next = copy(state).put("seq", seq + 1)
      val settled = copy(rest).put("phase", "settled")
      next.put("rest", settled)
      return accept(next, q, JSONObject().put("rest", copy(settled)).put("how", p.getString("how")))
    }

    if (q.forRev != stateRev.toDouble()) return refused("stale", "made for revision ${n(q.forRev)}, now $stateRev")
    val rev = stateRev + 1
    val base = copy(state).put("rev", rev).put("seq", seq + 1)
    val baseSeq = seq + 1
    val sets = objects(state.getJSONArray("sets"))
    val undo = objects(state.getJSONArray("undo"))
    val running = if (rest != null && rest.getString("phase") == "running") rest.getString("ticket") else null

    when (q.command) {
      "set.done" -> {
        val set = nextSet(sets)
        if (set == null || set.getString("id") != p.getString("setId")) return refused("not_next")
        val plan = set.getJSONObject("plan")
        if (!hasNumber(plan)) return refused("nothing_to_log", "change the set first")
        val logged = copy(plan).put("atWall", n(atWall))
        val newSets = sets.map { if (it.getString("id") == set.getString("id")) copy(it).put("done", copy(logged)) else copy(it) }
        base.put("sets", arrayOf(newSets))
        val more = newSets.any { !it.has("done") }
        val restSec = num(set.get("restSec"))!!
        val newRest = if (more && restSec > 0) JSONObject().put("afterSetId", set.getString("id")).put("totalSec", n(restSec))
          .put("endsAtMono", n(atMono + restSec * 1000)).put("endsAtWall", n(atWall + restSec * 1000))
          .put("ticket", ticketFor(workoutId, rev)).put("phase", "running") else null
        base.put("rest", newRest ?: JSONObject.NULL)
        base.put("undo", arrayOf(undo.map { copy(it) } + JSONObject().put("seq", baseSeq).put("command", "set.done").put("setId", set.getString("id"))))
        val effect = JSONObject().put("setId", set.getString("id")).put("logged", logged).put("rest", newRest?.let { copy(it) } ?: JSONObject.NULL)
        if (newRest != null) effect.put("arm", JSONObject().put("ticket", newRest.getString("ticket")).put("atMono", newRest.get("endsAtMono")).put("atWall", newRest.get("endsAtWall")))
        if (running != null) effect.put("cancel", running)
        return accept(base, q, effect)
      }
      "set.adjust" -> {
        val set = nextSet(sets)
        if (set == null || set.getString("id") != p.getString("setId")) return refused("not_next")
        val change = JSONObject()
        for (k in NUMBER_KEYS) if (p.has(k)) change.put(k, n(num(p.get(k))!!))
        if (!hasNumber(change)) return refused("bad_value", "nothing to change")
        val was = set.getJSONObject("plan")
        val plan = copy(was)
        for (k in change.keys()) plan.put(k, change.get(k))
        base.put("sets", arrayOf(sets.map { if (it.getString("id") == set.getString("id")) copy(it).put("plan", copy(plan)) else copy(it) }))
        base.put("undo", arrayOf(undo.map { copy(it) } + JSONObject().put("seq", baseSeq).put("command", "set.adjust").put("setId", set.getString("id")).put("was", copy(was))))
        return accept(base, q, JSONObject().put("setId", set.getString("id")).put("plan", copy(plan)))
      }
      "rest.add" -> {
        if (rest == null || rest.getString("phase") != "running") return refused("no_rest")
        val sec = num(p.get("sec"))!!
        val ms = sec * 1000
        val moved = copy(rest).put("totalSec", n(num(rest.get("totalSec"))!! + sec)).put("endsAtMono", n(num(rest.get("endsAtMono"))!! + ms))
          .put("endsAtWall", n(num(rest.get("endsAtWall"))!! + ms)).put("ticket", ticketFor(workoutId, rev))
        base.put("rest", moved)
        return accept(base, q, JSONObject().put("rest", copy(moved))
          .put("arm", JSONObject().put("ticket", moved.getString("ticket")).put("atMono", moved.get("endsAtMono")).put("atWall", moved.get("endsAtWall")))
          .put("cancel", rest.getString("ticket")))
      }
      "rest.skip" -> {
        running ?: return refused("no_rest")
        base.put("rest", JSONObject.NULL)
        return accept(base, q, JSONObject().put("rest", JSONObject.NULL).put("cancel", running))
      }
      "undo.last" -> {
        val last = undo.lastOrNull() ?: return refused("nothing_to_undo")
        base.put("undo", arrayOf(undo.dropLast(1).map { copy(it) }))
        val effect = JSONObject().put("undoes", last.get("seq")).put("undid", last.getString("command"))
        when (last.getString("command")) {
          "set.done" -> {
            val setId = last.getString("setId")
            base.put("sets", arrayOf(sets.map { if (it.getString("id") == setId) copy(it).also { c -> c.remove("done") } else copy(it) }))
            val stops = rest != null && rest.getString("afterSetId") == setId
            if (stops) base.put("rest", JSONObject.NULL)
            effect.put("setId", setId)
            if (stops) effect.put("rest", JSONObject.NULL)
            if (stops && running != null) effect.put("cancel", running)
          }
          "set.adjust" -> {
            val setId = last.getString("setId")
            val was = last.getJSONObject("was")
            base.put("sets", arrayOf(sets.map { if (it.getString("id") == setId) copy(it).put("plan", copy(was)) else copy(it) }))
            effect.put("setId", setId).put("plan", copy(was))
          }
          else -> {
            val was = last.getJSONArray("was")
            base.put("sets", copy(was))
            effect.put("sets", copy(was))
          }
        }
        return accept(base, q, effect)
      }
      "workout.edit" -> {
        readSets(p.get("sets"))?.let { return refused("bad_value", it) }
        val list = p.getJSONArray("sets")
        base.put("sets", copy(list))
        base.put("undo", arrayOf(undo.map { copy(it) } + JSONObject().put("seq", baseSeq).put("command", "workout.edit").put("was", copy(state.getJSONArray("sets")))))
        return accept(base, q, JSONObject().put("sets", copy(list)))
      }
      "workout.finish" -> {
        base.put("status", "finished").put("rest", JSONObject.NULL).put("undo", JSONArray())
        val effect = JSONObject().put("rest", JSONObject.NULL)
        if (running != null) effect.put("cancel", running)
        return accept(base, q, effect)
      }
    }
    return refused("invalid", "no rule for ${q.command}")
  }

  private fun accept(state: JSONObject, q: Request, effect: JSONObject): Decision {
    val line = JSONObject().put("kind", "aven.journal-line").put("format", JOURNAL_FORMAT).put("workoutId", state.getString("workoutId"))
      .put("seq", state.getLong("seq")).put("rev", state.getLong("rev")).put("requestId", q.requestId).put("source", q.source)
      .put("command", q.command).put("atWall", n(q.atWall)).put("atMono", n(q.atMono)).put("effect", effect)
    return Decision.Accepted(line, state)
  }

  /** What the core answers; a second request with the same id gets exactly this again. */
  fun answer(d: Decision, state: JSONObject?): JSONObject = when (d) {
    is Decision.Accepted -> JSONObject().put("status", "accepted").put("seq", d.line.getLong("seq")).put("rev", d.state.getLong("rev"))
    is Decision.Refused -> JSONObject().put("status", "refused").put("reason", d.reason).put("rev", state?.getLong("rev") ?: JSONObject.NULL)
      .also { a -> d.detail?.let { a.put("detail", it) } }
  }

  // ── repair (journal.ts repair) ──
  sealed class Repair {
    object Nothing : Repair()
    class Arm(val ticket: String, val atMono: Double, val atWall: Double) : Repair()
    class Alarm(val ticket: String) : Repair()
    class Alert(val ticket: String) : Repair()
    class Quiet(val ticket: String, val overForMs: Double) : Repair()
  }

  fun repair(state: JSONObject?, nowMono: Double): Repair {
    val rest = if (state != null && state.getString("status") == "running") state.optJSONObject("rest") else null
    if (rest == null || rest.getString("phase") == "settled") return Repair.Nothing
    val ends = num(rest.get("endsAtMono"))!!
    val ticket = rest.getString("ticket")
    if (rest.getString("phase") == "running") return if (nowMono < ends) Repair.Arm(ticket, ends, num(rest.get("endsAtWall"))!!) else Repair.Alarm(ticket)
    val over = nowMono - ends
    return if (over <= LATE_ALERT_MS) Repair.Alert(ticket) else Repair.Quiet(ticket, over)
  }
}
