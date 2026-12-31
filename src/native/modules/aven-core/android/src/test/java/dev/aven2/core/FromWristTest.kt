package dev.aven2.core

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * What the phone does with the watch's notes, against the copy the random days are played with (tests/contracts/wrist.ts): every
 * note of wrist-traces.json must give the same request, the same line and the same workout here.
 */
class FromWristTest {
  private fun tree(v: Any?): Any? = when (v) {
    null, JSONObject.NULL -> null
    is JSONObject -> v.keys().asSequence().associateWith { tree(v.get(it)) }
    is JSONArray -> (0 until v.length()).map { tree(v.get(it)) }
    is Number -> v.toDouble()
    else -> v
  }

  @Test fun everyNoteOfTheRandomDays() {
    val all = JSONArray(javaClass.getResource("/wrist-traces.json")!!.readText())
    assertTrue(all.length() > 100)
    for (i in 0 until all.length()) {
      val t = all.getJSONObject(i); val state = t.optJSONObject("state"); val note = t.getJSONObject("note")
      val at = "note ${i + 1}: $note"; val before = state.toString()
      val now = t.getDouble("now"); val offset = t.getDouble("offset")
      assertEquals(at, tree(t.opt("request")), tree(FromWrist.request(state, note, now, offset)))
      assertEquals(at, t.getBoolean("fits"), FromWrist.fits(state, note))
      val late = FromWrist.late(state, note, t.getLong("lastSeq"), if (t.isNull("doneSeq")) null else t.getLong("doneSeq"), now, offset)
      assertEquals(at, tree(t.optJSONObject("late")?.opt("line")), tree(late?.line))
      assertEquals(at, tree(t.optJSONObject("late")?.opt("state")), tree(late?.state))
      assertEquals("the workout it was given is left as it was", before, state.toString())
    }
  }
}
