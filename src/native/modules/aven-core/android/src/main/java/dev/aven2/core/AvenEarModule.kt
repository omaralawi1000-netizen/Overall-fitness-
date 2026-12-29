package dev.aven2.core

import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The app's side of the phone's own speech recognition (Ear.kt). Used by src/native/coach/ear.ts. */
class AvenEarModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private var ear: Ear? = null
  private fun onMain(f: (Ear) -> Unit) = main.post {
    try {
      val c = appContext.reactContext ?: return@post
      f(ear ?: Ear(c) { what, text, turn -> sendEvent("heard", mapOf("what" to what, "text" to text, "turn" to turn)) }.also { ear = it })
    } catch (e: RuntimeException) {
      sendEvent("heard", mapOf("what" to "failed", "text" to e.javaClass.simpleName))
    }
  }

  override fun definition() = ModuleDefinition {
    Name("AvenEar")
    Events("heard")
    Function("available") { appContext.reactContext?.let { Ear.available(it) } ?: false }
    Function("listen") { language: String, words: List<String>, turn: Int -> onMain { it.listen(language, words, turn) } }
    Function("stop") { onMain { it.stop() } }
    Function("cancel") { onMain { it.cancel() } }
    Function("close") { main.post { ear?.close(); ear = null } }
    OnDestroy { main.post { ear?.close(); ear = null } }
  }
}
