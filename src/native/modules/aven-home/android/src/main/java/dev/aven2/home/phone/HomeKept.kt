package dev.aven2.home.phone

import android.content.Context
import org.json.JSONObject

/** What Home itself remembers on this phone: how his widgets stand, the place he is at, what he has been shown. Nothing of his records. */
class HomeKept(context: Context) {
  private val kept = context.applicationContext.getSharedPreferences("aven-home", Context.MODE_PRIVATE)
  /** The new home is the one that shows. */
  var on get() = kept.getBoolean("on", false); set(v) = kept.edit().putBoolean("on", v).apply()
  /** His widgets, as HomeScreen.onKeep says them; null until he has changed them. */
  var list get() = kept.getString("list", null); set(v) = kept.edit().putString("list", v).apply()
  /** The place, by its two letters; null: the first one. */
  var place get() = kept.getString("place", null); set(v) = kept.edit().putString("place", v).apply()
  /** The workout that has last taken him to the next place. */
  var flown get() = kept.getString("flown", null); set(v) = kept.edit().putString("flown", v).apply()
  /** When he last looked at Home, in ms; 0: never. */
  var seen get() = kept.getLong("seen", 0L); set(v) = kept.edit().putLong("seen", v).apply()
  /** He knows that the days before can be pulled up. */
  var knows get() = kept.getBoolean("knows", false); set(v) = kept.edit().putBoolean("knows", v).apply()

  /** The day as the app tells it, with what is kept here put in front. */
  fun with(told: String) = listOfNotNull("\"knows\":$knows", place?.let { "\"place\":\"$it\"" }, flown?.let { "\"flown\":${JSONObject.quote(it)}" }, list?.let { "\"list\":$it" }).joinToString(",", "{", ",") + told.substringAfter('{')
}
