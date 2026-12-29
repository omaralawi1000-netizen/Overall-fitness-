package dev.aven2.core

import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.provider.CalendarContract
import android.provider.CalendarContract.Attendees
import android.provider.CalendarContract.Calendars
import android.provider.CalendarContract.Events
import android.provider.CalendarContract.Instances
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowContentResolver

/** What the Coach reads from and writes to the phone's calendar (PhoneCalendar), against a made-up one. The phone's real one is docs/native-app.md's test. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class PhoneCalendarTest {
  private val app get() = RuntimeEnvironment.getApplication()

  /** Answers with rows by column name, and remembers what was written. */
  class Made : ContentProvider() {
    val rows = HashMap<String, List<Map<String, Any?>>>(); val wrote = ArrayList<Pair<String, ContentValues>>(); var gone = 0
    private fun table(uri: Uri) = uri.pathSegments[0]
    override fun onCreate() = true
    override fun query(uri: Uri, p: Array<out String>?, s: String?, a: Array<out String>?, o: String?): Cursor = MatrixCursor(p!!).also { c ->
      rows[table(uri)].orEmpty().filter { table(uri) != "attendees" || it[Attendees.EVENT_ID].toString() == a!![0] }.filter { table(uri) != "events" || it[Events._ID].toString() == uri.lastPathSegment }
        .forEach { r -> c.addRow(p.map { r[it] }) }
    }
    override fun insert(uri: Uri, v: ContentValues?): Uri { wrote += table(uri) to v!!; return Uri.withAppendedPath(uri, "77") }
    override fun update(uri: Uri, v: ContentValues?, s: String?, a: Array<out String>?): Int { wrote += "${table(uri)}/${uri.lastPathSegment}" to v!!; return if (uri.lastPathSegment == "9") 1 else 0 }
    override fun delete(uri: Uri, s: String?, a: Array<out String>?): Int { gone++; return 1 }
    override fun getType(uri: Uri): String? = null
  }
  private val made = Made()
  @Before fun start() { made.attachInfo(app, null); ShadowContentResolver.registerProviderInternal(CalendarContract.AUTHORITY, made) }

  private fun row(id: Long, title: String?, vararg more: Pair<String, Any?>) = mapOf<String, Any?>(Instances.EVENT_ID to id, Instances.TITLE to title, Instances.BEGIN to 1000L * id, Instances.END to 1000L * id + 500, Instances.ALL_DAY to 0,
    Instances.CALENDAR_ACCESS_LEVEL to 700, Instances.AVAILABILITY to 0, Instances.SELF_ATTENDEE_STATUS to 0, Instances.STATUS to 1, Instances.OWNER_ACCOUNT to "me@x") + more

  @Test fun `each event says what it is, and what was cancelled or declined is not there`() {
    made.rows["instances"] = listOf(row(1, "Dentist", Instances.EVENT_LOCATION to "Main Street 1"), row(2, "Team", Instances.RRULE to "FREQ=WEEKLY"), row(3, "Off", Instances.STATUS to Events.STATUS_CANCELED),
      row(4, "No thanks", Instances.SELF_ATTENDEE_STATUS to Attendees.ATTENDEE_STATUS_DECLINED), row(5, "Holiday", Instances.ALL_DAY to 1, Instances.CALENDAR_ACCESS_LEVEL to 200, Instances.AVAILABILITY to 1), row(6, null), row(7, "Moved", Instances.ORIGINAL_ID to "2"))
    made.rows["attendees"] = listOf(mapOf(Attendees.EVENT_ID to 1L, Attendees.ATTENDEE_EMAIL to "Me@x"), mapOf(Attendees.EVENT_ID to 6L, Attendees.ATTENDEE_EMAIL to "me@x"), mapOf(Attendees.EVENT_ID to 6L, Attendees.ATTENDEE_EMAIL to "you@x"))
    val all = PhoneCalendar.read(app, 0, 10_000).let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
    assertEquals(listOf("Dentist", "Team", "Holiday", "", "Moved"), all.map { it.getString("title") })
    assertEquals(setOf("id", "title", "begin", "end", "place"), all[0].keys().asSequence().toSet()); assertEquals("Main Street 1", all[0].getString("place")); assertEquals(1500L, all[0].getLong("end"))
    assertEquals(listOf(false, true, false, false, true), all.map { it.has("repeats") }); assertEquals(listOf(false, false, false, true, false), all.map { it.has("guests") })
    assertTrue(all[2].getBoolean("allDay") && all[2].getBoolean("fixed") && all[2].getBoolean("free"))
  }

  private val event = JSONObject().put("title", "Wrestling").put("begin", 5000L).put("end", 9000L).put("allDay", false).put("place", "").put("tz", "Europe/Copenhagen")
  private fun calendar(id: Long, type: String, name: String, owner: String, primary: Int = 0, seen: Int = 1) = mapOf<String, Any?>(Calendars._ID to id, Calendars.IS_PRIMARY to primary, Calendars.ACCOUNT_TYPE to type, Calendars.ACCOUNT_NAME to name, Calendars.OWNER_ACCOUNT to owner, Calendars.VISIBLE to seen)

  @Test fun `a new event goes in his main calendar with a word beforehand, and invites nobody`() {
    made.rows["calendars"] = listOf(calendar(1, "LOCAL", "Phone", "Phone"), calendar(2, "com.google", "me@x", "family@group"), calendar(3, "com.google", "me@x", "me@x"), calendar(4, "com.google", "old@x", "old@x", seen = 0))
    assertEquals(77L, PhoneCalendar.put(app, event, null))
    val (_, v) = made.wrote.first { it.first == "events" }
    assertEquals(3L, v.getAsLong(Events.CALENDAR_ID)); assertEquals("Europe/Copenhagen", v.getAsString(Events.EVENT_TIMEZONE)); assertEquals(9000L, v.getAsLong(Events.DTEND))
    assertEquals(listOf("events", "reminders"), made.wrote.map { it.first })
  }
  @Test fun `no calendar to write in, one that is gone, one that is changed and one that goes`() {
    assertNull(PhoneCalendar.put(app, event, null)); assertNull(PhoneCalendar.put(app, event, 8)); assertEquals(9L, PhoneCalendar.put(app, event, 9)); assertFalse(made.wrote.last().second.containsKey(Events.CALENDAR_ID))
    made.rows["events"] = listOf(mapOf(Events._ID to 9L, Events.TITLE to "Dentist", Events.DTSTART to 5L, Events.DTEND to null, Events.ALL_DAY to 0, Events.CALENDAR_ACCESS_LEVEL to 700, Events.AVAILABILITY to 0, Events.DELETED to 0, Events.OWNER_ACCOUNT to "me@x"))
    assertEquals("Dentist", PhoneCalendar.get(app, 9)!!.getString("title")); assertNull(PhoneCalendar.get(app, 10)); assertTrue(PhoneCalendar.take(app, 9)); assertEquals(1, made.gone)
  }
}
