package dev.aven2.core

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

/**
 * The phone's own speech recognition, for the Coach's mic: one thing said, its words told as they are heard. The one that
 * works on the phone itself goes first (no internet, no sound leaves the phone); a phone or a language without it uses the
 * phone's ordinary one. Everything here runs on the main thread, as Android asks. `tell` gets what happened, a text and
 * which `listen` it belongs to: ready, words (so far), level (0 to 1), done (all it heard), failed (why), or away (the
 * ordinary one listens now, and that one may send the sound over the internet).
 */
class Ear(private val context: Context, private val tell: (what: String, text: String, turn: Int) -> Unit) {
  private val main = Handler(Looper.getMainLooper())
  private var ear: SpeechRecognizer? = null
  private var onPhone = false
  /** the phone's own one, while it fetches a language */
  private var fetching: SpeechRecognizer? = null
  /** what is being listened to now; a word from an older one is thrown away */
  private var turn = 0

  /** `words`: names it is likely to hear (his foods, his exercises). Android 13 and newer lean towards them. `call`: the app's own number for this one. */
  fun listen(language: String, words: List<String>, call: Int) {
    halt()
    begin(Asked(language, words, call), canOnPhone(context) && language !in notOnPhone, false)
  }
  private class Asked(val language: String, val words: List<String>, val call: Int)

  /** He is done: what was heard so far comes as `done`. */
  fun stop() { ear?.stopListening() }

  /** Nothing of it is wanted any more, and nothing more is told. */
  fun cancel() {
    halt()
    // not while he talks: Android's question may cover the app
    toFetch.toList().forEach { toFetch -= it; fetch(it) }
  }
  private fun halt() { turn++; ear?.cancel() }

  fun close() { turn++; ear?.destroy(); ear = null; fetching?.destroy(); fetching = null }

  private fun begin(asked: Asked, own: Boolean, again: Boolean) {
    val mine = ++turn
    val said = Heard(mine, asked, own, again)
    if (ear == null || onPhone != own) {
      ear?.destroy()
      ear = if (own && Build.VERSION.SDK_INT >= 31) SpeechRecognizer.createOnDeviceSpeechRecognizer(context) else SpeechRecognizer.createSpeechRecognizer(context)
      onPhone = own
    }
    ear?.setRecognitionListener(said)
    ear?.startListening(ask(asked.language, asked.words))
    if (!own) tell("away", "", asked.call)
  }

  /** The phone can hear this language by itself but hasn't fetched it: Android asks him, once, and from then on no sound leaves the phone. */
  private fun fetch(language: String) {
    val kept = context.getSharedPreferences("aven.ear", Context.MODE_PRIVATE)
    if (Build.VERSION.SDK_INT < 33 || kept.getBoolean(language, false)) return
    kept.edit().putBoolean(language, true).apply()
    fetching?.destroy()
    fetching = SpeechRecognizer.createOnDeviceSpeechRecognizer(context).also { it.triggerModelDownload(ask(language, emptyList())) }
  }

  private fun ask(language: String, words: List<String>) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
    putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
    if (Build.VERSION.SDK_INT >= 33) {
      // commas between the foods, which is how they are told apart
      putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING, RecognizerIntent.FORMATTING_OPTIMIZE_LATENCY)
      putExtra(RecognizerIntent.EXTRA_HIDE_PARTIAL_TRAILING_PUNCTUATION, true)
      putExtra(RecognizerIntent.EXTRA_MASK_OFFENSIVE_WORDS, false)
      if (words.isNotEmpty()) putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, ArrayList(words))
    }
  }

  private inner class Heard(val mine: Int, val asked: Asked, val own: Boolean, val again: Boolean) : RecognitionListener {
    private var ready = false
    private var last = ""
    private fun now(what: String, text: String = "") { if (mine == turn) tell(what, text, asked.call) }

    override fun onReadyForSpeech(params: Bundle?) { ready = true; now("ready") }
    override fun onRmsChanged(db: Float) = now("level", ((db + 2f) / 12f).coerceIn(0f, 1f).toString())
    override fun onPartialResults(partial: Bundle?) { val t = text(partial); if (t.isNotEmpty() && t != last) { last = t; now("words", t) } }
    override fun onResults(results: Bundle?) { val t = text(results).ifEmpty { last }; if (t.isEmpty()) now("failed", "nothing") else now("done", t) }

    override fun onError(error: Int) {
      if (mine != turn) return
      // the one before it hadn't let go yet
      if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY && !again) { main.postDelayed({ if (mine == turn) begin(asked, own, true) }, 200); return }
      val noLanguage = error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED || error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE
      if (own && (noLanguage || !ready && error != SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS && error != SpeechRecognizer.ERROR_AUDIO) && SpeechRecognizer.isRecognitionAvailable(context)) {
        if (noLanguage) notOnPhone += asked.language
        if (error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE) toFetch += asked.language
        return begin(asked, false, again)
      }
      now("failed", when (error) {
        SpeechRecognizer.ERROR_NO_MATCH, SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> "nothing"
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> "permission"
        SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT, SpeechRecognizer.ERROR_SERVER -> "network"
        else -> "error $error"
      })
    }

    private fun text(b: Bundle?) = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim().orEmpty()
    override fun onBeginningOfSpeech() {}
    override fun onEndOfSpeech() {}
    override fun onBufferReceived(buffer: ByteArray?) {}
    override fun onEvent(eventType: Int, params: Bundle?) {}
  }

  companion object {
    /** languages the phone's own one turned out not to have, kept while the app runs: finding out costs a moment each time */
    private val notOnPhone = mutableSetOf<String>()
    private val toFetch = mutableSetOf<String>()
    internal fun forget() { notOnPhone.clear(); toFetch.clear() }
    fun canOnPhone(c: Context) = Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(c)
    fun available(c: Context) = canOnPhone(c) || SpeechRecognizer.isRecognitionAvailable(c)
  }
}
