package dev.aven2.watch

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil

/** The phone's own kind of spring: it can be sent somewhere else halfway and goes on from the speed it has. */
class Spring(at: Float, private var response: Float = .5f, private var damping: Float = 1f) {
    var v = at; private set
    var speed = 0f
    var to = at; private set

    fun go(to: Float, response: Float = this.response, damping: Float = 1f) { this.to = to; this.response = response; this.damping = damping }
    fun set(at: Float) { v = at; to = at; speed = 0f }

    /** Moves on; false once it has come to rest. */
    fun step(dt: Float): Boolean {
        if (abs(to - v) < .0005f && abs(speed) < .002f) { v = to; speed = 0f; return false }
        val w = (2 * PI / response).toFloat()
        val n = ceil(dt / .004f).toInt().coerceAtLeast(1)
        val h = dt / n
        repeat(n) { speed += (w * w * (to - v) - 2 * damping * w * speed) * h; v += speed * h }
        return true
    }
}

fun mix(a: Float, b: Float, k: Float) = a + (b - a) * k
fun unit(x: Float) = x.coerceIn(0f, 1f)
/** 0 before a, 1 after b, softly in between. */
fun soft(a: Float, b: Float, x: Float): Float { val k = unit((x - a) / (b - a)); return k * k * (3 - 2 * k) }
