package dev.aven2.watch

import android.content.Context
import android.os.SystemClock
import android.util.Log
import dev.aven2.core.FromWrist
import dev.aven2.core.Rules
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/**
 * The workout on the watch (docs/watch.md, "How the two stay one"): the phone's last letter, plus what he did here that the phone
 * hasn't answered yet. The phone keeps the workout; the watch carries on alone when the phone is in the locker, by the same rules,
 * and hands its notes over when they meet again. Saved before anything is shown, so the watch may stop the app at any moment.
 */
object Live {
    const val SAME_MS = 2_000.0
    private const val OPEN_MS = 2 * 3_600_000.0
    /** A letter that lay waiting says nothing about how far the two clocks are apart. */
    private const val FRESH_MS = 3_000L

    private val watchers = LinkedHashSet<() -> Unit>()
    /** Tests set the clock with this. */
    var wallNow: () -> Long = System::currentTimeMillis

    fun prefs(c: Context) = c.getSharedPreferences("live", Context.MODE_PRIVATE)
    fun log(what: String) { Log.i("AvenWatch", what) }
    private fun json(c: Context, key: String) = prefs(c).getString(key, null)?.let { runCatching { JSONObject(it) }.getOrNull() }
    fun notes(c: Context): List<JSONObject> = JSONArray(prefs(c).getString("notes", "[]")).let { a -> (0 until a.length()).map { a.getJSONObject(it) } }

    /** Now, by the phone's clock: every time in a workout is the phone's. */
    fun now(c: Context): Double = (wallNow() - prefs(c).getLong("ahead", 0)).toDouble()
    /** One of the phone's times on this watch's own time since it started, which nobody can set. */
    fun elapsed(c: Context, at: Double): Long = SystemClock.elapsedRealtime() + (at - now(c)).toLong()

    /** The workout as it is now; null when there is none, or no sign of him for two hours. */
    @Synchronized
    fun state(c: Context): JSONObject? {
        val letter = json(c, "letter") ?: return null
        val notes = notes(c)
        val state = FromWrist.ahead(letter.optJSONObject("state"), notes, now(c)) ?: return null
        val until = maxOf(Rules.num(letter.opt("until")) ?: 0.0, (notes.lastOrNull()?.let { Rules.num(it.opt("at")) } ?: 0.0) + OPEN_MS)
        return state.takeIf { until > now(c) }
    }
    fun running(c: Context) = state(c)?.takeIf { it.optString("status") == "running" }
    /** Something he did here is still waiting for the phone. */
    fun waiting(c: Context) = notes(c).firstOrNull()?.let { now(c) - Rules.num(it.opt("at"))!! > 8_000 } ?: false

    /** The phone's letter. An older one than we have changes nothing. */
    @Synchronized
    fun take(c: Context, letter: JSONObject) {
        val p = prefs(c)
        val sent = letter.optLong("sent")
        val had = json(c, "letter")?.optLong("sent") ?: 0
        // the phone's clock may have been set back; a letter an hour older is no longer an old letter
        if (sent < had && had - sent < 3_600_000) return
        val apart = wallNow() - sent
        val e = p.edit()
        // the quickest of the last few letters is closest to the true difference; the rest of it was travel
        if (Math.abs(apart) < FRESH_MS) (listOf(apart) + (p.getString("aparts", "") ?: "").split(' ').mapNotNull { it.toLongOrNull() }).take(8)
            .let { e.putString("aparts", it.joinToString(" ")).putLong("ahead", it.min()) }
        val read = letter.optJSONArray("read") ?: JSONArray()
        val ids = (0 until read.length()).map { read.getString(it) }
        e.putString("letter", letter.toString()).putString("notes", JSONArray(notes(c).filter { it.getString("id") !in ids }).toString()).commit()
        log("letter: ${letter.optJSONObject("state")?.let { "${it.optString("workoutId")} rev ${it.opt("rev")} ${it.optString("status")}" } ?: "no workout"}, $apart ms, ${notes(c).size} waiting")
        changed(c)
    }

    /** Something he did here. False when it makes no sense for the workout as it is, and then nothing happened. */
    @Synchronized
    fun act(c: Context, command: String, params: JSONObject = JSONObject()): Boolean {
        val state = running(c) ?: return false
        val note = JSONObject().put("id", "w:${UUID.randomUUID()}").put("at", now(c)).put("workoutId", state.getString("workoutId")).put("command", command).put("params", params)
        state.optJSONObject("rest")?.let { note.put("restOf", it.getString("afterSetId")) }
        state.optJSONArray("undo")?.let { it.optJSONObject(it.length() - 1) }?.let { note.put("undoes", it.optString("setId")) }
        if (command == "set.done") Rules.setsOf(state).firstOrNull { it.getString("id") == params.optString("setId") }?.let {
            note.put("exerciseId", it.getString("exerciseId")).put("shown", Rules.copy(it.getJSONObject("plan"))) }
        val after = FromWrist.ahead(state, listOf(note), now(c))
        if (after === state) { log("$command: not now"); return false }
        prefs(c).edit().putString("notes", JSONArray(notes(c) + note).toString()).commit()
        log("$command ${note.getString("id")}")
        changed(c)
        return true
    }

    /** Everything that follows from the workout: the letter back, the next buzz, the bar on the watch face, the screen. */
    fun changed(c: Context) {
        Bell.check(c)
        Link.send(c)
        Bar.show(c)
        synchronized(watchers) { watchers.toList() }.forEach { it() }
    }
    fun watch(f: () -> Unit) { synchronized(watchers) { watchers += f } }
    fun unwatch(f: () -> Unit) { synchronized(watchers) { watchers -= f } }
}
