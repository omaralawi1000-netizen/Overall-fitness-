package dev.aven2.watch

import android.content.Context
import android.net.Uri
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataItem
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import org.json.JSONArray
import org.json.JSONObject

/**
 * The two letters between phone and watch (the phone's side: Wrist.kt). Google's Data Layer keeps a letter until the other side
 * is there and then wakes its app, so nothing here has to try again by itself.
 */
object Link {
    const val WORKOUT = "/aven/workout"
    const val WRIST = "/aven/wrist"
    /** Tests look at the letters here instead of sending them. */
    var put: (Context, ByteArray) -> Unit = { c, bytes ->
        Wearable.getDataClient(c).putDataItem(PutDataRequest.create(WRIST).setData(bytes).setUrgent())
            .addOnFailureListener { Live.log("not sent: ${it.javaClass.simpleName}"); again(c) }
    }
    private var sent: String? = null

    @Synchronized
    fun send(c: Context) {
        val letter = JSONObject().put("notes", JSONArray(Live.notes(c))).put("hears", Bell.hears(c) ?: JSONObject.NULL).toString()
        if (letter == (sent ?: Live.prefs(c).getString("sent", null))) return
        sent = letter
        Live.prefs(c).edit().putString("sent", letter).apply()
        put(c.applicationContext, letter.toByteArray(Charsets.UTF_8))
    }
    fun forget() { sent = null }
    /** The next time the letter goes again, changed or not: it may not have gone, or Aven was stopped just before. */
    fun again(c: Context) { forget(); Live.prefs(c).edit().remove("sent").apply() }

    /** Opened: read the phone's letter that is already here, in case it came before Aven was on the watch. */
    fun look(c: Context) {
        if (Live.notes(c).isNotEmpty()) { again(c); send(c) }
        Wearable.getDataClient(c).getDataItems(Uri.parse("wear://*$WORKOUT")).addOnSuccessListener { items ->
            try { for (i in items) take(c, i) } finally { items.release() }
        }
    }

    fun take(c: Context, item: DataItem) {
        val letter = item.data?.let { runCatching { JSONObject(String(it, Charsets.UTF_8)) }.getOrNull() } ?: return
        Live.take(c.applicationContext, letter)
    }
}

class PhoneListener : WearableListenerService() {
    override fun onDataChanged(events: DataEventBuffer) {
        for (e in events) if (e.type == DataEvent.TYPE_CHANGED && e.dataItem.uri.path == Link.WORKOUT) Link.take(this, e.dataItem)
        Arm.settle() // whether the watch is on his arm is known a moment after waking
        Link.send(this)
    }
}
