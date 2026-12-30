package dev.aven2.watch

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.HapticFeedbackConstants
import android.view.InputDevice
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.wear.ambient.AmbientLifecycleObserver
import org.json.JSONObject
import kotlin.math.abs

/** The one screen. It only shows and passes on; everything that must not be lost is Live's. */
class MainActivity : ComponentActivity() {
    private lateinit var view: WorkoutView
    private val asked = registerForActivityResult(ActivityResultContracts.RequestPermission()) { Live.changed(applicationContext) }
    private val ambient = object : AmbientLifecycleObserver.AmbientLifecycleCallback {
        override fun onEnterAmbient(ambientDetails: AmbientLifecycleObserver.AmbientDetails) = view.quiet(true)
        override fun onUpdateAmbient() = view.invalidate()
        override fun onExitAmbient() = view.quiet(false)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        view = WorkoutView(this)
        setContentView(view)
        lifecycle.addObserver(AmbientLifecycleObserver(this, ambient))
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) asked.launch(Manifest.permission.POST_NOTIFICATIONS)
    }
    override fun onStart() { super.onStart(); view.start() }
    override fun onResume() { super.onResume(); Link.look(applicationContext); view.requestFocus() }
    override fun onStop() { super.onStop(); view.stop() }
}

@SuppressLint("ViewConstructor")
class WorkoutView(private val app: Context) : View(app) {
    val scene = Scene(app)
    private var last = 0L
    private var ends = 0.0
    private val slop = ViewConfiguration.get(app).scaledTouchSlop
    /** Not the view's own: that one waits until it is on a screen. */
    private val hand = Handler(Looper.getMainLooper())
    private val changed: () -> Unit = { hand.post { refresh() } }
    private val send = Runnable { adjust() }
    private val unpick = Runnable { scene.pick(null); wake() }

    init { isFocusable = true; isFocusableInTouchMode = true; isHapticFeedbackEnabled = true }

    fun start() { Live.watch(changed); refresh(jump = true) }
    fun stop() { Live.unwatch(changed); hand.removeCallbacks(send); adjust() }

    /** The workout changed, or its rest ran out: show it as it is. */
    fun refresh(jump: Boolean = false) {
        val state = Live.state(app)
        val face = Face.of(state, Live.now(app))
        ends = if (face.kind == Face.Kind.REST) face.ends else 0.0
        scene.note = when {
            Live.waiting(app) -> face.say("waiting")
            face.kind == Face.Kind.SET && !Bar.on(app) -> face.say("noNotes")
            else -> null
        }
        scene.show(face, jump)
        contentDescription = listOfNotNull(face.cur?.name, face.cur?.sub, face.cur?.line).joinToString(", ")
        wake()
    }
    fun quiet(on: Boolean) { scene.quiet(on, jump = on); if (!on) refresh(jump = true); wake() }
    private fun wake() { last = 0; postInvalidateOnAnimation() }

    override fun onDraw(canvas: Canvas) {
        val at = SystemClock.uptimeMillis()
        val dt = if (last == 0L) 1 / 60f else ((at - last) / 1000f).coerceIn(.001f, .05f)
        last = at
        val now = Live.now(app)
        // the end of a rest is seen in the same frame it is felt
        if (ends > 0 && now >= ends) { ends = 0.0; hand.post { Live.changed(app) } }
        if (!scene.isQuiet) Bell.look(app, now)
        if (scene.pressed == Scene.Hit.FULL && holding) { scene.hold = ((at - downAt) / HOLD_MS).coerceAtMost(1f); if (scene.hold >= 1f) finish() }
        val moving = scene.step(dt, now)
        scene.draw(canvas, minOf(width, height))
        if (moving && !scene.isQuiet) postInvalidateOnAnimation() else last = 0
    }

    // ── his finger ──
    private var downAt = 0L
    private var downX = 0f
    private var downY = 0f
    private var turned = 0f
    private var hit: Scene.Hit? = null
    private var holding = false

    @SuppressLint("ClickableViewAccessibility")
    override fun onTouchEvent(e: MotionEvent): Boolean {
        val k = 480f / minOf(width, height)
        when (e.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                downAt = SystemClock.uptimeMillis(); downX = e.x; downY = e.y; turned = 0f
                hit = scene.hit(e.x * k, e.y * k)
                holding = hit == Scene.Hit.FULL && scene.face.kind == Face.Kind.ALL
                scene.down(hit)
            }
            MotionEvent.ACTION_MOVE -> {
                val dy = (downY - e.y) * k - turned
                if (hit == Scene.Hit.FIRST || hit == Scene.Hit.SECOND) {
                    // up is more, as if the number stood on a wheel
                    if (abs((downY - e.y)) > slop && !scene.picking) choose(hit!!)
                    if (scene.picking && abs(dy) >= STEP_PX) { val n = (dy / STEP_PX).toInt(); turned += n * STEP_PX; turn(n) }
                } else if (hypot(e.x - downX, e.y - downY) > slop * 2.5f) { hit = null; holding = false; scene.hold = 0f; scene.down(null); scene.up() }
            }
            MotionEvent.ACTION_UP -> { val h = hit; letGo(); if (h != null && turned == 0f) tap(h) }
            MotionEvent.ACTION_CANCEL -> letGo()
        }
        wake()
        return true
    }
    private fun hypot(a: Float, b: Float) = kotlin.math.hypot(a, b)
    private fun letGo() { hit = null; holding = false; scene.hold = 0f; scene.up(); hand.postDelayed({ if (hit == null) scene.down(null).also { scene.up() } }, 180) }

    private fun tap(h: Scene.Hit) {
        when (h) {
            Scene.Hit.FULL -> when (scene.face.kind) {
                Face.Kind.PAUSED -> Live.act(app, "workout.resume")
                Face.Kind.ALL -> Unit // held, not tapped
                else -> done()
            }
            Scene.Hit.LEFT -> { if (Live.act(app, "rest.add", JSONObject().put("sec", 15))) Bell.tick(app) }
            Scene.Hit.RIGHT -> { if (Live.act(app, "rest.skip")) Bell.tick(app) }
            Scene.Hit.TOP -> if (scene.fixShows) { if (Live.act(app, "undo.last")) Bell.tick(app) } else if (scene.face.canFix) scene.fix()
            Scene.Hit.FIRST, Scene.Hit.SECOND -> choose(h)
            Scene.Hit.FLOOR -> { scene.pick(null) }
        }
    }

    private fun choose(h: Scene.Hit) {
        val parts = scene.face.cur?.parts ?: return
        val key = (if (h == Scene.Hit.SECOND) parts.getOrNull(1) else parts.firstOrNull())?.key ?: return
        if (scene.picking && scene.picked == key && turned == 0f && hit == null) scene.pick(null) else scene.pick(key)
        hand.removeCallbacks(unpick); hand.postDelayed(unpick, 5_000)
    }
    private fun turn(n: Int) {
        if (!scene.turn(n)) return
        performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
        hand.removeCallbacks(send); hand.postDelayed(send, 900)
        hand.removeCallbacks(unpick); hand.postDelayed(unpick, 5_000)
        wake()
    }
    /** The edge of the watch turns the number he picked; with none picked, the reps: that is what differs most. */
    override fun onGenericMotionEvent(e: MotionEvent): Boolean {
        if (e.action != MotionEvent.ACTION_SCROLL || !e.isFromSource(InputDevice.SOURCE_ROTARY_ENCODER)) return super.onGenericMotionEvent(e)
        if (scene.face.kind != Face.Kind.SET && scene.face.kind != Face.Kind.GO) return true
        edge -= e.getAxisValue(MotionEvent.AXIS_SCROLL)
        val n = edge.toInt()
        if (n != 0) { edge -= n; if (!scene.picking) scene.pick(scene.face.cur?.parts?.lastOrNull()?.key); turn(n) }
        return true
    }
    private var edge = 0f

    /** The numbers he changed, as the workout keeps them. */
    private fun numbers(): JSONObject = JSONObject().also { o -> for ((k, v) in scene.changed) o.put(k, Face.kept(k, v, scene.face.unit)) }
    private fun adjust() {
        val set = scene.face.cur ?: return
        if (scene.changed.isEmpty()) return
        val o = numbers()
        if (Live.act(app, "set.adjust", o.put("setId", set.id))) scene.changed.clear()
    }
    private fun done() {
        val set = scene.face.cur ?: return
        hand.removeCallbacks(send)
        adjust()
        if (Live.act(app, "set.done", JSONObject().put("setId", set.id))) Bell.tick(app)
    }
    private fun finish() {
        holding = false; hit = null; scene.hold = 0f; scene.up()
        // the talking after the last set wasn't training
        hand.post { if (Live.act(app, "workout.finish", JSONObject().put("end", "lastSet"))) Bell.tick(app) }
    }

    companion object {
        private const val HOLD_MS = 900f
        private const val STEP_PX = 30f
    }
}
