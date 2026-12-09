package dev.aven2.core

import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import org.json.JSONObject

/**
 * Test builds only: carries the watch app's requests to the core over Google's Wear Data Layer and sends the reply back
 * to the watch that asked. The Data Layer only connects apps with the same app id and the same signing key, so the
 * watch side is built as dev.aven2.test with the test key (tools/native-app/watch-proof/).
 */
class WristListener : WearableListenerService() {
  override fun onMessageReceived(event: MessageEvent) {
    if (event.path != Wrist.CMD) return
    val msg = runCatching { JSONObject(String(event.data, Charsets.UTF_8)) }.getOrNull() ?: return
    val out = Wrist.handle(this, msg)
    Core.log(this, "wrist: ${msg.optString("command", "state")} ${msg.optString("requestId")} -> ${out.optJSONObject("answer")?.optString("status") ?: "state"}")
    Wearable.getMessageClient(this).sendMessage(event.sourceNodeId, Wrist.ANSWER, out.toString().toByteArray(Charsets.UTF_8))
  }
}
