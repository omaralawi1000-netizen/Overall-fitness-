package dev.aven2.core

import android.app.ActivityManager
import android.app.ActivityManager.RunningAppProcessInfo
import android.app.AlarmManager
import android.app.Application
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.os.Vibrator
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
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

/**
 * The whole core on a pretend Android (Robolectric): real taps on the drawn buttons, its file, alarms, notifications and
 * service. The rules alone are RulesTest. Whether a real phone then wakes on time, and shows it on the lock screen, is
 * docs/native-app.md's phone test. Run with the phone build: `gradlew :aven-core:testDebugUnitTest`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class CorePhoneTest {
  private val app get() = RuntimeEnvironment.getApplication()
  private val notifications get() = app.getSystemService(NotificationManager::class.java)
  private val vibrator get() = app.getSystemService(Vibrator::class.java)
  private val provider by lazy { Robolectric.setupContentProvider(CoreProvider::class.java) }
  /** The pretend phone's ordinary clock, which its real one can't follow. */
  private var wallOffset = 1_766_400_000_000L
  private var asked = 0

  private fun alarms() = shadowOf(app.getSystemService(AlarmManager::class.java)).scheduledAlarms
  private fun alert(): Notification? = shadowOf(notifications).getNotification(Surfaces.ALERT)
  private fun shown(): Notification? = shadowOf(notifications).getNotification(Surfaces.WORKOUT)
  private fun settle() = shadowOf(Looper.getMainLooper()).idle()
  private fun title(n: Notification) = n.extras.getString(Notification.EXTRA_TITLE)
  private fun text(n: Notification) = n.extras.getString(Notification.EXTRA_TEXT)
  private fun labels(n: Notification) = n.actions?.map { it.title.toString() } ?: emptyList()

  private fun set(id: String, slot: String, name: String, kg: Double? = 80.0, reps: Int = 8, type: String = "working") = JSONObject().put("id", id).put("slotId", slot)
    .put("exerciseId", name).put("exercise", name).put("type", type).put("restSec", 120).put("plan", JSONObject().also { if (kg != null) it.put("kg", kg).put("reps", reps) })
  private fun push() = JSONArray().put(set("w", "x0", "Bench press", 40.0, type = "warmup")).put(set("s1", "x0", "Bench press")).put(set("s2", "x0", "Bench press", 82.5)).put(set("s3", "x1", "Cable row", 70.0, 10))

  private fun call(method: String, arg: JSONObject? = null) = provider.call(method, arg?.toString(), null)?.getString("json")?.let { JSONObject(it) }
  private fun adopt(id: String = "w1", sets: JSONArray = push(), forRev: Long = 0, more: JSONObject.() -> Unit = {}): JSONObject {
    val params = JSONObject().put("title", "Push").put("afterSeq", 0).put("sets", sets).put("lang", "en").put("unit", "kg").apply(more)
    val a = call("tell", JSONObject().put("requestId", "a${++asked}").put("command", "workout.adopt").put("source", "screen").put("workoutId", id).put("forRev", forRev).put("params", params))!!
    settle()
    return a
  }
  private fun state() = Core.store(app).state()!!
  private fun rest() = state().optJSONObject("rest")
  private fun lines() = call("look")!!.getJSONArray("lines").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }

  /** Tap a drawn button, exactly as Android sends it. */
  private fun tap(n: Notification, label: String) { shot(n.actions.first { it.title == label }.actionIntent) }
  private fun shot(pi: PendingIntent) { CoreReceiver().onReceive(app, shadowOf(pi).savedIntent); settle() }
  /** The next alarm goes off when its time comes. */
  private fun alarm(lateMs: Long = 0) {
    pass(Rules.num(rest()!!.get("endsAtMono"))!!.toLong() - Core.mono() + lateMs)
    CoreReceiver().onReceive(app, Intent(CoreReceiver.ALARM).putExtra("ticket", rest()!!.getString("ticket")))
    settle()
  }
  /** Time goes by without anything of ours running (the phone asleep). */
  private fun pass(ms: Long) = ShadowSystemClock.advanceBy(Duration.ofMillis(ms))
  private fun setClock(byMs: Long) { wallOffset += byMs }

  private fun inAven(yes: Boolean) {
    val process = RunningAppProcessInfo(app.packageName, 1, arrayOf(app.packageName))
    process.importance = if (yes) RunningAppProcessInfo.IMPORTANCE_FOREGROUND else RunningAppProcessInfo.IMPORTANCE_CACHED
    shadowOf(app.getSystemService(ActivityManager::class.java)).setProcesses(listOf(process))
    shadowOf(app.getSystemService(PowerManager::class.java)).turnScreenOn(yes)
    shadowOf(app.getSystemService(KeyguardManager::class.java)).setKeyguardLocked(!yes)
  }

  private fun service() = Robolectric.buildService(WorkoutService::class.java, Intent()).create().startCommand(0, 1)
  /** The core's process dies; what it saved, and Android's alarms, stay. */
  private fun die() {
    for ((type, field) in listOf(Core::class.java to "store", WorkoutService::class.java to "instance")) type.getDeclaredField(field).apply { isAccessible = true }.let { f ->
      (f.get(null) as? Store)?.close(); f.set(null, null)
    }
    Ring::class.java.getDeclaredField("up").apply { isAccessible = true }.set(null, null)
  }
  private fun restart(offForMs: Long) {
    die()
    alarms().toList().forEach { app.getSystemService(AlarmManager::class.java).cancel(it.operation!!) }
    notifications.cancelAll()
    // the time since boot starts again; the pretend one can't go back, so the ordinary clock is set to match
    pass(offForMs)
    val boots = Settings.Global.getInt(app.contentResolver, Settings.Global.BOOT_COUNT, 1)
    Settings.Global.putInt(app.contentResolver, Settings.Global.BOOT_COUNT, boots + 1)
    BootReceiver().onReceive(app, Intent(Intent.ACTION_BOOT_COMPLETED)); settle()
  }

  @Before fun start() {
    die()
    Core.wallNow = { wallOffset + SystemClock.elapsedRealtime() }
    Settings.Global.putInt(app.contentResolver, Settings.Global.BOOT_COUNT, 7)
    ShadowAlarmManager.setCanScheduleExactAlarms(true)
    inAven(false)
  }

  // ── Done, +30 and Skip on the lock screen ──

  @Test fun `Done, +30 and Skip on the lock screen, with the app closed`() {
    assertEquals("accepted", adopt().getJSONObject("answer").getString("status"))
    val s = service()
    assertEquals("Bench press", title(shown()!!)); assertEquals("Warm-up · 40 kg × 8", text(shown()!!)); assertEquals(listOf("Done"), labels(shown()!!))

    tap(shown()!!, "Done")
    assertEquals("Set 1 · 80 kg × 8", text(shown()!!)); assertEquals(listOf("Done", "+30", "Skip"), labels(shown()!!))
    assertEquals(Rules.num(rest()!!.get("endsAtWall"))!!.toLong(), shown()!!.`when`)
    assertEquals(listOf(shown()!!.`when`), alarms().map { it.alarmClockInfo!!.triggerTime })

    val was = shown()!!.`when`
    tap(shown()!!, "+30")
    assertEquals(was + 30_000, shown()!!.`when`)
    assertEquals("one alarm, the new one", listOf(was + 30_000), alarms().map { it.alarmClockInfo!!.triggerTime })

    tap(shown()!!, "Skip")
    assertEquals(0, alarms().size); assertNull(rest()); assertEquals(listOf("Done"), labels(shown()!!))
    assertEquals(listOf("workout.adopt", "set.done", "rest.add", "rest.skip"), lines().map { it.getString("command") })
    s.destroy()
  }

  @Test fun `the workout's notification makes no sound, and is of a kind Android 16 leaves on the lock screen`() {
    adopt(); val s = service()
    val channel = notifications.getNotificationChannel(shown()!!.channelId)
    assertEquals(NotificationManager.IMPORTANCE_DEFAULT, channel.importance); assertNull(channel.sound); assertFalse(channel.shouldVibrate())
    assertEquals(Notification.VISIBILITY_PUBLIC, channel.lockscreenVisibility)
    s.destroy()
  }

  @Test fun `the rest counts down, and a proof reading the screen finds the same buttons on a clock standing still`() {
    adopt(); val s = service()
    tap(shown()!!, "Done")
    val counting = shown()!!
    assertTrue(counting.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
    val door = Robolectric.setupContentProvider(TestDoor::class.java)
    try {
      door.call("still", "1", null); settle()
      assertFalse(shown()!!.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER)); assertEquals(labels(counting), labels(shown()!!))
      door.call("still", "0", null); settle()
      assertTrue(shown()!!.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
    } finally { Surfaces.still = false; Core.doorOpen = false }
    s.destroy()
  }

  @Test fun `two taps on one button log one set`() {
    adopt(); val s = service()
    val done = shown()!!.actions.first { it.title == "Done" }.actionIntent
    shot(done); shot(done)
    assertEquals(1, lines().count { it.getString("command") == "set.done" })
    s.destroy()
  }

  @Test fun `a button drawn before the workout changed in the app does nothing`() {
    adopt(); val s = service()
    val old = shown()!!
    adopt(forRev = 1, sets = push().also { it.remove(0) })
    tap(old, "Done")
    assertEquals(0, lines().count { it.getString("command") == "set.done" })
    s.destroy()
  }

  @Test fun `a hand-over made before a tap on the lock screen is refused, and the tap comes back with it`() {
    adopt(); val s = service()
    tap(shown()!!, "Done")
    val late = adopt(forRev = 1)
    assertEquals("stale", late.getJSONObject("answer").getString("reason"))
    assertEquals(listOf("workout.adopt", "set.done"), late.getJSONArray("lines").let { a -> (0 until a.length()).map { a.getJSONObject(it).getString("command") } })
    s.destroy()
  }

  @Test fun `the app is told of a tap outside it, and not of its own hand-over`() {
    adopt(); val s = service()
    fun told() = shadowOf(app).broadcastIntents.count { it.action == Core.SAVED }
    assertEquals(0, told())
    tap(shown()!!, "Done"); assertEquals(1, told())
    alarm(); assertEquals(1, told())
    s.destroy()
  }

  @Test fun `killed after a tap, everything is still there`() {
    adopt(); var s = service()
    tap(shown()!!, "Done")
    s.destroy(); die()
    s = service()
    assertEquals("Set 1 · 80 kg × 8", text(shown()!!)); assertEquals(1, alarms().size)
    assertEquals(1, lines().count { it.getString("command") == "set.done" })
    s.destroy()
  }

  @Test fun `killed right after saving a hand-over, the same one asked again still puts the workout on the lock screen`() {
    adopt()
    while (shadowOf(app).nextStartedService != null) Unit
    die(); notifications.cancelAll(); asked--
    assertEquals("accepted", adopt().getJSONObject("answer").getString("status")); assertEquals(1L, state().getLong("seq"))
    assertNotNull(shadowOf(app).nextStartedService)
  }

  @Test fun `a set without numbers opens Aven instead of a Done that can't be logged`() {
    adopt(sets = JSONArray().put(set("s1", "x0", "Pull-up", null))); val s = service()
    assertEquals(listOf("Open Aven"), labels(shown()!!)); assertEquals("Set 1", text(shown()!!))
    s.destroy()
  }

  @Test fun `paused, it says so and Resume carries on with the rest that was left`() {
    adopt(sets = push().also { it.getJSONObject(0).put("done", JSONObject().put("kg", 40).put("reps", 8).put("atWall", Core.wall() - 60_000)) }) {
      put("paused", true).put("rest", JSONObject().put("afterSetId", "w").put("totalSec", 120).put("endsAtWall", Core.wall() + 45_000).put("leftMs", 45_000))
    }
    val s = service()
    assertEquals(listOf("Resume"), labels(shown()!!)); assertEquals("Paused", shown()!!.extras.getString(Notification.EXTRA_SUB_TEXT)); assertEquals(0, alarms().size)
    tap(shown()!!, "Resume")
    assertEquals(Core.wall() + 45_000, alarms().single().alarmClockInfo!!.triggerTime)
    s.destroy()
  }

  @Test fun `in Danish and pounds, in the workout screen's words`() {
    adopt { put("lang", "da").put("unit", "lb") }; val s = service()
    tap(shown()!!, "Færdig")
    assertEquals("Sæt 1 · 176 lb × 8", text(shown()!!)); assertEquals(listOf("Færdig", "+30", "Spring over"), labels(shown()!!))
    assertEquals("82,5 kg × 8", Words.numbers(JSONObject().put("kg", 82.5).put("reps", 8), "kg", "da"))
    assertEquals("12 gent.", Words.numbers(JSONObject().put("reps", 12), "kg", "da"))
    assertEquals("5.25 km", Words.numbers(JSONObject().put("distanceM", 5250).put("durationSec", 1500), "kg", "en"))
    assertEquals("45 s", Words.numbers(JSONObject().put("durationSec", 45), "kg", "en"))
    s.destroy()
  }

  @Test fun `finished in the app, it all goes`() {
    adopt(); val s = service(); val shadow = shadowOf(s.get())
    tap(shown()!!, "Done")
    call("tell", JSONObject().put("requestId", "f").put("command", "workout.finish").put("source", "screen").put("workoutId", "w1").put("forRev", 2).put("params", JSONObject().put("how", "closed")))
    settle()
    assertTrue(shadow.isForegroundStopped && shadow.isStoppedBySelf); assertEquals(0, alarms().size)
    s.destroy()
  }

  // ── the rest is over ──

  @Test fun `locked, the end of a rest is a notification on the alarm volume with a buzz, once, with Done for the next set`() {
    adopt(); val s = service()
    tap(shown()!!, "Done"); alarm()
    val n = alert()!!
    assertEquals("Rest over", title(n)); assertEquals("Bench press · Set 1 · 80 kg × 8", text(n)); assertEquals(listOf("Done"), labels(n))
    assertNotNull("folded, it has a Done of its own in sight", n.contentView); assertNotNull(n.bigContentView); assertNotNull(n.headsUpContentView)
    assertEquals("gone when the screen stops saying Go", Core.OVER_MS, n.timeoutAfter)
    val channel = notifications.getNotificationChannel(n.channelId)
    assertEquals(AudioAttributes.USAGE_ALARM, channel.audioAttributes.usage); assertTrue(channel.shouldVibrate())
    assertFalse("Android buzzes it, not we", shadowOf(vibrator).isVibrating)
    notifications.cancel(Surfaces.ALERT)
    Core.restOver(app, rest()!!.getString("ticket"), "timer"); Core.repair(app, "app")
    assertNull("never twice", alert())
    s.destroy()
  }

  @Test fun `Done on the alert logs the next set, starts its rest and takes the alert away`() {
    adopt(); val s = service()
    tap(shown()!!, "Done"); alarm(); tap(alert()!!, "Done")
    assertNull(alert()); assertEquals("running", rest()!!.getString("phase")); assertEquals("Set 2 · 82.5 kg × 8", text(shown()!!))
    s.destroy()
  }

  @Test fun `while the alert is up the workout steps behind it, so Android can't fold the two into one`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); alarm()
    val quiet = notifications.getNotificationChannel(shown()!!.channelId)
    assertEquals("Android groups what alerts, and this no longer does", NotificationManager.IMPORTANCE_LOW, quiet.importance)
    assertEquals("Push", title(shown()!!)); assertEquals("1 of 4 sets", text(shown()!!)); assertEquals("Done is on the alert", emptyList<String>(), labels(shown()!!))
    // swiped away, or gone after its three minutes: the next set and its Done are on the workout's own again
    val swiped = alert()!!.deleteIntent
    notifications.cancel(Surfaces.ALERT); shot(swiped)
    assertEquals(Surfaces.CH_WORKOUT, shown()!!.channelId); assertEquals("Set 1 · 80 kg × 8", text(shown()!!)); assertEquals(listOf("Done"), labels(shown()!!))
    s.destroy()
  }

  @Test fun `an alert left behind by a kill goes on the next way back in, one that still counts stays`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); alarm()
    val left = alert()!!
    Core.repair(app, "app"); settle(); assertNotNull(alert())
    tap(alert()!!, "Done"); assertNull(alert())
    notifications.notify(Surfaces.ALERT, left) // killed before it was taken away
    Core.repair(app, "app"); settle(); assertNull(alert())
    s.destroy()
  }

  @Test fun `in Aven, no notification over the screen`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    inAven(true); alarm()
    assertNull(alert()); assertEquals("settled", rest()!!.getString("phase"))
    s.destroy()
  }

  @Test fun `with notifications off, or on silent, it still buzzes`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    shadowOf(notifications).setNotificationsEnabled(false); alarm()
    assertTrue(shadowOf(vibrator).isVibrating)
    s.destroy()
  }

  @Test fun `on silent it still buzzes`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    app.getSystemService(AudioManager::class.java).ringerMode = AudioManager.RINGER_MODE_SILENT; alarm()
    assertTrue(shadowOf(vibrator).isVibrating)
    s.destroy()
  }

  @Test fun `just this alert switched off, nothing sounds or buzzes`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    notifications.getNotificationChannel(Surfaces.CH_ALERT).importance = NotificationManager.IMPORTANCE_NONE
    app.getSystemService(AudioManager::class.java).ringerMode = AudioManager.RINGER_MODE_SILENT; alarm()
    assertNull(alert()); assertFalse(shadowOf(vibrator).isVibrating)
    s.destroy()
  }

  @Test fun `back in Aven the alert goes, a look at the lock screen leaves it`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); alarm()
    call("look"); assertNotNull(alert())
    inAven(true); call("look"); assertNull(alert())
    s.destroy()
  }

  @Test fun `its own alarm two minutes late still rings, five minutes late stays quiet`() {
    adopt(); val s = service()
    tap(shown()!!, "Done"); alarm(120_000); assertNotNull(alert())
    tap(alert()!!, "Done"); alarm(300_000); assertNull(alert()); assertEquals("settled", rest()!!.getString("phase"))
    s.destroy()
  }

  @Test fun `an old rest's alarm says nothing`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    val old = rest()!!.getString("ticket")
    tap(shown()!!, "+30"); pass(130_000)
    CoreReceiver().onReceive(app, Intent(CoreReceiver.ALARM).putExtra("ticket", old)); settle()
    assertNull(alert()); assertEquals("running", rest()!!.getString("phase")); assertEquals(1, alarms().size)
    s.destroy()
  }

  @Test fun `with no exact alarm, the service's own timer rings`() {
    ShadowAlarmManager.setCanScheduleExactAlarms(false)
    adopt(); val s = service(); tap(shown()!!, "Done")
    assertEquals("a second way to wake, less exact", listOf(null), alarms().map { it.alarmClockInfo })
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(121))
    assertNotNull(alert())
    s.destroy()
  }

  // ── restarts, a wrong clock, an old workout ──

  @Test fun `the phone restarts during a rest, and it goes on where it was`() {
    adopt(); var s = service(); tap(shown()!!, "Done")
    val ends = shown()!!.`when`
    s.destroy(); restart(40_000)
    assertEquals(listOf(ends), alarms().map { it.alarmClockInfo!!.triggerTime })
    s = service()
    assertEquals(ends, shown()!!.`when`); tap(shown()!!, "Done")
    assertEquals(2, state().getJSONArray("sets").let { a -> (0 until a.length()).count { a.getJSONObject(it).has("done") } })
    s.destroy()
  }

  @Test fun `restarted long after the rest, it stays quiet`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    s.destroy(); restart(600_000)
    assertNull(alert()); assertEquals("settled", rest()!!.getString("phase"))
  }

  @Test fun `the clock is set three hours ahead in a rest, and it still ends after the same time`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    val left = shown()!!.`when` - Core.wall()
    setClock(3 * 3_600_000L); BootReceiver().onReceive(app, Intent(Intent.ACTION_TIME_CHANGED)); settle()
    assertEquals(left, shown()!!.`when` - Core.wall())
    assertEquals(left, alarms().single().alarmClockInfo!!.triggerTime - Core.wall())
    assertNotNull("not taken for a forgotten one", Core.open(app))
    s.destroy()
  }

  @Test fun `a clock set without a word is noticed with the next tap`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    setClock(-86_400_000); tap(shown()!!, "+30")
    assertEquals(150_000L, shown()!!.`when` - Core.wall())
    assertEquals(listOf("workout.adopt", "set.done", "clock.moved", "rest.add"), lines().map { it.getString("command") })
    s.destroy()
  }

  @Test fun `forgotten for two hours, it leaves the lock screen, and is back with the next change in the app`() {
    adopt(); var s = service(); val shadow = shadowOf(s.get())
    pass(2 * 3_600_000L); settle(); Core.repair(app, "app"); settle()
    assertTrue(shadow.isStoppedBySelf); assertNull(Core.open(app))
    s.destroy()
    adopt(forRev = 1, sets = push().also { it.remove(3) })
    s = service(); assertNotNull(shown())
    s.destroy()
  }

  @Test fun `yesterday's open workout after a restart is not shown`() {
    adopt(); val s = service(); s.destroy()
    while (shadowOf(app).nextStartedService != null) Unit
    restart(20 * 3_600_000L)
    assertNull(shown()); assertNull(shadowOf(app).nextStartedService)
  }

  @Test fun `started with nothing to show, the service shows itself first and leaves`() {
    val s = service(); val shadow = shadowOf(s.get())
    assertEquals(Surfaces.WORKOUT, shadow.lastForegroundNotificationId); assertTrue(shadow.isForegroundStopped && shadow.isStoppedBySelf)
    s.destroy()
  }

  // ── a full phone ──

  /** From now on nothing more can be written to that table, as on a full phone. */
  private fun full(table: String, only: String = "1") = Core.store(app).writableDatabase.execSQL("CREATE TRIGGER full BEFORE INSERT ON $table WHEN $only BEGIN SELECT RAISE(ABORT, 'database or disk is full'); END")
  private fun room() = Core.store(app).writableDatabase.execSQL("DROP TRIGGER full")

  @Test fun `a tap that can't be saved changes nothing, breaks nothing, and works again once there is room`() {
    adopt(); val s = service(); full("lines")
    tap(shown()!!, "Done")
    assertEquals("Warm-up · 40 kg × 8", text(shown()!!)); assertEquals(listOf("Done"), labels(shown()!!)); assertEquals("no alarm for a rest that isn't", 0, alarms().size)
    room(); tap(shown()!!, "Done")
    assertEquals("Set 1 · 80 kg × 8", text(shown()!!)); assertEquals(1, alarms().size)
    full("lines"); shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(121)) // the rest's end can't be saved either
    assertEquals("Set 1 · 80 kg × 8", text(shown()!!))
    room(); call("look"); settle()
    assertEquals("owed or settled, never stuck", false, rest()!!.getString("phase") == "running")
    s.destroy()
  }

  @Test fun `the last sign of him is saved with the workout or not at all`() {
    full("meta", "NEW.k='touched'")
    try { adopt() } catch (e: android.database.sqlite.SQLiteException) { settle() }
    room(); adopt()
    assertNotNull("not taken for a forgotten one", Core.open(app))
  }

  @Test fun `a workout wholly in history is let go, all but its last number`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    call("tell", JSONObject().put("requestId", "f").put("command", "workout.finish").put("source", "screen").put("workoutId", "w1").put("forRev", 2).put("params", JSONObject().put("how", "closed")))
    adopt("w2"); tap(shown()!!, "Done")
    call("recorded", JSONObject().put("workoutId", "w2").put("through", 2)); call("recorded", JSONObject().put("workoutId", "w1").put("through", 3))
    assertEquals(1, Core.store(app).lines("w1").length()); assertEquals(3L, Core.store(app).lastSeq("w1")); assertEquals("the running one is kept whole", 2, Core.store(app).lines("w2").length())
    // Undo of the finish: the same workout again, its numbers never used twice
    call("tell", JSONObject().put("requestId", "g").put("command", "workout.finish").put("source", "screen").put("workoutId", "w2").put("forRev", 2).put("params", JSONObject().put("how", "closed")))
    adopt("w1"); assertEquals(4L, state().getLong("seq"))
    s.destroy()
  }
}
