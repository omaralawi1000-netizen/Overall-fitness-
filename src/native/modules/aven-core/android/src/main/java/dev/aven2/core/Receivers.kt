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
        val answer = Core.handle(context, request)
        Core.log(context, "button $action (rev $rev): ${answer.getString("status")}${answer.optString("reason").let { if (it.isEmpty()) "" else " $it" }}")
        if (action == "finish" && answer.getString("status") == "accepted") Ring.saved(context)
        Core.repair(context, "button")
      }
      ALERT_GONE -> Ring.gone(context, intent.getStringExtra("key") ?: return)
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
    const val BUTTON = "dev.aven2.core.BUTTON"
    const val ALARM = "dev.aven2.core.ALARM"
    const val ALERT_GONE = "dev.aven2.core.ALERT_GONE"
  }
}

/**
 * A phone restart, the app updated over the top, the clock set: ways back in. "Boot completed" also arrives without a
 * restart (seen on his phone right after the app's data was cleared); `repair` compares the boot count and the clocks.
 */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val why = when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED -> "phone started"
      Intent.ACTION_MY_PACKAGE_REPLACED -> "app updated"
      Intent.ACTION_TIME_CHANGED -> "clock set"
      else -> return
    }
    Core.safely(why) { Core.repair(context, why) }
  }
}
