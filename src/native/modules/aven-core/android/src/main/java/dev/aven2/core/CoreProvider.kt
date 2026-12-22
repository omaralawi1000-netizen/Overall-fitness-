package dev.aven2.core

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import android.os.Bundle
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
      "recorded" -> JSONObject(arg ?: "{}").let { JSONObject().put("marked", Core.store(c).markRecorded(it.getString("workoutId"), it.getLong("through"))) }
      "repair" -> { Core.repair(c, arg ?: "app"); Core.store(c).state() }
      "rest" -> { Rest.follow(c, arg?.let { RestRules.read(JSONObject(it)) }); null }
      "log" -> Core.store(c).logSince(arg?.toLongOrNull() ?: 0)
      "wake" -> {
        if (arg != null) Core.store(c).setMeta("wake", arg)
        JSONObject().put("wake", Alarms.mode(c)).put("exactAllowed", Alarms.canExact(c))
      }
      else -> return extra(method, arg)
    }
    return Bundle().apply { putString("json", out?.toString()) }
  }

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
      // the watch proving step: one watch message, exactly as the Data Layer listener hands it to the core
      "wrist" -> Wrist.handle(c, JSONObject(arg ?: "{}"))
      // his phone slot: try the rest-over alert as {"sound":"notification"|"alarm","done":true|false} (see Surfaces.alert)
      "alertTry" -> { Core.store(c).setMeta("alertTry", arg); JSONObject().put("alertTry", arg ?: JSONObject.NULL) }
      // tap a real button drawn at an earlier revision ("rev/action"), exactly as the notification would send it
      "tapDrawn" -> JSONObject().put("sent", Surfaces.drawn[arg]?.let { it.send(); true } ?: false)
      else -> return null
    }
    return Bundle().apply { putString("json", out?.toString()) }
  }
}
