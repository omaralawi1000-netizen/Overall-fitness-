/**
 * The Coach looks in the person's own records (docs/COACH.md §2 "Lookups"). The fact sheet holds today, the last 28 days'
 * averages and the recent lifts; this answers the rest: "what did I eat last Tuesday?", "how heavy was my bench in October?",
 * "what did you say about creatine?". Plain functions over the records: nothing is written, nothing leaves the phone except
 * the text that goes back into the answer.
 *
 * Whether to look, at what and how far back is the model's call, question by question: no words in the code set it off.
 * What the code owns:
 * - It counts. Averages, changes and bests come worked out, so the model never adds up a list.
 * - Missing is not zero (Omar, 2 Dec): a day with nothing logged says so and is unknown, and a day nobody marked complete is
 *   what was logged, not what was eaten.
 * - It fits: the most detailed view that has room is the one that goes back, and it says when it is a summary.
 */
import type { Activity, AnyRecord, Bodyweight, DayNote, FoodLog, HealthDay, Measurement, MemoryCard, NutrientKey, Routine, Session, Sleep, Slot, Water, WorkSet } from '../engine/model';
import { CATALOG_BY_ID, type CatalogExercise } from '../engine/data/exercises';
import { recordedWeighIns, trustedWeights } from '../engine/bodyweight';
import { tokens } from '../engine/parse/words';
import { matchExercises, SURE } from '../engine/parse/workout';
import { addDays, dayKeyAt, diffDays, isDayKey, startOfWeek, wallClock, weekdayOf } from '../engine/time';
import { exerciseName } from '../engine/training';
import { weekPlan, type PlannedItem } from '../engine/week';
import { SPORT_WORDS } from '../engine/week-words';
import { amountLabel, settingsOf } from '../food/day';
import { average, foodByDay, type DayFood } from '../food/totals';
import { knownNights, live, type Night } from '../health/sleep';
import { liftRecords, liftSessions, recordsBetween, type LiftSession, type RecordBroken } from '../progress/lifts';
import { addUp, count as counted, muscleSets, readTraining, type Count, type DoneSet, type Practice, type Training, type Workout } from '../progress/read';
import { bestText, setWords } from '../progress/words';
import { countOf, kgToDisplay } from '../engine/units';
import type { Past } from './history';
import { DAYS } from './training-facts';
import { numbersIn } from './untrusted';
import { byText } from '../engine/util';

/** The kinds of record the app keeps, not topics: which one holds the answer is the model's call. */
const KINDS = ['food', 'training', 'body', 'health', 'plan', 'talks'] as const;
type Kind = (typeof KINDS)[number];

/** The tool as any model takes it: a name, a description and a JSON schema (claude-web.ts passes it on as it is). */
export interface ToolSpec { name: string; description: string; input_schema: object }
export const LOOK_BACK_TOOL: ToolSpec = {
  name: 'look_back',
  description: [
    "Look in the person's own records of earlier days, as far back as they go: what they ate, workouts and every set, sport, body weight, measurements, sleep and watch data, the plan and routines, earlier talks with you and notes.",
    "FACTS already hold today (every entry, with its id), the last 28 days' averages and the recent lifts: logging or correcting something of today needs no look. Look when a good answer needs something of theirs that FACTS don't hold: another day, an earlier month, a comparison, one food or one lift over time, what they usually eat, something said before. You judge whether to look, at what and how far back; look before you say that you can't see it, or that something is the only one, the first or the last: FACTS show only the latest. Several looks at once are fine. Don't look for general advice or for what FACTS already say.",
    'What comes back counts as FACTS, so its numbers can be used. Averages, changes and bests are already worked out: use them as they are and never add up the lists yourself.',
    "Nothing logged means unknown: never zero, never skipped, never missed. Say plainly that it isn't logged. A day not marked complete is what they logged, maybe not all they ate; say so when it matters. A food, a drink, a weigh-in, sets, sleep or a sport they tell you about an older day is logged on that day (day in the action).",
    'Names are as they were logged, in Danish or English. If a word finds nothing, try the other language or a wider stretch once, then say that it isn\'t in the log.',
    "Answer the question itself, in a sentence or two of your own; don't read the list out and don't mention looking it up.",
  ].join('\n'),
  // four plain strings, all required: Claude builds one grammar out of this and the reply's schema, and optional fields or a
  // list of fixed words made it too large to accept (400, 22 Dec 2026)
  input_schema: {
    type: 'object',
    properties: {
      what: { type: 'string', description: `which records, one or more of: food (with water), training (workouts, lifts, sport; the weight lifted in all and the minutes of a sport, week by week), body (weight, measurements), health (sleep, steps, heart rate), plan (what was or is planned, routines), talks (what you two said, notes); "" for everything logged on those days` },
      from: { type: 'string', description: 'first day, before today, YYYY-MM-DD; "" for as far back as it goes' },
      to: { type: 'string', description: 'last day, YYYY-MM-DD, the same as from for one day; "" for up to today' },
      words: { type: 'string', description: 'only what matches: a lift ("bench press"), a food ("skyr"), a sport, a routine, a meal, a muscle, or what was talked about ("creatine"); "" for all of it' },
    },
    required: ['what', 'from', 'to', 'words'],
    additionalProperties: false,
  },
};

export interface LookEnv {
  now: number;
  tz: string;
  lang: 'en' | 'da';
  /** old conversations, oldest first (history.ts), without the message being answered */
  talks?: () => Past[];
  /** figures the fact sheet says never to quote (the very low food-log average, facts.ts `withheldNumbers`) */
  withhold?: number[];
}

/** At most this much text a look, and a turn: the lists are read by the model, and paid for, on every round. */
export const LOOK_LIMITS = { chars: 4500, turnChars: 9000, looks: 4 };

const r0 = (n: number) => Math.round(n);
const r1 = (n: number) => Math.round(n * 10) / 10;
const DA_MEAL: Record<string, string> = { breakfast: 'morgenmad', lunch: 'frokost', dinner: 'aftensmad middag', snack: 'mellemmåltid snacks' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** the weekday is given, never worked out by the model (facts.ts) */
export const dated = (day: string) => `${DAYS[weekdayOf(day)]} ${day}`;
const one = (s: string, max = 90) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const mean = (ns: number[]) => ns.reduce((a, b) => a + b, 0) / ns.length;
const hm = (min: number) => `${Math.floor(r0(min) / 60)} h ${String(r0(min) % 60).padStart(2, '0')} min`;
const clock = (ms: number, tz: string) => { const w = wallClock(ms, tz); return `${String(w.h).padStart(2, '0')}:${String(w.min).padStart(2, '0')}`; };

interface Range { from: string; to: string; today: string; open: boolean }
/** no first day asked for: as far back as the log goes */
const EVER = '2000-01-01';
const span = (r: Range) => (r.from === r.to ? dated(r.from) : r.from === EVER ? `everything up to ${dated(r.to)}` : `${dated(r.from)} to ${dated(r.to)}`);
const lengthOf = (r: Range) => diffDays(r.to, r.from) + 1;
const within = (r: Range) => (day: string) => day >= r.from && day <= r.to;
/** cut to the days a log can know about: never past today, never before its first entry */
function known(r: Range, first: string | undefined): Range | undefined {
  if (!first) return undefined;
  const from = r.from < first ? first : r.from, to = r.to > r.today ? r.today : r.to;
  return from <= to ? { ...r, from, to } : undefined;
}

/** `head` always goes back; under it the first of `views` (most detailed first) that has room. */
interface Section { head: string[]; views: string[][] }
function fit(s: Section, room: number): string {
  const head = s.head.join('\n').slice(0, room);
  const left = room - head.length - 60;
  for (const [i, v] of s.views.entries()) {
    const text = v.join('\n');
    if (text.length <= left) return [head, ...(i && v.length ? ['(A summary: look at a shorter stretch for the details.)'] : []), text].filter(Boolean).join('\n');
  }
  // even the shortest view is too long: its newest lines
  const out: string[] = [];
  let used = 0;
  for (const l of [...(s.views.at(-1) ?? [])].reverse()) { if (used + l.length + 1 > left) break; out.unshift(l); used += l.length + 1; }
  return [head, ...(out.length ? ['(Only the newest: look at a shorter stretch for the rest.)', ...out] : [])].join('\n');
}

/** The same days week by week (with the months, when there are several), then month by month. */
function grouped(days: string[], weekStart: 0 | 1, line: (label: string, days: string[], weekFrom?: string) => string): string[][] {
  const by = (key: (d: string) => string, label: (k: string) => string) => {
    const m = new Map<string, string[]>();
    for (const d of days) (m.get(key(d)) ?? m.set(key(d), []).get(key(d))!).push(d);
    return [...m].map(([k, ds]) => line(label(k), ds, k.length > 7 ? k : undefined));
  };
  const weeks = by((d) => startOfWeek(d, weekStart), (k) => `Week from ${dated(k)}`), months = by((d) => d.slice(0, 7), (k) => `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`);
  // "more in November than in October?": the months stand beside the weeks, or the model works them out itself
  return [months.length > 1 ? [...weeks, 'By month:', ...months] : weeks, months];
}

/** Which of the days have nothing, by name when they are few. */
function blankDays(r: Range, has: (d: string) => boolean, what: string): string[] {
  if (lengthOf(r) > 31) return [];
  const none = Array.from({ length: lengthOf(r) }, (_, i) => addDays(r.from, i)).filter((d) => !has(d) && d !== r.today);
  return none.length && none.length < lengthOf(r) ? [`${what} on: ${none.map((d) => `${DAYS[weekdayOf(d)].slice(0, 3)} ${d}`).join(', ')}. Unknown, not zero.`] : [];
}
const starts = (r: Range, first: string) => (r.from < first && !r.open ? [`The log starts on ${dated(first)}; nothing is known before it.`] : []);

const matcher = (words: string) => {
  const want = tokens(words);
  // "ups" is "up", "eggs" is "egg": the start of a word is enough, once it says something
  const near = (x: string, t: string) => x === t || (t.length >= 3 && x.startsWith(t)) || (x.length >= 3 && t.startsWith(x) && t.length - x.length <= 2);
  return (text: string) => { const have = tokens(text); return want.length > 0 && want.every((t) => have.some((x) => near(x, t))); };
};

// ── food ─────────────────────────────────────────────────

const MACROS: [NutrientKey, string][] = [['kcal', 'kcal'], ['protein', 'g protein'], ['carbs', 'g carbs'], ['fat', 'g fat']];

function food(records: AnyRecord[], r: Range, words: string, env: LookEnv, dayStart: number, weekStart: 0 | 1): Section {
  const all = foodByDay(records, dayStart);
  const water = new Map<string, number>();
  for (const w of live<Water>(records, 'water')) { const d = w.day ?? dayKeyAt(w.at, w.tz, dayStart); water.set(d, (water.get(d) ?? 0) + w.ml); }
  const first = [...all.keys(), ...water.keys()].sort()[0];
  const k = known(r, first);
  if (!k) return { head: [`FOOD, ${span(r)}: nothing logged${first ? ` (the food log starts on ${dated(first)})` : ' yet'}. What they ate is unknown, not zero.`], views: [] };
  const inside = within(k);
  const days = [...all.values()].filter((d) => inside(d.day)).sort((a, b) => byText(a.day, b.day));
  const macros = (f: Pick<FoodLog, 'nutrients'>) => MACROS.flatMap(([key, unit]) => (f.nutrients[key] === undefined ? [] : [`${r0(f.nutrients[key]!)} ${unit}`])).join(', ') || 'no numbers';
  const item = (f: FoodLog) => `${one(f.name)}${f.brand ? ` (${one(f.brand, 40)})` : ''}, ${amountLabel(f)}: ${macros(f)}${f.estimated ? ' (estimate)' : ''}`;
  // with its id, so "the lasagne on Tuesday was only 300 g" can be put right; the shorter views go without
  const entry = (n: number) => (f: FoodLog) => `${item(f)}${n <= 12 ? ` [id ${f.id}]` : ''}`;
  const state = (d: DayFood) => (d.day === r.today && !d.complete ? 'today, not over' : d.complete ? 'marked complete' : 'not marked complete, maybe not all they ate');

  if (words) {
    const hit = matcher(words);
    const found = days.flatMap((d) => d.foods.filter((f) => hit(`${f.name} ${f.brand ?? ''} ${f.meal} ${DA_MEAL[f.meal] ?? ''}`)).map((f) => ({ day: d.day, f })));
    if (found.length) {
      const on = [...new Set(found.map((x) => x.day))];
      const line = (label: string, ds: string[]) => `${label}: on ${countOf(ds.length, 'day')}`;
      return {
        head: [`FOOD matching "${one(words, 40)}", ${span(k)}: logged ${found.length === 1 ? 'once' : `${found.length} times`} on ${countOf(on.length, 'day')}, of ${countOf(days.filter((d) => d.entries).length, 'day')} with any food logged. First ${dated(on[0])}, last ${dated(on.at(-1)!)}.`, ...starts(r, first)],
        views: [on.map((day) => `${dated(day)}: ${found.filter((x) => x.day === day).map((x) => `${x.f.meal}: ${entry(found.length)(x.f)}`).join('; ')}`), on.map(dated), ...grouped(on, weekStart, line)],
      };
    }
  }

  const logged = days.filter((d) => d.entries);
  const complete = days.filter((d) => d.complete);
  // an average of incomplete days close to the figure FACTS withhold stays withheld here too
  const hidden = (value: number) => (env.withhold ?? []).some((w) => Math.abs(value - w) <= w / 10);
  // today isn't over, so it never goes into an average of whole stretches
  const avg = (ds: DayFood[]): string => {
    const past = ds.filter((d) => d.day !== r.today || d.complete);
    // figures that stand on the same days share one note
    const by = new Map<string, string[]>();
    for (const [key, unit] of MACROS) {
      const a = average(past, key);
      if (!a) continue;
      const basis = `${a.basis === 'complete' ? countOf(a.days, 'complete day') : `only what was logged, ${countOf(a.days, 'day')}`}${a.estimatedDays ? `, ${a.estimatedDays} with estimates` : ''}`;
      const value = key === 'kcal' && a.basis === 'logged' && hidden(a.value) ? 'calories withheld: the log looks incomplete, so never quote a figure' : `${r0(a.value)} ${unit}`;
      by.set(basis, [...(by.get(basis) ?? []), value]);
    }
    return [...by].map(([basis, xs]) => `${xs.join(', ')} (${basis})`).join('; ') || 'no numbers';
  };
  // what they usually eat, in their own amounts, so an idea for dinner can be one of theirs
  const usual = new Map<string, FoodLog[]>();
  if (logged.length >= 7) for (const f of logged.flatMap((d) => d.foods)) { const key = tokens(`${f.name} ${f.brand ?? ''}`).join(' '); usual.set(key, [...(usual.get(key) ?? []), f]); }
  const often = [...usual.values()].filter((x) => x.length > 2).sort((a, b) => b.length - a.length).slice(0, 8);
  const drank = [...water.keys()].filter(inside).sort();
  const head = [
    ...(words ? [`No food entry matches "${one(words, 40)}" here (names are as logged). What is logged:`] : []),
    `FOOD, ${span(k)}: food logged on ${logged.length} of ${countOf(lengthOf(k), 'day')}${complete.length ? `, ${complete.length} marked complete` : ''}.${logged.length || complete.length ? '' : ' What they ate is unknown, not zero.'}`,
    ...starts(r, first),
    ...(logged.length > 1 ? [`Average a day: ${avg(logged)}.`] : []),
    ...(often.length ? [`Logged most often, with the last amount: ${often.map((x) => `${x.length} times ${item(x.at(-1)!)}`).join('; ')}.`] : []),
    ...(logged.length > 1 ? blankDays(k, (d) => !!all.get(d)?.entries || !!all.get(d)?.complete, 'No food logged') : []),
    ...(drank.length ? [`Water logged on ${countOf(drank.length, 'day')}, ${r0(mean(drank.map((d) => water.get(d)!)))} ml on those days on average.`] : []),
  ];
  const total = (d: DayFood) => (d.entries ? MACROS.flatMap(([key, unit]) => (d.sum[key] === undefined ? [] : [`${d.missing.includes(key) ? 'at least ' : ''}${r0(d.sum[key]!)} ${unit}`])).join(', ') || 'no numbers' : 'no food entries, though they marked the day complete');
  const wet = (day: string) => (water.has(day) ? `; water ${water.get(day)} ml` : '');
  const dayLine = (d: DayFood) => `${dated(d.day)} (${state(d)}): ${total(d)}${d.estimated ? ' (some estimated)' : ''}${wet(d.day)}`;
  const byDay = new Map(days.map((d) => [d.day, d]));
  return { head, views: [
    days.map((d) => [dayLine(d), ...d.meals.map((m) => `  ${m.meal}: ${d.foods.filter((f) => f.meal === m.meal).map(entry(days.length === 1 ? 0 : 99)).join('; ')}`)].join('\n')),
    days.map(dayLine),
    ...grouped(days.map((d) => d.day), weekStart, (label, ds) => { const g = ds.map((d) => byDay.get(d)!).filter((d) => d.entries); return `${label}: food logged on ${countOf(g.length, 'day')}, average ${avg(g)}`; }),
  ] };
}

// ── training ─────────────────────────────────────────────

const least = (c: Count, unit: string) => (c.value === null ? '' : `${c.trust === 'atLeast' ? 'at least ' : ''}${c.value} ${unit}`);

function training(records: AnyRecord[], t: Training, r: Range, words: string, env: LookEnv): Section {
  const s = settingsOf(records);
  const say = { lang: 'en' as const, unit: s?.units?.weight ?? ('kg' as const), far: s?.units?.distance ?? ('km' as const) };
  const nameOf = (id: string) => one(exerciseName(t.info(id), env.lang));
  // a thousands mark never goes back: the numbers read the same as on the fact sheet
  const set = (id: string, x: DoneSet) => `${setWords(t.info(id), x, say).replace(/(\d),(\d{3})(?!\d)/g, '$1$2')}${x.rir !== undefined ? ` (${x.rir} left in the tank)` : x.rpe !== undefined ? ` (RPE ${x.rpe})` : ''}`;
  const byId = new Map(records.filter((x): x is Session | Activity => (x.kind === 'session' || x.kind === 'activity') && !x.deleted).map((x) => [x.id, x]));
  const practices = t.practices.filter((p) => !p.partOf);
  const first = [t.workouts[0]?.day, practices[0]?.day].filter((d) => d !== undefined).sort()[0];
  const k = known(r, first);
  // a workout they never finished isn't in the counts, and isn't "nothing logged" either
  const done = live<WorkSet>(records, 'set').filter((x) => x.done);
  const unfinished = (at: Range) => [...byId.values()].flatMap((x) => {
    const sets = x.kind === 'session' && x.state === 'active' && x.day && within(at)(x.day) ? done.filter((y) => y.sessionId === x.id).length : 0;
    return sets ? [`Not finished, so not counted: ${one((x as Session).name)} on ${dated(x.day!)}, ${countOf(sets, 'set')} logged.`] : [];
  });
  if (!k) return { head: [`TRAINING, ${span(r)}: nothing ${unfinished(r).length ? 'finished' : 'logged'}${first ? ` (the training log starts on ${dated(first)})` : ' yet'}. Whether they trained is unknown.`, ...unfinished(r)], views: [] };
  const inside = within(k);
  const open = unfinished(k);

  const lifts = words ? liftsNamed(t, words) : [];
  if (lifts.length) {
    const shown = lifts.filter((id) => t.byLift.get(id)!.some((e) => inside(e.workout.day)));
    const parts = (shown.length ? shown : lifts.slice(0, 2)).slice(0, 5).map((id) => liftPart(t, id, k, nameOf(id), say.unit, (x) => set(id, x)));
    const others = lifts.filter((id) => !shown.includes(id));
    const line = (label: string, ds: string[]) => `${label}: ${parts.map((p) => p.best(ds)).filter(Boolean).join('; ')}`;
    const days = [...new Set(parts.flatMap((p) => p.days))].sort();
    return {
      head: [`LIFTS matching "${one(words, 40)}", ${span(k)}:`, ...starts(r, first), ...parts.map((p) => p.head), ...(shown.length && others.length ? [`Also logged at other times: ${others.slice(0, 6).map(nameOf).join(', ')}.`] : [])],
      views: [parts.flatMap((p) => p.all), parts.flatMap((p) => p.tops), ...(days.length ? grouped(days, t.weekStart, line) : [])],
    };
  }

  let workouts = t.workouts.filter((w) => inside(w.day)), sports = practices.filter((p) => inside(p.day));
  let head0: string[] = [], filtered = false, whole = true;
  if (words) {
    const hit = matcher(words);
    const muscle = (w: Workout) => w.lifts.some((l) => t.info(l.exerciseId).muscles.some(hit));
    const w1 = workouts.filter((w) => hit(w.name)), p1 = sports.filter((p) => hit(`${p.type} ${SPORT_WORDS[p.type].en} ${SPORT_WORDS[p.type].da} ${p.name ?? ''}`));
    const w2 = w1.length || p1.length ? w1 : workouts.filter(muscle);
    if (w2.length || p1.length) { workouts = w2; sports = p1; filtered = true; whole = w2 === w1; head0 = [`Matching "${one(words, 40)}":`]; }
    else head0 = [`Nothing here matches "${one(words, 40)}".${t.byLift.size ? ` The lifts they have logged: ${[...t.byLift].sort((a, b) => b[1].length - a[1].length).slice(0, 25).map(([id]) => nameOf(id)).join(', ')}.` : ''} What is logged:`];
  }
  const days = [...new Set([...workouts.map((w) => w.day), ...sports.map((p) => p.day)])].sort();
  const muscles = Object.entries(muscleSets(t, workouts).sets).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} ${r1(n)}`);
  const broken = recordsBetween(t, k.from, k.to).filter((x) => workouts.some((w) => w.id === x.workoutId));
  // the last of its kind stands; a stronger set at a weight lifted before is told only where nothing heavier or longer fell
  const plain = (x: RecordBroken) => x.kind !== 'e1rm' && !x.atWeight, told = new Set(broken.filter(plain).map((x) => x.exerciseId));
  const best = new Map(broken.filter((x) => plain(x) || !told.has(x.exerciseId)).map((x) => [`${x.exerciseId} ${plain(x) ? x.kind : ''}`, x]));
  // the weight lifted and the minutes of a sport, in all and by week: "how much did I lift this week?", "how long was I on the mat?"
  const lifted = (ws: Workout[]) => { const c = whole ? addUp(ws.map((w) => w.kilos)) : counted(0, 'unknown'); return c.value ? `${least({ ...c, value: r0(kgToDisplay(c.value, say.unit)) }, say.unit)} lifted` : ''; };
  const bySport = (ps: Practice[]) => {
    const m = new Map<string, Practice[]>();
    for (const p of ps) { const n = one(p.name ?? SPORT_WORDS[p.type].en, 40); (m.get(n) ?? m.set(n, []).get(n)!).push(p); }
    return [...m].sort((a, b) => b[1].length - a[1].length).slice(0, 4).map(([n, xs]) => `${n} ${least(addUp(xs.map((p) => p.minutes)), 'min') || 'for a time not known'}${xs.length > 1 ? ` (${xs.length} times)` : ''}`);
  };
  // a week cut off at either end is no week to compare
  const part = (from: string) => { const to = addDays(from, 6); return from >= k.from && to > k.to && k.to === r.today ? ' (this week so far)' : from < k.from || to > k.to ? ` (only ${from < k.from ? dated(k.from) : dated(from)} to ${to > k.to ? dated(k.to) : dated(to)})` : ''; };
  const count = (label: string, ds: string[], from?: string) => {
    const ws = workouts.filter((w) => ds.includes(w.day)), ps = sports.filter((p) => ds.includes(p.day));
    return `${label}${from ? part(from) : ''}: ${[ws.length || !ps.length ? countOf(ws.length, 'workout') : '', lifted(ws), ps.length ? `sport or cardio: ${bySport(ps).join(', ')}` : ''].filter(Boolean).join(', ')}`;
  };
  const weekly = grouped(days, t.weekStart, count), several = new Set(days.map((d) => t.weekOf(d))).size > 1 ? ['Week by week:', ...weekly[0], 'Day by day:'] : [];
  const fullWeeks = [...new Set(days.map((d) => t.weekOf(d)))].filter((w) => !part(w));
  const usual = (what: string, unit: string, of: (from: string) => Count) => { const xs = fullWeeks.map(of).filter((c) => c.value); return xs.length > 1 ? [`${what}, on average ${r0(mean(xs.map((c) => c.value!)))} ${unit} a week over the ${xs.length} whole weeks here that have any.`] : []; };
  const ofWeek = <T extends { day: string }>(xs: T[], from: string) => xs.filter((x) => t.weekOf(x.day) === from);
  const head = [
    ...head0,
    !days.length ? `TRAINING, ${span(k)}: nothing logged. Whether they trained is unknown, not missed.` : `TRAINING, ${span(k)}: ${countOf(workouts.length, 'workout')} and ${sports.length} sport or cardio logged, on ${days.length} of ${countOf(lengthOf(k), 'day')}.${filtered ? ' Only what matches is counted here; other training may be logged.' : days.length < lengthOf(k) ? ' On the other days nothing is logged: unknown, not missed.' : ''}`,
    ...open,
    ...starts(r, first),
    ...(workouts.length > 1 && muscles.length ? [`Working sets in all by muscle (a helping muscle counts half): ${muscles.join(', ')}.`] : []),
    ...(lifted(workouts) ? [`In all ${lifted(workouts)} (weight times reps, warm-ups too)${workouts.some((w) => w.unloadedSets) ? `, and ${countOf(workouts.reduce((n, w) => n + w.unloadedSets, 0), 'set')} with no weight to count` : ''}.`, ...usual('Lifted', say.unit, (w) => { const c = addUp(ofWeek(workouts, w).map((x) => x.kilos)); return { ...c, value: c.value && kgToDisplay(c.value, say.unit) }; })] : []),
    ...(sports.length > 1 ? [`Sport and cardio in all: ${bySport(sports).join(', ')}.`, ...usual('Sport and cardio', 'min', (w) => addUp(ofWeek(sports, w).map((p) => p.minutes)))] : []),
    ...(best.size ? [`New bests: ${[...best.values()].slice(-8).map((x) => `${nameOf(x.exerciseId)} ${bestText(t, x, say)} (${x.kind === 'e1rm' ? 'their strongest set so far' : `before: ${bestText(t, x, say, 'previous')}`}) on ${x.day}`).join('; ')}.`] : []),
  ];
  const note = (id: string) => { const n = byId.get(id)?.note; return n ? `; note: "${one(n, 200)}"` : ''; };
  const slotNotes = new Map<string, string>();
  for (const x of live<Slot>(records, 'slot')) if (x.note) slotNotes.set(`${x.sessionId}/${x.exerciseId}`, x.note);
  const sport = (p: Practice) => {
    const a = p.ids.map((id) => byId.get(id)).filter((x): x is Activity => x?.kind === 'activity');
    const got = <K extends 'rounds' | 'intensity' | 'distanceM' | 'avgHr' | 'maxHr' | 'kcal'>(key: K) => a.find((x) => x[key] !== undefined)?.[key];
    const more = [least(p.minutes, 'min') || 'length not known', got('rounds') && `${got('rounds')} rounds`, got('intensity') && ['', 'easy', 'medium', 'hard'][got('intensity')!], got('distanceM') && `${r1(got('distanceM')! / 1000)} km`, got('avgHr') && `average heart rate ${r0(got('avgHr')!)}`, got('maxHr') && `highest ${r0(got('maxHr')!)}`].filter(Boolean).join(', ');
    return `${one(p.name ?? SPORT_WORDS[p.type].en)}: ${more}${p.ids.map(note).join('')}`;
  };
  const top = (id: string, sets: DoneSet[], day: string, wid: string) => { const x = liftSessions(t, id, day).find((y) => y.workoutId === wid)?.best; return `${nameOf(id)} ${x ? set(id, x) : 'numbers not known'}${sets.length > 1 ? ` (best of ${sets.length} sets)` : ''}`; };
  const title = (w: Workout) => `${one(w.name)}${w.minutes.value ? `, ${w.minutes.value} min` : ''}`;
  // "what time did I finish Legs?" (29 Dec: only the length was there)
  const from = (w: Workout) => { const s = byId.get(w.id); return w.timed && s?.kind === 'session' && s.startedAt && s.endedAt ? `, ${clock(s.startedAt, t.tz)} to ${clock(s.endedAt, t.tz)}` : ''; };
  const blank = (w: Workout) => (!w.lifts.length && !w.blank.length ? 'done, sets not written down' : w.blank.length ? `sets not written down: ${w.blank.map(nameOf).join(', ')}` : '');
  const onDay = (line: (w: Workout) => string) => days.map((d) => `${dated(d)}: ${[...workouts.filter((w) => w.day === d).map(line), ...sports.filter((p) => p.day === d).map(sport)].join('. ')}`);
  return { head, views: [
    [...several, ...onDay((w) => `${title(w)}${from(w)}: ${[...w.lifts.map((l) => { const n = slotNotes.get(`${w.id}/${l.exerciseId}`); return `${nameOf(l.exerciseId)} ${l.sets.map((x) => set(l.exerciseId, x)).join(', ')}${n ? ` ("${one(n, 120)}")` : ''}`; }), blank(w)].filter(Boolean).join('; ')}${note(w.id)}`)],
    [...several, ...onDay((w) => `${title(w)}: ${[...w.lifts.map((l) => top(l.exerciseId, l.sets, w.day, w.id)), blank(w)].filter(Boolean).join('; ')}`)],
    [...several, ...onDay((w) => `${title(w)}, ${least(w.sets, 'working sets') || 'sets not known'}`)],
    ...weekly,
  ] };
}

/** The lifts someone means, out of the ones they have done: every sure match, the nearest first. */
function liftsNamed(t: Training, words: string): string[] {
  const pool = [...t.byLift.keys()].map((id): CatalogExercise => { const x = t.info(id); return CATALOG_BY_ID.get(id) ?? { ...x, id, name: x.name } as unknown as CatalogExercise; });
  return matchExercises(words, pool, 12).filter((m) => m.score > SURE).map((m) => m.exercise.id);
}

function liftPart(t: Training, id: string, r: Range, name: string, unit: 'kg' | 'lb', set: (x: DoneSet) => string) {
  const all = liftSessions(t, id), mine = all.filter((x) => within(r)(x.day));
  const at = (x: LiftSession) => `${dated(x.day)} ${x.best ? set(x.best) : 'numbers not known'}`;
  const records = liftRecords(t, id);
  const rec = records.map((x) => (x.kind === 'e1rm' ? `best estimated one-rep max ${x.value} kg, from ${set(x.set)} on ${x.day}` : `${{ heaviest: 'heaviest', reps: 'most reps', time: 'longest', distance: 'furthest', leastHelp: 'least help' }[x.kind]} ${set(x.set)} on ${x.day}`));
  const ever = `Of all time: ${rec.join('; ') || 'no numbers written'} (${countOf(all.length, 'workout')}, ${all[0].day} to ${all.at(-1)!.day}).`;
  if (!mine.length) {
    const before = all.filter((x) => x.day < r.from).at(-1), after = all.find((x) => x.day > r.to);
    return { days: [], all: [], tops: [], best: () => '', head: `${name}: not logged in this stretch.${before ? ` Last time before it: ${at(before)}.` : ''}${after ? ` Next time after it: ${at(after)}.` : ''} ${ever}` };
  }
  const heaviest = (xs: LiftSession[]) => xs.flatMap((x) => x.sets.map((s) => ({ s, x }))).filter(({ s }) => s.kg && s.reps !== 0).sort((a, b) => b.s.kg! - a.s.kg! || (b.s.reps ?? 0) - (a.s.reps ?? 0))[0];
  const helped = t.info(id).logType === 'assisted';
  const h = helped ? undefined : heaviest(mine), top = mine.reduce((a, b) => (b.score > a.score ? b : a)), a = mine[0], z = mine.at(-1)!;
  const moved = (xs: LiftSession[]) => { const kg = helped ? 0 : xs.reduce((n, x) => n + x.sets.reduce((m, y) => m + (y.kg ?? 0) * (y.reps ?? 0), 0), 0); return ` ${countOf(xs.reduce((n, x) => n + x.sets.length, 0), 'working set')}${kg ? `, ${r0(kgToDisplay(kg, unit))} ${unit} lifted in them in all` : ''}.`; };
  const change = !helped && mine.length > 1 && a.best?.kg && z.best?.kg ? ` From first to last the best set went ${z.best.kg === a.best.kg ? `from ${a.best.reps ?? '?'} to ${z.best.reps ?? '?'} reps at the same weight` : `${z.best.kg > a.best.kg ? 'up' : 'down'} ${r1(Math.abs(z.best.kg - a.best.kg))} kg`}.` : '';
  return {
    days: mine.map((x) => x.day),
    head: `${name}: ${countOf(mine.length, 'workout')} in this stretch.${h ? ` Heaviest ${set(h.s)} on ${dated(h.x.day)}.` : ''}${top.best && top.best !== h?.s ? ` Best set ${at(top)}.` : ''}${mine.length > 1 ? ` First: ${at(a)}; last: ${at(z)}.${change}` : ''}${moved(mine)} ${ever}`,
    all: mine.map((x) => `${name}, ${dated(x.day)}: ${x.sets.map(set).join(', ')}${x.e1rm ? ` (estimated one-rep max ${x.e1rm} kg)` : ''}`),
    tops: mine.map((x) => `${name}, ${at(x)}`),
    best: (ds: string[]) => { const xs = mine.filter((x) => ds.includes(x.day)); return xs.length ? `${name} best ${at(xs.reduce((p, q) => (q.score > p.score ? q : p)))}.${moved(xs)}` : ''; },
  };
}

// ── body, sleep and the watch ────────────────────────────

function body(records: AnyRecord[], r: Range, now: number, dayStart: number, weekStart: 0 | 1): Section {
  const { byDay, odd } = trustedWeights(recordedWeighIns(live<Bodyweight>(records, 'bodyweight'), now, r.today, dayStart));
  const dayOf = (x: AnyRecord) => x.day ?? dayKeyAt(x.at, x.tz, dayStart);
  const measured = live<Measurement>(records, 'measurement').map((m) => ({ m, day: dayOf(m) })).sort((a, b) => byText(a.day, b.day));
  const all = [...byDay.keys()].sort(), first = [all[0], measured[0]?.day].filter((d) => d !== undefined).sort()[0];
  const k = known(r, first);
  const kg = (d: string) => r1(byDay.get(d)!.kg);
  const nearest = (days: string[]) => { const before = days.filter((d) => d < r.from).at(-1), after = days.find((d) => d > r.to); return [before && `last before: ${kg(before)} kg on ${dated(before)}`, after && `next after: ${kg(after)} kg on ${dated(after)}`].filter(Boolean).join('; '); };
  const days = k ? all.filter(within(k)) : [];
  if (!k || !days.length) {
    const near = nearest(all), cm = k ? measured.filter((x) => within(k)(x.day)) : [], strange = odd.filter((w) => within(r)(dayOf(w)));
    return { head: [`BODY, ${span(r)}: ${strange.length ? `only a weigh-in left out as odd (${strange.map((w) => `${w.kg} kg on ${dayOf(w)}`).join(', ')})` : 'no weigh-in logged'}, so the weight then is unknown.${near ? ` Nearest: ${near}.` : ''}`], views: [cm.map((x) => `${dated(x.day)}: ${x.m.part} ${r1(x.m.cm)} cm`)] };
  }
  const values = days.map(kg), low = days[values.indexOf(Math.min(...values))], high = days[values.indexOf(Math.max(...values))];
  const change = r1(kg(days.at(-1)!) - kg(days[0]));
  const strange = odd.filter((w) => within(k)(dayOf(w)));
  const cm = measured.filter((x) => within(k)(x.day));
  return {
    head: [
      `BODY WEIGHT, ${span(k)}: ${countOf(days.length, 'day')} with a weigh-in.${days.length > 1 ? ` First ${kg(days[0])} kg (${dated(days[0])}), last ${kg(days.at(-1)!)} kg (${dated(days.at(-1)!)}), change ${change > 0 ? '+' : ''}${change} kg. Average ${r1(mean(values))} kg, lowest ${kg(low)} kg on ${low}, highest ${kg(high)} kg on ${high}.` : ` ${kg(days[0])} kg on ${dated(days[0])}.`}`,
      ...starts(r, first),
      ...(strange.length ? [`Left out as odd: ${strange.map((w) => `${w.kg} kg on ${dayOf(w)}`).join(', ')}.`] : []),
      ...(cm.length ? [`Measurements: ${cm.slice(-20).map((x) => `${x.m.part} ${r1(x.m.cm)} cm on ${x.day}`).join(', ')}.`] : []),
    ],
    views: days.length < 2 ? [] : [days.map((d) => `${dated(d)}: ${kg(d)} kg`), ...grouped(days, weekStart, (label, ds) => `${label}: average ${r1(mean(ds.map(kg)))} kg (${countOf(ds.length, 'weigh-in')})`)],
  };
}

const WATCH: [Exclude<keyof HealthDay, keyof AnyRecord | 'sleepSaid' | 'sleepWas' | 'stepsAt'>, (n: number) => string][] = [
  ['steps', (n) => `${r0(n)} steps`], ['restHr', (n) => `resting heart rate ${r0(n)}`], ['hrv', (n) => `heart rate variability ${r0(n)} ms`], ['activeKcal', (n) => `${r0(n)} kcal burned moving`],
  ['distanceM', (n) => `${r1(n / 1000)} km walked`], ['floors', (n) => `${r0(n)} floors`], ['vo2max', (n) => `VO2 max ${r1(n)}`], ['spo2', (n) => `blood oxygen ${r0(n)}%`], ['respRate', (n) => `${r1(n)} breaths a minute`], ['bodyFat', (n) => `body fat ${r1(n)}%`],
];

function health(records: AnyRecord[], r: Range, env: LookEnv, weekStart: 0 | 1): Section {
  const watch = new Map<string, Partial<Record<(typeof WATCH)[number][0], number>>>();
  // the newest value of each thing stands; a zero is a watch that wrote nothing (health/steps.ts)
  for (const h of live<HealthDay>(records, 'healthDay').sort((a, b) => a.updatedAt - b.updatedAt)) {
    const x = watch.get(h.day!) ?? {};
    for (const [key] of WATCH) if (h[key]) x[key] = h[key];
    if (h.day && Object.keys(x).length) watch.set(h.day, x);
  }
  // from the first night there is, however old: a limit would pass for "nothing recorded"
  const oldest = [...live<Sleep>(records, 'sleep').map((x) => x.day ?? dayKeyAt(x.end, x.tz)), ...live<HealthDay>(records, 'healthDay').flatMap((x) => (x.day ? [x.day] : []))].sort()[0] ?? r.today;
  const back = Math.max(60, diffDays(r.today, r.from < oldest ? oldest : r.from) + 1);
  const { nights, unsure, others } = knownNights(records, { today: r.today, now: env.now, tz: env.tz }, back);
  const slept = new Map(nights.map((n) => [n.day, n]));
  const inHand = [...slept.keys(), ...watch.keys()].sort()[0];
  const pieces = unsure.filter(within(r));
  const short = others.filter((x) => within(r)(x.day)).slice(-10).map((x) => `${x.day} ${hm(x.minutes)} (${x.what === 'nap' ? 'a nap' : 'part of the night'})`);
  const partly = [...(pieces.length ? [`Only part of the night, or two sources that disagree, so the length is unknown, on: ${pieces.slice(-10).join(', ')}.`] : []), ...(short.length ? [`Sleep the watch did get on days without a whole night: ${short.join(', ')}.`] : [])];
  const k = known(r, inHand);
  const days = k ? [...new Set([...slept.keys(), ...watch.keys()])].filter(within(k)).sort() : [];
  if (!k || !days.length) return { head: [`SLEEP AND WATCH, ${span(r)}: ${partly.length ? 'no night known for certain.' : 'nothing recorded. How they slept or moved then is unknown.'}`, ...partly], views: [] };
  const night = (n: Night) => `slept ${n.fromTimes ? 'at most ' : ''}${hm(n.minutes)}${n.napMin ? ` (naps ${hm(n.napMin)} of it)` : ''}${n.start !== undefined && n.end !== undefined && !n.napsInside ? `, ${clock(n.start, n.tz)} to ${clock(n.end, n.tz)}` : ''}${n.awakeMin ? `, awake ${r0(n.awakeMin)} min` : ''}${n.stages?.deep ? `, deep ${hm(n.stages.deep)}` : ''}${n.stages?.rem ? `, REM ${hm(n.stages.rem)}` : ''}${n.avgHr ? `, heart rate asleep ${n.avgHr}` : ''}`;
  // a night with only its times is at most that long: it stays out of an average of measured ones, and never is the longest
  const sleepOf = (all: Night[]) => {
    const measured = all.filter((n) => !n.fromTimes), x = measured.length ? measured : all;
    return x.length ? [`sleep ${measured.length ? '' : 'at most '}${hm(mean(x.map((n) => n.minutes)))} (${countOf(x.length, measured.length ? 'measured night' : 'night')})`] : [];
  };
  const avg = (ds: string[]) => [
    ...sleepOf(ds.flatMap((d) => slept.get(d) ?? [])),
    ...WATCH.flatMap(([key, say]) => { const x = ds.filter((d) => d !== r.today).flatMap((d) => watch.get(d)?.[key] ?? []); return x.length ? [`${say(mean(x))} (${countOf(x.length, 'day')})`] : []; }),
  ].join(', ');
  const mine = days.flatMap((d) => slept.get(d) ?? []);
  const sorted = mine.filter((n) => !n.fromTimes).sort((a, b) => a.minutes - b.minutes);
  return {
    head: [
      `SLEEP AND WATCH, ${span(k)}: ${countOf(mine.length, 'night')} known of ${lengthOf(k)}; a night belongs to the day they woke up.${mine.length < lengthOf(k) ? ' The rest are unknown, not short.' : ''}`,
      ...starts(r, oldest),
      ...(days.length > 1 ? [`Average: ${avg(days)}.`] : []),
      ...(sorted.length > 2 ? [`Shortest measured night ${hm(sorted[0].minutes)} (${dated(sorted[0].day)}), longest ${hm(sorted.at(-1)!.minutes)} (${dated(sorted.at(-1)!.day)}).`] : []),
      ...partly,
    ],
    views: [
      days.map((d) => `${dated(d)}: ${[slept.has(d) ? night(slept.get(d)!) : '', ...WATCH.flatMap(([key, say]) => { const v = watch.get(d)?.[key]; return v ? [say(v)] : []; })].filter(Boolean).join('; ')}`),
      ...grouped(days, weekStart, (label, ds) => `${label}: ${avg(ds)}`),
    ],
  };
}

// ── the plan ─────────────────────────────────────────────

function plan(records: AnyRecord[], r: Range, words: string, env: LookEnv, t: Training): Section {
  const routines = live<Routine>(records, 'routine').filter((x) => !x.oneOff);
  const named = words ? routines.filter((x) => matcher(words)(x.name)) : [];
  const item = (i: Routine['items'][number]) => `${one(exerciseName(t.info(i.exerciseId), env.lang))} ${i.warmupSets ? `${i.warmupSets} warm-up + ` : ''}${i.workingSets} sets of ${i.targetDurationSec ? `${i.targetDurationSec} s` : i.targetDistanceM ? `${i.targetDistanceM} m` : i.repMin === i.repMax ? i.repMin : `${i.repMin}–${i.repMax}`}, rest ${i.restSec} s${i.note ? ` ("${one(i.note, 120)}")` : ''}`;
  const full = (x: Routine) => `Routine "${one(x.name)}"${x.note ? ` (${one(x.note, 120)})` : ''}: ${x.items.map(item).join('; ') || 'empty'}`;
  // with no dates, the week ahead: a plan is asked about forwards
  const to = r.open ? addDays(r.today, 13) : r.to, from = r.open ? r.today : r.from === EVER ? addDays(to, -41) : r.from;
  const n = Math.min(diffDays(to, from) + 1, 42);
  const did: Record<PlannedItem['state'], string> = { planned: '', now: ' (going on now)', done: ' (done)', instead: ' (did another workout that day)', notLogged: ' (not logged: unknown)', off: " (they said they didn't)" };
  const shown = weekPlan(records, from, r.today, n);
  const planned = shown.filter((d) => d.items.length || (d.free && d.free !== 'none'));
  const days = planned.map((d) => `${dated(d.day)}: ${d.items.map((i) => `${i.routine ? one(i.routine.name) : SPORT_WORDS[i.sport!].en}${i.time ? ` ${i.time}` : ''}${i.from === 'moved' ? ` (moved from ${i.originDay})` : ''}${did[i.state]}`).join(', ') || { rest: 'rest day', open: 'open day', paused: 'on a break', none: 'no plan' }[d.free ?? 'none']}`);
  if (planned.length < shown.length) days.push(planned.length ? 'The other days have no plan.' : 'No plan is set for these days.');
  if (named.length) return { head: named.map(full), views: [days, []] };
  return {
    head: [...(words ? [`No routine is called "${one(words, 40)}".`] : []), `PLAN, ${dated(from)} to ${dated(addDays(from, n - 1))}${n < diffDays(to, from) + 1 ? ' (six weeks at a time)' : ''}. Routines: ${routines.map((x) => one(x.name)).join(', ') || 'none'}.`],
    views: [[...days, ...routines.map(full)], days],
  };
}

// ── talks and notes ──────────────────────────────────────

const SMALL = new Set('the and for you your did what was were have has had that this with about say said tell told when how why can our det den der som jeg har havde var ikke med til hvad sagde sige fortalte hvordan hvorfor hvornår din dit dine min mit mine you\'re about omkring vores'.split(' ').flatMap(tokens));
const telling = (s: string) => [...new Set(tokens(s).filter((x) => x.length > 2 && !SMALL.has(x)))];

function talks(records: AnyRecord[], r: Range, words: string, env: LookEnv, dayStart: number): Section {
  const inside = within(r.open ? { ...r, from: '0000-01-01' } : r);
  const want = telling(words);
  // the start of a word is enough: "creatine" finds "creatinen", "søvn" finds "søvnen"
  const shared = (words: string[], text: string) => { const have = tokens(text); return words.filter((w) => have.some((x) => x === w || (w.length >= 4 && x.startsWith(w)) || (x.length >= 4 && w.startsWith(x)))).length; };
  const hits = (text: string) => shared(want, text);
  // a note they asked to have forgotten doesn't come back through an old talk
  const plain = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const gone = records.filter((x): x is MemoryCard => x.kind === 'memory' && !!x.deleted).flatMap((m) => [m.text, ...(m.was ?? []).map((w) => w.text)]).filter((x) => plain(x))
    .map((x) => ({ whole: ` ${plain(x)} `, words: telling(x) }));
  const forgotten = (text: string) => { const have = ` ${plain(text)} `; return gone.some((g) => have.includes(g.whole) || (g.words.length > 0 && shared(g.words, text) >= Math.ceil(g.words.length * 0.75))); };
  const dayAt = (ms: number) => dayKeyAt(ms, env.tz, dayStart);
  const all = (env.talks?.() ?? []).filter((m) => m.text.trim() && !forgotten(m.text)).map((m) => (m.more && forgotten(m.more) ? { ...m, more: undefined } : m));
  const pool = all.map((m, i) => ({ m, i, n: hits(`${m.text} ${m.more ?? ''}`) })).filter((x) => inside(dayAt(x.m.at)));
  // the best matches, then the newest; one word out of many isn't a match while a better one exists
  const top = Math.max(0, ...pool.map((x) => x.n));
  const picked = (want.length ? pool.filter((x) => x.n > 0 && x.n >= top / 2).sort((a, b) => b.n - a.n || b.m.at - a.m.at) : [...pool].reverse()).slice(0, 12);
  // a question without its answer, or the other way round, says little: the one beside it comes along
  const ids = new Set<number>();
  for (const { m, i } of picked) { ids.add(i); const j = m.role === 'me' ? i + 1 : i - 1; if (all[j] && (all[j].role === 'me') !== (m.role === 'me') && Math.abs(all[j].at - m.at) < 3600_000) ids.add(j); }
  const line = (m: Past, max: number) => `${dated(dayAt(m.at))}, ${m.role === 'me' ? 'they said' : 'you said'}: "${one(m.text, max)}${m.more && hits(m.more) ? ` … ${one(m.more, max)}` : ''}"`;
  const said = [...ids].sort((a, b) => a - b).map((i) => all[i]);
  const cards = live<MemoryCard>(records, 'memory').filter((m) => (want.length ? hits(m.text) >= Math.max(1, want.length / 2) : !r.open) && m.validFrom <= r.to && (!m.validUntil || m.validUntil >= r.from || r.open));
  const notes = [
    ...cards.map((m) => `Note from ${m.validFrom}${m.validUntil ? ` until ${m.validUntil}` : ''}: "${one(m.text, 200)}"${m.was?.some((w) => !forgotten(w.text)) ? ` (before: ${m.was.filter((w) => !forgotten(w.text)).slice(-2).map((w) => `"${one(w.text, 120)}"`).join(', ')})` : ''}`),
    ...live<DayNote>(records, 'dayNote').filter((x) => x.note && inside(x.day ?? '') && (!want.length || hits(x.note) > 0)).map((x) => `Their own note on ${dated(x.day!)}: "${one(x.note!, 200)}"`),
  ];
  const about = words ? ` about "${one(words, 60)}"` : '';
  if (!said.length && !notes.length) return { head: [`EARLIER TALKS${about}${r.open ? '' : `, ${span(r)}`}: nothing found${env.talks && all.length ? ` (the talks go back to ${dated(dayAt(all[0].at))})` : ''}. Say you don't have it; never guess what was said.`], views: [] };
  return {
    head: [`EARLIER TALKS${about}${r.open ? '' : `, ${span(r)}`}. What was said then, not facts about now:`, ...notes.slice(-8)],
    views: [said.map((m) => line(m, 700)), said.map((m) => line(m, 260)), said.map((m) => line(m, 120))],
  };
}

// ── one look ─────────────────────────────────────────────

/** Does one look and says what is there. Never throws: whatever the model sent, it gets an answer it can act on. */
export function lookBack(records: AnyRecord[], input: unknown, env: LookEnv, room = LOOK_LIMITS.chars): string {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const words = text(o.words).replace(/"/g, '').slice(0, 80), askedFrom = text(o.from), askedTo = text(o.to);
  for (const d of [askedFrom, askedTo]) if (d && !isDayKey(d)) return `"${one(d, 30)}" is not a day. Give days as YYYY-MM-DD.`;
  const s = settingsOf(records), dayStart = s?.dayStartHour ?? 0, weekStart = s?.weekStart ?? 1;
  const today = dayKeyAt(env.now, env.tz, dayStart);
  const asked = KINDS.filter((x) => String(o.what ?? '').toLowerCase().split(/[^a-z]+/).includes(x));
  const open = !askedFrom && !askedTo;
  // one day named: that day. Only an end: everything up to it. Turned round: turned back
  let from = askedFrom || (words || askedTo || asked.length ? EVER : addDays(today, -13)), to = askedTo || (asked.length === 1 && asked[0] === 'plan' && askedFrom ? addDays(askedFrom > today ? askedFrom : today, 13) : askedFrom > today ? askedFrom : today);
  if (from > to) [from, to] = [to, from];
  const r: Range = { from, to, today, open };
  const kinds: Kind[] = asked.length ? asked : ['food', 'training', 'body', 'health'];
  if (from > today && kinds.every((x) => x !== 'plan')) return `${span(r)} hasn't come yet, so nothing is logged. What is planned is under "plan". Today is ${dated(today)}.`;
  const t = kinds.some((x) => x === 'training' || x === 'plan') ? readTraining(records, env) : undefined;
  const sections = kinds.map((x): Section => (
    x === 'food' ? food(records, r, words, env, dayStart, weekStart)
      : x === 'training' ? training(records, t!, r, words, env)
        : x === 'body' ? body(records, r, env.now, dayStart, weekStart)
          : x === 'health' ? health(records, r, env, weekStart)
            : x === 'plan' ? plan(records, r, words, env, t!)
              : talks(records, r, words, env, dayStart)));
  // the short ones first: what they leave goes to the long ones
  const size = (x: Section) => [...x.head, ...(x.views[0] ?? [])].join('\n').length;
  const out = new Map<Section, string>();
  let left = room;
  [...sections].sort((a, b) => size(a) - size(b)).forEach((x, i, all) => { const text = fit(x, Math.floor(left / (all.length - i)) - 2); out.set(x, text); left -= text.length + 2; });
  // the live run of 22 Dec looked up "today" before a small correction, up to four times over (10 to 15 s)
  const known = looksAtToday(input, today) && !kinds.includes('health') ? "Today's food, water, weigh-in and practices are in FACTS too, each with its id: act on them now, without another look.\n\n" : '';
  return known + sections.map((x) => out.get(x)!).join('\n\n');
}

/** A look at nothing but today's log: FACTS hold that already (sleep and the watch they don't). */
export const looksAtToday = (input: unknown, today: string): boolean => {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  return o.from === today && (o.to === today || !o.to) && !/plan|talks|health/.test(String(o.what ?? ''));
};

/** What the model is told with the message itself: which day is which, so "last Tuesday" is never worked out. */
export function lookNote(today: string): string {
  const days = Array.from({ length: 14 }, (_, i) => dated(addDays(today, -i - 1)));
  return `LOOK BACK: \`look_back\` opens their records from any earlier day. Today is ${dated(today)}. Today's food, water, weigh-in and practices are already in FACTS, each with its id: log and correct from there, without a look. The days before it: ${days.join(', ')}.`;
}

/** A look's own figures: not dates, clock times, the words it was asked with, or what was said in a talk or a refusal. */
const figures = (text: string) => (/is not a day\. Give days/.test(text) ? '' : text.replace(/(?:matching|matches|about|called) "[^"\n]*"|\[id [^\]]*\]|\d{4}-\d{2}-\d{2}|\b\d{1,2}:\d{2}\b/g, ' '));
/** The figures a look gave, for the checks on the answer. */
export const lookedNumbers = (text: string): number[] => numbersIn(figures(text));
/** The calories of food among them: a day they asked about may be named even when FACTS withhold a figure near it. */
export const lookedKcal = (text: string): number[] => [...figures(text).matchAll(/(\d+) kcal(?! burned)/g)].map((m) => Number(m[1]));
