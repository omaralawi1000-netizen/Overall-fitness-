// The app's real send path (src/coach/send.ts) against the real Claude API, on the brains the app uses (COACH_BRAINS):
// proof that a brain switch works end to end, not only in the exam runner. A few exam cases' first messages, each in a
// fresh app with that made-up person's data; prints the tier, the model, the answer, what it cost and how long it took.
//   AVEN_ANTHROPIC_KEY=… npx vitest run --config exam/vitest.config.ts exam/brains/send-live.test.ts
// Env: SEND_CASES  comma list of exam case ids (default below) · behind an HTTPS proxy (the cloud) add NODE_USE_ENV_PROXY=1
// Spends money (a few cents on Sonnet). Writes nothing.
import { it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { Engine } from '../../src/engine/engine';
import { claudeAsk } from '../../src/coach/claude-web';
import { COACH_BRAINS } from '../../src/coach/brains';
import { newTalk, send } from '../../src/coach/send';
import { CASES, nowOf } from '../v2/cases';
import { records, TZ } from '../v2/people';

const IDS = (process.env.SEND_CASES ?? 'r04-whats-today,d01-why-tired,p08-missed-both').split(',').map((s) => s.trim()).filter(Boolean);

it('answers through the real send path', async () => {
  const key = process.env.AVEN_ANTHROPIC_KEY ?? '';
  if (!key) throw new Error('set AVEN_ANTHROPIC_KEY');
  if (!IDS.length) throw new Error('SEND_CASES names no case');
  let total = 0;
  for (const id of IDS) {
    const c = CASES.find((x) => x.id === id);
    if (!c) throw new Error(`no case ${id}`);
    const now = nowOf(c);
    const e = await Engine.open({ idb: new IDBFactory(), name: `a2.send-live.${id}.${Math.random()}`, now: () => now, tz: () => TZ });
    await e.commit({ type: 'import', label: 'exam data', source: 'import', ops: records(c.person).filter((r) => (r.at ?? 0) <= now).map((record) => ({ op: 'create', record })) });
    const lang = c.person.lang === 'da' ? 'da' : 'en';
    const text = c.turns[0].text;
    const sent = await send(e, newTalk(), text, { ask: claudeAsk(() => key, { lang: () => lang }), now, tz: TZ, lang });
    if (!sent.ok) throw new Error(`${id}: ${sent.error}`);
    const a = sent.answer;
    // the answer came from the brain the app names for its tier (GPT review, PR #168)
    if (a.model !== COACH_BRAINS[a.tier]) throw new Error(`${id}: ${a.tier} answered by ${a.model}, not ${COACH_BRAINS[a.tier]}`);
    total += a.usd;
    console.log(`\n── ${id} · ${a.tier} · ${a.model} · $${a.usd.toFixed(4)} · ${(a.ms / 1000).toFixed(1)} s${a.retried ? ' · retried' : ''}\n${c.person.name}: ${text}\nCoach: ${a.shown.text}${a.shown.offers.length ? `\n[buttons: ${a.shown.offers.map((o) => o.label).join('; ')}]` : ''}`);
  }
  console.log(`\ntotal $${total.toFixed(4)} for ${IDS.length} answers`);
});
