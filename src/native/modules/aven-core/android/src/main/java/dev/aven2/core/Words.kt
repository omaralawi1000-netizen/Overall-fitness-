package dev.aven2.core

import org.json.JSONObject
import java.math.RoundingMode
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale

/**
 * What the lock screen says, in the workout's own language and weight unit, in the same words and numbers as the workout
 * screen (src/native/screens/train/words.ts, `nextLine`): "Bench press", "Set 2 · 82.5 kg × 8".
 */
object Words {
  private const val KG_PER_LB = 0.45359237
  private val W = mapOf(
    "set" to ("Set" to "Sæt"), "warmup" to ("Warm-up" to "Opvarmning"), "reps" to ("reps" to "gent."), "rest" to ("Rest" to "Pause"),
    "restOver" to ("Rest over" to "Pausen er slut"), "go" to ("Go" to "Kør"), "allDone" to ("Every set is done" to "Alle sæt er lavet"), "noneYet" to ("Add your first exercise" to "Tilføj din første øvelse"), "paused" to ("Paused" to "På pause"),
    "done" to ("Done" to "Færdig"), "skip" to ("Skip" to "Spring over"), "resume" to ("Resume" to "Fortsæt"), "open" to ("Open Aven" to "Åbn Aven"),
    "workout" to ("Workout" to "Træning"), "of" to ("of" to "af"), "sets" to ("sets" to "sæt"),
    "again" to ("Still resting?" to "Stadig pause?"), "still" to ("Still training?" to "Stadig i gang?"), "finishIt" to ("Finish the workout?" to "Vil du afslutte træningen?"),
    "finish" to ("Finish" to "Afslut"), "saved" to ("Workout saved" to "Træningen er gemt"),
    "inHour" to ("In an hour" to "Om en time"), "wasFor" to ("This was for" to "Den var til kl."), "yesterday" to ("yesterday" to "i går"),
  )

  fun lang(state: JSONObject) = state.optString("lang", "en")
  fun of(lang: String, key: String): String = W.getValue(key).let { if (lang == "da") it.second else it.first }

  private fun fmt(v: Double, lang: String, decimals: Int): String =
    DecimalFormat("#,##0.##", DecimalFormatSymbols(if (lang == "da") Locale.forLanguageTag("da-DK") else Locale.UK)).apply { maximumFractionDigits = decimals; roundingMode = RoundingMode.HALF_UP }.format(v)

  /** "82.5 kg × 8", "12 reps", "45 s", "5.2 km"; empty when nothing is planned. */
  fun numbers(plan: JSONObject, unit: String, lang: String): String {
    val kg = Rules.num(plan.opt("kg")); val reps = Rules.num(plan.opt("reps"))
    val sec = Rules.num(plan.opt("durationSec")); val m = Rules.num(plan.opt("distanceM"))
    return when {
      kg != null -> "${fmt(if (unit == "lb") kg / KG_PER_LB else kg, lang, if (unit == "lb") 0 else 2)} $unit" + (reps?.let { " × ${fmt(it, lang, 0)}" } ?: "")
      reps != null -> "${fmt(reps, lang, 0)} ${of(lang, "reps")}"
      m != null -> "${fmt(m / 1000, lang, 2)} km"
      sec != null -> "${fmt(sec, lang, 0)} s"
      else -> ""
    }
  }

  /** The same where there is room for a few letters: "82.5×8", "12 reps". */
  fun tiny(plan: JSONObject, unit: String, lang: String) = numbers(plan, unit, lang).replace(" $unit × ", "×").ifEmpty { null }

  /** The time left in steps of ten seconds, "1:50": it is only drawn again when a step is over (WorkoutService). */
  fun left(ms: Long): String = (((ms + 9_999) / 10_000).coerceAtLeast(0) * 10).let { "${it / 60}:${(it % 60).toString().padStart(2, '0')}" }

  /** "Set 2 · 80 kg × 8": numbered within its exercise, warm-ups by name. */
  fun set(state: JSONObject, set: JSONObject): String {
    val lang = lang(state)
    val name = if (set.getString("type") == "warmup") of(lang, "warmup") else {
      val working = Rules.setsOf(state).filter { it.getString("slotId") == set.getString("slotId") && it.getString("type") != "warmup" }
      "${of(lang, "set")} ${working.indexOfFirst { it.getString("id") == set.getString("id") } + 1}"
    }
    return listOf(name, numbers(set.getJSONObject("plan"), state.optString("unit", "kg"), lang)).filter { it.isNotEmpty() }.joinToString(" · ")
  }

  /** "3 of 9 sets", for the workout while the alert says what is next. */
  fun progress(state: JSONObject): String {
    val sets = Rules.setsOf(state).filter { !it.has("out") }
    val lang = lang(state)
    return "${sets.count { it.has("done") }} ${of(lang, "of")} ${sets.size} ${of(lang, "sets")}"
  }

  /** What stands where the next set would: nothing in the workout yet, or every set done. */
  fun nothingNext(state: JSONObject): String = of(lang(state), if (Rules.setsOf(state).isEmpty()) "noneYet" else "allDone")

  /** The next set on one line, or why there is none. */
  fun next(state: JSONObject): String = Rules.nextSet(Rules.setsOf(state))?.let { "${it.getString("exercise")} · ${set(state, it)}" } ?: nothingNext(state)
}
