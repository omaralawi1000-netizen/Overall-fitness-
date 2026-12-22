package dev.aven2.core

import dev.aven2.core.RestRules.Act
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** What the phone does with the rest it was told about, in every case written down in docs/workout.md. */
class RestRulesTest {
  private val start = 1_800_000_000_000L
  private val end = start + 120_000
  private fun asked(endsAt: Long = end, id: String = "s1/set1/$start", next: String = "Bench press · Set 2 · 80 kg × 8") =
    RestRules.read(JSONObject().put("id", id).put("endsAt", endsAt).put("title", "Rest").put("over", "Rest over").put("next", next))!!
  private fun waiting(endsAt: Long = end) = RestRules.follow(null, asked(endsAt), start).rest!!

  @Test fun `a new rest is waited for, and rings once at its end`() {
    val told = RestRules.follow(null, asked(), start)
    assertEquals(Act.WAIT, told.act)
    val rung = RestRules.due(told.rest, end, RestRules.OVER_MS)
    assertEquals(Act.RING, rung.act)
    // the alarm and the service's own timer both arrive: the second finds it over
    assertEquals(Act.NOTHING, RestRules.due(rung.rest, end + 40, RestRules.OVER_MS).act)
  }

  @Test fun `told the same rest again, before and after it rang, nothing rings twice`() {
    val rest = waiting()
    assertEquals(Act.WAIT, RestRules.follow(rest, asked(), start + 1_000).act)
    val over = RestRules.due(rest, end, RestRules.OVER_MS).rest
    val again = RestRules.follow(over, asked(), end + 5_000)
    assertEquals(Act.NOTHING, again.act)
    assertFalse(RestRules.running(again.rest))
  }

  @Test fun `new words for the same rest are kept`() {
    val step = RestRules.follow(waiting(), asked(next = "Squat · Set 1 · 100 kg × 5"), start + 1_000)
    assertEquals("Squat · Set 1 · 100 kg × 5", step.rest!!.getString("next"))
    assertTrue(RestRules.running(step.rest))
  }

  @Test fun `longer and shorter rests get their own alarm, so the old one is not theirs`() {
    for (moved in listOf(end + 15_000, end - 15_000)) {
      val step = RestRules.follow(waiting(), asked(moved), start + 1_000)
      assertEquals(Act.WAIT, step.act)
      assertEquals(moved, step.rest!!.getLong("endsAt"))
      assertNotEquals(RestRules.ticket(waiting()), RestRules.ticket(step.rest))
    }
  }

  @Test fun `made longer after it rang, it rings again at the new end`() {
    val over = RestRules.due(waiting(), end, RestRules.OVER_MS).rest
    val step = RestRules.follow(over, asked(end + 30_000), end + 2_000)
    assertEquals(Act.WAIT, step.act)
    assertEquals(Act.RING, RestRules.due(step.rest, end + 30_000, RestRules.OVER_MS).act)
  }

  @Test fun `skipped, paused or finished, nothing is left to ring`() {
    val step = RestRules.follow(waiting(), null, start + 1_000)
    assertNull(step.rest)
    assertEquals(Act.NOTHING, step.act)
    assertEquals(Act.NOTHING, RestRules.due(step.rest, end, RestRules.OVER_MS).act)
  }

  @Test fun `the next set started early, its rest replaces the one running`() {
    val step = RestRules.follow(waiting(), asked(end + 60_000, "s1/set2/${start + 60_000}"), start + 60_000)
    assertEquals(Act.WAIT, step.act)
    assertEquals(end + 60_000, step.rest!!.getLong("endsAt"))
  }

  @Test fun `minus 15 past the end ends the rest there, and one that is over already stays over`() {
    val step = RestRules.follow(waiting(), asked(start + 5_000), start + 5_100)
    assertEquals(Act.RING, step.act)
    assertEquals(Act.QUIET, RestRules.follow(step.rest, asked(start + 5_200), start + 5_250).act)
  }

  @Test fun `a rest with next to nothing left still rings if its end passes on the way`() {
    assertEquals(Act.RING, RestRules.follow(null, asked(start + 500), start + 600).act)
  }

  @Test fun `a rest first told of when it is long over stays quiet`() {
    val step = RestRules.follow(null, asked(), end + 3_600_000)
    assertEquals(Act.QUIET, step.act)
    assertFalse(RestRules.running(step.rest))
  }

  @Test fun `an alarm that comes too early waits for the real end`() {
    assertEquals(Act.WAIT, RestRules.due(waiting(), end - 5_000, RestRules.OVER_MS).act)
    assertEquals(Act.RING, RestRules.due(waiting(), end - 20, RestRules.OVER_MS).act)
  }

  @Test fun `its own alarm up to three minutes late still rings, later it stays quiet`() {
    assertEquals(Act.RING, RestRules.due(waiting(), end + 150_000, RestRules.OVER_MS).act)
    assertEquals(Act.QUIET, RestRules.due(waiting(), end + 200_000, RestRules.OVER_MS).act)
  }

  @Test fun `after a restart it waits on, rings if just missed, and stays quiet if long over`() {
    assertEquals(Act.WAIT, RestRules.due(waiting(), end - 30_000, RestRules.LATE_MS).act)
    assertEquals(Act.RING, RestRules.due(waiting(), end + 10_000, RestRules.LATE_MS).act)
    assertEquals(Act.QUIET, RestRules.due(waiting(), end + 60_000, RestRules.LATE_MS).act)
  }

  @Test fun `only its own alarms, and only what is a rest`() {
    assertTrue(RestRules.owns(RestRules.ticket(asked())))
    assertFalse(RestRules.owns("w1|3|rest"))
    assertNull(RestRules.read(JSONObject().put("id", "").put("endsAt", end)))
    assertNull(RestRules.read(JSONObject().put("id", "a").put("endsAt", "soon")))
    assertEquals("", RestRules.read(JSONObject().put("id", "a").put("endsAt", end))!!.getString("next"))
  }
}
