package dev.aven2.watch

import android.app.AlarmManager
import android.app.Application
import android.app.NotificationManager
import android.content.Intent
import android.os.PowerManager
import android.os.SystemClock
import android.os.Vibrator
import androidx.wear.ongoing.OngoingActivity
import dev.aven2.core.Rules
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.Duration

/** The two of them through whole workouts: together, apart in the middle of a set, and back. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = Application::class)
class LiveTest {
    private val c get() = RuntimeEnvironment.getApplication()
    private lateinit var phone: Phone
    /** The watch's clock runs this much ahead of the phone's. */
    private var ahead = 700L
    private var together = true
    private var letter: ByteArray? = null
    private var letters = 0

    @Before fun set() {
        phone = Phone()
        together = true; letter = null; ahead = 700L; letters = 0
        Live.wallNow = { phone.wall.toLong() + ahead }
        Link.put = { _, b -> letter = b; letters++; if (together) meet() }
        Link.forget(); Bar.forget()
        shadowOf(c.getSystemService(PowerManager::class.java)).turnScreenOn(false)
        shadowOf(c.getSystemService(android.os.BatteryManager::class.java)).setIsCharging(false)
        shadowOf(c).grantPermissions(android.Manifest.permission.POST_NOTIFICATIONS)
    }
    @After fun back() { Live.wallNow = System::currentTimeMillis }

    /** Whatever letters lie there are read, both ways. */
    private fun meet() { letter?.let { phone.read(it) }; Live.take(c, JSONObject(phone.letter().toString())) }
    private fun tell() { if (together) meet() }
    /** Time passes; the watch's alarm goes off when its time comes, as Android would. */
    private fun pass(ms: Long) {
        val end = phone.mono + ms
        while (true) {
            val at = shadowOf(c.getSystemService(AlarmManager::class.java)).scheduledAlarms.minOfOrNull { it.triggerAtMs }?.let { phone.mono + (it - SystemClock.elapsedRealtime()) }
            if (at == null || at > end) break
            step(maxOf(0.0, at - phone.mono).toLong())
            shadowOf(c.getSystemService(AlarmManager::class.java)).scheduledAlarms.clear()
            Live.changed(c)
        }
        step((end - phone.mono).toLong())
    }
    private fun step(ms: Long) { phone.mono += ms; shadowOf(android.os.Looper.getMainLooper()).idleFor(Duration.ofMillis(ms)) }
    private fun act(command: String, params: JSONObject = JSONObject()) = Live.act(c, command, params)
    private fun done(id: String) = act("set.done", JSONObject().put("setId", id))
    private fun face() = Face.of(Live.state(c), Live.now(c))
    private fun doneIds(s: JSONObject?) = Rules.setsOf(s!!).filter { it.has("done") }.map { it.getString("id") }
    private fun bar() = c.getSystemService(NotificationManager::class.java).activeNotifications.firstOrNull { it.id == Bar.ID }?.notification
    private fun words() = bar()?.let { OngoingActivity.recoverOngoingActivity(c)?.status?.getText(c, SystemClock.elapsedRealtime())?.toString() }
    private fun buzzes() = shadowOf(c.getSystemService(Vibrator::class.java)).pattern?.toList()
    /** From here on: did it buzz? */
    private fun hush() = c.getSystemService(Vibrator::class.java).vibrate(android.os.VibrationEffect.createWaveform(longArrayOf(0, 1), -1))
    private fun quiet() = buzzes() == listOf(0L, 1L)
    private fun same() { val a = Rules.copy(phone.state!!); val b = Live.state(c)!!; a.remove("undo"); val x = Rules.copy(b); x.remove("undo"); assertEquals(sorted(a), sorted(x)) }
    private fun sorted(o: Any?): String = when (o) { is JSONObject -> o.keys().asSequence().toSortedSet().joinToString(",", "{", "}") { "$it:${sorted(o.get(it))}" }
        is org.json.JSONArray -> (0 until o.length()).joinToString(",", "[", "]") { sorted(o.get(it)) }; is Number -> o.toDouble().toString(); else -> o.toString() }

    @Test fun `started on the phone, never opened here`() {
        phone.start(); tell()
        assertEquals("Row 1", words())
        assertEquals(Face.Kind.SET, face().kind)
        assertEquals("65 kg × 8", face().cur!!.line)
    }

    @Test fun `done on the watch, and on the phone, one timer`() {
        phone.start(); tell()
        assertTrue(done("s1"))
        assertEquals(listOf("s1"), doneIds(phone.state)); same()
        assertEquals(0, Live.notes(c).size)
        assertEquals("01:30", words())
        val ends = Live.state(c)!!.getJSONObject("rest").getDouble("endsAtWall")
        assertEquals(phone.state!!.getJSONObject("rest").getDouble("endsAtWall"), ends, 0.0)
        pass(95_000)
        phone.done("s2"); tell(); same()
        assertEquals("s3", face().cur!!.id)
        assertEquals(Face.Kind.REST, face().kind)
    }

    @Test fun `a changed weight, a pause and the finish, both ways`() {
        phone.start(); tell()
        phone.ask("set.adjust", JSONObject().put("setId", "s1").put("kg", 70)); tell()
        assertEquals("70 kg × 8", face().cur!!.line)
        assertTrue(act("set.adjust", JSONObject().put("setId", "s1").put("reps", 6))); same()
        assertEquals("70 kg × 6", face().cur!!.line)
        phone.ask("workout.pause"); tell()
        assertEquals(Face.Kind.PAUSED, face().kind); assertEquals("Paused", words())
        assertTrue(act("workout.resume")); same()
        assertTrue(act("workout.finish", JSONObject().put("end", "lastSet")))
        assertEquals("finished", phone.state!!.getString("status"))
        assertNull(bar())
        assertEquals(Face.Kind.SAVED, face().kind)
    }

    @Test fun `apart in the middle of a set, three sets alone, and back`() {
        phone.start(); tell(); done("s1"); pass(100_000)
        together = false
        val was = phone.state!!.getLong("rev")
        assertTrue(done("s2")); val at2 = phone.wall
        pass(100_000)
        assertTrue(done("s3")); pass(20_000)
        assertTrue(act("rest.skip")); pass(30_000)
        assertTrue(done("s4")); val at4 = phone.wall
        pass(10_000)
        assertEquals("the phone knows nothing yet", was, phone.state!!.getLong("rev"))
        assertEquals(4, face().count); assertEquals(Face.Kind.REST, face().kind); assertTrue(Live.waiting(c))
        val mine = Live.state(c)!!
        together = true; meet()
        assertEquals(listOf("s1", "s2", "s3", "s4"), doneIds(phone.state)); same()
        assertEquals(0, Live.notes(c).size); assertFalse(Live.waiting(c))
        val s2 = Rules.setsOf(phone.state!!).first { it.getString("id") == "s2" }.getJSONObject("done").getDouble("atWall")
        assertEquals("with the time it was done", at2, s2, 5.0)
        val rest = phone.state!!.getJSONObject("rest")
        assertEquals("and the rest still runs from then", at4 + 90_000, rest.getDouble("endsAtWall"), 5.0)
        assertEquals(mine.getJSONObject("rest").getDouble("endsAtWall"), rest.getDouble("endsAtWall"), 5.0)
    }

    @Test fun `the same set done on both while apart counts once`() {
        phone.start(); tell(); together = false
        assertTrue(done("s1")); step(3_000)
        phone.done("s1")
        together = true; meet()
        assertEquals(listOf("s1"), doneIds(phone.state)); same()
        meet(); meet()
        assertEquals(listOf("s1"), doneIds(phone.state))
    }

    @Test fun `finished on the phone while the watch was away, his sets still count`() {
        phone.start(); tell(); together = false
        assertTrue(done("s1")); step(100_000); assertTrue(act("rest.skip")); step(30_000); assertTrue(done("s2"))
        phone.ask("workout.finish"); together = true; meet(); meet()
        assertEquals(listOf("s1", "s2"), doneIds(phone.state)); assertEquals(0, Live.notes(c).size); assertNull(bar())
    }

    @Test fun `a letter that was on its way when he pressed Done takes nothing back`() {
        phone.start(); tell()
        val old = phone.letter()
        together = false; done("s1")
        Live.take(c, old)
        assertEquals(1, face().count)
        together = true; meet(); assertEquals(listOf("s1"), doneIds(phone.state))
    }

    @Test fun `a second Done on the same button does nothing`() {
        phone.start(); tell()
        assertTrue(done("s1")); assertFalse(done("s1"))
        assertEquals(listOf("s1"), doneIds(phone.state))
    }

    @Test fun `fix puts the last set back, on both`() {
        phone.start(); tell(); done("s1")
        assertTrue(face().canFix)
        assertTrue(act("undo.last"))
        assertEquals(emptyList<String>(), doneIds(phone.state)); same(); assertEquals("Row 1", words())
        assertFalse("nothing more to take back", act("undo.last"))
    }

    @Test fun `a wrong Done put back, here or on the phone, the earlier rest goes on and buzzes when it should`() {
        for (onPhone in listOf(false, true)) {
            set(); Live.prefs(c).edit().clear().commit()
            phone.start(); tell(); done("s1"); val ends = Live.state(c)!!.getJSONObject("rest").getDouble("endsAtWall")
            pass(20_000); done("s2"); pass(5_000)
            hush()
            if (onPhone) { phone.ask("undo.last"); tell() } else assertTrue(act("undo.last"))
            assertEquals(listOf("s1"), doneIds(phone.state)); same()
            assertEquals(ends, Live.state(c)!!.getJSONObject("rest").getDouble("endsAtWall"), 0.0); assertEquals("01:05", words())
            pass(54_500); assertTrue(quiet())
            pass(1_000); assertEquals(4, buzzes()!!.size)
            pass(9_600); assertEquals(6, buzzes()!!.size)
        }
    }

    @Test fun `put back once that rest had run out, it is over and quiet`() {
        for (onPhone in listOf(false, true)) {
            set(); Live.prefs(c).edit().clear().commit()
            phone.start(); tell(); done("s1"); pass(80_000); done("s2"); pass(15_000)
            hush()
            if (onPhone) { phone.ask("undo.last"); tell() } else assertTrue(act("undo.last"))
            same(); assertEquals("Row 2", words()); assertEquals("settled", phone.state!!.getJSONObject("rest").getString("phase"))
            pass(40_000); assertTrue("nothing for a rest that is long over", quiet())
            // the next one is said as always
            done("s2"); pass(80_500); assertEquals(4, buzzes()!!.size)
        }
    }

    @Test fun `two at ten seconds, three at go, stronger once, four when he is well over`() {
        phone.start(); tell(); done("s1")
        pass(79_500); assertNull(buzzes())
        pass(1_000); assertEquals(listOf(0L, 90L, 110L, 90L), buzzes())
        pass(9_600); assertEquals(listOf(0L, 400L, 120L, 400L, 120L, 700L), buzzes()); assertEquals("Row 2", words())
        val n = Live.prefs(c).getLong("saidAGAIN", 0)
        pass(21_000); assertTrue(Live.prefs(c).getLong("saidAGAIN", 0) != n)
        pass(100_000); assertEquals(8, buzzes()!!.size)
        pass(600_000)
        assertEquals("and then it is quiet", 0, shadowOf(c.getSystemService(AlarmManager::class.java)).scheduledAlarms.size)
    }

    @Test fun `more time to walk over to another exercise`() {
        phone.start(); tell(); done("s1"); pass(91_000); done("s2"); pass(91_000); done("s3")
        val m = Moments.of(Live.state(c)).first { it.say == Moments.Say.NEAR }
        assertEquals(30_000.0, m.ends - m.at, 0.0)
    }

    @Test fun `start stops everything, and more time moves it`() {
        phone.start(); tell(); done("s1"); pass(20_000)
        act("rest.add", JSONObject().put("sec", 15)); same()
        assertEquals("01:25", words())
        act("rest.skip"); same()
        assertEquals("Row 2", words())
        assertEquals(0, shadowOf(c.getSystemService(AlarmManager::class.java)).scheduledAlarms.size)
    }

    @Test fun `the phone is told the watch has it, and not when it is charging`() {
        phone.start(); tell(); done("s1")
        val hears = { JSONObject(String(letter!!)).optJSONObject("hears") }
        assertNotNull(hears()); val first = hears()!!.getLong("at")
        pass(81_000); assertTrue(hears()!!.getLong("at") >= first + 79_000)
        shadowOf(c.getSystemService(android.os.BatteryManager::class.java)).setIsCharging(true)
        Live.changed(c); assertNull(hears())
    }

    @Test fun `the words in the bar are put up again only when they change`() {
        phone.start(); tell()
        val a = bar(); repeat(5) { step(1_000); Live.changed(c); tell() }
        assertTrue(a === bar() || a!!.`when` == bar()!!.`when`)
        assertEquals("Row 1", words())
    }

    @Test fun `forgotten for two hours it leaves the watch, and the phone's end does too`() {
        phone.start(); tell(); together = false
        step(7_300_000); Live.changed(c); assertNull(bar()); assertEquals(Face.Kind.NONE, face().kind)
    }

    @Test fun `the app was stopped in between`() {
        phone.start(); tell(); together = false; done("s1")
        Link.forget(); Bar.forget()
        BackReceiver().onReceive(c, Intent(Intent.ACTION_BOOT_COMPLETED))
        assertEquals(1, Live.notes(c).size); assertEquals(1, face().count); assertNotNull(words())
        assertEquals(1, shadowOf(c.getSystemService(AlarmManager::class.java)).scheduledAlarms.size)
    }

    /** What tools/native-app/watch.mjs sends: two letters about a workout that isn't on the phone. */
    @Test fun `the pretend workout of the watch test works`() {
        val out = ProcessBuilder("node", "--input-type=module", "-e", "import { pretend } from '${java.io.File(System.getProperty("aven.repo"), "tools/native-app/watch.mjs").toURI().toString().replaceFirst("file:/", "file:///")}'; console.log(JSON.stringify([pretend(${phone.wall.toLong()}, false), pretend(${phone.wall.toLong()}, true)]))")
            .start().inputStream.bufferedReader().readText()
        val letters = org.json.JSONArray(out)
        together = false
        Live.take(c, letters.getJSONObject(0).put("sent", phone.wall.toLong()))
        assertEquals("Row 1", words()); assertTrue(done("p1")); assertEquals("00:30", words())
        // the real phone has no such workout: it marks the note read and says what it has
        phone.read(letter!!); Live.take(c, phone.letter().put("sent", phone.wall.toLong() + 1))
        assertNull(bar()); assertEquals(0, Live.notes(c).size)
        Live.take(c, letters.getJSONObject(1).put("sent", phone.wall.toLong() + 2))
        assertEquals(Face.Kind.REST, face().kind); assertEquals("00:30", words())
        pass(31_000); assertEquals("Row 2", words())
    }

    // ── his finger on the screen ──

    private val view by lazy { WorkoutView(c).also { it.layout(0, 0, 480, 480); it.start() } }
    private val canvas = android.graphics.Canvas(android.graphics.Bitmap.createBitmap(480, 480, android.graphics.Bitmap.Config.ARGB_8888))
    /** The screen runs for a while, 60 pictures a second. */
    private fun watch(ms: Int) = repeat(ms / 16) { step(16); view.draw(canvas) }
    private fun touch(action: Int, x: Float, y: Float) = android.view.MotionEvent.obtain(0, SystemClock.uptimeMillis(), action, x, y, 0).let { view.onTouchEvent(it); it.recycle() }
    private fun tap(x: Float, y: Float) { touch(0, x, y); watch(60); touch(1, x, y); watch(900) }

    @Test fun `a whole workout with one finger`() {
        phone.start(phone.push.take(2)); tell(); watch(1_000)
        tap(240f, 420f); assertEquals(listOf("s1"), doneIds(phone.state))
        tap(120f, 410f); assertEquals(105, phone.state!!.getJSONObject("rest").getInt("totalSec"))
        tap(240f, 60f); assertEquals("Fix set 1 takes it back", emptyList<String>(), doneIds(phone.state))
        tap(240f, 420f); tap(360f, 410f); assertTrue(phone.state!!.isNull("rest") || phone.state!!.getJSONObject("rest").getString("phase") != "running")
        // two reps fewer: the number is pulled down
        touch(0, 380f, 200f); for (i in 1..13) { touch(2, 380f, 200f + i * 5); watch(16) }; touch(1, 380f, 265f); watch(1_200)
        assertEquals(6, Rules.setsOf(phone.state!!)[1].getJSONObject("plan").getInt("reps"))
        watch(6_000); tap(240f, 420f); assertEquals(2, doneIds(phone.state).size)
        assertEquals(6, Rules.setsOf(phone.state!!)[1].getJSONObject("done").getInt("reps"))
        assertEquals(Face.Kind.ALL, face().kind)
        tap(240f, 420f); assertEquals("a tap is not enough to end it", "running", phone.state!!.getString("status"))
        touch(0, 240f, 420f); watch(1_100); touch(1, 240f, 420f); watch(500)
        assertEquals("finished", phone.state!!.getString("status"))
    }

    @Test fun `changed and Done at once logs the new number`() {
        phone.start(); tell(); watch(1_000)
        touch(0, 120f, 220f); for (i in 1..13) { touch(2, 120f, 220f - i * 5); watch(16) }; touch(1, 120f, 155f)
        tap(240f, 420f)
        assertEquals(70.0, Rules.num(Rules.setsOf(phone.state!!)[0].getJSONObject("done").get("kg"))!!, 0.0)
    }

    @Test fun `a double tap on Done counts one set, and skips no rest`() {
        phone.start(); tell(); watch(1_000)
        touch(0, 300f, 420f); touch(1, 300f, 420f); watch(100); touch(0, 300f, 420f); touch(1, 300f, 420f); watch(1_000)
        assertEquals(listOf("s1"), doneIds(phone.state)); assertEquals(Face.Kind.REST, face().kind)
    }
}
