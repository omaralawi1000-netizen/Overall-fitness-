package dev.aven2.core

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

/**
 * Starts the problem log in the app's own process before anything else of the app runs (Android creates providers
 * first). The workout core's process starts its own in CoreProvider. It provides nothing.
 */
class ProblemStart : ContentProvider() {
  override fun onCreate(): Boolean {
    val c = context?.applicationContext ?: return true
    try {
      ProblemLog.watch(c, "android")
      Thread { ProblemLog.harvest(c) }.start()
    } catch (_: Throwable) { }
    return true
  }

  override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null
  override fun getType(uri: Uri): String? = null
  override fun insert(uri: Uri, values: ContentValues?): Uri? = null
  override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0
  override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0
}

/** The log's folder for the app's JavaScript (src/native/data/problems.ts). Synchronous: a crash leaves no later. */
class AvenProblemsModule : Module() {
  private val context get() = appContext.reactContext ?: throw IllegalStateException("no context")

  override fun definition() = ModuleDefinition {
    Name("AvenProblems")
    Function("list") { ProblemLog.list(context) }
    Function("read") { name: String -> ProblemLog.read(context, name) }
    Function("write") { name: String, text: String -> ProblemLog.write(context, name, text) }
    Function("remove") { name: String -> ProblemLog.remove(context, name) }
    Function("info") {
      val p = context.packageManager.getPackageInfo(context.packageName, 0)
      JSONObject().put("app", p.versionName).put("installed", p.lastUpdateTime).toString()
    }
  }
}
