package dev.aven2.core

import android.content.Context
import android.os.Process
import android.os.SystemClock
import org.json.JSONObject

/**
 * The core in the `:core` process: every request from every surface (the app's screen, a notification button, an
 * alarm, the service's own timer, a way back in) goes through `handle`, one at a time. The order of a step is the
 * plan's (MASTER-PLAN.md 2.2): arm the new alarm beside the old one, save the line, state and answer in one
 * transaction, cancel the old alarm, then redraw the notification. A crash anywhere leaves at least the alarm that
 * matches what is saved, and `repair` puts the rest right on the next way back in.
 */
object Core {
  @Volatile private var store: Store? = null
  /** Set only when the test build's door is in the manifest: crash points work only then. */
  @Volatile var doorOpen = false

  fun store(context: Context): Store = store ?: synchronized(this) { store ?: Store(context.applicationContext).also { store = it } }

  fun mono() = SystemClock.elapsedRealtime()
  fun wall() = System.currentTimeMillis()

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

  /** One request, from anywhere. Fills in the phone's clocks when the sender left them out. */
  @Synchronized
  fun handle(context: Context, request: JSONObject): JSONObject {
    val s = store(context)
    if (!request.has("atMono")) request.put("atMono", mono())
    if (!request.has("atWall")) request.put("atWall", wall())
    val id = request.opt("requestId") as? String
    if (!id.isNullOrEmpty()) s.answer(id)?.let { return it }
    val before = s.state()
    val d = Rules.decide(before, request)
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
    effect.optJSONObject("arm")?.let { Alarms.arm(context, it.getString("ticket"), Rules.num(it.get("atMono"))!!.toLong(), Rules.num(it.get("atWall"))!!.toLong()) }
    crash(context, "after-arm:$command")
    s.save(id, answer, d.line, d.state, wall())
    if (s.meta("boot") != boot(context)) s.setMeta("boot", boot(context))
    log(context, "line ${d.line.getString("workoutId")}:${d.line.getLong("seq")} rev ${d.state.getLong("rev")} $command from ${d.line.getString("source")} ($id)")
    crash(context, "after-save:$command")
    (effect.opt("cancel") as? String)?.let { Alarms.cancel(context, it) }
    crash(context, "after-cancel:$command")
    Surfaces.show(context, d.state)
    crash(context, "after-notify:$command")
    return answer
  }

  /**
   * A rest's alarm (or the service's own timer) went off: end the rest, then ask Android to sound and buzz, then cross
   * "owed" off. Each is its own saved step, so a crash in between is found and finished by `repair`.
   */
  fun restOver(context: Context, ticket: String, by: String) {
    val workoutId = store(context).state()?.optString("workoutId") ?: return
    val at = mono()
    val a = handle(context, systemRequest("$by:$ticket:$at", "rest.alarm", workoutId, JSONObject().put("ticket", ticket), at))
    if (a.getString("status") == "accepted") alert(context, ticket, workoutId)
  }

  private fun alert(context: Context, ticket: String, workoutId: String) {
    crash(context, "before-ask")
    Surfaces.alert(context, store(context).state())
    log(context, "asked Android to alert for $ticket")
    crash(context, "after-ask")
    handle(context, systemRequest("alerted:$ticket", "rest.alerted", workoutId, JSONObject().put("ticket", ticket).put("how", "asked"), mono()))
    autoNext(context, workoutId)
  }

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
    val sets = state.getJSONArray("sets")
    val set = (0 until sets.length()).map { sets.getJSONObject(it) }.firstOrNull { !it.has("done") } ?: return
    s.setMeta("autoNext", (left - 1).toString())
    log(context, "auto Done for ${set.getString("id")} ($left left)")
    handle(context, JSONObject().put("requestId", "auto:$workoutId:${set.getString("id")}").put("command", "set.done")
      .put("source", "screen").put("workoutId", workoutId).put("forRev", state.getLong("rev"))
      .put("params", JSONObject().put("setId", set.getString("id"))))
  }

  private fun systemRequest(id: String, command: String, workoutId: String, params: JSONObject, atMono: Long) =
    JSONObject().put("requestId", id).put("command", command).put("source", "system").put("workoutId", workoutId).put("forRev", 0)
      .put("atMono", atMono).put("atWall", wall()).put("params", params)

  /**
   * Every way back in (the service starting, the app opening, a button, an alarm): compare the saved state with what
   * is armed and shown, and put it right (journal.ts `repair`). Same boot only; after a restart see `afterBoot`.
   */
  @Synchronized
  fun repair(context: Context, why: String) {
    val s = store(context)
    val state = s.state()
    val now = mono()
    if (state != null && s.meta("boot") != boot(context)) { afterBoot(context); return }
    when (val r = Rules.repair(state, now.toDouble())) {
      is Rules.Repair.Nothing -> Unit
      is Rules.Repair.Arm -> if (!Alarms.isArmed(context, r.ticket)) { Alarms.arm(context, r.ticket, r.atMono.toLong(), r.atWall.toLong()); log(context, "repair ($why): armed ${r.ticket} again") }
      is Rules.Repair.Alarm -> { log(context, "repair ($why): rest ${r.ticket} ran out unrecorded"); restOver(context, r.ticket, "repair") }
      is Rules.Repair.Alert -> { log(context, "repair ($why): alert for ${r.ticket} still owed"); alert(context, r.ticket, state!!.getString("workoutId")) }
      is Rules.Repair.Quiet -> {
        log(context, "repair ($why): alert for ${r.ticket} too late (${r.overForMs.toLong()} ms), left quiet")
        handle(context, systemRequest("quiet:${r.ticket}", "rest.alerted", state!!.getString("workoutId"), JSONObject().put("ticket", r.ticket).put("how", "quiet"), now))
      }
    }
    Surfaces.show(context, s.state())
  }

  /** Which run of the phone this is: the time-since-boot clock only means something within one. */
  fun boot(context: Context): String = android.provider.Settings.Global.getInt(context.contentResolver, android.provider.Settings.Global.BOOT_COUNT, -1).toString()

  /** After a phone restart the time-since-boot clock starts again, so saved rests can't be timed: show it paused. */
  fun afterBoot(context: Context) {
    val state = store(context).state() ?: return
    if (state.getString("status") != "running") return
    log(context, "phone restarted during workout ${state.getString("workoutId")}")
    Surfaces.paused(context, state)
  }
}
