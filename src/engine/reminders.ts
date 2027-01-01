/**
 * The reminders they asked for (model.ts `Reminder`): what the phone is to say in the coming two months, worked out here and
 * said by the phone's own part with Aven closed (src/native/modules/aven-core, Asked.kt). The reminder to train is reminder.ts.
 */
import type { Activity, ActivityType, AnyRecord, Reminder, Session, Settings } from './model';
import type { NewRecord, Op } from './plan';
import { addDays, dayKeyAt, wallClock, weekdayOf } from './time';
import { type PlannedItem, weekPlan } from './week';

export interface Said {
  id: string;
  /** the phone's own clock, "2026-12-30T17:00"; without one it comes `after` the next workout that is finished */
  at?: string;
  after?: { min: number; every?: true };
  title: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const wall = (ms: number, tz: string) => { const c = wallClock(ms, tz); return `${dayKeyAt(ms, tz)}T${pad(c.h)}:${pad(c.min)}`; };
export const minOf = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
export const later = (at: string, min: number) => { const t = minOf(at.slice(11)) + min; return `${addDays(at.slice(0, 10), Math.floor(t / 1440))}T${pad(Math.floor((((t % 1440) + 1440) % 1440) / 60))}:${pad((((t % 1440) + 1440) % 1440) % 60)}`; };
/** as far ahead as the phone gets them, and how many: without Aven being opened for so long they stop by themselves */
const DAYS = 60, MOST = 200;

/** The usual length of a sport or of a workout, by the last ten; the given one while there are too few. */
export function usualMinutes(records: AnyRecord[], what: 'workout' | ActivityType, unknown = what === 'workout' ? 75 : 90): number {
  const took = records.flatMap((r) => (what === 'workout' ? (r.kind === 'session' && !r.deleted && r.state === 'finished' && r.startedAt && r.endedAt ? [{ at: r.endedAt, sec: (r as Session).durationSec ?? (r.endedAt - r.startedAt) / 1000 }] : [])
    : r.kind === 'activity' && !r.deleted && r.type === what && (r as Activity).durationSec ? [{ at: r.at, sec: r.durationSec! }] : [])).filter((x) => x.sec >= 600).sort((a, b) => b.at - a.at).slice(0, 10).map((x) => x.sec / 60).sort((a, b) => a - b);
  return took.length < 3 ? unknown : Math.round(took[Math.floor(took.length / 2)] / 5) * 5;
}
const dayStart = (records: AnyRecord[]) => records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.dayStartHour ?? 0;
export const standing = (records: AnyRecord[]): Reminder[] => records.filter((r): r is Reminder => r.kind === 'reminder' && !r.deleted && !r.train);

/** When that sport is over on each of its coming days: its time in the week and as long as it usually takes, or the end they named. */
export function sportEnds(records: AnyRecord[], sport: ActivityType, o: { now: number; tz: string; ends?: string }): string[] {
  const today = dayKeyAt(o.now, o.tz, dayStart(records)), min = usualMinutes(records, sport);
  return weekPlan(records, today, today, 21).flatMap((d) => d.items.filter((i: PlannedItem) => i.sport === sport && (i.state === 'planned' || i.state === 'done')).flatMap((i) => (o.ends ? [`${d.day}T${o.ends}`] : i.time ? [later(`${d.day}T${i.time}`, min)] : [])));
}

/** What one reminder has said and will say, in order. `days` back: what is late because the phone was off is still on the list. */
export function timesOf(records: AnyRecord[], r: Reminder, o: { now: number; tz: string }): { id: string; at: string }[] {
  const from = later(wall(o.now, o.tz), -1440), made = wall(r.createdAt, o.tz);
  if (r.after?.what === 'workout') {
    const done = records.filter((s): s is Session => s.kind === 'session' && !s.deleted && s.state === 'finished' && !!s.endedAt && s.endedAt > r.createdAt).sort((a, b) => a.endedAt! - b.endedAt!);
    // the same name as the phone gives it when the workout is finished on the lock screen, so it is said once
    return (r.after.every ? done : done.slice(0, 1)).map((s) => ({ id: `${r.id}@${s.id}`, at: later(wall(s.endedAt!, o.tz), r.after!.min) })).filter((x) => x.at > from);
  }
  if (r.after) {
    // only the next time: that moment is fixed when it is asked for, else it would come back every week
    const { min, every, ends, what } = r.after;
    if (every) return sportEnds(records, what as ActivityType, { ...o, ...(ends ? { ends } : {}) }).map((e) => later(e, min)).filter((at) => at > made).map((at) => ({ id: `${r.id}@${at.slice(0, 10)}`, at }));
  }
  if (!r.when) return [];
  if (!r.days) return r.when > from ? [{ id: r.id, at: r.when }] : [];
  const first = r.when > from ? r.when.slice(0, 10) : from.slice(0, 10), out: { id: string; at: string }[] = [];
  for (let k = 0; k <= DAYS; k++) { const day = addDays(first, k), at = `${day}T${r.when.slice(11)}`; if (r.days.includes(weekdayOf(day)) && at >= r.when && at > from) out.push({ id: `${r.id}@${day}`, at }); }
  return out;
}
/** When it comes next; nothing when it has been, or waits for a workout. */
export const nextOf = (records: AnyRecord[], r: Reminder, o: { now: number; tz: string }): string | undefined => { const now = wall(o.now, o.tz); return timesOf(records, r, o).find((x) => x.at > now)?.at; };
/** The next finished workout has not been yet. */
const waits = (records: AnyRecord[], r: Reminder) => r.after?.what === 'workout' && (!!r.after.every || !records.some((s) => s.kind === 'session' && !s.deleted && s.state === 'finished' && (s.endedAt ?? 0) > r.createdAt));
/** Still to come: one that has been said is over. */
export const alive = (records: AnyRecord[], o: { now: number; tz: string }): Reminder[] => standing(records).filter((r) => !!r.days || !!r.after?.every || waits(records, r) || !!nextOf(records, r, o));

/** "In an hour", tapped on the notification: which reminder ("rm1@more:..."), and when it comes now. */
export interface PutOff { id: string; at: string; title: string }
/** Those on the list like any other, so they can be seen, moved and deleted. One that comes back every week keeps its time, and gets one beside it. */
export function takeIn(records: AnyRecord[], waits: PutOff[]): Op[] {
  return waits.flatMap(({ id, at }): Op[] => {
    const r = standing(records).find((x) => x.id === id.split('@')[0]);
    if (!r) return [];
    if (!r.days && !r.after?.every) return r.when === at && !r.after ? [] : [{ op: 'update', id: r.id, set: { when: at, after: null } }];
    const own = `${r.id}+${at}`;
    return records.some((x) => x.id === own) ? [] : [{ op: 'create', record: { id: own, kind: 'reminder', text: r.text, when: at } as NewRecord }];
  });
}

const title = (t: string) => t.trim().replace(/^\p{L}/u, (x) => x.toUpperCase());
/** Everything the phone is to say, soonest first. */
export function reminders(records: AnyRecord[], o: { now: number; tz: string }): Said[] {
  const all = standing(records), timed = all.flatMap((r) => timesOf(records, r, o).map((x) => ({ ...x, title: title(r.text) }))).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(0, MOST);
  return [...timed, ...all.flatMap((r): Said[] => (r.after && waits(records, r) ? [{ id: r.id, after: { min: r.after.min, ...(r.after.every ? { every: true as const } : {}) }, title: title(r.text) }] : []))];
}
