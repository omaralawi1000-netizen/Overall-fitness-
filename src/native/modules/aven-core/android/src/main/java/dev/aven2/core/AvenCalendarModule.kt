package dev.aven2.core

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

/** The phone's calendar from the app's side (PhoneCalendar.kt). Each works away from the screen's thread and fails as a whole. */
class AvenCalendarModule : Module() {
  private val context get() = appContext.reactContext ?: throw IllegalStateException("no app")
  override fun definition() = ModuleDefinition {
    Name("AvenCalendar")
    AsyncFunction("read") { from: Double, to: Double -> PhoneCalendar.read(context, from.toLong(), to.toLong()).toString() }
    AsyncFunction("get") { id: String -> PhoneCalendar.get(context, id.toLong())?.toString() }
    AsyncFunction("put") { event: String, id: String? -> PhoneCalendar.put(context, JSONObject(event), id?.toLong())?.toString() }
    AsyncFunction("take") { id: String -> PhoneCalendar.take(context, id.toLong()) }
  }
}
