package dev.aven2.core

import org.json.JSONArray
import org.json.JSONObject

/**
 * Android's side of the problem log, the part with no Android in it (tested on a plain JVM, ProblemRulesTest). An entry
 * has the shape src/engine/problemLog.ts reads. It is built only from class names, method names, files and line
 * numbers: an exception's message is never looked at, so nothing he typed or logged can get in.
 */
object ProblemRules {
  const val MAX_ENTRIES = 40
  const val MAX_FRAMES = 20
  const val MAX_CHARS = 4000
  private val SOURCE = Regex("""[\w.-]{1,80}\.(kt|java)""")

  /** The entry as saved: frames go from the far end until it fits. */
  fun text(e: JSONObject): String {
    var out = e.toString()
    val frames = e.getJSONArray("frames")
    while (out.length > MAX_CHARS && frames.length() > 0) {
      frames.remove(frames.length() - 1)
      out = e.toString()
    }
    return out
  }

  fun frame(className: String, method: String, file: String?, line: Int): String {
    // a file name is set by whoever made the error: only the shape of a source file is kept
    val source = file?.takeIf { SOURCE.matches(it) }
    val at = if (source == null) "Unknown Source" else if (line > 0) "$source:$line" else source
    return "${"$className.$method".takeLast(120)} ($at)"
  }

  /** The deepest cause says what really failed; its class and where it was thrown. */
  fun thrown(t: Throwable, where: String, kind: String, at: Long): JSONObject {
    var root = t
    var depth = 0
    while (depth++ < 10) root = root.cause?.takeIf { it !== root } ?: break
    val frames = root.stackTrace.take(MAX_FRAMES).map { frame(it.className, it.methodName, it.fileName, it.lineNumber) }
    return entry(kind, where, root.javaClass.name.take(120), frames, at)
  }

  fun entry(kind: String, where: String, name: String?, frames: List<String>, at: Long): JSONObject =
    JSONObject().put("t", at).put("last", at).put("n", 1).put("kind", kind).put("where", where)
      .put("frames", JSONArray(frames)).also { if (name != null) it.put("name", name) }

  private val TRACE = Regex("""^\s*at ([\w$.<>-]+)\((?:([\w.-]+?)(?::(\d+))?|Native method)\)""")

  /** The main thread's Java frames out of Android's "not responding" trace; every other line of it is left behind. */
  fun mainFrames(lines: Sequence<String>): List<String> {
    val out = ArrayList<String>()
    var main = false
    for (l in lines) {
      if (l.startsWith("\"")) { if (main) break; main = l.startsWith("\"main\"") }
      if (!main) continue
      val m = TRACE.find(l) ?: continue
      val (name, file, row) = m.destructured
      out += "${name.takeLast(120)} (${if (file.isEmpty()) "Native Method" else if (row.isEmpty()) file else "$file:$row"})"
      if (out.size >= MAX_FRAMES) break
    }
    return out
  }

  /** The same problem has the same file name, so a repeat only counts up. */
  fun file(e: JSONObject): String {
    val frames = e.getJSONArray("frames")
    val key = listOf(e.getString("kind"), e.getString("where"), e.optString("name")) + (0 until minOf(4, frames.length())).map { frames.getString(it) }
    return "a-%08x.json".format(key.joinToString("|").hashCode())
  }

  /** The new entry, counted on top of what the file held before (anything unreadable is written over). */
  fun merged(old: String?, new: JSONObject): JSONObject {
    val had = try { old?.let { JSONObject(it) } } catch (_: Exception) { null } ?: return new
    val first = had.optLong("t", 0)
    if (first > 0) new.put("t", minOf(first, new.getLong("t")))
    return new.put("last", maxOf(had.optLong("last", 0), new.getLong("last"))).put("n", had.optInt("n", 0) + 1)
  }
}
