package dev.aven2.watch

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.wear.ongoing.OngoingActivity
import androidx.wear.ongoing.Status
import dev.aven2.core.Rules
import org.json.JSONObject

/**
 * Aven in the watch's own Now Bar for the whole workout (docs/watch.md). Two things only: `Bench 2` while he lifts, the running
 * time while he rests. It is put up again only when that changes, and never longer than stands still there (Omar, 30 Dec: "just
 * that text doesn't keep rotating"); the watch draws the time itself. It also keeps Aven on the screen with the arm down.
 */
object Bar {
    const val ID = 7
    private const val CHANNEL = "workout"
    private var up: String? = null

    /** Either words, or the end of a rest on the watch's own time since it started. */
    class Line(val words: String?, val ends: Double?)

    fun line(state: JSONObject, now: Double): Line {
        val lang = state.optString("lang", "en")
        val rest = state.optJSONObject("rest")
        if (state.opt("paused") == true) return Line(if (lang == "da") "Pause" else "Paused", null)
        val ends = rest?.takeIf { it.getString("phase") == "running" }?.let { Rules.num(it.get("endsAtWall")) }
        if (ends != null && ends > now) return Line(null, ends)
        val sets = Rules.setsOf(state)
        val next = Rules.nextSet(sets) ?: return Line(if (lang == "da") "Færdig" else "Done", null)
        return Line(Names.bar(next, sets, lang), null)
    }

    fun on(c: Context) = c.getSystemService(NotificationManager::class.java).let { it.areNotificationsEnabled() && it.getNotificationChannel(CHANNEL)?.importance != NotificationManager.IMPORTANCE_NONE }

    @Synchronized
    fun show(c: Context) {
        val nm = c.getSystemService(NotificationManager::class.java)
        val state = Live.running(c)
        if (state == null) { nm.cancel(ID); up = null; return }
        val line = line(state, Live.now(c))
        // the end moves a few ms with every letter: the same rest stays as it stands
        val key = line.words ?: "rest ${Math.round(line.ends!! / 1000)}"
        if (key == up && nm.activeNotifications.any { it.id == ID }) return
        nm.createNotificationChannel(NotificationChannel(CHANNEL, if (state.optString("lang") == "da") "Træning" else "Workout", NotificationManager.IMPORTANCE_DEFAULT)
            .apply { setSound(null, null); enableVibration(false) })
        nm.notify(ID, build(c, state, line))
        up = key
        Live.log("bar: $key")
    }
    fun forget() { up = null }

    private fun build(c: Context, state: JSONObject, line: Line): Notification {
        val open = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
        val b = NotificationCompat.Builder(c, CHANNEL).setSmallIcon(R.drawable.bar).setContentTitle(state.optString("title", "Aven")).setContentText(dev.aven2.core.Words.next(state))
            .setOngoing(true).setOnlyAlertOnce(true).setCategory(NotificationCompat.CATEGORY_WORKOUT).setContentIntent(open).setLocalOnly(true)
        val status = if (line.ends != null) Status.Builder().addTemplate("#t#").addPart("t", Status.TimerPart(Live.elapsed(c, line.ends)))
        else Status.Builder().addTemplate("#w#").addPart("w", Status.TextPart(line.words!!))
        OngoingActivity.Builder(c.applicationContext, ID, b).setStaticIcon(R.drawable.bar).setTouchIntent(open).setStatus(status.build()).build().apply(c.applicationContext)
        return b.build()
    }
}
