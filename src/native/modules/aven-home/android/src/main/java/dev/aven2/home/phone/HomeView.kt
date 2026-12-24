package dev.aven2.home.phone

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import android.view.Choreographer
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.view.ViewGroup
import androidx.annotation.RequiresApi
import dev.aven2.home.land.LandInput
import dev.aven2.home.land.LandLook
import dev.aven2.home.land.PicSource
import dev.aven2.home.stage.Frame
import dev.aven2.home.stage.Panes
import dev.aven2.home.ui.HomeScreen
import dev.aven2.home.ui.Look
import dev.aven2.home.ui.Pen
import dev.aven2.home.ui.Piece
import java.io.File
import java.io.InputStream
import java.util.concurrent.Executors
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** Everything Home is made from, read once and kept: may be made ahead of time, away from the screen's thread. */
class HomeParts(context: Context, picture: (String) -> InputStream) {
  private val assets = context.applicationContext.assets; private fun text(n: String) = assets.open(n).use { it.readBytes().decodeToString() }
  internal val look = Look(text("look/look.json")); internal val places = LandLook(text("land/land.vert"), text("land/land.frag"), text("land/places.json")); internal val shapes = text("look/shapes.json"); internal val glass = text("glass/glass.agsl")
  internal val kit = PhoneKit(look, shapes, assets); internal val type = PhoneType(assets); internal val pictures: PicSource = PhonePictures(picture); internal val kept = File(context.applicationContext.codeCacheDir, "aven-home"); internal val worker = Executors.newFixedThreadPool(4)
}

/**
 * Home on the phone. Under it, on a surface and a thread of its own, the land with the big number in it. Over it the glass, then every
 * word as a view of its own that is only moved, never drawn again, unless what it says changes.
 *
 * The finger, the springs and where everything is belong to HomeScreen, which knows nothing of Android; this only shows it.
 * glassInLand: the land draws the glass itself in its last pass (phones before Android 13 can do it no other way).
 */
@SuppressLint("ViewConstructor")
class HomeView(context: Context, private val parts: HomeParts, private val glassInLand: Boolean = Build.VERSION.SDK_INT < 33) : ViewGroup(context), Choreographer.FrameCallback {
  private val density = resources.displayMetrics.density; internal val screen = HomeScreen(parts.kit, parts.places, parts.type); private val board = PhoneBoard(); private val pen = Pen(parts.kit).also { it.board = board; it.density = density }
  @Volatile private var behind: Behind? = null
  internal val land = LandThread(parts.places, parts.pictures, parts.type, parts.kept, parts.worker, !glassInLand, object : LandThread.Told {
    override fun behind(b: Behind) { behind = b; glass?.let { g -> g.under.postInvalidateOnAnimation(); g.bar.postInvalidateOnAnimation(); if (screen.widgets.opened != null) g.over.postInvalidateOnAnimation() } }
    override fun drawn(first: Boolean) { if (first) { landed = System.nanoTime(); post { onLand() } } }
    override fun picture(begun: Long, done: Long, chip: Long) { watcher?.picture(begun, done, chip) }
  })
  /** For measuring. */
  internal var watcher: LandThread.Told? = null; internal var landed = 0L; internal var onLand: () -> Unit = {}
  /** What was tapped that somebody else has to do something about: "you", "go". */
  var onTap: (String) -> Unit = {}
  private val surface = SurfaceView(context); private val glass = if (!glassInLand && Build.VERSION.SDK_INT >= 33) Glass(parts.glass) else null
  private val words = Layer(); private val faces = Layer(true); private val top = Layer(); private val page = Over(); private var built = -1; private var data = ""; private var topInset = 0; private var bottomInset = 0; private var ticking = false; private var shown = false

  init {
    clipChildren = false; setWillNotDraw(true)
    surface.holder.setFormat(PixelFormat.RGBX_8888); surface.holder.addCallback(object : SurfaceHolder.Callback {
      override fun surfaceCreated(h: SurfaceHolder) {}
      override fun surfaceChanged(h: SurfaceHolder, f: Int, w: Int, hh: Int) { land.surface(h.surface, w, hh, w / density, density); wake() }
      override fun surfaceDestroyed(h: SurfaceHolder) = land.gone()
    })
    for (v in listOfNotNull(surface, glass?.under, words, faces, glass?.bar, top, glass?.over, page)) addView(v)
    for (q in screen.words.below) words.addView(PieceView(q)); top.addView(PieceView(screen.words.top)); screen.stage.feel = { if (it > 0) performHapticFeedback(if (it > 5) HapticFeedbackConstants.VIRTUAL_KEY else HapticFeedbackConstants.CLOCK_TICK) }
  }

  // ---------- what it shows ----------
  /** data: docs/native-app.md, "What Home is told". */
  fun set(json: String) { data = json; fit() }
  fun insets(top: Int, bottom: Int) { if (top == topInset && bottom == bottomInset) return; topInset = top; bottomInset = bottom; frame = null; fit() }
  private var frame: Frame? = null
  private fun fit() {
    if (width == 0 || height == 0 || data.isEmpty()) return; val f = frame ?: Frame(width / density, height / density, density, max(0f, topInset / density - 23), bottomInset / density).also { frame = it }; screen.set(f, data)
    if (built != screen.built) { built = screen.built; faces.removeAllViews(); for (q in screen.faces) faces.addView(PieceView(q)) }
    wake()
  }
  override fun onSizeChanged(w: Int, h: Int, ow: Int, oh: Int) { frame = null; fit() }
  override fun onMeasure(ws: Int, hs: Int) { setMeasuredDimension(MeasureSpec.getSize(ws), MeasureSpec.getSize(hs)); for (i in 0 until childCount) getChildAt(i).measure(MeasureSpec.makeMeasureSpec(measuredWidth, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(measuredHeight, MeasureSpec.EXACTLY)) }
  override fun onLayout(c: Boolean, l: Int, t: Int, r: Int, b: Int) { for (i in 0 until childCount) getChildAt(i).layout(0, 0, r - l, b - t) }

  // ---------- one picture after the other, for as long as something moves ----------
  private val clock = Choreographer.getInstance(); private val once = Runnable { wake() }; private var meant = 0L; private val timed = if (Build.VERSION.SDK_INT >= 33) Timed() else null
  @RequiresApi(33) private inner class Timed : Choreographer.VsyncCallback { override fun onVsync(d: Choreographer.FrameData) { meant = d.preferredFrameTimeline.expectedPresentationTimeNanos } }
  private fun wake() { removeCallbacks(once); if (ticking || !shown) return; ticking = true; next() }
  private fun next() { if (Build.VERSION.SDK_INT >= 33) clock.postVsyncCallback(timed!!); clock.postFrameCallback(this) }
  override fun doFrame(t: Long) {
    if (!shown || width == 0) { ticking = false; return }
    val now = t / 1e6; screen.tick(now, System.currentTimeMillis().toDouble() + clockOff); show(); land.soft = screen.panes.soft; land.hand(meant) { o -> screen.tell(o, density, now, glassInLand) }
    if (screen.resting) { ticking = false; postDelayed(once, 1000) } else next()   // at rest it only looks once a second whether the day has gone on
  }
  /** For tries: another time of day than the real one, in ms ahead of it. */
  internal var clockOff = 0.0
  private fun show() {
    for (i in 0 until words.childCount) (words.getChildAt(i) as PieceView).show(); for (i in 0 until top.childCount) (top.getChildAt(i) as PieceView).show(); val open = screen.widgets.opened
    for (i in 0 until faces.childCount) { val v = faces.getChildAt(i) as PieceView; if ((screen.faces[i].cell === open)) v.hide() else v.show() }
    faces.show(); page.show(); glass?.show()
  }
  override fun onAttachedToWindow() { super.onAttachedToWindow(); seen() }
  override fun onWindowVisibilityChanged(v: Int) { super.onWindowVisibilityChanged(v); seen() }
  override fun onDetachedFromWindow() { super.onDetachedFromWindow(); shown = false; removeCallbacks(once); land.shown(false) }
  private fun seen() { val s = isAttachedToWindow && windowVisibility == VISIBLE; if (s == shown) return; shown = s; land.shown(s); if (s) wake() else removeCallbacks(once) }
  /** Never used again. */
  fun end() = land.end()

  // ---------- the finger ----------
  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(e: MotionEvent): Boolean {
    val x = e.x / density; val y = e.y / density; val t = e.eventTime.toDouble()
    when (e.actionMasked) {
      MotionEvent.ACTION_DOWN -> { parent?.requestDisallowInterceptTouchEvent(true); screen.down(x, y, t) }
      MotionEvent.ACTION_MOVE -> { for (i in 0 until e.historySize) screen.move(e.getHistoricalX(i) / density, e.getHistoricalY(i) / density, e.getHistoricalEventTime(i).toDouble()); screen.move(x, y, t) }
      MotionEvent.ACTION_UP -> screen.lift(x, y, t)?.let(onTap)
      MotionEvent.ACTION_CANCEL -> screen.lift(x, y, t, false)
    }
    wake(); return true
  }
  fun back(): Boolean = screen.back().also { if (it) wake() }

  // ---------- its views ----------
  /** melts: what lies on it dissolves where the bar, or the pill, begins. */
  private inner class Layer(private val melts: Boolean = false) : ViewGroup(context) {
    private val hem = PhoneBoard(); private var had = 0f; init { clipChildren = false; setWillNotDraw(true) }
    fun show() { if (screen.edge != had) { had = screen.edge; invalidate() } }
    override fun dispatchDraw(c: Canvas) { if (!melts) { super.dispatchDraw(c); return }; val t = drawingTime; hem.c = c; hem.melt(width.toFloat(), 0f, -1f, had * density, (had + HomeScreen.FADE) * density) { for (i in 0 until childCount) getChildAt(i).let { if (it.visibility == VISIBLE) drawChild(c, it, t) } } }
    override fun onLayout(c: Boolean, l: Int, t: Int, r: Int, b: Int) { for (i in 0 until childCount) getChildAt(i).layout(0, 0, 1, 1) }
    override fun hasOverlappingRendering() = false
  }
  /** One piece: drawn when what it shows changes, otherwise only moved. */
  private inner class PieceView(val q: Piece) : View(context) {
    private var mark = -1; init { pivotX = 0f; pivotY = 0f; visibility = INVISIBLE; layout(0, 0, 1, 1) }
    fun hide() { if (visibility == VISIBLE) visibility = INVISIBLE }
    fun show() {
      if (q.o <= 0.004f) { hide(); return }; if (visibility != VISIBLE) visibility = VISIBLE
      translationX = q.x * density; translationY = q.y * density; alpha = min(1f, q.o); scaleX = q.size; scaleY = q.size; if (mark != q.mark) { mark = q.mark; invalidate() }
    }
    override fun hasOverlappingRendering() = false
    override fun onDraw(c: Canvas) { board.c = c; c.save(); c.scale(density, density); pen.all = 1f; q.draw(pen); c.restore() }
  }
  /** The widget that grows into its page, with the page's rows under it, cut to the shape of its glass. */
  private inner class Over : ViewGroup(context) {
    private val round = Path(); private val hem = PhoneBoard(); private var had = floatArrayOf(0f); private var cell: Any? = null
    init { clipChildren = false; setWillNotDraw(true) }
    override fun onLayout(c: Boolean, l: Int, t: Int, r: Int, b: Int) {}
    fun show() {
      val o = screen.widgets.opened; if (o !== cell) { cell = o; removeAllViews(); if (o != null) { screen.pages.find { it.cell === o }?.let { addView(PieceView(it)) }; screen.faces.find { it.cell === o }?.let { addView(PieceView(it)) }; addView(PieceView(screen.close)); addView(PieceView(screen.span)) } }
      if (o == null) return; for (i in 0 until childCount) (getChildAt(i) as PieceView).show(); val b = o.box; val r = screen.widgets.corner; val now = floatArrayOf(b[0], b[1], b[2], b[3], r, screen.pageTop)
      if (!now.contentEquals(had)) { had = now; round.rewind(); round.addRoundRect(b[0] * density, b[1] * density, (b[0] + b[2]) * density, (b[1] + b[3]) * density, r * density, r * density, Path.Direction.CW); invalidate() }
    }
    override fun dispatchDraw(c: Canvas) {
      if (childCount == 0) return; val t = drawingTime; fun put(from: Int, to: Int) { for (i in from until to) getChildAt(i).let { if (it.visibility == VISIBLE) drawChild(c, it, t) } }
      val top = screen.pageTop; val end = screen.pageEnd; val n = c.save(); if (screen.widgets.page.v <= 0.9999f) c.clipPath(round)
      hem.c = c; hem.melt(width.toFloat(), top * density, (top + 18) * density, end * density, (end + HomeScreen.FADE) * density) { put(0, childCount - 2) }; c.restoreToCount(n); put(childCount - 2, childCount)
    }
  }

  /** The glass as the phone's own drawing makes it (assets/glass/glass.agsl), over the small picture of the land that lies behind it. */
  @RequiresApi(33)
  private inner class Glass(code: String) {
    private val source = code.split("//# "); private fun made(n: String) = Pane(source.first { it.startsWith("$n:") }.substringAfter('\n'))
    private val shade = made("shade"); private val many = made("many"); private val one = made("one"); private val barOf = made("bar"); private val overShade = made("shade"); private val p get() = screen.panes
    val under = Sheet { c, b -> val f = screen.stage.frame; val s = density; val h = height.toFloat()
      var y = min(screen.stage.listTop, f.pillY) * s; for (i in 0 until p.widgetsN) y = min(y, p.box[i * 4 + 1] - p.box[i * 4 + 3]); shade.draw(c, b, 0f, y - 40 * s, width.toFloat(), h) { t -> p.shade(t, b.sheet) }
      if (p.n > p.widgetsN) { val i = p.n - 1; pane(p.box, i) { l, t, r, e -> shade.draw(c, b, l - 40 * s, t - 40 * s, r + 40 * s, min(e + 46 * s, y - 40 * s)) { k -> p.shade(k, b.sheet) } } }
      if (p.liquid) many.draw(c, b, 0f, y - 14 * s, width.toFloat(), h) { t -> p.many(t, b.sheet) }
      for (i in (if (p.liquid) p.widgetsN else 0) until p.n) pane(p.box, i) { l, t, r, e -> one.draw(c, b, l, t, r, e) { k -> p.one(i, k, b.sheet) } } }
    val bar = Sheet { c, b -> val f = screen.stage.frame; barOf.draw(c, b, 0f, (f.bar - 8) * density, width.toFloat(), (f.bar + 68) * density) { t -> p.bar(t, b.sheet) } }
    val over = Sheet { c, b -> if (p.over) { if (screen.widgets.page.v < 0.9999f) overShade.draw(c, b, 0f, 0f, width.toFloat(), height.toFloat()) { t -> p.overShade(t, b.sheet) }; pane(p.overBox, 0) { l, t, r, e -> one.draw(c, b, l, t, r, e) { k -> p.over(k, b.sheet) } } } }
    private inline fun pane(b: FloatArray, i: Int, draw: (Float, Float, Float, Float) -> Unit) { val k = i * 4; draw(floor(b[k] - b[k + 2]) - 2, floor(b[k + 1] - b[k + 3]) - 2, ceil(b[k] + b[k + 2]) + 2, ceil(b[k + 1] + b[k + 3]) + 2) }
    private var was = false
    fun show() { under.invalidate(); bar.invalidate(); if (p.over || was) over.invalidate(); was = p.over }

    /** One of its programs. */
    inner class Pane(code: String) {
      private val s = RuntimeShader(source[0] + code); private val paint = Paint(); private val told = Panes.Told { n, v -> s.setFloatUniform(n, v) }
      fun draw(c: Canvas, b: Behind, l: Float, t: Float, r: Float, e: Float, tell: (Panes.Told) -> Unit) {
        if (r <= l || e <= t) return; tell(told); s.setInputShader("behind", BitmapShader(b.picture, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { filterMode = BitmapShader.FILTER_MODE_LINEAR }); paint.shader = s; c.drawRect(max(0f, l), max(0f, t), r, e, paint)
      }
    }
  }
  /** A layer of glass; empty until the land has said for the first time what lies behind it. */
  private inner class Sheet(private val paint: (Canvas, Behind) -> Unit) : View(context) {
    override fun onDraw(c: Canvas) { behind?.let { paint(c, it) } }
    override fun hasOverlappingRendering() = false
  }
}
