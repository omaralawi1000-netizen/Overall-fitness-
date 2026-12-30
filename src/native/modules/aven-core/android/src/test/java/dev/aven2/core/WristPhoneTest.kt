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
    watch(note("n1", "rest.skip", restOf = "s1"), note("n3", "undo.last", at = Core.wall() - 160_000, undoes = "s1"), note("n4", "set.done", params = JSONObject().put("setId", "s3")).put("workoutId", "old"))
    assertEquals(listOf("s1", "s2"), done()); assertEquals(rest, ends()); assertEquals(rev, state().getLong("rev"))
    assertEquals(listOf("n1", "n3", "n4"), read())
    // the same letter again, now that the workout has moved on: still nothing
    tell("undo.last"); val again = state().toString(); watch(note("n1", "rest.skip", restOf = "s1")); assertEquals(again, state().toString())
  }

  @Test fun `taken back on the watch, though the phone has moved on, only that set goes, and its rest`() {
    adopt(); pass(20_000); watch(shown(setDone("n1", "s1"))); val mine = Core.wall(); pass(30_000)
    tell("set.done", JSONObject().put("setId", "s2")); val rest = ends()
    watch(note("n2", "undo.last", mine + 5_000, undoes = "s1")); assertEquals(listOf("s2"), done()); assertEquals(rest, ends()); inOrder()
    pass(5_000); watch(shown(setDone("n3", "s1"), 82.5)); assertEquals(listOf("s1", "s2"), done()); inOrder()
    watch(note("n4", "undo.last", mine + 6_000, undoes = "s1")); assertEquals("he did it again after that", listOf("s1", "s2"), done())
  }

  @Test fun `the watch's letter that came while Aven was stopped is read when it opens, and says nothing about the buzzing`() {
    adopt(); val t = Core.wall(); pass(60_000)
    Wrist.fetch = { c -> Wrist.read(c, JSONObject().put("notes", JSONArray().put(shown(setDone("n1", "s1", t + 30_000)))).put("hears", JSONObject().put("ends", t + 150_000).put("at", t)), old = true) }
    try { Core.repair(app, "test"); settle() } finally { Wrist.fetch = null }
    assertEquals(listOf("s1"), done()); assertFalse(Wrist.hears(app, state(), Wrist.ALMOST))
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

  private fun shown(note: JSONObject, kg: Double = 80.0, exercise: String = "bench-press") = note.put("exerciseId", exercise).put("shown", JSONObject().put("kg", kg).put("reps", 8))
  private fun lines(workout: String = "w1") = Core.store(app).lines(workout).let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
  private fun logged(workout: String = "w1") = lines(workout).filter { it.getString("command") == "set.done" }.map { it.getJSONObject("effect").let { e -> e.getString("setId") to Rules.num(e.getJSONObject("logged").get("kg")) } }
  private fun inOrder(workout: String = "w1") = lines(workout).map { it.getLong("seq") }.let { assertEquals((it.first()..it.last()).toList(), it) }

  @Test fun `finished on the phone before the watch's sets came, they still count, with their own times`() {
    adopt(); val t = Core.wall(); pass(400_000)
    tell("workout.finish")
    watch(shown(setDone("n1", "s1", t + 30_000)), note("n2", "rest.skip", t + 90_000, restOf = "s1"), shown(setDone("n3", "s2", t + 200_000), 82.5), note("n4", "workout.finish", t + 300_000))
    assertEquals(listOf("s1", "s2"), done()); assertEquals("finished", state().getString("status")); assertEquals(listOf("s1" to 80.0, "s2" to 82.5), logged()); inOrder()
    assertEquals(t + 200_000.0, Rules.num(Rules.setsOf(state())[1].getJSONObject("done").get("atWall"))!!, 0.0)
    assertEquals(listOf("n1", "n2", "n3", "n4"), read())
    val n = lines().size; watch(shown(setDone("n1", "s1", t + 30_000))); assertEquals("once is once", n, lines().size)
    watch(shown(setDone("n5", "s1", t + 31_000), 70.0)); assertEquals("pressed again for the same set: history says whether it still has it", n + 1, lines().size)
    assertEquals(80.0, Rules.num(Rules.setsOf(state())[0].getJSONObject("done").get("kg"))!!, 0.0)
  }

  @Test fun `another workout has begun, the sets go into the one they were done in`() {
    adopt(); val t = Core.wall(); pass(400_000); tell("workout.finish")
    provider.call("tell", JSONObject().put("requestId", "b1").put("command", "workout.adopt").put("source", "screen").put("workoutId", "w2").put("forRev", 0).put("params", JSONObject().put("title", "Legs").put("afterSeq", 0).put("sets", JSONArray().put(set("z1"))).put("lang", "en").put("unit", "kg")).toString(), null); settle()
    val before = state().toString()
    watch(shown(setDone("n1", "s1", t + 30_000)), shown(setDone("n2", "s2", t + 200_000)), note("n3", "undo.last", t + 205_000, undoes = "s2"), shown(setDone("n4", "s2", t + 206_000), 75.0))
    assertEquals("the new one is left alone", before, state().toString())
    assertEquals(listOf("s1" to 80.0, "s2" to 80.0, "s2" to 75.0), logged()); inOrder()
    val undo = lines().single { it.getString("command") == "undo.last" }.getJSONObject("effect"); assertEquals(lines().filter { it.getJSONObject("effect").optString("setId") == "s2" }[0].getLong("seq"), undo.getLong("undoes"))
    watch(shown(setDone("n9", "s1", t)).put("workoutId", "never-here")); assertEquals("Aven's own part lost it, history may not have", listOf("s1" to 80.0), logged("never-here")); assertTrue(lines("never-here")[0].getLong("seq") > 1_000_000_000); assertEquals(listOf("n9"), read())
    watch(shown(setDone("n10", "p1", t)).put("workoutId", "pretend")); assertTrue("the test's own workout never comes near his log", lines("pretend").isEmpty())
  }

  @Test fun `done in another order on the phone, or the exercise swapped there, it still counts, and the rest that runs goes on`() {
    adopt(); pass(20_000); val t = Core.wall()
    tell("set.done", JSONObject().put("setId", "s2")); val rest = ends()
    watch(shown(setDone("n1", "s1", t - 5_000)))
    assertEquals(listOf("s1", "s2"), done()); assertEquals(rest, ends()); assertEquals("s3", Rules.nextSet(Rules.setsOf(state()))!!.getString("id"))
    watch(shown(setDone("n2", "s3", t + 1), exercise = "dumbbell-press"))
    assertEquals("the phone's set is another exercise now: history puts them apart", listOf("s1", "s2"), done()); assertEquals("dumbbell-press", lines().last().getJSONObject("effect").getString("exerciseId")); assertEquals(rest, ends())
    tell("set.done", JSONObject().put("setId", "s3")); inOrder()
  }

  @Test fun `the same letter read again eight days later says nothing new`() {
    adopt(); val t = Core.wall(); pass(400_000)
    val letter = arrayOf(shown(setDone("n1", "s1", t + 30_000)), shown(setDone("n2", "s2", t + 200_000)))
    watch(*letter); tell("workout.finish")
    provider.call("recorded", JSONObject().put("workoutId", "w1").put("through", 99).toString(), null)
    val n = lines().size
    pass(8 * 86_400_000L)
    provider.call("recorded", JSONObject().put("workoutId", "w1").put("through", 99).toString(), null)
    Wrist.read(app, JSONObject().put("notes", JSONArray(letter.toList())).put("hears", JSONObject.NULL), old = true); settle()
    assertEquals("nothing new", n, lines().size)
  }
}
