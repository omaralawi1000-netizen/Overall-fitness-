package dev.aven2.core

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.health.connect.AggregateRecordsGroupedByPeriodResponse
import android.health.connect.AggregateRecordsRequest
import android.health.connect.AggregateRecordsResponse
import android.health.connect.HealthConnectException
import android.health.connect.HealthConnectManager
import android.health.connect.LocalTimeRangeFilter
import android.health.connect.ReadRecordsRequestUsingFilters
import android.health.connect.ReadRecordsResponse
import android.health.connect.RecordIdFilter
import android.health.connect.TimeInstantRangeFilter
import android.health.connect.datatypes.ActiveCaloriesBurnedRecord
import android.health.connect.datatypes.AggregationType
import android.health.connect.datatypes.BodyFatRecord
import android.health.connect.datatypes.DistanceRecord
import android.health.connect.datatypes.ExerciseSessionRecord
import android.health.connect.datatypes.HeartRateRecord
import android.health.connect.datatypes.HeartRateVariabilityRmssdRecord
import android.health.connect.datatypes.LeanBodyMassRecord
import android.health.connect.datatypes.Metadata
import android.health.connect.datatypes.NutritionRecord
import android.health.connect.datatypes.OxygenSaturationRecord
import android.health.connect.datatypes.Record
import android.health.connect.datatypes.RespiratoryRateRecord
import android.health.connect.datatypes.RestingHeartRateRecord
import android.health.connect.datatypes.SleepSessionRecord
import android.health.connect.datatypes.StepsRecord
import android.health.connect.datatypes.Vo2MaxRecord
import android.health.connect.datatypes.WeightRecord
import android.health.connect.datatypes.units.Energy
import android.health.connect.datatypes.units.Length
import android.health.connect.datatypes.units.Mass
import android.os.Build
import android.os.OutcomeReceiver
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId
import java.util.concurrent.CompletableFuture
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit

/**
 * Health Connect, where Samsung Health puts what the watch measured: hands over what is there and writes what it is given.
 * It decides nothing. What counts, what is a copy and what the person changed is src/health/watch.ts (in) and
 * src/health/send.ts (out). Android's own classes, no library, so only from Android 14; [supported] first.
 *
 * Every kind says for itself whether it was read: "off" (not allowed) and "failed" are never the same as "nothing there".
 */
object Watch {
  private const val P = "android.permission.health."
  const val HISTORY = P + "READ_HEALTH_DATA_HISTORY"
  const val BACKGROUND = P + "READ_HEALTH_DATA_IN_BACKGROUND"
  /** WatchKind (src/health/watch.ts) and the permission it needs. */
  private val READS = linkedMapOf(
    "steps" to "READ_STEPS", "distance" to "READ_DISTANCE", "activeKcal" to "READ_ACTIVE_CALORIES_BURNED", "sleep" to "READ_SLEEP",
    "heart" to "READ_HEART_RATE", "workouts" to "READ_EXERCISE", "weight" to "READ_WEIGHT", "restHr" to "READ_RESTING_HEART_RATE",
    "hrv" to "READ_HEART_RATE_VARIABILITY", "spo2" to "READ_OXYGEN_SATURATION", "respRate" to "READ_RESPIRATORY_RATE",
    "vo2max" to "READ_VO2_MAX", "bodyFat" to "READ_BODY_FAT", "leanKg" to "READ_LEAN_BODY_MASS",
  )
  private val WRITES = linkedMapOf("weight" to "WRITE_WEIGHT", "food" to "WRITE_NUTRITION")
  private const val WAIT_SEC = 20L

  fun supported() = Build.VERSION.SDK_INT >= 34

  private fun allowed(c: Context, permission: String) = c.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

  /** What Android lets Aven do. `ask`: every permission, for the one question. The two newest exist from Android 15. */
  fun state(c: Context): JSONObject {
    val ok = supported() && c.getSystemService(HealthConnectManager::class.java) != null
    val o = JSONObject().put("supported", ok)
    if (!ok) return o
    val newer = Build.VERSION.SDK_INT >= 35
    return o.put("reads", names(c, READS)).put("writes", names(c, WRITES))
      .put("history", newer && allowed(c, HISTORY)).put("background", newer && allowed(c, BACKGROUND))
      .put("ask", JSONArray((READS.values + WRITES.values).map { P + it } + if (newer) listOf(HISTORY, BACKGROUND) else emptyList()))
  }
  private fun names(c: Context, of: Map<String, String>) = JSONArray(of.filterValues { allowed(c, P + it) }.keys)

  /** Android's own page with Aven's switches; false when the phone has none. */
  fun openPermissions(c: Context): Boolean = try {
    c.startActivity(Intent(HealthConnectManager.ACTION_MANAGE_HEALTH_PERMISSIONS).putExtra(Intent.EXTRA_PACKAGE_NAME, c.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    true
  } catch (_: RuntimeException) { false }

  // ── reading ─────────────────────────────────────────────

  /** Everything between two moments, as WatchRead (src/health/watch.ts). Takes seconds: never on the main thread. */
  fun read(c: Context, from: Long, to: Long): JSONObject {
    val hc = c.getSystemService(HealthConnectManager::class.java)
    val zone = ZoneId.systemDefault()
    val began = System.currentTimeMillis()
    val before = questions
    val took = mutableListOf<String>()
    val a = Instant.ofEpochMilli(from)
    val z = Instant.ofEpochMilli(to)
    val kinds = JSONObject()
    val out = JSONObject().put("from", from).put("to", to).put("kinds", kinds)
    /** One kind by itself: what goes wrong with it leaves the others alone. */
    fun kind(name: String, get: () -> Unit) {
      if (!allowed(c, P + READS.getValue(name))) { kinds.put(name, "off"); return }
      val start = System.currentTimeMillis()
      kinds.put(name, try { get(); "ok" } catch (e: Exception) { noteOnce(name, e); "failed" })
      took += "$name ${System.currentTimeMillis() - start}"
    }

    val days = sortedMapOf<LocalDate, JSONObject>()
    val first = a.atZone(zone).toLocalDate()
    val last = z.minusMillis(1).atZone(zone).toLocalDate()
    fun <T : Any> eachDay(type: AggregationType<T>, key: String, number: (T) -> Double) {
      for (r in perDay(hc, type, first, last)) r.get(type)?.let { v ->
        val day = (r.startTime as LocalDateTime).toLocalDate()
        days.getOrPut(day) { JSONObject().put("day", day.toString()) }.put(key, number(v))
      }
    }
    kind("steps") { eachDay(StepsRecord.STEPS_COUNT_TOTAL, "steps") { it.toDouble() } }
    kind("distance") { eachDay(DistanceRecord.DISTANCE_TOTAL, "distanceM") { it.inMeters } }
    kind("activeKcal") { eachDay(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL, "activeKcal") { it.inCalories / 1000 } }
    out.put("days", JSONArray(days.values))

    val nights = mutableListOf<JSONObject>()
    kind("sleep") {
      for (s in records(hc, SleepSessionRecord::class.java, a, z)) nights += entry(s).put("start", s.startTime.toEpochMilli()).put("end", s.endTime.toEpochMilli())
        .put("stages", JSONArray(s.stages.map { JSONArray(listOf(it.type, it.startTime.toEpochMilli(), it.endTime.toEpochMilli())) })).put("heart", JSONArray())
    }
    val sports = mutableListOf<JSONObject>()
    kind("workouts") {
      for (w in records(hc, ExerciseSessionRecord::class.java, a, z)) sports += entry(w).put("type", w.exerciseType).putOpt("title", w.title?.toString())
        .put("start", w.startTime.toEpochMilli()).put("end", w.endTime.toEpochMilli())
    }
    kind("heart") {
      for (n in nights) {
        val start = Instant.ofEpochMilli(n.getLong("start"))
        val beats = records(hc, HeartRateRecord::class.java, start, Instant.ofEpochMilli(n.getLong("end"))).flatMap { it.samples }
        n.put("heart", JSONArray(beats.map { JSONArray(listOf((it.time.toEpochMilli() - start.toEpochMilli()) / 1000, it.beatsPerMinute)) }))
      }
    }
    // A workout's own numbers, all of them in one question. A kind that couldn't be read is said too, or its number would look taken away
    val numbers = mapOf<String, List<AggregationType<*>>>("heart" to listOf(HeartRateRecord.BPM_AVG, HeartRateRecord.BPM_MAX),
      "activeKcal" to listOf(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL), "distance" to listOf(DistanceRecord.DISTANCE_TOTAL))
    val workoutsFrom = System.currentTimeMillis()
    for (w in sports) {
      val asked = numbers.filterKeys { kinds.optString(it) == "ok" }
      if (asked.isEmpty()) break
      val together = try { during(hc, w, asked.values.flatten()) } catch (_: Exception) { null }
      for ((name, types) in asked) try {
        val r = together ?: during(hc, w, types)
        when (name) {
          "heart" -> w.putOpt("avgHr", r.number(HeartRateRecord.BPM_AVG)).putOpt("maxHr", r.number(HeartRateRecord.BPM_MAX))
          "activeKcal" -> w.putOpt("kcal", r.number(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)?.let { it.inCalories / 1000 })
          "distance" -> w.putOpt("distanceM", r.number(DistanceRecord.DISTANCE_TOTAL)?.inMeters)
        }
      } catch (e: Exception) { noteOnce("workout $name", e); kinds.put(name, "failed") }
    }
    took += "workout numbers ${System.currentTimeMillis() - workoutsFrom}"
    out.put("sleep", JSONArray(nights)).put("workouts", JSONArray(sports))

    val weights = JSONArray()
    kind("weight") { for (w in records(hc, WeightRecord::class.java, a, z)) weights.put(entry(w).put("at", w.time.toEpochMilli()).put("kg", w.weight.inGrams / 1000)) }
    out.put("weights", weights)

    val points = JSONArray()
    fun point(name: String, r: Record, at: Instant, value: Double) { points.put(JSONObject().put("kind", name).put("app", r.metadata.dataOrigin.packageName ?: "").put("at", at.toEpochMilli()).put("value", value)) }
    kind("restHr") { for (r in records(hc, RestingHeartRateRecord::class.java, a, z)) point("restHr", r, r.time, r.beatsPerMinute.toDouble()) }
    kind("hrv") { for (r in records(hc, HeartRateVariabilityRmssdRecord::class.java, a, z)) point("hrv", r, r.time, r.heartRateVariabilityMillis) }
    kind("spo2") { for (r in records(hc, OxygenSaturationRecord::class.java, a, z)) point("spo2", r, r.time, r.percentage.value) }
    kind("respRate") { for (r in records(hc, RespiratoryRateRecord::class.java, a, z)) point("respRate", r, r.time, r.rate) }
    kind("vo2max") { for (r in records(hc, Vo2MaxRecord::class.java, a, z)) point("vo2max", r, r.time, r.vo2MillilitersPerMinuteKilogram) }
    kind("bodyFat") { for (r in records(hc, BodyFatRecord::class.java, a, z)) point("bodyFat", r, r.time, r.percentage.value) }
    kind("leanKg") { for (r in records(hc, LeanBodyMassRecord::class.java, a, z)) point("leanKg", r, r.time, r.mass.inGrams / 1000) }
    // how long it took and where the time went, never a health number
    android.util.Log.i("aven-watch", "${(to - from) / 86_400_000} days: ${questions - before} questions, ${System.currentTimeMillis() - began} ms (${took.joinToString()})")
    return out.put("points", points)
  }

  /** Today's steps so far, for a note while the app is closed; null when there is no count. */
  fun stepsToday(c: Context): Long? {
    if (!supported() || !allowed(c, P + "READ_STEPS")) return null
    val today = LocalDate.now()
    return perDay(c.getSystemService(HealthConnectManager::class.java), StepsRecord.STEPS_COUNT_TOTAL, today, today).firstNotNullOfOrNull { it.get(StepsRecord.STEPS_COUNT_TOTAL) }
  }

  private fun entry(r: Record) = JSONObject().put("id", r.metadata.id).put("app", r.metadata.dataOrigin.packageName ?: "").put("seen", r.metadata.lastModifiedTime.toEpochMilli())

  private fun <T : Record> records(hc: HealthConnectManager, type: Class<T>, from: Instant, to: Instant): List<T> {
    val out = mutableListOf<T>()
    var page = -1L
    do {
      // a page token carries its own order, and Health Connect refuses the two together
      val ask = ReadRecordsRequestUsingFilters.Builder(type).setTimeRangeFilter(TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(to).build()).setPageSize(1000)
      if (page != -1L) ask.setPageToken(page) else ask.setAscending(true)
      val got = wait<ReadRecordsResponse<T>> { on, result -> hc.readRecords(ask.build(), on, result) }
      out += got.records
      page = got.nextPageToken
    } while (page != -1L)
    return out
  }

  private fun <T : Any> perDay(hc: HealthConnectManager, type: AggregationType<T>, first: LocalDate, last: LocalDate): List<AggregateRecordsGroupedByPeriodResponse<T>> {
    val range = LocalTimeRangeFilter.Builder().setStartTime(first.atStartOfDay()).setEndTime(last.plusDays(1).atStartOfDay()).build()
    return wait { on, result -> hc.aggregateGroupByPeriod(AggregateRecordsRequest.Builder<T>(range).addAggregationType(type).build(), Period.ofDays(1), on, result) }
  }

  @Suppress("UNCHECKED_CAST") // one question may ask for a heart rate, an energy and a length; each answer comes back as its own type
  private fun during(hc: HealthConnectManager, w: JSONObject, types: List<AggregationType<*>>): AggregateRecordsResponse<Any> {
    val range = TimeInstantRangeFilter.Builder().setStartTime(Instant.ofEpochMilli(w.getLong("start"))).setEndTime(Instant.ofEpochMilli(w.getLong("end"))).build()
    val ask = AggregateRecordsRequest.Builder<Any>(range)
    for (t in types) ask.addAggregationType(t as AggregationType<Any>)
    return wait { on, result -> hc.aggregate(ask.build(), on, result) }
  }
  @Suppress("UNCHECKED_CAST")
  private fun <T : Any> AggregateRecordsResponse<Any>.number(type: AggregationType<T>): T? = get(type as AggregationType<Any>) as T?

  // ── writing ─────────────────────────────────────────────

  /**
   * SendPlan (src/health/send.ts) into Health Connect. An entry with an id that is already there replaces it, so sending
   * the same day twice makes no second one. Throws when it couldn't; what was asked for then goes again next time.
   */
  fun write(c: Context, plan: JSONObject) {
    val hc = c.getSystemService(HealthConnectManager::class.java)
    val version = System.currentTimeMillis()
    fun meta(id: String) = Metadata.Builder().setClientRecordId(id).setClientRecordVersion(version).setRecordingMethod(Metadata.RECORDING_METHOD_MANUAL_ENTRY).build()
    val put = mutableListOf<Record>()
    for (w in plan.getJSONArray("weights").objects()) put += WeightRecord.Builder(meta(w.getString("id")), Instant.ofEpochMilli(w.getLong("at")), Mass.fromGrams(w.getDouble("kg") * 1000)).build()
    for (f in plan.getJSONArray("foods").objects()) {
      val b = NutritionRecord.Builder(meta(f.getString("id")), Instant.ofEpochMilli(f.getLong("start")), Instant.ofEpochMilli(f.getLong("end"))).setMealType(f.getInt("meal")).setMealName(f.getString("name"))
      if (f.has("kcal")) b.setEnergy(Energy.fromCalories(f.getDouble("kcal") * 1000))
      if (f.has("protein")) b.setProtein(Mass.fromGrams(f.getDouble("protein")))
      if (f.has("carbs")) b.setTotalCarbohydrate(Mass.fromGrams(f.getDouble("carbs")))
      if (f.has("fat")) b.setTotalFat(Mass.fromGrams(f.getDouble("fat")))
      put += b.build()
    }
    for (some in put.chunked(200)) wait { on, result -> hc.insertRecords(some, on, result) }
    val gone = plan.getJSONArray("goneWeights").strings().map { RecordIdFilter.fromClientRecordId(WeightRecord::class.java, it) } +
      plan.getJSONArray("goneFoods").strings().map { RecordIdFilter.fromClientRecordId(NutritionRecord::class.java, it) }
    for (some in gone.chunked(200)) wait<Void?> { on, result -> hc.deleteRecords(some, on, result) }
  }

  // ── helpers ─────────────────────────────────────────────

  private fun JSONArray.objects() = (0 until length()).map { getJSONObject(it) }
  private fun JSONArray.strings() = (0 until length()).map { getString(it) }

  /** Android answers one at a time, and an app in front may ask 2,000 in a quarter of an hour (HealthFitness, RateLimiter.java): the fewer the better. */
  @Volatile private var questions = 0
  private fun <T> wait(ask: (Executor, OutcomeReceiver<T, HealthConnectException>) -> Unit): T {
    val done = CompletableFuture<T>()
    questions++
    ask(Runnable::run, object : OutcomeReceiver<T, HealthConnectException> {
      override fun onResult(result: T) { done.complete(result) }
      override fun onError(error: HealthConnectException) { done.completeExceptionally(error) }
    })
    return done.get(WAIT_SEC, TimeUnit.SECONDS)
  }

  /** What kind failed and how, never a health number. */
  private fun noteOnce(what: String, e: Exception) { android.util.Log.w("aven-watch", "$what: ${(e.cause ?: e).javaClass.simpleName} ${(e.cause as? HealthConnectException)?.errorCode ?: ""}") }
}
