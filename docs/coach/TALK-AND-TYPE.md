# Talking and typing to the Coach (24 Dec 2026)

**State: WORKING VERSION, not Omar's yes.** We go ahead with "opens quiet, tap to talk, mute goes on in text" until he has felt it. Nothing is built and no voice has been tried yet.

**The goal (Omar, 24 Dec, on a 7 out of 10): "I still want it to be as close as it can be at 10 out of 10."** How it feels decides. Cost is kept in check.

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
| GPT-Live 1.2 | The line stays open and keeps billing: $0.05 a minute, or $0.02 on standby (after 5 to 60 quiet seconds, only on a direct WebRTC line) |

So a muted live line still costs money, and is answered by a model picked for speed, not for thinking. Closing it stops the bill and
gives the better Coach. To the person it is simply a mute: same place, same messages, same Undo.

## From 7 to 10
What stands between this and a 10, how each gets fixed, and how we know. The targets are Claude's own and get checked in the voice test.

| What's missing | How it gets fixed | It's there when |
|---|---|---|
| **It feels like a real person** | You can cut in at any moment and it stops at once. One or two sentences at a time, never a list or a row of numbers read out (those go on the screen). It picks up what you told it last time. The voice is chosen by ear, in the languages people really speak | Omar forgets he's testing and just talks |
| **No dead waiting** | Today's facts are loaded the moment Talk is tapped. The first sentence is spoken while the rest is still being made. On a hard question it says the first real thing it sees ("your bench has stood still for three weeks, let me look at why"), you can keep talking, and the plan lands on the screen when it's ready. No "let me think" as filler | Something useful is heard within about a second, two at most, also on a hard question |
| **The same smart Coach** | The live voice never coaches on its own. Every coaching question goes to our own Coach, with the same facts, memory, plan and tools as the chat, and the strongest model for the big ones. The voice only does small talk and simple logging | The same questions, talked and typed, get equally good answers from the same judge |
| **Understood the first time** | The ears are given his exercises, his foods and the people and places he mentions, and Danish and English mixed. The phone's own microphone. If it's still unsure, two big buttons to pick from, never "sorry, can you repeat that?" | His own way of talking, also with gym noise behind it, lands right at least 19 times out of 20, and the rest is one tap |

The waiting and the smart Coach pull against each other: the best brain is the slowest (6 to 20 seconds). The fix to try first: our quick Coach (Sonnet) gives the first real sentence from his facts
while the strongest one works out the rest. The live voice never makes that sentence up itself.

## The rules
1. **Always quiet at first,** also if the last talk was out loud. Otherwise it speaks on the bus and opens a paid line nobody asked for.
2. **What was said moves along.** Quiet → the talk's words are already in the conversation, and an answer that was cut off is finished in text.
   Talk → the live line starts with a short summary, the last messages and today's facts, so nobody repeats anything. A change that was already running is done once.
   Both voices take the Coach's earlier answers only when the line opens: GPT-Live up to 128 messages and 8,192 tokens, Gemini Live 1 only through Google's newer Live Interactions API.
3. **Typing never ends a talk.** Opening the keyboard stops the voice, and what is typed is answered on the screen. Speak again and the talk goes on; how the live voice is told what was typed is for the voice test. Only the button or silence closes the line.
4. **The voice is ears and mouth.** It logs and looks up simple things with the app's own functions. A plan, a "why" or a swap goes to our own
   Coach (`src/coach/`, Sonnet, and Opus for the big ones). The voice says the first real thing it sees, then the short answer; the plan stands on the screen with its button.
5. **The line closes by itself** after two minutes of silence. Thirty seconds would hang up on someone thinking, and two quiet minutes cost 1 to 10 cents. The clock only runs when the Coach has finished speaking and
   nothing is being worked out, so it never hangs up on someone waiting for a plan. The conversation stays; one tap opens it again.
6. **A long talk is never forgotten.** Gemini charges the whole talk again at every answer, so after about ten minutes the oldest part becomes a summary for the voice.
   Our own Coach keeps every word.
7. **Logging doesn't wait for any of this.** "500 grams of skyr" is read on the phone when it is certain, as today, and free.
8. **A shortcut, never needed:** holding the Coach button on any screen says one thing straight away. A hidden gesture can't be the only way, friends won't find it.
9. **Answers can be read out loud** when you spoke and your hands are full: our own Coach's short answer, no live line. Off at first, one switch.

This replaces the coordinator's "hold to say one thing, tap to have a talk": a slip of the finger there decides if a paid line opens.

## Played through
| Situation | What happens |
|---|---|
| Bus, slept badly, "should I train?" | Quiet. Types it, reads the answer |
| Kitchen, hands full, "500 grams of skyr" | Microphone, one sentence, logged with Undo. With reading out loud on, it says what it logged |
| Gym, the machine is taken | Quiet. One line typed or said, the swap comes up with a button |
| Gym, loud, between sets | Done and rest are still taps. No voice needed anywhere in a workout |
| Home in the evening, wants to talk it through | Talk |
| Someone walks in during a talk | Quiet. The rest comes as text |
| "Make me a new plan" out loud | It asks what it needs, the strong model makes the plan, the plan is on the screen |
| A friend opens the app the first time | Two big buttons: Talk, or Type. Same questions, same plan at the end |
| Asks something hard out loud and waits 20 seconds | The line stays open until the answer has been spoken |
| Wants to spell an exercise in the middle of a talk | Types it, reads the answer, talks on |
| Forgets to hang up | Closes after two minutes of silence |
| Music in the headphones | One sentence should not stop it, a talk pauses it. Use the phone's own microphone (`LESSONS.md` 11). Needs a phone |
| A phone call, or the screen locks | The line closes, the conversation stays |
| No internet | Plain logging still works. Talk says why it can't |
| No key, or this month's talking is used up | Everything else works. Talk says so in one line |
| A friend who speaks Danish | Text is fine. Live is untested: Danish is not on GPT-Live's voice list |

## What it costs
Prices checked 24 Dec 2026, about 6.5 kr to a dollar. An estimate, not a bill: no live talk has been measured.
Cost doesn't pick the version. If the best one lands well above the normal line here, Omar gets the number and decides.

| A month | Messages the AI answers | Plans | Live talks | Total | Of that live |
|---|---|---|---|---|---|
| Light (a friend) | 2 a day | 2 | 2 of 3 minutes | 10 to 12 kr | 1 to 3 kr |
| Normal (Omar, a guess) | 8 a day | 6 | 8 of 4 minutes | 40 to 50 kr | 7 to 17 kr |
| Heavy | 20 a day | 20 | one of 8 minutes every day | 150 to 280 kr | 65 to 200 kr |
| *Not chosen: live left open through four one-hour workouts a week* | | | | *135 (all standby) to 340 kr more* | |

- A message: $0.02, from the last played weeks with the real Coach (30 messages, $0.59). The simplest ones measured $0.002 to $0.003. A plan: $0.06.
- Every live price below includes our own Coach being asked about 0.7 times a minute ($0.02 each). A turn every 20 seconds, the voice speaks 40% of the time.
  Sending every coaching question to our Coach (about twice a minute) adds about 5 kr a month for normal use and 40 kr for heavy.
- Gemini Live 1 with the voice test's real instructions (about 5,400 tokens): 3 minutes $0.10 to $0.21, 5 $0.19 to $0.47, 10 $0.45 to $1.49.
  The spread is how much of Google's 95% discount for repeated text applies (90% of it, or none). Rule 6 takes 10 minutes down to $0.38 to $0.98.
- GPT-Live 1.2, no standby: 3 minutes $0.19, 5 $0.32, 10 $0.64.
- Our own Coach read out loud: 3 minutes $0.23, 5 $0.39, 10 $0.78 (three answers a minute). **Not cheaper than live**, because every answer is a full one from our Coach.
- One spoken sentence turned into text (Gemini Transcribe 1, $0.0032 a minute) is next to nothing. The phone's own is free; try that first, in Danish too.
- **For friends** the key can't sit in the app: a small server has to open each talk. Start with 30 live minutes a month each, about 12 kr; text goes on after that.

## Which voice
**One at a time (Omar, 24 Dec): "just go with one. See if it's good enough. If it's not, just go with the other one."** The voice thread starts with the one that did best so far and makes it as good as it can get.
Good enough means the four targets in "From 7 to 10" and Omar's ears. If it falls short, the next one. The structure is the same whichever it ends up being. The candidates:
1. **Gemini Live 1:** cutting in is built in, Danish listed, cheapest for short talks.
2. **GPT-Live 1.2:** every harder question can go to our own Coach, so voice and chat think alike. A steady price a minute, also in long talks. Danish not listed.
3. **Our own Coach read out loud,** no live line: the same brain as the chat, about $0.026 an answer (the message, plus 12 seconds of Gemini 3.8 Flash TTS at the price from 1 January). Slower back-and-forth; stopping it takes a tap.

It can be a mix: a live voice for ears, mouth and cutting in, with our own Coach's words in it. The microphone and reading out loud are built whichever voice it is (rules 1 and 9).

For the test through OpenRouter: Gemini Live there gives no text of what the Coach says (alpha), so no words on the screen; Google directly does.
It only takes a key that stays on a server or the PC, and it holds back $0.50 of the credit while a talk is open.

## Weakest point
**7 out of 10** (Claude's own; it was 8 before the outside check found real mistakes). It stays there until somebody has talked to it. Two things can break it: the wait when the voice
hands a hard question to the strong model (6 to 20 seconds measured in text), and how well it hears Danish and a gym. Both are for the voice test, and so is the real price.

## The outside check (24 Dec)
Neon gave the first version 5 out of 10. Codex was at its weekly limit and has not looked at it.
- **Taken:** the silence clock (rule 5), typing in a talk (rule 3), reading out loud (rule 9), GPT-Live's standby price, how much of the conversation a live line can take, our own Coach's price in the Gemini numbers.
- **Not taken:** building number 3 first because it is simpler (first taken, dropped after Omar's words above), and a separate "mute my microphone" next to Quiet. A third state to explain, and the line keeps billing; Quiet and back is one tap each way.
- **Neon was wrong on:** live voices answering in text only (they can't), and Danish on Gemini (it is listed).

## Still open
- Omar feeling it, then his yes or no to the structure.
- The voice test's results (thread "Let me talk to the Coach"): fill in the four targets and the real prices here.
- Codex's look, when its limit resets (26 Dec). OpenAI's API still answers "billing not active".
- Where the buttons sit and what they look like: the polish session, on the look he picked (the place answers).

## Sources (read 24 Dec 2026)
- Gemini prices: https://aistudio.google.com/docs/pricing · how a live talk is billed: https://aistudio.google.com/docs/live-api/best-practices · Gemini Live 1, what it takes at the start: https://aistudio.google.com/docs/models/gemini-live-1
- GPT-Live 1.2: https://developers.openai.com/api/docs/models/gpt-live-1.2 · billing, muted and silent: https://developers.openai.com/api/docs/guides/voice-latency-cost · handing work to our Coach: https://developers.openai.com/api/docs/guides/live-delegation · voices, standby, history, when to close: https://developers.openai.com/api/docs/guides/live-conversations
- OpenRouter live voice, "Replies only in audio": https://openrouter.ai/docs/guides/overview/multimodal/realtime
- Claude prices: https://platform.claude.com/docs/en/about-claude/pricing
- Measured here: `docs/PROGRESS.md` and `docs/coach/IN-APP.md` on the test-app branch, `docs/coach/MODELS-AND-SEARCH.md`
