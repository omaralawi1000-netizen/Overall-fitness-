package dev.aven2.drive

import android.accounts.Account
import android.os.Build
import android.provider.Settings
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.AuthorizationResult
import com.google.android.gms.auth.api.identity.ClearTokenRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.Scope
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val SCOPE = "https://www.googleapis.com/auth/drive.file"
private const val ASK = 0xD41 // any number no other module uses

/**
 * A pass (access token) for the files Aven makes in the person's Google Drive. Google Play services keeps the yes and
 * hands out a new pass when the old one runs out; nothing is stored here. No key or client id is in the app: Google
 * knows it by its app id and signing certificate.
 */
class AvenDriveModule : Module() {
  /** Google's window is open and this call waits for it. */
  private var waiting: Promise? = null

  private val context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /** A refusal, with Google's own number in it (src/native/data/driveBackup.ts turns it into plain words). */
  private fun refuse(promise: Promise, e: Exception) =
    promise.reject("ERR_DRIVE", "${(e as? ApiException)?.statusCode ?: -1}: ${e.message}", e)

  private fun finish(promise: Promise, r: AuthorizationResult) {
    val token = r.accessToken
    when {
      !r.grantedScopes.contains(SCOPE) -> promise.reject("ERR_SCOPE", "Drive was not allowed", null)
      token == null -> promise.reject("ERR_DRIVE", "-1: no pass came back", null)
      else -> promise.resolve(token)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("AvenDrive")

    /** What the person calls this phone, or its model. */
    Function("device") {
      Settings.Global.getString(context.contentResolver, Settings.Global.DEVICE_NAME)?.takeIf { it.isNotBlank() } ?: Build.MODEL
    }

    /** `ask`: may open Google's window, always with the choice of account. Without it, only what was already allowed. */
    AsyncFunction("token") { ask: Boolean, account: String?, promise: Promise ->
      val request = AuthorizationRequest.builder().setRequestedScopes(listOf(Scope(SCOPE)))
      if (ask) request.setPrompt(AuthorizationRequest.Prompt.SELECT_ACCOUNT)
      else if (account != null) request.setAccount(Account(account, "com.google"))
      Identity.getAuthorizationClient(context).authorize(request.build())
        .addOnSuccessListener { r ->
          val window = r.pendingIntent
          if (!r.hasResolution() || window == null) return@addOnSuccessListener finish(promise, r)
          if (!ask) return@addOnSuccessListener promise.reject("ERR_SIGNIN", "Google needs the person", null)
          val activity = appContext.currentActivity ?: return@addOnSuccessListener promise.reject("ERR_CANCELLED", "The app is not in front", null)
          waiting?.reject("ERR_CANCELLED", "Asked again", null)
          waiting = promise
          try {
            activity.startIntentSenderForResult(window.intentSender, ASK, null, 0, 0, 0, null)
          } catch (e: Exception) {
            waiting = null
            refuse(promise, e)
          }
        }
        .addOnFailureListener { e -> refuse(promise, e) }
    }

    OnActivityResult { _, result ->
      if (result.requestCode != ASK) return@OnActivityResult
      val promise = waiting ?: return@OnActivityResult
      waiting = null
      try {
        finish(promise, Identity.getAuthorizationClient(context).getAuthorizationResultFromIntent(result.data))
      } catch (e: Exception) {
        refuse(promise, e)
      }
    }

    /** Google refused this pass: forget it, so the next one is new. Never fails. */
    AsyncFunction("clearToken") { token: String, promise: Promise ->
      Identity.getAuthorizationClient(context).clearToken(ClearTokenRequest.builder().setToken(token).build())
        .addOnCompleteListener { promise.resolve(null) }
    }
  }
}
