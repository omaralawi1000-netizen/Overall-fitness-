package dev.aven2.home.expo

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import dev.aven2.home.phone.HomeKept
import dev.aven2.home.phone.HomeView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.math.roundToInt

/** Home among the app's own views. What it can't do here ends Home, never the app: it says so, and the app shows a still picture with the same words. */
@SuppressLint("ViewConstructor")
class AvenHomeView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onSay by EventDispatcher<Map<String, Any?>>()
  private val kept = HomeKept(context); private var greeted = false; private var broken: String? = null
  val home: HomeView? = try { HomeView(context, AvenHomeModule.ahead(context).get()) } catch (e: Exception) { Log.e("aven-home", "can't be made", e); broken = e.toString(); null }

  init {
    home?.let { h ->
      h.onLand = { say("ready") }; h.onFail = { fail(it) }; h.onTap = { say("tap", "what" to it) }; h.onKeep = { kept.list = it }; h.onTip = { kept.knows = true }; h.onOpen = { say("open", "page" to it) }; h.onTrip = { place, after -> kept.place = place; if (after != null) kept.flown = after }
      h.onStands = { say("stands", "at" to it.at, "dark" to it.dark, "layer" to it.layer, "then" to it.then) }; h.onRead = { say("read", "all" to it) }; h.open(kept.place, kept.seen); addView(h)
    }
  }
  // he has looked at it: known when he leaves, and after a while, should the app be ended while it still stands
  private val saw = Runnable { kept.seen = System.currentTimeMillis() }
  override fun onWindowVisibilityChanged(v: Int) { super.onWindowVisibilityChanged(v); removeCallbacks(saw); if (v == VISIBLE) postDelayed(saw, 4000) else if (home?.lit == true) saw.run() }
  private fun say(type: String, vararg more: Pair<String, Any?>) = onSay(mapOf("type" to type, *more))
  private fun fail(e: Throwable) = say("fail", "why" to e.toString())

  fun day(told: String) { try { home?.set(kept.with(told)) } catch (e: Exception) { Log.e("aven-home", "can't read the day", e); fail(e) } }
  fun far(page: String, told: String) { try { home?.far(page, told) } catch (e: Exception) { Log.e("aven-home", "can't read the longer stretches of $page", e) } }
  fun note(told: String) { try { home?.note(told) } catch (e: Exception) { Log.e("aven-home", "can't read what was done", e) } }
  fun act(id: String, by: Int) { try { home?.act(id, by) } catch (e: Exception) { Log.e("aven-home", "can't do $id", e) } }
  fun insets(top: Float, bottom: Float) { val d = resources.displayMetrics.density; home?.insets((top * d).roundToInt(), (bottom * d).roundToInt()) }
  fun end() { home?.end() }

  override fun onAttachedToWindow() { super.onAttachedToWindow(); if (greeted) return; greeted = true; broken?.let { say("fail", "why" to it) } ?: say("hello") }
  // React Native places this view itself and never asks what is in it, so Home is given its size here
  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) { home?.let { it.measure(MeasureSpec.makeMeasureSpec(r - l, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(b - t, MeasureSpec.EXACTLY)); it.layout(0, 0, r - l, b - t) } }
}
