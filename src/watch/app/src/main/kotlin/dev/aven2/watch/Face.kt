package dev.aven2.watch

import dev.aven2.core.Rules
import dev.aven2.core.Words
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** One set as the watch shows it. `parts`: the big numbers with their units, 65 kg and 8 reps. `last`: the same set last time, "62.5 × 7". */
class Item(val id: String, val name: String, val sub: String, val number: Int, val warm: Boolean, val parts: List<Part>, val line: String, val last: String? = null) {
    class Part(val key: String, val value: Double, val text: String, val unit: String)
}

/** What the screen shows, worked out from the workout: everything the drawing needs, and nothing it has to ask for. Pure. */
class Face(val kind: Kind, val lang: String, val unit: String, val cur: Item?, val done: Item?, val ends: Double, val totalSec: Double, val canFix: Boolean, val count: Int) {
    enum class Kind { NONE, SAVED, SET, REST, GO, PAUSED, ALL }

    fun say(key: String) = WORDS.getValue(key).let { if (lang == "da") it.second else it.first }

    companion object {
        private const val KG_PER_LB = 0.45359237
        private val WORDS = mapOf(
            "done" to ("Done" to "Færdig"), "start" to ("Start" to "Start"), "more" to ("+15 s" to "+15 s"), "go" to ("Go" to "Kør"), "next" to ("Next" to "Næste"),
            "over" to ("over" to "over"), "last" to ("Last time" to "Sidst"), "fix" to ("Fix set" to "Ret sæt"), "paused" to ("Paused" to "På pause"), "resume" to ("Resume" to "Fortsæt"),
            "all" to ("All done" to "Det var det"), "sets" to ("sets" to "sæt"), "finish" to ("Hold to finish" to "Hold for at slutte"),
            "none" to ("Ready when you are" to "Klar når du er"), "none2" to ("Start on your phone" to "Start på telefonen"),
            "saved" to ("Workout saved" to "Træningen er gemt"), "saved2" to ("It's on your phone" to "Den er på telefonen"), "saved3" to ("Your phone gets it when it's near" to "Telefonen får den, når den er nær"),
            "until" to ("Rest until" to "Pause til"), "yours" to ("Your set" to "Dit sæt"), "waiting" to ("Kept on the watch" to "Gemt på uret"), "noNotes" to ("Notifications are off" to "Notifikationer er slået fra"),
        )

        fun of(state: JSONObject?, now: Double): Face {
            val lang = state?.optString("lang", "en") ?: "en"
            val unit = state?.optString("unit", "kg") ?: "kg"
            if (state == null) return Face(Kind.NONE, lang, unit, null, null, 0.0, 0.0, false, 0)
            if (state.optString("status") != "running") return Face(Kind.SAVED, lang, unit, null, null, 0.0, 0.0, false, 0)
            val sets = Rules.setsOf(state)
            val next = Rules.nextSet(sets)
            val rest = state.optJSONObject("rest")
            val ends = Rules.num(rest?.opt("endsAtWall")) ?: 0.0
            val undo = state.optJSONArray("undo")
            val last = undo?.optJSONObject(undo.length() - 1)?.takeIf { it.optString("command") == "set.done" }?.optString("setId")
            val before = sets.firstOrNull { it.getString("id") == (rest?.optString("afterSetId") ?: last) }
            val kind = when {
                state.opt("paused") == true -> Kind.PAUSED
                next == null -> if (sets.isEmpty()) Kind.NONE else Kind.ALL
                rest == null || rest.getString("phase") == "paused" -> Kind.SET
                rest.getString("phase") == "running" && ends > now -> Kind.REST
                else -> Kind.GO
            }
            return Face(kind, lang, unit, next?.let { item(it, sets, state) }, before?.let { item(it, sets, state) }, ends, Rules.num(rest?.opt("totalSec")) ?: 0.0,
                last != null && last == before?.getString("id"), sets.count { it.has("done") })
        }

        private fun item(set: JSONObject, sets: List<JSONObject>, state: JSONObject): Item {
            val lang = state.optString("lang", "en")
            val unit = state.optString("unit", "kg")
            val warm = set.getString("type") == "warmup"
            val (n, of) = Names.number(set, sets)
            val plan = set.optJSONObject("done") ?: set.getJSONObject("plan")
            val sub = if (warm) Words.of(lang, "warmup") else "${Words.of(lang, "set")} $n ${Words.of(lang, "of")} $of"
            return Item(set.getString("id"), set.getString("exercise"), sub, n, warm, parts(plan, unit, lang), Words.numbers(plan, unit, lang),
                set.optJSONObject("last")?.let { Words.numbers(it, unit, lang).replace(" $unit × ", " × ") }?.ifEmpty { null })
        }

        fun parts(plan: JSONObject, unit: String, lang: String): List<Item.Part> {
            fun num(k: String) = Rules.num(plan.opt(k))
            val out = ArrayList<Item.Part>()
            num("kg")?.let { kg -> val v = if (unit == "lb") Math.round(kg / KG_PER_LB).toDouble() else kg; out += Item.Part("kg", v, text(v, lang), unit) }
            num("reps")?.let { out += Item.Part("reps", it, text(it, lang), Words.of(lang, "reps")) }
            if (out.isEmpty()) num("distanceM")?.let { out += Item.Part("distanceM", it, text(Math.round(it / 10) / 100.0, lang), "km") }
            if (out.isEmpty()) num("durationSec")?.let { out += Item.Part("durationSec", it, text(it, lang), "s") }
            return out
        }
        fun text(v: Double, lang: String) = (if (v == Math.floor(v)) v.toLong().toString() else "%.2f".format(Locale.ROOT, v).trimEnd('0')).let { if (lang == "da") it.replace('.', ',') else it }

        /** One step of the edge or the finger. */
        fun stepOf(key: String, unit: String) = when (key) { "kg" -> if (unit == "lb") 5.0 else 2.5; "durationSec" -> 5.0; else -> 1.0 }
        /** Back to what the workout keeps: kilos, whatever he reads. */
        fun kept(key: String, v: Double, unit: String): Any = Rules.n(if (key == "kg" && unit == "lb") Math.round(v * KG_PER_LB * 100) / 100.0 else v)

        fun clock(at: Date): String = SimpleDateFormat("H:mm", Locale.ROOT).format(at)
    }
}
