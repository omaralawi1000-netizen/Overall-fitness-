package dev.aven2.homelab

import android.os.Handler
import android.os.HandlerThread
import android.view.FrameMetrics
import android.view.Window
import org.json.JSONObject

/** Counts what the phone really did, part by part of the walk: the screen's own pictures, and the land's where it has a thread of its own. */
class Meter(window: Window, private val budget: Double) {
  private val thread = HandlerThread("meter").apply { start() }; private var part = ""; private var since = 0L; private val out = JSONObject()
  private val all = ArrayList<Double>(); private val chip = ArrayList<Double>(); private val seen = ArrayList<Long>(); private val land = ArrayList<Long>(); private val landWork = ArrayList<Double>(); private val landChip = ArrayList<Double>()
  init { window.addOnFrameMetricsAvailableListener({ _, m, _ -> synchronized(this) {
    if (m.getMetric(FrameMetrics.FIRST_DRAW_FRAME) == 1L) return@synchronized; all.add(m.getMetric(FrameMetrics.TOTAL_DURATION) / 1e6)
    if (android.os.Build.VERSION.SDK_INT >= 31) chip.add(m.getMetric(FrameMetrics.GPU_DURATION) / 1e6); if (android.os.Build.VERSION.SDK_INT >= 26) seen.add(m.getMetric(FrameMetrics.INTENDED_VSYNC_TIMESTAMP)) } }, Handler(thread.looper)) }
  fun landPicture(begun: Long, done: Long, on: Long) = synchronized(this) { land.add(begun); landWork.add((done - begun) / 1e6); if (on > 0) landChip.add(on / 1e6) }
  /** The part that ended is written down; from here on it's this one. */
  fun part(name: String): Unit = synchronized(this) {
    val now = System.nanoTime(); if (part.isNotEmpty()) out.put(part, JSONObject().put("seconds", r((now - since) / 1e9)).put("screen", told(seen, all, chip)).put("land", told(land, landWork, landChip)))
    for (l in listOf(all, chip, seen, land, landWork, landChip)) l.clear(); part = name; since = now
  }
  fun put(name: String, v: Any) = synchronized(this) { out.put(name, v); Unit }
  fun result() = synchronized(this) { out.toString() }
  /** pictures; late: gaps of more than one and a half pictures while something moved (gaps over 200 ms are rest, not lateness); how long the work took. */
  private fun told(at: List<Long>, work: List<Double>, on: List<Double>): JSONObject {
    val gaps = at.zipWithNext { a, b -> (b - a) / 1e6 }.filter { it < 200 }; val o = JSONObject().put("pictures", work.size); if (work.isEmpty()) return o
    if (gaps.isNotEmpty()) o.put("perSecond", r(1000 * gaps.size / gaps.sum())).put("late", gaps.count { it > 1.5 * budget }).put("late2", gaps.count { it > 2.5 * budget }).put("worstGap", r(gaps.max()))
    o.put("work50", r(at(work, 0.5))).put("work95", r(at(work, 0.95))).put("workMost", r(work.max())); if (on.isNotEmpty()) o.put("chip50", r(at(on, 0.5))).put("chip95", r(at(on, 0.95))); return o
  }
  private fun at(l: List<Double>, q: Double) = l.sorted()[((l.size - 1) * q).toInt()]
  private fun r(v: Double) = Math.round(v * 10) / 10.0
}
