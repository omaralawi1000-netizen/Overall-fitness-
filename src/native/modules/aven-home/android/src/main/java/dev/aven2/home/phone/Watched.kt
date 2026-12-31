package dev.aven2.home.phone

/**
 * How Home really moves, movement by movement, for whoever looks into it. A movement begins with the first picture Home asks for and
 * ends when it asks for none; what the land does by itself afterwards doesn't count. In the test app it is written to the phone's log
 * after `adb shell setprop log.tag.aven-home DEBUG` (docs/native-app.md, "Watching it move").
 */
internal class Watched(private val told: (Move) -> Unit) {
  /** ms: how long it moved; gap: the longest wait between two pictures, at: so long after the beginning; own: how much of that wait Home itself was at work on the screen's thread; late: waits of more than 25 ms; finger: from the finger's touch to the first picture, -1 when nobody touched it; painted: how often the place itself was painted meanwhile, the dearest work there is (39 ms on a chip that has rested). */
  class Move(val ms: Float, val pictures: Int, val gap: Float, val at: Float, val own: Float, val late: Int, val finger: Float, val painted: Int) {
    override fun toString() = "moved %.0f ms, %d pictures, longest wait %.1f ms at %.0f ms (%.1f of it Home's own work), %d late, place painted %d times".format(java.util.Locale.ROOT, ms, pictures, gap, at, own, late, painted) + if (finger < 0) "" else ", first picture %.0f ms after the finger".format(java.util.Locale.ROOT, finger)
  }
  private var began = 0L; private var last = 0L; private var n = 0; private var gap = 0L; private var at = 0L; private var late = 0; private var touched = 0L; private var finger = -1f; private var busy = 0L; private var own = 0L
  /** How often the place has been painted so far (Land.painted). */
  var painted: () -> Int = { 0 }; private var before = 0
  /** Home was at work for so long (ns). */
  fun worked(ns: Long) { busy += ns }
  /** A finger came down (ns). */
  fun down(t: Long) { if (began == 0L) touched = t }
  /** Home asked for this picture (ns, the screen's own clock). */
  fun picture(t: Long) {
    if (began == 0L) { began = t; before = painted(); n = 0; gap = 0L; at = 0L; own = 0L; late = 0; finger = if (touched > 0L) (System.nanoTime() - touched) / 1e6f else -1f; touched = 0L } else { val g = t - last; if (g > gap) { gap = g; at = last - began; own = busy }; if (g > 25_000_000) late++ }
    last = t; n++; busy = 0L
  }
  fun still() { if (began == 0L) return; if (n > 2) told(Move((last - began) / 1e6f, n, gap / 1e6f, at / 1e6f, own / 1e6f, late, finger, painted() - before)); began = 0L; touched = 0L }
}
