package dev.aven2.home.land

import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * The big number, as a flat picture of its own at the screen's own pixels: each digit is cut out of its number's picture and
 * stands where the screen says. Kept until something about it changes. The land's shaders then lay it into the place.
 */
internal class NumberLayer(private val gl: Gl, private val type: Type, private val loader: PictureLoader) {
  private var texts = 0; private var tw = 0; private var th = 0; private val drawn = arrayOfNulls<NumText>(6)
  private var past = 0; private var pastOf: List<NumText> = emptyList(); private var pastN = 0
  var tex = 0; private set
  private var w = 0; private var h = 0; private var fb = 0; private var made = false; private var changed = true
  private val had = FloatArray(8 * 16 + 8); private var key = FloatArray(had.size)
  private var prog = 0; private var vao = 0; private var vb = 0; private var ib = 0; private var lC = 0; private var lW = 0; private var lT = 0
  private val verts = ByteBuffer.allocateDirect(16 * 4 * 24).order(ByteOrder.nativeOrder()); private val idx = ByteBuffer.allocateDirect(16 * 6 * 2).order(ByteOrder.nativeOrder())
  private val v2 = FloatArray(2); private val v1 = FloatArray(1)

  /** W, cap: the screen's width and the digits' height in points; d: pixels a point. */
  fun pictures(u: Uniforms, input: LandInput, width: Float, d: Float, s: Float) {
    val cap = input.layers.firstNotNullOfOrNull { it?.cap } ?: return
    val w = ceil(width * d).toInt(); val h = ceil(cap * 1.16f * d).toInt()
    if (texts == 0 || w != tw || h != th) {
      if (texts != 0) gl.deleteTexture(texts); texts = gl.genTexture(); tw = w; th = h; drawn.fill(null)
      gl.activeTexture(6); gl.bindTexture(Gl.TEX_ARRAY, texts); gl.texStorage3D(Gl.TEX_ARRAY, PictureLoader.levels(w, h), Gl.R8, w, h, 6); loader.params(Gl.TEX_ARRAY, Gl.LINEAR_MIPMAP_LINEAR, Gl.LINEAR, Gl.CLAMP, Gl.CLAMP)
    }
    gl.activeTexture(6); gl.bindTexture(Gl.TEX_ARRAY, texts); var fresh = false
    for (k in 0..5) { val t = input.layers[k] ?: continue; if (drawn[k] === t) continue
      drawn[k] = t; fresh = true; put(k, w, h, t.signs.map { Type.Sign(it.face, it.size * d, it.ch, it.x * d, it.y * d, it.stroke * d, it.r * d) }) }
    if (fresh) { gl.generateMipmap(Gl.TEX_ARRAY); changed = true }
    u.i("uNumT", 6); u.f("uNumBox", tw / d * s, th / d * s); u.f("uNumS", 1f)
  }
  private fun put(layer: Int, w: Int, h: Int, signs: List<Type.Sign>) { gl.pixelStorei(Gl.UNPACK_ALIGNMENT, 1); gl.texSubImage3D(Gl.TEX_ARRAY, 0, 0, layer, w, h, 1, Gl.RED, Gl.UNSIGNED_BYTE, type.draw(w, h, signs)); gl.pixelStorei(Gl.UNPACK_ALIGNMENT, 4) }

  /** The earlier numbers' pictures, small, one a frame. True when they are all there. */
  fun past(list: List<NumText>, unit: Int): Boolean {
    if (list !== pastOf) { if (past != 0) gl.deleteTexture(past); past = 0; pastOf = list; pastN = 0 }
    val cap = list.firstOrNull()?.cap ?: 4f; val w = ceil(cap * NumText.PAST_W).toInt(); val h = ceil(cap * NumText.PAST_H).toInt()
    gl.activeTexture(unit)
    if (past == 0) { past = gl.genTexture(); gl.bindTexture(Gl.TEX_ARRAY, past); gl.texStorage3D(Gl.TEX_ARRAY, PictureLoader.levels(w, w), Gl.R8, w, h, max(1, list.size)); loader.params(Gl.TEX_ARRAY, Gl.LINEAR_MIPMAP_LINEAR, Gl.LINEAR, Gl.CLAMP, Gl.CLAMP) }
    else gl.bindTexture(Gl.TEX_ARRAY, past)
    if (pastN < list.size) { put(pastN, w, h, list[pastN].signs); if (++pastN == list.size) gl.generateMipmap(Gl.TEX_ARRAY) }
    return pastN == list.size
  }

  /** e: how much there is of it. */
  fun draw(u: Uniforms, input: LandInput, cw: Int, s: Float, e: Float) {
    val a3 = u["uNumA"].v[3]; val boxH = u["uNumBox"].v[1]; val boxW = u["uNumBox"].v[0]
    val nw = (ceil((cw + 48 * s) / 32) * 32).toInt(); val nh = (ceil((44 * s + 1.9f * boxH) / 32) * 32).toInt(); val left = cw - nw; val top = (a3 - 44 * s).roundToInt()
    u.f("uNumR", left.toFloat(), top.toFloat(), nw.toFloat(), nh.toFloat()); val cut = min(input.stripCut - top, nh + 9f)
    key.fill(0f); key[0] = nw.toFloat(); key[1] = nh.toFloat(); key[2] = boxW; key[3] = boxH; key[4] = cut; key[5] = top.toFloat(); key[6] = input.stripN.toFloat(); key[7] = e; System.arraycopy(input.strips, 0, key, 8, input.stripN * 8)
    if (made && !changed && key.contentEquals(had)) return
    changed = false; made = true; key.copyInto(had)
    if (prog == 0) program()
    gl.activeTexture(14)
    if (tex == 0 || w != nw || h != nh) {
      if (tex != 0) { gl.deleteTexture(tex); gl.deleteFramebuffer(fb) }
      tex = gl.genTexture(); gl.bindTexture(Gl.TEX2D, tex); gl.texStorage2D(Gl.TEX2D, 8, Gl.R8, nw, nh); loader.params(Gl.TEX2D, Gl.LINEAR_MIPMAP_LINEAR, Gl.LINEAR, Gl.CLAMP, Gl.CLAMP)
      fb = gl.genFramebuffer(); gl.bindFramebuffer(Gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(Gl.COLOR0, tex); w = nw; h = nh
    } else { gl.bindTexture(Gl.TEX2D, tex); gl.bindFramebuffer(Gl.FRAMEBUFFER, fb) }
    gl.viewport(0, 0, nw, nh); gl.clear(0f, 0f, 0f, 0f)
    verts.clear(); idx.clear(); var n = 0; val q = input.strips
    for (k in 0 until input.stripN) { val o = k * 8; val a = q[o]; val b = q[o + 1]; if (b <= a || q[o + 3] - top >= nh) continue
      val x = q[o + 2] - left; val y0 = q[o + 3] - top; val y1 = q[o + 4] - top; val layer = q[o + 5]; val al = q[o + 6] * e; val wide = (b - a) * q[o + 7]
      for (c in 0..3) { val uu = c and 1; val vv = c shr 1; verts.putFloat(x + uu * wide).putFloat(if (vv == 1) y1 else y0).putFloat(al).putFloat((if (uu == 1) b else a) / boxW).putFloat(vv.toFloat()).putFloat(layer) }
      for (i in QUAD) idx.putShort((n * 4 + i).toShort()); n++ }
    if (n > 0) {
      verts.flip(); idx.flip(); gl.useProgram(prog); v2[0] = nw.toFloat(); v2[1] = nh.toFloat(); gl.uniform2fv(lW, 1, v2); gl.uniform1i(lT, 6); v1[0] = cut; gl.uniform1fv(lC, 1, v1)
      gl.bindVertexArray(vao); gl.bindBuffer(Gl.ARRAY_BUFFER, vb); gl.bufferData(Gl.ARRAY_BUFFER, verts.limit(), verts, Gl.DYNAMIC_DRAW); gl.bufferData(Gl.ELEMENT_BUFFER, idx.limit(), idx, Gl.DYNAMIC_DRAW)
      gl.blendMax(true); gl.drawIndexed(n * 6); gl.blendMax(false); gl.bindBuffer(Gl.ARRAY_BUFFER, 0)
    }
    gl.generateMipmap(Gl.TEX2D)
  }
  private fun program() {
    val p = gl.createProgram(); prog = p
    for ((t, src) in listOf(Gl.VERTEX_SHADER to VS, Gl.FRAGMENT_SHADER to FS)) { val sh = gl.createShader(t); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(p, sh) }
    gl.linkProgram(p); check(gl.programi(p, Gl.LINK_STATUS) != 0) { gl.programLog(p) }
    vao = gl.genVertexArray(); vb = gl.genBuffer(); ib = gl.genBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(Gl.ARRAY_BUFFER, vb); gl.bindBuffer(Gl.ELEMENT_BUFFER, ib)
    gl.vertexFloats(0, 3, 24, 0); gl.vertexFloats(1, 3, 24, 12); lC = gl.uniformLocation(p, "uC"); lW = gl.uniformLocation(p, "uWh"); lT = gl.uniformLocation(p, "uT")
  }

  private companion object {
    val QUAD = intArrayOf(0, 1, 2, 2, 1, 3)
    const val VS = """#version 300 es
layout(location = 0) in vec3 aP; layout(location = 1) in vec3 aT; uniform vec2 uWh; out float c; out highp vec3 t; void main() { c = aP.z; t = aT; gl_Position = vec4(aP.xy / uWh * 2.0 - 1.0, 0.0, 1.0); }"""
    const val FS = """#version 300 es
precision highp float; uniform highp sampler2DArray uT; in float c; in highp vec3 t; uniform float uC; out vec4 o;
void main() { float k = texture(uT, vec3(t.xy, max(t.z, 0.0))).r; o = vec4(c * (t.z < -0.5 ? 1.0 : k) * clamp((uC - gl_FragCoord.y) / 2.5, 0.0, 1.0)); }"""
  }
}
