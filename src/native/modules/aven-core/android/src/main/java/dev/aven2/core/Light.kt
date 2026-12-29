package dev.aven2.core

import android.app.NotificationManager
import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager

/**
 * A finished rest lights the locked screen, whatever the phone does for messages: OnePlus has one setting for that, for all
 * apps, and it was off (23 Dec). The phone stays locked. Not when it is covered (a pocket, face down, under a hand), where
 * the light is for nobody and a leg could press Done, and not in Do Not Disturb.
 */
object Light {
  /** How long the sensor is listened to: some phones first say an old "nothing near". */
  internal const val LOOK_MS = 500L
  internal const val ON_MS = 6_000L

  fun up(context: Context) {
    val power = context.getSystemService(PowerManager::class.java)
    if (power.isInteractive) return
    if (context.getSystemService(NotificationManager::class.java).currentInterruptionFilter > NotificationManager.INTERRUPTION_FILTER_ALL) {
      Core.log(context, "screen: Do Not Disturb, left dark"); return
    }
    val sensors = context.getSystemService(SensorManager::class.java)
    val near = sensors.getDefaultSensor(Sensor.TYPE_PROXIMITY) ?: run { Core.log(context, "screen: no sensor to ask, left dark"); return }
    var cm: Float? = null
    val listener = object : SensorEventListener {
      override fun onSensorChanged(e: SensorEvent) { cm = e.values[0] }
      override fun onAccuracyChanged(s: Sensor?, accuracy: Int) {}
    }
    val hand = Handler(Looper.getMainLooper())
    // the phone may fall asleep again the moment the alarm has been told
    power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aven:look").acquire(LOOK_MS + 500)
    sensors.registerListener(listener, near, SensorManager.SENSOR_DELAY_FASTEST, hand)
    hand.postDelayed({
      sensors.unregisterListener(listener)
      val free = cm?.let { it >= minOf(near.maximumRange, 5f) } // most phones only say "near" or "not", some in real centimetres
      when {
        free == null -> Core.log(context, "screen: the sensor said nothing, left dark")
        !free -> Core.log(context, "screen: covered, left dark")
        power.isInteractive || !Ring.up(context) -> {} // the phone did it itself, or he has already answered
        else -> {
          on(power)
          hand.postDelayed({ Core.log(context, "screen: ${if (power.isInteractive) "lit" else "asked for, but the phone kept it dark"}") }, 300)
        }
      }
    }, LOOK_MS)
  }

  /** Marked as old by Android, whose newer way needs a whole page of ours over the lock screen. */
  @Suppress("DEPRECATION")
  private fun on(power: PowerManager) = power.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP, "aven:rest-over").acquire(ON_MS)
}
