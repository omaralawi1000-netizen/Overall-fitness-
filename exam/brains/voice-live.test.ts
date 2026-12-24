// What the live voice hands over, answered by the real Coach without the voice itself: how long each answer takes and what it did meanwhile.
// The lines are those of the real calls of 24 December, on the voice test's made-up person; the voice's own words are its answers read back. About $0.03 a line.
//   AVEN_ANTHROPIC_KEY=… CAP_USD=1 OUT=voice.txt npx vitest run --config exam/vitest.config.ts exam/brains/voice-live.test.ts   (BASE=http://localhost:8787/coach: through the voice test's server and its key)
//   Other talks instead: TALKS="typed Push: what can I skip?|yes // said Push: what can I skip?|yes // muted: grabbed skyr on the way home|500 grams of skyr"
//   (typed in the chat; said and handed over; said, never handed over, and muted at the end. A routine's name: in that open workout)
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { liveTalk } from '../../src/coach/live-talk';
import { routineList, startRoutine } from '../../src/engine/training';
import { person } from '../../tools/voice-test/page/person';
import { appOf, TZ } from './made-up';

const LINES = [
  'Hey. I had five hundred grams of skyr with blueberries before, and my shoulder was a bit sore on the last bench set.',
  'I want to lose four kilos before March, but keep my strength, and I wrestle twice a week. Think about it and tell me how we do that.',
  'Oh, and I just drank half a liter of water.', 'Yes, set that.', 'What did I tell you about my shoulder?',
  "I can't train today, it's Christmas Eve. Can we do it tomorrow instead?", 'I slept six hours.', 'I had chicken and rice for lunch.', 'No, it was three hundred grams of rice.',
  'How much protein did I eat last week?', 'Should I swap the overhead press for something easier on my shoulder?', 'Yeah, do that.',
];

type How = 'said' | 'typed' | 'muted';
const talks = (process.env.TALKS?.split(' // ') ?? []).map((x) => { const [, how, routine, lines] = /^(typed|said|muted) ?([^:]*): (.*)$/su.exec(x.trim())!; return { how: how as How, routine, lines: lines.split('|') }; });

it('answers what the voice hands over', { timeout: 900_000 }, async () => {
  const start = Date.parse('2026-12-24T14:00:00+01:00'), key = process.env.AVEN_ANTHROPIC_KEY ?? '', cap = Number(process.env.CAP_USD ?? 1);
  if (!key && !process.env.BASE) return;
  let total = 0; const out: string[] = [];
  for (const { how, routine: open, lines } of talks.length ? talks : [{ how: 'said' as How, routine: '', lines: LINES }]) {
    let now = start; const said: string[] = [];
    // an answer costs up to $0.05 and that is only known afterwards, so it stops that much before the cap
    const { e, chat, trail, spent } = await appOf({ name: `voice${Math.random()}`, lang: 'en', records: person(start, TZ), now: () => now, phone: false, key, cap: cap - 0.05 - total });
    const live = liveTalk({ chat, engine: () => e, now: () => now, tz: () => TZ, lang: () => 'en', say: (t) => said.push(t), know: () => {} });
    const routine = open && routineList(e.allRecords()).find((x) => x.name === open);
    if (routine) await e.commit({ type: 'session.start', label: 'started', ops: startRoutine({ routine, records: e.allRecords(), now, day: '2026-12-24' }).ops });
    out.push(`== ${how} ${open}`);
    if (how !== 'typed') live.start();
    for (const [i, text] of lines.entries()) {
      now += 20_000;
      const t0 = Date.now(), before = spent();
      if (how === 'typed') { chat.mine(text); const r = await chat.answer(text); said.splice(0); said.push(r.ok ? r.msg.text : r.error); }
      else if (how === 'muted') { live.heard([{ who: 'me', text }, { who: 'coach', text: 'Nice.' }]); if (i === lines.length - 1) live.stop(); }
      else live.heard([...said.splice(0).map((x) => ({ who: 'coach' as const, text: x.replace(/\n?\([^()]*\)/gu, '') })), { who: 'me', text }], `d${i}`);
      await live.done();
      out.push(`ME: ${text}`, `  ${((Date.now() - t0) / 1000).toFixed(1)} s, $${(spent() - before).toFixed(3)}: ${said.join(' / ')}`, ...trail().map((x) => `    ${x}`));
    }
    out.push(`DONE: ${e.actions().filter((a) => a.source === 'coach').map((a) => a.label).join('; ') || 'nothing'}`);
    total += spent();
  }
  const text = `${out.join('\n')}\n\n$${total.toFixed(3)}`;
  console.log(text); if (process.env.OUT) writeFileSync(process.env.OUT, text);
});
