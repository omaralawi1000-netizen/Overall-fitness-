package dev.aven2.core

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import org.json.JSONObject

/**
 * What the core shows: the running workout's notification (lock screen, and a Live Update where Android promotes it),
 * the rest-over alert, and the service that keeps the core alive while a workout runs. Drawn from the core's saved
 * state only (MASTER-PLAN.md 2.2), never from the app's screens.
 *
 * Plain on purpose: the look of these is Stage 1's work. Stage 0 proves the buttons, the order and the timing.
 */
object Surfaces {
  const val WORKOUT = 1
  private const val ALERT = 2
  /** Android keeps a channel as first made, so a change to it needs a new id (the first, "aven.workout", was a quiet one). */
  const val CH_WORKOUT = "aven.workout.2"
  private const val CH_ALERT = "aven.rest-over"
  const val CH_ALERT_ALARM = "aven.rest-over.alarm"

  /** Rest over, long enough to feel through a pocket (old Aven's own pattern). */
  val REST_BUZZ = longArrayOf(0, 400, 120, 400, 120, 700)

  /** Test builds: every button drawn, by "rev/action", so a proof can tap one kept from an earlier state (S1a). */
  val drawn = java.util.concurrent.ConcurrentHashMap<String, PendingIntent>()

  fun channels(context: Context) {
    restChannels(context)
    val nm = context.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CH_ALERT) == null) nm.createNotificationChannel(alertChannel(CH_ALERT, "Rest over (notification sound)", AudioAttributes.USAGE_NOTIFICATION_EVENT, longArrayOf(0, 250, 120, 250)))
  }

  /** What the workout screen's rest needs (Rest.kt): the quiet countdown, and the rest-over on the alarm volume, which is
   *  heard with the phone on vibrate too. Android keeps a channel's sound and buzz as first made; new ones need a new id. */
  fun restChannels(context: Context) {
    val nm = context.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CH_WORKOUT) == null) nm.createNotificationChannel(
      // Normal importance with no sound or buzz: Android 16 leaves every quiet (low) notification off the lock screen
      // unless its owner has turned "show silent notifications" on, and the workout must be there.
      NotificationChannel(CH_WORKOUT, "Workout", NotificationManager.IMPORTANCE_DEFAULT).apply {
        setShowBadge(false); lockscreenVisibility = Notification.VISIBILITY_PUBLIC; setSound(null, null); enableVibration(false)
      })
    nm.deleteNotificationChannel("aven.workout")
    if (nm.getNotificationChannel(CH_ALERT_ALARM) == null) nm.createNotificationChannel(alertChannel(CH_ALERT_ALARM, "Rest over", AudioAttributes.USAGE_ALARM, REST_BUZZ))
  }

  private fun alertChannel(id: String, name: String, usage: Int, buzz: LongArray) = NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH).apply {
    lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    enableVibration(true)
    vibrationPattern = buzz
    setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), AudioAttributes.Builder().setUsage(usage).build())
  }

  /** Draw the state: the service and its notification while a workout runs, nothing once it is finished. */
  fun show(context: Context, state: JSONObject?) {
    if (state == null || state.getString("status") != "running") {
      context.getSystemService(NotificationManager::class.java).cancel(WORKOUT)
      context.stopService(Intent(context, WorkoutService::class.java))
      return
    }
    WorkoutService.ensure(context, state)
  }

  /** Ask for a Live Update. Android has this from 16's December 2025 update (36.1); on the first 16 the call isn't there
   *  and would crash the core. */
  fun promote(b: Notification.Builder) {
    if (Build.VERSION.SDK_INT >= 36 && Build.VERSION.SDK_INT_FULL >= Build.VERSION_CODES_FULL.BAKLAVA_1) b.setRequestPromotedOngoing(true)
  }

  fun openApp(context: Context): PendingIntent? =
    context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE) }

  /**
   * One button, for this revision only. Its address names the workout, the revision and the action, so each
   * revision's buttons are distinct PendingIntents: Android can't quietly hand an old button the newest contents,
   * and an old button tapped later carries its old revision and is refused (MASTER-PLAN.md 2.2).
   */
  private fun button(context: Context, state: JSONObject, action: String, label: String, extra: (Intent) -> Unit = {}): Notification.Action {
    val workoutId = state.getString("workoutId")
    val rev = state.getLong("rev")
    val intent = Intent(context, CoreReceiver::class.java).setAction(CoreReceiver.BUTTON)
      .setData(Uri.parse("aven-core://button/" + Uri.encode(workoutId) + "/$rev/$action"))
      .putExtra("workoutId", workoutId).putExtra("rev", rev).putExtra("action", action)
    extra(intent)
    val pi = PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE)
    if (Core.doorOpen) drawn["$rev/$action"] = pi
    return Notification.Action.Builder(Icon.createWithResource(context, android.R.drawable.ic_media_play), label, pi).build()
  }

  private fun numbers(plan: JSONObject?): String {
    plan ?: return ""
    val parts = ArrayList<String>()
    Rules.num(plan.opt("kg"))?.let { parts += "${fmt(it)} kg" }
    Rules.num(plan.opt("reps"))?.let { parts += "${fmt(it)} reps" }
    Rules.num(plan.opt("durationSec"))?.let { parts += "${fmt(it)} s" }
    Rules.num(plan.opt("distanceM"))?.let { parts += "${fmt(it)} m" }
    return parts.joinToString(" × ")
  }

  private fun fmt(d: Double) = if (d == Math.floor(d)) d.toLong().toString() else d.toString()

  fun build(context: Context, state: JSONObject): Notification {
    channels(context)
    val sets = state.getJSONArray("sets")
    val all = (0 until sets.length()).map { sets.getJSONObject(it) }
    val next = all.firstOrNull { !it.has("done") }
    val rest = state.optJSONObject("rest")
    val b = Notification.Builder(context, CH_WORKOUT)
      .setSmallIcon(context.applicationInfo.icon)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(Notification.CATEGORY_WORKOUT)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setContentIntent(openApp(context))
    if (next == null) {
      b.setContentTitle(state.getString("title")).setContentText("All sets done")
    } else {
      val i = all.indexOf(next) + 1
      b.setContentTitle("${next.getString("exercise")} · set $i of ${all.size}").setContentText(numbers(next.optJSONObject("plan")))
    }
    if (rest != null && rest.getString("phase") == "running") {
      b.setWhen(Rules.num(rest.get("endsAtWall"))!!.toLong()).setShowWhen(true).setUsesChronometer(true).setChronometerCountDown(true)
      b.setSubText("Rest")
    } else if (rest != null) {
      b.setSubText("Rest over")
    }
    if (next != null) b.addAction(button(context, state, "done", "Done") { it.putExtra("setId", next.getString("id")) })
    if (rest != null && rest.getString("phase") == "running") {
      b.addAction(button(context, state, "add30", "+30"))
      b.addAction(button(context, state, "skip", "Skip"))
    }
    promote(b)
    return b.build()
  }

  /**
   * The rest is over: Android is asked to sound and buzz, by his own notification settings. Test builds can try two
   * things in his phone slot (the door's `alertTry`): the alarm stream instead of the notification sound, and a Done
   * for the next set on the alert itself, which is the one notification that reaches his watch.
   */
  fun alert(context: Context, state: JSONObject?) {
    channels(context)
    val trial = if (Core.doorOpen) Core.store(context).meta("alertTry")?.let { runCatching { JSONObject(it) }.getOrNull() } else null
    val b = Notification.Builder(context, if (trial?.optString("sound") == "alarm") CH_ALERT_ALARM else CH_ALERT)
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle("Rest over")
      .setCategory(Notification.CATEGORY_ALARM)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setTimeoutAfter(15_000)
      .setAutoCancel(true)
      .setContentIntent(openApp(context))
    if (trial?.optBoolean("done") == true && state != null) {
      val sets = state.getJSONArray("sets")
      (0 until sets.length()).map { sets.getJSONObject(it) }.firstOrNull { !it.has("done") }?.let { next ->
        b.addAction(button(context, state, "done", "Done") { it.putExtra("setId", next.getString("id")) })
      }
    }
    context.getSystemService(NotificationManager::class.java).notify(ALERT, b.build())
  }

  /** After a phone restart: the workout is kept, but its rest can't be timed. */
  fun paused(context: Context, state: JSONObject) {
    channels(context)
    val n = Notification.Builder(context, CH_WORKOUT)
      .setSmallIcon(context.applicationInfo.icon)
      .setContentTitle("Workout paused")
      .setContentText("${state.getString("title")}: tap to continue")
      .setContentIntent(openApp(context))
      .setAutoCancel(true)
      .build()
    context.getSystemService(NotificationManager::class.java).notify(WORKOUT, n)
  }
}
