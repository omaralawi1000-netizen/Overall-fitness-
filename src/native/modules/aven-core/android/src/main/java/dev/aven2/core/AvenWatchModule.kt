package dev.aven2.core

import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/** The app's side of the watch's numbers (Watch.kt, WatchNotes.kt). Used by src/native/data/watch.ts. */
class AvenWatchModule : Module() {
  /** One at a time, and never on the thread the app's other modules share: a first reading takes minutes. */
  private val line = Executors.newSingleThreadExecutor()
  private val context get() = checkNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("AvenWatch")
    Function("state") { Watch.state(context).toString() }
    Function("openPermissions") { Watch.openPermissions(context) }
    AsyncFunction("read") { from: Double, to: Double, promise: Promise ->
      answer(promise) { Watch.read(context, from.toLong(), to.toLong()).put("notes", JSONArray(WatchNotes.all(context).map { JSONArray(it.toList()) })).toString() }
    }
    AsyncFunction("write") { plan: String, promise: Promise -> answer(promise) { Watch.write(context, JSONObject(plan)); null } }
    Function("noteSteps") { on: Boolean -> WatchNotes.schedule(context, on) }
    Function("forgetNotes") { upTo: Double -> WatchNotes.forget(context, upTo.toLong()) }
    OnDestroy { line.shutdown() }
  }

  private fun answer(promise: Promise, get: () -> String?) = line.execute {
    try { promise.resolve(get()) } catch (e: Exception) { promise.reject(CodedException("WATCH", (e.cause ?: e).javaClass.simpleName, e)) }
  }
}
