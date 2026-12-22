/** What was trained and when, for the recovery numbers: workouts and sport together, each practice once. Rules: docs/health.md. */
import type { Activity, ActivityType, AnyRecord, Session } from '../engine/model';
import { dayKeyAt } from '../engine/time';
import { sessionDay } from '../engine/workout';
import { live, quantile, type HealthClock } from './sleep';

export interface Trained {
  sport: boolean;
  type?: ActivityType;
  name?: string;
  day: string;
  start?: number;
  /** absent = trained, but nobody knows for how long */
  minutes?: number;
  /** sport only: the person called it hard, or their pulse did. Absent = nobody knows */
  hard?: boolean;
}

/** On a watch these are the day's movement, not training. */
const NOT_TRAINING: readonly ActivityType[] = ['walk', 'warmup', 'mobility', 'recovery'];
/** A workout nobody finished until the next morning wasn't that long. */
const LONGEST_MIN = 180;
const HARD_SHARE = 0.8;
const PULSE_HISTORY = 10;

/** The highest pulse the person reaches, from their own sport (one odd reading doesn't set it). */
function topPulse(all: Activity[]): number | undefined {
  const tops = all.map((a) => a.maxHr).filter((x) => x !== undefined);
  return tops.length >= PULSE_HISTORY ? quantile(tops, 0.95) : undefined;
}

/** Everything trained from `from` to today, oldest first. */
export function trained(records: AnyRecord[], c: HealthClock, from: string): Trained[] {
  const within = (d: string) => d >= from && d <= c.today;
  const activities = live<Activity>(records, 'activity');
  const top = topPulse(activities);
  const out: (Trained & { taken?: boolean })[] = [];
  for (const s of live<Session>(records, 'session')) {
    const day = sessionDay(s);
    if (s.state !== 'finished' || !within(day)) continue;
    const lasted = s.startedAt !== undefined && s.endedAt !== undefined ? Math.round((s.endedAt - s.startedAt - s.pausedMs) / 60_000) : 0;
    out.push({ sport: false, name: s.name, day, ...(s.startedAt !== undefined ? { start: s.startedAt } : {}), ...(lasted > 0 ? { minutes: Math.min(LONGEST_MIN, lasted) } : {}) });
  }
  const hard = (a: Activity) => (a.intensity !== undefined ? a.intensity === 3 : a.avgHr !== undefined && top !== undefined ? a.avgHr >= HARD_SHARE * top : undefined);
  const fromWatch = (a: Activity) => a.source === 'watch' || a.hcId !== undefined;
  // what the person typed comes first, so its length and effort stand and the watch only fills in
  for (const a of [...activities].sort((x, y) => Number(fromWatch(x)) - Number(fromWatch(y)))) {
    const day = a.day ?? dayKeyAt(a.at, a.tz);
    const minutes = Math.round((a.durationSec ?? 0) / 60);
    if (NOT_TRAINING.includes(a.type) || !within(day)) continue;
    const twin = fromWatch(a) ? out.find((t) => !t.taken && t.day === day && sameOne(t, a, minutes)) : undefined;
    if (!twin) {
      out.push({
        sport: true, type: a.type, ...(a.name ? { name: a.name } : {}), day, ...(a.startAt !== undefined ? { start: a.startAt } : {}),
        ...(minutes > 0 ? { minutes } : {}), ...(hard(a) !== undefined ? { hard: hard(a) } : {}),
      });
      continue;
    }
    twin.taken = true;
    if (twin.minutes === undefined && minutes > 0) twin.minutes = minutes;
    if (twin.start === undefined && a.startAt !== undefined) twin.start = a.startAt;
    if (twin.sport && twin.hard === undefined && hard(a) !== undefined) twin.hard = hard(a);
  }
  return out.map(({ taken: _, ...t }) => t).sort((a, b) => a.day.localeCompare(b.day) || (a.start ?? 0) - (b.start ?? 0));
}

/** Is the watch's activity a copy of this one? By the clock when both have one, otherwise by being the same sport that day. */
function sameOne(t: Trained, a: Activity, minutes: number): boolean {
  if (t.start !== undefined && a.startAt !== undefined) {
    const lasted = t.minutes ?? minutes;
    const both = Math.min(t.start + lasted * 60_000, a.startAt + minutes * 60_000) - Math.max(t.start, a.startAt);
    return both >= (Math.min(lasted, minutes) * 60_000) / 2;
  }
  return t.sport && (t.type === a.type || a.type === 'other');
}
