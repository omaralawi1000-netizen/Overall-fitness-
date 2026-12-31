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
import android.hardware.Sensor
import android.hardware.SensorManager
import android.media.AudioAttributes
import android.media.AudioManager
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.os.Vibrator
import android.provider.Settings
import android.view.View
import android.widget.Chronometer
import android.widget.FrameLayout
import android.widget.RemoteViews
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowAlarmManager
import org.robolectric.shadows.SensorEventBuilder
import org.robolectric.shadows.ShadowPowerManager
import org.robolectric.shadows.ShadowSensor
import org.robolectric.shadows.ShadowSystemClock
import java.time.Duration
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit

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
  /** What Android 16 leaves our folded layout on a phone 411 dp wide, between the icon and the arrow (emulator, 23 Dec). */
  private val CARD_WIDTH = 271

  private fun every() = shadowOf(app.getSystemService(AlarmManager::class.java)).scheduledAlarms
  private fun isAlmost(a: ShadowAlarmManager.ScheduledAlarm) = shadowOf(a.operation).savedIntent.action == CoreReceiver.ALMOST
  /** All but the one ten seconds before a rest's end, which has its own tests. */
  private fun alarms() = every().filterNot { isAlmost(it) }
  private fun almost() = every().filter { isAlmost(it) }
  private fun alert(): Notification? = shadowOf(notifications).getNotification(Surfaces.ALERT)
  private fun shown(): Notification? = shadowOf(notifications).getNotification(Surfaces.WORKOUT)
  private fun settle() = shadowOf(Looper.getMainLooper()).idle()
  private fun title(n: Notification) = n.extras.getString(Notification.EXTRA_TITLE)
  private fun text(n: Notification) = n.extras.getString(Notification.EXTRA_TEXT)
  /** What our own layout says on the locked phone, folded: its two lines and its button. */
  private fun folded(n: Notification) = n.contentView.apply(app, FrameLayout(app)).let { v ->
    listOf(R.id.aven_next_title, R.id.aven_next_text, R.id.aven_next_done).map { v.findViewById<TextView>(it).text.toString() }
  }
  /** The locked card's running rest: its first line, and when it ends. */
  private fun left(n: Notification) = n.contentView.apply(app, FrameLayout(app)).findViewById<Chronometer>(R.id.aven_next_left)
  private fun ends() = left(shown()!!).let { assertEquals(View.VISIBLE, it.visibility); assertTrue(it.isCountDown); it.base - Core.mono() + Core.wall() }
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

  /** Tap a drawn button, exactly as Android sends it, a moment after the last one: long enough for a set to have been done. */
  private fun tap(n: Notification, label: String) { pass(if (label == "Done") 8_000 else 1_000); shot(n.actions.first { it.title == label }.actionIntent) }
  private fun shot(pi: PendingIntent) { CoreReceiver().onReceive(app, shadowOf(pi).savedIntent); settle() }
  /** The next alarm goes off when its time comes. */
  private fun alarm(lateMs: Long = 0) {
    pass(Rules.num(rest()!!.get("endsAtMono"))!!.toLong() - Core.mono() + lateMs)
    every().toList().forEach { app.getSystemService(AlarmManager::class.java).cancel(it.operation!!) } // spent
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
    for (o in listOf(Remind, Asked, Almost)) (o.javaClass.getDeclaredField("alarm").apply { isAccessible = true }.get(null) as OnTheMinute).spent()
    Ring::class.java.getDeclaredField("up").apply { isAccessible = true }.set(null, null)
    Ring::class.java.getDeclaredField("seen").apply { isAccessible = true }.setBoolean(null, false)
    for (f in listOf("pressed", "done")) CoreReceiver::class.java.getDeclaredField(f).apply { isAccessible = true }.set(null, null)
  }
  private fun restart(offForMs: Long) {
    die()
    every().toList().forEach { app.getSystemService(AlarmManager::class.java).cancel(it.operation!!) }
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
    Surfaces.live = { false }; Surfaces.onePlus = { false }
  }

  // ── a finished rest lights the locked screen ──

  /** Lie there with something this far from the sensor when the rest runs out; the screen lights or it doesn't. */
  private fun litWith(cm: Float?, during: () -> Unit = {}): Boolean {
    val sensors = shadowOf(app.getSystemService(SensorManager::class.java))
    val near = ShadowSensor.newInstance(Sensor.TYPE_PROXIMITY).also { shadowOf(it).setMaximumRange(5.0003f); sensors.addSensor(it) }
    adopt(); service(); tap(shown()!!, "Done")
    ShadowPowerManager.clearWakeLocks()
    inAven(false)
    alarm()
    if (cm != null) sensors.sendSensorEventToListeners(SensorEventBuilder.newBuilder().setSensor(near).setValues(floatArrayOf(cm)).build())
    during()
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(Light.LOOK_MS))
    assertTrue("the sensor is left alone afterwards", sensors.listeners.isEmpty())
    return ShadowPowerManager.getLatestWakeLock()?.let { shadowOf(it).tag == "aven:rest-over" } ?: false
  }
  @Test fun `rest over on the table lights the locked screen`() = assertTrue(litWith(5f))
  @Test fun `rest over in a pocket or face down leaves it dark`() = assertFalse(litWith(0f))
  @Test fun `a sensor that says nothing leaves it dark`() = assertFalse(litWith(null))
  @Test fun `answered at once, the screen isn't lit for nothing`() = assertFalse(litWith(5f) { tap(alert()!!, "Done") })
  @Test fun `do not disturb leaves it dark`() { notifications.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY); assertFalse(litWith(5f)) }
  @Test fun `when the phone lights it itself, nothing is added`() = assertFalse(litWith(5f) { shadowOf(app.getSystemService(PowerManager::class.java)).turnScreenOn(true) })

  // ── the live bar ──

  private fun few(n: Notification) = n.extras.getString("android.shortCriticalText")
  private fun small(n: Notification) = n.extras.getString(Notification.EXTRA_SUB_TEXT)

  @Test fun `closed, the live bar says the next set, and a OnePlus the time left`() {
    Surfaces.live = { true }; Surfaces.onePlus = { true }
    unlock(); adopt(); service()
    assertEquals("40×8", few(shown()!!))
    tap(shown()!!, "Done")
    assertEquals("2:00", few(shown()!!)); assertEquals("Rest · Set 1 · 80 kg × 8", small(shown()!!))
    val main = shadowOf(Looper.getMainLooper())
    main.idleFor(Duration.ofMillis(10_050)); assertEquals("1:50", few(shown()!!))
    main.idleFor(Duration.ofSeconds(30)); assertEquals("1:20", few(shown()!!))
    // locked, the card has a clock of its own and is drawn once; the live bar is right again the moment he unlocks
    lock(); val card = shown()!!; main.idleFor(Duration.ofSeconds(30)); assertSame(card, shown()); assertNull(few(card))
    unlock(); assertEquals("0:50", few(shown()!!)); main.idleFor(Duration.ofSeconds(60))
    assertEquals("Go", few(shown()!!)); assertEquals("Rest over · Set 1 · 80 kg × 8", small(shown()!!))
  }
  @Test fun `other phones draw the clock themselves, and one without a live bar gets nothing extra`() {
    unlock(); adopt(); service(); assertNull(few(shown()!!))
    Surfaces.live = { true }
    tap(shown()!!, "Done"); assertNull(few(shown()!!)); assertEquals("Rest", small(shown()!!))
    tap(shown()!!, "Skip"); assertEquals("80×8", few(shown()!!))
  }

  // ── time to train ──

  private fun train(): Notification? = shadowOf(notifications).getNotification(Surfaces.TRAIN)
  /** The minute that is `min` minutes from now, as Aven writes it and as the alarm has it. */
  private fun at(min: Long) = LocalDateTime.ofInstant(Instant.ofEpochMilli(Core.wall()), ZoneId.systemDefault()).truncatedTo(ChronoUnit.MINUTES).plusMinutes(min)
  private fun ms(at: LocalDateTime) = at.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
  private fun says(at: LocalDateTime, title: String, lift: Boolean = true) = JSONObject().put("at", at.toString()).put("title", title).put("text", "Time to train.").apply { if (lift) put("lift", true) }
  private fun plan(vararg list: JSONObject) { provider.call("remind", JSONArray(list.toList()).toString(), null); settle() }
  /** The phone sleeps until then, and the alarm goes off. */
  private fun sleep(until: LocalDateTime, lateMs: Long = 0, alarm: String = CoreReceiver.TRAIN) {
    pass(ms(until) - Core.wall() + lateMs)
    every().toList().forEach { app.getSystemService(AlarmManager::class.java).cancel(it.operation!!) }
    CoreReceiver().onReceive(app, Intent(alarm)); settle()
  }

  @Test fun `time to train is said with Aven closed, one alarm at a time, each once`() {
    val push = at(60); val pull = at(60 + 2 * 1440)
    plan(says(push, "Push"), says(pull, "Pull"))
    assertNull(train()); assertEquals(listOf(ms(push)), alarms().map { it.triggerAtTime }); assertNotNull("on the minute", alarms().single().alarmClockInfo)
    sleep(push)
    assertEquals("Push", title(train()!!)); assertEquals("Time to train.", text(train()!!)); assertEquals(Surfaces.CH_TRAIN, train()!!.channelId)
    assertEquals(listOf(ms(pull.minusMinutes(75))), alarms().map { it.triggerAtTime }); assertNull("no alarm sign for days", alarms().single().alarmClockInfo)
    notifications.cancelAll(); call("look"); BootReceiver().onReceive(app, Intent(Intent.ACTION_TIMEZONE_CHANGED)); settle()
    assertNull("said once", train())
    plan(); assertEquals("nothing planned, nothing set", 0, alarms().size)
  }

  @Test fun `a reminder set at six says nothing about five, and a phone that was off says it only while it helps`() {
    val five = at(-60); val next = at(1440)
    plan(says(five, "Push"), says(next, "Pull")); assertNull(train()); assertEquals(listOf(ms(next.minusMinutes(75))), alarms().map { it.triggerAtTime })
    restart(1440 * 60_000L + 30 * 60_000L); assertEquals("half an hour late", "Pull", title(train()!!))
    plan(says(at(60), "Legs")); assertNull("another list: the old card goes", train())
    restart(4 * 3_600_000L); assertNull("three hours late", train()); assertEquals(0, alarms().size)
  }

  @Test fun `the last stretch is an alarm clock's, so it comes on the minute however late the ordinary one was (OnePlus, 24 Dec)`() {
    fun set(at: LocalDateTime, clock: Boolean) = alarms().single().let { assertEquals(ms(at), it.triggerAtTime); assertEquals(clock, it.alarmClockInfo != null) }
    val push = at(300); plan(says(push, "Push")); set(push.minusMinutes(75), false)
    // the phone kept it waiting for an hour: nothing is said yet, and from here it is exact
    sleep(push.minusMinutes(75), 60 * 60_000L); assertNull(train()); set(push, true)
    // moved to later, back again, off
    val later = push.plusMinutes(180); plan(says(later, "Push")); set(later.minusMinutes(75), false)
    plan(says(push, "Push")); set(push, true)
    // the phone starts again, and the clock is set back and forth
    restart(5 * 60_000L); set(push, true)
    setClock(-3 * 3_600_000L); BootReceiver().onReceive(app, Intent(Intent.ACTION_TIME_CHANGED)); settle(); set(push.minusMinutes(75), false)
    setClock(3 * 3_600_000L); BootReceiver().onReceive(app, Intent(Intent.ACTION_TIME_CHANGED)); settle(); set(push, true)
    // Aven is opened in the last stretch, before the ordinary one has come: it takes over there and then
    sleep(push); assertEquals("Push", title(train()!!)); assertEquals(0, alarms().size)
    val pull = at(100); plan(says(pull, "Pull")); set(pull.minusMinutes(75), false); pass(40 * 60_000L); call("look"); settle(); set(pull, true)
    plan(); assertEquals(0, alarms().size)
  }

  @Test fun `the card goes when its training is done, and stays while it is ahead`() {
    val now = at(1); plan(says(now, "Push and wrestling 18:30")); sleep(now)
    plan(says(now, "Push and wrestling 18:30"), says(at(1440), "Pull")); assertNotNull(train())
    plan(says(now, "Wrestling 18:30", lift = false), says(at(1440), "Pull")); assertNull("Push is done", train())
    call("look"); assertNull("and the rest of it isn't said twice", train())
  }

  @Test fun `starting the workout takes the card away, and one that comes during it waits`() {
    val push = at(1); plan(says(push, "Push")); sleep(push); assertNotNull(train())
    adopt(); val s = service(); assertNull("two cards would be folded together", train())
    val swim = at(30); plan(says(swim, "Swim 18:30", lift = false)); sleep(swim); assertNull(train())
    plan(says(swim, "Swim 18:30", lift = false), says(at(1440), "Pull")); assertNull(train())
    call("tell", JSONObject().put("requestId", "f").put("command", "workout.finish").put("source", "screen").put("workoutId", "w1").put("forRev", 1).put("params", JSONObject().put("how", "closed"))); settle()
    assertEquals("Swim 18:30", title(train()!!))
    s.destroy()
  }

  @Test fun `a workout done on the lock screen is not asked for again before Aven has heard of it`() {
    val later = at(120); plan(says(later, "Push"))
    adopt(); val s = service(); tap(shown()!!, "Done")
    val workout = state(); pass(60_000)
    CoreReceiver().onReceive(app, Intent(CoreReceiver.BUTTON).putExtra("workoutId", "w1").putExtra("rev", workout.getLong("rev")).putExtra("action", "finish")); settle()
    s.destroy(); sleep(later); assertNull(train())
    // Aven has it now, and says what is still ahead: this one isn't
    call("recorded", JSONObject().put("workoutId", "w1").put("through", 9)); plan(says(at(1440), "Pull")); assertNull(train())
  }

  // ── what he asked to be reminded of ──

  private fun card(id: String): Notification? = shadowOf(notifications).getNotification(id, Surfaces.ASKED)
  private fun asks(id: String, at: LocalDateTime, title: String = "Buy skyr") = JSONObject().put("id", id).put("at", at.toString()).put("title", title)
  private fun after(id: String, min: Int, every: Boolean = false) = JSONObject().put("id", id).put("title", "Stretch").put("after", JSONObject().put("min", min).apply { if (every) put("every", true) })
  private fun ask(vararg list: JSONObject, lang: String = "en") { provider.call("asked", JSONObject().put("lang", lang).put("list", JSONArray(list.toList())).toString(), null); settle() }
  private fun wake(until: LocalDateTime, lateMs: Long = 0) = sleep(until, lateMs, CoreReceiver.ASKED)
  private fun finish(id: String = "w1") { call("tell", JSONObject().put("requestId", "f$id").put("command", "workout.finish").put("source", "lock").put("workoutId", id).put("forRev", 1).put("params", JSONObject())); settle() }

  @Test fun `what he asked for is said at its minute with Aven closed, once, and the next one is set`() {
    val skyr = at(60); val bins = at(300)
    ask(asks("a", skyr), asks("b@${bins.toLocalDate()}", bins, "Bins")); assertNull(card("a"))
    assertEquals(listOf(ms(skyr)), alarms().map { it.triggerAtTime }); assertNotNull("on the minute", alarms().single().alarmClockInfo)
    wake(skyr)
    assertEquals("Buy skyr", title(card("a")!!)); assertNull("on time: nothing to add", text(card("a")!!)); assertEquals(Surfaces.CH_ASKED, card("a")!!.channelId); assertEquals(listOf("Done", "In an hour"), labels(card("a")!!))
    assertEquals(listOf(ms(bins.minusMinutes(75))), alarms().map { it.triggerAtTime })
    tapOn("a", "Done"); assertNull(card("a")); call("look"); ask(asks("a", skyr), asks("b@${bins.toLocalDate()}", bins, "Bins")); assertNull("said once", card("a"))
    wake(bins); assertEquals("Bins", title(card("b")!!)); assertEquals(0, alarms().size)
  }
  private fun tapOn(id: String, label: String) = shot(card(id)!!.actions.first { it.title == label }.actionIntent)

  @Test fun `in an hour it comes again, unless it was taken off meanwhile`() {
    val five = at(10); ask(asks("a", five)); wake(five); tapOn("a", "In an hour"); assertNull(card("a"))
    val six = at(60); assertEquals(listOf(ms(six)), alarms().map { it.triggerAtTime })
    die(); ask(asks("a", five)); wake(six); assertEquals("Buy skyr", title(card("a")!!))
    tapOn("a", "In an hour"); ask(); assertEquals(0, alarms().size); wake(at(60)); assertNull(card("a"))
  }

  @Test fun `in an hour, taken in by Aven, comes once and can be deleted there`() {
    val five = at(10); ask(asks("a", five)); wake(five); tapOn("a", "In an hour"); val six = at(60)
    val wait = provider.call("later", null, null)!!.getString("json")!!.let { JSONArray(it) }.getJSONObject(0); assertEquals(six.toString(), wait.getString("at"))
    fun takes(vararg list: JSONObject) { provider.call("asked", JSONObject().put("lang", "en").put("list", JSONArray(list.toList())).put("took", JSONArray().put(wait.getString("id"))).toString(), null); settle() }
    takes(asks("a", six)); assertEquals(listOf(ms(six)), alarms().map { it.triggerAtTime }); assertEquals("[]", provider.call("later", null, null)!!.getString("json"))
    wake(six); assertNotNull(card("a")); tapOn("a", "Done"); call("look"); assertNull("once", card("a")); assertEquals(0, alarms().size)
  }

  @Test fun `a reminder stands aside while the phone's clock is asked, and is on the minute again after`() {
    val then = at(30); ask(asks("a", then)); assertNotNull(alarms().single().alarmClockInfo)
    provider.call("aside", "1", null); settle(); assertEquals(ms(then), alarms().single().triggerAtTime); assertNull(alarms().single().alarmClockInfo)
    provider.call("aside", "0", null); settle(); assertEquals(ms(then), alarms().single().triggerAtTime); assertNotNull(alarms().single().alarmClockInfo)
  }

  // ── the alarm that wakes him ──────────────────────────
  private fun phoneAlarm(at: Instant?) {
    val am = app.getSystemService(AlarmManager::class.java); val pi = PendingIntent.getBroadcast(app, 77, Intent("clock.app"), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    if (at == null) am.cancel(pi) else am.setAlarmClock(AlarmManager.AlarmClockInfo(at.toEpochMilli(), clockPage()), pi)
  }
  /** The clock app's own page: made by another app than Aven. */
  private fun clockPage() = PendingIntent.getActivity(app, 78, Intent("clock.page"), PendingIntent.FLAG_IMMUTABLE).also { shadowOf(it).setCreatorPackage("com.clock") }
  /** Android knows whose an alarm is by the page it opens, so Aven needs one here. */
  private fun page() = android.content.ComponentName(app, "dev.aven2.core.Main").let { page ->
    shadowOf(app.packageManager).addActivityIfNotPresent(page)
    shadowOf(app.packageManager).addIntentFilterForActivity(page, android.content.IntentFilter(Intent.ACTION_MAIN).apply { addCategory(Intent.CATEGORY_LAUNCHER) })
    assertNotNull(Surfaces.openApp(app))
  }
  private fun wakes() = call("wakes")!!.let { (if (it.isNull("at")) null else it.getLong("at")) to it.getBoolean("hidden") }

  @Test fun `a rest in front of his alarm never reads as none set`() {
    page(); val seven = Instant.ofEpochMilli(Core.wall()).plus(8, ChronoUnit.HOURS)
    assertEquals(null to false, wakes())
    phoneAlarm(seven); assertEquals(seven.toEpochMilli() to false, wakes())
    adopt(); service(); tap(shown()!!, "Done"); assertNotNull(rest())
    assertEquals("seen before the rest", seven.toEpochMilli() to false, wakes())
    tap(shown()!!, "Skip"); assertNull(rest()); assertEquals("the question that comes in five minutes hides it too", seven.toEpochMilli() to false, wakes())
    provider.call("wakes", "forget", null); assertEquals("he has been in the clock since", null to true, wakes())
  }
  @Test fun `with none set, a rest makes it unknown, not none`() { page(); adopt(); service(); tap(shown()!!, "Done"); assertNotNull(rest()); assertEquals(null to true, wakes()) }
  @Test fun `a reminder stands aside for the look, and is on the minute again`() {
    page(); val seven = Instant.ofEpochMilli(Core.wall()).plus(8, ChronoUnit.HOURS); val then = at(30); ask(asks("a", then))
    assertEquals("none, and Aven knows it", null to false, wakes())
    phoneAlarm(seven); assertEquals(seven.toEpochMilli() to false, wakes())
    assertNotNull(alarms().single { it.triggerAtTime == ms(then) }.alarmClockInfo)
  }

  @Test fun `made 6 instead of 5, it comes at 6, and the card that is up goes`() {
    val five = at(10); val six = at(70)
    ask(asks("a", five)); ask(asks("a", six)); wake(five); assertNull(card("a")); wake(six); assertNotNull(card("a"))
    ask(asks("a", at(30))); assertNull("another time now", card("a")); wake(at(30)); assertNotNull(card("a"))
    ask(); assertNull("taken off", card("a"))
  }

  @Test fun `asked for late, five is not said at six, and a phone that was off says it with its time`() {
    ask(asks("a", at(-60))); assertNull(card("a")); assertEquals(0, alarms().size)
    val nine = at(30); ask(asks("a", at(-60)), asks("b", nine, "Call mum"))
    restart(3 * 3_600_000L); assertEquals("Call mum", title(card("b")!!)); assertTrue(text(card("b")!!)!!.startsWith("This was for ${nine.toLocalTime()}"))
    val old = at(30); ask(asks("c", old)); restart(26 * 3_600_000L); assertNull("more than a day old", card("c"))
  }

  @Test fun `after a workout finished on the lock screen, once for that workout`() {
    ask(after("s", 10)); adopt(); val s = service(); finish(); val then = at(10)
    assertEquals(listOf(ms(then)), alarms().map { it.triggerAtTime }.filter { it == ms(then) }); s.destroy()
    // Aven has it in history now, with an end some minutes earlier: still one card, at the time it was set for
    ask(asks("s@w1", at(-5), "Stretch")); assertNull(card("s")); wake(then); assertEquals("Stretch", title(card("s")!!))
    tapOn("s", "Done"); ask(asks("s@w1", at(-15), "Stretch")); assertNull(card("s"))
  }
  @Test fun `after every workout goes on, and one thrown away is none`() {
    ask(after("s", 0, every = true)); adopt()
    call("tell", JSONObject().put("requestId", "x").put("command", "workout.finish").put("source", "screen").put("workoutId", "w1").put("forRev", 1).put("params", JSONObject().put("how", "discarded"))); settle(); assertNull(card("s"))
    adopt("w2"); finish("w2"); assertNotNull(card("s")); tapOn("s", "Done"); adopt("w3"); finish("w3"); assertNotNull(card("s"))
  }

  @Test fun `it comes during a workout too, and leaves the workout's own card as it is`() {
    val at = at(5); ask(asks("a", at, "Tag kyllingen ud"), lang = "da"); adopt(); val s = service(); wake(at)
    assertEquals("Tag kyllingen ud", title(card("a")!!)); assertEquals(listOf("Færdig", "Om en time"), labels(card("a")!!)); assertNotNull(shown())
    assertNotEquals(card("a")!!.group, shown()!!.group); s.destroy()
  }

  // ── Done, +30 and Skip on the lock screen ──

  @Test fun `Done, +30 and Skip on the lock screen, with the app closed`() {
    assertEquals("accepted", adopt().getJSONObject("answer").getString("status"))
    val s = service()
    assertEquals("Bench press", title(shown()!!)); assertEquals("Warm-up · 40 kg × 8", text(shown()!!)); assertEquals(listOf("Done"), labels(shown()!!))

    tap(shown()!!, "Done")
    assertEquals("Set 1 · 80 kg × 8", text(shown()!!)); assertEquals(listOf("Done", "+30", "Skip"), labels(shown()!!))
    assertEquals(Rules.num(rest()!!.get("endsAtWall"))!!.toLong(), ends())
    assertEquals(listOf(ends()), alarms().map { it.alarmClockInfo!!.triggerTime })

    val was = ends()
    tap(shown()!!, "+30")
    assertEquals(was + 30_000, ends())
    assertEquals("one alarm, the new one", listOf(was + 30_000), alarms().map { it.alarmClockInfo!!.triggerTime })

    tap(shown()!!, "Skip")
    assertEquals("only the question in five minutes", listOf(Core.wall() + 300_000), alarms().map { it.alarmClockInfo!!.triggerTime })
    assertNull(rest()); assertEquals(listOf("Done"), labels(shown()!!))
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
    unlock(); adopt(); val s = service()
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

  /** The same place on the card once more, on whatever is drawn there by then. */
  private fun quick(label: String, afterMs: Long = 140) { pass(afterMs); shot(shown()!!.actions.first { it.title == label }.actionIntent) }
  private fun logged() = lines().count { it.getString("command") == "set.done" }

  @Test fun `a restless finger on Done logs one set in eight seconds, and only that one buzzes`() {
    adopt(); val s = service()
    tap(shown()!!, "Done"); assertTrue(shadowOf(vibrator).isVibrating)
    vibrator.cancel(); repeat(7) { quick("Done", 1_100) }
    assertEquals(1, logged()); assertEquals("Set 1 · 80 kg × 8", text(shown()!!)); assertFalse(shadowOf(vibrator).isVibrating)
    quick("Done", 400); assertEquals("then it is the next set, on the very button left out before", 2, logged()); assertTrue(shadowOf(vibrator).isVibrating)
    alarm(); assertFalse("over long before the rest is, whose buzz is Android's", shadowOf(vibrator).isVibrating)
    s.destroy()
  }

  @Test fun `Skip, then Done counts at once, but not a Skip that bounces`() {
    adopt(); val s = service()
    tap(shown()!!, "Done"); quick("Skip", 900); quick("Done"); assertEquals(1, logged())
    quick("Done", 500); assertEquals(2, logged())
    quick("+30", 900); quick("Done", 900); assertEquals("+30 in between doesn't make a set of it", 2, logged())
    s.destroy()
  }

  @Test fun `an old button's first answer, said again, doesn't hold up the next set`() {
    adopt(); val s = service(); val first = shown()!!
    tap(first, "Done"); vibrator.cancel()
    tap(first, "Done"); assertEquals(1, logged()); assertFalse(shadowOf(vibrator).isVibrating)
    quick("Done", 500); assertEquals(2, logged())
    s.destroy()
  }

  @Test fun `Done in a new workout right after the last one's counts`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    call("tell", JSONObject().put("requestId", "d1").put("command", "workout.finish").put("source", "screen").put("workoutId", "w1").put("forRev", state().getLong("rev")).put("params", JSONObject().put("how", "discarded"))); settle()
    adopt("w2"); service(); quick("Done", 500); assertEquals(1, lines().count { it.getString("command") == "set.done" && it.getString("workoutId") == "w2" })
    s.destroy()
  }

  @Test fun `two quick taps on the alert's Done log one set too`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); alarm()
    tap(alert()!!, "Done"); quick("Done"); assertEquals(2, logged())
    s.destroy()
  }

  @Test fun `Resume tapped twice doesn't log the set whose Done takes its place, and +30 twice is a minute`() {
    adopt { put("paused", true) }; val s = service()
    tap(shown()!!, "Resume"); quick("Done"); assertEquals(0, logged())
    tap(shown()!!, "Done"); val was = ends()
    quick("+30"); quick("+30"); assertEquals(was + 60_000, ends())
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

  @Test fun `two exercises in turn - the card and the alarm follow, done here or in the app`() {
    fun turns() = JSONArray().put(set("a1", "x0", "Bench press").put("restSec", 0)).put(set("b1", "x1", "Cable row", 70.0)).put(set("a2", "x0", "Bench press").put("restSec", 0)).put(set("b2", "x1", "Cable row", 70.0))
    assertEquals("accepted", adopt(sets = turns()).getJSONObject("answer").getString("status"))
    service()
    tap(shown()!!, "Done")
    assertNull(rest())
    assertTrue(title(shown()!!)!!.contains("Cable row") || text(shown()!!)!!.contains("Cable row"))
    tap(shown()!!, "Done")
    assertEquals("b1", rest()!!.getString("afterSetId"))
    alarm()
    assertNotNull(alert())
    // the rest of it is ticked in the app
    val sets = state().getJSONArray("sets")
    sets.getJSONObject(2).put("done", JSONObject().put("kg", 80).put("reps", 8).put("atWall", Core.wall()))
    assertEquals("accepted", adopt(sets = sets, forRev = state().getLong("rev"), more = { put("afterSeq", state().getLong("seq")) }).getJSONObject("answer").getString("status"))
    assertEquals("b2", Rules.nextSet(Rules.setsOf(state()))!!.getString("id"))
  }

  @Test fun `a broken state or line stops nothing - the next workout goes on the card, and the line says whose it is`() {
    adopt()
    service()
    tap(shown()!!, "Done")
    val s = Core.store(app)
    s.writableDatabase.execSQL("UPDATE lines SET line='{oops' WHERE workout_id='w1' AND seq=2")
    for (bad in listOf("{oops", "{\"kind\":\"aven.workout-core\",\"format\":${Rules.JOURNAL_FORMAT}}")) {
      s.setMeta("state", bad)
      val held = call("look")!!
      assertTrue(held.isNull("state"))
      assertTrue(lines().any { it.getString("workoutId") == "w1" && it.getLong("seq") == 2L && !it.has("command") })
    }
    assertEquals("accepted", adopt("w2").getJSONObject("answer").getString("status"))
    tap(shown()!!, "Done")
    assertEquals(120, rest()!!.getInt("totalSec"))
    assertEquals(2, lines().count { it.getString("workoutId") == "w2" })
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
    assertEquals(listOf("Resume"), labels(shown()!!)); assertEquals(listOf("Paused · Bench press", "Set 1 · 80 kg × 8", "Resume"), folded(shown()!!)); unlock(); assertEquals("Paused", small(shown()!!)); lock(); assertEquals(0, alarms().size)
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
    assertEquals("folded, one look says what happened and what is next", listOf("Rest over · Bench press", "Set 1 · 80 kg × 8", "Done"), folded(n))
    assertEquals("placed by its own moment, like the reminders", Core.wall().toDouble(), n.`when`.toDouble(), 2_000.0); assertEquals("0:00", clock(n.bigContentView))
    assertNotNull(n.bigContentView); assertNotNull(n.headsUpContentView); assertNull("not said twice", n.extras.getString(Notification.EXTRA_SUB_TEXT))
    assertEquals("it stays as long as the workout does", 2 * 3_600_000L - 120_000L, n.timeoutAfter)
    val channel = notifications.getNotificationChannel(n.channelId)
    assertEquals(AudioAttributes.USAGE_ALARM, channel.audioAttributes.usage); assertTrue(channel.shouldVibrate())
    assertFalse("Android buzzes it, not we", shadowOf(vibrator).isVibrating)
    notifications.cancel(Surfaces.ALERT)
    Core.restOver(app, rest()!!.getString("ticket"), "timer"); Core.repair(app, "app")
    assertNull("never twice", alert())
    s.destroy()
  }

  @Test fun `a wrong Done undone - the card counts the earlier rest again and it rings on time, and one that ran out meanwhile is quiet`() {
    fun undo() { call("tell", JSONObject().put("requestId", "u${Core.mono()}").put("command", "undo.last").put("source", "screen").put("workoutId", "w1").put("forRev", state().getLong("rev")).put("params", JSONObject())); settle() }
    adopt(); service()
    tap(shown()!!, "Done"); val first = ends()
    pass(12_000); tap(shown()!!, "Done"); assertTrue(ends() > first)
    pass(4_000); undo()
    assertEquals(first, ends()); assertEquals(1, alarms().size)
    pass(first - Core.wall()); alarm(); assertNotNull(alert())
    // that rest is over; Done, and undone long after its own end
    tap(alert()!!, "Done"); val second = Rules.num(rest()!!.get("endsAtWall"))!!.toLong()
    pass(second - Core.wall() - 10_000); tap(shown()!!, "Done"); pass(15_000); undo()
    assertEquals("settled", rest()!!.getString("phase")); assertNull(alert())
    assertTrue("only the reminder of a set that takes very long", alarms().all { it.triggerAtMs - Core.wall() > 60_000 })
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
    assertEquals("and the locked phone shows one card", Notification.VISIBILITY_SECRET, shown()!!.visibility)
    // swiped away: the next set and its Done are on the workout's own again, counting how far over he is
    val swiped = alert()!!.deleteIntent
    notifications.cancel(Surfaces.ALERT); shot(swiped)
    assertEquals(Surfaces.CH_WORKOUT, shown()!!.channelId); assertEquals("Set 1 · 80 kg × 8", text(shown()!!)); assertEquals(listOf("Done"), labels(shown()!!)); assertEquals(Notification.VISIBILITY_PUBLIC, shown()!!.visibility)
    assertEquals(listOf("Rest over · Bench press", "Set 1 · 80 kg × 8", "Done"), folded(shown()!!))
    unlock(); assertEquals(Rules.num(rest()!!.get("endsAtWall"))!!.toLong(), shown()!!.`when`); assertCountsUp(shown()!!)
    s.destroy()
  }

  @Test fun `on a phone with a live bar the workout stays in it at Rest over while he is on the phone, and is no second card when it is locked`() {
    Surfaces.live = { true }
    adopt(); val s = service(); tap(shown()!!, "Done"); unlock(); alarm()
    assertEquals("still out of the alert's group", Surfaces.CH_BEHIND, shown()!!.channelId); assertEquals(Notification.VISIBILITY_SECRET, shown()!!.visibility)
    assertEquals("Set 1 · 80 kg × 8", text(shown()!!)); assertEquals(listOf("Done"), labels(shown()!!)); assertCountsUp(shown()!!)
    lock(); assertLockedCard("Rest over · Bench press", "Done")
    remind(Nudge.AGAIN); assertEquals("Still resting?", title(alert()!!)); assertEquals("1 of 4 sets", text(shown()!!)); assertEquals(emptyList<String>(), labels(shown()!!))
    unlock(); assertOneCard("Done", "+2 min")
    s.destroy()
  }

  /** He unlocks the phone and is in another app; and locks it again. */
  private fun unlock() = phone(true, Intent.ACTION_SCREEN_ON, Intent.ACTION_USER_PRESENT)
  private fun lock() = phone(false, Intent.ACTION_SCREEN_OFF)
  private fun phone(open: Boolean, vararg says: String) {
    shadowOf(app.getSystemService(PowerManager::class.java)).turnScreenOn(open)
    shadowOf(app.getSystemService(KeyguardManager::class.java)).setKeyguardLocked(!open)
    says.forEach { app.sendBroadcast(Intent(it)); settle() }
  }
  private fun remind(step: Int) {
    val at = Nudge.steps(state(), 0.0).first { it.n == step }.at.toLong()
    pass(at - Core.wallNow()); Core.repair(app, "alarm"); settle()
  }
  /** Only the workout's own is left: one that stays, for every lock screen, with these buttons. */
  private fun assertOneCard(vararg buttons: String) {
    assertNull(alert()); val n = shown()!!
    assertEquals(Notification.VISIBILITY_PUBLIC, n.visibility); assertEquals(Surfaces.CH_WORKOUT, n.channelId); assertTrue(n.flags and Notification.FLAG_ONGOING_EVENT != 0)
    assertEquals(buttons.toList(), labels(n)); assertCountsUp(n)
  }
  /** The same on the locked phone: it stays too, and its first button is in sight without unfolding. Not in a live bar, which would take that away. */
  private fun assertLockedCard(says: String, vararg buttons: String) {
    assertNull(alert()); val n = shown()!!
    assertEquals(Notification.VISIBILITY_PUBLIC, n.visibility); assertEquals(Surfaces.CH_WORKOUT, n.channelId); assertTrue(n.flags and Notification.FLAG_ONGOING_EVENT != 0)
    assertEquals(buttons.toList(), labels(n)); assertEquals(buttons[0], folded(n)[2]); assertNull(few(n))
    assertEquals(says, left(n).takeIf { it.visibility == View.VISIBLE }?.text?.toString() ?: folded(n)[0])
    assertEquals(Core.wall().toDouble(), n.`when`.toDouble(), 2_000.0)
  }

  @Test fun `locked, Done is in sight from the first set to the last`() = lockedAllTheWay(false)
  @Test fun `and on a phone with a live bar, which has it back once he unlocks`() = lockedAllTheWay(true)
  private fun lockedAllTheWay(live: Boolean) {
    Surfaces.live = { live }; adopt(); val s = service()
    assertLockedCard("Bench press", "Done"); assertEquals("Warm-up · 40 kg × 8", folded(shown()!!)[1])
    unlock(); assertEquals(if (live) "40×8" else null, few(shown()!!)); lock()
    tap(shown()!!, "Done"); assertLockedCard("Rest 02:00 · Bench press", "Done", "+30", "Skip"); assertEquals("Set 1 · 80 kg × 8", folded(shown()!!)[1])
    unlock(); assertTrue(shown()!!.extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN))
    pass(30_000); lock(); assertLockedCard("Rest 01:30 · Bench press", "Done", "+30", "Skip")
    tap(shown()!!, "Skip"); assertLockedCard("Bench press", "Done")
    tap(shown()!!, "Done"); tap(shown()!!, "Skip"); tap(shown()!!, "Done"); tap(shown()!!, "Skip"); assertLockedCard("Cable row", "Done"); assertEquals("Set 1 · 70 kg × 10", folded(shown()!!)[1])
    tap(shown()!!, "Done"); assertLockedCard("Every set is done", "Finish")
    s.destroy()
  }

  @Test fun `a workout with nothing in it yet asks for the first exercise, open and locked`() {
    adopt(sets = JSONArray()); val s = service()
    assertEquals("Add your first exercise", title(shown()!!)); assertEquals("Push", text(shown()!!)); assertEquals(emptyList<String>(), labels(shown()!!))
    unlock(); assertEquals("Add your first exercise", title(shown()!!)); assertNull(alert())
    s.destroy()
  }

  @Test fun `an exercise with a percent sign in its name, and a phone that says it is unlocked a moment before it is`() {
    adopt(sets = JSONArray().put(set("a", "x0", "Squat 80%")).put(set("b", "x0", "Squat 80%"))); val s = service(); tap(shown()!!, "Done")
    assertLockedCard("Rest 02:00 · Squat 80%", "Done", "+30", "Skip")
    app.sendBroadcast(Intent(Intent.ACTION_USER_PRESENT)); settle(); assertLockedCard("Rest 02:00 · Squat 80%", "Done", "+30", "Skip")
    phone(true); shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(1)); assertTrue(shown()!!.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
    s.destroy()
  }

  @Test fun `unlocked for another song and locked again, the workout is still there with Done, at every reminder`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); alarm()
    unlock(); assertOneCard("Done"); lock(); assertLockedCard("Rest over · Bench press", "Done")
    remind(Nudge.AGAIN); assertEquals("Still resting?", title(alert()!!)); unlock(); assertOneCard("Done", "+2 min"); lock(); assertLockedCard("Still resting? · Bench press", "Done", "+2 min")
    remind(Nudge.ASK); assertEquals("Still training?", title(alert()!!)); unlock(); lock(); assertLockedCard("Still training? · Bench press", "Done", "+2 min", "Finish")
    tap(shown()!!, "Done"); assertEquals(listOf("Done", "+30", "Skip"), labels(shown()!!)); assertEquals(2, logged())
    s.destroy()
  }

  @Test fun `a rest that ends while he is on the phone leaves its card in the shade until he locks it`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); unlock(); alarm()
    assertNotNull(alert()); lock(); assertLockedCard("Rest over · Bench press", "Done")
    s.destroy()
  }

  @Test fun `a screen that lights and goes dark by itself takes nothing away`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); alarm()
    shadowOf(app.getSystemService(PowerManager::class.java)).turnScreenOn(true); app.sendBroadcast(Intent(Intent.ACTION_SCREEN_ON)); settle()
    lock(); assertNotNull(alert())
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
    inAven(true); vibrator.cancel(); alarm()
    assertNull(alert()); assertEquals("settled", rest()!!.getString("phase")); assertTrue("felt, not only heard", shadowOf(vibrator).isVibrating)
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

  // ── ten seconds left ──

  /** Its alarm goes off, this much late. */
  private fun soon(lateMs: Long = 0) {
    val a = almost().single(); val pi = a.operation!!
    pass(a.alarmClockInfo!!.triggerTime - Core.wall() + lateMs); vibrator.cancel()
    app.getSystemService(AlarmManager::class.java).cancel(pi)
    CoreReceiver().onReceive(app, shadowOf(pi).savedIntent); settle()
  }
  private fun buzzes() = shadowOf(vibrator).isVibrating

  @Test fun `one, two, three, four, told apart in a pocket by counting`() =
    assertEquals(listOf(1, 2, 3, 3, 4), listOf(Surfaces.SET_BUZZ, Surfaces.ALMOST_BUZZ, Surfaces.REST_BUZZ, Surfaces.GO_BUZZ, Surfaces.AGAIN_BUZZ).map { it.size / 2 })

  @Test fun `ten seconds before a rest ends it buzzes, once, with nothing to see, and again when the rest is made longer`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    assertEquals(ends() - 10_000, almost().single().alarmClockInfo!!.triggerTime); soon()
    assertTrue(buzzes()); assertNull(alert()); assertEquals("running", rest()!!.getString("phase")); assertEquals(0, almost().size)
    vibrator.cancel(); Core.repair(app, "app"); settle(); assertFalse(buzzes())
    tap(shown()!!, "+30"); assertEquals(ends() - 10_000, almost().single().alarmClockInfo!!.triggerTime); soon(); assertTrue(buzzes())
    alarm(); assertEquals("Rest over", title(alert()!!)); assertEquals(0, almost().size)
    s.destroy()
  }

  @Test fun `skipped, paused or finished, there is nothing left to say`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); assertEquals(1, almost().size)
    tap(shown()!!, "Skip"); assertEquals(0, almost().size)
    tap(shown()!!, "Done"); assertEquals(1, almost().size)
    call("tell", JSONObject().put("requestId", "p1").put("command", "workout.pause").put("source", "screen").put("workoutId", "w1").put("forRev", state().getLong("rev")).put("params", JSONObject())); settle()
    assertEquals(0, almost().size)
    tap(shown()!!, "Resume"); assertEquals(ends() - 10_000, almost().single().alarmClockInfo!!.triggerTime)
    s.destroy()
  }

  @Test fun `a rest under half a minute has only its end`() {
    adopt(sets = push().also { a -> (0 until a.length()).forEach { a.getJSONObject(it).put("restSec", 20) } }); val s = service()
    tap(shown()!!, "Done"); assertEquals(0, almost().size); assertEquals(1, alarms().size)
    s.destroy()
  }

  @Test fun `new numbers for the next set in those ten seconds don't say it again`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); soon(); vibrator.cancel(); pass(1_000)
    val r = rest()!!
    adopt(forRev = state().getLong("rev"), sets = JSONArray(state().getJSONArray("sets").toString()).also { it.getJSONObject(1).getJSONObject("plan").put("kg", 77.5) }) {
      put("rest", JSONObject().put("afterSetId", r.getString("afterSetId")).put("totalSec", r.get("totalSec")).put("endsAtWall", r.get("endsAtWall")))
    }
    assertEquals("Set 1 · 77.5 kg × 8", text(shown()!!)); assertFalse(buzzes()); assertEquals(0, almost().size)
    s.destroy()
  }

  @Test fun `the same in Aven and on silent, but not when he switched Rest over off, nor right on top of it`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); inAven(true); soon(); assertTrue(buzzes()); inAven(false)
    app.getSystemService(AudioManager::class.java).ringerMode = AudioManager.RINGER_MODE_SILENT
    tap(shown()!!, "+30"); soon(); assertTrue(buzzes())
    tap(shown()!!, "+30"); soon(lateMs = 7_000); assertFalse("three seconds before Rest over", buzzes())
    notifications.getNotificationChannel(Surfaces.CH_ALERT).importance = NotificationManager.IMPORTANCE_NONE
    tap(shown()!!, "+30"); soon(); assertFalse(buzzes())
    s.destroy()
  }

  @Test fun `with no exact alarm the service's own timer says it`() {
    ShadowAlarmManager.setCanScheduleExactAlarms(false)
    adopt(); val s = service(); tap(shown()!!, "Done")
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(108)); assertNull(Core.store(app).meta("almost"))
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofSeconds(4)); assertNotNull(Core.store(app).meta("almost"))
    s.destroy()
  }

  @Test fun `back in Aven the alert goes, a look at the lock screen leaves it`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); alarm()
    call("look"); assertNotNull(alert())
    inAven(true); call("look"); assertNull(alert())
    s.destroy()
  }

  @Test fun `its own alarm two minutes late still says Rest over, once, and much later it stays quiet`() {
    adopt(); val s = service()
    tap(shown()!!, "Done"); alarm(125_000); assertEquals("Rest over", title(alert()!!))
    assertEquals("the reminder counts from when he heard it", 120_000L, untilAlarm())
    tap(alert()!!, "Done"); alarm(900_000); assertNull(alert()); assertEquals("settled", rest()!!.getString("phase")); assertEquals(0, alarms().size)
    s.destroy()
  }

  // ── he is still talking ──

  /** The phone's next alarm goes off, on time or late. */
  private fun wake(lateMs: Long = 0) {
    val a = alarms().single(); val pi = a.operation!!
    pass(untilAlarm() + lateMs)
    app.getSystemService(AlarmManager::class.java).cancel(pi)
    shot(pi)
  }
  private fun untilAlarm() = alarms().single().alarmClockInfo!!.triggerTime - Core.wall()
  private fun assertCountsUp(n: Notification) {
    assertTrue(n.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER)); assertFalse(n.extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN))
  }
  /** The clock a card draws itself, or none. */
  private fun clock(v: RemoteViews) = v.apply(app, FrameLayout(app)).findViewById<Chronometer>(R.id.aven_next_over).takeIf { it.visibility == View.VISIBLE }
    ?.let { ((Core.mono() - it.base + 500) / 1000).let { s -> "${s / 60}:${"%02d".format(s % 60)}" } }
  /** When it was made, which Android keeps to itself. */
  private fun Notification.creationTime() = Notification::class.java.getField("creationTime").getLong(this)
  /** Rest over, and he does nothing. */
  private fun missed(sets: JSONArray = push()) = run { adopt(sets = sets); val s = service(); tap(shown()!!, "Done"); wake(); s }

  @Test fun `a missed rest is said once more after two minutes, asked about after five, and then it is quiet`() {
    val s = missed()
    assertEquals("Rest over", title(alert()!!)); assertEquals("long enough to do the set and tap Done", 120_000L, untilAlarm())
    wake()
    val again = alert()!!
    assertEquals("Still resting?", title(again)); assertEquals("Bench press · Set 1 · 80 kg × 8", text(again)); assertEquals(listOf("Done", "+2 min"), labels(again))
    // placed by its own moment, or it sinks under whatever came since the rest ended; the clock is in the card
    assertFalse(again.extras.getBoolean(Notification.EXTRA_SHOW_WHEN)); assertEquals(Core.wall().toDouble(), again.`when`.toDouble(), 2_000.0); assertNotEquals("or Android takes it for none", again.creationTime(), again.`when`)
    for (v in listOf(again.bigContentView, again.headsUpContentView)) assertEquals("2:00", clock(v)); assertNull("folded there is only room for Done", clock(again.contentView))
    assertEquals(listOf("Still resting? · Bench press", "Set 1 · 80 kg × 8", "Done"), folded(again))
    val channel = notifications.getNotificationChannel(again.channelId)
    assertEquals("on top of another app", NotificationManager.IMPORTANCE_HIGH, channel.importance); assertEquals(AudioAttributes.USAGE_ALARM, channel.audioAttributes.usage)
    assertTrue("a longer buzz than Rest over's", channel.vibrationPattern.sum() > Surfaces.REST_BUZZ.sum())
    assertEquals(180_000L, untilAlarm()); wake()
    assertEquals("Still training?", title(alert()!!)); assertEquals("Bench press · Set 1 · 80 kg × 8", text(alert()!!)); assertEquals(listOf("Done", "+2 min", "Finish"), labels(alert()!!))
    assertEquals(listOf("Still training? · Bench press", "Set 1 · 80 kg × 8", "Done"), folded(alert()!!))
    assertEquals("never again", 0, alarms().size)
    Core.repair(app, "app"); assertEquals(0, alarms().size); assertEquals("Still training?", title(alert()!!))
    s.destroy()
  }

  @Test fun `Done at any of the three logs the set and starts over with its rest`() {
    val s = missed(); wake(); tap(alert()!!, "Done")
    assertNull(alert()); assertEquals("only the rest's own alarm", 120_000L, untilAlarm())
    wake(); assertEquals("Rest over", title(alert()!!)); wake(); wake(); assertEquals("Still training?", title(alert()!!))
    tap(alert()!!, "Done"); assertEquals("Set 1 · 70 kg × 10", text(shown()!!)); assertNull(alert())
    s.destroy()
  }

  @Test fun `the machine is taken, two more minutes`() {
    val s = missed(); wake(); tap(alert()!!, "+2 min")
    assertNull(alert()); assertEquals("running", rest()!!.getString("phase")); assertEquals(120_000L, untilAlarm())
    wake(); assertEquals("Rest over", title(alert()!!)); assertEquals(120_000L, untilAlarm())
    s.destroy()
  }

  @Test fun `Finish on the question ends the workout at the last set, says so, and nothing rings after it`() {
    val s = missed(); wake(); wake(); val old = alert()!!; tap(old, "Finish")
    assertEquals("finished", state().getString("status")); assertNull(alert()); assertEquals(0, alarms().size)
    val effect = lines().last().getJSONObject("effect"); assertEquals("finished", effect.getString("ended")); assertEquals("lastSet", effect.getString("end"))
    val saved = shadowOf(notifications).getNotification(Surfaces.SAVED)
    assertEquals("Workout saved", title(saved)); assertEquals("Push · 1 of 4 sets", text(saved)); assertTrue(saved.timeoutAfter > 0)
    tap(old, "Done"); assertEquals("finished", state().getString("status"))
    s.destroy()
  }

  @Test fun `a set that takes long gets its time first, a run of twenty minutes too`() {
    val s = missed(push().put(1, set("s1", "x0", "Bench press", null).put("plan", JSONObject().put("durationSec", 1200))))
    assertEquals(120_000L + 1_200_000L, untilAlarm())
    s.destroy()
  }

  @Test fun `after Skip there is only the question, and none before the first set`() {
    adopt(); val s = service(); assertEquals("warming up is no forgotten set", 0, alarms().size)
    tap(shown()!!, "Done"); tap(shown()!!, "Skip")
    assertEquals(300_000L, untilAlarm()); wake()
    assertEquals("Still training?", title(alert()!!)); assertEquals("no rest to make longer", listOf("Done", "Finish"), labels(alert()!!)); assertEquals(0, alarms().size)
    WorkoutService.sync(app); settle(); assertNotNull("it stays", alert())
    s.destroy()
  }

  @Test fun `every set done and never finished, it asks once`() {
    adopt(sets = JSONArray().put(set("s1", "x0", "Bench press"))); val s = service(); tap(shown()!!, "Done")
    assertEquals(600_000L, untilAlarm()); wake()
    assertEquals("Every set is done", title(alert()!!)); assertEquals("Finish the workout?", text(alert()!!)); assertEquals(listOf("Finish"), labels(alert()!!)); assertEquals(0, alarms().size)
    s.destroy()
  }

  @Test fun `the last set done, the workout's own card has Finish at once, on the locked phone in sight, and a bounce of Done isn't one`() {
    adopt(sets = JSONArray().put(set("s1", "x0", "Bench press"))); val s = service(); lock(); tap(shown()!!, "Done")
    assertEquals(listOf("Finish"), labels(shown()!!)); assertLockedCard("Every set is done", "Finish")
    tap(shown()!!, "Finish"); assertEquals("a second after the last Done", "running", state().getString("status"))
    pass(3_000); tap(shown()!!, "Finish"); assertEquals("finished", state().getString("status")); assertNull(alert()); assertEquals(0, alarms().size)
    s.destroy()
    // and the next workout has its own card and its own first set
    adopt("w2"); val t = service(); assertEquals("Bench press", title(shown()!!)); assertTrue("Done" in labels(shown()!!))
    t.destroy()
  }

  @Test fun `paused, it leaves him alone`() {
    val s = missed(); adopt(forRev = 2, sets = JSONArray(state().getJSONArray("sets").toString())) { put("paused", true) }
    assertNull(alert()); assertEquals(0, alarms().size)
    s.destroy()
  }

  @Test fun `changing the workout in Aven is a sign of him, the reminder starts over`() {
    val s = missed(); pass(100_000)
    val r = rest()!!
    adopt(forRev = 2, sets = JSONArray(state().getJSONArray("sets").toString()).also { it.getJSONObject(1).getJSONObject("plan").put("kg", 77.5) }) {
      put("rest", JSONObject().put("afterSetId", r.getString("afterSetId")).put("totalSec", r.get("totalSec")).put("endsAtWall", r.get("endsAtWall")))
    }
    assertEquals(120_000L, untilAlarm()); wake(); assertEquals("Bench press · Set 1 · 77.5 kg × 8", text(alert()!!))
    s.destroy()
  }

  @Test fun `in Aven no card, and the question waits until he has left`() {
    val s = missed(); inAven(true); call("look"); assertNull(alert())
    wake(); assertNull(alert()); wake(); assertNull(alert())
    assertEquals(60_000L, untilAlarm()); inAven(false); wake()
    assertEquals("Still training?", title(alert()!!)); assertEquals(0, alarms().size)
    s.destroy()
  }

  @Test fun `half an hour busy in Aven, and the question still comes once he leaves`() {
    val s = missed(); inAven(true); call("look"); wake(); wake()
    repeat(30) { assertEquals(60_000L, untilAlarm()); wake() }
    assertNull(alert()); inAven(false); wake()
    assertEquals("Still training?", title(alert()!!)); assertEquals(0, alarms().size)
    s.destroy()
  }

  @Test fun `Rest over came late and then the clock is set, the reminder still counts from when he heard it`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); wake(125_000); assertEquals("Rest over", title(alert()!!))
    pass(30_000); setClock(3_600_000L); BootReceiver().onReceive(app, Intent(Intent.ACTION_TIME_CHANGED)); settle()
    assertEquals("Rest over", title(alert()!!)); assertEquals(90_000L, untilAlarm())
    s.destroy()
  }

  @Test fun `stopped before it is written down, a reminder is said rather than lost`() {
    val s = missed(); full("meta", "NEW.k='nudged'"); wake(); assertEquals("Still resting?", title(alert()!!))
    room(); Core.repair(app, "app"); assertEquals(180_000L, untilAlarm())
    s.destroy()
  }

  @Test fun `swiped away, the next one still comes`() {
    val s = missed(); val swiped = alert()!!.deleteIntent
    notifications.cancel(Surfaces.ALERT); shot(swiped); wake()
    assertEquals("Still resting?", title(alert()!!)); assertEquals(Surfaces.CH_BEHIND, shown()!!.channelId)
    s.destroy()
  }

  @Test fun `killed in between, no reminder is said twice and none is lost`() {
    var s = missed(); wake(); notifications.cancel(Surfaces.ALERT)
    s.destroy(); die(); Core.repair(app, "app"); s = service(); settle()
    assertNull("not again", alert()); wake(); assertEquals("Still training?", title(alert()!!))
    s.destroy()
  }

  @Test fun `the phone was off, one that is long past is left out and only the newest is said`() {
    val s = missed(); s.destroy(); restart(320_000)
    assertEquals("Still training?", title(alert()!!)); assertEquals(0, alarms().size)
  }

  @Test fun `reminders switched off in the phone's settings leave Rest over alone`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    notifications.getNotificationChannel(Surfaces.CH_AGAIN).importance = NotificationManager.IMPORTANCE_NONE
    wake(); assertEquals("Rest over", title(alert()!!)); wake(); wake(); assertEquals("Rest over", title(alert()!!)); assertFalse(shadowOf(vibrator).isVibrating)
    s.destroy()
  }

  @Test fun `with all notifications off one more buzz, and no question he can't see`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); shadowOf(notifications).setNotificationsEnabled(false)
    wake(); vibrator.cancel(); wake(); assertTrue(shadowOf(vibrator).isVibrating)
    vibrator.cancel(); wake(); assertFalse(shadowOf(vibrator).isVibrating)
    s.destroy()
  }

  @Test fun `the clock is set while he talks, the reminder keeps its time`() {
    val s = missed(); setClock(-3 * 3_600_000L); BootReceiver().onReceive(app, Intent(Intent.ACTION_TIME_CHANGED)); settle()
    assertEquals(120_000L, untilAlarm()); pass(5_000); setClock(6 * 3_600_000L); BootReceiver().onReceive(app, Intent(Intent.ACTION_TIME_CHANGED)); settle()
    assertEquals(115_000L, untilAlarm())
    s.destroy()
  }

  @Test fun `on the phone, Aven open, no tone into his ear`() {
    adopt(); val s = service(); tap(shown()!!, "Done"); inAven(true)
    app.getSystemService(AudioManager::class.java).mode = AudioManager.MODE_IN_CALL
    wake(); assertNull(alert()); assertTrue("a buzz in its place", shadowOf(vibrator).isVibrating)
    s.destroy()
  }

  @GraphicsMode(GraphicsMode.Mode.NATIVE) // real letters with a real width
  @Test fun `folded, a long exercise is cut and the weight and reps never are, in Danish and in big letters too`() {
    val name = "Barbell Romanian Deadlift"
    adopt(sets = JSONArray().put(set("a", "x0", name)).put(set("b", "x0", name, 102.5, 12))); val s = service(); tap(shown()!!, "Done"); val resting = state(); wake()
    for (lang in listOf("en", "da")) for (size in listOf(1f, 1.3f)) for (step in listOf(null, Nudge.OVER, Nudge.AGAIN, Nudge.ASK)) {
      RuntimeEnvironment.setFontScale(size)
      if (step == null) Ring.clear(app) // the rest still running, on the workout's own card
      val card = (if (step == null) Surfaces.build(app, resting.put("lang", lang)) else Surfaces.alert(app, state().put("lang", lang), step)).contentView.apply(app, FrameLayout(app))
      card.measure(View.MeasureSpec.makeMeasureSpec(CARD_WIDTH, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)); card.layout(0, 0, card.measuredWidth, card.measuredHeight)
      val drawn = listOf(if (step == null) R.id.aven_next_left else R.id.aven_next_title, R.id.aven_next_text, R.id.aven_next_done).map { card.findViewById<TextView>(it).layout }
      val at = "$lang, letters x $size, ${card.measuredHeight} high: " + drawn.map { it.text }
      assertEquals(at, listOf(0, 0), drawn.drop(1).map { it.getEllipsisCount(0) }); assertTrue(at, card.measuredHeight <= 48)
      if (size == 1f) assertEquals("$at, no smaller than it has to be", 14f, drawn[1].paint.textSize)
    }
    s.destroy()
  }

  @Test fun `without exact alarms the workout's own timer says the reminders on time and keeps the phone from sleeping until then`() {
    ShadowAlarmManager.setCanScheduleExactAlarms(false)
    adopt(); val s = service(); tap(shown()!!, "Done")
    fun timer(ms: Long) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms))
    fun awake() = ShadowPowerManager.getLatestWakeLock()!!.isHeld
    timer(120_000); assertEquals("Rest over", title(alert()!!)); assertTrue(awake())
    timer(120_000); assertEquals("Still resting?", title(alert()!!)); assertTrue(awake())
    timer(180_000); assertEquals("Still training?", title(alert()!!)); assertFalse("nothing more to wait for", awake())
    s.destroy()
  }

  @Test fun `the reminders in Danish`() {
    adopt { put("lang", "da") }; val s = service(); tap(shown()!!, "Færdig"); wake()
    assertEquals("Pausen er slut · Bench press", folded(alert()!!)[0]); wake()
    assertEquals("short, so the exercise fits behind it", "Stadig pause? · Bench press", folded(alert()!!)[0]); wake()
    assertEquals("Stadig i gang?", title(alert()!!)); assertEquals("Stadig i gang? · Bench press", folded(alert()!!)[0]); assertEquals(listOf("Færdig", "+2 min", "Afslut"), labels(alert()!!))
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
    val ends = ends()
    s.destroy(); restart(40_000)
    assertEquals(listOf(ends), alarms().map { it.alarmClockInfo!!.triggerTime })
    s = service()
    assertEquals(ends, ends()); tap(shown()!!, "Done")
    assertEquals(2, state().getJSONArray("sets").let { a -> (0 until a.length()).count { a.getJSONObject(it).has("done") } })
    s.destroy()
  }

  @Test fun `restarted long after the rest, it stays quiet`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    s.destroy(); restart(1_200_000)
    assertNull(alert()); assertEquals(0, alarms().size); assertEquals("settled", rest()!!.getString("phase"))
  }

  @Test fun `the clock is set three hours ahead in a rest, and it still ends after the same time`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    val left = ends() - Core.wall()
    setClock(3 * 3_600_000L); BootReceiver().onReceive(app, Intent(Intent.ACTION_TIME_CHANGED)); settle()
    assertEquals(left, ends() - Core.wall())
    assertEquals(left, alarms().single().alarmClockInfo!!.triggerTime - Core.wall())
    assertNotNull("not taken for a forgotten one", Core.open(app))
    s.destroy()
  }

  @Test fun `a clock set without a word is noticed with the next tap`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    setClock(-86_400_000); tap(shown()!!, "+30")
    assertEquals("half a minute more, a second later", 149_000L, ends() - Core.wall())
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

  @Test fun `a workout wholly in history is let go after some more, all but its last number`() {
    adopt(); val s = service(); tap(shown()!!, "Done")
    call("tell", JSONObject().put("requestId", "f").put("command", "workout.finish").put("source", "screen").put("workoutId", "w1").put("forRev", 2).put("params", JSONObject().put("how", "closed")))
    adopt("w2"); tap(shown()!!, "Done")
    call("recorded", JSONObject().put("workoutId", "w2").put("through", 2)); call("recorded", JSONObject().put("workoutId", "w1").put("through", 3))
    assertEquals("the watch may still take a Done back", 3, Core.store(app).lines("w1").length())
    val db = Core.store(app).writableDatabase
    for (i in 1..500) db.execSQL("INSERT INTO lines(workout_id, seq, line, recorded) VALUES('later', $i, '{}', 1)")
    Core.store(app).tidy("w2", Core.wall())
    assertEquals(1, Core.store(app).lines("w1").length()); assertEquals(3L, Core.store(app).lastSeq("w1")); assertEquals("the running one is kept whole", 2, Core.store(app).lines("w2").length())
    // Undo of the finish: the same workout again, its numbers never used twice
    call("tell", JSONObject().put("requestId", "g").put("command", "workout.finish").put("source", "screen").put("workoutId", "w2").put("forRev", 2).put("params", JSONObject().put("how", "closed")))
    adopt("w1"); assertEquals(4L, state().getLong("seq"))
    s.destroy()
  }
}
