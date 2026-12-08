package dev.aven2.core

import android.net.Uri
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
    Function("isTestBuild") {
      val c = appContext.reactContext ?: return@Function false
      c.packageManager.resolveContentProvider("${c.packageName}.coretest", 0) != null
    }
  }
}
