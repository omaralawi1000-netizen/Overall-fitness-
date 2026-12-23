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
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

/**
 * What the core shows: the open workout's notification (lock screen, and a Live Update where Android promotes it) and the
 * rest-over alert. Drawn from the core's saved state only (MASTER-PLAN.md 2.2), never from the app's screens.
 *
 * Android's plain style on purpose: how they look is Omar's to choose. One exception: the folded alert has its Done in sight.
 */
object Surfaces {
  const val WORKOUT = 1
  const val ALERT = 2
  /** Android keeps a channel as first made, so a change to it needs a new id (the first, "aven.workout", was a quiet one). */
  const val CH_WORKOUT = "aven.workout.2"
  /** Where the workout waits while the rest-over alert is up. Android folds two alerting notifications of one app into a
   *  group, so Done was two unfolds away on the OnePlus (23 Dec); a quiet one stays out of that group, and off the lock
   *  screen, where the alert already says it all. */
  const val CH_BEHIND = "aven.workout.behind"
  /** On the alarm volume, which is heard with the phone on vibrate too. Android keeps a channel's sound and buzz as first made; new ones need a new id. */
  const val CH_ALERT = "aven.rest-over.alarm"

  /** Rest over, long enough to feel through a pocket (old Aven's own pattern). */
  val REST_BUZZ = longArrayOf(0, 400, 120, 400, 120, 700)

  /** Test builds: every button drawn, by "rev/action", so a proof can tap one kept from an earlier state (S1a). */
  val drawn = java.util.concurrent.ConcurrentHashMap<String, PendingIntent>()

  /** Test builds: the countdown drawn standing still. Android can't list what is on a screen that changes every second, so a
   *  proof stops it while it looks for a button. */
  @Volatile var still = false

  fun channels(context: Context) {
    val nm = context.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CH_WORKOUT) == null) nm.createNotificationChannel(
      // Normal importance with no sound or buzz: Android 16 leaves every quiet (low) notification off the lock screen
      // unless its owner has turned "show silent notifications" on, and the workout must be there.
      NotificationChannel(CH_WORKOUT, "Workout", NotificationManager.IMPORTANCE_DEFAULT).apply {
        setShowBadge(false); lockscreenVisibility = Notification.VISIBILITY_PUBLIC; setSound(null, null); enableVibration(false)
      })
    if (nm.getNotificationChannel(CH_BEHIND) == null) nm.createNotificationChannel(
      NotificationChannel(CH_BEHIND, "Workout, while Rest over is showing", NotificationManager.IMPORTANCE_LOW).apply {
        setShowBadge(false); lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      })
    nm.deleteNotificationChannel("aven.workout")
    if (nm.getNotificationChannel(CH_ALERT) == null) nm.createNotificationChannel(NotificationChannel(CH_ALERT, "Rest over", NotificationManager.IMPORTANCE_HIGH).apply {
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      enableVibration(true)
      vibrationPattern = REST_BUZZ
      setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
    })
  }

  /** Ask for a Live Update. Android has this from 16's December 2025 update (36.1); on the first 16 the call isn't there
   *  and would crash the core. */
  private fun promote(b: Notification.Builder) {
    if (Build.VERSION.SDK_INT >= 36 && Build.VERSION.SDK_INT_FULL >= Build.VERSION_CODES_FULL.BAKLAVA_1) b.setRequestPromotedOngoing(true)
  }

  fun openApp(context: Context): PendingIntent? =
    context.packageManager.getLaunchIntentForPackage(context.packageName)?.let { PendingIntent.getActivity(context, 0, it, PendingIntent.FLAG_IMMUTABLE) }

  /**
   * One button, for this revision only. Its address names the workout, the revision and the action, so each
   * revision's buttons are distinct PendingIntents: Android can't quietly hand an old button the newest contents,
   * and an old button tapped later carries its old revision and is refused (MASTER-PLAN.md 2.2).
   */
  private fun button(context: Context, state: JSONObject, action: String, label: String, setId: String? = null): Notification.Action {
    val workoutId = state.getString("workoutId")
    val rev = state.getLong("rev")
    val intent = Intent(context, CoreReceiver::class.java).setAction(CoreReceiver.BUTTON)
      .setData(Uri.parse("aven-core://button/" + Uri.encode(workoutId) + "/$rev/$action"))
      .putExtra("workoutId", workoutId).putExtra("rev", rev).putExtra("action", action)
    if (setId != null) intent.putExtra("setId", setId)
    val pi = PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_IMMUTABLE)
    if (Core.doorOpen) drawn["$rev/$action"] = pi
    return action(context, label, pi)
  }

  private fun action(context: Context, label: String, pi: PendingIntent?) =
    Notification.Action.Builder(Icon.createWithResource(context, android.R.drawable.ic_media_play), label, pi).build()

  /** Done for the next set. One whose numbers aren't known yet can't be logged from here: that opens Aven, as a tick there opens the pad. */
  private fun done(context: Context, state: JSONObject, next: JSONObject): Notification.Action {
    val lang = Words.lang(state)
    return if (next.getJSONObject("plan").length() > 0) button(context, state, "done", Words.of(lang, "done"), next.getString("id"))
    else action(context, Words.of(lang, "open"), openApp(context))
  }

  private fun base(context: Context, channel: String) = Notification.Builder(context, channel)
    .setSmallIcon(R.drawable.aven_note)
    .setVisibility(Notification.VISIBILITY_PUBLIC)
    .setContentIntent(openApp(context))

  /** The open workout: the next set, the rest counting down (drawn by Android itself from the end time), and the buttons. */
  fun build(context: Context, state: JSONObject): Notification {
    channels(context)
    val lang = Words.lang(state)
    val next = Rules.nextSet(Rules.setsOf(state))
    val rest = state.optJSONObject("rest")
    // the alert has the next set and its Done: this one steps behind it and says how far the workout is
    val behind = Ring.up(context)
    val b = base(context, if (behind) CH_BEHIND else CH_WORKOUT).setOngoing(true).setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_WORKOUT).setShowWhen(false)
    if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    if (behind) return b.setContentTitle(state.getString("title")).setContentText(Words.progress(state)).build()
    if (next == null) b.setContentTitle(Words.of(lang, "allDone")).setContentText(state.getString("title"))
    else b.setContentTitle(next.getString("exercise")).setContentText(Words.set(state, next))
    if (state.opt("paused") == true) {
      b.setSubText(Words.of(lang, "paused")).addAction(button(context, state, "resume", Words.of(lang, "resume")))
    } else {
      val resting = rest?.getString("phase") == "running"
      if (resting) b.setSubText(Words.of(lang, "rest")).setWhen(Rules.num(rest!!.get("endsAtWall"))!!.toLong()).setShowWhen(true).setUsesChronometer(!still).setChronometerCountDown(!still)
      else if (rest != null) b.setSubText(Words.of(lang, "restOver"))
      if (next != null) b.addAction(done(context, state, next))
      if (resting) b.addAction(button(context, state, "add30", "+30")).addAction(button(context, state, "skip", Words.of(lang, "skip")))
    }
    promote(b)
    return b.build()
  }

  /** The next set in our own layout, with Done beside it or without (where Android draws the notification's buttons itself). */
  private fun next(context: Context, state: JSONObject, set: JSONObject, done: Notification.Action?) = RemoteViews(context.packageName, R.layout.aven_next).apply {
    setTextViewText(R.id.aven_next_title, set.getString("exercise"))
    setTextViewText(R.id.aven_next_text, Words.set(state, set))
    if (done == null) setViewVisibility(R.id.aven_next_done, View.GONE)
    else { setTextViewText(R.id.aven_next_done, done.title); setOnClickPendingIntent(R.id.aven_next_done, done.actionIntent) }
  }

  /** The rest is over: the next set, counting up how far over, for as long as the workout screen counts it (RestBar.tsx). */
  fun alert(context: Context, state: JSONObject): Notification {
    channels(context)
    val rest = state.getJSONObject("rest")
    val b = base(context, CH_ALERT)
      .setContentTitle(Words.of(Words.lang(state), "restOver"))
      .setContentText(Words.next(state))
      .setCategory(Notification.CATEGORY_ALARM)
      .setAutoCancel(true)
      .setDeleteIntent(PendingIntent.getBroadcast(context, 0, Intent(context, CoreReceiver::class.java).setAction(CoreReceiver.ALERT_GONE)
        .setData(Uri.parse("aven-core://alert/" + Uri.encode(rest.getString("ticket")))).putExtra("ticket", rest.getString("ticket")), PendingIntent.FLAG_IMMUTABLE))
      .setWhen(Rules.num(rest.get("endsAtWall"))!!.toLong()).setShowWhen(true).setUsesChronometer(!still)
      .setTimeoutAfter((Rules.num(rest.get("endsAtMono"))!!.toLong() + Core.OVER_MS - Core.mono()).coerceAtLeast(1))
    Rules.nextSet(Rules.setsOf(state))?.let {
      val done = done(context, state, it)
      // folded, as a locked phone shows it, Android hides the buttons: Done stands beside the set there, one press and no
      // unfolding (OnePlus, 23 Dec). Unfolded and as a pop-up the button below is enough. A watch reads the plain words above.
      b.addAction(done).setSubText(Words.of(Words.lang(state), "restOver")).setStyle(Notification.DecoratedCustomViewStyle())
        .setCustomContentView(next(context, state, it, done)).setCustomBigContentView(next(context, state, it, null)).setCustomHeadsUpContentView(next(context, state, it, null))
    }
    return b.build()
  }

  /** Shown for the moment it takes a service with nothing to show to leave again (WorkoutService). */
  fun leaving(context: Context): Notification {
    channels(context)
    return base(context, CH_WORKOUT).build()
  }
}
