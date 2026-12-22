package dev.aven2.core

import android.app.ActivityManager
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.Ringtone
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import org.json.JSONObject

/**
 * The workout screen's rest, told to the phone, so its end is heard and felt with the phone locked and the app closed
 * (docs/workout.md, "When the phone is locked").
 *
 * The app's own saved workout stays the one truth: the app says which rest is running (`follow`, from
 * src/native/data/restAlert.ts) every time that changes, and this only waits and rings. It writes no journal lines and
 * never touches a workout, so it can't disagree with one. It uses the pieces proven in Stage 0 (Alarms, a foreground
 * service in the core's process, the notification channels). When the workout itself moves onto the core (Core.kt), the
 * core's own rest takes over and this goes.
 */
object Rest {
  const val COUNTDOWN = 3
  const val OVER = 4

  private fun now() = System.currentTimeMillis()
  fun saved(context: Context): JSONObject? = Core.store(context).meta("rest")?.let { runCatching { JSONObject(it) }.getOrNull() }
  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  /** The app: this rest is running now (null: none). Safe to say twice. */
  @Synchronized
  fun follow(context: Context, asked: JSONObject?) {
    val saved = saved(context)
    val another = saved == null || asked == null || RestRules.ticket(saved) != RestRules.ticket(asked)
    // the last alert goes when another rest (or none) runs, or when he is back in Aven and sees for himself that this one
    // is over (a look at the lock screen is not that)
    if (another || inFront(context)) manager(context).cancel(OVER)
    val step = RestRules.follow(saved, asked, now())
    take(context, step, "app")
  }

  /** Its alarm, or the service's own timer. Whichever is second finds it over already. */
  @Synchronized
  fun fired(context: Context, ticket: String, by: String) {
    val saved = saved(context)
    if (saved == null || RestRules.ticket(saved) != ticket) { Core.log(context, "$by for an old rest: ignored"); return }
    take(context, RestRules.due(saved, now(), RestRules.OVER_MS), by)
  }

  /** A way back in that knows nothing (the phone started, the app was updated, Android restarted the service). */
  @Synchronized
  fun wake(context: Context, why: String, lateMs: Long = RestRules.LATE_MS) = take(context, RestRules.due(saved(context), now(), lateMs), why)

  /**
   * One step. The new alarm is armed before the rest is saved and the old one cancelled after, and it rings before it is
   * saved as rung: a crash in between can ring twice, never not at all.
   */
  private fun take(context: Context, step: RestRules.Step, why: String) {
    val store = Core.store(context)
    val old = saved(context)?.let { RestRules.ticket(it) }
    val rest = step.rest
    if (step.act == RestRules.Act.WAIT) {
      val endsAt = rest!!.getLong("endsAt")
      Alarms.arm(context, RestRules.ticket(rest), Core.mono() + (endsAt - now()), endsAt)
    }
    if (step.act == RestRules.Act.RING) ring(context, rest!!)
    if (step.act != RestRules.Act.NOTHING) Core.log(context, "rest ($why): ${step.act.name.lowercase()} ${RestRules.ticket(rest!!)}, ${rest.getLong("endsAt") - now()} ms left")
    store.setMeta("rest", rest?.toString())
    if (old != null && (step.act != RestRules.Act.WAIT || old != RestRules.ticket(rest!!))) Alarms.cancel(context, old)
    RestService.sync(context)
  }

  // ── ringing ──

  /**
   * In Aven with the screen on, the workout already shows "Go" and taps the finger, so there is only the tone. Anywhere
   * else (locked, another app, Aven closed) it is a notification: the tone on the alarm volume, so it is heard with the
   * phone on vibrate and over music, which dips for it, plus a buzz.
   */
  private fun ring(context: Context, rest: JSONObject) {
    Surfaces.restChannels(context)
    val allowed = manager(context).areNotificationsEnabled()
    val alert = manager(context).getNotificationChannel(Surfaces.CH_ALERT_ALARM)
    if (allowed && alert.importance == NotificationManager.IMPORTANCE_NONE) {
      Core.log(context, "rest over: he switched just this alert off") // his choice in the phone's settings: no tone, no buzz
      return
    }
    if (inFront(context)) {
      // the sound he has on this alert in the phone's settings, if any
      val sound = alert.sound.takeIf { alert.importance >= NotificationManager.IMPORTANCE_DEFAULT }
      Core.log(context, "rest over: in Aven, ${if (sound == null) "no sound" else "tone only"}")
      if (sound != null) tone(context.applicationContext, sound)
      return
    }
    manager(context).notify(OVER, overNotification(context, rest))
    val silent = context.getSystemService(AudioManager::class.java).ringerMode == AudioManager.RINGER_MODE_SILENT
    // the two cases where Android leaves out a notification's buzz
    if (!allowed || silent) buzz(context)
    Core.log(context, "rest over: asked Android to alert (notifications ${if (allowed) "on" else "OFF"}, ringer ${if (silent) "silent" else "not silent"})")
  }

  private fun inFront(context: Context): Boolean {
    val app = context.getSystemService(ActivityManager::class.java).runningAppProcesses?.firstOrNull { it.processName == context.packageName }
    return app?.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND
      && context.getSystemService(PowerManager::class.java).isInteractive
      && !context.getSystemService(KeyguardManager::class.java).isKeyguardLocked
  }

  private var playing: Ringtone? = null // kept until the next one: a tone nobody holds can stop halfway

  private fun tone(context: Context, uri: Uri) {
    val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    val audio = context.getSystemService(AudioManager::class.java)
    val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(attributes).build()
    try {
      val sound = RingtoneManager.getRingtone(context, uri) ?: return
      sound.audioAttributes = attributes
      audio.requestAudioFocus(focus)
      playing?.stop()
      playing = sound
      sound.play()
    } catch (e: Exception) {
      Core.log(context, "tone failed: ${e.javaClass.simpleName}: ${e.message}")
    } finally {
      Handler(Looper.getMainLooper()).postDelayed({ audio.abandonAudioFocusRequest(focus) }, 2_000)
    }
  }

  private fun buzz(context: Context) {
    val vibrator = context.getSystemService(Vibrator::class.java) ?: return
    val effect = VibrationEffect.createWaveform(Surfaces.REST_BUZZ, -1)
    if (Build.VERSION.SDK_INT >= 33) vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
    else @Suppress("DEPRECATION") vibrator.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
  }

  // ── the two notifications: Android's plain style until Omar picks a look ──

  private fun base(context: Context, channel: String, rest: JSONObject, title: String) = Notification.Builder(context, channel)
    .setSmallIcon(context.applicationInfo.icon)
    .setContentTitle(rest.optString(title))
    .setContentText(rest.optString("next"))
    .setVisibility(Notification.VISIBILITY_PUBLIC)
    .setContentIntent(Surfaces.openApp(context))
    .setWhen(rest.getLong("endsAt")).setShowWhen(true).setUsesChronometer(true)

  /** The countdown, drawn by Android itself from the end time. */
  fun countdown(context: Context, rest: JSONObject): Notification {
    Surfaces.restChannels(context)
    val b = base(context, Surfaces.CH_WORKOUT, rest, "title")
      .setChronometerCountDown(true)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(Notification.CATEGORY_WORKOUT)
    if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    Surfaces.promote(b)
    return b.build()
  }

  /** Rest over, counting up how far, until he is back in Aven, or for as long as the workout screen counts it. */
  private fun overNotification(context: Context, rest: JSONObject): Notification = base(context, Surfaces.CH_ALERT_ALARM, rest, "over")
    .setCategory(Notification.CATEGORY_ALARM)
    .setAutoCancel(true)
    .setTimeoutAfter((rest.getLong("endsAt") + RestRules.OVER_MS - now()).coerceAtLeast(1))
    .build()
}
