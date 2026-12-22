package dev.aven2.core

import android.app.Notification
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager

/**
 * Alive while a rest from the workout screen runs (Rest.kt), and only then: it carries the countdown on the lock screen
 * and a timer of its own beside the alarm. Everything here happens on the main thread, one thing at a time.
 *
 * Android kills an app that asks for a foreground service and stops it before it has shown its notification. So nothing
 * ever stops it from outside: it always shows itself first, then looks at the saved rest, and leaves if there is none.
 */
class RestService : Service() {
  private var timerTicket: String? = null
  private var wake: PowerManager.WakeLock? = null
  private val timer = Runnable { timerTicket?.let { t -> timerTicket = null; Rest.fired(this, t, "timer") } }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val rest = Rest.saved(this)
    val running = RestRules.running(rest)
    try {
      startForeground(Rest.COUNTDOWN, if (running) Rest.countdown(this, rest!!) else leaving(), ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
    } catch (e: Exception) {
      // the alarm is armed all the same
      Core.log(this, "rest service could not show itself: ${e.javaClass.simpleName}: ${e.message}")
      stopSelf(startId)
      return START_NOT_STICKY
    }
    instance = this
    lastStart = startId
    if (intent == null) { Core.log(this, "rest service restarted by Android"); Rest.wake(this, "service restarted", RestRules.OVER_MS) }
    update()
    return START_STICKY
  }

  private var lastStart = 0

  /** Match the saved rest: count down to it, or go. */
  private fun update() {
    val rest = Rest.saved(this)
    if (!RestRules.running(rest)) { leave(); return }
    getSystemService(NotificationManager::class.java).notify(Rest.COUNTDOWN, Rest.countdown(this, rest!!))
    main.removeCallbacks(timer)
    release()
    timerTicket = RestRules.ticket(rest)
    val wait = (rest.getLong("endsAt") - System.currentTimeMillis()).coerceAtLeast(0)
    // no exact alarm to lean on: the phone's processor has to stay awake for the timer (Alarms, AWAKE)
    if (!Alarms.usable(this)) wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aven:rest").also { it.acquire(wait + 30_000) }
    main.postDelayed(timer, wait)
  }

  private fun leave() {
    main.removeCallbacks(timer)
    timerTicket = null
    release()
    instance = null
    stopForeground(STOP_FOREGROUND_REMOVE)
    // a start asked for meanwhile keeps the service, and comes in through onStartCommand
    stopSelf(lastStart)
  }

  private fun release() {
    wake?.let { if (it.isHeld) it.release() }
    wake = null
  }

  private fun leaving(): Notification {
    Surfaces.restChannels(this)
    return Notification.Builder(this, Surfaces.CH_WORKOUT).setSmallIcon(applicationInfo.icon).build()
  }

  override fun onDestroy() {
    main.removeCallbacks(timer)
    release()
    if (instance === this) instance = null
    super.onDestroy()
  }

  companion object {
    private val main = Handler(Looper.getMainLooper())
    private var instance: RestService? = null

    /** Make the service match the saved rest: started, redrawn or gone. */
    fun sync(context: Context) {
      val app = context.applicationContext
      main.post {
        val s = instance
        if (s != null) { s.update(); return@post }
        if (!RestRules.running(Rest.saved(app))) return@post
        try {
          app.startForegroundService(Intent(app, RestService::class.java))
        } catch (e: Exception) {
          Core.log(app, "rest service could not start: ${e.javaClass.simpleName}: ${e.message}")
        }
      }
    }
  }
}
