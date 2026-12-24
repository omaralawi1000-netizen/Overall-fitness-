# Talking and typing to the Coach (24 Dec 2026)

**State: PROPOSED.** Nothing is built and no voice has been tried yet. Omar's yes settles the structure, not a look and not the live app.

Omar, 24 Dec: "I'm rarely gonna talk in the gym. But how should we structure this? Like, can I just mute the voice model also? So it's just, text... so we don't waste money but get the best experience possible for everybody?" And: "It's still a good idea we have that chatbot, right? Because I still want it, to be intelligent, very intelligent, and think about things and make the best plan."

## In short
**One Coach, one conversation, and one button that decides if it talks out loud.**

- **It opens quiet.** You type, or tap the microphone and say one thing. It answers in words on the screen.
- **Talk** opens the live line: a real back-and-forth, out loud. It is the biggest button there, but it never starts by itself.
- **Quiet** (the same button while it talks) is the mute. The live line closes and the same conversation goes on in text.
- **Plans and hard questions** go to the strongest model, whichever way they were asked, and come up on the screen.

## Why mute closes the live line
Muting a live voice doesn't make it text. Checked 24 Dec:

| Voice | What happens if you only mute it |
|---|---|
| Gemini Live 1 | It can't answer in text only. The sound is made and paid for, and you just don't hear it |
| GPT-Live 1.2 | It bills every minute the line is open, $0.05, also when nobody speaks and when the microphone is muted |

So a muted live line saves nothing, and is answered by a model picked for speed, not for thinking. Closing it stops the bill and
gives the better Coach. To the person it is simply a mute: same place, same messages, same Undo.

## The rules
1. **Always quiet at first,** also if the last talk was out loud. Otherwise it speaks on the bus and opens a paid line nobody asked for.
2. **What was said moves along.** Quiet → the talk's words are already in the conversation, and an answer that was cut off is finished in text.
   Talk → the live line starts with the last messages and today's facts, so nobody repeats anything. A change that was already running is done once.
3. **Starting to type means Quiet.** Nobody types into a talking Coach.
4. **The voice is ears and mouth.** It logs and looks up simple things with the app's own functions. A plan, a "why" or a swap goes to our own
   Coach (`src/coach/`, Sonnet, and Opus for the big ones). The voice says it is thinking, then gives the short answer; the plan stands on the screen with its button.
5. **The line closes by itself** after 30 seconds of silence (the test page waits three minutes). The conversation stays; one tap opens it again.
6. **Long talks don't get dearer and dearer.** Gemini charges the whole talk again at every answer. Keep only the last minutes plus a short summary.
7. **Logging doesn't wait for any of this.** "500 grams of skyr" is read on the phone when it is certain, as today, and free.
8. **A shortcut, never needed:** holding the Coach button on any screen says one thing straight away. A hidden gesture can't be the only way, friends won't find it.

This replaces the coordinator's "hold to say one thing, tap to have a talk": a slip of the finger there decides if a paid line opens.

## Played through
| Situation | What happens |
|---|---|
| Bus, slept badly, "should I train?" | Quiet. Types it, reads the answer |
| Kitchen, hands full, "500 grams of skyr" | Microphone, one sentence, logged with Undo |
| Gym, the machine is taken | Quiet. One line typed or said, the swap comes up with a button |
| Gym, loud, between sets | Done and rest are still taps. No voice needed anywhere in a workout |
| Home in the evening, wants to talk it through | Talk |
| Someone walks in during a talk | Quiet. The rest comes as text |
| "Make me a new plan" out loud | It asks what it needs, the strong model makes the plan, the plan is on the screen |
| A friend opens the app the first time | Two big buttons: Talk, or Type. Same questions, same plan at the end |
| Forgets to hang up | Closes after 30 seconds of silence |
| Music in the headphones | One sentence should not stop it, a talk pauses it. Use the phone's own microphone (`LESSONS.md` 11). Needs a phone |
| A phone call, or the screen locks | The line closes, the conversation stays |
| No internet | Plain logging still works. Talk says why it can't |
| No key, or this month's talking is used up | Everything else works. Talk says so in one line |
| A friend who speaks Danish | Text is fine. Live is untested: Danish is not on GPT-Live's voice list |

## What it costs
Prices checked 24 Dec 2026, about 6.5 kr to a dollar. An estimate, not a bill: no live talk has been measured.

| A month | Messages the AI answers | Plans | Live talks | Total | Of that live |
|---|---|---|---|---|---|
| Light (a friend) | 2 a day | 2 | 2 of 3 minutes | about 10 kr | 1 to 3 kr |
| Normal (Omar, a guess) | 8 a day | 6 | 8 of 4 minutes | about 45 kr | 9 to 13 kr |
| Heavy | 20 a day | 20 | one of 8 minutes every day | about 190 kr | about 100 kr |
| *Not chosen: live left open through four one-hour workouts a week* | | | | *340 kr more* | |

- A message: $0.02, from the last played weeks with the real Coach (30 messages, $0.59). The simplest ones measured $0.002 to $0.003. A plan: $0.06.
- Gemini Live 1, counted with a turn every 20 seconds and the voice test's real instructions (about 5,400 tokens): 3 minutes about $0.11, 5 about $0.24, 10 about $0.77.
  If none of Google's discount for repeated text applies, 10 minutes is $1.35. That growth is why rule 6 exists.
- GPT-Live 1.2: $0.05 a minute, plus $0.02 each time it asks our Coach: 3 minutes about $0.19, 10 about $0.64.
- One spoken sentence turned into text (Gemini Transcribe 1, $0.0032 a minute) is next to nothing. The phone's own is free; try that first, in Danish too.
- **For friends** the key can't sit in the app: a small server has to open each talk. Start with 30 live minutes a month each, about 10 kr; text goes on after that.

## Which voice
Not decided, and the structure is the same whichever wins. Three to try on the same short talks:
1. **Gemini Live 1:** cheapest for short talks, Danish listed.
2. **GPT-Live 1.2:** every harder question can go to our own Coach, so voice and chat think alike. A fixed price a minute. Danish not listed.
3. **Our own Coach read out loud,** no live line: the same brain as the chat, about $0.003 on top of a message (Gemini 3.8 Flash TTS, 12 seconds, 2026 price). Slower back-and-forth and no cutting in.

**Live has to beat number 3 clearly in Omar's ears.** If it doesn't, Talk uses number 3 and the live line is never built.

For the test through OpenRouter: Gemini Live there gives no text of what the Coach says (alpha), so no words on the screen; Google directly does.
It only takes a key that stays on a server or the PC, and it holds back $0.50 of the credit while a talk is open.

## Weakest point
**8 out of 10** (Claude's own). Nobody has talked to it yet. Two things can break it: the wait when the voice hands a hard question to the strong model
(6 to 20 seconds measured in text), and how well it hears Danish and a gym. Both are for the voice test.

## Still open
- Omar's yes to the structure.
- The outside check (Codex and Neon on the PC). OpenAI's API still answers "billing not active".
- Where the buttons sit and what they look like: the polish session, on the look he picked (the place answers).

## Sources (read 24 Dec 2026)
- Gemini prices: https://aistudio.google.com/docs/pricing · how a live talk is billed: https://aistudio.google.com/docs/live-api/best-practices
- GPT-Live 1.2: https://developers.openai.com/api/docs/models/gpt-live-1.2 · billing, muted and silent: https://developers.openai.com/api/docs/guides/voice-latency-cost · handing work to our Coach: https://developers.openai.com/api/docs/guides/live-delegation · voices: https://developers.openai.com/api/docs/guides/live-conversations
- OpenRouter live voice, "Replies only in audio": https://openrouter.ai/docs/guides/overview/multimodal/realtime
- Claude prices: https://platform.claude.com/docs/en/about-claude/pricing
- Measured here: `docs/PROGRESS.md` and `docs/coach/IN-APP.md` on the test-app branch, `docs/coach/MODELS-AND-SEARCH.md`
