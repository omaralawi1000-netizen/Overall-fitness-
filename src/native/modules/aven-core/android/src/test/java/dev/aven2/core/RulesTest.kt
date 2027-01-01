package dev.aven2.core

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/**
 * The Kotlin core against the TypeScript reference: the hand-written cases of src/contracts/examples/journal-cases.json
 * (the same checks as tests/contracts/journal.test.ts) and the reference's own traces (tests/contracts/core-traces.test.ts).
 */
class RulesTest {
  /** The core in memory, as `ReferenceCore`: decide, keep the line and state, answer a repeated id with the first answer. */
  private class Core {
    var state: JSONObject? = null
    val lines = ArrayList<JSONObject>()
    var lastDetail: String? = null
    private val answers = HashMap<String, JSONObject>()
    fun handle(request: Any?): JSONObject {
      val id = (request as? JSONObject)?.opt("requestId") as? String
      if (id != null) answers[id]?.let { return it }
      val workoutId = (request as? JSONObject)?.opt("workoutId")
      val d = Rules.decide(state, request, lines.filter { it.getString("workoutId") == workoutId }.maxOfOrNull { it.getLong("seq") } ?: 0L)
      val a = Rules.answer(d, state)
      // the detail is for people, not part of the contract; kept aside for failure messages
      lastDetail = a.remove("detail") as? String
      if (d is Rules.Decision.Accepted) { state = d.state; lines.add(d.line) }
      if (!id.isNullOrEmpty()) answers[id] = a
      return a
    }
  }

  private val contracts = File(System.getProperty("aven.contracts") ?: "../../../../contracts/examples")

  /** JSON values as plain trees, numbers as doubles: {"a":1} and {"a":1.0} are the same value, key order never counts. */
  private fun tree(v: Any?): Any? = when (v) {
    null, JSONObject.NULL -> null
    is JSONObject -> v.keys().asSequence().associateWith { tree(v.get(it)) }
    is JSONArray -> (0 until v.length()).map { tree(v.get(it)) }
    is Number -> v.toDouble()
    else -> v
  }

  /** `expected` holds only the fields it checks (vitest's toMatchObject). */
  private fun matches(expected: Any?, actual: Any?): Boolean = when (expected) {
    is Map<*, *> -> actual is Map<*, *> && expected.all { (k, v) -> actual.containsKey(k) && matches(v, actual[k]) }
    else -> expected == actual
  }

  private fun merged(defaults: JSONObject, r: JSONObject) = Rules.copy(defaults).also { o -> r.keys().forEach { o.put(it, r.get(it)) } }

  @Test fun everyJournalCase() {
    val file = JSONObject(File(contracts, "journal-cases.json").readText())
    val defaults = file.getJSONObject("defaults")
    val cases = file.getJSONArray("cases")
    assertTrue(cases.length() > 10)
    for (c in 0 until cases.length()) {
      val case = cases.getJSONObject(c)
      val core = Core()
      assertEquals(case.getString("name"), "accepted", core.handle(merged(defaults, file.getJSONObject("start"))).getString("status"))
      val steps = case.getJSONArray("steps")
      for (i in 0 until steps.length()) {
        val step = steps.getJSONObject(i)
        val req = step.getJSONObject("request")
        val at = "${case.getString("name")}, step ${i + 1} (${req.opt("requestId")})"
        val before = core.lines.size
        val a = core.handle(merged(defaults, req))
        val x = step.getJSONObject("expect")
        val s = core.state!!
        assertEquals("$at ${core.lastDetail}", x.getString("status"), a.getString("status"))
        if (x.has("reason")) assertEquals(at, x.getString("reason"), a.optString("reason"))
        if (x.has("rev")) assertEquals(at, x.getLong("rev"), s.getLong("rev"))
        if (x.has("seq")) assertEquals(at, x.getLong("seq"), a.getLong("seq"))
        if (x.has("next")) {
          val next = Rules.nextSet(Rules.setsOf(s))?.getString("id")
          assertEquals(at, x.opt("next").takeUnless { it == JSONObject.NULL }, next)
        }
        if (x.has("rest")) {
          if (x.isNull("rest")) assertTrue(at, s.isNull("rest"))
          else assertTrue(at, matches(tree(x.get("rest")), tree(s.get("rest"))))
        }
        if (x.has("paused")) assertEquals(at, x.getBoolean("paused"), s.has("paused"))
        if (x.has("finished")) assertEquals(at, x.getBoolean("finished"), s.getString("status") == "finished")
        val line = if (core.lines.size > before) core.lines.last() else null
        val effect = line?.getJSONObject("effect")
        if (x.has("logged")) assertTrue(at, matches(tree(x.get("logged")), tree(effect?.opt("logged"))))
        if (x.has("shift")) assertEquals(at, tree(x.get("shift")), tree(effect?.opt("shiftMs")))
        if (x.has("arm")) assertEquals(at, x.opt("arm").takeUnless { it == JSONObject.NULL }, effect?.optJSONObject("arm")?.getString("ticket"))
        if (x.has("cancel")) assertEquals(at, x.opt("cancel").takeUnless { it == JSONObject.NULL }, effect?.opt("cancel") as? String)
      }
    }
  }

  @Test fun theReferenceTraces() {
    val file = JSONObject(javaClass.classLoader!!.getResource("journal-traces.json")!!.readText())
    val traces = file.getJSONArray("traces")
    var steps = 0
    for (t in 0 until traces.length()) {
      val trace = traces.getJSONObject(t)
      val core = Core()
      val list = trace.getJSONArray("steps")
      for (i in 0 until list.length()) {
        val step = list.getJSONObject(i)
        val at = "trace ${t + 1}, step ${i + 1}: ${step.getJSONObject("request")}"
        val before = core.lines.size
        val a = core.handle(step.getJSONObject("request"))
        assertEquals("$at ${core.lastDetail}", tree(step.get("answer")), tree(a))
        val line = if (core.lines.size > before) core.lines.last() else null
        assertEquals(at, tree(step.get("line")), tree(line))
        steps++
      }
      assertEquals("trace ${t + 1}: final state", tree(trace.get("state")), tree(core.state))
    }
    assertTrue(steps > 1000)
  }

  @Test fun repairMatchesTheReference() {
    val state = JSONObject().put("status", "running").put("rest", JSONObject().put("ticket", "w1#2").put("endsAtMono", 100_000).put("endsAtWall", 1).put("phase", "running"))
    assertTrue((Rules.repair(state, 99_999.0) as Rules.Repair.Arm).atMono == 100_000.0)
    assertEquals("w1#2", (Rules.repair(state, 100_000.0) as Rules.Repair.Alarm).ticket)
    state.getJSONObject("rest").put("phase", "owed")
    assertTrue(Rules.repair(state, 100_000.0 + Rules.LATE_ALERT_MS) is Rules.Repair.Alert)
    assertEquals(Rules.LATE_ALERT_MS + 1, (Rules.repair(state, 100_001.0 + Rules.LATE_ALERT_MS) as Rules.Repair.Quiet).overForMs, 0.0)
    state.getJSONObject("rest").put("phase", "settled")
    assertTrue(Rules.repair(state, 0.0) is Rules.Repair.Nothing)
    state.getJSONObject("rest").put("phase", "running")
    state.put("status", "finished")
    assertTrue(Rules.repair(state, 0.0) is Rules.Repair.Nothing)
    assertTrue(Rules.repair(null, 0.0) is Rules.Repair.Nothing)
  }

  @Test fun unknownSetFieldsAreRefusedNotCarried() {
    val core = Core()
    val set = JSONObject().put("id", "a").put("slotId", "x").put("exerciseId", "e").put("exercise", "E").put("type", "working")
      .put("plan", JSONObject().put("reps", 5)).put("restSec", 0).put("note", "hi")
    val a = core.handle(JSONObject().put("requestId", "s").put("command", "workout.start").put("source", "screen").put("atWall", 1).put("atMono", 1)
      .put("workoutId", "w").put("forRev", 0).put("params", JSONObject().put("title", "T").put("sets", JSONArray().put(set))))
    assertEquals("bad_value", a.getString("reason"))
  }
}
