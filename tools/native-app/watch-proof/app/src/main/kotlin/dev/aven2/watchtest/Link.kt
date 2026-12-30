// The wrist-to-phone path of the watch proving step (the "linked" build: app id dev.aven2.test, the phone test app's
// key, which the Data Layer needs). Done on the watch becomes one request of the contracts' envelope, sent to the phone
// core over Google's Wear Data Layer (src/native/modules/aven-core/.../Wrist.kt answers it). A Done the phone hasn't
// answered stays queued here and is sent again, with the same requestId, until an answer comes: the core counts it
// once, and refuses it if the workout moved on meanwhile.
package dev.aven2.watchtest

import android.content.Context
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.Wearable
import com.google.android.gms.wearable.WearableListenerService
import org.json.JSONArray
import org.json.JSONObject

object Link {
    const val CMD = "/aven/cmd"
    const val ANSWER = "/aven/answer"
    private var n = 0
    @Volatile var lastFlush = 0L

    fun state(c: Context): JSONObject? = Engine.prefs(c).getString("phoneState", null)?.let { runCatching { JSONObject(it) }.getOrNull() }
    fun pending(c: Context): JSONArray = JSONArray(Engine.prefs(c).getString("pending", "[]"))
    private fun savePending(c: Context, a: JSONArray) = Engine.prefs(c).edit().putString("pending", a.toString()).commit()
    fun offline(c: Context) = Engine.prefs(c).getBoolean("offline", false)

    /** Ask the phone for the workout as it stands (no change). */
    fun ask(c: Context) = queue(c, JSONObject().put("requestId", "ask-${System.currentTimeMillis()}").put("ask", "state"))

    /** Done for the next set, as the watch last saw the workout (its revision goes along). */
    fun done(c: Context, source: String) {
        // Looking only, unless link-proof allowed writing: his Samsung's test app holds his real log since 30 Dec 2026
        if (!Engine.prefs(c).getBoolean("mayWrite", false)) { Engine.log(c, "link.lookOnly", JSONObject().put("source", source)); return }
        val s = state(c)
        val next = s?.optJSONObject("next")
        if (s == null || next == null) { Engine.log(c, "link.done.unknown", JSONObject().put("source", source)); ask(c); return }
        val req = JSONObject().put("requestId", "w${System.currentTimeMillis()}-${n++}").put("command", "set.done")
            .put("workoutId", s.getString("workoutId")).put("forRev", s.getLong("rev")).put("params", JSONObject().put("setId", next.getString("setId")))
        Engine.prefs(c).edit().putString("lastReq", req.toString()).commit()
        Engine.log(c, "link.done", JSONObject().put("source", source).put("req", req))
        queue(c, req)
    }

    /** The same request again, same requestId (a double tap, or a resend that crossed the first answer). */
    fun dup(c: Context) {
        val req = Engine.prefs(c).getString("lastReq", null)?.let { JSONObject(it) } ?: return
        Engine.log(c, "link.dup", JSONObject().put("req", req))
        send(c, req)
    }

    private fun queue(c: Context, req: JSONObject) {
        val p = pending(c)
        p.put(req)
        savePending(c, p)
        flush(c)
    }

    fun flush(c: Context) {
        lastFlush = System.currentTimeMillis()
        val p = pending(c)
        if (p.length() == 0) return
        if (offline(c)) { Engine.log(c, "link.held", JSONObject().put("pending", p.length())); return }
        for (i in 0 until p.length()) send(c, p.getJSONObject(i))
    }

    private fun send(c: Context, req: JSONObject) {
        if (offline(c)) { Engine.log(c, "link.held", JSONObject().put("requestId", req.getString("requestId"))); return }
        val bytes = req.toString().toByteArray(Charsets.UTF_8)
        Wearable.getNodeClient(c).connectedNodes
            .addOnSuccessListener { nodes ->
                if (nodes.isEmpty()) { Engine.log(c, "link.noPhone", JSONObject().put("requestId", req.getString("requestId"))); return@addOnSuccessListener }
                for (node in nodes) Wearable.getMessageClient(c).sendMessage(node.id, CMD, bytes)
                    .addOnSuccessListener { Engine.log(c, "link.sent", JSONObject().put("requestId", req.getString("requestId")).put("to", node.displayName)) }
                    .addOnFailureListener { Engine.log(c, "link.sendFailed", JSONObject().put("requestId", req.getString("requestId")).put("err", it.toString())) }
            }
            .addOnFailureListener { Engine.log(c, "link.nodesFailed", JSONObject().put("err", it.toString())) }
    }

    /** The phone's reply: drop the request it answers from the queue and keep the workout as the phone now has it. */
    fun answer(c: Context, data: ByteArray) {
        val out = runCatching { JSONObject(String(data, Charsets.UTF_8)) }.getOrNull() ?: return
        val forId = out.optString("for")
        val p = pending(c)
        val kept = JSONArray()
        for (i in 0 until p.length()) if (p.getJSONObject(i).optString("requestId") != forId) kept.put(p.getJSONObject(i))
        savePending(c, kept)
        out.optJSONObject("state")?.let { Engine.prefs(c).edit().putString("phoneState", it.toString()).commit() }
        Engine.log(c, "link.answer", JSONObject().put("for", forId).put("answer", out.opt("answer") ?: JSONObject.NULL)
            .put("state", out.opt("state") ?: JSONObject.NULL).put("stillPending", kept.length()))
    }
}

/** Receives the phone's replies, even when the watch app isn't open. */
class PhoneListener : WearableListenerService() {
    override fun onMessageReceived(event: MessageEvent) {
        if (event.path == Link.ANSWER) Link.answer(this, event.data)
    }
}
