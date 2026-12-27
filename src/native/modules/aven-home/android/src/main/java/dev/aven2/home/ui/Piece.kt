package dev.aven2.home.ui

import dev.aven2.home.land.clamp
import dev.aven2.home.stage.Springs
import kotlin.math.pow

/** One thing on the screen that moves as a whole; on the phone it has a view of its own, so moving it costs nothing. */
abstract class Piece {
  /** Where it is, in points; how much of it there is; how large it is drawn. */
  var x = 0f; var y = 0f; var o = 0f; var size = 1f
  /** Only this much of it is seen, from its own left side (none: NaN). */
  var from = Float.NaN; var to = Float.NaN
  /** Goes up when what it shows has changed and it has to be drawn again. */
  var mark = 0; private set
  private var had = FloatArray(0)
  protected fun shows(vararg v: Float) { if (!had.contentEquals(v)) { had = v; mark++ } }
  protected fun again() { mark++ }
  abstract fun draw(pen: Pen)
}

/** A place for words that change: the old ones are gone before the new ones come, whatever changed them. They settle in from just below and lift away. */
class Voice<T : Any> {
  var now: T? = null; private set
  /** The moment of the day it is about, and whether it says something new about the same one. */
  var about = -1; private set; private var moved = false
  /** What it is saying now. */
  var key: Any? = null; private set
  private var a = 0f; private var side = 1; private var wait = 0f
  /** True when it has just taken new words. may: they may come now. */
  fun step(key: Any, about: Int, may: Boolean, dt: Float, wait: Float = 0f, make: () -> T): Boolean {
    if (this.key != key) {
      if (this.key != null && a > 0) { if (a >= 1) side = -1; a = (a - dt / 0.11f).coerceAtLeast(0f); if (a > 0) return false }
      moved = this.about != about; now = make(); this.key = key; this.about = about; a = 0f; side = 1; this.wait = wait; return true
    }
    if (!may) return false; if (this.wait > 0) { this.wait -= dt; return false }; if (a < 1) a = (a + dt / 0.26f).coerceAtMost(1f); return false
  }
  val going get() = a > 0 && side < 0
  val seen get() = if (side > 0) 1 - (1 - a) * (1 - a) else a
  val off get() = if (moved) 0f else if (side > 0) 6 * (1 - a).pow(3) else -4 * (1 - a)
  /** Sideways with the finger, while the day goes by. */
  fun way(k: Float) = clamp(k, -1f, 1f) * 16
}

/** Something that is told anew while he looks at it: the old goes over into the new. */
class Turn<T : Any>(springs: Springs, now: T) {
  var now = now; private set
  private var was: T? = null; private val over = springs.spring(1f, 0.34f)
  /** soft: he sees it; otherwise it is there at once. */
  fun to(v: T, soft: Boolean) { was = if (soft) now else null; now = v; over.at(if (soft) 0f else 1f); if (soft) over.to(1f) }
  /** How far it has come; a new picture for each step of it. */
  fun step(): Float { if (over.still) was = null; return over.v }
  /** w, h: so large is what is drawn. */
  fun draw(pen: Pen, w: Float, h: Float, one: (T) -> Unit) { val old = was ?: return one(now); pen.board.turn(-1f, -1f, w + 2, h + 2, clamp(over.v), { one(old) }, { one(now) }) }
}
