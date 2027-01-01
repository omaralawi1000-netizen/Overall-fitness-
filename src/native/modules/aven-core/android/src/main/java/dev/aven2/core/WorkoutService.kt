package dev.aven2.core

import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager

/**
 * The foreground service of Android's "health" type, from Start to Finish (MASTER-PLAN.md 3.1). It keeps the core's
 * process alive, carries the workout's notification, and runs its own timer for the running rest: whichever of the
 * alarm and this timer comes first ends the rest, the other is refused by ticket. When no exact alarm can be armed it also
 * holds the processor awake during a rest and until the last reminder after it, and times those too.
 *
 * Android kills an app that asks for a foreground service and stops it before it has shown its notification. So nothing
 * ever stops it from outside: it always shows itself first, then looks at the saved workout, and leaves if there is none.
 *
 * START_STICKY: if Android kills the process, it may start the service again with no intent; that is a way back in,
 * and the core repairs from its saved state.
 */
class WorkoutService : Service() {
  private var timerTicket: String? = null
  private var lastStart = 0
  private var wake: PowerManager.WakeLock? = null
  private val timer = Runnable { restOver() }
  private val soon = Runnable { Core.safely("rest almost over") { Almost.check(this) } }
  private val forget = Runnable { update() }
  private val step = Runnable { stepLeft(redraw = true) }
  private val screen = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      Core.safely("the screen") { Ring.screen(context, intent.action); look(); if (intent.action == Intent.ACTION_SCREEN_ON) stepLeft(redraw = true) }
      main.removeCallbacks(look)
      main.postDelayed(look, 1_000) // a phone can say it is unlocked a moment before it is
    }
  }
  private val look = Runnable { look() }
  /** As it was drawn last: for the phone in use, or for the locked one (Surfaces.build). */
  private var unlocked = false
  private val nudge = Runnable { Core.safely("a reminder") { Core.repair(this, "timer") } }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    registerReceiver(screen, IntentFilter(Intent.ACTION_SCREEN_ON).apply { addAction(Intent.ACTION_SCREEN_OFF); addAction(Intent.ACTION_USER_PRESENT) })
    Core.log(this, "service created")
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      val n = Core.open(this)?.let { Surfaces.build(this, it) } ?: Surfaces.leaving(this)
      startForeground(Surfaces.WORKOUT, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
    } catch (e: Exception) {
      Core.log(this, "service could not show itself: ${e.javaClass.simpleName}: ${e.message}") // the alarm is armed all the same
      ProblemLog.note(this, e, "workout-core")
      stopSelf(startId)
      return START_NOT_STICKY
    }
    instance = this
    lastStart = startId
    if (intent == null) {
      Core.log(this, "service restarted by Android")
      Core.safely("putting it right") { Core.repair(this, Core.SERVICE_RESTARTED) }
    }
    update()
    return START_STICKY
  }

  private fun restOver() {
    val ticket = timerTicket ?: return
    if (Core.safely("the rest's end") { Core.restOver(this, ticket, "timer") }) { timerTicket = null; update() }
    else main.postDelayed(timer, 5_000) // a full phone: once more in a moment
  }

  /** He locked the phone or unlocked it: the card is drawn for that. */
  private fun look() { if (Ring.unlocked(this) != unlocked) update() }

  /** Match the saved workout: draw it and time its rest, or go. */
  private fun update() {
    unlocked = Ring.unlocked(this)
    val state = Core.open(this) ?: run { leave(); return }
    getSystemService(NotificationManager::class.java).notify(Surfaces.WORKOUT, Surfaces.build(this, state))
    main.removeCallbacks(forget)
    main.postDelayed(forget, Core.untilForgotten(this))
    stepLeft(redraw = false)
    main.removeCallbacks(soon)
    Almost.wait(this)?.let { main.postDelayed(soon, it) }
    val rest = state.optJSONObject("rest")?.takeIf { it.getString("phase") == "running" }
    val ticket = rest?.getString("ticket")
    if (ticket != null && ticket == timerTicket) return
    main.removeCallbacks(timer)
    main.removeCallbacks(nudge)
    release()
    timerTicket = ticket
    val exact = Alarms.usable(this)
    val due = rest?.let { Rules.num(it.get("endsAtMono"))!!.toLong() } ?: Core.nextReminder.takeIf { !exact } ?: return
    val wait = (due - Core.mono()).coerceAtLeast(0)
    if (!exact) wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aven:rest").also { it.acquire(wait + 30_000) }
    main.postDelayed(if (rest != null) timer else nudge, wait)
  }

  /** The time left in a live bar that draws no clock itself: again every ten seconds, and only while the screen is on. */
  private fun stepLeft(redraw: Boolean) {
    main.removeCallbacks(step)
    val state = Core.open(this) ?: return
    val left = Surfaces.countsLeft(this, state)?.let { it - Core.mono() }?.takeIf { it > 0 } ?: return
    if (!getSystemService(PowerManager::class.java).isInteractive) return
    if (redraw) getSystemService(NotificationManager::class.java).notify(Surfaces.WORKOUT, Surfaces.build(this, state))
    if (left > 10_000) main.postDelayed(step, left % 10_000 + 1)
  }

  private fun leave() {
    stopTimers()
    instance = null
    stopForeground(STOP_FOREGROUND_REMOVE)
    // a start asked for meanwhile keeps the service, and comes in through onStartCommand
    stopSelf(lastStart)
  }

  private fun stopTimers() {
    main.removeCallbacks(timer)
    main.removeCallbacks(nudge)
    main.removeCallbacks(soon)
    main.removeCallbacks(forget)
    main.removeCallbacks(step)
    main.removeCallbacks(look)
    timerTicket = null
    release()
  }

  private fun release() {
    wake?.let { if (it.isHeld) it.release() }
    wake = null
  }

  override fun onDestroy() {
    stopTimers()
    unregisterReceiver(screen)
    if (instance === this) instance = null
    Core.log(this, "service stopped")
    super.onDestroy()
  }

  companion object {
    private val main = Handler(Looper.getMainLooper())
    private var instance: WorkoutService? = null
    private val OVER = setOf("owed", "settled")

    /** Make what is shown match the saved workout: started, redrawn or gone. */
    fun sync(context: Context) {
      val app = context.applicationContext
      Wrist.tell(app)
      // an alert for something that is no longer so: left behind when the core was stopped at that moment
      val open = Core.open(app)
      if (open == null || (open.optJSONObject("rest")?.getString("phase") !in OVER && Core.nudged(app, open) == Nudge.OVER)) Ring.clear(app)
      main.post {
        instance?.let { it.update(); return@post }
        val nm = app.getSystemService(NotificationManager::class.java)
        val state = Core.open(app) ?: run { nm.cancel(Surfaces.WORKOUT); return@post }
        try {
          app.startForegroundService(Intent(app, WorkoutService::class.java))
        } catch (e: Exception) {
          Core.log(app, "service could not start: ${e.javaClass.simpleName}: ${e.message}")
          ProblemLog.note(app, e, "workout-core")
          nm.notify(Surfaces.WORKOUT, Surfaces.build(app, state)) // the buttons work without the service
        }
      }
    }
  }
}
