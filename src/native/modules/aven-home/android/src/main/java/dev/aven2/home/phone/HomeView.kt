package dev.aven2.home.phone

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.RenderEffect
import android.graphics.RenderNode
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import android.os.Process
import android.os.SystemClock
import android.util.Log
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
import dev.aven2.home.stage.Heap
import dev.aven2.home.stage.HomeStage
import dev.aven2.home.stage.LightClock
import dev.aven2.home.stage.NoteTold
import dev.aven2.home.stage.Panes
import dev.aven2.home.stage.Widgets
import dev.aven2.home.ui.FacePiece
import dev.aven2.home.ui.HomeScreen
import dev.aven2.home.ui.Look
import dev.aven2.home.ui.Pen
import dev.aven2.home.ui.Piece
import dev.aven2.home.ui.Under
import java.io.File
import java.io.InputStream
import java.util.Calendar
import java.util.concurrent.Executors
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import org.json.JSONObject

/** Everything Home is made from, read once and kept: may be made ahead of time, away from the screen's thread. */
class HomeParts(context: Context, internal val picture: (String) -> InputStream) {
  private val assets = context.applicationContext.assets; private fun text(n: String) = assets.open(n).use { it.readBytes().decodeToString() }
  internal val look = Look(text("look/look.json")); internal val places = LandLook(text("land/land.vert"), text("land/land.frag"), text("land/places.json")); internal val shapes = text("look/shapes.json"); internal val glass = text("glass/glass.agsl"); internal val digits = text("look/digits.json")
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
  private val density = resources.displayMetrics.density; private val calm = Build.VERSION.SDK_INT >= 26 && !ValueAnimator.areAnimatorsEnabled(); internal val screen = HomeScreen(parts.kit, parts.places, parts.type, parts.digits, calm); private val board = PhoneBoard(); private val pen = Pen(parts.kit).also { it.board = board; it.density = density }
  @Volatile private var behind: Behind? = null
  internal val land = LandThread(parts.places, parts.pictures, parts.type, parts.kept, parts.worker, !glassInLand, object : LandThread.Told {
    override fun behind(b: Behind) { if (behind == null) post { clear() }; behind = b; glass?.let { g -> g.under.postInvalidateOnAnimation(); g.strip.postInvalidateOnAnimation(); g.bar.postInvalidateOnAnimation(); if (screen.panes.hand.n > 0) g.front.postInvalidateOnAnimation(); if (screen.panes.over.n > 0) { g.over.postInvalidateOnAnimation(); g.veil.postInvalidateOnAnimation() }; if (screen.panes.small.n > 0 || screen.panes.note.n > 0) { g.small.postInvalidateOnAnimation(); g.veilSmall.postInvalidateOnAnimation() } } }
    override fun drawn(first: Boolean) { if (first) { landed = System.nanoTime(); if (Log.isLoggable(TAG, Log.DEBUG)) Log.i(TAG, "first light ${(landed - made) / 1_000_000} ms after Home was made, ${SystemClock.uptimeMillis() - Process.getStartUptimeMillis()} ms after the app"); post { screen.stage.lit = true; opening?.leave(); opening = null; if (glassInLand) clear(); wake(); onLand() } } }
    override fun picture(begun: Long, done: Long, chip: Long) { watcher?.picture(begun, done, chip) }
    override fun ridge(place: Int, r: FloatArray) { post { screen.ridges[place] = r } }
    override fun next(turn: Int, how: Int) { post { if (turn == this@HomeView.turn) { screen.next(asked, how); prepare(); wake() } } }
    override fun failed(e: Throwable) { post { onFail(e) } }
  })
  /** For measuring. */
  internal var watcher: LandThread.Told? = null; internal var landed = 0L; private val made = System.nanoTime(); internal var watched: Watched? = if (Log.isLoggable(TAG, Log.DEBUG)) Watched { Log.i(TAG, it.toString()) } else null; set(w) { field = w; w?.painted = { land.painted } }
  val lit get() = landed > 0
  /** The place is lit for the first time. */
  var onLand: () -> Unit = {}
  /** What was tapped that somebody else has to do something about: "you", "go", "coach", "tab2". */
  var onTap: (String) -> Unit = {}
  /** He has changed his widgets: the list to keep, and to be told again as "list". */
  var onKeep: (String) -> Unit by screen::onKeep
  /** He has been told that the days before can be pulled up: once is enough. */
  var onTip: () -> Unit get() = screen.stage.onTip; set(f) { screen.stage.onTip = f }
  /** at: the moment its words are about; dark: they are dark, on a bright place; layer: what stands open over the land (HomeScreen.layer). */
  data class Standing(val at: Int, val dark: Boolean, val layer: String?, /** what found room after now's first sentence */ val then: String)
  /** He is off to another place (its two letters), after this workout or none: to be told again as "place" and "flown". */
  var onTrip: (String, String?) -> Unit by screen::onTrip
  private var turn = 0; private var asked = -1; private var whole = false; private var hurried = false
  private fun prepare() {
    val a = screen.ahead; val w = screen.sets; val h = screen.hurry; if (a == asked && w == whole && h == hurried) return
    if (a != asked || w != whole) { turn++; screen.next(a, 0) }; asked = a; whole = w; hurried = h; land.prepare(turn, a, w, h)   // (what an earlier question is answered with counts no longer)
  }
  /** What there is to hear and to choose on it, for the screen reader (ui/Read.kt): said when it has come to rest, and only when it is another. */
  var onRead: (String) -> Unit = {}
  private var read = ""
  /** One of those was chosen; by: a wheel goes so many lines further. */
  fun act(id: String, by: Int) { if (until > 0L) hold(0); screen.read.act(id, by, SystemClock.uptimeMillis().toDouble())?.let(onTap); wake() }
  /** What stands on it has changed for those around it. */
  var onStands: (Standing) -> Unit = {}
  /** This phone can't draw it. */
  var onFail: (Throwable) -> Unit = {}
  private var stands: Standing? = null
  private val surface = SurfaceView(context); private val glass = if (!glassInLand && Build.VERSION.SDK_INT >= 33) Glass(parts.glass) else null
  private val words = Layer(); private val faces = Layer(true); private val front = Over(true); private val top = Layer(); private val page = Over(false); private val last = Layer(cuts = false); private val small = Layer(cuts = false); private val hole = Path(); private var holed = false; private var built = -1; private var data = ""; private var topInset = 0; private var bottomInset = 0; private var ticking = false; private var shown = false; private var waits = false

  init {
    clipChildren = false; setWillNotDraw(true); screen.breath = { land.breath }; watched?.painted = { land.painted }; land.rim = parts.look.glass("blurRim"); screen.stage.clear = false; screen.stage.lit = false
    surface.holder.setFormat(PixelFormat.RGBX_8888); if (Build.VERSION.SDK_INT >= 34) surface.setSurfaceLifecycle(SurfaceView.SURFACE_LIFECYCLE_FOLLOWS_ATTACHMENT)   // (what was drawn last stays while he is in another app)
    surface.holder.addCallback(object : SurfaceHolder.Callback2 {
      override fun surfaceCreated(h: SurfaceHolder) {}
      override fun surfaceChanged(h: SurfaceHolder, f: Int, w: Int, hh: Int) { land.surface(h.surface, w, hh, w / density, density); wake() }
      override fun surfaceDestroyed(h: SurfaceHolder) = land.gone()
      override fun surfaceRedrawNeeded(h: SurfaceHolder) {}
      override fun surfaceRedrawNeededAsync(h: SurfaceHolder, drawn: Runnable) = land.fill(drawn)
    })
    screen.stage.through = !glassInLand; for (v in listOfNotNull(surface, glass?.under, words, faces, glass?.front, front, glass?.strip, glass?.bar, top, glass?.veil, glass?.over, page, last, glass?.veilSmall, glass?.small, small)) addView(v)
    for (q in screen.words.below) words.addView(PieceView(q)); for (q in screen.onBar) top.addView(PieceView(q)); last.addView(PieceView(screen.plus)); small.addView(PieceView(screen.note)); small.addView(PieceView(screen.small)); small.addView(PieceView(screen.small.digits)); screen.stage.feel = { if (it > 0) performHapticFeedback(if (it > 5) HapticFeedbackConstants.VIRTUAL_KEY else HapticFeedbackConstants.CLOCK_TICK) }
  }

  // ---------- what it shows ----------
  private var opening: Opening? = null
  /** The place he was at last (its two letters) and when he last looked (ms, 0: never): a still of it, in the light it had then, stands here until the land is lit. */
  fun open(at: String?, seen: Long) { if (landed != 0L || opening != null) return; screen.stage.seen = seen.toDouble(); val p = parts.places.places.let { p -> p.find { it.prefix == at } ?: p[0] }; land.early(p.index); opening = Opening(context, p, lightAt(seen), parts.worker, parts.picture).also { addView(it, 1) } }
  /** The moment whose light Home opens in (HomeStage.Round). */
  private fun lightAt(seen: Long): Double {
    val now = System.currentTimeMillis() + clockOff; if (calm) return now; val c = Calendar.getInstance().apply { timeInMillis = now.toLong(); add(Calendar.HOUR_OF_DAY, -4); set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }.timeInMillis.toDouble()
    return HomeStage.Round.of(c, (now - c) / LightClock.HOUR, seen.toDouble())?.let { c + it.from * LightClock.HOUR } ?: now
  }
  /** Something lies behind the glass now, so it comes in; and without that too, after a while, because the bar is under it. */
  private fun clear() { removeCallbacks(clears); screen.stage.clear = true; wake() }
  private val clears = Runnable { screen.stage.speak(); clear() }
  /** data: docs/native-app.md, "What Home is told". */
  fun set(json: String) { val from = System.nanoTime(); data = json; val was = screen.at; fit(); watched?.worked(System.nanoTime() - from); if (covered) { news = true; if (was != screen.at && since > 0L) anew() else if (landed != 0L) { screen.catchUp(SystemClock.uptimeMillis().toDouble(), System.currentTimeMillis().toDouble() + clockOff); once() } } }
  /** Longer stretches of time for the page that is open: docs/native-app.md; nothing: it has none. */
  fun far(page: String, json: String) { screen.far(page, if (json.isEmpty()) null else JSONObject(json)); wake() }
  var onOpen: (String) -> Unit by screen::onOpen
  /** What was just done, in one line with Undo: docs/native-app.md; nothing: that line goes. */
  fun note(json: String) { screen.note(if (json.isEmpty()) null else JSONObject(json).let { NoteTold(it.getString("id"), it.getString("title"), it.optString("sub"), it.optString("button"), it.optString("about"), it.optBoolean("done"), it.getDouble("ms")) }, SystemClock.uptimeMillis().toDouble()); wake() }
  fun insets(top: Int, bottom: Int) { if (top == topInset && bottom == bottomInset) return; topInset = top; bottomInset = bottom; frame = null; fit() }
  private var frame: Frame? = null
  private fun fit() {
    if (width == 0 || height == 0 || data.isEmpty()) return; val f = frame ?: Frame(width / density, height / density, density, max(0f, topInset / density - 23), bottomInset / density).also { frame = it }; screen.set(f, data)
    if (!screen.stage.clear && !waits) { waits = true; postDelayed(clears, BARE) }; if (built != screen.built) { built = screen.built; faces.removeAllViews(); for (q in screen.faces.values) faces.addView(PieceView(q)); for (q in screen.dots) faces.addView(PieceView(q)); faces.addView(PieceView(screen.addRow)) }
    prepare(); wake()
  }
  override fun onSizeChanged(w: Int, h: Int, ow: Int, oh: Int) { frame = null; fit() }
  override fun onMeasure(ws: Int, hs: Int) { setMeasuredDimension(MeasureSpec.getSize(ws), MeasureSpec.getSize(hs)); for (i in 0 until childCount) getChildAt(i).measure(MeasureSpec.makeMeasureSpec(measuredWidth, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(measuredHeight, MeasureSpec.EXACTLY)) }
  override fun onLayout(c: Boolean, l: Int, t: Int, r: Int, b: Int) { for (i in 0 until childCount) getChildAt(i).layout(0, 0, r - l, b - t) }

  // ---------- one picture after the other, for as long as something moves ----------
  private val clock = Choreographer.getInstance(); private val soon = Runnable { wake(false) }; private var must = true; private var moved = false; private var drawnAt = 0L; private var meant = 0L; private val timed = if (Build.VERSION.SDK_INT >= 33) Timed() else null
  @RequiresApi(33) private inner class Timed : Choreographer.VsyncCallback { override fun onVsync(d: Choreographer.FrameData) { meant = d.preferredFrameTimeline.expectedPresentationTimeNanos } }
  /** must: something is new; otherwise it only looks whether anything is. */
  private fun wake(must: Boolean = true) { if (must) this.must = true; removeCallbacks(soon); if (ticking || !shown) return; ticking = true; next() }
  private fun next() { if (Build.VERSION.SDK_INT >= 33) clock.postVsyncCallback(timed!!); clock.postFrameCallback(this) }
  override fun doFrame(t: Long) {
    if (!shown || width == 0 || data.isEmpty()) { ticking = false; watched?.still(); return }   // (before the day is told it knows no place either)
    val from = if (watched == null) 0L else System.nanoTime(); val now = t / 1e6; screen.tick(now, System.currentTimeMillis().toDouble() + clockOff); Standing(screen.stage.moment, screen.stage.wanted, screen.layer, screen.words.then).let { if (it != stands) { stands = it; onStands(it) } }
    if (screen.settled) { screen.read.goOn(now)?.let(onTap); screen.read.text().let { if (it != read) { read = it; onRead(it) } } }
    if (screen.changed) watched?.picture(t) else { watched?.still(); if (moved) land.goOn() }; moved = screen.changed
    if (must || screen.changed || t - drawnAt > STILL) { must = false; drawnAt = t; show(); land.soft = screen.panes.soft; land.hand(meant) { o -> screen.tell(o, density, now, glassInLand) } }; prepare(); watched?.worked(System.nanoTime() - from)   // a picture like the one before isn't drawn
    if (screen.resting) { ticking = false; postDelayed(soon, screen.beat(now)) } else next()   // at rest it only looks once a second whether the day has gone on
  }
  /** For tries: another time of day than the real one, in ms ahead of it. */
  internal var clockOff = 0.0
  private fun show() {
    val w = screen.widgets; if (glassInLand) { cut(); screen.small.solid = screen.panes.over.n > 0; screen.note.solid = true }; words.show(); top.show(); last.show(); small.show()
    for (i in 0 until faces.childCount) { val v = faces.getChildAt(i) as PieceView; val c = (v.q as? FacePiece)?.cell; if (c != null && (c === w.openedIn || c === w.lead || c === w.weigh.cell)) v.hide() else v.show() }
    faces.melt(); front.show(); page.show(); glass?.show()
  }
  /** Where the land draws the glass itself, what lies on top has to take the words under it away. */
  private fun cut() {
    val p = screen.panes; val h = if (p.over.n > 0) p.over else if (p.hand.n > 0) p.hand else if (p.small.n > 0) p.small else null; if (h == null && !holed) return; holed = h != null; hole.rewind()
    if (h != null) { val b = h.box; val r = h.form[0]; hole.addRoundRect(b[0] - b[2], b[1] - b[3], b[0] + b[2], b[1] + b[3], r, r, Path.Direction.CW) }; words.invalidate(); faces.invalidate(); top.invalidate()
  }
  override fun onAttachedToWindow() { super.onAttachedToWindow(); seen() }
  override fun onWindowVisibilityChanged(v: Int) { super.onWindowVisibilityChanged(v); val now = SystemClock.elapsedRealtime(); if (v != VISIBLE) { if (left == 0L) left = now } else { if (left > 0 && now - left > STAYS) screen.fresh(); left = 0 }; seen() }
  override fun onDetachedFromWindow() { super.onDetachedFromWindow(); shown = false; removeCallbacks(soon); land.shown(false) }
  private fun seen() { val s = isAttachedToWindow && windowVisibility == VISIBLE && !paused && SystemClock.uptimeMillis() >= until; if (s == shown) return; shown = s; land.shown(s); if (s) wake() else removeCallbacks(soon) }

  // ---------- when it has to stand still ----------
  private var paused = false; private var until = 0L; private var left = 0L; private val goOn = Runnable { seen() }; private val putAway = Runnable { if (covered && windowVisibility == VISIBLE) anew() }
  private var since = 0L
  /** It opens at now and at rest the next time he sees it. */
  private fun anew() { since = 0L; removeCallbacks(putAway); screen.fresh(); once() }
  /** Another screen of the app lies over it: nothing is drawn. Back within COVERED he finds it as he left it; after that, or when a workout began or ended meanwhile, it opens at now and at rest. covers: false when he is out of the app, and comes back to where he was. */
  fun pause(on: Boolean, covers: Boolean = true) {
    if (on == paused && (!on || covers == covered)) return; if (!on) { if (covered && since > 0L && SystemClock.elapsedRealtime() - since > COVERED) anew(); if (covered && news) screen.catchUp(SystemClock.uptimeMillis().toDouble(), System.currentTimeMillis().toDouble() + clockOff) else screen.stage.stays(true, SystemClock.uptimeMillis().toDouble()) }
    paused = on; covered = on && covers; news = false; since = if (covered) SystemClock.elapsedRealtime() else 0L; removeCallbacks(putAway); if (covered) postDelayed(putAway, COVERED); seen()
  }
  private var covered = false; /** The day was told while it lay covered. */ private var news = false
  /** One picture, then still for so many ms: something of the app moves over it and needs the whole phone. A finger on it ends that. */
  fun hold(ms: Int) { removeCallbacks(goOn); until = if (ms <= 0) 0L else SystemClock.uptimeMillis() + ms; if (ms > 0) { if (!paused) once(); postDelayed(goOn, ms.toLong()) }; seen() }
  /** One picture as it is now, while it stands still. */
  private fun once() {
    if (width == 0 || data.isEmpty() || !isAttachedToWindow || windowVisibility != VISIBLE) return; val now = SystemClock.uptimeMillis().toDouble(); screen.tick(now, System.currentTimeMillis().toDouble() + clockOff); show(); land.soft = screen.panes.soft
    land.shown(true); land.hand(0) { o -> screen.tell(o, density, now, glassInLand) }; land.shown(shown)
  }
  /** Never used again. */
  fun end() = land.end()

  // ---------- the finger ----------
  @SuppressLint("ClickableViewAccessibility")
  override fun onTouchEvent(e: MotionEvent): Boolean {
    val x = e.x / density; val y = e.y / density; val t = e.eventTime.toDouble()
    when (e.actionMasked) {
      MotionEvent.ACTION_DOWN -> { watched?.down(System.nanoTime()); if (until > 0L) hold(0); parent?.requestDisallowInterceptTouchEvent(true); screen.down(x, y, t) }
      MotionEvent.ACTION_MOVE -> { for (i in 0 until e.historySize) screen.move(e.getHistoricalX(i) / density, e.getHistoricalY(i) / density, e.getHistoricalEventTime(i).toDouble()); screen.move(x, y, t) }
      MotionEvent.ACTION_UP -> screen.lift(x, y, t)?.let(onTap)
      MotionEvent.ACTION_CANCEL -> screen.lift(x, y, t, false)
    }
    wake(); return true
  }
  fun back(): Boolean = screen.back().also { if (it) wake() }

  private companion object { const val TAG = "aven-home"; /** So long under another screen of the app, as long as an untouched Home waits before it goes back to now; and so long away from the whole app, and it opens anew, in ms. */ const val COVERED = 20_000L; const val STAYS = 120_000L; /** So long do the bar and the pill wait for the land. */ const val BARE = 1500L; /** While nothing moves, a new picture this often is enough for the light, in ns. */ const val STILL = 30_000_000_000L }

  // ---------- its views ----------
  /** melts: what lies on it dissolves where the bar, or the pill, begins. cuts: it can lie under something. */
  private inner class Layer(private val melts: Boolean = false, private val cuts: Boolean = true) : ViewGroup(context) {
    private val hem = PhoneBoard(); private var had = 0f; init { clipChildren = false; setWillNotDraw(true) }
    fun show() { for (i in 0 until childCount) (getChildAt(i) as PieceView).show() }
    fun melt() { if (screen.edge != had) { had = screen.edge; invalidate() } }
    override fun dispatchDraw(c: Canvas) {
      val t = drawingTime; val n = c.save(); if (holed && cuts) if (Build.VERSION.SDK_INT >= 26) c.clipOutPath(hole) else @Suppress("DEPRECATION") c.clipPath(hole, android.graphics.Region.Op.DIFFERENCE)
      if (!melts) super.dispatchDraw(c) else { hem.c = c; hem.melt(width.toFloat(), 0f, -1f, had * density, (had + HomeScreen.FADE) * density) { for (i in 0 until childCount) getChildAt(i).let { if (it.visibility == VISIBLE) drawChild(c, it, t) } } }; c.restoreToCount(n)
    }
    override fun onLayout(c: Boolean, l: Int, t: Int, r: Int, b: Int) { for (i in 0 until childCount) getChildAt(i).layout(0, 0, 1, 1) }
    override fun hasOverlappingRendering() = false
  }
  /** One piece: drawn when what it shows changes, otherwise only moved. */
  private inner class PieceView(val q: Piece) : View(context) {
    private var mark = -1; private var from = Float.NaN; private var to = Float.NaN; private val seen = Rect(); init { pivotX = 0f; pivotY = 0f; visibility = INVISIBLE; layout(0, 0, 1, 1) }
    fun hide() { if (visibility == VISIBLE) visibility = INVISIBLE }
    fun show() {
      if (q.o <= 0.004f) { hide(); return }; if (visibility != VISIBLE) visibility = VISIBLE
      translationX = q.x * density; translationY = q.y * density; alpha = min(1f, q.o); scaleX = q.size; scaleY = q.size; if (mark != q.mark) { mark = q.mark; invalidate() }
      if (q.from.compareTo(from) != 0 || q.to.compareTo(to) != 0) { from = q.from; to = q.to; clipBounds = if (from.isNaN()) null else seen.apply { set((from * density).roundToInt(), -4000, max(from, to).times(density).roundToInt(), 4000) } }   // one of a stack, on its way out at the side
    }
    override fun hasOverlappingRendering() = false
    override fun onDraw(c: Canvas) = paint(c, 1f)
    fun paint(c: Canvas, o: Float) { board.c = c; c.save(); c.scale(density, density); pen.all = o; q.draw(pen); c.restore() }
  }
  /** What lies over the other widgets, cut to the shape of its glass: the one in his hand (hand), or the page with its rows, the pop-up, the panel. */
  private inner class Over(private val hand: Boolean) : ViewGroup(context) {
    private val round = Path(); private val hem = PhoneBoard(); private val now = FloatArray(7); private val had = FloatArray(7); private var key: Any? = null; private var id: String? = null; private var flies = false; private var of = -1; private var num = false; private var inside = 0
    init { clipChildren = false; setWillNotDraw(true) }
    override fun onLayout(c: Boolean, l: Int, t: Int, r: Int, b: Int) {}
    private fun fill() {
      removeAllViews(); val s = screen; val k = id; if (hand) { if (flies) addView(PieceView(s.tray)); k?.let { s.faces[it] }?.let { addView(PieceView(it)) }; inside = childCount; return }
      if (key == Widgets.TRAY) addView(PieceView(s.tray)) else if (key == Widgets.WEIGH) { s.widgets.weigh.cell?.let { s.faces[it.id] }?.let { addView(PieceView(it)) }; addView(PieceView(s.weigh)) } else if (k != null) for (q in s.onPage) addView(PieceView(q)); inside = childCount; if (k != null) for (q in s.overPage) addView(PieceView(q))
    }
    fun show() {
      val w = screen.widgets; val what: Any? = if (hand) w.lead else w.onTop.takeIf { it == Widgets.PAGE || it == Widgets.TRAY || it == Widgets.WEIGH }; val who = if (what == null) null else if (hand) w.lead?.id else if (what == Widgets.PAGE) w.opened else null; val fl = hand && w.lead != null && w.lead === w.cells.flying
      if (what != key || who != id || fl != flies || (what != null && (of != screen.built || num != screen.number.on))) { key = what; id = who; flies = fl; of = screen.built; num = screen.number.on; fill(); invalidate() }; if (what == null) return
      for (i in 0 until childCount) (getChildAt(i) as PieceView).show(); val b = w.over; b.copyInto(now); now[4] = if (what == Widgets.PAGE) w.corner else 30f; now[5] = screen.pageTop; now[6] = if (hand) screen.edge else screen.pageEnd
      if (!now.contentEquals(had)) { now.copyInto(had); round.rewind(); round.addRoundRect(b[0] * density, b[1] * density, (b[0] + b[2]) * density, (b[1] + b[3]) * density, now[4] * density, now[4] * density, Path.Direction.CW); invalidate() }
    }
    override fun dispatchDraw(c: Canvas) {
      if (childCount == 0) return; val t = drawingTime; fun put(from: Int, to: Int, on: Canvas = c) { for (i in from until to) getChildAt(i).let { if (it.visibility == VISIBLE) drawChild(on, it, t) } }
      fun low(from: Int) { hem.c = c; hem.melt(width.toFloat(), 0f, -1f, screen.edge * density, (screen.edge + HomeScreen.FADE) * density) { put(from, inside) } }; if (hand && !flies) return low(0)
      val full = key == Widgets.PAGE && screen.widgets.page.v > 0.9999f && screen.widgets.whole.v > 0.9999f; val n = c.save(); if (!full) c.clipPath(round); if (hand) { put(0, 1); low(1) } else if (key != Widgets.PAGE) put(0, inside) else { hem.c = c; hem.melt(width.toFloat(), now[5] * density, (now[5] + 18) * density, now[6] * density, (now[6] + HomeScreen.FADE) * density) { put(0, inside) } }; c.restoreToCount(n)
      if (!hand && glass != null && key == Widgets.PAGE) glass.underPage(c, full) { into -> put(0, inside, into) }; put(inside, childCount)
    }
  }

  /** The glass as the phone's own drawing makes it (assets/glass/glass.agsl), over the small picture of the land that lies behind it. */
  @RequiresApi(33)
  private inner class Glass(code: String) {
    private val source = code.split("//# "); private fun made(n: String) = Pane(source.first { it.startsWith("$n:") }.substringAfter('\n'))
    private val shade = made("shade"); private val many = made("many"); private val one = made("one"); private val barOf = made("bar"); private val p get() = screen.panes; private val dark = Paint()
    val under = Sheet { c, b -> val f = screen.stage.frame; val s = density; val h = height.toFloat(); val l = p.list; val n = p.listN; if (p.darker > 0.002f) { dark.color = (p.darker * 255).roundToInt() shl 24; c.drawRect(0f, 0f, width.toFloat(), h, dark) }
      var y = min(screen.stage.listTop, f.pillY) * s; for (i in 0 until n) y = min(y, l.top(i)); shade.draw(c, b, 0f, y - 40 * s, width.toFloat(), h) { t -> p.shade(t, b.sheet) }
      if (l.n > n) pane(l, n) { x, t, r, e -> shade.draw(c, b, x - 40 * s, t - 40 * s, r + 40 * s, min(e + 46 * s, y - 40 * s)) { k -> p.shade(k, b.sheet) } }
      if (p.liquid) many.draw(c, b, 0f, y - 14 * s, width.toFloat(), h) { t -> p.many(t, b.sheet) }; for (i in l.n - 1 downTo (if (p.liquid) n else 0)) glass(c, b, l, i) }
    val front = Sheet { c, b -> stands(c, b, p.hand) }
    val bar = Sheet { c, b -> val f = screen.stage.frame; barOf.draw(c, b, 0f, (f.bar - 8) * density, width.toFloat(), (f.bar + 68) * density) { t -> p.bar(t, b.sheet) } }
    val over = Sheet { c, b -> stands(c, b, p.over) }
    val small = Sheet { c, b -> stands(c, b, p.note); if (p.smallDark > 0.002f) { dark.color = (p.smallDark * 255).roundToInt() shl 24; c.drawRect(0f, 0f, width.toFloat(), height.toFloat(), dark) }; stands(c, b, p.small) }
    /** What stands higher than the rest, with the shadow it throws round itself. */
    private fun stands(c: Canvas, b: Behind, q: Heap) {
      if (q.n == 0) return; val s = 90 * density; if (screen.widgets.page.v < 0.9999f || screen.widgets.whole.v < 0.9999f || q !== p.over) pane(q, 0) { l, t, r, e -> shade.draw(c, b, l - s, t - s, min(width.toFloat(), r + s), min(height.toFloat(), e + s)) { k -> p.shadeOf(q, k, b.sheet) } }; for (i in q.n - 1 downTo 0) glass(c, b, q, i)
    }
    private fun glass(c: Canvas, b: Behind, q: Heap, i: Int) { if (q.form[i * 4 + 1] > 0.004f) pane(q, i) { l, t, r, e -> one.draw(c, b, l, t, r, e) { k -> p.one(q, i, k, b.sheet) } } }
    private inline fun pane(q: Heap, i: Int, draw: (Float, Float, Float, Float) -> Unit) { val b = q.box; val k = i * 4; draw(floor(b[k] - b[k + 2]) - 2, floor(b[k + 1] - b[k + 3]) - 2, ceil(b[k] + b[k + 2]) + 2, ceil(b[k + 1] + b[k + 3]) + 2) }
    private var hadFront = false; private var hadOver = false; private var hadSmall = false; private var hadVeil = false; private var hadVeilSmall = false
    // ---------- what is soft: the page so far, once more in a quarter of its size ----------
    private val figure = PieceView(screen.figure).also { it.visibility = INVISIBLE }; private val from = Rect(); private val to = RectF(); private val seen = Paint(Paint.FILTER_BITMAP_FLAG); private val at = PhoneBoard(); private val round = Path()
    private fun soft(n: String) = Soft(n).also { it.density = density }
    private val strips = soft("home foot"); private val pages = soft("page"); private val pageTops = soft("page top"); private val behindPage = soft("behind"); private val behindSmall = soft("behind small")
    private val look = parts.look; private val rows get() = 40 * density
    /** The land with its number, and everything on it below the view `end`. */
    private fun soFar(c: Canvas, b: Behind, end: View?) {
      val k = b.sheet; from.set(k.rimX, 0, k.rimX + k.rimW, k.rimH); to.set(0f, 0f, width.toFloat(), height.toFloat()); c.drawBitmap(b.picture, from, to, seen); figure.show(); if (figure.visibility == VISIBLE) { c.save(); c.translate(figure.translationX, figure.translationY); c.scale(figure.scaleX, figure.scaleY); figure.paint(c, figure.alpha); c.restore() }
      for (i in 1 until childCount) { val v = getChildAt(i); if (v === end) break; if (v.visibility == VISIBLE && v !is Opening) drawChild(c, v, drawingTime) }
    }
    val strip: View = Sheet({ c, b -> val u = screen.underHome; val y = (screen.stage.frame.bar * density - rows).toInt(); if (u.n > 0) { strips.take(0, y, width, height, look.glass("under")) { soFar(it, b, me()) }; floats(c, u, strips) } })
    private fun me(): View = strip
    val veil: View = Sheet { c, b -> val q = p.veil; if (q > 0f) { behindPage.take(0, 0, width, height, p.veilWide(q)) { soFar(it, b, veil()) }; behindPage.draw(c, p.veilOf(q)) } }
    private fun veil(): View = veil
    val veilSmall: View = Sheet { c, b -> val q = p.veilSmall; if (q > 0f) { behindSmall.take(0, 0, width, height, p.veilWide(q)) { soFar(it, b, veilSmall()) }; behindSmall.draw(c, p.veilOf(q)) } }
    private fun veilSmall(): View = veilSmall
    /** Under the buttons of the page that is open. full: it covers everything else. */
    fun underPage(c: Canvas, full: Boolean, rows: (Canvas) -> Unit) {
      val u = screen.underPage; val b = behind ?: return; if (u.n == 0) return; val foot = screen.stage.frame.bar * density - this.rows; var high = false; var low = false; for (i in 0 until u.n) if (u.box[i * 6 + 1] * density > foot) low = true else high = true
      fun all(on: Canvas) { if (full) drawChild(on, over, drawingTime) else soFar(on, b, page); rows(on) }
      val wide = look.glass("under"); if (low) pages.take(0, foot.toInt(), width, height, wide, ::all); if (high) pageTops.take(0, 0, width, ((screen.stage.frame.top + 84) * density + this.rows).toInt(), wide, ::all)
      floats(c, u, pages, pageTops, foot)
    }
    private fun floats(c: Canvas, u: Under, low: Soft, high: Soft = low, foot: Float = 0f) {
      at.c = c; for (i in 0 until u.n) { val k = i * 6; val b = u.box; val s = density; val o = b[k + 5]; c.save(); c.scale(s, s); at.shade(b[k], b[k + 1], b[k + 2], b[k + 3], b[k + 4], look.glass("shadowDown"), look.glass("shadowWide"), (look.glass("shadow") * o * 255).toInt() shl 24); c.restore()
        c.save(); round.rewind(); round.addRoundRect(b[k] * s, b[k + 1] * s, (b[k] + b[k + 2]) * s, (b[k + 1] + b[k + 3]) * s, b[k + 4] * s, b[k + 4] * s, Path.Direction.CW); c.clipPath(round); (if (b[k + 1] * s > foot) low else high).draw(c, o); c.restore() }
    }
    fun show() { under.invalidate(); strip.invalidate(); bar.invalidate(); p.veil.let { if (it > 0f || hadVeil) veil.invalidate(); hadVeil = it > 0f }; p.veilSmall.let { if (it > 0f || hadVeilSmall) veilSmall.invalidate(); hadVeilSmall = it > 0f }; if (screen.underPage.n > 0) page.invalidate(); if (p.hand.n > 0 || hadFront) front.invalidate(); hadFront = p.hand.n > 0; if (p.over.n > 0 || hadOver) over.invalidate(); hadOver = p.over.n > 0; (p.small.n > 0 || p.note.n > 0).let { if (it || hadSmall) small.invalidate(); hadSmall = it } }

    /** One of its programs. */
    inner class Pane(code: String) {
      private val s = RuntimeShader(source[0] + code); private val paint = Paint(); private val told = Panes.Told { n, v -> s.setFloatUniform(n, v) }
      fun draw(c: Canvas, b: Behind, l: Float, t: Float, r: Float, e: Float, tell: (Panes.Told) -> Unit) {
        if (r <= l || e <= t) return; tell(told); s.setInputShader("behind", BitmapShader(b.picture, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply { filterMode = BitmapShader.FILTER_MODE_LINEAR }); paint.shader = s; c.drawRect(max(0f, l), max(0f, t), r, e, paint)
      }
    }
  }
  /** A part of the screen taken once more, small and soft. It has to be taken again for every picture: the phone doesn't notice when only what is in it has moved. */
  @RequiresApi(33)
  private class Soft(name: String) {
    private val node = RenderNode(name); private var x = 0; private var y = 0; private var had = -1f; private val part = Paint(); var density = 1f
    /** wide: how soft, in points. */
    fun take(l: Int, t: Int, r: Int, b: Int, wide: Float, draw: (Canvas) -> Unit) {
      x = l; y = max(0, t); node.setPosition(0, 0, ceil((r - l) / SMALL).toInt(), ceil((b - y) / SMALL).toInt()); val q = (((wide * density / SMALL) - 0.5f) / 0.57735f).coerceAtLeast(0.1f); if (kotlin.math.abs(q - had) > 0.02f) { had = q; node.setRenderEffect(RenderEffect.createBlurEffect(q, q, Shader.TileMode.CLAMP)) }
      val c = node.beginRecording(); try { c.scale(1 / SMALL, 1 / SMALL); c.translate(-x.toFloat(), -y.toFloat()); draw(c) } finally { node.endRecording() }
    }
    fun draw(c: Canvas, o: Float) { if (o <= 0f || !node.hasDisplayList()) return; c.save(); c.translate(x.toFloat(), y.toFloat()); c.scale(SMALL, SMALL); if (o < 0.996f) { part.alpha = (o * 255).roundToInt(); c.saveLayer(0f, 0f, node.width.toFloat(), node.height.toFloat(), part) }; c.drawRenderNode(node); if (o < 0.996f) c.restore(); c.restore() }
    private companion object { const val SMALL = 4f }
  }
  /** A layer of glass; empty until the land has said for the first time what lies behind it. */
  private inner class Sheet(private val paint: (Canvas, Behind) -> Unit) : View(context) {
    override fun onDraw(c: Canvas) { behind?.let { paint(c, it) } }
    override fun hasOverlappingRendering() = false
  }
}
