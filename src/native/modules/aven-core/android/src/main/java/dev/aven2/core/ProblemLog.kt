package dev.aven2.core

import android.app.ActivityManager
import android.app.ActivityManager.RunningAppProcessInfo
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import org.json.JSONObject
import java.io.File

/**
 * The problem log's folder on the phone and what writes to it from Android: a crash in either of the app's processes,
 * and what Android says ended them (a freeze, a crash outside Java, no memory). The app's own side writes into the same
 * folder (src/native/data/problems.ts). The folder is one Android never backs up or copies to another phone.
 * Nothing here throws: a failing log must never make things worse.
 */
object ProblemLog {
  private fun dir(context: Context) = File(context.noBackupFilesDir, "problems").apply { mkdirs() }
  private fun safe(name: String) = Regex("""(a|js)-[0-9a-f]{8}\.json""").matches(name)

  fun list(context: Context): List<String> = dir(context).list()?.filter(::safe) ?: emptyList()
  fun read(context: Context, name: String): String? =
    if (safe(name)) File(dir(context), name).takeIf { it.isFile && it.length() <= 4L * ProblemRules.MAX_CHARS }?.readText() else null
  fun remove(context: Context, name: String) { if (safe(name)) File(dir(context), name).delete() }

  /** Written beside and renamed over, so a process that dies half way leaves the old entry whole. */
  fun write(context: Context, name: String, text: String) {
    require(safe(name)) { "not a problem file" }
    val tmp = File(dir(context), "$name.${android.os.Process.myPid()}.tmp")
    try {
      tmp.writeText(text)
      check(tmp.renameTo(File(dir(context), name))) { "not saved" }
    } finally {
      tmp.delete() // gone already when the rename worked
    }
  }

  /** One entry from Android, counted onto its file; the oldest go when there are too many. True once it is saved. */
  @Synchronized
  fun add(context: Context, entry: JSONObject): Boolean = try {
    val name = ProblemRules.file(entry)
    val old = read(context, name)
    write(context, name, ProblemRules.text(ProblemRules.merged(old, entry)))
    if (old == null) {
      val all = list(context).sortedByDescending { n -> try { JSONObject(read(context, n) ?: "").optLong("last") } catch (_: Exception) { 0L } }
      all.drop(ProblemRules.MAX_ENTRIES).forEach { remove(context, it) }
    }
    true
  } catch (_: Throwable) { false }

  fun note(context: Context, t: Throwable, where: String, kind: String = "error") {
    try { add(context, ProblemRules.thrown(t, where, kind, System.currentTimeMillis())) } catch (_: Throwable) { }
  }

  @Volatile private var watching = false

  /** Once per process: a crash is written down, then handled by Android exactly as before. */
  @Synchronized
  fun watch(context: Context, where: String) {
    if (watching) return
    val app = context.applicationContext ?: context
    val before = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, t ->
      try { note(app, t, where, "crash") } finally { before?.uncaughtException(thread, t) }
    }
    watching = true
  }

  /**
   * At the app's start: what Android recorded about how its processes ended since the last look (Android 11 and newer).
   * Only ends that are faults: being closed by him, an update, or a background process tidied away are not.
   */
  fun harvest(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
    try {
      val seen = File(dir(context), "seen")
      val since = seen.takeIf { it.isFile }?.readText()?.toLongOrNull() ?: 0
      // temporary files left by a process that died while writing
      dir(context).listFiles()?.filter { it.name.endsWith(".tmp") && System.currentTimeMillis() - it.lastModified() > 60_000 }?.forEach { it.delete() }
      // every one Android still has
      val exits = context.getSystemService(ActivityManager::class.java).getHistoricalProcessExitReasons(context.packageName, 0, 0)
      var reached = since
      for (x in exits.filter { it.timestamp > since }.sortedBy { it.timestamp }) {
        val inUse = x.importance <= RunningAppProcessInfo.IMPORTANCE_FOREGROUND_SERVICE
        val where = if (x.processName.endsWith(":core")) "workout-core" else "android"
        val kind = when (x.reason) {
          ApplicationExitInfo.REASON_ANR -> "anr"
          ApplicationExitInfo.REASON_CRASH_NATIVE -> "native-crash"
          ApplicationExitInfo.REASON_CRASH -> if (crashNoted(context, where, x.timestamp)) null else "crash"
          ApplicationExitInfo.REASON_LOW_MEMORY -> if (inUse) "low-memory" else null
          ApplicationExitInfo.REASON_SIGNALED -> if (inUse) "killed" else null
          ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "too-heavy"
          ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "failed-to-start"
          else -> null
        }
        // looked at and not a fault (or already written down): never looked at again
        if (kind == null) { reached = x.timestamp; continue }
        // only a freeze's trace is text; a crash outside Java leaves a binary one, which is left alone
        val frames = if (kind != "anr") emptyList() else try {
          x.traceInputStream?.bufferedReader()?.use { ProblemRules.mainFrames(it.lineSequence()) } ?: emptyList()
        } catch (_: Exception) { emptyList<String>() }
        // not saved: this one and the later ones are looked at again at the next start
        if (!add(context, ProblemRules.entry(kind, where, null, frames, x.timestamp))) break
        reached = x.timestamp
      }
      if (reached > since) seen.writeText(reached.toString())
    } catch (_: Throwable) { }
  }

  /** The crash handler already wrote this one down, with where it happened. */
  private fun crashNoted(context: Context, where: String, at: Long) = list(context).any { name ->
    try {
      val e = JSONObject(read(context, name) ?: "")
      name.startsWith("a-") && e.optString("kind") == "crash" && e.has("name") && e.optString("where") == where && kotlin.math.abs(e.optLong("last") - at) < 10_000
    } catch (_: Exception) { false }
  }
}
