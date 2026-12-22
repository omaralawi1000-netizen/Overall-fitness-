/**
 * The week: what is planned on a day, whether it was done, and every way to change it. No screens and no storage: reading
 * functions answer from the records, and each change returns the operations for ONE action (so it has Undo) or says why it
 * can't be done. A design shows a change before the tap by reading the week again from `after(records, change)`.
 *
 * A day has at most one main workout, any number of extra sessions, and its sports. Rules in plain words: docs/week.md.
 */
import type { Activity, ActivityType, AnyRecord, EarlierWeek, Pause, PauseReason, Plan, PlanExtra, Routine, Session, Settings } from './model';
import { dayOfRecord, gettingAbout, practicesOf } from './log';
import { planOps, type NewRecord, type Op } from './plan';
import { addDays, dayKeyAt, diffDays, isClock, startOfWeek, weekdayOf } from './time';
import { deepEqual, newId } from './util';
import { sessionDay } from './workout';

// ── a change, or why not ─────────────────────────────────

export type Why =
  /** that day has a workout: ask, then call again with one of `choices` */
  | 'taken'
  | 'past' | 'done' | 'nothing' | 'missing' | 'already'
  /** a flexible rotation has no weekdays to set */
  | 'rotation'
  /** that day is in a break: end the break first */
  | 'paused'
  | 'notPlanned' | 'badTime' | 'noName' | 'builtIn' | 'inUse' | 'hasHistory' | 'exists' | 'empty';
export type Clash = 'swap' | 'both' | 'replace';
export type Scope = 'once' | 'weekly';
export interface Refused { ok: false; why: Why; choices?: Clash[]; by?: PlannedItem; id?: string }
/** One action, ready for `engine.run` / `engine.commit`. */
export interface Edit {
  ok: true; type: string; label: string; ops: Op[];
  /** a weekly change: the first date it counts on (later than this week when this week's session is already done) */
  startsOn?: string;
  /** the workout this one took the place of, and the day it went to (none: it is off that day) */
  displaced?: { routineId: string; to?: string };
  /** what the day it moved to already had, and keeps */
  shares?: PlannedItem[];
}
const no = (why: Why, more: Omit<Refused, 'ok' | 'why'> = {}): Refused => ({ ok: false, why, ...more });

/** The records as they would be after a change, for showing it before the tap. Nothing is saved. */
export function after(records: AnyRecord[], edit: Pick<Edit, 'ops'>): AnyRecord[] {
  const byId = new Map(records.map((r) => [r.id, r]));
  const { next } = planOps(edit.ops, byId as never, { actionId: 'preview', now: Date.now(), tz: 'UTC', source: 'tap' });
  for (const [id, r] of next) byId.set(id, r as unknown as AnyRecord);
  return [...byId.values()];
}

// ── reading ──────────────────────────────────────────────

/** The routine a one-day copy stands for; any other routine is itself. */
export const baseId = (r: Routine) => r.basedOn ?? r.id;

type PlanData = Pick<Plan, 'mode' | 'weekly' | 'rotation' | 'overrides' | 'cleared' | 'activities'> & Required<Pick<Plan, 'extras' | 'sportOff' | 'sportTimes' | 'pauses' | 'earlier' | 'notTrained'>>;

interface Look { routines: Map<string, Routine>; sessions: Session[]; activities: Activity[]; plan: PlanData | null; planAt: number; planFrom: string; dayStart: number; weekStart: 0 | 1 }

const dataOf = (p: Plan): PlanData => ({ mode: p.mode, weekly: p.weekly, rotation: p.rotation, overrides: p.overrides, cleared: p.cleared, activities: p.activities,
  extras: p.extras ?? [], sportOff: p.sportOff ?? [], sportTimes: p.sportTimes ?? {}, pauses: p.pauses ?? [], earlier: p.earlier ?? [], notTrained: p.notTrained ?? [] });

function look(records: AnyRecord[]): Look {
  const out: Look = { routines: new Map(), sessions: [], activities: [], plan: null, planAt: 0, planFrom: '', dayStart: 0, weekStart: 1 };
  for (const r of records) {
    if (r.deleted) continue;
    if (r.kind === 'routine') out.routines.set(r.id, r);
    else if (r.kind === 'session') out.sessions.push(r);
    else if (r.kind === 'activity') out.activities.push(r);
    else if (r.kind === 'plan' && !out.plan) { out.plan = dataOf(r); out.planAt = r.at ?? 0; }
    else if (r.kind === 'settings') { out.dayStart = (r as Settings).dayStartHour ?? 0; out.weekStart = (r as Settings).weekStart ?? 1; }
  }
  // days before there was a plan had none: nothing on them was ever planned here
  const plan = out.plan && records.find((r) => r.kind === 'plan' && !r.deleted);
  if (plan?.createdAt) out.planFrom = dayKeyAt(plan.createdAt, plan.tz, out.dayStart);
  return out;
}

/** The repeating week that counted on a day: an earlier one for days before the last change. */
export const weekOn = (p: Pick<Plan, 'mode' | 'weekly' | 'activities' | 'earlier'>, day: string): Pick<EarlierWeek, 'mode' | 'weekly' | 'activities'> => p.earlier?.find((e) => e.until >= day) ?? p;

/** The earlier weeks with the one counting now added, up to yesterday. */
function keptUntil({ mode, weekly, activities, earlier = [] }: Pick<Plan, 'mode' | 'weekly' | 'activities' | 'earlier'>, today: string): EarlierWeek[] {
  const until = addDays(today, -1);
  if (earlier.at(-1) && earlier.at(-1)!.until >= until) return earlier;
  return [...earlier, structuredClone({ until, mode, weekly, activities })].slice(-30);
}

/**
 * The plan's fields to set when an import brings a new repeating week or rotation, so past weeks keep what they had.
 * `asOf`: when the other app's `pointer` was right (its backup's time): workouts finished here since then move it on.
 */
export function importedWeek(plan: Plan, next: Partial<Pick<Plan, 'mode' | 'weekly' | 'activities' | 'rotation'>>, o: { today: string; asOf: number }): Partial<Plan> {
  const { rotation: turn, ...week } = next;
  const changed = Object.entries(week).some(([k, v]) => !deepEqual(v, plan[k as keyof Plan]));
  const turned = turn && !(deepEqual(turn.order, plan.rotation.order) && turn.pointer === plan.rotation.pointer);
  return { ...week, ...(turn ? { rotation: { ...plan.rotation, ...turn, ...(turned ? { since: o.asOf } : {}) } } : {}), ...(changed ? { earlier: keptUntil(plan, o.today) } : {}) };
}

/** The break a day falls in. */
export const pauseOn = (pauses: Pause[] | undefined, day: string): Pause | undefined => pauses?.find((x) => x.from <= day && (!x.to || day <= x.to));

/**
 * A rotation's routine on a day: the one done that day, else the one after the last finished before it. Worked out from
 * the workouts themselves, so an Undo or a workout logged later moves it too.
 */
function rotationOn(l: Look, p: PlanData, day: string): Routine | null {
  const order = p.rotation.order, n = order.length;
  if (!n) return null;
  const since = p.rotation.since ?? l.planAt;
  const start = (s: Session) => s.startedAt ?? s.endedAt ?? s.at;
  let at = ((p.rotation.pointer % n) + n) % n;
  for (const s of l.sessions.filter((x) => x.state === 'finished' && !!x.routineId && (x.endedAt ?? x.at) > since).sort((a, b) => start(a) - start(b))) {
    const d = sessionDay(s, l.dayStart);
    if (d > day) break;
    // a routine that is in the order twice counts as its nearest place from "next" on
    const k = order.findIndex((_, i) => order[(at + i) % n] === s.routineId);
    if (k < 0) continue;
    if (d === day) return l.routines.get(s.routineId!) ?? null;
    at = (at + k + 1) % n;
  }
  for (let i = 0; i < n; i++) { const r = l.routines.get(order[(at + i) % n]); if (r) return r; }
  return null;
}

interface Main { routine: Routine; from: PlannedItem['from']; originDay?: string }

/** The day's main workout: one set or moved there, else none if the day was cleared, else what the week or rotation says. */
function mainOn(l: Look, day: string, p = l.plan): Main | null {
  const loose = () => [...l.routines.values()].find((r) => r.oneOff === day && !p?.overrides.some((o) => o.routineId === r.id) && !p?.extras.some((x) => x.routineId === r.id));
  if (p) {
    const set = p.overrides.find((o) => o.date === day);
    if (set) {
      const routine = l.routines.get(set.routineId);
      if (!routine) return null;
      const moved = set.originDate && set.originDate !== day ? set.originDate : undefined;
      const own = weekOn(p, day);
      return { routine, from: moved ? 'moved' : own.mode === 'weekly' && own.weekly[weekdayOf(day)] === baseId(routine) ? 'week' : 'set', ...(moved ? { originDay: moved } : {}) };
    }
    if (p.cleared.includes(day)) return null;
  }
  const one = loose();
  if (one) return { routine: one, from: 'set' };
  if (!p) return null;
  const w = weekOn(p, day);
  if (w.mode === 'weekly') { const id = w.weekly[weekdayOf(day)]; const routine = id ? l.routines.get(id) : undefined; return routine ? { routine, from: 'week' } : null; }
  const routine = p.mode === 'rotation' ? rotationOn(l, p, day) : null;
  return routine ? { routine, from: 'rotation' } : null;
}

/** The main routine planned for a day, none in a break (a flexible rotation answers with its next one, whatever the day). */
export function routineFor(records: AnyRecord[], day: string): Routine | null {
  const l = look(records);
  return pauseOn(l.plan?.pauses, day) ? null : mainOn(l, day)?.routine ?? null;
}

export interface PlannedItem {
  /** names it on its day, for the changes below: "main", "sport:wrestling", or an extra's own id */
  key: string;
  day: string;
  kind: 'lift' | 'sport';
  routine?: Routine;
  sport?: ActivityType;
  /** "17:00", when one is set */
  time?: string;
  /** week: the repeating week · moved: from `originDay` · set: put on this day alone · extra: beside the rest · rotation: next in line */
  from: 'week' | 'moved' | 'set' | 'extra' | 'rotation';
  originDay?: string;
  /** changed for this day only */
  onlyToday?: true;
  /** instead: another workout was done or started that day, not this one · notLogged: its day has passed and nobody knows (never call it missed) · off: they said they didn't */
  state: 'planned' | 'now' | 'done' | 'instead' | 'notLogged' | 'off';
  /** the workout or activity that did it */
  by?: string;
}
/** The name of one planned thing on its day, for the home and the logging sheet: an extra one has its own, beside the day's own. */
export const occurrenceId = (i: PlannedItem) => `${i.routine ? `plan:${i.day}:${i.routine.id}` : `activity:${i.day}:${i.sport}`}${i.key === 'main' || i.key.startsWith('sport:') ? '' : `:${i.key}`}`;

export interface DayPlan {
  day: string;
  /**
   * The day in one word. now: a workout is running · planned: something is still ahead · done · other: trained, but not
   * what was planned · off: they said they didn't train · notLogged: unknown, ask or leave it · else why it is free.
   */
  state: 'now' | 'planned' | 'done' | 'other' | 'off' | 'notLogged' | NonNullable<DayPlan['free']>;
  items: PlannedItem[];
  /** workouts and activities on this day that nothing planned */
  unplanned: string[];
  /**
   * Why nothing is planned, when nothing is. rest: the week has other days · open: a flexible rotation, any day will do ·
   * paused: a break (`pause`) · none: there is no plan at all yet, which is not a rest day.
   */
  free?: 'rest' | 'open' | 'paused' | 'none';
  pause?: Pause;
}

function itemsOn(l: Look, day: string, today: string, p = l.plan): PlannedItem[] {
  const items: PlannedItem[] = [];
  const main = mainOn(l, day, p);
  // a rotation says what is next, not which day: only today has it
  if (main && (main.from !== 'rotation' || day === today)) items.push({ key: 'main', day, kind: 'lift', ...main, ...(main.routine.oneOff ? { onlyToday: true } : {}), state: 'planned' });
  if (!p) return items;
  const extra = (x: PlanExtra) => ({ key: x.id, day, ...(x.time ? { time: x.time } : {}), state: 'planned' as const,
    ...(x.originDate === day ? { from: 'week' as const } : x.originDate ? { from: 'moved' as const, originDay: x.originDate } : { from: 'extra' as const }) });
  const mine = p.extras.filter((x) => x.date === day);
  for (const x of mine) {
    const routine = x.routineId ? l.routines.get(x.routineId) : undefined;
    if (routine) items.push({ ...extra(x), kind: 'lift', routine, ...(routine.oneOff ? { onlyToday: true } : {}) });
  }
  const wd = weekdayOf(day);
  for (const sport of weekOn(p, day).activities[wd] ?? []) {
    if (p.sportOff.some((o) => o.date === day && o.type === sport)) continue;
    const time = p.sportTimes[wd]?.[sport];
    items.push({ key: `sport:${sport}`, day, kind: 'sport', sport, ...(time ? { time } : {}), from: 'week', state: 'planned' });
  }
  for (const x of mine) if (x.activity) items.push({ ...extra(x), kind: 'sport', sport: x.activity });
  return items;
}

function dayOf(l: Look, day: string, today: string, plan = l.plan): DayPlan {
  // a day before the plan was made has none, unless something was put on it since ("ill since Monday" is on it too)
  const p = plan && day < l.planFrom && !plan.overrides.some((o) => o.date === day) && !plan.extras.some((x) => x.date === day) ? { ...plan, mode: 'weekly' as const, weekly: {}, activities: {}, earlier: [] } : plan;
  const items = itemsOn(l, day, today, p);
  const began = l.sessions.filter((s) => s.state !== 'planned' && s.state !== 'discarded' && (s.startedAt !== undefined || s.state === 'finished') && sessionDay(s, l.dayStart) === day)
    .sort((a, b) => (a.startedAt ?? a.at) - (b.startedAt ?? b.at));
  // one practice settles one planned one, also when it was typed and the watch recorded it too; a short ride settles none
  const sports = practicesOf(l.activities.filter((a) => dayOfRecord(a, l.dayStart) === day)).filter((p) => !gettingAbout(p)).map((p) => p[0]);
  const lifts = items.filter((i) => i.kind === 'lift');
  // each session is done on its own: first the workouts of the very routine, then any other settles what is left
  const take = (i: PlannedItem, s: Session | undefined, state: (s: Session) => PlannedItem['state']) => { if (!s) return; began.splice(began.indexOf(s), 1); i.state = state(s); i.by = s.id; };
  for (const i of lifts) take(i, began.find((s) => s.routineId === i.routine!.id || s.routineId === baseId(i.routine!)), (s) => (s.state === 'active' || s.state === 'paused' ? 'now' : 'done'));
  for (const i of lifts) if (i.state === 'planned') take(i, began[0], () => 'instead');
  for (const i of items) if (i.kind === 'sport') { const k = sports.findIndex((a) => a.type === i.sport); if (k >= 0) { i.state = 'done'; i.by = sports.splice(k, 1)[0].id; } }
  const said = !!p?.notTrained.includes(day);
  if (day < today || said) for (const i of items) if (i.state === 'planned') i.state = said ? 'off' : 'notLogged';
  // in a break only what was done anyway shows
  const pause = pauseOn(p?.pauses, day);
  const shown = pause ? items.filter((i) => i.state === 'done' || i.state === 'now') : items;
  const w = p && weekOn(p, day);
  const free = shown.length ? undefined : pause ? 'paused' : !w ? 'none' : w.mode === 'rotation' ? (p!.rotation.order.some((id) => l.routines.has(id)) ? 'open' : 'none')
    : Object.values(w.weekly).some((id) => id && l.routines.has(id)) || Object.values(w.activities).some((x) => x.length) ? 'rest' : 'none';
  const has = (s: PlannedItem['state']) => shown.some((i) => i.state === s);
  const unplanned = [...began, ...sports, ...items.filter((i) => i.by && !shown.includes(i)).map((i) => ({ id: i.by! }))].map((r) => r.id);
  const running = l.sessions.some((s) => (s.state === 'active' || s.state === 'paused') && sessionDay(s, l.dayStart) === day);
  const state = running ? 'now' : has('planned') ? 'planned' : has('done') ? 'done' : has('instead') ? 'other' : unplanned.length ? (shown.length ? 'other' : 'done')
    : said ? 'off' : has('notLogged') ? 'notLogged' : free!;
  return { day, state, items: shown, unplanned, ...(free ? { free } : {}), ...(pause ? { pause } : {}) };
}

/** One day: what is planned, how each part went, and what was done besides. */
export const dayPlan = (records: AnyRecord[], day: string, today: string): DayPlan => dayOf(look(records), day, today);

/** `n` days from `from` (a week by default). */
export function weekPlan(records: AnyRecord[], from: string, today: string, n = 7): DayPlan[] {
  const l = look(records);
  return Array.from({ length: n }, (_, i) => dayOf(l, addDays(from, i), today));
}

/** The first day of a day's week, by the person's own week start. */
export const weekOf = (records: AnyRecord[], day: string) => startOfWeek(day, look(records).weekStart);

/**
 * Planned sessions of the last `days` days with nothing logged, newest first: unknown, not missed. One done on another day
 * without being moved (Monday's Pull on Tuesday, or Friday's on Thursday: three days beside it, or later that week) is not
 * among them.
 */
export function notLogged(records: AnyRecord[], today: string, days = 7): PlannedItem[] {
  const l = look(records);
  const window = Array.from({ length: days + 4 }, (_, i) => dayOf(l, addDays(today, -i), today));
  const spare = new Set(window.flatMap((d) => d.unplanned));
  const out: PlannedItem[] = [];
  for (const d of window.slice(1, days + 1)) for (const i of d.items) {
    if (i.state !== 'notLogged') continue;
    const near = (day: string) => day >= addDays(d.day, -3) && (day <= addDays(d.day, 3) || startOfWeek(day, l.weekStart) === startOfWeek(d.day, l.weekStart));
    const cover = i.kind === 'lift' ? l.sessions.find((s) => spare.has(s.id) && s.state === 'finished' && s.routineId === baseId(i.routine!) && near(sessionDay(s, l.dayStart)))
      : l.activities.find((a) => spare.has(a.id) && a.type === i.sport && near(dayOfRecord(a, l.dayStart)));
    if (cover) spare.delete(cover.id);
    else out.push(i);
  }
  return out;
}

/**
 * The planned one somebody means by "push" or "wrestling": the nearest to today, within a week back (when nothing is logged
 * for it) and two weeks ahead. Of two as near, the one that has passed.
 */
export function whichOne(records: AnyRecord[], o: { today: string; routineId?: string; sport?: ActivityType }): PlannedItem | undefined {
  const l = look(records);
  const id = o.routineId && (l.routines.get(o.routineId)?.basedOn ?? o.routineId);
  const is = (i: PlannedItem) => (id ? !!i.routine && baseId(i.routine) === id : i.sport === o.sport);
  const past = notLogged(records, o.today).find(is);
  const ahead = Array.from({ length: 15 }, (_, n) => dayOf(l, addDays(o.today, n), o.today).items).flat().find((i) => is(i) && i.state === 'planned');
  if (!past || !ahead) return past ?? ahead;
  return diffDays(o.today, past.day) <= diffDays(ahead.day, o.today) ? past : ahead;
}

// ── a draft of the plan, changed step by step, saved as one update ──

interface Lift { routine: Routine; origin?: string }

export class Draft {
  readonly l: Look;
  readonly p: PlanData;
  private readonly was: PlanData | null;
  private readonly record: Plan | undefined;
  private more: Op[] = [];

  constructor(readonly records: AnyRecord[], readonly today: string) {
    this.l = look(records);
    this.was = this.l.plan;
    // a plan taken back by an Undo is still there, deleted: it is written over, never made twice
    const plans = records.filter((r): r is Plan => r.kind === 'plan');
    this.record = plans.find((r) => !r.deleted) ?? plans.find((r) => r.id === 'plan');
    this.p = this.was ? structuredClone(this.was) : { mode: 'weekly', weekly: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 },
      overrides: [], cleared: [], activities: {}, extras: [], sportOff: [], sportTimes: {}, pauses: [], earlier: [], notTrained: [] };
  }

  add(...ops: Op[]) { this.more.push(...ops); }
  day(day: string) { return dayOf(this.l, day, this.today, this.p); }
  item(day: string, key: string) { return this.day(day).items.find((i) => i.key === key); }
  paused(day: string) { return !!pauseOn(this.p.pauses, day); }
  main(day: string): Lift | null { const m = mainOn(this.l, day, this.p); return m && { routine: m.routine, origin: m.originDay }; }

  private bare(day: string) { this.p.overrides = this.p.overrides.filter((o) => o.date !== day); this.p.cleared = this.p.cleared.filter((d) => d !== day); }
  private weekly(day: string): string | null {
    const w = weekOn(this.p, day);
    const id = w.mode === 'weekly' ? w.weekly[weekdayOf(day)] : null;
    return id && this.l.routines.has(id) ? id : null;
  }

  /** Nothing on a day, noted only where the week (or a rotation) would put something there. */
  private clear(day: string) { if (mainOn(this.l, day, this.p)) this.p.cleared.push(day); }

  /** Put a workout on a day as its main one (null: none that day). Where that is what the week says anyway, nothing is noted. */
  place(day: string, lift: Lift | null) {
    this.bare(day);
    if (!lift) { this.clear(day); return; }
    const { routine } = lift;
    const origin = lift.origin && lift.origin !== day ? lift.origin : undefined;
    if (routine.oneOff && routine.oneOff !== day) { this.add({ op: 'update', id: routine.id, set: { oneOff: day } }); this.l.routines.set(routine.id, { ...routine, oneOff: day }); }
    if (this.weekly(day) !== routine.id || origin) this.p.overrides.push({ date: day, routineId: routine.id, ...(origin ? { originDate: origin } : {}) });
  }

  /** Put a workout on a day beside its main one (`own`: it is that day's by the week). */
  beside(day: string, { routine, origin = '' }: Lift, own = false) {
    if (routine.oneOff && routine.oneOff !== day) this.add({ op: 'update', id: routine.id, set: { oneOff: day } });
    this.p.extras.push({ id: newId('px'), date: day, routineId: routine.id, ...(origin && origin !== day ? { originDate: origin } : own ? { originDate: day } : {}) });
  }

  /**
   * Take the main workout off a day because it goes somewhere else. The day's own weekly workout comes back only when the
   * one leaving was a guest there and the own one was neither moved nor skipped; otherwise the day is free.
   */
  leave(day: string) {
    const guest = this.p.overrides.find((o) => o.date === day);
    const skipped = this.p.cleared.includes(day);
    const ownAway = this.p.overrides.some((o) => o.date !== day && o.originDate === day) || this.p.extras.some((x) => x.originDate === day && x.routineId);
    const back = !!guest?.originDate && guest.originDate !== day && !skipped && !ownAway && !!this.weekly(day);
    this.bare(day);
    if (!back) this.clear(day);
  }

  /** The two days trade main workouts (either may have none). */
  swap(a: string, b: string) {
    const x = this.main(a), y = this.main(b);
    this.bare(a); this.bare(b);
    this.place(b, x && { routine: x.routine, origin: x.origin ?? a });
    this.place(a, y && { routine: y.routine, origin: y.origin ?? b });
  }

  /** With no main workout on a day, its first extra one is the main one. */
  promote(day: string) {
    if (mainOn(this.l, day, this.p)) return;
    const x = this.p.extras.find((e) => e.date === day && e.routineId && this.l.routines.has(e.routineId));
    if (!x) return;
    this.p.extras = this.p.extras.filter((e) => e !== x);
    this.place(day, { routine: this.l.routines.get(x.routineId!)!, origin: x.originDate });
  }

  /** Before the repeating week changes: days up to yesterday keep the week they had. */
  keepPast() {
    this.p.earlier = keptUntil(this.was ? this.p : { mode: 'weekly', weekly: {}, activities: {}, earlier: this.p.earlier }, this.today);
  }

  /** This week's date of a weekday. */
  thisWeek(wd: number) { return inWeekOf(this, this.today, wd); }

  /** A routine goes: off the week, the rotation and every day from today on, with its one-day copies. */
  drop(id: string) {
    const gone = new Set([id, ...[...this.l.routines.values()].filter((r) => r.basedOn === id && r.oneOff! >= this.today).map((r) => r.id)]);
    if (Object.values(this.p.weekly).includes(id)) { this.keepPast(); for (const wd of Object.keys(this.p.weekly)) if (this.p.weekly[+wd] === id) this.p.weekly[+wd] = null; }
    for (const o of this.p.overrides.filter((x) => gone.has(x.routineId) && x.date >= this.today)) { this.bare(o.date); this.p.cleared.push(o.date); }
    this.p.extras = this.p.extras.filter((x) => !(x.routineId && gone.has(x.routineId) && x.date >= this.today));
    if (this.p.rotation.order.includes(id)) {
      const { order, pointer } = this.p.rotation;
      const at = order.length ? ((pointer % order.length) + order.length) % order.length : 0;
      const left = order.filter((x) => x !== id);
      this.p.rotation = { ...this.p.rotation, order: left, pointer: left.length ? (at - order.slice(0, at).filter((x) => x === id).length) % left.length : 0, since: this.p.rotation.since ?? this.l.planAt };
    }
    for (const g of gone) { this.l.routines.delete(g); this.add({ op: 'delete', id: g }); }
  }

  /** The operations: the plan's changed fields in one guarded update (a plan changed elsewhere meanwhile stops it). */
  ops(): Op[] {
    // a one-day copy no day points at any more goes with the change that let go of it
    const used = (p: PlanData, id: string) => p.overrides.some((o) => o.routineId === id) || p.extras.some((x) => x.routineId === id);
    if (this.was) for (const r of this.l.routines.values()) if (r.oneOff && r.oneOff >= this.today && used(this.was, r.id) && !used(this.p, r.id)) {
      this.more = this.more.filter((op) => !(op.op === 'update' && op.id === r.id));
      this.add({ op: 'delete', id: r.id });
    }
    const set: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(this.p)) if (!deepEqual(v, (this.was ?? {} as PlanData)[k as keyof PlanData])) set[k] = v;
    if (!Object.keys(set).length) return this.more;
    if (this.was) return [...this.more, { op: 'update', id: this.record!.id, set, ifRev: this.record!.rev }];
    this.keepPast();
    if (this.record) return [...this.more, { op: 'update', id: this.record.id, set: { ...this.p, deleted: null }, ifRev: this.record.rev }];
    return [...this.more, { op: 'create', record: { id: 'plan', kind: 'plan', ...this.p } as NewRecord }];
  }

  done(type: string, label: string, more: Partial<Edit> = {}): Edit | Refused {
    const ops = this.ops();
    return ops.length ? { ok: true, type, label, ops, ...more } : no('nothing');
  }
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayName = (day: string) => DAYS[weekdayOf(day)];
const named = (i: PlannedItem) => i.routine?.name ?? (i.sport![0].toUpperCase() + i.sport!.slice(1));
const settled = (i: PlannedItem | undefined) => !!i && (i.state === 'now' || i.state === 'done' || i.state === 'instead');

// ── setting, skipping, adding ────────────────────────────

/** What a day's main workout is: just that date, or that weekday every week. `routineId: null` is no lifting. */
export function setDay(records: AnyRecord[], o: { today: string; day: string; routineId: string | null; scope: Scope }): Edit | Refused {
  if (o.day < o.today) return no('past');
  const d = new Draft(records, o.today);
  if (o.scope === 'once' && d.paused(o.day)) return no('paused');
  const routine = o.routineId ? d.l.routines.get(o.routineId) : null;
  if (routine === undefined) return no('missing');
  const says = routine ? routine.name : 'no lifting';
  if (o.scope === 'weekly') {
    if (d.p.mode !== 'weekly') return no('rotation');
    if (routine?.oneOff) return no('missing');
    const wd = weekdayOf(o.day);
    const first = addDays(o.today, (wd - weekdayOf(o.today) + 7) % 7);
    const today = d.item(first, 'main');
    d.keepPast();
    d.p.weekly[wd] = o.routineId;
    d.p.overrides = d.p.overrides.filter((x) => x.date !== o.day);
    d.p.cleared = d.p.cleared.filter((x) => x !== o.day);
    if (deepEqual({ ...d.p, earlier: 0 }, d.l.plan && { ...d.l.plan, earlier: 0 })) return no('nothing');
    // today's is done or under way: today keeps it, the new week starts next time
    const kept = settled(today) && today!.state !== 'instead';
    if (kept) d.place(first, { routine: today!.routine!, origin: today!.originDay });
    return d.done('plan.set', `Every ${dayName(o.day)}: ${says}`, { startsOn: kept ? addDays(first, 7) : first });
  }
  const was = d.item(o.day, 'main');
  if (settled(was) && was!.state !== 'instead') return no('done');
  if (was && routine && was.routine!.id === routine.id) return no('nothing');
  d.place(o.day, routine && { routine });
  if (!routine) d.p.extras = d.p.extras.filter((x) => !(x.date === o.day && x.routineId));
  return d.done('plan.set', `${dayName(o.day)} ${o.day}: ${says}`, was ? { displaced: { routineId: baseId(was.routine!) } } : {});
}

/**
 * "Legs today instead of Pull": when Legs is planned in the week after, the two trade days and `displaced.to` says where
 * Pull went; otherwise Pull is off that day.
 */
export function doInstead(records: AnyRecord[], o: { today: string; day: string; routineId: string }): Edit | Refused {
  if (o.day < o.today) return no('past');
  const d = new Draft(records, o.today);
  const routine = d.l.routines.get(o.routineId);
  if (!routine) return no('missing');
  if (d.paused(o.day)) return no('paused');
  const was = d.item(o.day, 'main');
  if (was && baseId(was.routine!) === baseId(routine)) return no('nothing');
  if (settled(was) && was!.state !== 'instead') return no('done');
  const next = Array.from({ length: 7 }, (_, i) => addDays(o.day, i + 1)).find((x) => { const m = d.item(x, 'main'); return m && baseId(m.routine!) === baseId(routine); });
  if (next) { if (was) d.swap(o.day, next); else { const m = d.main(next)!; d.leave(next); d.place(o.day, { routine: m.routine, origin: m.origin ?? next }); d.promote(next); } }
  else d.place(o.day, { routine });
  return d.done('plan.instead', `${routine.name} on ${dayName(o.day)}${was ? ` instead of ${named(was)}` : ''}`, was ? { displaced: { routineId: baseId(was.routine!), ...(next ? { to: next } : {}) } } : {});
}

function takeOff(d: Draft, i: PlannedItem) {
  if (i.key === 'main') { d.place(i.day, null); d.promote(i.day); }
  else if (i.key.startsWith('sport:')) d.p.sportOff.push({ date: i.day, type: i.sport! });
  else d.p.extras = d.p.extras.filter((x) => x.id !== i.key);
}

/** One planned session is off, on its day only. A day that has passed is `didNotTrain`. */
export function skip(records: AnyRecord[], o: { today: string; day: string; key: string }): Edit | Refused {
  if (o.day < o.today) return no('past');
  const d = new Draft(records, o.today);
  const i = d.item(o.day, o.key);
  if (!i) return no('notPlanned');
  if (settled(i)) return no('done');
  takeOff(d, i);
  return d.done('plan.skip', `Skipped ${named(i)} on ${dayName(o.day)} ${o.day}`);
}

/** "I didn't train that day": what was planned and not logged is answered, so nothing asks about it again. */
export function didNotTrain(records: AnyRecord[], o: { today: string; day: string }): Edit | Refused {
  const d = new Draft(records, o.today);
  const p = d.day(o.day);
  if (o.day > o.today || !p.items.some((i) => i.state === 'notLogged' || i.state === 'planned')) return no('nothing');
  d.p.notTrained.push(o.day);
  return d.done('plan.notTrained', `No training on ${dayName(o.day)} ${o.day}`);
}

/**
 * A break: nothing is planned from a day to another, or until they are back (no `to`), lifting and sport alike. It may have
 * started days ago ("ill since Monday"), and nothing is asked about those days. The plan under it is kept as it was.
 */
export function pause(records: AnyRecord[], o: { today: string; from: string; to?: string; reason?: PauseReason }): Edit | Refused {
  if (o.to && (o.to < o.from || o.to < o.today)) return no('past');
  const d = new Draft(records, o.today);
  const end = o.to ?? '9999-12-31';
  // breaks that overlap become this one
  d.p.pauses = [...d.p.pauses.filter((x) => (x.to ?? '9999-12-31') < o.from || x.from > end), { id: newId('pz'), from: o.from, ...(o.to ? { to: o.to } : {}), ...(o.reason ? { reason: o.reason } : {}) }].sort((a, b) => (a.from < b.from ? -1 : 1));
  return d.done('plan.pause', `Break from ${o.from}${o.to ? ` to ${o.to}` : ''}${o.reason ? ` (${o.reason})` : ''}`);
}

/** Back from a break: the plan counts again from `day` (today). A break that had not started is taken away. */
export function resume(records: AnyRecord[], o: { today: string; day?: string }): Edit | Refused {
  const day = o.day ?? o.today;
  const d = new Draft(records, o.today);
  const p = pauseOn(d.p.pauses, day) ?? d.p.pauses.find((x) => x.from > day);
  if (!p) return no('nothing');
  d.p.pauses = d.p.pauses.flatMap((x) => (x !== p ? [x] : x.from >= day ? [] : [{ ...x, to: addDays(day, -1) }]));
  return d.done('plan.resume', `Back from ${day}`);
}

/** One more session on a day, beside what is there: a workout, or a sport. On a free day a workout is simply that day's. */
export function addExtra(records: AnyRecord[], o: { today: string; day: string; routineId?: string; sport?: ActivityType; time?: string }): Edit | Refused {
  if (o.day < o.today) return no('past');
  if (o.time !== undefined && !isClock(o.time)) return no('badTime');
  const d = new Draft(records, o.today);
  if (d.paused(o.day)) return no('paused');
  const items = d.day(o.day).items;
  if (o.routineId) {
    const routine = d.l.routines.get(o.routineId);
    if (!routine) return no('missing');
    if (items.some((i) => i.routine && baseId(i.routine) === baseId(routine) && !settled(i))) return no('already');
    if (items.some((i) => i.key === 'main')) d.p.extras.push({ id: newId('px'), date: o.day, routineId: routine.id });
    else d.place(o.day, { routine });
    return d.done('plan.extra', `Added ${routine.name} on ${dayName(o.day)} ${o.day}`);
  }
  if (!o.sport) return no('missing');
  if (items.some((i) => i.sport === o.sport && !settled(i) && i.time === o.time)) return no('already');
  const wd = weekdayOf(o.day);
  const off = d.p.sportOff.some((x) => x.date === o.day && x.type === o.sport);
  const usual = d.p.sportTimes[wd]?.[o.sport];
  // skipped, and now on again: the week's own one comes back
  if (off && (o.time === undefined || o.time === usual) && !d.p.extras.some((x) => x.activity === o.sport && x.originDate === o.day)) d.p.sportOff = d.p.sportOff.filter((x) => !(x.date === o.day && x.type === o.sport));
  else d.p.extras.push({ id: newId('px'), date: o.day, activity: o.sport, ...(o.time ? { time: o.time } : {}) });
  return d.done('plan.extra', `Added ${o.sport} on ${dayName(o.day)} ${o.day}`);
}

// ── moving ───────────────────────────────────────────────

/**
 * Move a session to another day: this once, or every week. A day that already has a workout answers `taken` with the
 * choices; call again with one. A sport shares the day with a workout unless `swap` is asked for (the two days then trade
 * workouts). A weekly move never doubles or loses this week's session: once this week's is done, or its new day has
 * passed, this week stays as it is and `startsOn` is next week.
 */
export function move(records: AnyRecord[], o: { today: string; day: string; key: string; to: string; scope: Scope; clash?: Clash }): Edit | Refused {
  if (o.scope === 'once' && o.to < o.today) return no('past');
  // every week: the date only names the weekday, one earlier this week is that weekday from next week on
  const to = o.to < o.today ? addDays(o.to, 7 * Math.ceil(diffDays(o.today, o.to) / 7)) : o.to;
  const d = new Draft(records, o.today);
  const i = d.item(o.day, o.key);
  if (!i) return no('notPlanned');
  if (o.scope === 'once' && d.paused(to)) return no('paused');
  return i.kind === 'sport' ? moveSport(d, i, { ...o, to }) : o.scope === 'weekly' ? moveLiftWeekly(d, i, { ...o, to }) : moveLift(d, i, { ...o, to });
}

function moveLift(d: Draft, i: PlannedItem, o: { to: string; clash?: Clash }): Edit | Refused {
  if (settled(i)) return no('done');
  if (i.day === o.to) return no('nothing');
  const there = d.item(o.to, 'main');
  if (there && baseId(there.routine!) === baseId(i.routine!) && !settled(there)) return no('already', { by: there });
  // a workout already done there keeps its day: the moved one comes beside it
  const clash = there ? (settled(there) ? 'both' : o.clash) : undefined;
  // nothing can go to a day that has passed, so one from there has no day to trade
  const passed = i.day < d.today;
  if (there && (!clash || (clash === 'swap' && passed))) return no('taken', { choices: passed ? ['both', 'replace'] : ['swap', 'both', 'replace'], by: there });
  const lift: Lift = { routine: i.routine!, origin: i.originDay ?? i.day };
  if (clash === 'swap' && i.key === 'main') d.swap(i.day, o.to);
  else {
    const other = d.main(o.to);
    if (i.key === 'main') d.leave(i.day);
    else d.p.extras = d.p.extras.filter((x) => x.id !== i.key);
    if (clash === 'both') d.beside(o.to, lift);
    else {
      d.place(o.to, lift);
      if (clash === 'swap' && other) { const back = { routine: other.routine, origin: other.origin ?? o.to }; if (d.main(i.day)) d.beside(i.day, back); else d.place(i.day, back); }
    }
    d.promote(i.day);
  }
  const traded = clash === 'swap' ? { displaced: { routineId: baseId(there!.routine!), to: i.day } } : clash === 'replace' ? { displaced: { routineId: baseId(there!.routine!) } } : {};
  const shares = d.day(o.to).items.filter((x) => x.kind === 'sport' || (clash === 'both' && x.key === 'main'));
  return d.done('plan.move', `Moved ${named(i)} from ${dayName(i.day)} to ${dayName(o.to)} ${o.to}`, { ...traded, ...(shares.length ? { shares } : {}) });
}

/** The date of a weekday in the week a day is in. */
const inWeekOf = (d: Draft, day: string, wd: number) => { const start = startOfWeek(day, d.l.weekStart); return addDays(start, (wd - weekdayOf(start) + 7) % 7); };

/**
 * Weeks after this one that already have changes of their own, when `id` goes from weekday `a` to `b` every week (and
 * `other` back from `b` to `a`): what stands on its usual day follows, what was moved, skipped or put there once stays.
 * Call before the repeating week changes, and the answer after it.
 */
function laterWeeks(d: Draft, id: string, a: number, b: number, other: string | null): () => void {
  const from = addDays(startOfWeek(d.today, d.l.weekStart), 7);
  const touched = [...d.p.overrides.flatMap((o) => [o.date, o.originDate]), ...d.p.cleared, ...d.p.extras.flatMap((x) => (x.routineId ? [x.date, x.originDate] : []))].filter((x): x is string => !!x && x >= from);
  const weeks = [...new Set(touched.map((x) => startOfWeek(x, d.l.weekStart)))].map((w) => {
    const A = inWeekOf(d, w, a), B = inWeekOf(d, w, b);
    return { A, B, x: d.main(A), y: d.main(B) };
  });
  return () => {
    for (const { A, B, x, y } of weeks) {
      const home = (l: Lift | null, own: string | null) => !!l && !l.origin && baseId(l.routine) === own;
      const goes = home(x, id), comes = home(y, other);
      const base = (r?: string) => { const k = r ? d.l.routines.get(r) : undefined; return k && baseId(k); };
      const again = <T extends { originDate?: string; routineId?: string }>(o: T): T =>
        (o.originDate === A && base(o.routineId) === id ? { ...o, originDate: B } : other && o.originDate === B && base(o.routineId) === other ? { ...o, originDate: A } : o);
      d.p.overrides = d.p.overrides.map(again);
      d.p.extras = d.p.extras.map(again);
      const put = (day: string, lifts: (Lift | null)[]) => {
        const [first, ...rest] = lifts.flatMap((l) => (l ? [{ routine: l.routine, origin: again({ routineId: l.routine.id, originDate: l.origin }).originDate }] : []));
        d.place(day, first ?? null);
        for (const l of rest) d.beside(day, l, true);
      };
      put(A, [goes ? null : x, comes ? y : null]);
      put(B, [comes ? null : y, goes ? x : null]);
    }
  };
}

function moveLiftWeekly(d: Draft, i: PlannedItem, o: { to: string; clash?: Clash }, type = 'plan.move'): Edit | Refused {
  if (d.p.mode !== 'weekly') return no('rotation');
  const base = baseId(i.routine!);
  const home = i.originDay ?? i.day;
  const b = weekdayOf(o.to);
  // standing on a day that isn't its weekday now (put there once, or from before the week changed): its nearest one is
  // what moves. With none at all, this gives it one.
  const gap = (wd: number) => { const n = (wd - weekdayOf(home) + 7) % 7; return Math.min(n, 7 - n); };
  const a = [0, 1, 2, 3, 4, 5, 6].filter((wd) => d.p.weekly[wd] === base).sort((x, y) => gap(x) - gap(y))[0] ?? weekdayOf(home);
  const inWeek = d.p.weekly[a] === base;
  if (d.p.weekly[b] === base) return no('already');
  const otherId = d.p.weekly[b] && d.l.routines.has(d.p.weekly[b]!) ? d.p.weekly[b]! : null;
  if (otherId && !(o.clash === 'replace' || (o.clash === 'swap' && inWeek))) return no('taken', { choices: inWeek ? ['swap', 'replace'] : ['replace'], by: { key: 'main', day: o.to, kind: 'lift', routine: d.l.routines.get(otherId)!, from: 'week', state: 'planned' } });
  const swap = !!otherId && o.clash === 'swap' && inWeek;
  const dA = d.thisWeek(a), dB = d.thisWeek(b);

  // this week, before the change: where this week's session of it stands, and what its new day holds
  const from = startOfWeek(d.today, d.l.weekStart);
  const soon = Array.from({ length: 14 }, (_, n) => d.day(addDays(from, n)).items).flat();
  const thisOne = i.day >= from && home < addDays(from, 7) ? soon.find((x) => x.day === i.day && x.key === i.key) : undefined;
  const occ = thisOne ?? soon.find((x) => x.routine && baseId(x.routine) === base && (x.originDay ?? x.day) === dA);
  const thereNow = d.item(dB, 'main');
  const ownThere = !thereNow ? !otherId : thereNow.from === 'week' && baseId(thereNow.routine!) === otherId;
  const oldNow = d.item(dA, 'main');
  const oldIsIt = !oldNow || oldNow === occ || (oldNow.day === occ?.day && oldNow.key === occ.key);
  // moved once this week already, and it isn't that one being moved now: this week stays as arranged
  const asked = !!occ && (occ.day === dA || !!thisOne);
  const now = dB >= d.today && asked && !settled(occ) && (ownThere || occ.day === dB) && !settled(thereNow) && (!swap || (dA >= d.today && oldIsIt));
  const pinned = inWeek ? [dA, dB].filter((x) => x >= d.today).map((x) => [x, d.main(x)] as const) : [];

  const follow = inWeek ? laterWeeks(d, base, a, b, swap ? otherId : null) : null;
  d.keepPast();
  d.p.weekly[b] = base;
  if (inWeek) d.p.weekly[a] = swap ? otherId : null;
  follow?.();
  // looked at in a later week, where it was already moved once: that one goes to its new day too
  if (inWeek && i.originDay && home >= addDays(from, 7)) {
    const day = inWeekOf(d, home, b);
    if (i.key !== 'main') { d.p.extras = d.p.extras.filter((x) => x.id !== i.key); if (day === i.day) d.leave(day); } else if (day !== i.day) { d.leave(i.day); d.promote(i.day); }
    if (d.main(day)) { if (day !== i.day || i.key !== 'main') d.beside(day, { routine: i.routine! }, true); } else d.place(day, { routine: i.routine! });
  }
  const plain = (day: string) => { d.p.overrides = d.p.overrides.filter((x) => x.date !== day); d.p.cleared = d.p.cleared.filter((x) => x !== day); };
  if (inWeek && now) {
    if (occ!.key !== 'main') d.p.extras = d.p.extras.filter((x) => x.id !== occ!.key);
    else if (occ!.day !== dA) { d.leave(occ!.day); d.promote(occ!.day); }
    // its old day: free now (one that has passed has nothing left open), or the other one's
    if (oldIsIt) { if (dA < d.today || !swap) { d.place(dA, null); d.promote(dA); } else plain(dA); }
    else if (dA >= d.today) { const lift = pinned.find(([day]) => day === dA)![1]!; d.place(dA, { routine: lift.routine, origin: lift.origin }); }
    plain(dB);
    d.place(dB, { routine: occ!.routine! });
  } else if (inWeek) {
    for (const [day, lift] of pinned) {
      const left = i.key === 'main' && day === i.day && home >= addDays(from, 7);
      d.place(day, lift && !left ? { routine: lift.routine, origin: lift.origin } : null);
      if (left) d.promote(day);
    }
  } else {
    if (i.key === 'main') { d.leave(i.day); d.promote(i.day); } else d.p.extras = d.p.extras.filter((x) => x.id !== i.key);
    if (!d.p.overrides.some((x) => x.date === o.to)) plain(o.to);
  }
  const startsOn = !inWeek ? o.to : now ? dB : addDays(dB, 7);
  return d.done(type, `${named(i)}: ${DAYS[b]}s instead of ${DAYS[a]}s`, { startsOn, ...(otherId ? { displaced: { routineId: otherId, ...(swap ? { to: inWeekOf(d, startsOn, a) } : {}) } } : {}) });
}

function moveSport(d: Draft, i: PlannedItem, o: { to: string; scope: Scope; clash?: Clash }): Edit | Refused {
  const sport = i.sport!;
  const home = i.originDay ?? i.day;
  if (o.clash === 'swap' && o.scope === 'weekly' && d.p.mode !== 'weekly') return no('rotation');
  const offOn = (day: string) => { if (!d.p.sportOff.some((x) => x.date === day && x.type === sport)) d.p.sportOff.push({ date: day, type: sport }); };
  const onAgain = (day: string) => { d.p.sportOff = d.p.sportOff.filter((x) => !(x.date === day && x.type === sport)); };
  const shares = () => { const xs = d.day(o.to).items.filter((x) => x.kind === 'lift'); return xs.length ? { shares: xs } : {}; };
  const isExtra = !i.key.startsWith('sport:');
  if (o.scope === 'once') {
    if (settled(i)) return no('done');
    if (i.day === o.to) return no('nothing');
    if (o.clash === 'swap' && i.day < d.today) return no('past');
    if (d.day(o.to).items.some((x) => x.sport === sport && !settled(x))) return no('already');
    if (isExtra) d.p.extras = d.p.extras.filter((x) => x.id !== i.key); else offOn(i.day);
    const usual = d.p.sportTimes[weekdayOf(o.to)]?.[sport];
    if (o.to === home && (d.p.activities[weekdayOf(home)] ?? []).includes(sport) && i.time === usual) onAgain(home);
    else d.p.extras.push({ id: newId('px'), date: o.to, activity: sport, ...(i.time ? { time: i.time } : {}), ...(i.from === 'extra' ? {} : { originDate: home }) });
    let displaced: Edit['displaced'];
    if (o.clash === 'swap') {
      const x = d.item(i.day, 'main'), y = d.item(o.to, 'main');
      if (settled(x) || settled(y)) return no('done');
      if (x || y) { d.swap(i.day, o.to); if (y) displaced = { routineId: baseId(y.routine!), to: i.day }; }
    }
    return d.done('plan.move', `Moved ${sport} from ${dayName(i.day)} to ${dayName(o.to)} ${o.to}`, { ...shares(), ...(displaced ? { displaced } : {}) });
  }

  const a = weekdayOf(home), b = weekdayOf(o.to);
  const inWeek = (d.p.activities[a] ?? []).includes(sport);
  if ((d.p.activities[b] ?? []).includes(sport)) return no('already');
  const dA = d.thisWeek(a), dB = d.thisWeek(b), from = startOfWeek(d.today, d.l.weekStart);
  const occ = Array.from({ length: 14 }, (_, n) => d.day(addDays(from, n)).items).flat().find((x) => x.sport === sport && x.from !== 'extra' && (x.originDay ?? x.day) === dA);
  const now = dB >= d.today && !!occ && !settled(occ);
  const usual = d.p.sportTimes[a]?.[sport] ?? i.time;
  d.keepPast();
  if (inWeek) {
    d.p.activities[a] = d.p.activities[a].filter((x) => x !== sport);
    if (!d.p.activities[a].length) delete d.p.activities[a];
    if (d.p.sportTimes[a]) { delete d.p.sportTimes[a][sport]; if (!Object.keys(d.p.sportTimes[a]).length) delete d.p.sportTimes[a]; }
  }
  d.p.activities[b] = [...(d.p.activities[b] ?? []), sport];
  if (usual) d.p.sportTimes[b] = { ...d.p.sportTimes[b], [sport]: usual };
  // later weeks where it was moved or skipped once: still so, now counted from its new day
  const next = addDays(from, 7);
  if (inWeek) {
    const toB = (day: string | undefined) => (day && day >= next && weekdayOf(day) === a ? inWeekOf(d, day, b) : day);
    d.p.sportOff = d.p.sportOff.map((x) => (x.type === sport ? { ...x, date: toB(x.date)! } : x));
    d.p.extras = d.p.extras.map((x) => (x.activity === sport && x.originDate ? { ...x, originDate: toB(x.originDate)! } : x));
    // moved once onto what is now its day: nothing left to note
    const settledIn = d.p.extras.filter((x) => x.activity === sport && x.date >= next && x.originDate === x.date && weekdayOf(x.date) === b && x.time === usual);
    d.p.extras = d.p.extras.filter((x) => !settledIn.includes(x));
    for (const x of settledIn) onAgain(x.date);
    if (i.day >= next && isExtra) { d.p.extras = d.p.extras.filter((x) => x.id !== i.key); onAgain(inWeekOf(d, home, b)); }
  }
  const isKeyed = occ && !occ.key.startsWith('sport:');
  if (!inWeek) { if (isExtra) d.p.extras = d.p.extras.filter((x) => x.id !== i.key); onAgain(o.to); }
  else if (now) {
    if (isKeyed) d.p.extras = d.p.extras.filter((x) => x.id !== occ!.key);
    if (dA < d.today) offOn(dA); else onAgain(dA);
    onAgain(dB);
  } else {
    // this week keeps the day it had
    if (dB >= d.today) offOn(dB);
    if (occ && !isKeyed && occ.day >= d.today) d.p.extras.push({ id: newId('px'), date: occ.day, activity: sport, ...(occ.time ? { time: occ.time } : {}), originDate: occ.day });
  }
  const label = `${sport[0].toUpperCase() + sport.slice(1)}: ${DAYS[b]}s instead of ${DAYS[a]}s`;
  const startsOn = !inWeek ? o.to : now ? dB : addDays(dB, 7);
  if (o.clash === 'swap') {
    const lift = d.p.weekly[b] ? { wd: b, to: a } : d.p.weekly[a] ? { wd: a, to: b } : null;
    if (lift && d.l.routines.has(d.p.weekly[lift.wd]!)) {
      const r = moveLiftWeekly(d, { key: 'main', day: inWeekOf(d, o.to, lift.wd), kind: 'lift', routine: d.l.routines.get(d.p.weekly[lift.wd]!)!, from: 'week', state: 'planned' }, { to: inWeekOf(d, o.to, lift.to), clash: 'swap' });
      return r.ok ? { ...r, label, startsOn } : r;
    }
  }
  return d.done('plan.move', label, { startsOn, ...shares() });
}

/** Two days trade their main workouts (one of them may be free); their sports stay where they are. */
export function swapDays(records: AnyRecord[], o: { today: string; a: string; b: string; scope: Scope }): Edit | Refused {
  if (o.a < o.today || o.b < o.today) return no('past');
  if (o.a === o.b) return no('nothing');
  const d = new Draft(records, o.today);
  if (d.paused(o.a) || d.paused(o.b)) return no('paused');
  const x = d.item(o.a, 'main'), y = d.item(o.b, 'main');
  if (!x && !y) return no('notPlanned');
  if (settled(x) || settled(y)) return no('done');
  if (o.scope === 'weekly') return x ? moveLiftWeekly(d, x, { to: o.b, clash: 'swap' }, 'plan.swap') : moveLiftWeekly(d, y!, { to: o.a, clash: 'swap' }, 'plan.swap');
  if (x && y && x.routine!.id === y.routine!.id) return no('nothing');
  d.swap(o.a, o.b);
  return d.done('plan.swap', `Swapped ${dayName(o.a)} ${o.a} and ${dayName(o.b)} ${o.b}`);
}

// ── sports, rotation, the whole week ─────────────────────

/** A sport on a weekday, every week: on (with its usual time, if any) or off. */
export function setSport(records: AnyRecord[], o: { today: string; weekday: number; sport: ActivityType; on: boolean; time?: string | null }): Edit | Refused {
  if (o.time && !isClock(o.time)) return no('badTime');
  const d = new Draft(records, o.today);
  const had = d.p.activities[o.weekday] ?? [];
  const was = d.p.sportTimes[o.weekday]?.[o.sport];
  const time = o.on ? (o.time === undefined ? was : o.time ?? undefined) : undefined;
  if (had.includes(o.sport) === o.on && time === was) return no('nothing');
  if (had.includes(o.sport) !== o.on) {
    d.keepPast();
    const next = o.on ? [...had, o.sport] : had.filter((x) => x !== o.sport);
    if (next.length) d.p.activities[o.weekday] = next; else delete d.p.activities[o.weekday];
  }
  const { [o.sport]: _old, ...rest } = d.p.sportTimes[o.weekday] ?? {};
  const times = time ? { ...rest, [o.sport]: time } : rest;
  if (Object.keys(times).length) d.p.sportTimes[o.weekday] = times; else delete d.p.sportTimes[o.weekday];
  return d.done('plan.sport', `${o.sport} on ${DAYS[o.weekday]}s: ${o.on ? time ?? 'on' : 'off'}`);
}

/** When a sport starts: that date only, or every week. `time: null` takes the time off. */
export function setSportTime(records: AnyRecord[], o: { today: string; day: string; key: string; time: string | null; scope: Scope }): Edit | Refused {
  if (o.time !== null && !isClock(o.time)) return no('badTime');
  if (o.day < o.today) return no('past');
  const d = new Draft(records, o.today);
  const i = d.item(o.day, o.key);
  if (!i || i.kind !== 'sport') return no('notPlanned');
  const time = o.time ?? undefined;
  const says = `${i.sport} on ${dayName(o.day)}${o.scope === 'weekly' ? 's' : ` ${o.day}`} at ${time ?? 'no set time'}`;
  const home = weekdayOf(i.originDay ?? i.day);
  if (o.scope === 'weekly' && (d.p.activities[home] ?? []).includes(i.sport!)) {
    const { [i.sport!]: _old, ...rest } = d.p.sportTimes[home] ?? {};
    const times = time ? { ...rest, [i.sport!]: time } : rest;
    if (Object.keys(times).length) d.p.sportTimes[home] = times; else delete d.p.sportTimes[home];
    // this date had a time of its own: it follows the week again
    const own = d.p.extras.find((x) => x.id === i.key);
    if (own && own.originDate === own.date) { d.p.extras = d.p.extras.filter((x) => x !== own); d.p.sportOff = d.p.sportOff.filter((x) => !(x.date === o.day && x.type === i.sport)); }
    else if (own) d.p.extras = d.p.extras.map((x) => (x === own ? { id: x.id, date: x.date, activity: x.activity, ...(time ? { time } : {}), ...(x.originDate ? { originDate: x.originDate } : {}) } : x));
    return d.done('plan.time', says);
  }
  if (i.time === time) return no('nothing');
  if (i.key.startsWith('sport:')) {
    d.p.sportOff.push({ date: o.day, type: i.sport! });
    d.p.extras.push({ id: newId('px'), date: o.day, activity: i.sport!, ...(time ? { time } : {}), originDate: o.day });
  } else d.p.extras = d.p.extras.map((x) => { if (x.id !== i.key) return x; const { time: _t, ...rest } = x; return time ? { ...rest, time } : rest; });
  return d.done('plan.time', says);
}

/** Train the routines in turn, on any day: next is the one after the last one done. `next` is its place in `order`. */
export function setRotation(records: AnyRecord[], o: { today: string; now: number; order: string[]; next?: number; perWeek?: number }): Edit | Refused {
  const d = new Draft(records, o.today);
  if (!o.order.length) return no('empty');
  if (o.order.some((id) => !d.l.routines.has(id) || d.l.routines.get(id)!.oneOff)) return no('missing');
  if (d.p.mode !== 'rotation') d.keepPast();
  d.p.mode = 'rotation';
  d.p.rotation = { order: [...o.order], pointer: Math.min(Math.max(0, Math.round(o.next ?? 0)), o.order.length - 1), perWeek: Math.min(7, Math.max(1, Math.round(o.perWeek ?? d.p.rotation.perWeek))), since: o.now };
  return d.done('plan.rotation', `Rotation: ${o.order.map((id) => d.l.routines.get(id)!.name).join(', ')}`);
}

/** Set the whole repeating week in one go (the starter plan, or back from a rotation). Fields left out stay. */
export function setWeek(records: AnyRecord[], o: { today: string; weekly?: Record<number, string | null>; activities?: Plan['activities']; sportTimes?: Plan['sportTimes'] }, d = new Draft(records, o.today)): Edit | Refused {
  if (Object.values(o.weekly ?? {}).some((id) => id && !d.l.routines.has(id))) return no('missing');
  const next = { mode: 'weekly' as const, weekly: { ...d.p.weekly, ...o.weekly }, activities: o.activities ?? d.p.activities, sportTimes: o.sportTimes ?? d.p.sportTimes };
  if (deepEqual(next, { mode: d.p.mode, weekly: d.p.weekly, activities: d.p.activities, sportTimes: d.p.sportTimes })) return no('nothing');
  d.keepPast();
  Object.assign(d.p, structuredClone(next));
  return d.done('plan.week', 'Set the week');
}
