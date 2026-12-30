package dev.aven2.core

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.wear.remote.interactions.RemoteActivityHelper
import com.google.android.gms.wearable.CapabilityClient
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.PutDataRequest
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * Test builds only: carries the two letters between phone and watch (Wrist) over Google's Wear Data Layer. A letter put down is
 * kept by both sides and delivered when they are together again, and it wakes the other app. The Data Layer only connects apps
 * with the same app id and the same signing key, so the watch app (src/watch) is built as dev.aven2.test with the test key.
 */
class WristListener : WearableListenerService() {
  override fun onDataChanged(events: DataEventBuffer) {
    for (e in events) if (e.type == DataEvent.TYPE_CHANGED && e.dataItem.uri.path == Wrist.WRIST) {
      val letter = e.dataItem.data?.let { runCatching { JSONObject(String(it, Charsets.UTF_8)) }.getOrNull() } ?: continue
      Core.safely("the watch's letter") { Wrist.read(this, letter) }
    }
  }
}

/** Starts with the core's process, before anything can happen in it. */
class WristStart : ContentProvider() {
  override fun onCreate(): Boolean {
    Wrist.carry = ::put
    Wrist.fetch = ::fetch
    return true
  }

  private fun fetch(context: Context) {
    val app = context.applicationContext
    Wearable.getDataClient(app).getDataItems(Uri.parse("wear://*${Wrist.WRIST}")).addOnSuccessListener(executor) { items ->
      val letters = try { items.mapNotNull { i -> i.data?.let { runCatching { JSONObject(String(it, Charsets.UTF_8)) }.getOrNull() } } } finally { items.release() }
      for (l in letters) Core.safely("the watch's letter") { Wrist.read(app, l, old = true) }
    }
  }

  private fun put(context: Context, letter: JSONObject, opens: Boolean) {
    val app = context.applicationContext
    Wearable.getDataClient(app).putDataItem(PutDataRequest.create(Wrist.WORKOUT).setData(letter.toString().toByteArray(Charsets.UTF_8)).setUrgent())
      .addOnFailureListener { Wrist.untold(); Core.log(app, "wrist: not sent: ${it.javaClass.simpleName}: ${it.message}") }
    if (opens) open(app)
  }

  /** A workout began on the phone: Aven comes up on the watch, and stays there with the arm down, so Done is under his finger.
   *  Only on a watch that has Aven: it says so itself (src/watch, res/values/wear.xml), also before it was ever opened. */
  private fun open(app: Context) = Wearable.getCapabilityClient(app).getCapability("aven_workout", CapabilityClient.FILTER_REACHABLE).addOnSuccessListener { there ->
    val go = Intent(Intent.ACTION_VIEW, Uri.parse("aven2://workout")).addCategory(Intent.CATEGORY_BROWSABLE).setPackage(app.packageName)
    for (n in there.nodes) if (n.isNearby) RemoteActivityHelper(app, executor).startRemoteActivity(go, n.id)
      .also { f -> f.addListener({ runCatching { f.get() }.onFailure { Core.log(app, "wrist: could not open Aven there: ${it.message}") } }, executor) }
  }

  private val executor = Executors.newSingleThreadExecutor()

  override fun query(uri: Uri, p: Array<out String>?, s: String?, a: Array<out String>?, o: String?) = null
  override fun getType(uri: Uri): String? = null
  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0
  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0
}
