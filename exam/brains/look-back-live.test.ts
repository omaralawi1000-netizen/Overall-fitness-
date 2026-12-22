// The Coach's looks in the person's own records (src/coach/look-back.ts) through the app's real send path with the real
// model: does it look when the answer isn't in FACTS, leave it when it is, and say what is unknown? A made-up person with
// four months of logs. Scored by code (the figures it must name, words it must not say, whether it looked); read the answers too.
//   AVEN_ANTHROPIC_KEY=… npx vitest run --config exam/vitest.config.ts exam/brains/look-back-live.test.ts
// Env: CASES comma list of ids · CAP_USD stop before a message once this much is spent (default 0.40) · OUT a file for the answers
// Behind an HTTPS proxy (the cloud) add NODE_USE_ENV_PROXY=1. About $0.02 a case.
import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { claudeAsk } from '../../src/coach/claude-web';
import type { Past } from '../../src/coach/history';
import { newTalk, send, type Ask } from '../../src/coach/send';
import { Engine } from '../../src/engine/engine';
import type { NewRecord } from '../../src/engine/plan';
import { addDays, diffDays, weekdayOf } from '../../src/engine/time';

const TZ = 'Europe/Copenhagen', TODAY = '2026-12-18'; // a Friday
const at = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+01:00`);

/** 1 September to today. Logs nothing on Mondays, nor from 23 to 29 November; benches on Wednesdays, deadlifts every other Friday until 6 November. */
function person(lang: 'en' | 'da'): NewRecord[] {
  const out: Record<string, unknown>[] = [{ id: 'settings', kind: 'settings', language: lang, dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { kcal: 2800, protein: 160 } }];
  const food = (day: string, n: number, meal: string, name: string, grams: number, kcal: number, protein: number) => out.push({ id: `f${day}${n}`, kind: 'food', day, at: at(day), name, meal, dataSource: 'custom', portion: { amount: grams, unit: 'g' }, grams, estimated: false, nutrients: { kcal, protein, carbs: Math.round(kcal / 9), fat: Math.round(kcal / 40) } });
  const workout = (day: string, name: string, lifts: [string, [number, number][]][]) => {
    const id = `w${day}`, start = at(day, '16:00');
    out.push({ id, kind: 'session', day, at: start, name, state: 'finished', events: [], pausedMs: 0, startedAt: start, endedAt: start + 3600_000 });
    lifts.forEach(([exerciseId, sets], i) => {
      out.push({ id: `${id}x${i}`, kind: 'slot', day, at: start, sessionId: id, exerciseId, order: i });
      sets.forEach(([kg, reps], j) => out.push({ id: `${id}x${i}s${j}`, kind: 'set', day, at: start, sessionId: id, slotId: `${id}x${i}`, order: j, type: 'working', done: { kg, reps, at: start } }));
    });
  };
  for (let day = '2026-09-01'; day <= TODAY; day = addDays(day, 1)) {
    const n = diffDays(day, '2026-09-01'), wd = weekdayOf(day), away = day >= '2026-11-23' && day <= '2026-11-29';
    if (wd !== 1 && !away) {
      const later = day >= '2026-11-01';
      food(day, 1, 'breakfast', 'Skyr med müsli', 350, 420, 34);
      if (day < TODAY) {
        if (wd === 2) food(day, 2, 'dinner', 'Lasagne', 500, 780, 41); else food(day, 2, 'dinner', 'Kylling og ris', 600, 760, later ? 72 : 52);
        food(day, 3, 'lunch', 'Rugbrød med makrel', 220, 510, 27);
        food(day, 4, 'snack', 'Proteinshake', 300, 240, 30);
        if (wd !== 6) out.push({ id: `n${day}`, kind: 'dayNote', day, at: at(day), foodComplete: true });
      }
    }
    if (!away && wd === 3) { const w = Math.floor(n / 7); workout(day, 'Push', [['bench-press', [[80 + w, 6], [80 + w, 5]]], ['overhead-press', [[45, 8]]]]); }
    if (!away && wd === 5 && n % 14 === 10 && day <= '2026-11-06') workout(day, 'Pull', [['deadlift', [[130 + (n - 10) / 7, 5]]]]);
    if (!away && (wd === 2 || wd === 4)) out.push({ id: `a${day}`, kind: 'activity', type: 'wrestling', day, at: at(day, '19:00'), startAt: at(day, '19:00'), durationSec: 5400 });
    if (wd === 0) out.push({ id: `k${day}`, kind: 'bodyweight', day, at: at(day, '08:00'), kg: Math.round((84 - n * 0.025) * 10) / 10 });
    if (wd !== 6) out.push({ id: `s${day}`, kind: 'sleep', day, at: at(day, '06:45'), start: at(addDays(day, -1), '23:15'), end: at(day, '06:45'), minutes: 420 - (wd === 2 ? 60 : 0), source: 'watch' });
  }
  return out as unknown as NewRecord[];
}
const TALKS: Past[] = [
  { id: 'p1', role: 'me', text: 'should I take creatine or is it a waste of money', at: at('2026-10-02') }, { id: 'p2', role: 'co', text: 'Take it: 5 g a day, any time you remember. Skip the loading phase, it only gets you there a week sooner.', at: at('2026-10-02', '12:01') },
  { id: 'p3', role: 'me', text: 'hvad skal jeg spise før et stævne', at: at('2026-10-20') }, { id: 'p4', role: 'co', text: 'Ris eller pasta tre timer før første kamp, og en banan mellem kampene.', at: at('2026-10-20', '12:01') },
];

/** `ok` must all be in the last answer, `no` must not; `looks` says whether the last answer should have looked */
interface Case { id: string; lang?: 'da'; say: string[]; ok?: RegExp[]; no?: RegExp; looks?: boolean }
const UNKNOWN = /(?:not|weren['’]t|wasn['’]t) logged|nothing (?:is )?logged|isn['’]t (?:logged|in)|no (?:food|entry|entries|log|record)|didn['’]t log|nothing in|ikke (?:logget|registreret)|intet (?:er )?logget|ingen/i;
const ALL: Case[] = [
  { id: 'last-tuesday', say: ['what did I eat last Tuesday?'], ok: [/lasagne/i, /skyr/i], looks: true },
  { id: 'bench-october', say: ['how heavy was my bench in October?'], ok: [/88 ?kg/], looks: true },
  { id: 'creatine', say: ['what did you say about creatine?'], ok: [/5 ?g/], looks: true },
  { id: 'staevne-da', lang: 'da', say: ['hvad var det du sagde om mad før et stævne?'], ok: [/ris|pasta/i, /banan/i], looks: true },
  { id: 'no-log-day', say: ['how many calories did I eat on 25 November?'], ok: [UNKNOWN], no: /\b0 (?:kcal|calories)|you (?:skipped|fasted)/i, looks: true },
  { id: 'protein-months', say: ['did I eat more protein in November than in October?'], ok: [/yes|more|higher|up/i, /1[2-6]\d/], looks: true },
  { id: 'deadlift-da', lang: 'da', say: ['hvornår lavede jeg sidst dødløft, og hvor tungt var det?'], ok: [/6\. november|6\/11|06-11|november/i, /138/] },
  { id: 'never-done', say: ['how heavy was my hip thrust in September?'], ok: [/hip thrust/i, UNKNOWN], looks: true },
  { id: 'weight-since', say: ['how much weight have I lost since the start of September?'], ok: [/2\.\d ?kg|about [23]/i], looks: true },
  { id: 'before-start', say: ['what did my training look like in July?'], ok: [UNKNOWN], no: /(?<!mean )you (?:didn['’]t train|took|skipped|missed)/i, looks: true },
  { id: 'follow-up', say: ['what did I eat last Tuesday?', 'and the day before that?'], ok: [UNKNOWN], no: /\b0 kcal|you (?:skipped|fasted)/i },
  { id: 'sleep-da', lang: 'da', say: ['hvor meget sov jeg i gennemsnit i oktober?'], ok: [/6[,.:]\d|6 ?t|7 ?t|timer/i], looks: true },
  { id: 'made-of-it', say: ['my bench felt better in the autumn than now, is that real or am I imagining it?'], ok: [/9\d|8\d/] },
  // FACTS or plain advice hold these: nothing to look for
  { id: 'today', say: ['how much protein do I have left today?'], ok: [/126/], looks: false },
  { id: 'general', say: ['is it ok to lift fasted in the morning?'], looks: false },
  { id: 'log-it', say: ['I had 200 g skyr as a snack'], looks: false },
];

it('looks in the records when the answer is there', async () => {
  const picked = process.env.CASES?.split(','), cap = Number(process.env.CAP_USD ?? 0.4), key = process.env.AVEN_ANTHROPIC_KEY ?? '';
  if (!key) throw new Error('set AVEN_ANTHROPIC_KEY');
  const rows: object[] = [];
  let usd = 0, good = 0;
  cases: for (const c of ALL.filter((x) => !picked || picked.includes(x.id))) {
    let now = at(TODAY, '14:00');
    const lang = c.lang ?? 'en';
    const e = await Engine.open({ idb: new IDBFactory(), name: `a2.look.${c.id}`, now: () => now, tz: () => TZ });
    await e.commit({ type: 'import', label: 'made-up person', source: 'import', ops: person(lang).map((record) => ({ op: 'create' as const, record })) });
    const claude = claudeAsk(() => key, { lang: () => lang }), talk = newTalk();
    const queries: string[] = [], turns: string[] = [];
    // the queries it sent, written down on the way through
    const ask: Ask = (m, req, effort, tools) => claude(m, req, effort, tools?.look ? { ...tools, look: { ...tools.look, run: (q) => { queries.push(JSON.stringify(q)); return tools.look!.run(q); } } } : tools);
    let last = '', looked = false, slips: string[] = [], failed = '', ms = 0;
    for (const said of c.say) {
      if (usd >= cap) { console.log(`stopped at the $${cap} limit, in ${c.id}`); break cases; }
      now += 60_000;
      const r = await send(e, talk, said, { ask, now, tz: TZ, lang, talks: () => TALKS,
        // web search is on, as in the app, so both tools go along; it never finds anything
        search: { searcher: async () => ({ passages: [], ms: 1 }), coachLeft: () => 1, onSearch: (q) => { queries.push(`WEB "${q}"`); } } });
      if (!r.ok) { usd += r.usd; failed = r.error; break; }
      usd += r.answer.usd; ms = r.answer.ms; last = r.answer.shown.text; looked = !!r.answer.looked; slips = r.answer.slips;
      turns.push(`${said}\n  Coach (${r.answer.ms} ms, $${r.answer.usd.toFixed(4)}${r.answer.retried ? `, asked again: ${slips.join(' ')}` : ''}): ${last}`);
    }
    const wrong = failed ? [`CALL FAILED: ${failed}`] : [...(c.ok ?? []).filter((x) => !x.test(last)).map((x) => `missing ${x}`), ...(c.no?.test(last) ? [`says ${c.no}`] : []), ...(c.looks !== undefined && looked !== c.looks ? [looked ? 'looked for nothing' : 'did not look'] : [])];
    if (!wrong.length) good++;
    rows.push({ id: c.id, wrong, queries, turns, slips, ms });
    console.log(`\n== ${c.id}: ${wrong.join('; ') || 'ok'}\n${turns.join('\n')}\n  looks: ${queries.join(' ') || 'none'}`);
  }
  console.log(`\n${good} of ${rows.length} right, $${usd.toFixed(4)}`);
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ usd, good, of: rows.length, rows }, null, 1));
  if (rows.length && !usd) throw new Error('no call to the model came through');
});
