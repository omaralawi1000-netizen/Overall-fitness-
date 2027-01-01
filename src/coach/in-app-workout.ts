/**
 * The Coach's hands for workouts beyond logging sets (in-app.ts has the tool): finish, pause or throw away the open one,
 * its rest, fix a set or a workout of any day, write one down as last time, "I didn't train", and a note on an exercise.
 * The plan itself is change-plan.ts.
 */
import type { AnyRecord, Session, SetDone, Slot, WorkSet } from '../engine/model';
import { type LogCtx, type Logged, type Why } from '../engine/log';
import { addSetTo, correctExercise, deleteWorkout, draftWorkout, finishWorkout, fixSet, fixWorkout, logWorkout, markNotDone, removeExerciseFrom, removeSet, type SetInput } from '../engine/logWorkout';
import { adjustRest, changeSet, discardWorkout, dropSet, noteExercise, pauseWorkout, renameWorkout, resumeWorkout, skipRest, undoneSet } from '../engine/liveWorkout';
import type { Op } from '../engine/plan';
import { editRoutine, minutesOf } from '../engine/routines';
import { fmtNum } from '../engine/units';
import { exerciseInfo, exerciseName, routineList, startEmpty, startRoutine } from '../engine/training';
import { after, didNotTrain } from '../engine/week';
import { elapsedMs, forgotten, openDrafts, restLeftMs, sessionDay, setsOf, shownNumber, trainedSec } from '../engine/workout';
import { settingsIn } from '../engine/log';
import { currentSlot } from './own-log';
import { dayIs } from './in-app-food';
import { dayItems, daysIn, type Env, findExercise, findRoutine, listed, musclesIn, type PlanStep, timeIn, titleOf, type Tried } from './plan-words';

export const WORKOUT_CHANGES = new Set(['start', 'finish', 'discard', 'pause', 'resume', 'rest', 'fix_set', 'fix_workout', 'wrong_exercise', 'same_workout', 'not_trained', 'exercise_note']);

const WHY: Partial<Record<Why, string>> = { missing: 'it is not there any more', same: 'it is like that already', badNumber: 'that number can not be right', future: 'that would end later than now', open: 'that workout is still running', measure: 'it is counted another way, so its numbers would be wrong: remove it and log the right one', empty: 'nothing is ticked in it', badTime: 'that is not a time', unknownExercise: 'the app does not know that exercise' };
const says = (r: Logged, label: string, more?: string): Tried => (r.ok ? { ops: r.action.ops!, label, ...(more ? { says: more } : {}) } : { why: WHY[r.why] ?? 'it could not be done' });
const num = (s: string) => Number(s.replace(',', '.'));

/** "80x8", "80 kg", "8 reps", "45 s", "2 min": what a set was */
export function setIn(s: string): SetInput {
  const both = /(\d+(?:[.,]\d+)?)\s*(kg|kilo\w*|lbs?|pounds?)?\s*(?:[x×*]|for|a|á)\s*(\d+)/iu.exec(s), lb = (u?: string) => (u && /^(?:lb|pound)/iu.test(u) ? 'lb' as const : 'kg' as const);
  if (both) return { kg: num(both[1]), unit: lb(both[2]), reps: Number(both[3]) };
  const kg = /(\d+(?:[.,]\d+)?)\s*(kg|kilo\w*|lbs?|pounds?)(?!\p{L})/iu.exec(s), reps = /(\d+)\s*(?:reps?|times|gange|gentagelser)(?!\p{L})/iu.exec(s), time = /(\d+(?:[.,]\d+)?)\s*(min\w*|s|se[ck]\w*)(?!\p{L})/iu.exec(s), far = /(\d+(?:[.,]\d+)?)\s*(km|m)(?!\p{L})/iu.exec(s);
  return { ...(kg ? { kg: num(kg[1]), unit: lb(kg[2]) } : {}), ...(reps ? { reps: Number(reps[1]) } : {}), ...(time ? { durationSec: Math.round(num(time[1]) * (/^min/iu.test(time[2]) ? 60 : 1)) } : {}), ...(far ? { distanceM: Math.round(num(far[1]) * (far[2] === 'km' ? 1000 : 1)) } : {}) };
}
const numbers = (d: Partial<SetDone> | undefined, lang: 'en' | 'da') => (!d ? '–' : d.durationSec ? `${d.durationSec} s` : d.distanceM ? `${d.distanceM} m` : `${d.kg ? `${fmtNum(d.kg, lang, 2)} kg × ` : ''}${d.reps ?? '–'}${d.kg ? '' : ' reps'}`);
/** how long it took: "55", "55 minutes", "1:10", "1 hour 10", "1.5 hours", "1 t 10" */
const minutesIn = (s: string): number | undefined => {
  const clock = /(\d+):([0-5]\d)/u.exec(s), hours = /(\d+(?:[.,]\d+)?)\s*(?:h(?:ours?|rs?)?|t(?:imer?)?)(?!\p{L})(?:\s*(?:and|og)?\s*(\d{1,2}))?/iu.exec(s);
  return clock ? Number(clock[1]) * 60 + Number(clock[2]) : hours ? Math.round(num(hours[1]) * 60) + Number(hours[2] ?? 0) : /\d/u.test(s) ? Number(/\d+/u.exec(s)![0]) : undefined;
};
/** "2 min", "1:30", "1 min 30 s", "90", "5 seconds"; a bare number under ten is minutes */
const secondsIn = (s: string): number | undefined => {
  const clock = /(\d+):([0-5]\d)/u.exec(s), of = (re: RegExp) => num(re.exec(s)?.[1] ?? '0');
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const more = String.raw`(\d+(?:[.,]\d+)?)\s*(?:(?:more|extra|ekstra|mere)\s+)?`, told = of(new RegExp(`${more}m(?:in\\p{L}*)?(?!\\p{L})`, 'iu')) * 60 + of(new RegExp(`${more}s(?:e[ck]\\p{L}*)?(?!\\p{L})`, 'iu'));
  const bare = /\d+(?:[.,]\d+)?/u.exec(s), n = bare ? num(bare[0]) : undefined;
  return Math.round(told) || (n === undefined ? undefined : Math.round(n * (n < 10 ? 60 : 1)));
};

export function workoutStep(records: AnyRecord[], s: PlanStep, env: Env): Tried {
  const da = env.lang === 'da', t = (en: string, d: string) => (da ? d : en), thing = s.exercise.trim(), to = s.to.trim();
  const c: LogCtx = { records, now: env.now, tz: env.tz, lang: env.lang }, dayStart = settingsIn(records)?.dayStartHour ?? 0;
  const name = (id: string) => exerciseName(exerciseInfo(id, records), env.lang);
  const open = openDrafts(records)[0], day = daysIn(s.when, env.today, true)?.[0];
  const over = records.filter((r): r is Session => r.kind === 'session' && !r.deleted && (r.state === 'finished' || r.state === 'abandoned')).sort((a, b) => b.at - a.at);
  const which = (x: Session) => `${x.name} (${dayIs(sessionDay(x, dayStart), env)})`;
  const recent = () => over.slice(0, 5).map((x) => `${x.name} ${sessionDay(x, dayStart)}`).join(', ') || 'none yet';
  const none = { why: 'no workout is open' };
  const counted = (x: Session) => { const sets = setsOf(records, x.id).flatMap((g) => g.sets.filter((k) => k.type === 'working' && !k.skipped)); return { done: sets.filter((k) => k.done).length, all: sets.length }; };

  switch (s.change) {
    // "just give me something": a workout that stands in no plan, aimed at today's numbers like any other
    case 'start': {
      if (open) return { why: `${open.name} is open: put exercises in it with change_plan add, or finish or discard it first` };
      if (day && day !== env.today) return { why: 'it begins right now: for another day make a routine with change_plan new and give it the day' };
      // the exercises sometimes come as the thing itself: "leg press 3x10, lat pulldown 3x10" is a list, no name
      const own = to ? undefined : findRoutine(records, thing), what = to || (own || !(/,|\d\s*[x×]/iu.test(thing) || musclesIn(thing, records)) ? '' : thing), read = what ? dayItems(records, what, env.lang) : undefined;
      if (read && 'why' in read) return read;
      // "I'm at the gym, what do I do?" with a routine of their own is that one, never an empty workout (friend's first week, 24 Dec)
      const blank = /^(?:an? |en |et )?(?:empty|blank|tomt?)(?!\p{L})/iu.test(thing);
      if (!own && !read && !blank && routineList(records).length) return { why: `say what: a routine of theirs as thing (${routineList(records).map((r) => r.name).join(', ')}), its exercises as to, or "empty" as thing for a blank one` };
      const called = own?.name ?? ((!blank && thing !== what && thing) || read?.name || t('Workout', 'Træning')), items = own?.items ?? read?.items, restDefaultSec = settingsIn(records)?.restDefaultSec;
      if (!items?.length) return { ops: startEmpty({ now: env.now, day: env.today, name: called }).ops, label: t('Started an empty workout', 'Startede en tom træning'), says: ' It has no exercises: they add them, or you do with their sets.' };
      const { ops } = startRoutine({ routine: own ?? { name: called, items }, records, now: env.now, day: env.today, restDefaultSec });
      const aims = items.flatMap((i, n) => { const slot = ops.flatMap((x) => (x.op === 'create' && x.record.kind === 'slot' && x.record.order === n ? [x.record.id] : []))[0], first = ops.flatMap((x) => (x.op === 'create' && x.record.kind === 'set' && x.record.slotId === slot && x.record.type === 'working' ? [x.record as unknown as WorkSet] : []))[0]?.planned; return first?.kg ? [`${titleOf(i.exerciseId, records)} ${first.kg} kg`] : []; });
      return { ops, label: `${t('Started', 'Startede')} ${called}: ${listed(records, items)}`, says: ` About ${minutesOf({ items })} min.${aims.length ? ` Today's weights, from their log: ${aims.join(', ')}.` : ' No weights from before: tell them to pick one they could do a few more reps with.'}${own ? '' : ' It is only for today and changes nothing in the plan.'}` };
    }
    case 'finish': {
      if (!open) return { why: `no workout is open. The last ones: ${recent()}` };
      const minutes = minutesIn(to), late = forgotten(records, open, env.now), n = counted(open);
      const r = finishWorkout(c, open.id, { ...(minutes ? { minutes } : {}), ...(/\bnow\b/iu.test(to) ? { end: 'now' as const } : {}) });
      if (!r.ok && r.why === 'empty') return { why: 'it was left open with nothing ticked: use discard, or say how many minutes it was' };
      const then = r.ok ? (after(records, { ops: r.action.ops! }, env.today).find((x) => x.id === open.id) as Session) : open;
      const min = Math.round((trainedSec(then) ?? 0) / 60);
      return says(r, `${t('Finished', 'Afsluttede')} ${open.name}${min ? ` (${min} min)` : ''}`, ` ${n.done} of ${n.all} sets were done${min ? ` in ${min} minutes` : ''}.${late && !minutes ? ' It was left open, so it ends at the last ticked set.' : ''}${n.done ? '' : ' Nothing is ticked: did they mean to throw it away?'}`);
    }
    case 'discard': return open ? says(discardWorkout(c, open.id), `${t('Threw away', 'Smed væk')}: ${open.name}`, counted(open).done ? ` ${counted(open).done} sets that were done go with it.` : undefined) : none;
    case 'pause': return open ? says(pauseWorkout(c, open.id), t('Paused the workout', 'Satte træningen på pause')) : none;
    case 'resume': return open ? says(resumeWorkout(c, open.id), t('The workout goes on', 'Træningen fortsætter')) : none;
    case 'rest': {
      if (!open) return none;
      const left = Math.ceil((restLeftMs(open.rest, env.now) ?? 0) / 1000), runs = !!open.rest;
      if (/^(?:skip|stop|end|over|off|done|no|spring|slut|færdig)/iu.test(to)) return runs ? says(skipRest(c, open.id), t('Skipped the rest', 'Sprang pausen over')) : { why: 'no rest is running' };
      const by = /^\s*([+\-−])\s*(.+)$/u.exec(to), sec = secondsIn(by?.[2] ?? to) ?? (settingsIn(records)?.restDefaultSec ?? 120);
      if (sec < 5 || sec > 1800) return { why: 'a rest is 5 seconds to 30 minutes' };
      const clock = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
      if (by && runs) { const d = by[1] === '+' ? sec : -sec; return says(adjustRest(c, open.id, d), `${t('Rest', 'Pause')} ${d > 0 ? '+' : '−'}${sec} s`, ` ${clock(Math.max(0, left + d))} is left.`); }
      if (by) return { why: 'no rest is running: say how long one should be' };
      return { ops: [{ op: 'update', id: open.id, ifRev: open.rev, set: { rest: { startedAt: env.now, endsAt: env.now + sec * 1000, totalSec: sec } } }], label: `${t('Rest', 'Pause')} ${clock(sec)}`, says: ' It runs now. For the rest after every set of an exercise use change_plan numbers.' };
    }
    case 'fix_set': return fixOne();
    case 'fix_workout': {
      if (open && (!day || day === sessionDay(open, dayStart)) && (!thing || named(open, thing))) {
        const called = /^(?:name|call(?:ed)?|rename)\s*:?\s*(.+)$/iu.exec(to)?.[1], note = noteIn(to);
        if (called) return says(renameWorkout(c, open.id, called), `${open.name} → ${called}`);
        if (note !== undefined) return { ops: [{ op: 'update', id: open.id, ifRev: open.rev, set: { note: note || null } }], label: note ? `${t('Note on', 'Note til')} ${open.name}: ${note}` : `${t('Took the note off', 'Fjernede noten fra')} ${open.name}` };
        return { why: 'that workout is still open: only its name and note can be fixed. Finish it first, or use discard. For an earlier one give its date in when' };
      }
      const x = session();
      if ('why' in x) return x;
      if (/^(?:delete|remove|slet|fjern)/iu.test(to)) return says(deleteWorkout(c, x.id), `${t('Deleted', 'Slettede')} ${which(x)}`, ` ${counted(x).done} sets go with it.`);
      const called = /^(?:name|call(?:ed)?|rename)\s*:?\s*(.+)$/iu.exec(to)?.[1], note = noteIn(to);
      if (called) return says(fixWorkout(c, x.id, { name: called }), `${which(x)} → ${called}`);
      if (note !== undefined) return says(fixWorkout(c, x.id, { note: note || null }), note ? `${t('Note on', 'Note til')} ${which(x)}: ${note}` : `${t('Took the note off', 'Fjernede noten fra')} ${which(x)}`);
      const minutes = /\d\s*(?:m(?:in\w*)?|h(?:ours?|rs?)?|t(?:imer?)?)(?!\p{L})/iu.test(to) ? minutesIn(to.replace(/\d+:\d\d|\d{4}-\d\d-\d\d/gu, ' ')) : undefined;
      const start = timeIn(to)?.split(':').map(Number), on = daysIn(to, env.today, true)?.[0], back = /finished|counts|færdig|tæller/iu.test(to) && x.state === 'abandoned';
      if (minutes === undefined && !start && !on && !back) return { why: 'to needs what is wrong: "name Push B", "note ...", "55 minutes", "start 17:30", a date, "finished" or "delete"' };
      const r = fixWorkout(c, x.id, { ...(minutes !== undefined ? { minutes } : {}), ...(on || start ? { when: { ...(on ? { day: on } : {}), ...(start ? { start: { h: start[0], min: start[1] } } : {}) } } : {}), ...(back ? { finished: true as const } : {}) });
      return says(r, `${t('Fixed', 'Rettede')} ${which(x)}: ${[...(minutes !== undefined ? [`${minutes} min`] : []), ...(start ? [`${t('started', 'startede')} ${timeIn(to)}`] : []), ...(on ? [dayIs(on, env)] : []), ...(back ? [t('counts as done', 'tæller som færdig')] : [])].join(', ')}`);
    }
    case 'wrong_exercise': {
      const at = slotOf(thing);
      if ('why' in at) return at;
      if (/^(?:remove|delete|nothing|not done|fjern|slet|intet)/iu.test(to)) return at.live ? { why: 'that workout is open: use change_plan remove, or fix_set for a set' } : says(removeExerciseFrom(c, at.slot.id), `${t('Took', 'Tog')} ${name(at.slot.exerciseId)} ${t('out of', 'ud af')} ${which(at.session)}`);
      const right = findExercise(records, to);
      if (!('id' in right)) return { why: `"${to}" is not an exercise in the app. Closest: ${right.close.join(', ') || 'nothing'}` };
      const label = `${name(at.slot.exerciseId)} → ${name(right.id)}, ${which(at.session)}`;
      // the open one is judged as if it were over: its sets keep their numbers all the same
      const as = at.live ? { ...c, records: records.map((r) => (r.id === at.session.id ? { ...r, state: 'finished' as const } : r) as AnyRecord) } : c;
      return says(correctExercise(as, at.slot.id, right.id), label);
    }
    case 'same_workout': {
      const on = day ?? env.today, r = findRoutine(records, thing) ?? (thing ? undefined : routineList(records).length === 1 ? routineList(records)[0] : undefined);
      if (!r) return { why: `thing needs one of their routines: ${routineList(records).map((x) => x.name).join(', ') || 'there is none yet'}` };
      if (on > env.today) return { why: 'that day has not come yet' };
      if (open && on === env.today) return { why: `${open.name} is open: tick its sets there, or finish or discard it first` };
      const there = over.find((x) => sessionDay(x, dayStart) === on && x.routineId === r.id);
      if (there) return { why: `${r.name} is logged on that day already` };
      const draft = draftWorkout(records, { routineId: r.id, day: on }), known = draft.exercises.filter((x) => x.last?.sets.length);
      if (!known.length) return { why: `there is no earlier ${r.name} to copy: ask what they did, and use log_sets` };
      const minutes = minutesIn(to);
      const made = logWorkout(c, { routineId: r.id, ...(on === env.today ? {} : { when: { day: on } }), ...(minutes ? { minutes } : {}), exercises: known.map((x) => ({ exerciseId: x.exerciseId, sets: x.last!.sets })) });
      const line = known.map((x) => { const top = x.last!.sets.filter((k) => k.type !== 'warmup').at(-1); return `${name(x.exerciseId)} ${x.last!.sets.filter((k) => k.type !== 'warmup').length} × ${numbers(top as Partial<SetDone>, env.lang)}`; }).join(', ');
      return says(made, `${t('Logged', 'Loggede')} ${r.name}${on === env.today ? '' : ` (${dayIs(on, env)})`} ${t('as last time', 'som sidst')}: ${line}`, known.length < draft.exercises.length ? ` Left out, never done before: ${draft.exercises.filter((x) => !x.last?.sets.length).map((x) => titleOf(x.exerciseId, records)).join(', ')}.` : undefined);
    }
    case 'not_trained': {
      const on = day ?? env.today, e = didNotTrain(records, { today: env.today, day: on });
      return e.ok ? { ops: e.ops, label: `${t('No training', 'Ingen træning')} ${dayIs(on, env)}`, says: ' The app stops asking about that day.' } : { why: 'nothing was planned and open on that day' };
    }
    default: {
      if (day) {
        // how it went that day: it stands in that workout and is shown the next time, and goes no further
        const at = slotOf(thing), note = to.replace(/^note\s*:\s*/iu, '').trim().slice(0, 200);
        return 'why' in at ? at : says(noteExercise(c, at.slot.id, note), note ? `${name(at.slot.exerciseId)}, ${which(at.session)}: ${note}` : `${t('Took the note off', 'Fjernede noten fra')} ${name(at.slot.exerciseId)}`, note ? ' It is shown the next time they do that exercise.' : undefined);
      }
      // a note on an exercise stands on it in every workout from now on, and in the one that is open
      const items = routineList(records), here = open ? setsOf(records, open.id).map((g) => g.slot) : [];
      const x = findExercise(records, thing, [...new Set([...items.flatMap((r) => r.items.map((i) => i.exerciseId)), ...here.map((k) => k.exerciseId)])]);
      if (!('id' in x)) return { why: `"${thing}" is in none of their routines, so a note has no place to stand: use remember. There is: ${x.close.join(', ')}` };
      const note = to.replace(/^note\s*:\s*/iu, '').trim().slice(0, 200); let now = records; const ops: Op[] = [];
      for (const r of items) for (const i of r.items) if (i.exerciseId === x.id && (i.note ?? '') !== note) { const e = editRoutine(now, { today: env.today, id: r.id, edits: [{ do: 'note', itemId: i.id, note }] }); if (e.ok) { ops.push(...e.ops); now = after(now, e, env.today); } }
      for (const k of here) if (k.exerciseId === x.id && (k.note ?? '') !== note) ops.push({ op: 'update', id: k.id, set: { note: note || null } });
      return ops.length ? { ops, label: note ? `${name(x.id)}: ${note}` : `${t('Took the note off', 'Fjernede noten fra')} ${name(x.id)}`, says: ' It stands on that exercise in every workout.' } : { why: 'it says that already' };
    }
  }

  function noteIn(x: string) { const m = /^note\s*:?\s*(.*)$/isu.exec(x); return m ? m[1].replace(/^(?:remove|none|off|fjern)$/iu, '').trim() : undefined; }
  function named(x: Session, said: string) { const w = said.toLowerCase(); return x.name.toLowerCase().includes(w) || w.includes(x.name.toLowerCase()); }
  /** the workout that is over which the day and the name mean; without either the newest */
  function session(): Session | { why: string } {
    const fits = over.filter((x) => (!day || sessionDay(x, dayStart) === day) && (!thing || named(x, thing))), called = fits.filter((x) => x.name.toLowerCase() === thing.toLowerCase());
    const on = called.length ? called : fits; // "Push B" is not the newer "Push"
    if (!on.length) return { why: `no such workout${day ? ` on ${day}` : ''}. The last ones: ${recent()}` };
    return day && on.length > 1 && !thing ? { why: `that day has ${on.map((x) => x.name).join(' and ')}: say which` } : on[0];
  }
  /** an exercise in the open workout, or in the newest one that has it (on that day) */
  function slotOf(said: string): { session: Session; slot: Slot; sets: WorkSet[]; live: boolean } | { why: string } {
    const all = [...(open && (!day || sessionDay(open, dayStart) === day) ? [open] : []), ...over.filter((x) => !day || sessionDay(x, dayStart) === day)].slice(0, 60);
    if (!said && open && all[0] === open) { const at = currentSlot(records, open.id); if (at) return { session: open, slot: at.slot, sets: at.sets, live: true }; }
    let close: string[] = [];
    for (const x of all) {
      const groups = setsOf(records, x.id), got = findExercise(records, said, groups.map((g) => g.slot.exerciseId));
      if ('id' in got) {
        // the same exercise twice in one workout: the block he did last
        const at = (k: (typeof groups)[number]) => Math.max(0, ...k.sets.map((z) => z.done?.at ?? 0)), g = groups.filter((k) => k.slot.exerciseId === got.id).reduce((a, k) => (at(k) > at(a) ? k : a));
        return { session: x, slot: g.slot, sets: g.sets, live: x === open }; }
      if ('both' in got) return { why: `"${said}" can be ${got.close.join(' or ')}` };
      if (!close.length) close = got.close;
    }
    return { why: all.length ? `"${said}" is in no workout${day ? ` on ${day}` : ''}. ${close.length ? `The nearest has: ${close.join(', ')}` : ''}` : `no workout ${day ? `on ${day}` : 'is logged'}. The last ones: ${recent()}` };
  }
  function fixOne(): Tried {
    const said = /(?<!\p{L})(?:warm-?\s?up)(?!\p{L})/iu.test(thing) ? 'warmup' : 'working', which1 = /(?:set|sæt|nr\.?|no\.?|#)\s*(\d+)|(\d+)\.?\s*(?:st|nd|rd|th)?\s*(?:set|sæt)/iu.exec(thing), last = /(?<!\p{L})(?:last|sidste)(?!\p{L})/iu.test(thing), every = /(?<!\p{L})(?:all|every|both|alle|hele)(?!\p{L})/iu.test(thing);
    const bare = thing.replace(which1?.[0] ?? '', ' ').replace(/(?<!\p{L})(?:last|sidste|all|every|both|alle|sets?|sæt|warm-?\s?ups?|the|my|første|first)(?!\p{L})/giu, ' ').replace(/\s+/gu, ' ').trim();
    const at = slotOf(bare);
    if ('why' in at) return at;
    const kin = at.sets.filter((x) => (x.type === 'warmup') === (said === 'warmup') && !x.skipped), list = kin.map((x) => `set ${shownNumber(records, x)}: ${x.done ? numbers(x.done, 'en') : 'not done'}`).join(', '), where = at.live ? '' : `, ${which(at.session)}`, lift = name(at.slot.exerciseId);
    const add = /^(?:add|one more|\+|tilføj|et mere)\s*/iu.exec(to), v = setIn(add ? to.slice(add[0].length) : to), empty = !Object.keys(v).length;
    if (add) {
      if (empty) return { why: 'to needs what the set was, like "add 80x8"' };
      if (at.live) return { why: 'that workout is open: use log_sets for a set they did, or change_plan numbers for one more to do' };
      return says(addSetTo(c, at.slot.id, { ...v, type: said }), `${lift}, ${t('one more set', 'et sæt mere')}: ${numbers(v as Partial<SetDone>, env.lang)}${where}`);
    }
    const done = kin.filter((x) => x.done), wanted = which1 ? kin.filter((x) => shownNumber(records, x) === Number(which1[1] ?? which1[2])) : every ? done : last ? done.slice(-1) : /(?<!\p{L})(?:first|første)(?!\p{L})/iu.test(thing) ? kin.slice(0, 1) : done.length === 1 ? done : [];
    if (!wanted.length) return { why: `say which set of ${titleOf(at.slot.exerciseId, records)} on ${sessionDay(at.session, dayStart)}. It has ${list || 'no sets'}` };
    const off = /^(?:not done|undo|untick|ikke|fortryd)/iu.test(to), gone = /^(?:remove|delete|slet|fjern)/iu.test(to);
    if (!off && !gone && empty) return { why: 'to needs what it was: "80x8", "80 kg", "8 reps", "not done" or "delete"' };
    let now = records; const ops: Op[] = [], lines: string[] = [];
    for (const x of wanted) {
      const cx = { ...c, records: now }, r: Logged = at.live ? (gone ? dropSet(cx, x.id) : off ? undoneSet(cx, x.id) : changeSet(cx, x.id, typedOf(v))) : gone ? removeSet(cx, x.id) : off ? markNotDone(cx, x.id) : fixSet(cx, x.id, v);
      if (!r.ok) { if (r.why === 'same' && wanted.length > 1) continue; return { why: `${WHY[r.why] ?? 'it could not be done'}. ${titleOf(at.slot.exerciseId, records)} has ${list}` }; }
      const then = after(now, { ops: r.action.ops! }, env.today), is = then.find((k) => k.id === x.id) as WorkSet;
      lines.push(`${t('set', 'sæt')} ${shownNumber(records, x)} ${gone ? t('deleted', 'slettet') : off ? t('not done', 'ikke lavet') : `${numbers(x.done ?? x.planned, env.lang)} → ${numbers(is.done ?? is.planned, env.lang)}`}`);
      ops.push(...r.action.ops!); now = then;
    }
    return ops.length ? { ops, label: `${lift}, ${lines.join('; ')}${where}` } : { why: 'they say that already' };
  }
  function typedOf(v: SetInput) { const { unit, type: _t, ...rest } = v; return { ...rest, ...(rest.kg != null && unit === 'lb' ? { kg: Math.round(rest.kg * 0.45359237 * 100) / 100 } : {}) } as Parameters<typeof changeSet>[2]; }
}

/** The open workout and what is saved, for the prompt: names the tool can be called with. */
export const restLine = (open: Session, now: number) => { const left = restLeftMs(open.rest, now); return `${open.state === 'paused' ? 'paused' : 'running'}, ${Math.round(elapsedMs(open, now) / 60_000)} min${left !== null ? `, rest ${left > 0 ? `${Math.ceil(left / 1000)} s left` : 'is over'}` : ''}`; };
