package dev.aven2.core

import android.content.Intent
import android.provider.AlarmClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The phone's own alarm clock, for the home's evening: when it rings next, setting an alarm in one tap, and opening its
 * list. Android has no sure way to take an alarm away again (ACTION_DISMISS_ALARM is up to each clock app), so the app
 * never says it can: changing one is done in the clock itself.
 */
class AvenClockModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AvenClock")
    /** ms since 1970, or null. */
    Function("nextAlarm") { appContext.reactContext?.let(AlarmTrip::next)?.toDouble() }
    /** `at` as above, and `hidden` when an alarm of Aven's own is in front of it and nobody knows. */
    Function("wakes") { appContext.reactContext?.let(AlarmTrip::wakes) }
    Function("setAlarm") { hour: Int, minute: Int, days: List<Int>, title: String ->
      appContext.reactContext?.let(AlarmTrip::forget)
      val a = appContext.currentActivity; val ask = AlarmTrip.asking(hour, minute, days.toIntArray(), title)
      if (a == null) open(ask.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      else if (ask.resolveActivity(a.packageManager) == null) false
      else try { a.startActivity(Intent(a, AlarmTrip::class.java).putExtra("h", hour).putExtra("m", minute).putExtra("d", days.toIntArray()).putExtra("t", title).addFlags(Intent.FLAG_ACTIVITY_NO_ANIMATION)); true } catch (_: RuntimeException) { false }
    }
    Function("showAlarms") { appContext.reactContext?.let(AlarmTrip::forget); open(Intent(AlarmClock.ACTION_SHOW_ALARMS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
  }

  /** False when no clock app takes it. */
  private fun open(intent: Intent): Boolean =
    try { appContext.reactContext?.startActivity(intent) != null } catch (_: RuntimeException) { false }
}
