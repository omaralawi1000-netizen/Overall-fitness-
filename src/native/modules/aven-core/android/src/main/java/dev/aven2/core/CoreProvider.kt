package dev.aven2.core

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.net.Uri
import android.os.Bundle
import org.json.JSONArray
import org.json.JSONObject

/**
 * The app's way to the core: a provider in the core's process, called synchronously from the app's process
 * (`ContentResolver.call`). Not exported, so only Aven itself can reach it. Answers carry JSON text under "json".
 */
open class CoreProvider : ContentProvider() {
  override fun onCreate(): Boolean {
    // whatever goes wrong with the log, the workout's process still starts
    try { context?.let { ProblemLog.watch(it, "workout-core") } } catch (_: Throwable) { }
    return true
  }

  override fun call(method: String, arg: String?, extras: Bundle?): Bundle? = try {
    answer(method, arg)
  } catch (t: Throwable) {
    // the caller gets the failure as before; here it is only written down
    context?.let { ProblemLog.note(it, t, "workout-core") }
    throw t
  }

  private fun answer(method: String, arg: String?): Bundle? {
    val c = context!!
    val out: Any? = when (method) {
      "send" -> Core.handle(c, JSONObject(arg ?: "{}"))
      "state" -> Core.store(c).state()
      "unrecorded" -> Core.store(c).unrecorded()
      "lines" -> Core.store(c).lines(arg ?: "")
      // the app's three (src/contracts/live.ts, CorePort): look, tell and recorded
      "look" -> {
        synchronized(Core) { // never halfway through an alert going up
          if (Ring.inFront(c)) Ring.clear(c) // back in Aven he sees for himself that the rest is over
          Core.repair(c, arg ?: "app") // and draws the workout's own notification again
        }
        held(c)
      }
      "tell" -> Core.handle(c, JSONObject(arg ?: "{}")).let { held(c).put("answer", it) }
      "recorded" -> JSONObject(arg ?: "{}").let {
        val s = Core.store(c)
        val marked = s.markRecorded(it.getString("workoutId"), it.getLong("through"))
        s.tidy(s.state()?.takeIf { x -> x.getString("status") == "running" }?.getString("workoutId"), Core.wall())
        JSONObject().put("marked", marked)
      }
      "remind" -> { Remind.set(c, JSONArray(arg ?: "[]")); null }
      "asked" -> { Asked.set(c, JSONObject(arg ?: "{}")); null }
      "later" -> Asked.later(c)
      "wakes" -> if (arg == "forget") { Alarms.forget(c); null } else Alarms.wakes(c)
      "aside" -> { Alarms.aside(c, arg == "1"); null }
      "repair" -> { Core.repair(c, arg ?: "app"); Core.store(c).state() }
      "log" -> Core.store(c).logSince(arg?.toLongOrNull() ?: 0)
      "wake" -> {
        if (arg != null) Core.store(c).setMeta("wake", arg)
        JSONObject().put("wake", Alarms.mode(c)).put("exactAllowed", Alarms.canExact(c))
      }
      else -> return extra(method, arg)
    }
    return Bundle().apply { putString("json", out?.toString()) }
  }

  /** What the core has: its workout, and the lines history hasn't been given yet. */
  private fun held(c: Context) = Core.store(c).let { JSONObject().put("state", it.state() ?: JSONObject.NULL).put("lines", it.unrecorded()) }

  /** Methods only the test door adds. */
  protected open fun extra(method: String, arg: String?): Bundle? = null

  override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null
  override fun getType(uri: Uri): String? = null
  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0
  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0
}

/**
 * Test builds only (src/testdoor/AndroidManifest.xml): the same calls from adb, plus crash points for S1c. Exported
 * behind DUMP, which adb's shell holds and no installed app can.
 */
class TestDoor : CoreProvider() {
  override fun onCreate(): Boolean {
    Core.doorOpen = true
    return super.onCreate()
  }

  override fun extra(method: String, arg: String?): Bundle? {
    val c = context!!
    val out: Any? = when (method) {
      "crashAt" -> { Core.store(c).setMeta("crashAt", arg); JSONObject().put("crashAt", arg ?: JSONObject.NULL) }
      "armed" -> JSONObject().put("armed", Alarms.isArmed(c, arg ?: ""))
      // S1e: after each rest's alert the core taps the next set's Done itself, this many times (see Core.autoNext)
      "autoNext" -> { Core.store(c).setMeta("autoNext", arg); JSONObject().put("autoNext", arg ?: JSONObject.NULL) }
      // the watch's letter, exactly as the Data Layer hands it to the core
      "wrist" -> Wrist.read(c, JSONObject(arg ?: "{}"))
      // a pretend workout for the watch only: nothing of it is saved here, so it can be used beside a real log
      "pretend" -> { Wrist.carry?.invoke(c, JSONObject(arg ?: "{}").put("sent", Core.wall()), true); JSONObject().put("told", Wrist.carry != null) }
      // tap a real button drawn at an earlier revision ("rev/action"), exactly as the notification would send it
      "tapDrawn" -> JSONObject().put("sent", Surfaces.drawn[arg]?.let { it.send(); true } ?: false)
      // does this phone let Aven into its live bar
      "live" -> JSONObject().put("live", Surfaces.live(c))
      "still" -> { Surfaces.still = arg == "1"; WorkoutService.sync(c); JSONObject().put("still", Surfaces.still) }
      else -> return null
    }
    return Bundle().apply { putString("json", out?.toString()) }
  }
}
