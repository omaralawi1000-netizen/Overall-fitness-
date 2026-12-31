package dev.aven2.home.phone

import android.graphics.Bitmap
import android.graphics.ColorSpace
import android.graphics.PixelFormat
import android.hardware.HardwareBuffer
import android.media.Image
import android.media.ImageReader
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLExt
import android.opengl.EGLSurface
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.Process
import android.util.Log
import android.view.Choreographer
import android.view.Surface
import androidx.annotation.RequiresApi
import dev.aven2.home.land.Gl
import dev.aven2.home.land.GlesGl
import dev.aven2.home.land.Land
import dev.aven2.home.land.LandInput
import dev.aven2.home.land.LandLook
import dev.aven2.home.land.PicSource
import dev.aven2.home.land.Sheet
import dev.aven2.home.land.Type
import java.io.File
import java.time.Duration
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.max

/** What lies behind the views' glass, as the land last drew it: a small picture that never leaves the graphics chip. */
class Behind(val picture: Bitmap, val sheet: Sheet)

/** For measuring on a phone, one at a time: does the chip put the land aside when the screen wants to draw (yields); sixty a second at most (paced); no work under glass (holes) and half of it while only the glass moves (half); not at all once it has been drawn (frozen); how long the place stays still at the start of a movement, in ms (hold); is the place kept ready with the number's reflection for the way back (pair). */
object Tries { @Volatile var yields = true; @Volatile var paced = true; @Volatile var holes = true; @Volatile var half = true; @Volatile var frozen = false; @Volatile var hold = 200; @Volatile var pair = true }

/**
 * Draws the land on a thread of its own, so nothing the screen does can hold it up, and it can never hold up a finger.
 *
 * While something on the screen moves, the screen hands over where everything is (hand) and the land draws exactly that, meant for the
 * same moment on the glass of the phone. While nothing does, the land goes on by itself, sixty pictures a second, until it has come to
 * rest; then it draws nothing at all. The chip's memory is kept as long as this lives, so coming back to Home costs one picture.
 */
internal class LandThread(private val look: LandLook, private val pictures: PicSource, private val type: Type, private val kept: File, private val worker: Executor, private val glassBehind: Boolean, private val told: Told) {
  interface Told {
    /** On the land's own threads. */
    fun behind(b: Behind); fun drawn(first: Boolean) {}
    /** How far the next place is (prepare, asked the turn-th time): 0 not yet, 1 he can set out for it, 2 it stands ready to its last picture, -1 it can't be had. */
    fun next(turn: Int, how: Int) {}
    /** Where that place's land begins against the sky (Land.onRidge). */
    fun ridge(place: Int, r: FloatArray) {}
    /** For measuring: when a picture was begun, handed in, and (when the chip can say) how long the chip worked on it, all in ns. */
    fun picture(begun: Long, done: Long, chip: Long) {}
    /** This phone can't draw it; nothing more will come. */
    fun failed(e: Throwable) {}
  }
  private val thread = HandlerThread("aven-land", Process.THREAD_PRIORITY_DISPLAY).apply { start() }; private val on = Handler(thread.looper)
  private val waiting = LandInput(); private val input = LandInput(); private var fresh = false; private var asked = false; private var meant = 0L   // (these three under the lock of waiting)
  private lateinit var display: EGLDisplay; private lateinit var config: EGLConfig; private var context: EGLContext = EGL14.EGL_NO_CONTEXT; private var idle: EGLSurface = EGL14.EGL_NO_SURFACE; private var window: EGLSurface = EGL14.EGL_NO_SURFACE
  private var w = 0; private var h = 0; private var gl: Gl? = null; private var land: Land? = null; private var frost: Frost? = null; private lateinit var clock: Choreographer; private var ticking = false
  private var lastHand = 0L; private var last = 0L; private var lastAt = 0L; private var stale = false; private var began = 0L; private var whole = false; private var first = true; private var shown = true; private var awake = true; /** nothing has been drawn on this surface yet. */ private var bare = true
  /** Measure how long the chip needs for a picture. */
  @Volatile var measure = false
  private var watch: Watch? = null

  init { run { clock = Choreographer.getInstance(); begin() } }
  private var over = false
  /** On the land's own thread. What it can't do on this phone ends the land, never the app. */
  private fun run(what: () -> Unit) = on.post { safely(what) }
  private inline fun safely(what: () -> Unit) { if (!over) try { what() } catch (e: Exception) { over = true; Log.e("aven-land", "can't draw it", e); try { drop() } catch (_: Exception) { }; told.failed(e) } }

  // ---------- from the screen ----------
  /** This is how it looks in this picture. at: when it will be seen (System.nanoTime), 0 when nobody can say. */
  /** Land.breath, for whoever has to meet its edges. */
  val breath get() = land?.breath ?: 1f
  val painted get() = land?.painted ?: 0
  fun hand(at: Long, tell: (LandInput) -> Unit) {
    synchronized(waiting) { tell(waiting); fresh = true; meant = at; if (asked) return; asked = true }
    on.post(drawHanded)
  }
  private val drawHanded = Runnable { safely {   // on a phone that shows 120 a second the screen moves at 120 and the land under it at 60
    val at: Long; var due: Boolean; val now = System.nanoTime(); synchronized(waiting) { asked = false; at = meant; due = if (at > 0 && lastAt > 0) at - lastAt > (if (waiting.hidden) SLOW else PACE) else now - last > PACE; if (!Tries.paced) due = true }
    if (now - max(last, lastHand) > 120_000_000) began = now; lastHand = now
    land?.let { l -> synchronized(waiting) {   // nothing of the land itself has changed
      if (!waiting.stands(input)) l.part()
      l.holds = waiting.glassOnly && (l.paired || (waiting.echo == input.echo && now - began < Tries.hold * 1_000_000L)); val same = !first && whole && !stale && !l.waits && waiting.same(input)
      if (same && (waiting.hidden || !waiting.moving) && l.resting && (done || !hurry) && abs(waiting.sceneMs - input.sceneMs) < 30_000) { fresh = false; return@safely }   // at rest: once in half a minute is enough for the light
      if (same && l.holds) due = false
    } }
    awake = true; if (due || first) picture(at); if (hurry) land?.let(::ahead); tick()
  } }
  /** The screen has come to rest: from its next picture on the land lives by itself. (Otherwise it waits first, in case the screen was only late.) */
  fun goOn() = run { lastHand = 0L; synchronized(waiting) { waiting.glassOnly = false }; input.glassOnly = false; awake = true; tick() }   // (the glass has stopped as well: left as it was told last, the place under an open page never came to rest)
  fun surface(s: Surface, width: Int, height: Int, points: Float, density: Float) = run {
    if (window == EGL14.EGL_NO_SURFACE || width != w || height != h) { drop(); window = EGL14.eglCreateWindowSurface(display, config, s, intArrayOf(EGL14.EGL_NONE), 0); bare = true }
    w = width; h = height; current(window); land?.size(w, h, points, density); if (glassBehind && Build.VERSION.SDK_INT >= 33) { if (frost?.w != w || frost?.h != h) { frost?.close(); frost = Frost(w, h) } }; awake = true; picture(0); tick()
  }
  /** Coming back from another app the phone waits with showing Home until the place stands on it, or it would be black for a moment. (At the very first start a still stands there.) */
  fun fill(drawn: Runnable) { if (!on.post { try { safely { if (bare && !first) { land?.holds = true; picture(0, all = true, unseen = true) } } } finally { drawn.run() } }) drawn.run() }
  /** Returns when the land has let go of the surface. */
  fun gone() { val d = CountDownLatch(1); if (on.post { drop(); d.countDown() }) d.await(1, TimeUnit.SECONDS) }
  /** Off the screen: nothing is drawn. */
  fun shown(yes: Boolean) { if (thread.isAlive) run { on.removeCallbacks(finish); if (yes && !shown) land?.seen(System.nanoTime() / 1e6); if (yes && !shown && whole) { lastHand = System.nanoTime(); began = lastHand }; shown = yes   // (it is back as it was left: the glass goes first, as at the start of any movement)
    if (yes) { awake = true; tick() } else land?.let { l -> l.rest(); on.postDelayed(finish, 700); if (stale && l.drew && window != EGL14.EGL_NO_SURFACE && Build.VERSION.SDK_INT >= 33 && current(window)) { frost?.draw(l); stale = false } } } }   // (what the glass shows is as new as the land when it stops)
  /** Out of sight: the place once whole, also under the glass, so that it can stand still while he comes back. */
  private val finish = Runnable { safely { if (!shown && !whole) { land?.holds = true; picture(0, all = true, unseen = true) } } }
  /** Before anything is known of the day: the place he is at. */
  fun early(place: Int) = run { land?.early(place) }
  /** Ahead of time, while nothing moves: the way to the next place, or all of it; hurry: he is waiting for it, so also under his finger and on the way. */
  fun prepare(turn: Int, place: Int, all: Boolean, hurry: Boolean) = run { if (turn != this.turn) { this.turn = turn; next = place; this.all = all; said = 0; done = false }; this.hurry = hurry; awake = true; tick() }
  private var turn = 0; private var next = -1; private var all = false; private var hurry = false; private var said = 0; private var done = true
  private fun ahead(l: Land) {
    if (done || !l.drew) return; val (moves, flies) = synchronized(waiting) { waiting.moving to (waiting.flyTo >= 0) }; if (moves && !hurry) return
    val r = l.prepare(next, all, if (!hurry) 1_100_000 else if (flies) 2_500_000 else 6_000_000); if (r != said) { said = r; told.next(turn, r) }; done = r < 0 || r == (if (all) 2 else 1)
  }
  fun still(s: Land.Still?) = run { land?.still = s; awake = true; tick() }
  fun end() { on.post { over = true; clock.removeFrameCallback(beat); if (context == EGL14.EGL_NO_CONTEXT) { thread.quitSafely(); return@post }; drop(); frost?.close(); EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT); EGL14.eglDestroySurface(display, idle); EGL14.eglDestroyContext(display, context); thread.quitSafely() } }

  // ---------- on the land's thread ----------
  private fun begin() {
    display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY); val v = IntArray(2); check(EGL14.eglInitialize(display, v, 0, v, 1)) { "no EGL" }
    val c = arrayOfNulls<EGLConfig>(1); val ask = intArrayOf(EGL14.EGL_RENDERABLE_TYPE, EGLExt.EGL_OPENGL_ES3_BIT_KHR, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_WINDOW_BIT or EGL14.EGL_PBUFFER_BIT, EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8, EGL14.EGL_NONE)
    check(EGL14.eglChooseConfig(display, ask, 0, c, 0, 1, v, 0) && v[0] > 0) { "no way to draw" }; config = c[0]!!
    context = EGL14.eglCreateContext(display, config, EGL14.EGL_NO_CONTEXT, (if (Tries.yields && "EGL_IMG_context_priority" in EGL14.eglQueryString(display, EGL14.EGL_EXTENSIONS)) intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, PRIORITY, LOW, EGL14.EGL_NONE) else intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE)), 0); check(context != EGL14.EGL_NO_CONTEXT) { "no drawing: ${EGL14.eglGetError()}" }
    idle = EGL14.eglCreatePbufferSurface(display, config, intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0); current(idle)
    val g = GlesGl(); gl = g; land = Land(g, look, pictures, type, ProgramStore(kept, g.getString(Gl.RENDERER) + g.getString(Gl.VERSION), look.vs + look.fs, worker), worker).also { it.onRidge = told::ridge }; watch = Watch(g.getString(Gl.EXTENSIONS))
  }
  private fun current(s: EGLSurface) = EGL14.eglMakeCurrent(display, s, s, context)
  private fun drop() { if (window != EGL14.EGL_NO_SURFACE) { current(idle); EGL14.eglDestroySurface(display, window); window = EGL14.EGL_NO_SURFACE } }
  private fun tick() { if (!ticking && shown && awake && window != EGL14.EGL_NO_SURFACE) { ticking = true; clock.postFrameCallback(beat) } }
  private val beat = Choreographer.FrameCallback { t -> ticking = false; safely { beat(t) } }
  private fun beat(t: Long) {
    val l = land
    if (l != null && t - lastHand > (if (fresh) 14_000_000 else 60_000_000)) {   // nobody hands anything over: what it was told last, then its own life, sixty a second
      if (l.pairing) both(l) else if (!l.drew || t - last > (if (l.hid && !fresh) SLOW else 13_500_000)) { l.holds = l.paired && (input.glassOnly || input.echo == 0f); picture(0) }; ahead(l); if (l.drew && l.resting && !stale && !l.waits) { if (Tries.pair && input.echo == 0f && !l.paired) { if (!l.pairing) both(l) } else if (!l.brings && done) { if (!whole) { l.holds = true; picture(0, true) }; awake = false } }   // (the last one also under the glass, so that a movement can begin over it as it is)
    }
    tick()
  }
  /** Nothing moves and the number is on a page: the place is made ready for its way back. */
  private fun both(l: Land) { l.holds = true; l.pair = true; picture(0, true) }
  private fun picture(at: Long, all: Boolean = false, unseen: Boolean = false) {
    val l = land ?: return; if (window == EGL14.EGL_NO_SURFACE || !(shown || unseen)) return; val begun = System.nanoTime()
    synchronized(waiting) { if (!fresh && first) return; if (fresh) { input.copyFrom(waiting); fresh = false } }; if (all || !Tries.holes) { input.holeN = 0; input.hidden = false }; if (!Tries.half) input.glassOnly = false; if (Tries.frozen && !first && !stale) return
    if (!current(window)) { lost(); return }
    val time = watch?.takeIf { measure }?.begin() ?: false
    if (!l.frame(begun / 1e6, input)) { if (time) watch?.end(); return }   // its pictures or its programs aren't there yet: again in the next beat
    if (time) watch?.end()
    if (!l.hid) { if (at > begun) EGLExt.eglPresentationTimeANDROID(display, window, at); if (!EGL14.eglSwapBuffers(display, window)) { lost(); return }; bare = false }
    last = begun; lastAt = at; whole = !l.hid && input.holeN == 0; val f = frost; if (!all && f != null && Build.VERSION.SDK_INT >= 33) { if (l.again || (stale && !input.glassOnly)) { f.draw(l); stale = false } else stale = true }   // every second time, and best when the picture itself cost little
    if (first) { first = false; told.drawn(true) } else told.drawn(false)
    if (measure) told.picture(begun, System.nanoTime(), watch?.read() ?: 0L)
  }
  private fun lost() { Log.w("aven-land", "the surface is gone: ${EGL14.eglGetError()}"); drop() }

  /** The small picture for under the views' glass, drawn straight into memory the views can draw from. */
  @RequiresApi(33)
  private inner class Frost(val w: Int, val h: Int) {
    private val sheet = Sheet(w, h); private val hand = HandlerThread("aven-frost", Process.THREAD_PRIORITY_DISPLAY).apply { start() }; private val on = Handler(hand.looper); @Volatile private var closed = false
    private val reader = ImageReader.newInstance(sheet.width, sheet.height, PixelFormat.RGBA_8888, 5, HardwareBuffer.USAGE_GPU_SAMPLED_IMAGE or HardwareBuffer.USAGE_GPU_COLOR_OUTPUT)
    private val to = EGL14.eglCreateWindowSurface(display, config, reader.surface, intArrayOf(EGL14.EGL_NONE), 0); private val used = ArrayDeque<Image>(); private val space = ColorSpace.get(ColorSpace.Named.SRGB)
    init { current(to); EGL14.eglSwapInterval(display, 0); reader.setOnImageAvailableListener({ take(it) }, on) }
    fun draw(l: Land) { if (!l.frostReady() || !current(to)) return; l.frost(sheet, 0, soft, rim); EGL14.eglSwapBuffers(display, to); current(window) }
    /** On the frost's own thread, as is letting go of it all: so a picture is never taken from a reader that is just being closed. */
    private fun take(r: ImageReader) {
      if (closed) return; var i: Image? = null
      try {
        val it = r.acquireNextImage() ?: return; i = it
        try { it.fence.use { f -> if (f.isValid) f.await(Duration.ofMillis(100)) } } catch (e: Exception) { }   // the chip has finished it before anyone draws from it
        val b = it.hardwareBuffer?.use { h -> Bitmap.wrapHardwareBuffer(h, space) }; if (b == null) { it.close(); return }
        used.addLast(it); i = null; while (used.size > 3) used.removeFirst().close(); told.behind(Behind(b, sheet))   // the last three stay whole: the screen may still be drawing from them
      } catch (e: Exception) { Log.w("aven-land", "a glass picture was missed", e); i?.close() }   // the glass keeps the one it has
    }
    fun close() { closed = true; current(idle); EGL14.eglDestroySurface(display, to); reader.setOnImageAvailableListener(null, null); on.post { used.forEach { it.close() }; used.clear(); reader.close() }; hand.quitSafely() }
  }
  /** How soft the place behind the glass is, in points; the screen says it with every picture. */
  @Volatile var soft = 26f
  /** And in the bright rim of the glass. */
  @Volatile var rim = 5f

  /** The chip's own stopwatch, where it has one. */
  private class Watch(extensions: String) {
    private val can = "GL_EXT_disjoint_timer_query" in extensions; private val q = IntArray(6); private var i = 0; private var n = 0; private val r = IntArray(1)
    fun begin(): Boolean { if (!can) return false; if (q[0] == 0) android.opengl.GLES30.glGenQueries(q.size, q, 0); if (n >= q.size) return false; android.opengl.GLES30.glBeginQuery(ELAPSED, q[i]); return true }
    fun end() { android.opengl.GLES30.glEndQuery(ELAPSED); i = (i + 1) % q.size; n++ }
    fun read(): Long { var out = 0L; while (n > 0) { val k = q[(i - n + 2 * q.size) % q.size]; android.opengl.GLES30.glGetQueryObjectuiv(k, android.opengl.GLES30.GL_QUERY_RESULT_AVAILABLE, r, 0); if (r[0] == 0) break; android.opengl.GLES30.glGetQueryObjectuiv(k, android.opengl.GLES30.GL_QUERY_RESULT, r, 0); out = r[0].toLong() and 0xffffffffL; n-- }; return out }
    private companion object { const val ELAPSED = 0x88BF }
  }
  private companion object {
    const val PRIORITY = 0x3100; const val LOW = 0x3103   // (EGL_IMG_context_priority)
    /** At least this long between two pictures of the land, in ns: sixty a second; and while all of it lies under a page, so that only a breath of it is seen. */
    const val PACE = 10_500_000L; const val SLOW = 23_000_000L
  }
}
