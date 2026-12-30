package dev.aven2.watch

import dev.aven2.core.FromWrist
import dev.aven2.core.Rules
import org.json.JSONArray
import org.json.JSONObject

/**
 * The phone's side for the tests: the real rules and the real reading of notes (FromWrist), on a clock of its own, with letters
 * that arrive only while the two are together. The phone's own file and alarms are CorePhoneTest's.
 */
class Phone(var mono: Double = 1_000_000.0, private val offset: Double = 1_798_660_000_000.0) {
    var state: JSONObject? = null
    private var read = JSONArray()
    private val answered = HashMap<String, Boolean>()
    val wall get() = offset + mono
    private var n = 0

    fun set(id: String, ex: String, name: String, kg: Double?, reps: Int?, rest: Int = 90, type: String = "working", last: Pair<Double, Int>? = null) = JSONObject().put("id", id).put("slotId", "slot-$ex").put("exerciseId", ex)
        .put("exercise", name).put("type", type).put("restSec", rest).put("plan", JSONObject().also { if (kg != null) it.put("kg", Rules.n(kg)); if (reps != null) it.put("reps", reps) })
        .also { s -> last?.let { (kg, reps) -> s.put("last", JSONObject().put("kg", Rules.n(kg)).put("reps", reps)) } }
    val push get() = listOf(set("s1", "barbell-row", "Barbell row", 65.0, 8, last = 62.5 to 8), set("s2", "barbell-row", "Barbell row", 65.0, 8, last = 62.5 to 7), set("s3", "barbell-row", "Barbell row", 65.0, 7, last = 62.5 to 7),
        set("s4", "lat-pulldown", "Lat pulldown", 45.0, 10), set("s5", "lat-pulldown", "Lat pulldown", 45.0, 10))

    fun ask(command: String, params: JSONObject = JSONObject(), source: String = "screen"): JSONObject {
        val q = JSONObject().put("requestId", "p${++n}").put("command", command).put("source", source).put("workoutId", state?.takeIf { command != "workout.start" }?.getString("workoutId") ?: "w1")
            .put("forRev", if (command == "workout.start") 0 else state!!.getLong("rev")).put("atWall", wall).put("atMono", mono).put("params", params)
        val d = Rules.decide(state, q)
        if (d is Rules.Decision.Accepted) state = d.state
        return Rules.answer(d, state)
    }
    fun start(sets: List<JSONObject> = push, lang: String = "en") = ask("workout.start", JSONObject().put("title", "Pull").put("sets", JSONArray(sets)).put("lang", lang).put("unit", "kg"))
    fun done(id: String) = ask("set.done", JSONObject().put("setId", id))

    fun letter() = JSONObject().put("state", FromWrist.slim(state) ?: JSONObject.NULL).put("read", read).put("until", wall + 7_200_000).put("sent", wall.toLong())
    /** The watch's letter, read as Wrist.read does. */
    fun read(bytes: ByteArray) {
        val notes = JSONObject(String(bytes)).getJSONArray("notes")
        val ids = JSONArray()
        for (i in 0 until notes.length()) {
            val note = notes.getJSONObject(i); val id = note.getString("id"); ids.put(id)
            if (answered.put(id, true) != null) continue
            val q = FromWrist.request(state, note, wall, offset)
            if (q != null && FromWrist.fits(state, note)) (Rules.decide(state, q) as? Rules.Decision.Accepted)?.let { state = it.state }
            else FromWrist.late(state, note, state?.getLong("seq") ?: 0, null, wall, offset)?.let { l -> state = l.state ?: state }
        }
        if (ids.length() > 0) read = ids
    }
}
