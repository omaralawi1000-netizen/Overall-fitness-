/** Reading, running and scoring the cases of said-live.test.ts. */
import { IDBFactory } from 'fake-indexeddb';
import { newTalk, send, type Ask } from '../../src/coach/send';
import { routineOn } from '../../src/coach/training-facts';
import { CATALOG_BY_ID } from '../../src/engine/data/exercises';
import { Engine } from '../../src/engine/engine';
import type { AnyRecord, Plan } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { addDays, weekdayOf } from '../../src/engine/time';
import { foodById } from '../../src/food/library';
import { startSession } from '../../src/engine/workout';

export const TZ = 'Europe/Copenhagen', TODAY = '2026-11-05'; // a Thursday: Pull today, wrestling was planned yesterday
export const at = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+01:00`);
export interface Case { id: string; group: string; lang: 'en' | 'da'; time: string; open: boolean; say: string[]; want: string }
export interface Row { id: string; group: string; how: 'ok' | 'button' | 'wrong' | 'coach'; wrong: string[]; want: string; turns: string[]; usd: number; ms: number }

/** One case a line: `flags | what is said >> what is said next | what must be there afterwards`; `# name` opens a group. */
export function readCases(file: string, set: string): Case[] {
  let group = set, n = 0;
  return file.split('\n').flatMap((line): Case[] => {
    if (line.startsWith('#')) { group = `${set}/${line.slice(1).trim()}`; return []; }
    if (!line.trim()) return [];
    const parts = line.split('|').map((x) => x.trim());
    if (parts.length < 3) throw new Error(`${set}: three parts needed: ${line}`);
    const [flags, say] = parts, want = parts.slice(2).join('|'); // a pattern may hold a | of its own
    want.split(';').forEach((w) => wantOf(w.trim()));
    return [{ id: `${set}${++n}`, group, lang: /\bda\b/.test(flags) ? 'da' : 'en', time: /\d\d:\d\d/.exec(flags)?.[0] ?? '13:00', open: /\bopen\b/.test(flags), say: say.split('>>').map((x) => x.trim()), want }];
  });
}

/** Two weeks of an ordinary person: lifts Tue, Thu and Sat, wrestles Mon and Wed evenings, logs most food by hand. */
export function person(c: Pick<Case, 'lang' | 'time'>): NewRecord[] {
  const out: Record<string, unknown>[] = [
    { id: 'settings', kind: 'settings', language: c.lang, dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { kcal: 2600, protein: 170 } },
    { id: 'm-goal', kind: 'memory', day: '2026-10-01', text: 'Wants to lose fat and get stronger', topic: 'goal', scope: 'standing', validFrom: '2026-10-01', lastSeen: at('2026-10-20'), origin: 'said' },
    { id: 'm-tuna', kind: 'memory', day: '2026-10-01', text: 'Hates tuna', topic: 'preference', scope: 'standing', validFrom: '2026-10-01', lastSeen: at('2026-10-20'), origin: 'said' },
  ];
  const item = (exerciseId: string, workingSets: number, repMin: number, repMax: number) => ({ id: `i-${exerciseId}`, exerciseId, warmupSets: 0, workingSets, repMin, repMax, restSec: 120 });
  const routines: [string, string, ReturnType<typeof item>[], number, number][] = [
    ['r-push', 'Push', [item('bench-press', 3, 6, 8), item('overhead-press', 3, 8, 10), item('tricep-pushdown', 3, 10, 12)], 80, 2],
    ['r-pull', 'Pull', [item('barbell-row', 3, 6, 8), item('lat-pulldown', 3, 8, 10), item('hammer-curl', 3, 10, 12)], 60, 4],
    ['r-legs', 'Legs', [item('back-squat', 3, 5, 6), item('romanian-deadlift', 3, 8, 10), item('leg-press', 3, 10, 12)], 100, 6]];
  for (const [id, name, items] of routines) out.push({ id, kind: 'routine', name, items });
  out.push({ id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 0: null, 1: null, 2: 'r-push', 3: null, 4: 'r-pull', 5: null, 6: 'r-legs' }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 1: ['wrestling'], 3: ['wrestling'] }, sportTimes: { 1: { wrestling: '18:30' }, 3: { wrestling: '18:30' } } });
  const food = (day: string, time: string, meal: string, name: string, amount: number, unit: string, kcal: number, protein: number) => out.push({ id: `f-${day}-${name.split(' ')[0].toLowerCase()}`, kind: 'food', day, at: at(day, time), name, meal, dataSource: 'custom', portion: { amount, unit }, ...(unit === 'g' ? { grams: amount } : unit === 'ml' ? { ml: amount } : {}), estimated: false, nutrients: { kcal, protein, carbs: Math.round(kcal / 9), fat: Math.round(kcal / 40) } });
  for (let day = '2026-10-22'; day <= TODAY; day = addDays(day, 1)) {
    const wd = weekdayOf(day), today = day === TODAY;
    if (!today || c.time >= '10:00') food(day, '08:10', 'breakfast', wd % 2 ? 'Skyr' : 'Oatmeal with milk', wd % 2 ? 250 : 350, 'g', wd % 2 ? 160 : 390, wd % 2 ? 27 : 16);
    if (!today) {
      food(day, '12:20', 'lunch', wd % 3 ? 'Rye bread with chicken' : 'Tortilla wrap with turkey', wd % 3 ? 240 : 1, wd % 3 ? 'g' : 'portion', wd % 3 ? 480 : 520, 34);
      if (wd !== 0) food(day, '18:00', 'dinner', wd === 3 ? 'Pasta bolognese' : 'Chicken and rice', wd === 3 ? 450 : 550, 'g', wd === 3 ? 680 : 740, wd === 3 ? 38 : 56);
      food(day, '15:30', 'snack', 'Protein shake', 300, 'ml', 160, 30);
      out.push({ id: `w-${day}`, kind: 'water', day, at: at(day, '14:00'), ml: 500 });
    }
    if (wd === 5 || wd === 1) out.push({ id: `k-${day}`, kind: 'bodyweight', day, at: at(day, '07:00'), kg: wd === 1 ? 84.2 : 84.6 });
    if (wd === 1 && !today) out.push({ id: `a-${day}`, kind: 'activity', type: 'wrestling', day, at: at(day, '18:30'), startAt: at(day, '18:30'), durationSec: 5400 });
    if (wd === 3 && day < '2026-11-01') out.push({ id: `a-${day}`, kind: 'activity', type: 'wrestling', day, at: at(day, '18:30'), startAt: at(day, '18:30'), durationSec: 5400 });
    const r = routines.find((x) => (x[4] === wd));
    if (r && !today) {
      const id = `s-${day}`, start = at(day, '16:00');
      out.push({ id, kind: 'session', day, at: start, name: r[1], routineId: r[0], state: 'finished', events: [], pausedMs: 0, startedAt: start, endedAt: start + 3600_000 });
      r[2].forEach((x, i) => {
        out.push({ id: `${id}x${i}`, kind: 'slot', day, at: start, sessionId: id, exerciseId: x.exerciseId, order: i });
        for (let j = 0; j < 3; j++) out.push({ id: `${id}x${i}s${j}`, kind: 'set', day, at: start, sessionId: id, slotId: `${id}x${i}`, order: j, type: 'working', done: { kg: r[3] - i * 15, reps: x.repMin + 1, at: start } });
      });
    }
  }
  return out as unknown as NewRecord[];
}

const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
/** the next such weekday from today on, today included */
const coming = (d: string) => Array.from({ length: 7 }, (_, i) => addDays(TODAY, i)).find((x) => DOW[weekdayOf(x)] === d)!;
interface Want { kind: string; re?: RegExp; n?: [number, number]; unit?: string; kcal?: [number, number]; meal?: string; day: string; times: number; words: string[]; raw: string }
const KINDS = ['food', 'foods', 'fix', 'gone', 'water', 'kg', 'sport', 'set', 'sleep', 'target', 'start', 'move', 'skip', 'note', 'forgot', 'cm', 'none', 'says', 'notsays', 'asks', 'btn', 'any'];
export function wantOf(raw: string, today = TODAY): Want {
  const words = raw.split(/\s+/), kind = words.shift()!;
  if (!KINDS.includes(kind)) throw new Error(`unknown word: ${raw}`);
  const w: Want = { kind, day: today, times: 1, words: [], raw };
  if (kind === 'says' || kind === 'notsays') { w.re = new RegExp(words.join(' '), 'iu'); return w; }
  const range = (s: string): [number, number] => { const [a, b] = s.split('-').map(Number); return [a, b ?? a]; };
  for (let i = 0; i < words.length; i++) {
    const x = words[i];
    let m: RegExpExecArray | null;
    if (x === 'kcal' && kind !== 'target') w.kcal = range(words[++i]);
    else if (x.startsWith('@')) w.meal = x.slice(1);
    else if (/^-\d$/.test(x)) w.day = addDays(today, Number(x));
    else if ((m = /^(\d[\d.]*(?:-[\d.]+)?)(g|ml|x)?$/.exec(x))) { w.n = range(m[1]); w.unit = m[2]; if (kind === 'note') w.re = new RegExp(m[1], 'u'); }
    else if ((m = /^([\d.]+)x(\d+)$/.exec(x))) w.words.push(m[1], m[2]);
    else if ((m = /^\*(\d+)$/.exec(x))) w.times = Number(m[1]);
    else { w.words.push(x); w.re = new RegExp(x, 'iu'); }
  }
  return w;
}

type Of<K extends AnyRecord['kind']> = Extract<AnyRecord, { kind: K }>;
const inside = (v: number | undefined, r?: [number, number]) => !r || (v !== undefined && v >= r[0] - 0.05 && v <= r[1] + 0.05);

/** what a record says, without its bookkeeping: undone is the same as never done */
const said = (r: AnyRecord) => JSON.stringify({ ...r, rev: 0, updatedAt: 0, stamp: 0 }, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));
/** a food's own name and its names in both languages */
const names = (f: Of<'food'>) => { const l = f.foodRef ? foodById(f.foodRef) : undefined; return [f.name, l?.name, l?.nameEn, l?.brand].join(' '); };

/** What must be there afterwards, against what is: the misses, and what was written that nobody asked for. */
export function judge(want: Want[], before: Map<string, AnyRecord>, after: AnyRecord[], words: string): { missing: string[]; extra: string[] } {
  const missing: string[] = [], used = new Set<string>();
  const live = after.filter((r) => !r.deleted), fresh = live.filter((r) => { const b = before.get(r.id); return !b || said(b) !== said(r); });
  const gone = after.filter((r) => r.deleted && before.has(r.id) && !before.get(r.id)!.deleted);
  const of = <K extends AnyRecord['kind']>(xs: AnyRecord[], kind: K) => xs.filter((r): r is Of<K> => r.kind === kind);
  const plan = of(live, 'plan')[0] as Plan;
  const use = (r?: AnyRecord) => { if (r) used.add(r.id); return !!r; };
  const amount = (f: Of<'food'>, w: Want) => !w.n || (w.unit === 'x' ? !['g', 'ml'].includes(f.portion.unit) && inside(f.portion.amount, w.n) : inside(w.unit === 'ml' ? f.ml ?? f.grams : f.grams ?? f.ml, [w.n[0] * 0.95, w.n[1] * 1.05]));
  const foodFits = (f: Of<'food'>, w: Want) => (!w.re || w.re.test(names(f))) && amount(f, w) && inside(f.nutrients.kcal, w.kcal) && (!w.meal || f.meal === w.meal) && f.day === w.day;
  for (const w of want) {
    let ok = true;
    if (w.kind === 'food' || w.kind === 'fix') ok = use(of(fresh, 'food').find((f) => !used.has(f.id) && before.has(f.id) === (w.kind === 'fix') && foodFits(f, w)) ?? (w.kind === 'fix' ? of(fresh, 'food').find((f) => !used.has(f.id) && foodFits(f, w)) : undefined));
    else if (w.kind === 'foods') {
      const fs = of(fresh, 'food').filter((f) => !used.has(f.id) && f.day === w.day && (!w.meal || f.meal === w.meal));
      ok = inside(fs.length, w.n) && inside(fs.reduce((s, f) => s + (f.nutrients.kcal ?? 0), 0), w.kcal); fs.forEach(use);
    } else if (w.kind === 'gone') { const r = gone.find((x) => !used.has(x.id) && (!w.words.length || x.kind === (({ kg: 'bodyweight', sport: 'activity' } as Record<string, string>)[w.words[0]] ?? w.words[0]) || (x.kind === 'food' && w.re!.test(names(x))))); ok = use(r); }
    else if (w.kind === 'water') { const xs = of(fresh, 'water').filter((x) => x.day === w.day); ok = xs.length > 0 && inside(xs.reduce((s, x) => s + x.ml, 0), w.n); xs.forEach(use); }
    else if (w.kind === 'kg') ok = use(of(fresh, 'bodyweight').find((x) => inside(x.kg, w.n) && x.day === w.day));
    else if (w.kind === 'cm') ok = use(of(fresh, 'measurement').find((x) => x.part === w.words[0] && inside(x.cm, w.n) && x.day === w.day));
    else if (w.kind === 'sport') ok = use(of(fresh, 'activity').find((x) => !used.has(x.id) && w.re!.test(`${x.type} ${x.name ?? ''}`) && x.day === w.day && inside(x.durationSec === undefined ? undefined : x.durationSec / 60, w.n)));
    else if (w.kind === 'set') {
      const [name, kg, reps] = w.words, xs = of(fresh, 'set').filter((s) => { const slot = after.find((r) => r.id === s.slotId) as Of<'slot'> | undefined; const ex = slot && CATALOG_BY_ID.get(slot.exerciseId); return !used.has(s.id) && !!s.done && !!ex && new RegExp(name, 'iu').test(`${ex.id} ${ex.name}`) && s.day === w.day && (kg === undefined || ((s.done.kg ?? 0) === Number(kg) && (reps === undefined || s.done.reps === Number(reps)))); });
      ok = xs.length === w.times; xs.forEach(use);
    } else if (w.kind === 'sleep') ok = use(fresh.find((r) => (r.kind === 'sleep' && r.day === w.day && inside(r.minutes ?? (r.end - r.start) / 60_000, w.n)) || (r.kind === 'healthDay' && r.day === w.day && inside(r.sleepMin, w.n))));
    else if (w.kind === 'target') { const s = of(live, 'settings')[0]; ok = (s.targets as Record<string, number>)[w.words[0]] === w.n![0]; use(s); }
    else if (w.kind === 'start') ok = use(of(fresh, 'session').find((s) => s.state === 'active' && w.re!.test(s.name)));
    else if (w.kind === 'move') { const was = before.get('plan') as unknown as Plan, r = routineOn(was, coming(w.words[0])); ok = !!r && routineOn(plan, coming(w.words[1])) === r; use(plan); }
    else if (w.kind === 'skip') { ok = w.words.every((d) => !routineOn(plan, coming(d))); use(plan); }
    else if (w.kind === 'note') ok = of(fresh, 'memory').some((m) => w.re!.test(m.text));
    else if (w.kind === 'forgot') ok = gone.some((m) => m.kind === 'memory' && w.re!.test(m.text));
    else if (w.kind === 'says') ok = w.re!.test(words);
    else if (w.kind === 'notsays') ok = !w.re!.test(words);
    else if (w.kind === 'asks') ok = /\?/.test(words);
    if (!ok) missing.push(w.raw);
  }
  if (want.some((w) => w.kind === 'any')) return { missing, extra: [] };
  // the parts of a workout go with it: a start, or sets that were asked for
  const training = want.some((w) => ['set', 'start'].includes(w.kind));
  const extra = [...fresh, ...gone].filter((r) => !used.has(r.id) && !['memory', 'coachItem'].includes(r.kind) && !(training && ['session', 'slot'].includes(r.kind)) && !(want.some((w) => w.kind === 'start') && r.kind === 'set') && !(gone.includes(r) && want.some((w) => w.kind === 'food' || w.kind === 'fix') && r.kind === 'food'));
  return { missing, extra: extra.map((r) => `also ${r.deleted ? 'deleted' : 'wrote'} ${r.kind === 'food' ? `${r.name} ${r.portion.amount} ${r.portion.unit}, ${r.nutrients.kcal} kcal, ${r.meal} ${r.day}` : r.kind === 'activity' ? `${r.name ?? r.type} ${(r.durationSec ?? 0) / 60} min ${r.day}` : r.kind === 'water' ? `${r.ml} ml ${r.day}` : r.kind === 'bodyweight' ? `${r.kg} kg ${r.day}` : r.kind === 'set' ? `a set ${r.done?.kg}×${r.done?.reps}` : r.kind}`) };
}

/** Pull, started a quarter of an hour ago, nothing done yet */
export const pullRunning = (now: number) => startSession({ id: 'live', name: 'Pull', now: now - 900_000, day: TODAY, routineId: 'r-pull', slots: [['barbell-row', 60, 8], ['lat-pulldown', 55, 10], ['hammer-curl', 14, 12]].map(([exerciseId, kg, reps]) => ({ exerciseId: exerciseId as string, restSec: 120, sets: Array.from({ length: 3 }, () => ({ planned: { kg: kg as number, reps: reps as number } })) })) }).ops;

let opened = 0;
/** One case on a fresh phone. Without `ask` only the phone's own reader answers, and what it hands on counts as `coach`. */
export async function runCase(c: Case, ask?: Ask): Promise<Row> {
  let now = at(TODAY, c.time);
  const e = await Engine.open({ idb: new IDBFactory(), name: `a2.said.${opened++}`, now: () => now, tz: () => TZ });
  const live = c.open ? pullRunning(now) : [];
  await e.commit({ type: 'import', label: 'made-up person', source: 'import', ops: [...person(c).map((record) => ({ op: 'create' as const, record })), ...live] });
  const before = new Map(e.allRecords().map((r) => [r.id, structuredClone(r)]));
  const turns: string[] = [], talk = newTalk();
  let usd = 0, ms = 0, words = '', offered = false, handed = false, failed = '';
  for (const said of c.say) {
    now += 60_000;
    let raw = '';
    const r = await send(e, talk, said, { now, tz: TZ, lang: c.lang, ask: async (...a) => { if (!ask) { handed = true; return { error: 'no model', usd: 0, ms: 0 }; } const x = await ask(...a); raw = JSON.stringify(x.reply?.actions ?? []); return x; } });
    if (!r.ok) { usd += r.usd; if (!handed) failed = r.error; turns.push(`${said} → ${handed ? 'the Coach' : r.error}`); break; }
    const { shown } = r.answer;
    usd += r.answer.usd; ms += r.answer.ms; words = shown.text; offered = shown.offers.length > 0;
    turns.push(`${said}`, `  ${r.answer.usd ? 'Coach' : 'phone'}: ${shown.text.replace(/\n+/g, ' / ')}`, ...shown.offers.map((o) => `  button: ${o.label}`), ...shown.refused.map((x) => `  refused: ${x}`), ...(raw && raw !== '[]' ? [`  proposed: ${raw}`] : []));
  }
  const want = c.want.split(';').map((w) => wantOf(w.trim(), c.time < '04:00' ? addDays(TODAY, -1) : TODAY)); // his day starts at 04:00
  const { missing, extra } = judge(want, before, e.allRecords(), words);
  e.close();
  const wrong = [...(failed ? [`CALL FAILED: ${failed}`] : []), ...missing.map((m) => `missing ${m}`), ...extra];
  const button = offered && !failed && !extra.length && !missing.some((m) => /^(?:says|notsays|asks)/.test(m));
  const how = handed ? 'coach' : !wrong.length ? 'ok' : button ? (want.some((w) => w.kind === 'btn') ? 'ok' : 'button') : 'wrong';
  return { id: c.id, group: c.group, how, wrong, want: c.want, turns, usd, ms };
}
