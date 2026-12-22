package dev.aven2.core

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import org.json.JSONObject

/**
 * The foreground service of Android's "health" type, from Start to Finish (MASTER-PLAN.md 3.1). It keeps the core's
 * process alive, carries the workout's notification, and runs its own timer for the running rest: whichever of the
 * alarm and this timer comes first ends the rest, the other is refused by ticket. In keep-awake mode it also holds the
 * processor awake during a rest, since no alarm is armed then.
 *
 * START_STICKY: if Android kills the process, it may start the service again with no intent; that is a way back in,
 * and the core repairs from its saved state. Whether and when that happens per kind of kill is what S1b measures.
 */
class WorkoutService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var timerTicket: String? = null
  private var wake: PowerManager.WakeLock? = null
  private val timer = Runnable { timerTicket?.let { t -> timerTicket = null; Core.restOver(this, t, "timer") } }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
    Core.log(this, "service created")
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val state = Core.store(this).state()
    if (state == null || state.getString("status") != "running") {
      Core.log(this, "service started with no running workout: stopping")
      stopSelf()
      return START_NOT_STICKY
    }
    startForeground(Surfaces.WORKOUT, Surfaces.build(this, state), ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
    if (intent == null) {
      Core.log(this, "service restarted by Android")
      Core.repair(this, "service restarted")
    } else update(state)
    return START_STICKY
  }

  /** Redraw the notification and set the timer for the running rest. */
  fun update(state: JSONObject) {
    getSystemService(NotificationManager::class.java).notify(Surfaces.WORKOUT, Surfaces.build(this, state))
    val rest = state.optJSONObject("rest")
    val ticket = if (rest != null && rest.getString("phase") == "running") rest.getString("ticket") else null
    if (ticket == timerTicket) return
    handler.removeCallbacks(timer)
    timerTicket = ticket
    if (ticket == null) { release(); return }
    val wait = (Rules.num(rest!!.get("endsAtMono"))!!.toLong() - Core.mono()).coerceAtLeast(0)
    if (Alarms.mode(this) == Alarms.AWAKE) {
      release()
      wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aven:rest").also { it.acquire(wait + 30_000) }
    }
    handler.postDelayed(timer, wait)
  }

  private fun release() {
    wake?.let { if (it.isHeld) it.release() }
    wake = null
  }

  override fun onDestroy() {
    handler.removeCallbacks(timer)
    release()
    instance = null
    Core.log(this, "service stopped")
    super.onDestroy()
  }

  companion object {
    @Volatile private var instance: WorkoutService? = null

    /** The service is running and showing this state; start it if it isn't (logged if Android refuses). */
    fun ensure(context: Context, state: JSONObject) {
      instance?.let { s -> Handler(Looper.getMainLooper()).post { s.update(state) }; return }
      try {
        context.startForegroundService(Intent(context, WorkoutService::class.java))
      } catch (e: Exception) {
        Core.log(context, "service could not start: ${e.javaClass.simpleName}: ${e.message}")
        ProblemLog.note(context, e, "workout-core")
      }
    }
  }
}
