package dev.aven2.core

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import org.json.JSONArray
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * "Time to train" on the days something is planned. Aven works out which and what (src/engine/reminder.ts) and hands over the
 * coming two weeks; here one alarm is set for the next, and it is said with Aven closed. Worked out again from the saved list
 * on every way back in, like everything in the core. The times are the phone's own clock, wherever he is.
 */
object Remind {
  /** The list, the minute up to which everything is said or passed, and what the card that is up says. */
  private const val LIST = "train"
  private const val SAID = "trainSaid"
  private const val UP = "trainUp"
  /** Later than this it is no use any more. */
  private const val LATE_MS = 2 * 3_600_000L
  /** How long before it the ordinary alarm hands over to an alarm clock's: longer than the hour the OnePlus lets an ordinary one wait. */
  private const val LAST_MS = 75 * 60_000L

  private data class Alarm(val at: Long, val clock: Boolean)
  /** The alarm that is set. In memory only: a restart of the phone, or anything else that takes the alarm, takes this too. */
  @Volatile private var armed: Alarm? = null

  private class Entry(val at: String, val title: String, val text: String, val lift: Boolean) {
    val ms get() = LocalDateTime.parse(at).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
    val card get() = "$at $title"
  }
  private fun read(a: JSONArray) = (0 until a.length()).map { a.getJSONObject(it) }.map { Entry(it.getString("at"), it.getString("title"), it.getString("text"), it.optBoolean("lift")) }
  private fun list(s: Store) = s.meta(LIST)?.let { read(JSONArray(it)) } ?: emptyList()
  /** "2026-12-24T17:00", the way the list has it. */
  private fun now() = LocalDateTime.ofInstant(Instant.ofEpochMilli(Core.wall()), ZoneId.systemDefault()).toString().take(16)

  /** A new list from Aven. What has passed by now stays unsaid (set at six, it says nothing about five), unless it was only waiting. */
  fun set(context: Context, raw: JSONArray) = synchronized(Core) {
    val s = Core.store(context)
    check(context)
    val waits = s.meta(SAID)?.let { said -> list(s).lastOrNull { it.at > said && it.at <= now() } }
    val entries = read(raw)
    s.setMeta(LIST, raw.takeIf { entries.isNotEmpty() }?.toString())
    if (waits == null || entries.none { it.at == waits.at }) s.setMeta(SAID, now())
    // its training is done, moved or off, or what is left of it is called something else
    s.meta(UP)?.let { up -> if (entries.none { it.card == up }) down(context) }
    arm(context)
  }

  /** Say the one that is due, take it away once he trains, and set the alarm for the next. */
  fun check(context: Context) = synchronized(Core) {
    val s = Core.store(context)
    val said = s.meta(SAID) ?: return@synchronized
    val training = Core.open(context) != null
    // two cards of one app are folded together, and the workout's needs its Done in sight
    if (training && s.meta(UP) != null) down(context)
    val due = list(s).lastOrNull { it.at > said && it.at <= now() }
    if (due != null) {
      val late = Core.wall() - due.ms > LATE_MS
      // in a workout it waits; after one from the lock screen, until Aven has it in history and says what is still ahead
      if (late || !(training || (due.lift && s.unrecorded().length() > 0))) {
        if (!late) {
          Surfaces.channels(context)
          context.getSystemService(NotificationManager::class.java).notify(Surfaces.TRAIN, Surfaces.train(context, due.title, due.text))
          s.setMeta(UP, due.card)
        }
        s.setMeta(SAID, now())
        Core.log(context, "time to train ${due.at}${if (late) " too late, left quiet" else ""}")
      }
    }
    arm(context)
  }

  /** The alarm went off, so it is no longer set. */
  fun fired(context: Context) { armed = null; Core.repair(context, "time to train") }

  private fun down(context: Context) {
    context.getSystemService(NotificationManager::class.java).cancel(Surfaces.TRAIN)
    Core.store(context).setMeta(UP, null)
  }

  /**
   * Two alarms, one after the other. Only an alarm clock's is on the minute: the OnePlus gives an ordinary one up to an hour of
   * slack, exact or not (24 Dec). But an alarm clock's shows its sign, and takes the place of the one that wakes him, for as long
   * as it is set. So an ordinary one goes off well before, and from there it is an alarm clock's.
   */
  private fun arm(context: Context) {
    val from = now(); val exact = Alarms.canExact(context)
    val next = list(Core.store(context)).firstOrNull { it.at > from }?.ms?.let {
      if (!exact) Alarm(it, false) else if (it - Core.wall() > LAST_MS) Alarm(it - LAST_MS, false) else Alarm(it, true)
    }
    if (next == armed) return
    armed = next
    val am = context.getSystemService(AlarmManager::class.java)
    val pi = PendingIntent.getBroadcast(context, 0, Intent(context, CoreReceiver::class.java).setAction(CoreReceiver.TRAIN), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    if (next == null) am.cancel(pi)
    else if (next.clock) am.setAlarmClock(AlarmManager.AlarmClockInfo(next.at, Surfaces.openApp(context)), pi)
    else if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.at, pi)
    else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.at, pi)
  }
}
