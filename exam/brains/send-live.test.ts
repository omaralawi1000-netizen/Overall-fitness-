// The app's real send path (src/coach/send.ts) against the real Claude API, on the brains the app uses (COACH_BRAINS):
// proof that a brain switch works end to end, not only in the exam runner. A few exam cases' first messages, each in a
// fresh app with that made-up person's data; prints the tier, the model, the answer, what it cost and how long it took.
//   AVEN_ANTHROPIC_KEY=… npx vitest run --config exam/vitest.config.ts exam/brains/send-live.test.ts
// Env: SEND_CASES  comma list of exam case ids from EXPECT, or id:tier (default: EXPECT) · behind an HTTPS proxy (the cloud) add NODE_USE_ENV_PROXY=1
// Spends money (about $0.06 with the default cases: two Sonnet answers and one Opus). Writes nothing.
import { it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { Engine } from '../../src/engine/engine';
import { claudeAsk } from '../../src/coach/claude-web';
import { COACH_BRAINS } from '../../src/coach/brains';
import { newTalk, send } from '../../src/coach/send';
import type { Tier } from '../../src/coach/route';
import { CASES, nowOf } from '../v2/cases';
import { records, TZ } from '../v2/people';

/** the default cases with the tier each must route to, checked against the model actually sent (GPT review, PR #168) */
const EXPECT: Record<string, Tier> = { 'r04-whats-today': 'deep', 'd01-why-tired': 'big', 'p08-missed-both': 'quick' };
// SEND_CASES entries are case ids from EXPECT, or id:tier for any other case
const PICKS = (process.env.SEND_CASES ?? Object.keys(EXPECT).join(',')).split(',').map((s) => s.trim()).filter(Boolean)
  .map((s) => { const [id, t, ...extra] = s.split(':'); return { id, tier: (extra.length ? undefined : t ?? EXPECT[id]) as Tier | undefined }; });

it('answers through the real send path', async () => {
  const key = process.env.AVEN_ANTHROPIC_KEY ?? '';
  if (!key) throw new Error('set AVEN_ANTHROPIC_KEY');
  if (!PICKS.length) throw new Error('SEND_CASES names no case');
  const unknown = PICKS.filter((p) => !p.tier || !Object.hasOwn(COACH_BRAINS, p.tier));
  if (unknown.length) throw new Error(`give the expected tier as id:quick|deep|big for ${unknown.map((p) => p.id).join(', ')}`);
  let total = 0;
  for (const { id, tier } of PICKS as { id: string; tier: Tier }[]) {
    const c = CASES.find((x) => x.id === id);
    if (!c) throw new Error(`no case ${id}`);
    const now = nowOf(c);
    const e = await Engine.open({ idb: new IDBFactory(), name: `a2.send-live.${id}.${Math.random()}`, now: () => now, tz: () => TZ });
    await e.commit({ type: 'import', label: 'exam data', source: 'import', ops: records(c.person).filter((r) => (r.at ?? 0) <= now).map((record) => ({ op: 'create', record })) });
    const lang = c.person.lang === 'da' ? 'da' : 'en';
    const text = c.turns[0].text;
    // the model each outgoing request body names, read at the fetch itself
    const wire: string[] = [];
    const fetchFn: typeof fetch = (url, init) => { wire.push(JSON.parse(String(init?.body ?? '{}')).model); return fetch(url, init); };
    const sent = await send(e, newTalk(), text, { ask: claudeAsk(() => key, { lang: () => lang, fetchFn }), now, tz: TZ, lang });
    if (!sent.ok) throw new Error(`${id}: ${sent.error}`);
    const a = sent.answer;
    // routed to the expected tier, every call on the wire went to that tier's brain, and a real answer, not the fallback (GPT review, PR #168)
    if (a.tier !== tier) throw new Error(`${id}: routed to ${a.tier}, expected ${tier}`);
    if (!wire.length) throw new Error(`${id}: no request reached Claude`);
    const bad = wire.filter((m) => m !== COACH_BRAINS[tier]);
    if (bad.length) throw new Error(`${id}: sent to ${bad.join(', ')}, not ${COACH_BRAINS[tier]}`);
    if (a.model !== COACH_BRAINS[tier]) throw new Error(`${id}: reported ${a.model}, not ${COACH_BRAINS[tier]}`);
    if (a.fellBack) throw new Error(`${id}: the plain fallback was shown, not a model answer`);
    total += a.usd;
    console.log(`\n── ${id} · ${a.tier} · ${a.model} · $${a.usd.toFixed(4)} · ${(a.ms / 1000).toFixed(1)} s${a.retried ? ' · retried' : ''}\n${c.person.name}: ${text}\nCoach: ${a.shown.text}${a.shown.offers.length ? `\n[buttons: ${a.shown.offers.map((o) => o.label).join('; ')}]` : ''}`);
  }
  console.log(`\ntotal $${total.toFixed(4)} for ${PICKS.length} answers`);
});
