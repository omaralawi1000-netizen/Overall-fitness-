package dev.aven2.watch

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** Every exercise Aven knows has a word that stands still in the Now Bar with its set number. */
class NamesTest {
    private val ids = listOf("exercises.ts", "exercises-more.ts").flatMap { f ->
        Regex("""^  \['([a-z0-9-]+)', '([^']+)', '([^']+)'""", RegexOption.MULTILINE).findAll(File(System.getProperty("aven.repo"), "src/engine/data/$f").readText()).map { Triple(it.groupValues[1], it.groupValues[2], it.groupValues[3]) }.toList()
    }

    @Test fun `the whole catalogue, in both languages`() {
        assertTrue("the catalogue was read", ids.size > 150)
        for ((id, en, da) in ids) for ((lang, name) in listOf("en" to en, "da" to da)) {
            val w = Names.word(id, "", lang)
            assertNotNull("$name ($id) has no short word", w)
            assertTrue("$w is too long for $name", w!!.length in 2..Names.WORD)
        }
    }

    @Test fun `the ones he does say what they are`() {
        val want = mapOf("bench-press" to "Bench Bænk", "barbell-row" to "Row Ro", "lat-pulldown" to "Lats Lats", "deadlift" to "Dead Død", "romanian-deadlift" to "RDL RDL", "overhead-press" to "OHP OHP",
            "leg-press" to "Press Pres", "leg-press-calf-raise" to "Calf Læg", "lateral-raise" to "Raise Løft", "back-squat" to "Squat Squat", "bulgarian-split-squat" to "Split Split", "db-pullover" to "Pull Træk",
            "hanging-leg-raise" to "Legs Ben", "crunch" to "Abs Mave", "treadmill" to "Run Løb", "rowing-machine" to "Row Ro", "tricep-pushdown" to "Tri Tri", "hip-thrust" to "Hip Hofte", "chin-up" to "Chin Chin")
        for ((id, w) in want) assertEquals(id, w, "${Names.word(id, "", "en")} ${Names.word(id, "", "da")}")
    }

    @Test fun `his own exercise takes a short word from its name, or none`() {
        assertEquals("Zottm", Names.word("x1", "Zottm hold", "en"))
        assertEquals(null, Names.word("x2", "Zercherløft", "da"))
    }
}
