package dev.aven2.watch

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import androidx.core.content.res.ResourcesCompat
import androidx.core.graphics.PathParser
import dev.aven2.watch.Face.Kind
import java.util.Date
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/**
 * The gym floor on the watch: his pick of 30 Dec, moving as in `watch-moving.mp4` (docs/watch.md, "The look"). Dark floor = rest.
 * Done comes apart into two buttons, the ring runs down, the sun comes in over the last ten seconds and fills the floor at Go.
 * Drawn on a 480 circle and scaled to the watch. Knows nothing of Android's screens, so the same code draws the test pictures.
 */
class Scene(c: Context) {
    // ── what is shown, and how it gets there ──
    var face = Face.of(null, 0.0); private set
    /** The set whose numbers stand big; it lets go of the last one only once they are small. */
    private var big: Item? = null
    private var first = true
    /** Rest left, and how far over, in seconds: set for every frame. */
    var left = 0f; private set
    var over = 0f; private set
    var note: String? = null
    var clockAt: () -> Date = { Date() }

    private val all = ArrayList<Spring>()
    private fun spring(at: Float, r: Float, d: Float = 1f) = Spring(at, r, d).also { all += it }
    /** 0: the set and its button; 1: the rest, its clock and two buttons. */
    private val open = spring(0f, .52f)
    private val split = spring(0f, .44f)
    /** The edge of the sunlight on its way in, and on its way out. */
    private val head = spring(OUT, 1f)
    private val tail = spring(OUT, 1f)
    private val aSet = spring(1f, .3f)
    private val aGo = spring(0f, .3f)
    private val aFix = spring(0f, .34f)
    private val sweep = spring(0f, .7f)
    private val quiet = spring(0f, .36f)
    private val beat = spring(0f, .3f)
    private val press = spring(0f, .16f)
    private val aText = spring(0f, .4f)
    private val pickA = spring(0f, .3f)
    private class Wheel(val turn: Spring) { var now = ""; var was = ""; var up = 1 }
    private val digits = List(4) { Wheel(spring(1f, .34f)) }
    private var clockText = ""
    private val numbers = HashMap<String, Wheel>()

    var pressed: Hit? = null; private set
    /** 0 to 1 while he holds Finish. */
    var hold = 0f
    /** Which number he is changing, and to what. */
    var picked: String? = null; private set
    val changed = HashMap<String, Double>()
    private var fixUntil = 0f
    private var restFor = 0f
    /** How long this kind of screen has been here: the button changes its meaning under his finger. */
    private var since = 1f
    private var sunFirst = 0f

    enum class Hit { FULL, LEFT, RIGHT, TOP, FIRST, SECOND, FLOOR }

    /** The workout as it is now. The way there depends on what he had before him. */
    fun show(f: Face, jump: Boolean = false) {
        val was = face
        face = f
        if (first || jump) { first = false; big = f.cur; settle(f); return }
        if (f.cur?.id != was.cur?.id || f.kind != was.kind) { pick(null); changed.clear() }
        if (f.kind == was.kind) {
            if (f.kind != Kind.REST) big = f.cur
            else if (f.done?.id != was.done?.id) rest(f)
            else if (f.ends > was.ends + 1_000 && left > 10) head.go(OUT, .6f)
            return
        }
        since = 0f; sunFirst = 0f
        when (f.kind) {
            Kind.REST -> if (was.kind == Kind.GO && was.done?.id == f.done?.id) { big = f.cur; open.go(1f, .52f); split.go(1f, .44f); head.go(OUT, .8f); sweep.set(1f); text(0f, 0f) } else rest(f)
            // the sun first, then what stands in it
            Kind.GO -> { big = f.cur; head.go(IN, 1.7f); if (was.kind == Kind.REST) { clock(0); sunFirst = .2f } else goOpen() }
            else -> {
                big = f.cur
                head.go(OUT, .5f); if (tail.v > OUT) { tail.set(OUT); head.set(OUT) }
                open.go(0f, .46f); split.go(0f, .4f)
                text(if (f.kind == Kind.SET) 1f else 0f, if (f.kind == Kind.PAUSED || f.kind == Kind.ALL) 1f else 0f)
            }
        }
        aFix.go(if (f.kind == Kind.REST && f.canFix && fixUntil > 0) 1f else 0f, .4f)
        aText.go(if (f.kind == Kind.NONE || f.kind == Kind.SAVED) 1f else 0f, .4f)
    }
    private fun goOpen() { open.go(0f, .56f); split.go(0f, .44f); text(0f, 1f) }
    private fun text(set: Float, go: Float) { aSet.go(set, if (set > 0) .34f else .2f); aGo.go(go, if (go > 0) .34f else .2f) }

    /** A set is counted: Done comes apart, the numbers shrink into the line that says what is next, the ring fills. */
    private fun rest(f: Face) {
        if (head.v > .5f) { tail.set(OUT); tail.go(IN, .95f) } else head.go(OUT, .5f)
        open.go(1f, .52f); split.go(1f, .44f); sweep.set(0f); sweep.go(1f, .8f); text(0f, 0f); clockText = ""
        restFor = 0f; fixUntil = FIX_SEC; aFix.go(if (f.canFix) 1f else 0f, .4f)
    }

    /** Straight to where it belongs, without a way there: opened, or awake again. */
    private fun settle(f: Face) {
        val rest = f.kind == Kind.REST
        open.set(if (rest) 1f else 0f); split.set(open.v); head.set(if (f.kind == Kind.GO) IN else OUT); tail.set(OUT); sweep.set(1f)
        aSet.set(if (f.kind == Kind.SET) 1f else 0f); aGo.set(if (f.kind in listOf(Kind.GO, Kind.PAUSED, Kind.ALL)) 1f else 0f)
        aText.set(if (f.kind == Kind.NONE || f.kind == Kind.SAVED) 1f else 0f); aFix.set(0f); clockText = ""; fixUntil = 0f; since = SETTLED_SEC; sunFirst = 0f
    }

    fun down(h: Hit?) { pressed = h; press.go(1f, .1f) }
    fun up() { press.go(0f, .26f) }
    fun fix() { fixUntil = restFor + 6; aFix.go(1f, .3f) }
    val fixShows get() = aFix.to > .5f
    fun pick(key: String?) { if (key != null) picked = key; else if (pickA.to == 0f) return; pickA.go(if (key == null) 0f else 1f, .3f) }
    val picking get() = pickA.to > .5f
    /** One step more or less on the number he picked; false at its end. */
    fun turn(steps: Int): Boolean {
        val part = big?.parts?.firstOrNull { it.key == picked } ?: return false
        val was = changed[part.key] ?: part.value
        val now = (was + steps * Face.stepOf(part.key, face.unit)).coerceIn(if (part.key == "kg") 0.0 else 1.0, if (part.key == "kg") 1000.0 else 500.0)
        if (now == was) return false
        changed[part.key] = now
        numbers.getOrPut(part.key) { Wheel(spring(1f, .26f)) }.apply { this.was = Face.text(was, face.lang); this.now = Face.text(now, face.lang); up = if (steps > 0) 1 else -1; turn.set(0f); turn.go(1f) }
        return true
    }
    fun quiet(on: Boolean, jump: Boolean = false) { if (jump) quiet.set(if (on) 1f else 0f) else quiet.go(if (on) 1f else 0f, .36f) }
    val isQuiet get() = quiet.to > .5f

    /** One frame on. `now`: the phone's clock. False when nothing moves any more. */
    fun step(dt: Float, now: Double): Boolean {
        left = max(0.0, (face.ends - now) / 1000).toFloat()
        over = max(0.0, (now - face.ends) / 1000).toFloat()
        if (face.kind == Kind.REST) {
            restFor += dt
            if (restFor > fixUntil && aFix.to > 0) aFix.go(0f, .4f)
            clock(ceil(left - .001f).toInt())
            // the sun starts to come in: he sees from the corner of his eye that it is nearly time
            if (left <= 10 && tail.to == OUT) head.go(mix(.31f, .12f, left / 10), 1.2f)
        }
        if (sunFirst > 0) { sunFirst -= dt; if (sunFirst <= 0) goOpen() }
        since += dt
        var moving = since < SETTLED_SEC
        for (s in all) if (s.step(dt)) moving = true
        if (tail.to > 1 && tail.v > 1.3f) { tail.set(OUT); head.set(OUT) }
        return moving || face.kind == Kind.REST || (face.kind == Kind.GO && over < OVER_SEC) || pressed != null && hold > 0
    }

    private fun clock(sec: Int) {
        val t = "${sec / 60}${(sec % 60).toString().padStart(2, '0')}".takeLast(4)
        if (t == clockText) return
        val jump = clockText.length != t.length
        for ((i, ch) in t.withIndex()) digits[i].let { d ->
            if (d.now == "$ch" && !jump) return@let
            d.was = if (jump) "" else d.now; d.now = "$ch"
            if (jump) d.turn.set(1f) else { d.turn.set(0f); d.turn.go(1f) }
        }
        clockText = t
        if (!jump && sec in 1..10) { beat.set(1f); beat.go(0f, .5f) }
    }

    fun hit(x: Float, y: Float): Hit? = when {
        face.kind == Kind.NONE || face.kind == Kind.SAVED -> null
        face.kind == Kind.REST && open.v > .6f -> if (y > 345) (if (x < 240) Hit.LEFT else Hit.RIGHT) else if (y < 112) Hit.TOP else null
        face.kind == Kind.REST -> null // still on its way: a second tap on the same place is not a second answer
        y > 352 -> if (since < SETTLED_SEC) null else Hit.FULL
        (face.kind == Kind.SET || face.kind == Kind.GO) && y in 140f..345f -> if ((big?.parts?.size ?: 0) > 1 && x > middle) Hit.SECOND else Hit.FIRST
        else -> Hit.FLOOR
    }
    /** Between the two numbers. */
    private var middle = 240f

    // ── drawing ──
    private val dark = pic(c, R.drawable.floor_dark)
    private val lit = pic(c, R.drawable.floor_lit)
    private val darkSoft = pic(c, R.drawable.floor_dark_soft)
    private val litSoft = pic(c, R.drawable.floor_lit_soft)
    private val f500 = ResourcesCompat.getFont(c, R.font.geist_500)!!
    private val f600 = ResourcesCompat.getFont(c, R.font.geist_600)!!
    private val f700 = ResourcesCompat.getFont(c, R.font.geist_700)!!
    private val tall = ResourcesCompat.getFont(c, R.font.tall)!!
    private val cuts: Map<String, Path> = c.resources.openRawResource(R.raw.cuts).bufferedReader().readLines().filter { ' ' in it }
        .associate { it.substringBefore(' ') to PathParser.createPathFromPathData(it.substringAfter(' ')) }
    private fun pic(c: Context, id: Int): Bitmap = BitmapFactory.decodeResource(c.resources, id, BitmapFactory.Options().apply { inScaled = false })

    private val word = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG)
    private val numeral = Paint(Paint.ANTI_ALIAS_FLAG or Paint.SUBPIXEL_TEXT_FLAG).apply { typeface = tall; strokeJoin = Paint.Join.ROUND }
    private val image = Paint(Paint.FILTER_BITMAP_FLAG or Paint.ANTI_ALIAS_FLAG)
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND }
    private val layer = Paint()
    private val sun = Paint().apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN) }
    private val whole = RectF(0f, 0f, W, W)
    private val ringBox = RectF(8f, 8f, W - 8, W - 8)
    private fun vignette(from: Float, dark: Float) = Paint().apply {
        shader = RadialGradient(240f, 240f, 240f, intArrayOf(0, 0, Color.argb((dark * 255).toInt(), 0, 0, 0)), floatArrayOf(0f, from, 1f), Shader.TileMode.CLAMP) }
    private val vigDark = vignette(.62f, .8f)
    private val vigLit = vignette(.8f, .22f)
    private val bar = Paint().apply { shader = LinearGradient(-26f, 0f, 26f, 0f, intArrayOf(0x003C1E0E, 0xFF3C1E0E.toInt(), 0x003C1E0E), null, Shader.TileMode.CLAMP) }

    private fun paint(size: Float, face: Typeface, color: Int, a: Float, align: Paint.Align, shadow: Boolean) = word.apply {
        textSize = size; typeface = face; this.color = color; alpha = (unit(a) * 255).toInt(); textAlign = align; letterSpacing = -.012f; style = Paint.Style.FILL
        if (shadow) setShadowLayer(4f, 0f, 1f, 0x80060810.toInt()) else clearShadowLayer()
    }
    /** One line, made smaller and then cut if the round screen has no room for it there; `tail` always stays. */
    private fun say(x: Canvas, t: String, cx: Float, y: Float, size: Float, face: Typeface, color: Int, a: Float, shadow: Boolean = false, align: Paint.Align = Paint.Align.CENTER, room: Float = 0f, tail: String = "") {
        if (a < .004f || t.isEmpty()) return
        val p = paint(size, face, color, a, align, shadow)
        var s = t + tail
        if (room > 0) {
            val w = p.measureText(s)
            if (w > room) p.textSize = max(size * .78f, size * room / w)
            var name = t
            while (name.length > 1 && p.measureText(s) > room) { name = name.dropLast(1).trimEnd(); s = "$name…$tail" }
        }
        x.drawText(s, cx, y, p)
    }
    private fun widthOf(t: String, cap: Float) = numeral.run { textSize = cap / CAP; measureText(t) }
    /** Drawn once and then moved as pictures: text drawn anew at every size jumps by whole pixels, and costs a frame. */
    private class Sprite(val pic: Bitmap, val w: Float)
    private val sprites = HashMap<Int, Sprite>()
    private fun sprite(ch: Char, color: Int) = sprites.getOrPut(ch.code * 2 + if (color == INK) 1 else 0) {
        numeral.textSize = TALLEST / CAP; numeral.textAlign = Paint.Align.CENTER; numeral.color = color; numeral.alpha = 255
        numeral.style = Paint.Style.FILL_AND_STROKE; numeral.strokeWidth = TALLEST * .022f
        val w = numeral.measureText("$ch")
        if (color != INK) numeral.setShadowLayer(4f, 0f, 1f, 0x80060810.toInt()) else numeral.clearShadowLayer()
        val pic = Bitmap.createBitmap(ceil(w + 2 * PAD).toInt(), ceil(TALLEST * 1.16f + 2 * PAD).toInt(), Bitmap.Config.ARGB_8888)
        Canvas(pic).drawText("$ch", PAD + w / 2, PAD + TALLEST, numeral)
        numeral.clearShadowLayer(); pic.setHasMipMap(true); Sprite(pic, w)
    }
    init { for (ch in "0123456789:.,") { sprite(ch, PAINT); sprite(ch, INK) } }
    private val spot = RectF()
    private fun digit(x: Canvas, t: String, cx: Float, y: Float, cap: Float, color: Int, a: Float) {
        if (a < .004f) return
        val k = cap / TALLEST
        var l = cx - widthOf(t, cap) / 2
        image.alpha = (unit(a) * 255).toInt()
        for (ch in t) { val s = sprite(ch, color)
            spot.set(l - PAD * k, y - cap - PAD * k, l + (s.pic.width - PAD) * k, y - cap + (s.pic.height - PAD) * k)
            x.drawBitmap(s.pic, null, spot, image); l += s.w * k }
        image.alpha = 255
    }

    /** The big numbers with their small units, as wide as they need and never wider than the circle. */
    private fun pair(x: Canvas, item: Item, capAsked: Float, bottom: Float, color: Int, small: Int, a: Float, shadow: Boolean, chosen: Float) {
        if (a < .004f || item.parts.isEmpty()) return
        fun value(p: Item.Part) = changed[p.key]?.takeIf { item === big }?.let { Face.text(it, face.lang) } ?: p.text
        fun width(cap: Float): Float { word.typeface = f500; word.letterSpacing = 0f; word.textSize = 30 * cap / 150
            return item.parts.sumOf { (widthOf(value(it), cap) + word.measureText(it.unit) + 9 * cap / 150).toDouble() }.toFloat() + 30 * cap / 150 * (item.parts.size - 1) }
        val cap = capAsked * min(1f, 408f / width(149f))
        val y = bottom - (capAsked - cap) / 2
        val u = cap / 150
        var l = 240 - width(cap) / 2
        for ((i, part) in item.parts.withIndex()) {
            val t = value(part)
            val w = widthOf(t, cap)
            val mine = a * if (chosen > 0 && part.key != picked) mix(1f, .32f, chosen) else 1f
            val roll = numbers[part.key]?.takeIf { it.turn.v < .996f && item === big && it.now == t }
            if (roll != null) {
                digit(x, roll.was, l + w / 2, y - 30 * u * roll.turn.v * roll.up, cap, color, mine * (1 - soft(0f, .55f, roll.turn.v)))
                digit(x, t, l + w / 2, y + 30 * u * (1 - roll.turn.v) * roll.up, cap, color, mine * soft(.15f, .8f, roll.turn.v))
            } else digit(x, t, l + w / 2, y, cap, color, mine)
            word.typeface = f500; word.textSize = 30 * u; word.letterSpacing = 0f
            val uw = word.measureText(part.unit)
            say(x, part.unit, l + w + 9 * u, y - cap + 24 * u, 30 * u, f500, small, mine, shadow, Paint.Align.LEFT)
            if (chosen > .01f && part.key == picked) arrows(x, l + w / 2, y, cap, color, chosen * a)
            l += w + 9 * u + uw + 15 * u
            if (i == 0 && capAsked > 100) middle = l
            l += 15 * u
        }
    }
    /** Up and down: this one follows his finger and the edge of the watch. */
    private fun arrows(x: Canvas, cx: Float, y: Float, cap: Float, color: Int, a: Float) {
        line.color = color; line.alpha = (unit(a) * 255).toInt(); line.strokeWidth = 5f; line.strokeJoin = Paint.Join.ROUND
        for ((at, d) in listOf(y - cap - 22 to -1, y + 22 to 1)) x.drawPath(Path().apply { moveTo(cx - 13, at - 5 * d); lineTo(cx, at + 5 * d); lineTo(cx + 13, at - 5 * d) }, line)
    }

    /** The arrow that takes something back. */
    private val backArrow = Path().apply { addArc(-9f, -7f, 9f, 11f, -120f, 250f); moveTo(-10.5f, -11f); lineTo(-5f, -5.6f); lineTo(-11.5f, -1.5f) }
    private fun back(x: Canvas, cx: Float, cy: Float, color: Int, a: Float) {
        line.color = color; line.alpha = (unit(a) * 255).toInt(); line.strokeWidth = 2.8f; line.strokeJoin = Paint.Join.ROUND
        val n = x.save(); x.translate(cx, cy); x.drawPath(backArrow, line); x.restoreToCount(n)
    }

    private fun ring(x: Canvas, from: Float, to: Float, color: Int, a: Float) {
        if (to - from < .3f) return
        line.color = color; line.alpha = (Color.alpha(color) * unit(a)).toInt(); line.strokeWidth = 7f
        x.drawArc(ringBox, from - 90, to - from, false, line)
    }

    /** Glass: the floor behind it, softened, with a lit edge. */
    private fun glass(x: Canvas, p: Path, ink: Boolean, a: Float) {
        if (a < .004f) return
        val n = x.save(); x.clipPath(p)
        image.alpha = (unit(a) * 255).toInt(); x.drawBitmap(if (ink) litSoft else darkSoft, null, whole, image); image.alpha = 255
        fill.color = if (ink) 0x9E14100E.toInt() else 0x1AFFFFFF; fill.alpha = (fill.alpha * unit(a)).toInt(); x.drawRect(whole, fill)
        x.restoreToCount(n)
        line.color = Color.WHITE; line.alpha = (.34f * unit(a) * 255).toInt(); line.strokeWidth = 1.6f; x.drawPath(p, line)
    }

    private inline fun pushed(x: Canvas, mine: Boolean, cx: Float, cy: Float, draw: () -> Unit) {
        val k = if (mine) 1 - .045f * press.v else 1f
        val n = x.save(); x.scale(k, k, cx, cy); draw(); x.restoreToCount(n)
    }

    /** Everything but the floor, once in white for the dark and once in dark blue for the sun. */
    private fun content(x: Canvas, ink: Boolean) {
        val c = if (ink) INK else Color.WHITE
        val p = if (ink) INK else PAINT
        val o = unit(open.v)
        val sh = !ink
        val f = face
        val resting = f.kind == Kind.REST
        // on top: what this is
        val head = if (resting && f.done != null) f.done else big
        if (aSet.v > .004f && head != null) { val n = x.save(); x.translate(0f, -10 * (1 - aSet.v)); say(x, head.name, 240f, 82f, 35f, f600, c, aSet.v, sh, room = 300f); say(x, head.sub, 240f, 117f, 29f, f500, c, aSet.v * .9f, sh); x.restoreToCount(n) }
        if (aGo.v > .004f) {
            val n = x.save(); x.translate(0f, 10 * (1 - aGo.v))
            say(x, f.say(when (f.kind) { Kind.PAUSED -> "paused"; Kind.ALL -> "all"; else -> "go" }), 240f, 92f, if (f.kind == Kind.GO || resting) 54f else 42f, f700, c, aGo.v, sh)
            if (f.kind != Kind.ALL) big?.let { say(x, it.name, 240f, 130f, 29f, f500, c, aGo.v, sh, room = 370f, tail = ", ${it.sub.lowercase()}") }
            x.restoreToCount(n)
        }
        // the numbers grow out of the line that said what comes next, and go back into it
        if (f.kind == Kind.ALL) pair(x, Item("all", "", "", 0, false, listOf(Item.Part("n", 0.0, "${f.count}", f.say("sets"))), ""), 149f, 301f, p, c, 1f, sh, 0f)
        else if (f.kind != Kind.NONE && f.kind != Kind.SAVED) {
            val item = if (resting && open.v < .3f && f.done != null) f.done else big
            if (item != null) pair(x, item, mix(149f, 23f, o), mix(301f, 333f, o), p, c, 1 - soft(.3f, .68f, o), sh, pickA.v)
            f.cur?.let { n ->
                val other = f.done != null && f.done.name != n.name
                say(x, if (other) n.name else f.say("next"), 240f, 333f, mix(44f, if (other) 31f else 34f, o), f600, c, soft(.55f, .95f, o), sh, room = 400f, tail = if (other) ", ${n.line}" else " ${n.line}")
            }
        }
        val calm = 1 - soft(0f, .3f, o)
        // what to beat stands under the numbers until he could be lifting; then how long the rest has been over
        val toBeat = big?.last?.let { "${f.say("last")} $it" }
        val late = if (f.kind != Kind.GO) 0f else if (toBeat != null && note == null) soft(BEAT_SEC, BEAT_SEC + .5f, over) else soft(3f, 3.5f, over)
        if (f.kind == Kind.GO && over < OVER_SEC) say(x, "${floor(over / 60).toInt()}:${floor(over % 60).toInt().toString().padStart(2, '0')} ${f.say("over")}", 240f, 344f, 29f, f500, c, unit(aGo.v) * calm * (1 - pickA.v) * late, sh)
        val under = if (f.kind == Kind.SET) note ?: toBeat else if (f.kind == Kind.GO) toBeat.takeIf { note == null } else null
        under?.let { say(x, it, 240f, 343f, 29f, f500, c, .9f * unit(max(aSet.v, aGo.v)) * calm * (1 - pickA.v) * (1 - late), sh, room = 370f) }
        // the clock
        val ca = soft(.42f, .9f, o)
        if (ca > .004f && clockText.isNotEmpty()) {
            val n = clockText.length
            val cap = (if (n > 3) 138f else 170f) * mix(.8f, 1f, o) * (1 + .035f * max(0f, beat.v))
            val y = 281 + 16 * (1 - o) + (cap - 170) / 2
            val w0 = widthOf("0", cap); val wc = widthOf(":", cap)
            var l = 240 - (w0 * n + wc) / 2
            for (i in 0 until n) {
                if (i == n - 2) { digit(x, ":", l + wc / 2, y, cap, p, ca); l += wc }
                val d = digits[i]; val k = unit(d.turn.v)
                if (k < .996f && d.was.isNotEmpty()) digit(x, d.was, l + w0 / 2, y - 26 * k, cap, p, ca * (1 - soft(0f, .55f, k)))
                digit(x, d.now, l + w0 / 2, y + 26 * (1 - k), cap, p, ca * soft(.15f, .8f, k))
                l += w0
            }
        }
        // the ring round the edge
        if (o > .01f) {
            ring(x, A0, A1, if (ink) 0x3314244A else 0x2BFFFFFF, o)
            val k = if (f.totalSec > 0) min(left / f.totalSec.toFloat(), 1f) * unit(sweep.v) else 0f
            ring(x, A0, A0 + (A1 - A0) * if (f.kind == Kind.GO) 0f else k, c, o)
        }
        // on top in the rest: put the last set right; after a while the time of day
        val ta = soft(.4f, .95f, o); val fx = unit(aFix.v)
        if (ta > .01f) {
            // on the way out it makes room for what comes there, and never shows up behind the button that leaves
            val room = if (resting) 1 - fx else if (fx > .01f) 0f else 1 - soft(0f, .35f, max(aGo.v, aSet.v))
            say(x, Face.clock(clockAt()), 240f, 70f, 30f, f500, c, ta * room * .95f, sh)
            // as quiet as the time it gives way to; the whole top of the screen is its button
            if (fx > .01f) f.done?.let { d -> pushed(x, pressed == Hit.TOP, 240f, 60f) {
                val t = if (d.warm) f.say("fix") else "${f.say("fix")} ${d.number}"
                val w = paint(30f, f500, c, 1f, Paint.Align.LEFT, false).measureText(t)
                back(x, 240 - w / 2 - 8, 60f, c, ta * fx * .95f)
                say(x, t, 240 - w / 2 + 14, 70f, 30f, f500, c, ta * fx * .95f, sh, Paint.Align.LEFT)
            } }
        }
        // one button comes apart into two, and closes again
        if (f.kind == Kind.NONE || f.kind == Kind.SAVED) {
            val lines = if (f.kind == Kind.NONE) "none" to "none2" else "saved" to if (note != null) "saved3" else "saved2"
            say(x, f.say(lines.first), 240f, 232f, 40f, f600, c, aText.v, sh, room = 430f); say(x, f.say(lines.second), 240f, 276f, 30f, f500, c, aText.v * .9f, sh, room = 430f)
            return
        }
        val h = unit(split.v)
        val face = if (ink) INK else Color.WHITE
        val label = if (ink) Color.WHITE else INK
        val ci = Math.round(h * 16)
        val main = f.say(when (f.kind) { Kind.PAUSED -> "resume"; Kind.ALL -> "finish"; else -> "done" })
        if (ci == 0) pushed(x, pressed == Hit.FULL, 240f, 415f) {
            val path = cuts["full"]!!
            if (f.kind == Kind.ALL) {
                // held, not tapped: it fills from the left, and lets go again
                glass(x, path, ink, 1f)
                say(x, main, 240f, 424f, 32f, f600, Color.WHITE, 1f, room = 270f)
                if (hold > 0) { val n = x.save(); x.clipRect(80f, 360f, 80 + 320 * hold, 480f); fill.color = face; x.drawPath(path, fill); say(x, main, 240f, 424f, 32f, f600, label, 1f, room = 270f); x.restoreToCount(n) }
            } else { fill.color = face; x.drawPath(path, fill); say(x, main, 240f, 428f, 40f, f600, label, 1f) }
        } else {
            val g = soft(.1f, .8f, h)
            pushed(x, pressed == Hit.LEFT, 150f, 410f) {
                glass(x, cuts["left$ci"]!!, ink, g)
                fill.color = face; fill.alpha = ((1 - g) * 255).toInt(); x.drawPath(cuts["left$ci"]!!, fill)
                say(x, f.say("more"), 152f, 417f, 34f, f600, Color.WHITE, soft(.5f, 1f, h))
            }
            pushed(x, pressed == Hit.RIGHT, 330f, 410f) {
                fill.color = face; x.drawPath(cuts["right$ci"]!!, fill)
                say(x, f.say("start"), 328f, 417f, 36f, f600, label, soft(.5f, 1f, h))
            }
            say(x, f.say("done"), 240f, 428f, 40f, f600, label, 1 - soft(0f, .35f, h))
        }
    }

    /** Sunlight comes in along the boards; the numbers turn dark exactly where it falls. */
    private fun light(x: Canvas) {
        val colors = IntArray(LIGHTS + 1); val at = FloatArray(LIGHTS + 1)
        for (i in 0..LIGHTS) {
            val p = i / LIGHTS.toFloat()
            val a = min(1 - soft(head.v - EDGE, head.v + EDGE, p), soft(tail.v - EDGE, tail.v + EDGE, p))
            at[i] = p; colors[i] = Color.argb((a * 255).toInt(), 0, 0, 0)
        }
        sun.shader = LinearGradient(0f, 0f, .8f * 672, .6f * 672, colors, at, Shader.TileMode.CLAMP)
        x.drawRect(whole, sun)
    }

    fun draw(x: Canvas, size: Int) {
        val root = x.save()
        x.scale(size / W, size / W)
        val q = unit(quiet.v)
        if (q < .996f) {
            val full = head.v > 1.2f && tail.v < -.2f
            if (!full) { x.drawBitmap(dark, null, whole, image); x.drawRect(whole, vigDark); content(x, false) }
            if (head.v > -.08f) {
                val n = if (full) x.save() else x.saveLayer(whole, layer)
                val z = 1 + .05f * (1 - soft(-.1f, 1.2f, head.v))
                val m = x.save(); x.scale(z, z, 240f, 240f); x.drawBitmap(lit, null, whole, image); x.restoreToCount(m)
                // the window's bars cross the floor on the way in
                val bars = soft(.25f, .6f, head.v) * (1 - soft(.95f, 1.3f, head.v))
                if (bars > .01f) for (bx in listOf(150f, 390f)) { val b = x.save(); x.translate((head.v - .6f) * 300, 0f); x.skew(-.55f, 0f); x.translate(bx, 0f); bar.alpha = (.34f * bars * 255).toInt(); x.drawRect(-26f, -50f, 26f, 650f, bar); x.restoreToCount(b) }
                x.drawRect(whole, vigLit)
                content(x, true)
                if (!full) light(x)
                x.restoreToCount(n)
            }
        }
        if (q > .003f) armDown(x, q)
        x.restoreToCount(root)
    }

    /** Arm down: almost black, thin outlines, and nothing that moves: the watch may draw only about once a minute now. */
    private fun armDown(x: Canvas, z: Float) {
        fill.color = Color.BLACK; fill.alpha = (soft(0f, .5f, z) * 255).toInt(); x.drawRect(whole, fill)
        val a = soft(.5f, 1f, z)
        if (a < .004f) return
        val grey = 0xFFA9ABB0.toInt()
        say(x, Face.clock(clockAt()), 240f, 72f, 38f, f500, grey, a)
        val f = face
        val item = f.cur
        if (item == null || f.kind == Kind.ALL) { say(x, f.say(when (f.kind) { Kind.SAVED -> "saved"; Kind.ALL -> "all"; else -> "none" }), 240f, 256f, 36f, f500, 0xFFC9CBD0.toInt(), a, room = 420f); return }
        say(x, item.name, 240f, 138f, 28f, f500, 0xFF8D8F95.toInt(), a, room = 380f, tail = ", ${item.sub.lowercase()}")
        var cap = 146f
        word.typeface = f500; word.letterSpacing = 0f
        fun wide(cap: Float): Float { word.textSize = 30 * cap / 146; return item.parts.sumOf { (widthOf(it.text, cap) + word.measureText(it.unit) + 9).toDouble() }.toFloat() + 30 * (item.parts.size - 1) }
        cap *= min(1f, 400 / wide(cap))
        var l = 240 - wide(cap) / 2
        for (p in item.parts) {
            val w = widthOf(p.text, cap)
            numeral.textSize = cap / CAP; numeral.textAlign = Paint.Align.CENTER; numeral.clearShadowLayer(); numeral.style = Paint.Style.STROKE; numeral.strokeWidth = 7f; numeral.color = grey; numeral.alpha = (a * 255).toInt()
            x.drawText(p.text, l + w / 2, 306f, numeral)
            numeral.style = Paint.Style.FILL; numeral.color = Color.BLACK; x.drawText(p.text, l + w / 2, 306f, numeral)
            say(x, p.unit, l + w + 9, 306 - cap + 24, 30 * cap / 146, f500, grey, a, align = Paint.Align.LEFT)
            word.typeface = f500; word.letterSpacing = 0f; word.textSize = 30 * cap / 146
            l += w + 9 + word.measureText(p.unit) + 30
        }
        // the end by the clock on the wall, for a running number would stand still here
        val end = Face.clock(Date(clockAt().time + (left * 1000).toLong()))
        say(x, when (f.kind) { Kind.REST -> "${f.say("until")} $end"; Kind.GO -> f.say("go"); Kind.PAUSED -> f.say("paused"); else -> f.say("yours") }, 240f, 372f, 34f, f500, 0xFFC9CBD0.toInt(), a)
    }

    companion object {
        private const val W = 480f
        private const val OUT = -.3f
        private const val IN = 1.35f
        private const val EDGE = .085f
        private const val LIGHTS = 48
        /** The tall digits' height for a text size of 1. */
        private const val CAP = .77f
        private const val A0 = -115.7f
        private const val A1 = 115.7f
        private const val TALLEST = 176f
        private const val PAD = 8f
        /** So long after Done he sees a wrong number; the top goes on working after that. */
        private const val FIX_SEC = 8f
        private const val BEAT_SEC = 15f
        const val OVER_SEC = 180f
        private const val SETTLED_SEC = .8f
        private const val INK = 0xFF14244A.toInt()
        private const val PAINT = 0xFFF1EFED.toInt()
    }
}
