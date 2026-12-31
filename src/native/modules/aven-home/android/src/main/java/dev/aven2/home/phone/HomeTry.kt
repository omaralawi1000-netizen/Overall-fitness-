package dev.aven2.home.phone

import android.content.Context
import dev.aven2.home.stage.Frame
import dev.aven2.home.ui.HomeScreen
import java.io.FileNotFoundException

/** Home for the small app that tries and measures it (tools/native-app/home-lab): at a time of day of its own, and telling how long everything took. rises: as if opened for the first time that day. moved: every movement as Watched tells it: how long, pictures, longest wait, when that was, late ones, from the finger to the first picture. */
class HomeTry(context: Context, parts: HomeParts, glassInLand: Boolean, wall: Long, rises: Boolean, picture: (Long, Long, Long) -> Unit, moved: (FloatArray) -> Unit, there: () -> Unit) {
  val view = HomeView(context, parts, glassInLand)
  init { view.clockOff = (wall - System.currentTimeMillis()).toDouble(); view.onLand = there; view.land.measure = true; view.watched = Watched { android.util.Log.i("HOMELAB", it.toString()); moved(floatArrayOf(it.ms, it.pictures.toFloat(), it.gap, it.at, it.late.toFloat(), it.finger)) }; view.watcher = object : LandThread.Told { override fun behind(b: Behind) {}; override fun picture(begun: Long, done: Long, chip: Long) = picture(begun, done, chip) }; view.open("al", if (rises) 0L else wall) }
  fun end() = view.end()
  companion object {
    /** When the list has come up: the middle of the steps' widget (x, y), and the plus on the weight's (x, y); the same places on every way of drawing Home. */
    fun spots(context: Context, day: String, w: Float, h: Float, density: Float): FloatArray {
      val p = HomeParts(context) { throw FileNotFoundException(it) }; val s = HomeScreen(p.kit, p.places, p.type, p.digits); s.set(Frame(w, h, density, 0f, 0f), day); s.stage.rest(1); for (i in 0 until 400) s.tick(16.0 * i + 1, 1.79806680e12 + 12 * 3600e3)
      val b = s.widgets.cells.cell("steps")!!.box; val c = s.widgets.cells.cell("weight")!!.box; return floatArrayOf(b[0] + b[2] / 2, b[1] + b[3] / 2, c[0] + c[2] - 28, c[1] + 28)
    }
  }
}
