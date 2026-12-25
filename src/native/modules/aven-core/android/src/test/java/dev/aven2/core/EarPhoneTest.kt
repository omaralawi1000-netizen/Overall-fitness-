package dev.aven2.core

import android.app.Application
import android.os.Bundle
import android.os.Looper
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotSame
import org.junit.Assert.assertSame
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSpeechRecognizer
import java.time.Duration

/** The Coach's mic on a pretend Android: what the phone's speech recognition can answer, and what the app is told. How well it hears is a real phone's to show. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35], application = Application::class)
class EarPhoneTest {
  private val told = mutableListOf<String>()
  private lateinit var ear: Ear
  private val now get() = shadowOf(ShadowSpeechRecognizer.getLatestSpeechRecognizer())
  private fun heard(vararg t: String) = Bundle().apply { putStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION, ArrayList(t.toList())) }
  private fun idle(ms: Long = 0) = shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms))

  @Before fun start() {
    ShadowSpeechRecognizer.reset()
    ShadowSpeechRecognizer.setIsOnDeviceRecognitionAvailable(true)
    val c = RuntimeEnvironment.getApplication()
    // an ordinary speech service on the phone
    val service = android.content.ComponentName("speech", "speech.Service")
    shadowOf(c.packageManager).addServiceIfNotPresent(service)
    shadowOf(c.packageManager).addIntentFilterForService(service, android.content.IntentFilter(android.speech.RecognitionService.SERVICE_INTERFACE))
    ear = Ear(c) { what, text -> if (what != "level") told += "$what $text".trim() }
  }

  @Test fun theWordsAsTheyAreHeardThenTheLine() {
    ear.listen("en-US", listOf("skyr")); idle()
    val intent = now.lastRecognizerIntent
    assertEquals("en-US", intent.getStringExtra(RecognizerIntent.EXTRA_LANGUAGE))
    assertEquals(listOf("skyr"), intent.getStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS))
    now.triggerOnReadyForSpeech(Bundle())
    now.triggerOnPartialResults(heard("300 g"))
    now.triggerOnPartialResults(heard("300 g"))
    now.triggerOnPartialResults(heard("300 g skyr"))
    now.triggerOnResults(heard("300 g skyr, a banana", "300 g skyr a banana"))
    assertEquals(listOf("ready", "words 300 g", "words 300 g skyr", "done 300 g skyr, a banana"), told)
  }

  @Test fun aLanguageThePhoneDoesntHaveGoesToTheOrdinaryOneAndStaysThere() {
    ear.listen("da-DK", emptyList()); idle()
    val first = ShadowSpeechRecognizer.getLatestSpeechRecognizer()
    now.triggerOnError(SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE); idle()
    val second = ShadowSpeechRecognizer.getLatestSpeechRecognizer()
    assertNotSame(first, second)
    now.triggerOnReadyForSpeech(Bundle()); now.triggerOnResults(heard("300 g skyr"))
    ear.listen("da-DK", emptyList()); idle()
    assertSame(second, ShadowSpeechRecognizer.getLatestSpeechRecognizer())
    assertEquals(listOf("ready", "done 300 g skyr"), told)
  }

  @Test fun busyIsTriedOnceMoreAndNothingHeardIsSaidPlainly() {
    ear.listen("en-US", emptyList()); idle()
    now.triggerOnError(SpeechRecognizer.ERROR_RECOGNIZER_BUSY)
    assertEquals(emptyList<String>(), told)
    idle(300)
    now.triggerOnReadyForSpeech(Bundle()); now.triggerOnError(SpeechRecognizer.ERROR_SPEECH_TIMEOUT)
    assertEquals(listOf("ready", "failed nothing"), told)
  }

  @Test fun nothingIsToldAfterCancel() {
    ear.listen("en-US", emptyList()); idle()
    val old = now
    old.triggerOnReadyForSpeech(Bundle())
    ear.cancel(); idle()
    old.triggerOnResults(heard("300 g skyr"))
    assertEquals(listOf("ready"), told)
  }

  @Test fun wordsHeardBeforeAnEmptyAnswerAreKept() {
    ear.listen("en-US", emptyList()); idle()
    now.triggerOnReadyForSpeech(Bundle()); now.triggerOnPartialResults(heard("two eggs")); ear.stop(); idle()
    now.triggerOnResults(Bundle())
    assertEquals("done two eggs", told.last())
  }
}
