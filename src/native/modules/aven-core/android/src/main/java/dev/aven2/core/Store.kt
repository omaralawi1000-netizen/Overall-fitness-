package dev.aven2.core

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject

/**
 * The core's own file, `aven-core.db`, written only by the `:core` process. The state, the journal line and the answer
 * to its request are saved in one transaction, so a crash can never leave them disagreeing (MASTER-PLAN.md 2.2).
 * The log is the core's own account of what happened, for the Stage 0 proofs and for finding faults later.
 */
class Store(context: Context) : SQLiteOpenHelper(context, "aven-core.db", null, 1) {
  private val KEPT = 500 // about ten workouts
  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL("CREATE TABLE meta(k TEXT PRIMARY KEY, v TEXT NOT NULL)")
    db.execSQL("CREATE TABLE lines(workout_id TEXT NOT NULL, seq INTEGER NOT NULL, line TEXT NOT NULL, recorded INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(workout_id, seq))")
    db.execSQL("CREATE TABLE answers(request_id TEXT PRIMARY KEY, answer TEXT NOT NULL, at_wall INTEGER NOT NULL)")
    db.execSQL("CREATE TABLE log(id INTEGER PRIMARY KEY AUTOINCREMENT, at_wall INTEGER NOT NULL, at_mono INTEGER NOT NULL, what TEXT NOT NULL)")
  }

  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

  override fun onConfigure(db: SQLiteDatabase) {
    db.enableWriteAheadLogging()
    db.execSQL("PRAGMA synchronous=FULL")
  }

  fun meta(k: String): String? = readableDatabase.rawQuery("SELECT v FROM meta WHERE k=?", arrayOf(k)).use { if (it.moveToFirst()) it.getString(0) else null }

  fun setMeta(k: String, v: String?) {
    if (v == null) writableDatabase.delete("meta", "k=?", arrayOf(k))
    else writableDatabase.insertWithOnConflict("meta", null, ContentValues().apply { put("k", k); put("v", v) }, SQLiteDatabase.CONFLICT_REPLACE)
  }

  /** The saved workout. One in an older format (a test build's), or without what every workout has, is let go: its lines are
   *  kept, history has what mattered, and hands it over again. So a broken one never stands in the way of the next. */
  fun state(): JSONObject? = meta("state")?.let { runCatching { JSONObject(it) }.getOrNull() }?.takeIf { s ->
    s.optInt("format") >= Rules.JOURNAL_FORMAT && s.opt("workoutId") is String && s.opt("status") is String && s.opt("rev") is Number && s.opt("seq") is Number &&
      s.opt("sets") is JSONArray && s.opt("undo") is JSONArray && s.opt("clock") is JSONObject
  }

  /** The last line this workout has here (0: none), so its numbers are never used twice. */
  fun lastSeq(workoutId: String): Long =
    readableDatabase.rawQuery("SELECT MAX(seq) FROM lines WHERE workout_id=?", arrayOf(workoutId)).use { if (it.moveToFirst()) it.getLong(0) else 0 }

  fun answer(requestId: String): JSONObject? =
    readableDatabase.rawQuery("SELECT answer FROM answers WHERE request_id=?", arrayOf(requestId)).use { if (it.moveToFirst()) JSONObject(it.getString(0)) else null }

  /** One step: the answer, and for an accepted request its line, the new state (none: a line of a workout before this one) and the last sign of him. */
  fun save(requestId: String?, answer: JSONObject, line: JSONObject?, state: JSONObject?, atWall: Long, touched: Long? = null) {
    val db = writableDatabase
    db.beginTransaction()
    try {
      if (line != null) {
        db.insertOrThrow("lines", null, ContentValues().apply {
          put("workout_id", line.getString("workoutId")); put("seq", line.getLong("seq")); put("line", line.toString())
        })
        if (state != null) db.insertWithOnConflict("meta", null, ContentValues().apply { put("k", "state"); put("v", state.toString()) }, SQLiteDatabase.CONFLICT_REPLACE)
        if (touched != null) setMeta("touched", touched.toString())
      }
      if (!requestId.isNullOrEmpty()) db.insertOrThrow("answers", null, ContentValues().apply {
        put("request_id", requestId); put("answer", answer.toString()); put("at_wall", atWall)
      })
      db.setTransactionSuccessful()
    } finally {
      db.endTransaction()
    }
  }

  /** The lines the engine has not yet said are in history, in order. */
  fun unrecorded(): JSONArray = JSONArray().also { out ->
    readableDatabase.rawQuery("SELECT line, workout_id, seq FROM lines WHERE recorded=0 ORDER BY workout_id, seq", null).use { c ->
      // whatever is wrong with a line, it says whose it is, so only its own workout waits for it
      while (c.moveToNext()) out.put((runCatching { JSONObject(c.getString(0)) }.getOrNull() ?: JSONObject().put("seq", c.getLong(2))).put("workoutId", c.getString(1)))
    }
  }

  /** Every line of one workout, in order (for the proofs). */
  fun lines(workoutId: String): JSONArray = JSONArray().also { out ->
    readableDatabase.rawQuery("SELECT line, recorded FROM lines WHERE workout_id=? ORDER BY seq", arrayOf(workoutId)).use { c ->
      while (c.moveToNext()) out.put(JSONObject(c.getString(0)).put("recorded", c.getInt(1) == 1))
    }
  }

  fun markRecorded(workoutId: String, through: Long): Int {
    val v = ContentValues().apply { put("recorded", 1) }
    return writableDatabase.update("lines", v, "workout_id=? AND seq<=? AND recorded=0", arrayOf(workoutId, through.toString()))
  }

  /**
   * Let go of what nobody needs any more: a workout before this one, wholly in history (all but its last line, which keeps
   * its numbering; the last lines stay, for the watch may still take a Done back), old answers, and the older part of the log.
   */
  fun tidy(kept: String?, now: Long) {
    val db = writableDatabase
    db.execSQL("DELETE FROM lines WHERE workout_id<>? AND workout_id NOT IN (SELECT workout_id FROM lines WHERE recorded=0) " +
      "AND seq<(SELECT MAX(seq) FROM lines l WHERE l.workout_id=lines.workout_id) AND rowid<=(SELECT MAX(rowid) FROM lines)-$KEPT", arrayOf(kept ?: ""))
    db.delete("answers", "at_wall<?", arrayOf((now - 7 * 86_400_000L).toString()))
    db.execSQL("DELETE FROM log WHERE id<=(SELECT MAX(id) FROM log)-5000")
  }

  fun log(atWall: Long, atMono: Long, what: String) {
    writableDatabase.insert("log", null, ContentValues().apply { put("at_wall", atWall); put("at_mono", atMono); put("what", what) })
  }

  fun logSince(afterId: Long): JSONArray = JSONArray().also { out ->
    readableDatabase.rawQuery("SELECT id, at_wall, at_mono, what FROM log WHERE id>? ORDER BY id", arrayOf(afterId.toString())).use { c ->
      while (c.moveToNext()) out.put(JSONObject().put("id", c.getLong(0)).put("atWall", c.getLong(1)).put("atMono", c.getLong(2)).put("what", c.getString(3)))
    }
  }
}
