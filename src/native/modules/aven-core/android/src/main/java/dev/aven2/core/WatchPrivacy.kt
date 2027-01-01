package dev.aven2.core

import android.app.Activity
import android.os.Bundle
import android.view.WindowInsets
import android.widget.ScrollView
import android.widget.TextView

/** What Aven does with the health numbers. Android shows this page from Health Connect, and gives no access without one. */
class WatchPrivacy : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val danish = resources.configuration.locales[0].language == "da"
    val pad = (24 * resources.displayMetrics.density).toInt()
    val text = TextView(this).apply {
      text = if (danish) DA else EN
      textSize = 17f
      setLineSpacing(0f, 1.3f)
      setPadding(pad, pad, pad, pad)
    }
    setContentView(ScrollView(this).apply {
      addView(text)
      setOnApplyWindowInsetsListener { v, insets ->
        val bars = insets.getInsets(WindowInsets.Type.systemBars())
        v.setPadding(0, bars.top, 0, bars.bottom)
        insets
      }
    })
  }

  private companion object {
    const val EN = "Aven and your health data\n\nAven reads your sleep, heart rate, steps, workouts, weight and the other numbers you allow, " +
      "to show them and to take them into account in your training.\n\nThey are stored in Aven on this phone. When you talk to the Coach, the numbers it needs for the answer " +
      "are sent to the AI service that answers. Nobody else gets them, and they are never used for ads.\n\nIf you allow it, Aven also writes your weigh-ins and what you ate " +
      "into Health Connect, so Samsung Health can show them.\n\nYou can take any of this away again in Health Connect at any time."
    const val DA = "Aven og dine sundhedsdata\n\nAven læser din søvn, puls, skridt, træning, vægt og de andre tal, du giver lov til, " +
      "for at vise dem og tage hensyn til dem i din træning.\n\nDe ligger i Aven på denne telefon. Når du taler med Coachen, sendes de tal, svaret kræver, " +
      "til den AI-tjeneste, der svarer. Ingen andre får dem, og de bruges aldrig til reklamer.\n\nHvis du giver lov, skriver Aven også dine vejninger og det, du har spist, " +
      "i Health Connect, så Samsung Health kan vise det.\n\nDu kan til enhver tid tage det hele tilbage i Health Connect."
  }
}
