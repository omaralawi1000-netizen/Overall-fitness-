package dev.aven2.home.expo

import android.content.Context
import dev.aven2.home.phone.HomeKept
import dev.aven2.home.phone.HomeParts
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.FutureTask

/** The home for the app's JavaScript (../../../../../../../../index.ts). */
class AvenHomeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AvenHome")
    OnCreate { appContext.reactContext?.let { if (HomeKept(it).on) ahead(it) } }
    Function("isOn") { appContext.reactContext?.let { HomeKept(it).on } ?: false }
    Function("turn") { on: Boolean -> appContext.reactContext?.let { HomeKept(it).on = on; if (on) ahead(it) } }
    View(AvenHomeView::class) {
      Events("onSay")
      AsyncFunction("day") { v: AvenHomeView, told: String -> v.day(told) }
      AsyncFunction("insets") { v: AvenHomeView, top: Float, bottom: Float -> v.insets(top, bottom) }
      AsyncFunction("pause") { v: AvenHomeView, on: Boolean -> v.home?.pause(on) }
      AsyncFunction("hold") { v: AvenHomeView, ms: Int -> v.home?.hold(ms) }
      AsyncFunction("back") { v: AvenHomeView -> v.home?.back() }
      OnViewDestroys { v: AvenHomeView -> v.end() }
    }
  }

  companion object {
    private var made: FutureTask<HomeParts>? = null
    /** What Home is made from is read away from the screen, while the app still starts; whoever needs it first waits for the rest of it. */
    @Synchronized fun ahead(c: Context): FutureTask<HomeParts> = made ?: c.applicationContext.let { a -> FutureTask { HomeParts(a) { a.assets.open("places/$it") } } }.also { made = it; Thread(it, "aven-home-parts").start() }
  }
}
