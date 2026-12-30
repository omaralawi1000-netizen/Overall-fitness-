package dev.aven2.core

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.DeadObjectException
import android.provider.DocumentsContract
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.IOException
import kotlin.concurrent.thread

private const val SAVE_AS = 8731

/** The app's JavaScript side of the core: each call goes to the core's process and back (CoreProvider). */
class AvenCoreModule : Module() {
  private val context get() = appContext.reactContext ?: throw IllegalStateException("no context")

  /** Through a client that survives the core's process dying in the middle of the call, which starts it again and asks once
   *  more. Asking twice is safe: a request keeps its id, and the core gives the first answer again. */
  private fun call(method: String, arg: String?): String? = try { once(method, arg) } catch (_: DeadObjectException) { once(method, arg) }

  private fun once(method: String, arg: String?): String? {
    val c = context
    val client = c.contentResolver.acquireUnstableContentProviderClient("${c.packageName}.core") ?: throw IllegalStateException("no core")
    return client.use { it.call(method, arg, null) }?.getString("json")
  }

  private val saved = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = sendEvent("saved")
  }

  /** the file that waits for a place in the save window, and who asked */
  private var saving: Pair<File, Promise>? = null

  override fun definition() = ModuleDefinition {
    Name("AvenCore")
    /** The core's service needs Android 10; before it, no lock screen. */
    Constant("available") { Build.VERSION.SDK_INT >= 29 }
    Function("call") { method: String, arg: String? -> call(method, arg) }
    // off the JavaScript thread, so a tap in the app never waits for the core's process
    AsyncFunction("ask") { method: String, arg: String? -> call(method, arg) }
    // a tap on the lock screen or the watch was saved by the core
    Events("saved")
    OnStartObserving {
      val filter = IntentFilter(Core.SAVED)
      if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(saved, filter, Context.RECEIVER_NOT_EXPORTED) else context.registerReceiver(saved, filter)
    }
    OnStopObserving { context.unregisterReceiver(saved) }
    /** The phone's page with Aven's own switch for the live bar. False when it can't be opened. */
    Function("openLiveBarSettings") {
      val c = appContext.reactContext ?: return@Function false
      // Android's name for the page, written out: the constant came later than the oldest Android we build for
      val page = Intent("android.settings.APP_NOTIFICATION_PROMOTION_SETTINGS").putExtra("android.provider.extra.APP_PACKAGE", c.packageName)
      // on top of Aven itself, so one Back returns here and not to a page of the settings he had open before
      try { (appContext.currentActivity ?: return@Function false).startActivity(page); true } catch (_: RuntimeException) { false }
    }
    /** Android's own "save as" window for a file of the app. `true` once every byte is written where he chose, `false` when he closed it. */
    AsyncFunction("saveAs") { path: String, name: String, promise: Promise ->
      if (saving != null) throw CodedException("ERR_BUSY", "a save window is open already", null)
      val ask = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name)
      saving = File(path) to promise
      try { appContext.throwingActivity.startActivityForResult(ask, SAVE_AS) } catch (e: RuntimeException) { saving = null; throw e }
    }
    OnActivityResult { _, (code, result, data) ->
      if (code != SAVE_AS) return@OnActivityResult
      val to = data?.data
      val (file, promise) = saving ?: run {
        // Android closed Aven behind the window: nobody waits for this file any more, and empty it would look like a backup
        if (to != null) try { DocumentsContract.deleteDocument(context.contentResolver, to) } catch (_: Exception) {}
        return@OnActivityResult
      }
      saving = null
      if (result != Activity.RESULT_OK || to == null) { promise.resolve(false); return@OnActivityResult }
      val c = context
      // away from the screen's thread: the place may be Drive
      thread {
        try {
          (c.contentResolver.openOutputStream(to, "wt") ?: throw IOException("it can't be written to")).use { out -> file.inputStream().use { it.copyTo(out) } }
          promise.resolve(true)
        } catch (e: Exception) {
          // an empty file with the backup's name would look like a backup
          try { DocumentsContract.deleteDocument(c.contentResolver, to) } catch (_: Exception) {}
          promise.reject("ERR_SAVE", e.message ?: "it couldn't be saved there", e)
        }
      }
    }
    Function("isTestBuild") {
      val c = appContext.reactContext ?: return@Function false
      c.packageManager.resolveContentProvider("${c.packageName}.coretest", 0) != null
    }
  }
}
