package dev.aven2.watch

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.BatteryManager
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import dev.aven2.core.Rules
import org.json.JSONObject

/**
 * The buzzes. Worked out from the saved workout every time, so it doesn't matter who asks or how often: say what is due once,
 * then set one exact alarm for the next. The alarm wakes the watch and works with the app long gone (proven on his watch, 9 Dec).
 */
object Bell {
    private const val SAID = "said"
    /** A timer can be a hair early. */
    private const val EARLY_MS = 40

    private val TICK = longArrayOf(0, 45)
    private val NEAR = longArrayOf(0, 90, 110, 90)
    private val GO = longArrayOf(0, 400, 120, 400, 120, 700)
    private val LATE = longArrayOf(0, 700, 200, 700, 200, 700, 200, 1000)

    /** Under his finger: this set counts. */
    fun tick(c: Context) = buzz(c, TICK, 150)

    @Synchronized
    fun check(c: Context) {
        val now = Live.now(c)
        val state = Live.running(c)
        val moments = Moments.of(state)
        if (takenBack(c, state)) Moments.past(moments, now).forEach { mark(c, it) }
        val due = moments.filter { it.at <= now + EARLY_MS && !said(c, it) }
        for (m in due) {
            mark(c, m)
            val late = now - m.at
            val skip = late > m.say.late || (m.say == Moments.Say.AGAIN && looked(c, m.ends)) || due.any { it.at > m.at && it.say != Moments.Say.HERE }
            Live.log("${m.say} ${if (skip) "left out" else "said"}, ${late.toLong()} ms late")
            if (skip) continue
            when (m.say) {
                Moments.Say.NEAR -> buzz(c, NEAR, 255)
                Moments.Say.HERE -> Unit
                Moments.Say.GO -> buzz(c, GO, 200)
                Moments.Say.AGAIN -> buzz(c, GO, 255)
                Moments.Say.LATE -> buzz(c, LATE, 255)
            }
            here(c, m.ends)
        }
        arm(c, moments.filter { it.at > now + EARLY_MS && !said(c, it) }.minByOrNull { it.at }?.at)
        moments.firstOrNull()?.let { if (Live.prefs(c).getLong("hereEnds", 0).let { h -> Math.abs(h - it.ends) > Live.SAME_MS }) here(c, it.ends) }
    }

    // the same rest handed over again has the same end within a moment, and is not said twice; a longer one is another
    private fun said(c: Context, m: Moments.Moment) = Math.abs(Live.prefs(c).getLong(SAID + m.say, 0) - m.ends) < Live.SAME_MS
    private fun mark(c: Context, m: Moments.Moment) { Live.prefs(c).edit().putLong(SAID + m.say, m.ends.toLong()).commit() }

    /** Fewer sets done than last time: a Done was undone, here or on the phone, and the rest it had ended is back. */
    private fun takenBack(c: Context, state: JSONObject?): Boolean {
        val p = Live.prefs(c)
        val id = state?.getString("workoutId") ?: ""
        val done = state?.let { s -> Rules.setsOf(s).count { it.has("done") } } ?: 0
        val was = if (p.getString("doneOf", "") == id) p.getInt("done", 0) else 0
        if (was != done || p.getString("doneOf", "") != id) p.edit().putString("doneOf", id).putInt("done", done).commit()
        return done < was
    }

    private fun here(c: Context, ends: Double) = Live.prefs(c).edit().putLong("hereEnds", ends.toLong()).putLong("hereAt", Live.now(c).toLong()).commit()
    /** What the phone may leave to the watch: this rest, as long as the watch is on his arm. Each new "at" is a new sign of life. */
    fun hears(c: Context): JSONObject? {
        val rest = Live.running(c)?.optJSONObject("rest") ?: return null
        val p = Live.prefs(c)
        if (!Arm.on(c) || Math.abs(p.getLong("hereEnds", 0) - Rules.num(rest.get("endsAtWall"))!!) > Live.SAME_MS) return null
        return JSONObject().put("ends", p.getLong("hereEnds", 0)).put("at", p.getLong("hereAt", 0))
    }

    /** He has seen the screen since the rest ended, or is looking now. */
    private fun looked(c: Context, ends: Double) = Live.prefs(c).getLong("looked", 0) >= ends || c.getSystemService(PowerManager::class.java).isInteractive
    fun look(c: Context, now: Double) { if (now - seen > 1_000 || now < seen) { seen = now; Live.prefs(c).edit().putLong("looked", now.toLong()).apply() } }
    private var seen = 0.0

    private fun pi(c: Context) = PendingIntent.getBroadcast(c, 1, Intent(c, BellReceiver::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    private fun arm(c: Context, at: Double?) {
        val am = c.getSystemService(AlarmManager::class.java)
        if (at == null) am.cancel(pi(c)) else am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, Live.elapsed(c, at), pi(c))
    }

    private fun buzz(c: Context, pattern: LongArray, strength: Int) {
        val how = IntArray(pattern.size) { if (it % 2 == 0) 0 else strength }
        c.getSystemService(Vibrator::class.java).vibrate(VibrationEffect.createWaveform(pattern, how, -1), VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
    }
}

/** Is the watch on his arm? Kept while the app's process lives; unknown counts as yes, off the arm or charging as no. */
object Arm : SensorEventListener {
    @Volatile private var off = false
    @Volatile private var heard = false
    private var listening = false
    private val hand by lazy { Handler(HandlerThread("arm").also { it.start() }.looper) }

    @Synchronized
    fun listen(c: Context) {
        if (listening) return
        listening = true
        val sm = c.applicationContext.getSystemService(SensorManager::class.java)
        val s = sm.getDefaultSensor(Sensor.TYPE_LOW_LATENCY_OFFBODY_DETECT) ?: run { heard = true; return }
        sm.registerListener(this, s, SensorManager.SENSOR_DELAY_NORMAL, hand)
    }
    fun on(c: Context): Boolean {
        listen(c)
        return !off && !c.getSystemService(BatteryManager::class.java).isCharging
    }
    /** Off the main thread only. */
    fun settle() { var n = 0; while (!heard && n++ < 10) Thread.sleep(50) }

    override fun onSensorChanged(e: SensorEvent) { off = e.values[0] == 0f; heard = true }
    override fun onAccuracyChanged(s: Sensor?, a: Int) {}
}

class BellReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        // stay until the buzz has played and the phone has been told
        val done = goAsync()
        val wake = c.getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aven:bell").apply { acquire(6_000) }
        Live.changed(c.applicationContext)
        Handler(c.mainLooper).postDelayed({ if (wake.isHeld) wake.release(); done.finish() }, 4_800)
    }
}

/** The watch started again, Aven was updated, or the clock was set: the alarm and the bar are put back. */
class BackReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action == Intent.ACTION_TIME_CHANGED) Live.prefs(c).edit().remove("aparts").remove("ahead").commit()
        Link.again(c); Live.changed(c.applicationContext)
    }
}
