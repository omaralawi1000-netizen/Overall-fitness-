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
import android.os.Bundle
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
  const val SAVED = 3
  const val TRAIN = 4
  /** Each with its reminder's id as its tag, so they stand side by side. */
  const val ASKED = 5
  /** Android keeps a channel as first made, so a change to it needs a new id (the first, "aven.workout", was a quiet one). */
  const val CH_WORKOUT = "aven.workout.2"
  /** Where the workout waits while the rest-over alert is up. Android folds two alerting notifications of one app into a
   *  group, so Done was two unfolds away on the OnePlus (23 Dec); a quiet one stays out of that group, and off the lock
   *  screen, where the alert already says it all. Being quiet doesn't keep it out of the live bar. */
  const val CH_BEHIND = "aven.workout.behind"
  /** On the alarm volume, which is heard with the phone on vibrate too. Android keeps a channel's sound and buzz as first made; new ones need a new id. */
  const val CH_ALERT = "aven.rest-over.alarm"
  /** The reminders after a missed rest: a kind of their own, so he can switch them off in the phone's settings and keep Rest over. */
  const val CH_AGAIN = "aven.rest-missed.alarm"
  /** Time to train: an ordinary notification with the phone's own sound, to switch off by itself in its settings. */
  const val CH_TRAIN = "aven.train"
  /** What he asked to be reminded of. */
  const val CH_ASKED = "aven.reminders"
  fun channel(step: Int) = if (step == Nudge.OVER) CH_ALERT else CH_AGAIN

  /** The three of a rest count one, two, three, so a pocket is enough: a set counted, ten seconds left, go. */
  val SET_BUZZ = longArrayOf(0, 45)
  val ALMOST_BUZZ = longArrayOf(0, 90, 110, 90)
  /** Rest over, long enough to feel through a pocket (old Aven's own pattern). */
  val REST_BUZZ = longArrayOf(0, 400, 120, 400, 120, 700)
  /** The same three, shorter, for the phone that is on and showing Aven: often in his hand. */
  val GO_BUZZ = longArrayOf(0, 140, 90, 140, 90, 260)
  /** A missed one, longer: four slow ones. */
  val AGAIN_BUZZ = longArrayOf(0, 700, 200, 700, 200, 700, 200, 1000)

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
    if (nm.getNotificationChannel(CH_TRAIN) == null) nm.createNotificationChannel(
      NotificationChannel(CH_TRAIN, "Time to train", NotificationManager.IMPORTANCE_HIGH).apply { lockscreenVisibility = Notification.VISIBILITY_PUBLIC })
    if (nm.getNotificationChannel(CH_ASKED) == null) nm.createNotificationChannel(NotificationChannel(CH_ASKED, "Your reminders", NotificationManager.IMPORTANCE_HIGH))
    nm.deleteNotificationChannel("aven.workout")
    for ((id, name, buzz) in listOf(Triple(CH_ALERT, "Rest over", REST_BUZZ), Triple(CH_AGAIN, "Reminder when you missed it", AGAIN_BUZZ)))
      if (nm.getNotificationChannel(id) == null) nm.createNotificationChannel(NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH).apply {
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      enableVibration(true)
      vibrationPattern = buzz
      setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION), AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
    })
  }

  /** Android 16 has the live bar from its first version on (36.0, what the OnePlus says it is; 23 Dec). */
  private fun canPromote() = Build.VERSION.SDK_INT >= 36
  /** Ask for the live bar. The call for it came with 36.1 and would crash the core on 36.0, so the request goes in as what that call
   *  writes. The very first 16.0 knows no request and takes a coloured notification for one, which every later one refuses: the
   *  phone itself says whether what we made will do. */
  private fun promoted(context: Context, b: Notification.Builder): Notification {
    if (!canPromote()) return b.build()
    val n = b.addExtras(Bundle().apply { putBoolean("android.requestPromotedOngoing", true) }).build()
    return if (n.hasPromotableCharacteristics() || !live(context)) n else b.setColorized(true).build()
  }

  /** The workout has a place of its own on this phone: the live bar, and on a Samsung the Now Bar (docs/native-app.md). */
  internal var live: (Context) -> Boolean = { canPromote() && it.getSystemService(NotificationManager::class.java).canPostPromotedNotifications() }

  /** A OnePlus's live bar has rules of its own (seen 23 Dec): closed it shows the title and no clock, opened it leaves the text out. */
  internal var onePlus: () -> Boolean = { Build.MANUFACTURER.equals("OnePlus", ignoreCase = true) }

  /** The time left, for a live bar that draws no clock itself: the end of the rest, or null when there is nothing to say (WorkoutService).
   *  Locked, the card has a clock of its own (`build`). */
  fun countsLeft(context: Context, state: JSONObject): Long? =
    state.optJSONObject("rest")?.takeIf { it.getString("phase") == "running" && state.opt("paused") != true && onePlus() && live(context) && Ring.unlocked(context) }
      ?.let { Rules.num(it.get("endsAtMono"))!!.toLong() }

  /** The few letters beside the sign in a closed live bar. Other phones draw the running clock there themselves. */
  private fun short(context: Context, state: JSONObject, next: JSONObject?): String? {
    val lang = Words.lang(state)
    val left = countsLeft(context, state)
    return when {
      state.opt("paused") == true -> Words.of(lang, "paused")
      left != null -> Words.left(left - Core.mono())
      state.optJSONObject("rest") != null -> if (onePlus()) Words.of(lang, "go") else null
      else -> next?.let { Words.tiny(it.getJSONObject("plan"), state.optString("unit", "kg"), lang) }
    }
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
    return action(context, label, pi, when (action) {
      "done", "finish" -> R.drawable.aven_done
      "add30", "more" -> R.drawable.aven_more
      "skip" -> R.drawable.aven_skip
      else -> R.drawable.aven_go
    })
  }

  /** The sign is drawn beside the word in a OnePlus's live bar and on a watch; other phones show the word alone. */
  private fun action(context: Context, label: String, pi: PendingIntent?, sign: Int) =
    Notification.Action.Builder(Icon.createWithResource(context, sign), label, pi).build()

  /** Done for the next set. One whose numbers aren't known yet can't be logged from here: that opens Aven, as a tick there opens the pad. */
  private fun done(context: Context, state: JSONObject, next: JSONObject): Notification.Action {
    val lang = Words.lang(state)
    return if (next.getJSONObject("plan").length() > 0) button(context, state, "done", Words.of(lang, "done"), next.getString("id"))
    else action(context, Words.of(lang, "open"), openApp(context), R.drawable.aven_note)
  }

  private fun base(context: Context, channel: String) = Notification.Builder(context, channel)
    .setSmallIcon(R.drawable.aven_note)
    .setVisibility(Notification.VISIBILITY_PUBLIC)
    .setContentIntent(openApp(context))

  /**
   * The open workout: the next set, the rest counting down (drawn by Android itself from the end time), and the buttons. While he is
   * on the phone it may be in the live bar, which takes Android's plain style only. Folded on a locked phone that style shows no Done,
   * and whether a OnePlus really draws its live bar no app can know. So locked it is always our own layout, with Done in sight
   * (Omar, 24 Dec: "put the done button just without being expanded"); WorkoutService draws it again when he locks or unlocks.
   */
  fun build(context: Context, state: JSONObject): Notification {
    channels(context)
    val lang = Words.lang(state)
    val next = Rules.nextSet(Rules.setsOf(state))
    val rest = state.optJSONObject("rest")
    // The alert has the next set and its Done, so this one steps behind it and only says how far the workout is. While he is on
    // the phone it stays whole in a live bar, which he sees over every other app, or it would leave the bar just when the rest
    // ends. On the locked phone a live bar is a second card with a second Done (OnePlus, 23 Dec), so there it steps behind too.
    val behind = Ring.up(context)
    val b = base(context, if (behind) CH_BEHIND else CH_WORKOUT).setOngoing(true).setOnlyAlertOnce(true).setCategory(Notification.CATEGORY_WORKOUT).setShowWhen(false)
    if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    // never beside the alert on a locked phone: OnePlus shows quiet ones there too, a second card saying "4 of 10 sets" (23 Dec)
    if (behind) b.setVisibility(Notification.VISIBILITY_SECRET)
    if (behind && !(live(context) && Ring.seen)) return b.setContentTitle(state.getString("title")).setContentText(Words.progress(state)).build()
    if (next == null) b.setContentTitle(Words.nothingNext(state)).setContentText(state.getString("title"))
    else b.setContentTitle(next.getString("exercise")).setContentText(Words.set(state, next))
    val paused = state.opt("paused") == true
    val resting = !paused && rest?.getString("phase") == "running"
    val step = Core.nudged(context, state)
    // nothing left to do but finish: the button is there at once, not first when the reminder asks ten minutes later
    val all = next == null && Rules.setsOf(state).isNotEmpty()
    val buttons = if (paused) listOf(button(context, state, "resume", Words.of(lang, "resume")))
      else if (all) listOf(button(context, state, "finish", Words.of(lang, "finish")))
      else listOfNotNull(next?.let { done(context, state, it) }) + if (resting) listOf(button(context, state, "add30", "+30"), button(context, state, "skip", Words.of(lang, "skip"))) else late(context, state, step)
    buttons.forEach { b.addAction(it) }
    if (next != null && !Ring.unlocked(context)) {
      val name = next.getString("exercise")
      val title = when {
        paused -> "${Words.of(lang, "paused")} · $name"
        resting -> "${Words.of(lang, "rest")} %s · ${name.replace("%", "%%")}"
        rest != null || step != Nudge.OVER -> "${Words.of(lang, missed(step))} · $name"
        else -> name
      }
      return inSight(context, ownMoment(b), title, Words.set(state, next), buttons.first(), rest.takeIf { !paused })
    }
    if (all && !paused && !Ring.unlocked(context)) return inSight(context, ownMoment(b), Words.nothingNext(state), state.getString("title"), buttons.first(), null)
    // one line for both on a OnePlus, whose opened live bar has no other place for the set
    val small = { word: String -> Words.of(lang, word) + if (next != null && onePlus() && live(context)) " · ${Words.set(state, next)}" else "" }
    if (paused) b.setSubText(Words.of(lang, "paused"))
    else if (resting) b.setSubText(small("rest")).setWhen(Rules.num(rest!!.get("endsAtWall"))!!.toLong()).setShowWhen(true).setUsesChronometer(!still).setChronometerCountDown(!still)
    // counting up how long it is over
    else if (rest != null) b.setSubText(small("restOver")).setWhen(Rules.num(rest.get("endsAtWall"))!!.toLong()).setShowWhen(true).setUsesChronometer(!still)
    // written as Android 16's own call for it writes it
    if (live(context)) short(context, state, next)?.let { b.addExtras(Bundle().apply { putString("android.shortCriticalText", it) }) }
    return promoted(context, b)
  }

  /** What a missed rest adds beside Done, on the reminder and on the workout's own card once that has taken over. */
  private fun late(context: Context, state: JSONObject, step: Int) = listOfNotNull(
    if (step != Nudge.OVER && state.optJSONObject("rest") != null) button(context, state, "more", "+2 min") else null,
    if (step == Nudge.ASK) button(context, state, "finish", Words.of(Words.lang(state), "finish")) else null,
  )

  /** Two lines in our own layout, with a button beside them or without (where Android draws the notification's buttons itself),
   *  and then how long the rest is over. */
  private fun lines(context: Context, title: String, text: String, button: Notification.Action?, rest: JSONObject?) = RemoteViews(context.packageName, R.layout.aven_next).apply {
    val end = rest?.let { Rules.num(it.get("endsAtMono"))!!.toLong() }
    if (end != null && rest.getString("phase") == "running") {
      setViewVisibility(R.id.aven_next_title, View.GONE); setViewVisibility(R.id.aven_next_left, View.VISIBLE)
      setString(R.id.aven_next_left, "setFormat", title) // before the time, or a clock that stands still shows the time alone
      setChronometerCountDown(R.id.aven_next_left, true); setChronometer(R.id.aven_next_left, end, title, !still)
    } else {
      setTextViewText(R.id.aven_next_title, title)
      if (end != null && button == null) { setViewVisibility(R.id.aven_next_over, View.VISIBLE); setChronometer(R.id.aven_next_over, end, null, !still) }
    }
    setTextViewText(R.id.aven_next_text, text)
    if (button == null) setViewVisibility(R.id.aven_next_done, View.GONE)
    else { setTextViewText(R.id.aven_next_done, button.title); setOnClickPendingIntent(R.id.aven_next_done, button.actionIntent) }
  }

  /** The one loud card: the rest is over, the same once more, "Still training?" (Nudge). It stays until he does something or the next one
   *  takes its place, and goes with the workout itself once that is forgotten. */
  fun alert(context: Context, state: JSONObject, step: Int): Notification {
    channels(context)
    val lang = Words.lang(state)
    val next = Rules.nextSet(Rules.setsOf(state))
    val rest = state.optJSONObject("rest")
    val key = Core.key(state)
    val b = base(context, channel(step))
      .setCategory(Notification.CATEGORY_ALARM)
      .setAutoCancel(true)
      .setDeleteIntent(PendingIntent.getBroadcast(context, 0, Intent(context, CoreReceiver::class.java).setAction(CoreReceiver.ALERT_GONE)
        .setData(Uri.parse("aven-core://alert/" + Uri.encode(key))).putExtra("key", key), PendingIntent.FLAG_IMMUTABLE))
      .setTimeoutAfter(Core.untilForgotten(context).coerceAtLeast(1))
    ownMoment(b)
    // what happened first, then what is next: the same words on a watch, in the pop-up and folded
    val said = Words.of(lang, if (next == null) "allDone" else missed(step))
    b.setContentTitle(said).setContentText(if (next == null) Words.of(lang, "finishIt") else Words.next(state))
    val buttons = listOfNotNull(next?.let { done(context, state, it) }) + late(context, state, step)
    buttons.forEach { b.addAction(it) }
    val (title, text) = if (next == null) said to Words.of(lang, "finishIt") else "$said · ${next.getString("exercise")}" to Words.set(state, next)
    return inSight(context, b, title, text, buttons.firstOrNull(), rest)
  }

  private fun missed(step: Int) = when (step) { Nudge.OVER -> "restOver"; Nudge.AGAIN -> "again"; else -> "still" }

  /** Folded, as a locked phone shows it, Android hides the buttons and its own small label: the first button stands beside the
   *  words there, one press and no unfolding (OnePlus, 23 Dec). When the first line is too long the exercise is cut, never the numbers.
   *  `rest`: over, how long is shown once unfolded; running, the time left is where the title says %s. */
  private fun inSight(context: Context, b: Notification.Builder, title: String, text: String, button: Notification.Action?, rest: JSONObject?): Notification {
    val plain = { lines(context, title, text, null, rest) }
    return b.setStyle(Notification.DecoratedCustomViewStyle())
      .setCustomContentView(lines(context, title, text, button, rest)).setCustomBigContentView(plain()).setCustomHeadsUpContentView(plain()).build()
  }

  /** Android orders a locked phone's cards by the time they carry, so ours carry their own moment and draw their clock themselves.
   *  A second back: Android takes a time equal to the notification's making for none, and keeps the last card's. */
  private fun ownMoment(b: Notification.Builder) = b.setWhen(Core.wall() - 1_000).setShowWhen(false)

  /** Finished from the lock screen: gone by itself after a minute; a tap opens Aven, where Undo is. */
  fun saved(context: Context, state: JSONObject): Notification {
    channels(context)
    return base(context, CH_WORKOUT).setContentTitle(Words.of(Words.lang(state), "saved"))
      .setContentText("${state.getString("title")} · ${Words.progress(state)}").setAutoCancel(true).setTimeoutAfter(60_000).build()
  }

  /** Today's training and its first set (Remind). A tap opens Aven, where it starts; after four hours it goes by itself. */
  fun train(context: Context, title: String, text: String): Notification =
    ownMoment(base(context, CH_TRAIN)).setCategory(Notification.CATEGORY_REMINDER).setContentTitle(title).setContentText(text)
      .setAutoCancel(true).setTimeoutAfter(4 * 3_600_000L).build()

  /** Something he asked to be reminded of (Asked), in his words. It stays until he has seen to it. In a group of its own, or Android folds
   *  it together with the workout, whose Done must be in sight. What it says may be private: the phone's own setting decides if a locked one shows it. */
  fun asked(context: Context, lang: String, id: String, title: String, text: String?): Notification {
    fun button(action: String, label: String) = Notification.Action.Builder(null, Words.of(lang, label), PendingIntent.getBroadcast(context, 0,
      Intent(context, CoreReceiver::class.java).setAction(action).setData(Uri.parse("aven-core://asked/" + Uri.encode(id))).putExtra("id", id).putExtra("title", title),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)).build()
    return ownMoment(base(context, CH_ASKED)).setVisibility(Notification.VISIBILITY_PRIVATE).setCategory(Notification.CATEGORY_REMINDER).setGroup("asked").setContentTitle(title).setContentText(text)
      .setStyle(Notification.BigTextStyle().bigText(text)).setAutoCancel(true).addAction(button(CoreReceiver.ASKED_DONE, "done")).addAction(button(CoreReceiver.ASKED_MORE, "inHour")).build()
  }

  /** Shown for the moment it takes a service with nothing to show to leave again (WorkoutService). */
  fun leaving(context: Context): Notification {
    channels(context)
    return base(context, CH_WORKOUT).build()
  }
}
