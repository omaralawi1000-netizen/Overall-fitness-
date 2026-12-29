/**
 * The Coach's hands for the plan (docs/coach/IN-APP.md "Changing the plan"): swap an exercise, change a routine, change the
 * week for good, take a break, save a plan it wrote. A tool inside the turn, not actions of the reply: Claude refuses a
 * reply format with this many fields, and in the turn the phone can answer "Friday has Pull" before a word is said.
 *
 * Nothing is saved while the model works. Each call is tried on a copy of the records and answers what it would do, or why
 * not. The steps then go through check and apply (actions.ts) as one change with one Undo: at once when the person told it
 * to, else behind the button.
 */
import { CATALOG_BY_ID } from '../engine/data/exercises';
import type { ActivityType, AnyRecord, FoodLog, Plan, PauseReason, Routine, RoutineItem, Session, SetPlan, Slot } from '../engine/model';
import type { NewRecord, Op } from '../engine/plan';
import { exerciseNotes } from '../engine/liveWorkout';
import { createRoutine, deleteRoutine, editRoutine, minutesOf, newItem, type ItemNumbers, type RoutineEdit } from '../engine/routines';
import { canDo, gearIn, planCheck, standIns, type Gear } from '../engine/stand-ins';
import { addDays, diffDays, weekdayOf } from '../engine/time';
import { addExercise, blockOf, deleteSet, exerciseInfo, onlyFor, pastOf, performances, removeExercise, routineList, setRest, suggest, swapExercise } from '../engine/training';
import { fmtNum } from '../engine/units';
import { newId } from '../engine/util';
import { addExtra, after, baseId, dayPlan, doInstead, makeDay, move, nextInRotation, pause, resume, setDay, setSport, setWeek, skip, swapDays, whichOne, type Edit, type PlannedItem, type Refused, type Scope } from '../engine/week';
import { consequence, dayWord, sportNamed, sportText, wholeWeek } from '../engine/week-words';
import { openDrafts, paired, runs, setsOf } from '../engine/workout';
import { guideFor, pageNamed, type Page } from './app-guide';
import { frozen, inApp, inAppStep, SAYS_ITSELF, whichDay } from './in-app';
import { calendarSays, DAY_CHANGES, needsYes } from './in-app-day';
import type { ToolSpec } from './look-back';
import { ALL, clashIn, dated, daysIn, type Env, EVERY, findExercise, findRoutine, dayItems, itemsIn, listed, musclesIn, NOTHING_NEW, numbersOf, type PlanStep, RANGE, timeIn, titleOf, type Tried, unread, WD, weekdays, weightOf } from './plan-words';
import { DAYS } from './training-facts';
import { saysSport, tellsPlan } from './untrusted';
import { trialOps } from './worked';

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
    '- numbers: exercise gets to ("4 sets", "5-8 reps", "3x45s", "rest 120"). exercise "all" for every one in the routine. In the open workout also the weight of the sets left ("85 kg").',
    '- order: exercise goes to place to (1 = first).',
    '- together: exercise and to are done in turn, a set of each and then the rest (a superset). to = "apart" ends it.',
    '- gear: only what to names is there ("dumbbells", "machines and cables", "nothing", with "no bench" or "a pull-up bar" when said): every exercise that needs something else gets its best stand-in, in one call. when = today, a date, a trip as "2026-12-21 to 2027-01-04", or every time for a gym that is theirs. The workout has to be on that day: put it there first.',
    '- new: a new routine named routine, to = "bench press 3x5-8 rest 180, row 3x8-10, plank 3x45s". Two done in turn have a plus: "curl 3x10-12 + pushdown 3x10-12".',
    '- rename: routine becomes to. delete: routine is deleted.',
    '- week: the whole lifting week, to = "monday Push, wednesday Legs, friday Pull"; every other day has no lifting. Sports stay.',
    '- day: that day has to: a routine (planned later that week, it comes here and the two trade), "rest" for no lifting, or a workout for that day only: muscles ("chest, triceps, some shoulders, no dips": the app picks from what they do) or its exercises as in new; routine = its name.',
    '- also: a sport or a second workout (to) beside what the day has. A sport they say they play or train on a day ("I play football tuesdays at 7") goes in at once, told: yes. off: a sport or workout (to) comes off that day.',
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
      change: { type: 'string', description: 'ideas, swap, add, remove, numbers, order, together, gear, new, rename, delete, week, day, also, off, move, swap_days, break, back or clear' },
      routine: { type: 'string', description: 'the routine (or sport) by its name; empty when the exercise or the day says which' },
      exercise: { type: 'string', description: 'the exercise it is about; otherwise empty' },
      to: { type: 'string', description: 'what it becomes; otherwise empty' },
      when: { type: 'string', description: 'today, a date, every time, every monday, every week; otherwise empty' },
      why: { type: 'string', description: 'for a change that stays and has a reason, so the app can look in some weeks if it worked: stronger (a lift should move again), done (so it really gets trained), feel (a pain, a dislike, tired legs) or shorter, then a colon and the reason in a few words of their language: "feel: venstre skulder gør ondt i dips", "stronger: stood at 80 kg for a month". Empty when they just want it so' },
      told: { type: 'string', description: 'yes when the person told you to change this, no when it is your suggestion or they only asked about it' },
    },
    required: ['change', 'routine', 'exercise', 'to', 'when', 'why', 'told'],
    additionalProperties: false,
  },
};
export const PLAN_LIMITS = { calls: 14 };

const EXERCISE = new Set(['swap', 'add', 'remove', 'numbers', 'order', 'together', 'gear']), NO_DAY = new Set(['new', 'rename', 'delete', 'week']);
/** without a day these start today */
const FROM_NOW = new Set(['gear', 'break', 'back']);

const REFUSED: Partial<Record<Refused['why'], string>> = {
  past: 'that day has passed', done: 'that workout is already done or under way', nothing: 'it is like that already', already: 'it is there already',
  rotation: 'their routines go in turn, without fixed weekdays: use week to give them days', paused: 'that day is in a break: end it first with back', notPlanned: 'it is not planned on that day', badTime: 'that is not a time',
};

/** Two of a list to be done in turn: the later one moves up behind the earlier (and what that is in turn with already). `to` null: exercise `a` stands alone again. */
function inTurn<T extends { id: string; supersetGroup?: string }>(list: T[], a: string, to: string | null): { order: T[]; groups: (string | undefined)[] } | { why: string } {
  const run = runs(list).find((r) => r.some((x) => x.id === a))!;
  if (to === null) {
    if (run.length < 2) return { why: 'it is done on its own already' };
    const at = list.findIndex((x) => x.id === a), off = (l: { supersetGroup?: string }[], i: number) => paired(l, i, false).map((supersetGroup) => ({ supersetGroup }));
    return { order: list, groups: [...(at > 0 ? [at - 1] : []), at].reduce(off, list as { supersetGroup?: string }[]).map((x) => x.supersetGroup) };
  }
  if (run.some((x) => x.id === to)) return { why: 'they are done in turn already' };
  const [first, later] = list.findIndex((x) => x.id === a) < list.findIndex((x) => x.id === to) ? [a, to] : [to, a];
  const last = runs(list).find((r) => r.some((x) => x.id === first))!.at(-1)!.id, order = list.filter((x) => x.id !== later);
  const at = order.findIndex((x) => x.id === last);
  order.splice(at + 1, 0, list.find((x) => x.id === later)!);
  return { order, groups: paired(order, at, true) };
}
const APART = /^(?:apart|alone|on (?:its|their) own|no|off|separate(?:ly)?|hver for sig|alene|nej|fra)$/iu;

/** The plan as it stands, for the prompt: without it the Coach would ask what is in his Push. */
export function planNote(records: AnyRecord[], today: string): string {
  const plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted), all = routineList(records);
  const on = (id: string) => (plan?.mode === 'weekly' ? [1, 2, 3, 4, 5, 6, 0].filter((d) => plan.weekly[d] === id).map((d) => `${DAYS[d]}s`).join(' and ') : '');
  const lines = all.slice(0, 12).map((r) => `- ${r.name}${on(r.id) ? ` (${on(r.id)})` : plan?.mode === 'weekly' ? ' (not in the week)' : ''}: ${listed(records, r.items) || 'empty'}`);
  const open = openDrafts(records)[0];
  const here = open ? setsOf(records, open.id).map((g, k, all) => {
    // what he wrote on it, today and the time before: "left shoulder" is why the bench is light
    const n = exerciseNotes(records, g.slot.id), said = [...(n.now ? [`note: ${n.now}`] : []), ...(n.last ? [`he wrote on ${n.last.day}: ${n.last.text}`] : [])].join('; ');
    return `${titleOf(g.slot.exerciseId, records)} (${g.sets.filter((s) => s.done).length} of ${g.sets.length} sets done${said ? `; ${said.slice(0, 240)}` : ''})${g.slot.supersetGroup && all[k + 1]?.slot.supersetGroup === g.slot.supersetGroup ? ' +' : k < all.length - 1 ? ',' : ''}`;
  }).join(' ') : '';
  const own = dayPlan(records, today, today).items.find((i) => i.routine?.oneOff)?.routine;
  return [`ROUTINES (what change_plan can change; it counts as FACTS${[...all.flatMap((r) => r.items), ...(open ? setsOf(records, open.id).map((g) => g.slot) : [])].some((i) => i.supersetGroup) ? '; a plus: done in turn, a superset' : ''}):`, ...(lines.length ? lines : ['none yet']),
    ...(plan?.mode === 'rotation' ? [`They go in turn, on any day. Next: ${nextInRotation(records)?.name ?? 'unknown'}.`] : []),
    ...(own ? [`Today only, ${own.name} is: ${listed(records, own.items)}`] : []),
    ...(here ? [`OPEN WORKOUT now, ${open!.name}: ${here}. A change for today changes this one.`] : [])].join('\n');
}

// ── one step ─────────────────────────────────────────────

const engineSays = (r: Refused): { why: string } => ({ why: r.why === 'taken' ? `that day has ${r.by?.routine?.name ?? 'a workout'} already. Add one of these to when: ${r.choices?.join(', ')}` : REFUSED[r.why] ?? 'it could not be found' });

/** What a step does to the records it is given. */
function tryStep(records: AnyRecord[], s: PlanStep, env: Env): Tried {
  if (inApp(s.change)) return inAppStep(records, s, env);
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
  // a workout they called "Boxing" is that workout, not the sport
  const sportIn = (said: string) => (routineList(records).some((r) => r.name.trim().toLowerCase() === said.trim().toLowerCase()) ? undefined : sportNamed(said));
  const noRoutine = (said: string) => ({ why: `no routine is called "${said}". There is: ${routineList(records).map((r) => r.name).join(', ') || 'none yet'}` });

  if (unread(s.when) && !NO_DAY.has(s.change)) return { why: `when "${s.when}" is no day the app can read: today, a date${EXERCISE.has(s.change) ? ' or every time' : ', or every and a weekday'}` };
  if (EXERCISE.has(s.change) && !weekly && days && days.at(-1)! < today) return { why: 'that day has passed: use today, a day to come or every time' };
  switch (s.change) {
    case 'swap': case 'add': case 'remove': case 'numbers': case 'order': case 'together': return exerciseStep();
    case 'gear': return gearStep();
    case 'new': {
      const read = itemsIn(records, s.to);
      if ('why' in read) return read;
      const { items } = read;
      const e = createRoutine(records, { name: s.routine, items });
      if (!e.ok) return { why: 'it needs a name in routine' };
      const made = (e.ops[0] as { record: unknown }).record as Routine;
      return { ops: e.ops, label: `${da ? 'Nyt program' : 'New routine'} ${made.name}: ${runs(items).map((run) => run.map((i) => `${name(i.exerciseId)} ${RANGE(i, records)}`).join(' + ')).join(', ')}`,
        // "two days maybe" got "say Monday and Thursday" and a routine that stood on no day (24 Dec)
        says: ' It stands on no day yet: when you know their days, or name some in your reply, put it on them in the same go with week or day. Else which day it goes on is the one question of your reply.' };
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
        // Danish "tirsdag fri" is a rest day, not Tuesday and Friday
        if (/dage?\s*[:=]?\s+fri$/iu.test(part)) continue;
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
      if (r === undefined) {
        const muscles = musclesIn(s.to, records);
        if (!muscles && !/\d|,/u.test(s.to)) return noRoutine(s.to || s.routine);
        if (weekly) return { why: 'a workout for every week is a routine: make it with new, then put it on its day' };
        if (!days) return { why: 'when needs a day' };
        const read = dayItems(records, s.to, env.lang);
        if ('why' in read) return read;
        const { items } = read, called = s.routine.trim() || read.name || (da ? 'Dagens træning' : 'Workout'), was = days.map((day) => dayPlan(records, day, today).items.find((i) => i.key === 'main' && i.state === 'planned')?.routine?.name);
        const made = chain(days.map((day) => (now) => makeDay(now, { today, day, name: called, items: items.map((i) => ({ ...i, id: newId('ri') })) })));
        if ('why' in made) return made;
        return { ops: made.ops, label: `${days.map((day) => dayWord(day, today, env.lang)).join(', ').replace(/^\p{L}/u, (x) => x.toUpperCase())}: ${called}. ${runs(items).map((run) => run.map((i) => `${name(i.exerciseId)} ${RANGE(i, records)}`).join(' + ')).join(', ')}`,
          // the button does what it says, also when they trained in between
          made: { routine: called, to: listed(records, items) },
          says: ` About ${minutesOf({ items })} min, only for that day.${was.some(Boolean) ? ` It takes the place of ${was.filter(Boolean).join(' and ')}, which that day then goes without: move it when it should not be lost.` : ''}` };
      }
      if (!days) return { why: 'when needs a day' };
      return chain(days.map((day) => (now) => (r && !weekly ? doInstead(now, { today, day, routineId: r.id }) : setDay(now, { today, day, routineId: r?.id ?? null, scope }))));
    }
    case 'also': case 'off': {
      const said = s.to || s.routine, sport = sportIn(said), r = sport ? undefined : findRoutine(records, said);
      if (!sport && !r) return { why: `${noRoutine(said).why}. If it is a sport, the week has no such one: say so, and remember the days instead` };
      if (!days) return { why: 'when needs a day' };
      const time = timeIn(`${s.when} ${s.to} ${s.routine}`), on = s.change === 'also';
      if (sport && weekly) { const made = chain(days.map((day) => (now) => setSport(now, { today, weekday: weekdayOf(day), sport, on, ...(time ? { time } : {}) }))); return on && time && 'label' in made && !made.label.includes(time) ? { ...made, label: `${made.label} (${time})` } : made; }
      if (on) return weekly ? { why: 'a weekday has one workout in the week: use day to replace it, or also with a date' } : chain(days.map((day) => (now) => addExtra(now, { today, day, ...(sport ? { sport, ...(time ? { time } : {}) } : { routineId: r!.id }) })));
      if (weekly) { const plan = records.find((x): x is Plan => x.kind === 'plan' && !x.deleted); if (days.some((d) => plan?.weekly[weekdayOf(d)] !== r!.id)) return { why: `${r!.name} is not on that weekday` }; return chain(days.map((day) => (now) => setDay(now, { today, day, routineId: null, scope }))); }
      return chain(days.map((day) => (now) => { const i = onDay(now, day, r, sport); return i ? skip(now, { today, day, key: i.key }) : { ok: false, why: 'notPlanned' }; }));
    }
    case 'move': {
      const sport = sportIn(s.routine), r = sport ? undefined : findRoutine(records, s.routine);
      if (!sport && !r) return noRoutine(s.routine);
      const to = daysIn(s.to, today)?.[0];
      if (!to) return { why: 'to needs the new day' };
      const always = weekly || EVERY.test(s.to), from = days?.[0];
      const next = whichOne(records, { today, ...(sport ? { sport } : { routineId: r!.id }) });
      // a weekday that has something else this one week still has it the week after
      const i = !from ? next : onDay(records, from, r, sport) ?? (always ? onDay(records, addDays(from, 7), r, sport) : undefined);
      if (from && !i) return { why: `${r?.name ?? s.routine} is not planned on ${from}${next ? `; it is on ${next.day}` : ''}` };
      if (!i) return always && r ? edit(setDay(records, { today, day: to, routineId: r.id, scope: 'weekly' })) : { why: 'it is not planned in the next two weeks: use day to put it on one' };
      const clash = clashIn(s.when) ?? clashIn(s.to);
      const made = edit(move(records, { today, day: i.day, key: i.key, to, scope: always ? 'weekly' : 'once', ...(clash ? { clash } : {}) }));
      return 'ops' in made && !from && !always ? { ...made, made: { when: [i.day, clash].filter(Boolean).join(' ') } } : made;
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
    default: return { why: `${NO_CHANGE} "${s.change}"` };
  }

  function exerciseStep(): Tried {
    const asked = s.routine ? findRoutine(records, s.routine) : undefined;
    if (s.routine && !asked) return noRoutine(s.routine);
    const open = openDrafts(records)[0], day = weekly ? undefined : days?.[0];
    const slots = open ? setsOf(records, open.id) : [], live = !!open && (!asked || open.routineId === asked.id);
    // today, with a workout open: the change is in that workout
    if (day === today && live) return inWorkout(open!, slots.map((g) => g.slot));

    const planned = day ? dayPlan(records, day, today).items.flatMap((i) => (i.routine && (!asked || baseId(i.routine) === asked.id) ? [i.routine] : [])) : [];
    if (day && !planned.length) {
      const next = asked && whichOne(records, { today, routineId: asked.id });
      return { why: `${asked ? `${asked.name} is not` : 'no workout is'} planned on ${day}${next ? `; it is next on ${next.day}` : ''}. When they are training it now, they start it first; else use that day or every time` };
    }
    const all = day ? planned : asked ? [asked] : routineList(records), every = ALL.test(s.exercise.trim());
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
        const wanted = !day && live && on.some((r) => r.id === open!.routineId) && !slots.some((g) => g.slot.exerciseId === id);
        const slot = wanted ? slots.find((g) => g.slot.exerciseId === has!.id && !g.sets.some((x) => x.done)) : undefined;
        return 'why' in made ? made : { ...made, made: { to: id }, ops: [...made.ops, ...(slot ? swapExercise({ session: open!, records, slot: slot.slot, exerciseId: id }) : [])] };
      }
      case 'remove': {
        if (on.some((r) => r.items.length === 1)) return { why: 'it is the only exercise there: delete the routine, or swap it' };
        return done(on, (r) => [{ do: 'remove', itemId: itemOf(r).id }], () => `− ${name(has!.id)}`);
      }
      case 'together': {
        const other = APART.test(s.to.trim()) ? null : findExercise(records, s.to, [...new Set(on.flatMap((r) => r.items.map((i) => i.exerciseId)))]);
        if (other && !('id' in other)) return { why: `to needs an exercise of ${on.map((r) => r.name).join(' or ')}: ${on.flatMap((r) => r.items.map((i) => titleOf(i.exerciseId, records))).join(', ')}` };
        const rs = other ? on.filter((r) => r.items.some((i) => i.exerciseId === other.id)) : on;
        if (!rs.length || other?.id === has!.id) return { why: 'they are not in the same routine: add the other one to it first' };
        const made = rs.map((r) => ({ r, t: inTurn(r.items, itemOf(r).id, other ? r.items.find((i) => i.exerciseId === other.id)!.id : null) })), can = made.flatMap(({ r, t }) => ('why' in t ? [] : [{ r, t }]));
        if (!can.length) return made[0].t as { why: string };
        return done(can.map((x) => x.r), (r) => {
          const { order, groups } = can.find((x) => x.r === r)!.t;
          // moved first, then each pair said as it should be: the list is right after every edit
          return [...order.flatMap((i, k): RoutineEdit[] => (r.items[k]?.id === i.id ? [] : [{ do: 'move', itemId: i.id, to: k }])), ...order.slice(0, -1).map((i, k): RoutineEdit => ({ do: 'pair', itemId: i.id, on: !!groups[k] && groups[k] === groups[k + 1] }))];
        }, () => (other ? `${name(has!.id)} + ${name(other.id)} ${da ? 'på skift' : 'in turn'}` : `${name(has!.id)} ${da ? 'for sig selv' : 'on its own'}`));
      }
      case 'numbers': {
        const to = numbersOf(s.to);
        if (!Object.keys(to).length) return { why: weightOf(s.to) ? 'a routine holds no weight: the app works out the next one from what they lifted last time. A weight is only for the sets left in an open workout' : 'to needs numbers, like "4 sets" or "3x8-10"' };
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

  /** a hotel, a home gym: each exercise that can't be done there gets its best stand-in, one that has none is left out */
  function gearStep(): Tried {
    const gear = gearIn(s.to), asked = s.routine ? findRoutine(records, s.routine) : undefined;
    if (!gear) return { why: 'to needs what is there: dumbbells, barbell, machines, cables, kettlebells, bands or nothing' };
    if (s.routine && !asked) return noRoutine(s.routine);
    const always = weekly, first = days?.[0] ?? today, to = days?.[1] ?? first, from = first < today && to >= today ? today : first;
    const open = openDrafts(records)[0];
    if (!always && from === today && to === today && open && (!asked || open.routineId === asked.id)) return gearNow(open, gear);
    if (to < from || diffDays(to, from) > 60) return { why: 'when needs a day, or a first and a last day' };
    let now = records; const ops: Op[] = [], says = new Map<string, string[]>();
    const span = always ? [undefined] : Array.from({ length: diffDays(to, from) + 1 }, (_, k) => addDays(from, k));
    let seen = 0;
    for (const day of span) {
      const its = day ? dayPlan(now, day, today).items.flatMap((i) => (i.routine && i.state !== 'done' && (!asked || baseId(i.routine) === asked.id) ? [{ r: i.routine, going: i.state === 'now' }] : [])) : (asked ? [asked] : routineList(now)).map((r) => ({ r, going: false }));
      for (const { r, going } of its) {
        seen++;
        if (going) {
          // the trip starts in the middle of a workout: that one changes where it is
          const t = open && gearNow(open, gear);
          if (t && 'ops' in t) { now = after(now, t, today); ops.push(...t.ops); says.set(t.label, []); }
          continue;
        }
        const { edits, words } = fitted(now, r, gear);
        if (!edits.length) continue;
        const e = editRoutine(now, { today, id: r.id, edits, ...(day ? { only: day } : {}) });
        if (!e.ok) return engineSays(e);
        now = after(now, e, today); ops.push(...e.ops);
        const key = `${r.name}: ${words}`; says.set(key, [...(says.get(key) ?? []), day ?? '']);
      }
    }
    if (!seen) return { why: 'no workout is planned then: put one on that day first' };
    if (!ops.length) return { why: 'all of it can be done with that already' };
    // "Wednesday and Wednesday 30 December" reads odd: with several days each has its date
    const on = (days: string[]) => days.map((d) => dayWord(d, days.length > 1 && d !== today ? addDays(d, -30) : today, lang));
    const and = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${da ? 'og' : 'and'} ${xs.at(-1)}`);
    return { ops, label: [...says].map(([what, days]) => (!days.length ? what : `${what} (${always ? (da ? 'hver gang' : 'every time') : `${da ? 'kun' : 'only'} ${and(on(days))}`})`)).join('; ') };
  }
  function fitted(now: AnyRecord[], r: Routine, gear: Gear): { edits: RoutineEdit[]; words: string } {
    let items = r.items; const edits: RoutineEdit[] = [], words: string[] = [];
    for (const i of r.items) {
      const x = CATALOG_BY_ID.get(i.exerciseId);
      // one of their own: the app doesn't know what it needs, so it stays
      if (!x || canDo(x, gear)) continue;
      const id = standIns(now, i.exerciseId, { routine: { ...r, items }, gear })[0]?.id;
      if (!id && items.length === 1) continue;
      edits.push(id ? { do: 'swap', itemId: i.id, exerciseId: id } : { do: 'remove', itemId: i.id });
      words.push(id ? `${name(i.exerciseId)} → ${name(id)}` : `− ${name(i.exerciseId)}`);
      items = id ? items.map((k) => (k.id === i.id ? { ...k, exerciseId: id } : k)) : items.filter((k) => k.id !== i.id);
    }
    return { edits, words: words.join(', ') };
  }
  function gearNow(session: Session, gear: Gear): Tried {
    let now = records; const ops: Op[] = [], words: string[] = [];
    for (const { slot, sets } of setsOf(records, session.id)) {
      const x = CATALOG_BY_ID.get(slot.exerciseId), began = sets.some((k) => k.done);
      if (!x || canDo(x, gear) || (sets.length && sets.every((k) => k.done || k.skipped))) continue;
      const id = standIns(now, slot.exerciseId, { routine: { id: session.routineId ?? '', items: setsOf(now, session.id).map((g) => ({ exerciseId: g.slot.exerciseId }) as RoutineItem) }, gear })[0]?.id;
      if (!id && began) continue;
      const more = id ? swapExercise({ session, records: now, slot, exerciseId: id }) : removeExercise({ session, records: now, slot });
      now = after(now, { ops: more }, today); ops.push(...more); words.push(id ? `${name(slot.exerciseId)} → ${name(id)}` : `− ${name(slot.exerciseId)}`);
    }
    return ops.length ? { ops, label: `${words.join(', ')} (${da ? 'i den her træning' : 'in this workout'})` } : { why: 'what is left can be done with that already' };
  }

  function missing(x: { close: string[]; both?: true }, where: string) { return x.both ? `"${s.exercise}" can be ${x.close.join(' or ')}: say which` : `"${s.exercise}" is not in ${where}. There is: ${x.close.join(', ') || 'nothing'}`; }
  function unknown(close: string[], said = s.exercise) { return `"${said}" is not an exercise in the app. Closest: ${close.join(', ') || 'nothing'}`; }

  /** the workout that is open: the lock screen follows by itself */
  function inWorkout(session: Session, slots: Slot[]): Tried {
    const here = da ? 'i den her træning' : 'in this workout', to = numbersOf(s.to), kg = weightOf(s.to), any = Object.keys(to).length > 0;
    if (to.warmupSets !== undefined && (s.change === 'add' || s.change === 'numbers')) return { why: 'warm-ups of the open workout are added on its screen: leave them out of to' };
    if (s.change === 'add') {
      const got = findExercise(records, s.exercise);
      if (!('id' in got)) return { why: unknown(got.close) };
      if (slots.some((x) => x.exerciseId === got.id)) return { why: `${titleOf(got.id, records)} is in the workout already` };
      const ops = addExercise({ session, records, exerciseId: got.id }), then = after(records, { ops }, today);
      const slot = setsOf(then, session.id).find((g) => g.slot.exerciseId === got.id)!.slot, more = any ? setNumbers(then, session, slot, to) : [];
      return 'why' in more ? more : { ops: [...ops, ...more], label: `+ ${name(got.id)} ${setsNow(after(then, { ops: more }, today), session, slot)} (${here})` };
    }
    const restSays = to.restSec ? `, ${da ? 'pause' : 'rest'} ${to.restSec} s` : '';
    if (s.change === 'numbers' && ALL.test(s.exercise.trim())) {
      if (!any) return { why: 'to needs numbers, like "4 sets" or "3x8-10"' };
      let now = records; const ops: Op[] = [], says: string[] = [];
      for (const slot of slots) {
        // one that has more sets done than that stays as it is
        const more = setNumbers(now, session, slot, to);
        if ('why' in more || !more.length) continue;
        const then = after(now, { ops: more }, today);
        says.push(`${name(slot.exerciseId)} ${setsNow(now, session, slot)} → ${setsNow(then, session, slot)}${restSays}`);
        now = then; ops.push(...more);
      }
      return ops.length ? { ops, label: `${says.join(', ')} (${here})` } : { why: 'it is like that already' };
    }
    const has = findExercise(records, s.exercise, slots.map((x) => x.exerciseId));
    if (!('id' in has)) return { why: missing(has, 'the open workout') };
    const slot = slots.find((x) => x.exerciseId === has.id)!, sets = setsOf(records, session.id).find((g) => g.slot.id === slot.id)!.sets;
    switch (s.change) {
      case 'remove':
        if (sets.some((x) => x.done)) return { why: 'it has sets done already, and they stay. With numbers it can have no more sets than those' };
        return { ops: removeExercise({ session, records, slot }), label: `− ${name(has.id)} (${here})` };
      case 'numbers': {
        if (!any && kg === undefined) return { why: 'to needs numbers, like "4 sets" or "3x8-10"' };
        const made = any ? setNumbers(records, session, slot, to) : [];
        if ('why' in made) return made;
        const then = after(records, { ops: made }, today), weighed = kg === undefined ? [] : setWeight(then, session, slot, kg);
        if ('why' in weighed) return weighed;
        const ops = [...made, ...weighed];
        if (!ops.length) return { why: 'it is like that already' };
        const reps = any ? ` ${setsNow(records, session, slot)} → ${setsNow(then, session, slot)}${restSays}` : '', left = weighed.length;
        return { ops, label: `${name(has.id)}${reps}${kg === undefined ? '' : `${any ? ',' : ''} ${fmtNum(kg, lang, 2)} kg ${da ? (left === 1 ? 'i det næste sæt' : `i de ${left} sæt, der er tilbage`) : left === 1 ? 'for the next set' : `for the ${left} sets left`}`} (${here})` };
      }
      case 'order': {
        const at = parseInt(s.to, 10), rest = slots.filter((x) => x.id !== slot.id);
        if (!(at >= 1)) return { why: 'to needs a place, 1 for first' };
        rest.splice(at - 1, 0, slot);
        return { ops: rest.flatMap((x, k): Op[] => (x.order === k ? [] : [{ op: 'update', id: x.id, set: { order: k } }])), label: `${name(has.id)} ${da ? 'som nr.' : 'as number'} ${rest.indexOf(slot) + 1} (${here})` };
      }
    }
    if (s.change === 'together') {
      const other = APART.test(s.to.trim()) ? null : findExercise(records, s.to, slots.map((x) => x.exerciseId));
      if (other && (!('id' in other) || other.id === has.id)) return { why: `to needs another exercise of the open workout: ${slots.map((x) => titleOf(x.exerciseId, records)).join(', ')}` };
      const made = inTurn(slots, slot.id, other && 'id' in other ? slots.find((x) => x.exerciseId === other.id)!.id : null);
      if ('why' in made) return made;
      const ops = made.order.flatMap((x, k): Op[] => (x.order === k && x.supersetGroup === made.groups[k] ? [] : [{ op: 'update', id: x.id, set: { order: k, supersetGroup: made.groups[k] ?? null } }]));
      return { ops, label: `${name(has.id)}${other && 'id' in other ? ` + ${name(other.id)} ${da ? 'på skift' : 'in turn'}` : ` ${da ? 'for sig selv' : 'on its own'}`} (${here})` };
    }
    if (sets.length && sets.every((x) => x.done || x.skipped)) return { why: 'its sets are done already: add the other one instead' };
    const base = records.find((r): r is Routine => r.kind === 'routine' && r.id === session.routineId);
    const items = slots.map((x) => ({ exerciseId: x.exerciseId }) as RoutineItem);
    const got = s.to.trim() ? findExercise(records, s.to) : { id: standIns(records, has.id, { routine: { id: base?.id ?? '', items } })[0]?.id };
    if (!('id' in got)) return { why: unknown(got.close, s.to) };
    if (!got.id) return { why: 'no good stand-in is known: name one in to' };
    if (slots.some((x) => x.exerciseId === got.id)) return { why: `${titleOf(got.id, records)} is in the workout already` };
    return { ops: swapExercise({ session, records, slot, exerciseId: got.id }), label: `${name(has.id)} → ${name(got.id)} (${here})`, made: { to: got.id } };
  }
}

/** "4x5-8" of an exercise in a workout, as it stands. */
function setsNow(records: AnyRecord[], session: Session, slot: Slot): string {
  const sets = (setsOf(records, session.id).find((g) => g.slot.id === slot.id)?.sets ?? []).filter((x) => x.type === 'working' && !x.skipped), p = sets.find((x) => !x.done)?.planned ?? sets[0]?.planned;
  const each = p?.durationSec ? `${p.durationSec}s` : p?.distanceM ? `${p.distanceM}m` : p?.repMin ? (p.repMin === p.repMax ? `${p.repMin}` : `${p.repMin}-${p.repMax}`) : p?.reps ? `${p.reps}` : '';
  return each ? `${sets.length}x${each}` : `${sets.length} sets`;
}

const onlySet = (p: SetPlan | undefined): SetPlan => Object.fromEntries(Object.entries(p ?? {}).filter(([, v]) => v !== undefined)) as SetPlan;
/** New numbers for the sets still to do in the open workout; what is done stays. Empty: they are like that already. */
function setNumbers(records: AnyRecord[], session: Session, slot: Slot, to: ItemNumbers): Op[] | { why: string } {
  const all = setsOf(records, session.id).find((g) => g.slot.id === slot.id)?.sets ?? [], working = all.filter((x) => x.type === 'working' && !x.skipped);
  const done = working.filter((x) => x.done).length, todo = working.slice().filter((x) => !x.done), want = to.workingSets === undefined ? working.length : Math.min(12, to.workingSets);
  if (want < done) return { why: `${done} sets are done already` };
  const ops: Op[] = [...todo.slice(want - done).flatMap((x) => deleteSet(session, x)), ...(to.restSec !== undefined ? setRest(slot, to.restSec) : [])];
  const x = exerciseInfo(slot.exerciseId, records), was = todo[0]?.planned ?? working.at(-1)?.planned ?? {};
  let aim = (_i: number): SetPlan => was;
  if (to.repMin !== undefined) {
    // other reps ask for another weight: worked out again, as when an exercise is swapped
    const range = { min: to.repMin, max: to.repMax ?? to.repMin }, sug = suggest(x, pastOf(performances(records, x.id, session.id), blockOf(records, slot)), range, session.startedAt ?? session.at).sets;
    // nothing lifted yet to work one out from: the weight that stands there stays
    aim = (i) => ({ repMin: range.min, repMax: range.max, ...(was.kg === undefined ? {} : { kg: was.kg }), ...onlySet(sug[Math.min(i, sug.length - 1)]) });
  } else if (to.targetDurationSec || to.targetDistanceM) aim = () => ({ ...onlyFor(x.logType, { durationSec: was.durationSec, distanceM: was.distanceM, kg: was.kg }), ...(to.targetDurationSec ? { durationSec: to.targetDurationSec } : {}), ...(to.targetDistanceM ? { distanceM: to.targetDistanceM } : {}) });
  const kept = todo.slice(0, want - done);
  if (to.repMin !== undefined || to.targetDurationSec || to.targetDistanceM) kept.forEach((y, i) => ops.push({ op: 'update', id: y.id, set: { planned: aim(done + i) } }));
  for (let i = working.length, order = Math.max(-1, ...all.map((y) => y.order)) + 1; i < want; i++, order++) ops.push({ op: 'create', record: { id: newId('t'), kind: 'set', day: slot.day, sessionId: session.id, slotId: slot.id, order, type: 'working', planned: aim(i) } as NewRecord });
  return ops;
}
/** Another weight on the sets still to do; the reps they aim for stay. Empty: it is that already. */
function setWeight(records: AnyRecord[], session: Session, slot: Slot, kg: number): Op[] | { why: string } {
  const x = exerciseInfo(slot.exerciseId, records), todo = (setsOf(records, session.id).find((g) => g.slot.id === slot.id)?.sets ?? []).filter((s) => s.type === 'working' && !s.done && !s.skipped && !s.trimmed);
  if (!['weightReps', 'bodyweightReps', 'assisted'].includes(x.logType) || kg <= 0 || kg > 1000) return { why: 'that exercise has no such weight' };
  if (!todo.length) return { why: 'its sets are done already' };
  return todo.filter((s) => s.planned?.kg !== kg).map((s): Op => ({ op: 'update', id: s.id, set: { planned: { ...s.planned, kg } } }));
}
const onDay = (records: AnyRecord[], day: string, r?: Routine, sport?: ActivityType): PlannedItem | undefined =>
  dayPlan(records, day, day).items.find((i) => (sport ? i.sport === sport : !!i.routine && baseId(i.routine) === r!.id));

// ── the steps of one message ─────────────────────────────

/** All the steps on these records, as one change. Fails whole: half a plan is never saved. */
export function planSteps(records: AnyRecord[], steps: PlanStep[], env: Env): { ops: Op[]; label: string } | { why: string } {
  let now = records; const ops: Op[] = [], labels: { says: string; week: boolean }[] = [], said = new Set<string>();
  // "28 kg" and "12 reps" of the same exercise: the weight he named goes in last, or the new reps would work out another
  const weightOnly = (s: PlanStep) => s.change === 'numbers' && weightOf(s.to) !== undefined && !Object.keys(numbersOf(s.to)).length;
  const inOrder = steps.some(weightOnly) && steps.every((s) => ['swap', 'numbers'].includes(s.change)) ? [...steps.filter((s) => !weightOnly(s)), ...steps.filter(weightOnly)] : steps;
  for (const s of inOrder) {
    const t = tryStep(now, s, env);
    if ('why' in t) return t;
    if (!t.ops.length) return { why: 'it is like that already' };
    // the reason stays with it, once: three swaps for the same shoulder are one thing to look back at
    const kept = s.why && said.has(s.why) ? [] : trialOps(now, after(now, t, env.today), s, t, env, steps.some((x) => x.change === 'week'));
    if (s.why && kept.some((o) => o.op === 'create')) said.add(s.why);
    t.ops.push(...kept);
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
  // and the exercises it puts in: a stand-in the app would choose otherwise by now is not the one on the button
  const lifts = new Set([...JSON.stringify(ops).matchAll(/"exerciseId":"([^"]+)"/gu)].map((m) => m[1]));
  // and food as it goes in the log: a meal corrected, or a saved one changed, since the button was made is not what it says
  const foods = ops.flatMap((o) => (o.op === 'create' && o.record.kind === 'food' ? [JSON.stringify([o.record.name, o.record.portion, o.record.nutrients])] : [])).sort();
  return [...ids.map((id) => `${id}@${records.find((r) => r.id === id)?.rev ?? 0}`), ...[...lifts].sort(), ...foods].join(' ');
};

const IN_WEEK = new Set(['week', 'day', 'also', 'off', 'move', 'swap_days', 'break', 'back', 'delete']);
/** The days after a change, so the model sees what it does to the rest of the week (legs the day before wrestling). */
function weekLine(before: AnyRecord[], records: AnyRecord[], today: string): string {
  const on = (rs: AnyRecord[], day: string) => dayPlan(rs, day, today).items.map((i) => `${i.routine?.name ?? sportText(i.sport!, 'en')}${i.time ? ` ${i.time}` : ''}`).join(' + ') || 'free';
  const says = Array.from({ length: 8 }, (_, k) => addDays(today, k)).map((day) => {
    const was = on(before, day), now = on(records, day);
    return `${DAYS[weekdayOf(day)].slice(0, 3)} ${day.slice(5)} ${now}${was === now ? '' : ` (was ${was})`}`;
  });
  return `The next days are then: ${says.join(', ')}.`;
}

/** How big the changed workouts are now: the app counts, so the model doesn't ("6 sets less" was 4, tour 24 Dec). */
function sizeLine(before: AnyRecord[], records: AnyRecord[]): string {
  const was = new Map(before.flatMap((r) => (r.kind === 'routine' ? [[r.id, r] as const] : [])));
  const size = (r: Routine) => [r.items.reduce((sum, i) => sum + (i.workingSets ?? 3), 0), minutesOf(r)];
  const says = records.flatMap((r) => {
    if (r.kind !== 'routine' || r.deleted) return [];
    const old = was.get(r.id) ?? (r.basedOn ? was.get(r.basedOn) : undefined), [sets, min] = size(r), [s0, m0] = old ? size(old) : [undefined, undefined];
    return sets === s0 && min === m0 ? [] : [`${r.name} ${s0 === undefined || s0 === sets ? '' : `${s0} → `}${sets} sets, ${m0 === undefined || m0 === min ? '' : `${m0} → `}about ${min} min`];
  });
  return says.length ? ` In all: ${[...new Set(says)].join('; ')}.` : '';
}

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
/** longer than any plan: refused whole, never cut in the middle of a list */
const TOO_LONG = 3000;

/** "set it up", "gem den": told to put a plan in, not only to write one */
const GO = /(?<!\p{L})(?:set (?:it|this|that|them|me) up|save|use (?:it|this|that)|put (?:it|this|them) in|go ahead|do it|start (?:it|this|with it)|switch (?:me )?(?:to|over)|replace my|sæt (?:det|den|dem|mig) (?:op|i gang)|gem|læg (?:det|den|dem) ind|brug (?:det|den)|skift til|erstat min)(?!\p{L})/iu;

const NO_CHANGE = 'there is no change called';
/** The step this one puts right: the same exercise, goal, setting or new routine said again, better. "5 sets" and then "5x5" is one change, not two on a button. */
function betterOf(steps: PlanStep[], s: PlanStep): number {
  if (!['numbers', 'swap', 'goal', 'setting', 'new', 'week', 'start', 'own_food', 'promise', 'food_targets', 'try', 'tried', 'eat'].includes(s.change)) return -1;
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  return steps.findIndex((x) => x.change === s.change && (['week', 'start'].includes(s.change) || (same(x.routine, s.routine) && same(x.exercise, s.exercise) && same(x.when, s.when)))
    && (s.change !== 'numbers' || Object.keys({ ...numbersOf(x.to), ...(weightOf(x.to) ? { kg: 1 } : {}) }).every((k) => k in { ...numbersOf(s.to), ...(weightOf(s.to) ? { kg: 1 } : {}) })));
}

/** "mind mig om at træne klokken halv seks", "can you turn the sound off": an order, so a setting is just set (one tap takes it back) */
const ORDER = /^(?:(?:ok|okay|hey|hi|hej|coach|and|og|also|så|please)[\s,]+)*(?:(?:can|could|will|would) you |(?:kan|vil|gider) du (?:ikke )?(?:lige )?)?(?:please )?(?:remind|mind|minde|set|sæt|sætte|change|ændre?|make|gør|gøre|turn|slå|switch|skifte?|stop|drop|use|brug|bruge|put)(?!\p{L})/iu;
/** What a turn holds while the model works with its hands: the steps of both tools, as one change. */
export interface PlanDesk { run: (input: unknown) => string; steps: () => PlanStep[]; told: () => boolean; /** something they told it to do could not be done, and nothing took its place */ missed: () => boolean; /** what is saved with the reply, in the app's words */ ready: () => string; /** it is one small thing, and the app's own line says it all */ alone: () => boolean; left: () => boolean; /** the page the answer opens with a button (in-app.ts) */ page: () => Page | undefined; /** meals it suggests, each with a button of its own (in-app-food.ts `eat`) */ meals: () => MealIdea[] }
/** A meal to pick: what stands on its button, and the change a tap makes. */
export interface MealIdea { label: string; proposal: { name: 'change_plan'; steps: PlanStep[]; stamp: string } }
export function mealIdea(records: AnyRecord[], s: PlanStep, env: Env): (MealIdea & { says: string }) | { why: string } {
  const t = tryStep(records, s, env);
  if ('why' in t) return t;
  const kcal = t.ops.reduce((n, o) => n + (o.op === 'create' && o.record.kind === 'food' ? (o.record as unknown as FoodLog).nutrients.kcal ?? 0 : 0), 0);
  return { label: `${s.exercise.trim()} · ${fmtNum(Math.round(kcal), env.lang)} kcal`, proposal: { name: 'change_plan', steps: [{ ...s, ...t.made }], stamp: planStamp(records, t.ops) }, says: t.says ?? '' };
}
/** as many as they can take in at a glance */
const MEALS = 4;
const ONLY_PROTEIN = /(?<!\p{L})(?:only|just|kun|bare)\s+protein(?!\p{L})/iu;

/** They said it themselves, flat out: then it is saved at once. Everything else waits behind a button. */
export const saidSo = (steps: PlanStep[], text: string): boolean => steps.every((x) => inApp(x.change)) || tellsPlan('change_plan', text) || (steps.every((x) => x.change === 'also' && !!sportNamed(x.to || x.routine)) && saysSport(text));

export function planDesk(records: AnyRecord[], env: Env, said = '', yes = false): PlanDesk {
  // a whole new plan takes the place of the week they have: they read it first, unless they said to set it up or just said yes to it
  const go = yes || GO.test(said), whole = (xs: PlanStep[]) => !go && xs.some((x) => x.change === 'new') && xs.some((x) => x.change === 'week');
  let steps: PlanStep[] = [], told = true, calls = 0, page: Page | undefined, meals: MealIdea[] = [], missed = false, warns = false;
  const run = (input: unknown): string => {
    const says = prepare(input), o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    if (says.startsWith('READY')) missed = false;
    else if (says.startsWith('NOT POSSIBLE') && /^(?:y|j)/iu.test(text(o.told)) && !['how', 'open', 'ideas', 'calendar'].includes(text(o.change).toLowerCase())) missed = true;
    return says;
  };
  const prepare = (input: unknown): string => {
    calls++;
    const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
    const change = text(o.change).toLowerCase().replace(/[\s-]+/gu, '_'), thing = text(o.thing) || text(o.exercise) || text(o.routine), mine = inApp(change);
    let s: PlanStep = mine ? { change, routine: '', exercise: thing, to: text(o.to), when: text(o.when) } : { change, routine: text(o.routine), exercise: text(o.exercise) || text(o.thing), to: text(o.to), when: text(o.when), ...(text(o.why) ? { why: text(o.why) } : {}) };
    if (Object.values(s).some((x) => x.length > TOO_LONG)) return 'NOT POSSIBLE: that is too long. Make it in smaller changes.';
    if (change === 'calendar') { const x = calendarSays(records, `${thing} ${text(o.to)} ${text(o.when)}`, env, 'en', true); return 'why' in x ? `NOT POSSIBLE: ${x.why}.` : x.text; }
    if (change === 'how') return guideFor(`${thing} ${s.to}`);
    if (change === 'open') {
      page = pageNamed(thing || s.to);
      if (page === 'home' && !/home|hjem|forside|start/iu.test(said)) { page = undefined; return 'NOT POSSIBLE: nobody needs a button to the home screen. Answer without one.'; }
      if (page === 'workout' && !openDrafts(records).length) { page = undefined; return 'NOT POSSIBLE: no workout is open. do_in_app start begins one.'; }
      return page ? `READY: a button to ${page} stands under your reply. Say in a sentence what is there.` : `NOT POSSIBLE: no page is called "${thing || s.to}".`;
    }
    if (change === 'quiet' && ONLY_PROTEIN.test(said)) return 'NOT POSSIBLE: they do want to count protein. Nothing needs setting for that.';
    const doubt = mine && whichDay(s, env);
    if (doubt) return `NOT POSSIBLE yet: ${doubt}.`;
    s = mine ? frozen(s, env.today) : { ...s, when: dated(s.when || (FROM_NOW.has(s.change) ? 'today' : ''), env.today), ...(['move', 'swap_days', 'break'].includes(s.change) && !EVERY.test(s.when) ? { to: dated(s.to, env.today) } : {}) };
    if (s.change === 'clear') { steps = []; meals = []; told = true; page = undefined; return 'Nothing is prepared now.'; }
    if (s.change === 'eat' && !/^(?:y|j)/iu.test(text(o.told))) {
      const named = (x: MealIdea) => x.proposal.steps[0].exercise.trim().toLowerCase() === s.exercise.trim().toLowerCase(), old = meals.findIndex(named);
      if (/^(?:drop|none|remove)$/iu.test(s.to.trim())) { meals = meals.filter((x) => !named(x)); return `Gone. Buttons now: ${meals.map((x) => x.label).join('; ') || 'none'}.`; }
      const idea = mealIdea(records, s, env);
      if ('why' in idea) return `NOT POSSIBLE: ${idea.why}.`;
      if (old < 0 && meals.length >= MEALS) return `NOT POSSIBLE: ${MEALS} buttons is plenty. The same name again changes one of them: ${meals.map((x) => x.label).join('; ')}.`;
      const { says, ...kept } = idea;
      meals = old < 0 ? [...meals, kept] : meals.map((x, i) => (i === old ? kept : x));
      return `READY: "${idea.label}" stands as a button under your reply.${says} The buttons hold the names and calories: say in a sentence or two why these, don't list them again and don't mention the buttons.`;
    }
    const at = betterOf(steps, s), before = planSteps(records, at < 0 ? steps : steps.slice(0, at), env), now = 'ops' in before ? after(records, before, env.today) : records;
    if (s.change === 'ideas') return ideas(now, s, env);
    if (steps.some((x) => JSON.stringify(DAY_CHANGES.has(x.change) ? { ...x, routine: '' } : x) === JSON.stringify(s))) return `${NOTHING_NEW}: you prepared exactly that already, and it counts. Write your answer now.`;
    const put = (x: PlanStep) => (at < 0 ? [...steps, x] : steps.map((y, i) => (i === at ? x : y))), next = planSteps(records, put(s), env);
    if ('why' in next) return next.why.startsWith(NO_CHANGE) ? `${NOTHING_NEW}: ${next.why}. Food, sets, sport, water, weight and sleep are logged with an action of your reply, not here. Write your answer now.` : `NOT POSSIBLE: ${next.why}.${steps.length ? ' What you prepared before stays.' : ' Nothing is prepared.'}`;
    const one = tryStep(now, s, env);
    steps = put({ ...s, ...('made' in one ? one.made : {}) });
    if (needsYes(steps.at(at < 0 ? -1 : at)!)) told = false;
    if (!/^(?:y|j)/iu.test(text(o.told)) && !(s.change === 'setting' && ORDER.test(said))) told = false;
    const look = next.ops.flatMap((x) => (s.why && x.op === 'create' && x.record.kind === 'coachItem' && x.record.trial ? [x.record.trial.look] : [])).at(-1);
    const saves = told && (!said || saidSo(steps, said));
    warns ||= 'says' in one && (DAY_CHANGES.has(s.change) ? !!one.says?.trim() : /\balready\b|\?/u.test(one.says ?? ''));
    return `READY: ${'label' in one ? one.label : next.label}.${'says' in one ? one.says ?? '' : ''}${mine ? '' : sizeLine(now, 'ops' in one ? after(now, one, env.today) : now)}${IN_WEEK.has(s.change) ? ` ${weekLine(records, after(records, next, env.today), env.today)}` : ''}${look ? ` The app looks in ${diffDays(look, env.today) / 7} weeks if it worked: say in a few words that you will.` : ''}${saves && !go && s.change === 'new' && !whole(steps) ? ' Alone it is saved with your reply. With a week it is a plan they read first, and becomes a button.' : saves && !whole(steps) ? ` It is saved with your reply, and the app shows that line${s.change === 'wake' ? '' : ' with an Undo'}, so don't say it is done. ${mine ? 'Answer in a sentence, with a figure from above when it helps.' : 'Say what it means for their training, in a sentence or two.'}` : ' It becomes a button under your reply: say why in a sentence and ask if they want it. Nothing has changed yet.'}`;
  };
  const ready = () => { const made = told && steps.length && !whole(steps) && (!said || saidSo(steps, said)) ? planSteps(records, steps, env) : undefined; return made && 'label' in made ? made.label : ''; };
  return { run, missed: () => missed, ready, alone: () => steps.length === 1 && SAYS_ITSELF.has(steps[0].change) && told && !missed && !warns && !page && !meals.length, steps: () => steps, told: () => told && !whole(steps), left: () => calls < PLAN_LIMITS.calls, page: () => page, meals: () => meals };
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
