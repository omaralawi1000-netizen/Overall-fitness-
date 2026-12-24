package dev.aven2.core

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import java.io.File
import kotlin.concurrent.thread

/**
 * The day's steps through the day. Samsung hands over one count per day and never when the steps were taken, so about once
 * an hour, also with the app closed, the count so far is noted down here; the app writes the notes into its own records the
 * next time it opens (src/health/watch.ts). Runs only while the watch is connected and Android allows reading in the
 * background (Android 15 or newer). Nothing else is read here.
 */
class WatchNotes : JobService() {
  override fun onStartJob(params: JobParameters): Boolean {
    thread {
      try { Watch.stepsToday(this)?.let { add(this, System.currentTimeMillis(), it) } } catch (_: Exception) { } // the next hour tries again
      jobFinished(params, false)
    }
    return true
  }
  override fun onStopJob(params: JobParameters) = false

  companion object {
    private const val JOB = 4107
    private const val EVERY_MS = 60 * 60_000L
    /** About ten days of hours; an app that stays closed longer keeps the newest. */
    private const val KEPT = 250

    fun schedule(c: Context, on: Boolean) {
      val jobs = c.getSystemService(JobScheduler::class.java)
      if (!on) { jobs.cancel(JOB); return }
      if (jobs.getPendingJob(JOB) == null) jobs.schedule(JobInfo.Builder(JOB, ComponentName(c, WatchNotes::class.java)).setPeriodic(EVERY_MS).setRequiresBatteryNotLow(true).setPersisted(true).build())
    }

    private fun file(c: Context) = File(c.filesDir, "watch-steps")

    @Synchronized fun all(c: Context): List<LongArray> = try {
      file(c).readLines().mapNotNull { line -> line.split(' ').mapNotNull(String::toLongOrNull).takeIf { it.size == 2 }?.toLongArray() }
    } catch (_: java.io.IOException) { emptyList() }

    @Synchronized private fun add(c: Context, at: Long, steps: Long) = write(c, all(c) + longArrayOf(at, steps))

    /** The app has these in its own records now. */
    @Synchronized fun forget(c: Context, upTo: Long) = write(c, all(c).filter { it[0] > upTo })

    private fun write(c: Context, notes: List<LongArray>) {
      val next = File(c.filesDir, "watch-steps.new")
      next.writeText(notes.takeLast(KEPT).joinToString("") { "${it[0]} ${it[1]}\n" })
      next.renameTo(file(c))
    }
  }
}
