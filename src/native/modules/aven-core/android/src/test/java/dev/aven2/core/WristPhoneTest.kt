package dev.aven2.core

import android.app.AlarmManager
import android.app.Application
import android.content.Intent
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowAlarmManager
import org.robolectric.shadows.ShadowSystemClock
import java.time.Duration

/** The phone's side of the watch: its letters, and what it does with the watch's. The watch's own side is tested in src/watch. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class WristPhoneTest {
  private val app get() = RuntimeEnvironment.getApplication()
  private val provider by lazy { Robolectric.setupContentProvider(CoreProvider::class.java) }
  private val letters = ArrayList<JSONObject>()
  private val opened = ArrayList<Boolean>()
  private var asked = 0

  @Before fun start() {
    val f = Core::class.java.getDeclaredField("store").apply { isAccessible = true }
    (f.get(null) as? Store)?.close(); f.set(null, null)
    Wrist::class.java.getDeclaredField("told").apply { isAccessible = true }.set(null, null)
    Core.wallNow = { 1_766_400_000_000L + SystemClock.elapsedRealtime() }
    Settings.Global.putInt(app.contentResolver, Settings.Global.BOOT_COUNT, 7)
    ShadowAlarmManager.setCanScheduleExactAlarms(true)
    Wrist.carry = { _, letter, opens -> letters += JSONObject(letter.toString()); opened += opens }
  }
  @After fun end() { Wrist.carry = null }

  private fun set(id: String) = JSONObject().put("id", id).put("slotId", "x0").put("exerciseId", "bench-press").put("exercise", "Bench press").put("type", "working").put("restSec", 120).put("plan", JSONObject().put("kg", 80).put("reps", 8))
  private fun settle() = shadowOf(Looper.getMainLooper()).idle()
  private fun pass(ms: Long) = ShadowSystemClock.advanceBy(Duration.ofMillis(ms))
  private fun tell(command: String, params: JSONObject = JSONObject()): JSONObject {
    val r = provider.call("tell", JSONObject().put("requestId", "a${++asked}").put("command", command).put("source", "screen").put("workoutId", "w1").put("forRev", Core.store(app).state()?.getLong("rev") ?: 0).put("params", params).toString(), null)
    settle(); return JSONObject(r!!.getString("json")!!)
  }
  private fun adopt() = tell("workout.adopt", JSONObject().put("title", "Push").put("afterSeq", 0).put("sets", JSONArray().put(set("s1")).put(set("s2")).put(set("s3"))).put("lang", "en").put("unit", "kg"))
  private fun state() = Core.store(app).state()!!
  private fun done() = Rules.setsOf(state()).filter { it.has("done") }.map { it.getString("id") }
  private fun note(id: String, command: String, at: Long = Core.wall(), restOf: String? = null, undoes: String? = null, params: JSONObject = JSONObject()) = JSONObject().put("id", id).put("at", at).put("workoutId", "w1")
    .put("command", command).put("params", params).also { if (restOf != null) it.put("restOf", restOf); if (undoes != null) it.put("undoes", undoes) }
  private fun setDone(id: String, set: String, at: Long = Core.wall()) = note(id, "set.done", at, params = JSONObject().put("setId", set))
  private fun watch(vararg notes: JSONObject, hears: Long? = null) { Wrist.read(app, JSONObject().put("notes", JSONArray(notes.toList())).put("hears", hears?.let { JSONObject().put("ends", it).put("at", Core.wall()) } ?: JSONObject.NULL)); settle() }
  private fun read() = letters.last().getJSONArray("read").let { a -> (0 until a.length()).map { a.getString(it) } }
  private fun ends() = Rules.num(state().getJSONObject("rest").get("endsAtWall"))!!.toLong()
  private fun log() = Core.store(app).logSince(0).toString()

  @Test fun `a workout begun on the phone goes to the watch once, and opens Aven there only then`() {
    adopt()
    assertEquals(listOf(true), opened); assertEquals("s1", letters.last().getJSONObject("state").getJSONArray("sets").getJSONObject(0).getString("id"))
    Wrist.tell(app); Wrist.tell(app); assertEquals("nothing new, no letter", 1, letters.size)
    tell("set.done", JSONObject().put("setId", "s1"))
    assertEquals(2, letters.size); assertFalse(opened.last())
    tell("workout.pause"); assertTrue(letters.last().getJSONObject("state").getBoolean("paused"))
    tell("workout.finish"); assertEquals("finished", letters.last().getJSONObject("state").getString("status"))
    assertNull("a workout that is over is small", letters.last().getJSONObject("state").opt("sets"))
  }

  @Test fun `Done on the watch counts once, with its own time, and the phone says it has read it`() {
    adopt(); pass(60_000)
    val at = Core.wall() - 5_000
    watch(setDone("n1", "s1", at)); watch(setDone("n1", "s1", at))
    assertEquals(listOf("s1"), done()); assertEquals(at + 120_000, ends()); assertEquals(listOf("n1"), read())
    val n = letters.size; watch(setDone("n1", "s1", at)); assertEquals("no letters back and forth for nothing", n, letters.size)
  }

  @Test fun `three sets done while the phone lay in the locker, read together`() {
    adopt(); val t = Core.wall(); pass(400_000)
    watch(setDone("n1", "s1", t + 30_000), note("n2", "rest.skip", t + 100_000, restOf = "s1"), setDone("n3", "s2", t + 140_000), note("n4", "set.adjust", t + 200_000, params = JSONObject().put("setId", "s3").put("kg", 82.5)), setDone("n5", "s3", t + 300_000))
    assertEquals(listOf("s1", "s2", "s3"), done()); assertEquals(listOf("n1", "n2", "n3", "n4", "n5"), read())
    val sets = Rules.setsOf(state())
    assertEquals(82.5, Rules.num(sets[2].getJSONObject("done").get("kg"))!!, 0.0)
    assertEquals(t + 140_000.0, Rules.num(sets[1].getJSONObject("done").get("atWall"))!!, 0.0)
  }

  @Test fun `a note the workout has moved past does nothing, and is still marked read`() {
    adopt(); pass(20_000); tell("set.done", JSONObject().put("setId", "s1")); pass(130_000); tell("set.done", JSONObject().put("setId", "s2"))
    val rest = ends(); val rev = state().getLong("rev")
    watch(note("n1", "rest.skip", restOf = "s1"), setDone("n2", "s1"), note("n3", "undo.last", undoes = "s1"), note("n4", "set.done", params = JSONObject().put("setId", "s3")).put("workoutId", "old"))
    assertEquals(listOf("s1", "s2"), done()); assertEquals(rest, ends()); assertEquals(rev, state().getLong("rev"))
    assertEquals(listOf("n1", "n2", "n3", "n4"), read())
  }

  @Test fun `the phone keeps still for a rest the watch has said it has, and not when it went quiet`() {
    adopt(); pass(20_000); watch(setDone("n1", "s1"))
    watch(hears = ends())
    assertTrue(Wrist.hears(app, state(), Wrist.ALMOST))
    assertFalse("two minutes before the end is too long ago to trust it with Go", Wrist.hears(app, state(), Nudge.OVER))
    pass(110_000); watch(hears = ends())
    assertTrue(Wrist.hears(app, state(), Nudge.OVER)); assertFalse(Wrist.hears(app, state(), Nudge.AGAIN)); assertFalse(Wrist.hears(app, state(), Nudge.ASK))
    pass(10_000); shadowOf(app.getSystemService(AlarmManager::class.java)).scheduledAlarms.clear()
    CoreReceiver().onReceive(app, Intent(CoreReceiver.ALARM).putExtra("ticket", state().getJSONObject("rest").getString("ticket"))); settle()
    assertTrue(log(), log().contains("his watch says it"))
    watch(hears = ends() + 60_000); assertFalse("another rest", Wrist.hears(app, state(), Nudge.OVER))
    watch(); assertFalse("off his arm", Wrist.hears(app, state(), Nudge.OVER))
  }
}
