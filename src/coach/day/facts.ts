/**
 * What the Coach gets when it thinks about Home by itself (docs/adaptive.md): everything true right now, each figure under a
 * name. It writes "{slept} asleep" and the app puts the figure in, so a wrong one can't be written. The meanings are English,
 * for the model only; the figures are written as this person reads them.
 */
import { memoryPeriod } from '../../engine/derived';
import type { MemoryCard, Routine } from '../../engine/model';
import { wholeDay, type DayEvent } from '../../engine/phone';
import { exerciseName } from '../../engine/training';
import { addDays, dayKeyAt, diffDays } from '../../engine/time';
import type { PlannedItem } from '../../engine/week';
import { aimOf, liftLabel, type Moment } from '../../home/moments';
import { clockAt, itemName, kilos, LATE, lengthOf, mean, nextSession, num, planOn, scales, sessionsOf, span, waitsToday, weekCount, type Day, type Session } from '../../home/today';
import { stepsNow } from '../../health/steps';
import { goals, goalWeight } from '../../progress/goals';
import { standout } from '../../progress/lifts';
import { dated } from '../look-back';

/** The figure as the big number on Home. */
export type Big = Pick<Moment, 'n' | 'u' | 'l' | 'opens'>;
export interface Fact { name: string; value: string; means: string; /** it moves all day: worked out again each time it shows */ live?: true; big?: Big }
export interface Facts {
  list: Fact[]; also: string[];
  /** when today's planned training starts, in hours: no page begins after it */
  training?: number;
  /** what they told the Coach that still holds */
  told: { day: string; text: string }[];
}

/** Has the watch (or they) written down a night in the last two weeks? */
export const hasNights = (d: Day) => d.nights.some((n) => n.day > addDays(d.key, -14));
/** Kept in their notes and true now, newest first. What the Coach worked out itself isn't something they said. */
const notes = (d: Day) => d.records.filter((r): r is MemoryCard => r.kind === 'memory' && r.origin !== 'learned' && memoryPeriod(r, d.key) !== 'ended').sort((a, b) => b.lastSeen - a.lastSeen);

const top = (d: Day, x: { kg: number; reps?: number }) => `${kilos(d, x.kg)} ${d.unit}${x.reps ? ` x ${x.reps}` : ''}`;
/** Their heaviest set of a workout's first lift with a weight. */
function firstLift(d: Day, w: NonNullable<Session['workout']>) {
  const l = w.lifts.find((x) => d.t.info(x.exerciseId).logType === 'weightReps' && x.sets.some((q) => q.kg));
  if (!l) return undefined;
  const best = [...l.sets].filter((q) => q.kg).sort((a, b) => b.kg! - a.kg! || (b.reps ?? 0) - (a.reps ?? 0))[0];
  return { id: l.exerciseId, name: exerciseName(d.t.info(l.exerciseId), d.lang), kg: best.kg!, reps: best.reps };
}
/** A planned one that should have been over for three quarters of an hour (without a time: when the evening is), and nothing says it happened. */
const longPast = (d: Day) => sessionsOf(d).filter((s) => !s.done && s.item && (s.timed ? d.real >= s.end + 0.75 : d.real >= LATE));

export function factsOf(d: Day, events?: DayEvent[]): Facts {
  const list: Fact[] = [], also: string[] = [], { L } = d, today = d.key, yesterday = addDays(today, -1);
  const add = (name: string, value: string, means: string, more: Partial<Fact> = {}) => { list.push({ name, value, means, ...more }); };
  const days = (n: number) => (n === 1 ? L('1 day', '1 dag') : L(`${n} days`, `${n} dage`));

  // the night
  const known = d.sleep.lastNight.state === 'known' ? d.sleep.lastNight.night : undefined, usual = d.sleep.normal;
  if (hasNights(d)) {
    if (known) {
      add('slept', span(known.minutes), known.fromTimes ? 'last night, from going to bed to getting up' : 'asleep last night, hours:minutes', { big: { n: span(known.minutes), u: 'min', l: known.fromTimes ? L('in bed,\nabout', 'i sengen,\ncirka') : L('slept', 'søvn') } });
      const by = usual ? known.minutes - usual.minutes : 0, older = d.nights.filter((n) => n.day < d.night);
      if (usual && Math.abs(by) >= 10) add('slept_diff', lengthOf(d, Math.abs(by)), `that much ${by > 0 ? 'MORE' : 'LESS'} than usual`);
      if (known.start !== undefined && known.end !== undefined && !known.napsInside) { add('asleep_at', clockAt(d.hourOf(known.start) + 24), 'when they fell asleep'); add('up_at', clockAt(d.hourOf(known.end)), 'when they got up'); }
      if (older.length >= 5 && by <= -60) { const x = older.find((n) => n.minutes <= known.minutes); also.push(x ? `The shortest night since ${dated(x.day)}.` : 'The shortest night of the last four weeks.'); }
      if (older.length >= 5 && by >= 45) { const x = older.find((n) => n.minutes >= known.minutes); also.push(x ? `The longest night since ${dated(x.day)}.` : 'The longest night of the last four weeks.'); }
    } else {
      const ln = d.sleep.lastNight, nap = 'napMin' in ln && ln.napMin ? `, and a nap of ${lengthOf(d, ln.napMin)}` : '';
      also.push(`Last night: ${ln.state === 'notYet' ? 'not in from the watch yet' : ln.state === 'partial' ? `the watch got ${lengthOf(d, ln.recordedMin)} of it, maybe not all` : 'the watch has no whole night'}${nap}.`);
    }
    if (usual) add('usual_sleep', span(usual.minutes), 'a usual night, hours:minutes');
    const before = d.nights.find((n) => n.day === addDays(d.night, -1));
    if (before) add('slept_before', span(before.minutes), 'the night before that');
  } else also.push('No watch, so nothing about sleep.');
  const steps = stepsNow(d.records, { today, now: d.now, tz: d.tz });
  if (steps.today) add('steps', num(d, steps.today), 'steps so far today', { live: true });
  if (steps.usual) add('usual_steps', num(d, steps.usual.steps), 'steps on a usual day');
  const walked = steps.days.find((x) => x.day === yesterday);
  if (walked) add('steps_yesterday', num(d, walked.steps), 'steps yesterday');

  // the scale
  const weighed = [...d.t.weights.keys()].filter((x) => x <= today).sort(), last = weighed.at(-1), kg = (day: string) => d.t.weights.get(day)!.kg;
  if (last && diffDays(today, last) <= 21) {
    const now = kg(last), avg = (from: number, to: number) => { const xs = weighed.filter((x) => { const n = diffDays(today, x); return n >= from && n < to; }).map(kg); return xs.length ? mean(xs) : undefined; };
    add('weight', `${scales(d, now)} ${d.unit}`, `newest weigh-in, ${last === today ? 'this morning' : dated(last)}`, { big: { n: kilos(d, now), u: d.unit, l: last === today ? L('this morning', 'i morges') : L('last time', 'sidste gang') } });
    const week = avg(0, 7), then = avg(28, 35);
    if (week !== undefined && then !== undefined && Math.abs(week - then) >= 0.1) add('weight_4w', `${kilos(d, Math.abs(week - then))} ${d.unit}`, `${week > then ? 'UP' : 'DOWN'}, this week against four weeks ago, weekly averages`);
    const goal = goalWeight(d.t);
    if (goal && Math.abs(now - goal.kg) >= 0.1) add('weight_to_go', `${kilos(d, Math.abs(now - goal.kg))} ${d.unit}`, `${now > goal.kg ? 'above' : 'below'} the goal weight`);
    const others = weighed.slice(0, -1).map(kg);
    if (others.length >= 8 && diffDays(today, last) <= 1) { if (others.every((x) => x > now)) also.push('The newest weigh-in is the lowest in the log.'); if (others.every((x) => x < now)) also.push('The newest weigh-in is the highest in the log.'); }
  }

  // food: only for somebody who writes it down
  if (d.logsFood) {
    const sum = (day: string, k: 'kcal' | 'protein') => { const fs = d.foods.filter((f) => f.day === day); return { n: Math.round(fs.reduce((a, f) => a + (f.food.nutrients[k] ?? 0), 0)), some: fs.length > 0, whole: fs.every((f) => f.food.nutrients[k] !== undefined) }; };
    const k0 = sum(today, 'kcal'), p0 = sum(today, 'protein'), k1 = sum(yesterday, 'kcal'), p1 = sum(yesterday, 'protein');
    if (k1.some) { add('kcal_yesterday', `${num(d, k1.n)} kcal`, 'yesterday, what they logged'); add('protein_yesterday', `${num(d, p1.n)} g`, 'protein yesterday, what they logged'); } else also.push("Yesterday's food: nothing logged.");
    const left = (goal: number | undefined, x: { n: number; whole: boolean }) => (goal === undefined ? undefined : Math.max(0, Math.round(goal) - x.n));
    const k = left(d.kcalGoal, k0), p = left(d.goal, p0), most = (x: { whole: boolean }) => (x.whole ? '' : ', at most: something has no figure');
    if (k !== undefined) add('kcal_left', `${num(d, k)} kcal`, `left of today's calories${most(k0)}`, { live: true, big: { n: num(d, k), u: 'kcal', l: L('left\ntoday', 'tilbage\ni dag') } });
    if (p !== undefined) add('protein_left', `${num(d, p)} g`, `left of today's protein${most(p0)}`, { live: true, big: { n: num(d, p), u: 'g', l: L('protein\nleft today', 'protein\ntilbage i dag') } });
    if (d.fed) also.push("Today's food is marked complete.");
  }

  // training
  const from = d.t.weekOf(today), week = weekCount(d), rest = d.plan.filter((p) => p.day >= today && d.t.weekOf(p.day) === from).flatMap((p) => p.items).filter((i) => i.state === 'planned');
  add('week_done', week.n, 'sessions done this week', { big: { ...week, u: '', opens: 'week' } });
  const pause = planOn(d, today).pause;
  if (pause) { also.push(`Training is on a break since ${dated(pause.from)}${pause.to ? ` until ${dated(pause.to)}` : ', no end day'}: ${pause.reason}. The plan is paused.`); } else if (rest.length) add('week_left', String(rest.length), 'planned ones still ahead this week');
  const lift = (tag: string, r: Routine | undefined) => {
    const a = r && aimOf(d, r); if (!a) return;
    const name = exerciseName(a.x, d.lang);
    add(`${tag}_lift`, top(d, a), `${name}, the first lift of ${r.name}: what to aim for`, { big: { n: kilos(d, a.kg), u: d.unit, l: liftLabel(d, a.x, a.reps), opens: { lift: a.x.id, kg: a.kg, reps: a.reps } } });
    if (a.last) add(`${tag}_lift_last`, top(d, a.last), `${name} last time`);
  };
  const waits = waitsToday(d), past = longPast(d), done = sessionsOf(d).filter((s) => s.done), next = pause ? undefined : nextSession(d);
  if (waits?.item) {
    if (waits.timed) add('today_at', clockAt(waits.at), `start of ${waits.name} today`); else also.push(`Planned today, no time set: ${waits.name}.`);
    lift('today', waits.item.routine);
  }
  for (const s of past) also.push(`Planned today: ${s.name}${s.timed ? ` at ${clockAt(s.at)}` : ''}. Not logged; nobody knows whether it happened.`);
  if (!waits && !past.length && !done.length && !pause) also.push('No training planned today.');
  if (next) {
    add('days_to_next', days(diffDays(next.day, today)), `until ${itemName(d, next)}, ${dated(next.day)}, the next planned one`);
    if (next.time) add('next_at', next.time, `start of ${itemName(d, next)}, ${dated(next.day)}`);
    lift('next', next.routine);
  }
  done.forEach((s, i) => {
    const tag = `did${i ? i + 1 : ''}`, min = s.workout?.minutes.value ?? s.practice?.minutes.value, x = s.workout && firstLift(d, s.workout);
    also.push(`Done today: ${s.name}.`);
    if (min) add(`${tag}_min`, `${Math.round(min)} min`, `how long ${s.name} took today`);
    if (!s.workout || !x) return;
    add(`${tag}_lift`, top(d, x), `${x.name}, their heaviest set in ${s.name} today`, { big: { n: kilos(d, x.kg), u: d.unit, l: liftLabel(d, d.t.info(x.id), x.reps), opens: { lift: x.id, kg: x.kg, reps: x.reps } } });
    const before = (d.t.byLift.get(x.id) ?? []).filter((e) => e.workout.day < today).at(-1), b = before && firstLift(d, { ...before.workout, lifts: [before] });
    if (b) add(`${tag}_lift_before`, top(d, b), `${x.name} the time before`);
    const star = standout(d.t, s.workout.id);
    also.push(star?.kind === 'record' ? `A new best in it: ${exerciseName(d.t.info(star.record.exerciseId), d.lang)}${star.more ? ', and not the only one' : ''}.` : star?.kind === 'back' ? 'The first one after a long gap.' : 'No new best in it.');
  });
  const was = [...d.t.workouts.filter((w) => w.day === yesterday).map((w) => w.name), ...d.t.practices.filter((p) => p.sport && !p.partOf && p.day === yesterday).map((p) => p.name ?? p.type)], gone = planOn(d, yesterday).items.filter((i) => i.state === 'notLogged');
  if (was.length) also.push(`Yesterday: ${was.join(' and ')} done.`);
  if (gone.length) also.push(`Yesterday: ${gone.map((i: PlannedItem) => itemName(d, i)).join(' and ')} was planned, nothing logged.`);

  // the calendar, when they let Aven see it: today and tomorrow, and what stands out in the two weeks after
  if (events) {
    const on = (day: string) => events.filter((e) => e.start.slice(0, 10) <= day && e.end.slice(0, 10) >= day), soon = [...on(today), ...on(addDays(today, 1)).filter((e) => e.start.slice(0, 10) > today)].slice(0, 7);
    if (!on(today).length) also.push('Nothing in the calendar today.');
    soon.forEach((e, i) => {
      const when = e.start.slice(0, 10) > today ? 'tomorrow' : 'today', what = `"${e.title.slice(0, 60)}"${e.place ? `, ${e.place.slice(0, 40)}` : ''}, ${when}`;
      if (wholeDay(e.start)) { also.push(`In the calendar: ${what}, all day.`); return; }
      add(`cal${i + 1}_from`, e.start.slice(11), `start of ${what}`); add(`cal${i + 1}_to`, e.end.slice(11), `end of ${what}`);
    });
    events.filter((e) => !e.repeats && diffDays(e.start.slice(0, 10), today) >= 2).slice(0, 5).forEach((e, i) => add(`days_to_ev${i + 1}`, days(diffDays(e.start.slice(0, 10), today)), `until "${e.title.slice(0, 60)}", ${dated(e.start.slice(0, 10))}`));
  }
  goals(d.t).filter((g) => g.daysLeft !== undefined && g.daysLeft >= 0).slice(0, 3).forEach((g, i) => add(`days_to_goal${i + 1}`, days(g.daysLeft!), `left for their goal "${g.text}"`));

  return { list, also, told: notes(d).slice(0, 24).map((m) => ({ day: dayKeyAt(m.at, m.tz, d.dayStart), text: m.text.slice(0, 200) + (m.validUntil ? ` (until ${m.validUntil})` : '') })), ...(waits?.timed ? { training: waits.at } : {}) };
}

// ── has something real changed? ──────────────────────────

/** What a page rests on without naming it. Another value in one of them takes every page down and wakes the Coach. */
export interface Signs { night: string; done: string; past: string; plan: string; told: string; cal: string }
export function signsOf(d: Day, events?: DayEvent[]): Signs {
  const one = (i: PlannedItem) => `${i.day} ${itemName(d, i)} ${i.time ?? ''}`, ahead = sessionsOf(d).filter((s) => !s.done && s.item).map((s) => one(s.item!)), next = nextSession(d), pause = planOn(d, d.key).pause;
  return {
    night: d.sleep.lastNight.state === 'known' ? 'in' : '',
    done: sessionsOf(d).filter((s) => s.done).map((s) => s.workout?.id ?? s.practice!.ids[0]).sort().join(),
    past: longPast(d).map((s) => s.item!.key).sort().join(),
    plan: [...ahead, next ? one(next) : '', pause ? `${pause.reason} ${pause.from} ${pause.to ?? ''}` : ''].join('|'),
    told: d.records.filter((r) => r.kind === 'memory' && r.origin !== 'learned' && dayKeyAt(r.updatedAt, d.tz, 5) === d.key).map((r) => `${r.id}@${r.updatedAt}`).sort().join(),
    cal: (events ?? []).filter((e) => e.start.slice(0, 10) <= d.key && e.end.slice(0, 10) >= d.key).map((e) => `${e.start} ${e.end} ${e.title}`).sort().join('|'),
  };
}
const WOKEN: Record<keyof Signs, string> = {
  night: 'the night came in', done: 'they finished a training', past: 'a planned training is long past and not logged', plan: 'the plan changed', told: 'they told you something about themselves', cal: 'the calendar changed',
};
/** What changed, in words for the Coach. Finishing a workout, or one running out, changes the plan as well: then that is the reason. */
export function changed(was: Signs, now: Signs): { signs: (keyof Signs)[]; why: string } {
  const all = (Object.keys(WOKEN) as (keyof Signs)[]).filter((k) => was[k] !== now[k]), signs = all.filter((k) => k !== 'plan' || !(all.includes('done') || all.includes('past')));
  return { signs, why: signs.map((k) => WOKEN[k]).join('; ') };
}
