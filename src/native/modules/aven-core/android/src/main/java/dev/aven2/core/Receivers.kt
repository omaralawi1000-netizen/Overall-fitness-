package dev.aven2.core

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import org.json.JSONObject

/** The notification's buttons and the rests' alarms, both handled in the core's process with no JavaScript. */
class CoreReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) { Core.safely("${intent.action}") { received(context, intent) } }

  private fun received(context: Context, intent: Intent) {
    when (intent.action) {
      BUTTON -> {
        val workoutId = intent.getStringExtra("workoutId") ?: return
        val rev = intent.getLongExtra("rev", -1)
        val action = intent.getStringExtra("action") ?: return
        if (action == "done" && tooSoon(workoutId)) { Core.log(context, "button done (rev $rev): too soon after the last press, left out"); return }
        // Finish stands where the last set's Done just was: a tap that bounces there must not end the workout
        if (action == "finish" && within(done, workoutId, 3_000)) { Core.log(context, "button finish (rev $rev): too soon after the last set, left out"); return }
        val (command, params) = when (action) {
          "done" -> "set.done" to JSONObject().put("setId", intent.getStringExtra("setId"))
          "add30" -> "rest.add" to JSONObject().put("sec", 30)
          "skip" -> "rest.skip" to JSONObject()
          "more" -> "rest.add" to JSONObject().put("sec", 120)
          "resume" -> "workout.resume" to JSONObject()
          "finish" -> "workout.finish" to JSONObject().put("end", "lastSet") // the talking after it wasn't training
          else -> return
        }
        // the same drawn button tapped twice carries the same id, so it gets the first answer
        val request = JSONObject().put("requestId", "btn:$workoutId:$rev:$action").put("command", command).put("source", "lock")
          .put("workoutId", workoutId).put("forRev", rev).put("params", params)
        val was = revision(context)
        val answer = Core.handle(context, request)
        if (answer.getString("status") == "accepted" && revision(context) != was) { // not the first answer, said again
          pressed = Press(workoutId, action, Core.mono())
          if (action == "done") { done = pressed; Ring.counted(context) } else if (action == "skip") done = null
        }
        Core.log(context, "button $action (rev $rev): ${answer.getString("status")}${answer.optString("reason").let { if (it.isEmpty()) "" else " $it" }}")
        if (action == "finish" && answer.getString("status") == "accepted") Ring.saved(context)
        Core.repair(context, "button")
      }
      ALERT_GONE -> Ring.gone(context, intent.getStringExtra("key") ?: return)
      ALMOST -> Almost.fired(context)
      TRAIN -> Remind.fired(context)
      ASKED -> Asked.fired(context)
      ASKED_DONE -> Asked.done(context, intent.getStringExtra("id") ?: return)
      ASKED_MORE -> Asked.more(context, intent.getStringExtra("id") ?: return, intent.getStringExtra("title") ?: return)
      ALARM -> {
        val ticket = intent.getStringExtra("ticket") ?: return
        Alarms.fired(context, ticket)
        Core.log(context, "alarm $ticket went off")
        if ('!' !in ticket) Core.restOver(context, ticket, "alarm") // with it, a reminder's: `repair` says that one
        Core.repair(context, "alarm")
      }
    }
  }

  companion object {
    private class Press(val workoutId: String, val action: String, val at: Long)
    /** The last press on a card that was carried out, and the last Done among them until a Skip. In memory only: the process that did it is still there seconds later. */
    @Volatile private var pressed: Press? = null
    @Volatile private var done: Press? = null

    /** Nobody does a set in eight seconds, but a card redrawn after a press has a new Done where the finger still is: a restless finger
     *  on the OnePlus logged seven sets in ten seconds (23 Dec). Skip in between says the next set really was that quick. Resume leaves
     *  its place to Done, so a second tap on it is a second too soon; after any other button only the same tap, bouncing, is. */
    private fun tooSoon(workoutId: String) = within(done, workoutId, 8_000) || within(pressed, workoutId, if (pressed?.action == "resume") 1_000 else 300)
    private fun within(p: Press?, workoutId: String, ms: Long) = p != null && p.workoutId == workoutId && Core.mono() - p.at in 0 until ms
    private fun revision(context: Context) = Core.store(context).state()?.optLong("rev")

    const val BUTTON = "dev.aven2.core.BUTTON"
    const val ALARM = "dev.aven2.core.ALARM"
    const val ALMOST = "dev.aven2.core.ALMOST"
    const val TRAIN = "dev.aven2.core.TRAIN"
    const val ASKED = "dev.aven2.core.ASKED"
    const val ASKED_DONE = "dev.aven2.core.ASKED_DONE"
    const val ASKED_MORE = "dev.aven2.core.ASKED_MORE"
    const val ALERT_GONE = "dev.aven2.core.ALERT_GONE"
  }
}

/**
 * A phone restart, the app updated over the top, the clock set, a flight: ways back in. "Boot completed" also arrives without a
 * restart (seen on his phone right after the app's data was cleared); `repair` compares the boot count and the clocks.
 */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val why = when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED -> "phone started"
      Intent.ACTION_MY_PACKAGE_REPLACED -> "app updated"
      Intent.ACTION_TIME_CHANGED -> "clock set"
      Intent.ACTION_TIMEZONE_CHANGED -> "another time zone"
      else -> return
    }
    Core.safely(why) { Core.repair(context, why) }
  }
}
