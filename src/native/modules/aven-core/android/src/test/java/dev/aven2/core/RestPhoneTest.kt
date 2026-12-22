package dev.aven2.core

import android.app.ActivityManager
import android.app.ActivityManager.RunningAppProcessInfo
import android.app.AlarmManager
import android.app.Application
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.os.Looper
import android.os.PowerManager
import android.os.Vibrator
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
import java.time.Duration

/**
 * Rest.kt and RestService.kt on a pretend Android (Robolectric): the alarms, notifications and service calls they make.
 * Whether a real phone then wakes on time and is heard is docs/native-app.md's phone test. Run with the phone build:
 * `gradlew :aven-core:testDebugUnitTest`.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class RestPhoneTest {
  private val app get() = RuntimeEnvironment.getApplication()
  private val notifications get() = app.getSystemService(NotificationManager::class.java)
  private val vibrator get() = app.getSystemService(Vibrator::class.java)
  private fun alarms() = shadowOf(app.getSystemService(AlarmManager::class.java)).scheduledAlarms
  private fun over(): Notification? = shadowOf(notifications).getNotification(Rest.OVER)
  private fun settle() = shadowOf(Looper.getMainLooper()).idle()

  private fun rest(ms: Long, id: String = "a") = RestRules.read(JSONObject().put("id", id).put("endsAt", System.currentTimeMillis() + ms)
    .put("title", "Rest").put("over", "Rest over").put("next", "Bench press · Set 2 · 80 kg × 8"))!!
  private fun saved() = Rest.saved(app)!!
  private fun follow(rest: JSONObject?) { Rest.follow(app, rest); settle() }

  /** The app told a rest, its time has come, and its alarm goes off. */
  private fun ring(): JSONObject {
    follow(rest(120_000))
    val due = saved().put("endsAt", System.currentTimeMillis() - 100)
    Core.store(app).setMeta("rest", due.toString())
    CoreReceiver().onReceive(app, Intent(CoreReceiver.ALARM).putExtra("ticket", RestRules.ticket(due)))
    settle()
    return due
  }

  private fun inAven(yes: Boolean) {
    val process = RunningAppProcessInfo(app.packageName, 1, arrayOf(app.packageName))
    process.importance = if (yes) RunningAppProcessInfo.IMPORTANCE_FOREGROUND else RunningAppProcessInfo.IMPORTANCE_CACHED
    shadowOf(app.getSystemService(ActivityManager::class.java)).setProcesses(listOf(process))
    shadowOf(app.getSystemService(PowerManager::class.java)).turnScreenOn(yes)
    shadowOf(app.getSystemService(KeyguardManager::class.java)).setKeyguardLocked(!yes)
  }

  private fun service() = Robolectric.buildService(RestService::class.java, Intent()).create().startCommand(0, 1)

  /** Each test is a fresh process. */
  @Before fun start() {
    for ((type, field) in listOf(Core::class.java to "store", RestService::class.java to "instance")) type.getDeclaredField(field).apply { isAccessible = true }.set(null, null)
    ShadowAlarmManager.setCanScheduleExactAlarms(true)
    inAven(false)
  }

  @Test fun `a rest gets one alarm clock at its end, and the service`() {
    follow(rest(120_000))
    assertEquals(listOf(saved().getLong("endsAt")), alarms().map { it.alarmClockInfo!!.triggerTime })
    assertEquals(RestService::class.java.name, shadowOf(app).nextStartedService.component!!.className)
  }

  @Test fun `changed, replaced and told again, there is always one alarm, the newest`() {
    for (next in listOf(rest(120_000), rest(135_000), rest(60_000, "b"))) {
      follow(next); follow(next)
      assertEquals(listOf(next.getLong("endsAt")), alarms().map { it.alarmClockInfo!!.triggerTime })
    }
  }

  @Test fun `skipped, no alarm is left`() {
    follow(rest(120_000)); follow(null)
    assertEquals(0, alarms().size)
    assertNull(Rest.saved(app))
  }

  @Test fun `locked, it is a notification on the alarm volume with a buzz, once`() {
    val rest = ring()
    val n = over()!!
    assertEquals("Rest over", n.extras.getString(Notification.EXTRA_TITLE))
    assertEquals("Bench press · Set 2 · 80 kg × 8", n.extras.getString(Notification.EXTRA_TEXT))
    assertTrue("gone when the screen stops saying Go", n.timeoutAfter in RestRules.OVER_MS - 5_000 until RestRules.OVER_MS)
    val channel = notifications.getNotificationChannel(n.channelId)
    assertEquals(AudioAttributes.USAGE_ALARM, channel.audioAttributes.usage)
    assertTrue(channel.shouldVibrate())
    assertFalse("Android buzzes it, not we", shadowOf(vibrator).isVibrating)
    notifications.cancel(Rest.OVER)
    Rest.fired(app, RestRules.ticket(rest), "timer")
    assertNull(over())
  }

  @Test fun `in Aven, no notification over the screen`() {
    inAven(true); ring()
    assertNull(over())
    assertFalse(RestRules.running(saved()))
  }

  @Test fun `with notifications off it still buzzes`() {
    shadowOf(notifications).setNotificationsEnabled(false); ring()
    assertTrue(shadowOf(vibrator).isVibrating)
  }

  @Test fun `on silent it still buzzes`() {
    app.getSystemService(AudioManager::class.java).ringerMode = AudioManager.RINGER_MODE_SILENT; ring()
    assertTrue(shadowOf(vibrator).isVibrating)
  }

  @Test fun `back in Aven the alert goes, a look at the lock screen leaves it`() {
    val rest = ring()
    follow(rest); assertNotNull(over())
    inAven(true); follow(rest); assertNull(over())
  }

  @Test fun `the next rest takes the last alert away, locked or not`() {
    ring()
    follow(rest(60_000, "b"))
    assertNull(over())
  }

  @Test fun `just this alert switched off, nothing sounds or buzzes`() {
    Surfaces.restChannels(app)
    notifications.getNotificationChannel(Surfaces.CH_ALERT_ALARM).importance = NotificationManager.IMPORTANCE_NONE
    app.getSystemService(AudioManager::class.java).ringerMode = AudioManager.RINGER_MODE_SILENT
    ring()
    assertNull(over())
    assertFalse(shadowOf(vibrator).isVibrating)
  }

  @Test fun `after a restart the alarm is set again`() {
    follow(rest(120_000))
    Alarms.cancel(app, RestRules.ticket(saved()))
    BootReceiver().onReceive(app, Intent(Intent.ACTION_BOOT_COMPLETED)); settle()
    assertEquals(1, alarms().size)
  }

  @Test fun `an old rest's alarm says nothing`() {
    follow(rest(120_000))
    CoreReceiver().onReceive(app, Intent(CoreReceiver.ALARM).putExtra("ticket", "rest|a|1"))
    assertNull(over())
    assertTrue(RestRules.running(saved()))
  }

  @Test fun `the service counts down to the end, and goes with the rest`() {
    follow(rest(120_000))
    val s = service(); val shadow = shadowOf(s.get())
    assertEquals(Rest.COUNTDOWN, shadow.lastForegroundNotificationId)
    assertTrue(shadow.lastForegroundNotification.extras.getBoolean(Notification.EXTRA_CHRONOMETER_COUNT_DOWN))
    assertEquals(saved().getLong("endsAt"), shadow.lastForegroundNotification.`when`)
    follow(null)
    assertTrue(shadow.isForegroundStopped && shadow.isStoppedBySelf)
    s.destroy()
  }

  @Test fun `with no exact alarm, the service's own timer rings`() {
    ShadowAlarmManager.setCanScheduleExactAlarms(false)
    follow(rest(200))
    assertEquals(0, alarms().size)
    val s = service()
    Thread.sleep(250) // the rest's end is ordinary clock time
    shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(250))
    assertNotNull(over())
    assertTrue(shadowOf(s.get()).isStoppedBySelf)
    s.destroy()
  }

  @Test fun `started when the rest is already gone, the service shows itself first and leaves`() {
    val s = service()
    assertEquals(Rest.COUNTDOWN, shadowOf(s.get()).lastForegroundNotificationId)
    assertTrue(shadowOf(s.get()).isForegroundStopped && shadowOf(s.get()).isStoppedBySelf)
    s.destroy()
  }
}
