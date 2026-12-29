/**
 * An event and a workout at the same time, and the one way out worth offering: later the same evening when that is soon enough,
 * else that morning, else a free day next to it. A sport can't be moved by him, so it is only offered to come off that day.
 * Nothing moves by itself: this is a step on a button (change-plan.ts), or something the Coach asks about.
 */
import type { AnyRecord, Settings } from '../engine/model';
import { type DayEvent, wholeDay } from '../engine/phone';
import { trainTimes } from '../engine/reminder';
import { usualMinutes } from '../engine/reminders';
import { addDays, wallClock } from '../engine/time';
import { type PlannedItem, weekPlan } from '../engine/week';
import { dayWord, sportNamed, sportText } from '../engine/week-words';
import type { Env, PlanStep } from './plan-words';
import { clockText, minutesOf, plusMin, wallOf } from './when-words';

export interface DayClash { day: string; item: PlannedItem; name: string; from: string; to: string; event: DayEvent; /** what would solve it, and how it is said */ step?: PlanStep; idea?: string }

/** When they usually start lifting, in minutes into the day; nothing with fewer than three workouts to go by. */
export function usualStart(records: AnyRecord[]): number | undefined {
  const began = records.flatMap((r) => (r.kind === 'session' && !r.deleted && r.state === 'finished' && r.startedAt ? [{ at: r.startedAt, tz: r.tz }] : [])).sort((a, b) => b.at - a.at).slice(0, 12)
    .map((s) => { const c = wallClock(s.at, s.tz); return c.h * 60 + c.min; }).sort((a, b) => a - b);
  return began.length < 3 ? undefined : Math.round(began[Math.floor(began.length / 2)] / 15) * 15;
}
/** When that is trained, as far as anyone knows. */
export function startOf(records: AnyRecord[], i: PlannedItem): string | undefined {
  if (i.sport) return i.time;
  const usual = usualStart(records);
  return trainTimes(records).get(i.day) ?? (usual === undefined ? records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.trainAt : clockText(usual));
}
/** something that takes their time: not a whole day (a birthday), not one marked free */
export const takesTime = (e: DayEvent) => !e.free && !wholeDay(e.start) && e.end > e.start;
const overlap = (a: string, b: string, e: DayEvent) => takesTime(e) && e.start < b && e.end > a;
const TRAINS = /(?<!\p{L})(?:gym|training|work ?out|lift(?:ing)?|fitness|\p{L}*træning|træne)(?!\p{L})/iu;
const MORNING = [9, 10, 8, 11, 12, 13, 14, 15, 7].map((h) => h * 60), GAP = 30, LATEST = 20 * 60 + 30;

export function clashes(records: AnyRecord[], events: DayEvent[], env: Env, days = 7): DayClash[] {
  const now = wallOf(env.now, env.tz), week = weekPlan(records, env.today, env.today, days + 3), out: DayClash[] = [];
  for (const d of week.slice(0, days)) for (const item of d.items) {
    if (item.state !== 'planned' || item.from === 'rotation') continue;
    const clock = startOf(records, item);
    if (!clock) continue;
    const min = usualMinutes(records, item.sport ?? 'workout'), from = `${d.day}T${clock}`, to = plusMin(from, min);
    if (from <= now) continue;
    // the practice itself, standing in the calendar too, is no clash with it
    const event = events.find((e) => overlap(from, to, e) && !(item.sport ? sportNamed(e.title) === item.sport : TRAINS.test(e.title)));
    if (!event) continue;
    const name = item.routine?.name ?? sportText(item.sport!, env.lang), base = { day: d.day, item, name, from, to, event }, step = (s: Partial<PlanStep>): PlanStep => ({ change: '', routine: '', exercise: '', to: '', when: d.day, ...s });
    if (item.sport) { out.push({ ...base, step: step({ change: 'off', to: sportText(item.sport, 'en') }), idea: 'take it off that day' }); continue; }
    const sports = d.items.flatMap((i) => (i.sport && i.time && i.state === 'planned' ? [{ a: `${d.day}T${i.time}`, b: plusMin(`${d.day}T${i.time}`, usualMinutes(records, i.sport)) }] : []));
    const fits = (at: number) => { const a = `${d.day}T${clockText(at)}`, b = plusMin(a, min); return a > now && !events.some((e) => overlap(plusMin(a, -GAP / 2), plusMin(b, GAP / 2), e)) && !sports.some((s) => s.a < b && s.b > a); };
    const over = event.end.slice(0, 10) === d.day ? Math.ceil((minutesOf(event.end.slice(11)) + GAP) / 15) * 15 : Infinity;
    const at = over - minutesOf(clock) <= 90 && over <= LATEST && fits(over) ? over : MORNING.find(fits);
    if (at !== undefined) { out.push({ ...base, step: step({ change: 'train_at', to: clockText(at) }), idea: `train at ${clockText(at)} that day` }); continue; }
    const other = [1, -1, 2, -2, 3].map((n) => addDays(d.day, n)).find((day) => day >= env.today && week.some((w) => w.day === day && !w.pause && w.items.every((i) => !i.routine) && !events.some((e) => overlap(`${day}T${clock}`, plusMin(`${day}T${clock}`, min), e))));
    out.push({ ...base, ...(other ? { step: step({ change: 'move', routine: item.routine!.name, to: other }), idea: `move it to ${dayWord(other, env.today, 'en')}` } : {}) });
  }
  return out;
}
