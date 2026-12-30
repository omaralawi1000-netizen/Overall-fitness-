/**
 * What the Coach may write down from the person's own words, beside food, water and weight: sets, sleep, a body
 * measurement, a practice, and taking an entry away. The model says what it understood; the code here finds the exercise,
 * the sport and the workout it belongs to. Every one is a single change with an Undo (docs/coach/IN-APP.md "In his own words").
 */
import { CATALOG, type CatalogExercise } from '../engine/data/exercises';
import { fmtNum } from '../engine/units';
import { receiptName } from '../food/library';
import { BODY_PARTS, logMeasurements, logSleep, removeEntry, sleepWords, type BodyPart, type LogCtx } from '../engine/log';
import { addExerciseTo, addSetTo, logWorkout } from '../engine/logWorkout';
import type { Activity, ActivityType, AnyRecord, CustomExercise, FoodLog, Routine, Session, SetDone, Slot, WorkSet } from '../engine/model';
import { matchExercises, SURE } from '../engine/parse/workout';
import { readSport } from '../engine/parse/sport';
import type { NewRecord, Op } from '../engine/plan';
import { exerciseInfo, exerciseName, nextSet } from '../engine/training';
import { newId } from '../engine/util';
import { dayPlan } from '../engine/week';
import { cameBack, sessionDay, setsOf, shownNumber } from '../engine/workout';
import { noonOf, type Clock } from '../engine/when';
import { copyFoods } from '../food/day';
import { currentWorkouts } from './short-workout';

export type OwnLog =
  /** sets he did: into the workout that is open, else into that day's workout */
  | { name: 'log_sets'; exercise: string; sets: number; reps: number; kg: number; day: string; /** when the workout began and how long it took, if he said so (whole-day.ts) */ start?: Clock; minutes?: number }
  /** `napMin`: how many of the minutes were a nap (coach.ts `withNaps`) */
  | { name: 'log_sleep'; minutes: number; day: string; napMin?: number; /** asleep and up, in minutes after midnight, when they said both */ times?: { asleep: number; up: number } }
  | { name: 'log_measure'; part: BodyPart; cm: number; day: string }
  /** one entry of the log, by the id on the fact sheet */
  | { name: 'delete_entry'; entryId: string };
/** Read on the phone itself (meant-sets.ts, meant-food.ts), never from a model: the records are named by id. */
export type OwnLocal =
  /** any set done in the workout that is open, put right or taken away again, all in one change */
  | { name: 'fix_sets'; sets: { id: string; rev: number; drop?: true; warm?: true; reps?: number; kg?: number; lb?: number; rpe?: number }[] }
  /** foods from another day once more: all of them, and each as much of it as he said */
  | { name: 'copy_foods'; foods: { id: string; times: number }[]; meal?: string; day: string };
const LOCAL: readonly string[] = ['fix_sets', 'copy_foods'] satisfies OwnLocal['name'][];
export const isOwnLocal = (p: { name: string }): p is OwnLocal => LOCAL.includes(p.name);
const NAMES: readonly string[] = [...(['log_sets', 'log_sleep', 'log_measure', 'delete_entry'] satisfies OwnLog['name'][]), ...LOCAL];
export const isOwnLog = (p: { name: string }): p is OwnLog | OwnLocal => NAMES.includes(p.name);

const PARTS: [BodyPart, RegExp][] = [
  ['waist', /waist|belly|stomach|talje|mave|livvidde/iu], ['chest', /chest|bryst/iu], ['hips', /hips?|hofte/iu],
  ['arm', /arm|biceps/iu], ['thigh', /thigh|lår/iu], ['neck', /neck|hals/iu],
];
export const bodyPart = (what: string): BodyPart | undefined => PARTS.find(([, re]) => re.test(what))?.[0];

/** The sport as the log knows it: a type of its own, else by the name he gave it. */
export function sportOf(what: string, lang: 'en' | 'da'): { type: ActivityType; title?: string; distance?: { value: number; unit: 'km' | 'mi' }; rounds?: number; intensity?: 1 | 2 | 3 } {
  const read = readSport(`did ${what} for 10 minutes`, lang);
  if (read) return { type: read.type, ...(read.name ? { title: read.name } : {}), ...(read.distance ? { distance: read.distance } : {}), ...(read.rounds ? { rounds: read.rounds } : {}), ...(read.intensity ? { intensity: read.intensity } : {}) };
  const title = what.trim().slice(0, 40);
  return { type: 'other', title: title[0].toUpperCase() + title.slice(1) };
}

type Made = { label: string; ops: Op[] } | { why: string };

/** The exercise he means: one in the workout that is open or in his routines first, then any the app knows. */
export function exerciseFor(records: AnyRecord[], said: string, open: Session | undefined): string | undefined {
  const own = records.filter((r): r is CustomExercise => r.kind === 'exercise' && !r.deleted);
  const pool: CatalogExercise[] = [...CATALOG, ...(own as unknown as CatalogExercise[])];
  const within = (ids: Set<string>) => matchExercises(said, pool.filter((x) => ids.has(x.id)))[0];
  const here = open && within(new Set(setsOf(records, open.id).map((g) => g.slot.exerciseId)));
  const any = matchExercises(said, pool)[0];
  // incline bench is not the flat bench that is open
  if (here && here.score >= 0.4 && !(any && any.score >= 0.95 && any.score > here.score)) return here.exercise.id;
  const his = within(new Set(records.flatMap((r) => (r.deleted ? [] : r.kind === 'routine' ? (r as Routine).items.map((i) => i.exerciseId) : r.kind === 'slot' ? [r.exerciseId] : []))));
  if (his && his.score >= SURE) return his.exercise.id;
  return any && any.score >= SURE ? any.exercise.id : his && his.score >= 0.4 ? his.exercise.id : undefined;
}

/** The exercise he is on in the open workout: the one with the last ticked set while it has sets left, else the first with any left. */
export function currentSlot(records: AnyRecord[], sessionId: string) {
  const groups = setsOf(records, sessionId).map((g) => ({ ...g, left: g.sets.filter((s) => !s.done && !s.skipped && !s.trimmed) }));
  const at = (g?: (typeof groups)[number]) => Math.max(0, ...(g?.sets.map((s) => s.done?.at ?? 0) ?? []));
  // two lifts told in one message carry the same time: the later one is where he is
  const last = groups.reduce<(typeof groups)[number] | undefined>((a, g) => (at(g) && at(g) >= at(a) ? g : a), undefined);
  // the set the screen shows next: in a superset that is the other exercise, not one more of the same
  const next = nextSet(records, sessionId)?.slot.id;
  return groups.find((g) => g.slot.id === next) ?? last;
}

const finishedOn = (records: AnyRecord[], day: string, dayStart: number) =>
  records.filter((r): r is Session => r.kind === 'session' && !r.deleted && r.state === 'finished' && sessionDay(r, dayStart) === day).sort((a, b) => b.at - a.at)[0];

/** "bench warm-up": the numbers are a warm-up set, not the first working one */
const CORRECTION = /[\s,(]*(?<![\p{L}])(?:correction|rettelse)(?![\p{L}])\)?/iu;
const WARMUP = /[\s,(]*(?<![\p{L}])(?:warm(?:ed|ing)?[\s-]?ups?|opvarmning\p{L}*)(?![\p{L}])\)?/iu;
const NO_WEIGHT = /[\s,(]*(?<![\p{L}])no weight(?![\p{L}])\)?/iu;
export const bare = (said: string) => said.replace(WARMUP, '').replace(CORRECTION, '').replace(NO_WEIGHT, '').trim();
/** "80 for 8, then 7" told as two entries: a set with no exercise named belongs to the one named before it, else to the
 * one he was on when he said it (by its id). Looked up set by set, the second would land on the next exercise (Codex, 24 Dec).
 * A correction is about a set that is done, so it says nothing of the lift the next numbers are for. */
export function sameLift<T extends { name: string }>(told: T[], records: AnyRecord[], now: number, today: string): T[] {
  let lift: string | undefined;
  return told.map((a) => {
    const set = a as unknown as OwnLog;
    if (set.name !== 'log_sets') return a;
    const said = bare(set.exercise);
    if (CORRECTION.test(set.exercise)) return a;
    if (said) { lift = said; return a; }
    const open = lift || set.day !== today ? undefined : underWay(records, now);
    lift ??= open && currentSlot(records, open.id)?.slot.exerciseId;
    return lift ? { ...a, exercise: `${lift} ${set.exercise}`.trim() } : a;
  });
}
const underWay = (records: AnyRecord[], now: number) => currentWorkouts(records, now).find((s) => s.state === 'active' || s.state === 'paused');
/** "finally hit 90 for five!": the same set stands in a workout he finished in the last hours, and nothing says it was one more. */
export function toldAgain(records: AnyRecord[], p: Extract<OwnLog, { name: 'log_sets' }>, said: string, now: number, today: string): boolean {
  if (p.sets !== 1 || (p.day && p.day !== today) || CORRECTION.test(p.exercise) || WARMUP.test(p.exercise) || underWay(records, now) || /(?<!\p{L})(?:another|more|again|extra|also|too|forgot|missed|igen|til|mere|ekstra|også|glemte|endnu)(?!\p{L})/iu.test(said)) return false;
  const id = exerciseFor(records, bare(p.exercise), undefined);
  return !!id && records.some((s) => s.kind === 'session' && !s.deleted && s.state === 'finished' && !!s.endedAt && now >= s.endedAt && now - s.endedAt < 3 * 3_600_000 &&
    setsOf(records, s.id).some((g) => g.slot.exerciseId === id && g.sets.some((x) => x.done?.reps === p.reps && (x.done.kg ?? 0) === p.kg)));
}
function sets(c: LogCtx, p: Extract<OwnLog, { name: 'log_sets' }>, today: string, dayStart: number): Made {
  const type = WARMUP.test(p.exercise) ? 'warmup' as const : 'working' as const, fix = CORRECTION.test(p.exercise), said = bare(p.exercise);
  const lang = c.lang ?? 'en', da = lang === 'da';
  const open = p.day === today ? underWay(c.records, c.now) : undefined, over = open ?? (fix ? finishedOn(c.records, p.day, dayStart) : undefined);
  // "correction" with no exercise: the lift of the set that was ticked last
  const lastDone = fix && !said && over ? setsOf(c.records, over.id).flatMap((g) => g.sets.flatMap((s) => (s.done && s.type === type ? [{ id: g.slot.exerciseId, at: s.done.at, order: g.slot.order * 100 + s.order }] : []))).sort((a, b) => b.at - a.at || b.order - a.order)[0] : undefined;
  const slots = open ? setsOf(c.records, open.id).map((g) => g.slot.exerciseId) : [];
  const id = said ? slots.find((x) => x === said) ?? exerciseFor(c.records, said, open) : fix ? lastDone?.id : open && currentSlot(c.records, open.id)?.slot.exerciseId;
  if (!id) return { why: fix && !said ? 'no such set' : 'no such exercise' };
  const info = exerciseInfo(id, c.records);
  // no exercise was named, and this one never had a weight: "60 for 10" is another lift's
  if (!said && p.kg > 0 && info.logType === 'bodyweightReps' && !c.records.some((r) => r.kind === 'set' && !r.deleted && (r.done?.kg || r.planned?.kg) && c.records.some((x) => x.id === r.slotId && x.kind === 'slot' && x.exerciseId === id)))
    return { why: `${exerciseName(info, 'en')} is next and has no weight: say which exercise the ${p.kg} kg was` };
  const one = { type, ...(p.kg > 0 ? { kg: p.kg, unit: 'kg' as const } : {}), reps: p.reps };
  const label = `${exerciseName(info, lang)}, ${type === 'warmup' ? (da ? 'opvarmning ' : 'warm-up ') : ''}${p.sets > 1 ? `${p.sets} ${da ? 'sæt' : 'sets'} · ` : ''}${p.kg > 0 ? `${info.logType === 'bodyweightReps' ? '+' : ''}${fmtNum(p.kg, lang, 2)} kg × ` : ''}${p.reps}${p.kg > 0 ? '' : ' reps'}`;
  if (fix) {
    const session = over, bodily = NO_WEIGHT.test(p.exercise) && info.logType === 'bodyweightReps';
    const done = session ? setsOf(c.records, session.id).filter((g) => g.slot.exerciseId === id).flatMap((g) => g.sets).filter((s) => s.done && s.type === type).sort((a, b) => a.done!.at - b.done!.at || a.order - b.order).slice(-p.sets) : [];
    // nothing to put right yet, and he named the lift: then it is the first one ("correction" said of a set that was never logged)
    if (!done.length) return open && said && !setsOf(c.records, open.id).some((g) => g.slot.exerciseId === id && g.sets.some((s) => s.done)) ? sets(c, { ...p, exercise: `${id}${type === 'warmup' ? ' warm-up' : ''}` }, today, dayStart) : { why: 'no such set' };
    return { label: `${da ? 'rettede' : 'corrected'} ${label}${dayPart(p.day, today, da)}`, ops: [...done.map((s): Op => { const { entered, kg: had, ...was } = s.done!; return { op: 'update', id: s.id, ifRev: s.rev, set: { done: { ...was, ...(p.kg > 0 ? { kg: p.kg } : bodily ? {} : { ...(had !== undefined ? { kg: had } : {}), ...(entered ? { entered } : {}) }), reps: p.reps } } }; }), { op: 'update', id: session!.id, ifRev: session!.rev, set: {} }] };
  }
  if (open) {
    const group = setsOf(c.records, open.id).filter((g) => g.slot.exerciseId === id).sort((a, b) => Number(b.sets.some((s) => !s.done)) - Number(a.sets.some((s) => !s.done)))[0];
    const done = { ...(p.kg > 0 ? { kg: p.kg } : {}), reps: p.reps, at: c.now };
    // a warm-up told after the first set still fills the one that stood open
    const left = group?.sets.filter((s) => !s.done && !s.trimmed && (type === 'warmup' ? s.type === 'warmup' : s.type === 'working' && !s.skipped)).slice(0, p.sets) ?? [];
    const base = { at: c.now, tz: c.tz, day: sessionDay(open, dayStart), sessionId: open.id };
    const slotId = group?.slot.id ?? `x${newId()}`;
    const ops: Op[] = left.map((s): Op => ({ op: 'update', id: s.id, ifRev: s.rev, set: { done, ...(s.skipped ? { skipped: null } : {}) } }));
    if (!group) ops.push({ op: 'create', record: { ...base, id: slotId, kind: 'slot', exerciseId: id, order: setsOf(c.records, open.id).length } as NewRecord });
    const order = Math.max(-1, ...(group?.sets.map((s) => s.order) ?? [])) + 1;
    // a warm-up stands before the sets it warms up for: last in the list, the workout went on to the next exercise after it
    const first = type === 'warmup' ? group?.sets.find((s) => !s.done && !s.skipped && !s.trimmed && s.type === 'working')?.order : undefined, more = p.sets - left.length;
    const under = first === undefined ? 0 : Math.max(first - 1, ...group!.sets.map((s) => s.order).filter((x) => x < first));
    for (let i = 0; i < more; i++) ops.push({ op: 'create', record: { ...base, id: `t${newId()}`, kind: 'set', slotId, order: first === undefined ? order + left.length + i : under + ((first - under) * (i + 1)) / (more + 1), type, done } as NewRecord });
    return { label, ops: [...ops, { op: 'update', id: open.id, ifRev: open.rev, set: {} }, ...cameBack(c.records, open, c.now).ops] };
  }
  const rows = Array.from({ length: p.sets }, () => one);
  const session = finishedOn(c.records, p.day, dayStart);
  const slot = session && setsOf(c.records, session.id).find((g) => g.slot.exerciseId === id)?.slot;
  if (session && slot) {
    // "80 for 8, then 85 for 6": the same exercise carries on instead of standing there twice
    const ops: Op[] = [];
    let records = c.records;
    for (const row of rows) {
      const made = addSetTo({ ...c, records }, slot.id, row);
      if (!made.ok) return { why: `the set could not be placed (${made.why})` };
      ops.push(...made.action.ops!);
      records = [...records, ...made.action.ops!.flatMap((x) => (x.op === 'create' ? [{ rev: 1, createdAt: c.now, updatedAt: c.now, ...x.record } as unknown as AnyRecord] : []))];
    }
    return { label: label + dayPart(p.day, today, da), ops };
  }
  const plan = dayPlan(c.records, p.day, today).items.find((i) => i.key === 'main')?.routine;
  const routine = plan?.items.some((i) => i.exerciseId === id) ? plan : undefined;
  const made = session ? addExerciseTo(c, session.id, { exerciseId: id, sets: rows })
    : logWorkout(c, { ...(routine ? { routineId: routine.id } : {}), ...(p.start ? { when: { day: p.day, start: p.start }, ...(p.minutes ? { minutes: p.minutes } : {}) } : p.day === today ? {} : { when: { day: p.day } }), exercises: [{ exerciseId: id, sets: rows }] });
  const hm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`, from = !session && p.start ? p.start.h * 60 + p.start.min : undefined;
  const time = from === undefined ? '' : ` · ${hm(from)}${p.minutes ? `–${hm(from + p.minutes)}` : ''}`;
  return made.ok ? { label: label + dayPart(p.day, today, da) + time, ops: made.action.ops! } : { why: `the sets could not be placed (${made.why})` };
}

/** What was lifted, as the receipt says it: "80 kg × 8". */
const lifted = (d: SetDone, free: boolean, lang: 'en' | 'da') => `${d.entered ? `${free ? '+' : ''}${fmtNum(d.entered.value, lang, 1)} lb × ` : d.kg ? `${free ? '+' : ''}${fmtNum(d.kg, lang, 2)} kg × ` : ''}${d.reps}${d.kg ? '' : ' reps'}${d.rpe ? ` · RPE ${fmtNum(d.rpe, lang, 1)}` : ''}`;
function fixSets(c: LogCtx, p: Extract<OwnLocal, { name: 'fix_sets' }>): Made {
  const lang = c.lang ?? 'en', da = lang === 'da', ops: Op[] = [], labels: string[] = [], touched = new Set<string>();
  for (const f of p.sets) {
    const set = c.records.find((r): r is WorkSet => r.id === f.id && r.kind === 'set' && !r.deleted), slot = c.records.find((r): r is Slot => r.id === set?.slotId && r.kind === 'slot' && !r.deleted), session = c.records.find((r): r is Session => r.id === set?.sessionId && r.kind === 'session' && !r.deleted);
    if (!set?.done || !slot || !session || set.rev !== f.rev) return { why: 'that set has changed' };
    const x = exerciseInfo(slot.exerciseId, c.records), free = x.logType === 'bodyweightReps', at = `${exerciseName(x, lang)}, ${set.type === 'warmup' ? (da ? 'opvarmning' : 'warm-up') : `${da ? 'sæt' : 'set'} ${shownNumber(c.records, set)}`}`;
    const { entered, ...was } = set.done, done: SetDone = { ...was, ...(f.kg !== undefined ? { kg: f.kg } : entered ? { entered } : {}), ...(f.lb ? { entered: { value: f.lb, unit: 'lb' } } : {}), ...(f.reps ? { reps: f.reps } : {}), ...(f.rpe ? { rpe: f.rpe } : {}) };
    if (f.kg === 0) delete done.kg;
    if ((done.reps ?? 0) < 1 || done.reps! > 500 || (done.kg ?? 0) > 1000 || (!done.kg && !free)) return { why: 'those numbers can’t be a set' };
    if (!touched.has(session.id)) ops.push({ op: 'update', id: session.id, ifRev: session.rev, set: session.rest?.afterSetId === set.id && f.drop ? { rest: null } : {} });
    touched.add(session.id);
    const away = f.drop || (f.warm && set.type !== 'warmup');
    // a set of the plan is open again; one he added himself goes away whole
    if (away && set.planned) ops.push({ op: 'update', id: set.id, ifRev: set.rev, set: { done: null } });
    else if (f.drop) ops.push({ op: 'delete', id: set.id, ifRev: set.rev });
    else ops.push({ op: 'update', id: set.id, ifRev: set.rev, set: { done, ...(f.warm ? { type: 'warmup' } : {}) } });
    // the warm-up it really was stands before it
    if (f.warm && away && set.planned) ops.push({ op: 'create', record: { at: set.at ?? c.now, tz: c.tz, day: set.day, id: `t${newId()}`, kind: 'set', sessionId: session.id, slotId: slot.id, order: set.order - 0.5, type: 'warmup', done } as NewRecord });
    labels.push(f.drop ? `${da ? 'slettede' : 'deleted'} ${at} · ${lifted(set.done, free, lang)}` : f.warm && set.type !== 'warmup' ? `${exerciseName(x, lang)}, ${da ? 'opvarmning' : 'warm-up'} · ${lifted(done, free, lang)}` : `${at} · ${lifted(set.done, free, lang)} → ${lifted(done, free, lang)}`);
  }
  return ops.length ? { label: labels.join('; '), ops } : { why: 'no such set' };
}

/** Another day's foods in today's log, as much of each as he said. */
function copyAgain(c: LogCtx, p: Extract<OwnLocal, { name: 'copy_foods' }>, today: string): Made {
  const lang = c.lang ?? 'en', da = lang === 'da', round = (v: number) => Math.round(v * 10) / 10;
  const foods = p.foods.flatMap(({ id, times }): FoodLog[] => {
    const f = c.records.find((r): r is FoodLog => r.id === id && r.kind === 'food' && !r.deleted);
    return !f || !(times > 0) || times > 20 ? [] : times === 1 ? [f] : [{ ...f, portion: { ...f.portion, amount: Math.round(f.portion.amount * times * 100) / 100 }, ...(f.grams !== undefined ? { grams: round(f.grams * times) } : {}), ...(f.ml !== undefined ? { ml: round(f.ml * times) } : {}),
      nutrients: Object.fromEntries(Object.entries(f.nutrients).map(([k, v]) => [k, round((v as number) * times)])) }];
  });
  if (!foods.length || foods.length !== p.foods.length) return { why: 'no such food' };
  const made = copyFoods(foods, { day: p.day, ...(p.meal ? { meal: p.meal } : {}) }, { at: p.day === today ? c.now : noonOf(p.day, c.tz, c.now), tz: c.tz });
  const sum = (k: 'kcal' | 'protein') => fmtNum(Math.round(foods.reduce((n, f) => n + (f.nutrients[k] ?? 0), 0)), lang), size = (f: FoodLog) => (f.ml ? `${fmtNum(f.ml, lang, 1)} ml` : f.grams ? `${fmtNum(f.grams, lang, 1)} g` : `${fmtNum(f.portion.amount, lang, 1)} ×`);
  const meals: Record<string, [string, string]> = { breakfast: ['breakfast', 'morgenmad'], lunch: ['lunch', 'frokost'], dinner: ['dinner', 'aftensmad'], snack: ['snack', 'mellemmåltid'] }, meal = p.meal ?? (foods.every((f) => f.meal === foods[0].meal) ? foods[0].meal : undefined), name = meal ? meals[meal]?.[da ? 1 : 0] : undefined;
  return { label: `${da ? 'loggede' : 'logged'} ${foods.map((f) => `${size(f)} ${receiptName(f, lang)}`).join(' + ')}${name ? ` ${da ? 'til' : 'for'} ${name}` : ''} · ${sum('kcal')} kcal, ${sum('protein')} g protein${dayPart(p.day, today, da)}`, ops: made!.ops! };
}

const dayPart = (day: string, today: string, da: boolean) => (day === today ? '' : ` · ${new Date(`${day}T12:00:00Z`).toLocaleDateString(da ? 'da-DK' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}`);

export function checkOwnLog(p: OwnLog | OwnLocal, c: LogCtx, today: string, dayStart: number): Made {
  const da = c.lang === 'da';
  if ('day' in p && p.day > today) return { why: 'the log date is unclear' };
  switch (p.name) {
    case 'log_sets': return sets(c, p, today, dayStart);
    case 'fix_sets': return fixSets(c, p);
    case 'copy_foods': return copyAgain(c, p, today);
    case 'log_measure': {
      const made = logMeasurements(c, { values: { [p.part]: p.cm }, unit: 'cm', ...(p.day === today ? {} : { when: { day: p.day } }) });
      return made.ok ? { label: `${(da ? 'loggede ' : 'logged ') + BODY_PARTS[p.part][da ? 'da' : 'en'].toLowerCase()} ${fmtNum(p.cm, c.lang ?? 'en', 1)} cm${dayPart(p.day, today, da)}`, ops: made.action.ops! } : { why: `the measurement could not be saved (${made.why})` };
    }
    case 'log_sleep': {
      // what he says wins over the watch, whose own record stays as it is (src/health/sleep.ts)
      const made = logSleep(c, { ...p, from: p.times, day: p.day === today ? undefined : p.day });
      return made.ok ? { label: `${da ? 'loggede' : 'logged'} ${[[p.minutes - (p.napMin ?? 0), da ? 'søvn' : 'sleep'], [p.napMin ?? 0, da ? 'lur' : 'nap']].flatMap(([n, what]) => (n ? [`${what} ${sleepWords(c, n as number)}`] : [])).join(' + ')}${dayPart(p.day, today, da)}`, ops: made.action.ops! }
        : { why: made.why === 'same' ? 'that sleep is already logged' : `the sleep could not be saved (${made.why})` };
    }
    case 'delete_entry': {
      const r = c.records.find((x) => x.id === p.entryId && !x.deleted);
      if (r?.kind === 'food') return { label: `${da ? 'slettede' : 'deleted'} ${receiptName(r as FoodLog, da ? 'da' : 'en')}`, ops: [{ op: 'delete', id: r.id, ifRev: r.rev }] };
      const made = r?.kind === 'healthDay' ? logSleep(c, { minutes: null, day: r.day }) : removeEntry(c, p.entryId);
      if (!made.ok) return { why: 'no such entry' };
      const what = r?.kind === 'activity' ? (r as Activity).name ?? (r as Activity).type : undefined;
      return { label: what ? `${da ? 'slettede' : 'deleted'} ${what}` : made.action.label[0].toLowerCase() + made.action.label.slice(1), ops: made.action.ops! };
    }
  }
}
