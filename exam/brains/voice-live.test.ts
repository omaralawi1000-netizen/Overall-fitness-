// What the live voice hands over, answered by the real Coach without the voice itself: how long each answer takes and what it did meanwhile.
// The lines are those of the real calls of 24 December, on the voice test's made-up person; the voice's own words are its answers read back. About $0.03 a line.
//   AVEN_ANTHROPIC_KEY=… CAP_USD=1 OUT=voice.txt npx vitest run --config exam/vitest.config.ts exam/brains/voice-live.test.ts   (BASE=http://localhost:8787/coach: through the voice test's server and its key)
//   One situation alone, in an open workout: OPEN=Push SAY="I'm very tired today. What can I skip but still get the most effective thing?|yes", and TYPED=1 for the chat instead of the voice.
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { liveTalk } from '../../src/coach/live-talk';
import { routineList, startRoutine } from '../../src/engine/training';
import { person } from '../../tools/voice-test/page/person';
import { appOf, TZ } from './made-up';

const LINES = process.env.SAY?.split('|') ?? [
  'Hey. I had five hundred grams of skyr with blueberries before, and my shoulder was a bit sore on the last bench set.',
  'I want to lose four kilos before March, but keep my strength, and I wrestle twice a week. Think about it and tell me how we do that.',
  'Oh, and I just drank half a liter of water.', 'Yes, set that.', 'What did I tell you about my shoulder?',
  "I can't train today, it's Christmas Eve. Can we do it tomorrow instead?", 'I slept six hours.', 'I had chicken and rice for lunch.', 'No, it was three hundred grams of rice.',
  'How much protein did I eat last week?', 'Should I swap the overhead press for something easier on my shoulder?', 'Yeah, do that.',
];

it('answers what the voice hands over', { timeout: 900_000 }, async () => {
  const start = Date.parse('2026-12-24T14:00:00+01:00'), key = process.env.AVEN_ANTHROPIC_KEY ?? '', cap = Number(process.env.CAP_USD ?? 1);
  if (!key && !process.env.BASE) return;
  let now = start, usd = 0; const out: string[] = [], said: string[] = [];
  const { e, chat, trail } = await appOf({ name: 'voice', lang: 'en', records: person(start, TZ), now: () => now, phone: false, key });
  const live = liveTalk({ chat, engine: () => e, now: () => now, tz: () => TZ, lang: () => 'en', say: (t) => said.push(t), know: () => {} });
  const routine = process.env.OPEN && routineList(e.allRecords()).find((x) => x.name === process.env.OPEN);
  if (routine) await e.commit({ type: 'session.start', label: 'started', ops: startRoutine({ routine, records: e.allRecords(), now, day: '2026-12-24' }).ops });
  if (!process.env.TYPED) live.start();
  for (const [i, text] of LINES.entries()) {
    if (usd >= cap) { out.push('STOPPED AT THE CAP'); break; }
    now += 20_000;
    const t0 = Date.now(), had = chat.msgs.length;
    if (process.env.TYPED) { chat.mine(text); const r = await chat.answer(text); said.splice(0); said.push(r.ok ? r.msg.text : r.error); } else live.heard([...said.splice(0).map((x) => ({ who: 'coach' as const, text: x.replace(/\n?\([^()]*\)/gu, '') })), { who: 'me', text }], `d${i}`);
    await live.done();
    const a = chat.msgs.slice(had).filter((m) => m.a).at(-1)?.a; usd += a?.usd ?? 0;
    out.push(`ME: ${text}`, `  ${((Date.now() - t0) / 1000).toFixed(1)} s, ${a?.model ?? '-'}${a?.retried ? ', ASKED TWICE' : ''}, $${(a?.usd ?? 0).toFixed(3)}: ${said.join(' / ')}`, ...trail().map((x) => `    ${x}`));
  }
  const text = `${out.join('\n')}\n\n$${usd.toFixed(3)}`;
  console.log(text); if (process.env.OUT) writeFileSync(process.env.OUT, text);
});
