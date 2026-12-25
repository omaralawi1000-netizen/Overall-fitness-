package dev.aven2.home.land

import java.nio.Buffer
import java.nio.ByteBuffer

/**
 * The few calls the land makes to the graphics chip. On the phone they go to OpenGL ES 3.0 (GlesGl); in tests on a computer
 * to another build of the same thing, so the same land can be drawn without a phone and laid beside the sketch.
 */
interface Gl {
  fun getString(name: Int): String
  fun getError(): Int
  fun createShader(type: Int): Int
  fun shaderSource(s: Int, src: String)
  fun compileShader(s: Int)
  fun shaderLog(s: Int): String
  fun deleteShader(s: Int)
  fun createProgram(): Int
  fun attachShader(p: Int, s: Int)
  fun linkProgram(p: Int)
  fun programi(p: Int, name: Int): Int
  fun programLog(p: Int): String
  fun deleteProgram(p: Int)
  fun useProgram(p: Int)
  /** The finished program as the chip keeps it (format, bytes), or null where it can't be asked for. */
  fun programBinary(p: Int): Pair<Int, ByteArray>?
  fun loadProgramBinary(p: Int, format: Int, bytes: ByteArray)
  fun uniformLocation(p: Int, name: String): Int
  fun uniform1i(l: Int, v: Int)
  fun uniform1fv(l: Int, n: Int, v: FloatArray)
  fun uniform2fv(l: Int, n: Int, v: FloatArray)
  fun uniform3fv(l: Int, n: Int, v: FloatArray)
  fun uniform4fv(l: Int, n: Int, v: FloatArray)
  fun genTexture(): Int
  fun deleteTexture(t: Int)
  fun activeTexture(unit: Int)
  fun bindTexture(target: Int, t: Int)
  fun texParameteri(target: Int, name: Int, v: Int)
  fun texStorage2D(target: Int, levels: Int, format: Int, w: Int, h: Int)
  fun texStorage3D(target: Int, levels: Int, format: Int, w: Int, h: Int, d: Int)
  fun texSubImage2D(target: Int, x: Int, y: Int, w: Int, h: Int, format: Int, type: Int, data: Buffer)
  fun texSubImage3D(target: Int, x: Int, y: Int, z: Int, w: Int, h: Int, d: Int, format: Int, type: Int, data: Buffer)
  fun generateMipmap(target: Int)
  fun pixelStorei(name: Int, v: Int)
  fun genFramebuffer(): Int
  fun deleteFramebuffer(f: Int)
  fun bindFramebuffer(target: Int, f: Int)
  fun framebufferTexture2D(attachment: Int, t: Int)
  fun checkFramebuffer(): Int
  fun drawBuffers(n: Int)
  /** What these attachments held is not needed any more: on a phone's chip it saves loading them back. */
  fun discard(n: Int, screen: Boolean)
  fun viewport(x: Int, y: Int, w: Int, h: Int)
  /** Only this part of the picture may be drawn on, from its lower left; without numbers: all of it again. */
  fun only(x: Int, y: Int, w: Int, h: Int)
  fun all()
  fun clear(r: Float, g: Float, b: Float, a: Float)
  fun genVertexArray(): Int
  fun bindVertexArray(v: Int)
  fun genBuffer(): Int
  fun bindBuffer(target: Int, b: Int)
  fun bufferData(target: Int, size: Int, data: Buffer, usage: Int)
  fun vertexFloats(index: Int, size: Int, stride: Int, offset: Int)
  fun drawTriangles(count: Int)
  fun drawIndexed(count: Int)
  /** true: where two things overlap the stronger one wins. */
  fun blendMax(on: Boolean)
  fun fence(): Long
  /** Has the chip come past this fence? */
  fun passed(f: Long): Boolean
  fun deleteFence(f: Long)
  fun flush()
  fun finish()
  fun readPixels(x: Int, y: Int, w: Int, h: Int, into: ByteBuffer)

  companion object {
    const val EXTENSIONS = 0x1F03; const val RENDERER = 0x1F01; const val VERSION = 0x1F02
    const val VERTEX_SHADER = 0x8B31; const val FRAGMENT_SHADER = 0x8B30
    const val LINK_STATUS = 0x8B82; const val COMPLETION = 0x91B1
    const val TEX2D = 0x0DE1; const val TEX_ARRAY = 0x8C1A
    const val MIN_FILTER = 0x2801; const val MAG_FILTER = 0x2800; const val WRAP_S = 0x2802; const val WRAP_T = 0x2803
    const val NEAREST = 0x2600; const val LINEAR = 0x2601; const val LINEAR_MIPMAP_LINEAR = 0x2703
    const val REPEAT = 0x2901; const val CLAMP = 0x812F; const val MIRROR = 0x8370
    const val RGBA8 = 0x8058; const val RGBA16F = 0x881A; const val RG16F = 0x822F; const val R8 = 0x8229; const val RG8 = 0x822B
    const val RGBA = 0x1908; const val RED = 0x1903; const val RG = 0x8227; const val UNSIGNED_BYTE = 0x1401
    const val FRAMEBUFFER = 0x8D40; const val COLOR0 = 0x8CE0; const val COMPLETE = 0x8CD5
    const val ARRAY_BUFFER = 0x8892; const val ELEMENT_BUFFER = 0x8893; const val DYNAMIC_DRAW = 0x88E8
    const val UNPACK_ALIGNMENT = 0x0CF5
  }
}
