// Throwaway watch test app for the Stage 0 watch proving step (docs/native-app.md).
// It proves the risky parts only: a rest countdown that stays alive with the wrist down (ongoing activity),
// a buzz on time when rest ends, a Done tap, live heart rate through Health Services, and surviving the
// watch closing apps. No real screens and no look: every event goes to files/log.jsonl for the driver
// (tools/native-app/watch-proof.mjs) to judge.
package dev.aven2.watchtest

import android.app.Activity
import android.app.AlarmManager
import android.app.Application
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import androidx.health.services.client.ExerciseUpdateCallback
import androidx.health.services.client.HealthServices
import androidx.health.services.client.data.Availability
import androidx.health.services.client.data.BatchingMode
import androidx.health.services.client.data.DataType
import androidx.health.services.client.data.ExerciseConfig
import androidx.health.services.client.data.ExerciseLapSummary
import androidx.health.services.client.data.ExerciseTrackedStatus
import androidx.health.services.client.data.ExerciseType
import androidx.health.services.client.data.ExerciseUpdate
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** The log, the saved state and the rest timing. Everything runs from here so an alarm can finish its work
 *  inside its own broadcast, even when the service or the whole process was gone. */
object Engine {
    const val NOTE_ID = 7
    private const val CHANNEL = "workout"
    var lastBpm: Double? = null

    fun log(c: Context, ev: String, data: JSONObject = JSONObject()) {
        data.put("ev", ev).put("wall", System.currentTimeMillis()).put("mono", SystemClock.elapsedRealtime()).put("pid", Process.myPid())
        synchronized(this) { File(c.filesDir, "log.jsonl").appendText("$data\n") }
        android.util.Log.i("AvenWatch", data.toString())
    }

    fun prefs(c: Context) = c.getSharedPreferences("proof", Context.MODE_PRIVATE)

    /** A rest starts: due time saved first, then the alarm (by wake mode), then the countdown on the wrist. */
    fun startRest(c: Context, cause: String) {
        val p = prefs(c)
        val sec = p.getInt("sec", 60)
        val n = p.getInt("restN", 0) + 1
        val dueMono = SystemClock.elapsedRealtime() + sec * 1000L
        val dueWall = System.currentTimeMillis() + sec * 1000L
        p.edit().putInt("restN", n).putLong("dueMono", dueMono).putLong("dueWall", dueWall).putBoolean("resting", true).commit()
        val wake = p.getString("wake", "clock")!!
        val am = c.getSystemService(AlarmManager::class.java)
        val pi = restPi(c, n)
        when (wake) {
            "clock" -> am.setAlarmClock(AlarmManager.AlarmClockInfo(dueWall, openPi(c)), pi)
            "idle" -> am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, dueMono, pi)
            else -> WorkoutService.awakeTimer(c, n, dueMono)
        }
        log(c, "rest.start", JSONObject().put("n", n).put("sec", sec).put("wake", wake).put("dueMono", dueMono).put("dueWall", dueWall).put("cause", cause))
        show(c, "Rest $n", dueMono)
    }

    /** The rest is over: buzz first (the thing that must be on time), then log, then the next set if auto. */
    fun restOver(c: Context, n: Int, by: String) {
        val p = prefs(c)
        val firedMono = SystemClock.elapsedRealtime()
        if (!p.getBoolean("resting", false) || p.getInt("restN", 0) != n) {
            log(c, "rest.stale", JSONObject().put("n", n).put("by", by)); return
        }
        buzz(c)
        val late = firedMono - p.getLong("dueMono", firedMono)
        p.edit().putBoolean("resting", false).commit()
        val pm = c.getSystemService(PowerManager::class.java)
        log(c, "rest.over", JSONObject().put("n", n).put("by", by).put("lateMs", late).put("interactive", pm.isInteractive)
            .put("deviceIdle", pm.isDeviceIdleMode).put("serviceUp", WorkoutService.up))
        show(c, "Rest $n over", null)
        val left = p.getInt("autoLeft", 0)
        if (left > 0) {
            p.edit().putInt("autoLeft", left - 1).commit()
            done(c, "auto")
        }
    }

    fun done(c: Context, source: String) {
        log(c, "done", JSONObject().put("source", source).put("afterRest", prefs(c).getInt("restN", 0)))
        if (prefs(c).getBoolean("running", false)) startRest(c, "done:$source")
    }

    private fun buzz(c: Context) {
        val v = c.getSystemService(Vibrator::class.java)
        val effect = VibrationEffect.createWaveform(longArrayOf(0, 400, 200, 400, 200, 700), -1)
        v.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        log(c, "buzz", JSONObject().put("hasVibrator", v.hasVibrator()))
    }

    fun openPi(c: Context): PendingIntent = PendingIntent.getActivity(c, 0,
        Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE)

    private fun restPi(c: Context, n: Int): PendingIntent = PendingIntent.getBroadcast(c, 1,
        Intent(c, RestReceiver::class.java).putExtra("n", n), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)

    fun cancelAlarm(c: Context) = c.getSystemService(AlarmManager::class.java).cancel(restPi(c, 0))

    fun channel(c: Context) {
        c.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, "Workout", NotificationManager.IMPORTANCE_DEFAULT).apply { setSound(null, null); enableVibration(false) })
    }

    /** The countdown on the wrist: one ongoing notification carrying an Ongoing Activity with a timer part. */
    fun note(c: Context, text: String, dueMono: Long?): Notification {
        channel(c)
        val done = PendingIntent.getForegroundService(c, 2,
            Intent(c, WorkoutService::class.java).setAction(WorkoutService.DONE).putExtra("source", "notification"), PendingIntent.FLAG_IMMUTABLE)
        val b = NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Aven watch test")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setContentIntent(openPi(c))
            .addAction(android.R.drawable.ic_media_next, "Done", done)
        val status = if (dueMono != null) {
            b.setUsesChronometer(true).setChronometerCountDown(true)
                .setWhen(System.currentTimeMillis() + (dueMono - SystemClock.elapsedRealtime()))
            Status.Builder().addTemplate("#name# #t#").addTemplate("#t#").addPart("name", Status.TextPart(text)).addPart("t", Status.TimerPart(dueMono)).build()
        } else Status.Builder().addTemplate(text).build()
        OngoingActivity.Builder(c.applicationContext, NOTE_ID, b)
            .setStaticIcon(android.R.drawable.ic_lock_idle_alarm)
            .setTouchIntent(openPi(c))
            .setStatus(status)
            .build()
            .apply(c.applicationContext)
        return b.build()
    }

    private fun show(c: Context, text: String, dueMono: Long?) {
        prefs(c).edit().putString("text", text).commit()
        if (!prefs(c).getBoolean("running", false)) return
        c.getSystemService(NotificationManager::class.java).notify(NOTE_ID, note(c, text, dueMono))
    }
}

class ProofApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Engine.log(this, "process.start")
    }
}

class RestReceiver : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        Engine.restOver(c, i.getIntExtra("n", 0), "alarm")
        // The process may have been killed since the rest began: bring the workout back (alarms may start it).
        if (Engine.prefs(c).getBoolean("running", false) && !WorkoutService.up) {
            Engine.log(c, "service.revive")
            c.startForegroundService(Intent(c, WorkoutService::class.java).setAction(WorkoutService.RESUME))
        }
    }
}

/** Holds the workout in the foreground (type health) and runs the Health Services exercise for heart rate. */
class WorkoutService : Service() {
    companion object {
        const val START = "start"; const val RESUME = "resume"; const val DONE = "done"; const val STOP = "stop"
        @Volatile var up = false
        private var instance: WorkoutService? = null
        private val main = Handler(Looper.getMainLooper())

        /** Wake mode "awake": a wakelock plus a plain timer inside the service, no alarm. */
        fun awakeTimer(c: Context, n: Int, dueMono: Long) {
            val wl = c.getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aven:rest")
            wl.acquire(dueMono - SystemClock.elapsedRealtime() + 10_000)
            main.postAtTime({ Engine.restOver(c, n, "timer"); if (wl.isHeld) wl.release() }, SystemClock.uptimeMillis() + (dueMono - SystemClock.elapsedRealtime()))
        }
    }

    private val callback = object : ExerciseUpdateCallback {
        override fun onExerciseUpdateReceived(update: ExerciseUpdate) {
            val pts = update.latestMetrics.getData(DataType.HEART_RATE_BPM)
            if (pts.isEmpty()) return
            val arr = JSONArray()
            pts.forEach { arr.put(JSONObject().put("bpm", it.value).put("mono", it.timeDurationFromBoot.toMillis())) }
            Engine.lastBpm = pts.last().value
            Engine.log(this@WorkoutService, "hr", JSONObject().put("n", pts.size).put("state", update.exerciseStateInfo.state.name).put("samples", arr))
        }
        override fun onLapSummaryReceived(lapSummary: ExerciseLapSummary) {}
        override fun onRegistered() { Engine.log(this@WorkoutService, "hr.registered") }
        override fun onRegistrationFailed(throwable: Throwable) { Engine.log(this@WorkoutService, "hr.registerFailed", JSONObject().put("err", throwable.toString())) }
        override fun onAvailabilityChanged(dataType: DataType<*, *>, availability: Availability) {
            Engine.log(this@WorkoutService, "hr.availability", JSONObject().put("type", dataType.name).put("value", availability.toString()))
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        up = true; instance = this
        Engine.log(this, "service.create")
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val p = Engine.prefs(this)
        val action = intent?.action ?: RESUME
        startForeground(Engine.NOTE_ID, Engine.note(this, p.getString("text", "Workout")!!,
            if (p.getBoolean("resting", false)) p.getLong("dueMono", 0) else null), ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
        Engine.log(this, "service.command", JSONObject().put("action", action).put("restarted", intent == null))
        when (action) {
            START -> {
                if (p.getBoolean("hr", false)) startHeartRate()
                Engine.startRest(this, "start")
            }
            RESUME -> if (p.getBoolean("hr", false)) startHeartRate()
            DONE -> Engine.done(this, intent?.getStringExtra("source") ?: "?")
            STOP -> { stopAll(); return START_NOT_STICKY }
        }
        return START_STICKY
    }

    private fun startHeartRate() {
        val client = HealthServices.getClient(this).exerciseClient
        val info = client.getCurrentExerciseInfoAsync()
        info.addListener({
            val tracked = runCatching { info.get().exerciseTrackedStatus }.getOrElse { -1 }
            if (tracked == ExerciseTrackedStatus.OTHER_APP_IN_PROGRESS) {
                // Never take over a workout another app (Samsung Health) is recording on his wrist.
                Engine.log(this, "hr.skipped", JSONObject().put("why", "another app's exercise is running")); return@addListener
            }
            client.setUpdateCallback(mainExecutor, callback)
            val caps = client.getCapabilitiesAsync()
            caps.addListener({
                val c = runCatching { caps.get() }.getOrNull()
                Engine.log(this, "hr.capabilities", JSONObject()
                    .put("weightliftingHr", c?.getExerciseTypeCapabilities(ExerciseType.WEIGHTLIFTING)?.supportedDataTypes?.contains(DataType.HEART_RATE_BPM))
                    .put("batchingModes", c?.supportedBatchingModeOverrides?.toString()))
            }, mainExecutor)
            // "hr5": ask for heart rate every 5 s even with the screen off (default batches it while the wrist is down).
            val fast = Engine.prefs(this).getBoolean("hr5", false)
            val config = ExerciseConfig.builder(ExerciseType.WEIGHTLIFTING)
                .setDataTypes(setOf(DataType.HEART_RATE_BPM))
                .setIsAutoPauseAndResumeEnabled(false)
                .setIsGpsEnabled(false)
                .apply { if (fast) setBatchingModeOverrides(setOf(BatchingMode.HEART_RATE_5_SECONDS)) }
                .build()
            val f = client.startExerciseAsync(config)
            f.addListener({
                runCatching { f.get() }
                    .onSuccess { Engine.log(this, "hr.exercise", JSONObject().put("tracked", tracked).put("started", true).put("hr5", fast)) }
                    .onFailure { Engine.log(this, "hr.exercise", JSONObject().put("started", false).put("err", it.toString())) }
            }, mainExecutor)
        }, mainExecutor)
    }

    private fun stopAll() {
        val p = Engine.prefs(this)
        p.edit().putBoolean("running", false).putBoolean("resting", false).putInt("autoLeft", 0).commit()
        Engine.cancelAlarm(this)
        main.removeCallbacksAndMessages(null)
        if (p.getBoolean("hr", false)) {
            val client = HealthServices.getClient(this).exerciseClient
            val f = client.endExerciseAsync()
            f.addListener({
                Engine.log(this, "hr.ended", JSONObject().put("ok", runCatching { f.get() }.isSuccess))
                client.clearUpdateCallbackAsync(callback)
                stopForeground(STOP_FOREGROUND_REMOVE); stopSelf()
            }, mainExecutor)
        } else { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf() }
        Engine.log(this, "stopped")
    }

    override fun onDestroy() {
        up = false; instance = null
        Engine.log(this, "service.destroy")
        super.onDestroy()
    }

    override fun onTimeout(startId: Int, fgsType: Int) { Engine.log(this, "service.timeout", JSONObject().put("type", fgsType)) }
}

/** Plain test screen: countdown, last heart rate, one Done button. Commands come in as intent extras from adb. */
class MainActivity : Activity() {
    private val tick = Handler(Looper.getMainLooper())
    private lateinit var count: TextView
    private lateinit var heart: TextView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        count = TextView(this).apply { textSize = 30f; gravity = Gravity.CENTER }
        heart = TextView(this).apply { textSize = 16f; gravity = Gravity.CENTER }
        val done = Button(this).apply { text = "Done"; setOnClickListener { if (BuildConfig.LINKED) Link.done(this@MainActivity, "screen") else send(WorkoutService.DONE, "screen") } }
        setContentView(LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER
            addView(count); addView(heart); addView(done)
        })
        // After the process is killed, Android rebuilds this screen from its first launch intent. Running that
        // command again would start a new workout over the old one, so only a fresh launch carries a command.
        val replay = savedInstanceState != null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        if (replay) Engine.log(this, "command.ignored", JSONObject().put("cmd", intent.getStringExtra("cmd"))) else command(intent)
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); command(intent) }

    private fun command(i: Intent) {
        val cmd = i.getStringExtra("cmd") ?: return
        i.removeExtra("cmd")
        val p = Engine.prefs(this)
        Engine.log(this, "command", JSONObject().put("cmd", cmd))
        when (cmd) {
            "run" -> {
                p.edit().clear().putBoolean("running", true).putInt("sec", i.getIntExtra("sec", 60))
                    .putString("wake", i.getStringExtra("wake") ?: "clock").putInt("autoLeft", i.getIntExtra("rests", 1) - 1)
                    .putBoolean("hr", i.getBooleanExtra("hr", false)).putBoolean("hr5", i.getBooleanExtra("hr5", false)).commit()
                send(WorkoutService.START, "adb")
            }
            // words in the Now Bar, with or without a running rest; no alarm, so no buzz
            "words" -> {
                val sec = i.getIntExtra("sec", 0)
                p.edit().putBoolean("running", true).putBoolean("hr", false).putString("text", i.getStringExtra("text") ?: "Bench 2/4")
                    .putBoolean("resting", sec > 0).putLong("dueMono", SystemClock.elapsedRealtime() + sec * 1000L).commit()
                send(WorkoutService.RESUME, "adb")
            }
            "stop" -> send(WorkoutService.STOP, "adb")
            // the linked build: the phone holds the workout
            "link-state" -> Link.ask(this)
            "link-write" -> p.edit().putBoolean("mayWrite", true).commit()
            "link-done" -> Link.done(this, "adb")
            "link-dup" -> Link.dup(this)
            "link-offline" -> { p.edit().putBoolean("offline", i.getBooleanExtra("on", true)).commit(); if (!Link.offline(this)) Link.flush(this) }
        }
    }

    private fun send(action: String, source: String) =
        startForegroundService(Intent(this, WorkoutService::class.java).setAction(action).putExtra("source", source))

    private val update = object : Runnable {
        override fun run() {
            val p = Engine.prefs(this@MainActivity)
            if (BuildConfig.LINKED) { linked(); tick.postDelayed(this, 500); return }
            val left = if (p.getBoolean("resting", false)) ((p.getLong("dueMono", 0) - SystemClock.elapsedRealtime()) / 1000).coerceAtLeast(0) else null
            count.text = left?.let { "%d:%02d".format(it / 60, it % 60) } ?: (p.getString("text", "Ready") ?: "Ready")
            heart.text = Engine.lastBpm?.let { "♥ %.0f".format(it) } ?: "♥ --"
            tick.postDelayed(this, 500)
        }
    }

    /** The linked build shows the phone's workout: the rest counting down, or the next set; and what is still unsent. */
    private fun linked() {
        val s = Link.state(this)
        val rest = s?.optJSONObject("rest")
        val ends = rest?.optLong("endsAtWall", 0) ?: 0
        val left = if (rest?.optString("phase") == "running" && ends > 0) ((ends - System.currentTimeMillis()) / 1000).coerceAtLeast(0) else null
        count.text = when {
            s == null -> "No workout"
            left != null -> "%d:%02d".format(left / 60, left % 60)
            s.optJSONObject("next") != null -> "Set ${s.optInt("done") + 1} of ${s.optInt("of")}"
            else -> "All done"
        }
        val waiting = Link.pending(this).length()
        heart.text = if (Link.offline(this)) "offline, $waiting waiting" else if (waiting > 0) "$waiting waiting" else "phone ✓"
        if (waiting > 0 && System.currentTimeMillis() - Link.lastFlush > 5000) Link.flush(this)
    }

    override fun onResume() { super.onResume(); if (BuildConfig.LINKED) Link.ask(this); update.run() }
    override fun onPause() { tick.removeCallbacks(update); super.onPause() }
}
