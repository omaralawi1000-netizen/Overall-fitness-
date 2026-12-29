package dev.aven2.home.lab

import dev.aven2.home.land.Gl
import org.lwjgl.egl.EGL
import org.lwjgl.egl.EGL14.*
import org.lwjgl.opengles.GLES
import org.lwjgl.opengles.GLES30 as G
import org.lwjgl.system.Configuration
import org.lwjgl.system.MemoryUtil
import java.nio.Buffer
import java.nio.ByteBuffer

/** The same graphics calls as on the phone, on a Linux computer without a graphics chip: Mesa's OpenGL ES (packages libegl-mesa0 and libgles2). */
class DeskGl : Gl {
  init {
    Configuration.EGL_LIBRARY_NAME.set("libEGL.so.1"); Configuration.OPENGLES_LIBRARY_NAME.set("libGLESv2.so.2"); Configuration.OPENGLES_EXPLICIT_INIT.set(true)
    val d = eglGetDisplay(EGL_DEFAULT_DISPLAY)   // (EGL_PLATFORM=surfaceless: no window)
    val a = IntArray(1); check(eglInitialize(d, a, IntArray(1))) { "no display ${Integer.toHexString(eglGetError())}" }
    EGL.createDisplayCapabilities(d); eglBindAPI(EGL_OPENGL_ES_API)
    val cfg = MemoryUtil.memAllocPointer(1); check(eglChooseConfig(d, intArrayOf(EGL_SURFACE_TYPE, EGL_PBUFFER_BIT, EGL_RENDERABLE_TYPE, 0x40, EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_NONE), cfg, a))
    val c = eglCreateContext(d, cfg[0], EGL_NO_CONTEXT, intArrayOf(0x3098, 3, EGL_NONE)); val s = eglCreatePbufferSurface(d, cfg[0], intArrayOf(EGL_WIDTH, 16, EGL_HEIGHT, 16, EGL_NONE))
    check(eglMakeCurrent(d, s, s, c)) { "no context ${Integer.toHexString(eglGetError())}" }
    GLES.create(); GLES.createCapabilities()
  }
  /** How long each pass took here, by its size (-Dclock). Only good for comparing one way of drawing with another: a graphics chip counts differently. */
  val spent = java.util.TreeMap<String, ArrayList<Double>>(); private val timed = System.getProperty("clock") != null; private var size = ""
  private fun began(): Long { if (!timed) return 0; G.glFinish(); return System.nanoTime() }
  private fun ended(what: String, t: Long) { if (timed) { G.glFinish(); spent.getOrPut(what) { ArrayList() }.add((System.nanoTime() - t) / 1e6) } }
  override fun getString(name: Int) = G.glGetString(name) ?: ""
  override fun getError() = G.glGetError()
  override fun createShader(type: Int) = G.glCreateShader(type)
  override fun shaderSource(s: Int, src: String) = G.glShaderSource(s, src)
  override fun compileShader(s: Int) = G.glCompileShader(s)
  override fun shaderLog(s: Int) = G.glGetShaderInfoLog(s)
  override fun deleteShader(s: Int) = G.glDeleteShader(s)
  override fun createProgram() = G.glCreateProgram()
  override fun attachShader(p: Int, s: Int) = G.glAttachShader(p, s)
  override fun linkProgram(p: Int) = G.glLinkProgram(p)
  override fun programi(p: Int, name: Int) = G.glGetProgrami(p, name)
  override fun programLog(p: Int) = G.glGetProgramInfoLog(p)
  override fun deleteProgram(p: Int) = G.glDeleteProgram(p)
  override fun useProgram(p: Int) = G.glUseProgram(p)
  override fun programBinary(p: Int): Pair<Int, ByteArray>? = null
  override fun loadProgramBinary(p: Int, format: Int, bytes: ByteArray) = Unit
  override fun uniformLocation(p: Int, name: String) = G.glGetUniformLocation(p, name)
  override fun uniform1i(l: Int, v: Int) = G.glUniform1i(l, v)
  override fun uniform1fv(l: Int, n: Int, v: FloatArray) = G.glUniform1fv(l, v.copyOf(n))
  override fun uniform2fv(l: Int, n: Int, v: FloatArray) = G.glUniform2fv(l, v.copyOf(n * 2))
  override fun uniform3fv(l: Int, n: Int, v: FloatArray) = G.glUniform3fv(l, v.copyOf(n * 3))
  override fun uniform4fv(l: Int, n: Int, v: FloatArray) = G.glUniform4fv(l, v.copyOf(n * 4))
  override fun genTexture() = G.glGenTextures()
  override fun deleteTexture(t: Int) = G.glDeleteTextures(t)
  override fun activeTexture(unit: Int) = G.glActiveTexture(G.GL_TEXTURE0 + unit)
  override fun bindTexture(target: Int, t: Int) = G.glBindTexture(target, t)
  override fun texParameteri(target: Int, name: Int, v: Int) = G.glTexParameteri(target, name, v)
  override fun texStorage2D(target: Int, levels: Int, format: Int, w: Int, h: Int) = G.glTexStorage2D(target, levels, format, w, h)
  override fun texStorage3D(target: Int, levels: Int, format: Int, w: Int, h: Int, d: Int) = G.glTexStorage3D(target, levels, format, w, h, d)
  override fun texSubImage2D(target: Int, x: Int, y: Int, w: Int, h: Int, format: Int, type: Int, data: Buffer) = G.glTexSubImage2D(target, 0, x, y, w, h, format, type, data as ByteBuffer)
  override fun texSubImage3D(target: Int, x: Int, y: Int, z: Int, w: Int, h: Int, d: Int, format: Int, type: Int, data: Buffer) = G.glTexSubImage3D(target, 0, x, y, z, w, h, d, format, type, data as ByteBuffer)
  override fun generateMipmap(target: Int) { val t = began(); G.glGenerateMipmap(target); ended("$size smaller ones", t) }
  override fun pixelStorei(name: Int, v: Int) = G.glPixelStorei(name, v)
  override fun genFramebuffer() = G.glGenFramebuffers()
  override fun deleteFramebuffer(f: Int) = G.glDeleteFramebuffers(f)
  override fun bindFramebuffer(target: Int, f: Int) = G.glBindFramebuffer(target, f)
  override fun framebufferTexture2D(attachment: Int, t: Int) = G.glFramebufferTexture2D(G.GL_FRAMEBUFFER, attachment, G.GL_TEXTURE_2D, t, 0)
  override fun checkFramebuffer() = G.glCheckFramebufferStatus(G.GL_FRAMEBUFFER)
  override fun drawBuffers(n: Int) = G.glDrawBuffers(IntArray(n) { G.GL_COLOR_ATTACHMENT0 + it })
  override fun discard(n: Int, screen: Boolean) = Unit
  override fun viewport(x: Int, y: Int, w: Int, h: Int) { size = "${w}x$h"; G.glViewport(x, y, w, h) }
  override fun only(x: Int, y: Int, w: Int, h: Int) { G.glEnable(G.GL_SCISSOR_TEST); G.glScissor(x, y, w, h) }
  override fun all() = G.glDisable(G.GL_SCISSOR_TEST)
  override fun clear(r: Float, g: Float, b: Float, a: Float) { G.glClearColor(r, g, b, a); G.glClear(G.GL_COLOR_BUFFER_BIT) }
  override fun genVertexArray() = G.glGenVertexArrays()
  override fun bindVertexArray(v: Int) = G.glBindVertexArray(v)
  override fun genBuffer() = G.glGenBuffers()
  override fun bindBuffer(target: Int, b: Int) = G.glBindBuffer(target, b)
  override fun bufferData(target: Int, size: Int, data: Buffer, usage: Int) = G.glBufferData(target, data as ByteBuffer, usage)
  override fun vertexFloats(index: Int, size: Int, stride: Int, offset: Int) { G.glEnableVertexAttribArray(index); G.glVertexAttribPointer(index, size, G.GL_FLOAT, false, stride, offset.toLong()) }
  override fun drawTriangles(count: Int) { val t = began(); G.glDrawArrays(G.GL_TRIANGLES, 0, count); ended(size, t) }
  override fun drawIndexed(count: Int) = G.glDrawElements(G.GL_TRIANGLES, count, G.GL_UNSIGNED_SHORT, 0L)
  override fun blendMax(on: Boolean) { if (on) { G.glEnable(G.GL_BLEND); G.glBlendEquation(G.GL_MAX) } else { G.glDisable(G.GL_BLEND); G.glBlendEquation(G.GL_FUNC_ADD) } }
  override fun fence() = G.glFenceSync(G.GL_SYNC_GPU_COMMANDS_COMPLETE, 0)
  override fun passed(f: Long) = G.glClientWaitSync(f, 0, 0) != G.GL_TIMEOUT_EXPIRED
  override fun deleteFence(f: Long) = G.glDeleteSync(f)
  override fun flush() = G.glFlush()
  override fun finish() = G.glFinish()
  override fun readPixels(x: Int, y: Int, w: Int, h: Int, into: ByteBuffer) = G.glReadPixels(x, y, w, h, G.GL_RGBA, G.GL_UNSIGNED_BYTE, into)
}
