package dev.aven2.homelab

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.util.Log
import android.view.Choreographer
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import dev.aven2.home.phone.HomeParts
import dev.aven2.home.phone.HomeTry
import dev.aven2.home.phone.Tries
import org.json.JSONObject
import java.io.FileNotFoundException

/**
 * Home three ways, with the same made-up day:
 *   A  the sketch itself, in a web view
 *   B  the land drawn by the chip on a thread of its own, the glass by the phone's own drawing over it
 *   C  the land with the glass in the same drawing
 * Opened by hand it asks which. From a computer: am start -n dev.aven2.homelab/.LabActivity --es way B --ez walk true --ez rises true --ef hour 12
 *   P  how many pictures a second the phone lets an app draw at all; T  what each part of the land costs its chip
 * tries: yields=0,paced=0,holes=0,half=0,frozen=1,hold=0,pair=0 (Tries in LandThread.kt), to see what each of them gives.
 * late=20: the stars and the Milky Way are that many seconds late, as on a phone that is busy opening: they must still come.
 * walk: a finger of its own goes through everything and the numbers go to the log (HOMELAB).
 */
class LabActivity : Activity() {
  private val hand = Handler(Looper.getMainLooper()); private val density get() = resources.displayMetrics.density; private lateinit var room: FrameLayout; private var web: WebView? = null; private var rises = false; private var home: HomeTry? = null; private var meter: Meter? = null; private var begun = 0L; private var way = ""; private var hour = 12f
  private var place = "al"; private var late = 0; private val dayAl by lazy { assets.open("day.json").use { it.readBytes().decodeToString() } }; private val day get() = dayAl.replaceFirst(Regex("\"place\": ?\"al\""), "\"place\": \"$place\"")

  override fun onCreate(saved: Bundle?) { super.onCreate(saved); bare(); room = FrameLayout(this).apply { setBackgroundColor(Color.BLACK) }; setContentView(room); take(intent) }
  override fun onNewIntent(i: Intent) { super.onNewIntent(i); take(i) }
  private fun take(i: Intent) { clear(); hour = i.getFloatExtra("hour", 12f); place = i.getStringExtra("place") ?: "al"; rises = i.getBooleanExtra("rises", false); tries(i.getStringExtra("tries") ?: ""); i.getStringExtra("way")?.let { start(it, i.getBooleanExtra("walk", false)) } ?: ask() }
  private fun tries(s: String) {
    fun of(n: String, other: Boolean) = s.split(',').find { it.startsWith("$n=") }?.endsWith("1") ?: other
    Tries.yields = of("yields", true); Tries.paced = of("paced", true); Tries.holes = of("holes", true); Tries.half = of("half", true); Tries.frozen = of("frozen", false); Tries.pair = of("pair", true); Tries.hold = s.split(',').find { it.startsWith("hold=") }?.drop(5)?.toIntOrNull() ?: 200; late = s.split(',').find { it.startsWith("late=") }?.drop(5)?.toIntOrNull() ?: 0
  }
  private fun tell(t: String) { t.chunked(3500).forEach { Log.i("HOMELAB", "RESULT $it") }; Log.i("HOMELAB", "DONE $way") }
  private fun clear() { hand.removeCallbacksAndMessages(null); room.removeAllViews(); home?.end(); home = null; web?.destroy(); web = null }

  /** The whole screen without the phone's clock, at its fastest. Its line at the bottom stays: without it Android puts a note of its own over the first opening. */
  private fun bare() {
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); val a = window.attributes; val d = if (Build.VERSION.SDK_INT >= 30) display else @Suppress("DEPRECATION") windowManager.defaultDisplay
    d?.let { val now = it.mode; a.preferredDisplayModeId = it.supportedModes.filter { m -> m.physicalWidth == now.physicalWidth && m.physicalHeight == now.physicalHeight }.maxBy { m -> m.refreshRate }.modeId }; window.attributes = a
    if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
    if (Build.VERSION.SDK_INT >= 30) { window.setDecorFitsSystemWindows(false); window.decorView.post { window.insetsController?.hide(WindowInsets.Type.statusBars()) } } else @Suppress("DEPRECATION") run { window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION }
  }
  private fun ask() {
    val l = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER }; fun line(t: String, tap: () -> Unit) = l.addView(TextView(this).apply { text = t; textSize = 20f; setTextColor(Color.WHITE); setPadding(60, 50, 60, 50); setOnClickListener { tap() } })
    for ((w, t) in listOf("A" to "A  the sketch", "B" to "B  native, glass by the phone", "C" to "C  native, glass by the land")) { line(t) { start(w, false) } }
    line("B at sunset") { hour = 16f; start("B", false) }; line("B at night") { hour = 22f; start("B", false) }; line("B, opened for the first time today") { rises = true; start("B", false) }; room.addView(l, FrameLayout.LayoutParams(-1, -1))
  }

  // ---------- the three ways ----------
  private fun start(w: String, walk: Boolean) {
    way = w; if (w == "P") return Probe(this, room) { tell(it) }.go()
    if (w == "T") { hand.postDelayed({ Bench(this, room.width, room.height, density) { t -> if (t.startsWith("RESULTS ")) hand.post { tell(t.substring(8)) } else Log.i("HOMELAB", t) }.go(day) }, 600); return }
    room.removeAllViews(); begun = SystemClock.elapsedRealtimeNanos(); val rate = if (Build.VERSION.SDK_INT >= 30) display?.refreshRate ?: 60f else 60f
    if (walk && meter == null) meter = Meter(window, 1000.0 / rate); meter?.put("way", w); meter?.put("phone", "${Build.MODEL}, Android ${Build.VERSION.RELEASE}, ${resources.displayMetrics.widthPixels}x${resources.displayMetrics.heightPixels} at $density, $rate Hz"); meter?.part("open")
    val there = { val ms = (SystemClock.elapsedRealtimeNanos() - begun) / 1e6; Log.i("HOMELAB", "$w there after ${ms.toInt()} ms"); meter?.put("openMs", ms.toInt()); if (walk) hand.postDelayed({ walk() }, 4000) }
    if (w == "A") sketch(there) else native(w == "C", there)
  }
  private fun native(glassInLand: Boolean, there: () -> Unit) {
    val parts = HomeParts(this) { if (late > 0 && (it.startsWith("sky_mw") || it.startsWith("sky_stars"))) Thread.sleep(late * 1000L); assets.open("www/$it") }; val json = JSONObject(day); val h = HomeTry(this, parts, glassInLand, json.getLong("base") + (hour * 3600e3).toLong(), rises, { b, d, c -> meter?.landPicture(b, d, c) }, { m -> meter?.moved(m) }, there); home = h
    room.addView(h.view, FrameLayout.LayoutParams(-1, -1)); h.view.set(day)
    h.view.onOpen = { page -> h.view.far(page, json.getJSONObject("far").optJSONObject(page)?.toString() ?: "") }
  }
  @SuppressLint("SetJavaScriptEnabled")
  private fun sketch(there: () -> Unit) {
    val v = WebView(this); web = v; v.setBackgroundColor(Color.BLACK); v.settings.javaScriptEnabled = true; v.settings.domStorageEnabled = true; v.settings.textZoom = 100
    v.webViewClient = object : WebViewClient() {
      override fun shouldInterceptRequest(x: WebView, r: WebResourceRequest): WebResourceResponse? {
        val n = r.url.path?.trimStart('/') ?: return null; if (r.url.host != "home.lab") return null
        return try { WebResourceResponse(KIND[n.substringAfterLast('.')] ?: "application/octet-stream", null, 200, "OK", mapOf("Access-Control-Allow-Origin" to "*", "Cache-Control" to "max-age=86400"), assets.open("www/$n")) } catch (e: FileNotFoundException) { WebResourceResponse("text/plain", null, 404, "none", emptyMap(), "".byteInputStream()) }
      }
      override fun onRenderProcessGone(x: WebView, d: RenderProcessGoneDetail): Boolean { Log.i("HOMELAB", "$way gone: the phone's web view stopped (crashed: ${d.didCrash()})"); hand.post { way = ""; clear(); ask() }; return true }
    }
    v.addJavascriptInterface(object { @JavascriptInterface fun ready() { hand.post(there) } }, "lab"); room.addView(v, FrameLayout.LayoutParams(-1, -1)); v.loadUrl("https://home.lab/home.html?t=$hour")
    val look = object : Runnable { override fun run() { v.evaluateJavascript("!!window.__ready") { if (it == "true") there() else hand.postDelayed(this, 16) } } }; hand.postDelayed(look, 50)
  }

  // ---------- the walk ----------
  private fun walk() {
    val spots = HomeTry.spots(this, day, room.width / density, room.height / density, density); val w = room.width / density; val h = room.height / density; val f = Finger(room, density); val m = meter!!
    val up = listOf(Finger.At(0f, w * .5f, h * .80f), Finger.At(170f, w * .5f, h * .50f)); val down = listOf(Finger.At(0f, w * .5f, h * .30f), Finger.At(170f, w * .5f, h * .62f)); val (sx, sy, px, py) = spots
    val steps = ArrayList<Pair<Long, () -> Unit>>(); fun then(wait: Long, s: () -> Unit) { steps.add(wait to s) }
    then(0) { m.part("rest") }; then(5000) { m.part("day"); f.go(listOf(Finger.At(0f, w * .75f, h * .30f), Finger.At(700f, w * .25f, h * .30f), Finger.At(1500f, w * .85f, h * .31f), Finger.At(2300f, w * .45f, h * .30f)), 250f) {} }
    then(5200) { m.part("list"); f.go(up) {} }; then(1700) { f.go(down) {} }; then(1700) { f.go(up) {} }; then(1700) { f.go(listOf(Finger.At(0f, w * .5f, h * .75f), Finger.At(900f, w * .5f, h * .45f), Finger.At(1800f, w * .5f, h * .78f), Finger.At(2500f, w * .5f, h * .48f)), 200f) {} }
    then(4200) { m.part("grow") }
    for (n in 0 until 3) {
      then(if (n == 0) 50 else 1500) { f.go(listOf(Finger.At(0f, sx, sy), Finger.At(60f, sx, sy))) {} }
      then(1500) { f.go(listOf(Finger.At(0f, w * .5f, h * .22f), Finger.At(140f, w * .5f, h * .30f), Finger.At(900f, w * .5f, h * .55f), Finger.At(1500f, w * .5f, h * .26f))) {} }   // half shut, and back up again
      then(2600) { f.go(listOf(Finger.At(0f, w * .5f, h * .22f), Finger.At(200f, w * .5f, h * .62f))) {} }
      then(180) { f.go(listOf(Finger.At(0f, w * .5f, h * .45f), Finger.At(300f, w * .5f, h * .30f)), 60f) {} }   // caught while it is still on its way
      then(1300) { f.go(listOf(Finger.At(0f, w * .5f, h * .22f), Finger.At(200f, w * .5f, h * .70f))) {} }
    }
    // the steps' page once more: a month, a year, and back again
    then(1500) { f.go(listOf(Finger.At(0f, sx, sy), Finger.At(60f, sx, sy))) {} }; then(1600) { m.part("far") }
    for (i in listOf(1, 2, 1, 0, 2, 0)) then(700) { val x = 19 + (w - 108) / 3 * (i + 0.5f); val y = h - 46; f.go(listOf(Finger.At(0f, x, y), Finger.At(60f, x, y))) {} }
    then(1200) { f.go(listOf(Finger.At(0f, w * .5f, h * .22f), Finger.At(200f, w * .5f, h * .70f))) {} }
    // his weight: the plus, the wheel both ways, the keys, and pulled back into its widget
    then(1500) { m.part("weigh"); f.go(listOf(Finger.At(0f, px, py), Finger.At(60f, px, py))) {} }
    val wx = w * .72f; val wy = h - 250; then(1100) { f.go(listOf(Finger.At(0f, wx, wy + 40), Finger.At(180f, wx, wy - 90))) {} }; then(1600) { f.go(listOf(Finger.At(0f, wx, wy - 60), Finger.At(900f, wx, wy + 60), Finger.At(1500f, wx, wy - 40))) {} }
    then(2300) { f.go(listOf(Finger.At(0f, wx, h - 280), Finger.At(60f, wx, h - 280))) {} }; then(1000) { f.go(listOf(Finger.At(0f, w * .4f, h - 455), Finger.At(260f, w * .4f, h - 150))) {} }
    then(1500) { m.part("still") }; then(8000) { m.part("end"); tell(m.result()) }
    var at = 0L; for ((wait, s) in steps) { at += wait; hand.postDelayed(s, at) }
  }

  @Deprecated("the plain way back, enough here") override fun onBackPressed() { if (home?.view?.back() == true) return; if (way.isNotEmpty()) { way = ""; clear(); ask() } else @Suppress("DEPRECATION") super.onBackPressed() }
  override fun onDestroy() { clear(); super.onDestroy() }
  private companion object { val KIND = mapOf("html" to "text/html", "js" to "text/javascript", "css" to "text/css", "jpg" to "image/jpeg", "png" to "image/png", "webp" to "image/webp", "woff2" to "font/woff2", "json" to "application/json") }
}
