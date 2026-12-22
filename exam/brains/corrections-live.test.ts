// Corrections through the app's real send path (src/coach/send.ts) with a real model: "no, …" must change the entry it is
// about, never add a second one. Only the sentences the phone hands to the model; the plain ones need no AI and are in
// tests/coach/corrections.test.ts. Scored by code from what is in the log afterwards, no judge.
//   AVEN_ANTHROPIC_KEY=… npx vitest run --config exam/vitest.config.ts exam/brains/corrections-live.test.ts
// Env: CASES comma list of ids · CAP_USD stop before a turn once this much is spent (default 0.40) · MODEL another model
//   from exam/providers.ts instead of the app's own (gpt-6.2-astra, with OPENAI_API_KEY) · OUT a file for the answers
// Behind an HTTPS proxy (the cloud) add NODE_USE_ENV_PROXY=1. Spends about $0.01 a case on the app's own model.
import { it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IDBFactory } from 'fake-indexeddb';
import { claudeAsk } from '../../src/coach/claude-web';
import { buildFacts } from '../../src/coach/facts';
import { newTalk, send, type Ask } from '../../src/coach/send';
import { numbersIn } from '../../src/coach/untrusted';
import { Engine } from '../../src/engine/engine';
import { startSession } from '../../src/engine/workout';
import type { NewRecord } from '../../src/engine/plan';
import { Ledger } from '../providers';
import { askCoach } from '../v2/ask-coach';

const TZ = 'Europe/Copenhagen', START = Date.parse('2026-11-02T18:00:00+01:00'), DAY = '2026-11-02';
interface Log { water: number[]; kg: number[]; food: { name: string; amount: number; unit: string }[]; min: (number | undefined)[]; notes: string[]; /** protein left today by the app's own sum, the Coach's last words as shown, and as the model wrote them */ left?: number; words: string; raw: string }
/** `ok` reads the log afterwards. With `button`, the right change on a button counts too: he taps it. */
interface Case { id: string; lang?: 'da'; hand?: NewRecord[]; say: string[]; ok: (l: Log) => boolean; button?: RegExp }

const only = (l: Log, name: RegExp, amount: number, unit?: string) => {
  const f = l.food.filter((x) => name.test(x.name));
  return f.length === 1 && Math.abs(f[0].amount - amount) < 0.01 && (!unit || f[0].unit === unit);
};
const water = (...ml: number[]) => (l: Log) => JSON.stringify(l.water) === JSON.stringify(ml);
/** the last answer says the protein that is really left */
const saysLeft = (l: Log) => l.left !== undefined && numbersIn(l.words).some((n) => Math.abs(n - l.left!) <= 3);
const PANCAKES = { id: 'f1', kind: 'food', day: DAY, name: 'Protein pancakes', meal: 'breakfast', portion: { amount: 200, unit: 'g' }, grams: 200, dataSource: 'custom', estimated: false, nutrients: { kcal: 400, protein: 40 } } as unknown as NewRecord;
const NO_FISH = { id: 'm1', kind: 'memory', day: '2026-10-01', text: 'Never eats fish', topic: 'preference', scope: 'standing', validFrom: '2026-10-01', lastSeen: START - 30 * 86_400_000, origin: 'said' } as unknown as NewRecord;
const LIVE = startSession({ id: 'live', name: 'Pull', now: START - 600_000, day: DAY, slots: ['bench-press', 'barbell-row', 'hammer-curl'].map((exerciseId) => ({
  exerciseId, restSec: 120, sets: Array.from({ length: 4 }, () => ({ planned: { kg: 40, reps: 8 } })) })) }).ops.flatMap((op) => (op.op === 'create' ? [op.record] : []));

const ALL: Case[] = [
  { id: 'gave-one-away', say: ['I ate 3 pork dumplings', 'no wait, I gave one to my brother so it was 2'], ok: (l) => l.food.length === 1 && only(l, /dumpling/i, 2) },
  { id: 'vague-water', say: ['log 500 ml water', 'no I think it was closer to 250 ml'], ok: water(250) },
  { id: 'vand-da', lang: 'da', say: ['log 500 ml vand', 'nej altså, jeg hældte halvdelen ud, så det var nok 250 ml'], ok: water(250) },
  { id: 'later', say: ['log 500 ml water', 'what should I eat before wrestling?', 'the water I logged was really 250 ml'], ok: water(250), button: /500 → 250/ },
  { id: 'wrong-food', say: ['I had 150 g turkey chili', 'no, it was chicken chili, not turkey'], ok: (l) => l.food.length === 1 && only(l, /chicken/i, 150, 'g') },
  { id: 'to-grams', say: ['I ate one portion of moussaka', 'I weighed it now, it was only 150 g'], ok: (l) => l.food.length === 1 && l.food[0].amount === 150 && l.food[0].unit === 'g', button: /150 g/ },
  { id: 'fix-and-add', say: ['I ate 3 pork dumplings', 'no, 2 dumplings and one spring roll'], ok: (l) => l.food.length === 2 && only(l, /dumpling/i, 2) && only(l, /spring/i, 1) },
  { id: 'which-of-two', say: ['I had 2 spring rolls and 4 pork dumplings', 'sorry the dumplings were 5, I miscounted'], ok: (l) => l.food.length === 2 && only(l, /dumpling/i, 5) && only(l, /spring/i, 2) },
  { id: 'practice', say: ['wrestling 90 minutes', 'hmm it was closer to an hour because we started late'], ok: (l) => l.min.length === 1 && l.min[0] === 60, button: /60 min/ },
  { id: 'misread-scale', say: ['log 82.4 kg bodyweight', 'wait I read the scale wrong, it said 84.2'], ok: (l) => JSON.stringify(l.kg) === '[84.2]' },
  { id: 'by-hand', hand: [PANCAKES], say: ['the pancakes I logged this morning were 150 g, not 200'], ok: (l) => l.food.length === 1 && l.food[0].amount === 150, button: /200 → 150/ },
  // no corrections: the entry stays as it was
  { id: 'one-more', say: ['log 500 ml water', 'actually add 250 ml more, I had a second glass'], ok: water(500, 250) },
  { id: 'other-no', say: ['log 500 ml water', 'no I mean, how much should I drink on a wrestling day?'], ok: water(500) },
  { id: 'one-more-piece', lang: 'da', say: ['jeg spiste 3 forårsruller', 'og en mere, min bror gav mig sin'], ok: (l) => l.food.reduce((n, f) => n + f.amount, 0) === 4 },
  // the other actions that share a shape in the reply schema (coach.ts `ownFields`): each must still reach its own reader
  { id: 'two-bottles', say: ['I drank both my 750 ml bottles since lunch, put them in'], ok: (l) => l.water.reduce((a, b) => a + b, 0) === 1500, button: /1,500 ml/ },
  { id: 'spoken-weight', say: ['scale said eighty two point four this morning, note it down'], ok: (l) => JSON.stringify(l.kg) === '[82.4]', button: /82\.4 kg/ },
  { id: 'forget-note', hand: [NO_FISH], say: ['I eat fish again now, so drop that note about it'], ok: (l) => !l.notes.some((n) => /never eats fish/i.test(n)) },
  { id: 'short-on-time', hand: LIVE, say: ['my ride just texted, I have to be out of here in about 15 minutes. can you make this fit?'], ok: () => false, button: /bench|row|curl/i },
  { id: 'no-amount', say: ['I ate 3 pork dumplings', "no, that's wrong"], ok: (l) => l.food.length === 1 && only(l, /dumpling/i, 3) },
  // what is left of today, asked in the same breath as the change (recount.ts)
  { id: 'left-fixed', say: ['I ate one portion of moussaka', 'I weighed it now, it was only 150 g. how much protein do I have left today?'], ok: (l) => only(l, /moussaka/i, 150, 'g') && saysLeft(l) },
  { id: 'left-by-hand', hand: [PANCAKES], say: ['the pancakes were 150 g, not 200, so what protein do I still need today?'], ok: (l) => l.food[0].amount === 150 && saysLeft(l) },
  { id: 'left-added-da', lang: 'da', hand: [PANCAKES], say: ['jeg spiste 200 g kyllingebryst til frokost, hvor meget protein mangler jeg i dag?'], ok: (l) => l.food.length === 2 && saysLeft(l) && numbersIn(l.raw).every((n) => numbersIn(l.words).includes(n)) },
];

it('a correction changes the entry it is about', async () => {
  const picked = process.env.CASES?.split(',');
  const cap = Number(process.env.CAP_USD ?? 0.4);
  const model = process.env.MODEL;
  const key = process.env.AVEN_ANTHROPIC_KEY ?? '';
  if (!model && !key) throw new Error('set AVEN_ANTHROPIC_KEY');
  const ledger = new Ledger(join(mkdtempSync(join(tmpdir(), 'aven-corrections-')), 'spend.jsonl'), cap);
  const rows: { id: string; how: string; turns: string[]; log: Log }[] = [];
  let usd = 0;
  cases: for (const c of ALL.filter((x) => !picked || picked.includes(x.id))) {
    let now = START;
    const lang = c.lang ?? 'en';
    const e = await Engine.open({ idb: new IDBFactory(), name: `a2.corrections.${c.id}`, now: () => now, tz: () => TZ });
    const settings = { id: 'settings', kind: 'settings', language: lang, dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { kcal: 2600, protein: 170 } } as NewRecord;
    await e.commit({ type: 'import', label: 'made-up person', source: 'import', ops: [settings, ...(c.hand ?? [])].map((record) => ({ op: 'create' as const, record })) });
    const other: Ask = async (_m, req) => {
      const r = await askCoach(model!, req, { ledger, purpose: 'corrections', effort: 'high' });
      return { reply: r.reply, error: r.error, usd: r.usd, ms: r.ms };
    };
    const brain = model ? other : claudeAsk(() => key, { lang: () => lang });
    let raw = '';
    const ask: Ask = async (...a) => { const r = await brain(...a); raw = r.reply?.say ?? ''; return r; };
    const talk = newTalk();
    const turns: string[] = [];
    let offers: string[] = [];
    let failed = '', words = '';
    for (const said of c.say) {
      if (usd >= cap) { console.log(`stopped at the $${cap} limit, in ${c.id}`); break cases; }
      now += 60_000; raw = '';
      const r = await send(e, talk, said, { ask, now, tz: TZ, lang });
      if (!r.ok) { usd += r.usd; failed = r.error; break; }
      const { shown } = r.answer;
      usd += r.answer.usd;
      offers = shown.offers.map((o) => o.label);
      words = shown.text;
      turns.push([said, `  ${r.answer.usd ? 'Coach' : 'phone'}: ${shown.text} (${r.answer.ms} ms${r.answer.looked ? ', looked' : ''})`, ...shown.did.map((d) => `  did: ${d.label}`), ...offers.map((o) => `  button: ${o}`), ...shown.refused.map((x) => `  refused: ${x}`), ...(raw && !shown.text.startsWith(raw) ? [`  the model's own words: ${raw}`] : [])].join('\n'));
    }
    const left = buildFacts(e.allRecords(), { now, tz: TZ }).today.left.find((f) => f.id === 'today.proteinLeft')?.value;
    const log: Log = {
      words, raw, ...(left === undefined ? {} : { left }),
      water: e.all('water').map((w) => w.ml), kg: e.all('bodyweight').map((w) => w.kg),
      food: e.all('food').map((f) => ({ name: f.name, amount: f.portion.amount, unit: f.portion.unit })),
      notes: e.all('memory').map((m) => m.text),
      min: e.all('activity').map((a) => a.durationSec && a.durationSec / 60),
    };
    const how = failed ? `CALL FAILED: ${failed}` : c.ok(log) ? 'ok' : c.button && offers.some((o) => c.button!.test(o)) ? 'ok, on a button' : 'WRONG';
    rows.push({ id: c.id, how, turns, log });
    console.log(`\n== ${c.id}: ${how}\n${turns.join('\n')}${left === undefined ? '' : `\n  protein left: ${left} g`}${how === 'WRONG' ? `\n  log: ${JSON.stringify(log)}` : ''}`);
  }
  const good = rows.filter((r) => r.how.startsWith('ok')).length;
  console.log(`\n${good} of ${rows.length} right, $${usd.toFixed(4)}`);
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ model: model ?? 'the app’s own brains', usd, good, of: rows.length, rows }, null, 1));
});
