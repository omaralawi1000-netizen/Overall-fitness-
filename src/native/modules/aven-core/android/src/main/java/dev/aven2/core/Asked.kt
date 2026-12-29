package dev.aven2.core

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.temporal.ChronoUnit

/**
 * The reminders he asked for ("buy skyr at 5", "stretch after wrestling"). Aven works out the coming two months (src/engine/reminders.ts)
 * and hands them over; here each is said at its minute with Aven closed, and once. "After my workout" waits here for the workout
 * to be finished, also from the lock screen. Unlike Time to train (Remind) one that is late is still said, with the time it was
 * for: the phone was off, but the skyr isn't bought. The times are the phone's own clock, wherever he is.
 */
object Asked {
  /** Aven's list; what waits here only (an hour more, or a finished workout); and what has been said. */
  private const val LIST = "asked"
  private const val WAITS = "askedWaits"
  private const val SAID = "askedSaid"
  /** Older than a day it is left out. One after a workout that history told of first is only news for a while. */
  private const val LATE_H = 24L
  private const val AFTER_H = 3L
  private const val HOUR_MIN = 60L
  /** So late that the card says which time it was for. */
  private const val SHOWS_MIN = 15L

  private val alarm = OnTheMinute(CoreReceiver.ASKED)

  /** `key` is what is said once: the reminder at that time. One after a workout goes by the workout, whose end two clocks may tell apart. */
  private class Entry(val id: String, val at: String, val title: String, val more: Boolean = false) {
    val key get() = if (more || AFTER.containsMatchIn(id)) id else "$id|$at"
    val time: LocalDateTime get() = LocalDateTime.parse(at)
    fun json() = JSONObject().put("id", id).put("at", at).put("title", title).put("more", more)
  }
  /** "rm1@2026-12-24" is one day of a reminder, "rm1@<workout>" the one after that workout. */
  private val AFTER = Regex("@(?!\\d{4}-\\d{2}-\\d{2}$)")
  private fun base(id: String) = id.substringBefore('@')

  private fun objects(raw: String?) = JSONArray(raw ?: "[]").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
  private fun list(s: Store) = objects(s.meta(LIST)).filter { it.has("at") }.map { Entry(it.getString("id"), it.getString("at"), it.getString("title")) }
  private fun afters(s: Store) = objects(s.meta(LIST)).filter { it.has("after") }
  private fun waits(s: Store) = objects(s.meta(WAITS)).map { Entry(it.getString("id"), it.getString("at"), it.getString("title"), it.optBoolean("more")) }
  private fun keep(s: Store, w: List<Entry>) = s.setMeta(WAITS, w.takeIf { it.isNotEmpty() }?.let { l -> JSONArray(l.map { it.json() }).toString() })
  private fun said(s: Store) = JSONObject(s.meta(SAID) ?: "{}")
  private fun say(s: Store, entries: List<Entry>) {
    if (entries.isEmpty()) return
    val all = said(s); val old = now().minusHours(2 * LATE_H).toString()
    for (k in all.keys().asSequence().toList()) if (all.getString(k) < old) all.remove(k)
    entries.forEach { all.put(it.key, it.at) }
    s.setMeta(SAID, all.toString())
  }
  private fun now(): LocalDateTime = LocalDateTime.ofInstant(Instant.ofEpochMilli(Core.wall()), ZoneId.systemDefault()).truncatedTo(ChronoUnit.MINUTES)
  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  /** A new list. What had passed before it was asked for stays unsaid. */
  fun set(context: Context, o: JSONObject) = synchronized(Core) {
    val s = Core.store(context)
    check(context)
    val was = list(s); val waited = afters(s).map { it.getString("id") }.toSet()
    s.setMeta("askedLang", o.optString("lang", "en"))
    s.setMeta(LIST, o.getJSONArray("list").takeIf { it.length() > 0 }?.toString())
    val entries = list(s); val there = (entries.map { base(it.id) } + afters(s).map { it.getString("id") }).toSet()
    val now = now(); val said = said(s)
    // the hour more he asked for goes with its reminder; one Aven has taken in is on its list now
    val took = o.optJSONArray("took").let { a -> (0 until (a?.length() ?: 0)).map { a!!.getString(it) } }.toSet()
    val waits = waits(s).filter { base(it.id) in there && it.id !in took }
    keep(s, waits)
    say(s, entries.filter { e -> e.time <= now && !said.has(e.key) && waits.none { it.key == e.key } && !(base(e.id) in waited && e.time > now.minusHours(AFTER_H)) })
    // taken off, or at another time now: its card goes too
    for (e in was) if (said.has(e.key) && e.time > now.minusHours(LATE_H) && entries.none { it.key == e.key }) manager(context).cancel(base(e.id), Surfaces.ASKED)
    check(context)
  }

  /** Say what is due, and set the alarm for the next. */
  fun check(context: Context) = synchronized(Core) {
    val s = Core.store(context); val now = now(); val said = said(s); val waits = waits(s); val known = waits.map { it.key }.toSet()
    val all = (list(s).filter { it.key !in known } + waits).filter { !said.has(it.key) }
    val due = all.filter { it.time <= now }.sortedBy { it.at }
    for (e in due) {
      val late = ChronoUnit.MINUTES.between(e.time, now)
      if (late > LATE_H * 60) { Core.log(context, "a reminder for ${e.at} too late, left quiet"); continue }
      val lang = s.meta("askedLang") ?: "en"
      val text = if (late < SHOWS_MIN) null else "${Words.of(lang, "wasFor")} ${e.at.substring(11)}${if (e.time.toLocalDate() < now.toLocalDate()) " ${Words.of(lang, "yesterday")}" else ""}"
      Surfaces.channels(context)
      manager(context).notify(base(e.id), Surfaces.ASKED, Surfaces.asked(context, lang, e.id, e.title, text))
      Core.log(context, "a reminder for ${e.at}")
    }
    if (due.isNotEmpty()) { say(s, due); keep(s, waits.filter { w -> due.none { it.key == w.key } }) }
    alarm.set(context, all.filter { it.time > now }.minOfOrNull { it.time }?.atZone(ZoneId.systemDefault())?.toInstant()?.toEpochMilli())
  }

  /** A workout was finished, here or on the lock screen: what was to come after it has its time now. */
  fun finished(context: Context, workoutId: String) = synchronized(Core) {
    val s = Core.store(context); val said = said(s)
    val after = afters(s).ifEmpty { return@synchronized }
    val new = after.map { val a = it.getJSONObject("after"); Entry("${it.getString("id")}@$workoutId", now().plusMinutes(a.getLong("min")).toString(), it.getString("title")) }.filter { !said.has(it.key) }
    keep(s, waits(s).filter { w -> new.none { it.key == w.key } } + new)
    // only the next workout, unless it was every one
    s.setMeta(LIST, JSONArray(objects(s.meta(LIST)).filter { !it.has("after") || it.getJSONObject("after").optBoolean("every") }).toString())
    check(context)
  }

  /** "In an hour", and the card's Done. */
  fun more(context: Context, id: String, title: String) = synchronized(Core) {
    val s = Core.store(context); val at = now().plusMinutes(HOUR_MIN).toString()
    keep(s, waits(s) + Entry("${base(id)}@more:$at", at, title, true))
    done(context, id)
    check(context)
    context.sendBroadcast(Intent(Core.SAVED).setPackage(context.packageName))
  }
  /** What waits here because of "In an hour", for Aven to put on its list. */
  fun later(context: Context) = JSONArray(waits(Core.store(context)).filter { it.more }.map { it.json() })
  fun done(context: Context, id: String) = manager(context).cancel(base(id), Surfaces.ASKED)

  /** The alarm went off, so it is no longer set. */
  fun fired(context: Context) { alarm.spent(); Core.repair(context, "a reminder") }
}
