package dev.aven2.home.land

import android.opengl.GLES30 as G
import java.nio.Buffer
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** The phone's own graphics chip. */
class GlesGl : Gl {
  private val i1 = IntArray(1)
  private val binaries by lazy { G.glGetIntegerv(G.GL_NUM_PROGRAM_BINARY_FORMATS, i1, 0); i1[0] > 0 }
  override fun getString(name: Int): String = G.glGetString(name) ?: ""
  override fun getError() = G.glGetError()
  override fun createShader(type: Int) = G.glCreateShader(type)
  override fun shaderSource(s: Int, src: String) = G.glShaderSource(s, src)
  override fun compileShader(s: Int) = G.glCompileShader(s)
  override fun shaderLog(s: Int): String = G.glGetShaderInfoLog(s) ?: ""
  override fun deleteShader(s: Int) = G.glDeleteShader(s)
  override fun createProgram(): Int = G.glCreateProgram().also { G.glProgramParameteri(it, G.GL_PROGRAM_BINARY_RETRIEVABLE_HINT, 1) }
  override fun attachShader(p: Int, s: Int) = G.glAttachShader(p, s)
  override fun linkProgram(p: Int) = G.glLinkProgram(p)
  override fun programi(p: Int, name: Int): Int { G.glGetProgramiv(p, name, i1, 0); return i1[0] }
  override fun programLog(p: Int): String = G.glGetProgramInfoLog(p) ?: ""
  override fun deleteProgram(p: Int) = G.glDeleteProgram(p)
  override fun useProgram(p: Int) = G.glUseProgram(p)
  override fun programBinary(p: Int): Pair<Int, ByteArray>? {
    if (!binaries) return null
    val n = programi(p, G.GL_PROGRAM_BINARY_LENGTH); if (n <= 0) return null
    val buf = ByteBuffer.allocateDirect(n).order(ByteOrder.nativeOrder()); val len = IntArray(1); val fmt = IntArray(1)
    G.glGetProgramBinary(p, n, len, 0, fmt, 0, buf); if (G.glGetError() != 0 || len[0] <= 0) return null
    return fmt[0] to ByteArray(len[0]).also { buf.get(it) }
  }
  override fun loadProgramBinary(p: Int, format: Int, bytes: ByteArray) {
    val b = ByteBuffer.allocateDirect(bytes.size).order(ByteOrder.nativeOrder()); b.put(bytes); b.position(0); G.glProgramBinary(p, format, b, bytes.size)
  }
  override fun uniformLocation(p: Int, name: String) = G.glGetUniformLocation(p, name)
  override fun uniform1i(l: Int, v: Int) = G.glUniform1i(l, v)
  override fun uniform1fv(l: Int, n: Int, v: FloatArray) = G.glUniform1fv(l, n, v, 0)
  override fun uniform2fv(l: Int, n: Int, v: FloatArray) = G.glUniform2fv(l, n, v, 0)
  override fun uniform3fv(l: Int, n: Int, v: FloatArray) = G.glUniform3fv(l, n, v, 0)
  override fun uniform4fv(l: Int, n: Int, v: FloatArray) = G.glUniform4fv(l, n, v, 0)
  override fun genTexture(): Int { G.glGenTextures(1, i1, 0); return i1[0] }
  override fun deleteTexture(t: Int) { i1[0] = t; G.glDeleteTextures(1, i1, 0) }
  override fun activeTexture(unit: Int) = G.glActiveTexture(G.GL_TEXTURE0 + unit)
  override fun bindTexture(target: Int, t: Int) = G.glBindTexture(target, t)
  override fun texParameteri(target: Int, name: Int, v: Int) = G.glTexParameteri(target, name, v)
  override fun texStorage2D(target: Int, levels: Int, format: Int, w: Int, h: Int) = G.glTexStorage2D(target, levels, format, w, h)
  override fun texStorage3D(target: Int, levels: Int, format: Int, w: Int, h: Int, d: Int) = G.glTexStorage3D(target, levels, format, w, h, d)
  override fun texSubImage2D(target: Int, x: Int, y: Int, w: Int, h: Int, format: Int, type: Int, data: Buffer) = G.glTexSubImage2D(target, 0, x, y, w, h, format, type, data)
  override fun texSubImage3D(target: Int, x: Int, y: Int, z: Int, w: Int, h: Int, d: Int, format: Int, type: Int, data: Buffer) = G.glTexSubImage3D(target, 0, x, y, z, w, h, d, format, type, data)
  override fun generateMipmap(target: Int) = G.glGenerateMipmap(target)
  override fun pixelStorei(name: Int, v: Int) = G.glPixelStorei(name, v)
  override fun genFramebuffer(): Int { G.glGenFramebuffers(1, i1, 0); return i1[0] }
  override fun deleteFramebuffer(f: Int) { i1[0] = f; G.glDeleteFramebuffers(1, i1, 0) }
  override fun bindFramebuffer(target: Int, f: Int) = G.glBindFramebuffer(target, f)
  override fun framebufferTexture2D(attachment: Int, t: Int) = G.glFramebufferTexture2D(G.GL_FRAMEBUFFER, attachment, G.GL_TEXTURE_2D, t, 0)
  override fun checkFramebuffer() = G.glCheckFramebufferStatus(G.GL_FRAMEBUFFER)
  private val att = arrayOf(intArrayOf(), intArrayOf(G.GL_COLOR_ATTACHMENT0), intArrayOf(G.GL_COLOR_ATTACHMENT0, G.GL_COLOR_ATTACHMENT1))
  private val back = intArrayOf(G.GL_COLOR)
  override fun drawBuffers(n: Int) = G.glDrawBuffers(n, att[n], 0)
  override fun discard(n: Int, screen: Boolean) = G.glInvalidateFramebuffer(G.GL_FRAMEBUFFER, n, if (screen) back else att[n], 0)
  override fun viewport(x: Int, y: Int, w: Int, h: Int) = G.glViewport(x, y, w, h)
  override fun only(x: Int, y: Int, w: Int, h: Int) { G.glEnable(G.GL_SCISSOR_TEST); G.glScissor(x, y, w, h) }
  override fun all() = G.glDisable(G.GL_SCISSOR_TEST)
  override fun clear(r: Float, g: Float, b: Float, a: Float) { G.glClearColor(r, g, b, a); G.glClear(G.GL_COLOR_BUFFER_BIT) }
  override fun genVertexArray(): Int { G.glGenVertexArrays(1, i1, 0); return i1[0] }
  override fun bindVertexArray(v: Int) = G.glBindVertexArray(v)
  override fun genBuffer(): Int { G.glGenBuffers(1, i1, 0); return i1[0] }
  override fun bindBuffer(target: Int, b: Int) = G.glBindBuffer(target, b)
  override fun bufferData(target: Int, size: Int, data: Buffer, usage: Int) = G.glBufferData(target, size, data, usage)
  override fun vertexFloats(index: Int, size: Int, stride: Int, offset: Int) { G.glEnableVertexAttribArray(index); G.glVertexAttribPointer(index, size, G.GL_FLOAT, false, stride, offset) }
  override fun drawTriangles(count: Int) = G.glDrawArrays(G.GL_TRIANGLES, 0, count)
  override fun drawIndexed(count: Int) = G.glDrawElements(G.GL_TRIANGLES, count, G.GL_UNSIGNED_SHORT, 0)
  override fun blendMax(on: Boolean) { if (on) { G.glEnable(G.GL_BLEND); G.glBlendEquation(G.GL_MAX) } else { G.glDisable(G.GL_BLEND); G.glBlendEquation(G.GL_FUNC_ADD) } }
  override fun fence(): Long = G.glFenceSync(G.GL_SYNC_GPU_COMMANDS_COMPLETE, 0)
  override fun passed(f: Long) = G.glClientWaitSync(f, 0, 0) != G.GL_TIMEOUT_EXPIRED
  override fun deleteFence(f: Long) = G.glDeleteSync(f)
  override fun flush() = G.glFlush()
  override fun finish() = G.glFinish()
  override fun readPixels(x: Int, y: Int, w: Int, h: Int, into: ByteBuffer) = G.glReadPixels(x, y, w, h, G.GL_RGBA, G.GL_UNSIGNED_BYTE, into)
}
