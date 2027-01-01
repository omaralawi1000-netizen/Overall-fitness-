package dev.aven2.core

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * The watch's side door to the core (docs/watch.md, "How the two stay one"). Two letters lie between phone and watch, and Google's
 * Data Layer carries whichever changed, now or when they find each other again:
 *  - the phone's, `/aven/workout`: the workout as it is, and which of the watch's notes it has read;
 *  - the watch's, `/aven/wrist`: the notes the phone hasn't answered (FromWrist), and for which rest the watch does the buzzing.
 * Nothing here knows how they travel (`carry` is given by test builds, src/testdoor), so tests drive it directly.
 */
object Wrist {
  const val WORKOUT = "/aven/workout"
  const val WRIST = "/aven/wrist"
  private const val READ = "wristRead"
  private const val HEARS = "wristHears"
  private const val OPENED = "wristOpened"
  /** Two ends of the same rest: the same rest handed over again gets a new ticket, not a new end. */
  private const val SAME_MS = 2_000L
  /** The watch says "I am here" ten seconds before the end; older than this it may be flat, off his arm or out of reach. */
  private const val HERE_MS = 16_000L
  private const val SHORT_SEC = 30.0

  /** Puts the phone's letter down for the watch; `opens`: a workout just began, so Aven may come up on the watch too. */
  @Volatile var carry: ((Context, JSONObject, Boolean) -> Unit)? = null
  /** Asks for the watch's letter that lies there already: one that came while Aven was stopped, or that a full phone couldn't save. */
  @Volatile var fetch: ((Context) -> Unit)? = null
  @Volatile private var told: String? = null
  /** The phone's letter didn't go: the next time it is put down again, changed or not. */
  fun untold() { told = null }

  /** Put the workout as it is down for the watch, if anything about it changed. Called wherever the phone's own card is redrawn. */
  fun tell(context: Context) = synchronized(Core) {
    val carry = carry ?: return@synchronized
    val s = Core.store(context)
    val state = s.state()
    val letter = JSONObject().put("state", FromWrist.slim(state) ?: JSONObject.NULL).put("read", JSONArray(s.meta(READ) ?: "[]"))
      .put("until", Core.forgottenAt(context))
    val now = letter.toString()
    if (now == told) return@synchronized
    told = now
    val began = state != null && Core.open(context) != null && Rules.setsOf(state).none { it.has("done") } && s.meta(OPENED) != state.getString("workoutId")
    if (began) s.setMeta(OPENED, state!!.getString("workoutId"))
    try { carry(context, letter.put("sent", Core.wall()), began) } catch (e: Exception) { Core.log(context, "wrist: could not tell the watch: ${e.javaClass.simpleName}") }
  }

  /** The watch's letter: do its notes in order, and remember what it says about the buzzing (`old`: one that lay there says nothing about now). */
  fun read(context: Context, letter: JSONObject, old: Boolean = false) = synchronized(Core) {
    val s = Core.store(context)
    if (!old) letter.optJSONObject("hears")?.let { h -> s.setMeta(HEARS, JSONObject().put("ends", h.opt("ends")).put("at", Core.wall()).toString()) } ?: s.setMeta(HEARS, null)
    val notes = letter.optJSONArray("notes") ?: JSONArray()
    // the letter that lies there is read again each time Aven starts, also when its answers were let go of after a week
    val before = JSONArray(s.meta(READ) ?: "[]").let { a -> (0 until a.length()).map { a.getString(it) } }
    val ids = (0 until notes.length()).mapNotNull { notes.optJSONObject(it) }.map { note ->
      val id = note.optString("id")
      if (id.isNotEmpty() && id !in before && s.answer(id) == null) {
        Core.checkClock(context)
        val q = FromWrist.request(s.state(), note, Core.wall().toDouble(), (Core.wall() - Core.mono()).toDouble(), Core.boot(context))
        val answer = if (q != null && FromWrist.fits(s.state(), note) && Rules.decide(s.state(), q) is Rules.Decision.Accepted) Core.handle(context, q) else Core.late(context, note)
        // one that says nothing now says nothing later either, when the same letter comes again and the workout has moved on
        if (answer == null) s.save(id, JSONObject().put("status", "refused").put("reason", "moved_on"), null, null, Core.wall())
        Core.log(context, "wrist: ${note.optString("command")} $id -> ${answer?.let { it.getString("status") + " " + it.optString("reason") } ?: "the workout has moved past it"}")
      }
      id
    }
    // only when there were any: a letter that came to say "I am here" must not make the phone write back
    if (ids.isNotEmpty()) s.setMeta(READ, JSONArray(ids).toString())
    tell(context)
  }

  /**
   * The watch does this one, so the phone keeps still (Omar, 30 Dec: effective, not annoying). Only for a rest the watch has said it
   * has, on his arm; near the end it must have said so just now. "Still training?" is always the phone's too.
   */
  fun hears(context: Context, state: JSONObject, step: Int): Boolean {
    val rest = state.optJSONObject("rest") ?: return false
    val h = Core.store(context).meta(HEARS)?.let { runCatching { JSONObject(it) }.getOrNull() } ?: return false
    val ends = Rules.num(rest.opt("endsAtWall"))!!.toLong()
    if (Math.abs((Rules.num(h.opt("ends")) ?: return false).toLong() - ends) > SAME_MS) return false
    val at = Rules.num(h.opt("at"))!!.toLong()
    return when (step) {
      ALMOST -> true
      Nudge.OVER -> at >= ends - HERE_MS || Rules.num(rest.get("totalSec"))!! < SHORT_SEC
      Nudge.AGAIN -> at >= ends - SAME_MS
      else -> false
    }
  }
  const val ALMOST = -1
}
