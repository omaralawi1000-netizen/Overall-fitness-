/**
 * "Time to train": what the phone says by itself on the days something is planned, once the person has named a time
 * (`trainAt`, by talking or in Settings). This works out the coming two weeks; the phone's own part keeps the list and says
 * each one with Aven closed (src/native/modules/aven-core, Remind.kt). Two weeks without opening Aven, and it stops by itself.
 */
import type { AnyRecord, Plan, Routine, Session, Settings } from './model';
import { addDays, dayKeyAt, diffDays, wallClock } from './time';
import { exerciseInfo, exerciseName, startRoutine } from './training';
import { fmtNum, kgToDisplay } from './units';
import { doneSooner, nextInRotation, type PlannedItem, weekPlan } from './week';
import { sportText } from './week-words';
import { sessionDay } from './workout';

export interface TrainReminder {
  /** the phone's own clock, "2026-12-24T17:00": still five o'clock after a flight or a clock change */
  at: string;
  title: string;
  text: string;
  /** there is a workout in it: the phone leaves it out when one was done on the lock screen since */
  lift?: true;
}

const DAYS = 14;
/** something at its own time is said an hour before, but nobody is woken for it */
const BEFORE_MIN = 60, NOT_BEFORE = 7 * 60;
const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
const pad = (n: number) => String(n).padStart(2, '0');
const clockOf = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;

/** "Thursday I train at nine": the days with a time of their own. */
export const trainTimes = (records: AnyRecord[]): Map<string, string> => new Map(records.flatMap((r) => (r.kind === 'reminder' && !r.deleted && r.train && r.when ? [[r.when.slice(0, 10), r.when.slice(11)] as const] : [])));

/** Every reminder from today on, today's earlier ones too: as long as one is on the list, its training is still ahead. */
export function trainReminders(records: AnyRecord[], o: { now: number; tz: string; lang: 'en' | 'da' }): TrainReminder[] {
  const settings = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted), trainAt = settings?.trainAt, thatDay = trainTimes(records);
  if (!settings || (!trainAt && !thatDay.size)) return [];
  const start = settings.dayStartHour, today = dayKeyAt(o.now, o.tz, start), da = o.lang === 'da';
  const sessions = records.filter((r): r is Session => r.kind === 'session' && !r.deleted && r.state === 'finished');
  const inTurn = nextInRotation(records), plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
  const lastLift = sessions.map((s) => sessionDay(s, start)).sort().at(-1);
  // in turn without fixed days: when the next one is about due, and again as long after that, never every day
  const gap = Math.max(1, Math.floor(7 / (plan?.rotation.perWeek || 1)));
  const due = (day: string) => { const n = diffDays(day, lastLift ?? dayKeyAt(plan!.at, plan!.tz, start)); return n % gap === 0 && (lastLift ? n > 0 : n >= 0); };
  /** minutes into the day it belongs to: with a day that starts at 4, half past midnight is late that evening */
  const into = (clock: string) => (minutes(clock) - start * 60 + 1440) % 1440;
  const told = new Set<string>(), out: TrainReminder[] = [];
  const days = weekPlan(records, today, today, DAYS), toCome = (i: PlannedItem) => i.state === 'planned' && i.from !== 'rotation';
  const sooner = doneSooner(records, today, days.flatMap((d) => d.items.filter(toCome)));
  for (const d of days) {
    const ahead: Pick<PlannedItem, 'routine' | 'sport' | 'time'>[] = d.items.filter((i) => toCome(i) && !sooner.has(i));
    if (inTurn && !['paused', 'off', 'now'].includes(d.state) && !d.items.some((i) => i.routine && i.from !== 'rotation') && due(d.day)) ahead.unshift({ routine: inTurn });
    const at = new Map<number, typeof ahead>(), moved = thatDay.get(d.day);
    if (!trainAt && !moved) continue;
    for (const i of ahead) {
      // they train at another time that day: an hour before it, and not at the usual time too
      if (moved && !i.time) { const t = into(moved), when = Math.max(t - BEFORE_MIN, Math.min(t, NOT_BEFORE - start * 60)); at.set(when, [...(at.get(when) ?? []), i]); continue; }
      if (!trainAt) continue;
      const own = i.time === undefined ? undefined : into(i.time) - BEFORE_MIN;
      // at their time or, when that would be too late for it, an hour before; what is too early for both is left alone
      const when = own === undefined || own >= into(trainAt) ? into(trainAt) : own;
      if (own !== undefined && when === own && (own < 0 || minutes(clockOf(own + start * 60)) < Math.min(NOT_BEFORE, minutes(trainAt)))) continue;
      at.set(when, [...(at.get(when) ?? []), i]);
    }
    for (const [min, items] of [...at].sort(([a], [b]) => a - b)) {
      const clock = clockOf(min + start * 60), lift = items.find((i) => i.routine)?.routine, first = lift ? firstUp(records, lift, d.day, settings, o, !told.has(lift.id)) : '';
      if (lift) told.add(lift.id);
      const names = items.map((i) => (i.routine ? i.routine.name : `${sportText(i.sport!, o.lang)}${i.time ? ` ${i.time}` : ''}`)), title = names.length > 1 ? `${names.slice(0, -1).join(', ')} ${da ? 'og' : 'and'} ${names.at(-1)}` : names[0];
      const go = lift || items.some((i) => !i.time) ? (da ? 'Tid til at træne.' : 'Time to train.') : (da ? 'Gør dig klar.' : 'Get ready.');
      out.push({ at: `${minutes(clock) < start * 60 ? addDays(d.day, 1) : d.day}T${clock}`, title: title[0].toUpperCase() + title.slice(1), text: `${go}${first}`, ...(lift ? { lift: true } : {}) });
    }
  }
  return out;
}

/** " First: Bench press, 82.5 kg × 6." The very set the workout will open with (`aim`); what the time after that asks for depends on how this one goes. */
function firstUp(records: AnyRecord[], routine: Routine, day: string, settings: Settings, o: { now: number; lang: 'en' | 'da' }, aim: boolean): string {
  if (!routine.items.length) return '';
  const ops = aim ? startRoutine({ routine, records, day, now: Math.max(o.now, Date.parse(`${day}T12:00:00Z`)) }).ops : [], set = ops.flatMap((op) => (op.op === 'create' && op.record.kind === 'set' && op.record.type === 'working' ? [op.record.planned] : []))[0];
  const x = exerciseInfo(routine.items[0].exerciseId, records), u = settings.units.weight;
  const what = x.logType === 'weightReps' && set?.kg && set.reps ? `, ${fmtNum(kgToDisplay(set.kg, u), o.lang, u === 'lb' ? 0 : 2)} ${u} × ${set.reps}` : '';
  return ` ${o.lang === 'da' ? 'Først' : 'First'}: ${exerciseName(x, o.lang)}${what}.`;
}

/** The time "remind me to train" means when they name none: an hour before they usually start, by their last dozen workouts. */
export function usualTrainAt(records: AnyRecord[]): string {
  const start = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.dayStartHour ?? 0;
  const began = records.flatMap((r) => (r.kind === 'session' && !r.deleted && r.state === 'finished' && r.startedAt ? [{ at: r.startedAt, tz: r.tz }] : [])).sort((a, b) => b.at - a.at).slice(0, 12)
    .map((s) => { const c = wallClock(s.at, s.tz); return (c.h * 60 + c.min - start * 60 + 1440) % 1440; }).sort((a, b) => a - b);
  if (!began.length) return '17:00';
  return clockOf(Math.max(0, Math.round((began[Math.floor(began.length / 2)] - BEFORE_MIN) / 15) * 15) + start * 60);
}
