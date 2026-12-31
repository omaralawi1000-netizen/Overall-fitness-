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
  const val JOURNAL_FORMAT = 2
  const val LATE_ALERT_MS = 20_000.0
  const val JUST_OVER_MS = 2000.0
  const val SAME_REST_MS = 1500.0
  /** How many changes `undo.last` can walk back. */
  private const val UNDO_KEPT = 20
  private const val MAX_SAFE = 9_007_199_254_740_991.0

  val NUMBER_KEYS = listOf("kg", "reps", "durationSec", "distanceM")

  class Lim(val min: Double, val max: Double, val int: Boolean)
  val LIMITS = mapOf(
    "kg" to Lim(0.0, 1000.0, false), "reps" to Lim(1.0, 500.0, true), "durationSec" to Lim(1.0, 86_400.0, true),
    "distanceM" to Lim(0.0, 1_000_000.0, false), "restAddSec" to Lim(-600.0, 600.0, true),
  )

  private val SURFACES = setOf("screen", "lock", "watch", "coach", "voice", "system")
  private val PEOPLE = setOf("screen", "lock", "watch", "coach", "voice")
  private val PLANNERS = setOf("screen", "coach", "voice")

  private sealed class P(val optional: Boolean) {
    class Id(o: Boolean = false) : P(o)
    class Text(val min: Int, val max: Int, o: Boolean = false) : P(o)
    class Num(val lim: Lim, o: Boolean = false) : P(o)
    class One(val of: Set<String>, o: Boolean = false) : P(o)
    class Bool(o: Boolean = false) : P(o)
    class Sets(o: Boolean = false) : P(o)
    class Rest(o: Boolean = false) : P(o)
  }

  private class Spec(val from: Set<String>, val params: Map<String, P>)

  private fun lim(k: String) = LIMITS.getValue(k)
  private val NUMBERS: Map<String, P> = NUMBER_KEYS.associateWith { P.Num(lim(it), true) }
  private val TITLE = P.Text(1, 80)
  private val WORDS: Map<String, P> = mapOf("lang" to P.One(setOf("en", "da"), true), "unit" to P.One(setOf("kg", "lb"), true))
  private val SEQ = Lim(0.0, 1e9, true)

  private val SPECS: Map<String, Spec> = mapOf(
    "workout.start" to Spec(PLANNERS, mapOf("title" to TITLE, "routineId" to P.Id(true), "sets" to P.Sets()) + WORDS),
    "workout.adopt" to Spec(setOf("screen"), mapOf("title" to TITLE, "routineId" to P.Id(true), "sets" to P.Sets(), "rest" to P.Rest(true),
      "paused" to P.Bool(true), "afterSeq" to P.Num(SEQ)) + WORDS),
    "set.done" to Spec(PEOPLE, mapOf<String, P>("setId" to P.Id()) + NUMBERS),
    "set.adjust" to Spec(PEOPLE, mapOf<String, P>("setId" to P.Id()) + NUMBERS),
    "rest.add" to Spec(PEOPLE, mapOf("sec" to P.Num(lim("restAddSec")))),
    "rest.skip" to Spec(PEOPLE, emptyMap()),
    "workout.pause" to Spec(PEOPLE, emptyMap()),
    "workout.resume" to Spec(PEOPLE, emptyMap()),
    "undo.last" to Spec(PEOPLE, emptyMap()),
    "workout.edit" to Spec(PLANNERS, mapOf("sets" to P.Sets())),
    "workout.finish" to Spec(PEOPLE, mapOf("how" to P.One(setOf("finished", "discarded", "closed"), true), "end" to P.One(setOf("now", "lastSet"), true))),
    "clock.moved" to Spec(setOf("system"), emptyMap()),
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
    val boot: Double? get() = num(o.opt("boot"))
  }

  private fun readParam(p: P, v: Any?): String? = when (p) {
    is P.Id -> if (v is String && v.isNotEmpty() && v.length <= 100) null else "not an id"
    is P.Text -> if (v is String && v.trim().length >= p.min && v.length <= p.max) null else "text of ${p.min}–${p.max} characters"
    is P.Num -> num(v).let { d -> if (d != null && d >= p.lim.min && d <= p.lim.max && (!p.lim.int || isInt(d))) null else "a number ${n(p.lim.min)}–${n(p.lim.max)}" }
    is P.One -> if (v is String && v in p.of) null else "one of ${p.of.joinToString()}"
    is P.Bool -> if (v is Boolean) null else "true or false"
    is P.Sets -> if (v is JSONArray) null else "a list of sets"
    is P.Rest -> readRest(v)
  }

  private fun readRest(v: Any?): String? {
    val o = v as? JSONObject ?: return "not a rest"
    for (k in o.keys()) if (k !in setOf("afterSetId", "totalSec", "endsAtWall", "leftMs")) return "unknown field $k"
    readParam(P.Id(), o.opt("afterSetId"))?.let { return it }
    readParam(P.Num(Lim(0.0, 86_400.0, false)), o.opt("totalSec"))?.let { return it }
    if (num(o.opt("endsAtWall")) == null) return "no end time"
    return if (o.has("leftMs")) readParam(P.Num(Lim(0.0, 86_400_000.0, false)), o.get("leftMs")) else null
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
    if (o.has("boot") && num(o.get("boot")) == null) return null to "boot is not a number"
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
  private val SET_KEYS = setOf("id", "slotId", "exerciseId", "exercise", "type", "plan", "done", "last", "restSec", "out")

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

  /** Check a list of sets handed to the core. Unknown fields are refused, never carried. In a hand-over (`handed`) exercises
   *  may take turns, each set with a rest of its own (journal.ts says why). */
  fun readSets(raw: Any?, handed: Boolean = false): String? {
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
      if (o.has("out") && o.get("out") != true) return "$at: out is true or not there"
      saneNumbers(o.opt("plan"))?.let { return "$at: plan $it" }
      if (o.has("last")) saneNumbers(o.get("last"))?.let { return "$at: last $it" }
      if (o.has("done")) {
        val d = o.get("done")
        saneNumbers(d, setOf("atWall"))?.let { return "$at: done $it" }
        if (num((d as JSONObject).opt("atWall")) == null) return "$at: done has no time"
      }
    }
    val sets = objects(a)
    val seen = HashMap<String, String>()
    for ((i, s) in sets.withIndex()) {
      val prev = sets.getOrNull(i - 1)
      val slot = s.getString("slotId")
      if ((seen[slot] ?: s.getString("exerciseId")) != s.getString("exerciseId")) return "set ${i + 1}: one exercise slot holds two exercises"
      if (!handed && prev != null && prev.getString("slotId") == slot) {
        if (num(prev.get("restSec")) != num(s.get("restSec"))) return "set ${i + 1}: sets of one exercise have different rests"
        continue
      }
      if (seen.put(slot, s.getString("exerciseId")) != null && !handed) return "set ${i + 1}: comes back to an exercise after another one"
    }
    return null
  }

  // ── the decision (journal.ts decide) ──
  sealed class Decision {
    class Accepted(val line: JSONObject, val state: JSONObject) : Decision()
    class Refused(val reason: String, val detail: String? = null) : Decision()
  }

  private fun doneAt(set: JSONObject): Double? = set.optJSONObject("done")?.let { num(it.get("atWall")) }

  /** The set to do next, by the engine's own rule: the first open one after the set ticked last, else the first open one. */
  fun nextSet(sets: List<JSONObject>): JSONObject? {
    val open = { x: JSONObject -> !x.has("done") && !x.has("out") }
    var last = -1
    for ((i, x) in sets.withIndex()) { val at = doneAt(x) ?: continue; if (last < 0 || at >= doneAt(sets[last])!!) last = i }
    return sets.drop(last + 1).firstOrNull(open) ?: sets.firstOrNull(open)
  }
  fun setsOf(state: JSONObject): List<JSONObject> = objects(state.getJSONArray("sets"))

  private fun hasNumber(x: JSONObject) = NUMBER_KEYS.any { num(x.opt(it)) != null }
  private fun ticketFor(workoutId: String, rev: Long) = "$workoutId#$rev"
  private fun refused(reason: String, detail: String? = null) = Decision.Refused(reason, detail)

  private fun phase(rest: JSONObject?) = rest?.getString("phase")
  /** Only a running rest has an alarm: the one to arm for it, and the one to cancel when it goes. */
  private fun JSONObject.armOf(rest: JSONObject?) = apply {
    if (phase(rest) == "running") put("arm", JSONObject().put("ticket", rest!!.getString("ticket")).put("atMono", rest.get("endsAtMono")).put("atWall", rest.get("endsAtWall")))
  }
  private fun JSONObject.cancelOf(rest: JSONObject?) = apply { if (phase(rest) == "running") put("cancel", rest!!.getString("ticket")) }
  private fun JSONObject.also(from: JSONObject, vararg keys: String) = apply { for (k in keys) if (from.has(k)) put(k, from.get(k)) }
  /** The rests kept for a Done taken back, moved as the workout's own is: with the clock, a restart, a pause. */
  private fun keptRests(undo: JSONArray, move: (JSONObject) -> Unit) { for (u in objects(undo)) u.optJSONObject("rest")?.let(move) }
  private fun orNull(o: JSONObject?): Any = o?.let { copy(it) } ?: JSONObject.NULL

  /** `pastSeq`: the last line this workout already has in the core's journal, when the state has moved on (0: none). */
  fun decide(state: JSONObject?, raw: Any?, pastSeq: Long = 0): Decision {
    val (q, error) = readRequest(raw)
    q ?: return refused("invalid", error)
    val p = q.params
    val workoutId = q.workoutId
    val atMono = q.atMono
    val atWall = q.atWall
    val clock = JSONObject().put("offset", n(atWall - atMono)).also { c -> q.boot?.let { c.put("boot", n(it)) } }

    if (q.command == "workout.start") {
      if (state != null && state.getString("status") == "running") return refused("already_running")
      if ((state != null && state.getString("workoutId") == workoutId) || pastSeq > 0) return refused("finished")
      if (q.forRev != 0.0) return refused("stale")
      readSets(p.get("sets"))?.let { return refused("bad_value", it) }
      val sets = p.getJSONArray("sets")
      if (objects(sets).any { it.has("done") }) return refused("bad_value", "a new workout has no sets done")
      val next = JSONObject().put("kind", "aven.workout-core").put("format", JOURNAL_FORMAT).put("workoutId", workoutId)
        .put("title", p.getString("title"))
      if (p.has("routineId")) next.put("routineId", p.getString("routineId"))
      next.put("rev", 1).put("seq", 1).put("status", "running").put("sets", copy(sets)).put("rest", JSONObject.NULL).put("undo", JSONArray())
        .put("clock", clock).also(p, "lang", "unit")
      val effect = JSONObject().put("sets", copy(sets)).put("title", next.getString("title"))
      effect.also(next, "routineId")
      return accept(next, q, effect)
    }

    // The open workout as history has it now; a rest that is still the same one is left alone (journal.ts says why).
    if (q.command == "workout.adopt") {
      val held = state?.takeIf { it.getString("status") == "running" }
      if (held != null && held.getString("workoutId") != workoutId) return refused("already_running")
      if (q.forRev != (held?.getLong("rev") ?: 0L).toDouble()) return refused("stale")
      // its times are still the old clock's: the next Done here would be put after them, up to that far off
      if (held != null && held.optLong("clockSetAt") > num(p.get("afterSeq"))!!) return refused("stale", "the clock was set")
      readSets(p.get("sets"), true)?.let { return refused("bad_value", it) }
      val seq = maxOf(if (state != null && state.getString("workoutId") == workoutId) state.getLong("seq") else 0L, pastSeq, num(p.get("afterSeq"))!!.toLong()) + 1
      val paused = p.opt("paused") == true
      val given = p.optJSONObject("rest")
      val running = held?.optJSONObject("rest")?.takeIf { !paused && phase(it) != "paused" }
      val kept = given != null && running != null && running.getString("afterSetId") == given.getString("afterSetId") && num(running.get("totalSec")) == num(given.get("totalSec")) &&
        Math.abs(num(running.get("endsAtWall"))!! - num(given.get("endsAtWall"))!!) < SAME_REST_MS
      val rest = if (kept) running else given?.let {
        val total = num(given.get("totalSec"))!!
        val before = held?.optJSONObject("rest")
        val heard = before != null && before.getString("afterSetId") == given.getString("afterSetId") && phase(before) != "running"
          && !(phase(before) == "paused" && num(before.get("leftMs"))!! > 0)
        // brought back by a Done taken back in Aven: over meanwhile is over, without a sound (journal.ts says why)
        val back = before?.getString("afterSetId") != given.getString("afterSetId") && held != null && setsOf(held).any { x -> x.getString("id") == given.getString("afterSetId") && x.has("done") }
        val left = minOf(total * 1000, if (paused) num(given.opt("leftMs")) ?: 0.0 else num(given.get("endsAtWall"))!! - atWall)
        JSONObject().put("afterSetId", given.getString("afterSetId")).put("totalSec", n(total)).put("endsAtMono", n(atMono + left))
          .put("endsAtWall", n(atWall + left)).put("ticket", ticketFor(workoutId, seq))
          .also { o -> if (paused) o.put("phase", "paused").put("leftMs", n(left)) else o.put("phase", if (left > 0 || (!heard && !back && -left <= JUST_OVER_MS)) "running" else "settled") }
      }
      val next = JSONObject().put("kind", "aven.workout-core").put("format", JOURNAL_FORMAT).put("workoutId", workoutId).put("title", p.getString("title"))
        .also(p, "routineId").put("rev", seq).put("seq", seq).put("status", "running").put("sets", copy(p.getJSONArray("sets")))
        .put("rest", orNull(rest)).put("undo", JSONArray()).put("clock", clock).also(p, "lang", "unit")
      if (paused) next.put("paused", true)
      val effect = JSONObject().put("rest", orNull(rest))
      return accept(next, q, if (kept) effect else effect.armOf(rest).cancelOf(held?.optJSONObject("rest")))
    }

    state ?: return refused("no_workout")
    if (state.getString("workoutId") != workoutId) return refused("other_workout")
    if (state.getString("status") == "finished") return refused("finished")
    val rest = state.optJSONObject("rest")
    val seq = state.getLong("seq")
    val stateRev = state.getLong("rev")

    // The clock was set, or the phone restarted: no revision either, for it can happen under any button.
    if (q.command == "clock.moved") {
      val next = copy(state).put("seq", seq + 1).put("clock", clock)
      val was = state.optJSONObject("clock")
      if (was != null && num(was.opt("boot")) == num(clock.opt("boot"))) {
        val shift = num(clock.get("offset"))!! - num(was.get("offset"))!!
        if (shift == 0.0) return refused("no_change")
        fun move(sets: JSONArray) { for (x in objects(sets)) x.optJSONObject("done")?.let { it.put("atWall", n(num(it.get("atWall"))!! + shift)) } }
        next.put("clockSetAt", seq + 1)
        move(next.getJSONArray("sets"))
        for (u in objects(next.getJSONArray("undo"))) if (u.getString("command") == "workout.edit") move(u.getJSONArray("was"))
        keptRests(next.getJSONArray("undo")) { it.put("endsAtWall", n(num(it.get("endsAtWall"))!! + shift)) }
        val moved = next.optJSONObject("rest")
        moved?.put("endsAtWall", n(num(moved.get("endsAtWall"))!! + shift))
        val effect = JSONObject().put("shiftMs", n(shift)).put("sets", copy(next.getJSONArray("sets"))).also(next, "paused")
        if (moved != null) effect.put("rest", copy(moved))
        return accept(next, q, effect.armOf(moved))
      }
      keptRests(next.getJSONArray("undo")) { if (phase(it) != "paused") {
        val left = minOf(num(it.get("totalSec"))!! * 1000, num(it.get("endsAtWall"))!! - atWall)
        it.put("endsAtMono", n(atMono + left)).put("endsAtWall", n(atWall + left))
      } }
      // Restarted: the rest is timed once more from the ordinary clock, never longer than it was; one long over stays quiet.
      val again = next.optJSONObject("rest")
      if (again != null && phase(again) != "paused") {
        val left = minOf(num(again.get("totalSec"))!! * 1000, num(again.get("endsAtWall"))!! - atWall)
        again.put("endsAtMono", n(atMono + left)).put("endsAtWall", n(atWall + left))
        if (-left > LATE_ALERT_MS) again.put("phase", "settled")
      }
      val effect = JSONObject()
      if (again != null) effect.put("rest", copy(again))
      effect.armOf(again)
      if (phase(again) != "running") effect.cancelOf(rest)
      return accept(next, q, effect)
    }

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
    val undo = objects(base.getJSONArray("undo"))
    val paused = state.opt("paused") == true
    fun undone(entry: JSONObject) = arrayOf((undo.map { copy(it) } + entry.put("seq", baseSeq).put("command", q.command)).takeLast(UNDO_KEPT))
    fun replace(id: String, change: (JSONObject) -> Unit) = arrayOf(sets.map { x -> copy(x).also { if (it.getString("id") == id) change(it) } })
    // a rest belongs to the set that started it: with that set gone or not done any more, it ends
    fun restAfter(effect: JSONObject): JSONObject {
      if (rest == null || setsOf(base).any { it.getString("id") == rest.getString("afterSetId") && it.has("done") }) return effect
      base.put("rest", JSONObject.NULL)
      return effect.put("rest", JSONObject.NULL).cancelOf(rest)
    }

    fun still(r: JSONObject) { r.put("leftMs", n(if (phase(r) == "running") maxOf(0.0, num(r.get("endsAtMono"))!! - atMono) else 0.0)).put("phase", "paused") }
    fun goOn(r: JSONObject) {
      val left = num(r.opt("leftMs")) ?: 0.0
      r.put("endsAtMono", n(atMono + left)).put("endsAtWall", n(atWall + left)).put("phase", if (left > 0) "running" else "settled").remove("leftMs")
    }

    when (q.command) {
      "set.done" -> {
        val id = p.getString("setId")
        val set = sets.firstOrNull { it.getString("id") == id } ?: return refused("not_next", "no such set")
        if (set.has("done")) return refused("no_change", "done already")
        // a button drawn for one set logs that one only; the screen, where every set is in view, ticks any
        if ((q.source == "lock" || q.source == "watch") && nextSet(sets)?.getString("id") != id) return refused("not_next")
        val numbers = numbersOf(p).takeIf { hasNumber(it) } ?: copy(set.getJSONObject("plan"))
        if (!hasNumber(numbers)) return refused("nothing_to_log", "change the set first")
        // times of done sets only go up: which set is next is read from them
        val done = numbers.put("atWall", n(sets.fold(atWall) { at, x -> maxOf(at, (doneAt(x) ?: return@fold at) + 1) }))
        base.put("sets", replace(id) { it.put("done", copy(done)).remove("out") })
        val restSec = num(set.get("restSec"))!!
        val newRest = if (nextSet(setsOf(base)) != null && restSec > 0) JSONObject().put("afterSetId", id).put("totalSec", n(restSec))
          .put("endsAtMono", n(atMono + restSec * 1000)).put("endsAtWall", n(atWall + restSec * 1000))
          .put("ticket", ticketFor(workoutId, rev)).put("phase", "running") else null
        base.put("rest", orNull(newRest)).remove("paused")
        val entry = JSONObject().put("setId", id).also(set, "out")
        if (paused) keptRests(base.getJSONArray("undo"), ::goOn)
        // the rest this Done ends counts on in here: taking it back finds it where it would have been
        rest?.let { entry.put("rest", copy(it).also { r -> if (paused) goOn(r) }) }
        base.put("undo", undone(entry))
        val effect = JSONObject().put("setId", id).put("exerciseId", set.getString("exerciseId")).put("logged", copy(done)).put("rest", orNull(newRest))
        if (paused) effect.put("resumed", true)
        return accept(base, q, effect.armOf(newRest).cancelOf(rest))
      }
      "set.adjust" -> {
        val set = nextSet(sets)
        if (set == null || set.getString("id") != p.getString("setId")) return refused("not_next")
        val change = numbersOf(p)
        if (!hasNumber(change)) return refused("bad_value", "nothing to change")
        val was = set.getJSONObject("plan")
        val plan = copy(was)
        for (k in change.keys()) plan.put(k, change.get(k))
        base.put("sets", replace(set.getString("id")) { it.put("plan", copy(plan)) })
        base.put("undo", undone(JSONObject().put("setId", set.getString("id")).put("was", copy(was))))
        return accept(base, q, JSONObject().put("setId", set.getString("id")).put("plan", copy(plan)))
      }
      "rest.add" -> {
        val sec = num(p.get("sec"))!!
        rest ?: return refused("no_rest")
        if (sec == 0.0) return refused("no_change")
        val total = maxOf(0.0, num(rest.get("totalSec"))!! + sec)
        val moved = copy(rest).put("totalSec", n(total))
        if (phase(rest) == "paused") {
          moved.put("leftMs", n(maxOf(0.0, num(rest.get("leftMs"))!! + sec * 1000)))
          base.put("rest", moved)
          return accept(base, q, JSONObject().put("rest", copy(moved)))
        }
        if (phase(rest) != "running" && sec < 0) return refused("no_rest", "already over")
        // longer: from its end, or from now once it is over; shorter: never before now (then its alarm goes off at once)
        val was = num(rest.get("endsAtMono"))!!
        val ends = maxOf(atMono, (if (sec > 0) maxOf(was, atMono) else was) + sec * 1000)
        moved.put("endsAtMono", n(ends)).put("endsAtWall", n(num(rest.get("endsAtWall"))!! + (ends - was)))
          .put("ticket", ticketFor(workoutId, rev)).put("phase", "running")
        base.put("rest", moved)
        return accept(base, q, JSONObject().put("rest", copy(moved)).armOf(moved).cancelOf(rest))
      }
      "rest.skip" -> {
        rest ?: return refused("no_rest")
        base.put("rest", JSONObject.NULL)
        return accept(base, q, JSONObject().put("rest", JSONObject.NULL).cancelOf(rest))
      }
      "workout.pause" -> {
        if (paused) return refused("no_change")
        base.put("paused", true)
        val held = rest?.let { copy(it).also(::still) }
        base.put("rest", orNull(held))
        keptRests(base.getJSONArray("undo"), ::still)
        return accept(base, q, JSONObject().put("rest", orNull(held)).cancelOf(rest))
      }
      "workout.resume" -> {
        if (!paused) return refused("no_change")
        base.remove("paused")
        val on = rest?.let { copy(it).also(::goOn).put("ticket", ticketFor(workoutId, rev)) }
        base.put("rest", orNull(on))
        keptRests(base.getJSONArray("undo"), ::goOn)
        return accept(base, q, JSONObject().put("rest", orNull(on)).armOf(on))
      }
      "undo.last" -> {
        val last = undo.lastOrNull() ?: return refused("nothing_to_undo")
        base.put("undo", arrayOf(undo.dropLast(1).map { copy(it) }))
        val effect = JSONObject().put("undoes", last.get("seq")).put("undid", last.getString("command"))
        when (last.getString("command")) {
          "set.done" -> {
            val setId = last.getString("setId")
            base.put("sets", replace(setId) { it.remove("done"); it.also(last, "out") })
            // the rest that Done had ended counts on where it would have been by now. Over meanwhile: over, and no buzz for it
            val was = last.optJSONObject("rest")
            val own = rest == null || rest.getString("afterSetId") == setId
            if (was != null && own && setsOf(base).any { it.getString("id") == was.getString("afterSetId") && it.has("done") }) {
              val back = copy(was).put("ticket", ticketFor(workoutId, rev))
              if (phase(was) == "owed" || (phase(was) == "running" && num(was.get("endsAtMono"))!! <= atMono)) back.put("phase", "settled")
              base.put("rest", back)
              return accept(base, q, effect.put("setId", setId).put("rest", copy(back)).armOf(back).cancelOf(rest))
            }
            return accept(base, q, restAfter(effect.put("setId", setId)))
          }
          "set.adjust" -> {
            val setId = last.getString("setId")
            val was = last.getJSONObject("was")
            base.put("sets", replace(setId) { it.put("plan", copy(was)) })
            return accept(base, q, effect.put("setId", setId).put("plan", copy(was)))
          }
          else -> {
            val was = last.getJSONArray("was")
            base.put("sets", copy(was))
            return accept(base, q, restAfter(effect.put("sets", copy(was))))
          }
        }
      }
      "workout.edit" -> {
        readSets(p.get("sets"))?.let { return refused("bad_value", it) }
        val list = p.getJSONArray("sets")
        base.put("sets", copy(list))
        base.put("undo", undone(JSONObject().put("was", copy(state.getJSONArray("sets")))))
        return accept(base, q, restAfter(JSONObject().put("sets", copy(list))))
      }
      "workout.finish" -> {
        base.put("status", "finished").put("rest", JSONObject.NULL).put("undo", JSONArray()).remove("paused")
        return accept(base, q, JSONObject().put("rest", JSONObject.NULL).put("ended", p.optString("how", "finished")).put("end", p.optString("end", "now"))
          .cancelOf(rest))
      }
    }
    return refused("invalid", "no rule for ${q.command}")
  }

  /** The numbers a request carries. */
  private fun numbersOf(p: JSONObject) = JSONObject().also { o -> for (k in NUMBER_KEYS) if (p.has(k)) o.put(k, n(num(p.get(k))!!)) }

  private fun accept(state: JSONObject, q: Request, effect: JSONObject): Decision {
    val line = JSONObject().put("kind", "aven.journal-line").put("format", JOURNAL_FORMAT).put("workoutId", state.getString("workoutId"))
      .put("seq", state.getLong("seq")).put("rev", state.getLong("rev")).put("requestId", q.requestId).put("source", q.source)
      .put("command", q.command).put("atWall", n(q.atWall)).put("atMono", n(q.atMono)).put("effect", effect)
    return Decision.Accepted(line, state.put("format", JOURNAL_FORMAT))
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
    if (rest == null || rest.getString("phase") == "settled" || rest.getString("phase") == "paused") return Repair.Nothing
    val ends = num(rest.get("endsAtMono"))!!
    val ticket = rest.getString("ticket")
    if (rest.getString("phase") == "running") return if (nowMono < ends) Repair.Arm(ticket, ends, num(rest.get("endsAtWall"))!!) else Repair.Alarm(ticket)
    val over = nowMono - ends
    return if (over <= LATE_ALERT_MS) Repair.Alert(ticket) else Repair.Quiet(ticket, over)
  }
}
