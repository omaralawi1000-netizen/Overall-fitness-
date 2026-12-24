# Talking and typing to the Coach (24 Dec 2026)

**Working version, not Omar's yes.** Next step: he talks to it. Nothing is built.

Omar: "can I just mute the voice model also? So it's just, text." · "I still want it to be as close as it can be at 10 out of 10." · "just go with one. See if it's good enough. If it's not, just go with the other one." · "don't overcomplicate this... it can talk with me like while it's doing something in the background. That's what those models are good at."

## How it works
- **It opens quiet.** Type, or tap the microphone and say one thing. The answer is text.
- **Tap to talk.** One live voice. It talks by itself, and you can cut in.
- **It works in the background while you keep talking:** looks things up, logs, and gets plans and hard answers from our own Coach (`src/coach/`). Plans also come up on the screen, with Undo.
- **Mute** closes the live line, and the same conversation goes on in text.
- **Same Coach, same memory,** talked or typed.
- It closes after two minutes of silence, never while something is still being worked out.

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
