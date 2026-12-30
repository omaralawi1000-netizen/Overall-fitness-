package dev.aven2.core

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import org.json.JSONObject

/**
 * The alarms that end rests. Each alarm has its own ticket (`<workoutId>#<rev>`), never used again, carried in the
 * PendingIntent's address, so two tickets are always two alarms and cancelling one never touches another.
 *
 * Three ways to wake a sleeping phone, timed against each other in Stage 0 (MASTER-PLAN.md 3.1), picked by the
 * `wake` setting: `clock` (setAlarmClock, the default: on time in every run on both phones, where `idle` came minutes
 * late or never on the OnePlus lying still, 9 Dec; it also shows Android's alarm icon while a rest runs), `idle`
 * (setExactAndAllowWhileIdle), and `awake` (no alarm: the service holds the processor awake and its own timer ends the
 * rest).
 */
object Alarms {
  const val IDLE = "idle"
  const val CLOCK = "clock"
  const val AWAKE = "awake"

  fun mode(context: Context): String = Core.store(context).meta("wake") ?: CLOCK

  private fun intent(context: Context, ticket: String) = Intent(context, CoreReceiver::class.java)
    .setAction(CoreReceiver.ALARM).setData(Uri.parse("aven-core://alarm/" + Uri.encode(ticket))).putExtra("ticket", ticket)

  private fun pending(context: Context, ticket: String, flags: Int) =
    PendingIntent.getBroadcast(context, 0, intent(context, ticket), flags or PendingIntent.FLAG_IMMUTABLE)

  /** An alarm will be armed; otherwise the service's timer has to end the rest. */
  fun usable(context: Context) = mode(context) != AWAKE && canExact(context)

  /** Before Android 12 every app may; after it, the manifest's permissions. */
  fun canExact(context: Context) = Build.VERSION.SDK_INT < 31 || context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

  fun arm(context: Context, ticket: String, atMono: Long) {
    val mode = mode(context)
    if (mode == AWAKE) { Core.log(context, "alarm $ticket: keep-awake mode, the service's timer ends it"); return }
    val am = context.getSystemService(AlarmManager::class.java)
    val pi = pending(context, ticket, PendingIntent.FLAG_UPDATE_CURRENT)
    if (!canExact(context)) { // the service's timer ends it; this one, less exact, is for when there is no service
      am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, atMono, pi)
      Core.log(context, "alarm $ticket: exact alarms not allowed, the service's timer ends it")
      return
    }
    // an alarm clock goes by the ordinary clock: the time it shows right now, whatever it showed when the rest began
    if (mode == CLOCK) keep(context)
    if (mode == CLOCK) am.setAlarmClock(AlarmManager.AlarmClockInfo(Core.wall() + atMono - Core.mono(), Surfaces.openApp(context)), pi)
    else am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, atMono, pi)
    Core.log(context, "alarm $ticket armed ($mode) for mono $atMono")
  }

  fun isArmed(context: Context, ticket: String) = pending(context, ticket, PendingIntent.FLAG_NO_CREATE) != null

  fun cancel(context: Context, ticket: String) {
    val pi = pending(context, ticket, PendingIntent.FLAG_NO_CREATE) ?: return
    context.getSystemService(AlarmManager::class.java).cancel(pi)
    pi.cancel()
    Core.log(context, "alarm $ticket cancelled")
  }

  private val hand = Handler(Looper.getMainLooper())
  private const val ASIDE_MS = 20_000L
  /**
   * The phone shows only the alarm clock that rings next, so a reminder of Aven's hides the alarm that wakes him. While the
   * phone's clock is asked for one (AlarmTrip) the reminders stand aside: still set, only not as an alarm clock. Soon after
   * they are what they were, also when nobody says so.
   */
  fun aside(context: Context, yes: Boolean) {
    val app = context.applicationContext ?: context
    hand.removeCallbacksAndMessages(null)
    OnTheMinute.aside = yes
    Core.safely("time to train") { Remind.check(app) }
    Core.safely("a reminder of his") { Asked.check(app) }
    if (yes) hand.postDelayed({ aside(app, false) }, ASIDE_MS)
  }

  /** The alarm that wakes him, as last seen before one of Aven's own went in front of it. */
  private const val WAKES = "wakes"
  private fun first(context: Context) = context.getSystemService(AlarmManager::class.java).nextAlarmClock
  private fun ours(context: Context, a: AlarmManager.AlarmClockInfo?) = a != null && a.showIntent?.creatorPackage == context.packageName

  /** Before one of Aven's own is set as an alarm clock: what the phone's clock has now, which it will hide. */
  fun keep(context: Context) {
    val a = first(context); if (ours(context, a)) return
    val s = Core.store(context); val at = a?.triggerTime?.toString()
    if (s.meta(WAKES) != at) s.setMeta(WAKES, at)
  }
  /** The phone's clock is being opened: what it had may change, and Aven can't see it while a rest runs. */
  fun forget(context: Context) = Core.store(context).setMeta(WAKES, null)

  /**
   * When the phone's clock rings next (`at`), and whether Aven's own alarm hides that (`hidden`): not seen is never "none". Reminders stand
   * aside for the look. A workout's own alarm never does, so behind that it is the one seen before it, while its time is still ahead.
   */
  fun wakes(context: Context): JSONObject {
    fun told(at: Long?, hidden: Boolean) = JSONObject().put("at", at ?: JSONObject.NULL).put("hidden", hidden)
    var a = first(context)
    if (ours(context, a) && !OnTheMinute.aside) {
      aside(context, true)
      try { a = first(context) } finally { aside(context, false) }
    }
    if (!ours(context, a)) return told(a?.triggerTime, false)
    val at = Core.store(context).meta(WAKES)?.toLongOrNull()?.takeIf { it > Core.wall() }
    return told(at, at == null)
  }

  /** The alarm went off: its PendingIntent is spent, so it no longer counts as armed. */
  fun fired(context: Context, ticket: String) {
    pending(context, ticket, PendingIntent.FLAG_NO_CREATE)?.cancel()
  }
}

/**
 * One alarm for a list of times. Only an alarm clock's is on the minute: the OnePlus gives an ordinary one up to an hour of
 * slack, exact or not (24 Dec). But an alarm clock's shows its sign, and takes the place of the one that wakes him, for as long
 * as it is set. So an ordinary one goes off well before, and from there it is an alarm clock's.
 */
class OnTheMinute(private val action: String) {
  private data class Set(val at: Long, val clock: Boolean)
  /** The alarm that is set. In memory only: a restart of the phone, or anything else that takes the alarm, takes this too. */
  @Volatile private var armed: Set? = null

  /** It went off, so it is no longer set. */
  fun spent() { armed = null }

  fun set(context: Context, at: Long?) {
    val exact = Alarms.canExact(context)
    val next = at?.let { if (!exact) Set(it, false) else if (it - Core.wall() > LAST_MS) Set(it - LAST_MS, false) else Set(it, !aside) }
    if (next == armed) return
    armed = next
    val am = context.getSystemService(AlarmManager::class.java)
    val pi = PendingIntent.getBroadcast(context, 0, Intent(context, CoreReceiver::class.java).setAction(action), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    if (next == null) am.cancel(pi)
    else if (next.clock) { Alarms.keep(context); am.setAlarmClock(AlarmManager.AlarmClockInfo(next.at, Surfaces.openApp(context)), pi) }
    else if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.at, pi)
    else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.at, pi)
  }

  companion object {
    /** Out of the way of the phone's own clock for a moment (Alarms.aside). */
    @Volatile var aside = false
    /** How long before it the ordinary alarm hands over: longer than the hour the OnePlus lets it wait. */
    private const val LAST_MS = 75 * 60_000L
  }
}
