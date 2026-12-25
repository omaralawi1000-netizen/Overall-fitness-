package dev.aven2.home.phone

import android.content.Context

/** What Home itself remembers on this phone: how his widgets stand, and the place he is at. Nothing of his records. */
class HomeKept(context: Context) {
  private val kept = context.applicationContext.getSharedPreferences("aven-home", Context.MODE_PRIVATE)
  /** The new home is the one that shows. */
  var on get() = kept.getBoolean("on", false); set(v) = kept.edit().putBoolean("on", v).apply()
  /** His widgets, as HomeScreen.onKeep says them; null until he has changed them. */
  var list get() = kept.getString("list", null); set(v) = kept.edit().putString("list", v).apply()
  /** The place, by its two letters; null: the first one. */
  var place get() = kept.getString("place", null); set(v) = kept.edit().putString("place", v).apply()

  /** The day as the app tells it, with what is kept here put in front. */
  fun with(told: String) = listOfNotNull(place?.let { "\"place\":\"$it\"" }, list?.let { "\"list\":$it" }).let { mine -> if (mine.isEmpty()) told else "{" + mine.joinToString(",") + "," + told.substringAfter('{') }
}
