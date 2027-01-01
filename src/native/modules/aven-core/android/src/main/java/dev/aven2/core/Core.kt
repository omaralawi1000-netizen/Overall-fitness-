package dev.aven2.core

import android.content.Context
import android.content.Intent
import android.database.sqlite.SQLiteException
import android.os.Process
import android.os.SystemClock
import org.json.JSONObject

/**
 * The core in the `:core` process: every request from every surface (the app's screen, a notification button, an
 * alarm, the service's own timer, a way back in) goes through `handle`, one at a time. The order of a step is the
 * plan's (MASTER-PLAN.md 2.2): arm the new alarm beside the old one, save the line, state and answer in one
 * transaction, cancel the old alarm, then redraw the notification. A crash anywhere leaves at least the alarm that
 * matches what is saved, and `repair` puts the rest right on the next way back in.
 *
 * Who saves what: a tap in Aven is saved in history first and handed to the core whole (`workout.adopt`); a tap on the lock
 * screen or the watch is saved here first, as a line, and recorded into history from it (docs/contracts.md).
 */
object Core {
  @Volatile private var store: Store? = null
  /** Set only when the test build's door is in the manifest: crash points work only then. */
  @Volatile var doorOpen = false

  /** Told to the app's process: something was tapped outside it, and there are lines to record (AvenCoreModule). */
  const val SAVED = "dev.aven2.core.SAVED"
  const val SERVICE_RESTARTED = "service restarted"
  /** An alarm that came late is still worth saying within this; the workout screen also says "Go" as long (RestBar.tsx, OVER_MS). */
  const val OVER_MS = 180_000L
  /** The ordinary clock drifts a little against the time since boot; more than this and somebody set it. */
  private const val CLOCK_MOVED_MS = 2_000L
  /** Without a sign of him for this long a workout is forgotten (engine/workout.ts, FORGOTTEN_AFTER_MS) and leaves the lock screen. */
  private const val FORGOTTEN_MS = 2 * 3_600_000L
  /** While he is busy in Aven, the question looks again after this long. */
  private const val BUSY_MS = 60_000L
  /** When he last heard "Rest over", and until when the question waits for him to leave Aven. */
  private val REMIND_AT = listOf("rang", "waits")

  fun store(context: Context): Store = store ?: synchronized(this) { store ?: Store(context.applicationContext).also { store = it } }

  fun mono() = SystemClock.elapsedRealtime()
  fun wall() = wallNow()
  /** A test sets the clock with this. */
  internal var wallNow: () -> Long = System::currentTimeMillis

  fun log(context: Context, what: String) {
    store(context).log(wall(), mono(), what)
    android.util.Log.i("AvenCore", what)
  }

  /**
   * Test builds: stop the process dead at a named point, as Android killing it would (S1c). The point is cleared
   * before dying, so the next start does not die again.
   */
  fun crash(context: Context, point: String) {
    if (!doorOpen) return
    val s = store(context)
    if (s.meta("crashAt") != point) return
    s.setMeta("crashAt", null)
    log(context, "crash $point")
    Process.killProcess(Process.myPid())
  }

  /**
   * For what nobody waits for (a button, an alarm, a timer): a full phone must not stop the core. Nothing half is saved, the
   * notification keeps showing what is, and the next way back in tries again. False: it wasn't saved.
   */
  fun safely(what: String, run: () -> Unit): Boolean =
    try { run(); true } catch (e: SQLiteException) { android.util.Log.e("AvenCore", "$what could not be saved", e); false }

  /** One request, from anywhere. Fills in the phone's clocks when the sender left them out. */
  @Synchronized
  fun handle(context: Context, request: JSONObject): JSONObject {
    val s = store(context)
    val id = request.opt("requestId") as? String
    if (!id.isNullOrEmpty()) s.answer(id)?.let { WorkoutService.sync(context); return it } // stopped right after saving it, what is shown may lag
    if (!request.has("atMono") && !request.has("atWall")) checkClock(context)
    if (!request.has("atMono")) request.put("atMono", mono())
    if (!request.has("atWall")) request.put("atWall", wall())
    if (!request.has("boot")) request.put("boot", boot(context))
    val before = s.state()
    val d = Rules.decide(before, request, s.lastSeq(request.optString("workoutId")))
    val answer = Rules.answer(d, before)
    if (d is Rules.Decision.Refused) {
      s.save(id, answer, null, null, wall())
      log(context, "refused ${request.opt("command")} ${request.opt("source")} $id: ${d.reason}${d.detail?.let { " ($it)" } ?: ""}")
      return answer
    }
    d as Rules.Decision.Accepted
    val effect = d.line.getJSONObject("effect")
    val command = d.line.getString("command")
    crash(context, "before-arm:$command")
    effect.optJSONObject("arm")?.let { Alarms.arm(context, it.getString("ticket"), Rules.num(it.get("atMono"))!!.toLong()) }
    crash(context, "after-arm:$command")
    val touched = if (d.line.getString("source") != "system") wall() else effect.opt("shiftMs")?.let { touched(context) + Rules.num(it)!!.toLong() }
    try {
      s.save(id, answer, d.line, d.state, wall(), touched)
    } catch (e: SQLiteException) {
      effect.optJSONObject("arm")?.getString("ticket")?.takeIf { it != before?.optJSONObject("rest")?.optString("ticket") }?.let { Alarms.cancel(context, it) }
      throw e
    }
    log(context, "line ${d.line.getString("workoutId")}:${d.line.getLong("seq")} rev ${d.state.getLong("rev")} $command from ${d.line.getString("source")} ($id)")
    // the reminders' own times are ordinary clock times too
    effect.opt("shiftMs")?.let { by -> for (k in REMIND_AT) s.meta(k)?.toLongOrNull()?.let { s.setMeta(k, (it + Rules.num(by)!!.toLong()).toString()) } }
    crash(context, "after-save:$command")
    (effect.opt("cancel") as? String)?.let { Alarms.cancel(context, it) }
    crash(context, "after-cancel:$command")
    if (d.state.getLong("rev") != before?.optLong("rev")) Ring.clear(context) // the alert's button was for the workout as it was
    if (command == "workout.finish" && effect.optString("ended") == "finished") safely("after the workout") { Asked.finished(context, d.state.getString("workoutId")) }
    safely("a reminder") { remind(context) }
    safely("rest almost over") { Almost.check(context) }
    safely("time to train") { Remind.check(context) }
    safely("a reminder of his") { Asked.check(context) }
    WorkoutService.sync(context)
    crash(context, "after-notify:$command")
    if (command !in OWN) context.sendBroadcast(Intent(SAVED).setPackage(context.packageName))
    return answer
  }

  /** What he did on the watch that the open workout can't take any more, into its own workout (FromWrist.late). Null: nothing to do. */
  @Synchronized
  internal fun late(context: Context, note: JSONObject): JSONObject? {
    val s = store(context)
    val id = note.getString("id"); val workoutId = note.optString("workoutId")
    val had = s.lines(workoutId)
    val doneSeq = (0 until had.length()).map { had.getJSONObject(it) }.lastOrNull { it.optString("command") == "set.done" && it.optJSONObject("effect")?.optString("setId") == note.optString("undoes") && Rules.num(it.opt("atWall"))!! <= Rules.num(note.opt("at"))!! + 1000 }?.getLong("seq")
    val l = FromWrist.late(s.state(), note, s.lastSeq(workoutId), doneSeq, wall().toDouble(), (wall() - mono()).toDouble()) ?: return null
    val running = l.state?.optString("status") == "running"
    val answer = JSONObject().put("status", "accepted").put("seq", l.line.getLong("seq")).put("rev", l.line.getLong("rev"))
    s.save(id, answer, l.line, l.state, wall(), if (running) wall() else null)
    log(context, "late line $workoutId:${l.line.getLong("seq")} ${l.line.getString("command")} from watch ($id)")
    (l.line.getJSONObject("effect").opt("cancel") as? String)?.let { Alarms.cancel(context, it) }
    if (running) {
      Ring.clear(context)
      safely("a reminder") { remind(context) }
      safely("rest almost over") { Almost.check(context) }
      WorkoutService.sync(context)
    }
    context.sendBroadcast(Intent(SAVED).setPackage(context.packageName))
    return answer
  }

  /** Lines the app has nothing to do for: its own hand-over, and the alarm's. (A workout it closed comes back in the answer.) */
  private val OWN = setOf("workout.adopt", "rest.alarm", "rest.alerted")

  /** The clock was set, or the phone restarted: say so first, so every time kept is in the clock of now (journal.ts, `clock.moved`). */
  internal fun checkClock(context: Context) {
    val state = store(context).state()?.takeIf { it.getString("status") == "running" } ?: return
    val was = state.getJSONObject("clock")
    val at = mono(); val wall = wall()
    if (Rules.num(was.opt("boot")) == boot(context).toDouble() && Math.abs(wall - at - Rules.num(was.get("offset"))!!) <= CLOCK_MOVED_MS) return
    handle(context, systemRequest("clock:${boot(context)}:$at", "clock.moved", state.getString("workoutId"), JSONObject()).put("atMono", at).put("atWall", wall))
  }

  private fun touched(context: Context) = store(context).meta("touched")?.toLongOrNull() ?: 0L

  /** How long until the open workout counts as forgotten, and when that is. */
  fun untilForgotten(context: Context) = (forgottenAt(context) - wall()).coerceAtLeast(0)
  fun forgottenAt(context: Context) = touched(context) + FORGOTTEN_MS

  /** The workout to show: open, and not forgotten. */
  fun open(context: Context): JSONObject? = store(context).state()?.takeIf { it.getString("status") == "running" && untilForgotten(context) > 0 }

  /**
   * A rest's alarm (or the service's own timer) went off: end the rest, then ask Android to sound and buzz, then cross
   * "owed" off. Each is its own saved step, so a crash in between is found and finished by `repair`. One found over later
   * than `lateMs` is ended without a sound.
   */
  @Synchronized
  fun restOver(context: Context, ticket: String, by: String, lateMs: Long = OVER_MS) {
    val workoutId = store(context).state()?.optString("workoutId") ?: return
    val a = handle(context, systemRequest("$by:$ticket:${mono()}", "rest.alarm", workoutId, JSONObject().put("ticket", ticket)))
    if (a.getString("status") == "accepted") alert(context, ticket, workoutId, lateMs)
  }

  private fun alert(context: Context, ticket: String, workoutId: String, lateMs: Long) {
    val state = store(context).state() ?: return
    val overMs = mono() - Rules.num(state.getJSONObject("rest").get("endsAtMono"))!!.toLong()
    val how = if (overMs <= lateMs) "asked" else "quiet"
    if (how == "asked") {
      crash(context, "before-ask")
      store(context).setMeta("rang", wall().toString())
      Ring.say(context, state, Nudge.OVER)
      log(context, "asked Android to alert for $ticket")
      crash(context, "after-ask")
    } else log(context, "alert for $ticket too late ($overMs ms), left quiet")
    handle(context, systemRequest("alerted:$ticket", "rest.alerted", workoutId, JSONObject().put("ticket", ticket).put("how", how)))
    autoNext(context, workoutId)
  }

  /** The workout exactly as it is: a reminder is for this, and any change to the workout makes it an old one. */
  fun key(state: JSONObject) = "${state.getString("workoutId")}#${state.getLong("rev")}"

  /** How far the reminders are for this workout as it is (Nudge). */
  fun nudged(context: Context, state: JSONObject): Int =
    store(context).meta("nudged")?.takeIf { it.substringBeforeLast('!') == key(state) }?.substringAfterLast('!')?.toIntOrNull() ?: Nudge.OVER

  /**
   * Say the reminder that is due and set the alarm for the next one. Worked out from the saved workout every time, so it
   * doesn't matter who asks or how often. Each is said first and then written off, so a stop in between says it once more
   * rather than never; one long past is left out.
   */
  @Synchronized
  private fun remind(context: Context) {
    val s = store(context)
    val state = open(context)
    val now = wall()
    var at: Long? = null
    var ticket: String? = null
    if (state != null) {
      val said = nudged(context, state)
      val since = maxOf(touched(context), s.meta("rang")?.toLongOrNull() ?: 0L)
      val left = Nudge.steps(state, since.toDouble()).filter { it.n > said }
      val due = left.lastOrNull { it.at <= now }
      var next = left.firstOrNull { it.at > now }
      if (due != null) {
        // a question over the screen he is busy with would only be in the way: it waits until he has left Aven
        val late = now - maxOf(due.at.toLong(), s.meta("waits")?.toLongOrNull() ?: 0L) > OVER_MS
        if (!late && due.n == Nudge.ASK && Ring.inFront(context)) {
          next = Nudge.Step(due.n, now + BUSY_MS.toDouble())
          s.setMeta("waits", (now + BUSY_MS).toString())
        } else {
          log(context, "reminder ${due.n} for ${key(state)}${if (late) " too late, left quiet" else ""}")
          if (!late) Ring.say(context, state, due.n)
          s.setMeta("nudged", "${key(state)}!${due.n}")
        }
      }
      if (next != null) { ticket = "${key(state)}!${next.n}"; at = next.at.toLong() }
    }
    val was = s.meta("nudgeAlarm")
    if (was != null && was != ticket) Alarms.cancel(context, was)
    if (was != ticket) s.setMeta("nudgeAlarm", ticket)
    nextReminder = if (ticket == null) null else at!! - now + mono()
    if (ticket != null) Alarms.arm(context, ticket, nextReminder!!)
  }

  /** When the next reminder is due (mono), for the service's own timer where Android allows no exact alarm. */
  @Volatile var nextReminder: Long? = null
    private set

  /**
   * Test builds only (S1e): a run of rests with nothing talking to the phone. While the door's `autoNext` count is
   * above zero, each rest's alert is followed by the next set's Done, as if tapped on the screen, which starts the
   * next rest.
   */
  private fun autoNext(context: Context, workoutId: String) {
    if (!doorOpen) return
    val s = store(context)
    val left = s.meta("autoNext")?.toIntOrNull() ?: return
    if (left <= 0) return
    val state = s.state() ?: return
    val set = Rules.nextSet(Rules.setsOf(state)) ?: return
    s.setMeta("autoNext", (left - 1).toString())
    log(context, "auto Done for ${set.getString("id")} ($left left)")
    handle(context, JSONObject().put("requestId", "auto:$workoutId:${set.getString("id")}").put("command", "set.done")
      .put("source", "screen").put("workoutId", workoutId).put("forRev", state.getLong("rev"))
      .put("params", JSONObject().put("setId", set.getString("id"))))
  }

  private fun systemRequest(id: String, command: String, workoutId: String, params: JSONObject) =
    JSONObject().put("requestId", id).put("command", command).put("source", "system").put("workoutId", workoutId).put("forRev", 0).put("params", params)

  /**
   * Every way back in (the service starting, the app opening, a button, an alarm, the phone starting, the clock set):
   * compare the saved state with what is armed and shown, and put it right (journal.ts `repair`).
   */
  @Synchronized
  fun repair(context: Context, why: String) {
    checkClock(context)
    Wrist.fetch?.invoke(context)
    val state = store(context).state()
    // Android started the service again after a kill: that is the rest's own timer coming late, not an accident
    val lateMs = if (why == SERVICE_RESTARTED) OVER_MS else Rules.LATE_ALERT_MS.toLong()
    when (val r = Rules.repair(state, mono().toDouble())) {
      is Rules.Repair.Nothing -> Unit
      is Rules.Repair.Arm -> {
        if (!Alarms.isArmed(context, r.ticket)) log(context, "repair ($why): ${r.ticket} is not armed")
        Alarms.arm(context, r.ticket, r.atMono.toLong()) // the same alarm if it is still there
      }
      is Rules.Repair.Alarm -> { log(context, "repair ($why): rest ${r.ticket} ran out unrecorded"); restOver(context, r.ticket, "repair", lateMs) }
      is Rules.Repair.Alert -> { log(context, "repair ($why): alert for ${r.ticket} still owed"); alert(context, r.ticket, state!!.getString("workoutId"), lateMs) }
      is Rules.Repair.Quiet -> alert(context, r.ticket, state!!.getString("workoutId"), lateMs)
    }
    safely("a reminder") { remind(context) }
    safely("rest almost over") { Almost.check(context) }
    safely("time to train") { Remind.check(context) }
    safely("a reminder of his") { Asked.check(context) }
    WorkoutService.sync(context)
  }

  /** Which run of the phone this is: the time-since-boot clock only means something within one. */
  fun boot(context: Context): Int = android.provider.Settings.Global.getInt(context.contentResolver, android.provider.Settings.Global.BOOT_COUNT, -1)
}
