package dev.aven2.home.phone

import dev.aven2.home.land.Program
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.File
import java.util.concurrent.Executor

/** The graphics chip's finished programs, kept between openings. chip: the chip and its driver, so another one never gets them. */
internal class ProgramStore(root: File, chip: String, source: String, private val worker: Executor) : Program.Store {
  private val dir = File(root, "%08x%08x".format(chip.hashCode(), source.hashCode()))
  init { worker.execute { root.listFiles()?.forEach { if (it != dir) it.deleteRecursively() } } }   // of an older version, or an older driver
  private fun file(key: String) = File(dir, "%08x.bin".format(key.hashCode()))
  override fun get(key: String): Pair<Int, ByteArray>? = try {
    DataInputStream(file(key).inputStream().buffered()).use { val f = it.readInt(); val b = ByteArray(it.readInt()); it.readFully(b); f to b }
  } catch (e: Exception) { null }
  override fun put(key: String, format: Int, bytes: ByteArray) = worker.execute {
    try { dir.mkdirs(); val t = File(dir, "${file(key).name}.new"); DataOutputStream(t.outputStream().buffered()).use { it.writeInt(format); it.writeInt(bytes.size); it.write(bytes) }; t.renameTo(file(key)) } catch (e: Exception) { }
  }
}
