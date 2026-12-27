package dev.aven2.home.expo

import android.content.Context
import android.os.Build
import android.view.WindowInsetsController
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
    /** The ink of the three buttons some have at the bottom of the phone, on nothing: Android puts a white strip under them otherwise. */
    Function("buttons") { dark: Boolean -> appContext.currentActivity?.let { a -> a.runOnUiThread { if (Build.VERSION.SDK_INT >= 30) { a.window.isNavigationBarContrastEnforced = false; val k = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS; a.window.insetsController?.setSystemBarsAppearance(if (dark) k else 0, k) } } } }
    View(AvenHomeView::class) {
      Events("onSay")
      AsyncFunction("day") { v: AvenHomeView, told: String -> v.day(told) }
      AsyncFunction("far") { v: AvenHomeView, page: String, told: String -> v.far(page, told) }
      AsyncFunction("note") { v: AvenHomeView, told: String -> v.note(told) }
      AsyncFunction("insets") { v: AvenHomeView, top: Float, bottom: Float -> v.insets(top, bottom) }
      AsyncFunction("pause") { v: AvenHomeView, on: Boolean, covered: Boolean -> v.home?.pause(on, covered) }
      AsyncFunction("hold") { v: AvenHomeView, ms: Int -> v.home?.hold(ms) }
      AsyncFunction("act") { v: AvenHomeView, id: String, by: Int -> v.act(id, by) }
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
