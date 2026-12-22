package dev.aven2.core

import android.net.Uri
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The app's JavaScript side of the core: each call goes to the core's process and back (CoreProvider). */
class AvenCoreModule : Module() {
  private fun call(method: String, arg: String?): String? {
    val c = appContext.reactContext ?: throw IllegalStateException("no context")
    return c.contentResolver.call(Uri.parse("content://${c.packageName}.core"), method, arg, null)?.getString("json")
  }

  override fun definition() = ModuleDefinition {
    Name("AvenCore")
    Function("call") { method: String, arg: String? -> call(method, arg) }
    // the workout screen's rest (Rest.kt): off the JavaScript thread, so a tick never waits for the core's process to
    // start, and through a client that survives that process dying in the middle of the call
    AsyncFunction("followRest") { rest: String? ->
      if (Build.VERSION.SDK_INT < 29) return@AsyncFunction // the core's service needs Android 10; before it, no alert
      val c = appContext.reactContext ?: throw IllegalStateException("no context")
      val client = c.contentResolver.acquireUnstableContentProviderClient("${c.packageName}.core") ?: throw IllegalStateException("no core")
      client.use { it.call("rest", rest, null) }
      Unit
    }
    Function("isTestBuild") {
      val c = appContext.reactContext ?: return@Function false
      c.packageManager.resolveContentProvider("${c.packageName}.coretest", 0) != null
    }
  }
}
