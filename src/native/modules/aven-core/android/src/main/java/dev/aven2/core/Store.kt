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

  fun state(): JSONObject? = meta("state")?.let { JSONObject(it) }

  fun answer(requestId: String): JSONObject? =
    readableDatabase.rawQuery("SELECT answer FROM answers WHERE request_id=?", arrayOf(requestId)).use { if (it.moveToFirst()) JSONObject(it.getString(0)) else null }

  /** One step: the answer, and for an accepted request its line and the new state. */
  fun save(requestId: String?, answer: JSONObject, line: JSONObject?, state: JSONObject?, atWall: Long) {
    val db = writableDatabase
    db.beginTransaction()
    try {
      if (line != null && state != null) {
        db.insertOrThrow("lines", null, ContentValues().apply {
          put("workout_id", line.getString("workoutId")); put("seq", line.getLong("seq")); put("line", line.toString())
        })
        db.insertWithOnConflict("meta", null, ContentValues().apply { put("k", "state"); put("v", state.toString()) }, SQLiteDatabase.CONFLICT_REPLACE)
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
    readableDatabase.rawQuery("SELECT line FROM lines WHERE recorded=0 ORDER BY workout_id, seq", null).use { c ->
      while (c.moveToNext()) out.put(JSONObject(c.getString(0)))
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

  fun log(atWall: Long, atMono: Long, what: String) {
    writableDatabase.insert("log", null, ContentValues().apply { put("at_wall", atWall); put("at_mono", atMono); put("what", what) })
  }

  fun logSince(afterId: Long): JSONArray = JSONArray().also { out ->
    readableDatabase.rawQuery("SELECT id, at_wall, at_mono, what FROM log WHERE id>? ORDER BY id", arrayOf(afterId.toString())).use { c ->
      while (c.moveToNext()) out.put(JSONObject().put("id", c.getLong(0)).put("atWall", c.getLong(1)).put("atMono", c.getLong(2)).put("what", c.getString(3)))
    }
  }
}
