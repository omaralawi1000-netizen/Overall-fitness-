/**
 * The Coach's hands for the plan (docs/coach/IN-APP.md "Changing the plan"): swap an exercise, change a routine, change the
 * week for good, take a break, save a plan it wrote. A tool inside the turn, not actions of the reply: Claude refuses a
 * reply format with this many fields, and in the turn the phone can answer "Friday has Pull" before a word is said.
 *
 * Nothing is saved while the model works. Each call is tried on a copy of the records and answers what it would do, or why
 * not. The steps then go through check and apply (actions.ts) as one change with one Undo: at once when the person told it
 * to, else behind the button.
 */
import { CATALOG, CATALOG_BY_ID, type CatalogExercise } from '../engine/data/exercises';
import type { ActivityType, AnyRecord, CustomExercise, Plan, PauseReason, Routine, RoutineItem, Session, SetPlan, Slot } from '../engine/model';
import { matchExercises, SURE, TIE } from '../engine/parse/workout';
import type { NewRecord, Op } from '../engine/plan';
import { createRoutine, deleteRoutine, editRoutine, newItem, type ItemNumbers, type RoutineEdit } from '../engine/routines';
import { planCheck, standIns } from '../engine/stand-ins';
import { addDays, isDayKey, weekdayOf } from '../engine/time';
import { addExercise, deleteSet, exerciseInfo, onlyFor, performances, removeExercise, routineList, setRest, suggest, swapExercise } from '../engine/training';
import { newId } from '../engine/util';
import { addExtra, after, baseId, dayPlan, doInstead, move, nextInRotation, pause, resume, setDay, setSport, setWeek, skip, swapDays, whichOne, type Clash, type Edit, type PlannedItem, type Refused, type Scope } from '../engine/week';
import { consequence, dayWord, sportNamed, SPORT_WORDS, wholeWeek } from '../engine/week-words';
import { openDrafts, setsOf } from '../engine/workout';
import type { ToolSpec } from './look-back';
import { DAYS } from './training-facts';

/** One call of the tool, as the model wrote it. Replayed from these on the records of the moment it is saved. */
export interface PlanStep { change: string; routine: string; exercise: string; to: string; when: string }

export const CHANGE_PLAN_TOOL: ToolSpec = {
  name: 'change_plan',
  description: [
    "Change the person's training plan. It answers what the change does, or why it can't be done and what can. Their routines and week are listed above as they are now.",
    'Call it when they tell you to change the plan, and also for a change you want to offer (told: no): then the person gets a button. Never say that a change to the plan is made, or offer one, without a call that came back READY. Several calls in one message become one change with one Undo; call them together when they don\'t depend on each other\'s answer.',
    'change is one of:',
    '- ideas: the best stand-ins for an exercise (exercise, routine), with what they did before. Look here before you suggest a swap yourself. With exercise empty: what the plan trains twice and what it leaves out.',
    '- swap: exercise is replaced by to; the sets, reps and rest stay. to empty: the best stand-in.',
    '- add: exercise into routine, to = its numbers ("3x10-15 rest 90"), or empty for the usual.',
    '- remove: exercise out of routine.',
    '- numbers: exercise gets to ("4 sets", "5-8 reps", "3x45s", "rest 120"). exercise "all" for every one in the routine.',
    '- order: exercise goes to place to (1 = first).',
    '- new: a new routine named routine, to = "bench press 3x5-8 rest 180, row 3x8-10, plank 3x45s".',
    '- rename: routine becomes to. delete: routine is deleted.',
    '- week: the whole lifting week, to = "monday Push, wednesday Legs, friday Pull"; every other day has no lifting. Sports stay.',
    '- day: that day has to: a routine (planned later that week, it comes here and the two trade), or "rest" for no lifting.',
    '- also: a sport or a second workout (to) beside what the day has. off: a sport or workout (to) comes off that day.',
    '- move: a routine or sport (routine) goes to the day to ("friday" with when "every week", or a date). swap_days: the days when and to trade workouts.',
    '- break: nothing is planned from when to the last day to (empty: until they are back); routine = sick, holiday, injury or other. back: the plan counts again from when.',
    '- clear: throw away what you prepared in this message.',
    'when: "today", a date YYYY-MM-DD, "every time" for an exercise change that stays, "every monday" (or several weekdays) or "every week" for the week. Read it from their words: "the rack is taken" and "I only have dumbbells here" are today; "I hate flies" and "from now on" are every time. Unsure: every time for an exercise, once for a day, and say which in your reply. A sport can carry its time: "every tuesday 18:30".',
    'If a day has something already the answer says so: call again with swap, both or replace added to when. Choose it yourself when their words settle it.',
    'Writing a plan: one new per workout and one week, in the same go. Build it from what they do now, their goal, days, sports and gear; keep what works. It becomes a button, so they read it first, unless they said to set it up: write it out short, one line a day, and ask if it should go in.',
  ].join('\n'),
  // plain strings, all required: see look-back.ts
  input_schema: {
    type: 'object',
    properties: {
      change: { type: 'string', description: 'ideas, swap, add, remove, numbers, order, new, rename, delete, week, day, also, off, move, swap_days, break, back or clear' },
      routine: { type: 'string', description: 'the routine (or sport) by its name; empty when the exercise or the day says which' },
      exercise: { type: 'string', description: 'the exercise it is about; otherwise empty' },
      to: { type: 'string', description: 'what it becomes; otherwise empty' },
      when: { type: 'string', description: 'today, a date, every time, every monday, every week; otherwise empty' },
      told: { type: 'string', description: 'yes when the person told you to change this, no when it is your suggestion or they only asked about it' },
    },
    required: ['change', 'routine', 'exercise', 'to', 'when', 'told'],
    additionalProperties: false,
  },
};
export const PLAN_LIMITS = { calls: 14 };

type Lang = 'en' | 'da';
interface Env { today: string; now: number; lang: Lang }
type Tried = { ops: Op[]; label: string } | { why: string };

// ── reading what the model wrote ─────────────────────────

const WD: [RegExp, number][] = [[/\b(?:sun(?:day)?s?|søndage?)\b/iu, 0], [/\b(?:mon(?:day)?s?|mandage?)\b/iu, 1], [/\b(?:tue(?:s(?:day)?)?s?|tirsdage?)\b/iu, 2], [/\b(?:wed(?:nesday)?s?|onsdage?)\b/iu, 3], [/\b(?:thu(?:rs(?:day)?)?s?|torsdage?)\b/iu, 4], [/\b(?:fri(?:day)?s?|fredage?)\b/iu, 5], [/\b(?:sat(?:urday)?s?|lørdage?)\b/iu, 6]];
const weekdays = (s: string) => WD.flatMap(([re, n]) => (re.test(s) ? [n] : []));
const clashIn = (s: string) => /\b(swap|both|replace)\b/iu.exec(s)?.[1].toLowerCase() as Clash | undefined;
const timeIn = (s: string) => { const m = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/u.exec(s); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : undefined; };
const EVERY = /\b(?:every|each|always|weekly|for good|hver|altid|fast)\b/iu;
const dateFor = (today: string, wd: number) => addDays(today, (wd - weekdayOf(today) + 7) % 7);
/** The days a text names: dates as they are, weekdays as the next one (today counts). Null: none named. */
function daysIn(s: string, today: string): string[] | null {
  const dates = (s.match(/\d{4}-\d{2}-\d{2}/gu) ?? []).filter(isDayKey);
  if (dates.length) return dates;
  if (/\b(?:today|now|i dag|nu)\b/iu.test(s)) return [today];
  if (/\b(?:tomorrow|i morgen)\b/iu.test(s)) return [addDays(today, 1)];
  const wds = weekdays(s);
  return wds.length ? wds.map((n) => dateFor(today, n)) : null;
}

const n = (s: string) => Number(s.replace(',', '.'));
/** "3x5-8 rest 180", "4 sets", "8-12 reps", "3x45s", "2 warm-ups" */
export function numbersOf(text: string): ItemNumbers {
  let s = ` ${text.toLowerCase().replace(/[–—]/gu, '-').replace(/×/gu, 'x')} `;
  const out: ItemNumbers = {};
  const take = (re: RegExp, f: (m: RegExpExecArray) => void) => { const m = re.exec(s); if (m) { f(m); s = s.replace(m[0], ' '); } };
  take(/(?:rest|pause|hvil)\D{0,4}(\d+(?:[.,]\d+)?)\s*(min\w*)?/u, (m) => { out.restSec = n(m[1]) * (m[2] || n(m[1]) < 10 ? 60 : 1); });
  take(/(\d+)\s*(?:warm-?\s?ups?(?: sets?)?|opvarmnings?\w*)|(?:warm-?\s?ups?|opvarmning)\D{0,3}(\d+)/u, (m) => { out.warmupSets = n(m[1] ?? m[2]); });
  const sets = (m: RegExpExecArray) => { out.workingSets = n(m[1]); };
  take(/(\d+)\s*x\s*(?=\d)/u, sets);
  if (out.workingSets === undefined) take(/(\d+)\s*(?:sets?|sæt)(?!\p{L})(?:\s*(?:of|x|a|á|af))?/u, sets);
  take(/(\d+(?:[.,]\d+)?)\s*(km|min\w*|s|sec\w*|sek\w*|m)(?!\p{L})/u, (m) => {
    if (m[2] === 'km') out.targetDistanceM = n(m[1]) * 1000; else if (m[2] === 'm') out.targetDistanceM = n(m[1]);
    else out.targetDurationSec = n(m[1]) * (m[2].startsWith('min') ? 60 : 1);
  });
  take(/(\d+)\s*(?:-|to|til)\s*(\d+)/u, (m) => { out.repMin = n(m[1]); out.repMax = n(m[2]); });
  if (out.repMin === undefined) take(/(\d+)/u, (m) => { out.repMin = out.repMax = n(m[1]); });
  return out;
}

// ── finding what a name means ────────────────────────────

/** the English name: what the model reads and writes */
const titleOf = (id: string, records: AnyRecord[]) => exerciseInfo(id, records).name;
const pool = (records: AnyRecord[]) => [...CATALOG, ...(records.filter((r): r is CustomExercise => r.kind === 'exercise' && !r.deleted) as unknown as CatalogExercise[])];
/** Among some exercises (a routine's), else among all the app knows. */
function findExercise(records: AnyRecord[], said: string, within?: string[]): { id: string } | { close: string[]; both?: true } {
  const all = pool(records);
  if (all.some((x) => x.id === said.trim()) && (!within || within.includes(said.trim()))) return { id: said.trim() };
  const hits = matchExercises(said, within ? all.filter((x) => within.includes(x.id)) : all);
  const [a, b] = hits;
  if (a && a.score >= (within ? 0.4 : SURE)) {
    // "curl" where the routine has two of them; among all exercises a tie goes to the usual one
    if (within && b && a.score < 0.9 && a.score - b.score < TIE) return { close: hits.filter((h) => a.score - h.score < TIE).map((h) => titleOf(h.exercise.id, records)), both: true };
    return { id: a.exercise.id };
  }
  return { close: (hits.length ? hits.map((h) => h.exercise.id) : within ?? []).slice(0, 6).map((id) => titleOf(id, records)) };
}
const fold = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\b(?:day|dag|workout|routine|the|my)\b/gu, ' ').trim();
function findRoutine(records: AnyRecord[], said: string): Routine | undefined {
  const all = routineList(records), w = fold(said);
  if (!w) return undefined;
  const same = all.filter((r) => fold(r.name) === w), part = all.filter((r) => ` ${fold(r.name)} `.includes(` ${w} `));
  return same[0] ?? (part.length === 1 ? part[0] : undefined);
}
const REFUSED: Partial<Record<Refused['why'], string>> = {
  past: 'that day has passed', done: 'that workout is already done or under way', nothing: 'it is like that already', already: 'it is there already',
  rotation: 'their routines go in turn, without fixed weekdays: use week to give them days', paused: 'that day is in a break: end it first with back', notPlanned: 'it is not planned on that day', badTime: 'that is not a time',
};

const RANGE = (i: RoutineItem, records: AnyRecord[]) => {
  const type = exerciseInfo(i.exerciseId, records).logType;
  return type === 'duration' ? `${i.workingSets ?? 3}x${i.targetDurationSec ?? 40}s` : type === 'distance' ? (i.targetDistanceM ? `${i.workingSets ?? 1}x${i.targetDistanceM}m` : `${i.workingSets ?? 1}x`)
    : `${i.workingSets ?? 3}x${i.repMin === i.repMax ? i.repMin : `${i.repMin}-${i.repMax}`}`;
};
const listed = (records: AnyRecord[], items: RoutineItem[]) => items.map((i) => `${titleOf(i.exerciseId, records)} ${RANGE(i, records)}`).join(', ');

/** The plan as it stands, for the prompt: without it the Coach would ask what is in his Push. */
export function planNote(records: AnyRecord[], today: string): string {
  const plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted), all = routineList(records);
  const on = (id: string) => (plan?.mode === 'weekly' ? [1, 2, 3, 4, 5, 6, 0].filter((d) => plan.weekly[d] === id).map((d) => `${DAYS[d]}s`).join(' and ') : '');
  const lines = all.slice(0, 12).map((r) => `- ${r.name}${on(r.id) ? ` (${on(r.id)})` : plan?.mode === 'weekly' ? ' (not in the week)' : ''}: ${listed(records, r.items) || 'empty'}`);
  const open = openDrafts(records)[0];
  const here = open ? setsOf(records, open.id).map((g) => `${titleOf(g.slot.exerciseId, records)} (${g.sets.filter((s) => s.done).length} of ${g.sets.length} sets done)`).join(', ') : '';
  const own = dayPlan(records, today, today).items.find((i) => i.routine?.oneOff)?.routine;
  return ['ROUTINES (what change_plan can change; it counts as FACTS):', ...(lines.length ? lines : ['none yet']),
    ...(plan?.mode === 'rotation' ? [`They go in turn, on any day. Next: ${nextInRotation(records)?.name ?? 'unknown'}.`] : []),
    ...(own ? [`Today only, ${own.name} is: ${listed(records, own.items)}`] : []),
    ...(here ? [`OPEN WORKOUT now, ${open!.name}: ${here}. A change for today changes this one.`] : [])].join('\n');
}

// ── one step ─────────────────────────────────────────────

const engineSays = (r: Refused): { why: string } => ({ why: r.why === 'taken' ? `that day has ${r.by?.routine?.name ?? 'a workout'} already. Add one of these to when: ${r.choices?.join(', ')}` : REFUSED[r.why] ?? 'it could not be found' });

/** What a step does to the records it is given. */
function tryStep(records: AnyRecord[], s: PlanStep, env: Env): Tried {
  const { today, lang } = env, da = lang === 'da';
  const name = (id: string) => { const x = exerciseInfo(id, records); return da ? x.nameDa ?? x.name : x.name; };
  const weekly = EVERY.test(s.when), days = daysIn(s.when, today), scope: Scope = weekly ? 'weekly' : 'once';
  const edit = (e: Edit | Refused): Tried => (e.ok ? { ops: e.ops, label: consequence(records, e, today)?.[lang] ?? e.label } : engineSays(e));
  /** one after the other, as one change; the sentence is about all of it */
  const chain = (steps: ((r: AnyRecord[]) => Edit | Refused)[]): Tried => {
    let now = records; const ops: Op[] = [], labels: string[] = [];
    for (const f of steps) { const e = f(now); if (!e.ok) return engineSays(e); labels.push(consequence(now, e, today)?.[lang] ?? e.label); ops.push(...e.ops); now = after(now, e, today); }
    return { ops, label: [...new Set(labels)].join('. ') };
  };
  const noRoutine = (said: string) => ({ why: `no routine is called "${said}". There is: ${routineList(records).map((r) => r.name).join(', ') || 'none yet'}` });

  switch (s.change) {
    case 'swap': case 'add': case 'remove': case 'numbers': case 'order': return exerciseStep();
    case 'new': {
      const items: RoutineItem[] = [];
      for (const part of s.to.split(/[;\n]|,(?!\d)(?!\s*(?:rest|pause|hvil)\b)/iu).map((x) => x.trim()).filter(Boolean)) {
        // the numbers start at the first figure that isn't in a name; "21s" is no name in the app
        const m = /^(.*?)\s*[:,]?\s*(\d.*)?$/u.exec(part)!, got = findExercise(records, m[1].trim() || part);
        if (!('id' in got)) return { why: `"${m[1].trim()}" is not an exercise in the app. Closest: ${got.close.join(', ') || 'nothing'}` };
        if (items.some((i) => i.exerciseId === got.id)) return { why: `${titleOf(got.id, records)} is in it twice` };
        items.push(newItem(records, got.id, numbersOf(m[2] ?? '')));
      }
      if (!items.length) return { why: 'to needs the exercises' };
      const e = createRoutine(records, { name: s.routine, items });
      if (!e.ok) return { why: 'it needs a name in routine' };
      const made = (e.ops[0] as { record: unknown }).record as Routine;
      return { ops: e.ops, label: `${da ? 'Nyt program' : 'New routine'} ${made.name}: ${items.map((i) => `${name(i.exerciseId)} ${RANGE(i, records)}`).join(', ')}` };
    }
    case 'rename': case 'delete': {
      const r = findRoutine(records, s.routine);
      if (!r) return noRoutine(s.routine);
      if (s.change === 'delete') { const e = deleteRoutine(records, { today, id: r.id }); return e.ok ? { ops: e.ops, label: da ? `Slettede ${r.name}` : `Deleted ${r.name}` } : engineSays(e); }
      const e = editRoutine(records, { today, id: r.id, edits: [{ do: 'rename', name: s.to }] });
      return e.ok ? { ops: e.ops, label: `${r.name} → ${s.to.trim()}` } : { why: 'it needs a new name in to' };
    }
    case 'week': {
      const weekly: Record<number, string | null> = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
      for (const part of s.to.split(/[,;\n]/u).map((x) => x.trim()).filter(Boolean)) {
        const wds = weekdays(part), said = WD.reduce((t, [re]) => t.replace(new RegExp(re.source, 'giu'), ' '), part).replace(/\b(?:and|og)\b|[:=]/giu, ' ').trim();
        if (!wds.length) return { why: `"${part}" names no weekday` };
        if (/^(?:rest|off|free|fri|hvile|-)$/iu.test(said)) continue;
        // never read as a rest day: in "monday, thursday Full body" it is the other half
        if (!said) return { why: `"${part}" has no workout with it: write each day with its routine, or rest` };
        const r = findRoutine(records, said);
        if (!r) return noRoutine(said);
        for (const wd of wds) weekly[wd] = r.id;
      }
      return edit(setWeek(records, { today, weekly }));
    }
    case 'day': {
      const rest = /^(?:rest|off|nothing|none|no lifting|hvile|fri|intet)$/iu.test(s.to.trim()), r = rest ? null : findRoutine(records, s.to || s.routine);
      if (r === undefined) return noRoutine(s.to || s.routine);
      if (!days) return { why: 'when needs a day' };
      return chain(days.map((day) => (now) => (r && !weekly ? doInstead(now, { today, day, routineId: r.id }) : setDay(now, { today, day, routineId: r?.id ?? null, scope }))));
    }
    case 'also': case 'off': {
      const said = s.to || s.routine, sport = sportNamed(said), r = sport ? undefined : findRoutine(records, said);
      if (!sport && !r) return noRoutine(said);
      if (!days) return { why: 'when needs a day' };
      const time = timeIn(s.when), on = s.change === 'also';
      if (sport && weekly) { const made = chain(days.map((day) => (now) => setSport(now, { today, weekday: weekdayOf(day), sport, on, ...(time ? { time } : {}) }))); return on && time && 'label' in made && !made.label.includes(time) ? { ...made, label: `${made.label} (${time})` } : made; }
      if (on) return weekly ? { why: 'a weekday has one workout in the week: use day to replace it, or also with a date' } : chain(days.map((day) => (now) => addExtra(now, { today, day, ...(sport ? { sport, ...(time ? { time } : {}) } : { routineId: r!.id }) })));
      if (weekly) { const plan = records.find((x): x is Plan => x.kind === 'plan' && !x.deleted); if (days.some((d) => plan?.weekly[weekdayOf(d)] !== r!.id)) return { why: `${r!.name} is not on that weekday` }; return chain(days.map((day) => (now) => setDay(now, { today, day, routineId: null, scope }))); }
      return chain(days.map((day) => (now) => { const i = onDay(now, day, r, sport); return i ? skip(now, { today, day, key: i.key }) : { ok: false, why: 'notPlanned' }; }));
    }
    case 'move': {
      const sport = sportNamed(s.routine), r = sport ? undefined : findRoutine(records, s.routine);
      if (!sport && !r) return noRoutine(s.routine);
      const to = daysIn(s.to, today)?.[0];
      if (!to) return { why: 'to needs the new day' };
      const always = weekly || EVERY.test(s.to), from = days?.[0];
      const i = (from ? onDay(records, from, r, sport) : undefined) ?? whichOne(records, { today, ...(sport ? { sport } : { routineId: r!.id }) });
      if (!i) return always && r ? edit(setDay(records, { today, day: to, routineId: r.id, scope: 'weekly' })) : { why: 'it is not planned in the next two weeks: use day to put it on one' };
      const clash = clashIn(s.when) ?? clashIn(s.to);
      return edit(move(records, { today, day: i.day, key: i.key, to, scope: always ? 'weekly' : 'once', ...(clash ? { clash } : {}) }));
    }
    case 'swap_days': {
      const a = days?.[0], b = daysIn(s.to, today)?.[0];
      return a && b ? edit(swapDays(records, { today, a, b, scope: weekly || EVERY.test(s.to) ? 'weekly' : 'once' })) : { why: 'when and to each need a day' };
    }
    case 'break': {
      const reason = (['sick', 'holiday', 'injury'] as PauseReason[]).find((x) => s.routine.toLowerCase().includes(x)) ?? 'other';
      const to = daysIn(s.to, today)?.[0];
      if (s.to.trim() && !to) return { why: 'to needs the last day as a date, or empty' };
      return edit(pause(records, { today, from: days?.[0] ?? today, ...(to ? { to } : {}), reason }));
    }
    case 'back': return edit(resume(records, { today, ...(days ? { day: days[0] } : {}) }));
    default: return { why: `there is no change called "${s.change}"` };
  }

  function exerciseStep(): Tried {
    const asked = s.routine ? findRoutine(records, s.routine) : undefined;
    if (s.routine && !asked) return noRoutine(s.routine);
    const open = openDrafts(records)[0], day = !weekly && s.when.trim() && !/\b(?:every|from now|fremover)\b/iu.test(s.when) ? days?.[0] : undefined;
    const slots = open ? setsOf(records, open.id) : [], live = !!open && (!asked || open.routineId === asked.id);
    // today, with a workout open: the change is in that workout
    if (day === today && live) return inWorkout(open!, slots.map((g) => g.slot));

    const planned = day ? dayPlan(records, day, today).items.flatMap((i) => (i.routine && (!asked || baseId(i.routine) === asked.id) ? [i.routine] : [])) : [];
    if (day && !planned.length) {
      const next = asked && whichOne(records, { today, routineId: asked.id });
      return { why: `${asked ? `${asked.name} is not` : 'no workout is'} planned on ${day}${next ? `; it is next on ${next.day}` : ''}. When they are training it now, they start it first; else use that day or every time` };
    }
    const all = day ? planned : asked ? [asked] : routineList(records), every = /^(?:all|every\w*|alle?|alt)$/iu.test(s.exercise.trim());
    if (s.change === 'add') {
      const r = all.length === 1 ? all[0] : undefined, got = findExercise(records, s.exercise);
      if (!r) return { why: `say which routine: ${all.map((x) => x.name).join(', ') || 'there is none yet'}` };
      if (!('id' in got)) return { why: unknown(got.close) };
      if (r.items.some((i) => i.exerciseId === got.id)) return { why: `${r.name} has ${titleOf(got.id, records)} already` };
      const item = numbersOf(s.to);
      return done([r], () => [{ do: 'add', exerciseId: got.id, item }], () => `+ ${name(got.id)} ${RANGE(newItem(records, got.id, item), records)}`);
    }
    if (every && s.change !== 'numbers') return { why: 'name one exercise' };
    const has = every ? undefined : findExercise(records, s.exercise, [...new Set(all.flatMap((r) => r.items.map((i) => i.exerciseId)))]);
    if (has && !('id' in has)) return { why: missing(has, asked?.name ?? (day ? 'that workout' : 'any routine')) };
    const on = has ? all.filter((r) => r.items.some((i) => i.exerciseId === has.id)) : all;
    if (!has && !asked && !day) return { why: 'say which routine' };
    const itemOf = (r: Routine) => r.items.find((i) => i.exerciseId === has!.id)!;
    switch (s.change) {
      case 'swap': {
        const got = s.to.trim() ? findExercise(records, s.to) : { id: standIns(records, has!.id, { routine: on[0] })[0]?.id };
        if (!('id' in got)) return { why: unknown(got.close, s.to) };
        if (!got.id) return { why: 'no good stand-in is known: name one in to' };
        const id = got.id;
        if (id === has!.id) return { why: 'that is the same exercise' };
        const both = on.find((r) => r.items.some((i) => i.exerciseId === id));
        if (both) return { why: `${both.name} has ${titleOf(id, records)} already` };
        const made = done(on, (r) => [{ do: 'swap', itemId: itemOf(r).id, exerciseId: id }], () => `${name(has!.id)} → ${name(id)}`);
        // for good, in the middle of that very workout: it is wanted now too
        const slot = !day && live && on.some((r) => r.id === open!.routineId) ? slots.find((g) => g.slot.exerciseId === has!.id && !g.sets.some((x) => x.done)) : undefined;
        return slot && 'ops' in made ? { ...made, ops: [...made.ops, ...swapExercise({ session: open!, records, slot: slot.slot, exerciseId: id })] } : made;
      }
      case 'remove': {
        if (on.some((r) => r.items.length === 1)) return { why: 'it is the only exercise there: delete the routine, or swap it' };
        return done(on, (r) => [{ do: 'remove', itemId: itemOf(r).id }], () => `− ${name(has!.id)}`);
      }
      case 'numbers': {
        const to = numbersOf(s.to);
        if (!Object.keys(to).length) return { why: 'to needs numbers, like "4 sets" or "3x8-10"' };
        const ids = (r: Routine) => (has ? [itemOf(r)] : r.items);
        const words = (r: Routine, then: AnyRecord[]) => { const now = [...then].filter((x): x is Routine => x.kind === 'routine' && !x.deleted && (x.id === r.id || x.basedOn === r.id)).at(-1) ?? r;
          return ids(r).map((i) => { const x = now.items.find((k) => k.id === i.id) ?? i; return `${name(i.exerciseId)} ${RANGE(i, records)} → ${RANGE(x, records)}${x.restSec !== i.restSec ? `, ${da ? 'pause' : 'rest'} ${x.restSec} s` : ''}${x.warmupSets !== i.warmupSets ? `, ${x.warmupSets} ${da ? 'opvarmning' : 'warm-up'}` : ''}`; }).join(', '); };
        return done(on, (r) => ids(r).map((i) => ({ do: 'set', itemId: i.id, to })), words);
      }
      default: {
        const to = parseInt(s.to, 10);
        if (!(to >= 1)) return { why: 'to needs a place, 1 for first' };
        return done(on, (r) => [{ do: 'move', itemId: itemOf(r).id, to: to - 1 }], (r) => `${name(has!.id)} ${da ? 'som nr.' : 'as number'} ${Math.min(to, r.items.length)}`);
      }
    }

    /** the edits in each routine that has it, and what it says */
    function done(rs: Routine[], edits: (r: Routine) => RoutineEdit[], words: (r: Routine, then: AnyRecord[]) => string): Tried {
      let now = records; const ops: Op[] = [], says: string[] = [];
      for (const r of rs) {
        const made = edits(r);
        // for good, and today has its own copy of it: that one changes with it
        const copy = day ? undefined : dayPlan(now, today, today).items.find((i) => i.routine?.oneOff && i.routine.basedOn === r.id && i.state !== 'done')?.routine;
        const same = (id?: string) => copy?.items.find((i) => i.id === id)?.exerciseId === r.items.find((i) => i.id === id)?.exerciseId;
        const both = copy && made.every((x) => !('itemId' in x) || same(x.itemId)) ? copy.id : r.id;
        const e = editRoutine(now, { today, id: both, edits: made, ...(day ? { only: day } : {}) });
        if (!e.ok) return engineSays(e);
        now = after(now, e, today); ops.push(...e.ops); says.push(`${r.name}: ${words(r, now)}`);
      }
      const tail = day ? `${da ? 'kun' : 'only'} ${dayWord(day, today, lang)}` : da ? 'hver gang' : 'every time';
      return { ops, label: `${says.join('; ')} (${tail})` };
    }
  }

  function missing(x: { close: string[]; both?: true }, where: string) { return x.both ? `"${s.exercise}" can be ${x.close.join(' or ')}: say which` : `"${s.exercise}" is not in ${where}. There is: ${x.close.join(', ') || 'nothing'}`; }
  function unknown(close: string[], said = s.exercise) { return `"${said}" is not an exercise in the app. Closest: ${close.join(', ') || 'nothing'}`; }

  /** the workout that is open: the lock screen follows by itself */
  function inWorkout(session: Session, slots: Slot[]): Tried {
    const here = da ? 'i den her træning' : 'in this workout', to = numbersOf(s.to), any = Object.keys(to).length > 0;
    if (s.change === 'add') {
      const got = findExercise(records, s.exercise);
      if (!('id' in got)) return { why: unknown(got.close) };
      if (slots.some((x) => x.exerciseId === got.id)) return { why: `${titleOf(got.id, records)} is in the workout already` };
      const ops = addExercise({ session, records, exerciseId: got.id }), then = after(records, { ops }, today);
      const slot = setsOf(then, session.id).find((g) => g.slot.exerciseId === got.id)!.slot, more = any ? setNumbers(then, session, slot, to) : [];
      return 'why' in more ? more : { ops: [...ops, ...more], label: `+ ${name(got.id)} ${setsNow(after(then, { ops: more }, today), session, slot)} (${here})` };
    }
    const has = findExercise(records, s.exercise, slots.map((x) => x.exerciseId));
    if (!('id' in has)) return { why: missing(has, 'the open workout') };
    const slot = slots.find((x) => x.exerciseId === has.id)!, sets = setsOf(records, session.id).find((g) => g.slot.id === slot.id)!.sets;
    switch (s.change) {
      case 'remove':
        if (sets.some((x) => x.done)) return { why: 'it has sets done already, and they stay. With numbers it can have no more sets than those' };
        return { ops: removeExercise({ session, records, slot }), label: `− ${name(has.id)} (${here})` };
      case 'numbers': {
        if (!any) return { why: 'to needs numbers, like "4 sets" or "3x8-10"' };
        const ops = setNumbers(records, session, slot, to);
        return 'why' in ops ? ops : { ops, label: `${name(has.id)} ${setsNow(records, session, slot)} → ${setsNow(after(records, { ops }, today), session, slot)}${to.restSec ? `, ${da ? 'pause' : 'rest'} ${to.restSec} s` : ''} (${here})` };
      }
      case 'order': {
        const at = parseInt(s.to, 10), rest = slots.filter((x) => x.id !== slot.id);
        if (!(at >= 1)) return { why: 'to needs a place, 1 for first' };
        rest.splice(at - 1, 0, slot);
        return { ops: rest.flatMap((x, k): Op[] => (x.order === k ? [] : [{ op: 'update', id: x.id, set: { order: k } }])), label: `${name(has.id)} ${da ? 'som nr.' : 'as number'} ${rest.indexOf(slot) + 1} (${here})` };
      }
    }
    if (sets.length && sets.every((x) => x.done || x.skipped)) return { why: 'its sets are done already: add the other one instead' };
    const base = records.find((r): r is Routine => r.kind === 'routine' && r.id === session.routineId);
    const items = slots.map((x) => ({ exerciseId: x.exerciseId }) as RoutineItem);
    const got = s.to.trim() ? findExercise(records, s.to) : { id: standIns(records, has.id, { routine: { id: base?.id ?? '', items } })[0]?.id };
    if (!('id' in got)) return { why: unknown(got.close, s.to) };
    if (!got.id) return { why: 'no good stand-in is known: name one in to' };
    if (slots.some((x) => x.exerciseId === got.id)) return { why: `${titleOf(got.id, records)} is in the workout already` };
    return { ops: swapExercise({ session, records, slot, exerciseId: got.id }), label: `${name(has.id)} → ${name(got.id)} (${here})` };
  }
}

/** "4x5-8" of an exercise in a workout, as it stands. */
function setsNow(records: AnyRecord[], session: Session, slot: Slot): string {
  const sets = (setsOf(records, session.id).find((g) => g.slot.id === slot.id)?.sets ?? []).filter((x) => x.type === 'working' && !x.skipped), p = sets.find((x) => !x.done)?.planned ?? sets[0]?.planned;
  const each = p?.durationSec ? `${p.durationSec}s` : p?.distanceM ? `${p.distanceM}m` : p?.repMin ? (p.repMin === p.repMax ? `${p.repMin}` : `${p.repMin}-${p.repMax}`) : p?.reps ? `${p.reps}` : '';
  return each ? `${sets.length}x${each}` : `${sets.length} sets`;
}

/** New numbers for the sets still to do in the open workout; what is done stays. */
function setNumbers(records: AnyRecord[], session: Session, slot: Slot, to: ItemNumbers): Op[] | { why: string } {
  const all = setsOf(records, session.id).find((g) => g.slot.id === slot.id)?.sets ?? [], working = all.filter((x) => x.type === 'working' && !x.skipped);
  const done = working.filter((x) => x.done).length, todo = working.slice().filter((x) => !x.done), want = Math.min(12, to.workingSets ?? working.length);
  if (want < done) return { why: `${done} sets are done already` };
  const ops: Op[] = [...todo.slice(want - done).flatMap((x) => deleteSet(session, x)), ...(to.restSec !== undefined ? setRest(slot, to.restSec) : [])];
  const x = exerciseInfo(slot.exerciseId, records), was = todo[0]?.planned ?? working.at(-1)?.planned ?? {};
  let aim = (_i: number): SetPlan => was;
  if (to.repMin !== undefined) {
    // other reps ask for another weight: worked out again, as when an exercise is swapped
    const range = { min: to.repMin, max: to.repMax ?? to.repMin }, sug = suggest(x, performances(records, x.id, session.id), range, session.startedAt ?? session.at).sets;
    aim = (i) => ({ repMin: range.min, repMax: range.max, ...sug[Math.min(i, sug.length - 1)] });
  } else if (to.targetDurationSec || to.targetDistanceM) aim = () => ({ ...onlyFor(x.logType, { durationSec: was.durationSec, distanceM: was.distanceM, kg: was.kg }), ...(to.targetDurationSec ? { durationSec: to.targetDurationSec } : {}), ...(to.targetDistanceM ? { distanceM: to.targetDistanceM } : {}) });
  const kept = todo.slice(0, want - done);
  if (to.repMin !== undefined || to.targetDurationSec || to.targetDistanceM) kept.forEach((y, i) => ops.push({ op: 'update', id: y.id, set: { planned: aim(done + i) } }));
  for (let i = working.length, order = Math.max(-1, ...all.map((y) => y.order)) + 1; i < want; i++, order++) ops.push({ op: 'create', record: { id: newId('t'), kind: 'set', day: slot.day, sessionId: session.id, slotId: slot.id, order, type: 'working', planned: aim(i) } as NewRecord });
  return ops.length ? ops : { why: to.warmupSets !== undefined ? 'warm-ups of the open workout are added on its screen' : 'it is like that already' };
}
const onDay = (records: AnyRecord[], day: string, r?: Routine, sport?: ActivityType): PlannedItem | undefined =>
  dayPlan(records, day, day).items.find((i) => (sport ? i.sport === sport : !!i.routine && baseId(i.routine) === r!.id));

// ── the steps of one message ─────────────────────────────

/** All the steps on these records, as one change. Fails whole: half a plan is never saved. */
export function planSteps(records: AnyRecord[], steps: PlanStep[], env: Env): { ops: Op[]; label: string } | { why: string } {
  let now = records; const ops: Op[] = [], labels: { says: string; week: boolean }[] = [];
  for (const s of steps) {
    const t = tryStep(now, s, env);
    if ('why' in t) return t;
    if (!t.ops.length) return { why: 'it is like that already' };
    const then = after(now, t, env.today);
    labels.push({ says: t.label, week: IN_WEEK.has(s.change) && s.change !== 'delete' && wholeWeek(now).en !== wholeWeek(then).en });
    now = then; ops.push(...t.ops);
  }
  if (!ops.length) return { why: 'nothing to change' };
  // several changes to the week that repeats: said once, as it ends up, not "wrestling is out of the week; wrestling is on Mondays"
  const once = labels.filter((x) => x.week).length > 1;
  return { ops, label: [...labels.filter((x) => !once || !x.week).map((x) => x.says), ...(once ? [`${env.lang === 'da' ? 'Ugen er nu' : 'The week is now'}: ${wholeWeek(now)[env.lang]}`] : [])].join('; ') };
}

/** The records a change rests on, as they were: an offer tapped after one of them changed is refused, not guessed at. */
export const planStamp = (records: AnyRecord[], ops: Op[]): string => {
  const made = new Set(ops.flatMap((o) => (o.op === 'create' ? [o.record.id] : [])));
  // what goes into the open workout belongs to that one: a later workout is not it
  const into = ops.flatMap((o) => (o.op === 'create' && 'sessionId' in o.record ? [String(o.record.sessionId)] : []));
  const ids = [...new Set([...into, ...ops.flatMap((o) => (o.op === 'update' || o.op === 'delete' ? [o.id] : []))])].filter((id) => !made.has(id)).sort();
  return ids.map((id) => `${id}@${records.find((r) => r.id === id)?.rev ?? 0}`).join(' ');
};

const IN_WEEK = new Set(['week', 'day', 'also', 'off', 'move', 'swap_days', 'break', 'back', 'delete']);
/** The days after a change, so the model sees what it does to the rest of the week (legs the day before wrestling). */
function weekLine(before: AnyRecord[], records: AnyRecord[], today: string): string {
  const on = (rs: AnyRecord[], day: string) => dayPlan(rs, day, today).items.map((i) => `${i.routine?.name ?? SPORT_WORDS[i.sport!].en.toLowerCase()}${i.time ? ` ${i.time}` : ''}`).join(' + ') || 'free';
  const says = Array.from({ length: 8 }, (_, k) => addDays(today, k)).map((day) => {
    const was = on(before, day), now = on(records, day);
    return `${DAYS[weekdayOf(day)].slice(0, 3)} ${day.slice(5)} ${now}${was === now ? '' : ` (was ${was})`}`;
  });
  return `The next days are then: ${says.join(', ')}.`;
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 600) : '');

/** "set it up", "gem den": told to put a plan in, not only to write one */
const GO = /(?<!\p{L})(?:set (?:it|this|that|them|me) up|save|use (?:it|this|that)|put (?:it|this|them) in|go ahead|do it|start (?:it|this|with it)|switch (?:me )?(?:to|over)|replace my|sæt (?:det|den|dem|mig) (?:op|i gang)|gem|læg (?:det|den|dem) ind|brug (?:det|den)|skift til|erstat min)(?!\p{L})/iu;

/** What a turn holds while the model works on the plan. */
export interface PlanDesk { run: (input: unknown) => string; steps: () => PlanStep[]; told: () => boolean; left: () => boolean }
export function planDesk(records: AnyRecord[], env: Env, said = ''): PlanDesk {
  // a whole new plan takes the place of the week they have: they read it first, unless they said to set it up
  const go = GO.test(said), whole = (xs: PlanStep[]) => !go && xs.some((x) => x.change === 'new') && xs.some((x) => x.change === 'week');
  let steps: PlanStep[] = [], told = true, calls = 0;
  return {
    steps: () => steps, told: () => told && !whole(steps), left: () => calls < PLAN_LIMITS.calls,
    run: (input) => {
      calls++;
      const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
      const s: PlanStep = { change: text(o.change).toLowerCase().replace(/[\s-]+/gu, '_'), routine: text(o.routine), exercise: text(o.exercise), to: text(o.to), when: text(o.when) };
      if (s.change === 'clear') { steps = []; told = true; return 'Nothing is prepared now.'; }
      const before = planSteps(records, steps, env), now = 'ops' in before ? after(records, before, env.today) : records;
      if (s.change === 'ideas') return ideas(now, s, env);
      if (steps.some((x) => JSON.stringify(x) === JSON.stringify(s))) return 'You prepared exactly that already.';
      const next = planSteps(records, [...steps, s], env);
      if ('why' in next) return `NOT POSSIBLE: ${next.why}.${steps.length ? ' What you prepared before stays.' : ' Nothing is prepared.'}`;
      const one = planSteps(now, [s], env);
      steps = [...steps, s];
      if (!/^(?:y|j)/iu.test(text(o.told))) told = false;
      return `READY: ${'label' in one ? one.label : next.label}.${IN_WEEK.has(s.change) ? ` ${weekLine(records, after(records, next, env.today), env.today)}` : ''}${told && !go && s.change === 'new' && !whole(steps) ? ' Alone it is saved with your reply. With a week it is a plan they read first, and becomes a button.' : told && !whole(steps) ? ' It is saved with your reply, and the app shows that line with an Undo, so don\'t say it is done. Say what it means for their training, in a sentence or two.' : ' It becomes a button under your reply: say why in a sentence and ask if they want it. Nothing has changed yet.'}`;
    },
  };
}

function ideas(records: AnyRecord[], s: PlanStep, env: Env): string {
  const says = (id: string) => titleOf(id, records), routine = findRoutine(records, s.routine);
  if (!s.exercise.trim()) {
    const c = planCheck(records);
    return [
      ...(c.twice.length ? ['Does the same thing twice:', ...c.twice.map((t) => `- ${t.routine}: ${t.exerciseIds.map(says).join(' and ')}`)] : ['No routine does the same thing twice.']),
      ...(c.sets ? [`Planned sets a week (a helping muscle counts half): ${Object.entries(c.sets).map(([m, v]) => `${m} ${v}`).join(', ')}.${c.none.length ? ` Nothing at all: ${c.none.join(', ')}.` : ''}`] : []),
      'Two of the same can be on purpose. Name the one change that helps most, not all of them, and call it (told: no) before you answer: without that call your question has no button.'].join('\n');
  }
  const open = openDrafts(records)[0], here = open && daysIn(s.when, env.today)?.[0] === env.today ? setsOf(records, open.id).map((g) => ({ exerciseId: g.slot.exerciseId }) as RoutineItem) : undefined;
  const mine = findExercise(records, s.exercise, [...new Set((here ?? (routine ? [routine] : routineList(records)).flatMap((r) => r.items)).map((i) => i.exerciseId))]);
  const got = 'id' in mine ? mine : findExercise(records, s.exercise);
  if (!('id' in got)) return `"${s.exercise}" is not an exercise in the app. Closest: ${got.close.join(', ') || 'nothing'}`;
  const inIt = routine ?? routineList(records).find((r) => r.items.some((i) => i.exerciseId === got.id));
  const best = standIns(records, got.id, { ...(here ? { routine: { id: inIt?.id ?? '', items: here } } : inIt ? { routine: inIt } : {}), limit: 7 });
  const old = CATALOG_BY_ID.get(got.id);
  return [`In place of ${says(got.id)} (${old?.muscles.join(', ') ?? ''}), best first:`, ...best.map((x) => {
    const last = performances(records, x.id)[0], top = last?.sets.filter((k) => k.done?.reps).map((k) => k.done!).sort((a, b) => (b.kg ?? 0) - (a.kg ?? 0))[0];
    return `- ${says(x.id)}: ${x.same ? 'same movement' : 'same muscle, another movement'}, ${x.equipment.join(' or ')}${top ? `, last did ${top.kg ? `${top.kg} kg x ` : ''}${top.reps} on ${x.last}` : ', never logged'}${x.alsoIn.length ? `, already in ${x.alsoIn.join(' and ')}` : ''}`;
  }), 'Pick one yourself from what they said and what gear they have; name a second only if it is close. Then call swap with it before you answer (told: no when they only asked): without that call your question has no button.'].join('\n');
}
