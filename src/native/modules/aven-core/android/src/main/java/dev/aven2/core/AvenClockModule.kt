package dev.aven2.core

import android.app.AlarmManager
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
    /** ms since 1970, or null. A rest that runs is an alarm of this app's own (Alarms.kt, `clock`) and is never the morning's. */
    Function("nextAlarm") {
      val c = appContext.reactContext
      c?.getSystemService(AlarmManager::class.java)?.nextAlarmClock?.takeIf { it.showIntent?.creatorPackage != c.packageName }?.triggerTime?.toDouble()
    }
    Function("setAlarm") { hour: Int, minute: Int ->
      val intent = Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, hour).putExtra(AlarmClock.EXTRA_MINUTES, minute)
        .putExtra(AlarmClock.EXTRA_SKIP_UI, true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      open(intent)
    }
    Function("showAlarms") { open(Intent(AlarmClock.ACTION_SHOW_ALARMS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
  }

  /** False when no clock app takes it. */
  private fun open(intent: Intent): Boolean =
    try { appContext.reactContext?.startActivity(intent) != null } catch (_: RuntimeException) { false }
}
