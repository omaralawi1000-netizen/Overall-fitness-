package dev.aven2.core

import android.app.ActivityManager
import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.Ringtone
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import org.json.JSONObject

/**
 * Saying that the rest is over, once more when he missed it, and asking whether he still trains (Nudge;
 * docs/workout.md, "When the phone is locked"). One card for all three, in one place.
 *
 * In Aven with the screen on, the workout already shows "Go" and taps the finger, so there is only the tone. Anywhere
 * else (locked, another app, Aven closed) it is a notification: the tone on the alarm volume, so it is heard with the
 * phone on vibrate and over music, which dips for it, plus a buzz, and the screen lights (Light).
 */
object Ring {
  private fun manager(context: Context) = context.getSystemService(NotificationManager::class.java)

  fun say(context: Context, state: JSONObject, step: Int) {
    Surfaces.channels(context)
    val allowed = manager(context).areNotificationsEnabled()
    val alert = manager(context).getNotificationChannel(Surfaces.channel(step))
    val buzz = if (step == Nudge.OVER) Surfaces.REST_BUZZ else Surfaces.AGAIN_BUZZ
    if (!allowed && step == Nudge.ASK) return // a question he can't see
    if (allowed && alert.importance == NotificationManager.IMPORTANCE_NONE) {
      Core.log(context, "alert $step: he switched just this alert off") // his choice in the phone's settings: no tone, no buzz
      return
    }
    if (inFront(context)) {
      // the sound he has on this alert in the phone's settings, if any
      val sound = alert.sound.takeIf { alert.importance >= NotificationManager.IMPORTANCE_DEFAULT }
      val call = context.getSystemService(AudioManager::class.java).mode != AudioManager.MODE_NORMAL
      Core.log(context, "alert $step: in Aven, ${if (sound == null) "no sound" else if (call) "on a call, buzz only" else "tone only"}")
      if (sound != null) { if (call) buzz(context, buzz) else tone(context.applicationContext, sound) }
      return
    }
    if (allowed) stepBehind(context, state)
    manager(context).notify(Surfaces.ALERT, Surfaces.alert(context, state, step))
    if (allowed) Light.up(context)
    val silent = context.getSystemService(AudioManager::class.java).ringerMode == AudioManager.RINGER_MODE_SILENT
    // the two cases where Android leaves out a notification's buzz
    if (!allowed || silent) buzz(context, buzz)
    Core.log(context, "alert $step: asked Android to alert (notifications ${if (allowed) "on" else "OFF"}, ringer ${if (silent) "silent" else "not silent"})")
  }

  /** The workout's own card goes behind first, or Android folds the two together. */
  private fun stepBehind(context: Context, state: JSONObject, silently: Boolean = false) {
    up = true
    seen = unlocked(context)
    quiet = silently
    manager(context).notify(Surfaces.WORKOUT, Surfaces.build(context, state))
  }

  /** The alert goes when the workout moves on, and when he is back in Aven. */
  fun clear(context: Context) {
    up = false
    seen = false
    quiet = false
    manager(context).cancel(Surfaces.ALERT)
  }

  @Volatile private var up: Boolean? = null

  /** The card has been up on the open phone, not only on the locked one. */
  @Volatile var seen = false
    private set

  /** The card was put back when he locked the phone, without a sound. */
  @Volatile private var quiet = false

  /**
   * On the open phone the workout's own card is enough: it takes over at the unlock. Locked it is not: folded it shows no Done, and
   * it lies under older cards (OnePlus, 24 Dec). And the alert he has had before him can't just stay, for a phone leaves what he has
   * already seen off the lock screen (23 Dec). So each time he locks the phone with the rest over, the alert's card comes back as a
   * new one, without a sound. One he hasn't unlocked the phone for yet stays as it is.
   */
  fun screen(context: Context, action: String?) = synchronized(Core) {
    if (action == Intent.ACTION_SCREEN_ON && up(context) && unlocked(context)) seen = true
    val off = action == Intent.ACTION_SCREEN_OFF
    // a phone without a lock says no unlock: there a loud card that lit the screen stays, one put back has done its work
    if (up(context) && (action == Intent.ACTION_USER_PRESENT || seen && (off || quiet))) {
      clear(context)
      Core.log(context, "alert: seen, the workout's own card takes over")
      WorkoutService.sync(context)
    }
    if (off && !up(context)) putBack(context)
  }

  private fun putBack(context: Context) {
    val state = Core.open(context) ?: return
    val step = Core.nudged(context, state)
    val over = state.optJSONObject("rest")?.getString("phase") == "settled" || step != Nudge.OVER
    if (!over || state.opt("paused") == true || Rules.nextSet(Rules.setsOf(state)) == null) return
    Surfaces.channels(context)
    val kind = manager(context).getNotificationChannel(Surfaces.channel(step))
    if (!manager(context).areNotificationsEnabled() || kind.importance == NotificationManager.IMPORTANCE_NONE) return
    stepBehind(context, state, silently = true)
    manager(context).notify(Surfaces.ALERT, Surfaces.alert(context, state, step, quiet = true))
    Core.log(context, "alert $step: locked, put back without a sound")
  }

  private fun unlocked(context: Context) =
    context.getSystemService(PowerManager::class.java).isInteractive && !context.getSystemService(KeyguardManager::class.java).isKeyguardLocked

  /** The alert is showing. Kept here because Android's own list runs a moment behind; asked of Android after a restart. */
  fun up(context: Context): Boolean = up ?: manager(context).activeNotifications.any { it.id == Surfaces.ALERT }.also { up = it }

  /** Finished from the lock screen: say so for a moment, for the workout's own notification is gone. */
  fun saved(context: Context) {
    Core.store(context).state()?.let { manager(context).notify(Surfaces.SAVED, Surfaces.saved(context, it)) }
  }

  /** He swiped the alert away: the workout's own notification takes over again. The next reminder still comes. */
  fun gone(context: Context, key: String) = synchronized(Core) {
    if (Core.open(context)?.let { Core.key(it) } != key) return@synchronized // an older alert's
    up = false
    WorkoutService.sync(context)
  }

  /** Aven is what he is looking at (a look at the lock screen is not that). */
  fun inFront(context: Context): Boolean {
    val app = context.getSystemService(ActivityManager::class.java).runningAppProcesses?.firstOrNull { it.processName == context.packageName }
    return app?.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND && unlocked(context)
  }

  private var playing: Ringtone? = null // kept until the next one: a tone nobody holds can stop halfway

  private fun tone(context: Context, uri: Uri) {
    val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    val audio = context.getSystemService(AudioManager::class.java)
    val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(attributes).build()
    try {
      val sound = RingtoneManager.getRingtone(context, uri) ?: return
      sound.audioAttributes = attributes
      audio.requestAudioFocus(focus)
      playing?.stop()
      playing = sound
      sound.play()
    } catch (e: Exception) {
      Core.log(context, "tone failed: ${e.javaClass.simpleName}: ${e.message}")
    } finally {
      Handler(Looper.getMainLooper()).postDelayed({ audio.abandonAudioFocusRequest(focus) }, 2_000)
    }
  }

  /** Under his finger, on a locked phone: this set counts. A press that is left out gives none. */
  fun counted(context: Context) = buzz(context, longArrayOf(0, 45))

  private fun buzz(context: Context, pattern: LongArray) {
    val vibrator = context.getSystemService(Vibrator::class.java) ?: return
    val effect = VibrationEffect.createWaveform(pattern, -1)
    if (Build.VERSION.SDK_INT >= 33) vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
    else @Suppress("DEPRECATION") vibrator.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
  }
}
