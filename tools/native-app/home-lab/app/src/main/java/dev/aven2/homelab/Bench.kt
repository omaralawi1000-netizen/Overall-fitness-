package dev.aven2.homelab

import android.content.Context
import android.opengl.EGL14
import android.opengl.EGLExt
import android.opengl.GLES30
import dev.aven2.home.land.Gl
import dev.aven2.home.land.GlesGl
import dev.aven2.home.land.Land
import dev.aven2.home.land.LandInput
import dev.aven2.home.land.LandLook
import dev.aven2.home.land.Sheet
import dev.aven2.home.phone.HomeParts
import dev.aven2.home.phone.PhonePictures
import org.json.JSONArray
import org.json.JSONObject

/**
 * What each part of the land costs this phone's graphics chip: every pass drawn as fast as the chip can, once whole and then with one
 * thing left out at a time (bench.json: words in the shader and what stands there instead).
 */
class Bench(private val context: Context, private val w: Int, private val h: Int, private val density: Float, private val told: (String) -> Unit) {
  /** The chip's own time for every pass, kept by how large it is. */
  private class Timed(private val g: GlesGl) : Gl by g {
    val can = "GL_EXT_disjoint_timer_query" in g.getString(Gl.EXTENSIONS); val spent = LinkedHashMap<String, ArrayList<Double>>(); var on = false; private var size = ""; private val open = ArrayList<Pair<String, Int>>(); private val i1 = IntArray(1)
    private fun during(what: String, draw: () -> Unit) {
      if (!on) return draw(); if (!can) { g.finish(); val t = System.nanoTime(); draw(); g.finish(); spent.getOrPut(what) { ArrayList() }.add((System.nanoTime() - t) / 1e6); return }
      GLES30.glGenQueries(1, i1, 0); val q = i1[0]; GLES30.glBeginQuery(ELAPSED, q); draw(); GLES30.glEndQuery(ELAPSED); open.add(what to q)
    }
    fun read() { g.finish(); for ((what, q) in open) { GLES30.glGetQueryObjectuiv(q, GLES30.GL_QUERY_RESULT, i1, 0); spent.getOrPut(what) { ArrayList() }.add((i1[0].toLong() and 0xffffffffL) / 1e6); i1[0] = q; GLES30.glDeleteQueries(1, i1, 0) }; open.clear() }
    override fun viewport(x: Int, y: Int, w: Int, h: Int) { size = "${w}x$h"; g.viewport(x, y, w, h) }
    override fun drawTriangles(count: Int) = during(size) { g.drawTriangles(count) }
    override fun generateMipmap(target: Int) = during("$size smaller ones") { g.generateMipmap(target) }
    private companion object { const val ELAPSED = 0x88BF }
  }
  private fun text(n: String) = context.assets.open(n).use { it.readBytes().decodeToString() }

  fun go(day: String) = Thread {
    val d = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY); val v = IntArray(2); EGL14.eglInitialize(d, v, 0, v, 1); val c = arrayOfNulls<android.opengl.EGLConfig>(1)
    EGL14.eglChooseConfig(d, intArrayOf(EGL14.EGL_RENDERABLE_TYPE, EGLExt.EGL_OPENGL_ES3_BIT_KHR, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT, EGL14.EGL_RED_SIZE, 8, EGL14.EGL_NONE), 0, c, 0, 1, v, 0)
    val x = EGL14.eglCreateContext(d, c[0], EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 3, EGL14.EGL_NONE), 0); val s = EGL14.eglCreatePbufferSurface(d, c[0], intArrayOf(EGL14.EGL_WIDTH, 16, EGL14.EGL_HEIGHT, 16, EGL14.EGL_NONE), 0); EGL14.eglMakeCurrent(d, s, s, x)
    val out = JSONObject(); val all = JSONArray(text("bench.json")); val parts = HomeParts(context) { context.assets.open("www/$it") }; val pictures = PhonePictures { context.assets.open("www/$it") }; val gl = Timed(GlesGl()); out.put("chip", gl.getString(Gl.RENDERER)).put("driver", gl.getString(Gl.VERSION))
    val t = gl.genTexture(); val fb = gl.genFramebuffer(); gl.bindTexture(Gl.TEX2D, t); gl.texStorage2D(Gl.TEX2D, 1, Gl.RGBA8, w, h); gl.bindFramebuffer(Gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(Gl.COLOR0, t)
    val sheet = Sheet(w, h); val st = gl.genTexture(); val sheetFb = gl.genFramebuffer(); gl.bindTexture(Gl.TEX2D, st); gl.texStorage2D(Gl.TEX2D, 1, Gl.RGBA8, sheet.width, sheet.height); gl.bindFramebuffer(Gl.FRAMEBUFFER, sheetFb); gl.framebufferTexture2D(Gl.COLOR0, st)
    val input = LandInput(); val screen = dev.aven2.home.ui.HomeScreen(parts.kit, parts.places, parts.type, parts.digits); val o = JSONObject(day); screen.set(dev.aven2.home.stage.Frame(w / density, h / density, density, 0f, 0f), day); for (i in 0 until 300) screen.tick(16.0 * i + 1, o.getDouble("base") + 12 * 3600e3); screen.tell(input, density, 4801.0, false); input.holeN = 0; input.hidden = false
    for (i in 0 until all.length()) {
      val a = all.getJSONObject(i); val name = a.getString("name"); var frag = text("land/land.frag"); var vert = text("land/land.vert"); val put = a.getJSONArray("put")
      for (j in 0 until put.length()) { val p = put.getJSONArray(j); if (p.getString(0) !in frag) told("$name: \"${p.getString(0).take(40)}\" isn't there"); frag = frag.replaceFirst(p.getString(0), p.getString(1)) }; a.optJSONArray("vert")?.let { p -> vert = vert.replaceFirst(p.getString(0), p.getString(1)) }
      val one = JSONObject()
      try {
        val land = Land(gl, LandLook(vert, frag, text("land/places.json")), pictures, parts.type, null, { it.run() }); land.size(w, h, w / density, density)
        for ((what, sun, hour) in listOf(Triple("day", 20f, 12f), Triple("night", -20f, 1f))) {
          land.still = Land.Still(2, sun, 180f, moonEl = -10f, hour = hour, aurora = 0f, season = 0); var n = 0; val until = System.nanoTime() + 20_000_000_000; while (!(land.frame(n * 16.0, input, fb) && land.shown == 2) && System.nanoTime() < until) { n++; Thread.sleep(2) }
          repeat(24) { land.frame(n++ * 16.0, input, fb); if (it % 4 == 3) gl.finish() }; gl.on = true; gl.spent.clear(); repeat(24) { land.frame(n++ * 16.0, input, fb); if (land.frostReady()) land.frost(sheet, sheetFb, 26f, 5f); if (it % 4 == 3) gl.read() }; gl.on = false
          one.put(what, JSONObject().also { r -> for ((k, l) in gl.spent) r.put(k, Math.round(l.sorted()[l.size / 2] * 100) / 100.0) }); one.put("error", gl.getError())
        }
      } catch (e: Exception) { one.put("failed", e.toString().take(300)) }
      out.put(name, one); told("$name $one")
    }
    EGL14.eglMakeCurrent(d, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT); EGL14.eglDestroyContext(d, x); told("RESULTS $out")
  }.start()
}
