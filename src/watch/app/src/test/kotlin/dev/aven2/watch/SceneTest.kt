package dev.aven2.watch

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Path
import dev.aven2.core.FromWrist
import dev.aven2.core.Rules
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.util.Date

/** The watch's screen itself, drawn by the app's own code. With AVEN_PICTURES set it also leaves pictures and film frames there. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], application = Application::class)
class SceneTest {
    private val phone = Phone()
    private val scene by lazy { Scene(RuntimeEnvironment.getApplication()).also { it.clockAt = { Date(phone.wall.toLong()) } } }
    private val out = System.getProperty("aven.pictures").orEmpty()
    private var frame = 0
    private var film: String? = null

    private fun show(jump: Boolean = false) = scene.show(Face.of(FromWrist.slim(phone.state), phone.wall), jump)
    private fun run(sec: Double) { repeat((sec * 60).toInt()) { phone.mono += 1000 / 60.0
        if (scene.face.kind == Face.Kind.REST && phone.wall >= scene.face.ends) show()
        scene.step(1 / 60f, phone.wall); film?.let { save("$it/${"%05d".format(frame++)}", 480) } } }
    private fun save(name: String, size: Int = 480): Bitmap {
        val b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val c = Canvas(b)
        c.drawColor(Color.BLACK)
        c.save(); c.clipPath(Path().apply { addCircle(size / 2f, size / 2f, size / 2f, Path.Direction.CW) }); scene.draw(c, size); c.restore()
        if (out.isNotEmpty()) File(out, "$name.png").apply { parentFile!!.mkdirs() }.outputStream().use { b.compress(Bitmap.CompressFormat.PNG, 100, it) }
        return b
    }

    @Test fun `every screen of a workout`() {
        phone.start(); show(); run(.1); save("01-set")
        scene.pick("reps"); scene.turn(1); run(.12); save("02-changing"); run(.6); save("02-changed")
        scene.changed.clear(); scene.pick(null); run(.4)
        phone.done("s1"); show(); for (i in 1..5) { run(.1); save("03-done-$i") }; run(1.0); save("04-rest"); run(16.0); save("05-rest-later")
        scene.fix(); run(.4); save("06-fix"); run(56.5); save("07-rest-soon"); run(6.0); save("08-rest-light")
        run(90 - 82.6 + .15); for (i in 1..5) { save("09-go-$i"); run(.2) }; run(20.0); save("10-go")
        phone.done("s2"); show(); run(.3); save("11-done-from-light"); run(1.2); save("12-rest")
        phone.ask("rest.skip"); show(); run(1.0); save("13-set")
        phone.ask("workout.pause"); show(); run(1.0); save("14-paused"); phone.ask("workout.resume"); show()
        phone.done("s3"); show(); run(2.0); save("15-rest-other")
        phone.ask("rest.skip"); show(); run(1.0); phone.done("s4"); show(); run(1.0); phone.ask("rest.skip"); show(); run(1.0)
        phone.done("s5"); show(); run(1.0); save("16-all"); scene.down(Scene.Hit.FULL); scene.hold = .6f; run(.1); save("17-hold"); scene.hold = 0f; scene.up()
        phone.ask("workout.finish"); show(); run(1.0); save("18-saved")
    }

    @Test fun `the hard ones`() {
        val sets = listOf(phone.set("a", "bulgarian-split-squat", "Bulgarsk split squat med håndvægte", 122.5, 12, 150, last = 120.0 to 12), phone.set("b", "plank", "Plank", null, null).also { it.put("plan", JSONObject().put("durationSec", 45)) },
            phone.set("c", "back-squat", "Back squat", 20.0, 10, type = "warmup"), phone.set("d", "treadmill", "Løbebånd", null, null).also { it.put("plan", JSONObject().put("distanceM", 5000)) })
        phone.start(sets, "da"); show(jump = true); run(.1); save("20-long-name")
        scene.quiet(true); run(.6); save("21-arm-down"); scene.quiet(false)
        phone.done("a"); show(); run(1.6); save("22-rest-da"); scene.quiet(true); run(.6); save("23-arm-down-rest"); scene.quiet(false); phone.ask("rest.skip"); show(); run(1.0); save("24-seconds")
        phone.done("b"); show(); run(1.0); phone.ask("rest.skip"); show(); run(1.0); save("25-warmup"); phone.done("c"); show(); run(1.4); save("26-after-warmup"); phone.ask("rest.skip"); show(); run(1.0); save("27-km")
        scene.note = scene.face.say("waiting"); save("28-kept")
        phone.state = null; show(); run(1.0); save("29-none")
    }

    @Test fun `last time stands under its own set, in his language and unit`() {
        fun last(lang: String, unit: String, set: JSONObject) = Face.of(JSONObject().put("status", "running").put("lang", lang).put("unit", unit).put("sets", org.json.JSONArray().put(set)), 0.0).cur?.last
        val row = phone.set("a", "barbell-row", "Barbell row", 65.0, 8, last = 62.5 to 7)
        assertEquals("62.5 × 7", last("en", "kg", row)); assertEquals("62,5 × 7", last("da", "kg", row)); assertEquals("138 × 7", last("en", "lb", row))
        assertEquals("45 s", last("en", "kg", phone.set("b", "plank", "Plank", null, null).put("last", JSONObject().put("durationSec", 45))))
        assertNull("the first time there is nothing to beat", last("en", "kg", phone.set("c", "barbell-row", "Barbell row", 65.0, 8)))
    }

    /** Each letter and digit it may have to write in the tall face is really in there. */
    @Test fun `the tall digits are all there`() {
        val p = android.graphics.Paint().apply { typeface = androidx.core.content.res.ResourcesCompat.getFont(RuntimeEnvironment.getApplication(), R.font.tall) }
        for (ch in "0123456789:.,") assertTrue("$ch", p.hasGlyph("$ch"))
        val w = android.graphics.Paint().apply { typeface = androidx.core.content.res.ResourcesCompat.getFont(RuntimeEnvironment.getApplication(), R.font.geist_600) }
        for (ch in "abcxyzæøåÆØÅéü×+…'0123456789") assertTrue("$ch", w.hasGlyph("$ch"))
    }

    @Test fun `a finger finds the button it sees`() {
        phone.start(); show(); run(.1)
        assertEquals(Scene.Hit.FULL, scene.hit(240f, 420f)); assertEquals(Scene.Hit.FIRST, scene.hit(120f, 240f)); assertEquals(Scene.Hit.SECOND, scene.hit(400f, 240f))
        phone.done("s1"); show()
        assertNull("a second tap on Done is not Start", scene.hit(300f, 420f))
        run(1.0)
        assertEquals(Scene.Hit.LEFT, scene.hit(120f, 410f)); assertEquals(Scene.Hit.RIGHT, scene.hit(360f, 410f)); assertEquals(Scene.Hit.TOP, scene.hit(240f, 60f))
        run(88.7); assertEquals(Face.Kind.REST, scene.face.kind); run(.5)
        assertEquals(Face.Kind.GO, scene.face.kind); assertNull("he reached for Start as the time ran out: that is not Done", scene.hit(360f, 410f))
        run(1.0); assertEquals(Scene.Hit.FULL, scene.hit(360f, 410f))
    }

    @Test fun `it stands still when nothing happens`() {
        phone.start(); show(); run(3.0)
        assertFalse(scene.step(1 / 60f, phone.wall))
        phone.done("s1"); show(); assertTrue(scene.step(1 / 60f, phone.wall))
        run(90.0 + Scene.OVER_SEC + 5)
        assertEquals(Face.Kind.GO, scene.face.kind); assertFalse("long over: no more frames", scene.step(1 / 60f, phone.wall))
    }

    /** The film to look at: one set, a rest told short, Go, the next set. */
    @Test fun `a film`() {
        if (out.isEmpty()) return
        phone.start(listOf(phone.set("s1", "barbell-row", "Barbell row", 65.0, 8, 15, last = 62.5 to 8), phone.set("s2", "barbell-row", "Barbell row", 65.0, 8, 15, last = 62.5 to 7), phone.set("s3", "barbell-row", "Barbell row", 65.0, 7, 15, last = 62.5 to 7)))
        show(); film = "film"; run(1.2)
        scene.down(Scene.Hit.FULL); run(.08); phone.done("s1"); show(); scene.up(); run(18.0)
        scene.down(Scene.Hit.FULL); run(.08); phone.done("s2"); show(); scene.up(); run(4.0)
        scene.down(Scene.Hit.RIGHT); run(.08); phone.ask("rest.skip"); show(); scene.up(); run(2.0)
    }
}
