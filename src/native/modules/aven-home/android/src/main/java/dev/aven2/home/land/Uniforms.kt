package dev.aven2.home.land

/**
 * What the shaders are told, kept by name. Each program is handed only what has changed since it last drew.
 * A value counted in the screen's own pixels carries which of its parts those are, so the pass that draws the place with
 * fewer pixels gets them smaller.
 */
class Uniforms {
  class Slot(val name: String, val id: Int) {
    var v = FloatArray(0); var comps = 0; var isInt = false
    val px: BooleanArray? = PIXELS[name]
  }
  private val byName = HashMap<String, Slot>(256)
  val slots = ArrayList<Slot>(256)

  operator fun get(name: String): Slot = byName.getOrPut(name) { Slot(name, slots.size).also { slots.add(it) } }
  private fun room(name: String, comps: Int, n: Int): Slot { val s = get(name); if (s.v.size != n) s.v = FloatArray(n); s.comps = comps; return s }

  fun i(name: String, v: Int) { val s = room(name, 1, 1); s.isInt = true; s.v[0] = v.toFloat() }
  fun f(name: String, a: Float) { room(name, 1, 1).v[0] = a }
  fun f(name: String, a: Float, b: Float) { val v = room(name, 2, 2).v; v[0] = a; v[1] = b }
  fun f(name: String, a: Float, b: Float, c: Float) { val v = room(name, 3, 3).v; v[0] = a; v[1] = b; v[2] = c }
  fun f(name: String, a: Float, b: Float, c: Float, d: Float) { val v = room(name, 4, 4).v; v[0] = a; v[1] = b; v[2] = c; v[3] = d }
  fun f3(name: String, a: FloatArray) = f(name, a[0], a[1], a[2])
  fun fv(name: String, comps: Int, a: FloatArray) { System.arraycopy(a, 0, room(name, comps, a.size).v, 0, a.size) }

  /** For comparing with the sketch. */
  internal fun told(name: String): FloatArray? = byName[name]?.v

  companion object {
    private fun m(vararg on: Int) = BooleanArray(on.size) { on[it] == 1 }
    private val PIXELS = mapOf(
      "uSnA" to m(0, 0, 1, 1), "uSnB" to m(0, 0, 1, 1), "uSnW" to m(1, 1, 1, 1), "uMir" to m(1, 0, 0), "uHk" to m(1, 1, 1, 1), "uHq" to m(1, 1, 1, 1),
      "uInkE" to m(1, 1), "uNumBox" to m(1, 1), "uNumA" to m(0, 0, 1, 1), "uNumB" to m(0, 0, 1, 1), "uNumF" to m(0, 1, 1, 0), "uNumFy" to m(1),
      "uNumW" to m(1, 1, 1), "uNumR" to m(1, 1, 1, 1), "uPst" to m(0, 1, 1, 1), "uPsk" to m(0, 0, 1, 0), "uRip" to m(1, 1, 0, 0),
    )
  }
}

/** One shader program, and what it was last told. */
class Program(private val gl: Gl, val key: String, vs: String, fs: String, private val store: Store?) {
  /** Where finished programs are kept between openings: the chip needs seconds to make one, and a moment to take one back. */
  interface Store { fun get(key: String): Pair<Int, ByteArray>?; fun put(key: String, format: Int, bytes: ByteArray) }

  var id = 0; private set
  var ok = false; private set
  var fromStore = false; private set
  private var had = arrayOfNulls<FloatArray>(0)
  private var loc = IntArray(0)
  private var tmp = FloatArray(16)
  private val shaders = IntArray(2)

  init {
    val kept = store?.get(key)
    if (kept != null) {
      id = gl.createProgram(); gl.loadProgramBinary(id, kept.first, kept.second)
      if (gl.programi(id, Gl.LINK_STATUS) != 0) { ok = true; fromStore = true } else { gl.deleteProgram(id); while (gl.getError() != 0) Unit }
    }
    if (!ok) {
      id = gl.createProgram()
      shaders[0] = compile(Gl.VERTEX_SHADER, vs); shaders[1] = compile(Gl.FRAGMENT_SHADER, fs)
      gl.attachShader(id, shaders[0]); gl.attachShader(id, shaders[1]); gl.linkProgram(id)
    }
  }
  private fun compile(type: Int, src: String): Int { val s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s }

  /** Is it made? Never waits when the chip can say so itself (parallel): it is asked again later. */
  fun ready(parallel: Boolean): Boolean {
    if (ok) return true
    if (parallel && gl.programi(id, Gl.COMPLETION) == 0) return false
    if (gl.programi(id, Gl.LINK_STATUS) == 0) throw IllegalStateException("$key: ${gl.programLog(id)} ${shaders.joinToString(" ") { gl.shaderLog(it) }}".take(4000))
    ok = true; shaders.forEach { gl.deleteShader(it) }
    if (store != null) gl.programBinary(id)?.let { store.put(key, it.first, it.second) }
    return true
  }

  /** scale: how many pixels this pass draws for each of the screen's. */
  fun use(u: Uniforms, scale: Float) {
    gl.useProgram(id); val n = u.slots.size
    if (loc.size < n) { val from = loc.size; loc = loc.copyOf(n); had = had.copyOf(n); for (k in from until n) loc[k] = gl.uniformLocation(id, u.slots[k].name) }
    for (k in 0 until n) {
      val l = loc[k]; if (l < 0) continue
      val s = u.slots[k]; var v = s.v; if (v.isEmpty()) continue
      if (s.px != null && scale != 1f) { if (tmp.size < v.size) tmp = FloatArray(v.size); val m = s.px; for (i in v.indices) tmp[i] = if (m[i % m.size]) v[i] * scale else v[i]; v = tmp }
      val b = had[k]; val size = s.v.size
      if (b != null && b.size == size) { var same = true; for (i in 0 until size) if (b[i] != v[i]) { same = false; b[i] = v[i] }; if (same) continue } else had[k] = v.copyOf(size)
      if (s.isInt) gl.uniform1i(l, v[0].toInt())
      else when (s.comps) { 1 -> gl.uniform1fv(l, size, v); 2 -> gl.uniform2fv(l, size / 2, v); 3 -> gl.uniform3fv(l, size / 3, v); else -> gl.uniform4fv(l, size / 4, v) }
    }
  }
}
