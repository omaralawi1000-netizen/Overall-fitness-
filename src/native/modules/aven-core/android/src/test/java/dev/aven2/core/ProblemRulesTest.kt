package dev.aven2.core

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class ProblemRulesTest {
  private fun failure(message: String): Throwable {
    val root = IllegalStateException(message)
    root.stackTrace = arrayOf(
      StackTraceElement("dev.aven2.core.Core", "handle", "Core.kt", 72),
      StackTraceElement("dev.aven2.core.CoreReceiver", "onReceive", "Receivers.kt", 28),
    )
    return RuntimeException("wrapper: $message", root)
  }

  /** The very entry tests/engine/problem-log.test.ts reads, so the two sides can't drift apart. */
  @Test fun entryIsTheShapeTheAppReads() {
    val made = ProblemRules.thrown(failure("82.4 kg"), "workout-core", "crash", 1_800_000_000_000)
    val want = JSONObject(javaClass.getResource("/problem-entry.json")!!.readText())
    assertEquals(want.keys().asSequence().toSet(), made.keys().asSequence().toSet())
    for (k in want.keys()) assertEquals(k, want.get(k).toString(), made.get(k).toString())
  }

  @Test fun noMessageGetsIn() {
    assertFalse(ProblemRules.thrown(failure("my knee hurts"), "android", "error", 1).toString().contains("knee"))
  }

  @Test fun aMadeUpFileNameIsNotKept() {
    assertEquals("a.B.c (Unknown Source)", ProblemRules.frame("a.B", "c", "/sdcard/knee 82kg.txt", 3))
  }

  @Test fun aRepeatCountsUpInOneFile() {
    val a = ProblemRules.thrown(failure("a"), "android", "crash", 10)
    val b = ProblemRules.thrown(failure("b"), "android", "crash", 20)
    assertEquals(ProblemRules.file(a), ProblemRules.file(b))
    val both = ProblemRules.merged(a.toString(), b)
    assertEquals(listOf(10L, 20L, 2L), listOf(both.getLong("t"), both.getLong("last"), both.getLong("n")))
    assertEquals(1, ProblemRules.merged("{half", ProblemRules.thrown(failure("c"), "android", "crash", 30)).getInt("n"))
  }

  @Test fun aSavedEntryStaysSmall() {
    val long = ProblemRules.entry("crash", "android", "x.Error", List(20) { "${"n".repeat(400)} (A.kt:1)" }, 1)
    assert(ProblemRules.text(long).length <= ProblemRules.MAX_CHARS)
  }

  @Test fun onlyTheMainThreadsFramesOfAFreeze() {
    val trace = """
      |Cmd line: dev.aven2.app
      |"main" prio=5 tid=1 Sleeping
      |  | group="main" sCount=1
      |  at java.lang.Thread.sleep(Native method)
      |  - sleeping on <0x0> (a secret)
      |  at dev.aven2.core.Core.handle(Core.kt:72)
      |"other" prio=5 tid=2
      |  at dev.aven2.core.Store.save(Store.kt:1)
    """.trimMargin()
    assertEquals(listOf("java.lang.Thread.sleep (Native Method)", "dev.aven2.core.Core.handle (Core.kt:72)"), ProblemRules.mainFrames(trace.lineSequence()))
  }
}
