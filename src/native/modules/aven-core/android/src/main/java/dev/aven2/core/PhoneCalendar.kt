package dev.aven2.core

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.provider.CalendarContract.Attendees
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import android.provider.CalendarContract.Reminders
import org.json.JSONArray
import org.json.JSONObject

/**
 * The phone's calendar, for the Coach (src/engine/phone.ts, `Phone`). It reads what is asked for and nothing is kept or logged here;
 * it never adds other people to an event, so nobody gets an invitation. All day is midnight to midnight in UTC, as Android has it.
 * Without the permission every one of these throws, which the app takes for "not allowed".
 */
object PhoneCalendar {
  private val WHAT = arrayOf(Instances.EVENT_ID, Instances.TITLE, Instances.BEGIN, Instances.END, Instances.ALL_DAY, Instances.EVENT_LOCATION, Instances.RRULE, Instances.RDATE,
    Instances.CALENDAR_ACCESS_LEVEL, Instances.AVAILABILITY, Instances.SELF_ATTENDEE_STATUS, Instances.STATUS, Instances.ORIGINAL_ID, Instances.OWNER_ACCOUNT)
  private const val OWN_ALERT_MIN = 30

  /** Everything between two moments, soonest first; not what was cancelled, declined or hidden in the calendar app. */
  fun read(context: Context, from: Long, to: Long): JSONArray {
    val out = JSONArray(); val guests = HashMap<Long, Boolean>()
    val uri = Instances.CONTENT_URI.buildUpon().also { ContentUris.appendId(it, from); ContentUris.appendId(it, to) }.build()
    context.contentResolver.query(uri, WHAT, "${Instances.VISIBLE}=1", null, "${Instances.BEGIN} ASC")?.use { c ->
      while (c.moveToNext()) {
        if (c.getInt(11) == Events.STATUS_CANCELED || c.getInt(10) == Attendees.ATTENDEE_STATUS_DECLINED) continue
        out.put(event(c.getLong(0), c.getString(1), c.getLong(2), c.getLong(3), c.getInt(4) == 1, c.getString(5), c.getString(6) != null || c.getString(7) != null || c.getString(12) != null, c.getInt(8), c.getInt(9), guests.getOrPut(c.getLong(0)) { guests(context, c.getLong(0), c.getString(13)) }))
      }
    }
    return out
  }

  fun get(context: Context, id: Long): JSONObject? {
    val what = arrayOf(Events.TITLE, Events.DTSTART, Events.DTEND, Events.ALL_DAY, Events.EVENT_LOCATION, Events.RRULE, Events.RDATE, Events.CALENDAR_ACCESS_LEVEL, Events.AVAILABILITY, Events.DELETED, Events.ORIGINAL_ID, Events.OWNER_ACCOUNT)
    return context.contentResolver.query(ContentUris.withAppendedId(Events.CONTENT_URI, id), what, null, null, null)?.use { c ->
      if (!c.moveToFirst() || c.getInt(9) == 1) null
      else event(id, c.getString(0), c.getLong(1), if (c.isNull(2)) c.getLong(1) else c.getLong(2), c.getInt(3) == 1, c.getString(4), c.getString(5) != null || c.getString(6) != null || c.getString(10) != null, c.getInt(7), c.getInt(8), guests(context, id, c.getString(11)))
    }
  }

  private fun event(id: Long, title: String?, begin: Long, end: Long, allDay: Boolean, place: String?, repeats: Boolean, access: Int, availability: Int, guests: Boolean) =
    JSONObject().put("id", id.toString()).put("title", title ?: "").put("begin", begin).put("end", end).apply {
      if (allDay) put("allDay", true)
      if (!place.isNullOrBlank()) put("place", place)
      if (repeats) put("repeats", true)
      if (access < Calendars.CAL_ACCESS_CONTRIBUTOR) put("fixed", true)
      if (availability == Events.AVAILABILITY_FREE) put("free", true)
      if (guests) put("guests", true)
    }
  /** Anybody but the calendar's own owner. */
  private fun guests(context: Context, id: Long, owner: String?) = context.contentResolver.query(Attendees.CONTENT_URI, arrayOf(Attendees.ATTENDEE_EMAIL), "${Attendees.EVENT_ID}=?", arrayOf(id.toString()), null)
    ?.use { c -> var other = false; while (c.moveToNext()) if (!c.getString(0).equals(owner, ignoreCase = true)) other = true; other } ?: false

  /** The calendar a new event goes in: his main one, Google's before the phone's own; null when none can be written in. */
  private fun home(context: Context): Long? {
    val what = arrayOf(Calendars._ID, Calendars.IS_PRIMARY, Calendars.ACCOUNT_TYPE, Calendars.ACCOUNT_NAME, Calendars.OWNER_ACCOUNT, Calendars.VISIBLE)
    return context.contentResolver.query(Calendars.CONTENT_URI, what, "${Calendars.CALENDAR_ACCESS_LEVEL}>=${Calendars.CAL_ACCESS_CONTRIBUTOR}", null, Calendars._ID)?.use { c ->
      val all = generateSequence { if (c.moveToNext()) c.getLong(0) to ((if (c.getInt(5) == 1) 8 else 0) + (if (c.getString(2) == "com.google") 4 else 0) + (if (c.getInt(1) == 1 || c.getString(3) == c.getString(4)) 2 else 0)) else null }.toList()
      all.maxByOrNull { it.second }?.first // the first of equals
    }
  }

  /** A new event, or this one changed: its id; null when there is no calendar to write in, or it is gone. */
  fun put(context: Context, e: JSONObject, id: Long?): Long? {
    val allDay = e.getBoolean("allDay"); val r = context.contentResolver
    val v = ContentValues().apply {
      put(Events.TITLE, e.getString("title")); put(Events.DTSTART, e.getLong("begin")); put(Events.DTEND, e.getLong("end")); put(Events.ALL_DAY, if (allDay) 1 else 0)
      put(Events.EVENT_TIMEZONE, e.getString("tz")); put(Events.EVENT_LOCATION, e.getString("place"))
    }
    if (id != null) return id.takeIf { r.update(ContentUris.withAppendedId(Events.CONTENT_URI, id), v, null, null) > 0 }
    v.put(Events.CALENDAR_ID, home(context) ?: return null)
    v.put(Events.HAS_ALARM, if (allDay) 0 else 1)
    val new = r.insert(Events.CONTENT_URI, v)?.let(ContentUris::parseId) ?: return null
    // an event without a word beforehand helps nobody; his calendar app's own default isn't given to events of other apps
    if (!allDay) r.insert(Reminders.CONTENT_URI, ContentValues().apply { put(Reminders.EVENT_ID, new); put(Reminders.MINUTES, OWN_ALERT_MIN); put(Reminders.METHOD, Reminders.METHOD_ALERT) })
    return new
  }
  fun take(context: Context, id: Long): Boolean = context.contentResolver.delete(ContentUris.withAppendedId(Events.CONTENT_URI, id), null, null) > 0
}
