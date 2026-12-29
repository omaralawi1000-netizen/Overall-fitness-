package dev.aven2.core

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.DeadObjectException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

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
    Function("isTestBuild") {
      val c = appContext.reactContext ?: return@Function false
      c.packageManager.resolveContentProvider("${c.packageName}.coretest", 0) != null
    }
  }
}
