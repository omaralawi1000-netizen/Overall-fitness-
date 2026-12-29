package dev.aven2.blurtest

// One rough test screen, native side. Its twin for Chrome is web/index.html: same layout in dp = css px,
// same colours, same springs, same blur strength. Only the technology differs. Not a design proposal.

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlurEffect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.GraphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        // Ask for the fastest refresh rate the screen has at its current resolution (120 Hz on the S26 Ultra).
        var maxHz = 60f
        display?.let { d ->
            val cur = d.mode
            d.supportedModes
                .filter { it.physicalWidth == cur.physicalWidth && it.physicalHeight == cur.physicalHeight }
                .maxByOrNull { it.refreshRate }
                ?.let { best ->
                    maxHz = best.refreshRate
                    window.attributes = window.attributes.apply { preferredDisplayModeId = best.modeId }
                }
        }
        setContent { BlurTest(maxHz) }
    }
}

// Shared with web/index.html. Change both together.
private val Bg = Color(0xFFE9EBEF)
private val Ink = Color(0xFF15171C)
private val Accent = Color(0xFF2D6BFF)
private val CardColors = listOf(
    Color(0xFF3D7BFF), Color(0xFF20B07A), Color(0xFFFFFFFF),
    Color(0xFFFF5C8A), Color(0xFFFFC233), Color(0xFFFFFFFF), Color(0xFF8B5CF6), Color(0xFF14B8D4),
)
private const val SETS = 5
private const val SCROLL_DP_PER_S = 60f
private val BlurSteps = listOf(0f, 12f, 24f, 40f) // blur strength in dp, = CSS blur(Npx)

@Composable
fun BlurTest(maxHz: Float) {
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val backdrop = rememberGraphicsLayer()
    val time = remember { mutableFloatStateOf(0f) }
    var blurDp by remember { mutableFloatStateOf(24f) }
    var moving by remember { mutableStateOf(true) }
    var meter by remember { mutableStateOf("…") }
    var touching by remember { mutableStateOf(false) }
    var resumeAt by remember { mutableFloatStateOf(0f) }
    val listState = rememberLazyListState()

    // One frame loop: the clock for the moving content, the auto-scroll and an honest frame meter.
    LaunchedEffect(Unit) {
        val budgetNs = 1e9 / maxHz
        val window = ArrayDeque<Long>()
        var sum = 0L
        var last = 0L
        var sinceShown = 0L
        while (true) {
            withFrameNanos { t ->
                if (last != 0L) {
                    val dt = t - last
                    window.addLast(dt); sum += dt; sinceShown += dt
                    while (sum > 5_000_000_000L) sum -= window.removeFirst()
                    val sec = dt / 1e9f
                    if (moving) time.floatValue += sec
                    if (moving && !touching && time.floatValue > resumeAt && !listState.isScrollInProgress) {
                        listState.dispatchRawDelta(SCROLL_DP_PER_S * density.density * sec)
                    }
                    if (sinceShown > 500_000_000L) {
                        sinceShown = 0L
                        val fps = window.size * 1e9 / sum
                        val slow = window.count { it > budgetNs * 1.5 }
                        meter = "%.0f fps · %d slow / 5 s".format(fps, slow)
                    }
                }
                last = t
            }
        }
    }

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val top = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
        val bottom = WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()
        val pillTop = top + 8.dp
        val pillH = 56.dp
        val expandedTop = pillTop + pillH + 12.dp
        val collapsedTop = maxHeight - bottom - 12.dp - 300.dp
        val sheetH = maxHeight - bottom - 12.dp - expandedTop
        val glassW = maxWidth - 24.dp
        val px = with(density) { 12.dp.toPx() }
        val expandedY = with(density) { expandedTop.toPx() }
        val collapsedY = with(density) { collapsedTop.toPx() }
        val sheetY = remember(collapsedY) { Animatable(collapsedY) }
        val blurPx = { blurDp * density.density }

        // Everything behind the glass, recorded once per frame into `backdrop` so the glass can blur it live.
        Box(
            Modifier
                .fillMaxSize()
                .drawWithContent {
                    backdrop.record { this@drawWithContent.drawContent() }
                    drawLayer(backdrop)
                }
                .background(Bg),
        ) {
            Spacer(Modifier.fillMaxSize().drawBehind { blobs(time.floatValue) })
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(Unit) {
                        awaitEachGesture {
                            awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                            touching = true
                            do {
                                val e = awaitPointerEvent(PointerEventPass.Initial)
                            } while (e.changes.any { it.pressed })
                            touching = false
                            resumeAt = time.floatValue + 1.5f
                        }
                    },
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = expandedTop, bottom = 320.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                items(100_000) { i -> TestCard(i) }
            }
        }

        // Top pill: label and the frame meter.
        Glass(backdrop, { px }, { with(density) { pillTop.toPx() } }, blurPx,
            Modifier.offset(12.dp, pillTop).size(glassW, pillH)) {
            Row(Modifier.fillMaxSize().padding(horizontal = 20.dp), verticalAlignment = Alignment.CenterVertically) {
                BasicText("NATIVE · Compose", style = TextStyle(color = Ink, fontSize = 15.sp, fontWeight = FontWeight.Bold))
                Spacer(Modifier.weight(1f))
                BasicText(meter, style = TextStyle(color = Ink, fontSize = 14.sp, fontWeight = FontWeight.Medium))
            }
        }

        // The draggable glass sheet. A touch catches it mid-flight; release settles with the finger's speed.
        Glass(backdrop, { px }, { sheetY.value.roundToInt().toFloat() }, blurPx,
            Modifier
                .offset { IntOffset(px.roundToInt(), sheetY.value.roundToInt()) }
                .size(glassW, sheetH)
                .pointerInput(collapsedY) {
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false)
                        val wasMoving = sheetY.isRunning
                        scope.launch { sheetY.stop() }
                        val tracker = VelocityTracker()
                        var total = 0f
                        var dragging = false
                        tracker.addPosition(down.uptimeMillis, Offset.Zero)
                        while (true) {
                            val e = awaitPointerEvent()
                            val ch = e.changes.firstOrNull { it.id == down.id } ?: break
                            if (!ch.pressed) break
                            val dy = ch.positionChange().y
                            total += dy
                            if (!dragging && abs(total) > viewConfiguration.touchSlop) dragging = true
                            if (dragging) {
                                ch.consume()
                                val next = (sheetY.value + dy).coerceIn(expandedY - 24 * density.density, collapsedY + 60 * density.density)
                                scope.launch { sheetY.snapTo(next) }
                            }
                            tracker.addPosition(ch.uptimeMillis, Offset(0f, total))
                        }
                        if (dragging || wasMoving) {
                            val v = if (dragging) tracker.calculateVelocity().y else 0f
                            val projected = sheetY.value + v * 0.12f
                            val target = if (abs(projected - expandedY) < abs(projected - collapsedY)) expandedY else collapsedY
                            scope.launch { sheetY.animateTo(target, spring(0.85f, 380f), initialVelocity = v) }
                        }
                    }
                },
        ) {
            SheetContent(blurDp, { blurDp = it }, moving, { moving = it })
        }
    }
}

@Composable
private fun TestCard(i: Int) {
    val c = CardColors[i % CardColors.size]
    val light = c == Color.White
    val fg = if (light) Ink else Color.White
    Box(
        Modifier
            .fillMaxWidth()
            .height(96.dp)
            .clip(RoundedCornerShape(24.dp))
            .background(c)
            .padding(horizontal = 20.dp, vertical = 14.dp),
    ) {
        BasicText("Card ${i % 30 + 1}", Modifier.align(Alignment.TopStart),
            style = TextStyle(color = fg.copy(alpha = 0.8f), fontSize = 14.sp, fontWeight = FontWeight.Medium))
        BasicText("${60 + (i * 7) % 60} kg × ${5 + i % 6}", Modifier.align(Alignment.BottomStart),
            style = TextStyle(color = fg, fontSize = 28.sp, fontWeight = FontWeight.SemiBold))
        BasicText("Sharp text under glass", Modifier.align(Alignment.BottomEnd),
            style = TextStyle(color = fg.copy(alpha = 0.8f), fontSize = 12.sp))
    }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.blobs(t: Float) {
    val r = 220.dp.toPx()
    fun blob(c: Color, x: Float, y: Float) {
        val center = Offset(size.width * x, size.height * y)
        drawCircle(Brush.radialGradient(listOf(c.copy(alpha = 0.85f), c.copy(alpha = 0f)), center, r), r, center)
    }
    blob(Color(0xFF5B8CFF), 0.30f + 0.25f * sin(t * 0.50f), 0.30f + 0.15f * cos(t * 0.40f))
    blob(Color(0xFFFF6FA0), 0.70f + 0.20f * cos(t * 0.35f), 0.55f + 0.20f * sin(t * 0.45f))
    blob(Color(0xFF3CD3A0), 0.45f + 0.30f * sin(t * 0.27f + 2f), 0.80f + 0.12f * cos(t * 0.52f))
}

/**
 * Frosted glass: blurs the live backdrop behind its own rectangle (plus a margin, so the edges blur
 * correctly), then a white tint, a hairline edge and a soft drop shadow. [x]/[y] are its position on screen.
 */
@Composable
private fun Glass(
    backdrop: GraphicsLayer,
    x: () -> Float,
    y: () -> Float,
    blurPx: () -> Float,
    modifier: Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    val blurred = rememberGraphicsLayer()
    val shape = RoundedCornerShape(32.dp)
    Box(
        modifier
            .dropShadow(shape, Shadow(radius = 40.dp, color = Color.Black, offset = DpOffset(0.dp, 16.dp), alpha = 0.18f))
            .drawBehind {
                val sigma = blurPx()
                val pad = ceil(sigma * 2f).toInt()
                // Android's blur takes a "radius" and turns it into sigma = 0.57735 * radius + 0.5;
                // CSS blur(N) is sigma = N. Invert so both sides blur by the same amount.
                val radius = max(0f, (sigma - 0.5f) / 0.57735f)
                blurred.renderEffect = if (radius > 0f) BlurEffect(radius, radius, TileMode.Clamp) else null
                blurred.record(IntSize(size.width.toInt() + 2 * pad, size.height.toInt() + 2 * pad)) {
                    // Off-screen parts of this area are empty. Paint them with the page colour first, or the blur
                    // mixes in see-through pixels and the sharp content underneath shows through the glass.
                    drawRect(Bg)
                    translate(-x() + pad, -y() + pad) { drawLayer(backdrop) }
                }
                val corner = 32.dp.toPx()
                val path = Path().apply { addRoundRect(RoundRect(0f, 0f, size.width, size.height, CornerRadius(corner))) }
                clipPath(path) {
                    translate(-pad.toFloat(), -pad.toFloat()) { drawLayer(blurred) }
                    drawRect(Color.White.copy(alpha = 0.45f))
                }
                val hair = 1.dp.toPx()
                drawRoundRect(
                    Color.White.copy(alpha = 0.6f), Offset(hair / 2, hair / 2),
                    Size(size.width - hair, size.height - hair), CornerRadius(corner - hair / 2), style = Stroke(hair),
                )
            },
        content = content,
    )
}

@Composable
private fun SheetContent(blurDp: Float, setBlur: (Float) -> Unit, moving: Boolean, setMoving: (Boolean) -> Unit) {
    val scope = rememberCoroutineScope()
    var sets by remember { mutableIntStateOf(0) }
    var prev by remember { mutableIntStateOf(0) }
    val progress = remember { Animatable(0f) }
    val stroke = remember { Animatable(12f) }
    val roll = remember { Animatable(1f) }
    val press = remember { Animatable(1f) }
    val burst = remember { Animatable(1f) }

    fun tick() {
        prev = sets
        sets = sets % SETS + 1
        scope.launch { roll.snapTo(0f); roll.animateTo(1f, spring(0.8f, 400f)) }
        scope.launch { progress.animateTo(sets / SETS.toFloat(), spring(0.6f, 300f)) }
        scope.launch { stroke.snapTo(20f); stroke.animateTo(12f, spring(0.5f, 300f)) }
        scope.launch { burst.snapTo(0f); burst.animateTo(1f, tween(700, easing = LinearEasing)) }
    }

    Column(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        Box(Modifier.fillMaxWidth().padding(top = 10.dp, bottom = 14.dp), contentAlignment = Alignment.Center) {
            Box(Modifier.size(40.dp, 5.dp).clip(RoundedCornerShape(3.dp)).background(Ink.copy(alpha = 0.25f)))
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(128.dp), contentAlignment = Alignment.Center) {
                Canvas(Modifier.fillMaxSize()) {
                    val s = stroke.value.dp.toPx()
                    val inset = 10.dp.toPx()
                    val arcSize = Size(size.width - 2 * inset, size.height - 2 * inset)
                    val tl = Offset(inset, inset)
                    drawArc(Ink.copy(alpha = 0.10f), 0f, 360f, false, tl, arcSize, style = Stroke(12.dp.toPx()))
                    drawArc(Accent, -90f, 360f * progress.value, false, tl, arcSize, style = Stroke(s, cap = StrokeCap.Round))
                }
                Box(Modifier.size(80.dp, 48.dp).clip(RoundedCornerShape(0.dp)), contentAlignment = Alignment.Center) {
                    val big = TextStyle(color = Ink, fontSize = 40.sp, fontWeight = FontWeight.Bold)
                    BasicText("$prev", Modifier.graphicsLayer {
                        translationY = -roll.value * 48.dp.toPx(); alpha = (1f - roll.value).coerceIn(0f, 1f)
                    }, style = big)
                    BasicText("$sets", Modifier.graphicsLayer {
                        translationY = (1f - roll.value) * 48.dp.toPx(); alpha = roll.value.coerceIn(0f, 1f)
                    }, style = big)
                }
            }
            Spacer(Modifier.width(16.dp))
            Column {
                BasicText("Sets done", style = TextStyle(color = Ink.copy(alpha = 0.7f), fontSize = 14.sp))
                Spacer(Modifier.height(8.dp))
                Box(contentAlignment = Alignment.Center) {
                    Canvas(Modifier.size(150.dp, 64.dp)) {
                        val p = burst.value
                        if (p < 1f) {
                            val ease = 1f - (1f - p).pow(3)
                            for (k in 0 until 14) {
                                val a = k * 2f * PI.toFloat() / 14f + 0.3f
                                val d = 24.dp.toPx() + 90.dp.toPx() * ease
                                drawCircle(
                                    Accent.copy(alpha = 1f - p), 5.dp.toPx() * (1f - p * 0.5f),
                                    center + Offset(cos(a) * d, sin(a) * d),
                                )
                            }
                        }
                    }
                    Box(
                        Modifier
                            .size(150.dp, 64.dp)
                            .graphicsLayer { scaleX = press.value; scaleY = press.value }
                            .clip(RoundedCornerShape(32.dp))
                            .background(Accent)
                            .pointerInput(Unit) {
                                detectTapGestures(onPress = {
                                    scope.launch { press.animateTo(0.92f, spring(1f, 1500f)) }
                                    val released = tryAwaitRelease()
                                    scope.launch { press.animateTo(1f, spring(0.45f, 600f)) }
                                    if (released) tick()
                                })
                            },
                        contentAlignment = Alignment.Center,
                    ) {
                        BasicText("Tick set", style = TextStyle(color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold))
                    }
                }
            }
        }
        Spacer(Modifier.height(18.dp))
        ChipRow("Blur", BlurSteps.map { if (it == 0f) "Off" else it.toInt().toString() }, BlurSteps.indexOf(blurDp)) { setBlur(BlurSteps[it]) }
        Spacer(Modifier.height(10.dp))
        ChipRow("Moving", listOf("On", "Off"), if (moving) 0 else 1) { setMoving(it == 0) }
        Spacer(Modifier.height(14.dp))
        BasicText("Drag this panel. Tap Tick set. Scroll the cards.", style = TextStyle(color = Ink.copy(alpha = 0.6f), fontSize = 13.sp))
    }
}

@Composable
private fun ChipRow(label: String, options: List<String>, selected: Int, onPick: (Int) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        BasicText(label, Modifier.width(64.dp), style = TextStyle(color = Ink.copy(alpha = 0.7f), fontSize = 14.sp))
        options.forEachIndexed { i, o ->
            val on = i == selected
            Box(
                Modifier
                    .padding(end = 8.dp)
                    .height(36.dp)
                    .clip(RoundedCornerShape(18.dp))
                    .background(if (on) Ink else Color.White.copy(alpha = 0.6f))
                    .pointerInput(i) { detectTapGestures { onPick(i) } }
                    .padding(horizontal = 14.dp),
                contentAlignment = Alignment.Center,
            ) {
                BasicText(o, style = TextStyle(color = if (on) Color.White else Ink, fontSize = 14.sp, fontWeight = FontWeight.Medium))
            }
        }
    }
}
