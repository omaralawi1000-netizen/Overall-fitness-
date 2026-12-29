/**
 * The phone's calendar and alarm clock, and the records of what the Coach did there (model.ts `OnPhone`). A record is saved
 * first, like every change, and then the phone is brought in step with it: `settled` says honestly when that didn't work, and
 * takes the record back. Undo goes the same way, so an event Aven added goes and one it changed is as it was.
 * What is on the phone is kept by name (`onPhone` in meta), never in a backup: another phone's records add nothing here.
 */
import type { Engine } from './engine';
import type { EventData, OnPhone } from './model';
import { addDays, dayKeyAt, isDayKey, wallClock } from './time';
import { momentOn } from './when';

/** An event as Android has it. All day: midnight to midnight in UTC. */
export interface PhoneEvent { id: string; title: string; begin: number; end: number; allDay?: boolean; place?: string; /** one of a series */ repeats?: boolean; /** other people are in it */ guests?: boolean; /** a calendar that can only be read */ fixed?: boolean; /** it doesn't take their time */ free?: boolean }
export interface Phone {
  /** Aven may read and write the calendar; `ask` lets Android put the question */
  may: () => Promise<boolean>; ask: () => Promise<boolean>;
  read: (from: number, to: number) => Promise<PhoneEvent[]>;
  get: (id: string) => Promise<PhoneEvent | null>;
  /** a new event, or `id` changed; nothing when the phone has no calendar to write in */
  put: (e: { title: string; begin: number; end: number; allDay: boolean; place: string; tz: string }, id?: string) => Promise<string | null>;
  take: (id: string) => Promise<boolean>;
  /** the phone's own clock: `unsure` when it can't be seen there afterwards */
  alarm: (hour: number, minute: number, days: number[], title: string) => Promise<'set' | 'unsure' | 'no'>;
}
/** An event on their clock. */
export interface DayEvent extends EventData, Pick<PhoneEvent, 'repeats' | 'guests' | 'fixed' | 'free'> { id: string }

/** "2026-12-30": a whole day, not a moment */
export const wholeDay = (w: string): boolean => isDayKey(w);
const pad = (n: number) => String(n).padStart(2, '0');
const wall = (ms: number, tz: string) => { const c = wallClock(ms, tz); return `${dayKeyAt(ms, tz)}T${pad(c.h)}:${pad(c.min)}`; };
export const onClock = ({ begin, end, allDay, ...rest }: PhoneEvent, tz: string): DayEvent =>
  (allDay ? { ...rest, start: dayKeyAt(begin, 'UTC'), end: dayKeyAt(Math.max(end - 1, begin), 'UTC') } : { ...rest, start: wall(begin, tz), end: wall(Math.max(end, begin), tz) });
const msOf = (w: string, tz: string) => momentOn(w.slice(0, 10), { h: Number(w.slice(11, 13)), min: Number(w.slice(14)) }, tz);
const forPhone = (e: EventData, tz: string) => { const allDay = isDayKey(e.start); return { title: e.title, place: e.place ?? '', allDay, tz: allDay ? 'UTC' : tz, begin: allDay ? Date.parse(`${e.start}T00:00:00Z`) : msOf(e.start, tz), end: allDay ? Date.parse(`${addDays(e.end, 1)}T00:00:00Z`) : msOf(e.end, tz) }; };

/** record id → the event on this phone, and how Aven last left it ("" : not there) */
type Placed = Record<string, { id: string; as: string }>;
const KEY = 'onPhone';
const dataOf = ({ title, start, end, place }: EventData): EventData => ({ title, start, end, ...(place ? { place } : {}) });
const same = (a: EventData, b: EventData) => a.title.trim() === b.title.trim() && a.start === b.start && a.end === b.end;

/** Why it isn't so: for the Coach to say. */
export type NotOnPhone = 'noPhone' | 'notAllowed' | 'noCalendar' | 'changed' | 'gone' | 'noClock' | 'unsure' | 'failed';
const busy = new WeakMap<Engine, Promise<unknown>>();
const turn = <T>(e: Engine, f: () => Promise<T>): Promise<T> => { const p = (busy.get(e) ?? Promise.resolve()).then(f, f); busy.set(e, p.catch(() => undefined)); return p; };

/** One record and the phone in step. `fresh`: just asked for on this phone, so what isn't there yet is put there. */
async function step(e: Engine, phone: Phone, r: OnPhone, placed: Placed, fresh: boolean): Promise<NotOnPhone | undefined> {
  const { tz } = e.moment();
  let p = placed[r.id];
  if (r.what === 'alarm') {
    if (r.deleted || p || !fresh) return;
    const how = await phone.alarm(Number(r.start.slice(11, 13)), Number(r.start.slice(14)), r.days ?? [], r.title);
    if (how !== 'set') return how === 'no' ? 'noClock' : 'unsure';
    placed[r.id] = { id: '', as: 'alarm' };
    return;
  }
  const want = r.deleted ? r.was : r.off ? undefined : dataOf(r), as = want ? JSON.stringify(dataOf(want)) : '';
  if (p?.as === as || (!p && (!fresh || (!want && !r.eventId)))) return;
  if (!await phone.may()) return 'notAllowed';
  p ??= r.eventId ? { id: r.eventId, as: JSON.stringify(dataOf(r.was!)) } : { id: '', as: '' };
  const was = p.as ? await phone.get(p.id) : null;
  // changed there by hand since: that is the newer word
  if (was && !same(onClock(was, tz), JSON.parse(p.as) as EventData)) return 'changed';
  if (!was && p.as && r.eventId && !r.deleted) return 'gone';
  let id = p.id;
  if (!want) { if (was && !await phone.take(p.id)) return 'failed'; }
  else {
    const e2 = forPhone(want, tz);
    // the app was stopped right after adding it: that one, not a second
    const there = was ? undefined : (await phone.read(e2.begin, Math.max(e2.end, e2.begin + 1))).find((x) => same(onClock(x, tz), want));
    const put = there ? there.id : await phone.put(e2, was ? p.id : undefined);
    if (!put) return was ? 'failed' : 'noCalendar';
    id = put;
  }
  placed[r.id] = { id, as };
}

const run = (e: Engine, ids: string[] | undefined): Promise<NotOnPhone | undefined> => turn(e, async () => {
  const placed = JSON.parse((await e.meta(KEY)) as string ?? '{}') as Placed, before = JSON.stringify(placed);
  const all = (ids ?? Object.keys(placed)).flatMap((id) => { const r = e.get<'onPhone'>(id); return r?.kind === 'onPhone' ? [r] : []; });
  if (!all.length) return;
  if (!e.phone) return ids ? 'noPhone' : undefined;
  let why: NotOnPhone | undefined;
  for (const r of all) { const no = await step(e, e.phone, r, placed, !!ids).catch(() => 'failed' as const); why ??= no; if (why && ids) break; }
  if (JSON.stringify(placed) !== before) await e.setMeta(KEY, JSON.stringify(placed));
  return why;
});
/** Undone or put back somewhere else in the app: the calendar follows. */
export const follow = (e: Engine) => run(e, undefined);
/** A change (or its Undo) was saved: now it is so on the phone too, or it is taken back and this says why. */
export async function settled(e: Engine, actionId: string): Promise<NotOnPhone | undefined> {
  const stored = await e.storedChange(actionId), ids = stored?.action.changes.filter((c) => c.kind === 'onPhone').map((c) => c.id) ?? [];
  if (!ids.length || stored!.action.undoneBy) return;
  const why = await run(e, ids);
  if (!why) return;
  await e.undo(actionId, { source: 'system' });
  await run(e, ids);
  return why;
}
