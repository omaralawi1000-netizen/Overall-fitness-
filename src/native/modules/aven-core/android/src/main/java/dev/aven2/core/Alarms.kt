package dev.aven2.core

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri

/**
 * The alarms that end rests. Each alarm has its own ticket (`<workoutId>#<rev>`), never used again, carried in the
 * PendingIntent's address, so two tickets are always two alarms and cancelling one never touches another.
 *
 * Three ways to wake a sleeping phone, timed against each other in Stage 0 (MASTER-PLAN.md 3.1), picked by the
 * `wake` setting: `idle` (setExactAndAllowWhileIdle, the default), `clock` (setAlarmClock), and `awake` (no alarm:
 * the service holds the processor awake and its own timer ends the rest).
 */
object Alarms {
  const val IDLE = "idle"
  const val CLOCK = "clock"
  const val AWAKE = "awake"

  fun mode(context: Context): String = Core.store(context).meta("wake") ?: IDLE

  private fun intent(context: Context, ticket: String) = Intent(context, CoreReceiver::class.java)
    .setAction(CoreReceiver.ALARM).setData(Uri.parse("aven-core://alarm/" + Uri.encode(ticket))).putExtra("ticket", ticket)

  private fun pending(context: Context, ticket: String, flags: Int) =
    PendingIntent.getBroadcast(context, 0, intent(context, ticket), flags or PendingIntent.FLAG_IMMUTABLE)

  fun canExact(context: Context) = context.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()

  fun arm(context: Context, ticket: String, atMono: Long, atWall: Long) {
    val mode = mode(context)
    if (mode == AWAKE) { Core.log(context, "alarm $ticket: keep-awake mode, the service's timer ends it"); return }
    val am = context.getSystemService(AlarmManager::class.java)
    if (!am.canScheduleExactAlarms()) { Core.log(context, "alarm $ticket: exact alarms not allowed, the service's timer ends it"); return }
    val pi = pending(context, ticket, PendingIntent.FLAG_UPDATE_CURRENT)
    if (mode == CLOCK) am.setAlarmClock(AlarmManager.AlarmClockInfo(atWall, null), pi)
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

  /** The alarm went off: its PendingIntent is spent, so it no longer counts as armed. */
  fun fired(context: Context, ticket: String) {
    pending(context, ticket, PendingIntent.FLAG_NO_CREATE)?.cancel()
  }
}
