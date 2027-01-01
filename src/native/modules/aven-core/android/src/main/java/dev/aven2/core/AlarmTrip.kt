package dev.aven2.core

import android.app.Activity
import android.app.ActivityManager
import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.AlarmClock
import android.view.WindowManager
import org.json.JSONObject
import java.util.Calendar

/**
 * To the phone's clock and back, for one alarm. Some clocks (OnePlus) open their own page although they are asked not to, and leave him there. This page
 * can't be seen or touched: it asks the clock, waits until the phone has the alarm, and brings the app back to where he was. An alarm that doesn't show
 * within a while leaves him where he is: the clock may be asking him something. Was it there already (the same time every day), the clock gets a moment.
 * A reminder of Aven's own that comes sooner would hide it, so it stands aside meanwhile (Alarms.aside).
 */
class AlarmTrip : Activity() {
  private val hand = Handler(Looper.getMainLooper()); private var before: Long? = null; private var began = 0L; private var answered = 0L; private var stopped = false; private var left = 0L; private var going = false; private var aside = false

  override fun onCreate(saved: Bundle?) {
    super.onCreate(saved); window.addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE); if (saved != null) return end()
    if (own(this)) { aside = true; aside(true) }
    before = next(this); began = SystemClock.uptimeMillis()
    try { startActivityForResult(asking(intent.getIntExtra("h", 0), intent.getIntExtra("m", 0), intent.getIntArrayExtra("d"), intent.getStringExtra("t")), ASK); noMove() } catch (_: RuntimeException) { return end() }
    hand.postDelayed(::look, LOOK)
  }
  override fun onStart() { super.onStart(); stopped = false }
  override fun onStop() { super.onStop(); stopped = true; left = SystemClock.uptimeMillis() }
  override fun onResume() { super.onResume(); if (going) end() }
  override fun onDestroy() { super.onDestroy(); hand.removeCallbacksAndMessages(null) }
  @Deprecated("the plain way, for one question") override fun onActivityResult(q: Int, r: Int, data: Intent?) { answered = SystemClock.uptimeMillis() }

  private fun look() {
    val now = SystemClock.uptimeMillis(); val at = next(this)
    if (at != null && (at != before || asked(at) && stopped && now - left > MOMENT)) return home()
    // it has answered without a page of its own, and the alarm isn't the next to ring: Home says what it knows
    if (!stopped && answered > 0 && now - answered > ANSWERED) return end()
    if (now - (if (stopped) left else began) > MOST) return end(); hand.postDelayed(::look, LOOK)
  }
  private fun asked(at: Long) = Calendar.getInstance().apply { timeInMillis = at }.let { it.get(Calendar.HOUR_OF_DAY) == intent.getIntExtra("h", 0) && it.get(Calendar.MINUTE) == intent.getIntExtra("m", 0) }
  private fun home() {
    finishActivity(ASK); if (!stopped) return end(); going = true
    try { getSystemService(ActivityManager::class.java).appTasks.firstOrNull { it.taskInfo?.let { t -> if (android.os.Build.VERSION.SDK_INT >= 29) t.taskId else @Suppress("DEPRECATION") t.id } == taskId }?.moveToFront() } catch (_: RuntimeException) {}
    hand.postDelayed(::end, MOST)
  }
  private fun end() { if (aside) { aside = false; seen = next(this); seenAt = SystemClock.uptimeMillis(); aside(false) }; finish(); noMove() }
  private fun aside(yes: Boolean) { core(this, "aside", if (yes) "1" else "0") }
  @Suppress("DEPRECATION") private fun noMove() = overridePendingTransition(0, 0)

  companion object {
    private const val ASK = 1; private const val LOOK = 80L; /** ms after its answer, and after the question. */ private const val ANSWERED = 700L; private const val MOMENT = 1000L; private const val MOST = 12000L
    /** `days`: 0 is Sunday; none is the next time it is that hour. */
    fun asking(h: Int, m: Int, days: IntArray? = null, title: String? = null): Intent = Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, h).putExtra(AlarmClock.EXTRA_MINUTES, m).putExtra(AlarmClock.EXTRA_SKIP_UI, true).apply {
      if (days != null && days.isNotEmpty()) putExtra(AlarmClock.EXTRA_DAYS, ArrayList(days.map { it + 1 }))
      if (!title.isNullOrEmpty()) putExtra(AlarmClock.EXTRA_MESSAGE, title)
    }
    /** What the clock had when Aven's own reminder had stood aside, for whoever asked: that reminder is in front of it again. */
    @Volatile private var seen: Long? = null; @Volatile private var seenAt = 0L; private const val KNOWN = 15000L
    private fun first(c: Context) = c.getSystemService(AlarmManager::class.java)?.nextAlarmClock
    private fun own(c: Context) = first(c)?.showIntent?.creatorPackage == c.packageName
    /** When the phone's clock rings next. A rest that runs is an alarm of this app's own (Alarms.kt, `clock`) and is never the morning's. */
    fun next(c: Context): Long? = if (own(c)) seen?.takeIf { SystemClock.uptimeMillis() - seenAt < KNOWN } else first(c)?.triggerTime
    private fun core(c: Context, method: String, arg: String?): String? = try { c.contentResolver.acquireUnstableContentProviderClient("${c.packageName}.core")?.use { it.call(method, arg, null) }?.getString("json") } catch (_: Exception) { null }
    /** The same for Home, which has to know "none" from "can't be seen now" (Alarms.wakes). */
    fun wakes(c: Context): Map<String, Any?> {
      if (!own(c)) return mapOf("at" to first(c)?.triggerTime?.toDouble(), "hidden" to false)
      val told = core(c, "wakes", null)?.let { JSONObject(it) } ?: return mapOf("at" to null, "hidden" to true)
      return mapOf("at" to (if (told.isNull("at")) null else told.getDouble("at")), "hidden" to told.getBoolean("hidden"))
    }
    /** Before he is sent to the clock, where he may change what was seen. */
    fun forget(c: Context) { if (own(c)) core(c, "wakes", "forget") }
  }
}
