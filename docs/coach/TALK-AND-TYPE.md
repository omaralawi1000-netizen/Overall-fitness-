# Talking and typing to the Coach (24 Dec 2026)

**Told to Omar on 24 Dec, not tried yet, not his yes.** It stays like this until he has tried it. Next step: he does. The part under "What it knows" is built and tested without a real voice (`src/coach/live-talk.ts`); the voice itself is a test page (`tools/voice-test/`), not in the app.

Omar: "can I just mute the voice model also? So it's just, text." · "I still want it to be as close as it can be at 10 out of 10." · "just go with one. See if it's good enough. If it's not, just go with the other one." · "don't overcomplicate this... it can talk with me like while it's doing something in the background. That's what those models are good at."

Omar, later the same day: "It doesn't have to be a real back and forth with something like logging food or asking a question."

## How it works
1. **One Coach, ours** (`src/coach/`), with one conversation, one memory and one set of data.
2. **Typing or tapping the microphone is the normal way.** Say it once and speech becomes text. Food is logged, with Undo. A question gets one answer.
3. **The live GPT voice is an extra Talk button,** for a real conversation. You can cut in, and it works in the background while you keep talking. Muting it closes the live line, and the same conversation goes on in text.

If the live voice annoys him, only the Talk button goes. The live line also closes after two minutes of silence, never while something is still being worked out.

## What it knows (Omar, 24 Dec: "is it getting my data? Is it getting my history? Is it getting context? Like in a very good optimized way?")
The voice is one more screen on the Coach's one conversation (`src/coach/chat.ts`), not a second Coach.
- **From the first second:** the Coach's own fact sheet (today, plan, lifts, sleep, weight, findings, what he told it to remember), the workout, the end of the last talk or chat, and what still waits for his yes.
- **It answers itself** only what stands there: what's left today, the next set, small talk.
- **Everything else goes to our Coach with the talk so far:** logging, corrections, why and should I, anything from months ago. Plain logs are done by the phone at once, everyday questions by Sonnet, plans by Opus in the background. A quick log never waits for a plan, and more words to a plan being made give one answer, not two. A clear yes is carried out by the phone too.
- **Short waits:** an everyday answer aloud may look things up once, and not at all for something he only tells. An offer he didn't take up is not asked again.
- **In step with the app:** every change, tapped or said, reaches the voice silently with the new sums.
- **Nothing gets lost:** if he tells something and the voice doesn't pass it on, the app catches it, and reads the rest once more when the talk ends.
- **A yes belongs to the question he just heard.** The phone saves it at once only when that question was surely about the change that waits: every word of it asks ("sound good?", "want me to set that?") or names the change ("the protein, one eighty?"). And it must be the first thing he says after the offer: once he has said anything else, the phone saves nothing by itself. In every other case our Coach reads the yes, which takes about 3 seconds. Known limit: right after an offer, a question about the same thing ("have the skyr after training, sound good?") still counts as that offer; asking for every word cost too many plain yeses. An offer goes when it is done, turned down ("no", "no, don't save that") or replaced by a new one.
- **Off the record** covers his whole turn, the reply to it, and, said by itself, what he says next. Nothing of it is kept.
- **Afterwards** it is all in the chat, with Undo, and the next talk or message goes on from there. An answer that was still on its way when he muted lands in the chat.

## For when it goes into the app
Found by playing it, and nothing the test page can run into:
- **A guest.** Tapping Talk on a guest's chat gives the voice Omar's sheet, and a plan a guest asks for in the background forgets it is a guest, so food in it lands in his log. No Talk for a guest, or an empty sheet and nothing in the background.
- **Typed, then Talk at once.** While a typed answer is still being thought out, a spoken question starts next to it on the same talk. Wait for the typed one, or hand it to the voice as the running answer.
- Smaller: a yes is asked for twice when a note is forgotten in the same moment.

## Why mute closes the line
Gemini Live 1 can't answer in text only: the sound is made and paid for anyway. GPT-Live 1.2 keeps billing an open line, muted or not ($0.05 a minute, $0.02 on standby).

## Good enough means
1. It feels like talking to a person, and it stops at once when you cut in.
2. Something useful is heard within a second or two.
3. Talked questions get as good an answer as typed ones.
4. It understands his way of talking the first time, Danish and gym noise too.

One voice, made as good as it gets. If it falls short on these, or in Omar's ears, the other one (Gemini Live 1 or GPT-Live 1.2).

## Cost a month
Estimates, no talk measured yet: light 10 to 12 kr, normal 40 to 50 kr, heavy (a talk every day) 150 to 280 kr. Kept in check, it doesn't decide.

## Sources (read 24 Dec 2026)
- Gemini Live 1: https://aistudio.google.com/docs/models/gemini-live-1 · billing: https://aistudio.google.com/docs/live-api/best-practices · prices: https://aistudio.google.com/docs/pricing
- GPT-Live 1.2: billing and mute https://developers.openai.com/api/docs/guides/voice-latency-cost · standby and closing https://developers.openai.com/api/docs/guides/live-conversations · our Coach in the background https://developers.openai.com/api/docs/guides/live-delegation
- OpenRouter's live voice gives no text of what Gemini says: https://openrouter.ai/docs/guides/overview/multimodal/realtime
