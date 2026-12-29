/**
 * The week: what is planned on a day, whether it was done, and every way to change it. No screens and no storage: reading
 * functions answer from the records, and each change returns the operations for ONE action (so it has Undo) or says why it
 * can't be done. A design shows a change before the tap by reading the week again from `after(records, change)`.
 *
 * A day has at most one main workout, any number of extra sessions, and its sports. Rules in plain words: docs/week.md.
 */
import type { Activity, ActivityType, AnyRecord, EarlierWeek, Pause, PauseReason, Plan, PlanExtra, Routine, Session } from './model';
import { dayOfRecord, lightOnly, practicesOf } from './log';
import { kindOf } from './parse/sport';
import { planOps, type NewRecord, type Op } from './plan';
import { addDays, dayKeyAt, deviceTz, diffDays, isClock, startOfWeek, wallClock, weekdayOf } from './time';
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

/** The records as they would be after a change, for showing it before the tap (`today`: as of that day). Nothing is saved. */
export function after(records: AnyRecord[], edit: Pick<Edit, 'ops'>, today?: string): AnyRecord[] {
  const byId = new Map(records.map((r) => [r.id, r]));
  const at = today ? { now: Date.parse(`${today}T12:00:00Z`), tz: 'UTC' } : { now: Date.now(), tz: deviceTz() };
  const { next } = planOps(edit.ops, byId as never, { actionId: 'preview', source: 'tap', ...at });
  for (const [id, r] of next) byId.set(id, r as unknown as AnyRecord);
  return [...byId.values()];
}

// ── reading ──────────────────────────────────────────────

/** The routine a one-day copy stands for; any other routine is itself. */
export const baseId = (r: Routine) => r.basedOn ?? r.id;

type PlanData = Pick<Plan, 'mode' | 'weekly' | 'rotation' | 'overrides' | 'cleared' | 'activities'> & Required<Pick<Plan, 'extras' | 'sportOff' | 'sportTimes' | 'pauses' | 'earlier' | 'notTrained' | 'apart'>>;

interface Look { routines: Map<string, Routine>;
  /** deleted ones, and the day they went: days before it still had them */
  gone: Map<string, { routine: Routine; day: string }>;
  sessions: Session[]; activities: Activity[];
  /** the same by the day they count on */
  byDay: () => Map<string, { sessions: Session[]; activities: Activity[] }>; plan: PlanData | null; planAt: number; planFrom: string; dayStart: number; weekStart: 0 | 1 }

const dataOf = (p: Plan): PlanData => ({ mode: p.mode, weekly: p.weekly, rotation: p.rotation, overrides: p.overrides, cleared: p.cleared, activities: p.activities,
  extras: p.extras ?? [], sportOff: p.sportOff ?? [], sportTimes: p.sportTimes ?? {}, pauses: p.pauses ?? [], earlier: p.earlier ?? [], notTrained: p.notTrained ?? [], apart: p.apart ?? [] });

function splitDays(l: Look): ReturnType<Look['byDay']> {
  const days: ReturnType<Look['byDay']> = new Map(), on = (day: string) => days.get(day) ?? days.set(day, { sessions: [], activities: [] }).get(day)!;
  for (const s of l.sessions) on(sessionDay(s, l.dayStart)).sessions.push(s);
  for (const a of l.activities) on(dayOfRecord(a, l.dayStart)).activities.push(a);
  return days;
}

function look(records: AnyRecord[]): Look {
  const out: Look = { routines: new Map(), gone: new Map(), sessions: [], activities: [], byDay: () => (days ??= splitDays(out)), plan: null, planAt: 0, planFrom: '', dayStart: 0, weekStart: 1 };
  let plan: Plan | undefined, days: ReturnType<Look['byDay']> | undefined;
  for (const r of records) {
    if (r.deleted) continue;
    if (r.kind === 'routine') out.routines.set(r.id, r);
    else if (r.kind === 'session') out.sessions.push(r);
    else if (r.kind === 'activity') out.activities.push(r);
    else if (r.kind === 'plan') plan ??= r;
    else if (r.kind === 'settings') { out.dayStart = r.dayStartHour ?? 0; out.weekStart = r.weekStart ?? 1; }
  }
  if (!plan) return out;
  for (const r of records) if (r.kind === 'routine' && r.deleted) out.gone.set(r.id, { routine: r, day: dayKeyAt(r.deleted.at, r.tz, out.dayStart) });
  const p = dataOf(plan);
  out.planAt = plan.at ?? 0;
  // days before there was a plan had none: nothing on them was ever planned here
  if (plan.createdAt) out.planFrom = dayKeyAt(plan.createdAt, plan.tz, out.dayStart);
  // an older plan's place in its rotation counted only the routines still there
  if (p.rotation.since === undefined) p.rotation = { ...p.rotation, order: p.rotation.order.filter((id) => out.routines.has(id)) };
  out.plan = withLoose(p, out.routines);
  return out;
}

/** A workout made for one day, which no plan pointed at then: it is that day's, before anything else (of two, the first). */
function withLoose(p: PlanData, routines: Look['routines']): PlanData {
  const had = (day: string) => p.overrides.some((o) => { const r = o.date === day ? routines.get(o.routineId) : undefined; return r?.oneOff === day && !r.basedOn; });
  const loose = new Map([...routines.values()].flatMap((r) => (r.oneOff && !r.basedOn && !had(r.oneOff) && !p.overrides.some((o) => o.routineId === r.id) && !p.extras.some((x) => x.routineId === r.id) ? [[r.oneOff, r.id] as const] : [])).reverse());
  return loose.size ? { ...p, overrides: [...p.overrides.filter((o) => !loose.has(o.date)), ...[...loose].map(([date, routineId]) => ({ date, routineId }))], cleared: p.cleared.filter((d) => !loose.has(d)) } : p;
}

/** A routine as a day had it: one deleted since is still what the days before had. */
const routineOf = (l: Look, id: string | null | undefined, day: string): Routine | undefined => {
  const gone = id ? l.gone.get(id) : undefined;
  return id ? l.routines.get(id) ?? (gone && day < gone.day ? gone.routine : undefined) : undefined;
};

type Week = Pick<Plan, 'mode' | 'weekly' | 'activities' | 'sportTimes'>;
/** The repeating week that counted on a day: an earlier one for days before the last change. */
export const weekOn = (p: Week & Pick<Plan, 'earlier'>, day: string): Week => p.earlier?.find((e) => e.until >= day) ?? p;

/** The earlier weeks with the one counting now added, up to yesterday. */
function keptUntil({ mode, weekly, activities, sportTimes, earlier = [] }: Week & Pick<Plan, 'earlier'>, today: string): EarlierWeek[] {
  const until = addDays(today, -1);
  if (earlier.at(-1) && earlier.at(-1)!.until >= until) return earlier;
  return [...earlier, structuredClone({ until, mode, weekly, activities, ...(sportTimes && Object.keys(sportTimes).length ? { sportTimes } : {}) })];
}

/**
 * The plan's fields to set when an import brings a new repeating week or rotation, so past weeks keep what they had.
 * `asOf`: when the other app's `pointer` was right (its backup's time): workouts finished here since then move it on. A
 * pointer that is the same as before says nothing new (the other app never heard of those), so it keeps its older time.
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
  const end = (s: Session) => s.endedAt ?? s.at;
  let at = ((p.rotation.pointer % n) + n) % n;
  for (const s of l.sessions.filter((x) => x.state === 'finished' && !!x.routineId && end(x) > since).sort((a, b) => end(a) - end(b))) {
    const d = sessionDay(s, l.dayStart);
    if (d > day) continue;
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
  if (!p) { const routine = [...l.routines.values()].find((r) => r.oneOff === day && !r.basedOn); return routine ? { routine, from: 'set' } : null; }
  const w = weekOn(p, day);
  const set = p.overrides.find((o) => o.date === day);
  if (set) {
    const routine = routineOf(l, set.routineId, day);
    if (!routine) return null;
    const moved = set.originDate && set.originDate !== day ? set.originDate : undefined;
    return { routine, from: moved ? 'moved' : w.mode === 'weekly' && w.weekly[weekdayOf(day)] === baseId(routine) ? 'week' : 'set', ...(moved ? { originDay: moved } : {}) };
  }
  if (p.cleared.includes(day)) return null;
  if (w.mode === 'weekly') { const routine = routineOf(l, w.weekly[weekdayOf(day)], day); return routine ? { routine, from: 'week' } : null; }
  const routine = rotationOn(l, p, day);
  return routine ? { routine, from: 'rotation' } : null;
}

/** The plan as a day has it: before it was made there was no week, only what was put on that very day. */
const planOn = (l: Look, day: string, p: PlanData | null): PlanData | null =>
  (p && day < l.planFrom ? { ...p, mode: 'weekly', weekly: {}, activities: {}, earlier: [] } : p);

/** The main routine planned for a day, none in a break (a flexible rotation answers with its next one, whatever the day). */
export function routineFor(records: AnyRecord[], day: string): Routine | null {
  const l = look(records);
  return pauseOn(l.plan?.pauses, day) ? null : mainOn(l, day, planOn(l, day, l.plan))?.routine ?? null;
}

/** A flexible rotation's next one, with everything finished up to now counted (`routineFor` today is the one done today). */
export function nextInRotation(records: AnyRecord[]): Routine | null {
  const l = look(records);
  return l.plan?.mode === 'rotation' ? rotationOn(l, l.plan, '9999-12-31') : null;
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
    const routine = routineOf(l, x.routineId, day);
    if (routine) items.push({ ...extra(x), kind: 'lift', routine, ...(routine.oneOff ? { onlyToday: true } : {}) });
  }
  const wd = weekdayOf(day), w = weekOn(p, day);
  for (const sport of w.activities[wd] ?? []) {
    if (p.sportOff.some((o) => o.date === day && o.type === sport)) continue;
    const time = w.sportTimes?.[wd]?.[sport];
    items.push({ key: `sport:${sport}`, day, kind: 'sport', sport, ...(time ? { time } : {}), from: 'week', state: 'planned' });
  }
  for (const x of mine) if (x.activity) items.push({ ...extra(x), kind: 'sport', sport: x.activity });
  return items;
}

function dayOf(l: Look, day: string, today: string, plan = l.plan): DayPlan {
  const p = planOn(l, day, plan);
  const items = itemsOn(l, day, today, p);
  const here = l.byDay().get(day) ?? { sessions: [], activities: [] };
  const began = here.sessions.filter((s) => s.state !== 'planned' && s.state !== 'discarded' && (s.startedAt !== undefined || s.state === 'finished'))
    .sort((a, b) => (a.startedAt ?? a.at) - (b.startedAt ?? b.at));
  // one practice settles one planned one, also when it was typed and the watch recorded it too; a short ride settles none
  const sports = practicesOf(here.activities).filter((p) => !lightOnly(p)).map((p) => p[0]);
  const lifts = items.filter((i) => i.kind === 'lift');
  // each session is done on its own: first the workouts of the very routine, then any other settles what is left
  const take = (i: PlannedItem, s: Session | undefined, state: (s: Session) => PlannedItem['state']) => { if (!s) return; began.splice(began.indexOf(s), 1); i.state = state(s); i.by = s.id; };
  // one done before something else was planned for that day has nothing to do with it
  const free = (r: { id: string }) => !p?.apart.includes(r.id);
  for (const i of lifts) take(i, began.find((s) => free(s) && (s.routineId === i.routine!.id || s.routineId === baseId(i.routine!))), (s) => (s.state === 'active' || s.state === 'paused' ? 'now' : 'done'));
  for (const i of lifts) if (i.state === 'planned') take(i, began.find(free), () => 'instead');
  const tick = (i: PlannedItem, a: Activity | undefined) => { if (a && i.state === 'planned' && sports.includes(a)) { sports.splice(sports.indexOf(a), 1); i.state = 'done'; i.by = a.id; } };
  // the week's own practice is the same one when a change to the week set it down as today's extra
  const picked = (i: PlannedItem, a: Activity) => kindOf(a) === i.sport && !!a.plannedAs && (a.plannedAs === occurrenceId(i) || (i.from === 'week' && a.plannedAs === occurrenceId({ ...i, key: `sport:${i.sport}` })));
  for (const i of items) if (i.sport) tick(i, sports.find((a) => picked(i, a)));
  // of two runs on one day they didn't pick from, the one nearest in time to the one that was done
  const into = (h: number, min: number) => ((h - l.dayStart + 24) % 24) * 60 + min;
  const minutes = (a: Activity) => { const c = wallClock(a.startAt!, a.tz); return into(c.h, c.min); };
  for (const { i, a } of items.flatMap((i) => (i.sport && i.time ? sports.filter((a) => free(a) && kindOf(a) === i.sport && a.startAt !== undefined).map((a) => ({ i, a, gap: Math.abs(minutes(a) - into(Number(i.time!.slice(0, 2)), Number(i.time!.slice(3)))) })) : [])).sort((x, y) => x.gap - y.gap)) tick(i, a);
  for (const i of items) if (i.sport) tick(i, sports.find((a) => free(a) && kindOf(a) === i.sport));
  const said = !!p?.notTrained.includes(day);
  if (day < today || said) for (const i of items) if (i.state === 'planned') i.state = said ? 'off' : 'notLogged';
  // in a break only what was done anyway shows
  const pause = pauseOn(p?.pauses, day);
  const shown = pause ? items.filter((i) => i.state === 'done' || i.state === 'now') : items;
  const w = p && weekOn(p, day);
  const why = shown.length ? undefined : pause ? 'paused' : !w ? 'none' : w.mode === 'rotation' ? (p!.rotation.order.some((id) => routineOf(l, id, day)) ? 'open' : 'none')
    : Object.values(w.weekly).some((id) => routineOf(l, id, day)) || Object.values(w.activities).some((x) => x.length) ? 'rest' : 'none';
  const has = (s: PlannedItem['state']) => shown.some((i) => i.state === s);
  const unplanned = [...began, ...sports, ...items.filter((i) => i.by && !shown.includes(i)).map((i) => ({ id: i.by! }))].map((r) => r.id);
  // a walk is good to see and leaves a rest day a rest day
  const walks = new Set(sports.flatMap((a) => (a.type === 'walk' ? [a.id] : [])));
  const trained = unplanned.some((id) => !walks.has(id));
  const running = here.sessions.some((s) => s.state === 'active' || s.state === 'paused');
  const state = running ? 'now' : has('planned') ? 'planned' : has('done') ? 'done' : has('instead') ? 'other' : trained ? (shown.length ? 'other' : 'done')
    : said ? 'off' : has('notLogged') ? 'notLogged' : why!;
  return { day, state, items: shown, unplanned, ...(why ? { free: why } : {}), ...(pause ? { pause } : {}) };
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
 * The week "Your week" opens on: this one, unless all of it lies before the plan begins. Made on a Sunday, the plan starts
 * tomorrow, and the page showed seven days of "No plan yet" (OnePlus, 27 Dec).
 */
export function firstWeek(records: AnyRecord[], today: string): string {
  const from = weekOf(records, today), days = weekPlan(records, from, today);
  // the days before the plan have none, and today may be its first, a rest day
  if (!days.some((d) => d.state === 'none') || days.some((d) => d.items.length || d.unplanned.length || (d.state !== 'none' && d.state !== 'rest'))) return from;
  const next = weekPlan(records, addDays(from, 7), today, 28).findIndex((d) => d.items.length);
  return next < 0 ? from : addDays(from, 7 * (1 + Math.floor(next / 7)));
}

/** The days "Your week" shows: from the first one the plan has anything to say about. A plan made on a Sunday that is a training day had six
 * days of "No plan yet" above it (OnePlus, 27 Dec). All of them when there is no plan at all, or something was done before it. */
export function fromThePlan(days: DayPlan[], today: string): DayPlan[] {
  const at = days.findIndex((d) => d.day >= today || d.state !== 'none' || d.items.length || d.unplanned.length);
  return at > 0 && days.slice(at).some((d) => d.state !== 'none') ? days.slice(at) : days;
}

/**
 * Planned sessions of the last `days` days with nothing logged, newest first: unknown, not missed. One done on another day
 * without being moved (Monday's Pull on Tuesday, or Friday's on Thursday: three days beside it, or later that week) is not
 * among them.
 */
export const notLogged = (records: AnyRecord[], today: string, days = 7): PlannedItem[] => caught(look(records), today, days).open;
/** The same, with the ones done on another day and the workout or activity that did each. `taken`: those that did one already. */
export const caughtUp = (records: AnyRecord[], today: string, days = 7, taken?: ReadonlySet<string>) => caught(look(records), today, days, [], taken);
/** Of the ones still ahead, those done sooner this week: Friday's Legs, on Thursday. Asked together, so Monday's run stands in for one of two, never both. */
export const doneSooner = (records: AnyRecord[], today: string, ahead: PlannedItem[]) => new Set(caught(look(records), today, 7, ahead).done.map(({ item }) => item).filter((i) => ahead.includes(i)));

/** `early`: those still ahead, asked about too: one done sooner that week can answer for one of them. */
function caught(l: Look, today: string, days: number, early: PlannedItem[] = [], taken?: ReadonlySet<string>): { open: PlannedItem[]; done: { item: PlannedItem; by: string }[] } {
  const window = Array.from({ length: days + 4 }, (_, i) => dayOf(l, addDays(today, -i), today));
  // one done in the place of another is still that one done
  const spare = new Set(window.flatMap((d) => [...d.unplanned, ...d.items.flatMap((i) => (i.state === 'instead' ? [i.by!] : []))]).filter((id) => !taken?.has(id)));
  const did = [...l.sessions.flatMap((s) => (spare.has(s.id) && s.state === 'finished' ? [{ id: s.id, what: s.routineId as string | undefined, day: sessionDay(s, l.dayStart) }] : [])),
    ...l.activities.flatMap((a) => (spare.has(a.id) ? [{ id: a.id, what: kindOf(a) as string, day: a.day ?? dayKeyAt(a.at, a.tz, l.dayStart) }] : []))];
  const asked = window.slice(1, days + 1).flatMap((d) => d.items.filter((i) => i.state === 'notLogged'));
  // each one done answers for one planned; it makes way when another can answer for the same
  const covers = new Map<string, PlannedItem>();
  const cover = (i: PlannedItem, tried: Set<string>): boolean => did.some((x) => {
    const near = x.day >= addDays(i.day, -3) && (x.day <= addDays(i.day, 3) || startOfWeek(x.day, l.weekStart) === startOfWeek(i.day, l.weekStart));
    if (early.includes(i) && (x.day >= i.day || startOfWeek(x.day, l.weekStart) !== startOfWeek(i.day, l.weekStart))) return false;
    if (!near || tried.has(x.id) || x.what !== (i.routine ? baseId(i.routine) : i.sport)) return false;
    tried.add(x.id);
    const other = covers.get(x.id);
    if (other && !cover(other, tried)) return false;
    covers.set(x.id, i);
    return true;
  });
  const open = [...asked, ...early].filter((i) => !cover(i, new Set()));
  return { open, done: [...covers].map(([by, item]) => ({ item, by })) };
}

/**
 * The planned one somebody means by "push" or "wrestling": the nearest to today, within a week back (when nothing is logged
 * for it) and two weeks ahead; today's too when another workout was done instead of it. Of two as near, the one that has passed.
 */
export function whichOne(records: AnyRecord[], o: { today: string; routineId?: string; sport?: ActivityType }): PlannedItem | undefined {
  const l = look(records);
  const id = o.routineId && (l.routines.get(o.routineId)?.basedOn ?? o.routineId);
  const is = (i: PlannedItem) => (id ? !!i.routine && baseId(i.routine) === id : i.sport === o.sport);
  const past = notLogged(records, o.today).find(is);
  const ahead = Array.from({ length: 15 }, (_, n) => dayOf(l, addDays(o.today, n), o.today).items).flat().find((i) => is(i) && (i.state === 'planned' || (i.state === 'instead' && i.day === o.today)));
  if (!past || !ahead) return past ?? ahead;
  return diffDays(o.today, past.day) <= diffDays(ahead.day, o.today) ? past : ahead;
}

// ── a draft of the plan, changed step by step, saved as one update ──

interface Lift { routine: Routine; origin?: string }

export class Draft {
  readonly l: Look;
  readonly p: PlanData;
  private readonly was: PlanData | null;
  private readonly start: PlanData;
  private readonly record: Plan | undefined;
  private more: Op[] = [];

  constructor(readonly records: AnyRecord[], readonly today: string) {
    this.l = look(records);
    this.was = this.l.plan;
    // a plan taken back by an Undo is still there, deleted: it is written over, never made twice
    const plans = records.filter((r): r is Plan => r.kind === 'plan');
    this.record = plans.find((r) => !r.deleted) ?? plans.find((r) => r.id === 'plan');
    this.p = structuredClone(this.was ?? withLoose({ mode: 'weekly', weekly: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 },
      overrides: [], cleared: [], activities: {}, extras: [], sportOff: [], sportTimes: {}, pauses: [], earlier: [], notTrained: [], apart: [] }, this.l.routines));
    this.start = structuredClone(this.p);
  }

  add(...ops: Op[]) { this.more.push(...ops); }
  day(day: string) { return dayOf(this.l, day, this.today, this.p); }
  item(day: string, key: string) { return this.day(day).items.find((i) => i.key === key); }
  /** A day's own as if there were no break: hidden, not gone. */
  under(day: string) { return dayOf(this.l, day, this.today, { ...this.p, pauses: [] }).items; }
  paused(day: string) { return !!pauseOn(this.p.pauses, day); }
  /** A day's main workout; a rotation's next one is only today's. */
  main(day: string): Lift | null { const m = mainOn(this.l, day, this.p); return m && (m.from !== 'rotation' || day === this.today) ? { routine: m.routine, origin: m.originDay } : null; }

  private bare(day: string) { this.p.overrides = this.p.overrides.filter((o) => o.date !== day); this.p.cleared = this.p.cleared.filter((d) => d !== day); }
  private weekly(day: string): string | null {
    const w = weekOn(this.p, day);
    const id = w.mode === 'weekly' ? w.weekly[weekdayOf(day)] : null;
    return id && this.l.routines.has(id) ? id : null;
  }

  /** Nothing on a day, noted only where the week (or a rotation) would put something there. */
  private clear(day: string) { if (this.main(day)) this.p.cleared.push(day); }

  /** A one-day copy goes along to another day. */
  private redate(routine: Routine, day: string) {
    this.more = this.more.filter((op) => !(op.op === 'update' && op.id === routine.id));
    this.add({ op: 'update', id: routine.id, set: { oneOff: day }, ifRev: this.records.find((r) => r.id === routine.id)?.rev });
    this.l.routines.set(routine.id, { ...routine, oneOff: day });
  }

  /**
   * Put a workout on a day as its main one (null: none that day). Where that is what the week says anyway, nothing is noted.
   * A guest on a day whose own one is off leaves that note, so the own one doesn't come back when the guest leaves.
   */
  place(day: string, lift: Lift | null) {
    const off = this.p.cleared.includes(day);
    this.bare(day);
    if (!lift) { this.clear(day); return; }
    const { routine } = lift;
    const origin = lift.origin && lift.origin !== day ? lift.origin : undefined;
    if (routine.oneOff && routine.oneOff !== day) { this.redate(routine, day); }
    if (this.weekly(day) !== routine.id || origin) this.p.overrides.push({ date: day, routineId: routine.id, ...(origin ? { originDate: origin } : {}) });
    if (off && origin) this.p.cleared.push(day);
  }

  /** A day as it stands, whatever the changed week says of it. */
  pin(day: string, lift: Lift | null) {
    this.place(day, lift);
    if (lift?.origin && this.weekly(day) && !this.p.cleared.includes(day)) this.p.cleared.push(day);
  }

  /** What is done or under way today stays today's when the week changes. Call before, and the answer after. */
  keepToday(): () => void {
    const day = this.today, done = this.day(day).items.filter((i) => i.state === 'done' || i.state === 'now');
    return () => {
      for (const i of done) {
        if (i.key === 'main') { if (this.main(day)?.routine.id !== i.routine!.id) this.pin(day, { routine: i.routine!, origin: i.originDay }); }
        else if (i.sport && i.from === 'week' && (!this.item(day, i.key) || this.item(day, i.key)!.time !== i.time)) { this.p.sportOff.push({ date: day, type: i.sport }); this.p.extras.push({ id: newId('px'), date: day, activity: i.sport, ...(i.time ? { time: i.time } : {}), originDate: day }); }
      }
    };
  }

  /** Put a workout on a day beside its main one (`own`: it is that day's by the week). */
  beside(day: string, { routine, origin = '' }: Lift, own = false) {
    if (routine.oneOff && routine.oneOff !== day) this.redate(routine, day);
    this.p.extras.push({ id: newId('px'), date: day, routineId: routine.id, ...(origin && origin !== day ? { originDate: origin } : own ? { originDate: day } : {}) });
  }

  /**
   * Take the main workout off a day because it goes somewhere else. The day's own workout comes back only when the one
   * leaving was a guest there and the own one was neither moved nor skipped; otherwise the day is free.
   */
  leave(day: string) {
    const guest = this.p.overrides.find((o) => o.date === day);
    const skipped = this.p.cleared.includes(day);
    const ownAway = this.p.overrides.some((o) => o.date !== day && o.originDate === day) || this.p.extras.some((x) => x.originDate === day && x.routineId);
    const back = !!guest?.originDate && guest.originDate !== day && !skipped && !ownAway && (!!this.weekly(day) || this.p.mode === 'rotation');
    this.bare(day);
    if (!back) this.clear(day);
  }

  /** The two days trade main workouts (either may have none; an extra one there is then the main one). */
  swap(a: string, b: string) {
    const x = this.main(a), y = this.main(b);
    this.place(b, x && { routine: x.routine, origin: x.origin ?? a });
    this.place(a, y && { routine: y.routine, origin: y.origin ?? b });
    this.promote(a); this.promote(b);
  }

  /** With no main workout on a day, its first extra one (or this one) is the main one. */
  promote(day: string, id?: string) {
    if (this.main(day)) return;
    const x = this.p.extras.find((e) => e.date === day && e.routineId && this.l.routines.has(e.routineId) && (!id || e.id === id));
    if (!x) return;
    this.p.extras = this.p.extras.filter((e) => e !== x);
    this.place(day, { routine: this.l.routines.get(x.routineId!)!, origin: x.originDate });
  }

  /** The week now has a workout on a day where it stood beside the rest by hand: one of the two is enough. */
  merge() {
    this.p.extras = this.p.extras.filter((x) => {
      const r = x.routineId && x.date >= this.today ? this.l.routines.get(x.routineId) : undefined, main = r && this.main(x.date)?.routine;
      return !main || r.oneOff !== undefined || main.id !== r.id || mainOn(this.l, x.date, this.start)?.routine.id === r.id || settled(this.item(x.date, x.id));
    });
  }

  /** Before the repeating week changes: days up to yesterday keep the week they had. */
  keepPast() {
    const { mode, weekly, activities, sportTimes, earlier } = this.p;
    this.p.earlier = keptUntil(this.was ? { mode, weekly, activities, sportTimes, earlier } : { mode: 'weekly', weekly: {}, activities: {}, earlier }, this.today);
  }

  /** This week's date of a weekday. */
  thisWeek(wd: number) { return inWeekOf(this, this.today, wd); }

  /** A routine goes: off the week and every day from today on, with its one-day copies. A rotation goes past it from here on. */
  drop(id: string) {
    const gone = new Set([id, ...[...this.l.routines.values()].filter((r) => r.basedOn === id && r.oneOff! >= this.today).map((r) => r.id)]);
    if (Object.values(this.p.weekly).includes(id)) { this.keepPast(); for (const wd of Object.keys(this.p.weekly)) if (this.p.weekly[+wd] === id) this.p.weekly[+wd] = null; }
    const free = this.p.overrides.filter((x) => gone.has(x.routineId) && x.date >= this.today).map((x) => x.date);
    for (const day of free) { this.bare(day); this.p.cleared.push(day); }
    this.p.extras = this.p.extras.filter((x) => !(x.routineId && gone.has(x.routineId) && x.date >= this.today));
    // it keeps its place in the order: the workouts done of it still say which one is next
    if (this.p.rotation.order.includes(id)) this.p.rotation = { ...this.p.rotation, since: this.p.rotation.since ?? this.l.planAt };
    for (const g of gone) { this.add({ op: 'delete', id: g, ifRev: this.l.routines.get(g)!.rev }); this.l.routines.delete(g); }
    for (const day of new Set(this.p.extras.flatMap((x) => (x.routineId && x.date >= this.today ? [x.date] : [])))) this.promote(day);
  }

  /** The operations: the plan's changed fields in one guarded update (a plan changed elsewhere meanwhile stops it). */
  ops(): Op[] {
    // a one-day copy no day points at any more goes with the change that let go of it
    const used = (p: PlanData, id: string) => p.overrides.some((o) => o.routineId === id) || p.extras.some((x) => x.routineId === id);
    const on = (p: PlanData, day: string) => p.overrides.find((o) => o.date === day)?.routineId;
    for (const r of this.l.routines.values()) if (r.oneOff && r.oneOff >= this.today && !used(this.p, r.id)
      // a second one for a day never showed: it doesn't turn up when the first has gone
      && (used(this.start, r.id) || (!r.basedOn && on(this.start, r.oneOff) !== on(this.p, r.oneOff)))) {
      this.more = this.more.filter((op) => !(op.op === 'update' && op.id === r.id));
      this.add({ op: 'delete', id: r.id, ifRev: this.records.find((x) => x.id === r.id)?.rev });
    }
    const against = (p: PlanData) => Object.fromEntries(Object.entries(this.p).filter(([k, v]) => !deepEqual(v, p[k as keyof PlanData])));
    if (this.was && !Object.keys(against(this.was)).length) return this.more;
    // what was only read into an older plan is written down with its first change
    const set = this.was ? against(dataOf(this.record!)) : {};
    if (this.was) return [...this.more, { op: 'update', id: this.record!.id, set, ifRev: this.record!.rev }];
    this.keepPast();
    if (this.record) return [...this.more, { op: 'update', id: this.record.id, set: { ...this.p, deleted: null }, ifRev: this.record.rev }];
    return [...this.more, { op: 'create', record: { id: 'plan', kind: 'plan', ...this.p } as NewRecord }];
  }

  /** What was done today before something was planned for today doesn't settle it (`all`: not even the same workout or sport). */
  setApart(all = false) {
    const was = new Set(dayOf(this.l, this.today, this.today, this.start).items.map((i) => i.routine?.id ?? i.key));
    const early = () => this.day(this.today).items.find((i) => i.by && !was.has(i.routine?.id ?? i.key) && (i.state === 'instead' || (all && i.state === 'done')));
    for (let i = early(); i; i = early()) this.p.apart.push(i.by!);
  }

  /** One that was moved and is now off for good leaves that note on its own day, so it isn't back there when the guest leaves. */
  private noteGone() {
    if (!deepEqual(this.p.weekly, this.start.weekly)) return;
    const away = (p: PlanData) => [...p.overrides, ...p.extras].flatMap((x) => (x.routineId && x.originDate && x.originDate !== x.date ? [x.originDate] : []));
    const still = away(this.p);
    for (const day of away(this.start)) if (!still.includes(day) && this.weekly(day) && !this.p.cleared.includes(day) && this.p.overrides.some((o) => o.date === day && o.originDate)) this.p.cleared.push(day);
  }

  done(type: string, label: string, more: Partial<Edit> = {}): Edit | Refused {
    this.setApart();
    this.noteGone();
    const ops = this.ops();
    return ops.length ? { ok: true, type, label, ops, ...more } : no('nothing');
  }
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayName = (day: string) => DAYS[weekdayOf(day)];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Wednesday 23 Dec", as a note on the screen says it */
const dated = (day: string) => `${dayName(day)} ${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const named = (i: PlannedItem) => i.routine?.name ?? (i.sport![0].toUpperCase() + i.sport!.slice(1));
/** The same workout, still to do on a day (`not`: another one than this). */
const has = (d: Draft, day: string, r: Routine, not?: string) => d.day(day).items.find((i) => i.routine && i.key !== not && baseId(i.routine) === baseId(r) && !settled(i));
/** What would be on a day twice if two days traded their main workouts. */
const tradeTwin = (d: Draft, x: PlannedItem | undefined, a: string, y: PlannedItem | undefined, b: string) => (x && has(d, b, x.routine!)) ?? (y && has(d, a, y.routine!));
const settled = (i: PlannedItem | undefined) => !!i && (i.state === 'now' || i.state === 'done' || i.state === 'instead');
/** Itself done or under way. One another workout was done instead of is still to do, so it can be moved, traded or skipped. */
const fixed = (i: PlannedItem | undefined) => settled(i) && i!.state !== 'instead';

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
    const old = d.p.weekly[wd];
    d.p.weekly[wd] = o.routineId;
    // what is that date's own goes, and so does a later day's own version of the one that leaves
    d.p.overrides = d.p.overrides.filter((x) => x.date !== o.day && !(old && old !== o.routineId && x.date > o.today && weekdayOf(x.date) === wd && !x.originDate && d.l.routines.get(x.routineId)?.basedOn === old));
    d.p.cleared = d.p.cleared.filter((x) => x !== o.day);
    if (deepEqual({ ...d.p, earlier: 0 }, d.l.plan && { ...d.l.plan, earlier: 0 })) return no('nothing');
    // today's is done or under way: today keeps it, the new week starts next time
    const kept = fixed(today);
    if (kept) d.place(first, { routine: today!.routine!, origin: today!.originDay });
    d.merge();
    return d.done('plan.set', `Every ${dayName(o.day)}: ${says}`, { startsOn: kept ? addDays(first, 7) : first });
  }
  const was = d.item(o.day, 'main');
  if (fixed(was) || (!routine && d.day(o.day).items.some((i) => i.routine && (i.state === 'now' || i.state === 'done')))) return no('done');
  if (was && routine && was.routine!.id === routine.id) return no('nothing');
  const beside = routine && has(d, o.day, routine, 'main');
  // it stands beside the main one: now it is the main one
  if (beside) { d.place(o.day, null); d.promote(o.day, beside.key); }
  else d.place(o.day, routine && { routine });
  // a rotation has nothing on a coming day yet: say that nothing goes there
  if (!routine && d.p.mode === 'rotation' && !d.p.cleared.includes(o.day)) d.p.cleared.push(o.day);
  if (!routine) d.p.extras = d.p.extras.filter((x) => !(x.date === o.day && x.routineId));
  return d.done('plan.set', `${dated(o.day)}: ${says}`, was ? { displaced: { routineId: baseId(was.routine!) } } : {});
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
  if (fixed(was)) return no('done');
  if (d.day(o.day).items.some((i) => i.routine && baseId(i.routine) === baseId(routine) && (i.state === 'done' || i.state === 'now'))) return no('done');
  const dayHas = has(d, o.day, routine);
  let to: string | undefined;
  if (dayHas) { d.place(o.day, null); d.promote(o.day, dayHas.key); }
  else {
    const next = Array.from({ length: 7 }, (_, i) => has(d, addDays(o.day, i + 1), routine)).find((x) => x);
    if (next) {
      const pull = was && !has(d, next.day, was.routine!) ? { routine: was.routine!, origin: was.originDay ?? o.day } : null;
      const { originDate } = d.p.extras.find((x) => x.id === next.key) ?? {};
      if (next.key === 'main' && pull) d.swap(o.day, next.day);
      else { liftOff(d, next); d.place(o.day, { routine: next.routine!, origin: next.key === 'main' ? next.originDay ?? next.day : originDate }); if (pull) d.beside(next.day, pull); }
      if (pull) to = next.day;
    } else d.place(o.day, { routine });
  }
  return d.done('plan.instead', `${routine.name} on ${dayName(o.day)}${was ? ` instead of ${named(was)}` : ''}`, was ? { displaced: { routineId: baseId(was.routine!), ...(to ? { to } : {}) } } : {});
}

/** A workout made for one day only: it is that day's main one, or stands beside one that is done or under way. */
export function makeDay(records: AnyRecord[], o: { today: string; day: string; name: string; items: Routine['items'] }): Edit | Refused {
  if (o.day < o.today) return no('past');
  const d = new Draft(records, o.today), was = d.item(o.day, 'main');
  if (d.paused(o.day)) return no('paused');
  const routine = { id: newId('r'), kind: 'routine', name: o.name, items: o.items, oneOff: o.day } as unknown as Routine;
  d.add({ op: 'create', record: routine as unknown as NewRecord });
  d.l.routines.set(routine.id, routine);
  if (was && settled(was)) d.beside(o.day, { routine }); else d.place(o.day, { routine });
  if (o.day === o.today) d.setApart(true);
  return d.done('plan.makeDay', `${o.name} on ${dayName(o.day)}`, was && !settled(was) ? { displaced: { routineId: baseId(was.routine!) } } : {});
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
  if (fixed(i)) return no('done');
  takeOff(d, i);
  return d.done('plan.skip', `Skipped ${named(i)} on ${dated(o.day)}`);
}

/** "I didn't train that day": what was planned and not logged is answered, so nothing asks about it again. */
export function didNotTrain(records: AnyRecord[], o: { today: string; day: string }): Edit | Refused {
  const d = new Draft(records, o.today);
  const p = d.day(o.day);
  if (o.day > o.today || !p.items.some((i) => i.state === 'notLogged' || i.state === 'planned')) return no('nothing');
  d.p.notTrained.push(o.day);
  return d.done('plan.notTrained', `No training on ${dated(o.day)}`);
}

/**
 * A break: nothing is planned from a day to another, or until they are back (no `to`), lifting and sport alike. It may have
 * started days ago ("ill since Monday"), and nothing is asked about those days. The plan under it is kept as it was.
 */
export function pause(records: AnyRecord[], o: { today: string; from: string; to?: string; reason?: PauseReason }): Edit | Refused {
  if (o.to && (o.to < o.from || o.to < o.today)) return no('past');
  const d = new Draft(records, o.today);
  const last = '9999-12-31', end = o.to ?? last;
  // where breaks overlap the new one counts: what an older one had before it stays, and after it too when that one had an end
  const rest = d.p.pauses.flatMap((x) => ((x.to ?? last) < o.from || x.from > end ? [x] : [
    ...(x.from < o.from ? [{ ...x, to: addDays(o.from, -1) }] : []), ...(x.to && x.to > end ? [{ ...x, id: newId('pz'), from: addDays(end, 1) }] : [])]));
  d.p.pauses = [...rest, { id: newId('pz'), from: o.from, ...(o.to ? { to: o.to } : {}), ...(o.reason ? { reason: o.reason } : {}) }].sort((a, b) => (a.from < b.from ? -1 : 1));
  return d.done('plan.pause', `Break from ${dated(o.from)}${o.to ? ` to ${dated(o.to)}` : ''}${o.reason ? ` (${o.reason})` : ''}`);
}

/** Back from a break: the plan counts again from `day` (today). A break that had not started is taken away. */
export function resume(records: AnyRecord[], o: { today: string; day?: string }): Edit | Refused {
  const day = o.day ?? o.today;
  const d = new Draft(records, o.today);
  const p = pauseOn(d.p.pauses, day) ?? d.p.pauses.find((x) => x.from > day);
  if (!p) return no('nothing');
  // one that runs straight on from it ends too
  const over = new Set([p]);
  for (let x: Pause | undefined = p; x; x = d.p.pauses.find((y) => x!.to && y.from === addDays(x!.to, 1))) over.add(x);
  d.p.pauses = d.p.pauses.flatMap((x) => (!over.has(x) ? [x] : x.from >= day ? [] : [{ ...x, to: addDays(day, -1) }]));
  return d.done('plan.resume', `Back from ${dated(day)}`);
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
    d.setApart(true);
    return d.done('plan.extra', `Added ${routine.name} on ${dated(o.day)}`);
  }
  if (!o.sport) return no('missing');
  if (items.some((i) => i.sport === o.sport && !settled(i) && i.time === o.time)) return no('already');
  const wd = weekdayOf(o.day);
  const off = d.p.sportOff.some((x) => x.date === o.day && x.type === o.sport);
  const usual = d.p.sportTimes[wd]?.[o.sport];
  // skipped, and now on again: the week's own one comes back
  if (off && (d.p.activities[wd] ?? []).includes(o.sport) && (o.time === undefined || o.time === usual) && !d.p.extras.some((x) => x.activity === o.sport && x.originDate === o.day)) d.p.sportOff = d.p.sportOff.filter((x) => !(x.date === o.day && x.type === o.sport));
  else d.p.extras.push({ id: newId('px'), date: o.day, activity: o.sport, ...(o.time ? { time: o.time } : {}) });
  d.setApart(true);
  return d.done('plan.extra', `Added ${o.sport} on ${dated(o.day)}`);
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
  // a past day still has a routine deleted since, but it can't be planned again
  if (i.routine && !d.l.routines.has(i.routine.id)) return no('missing');
  if (o.scope === 'once' && d.paused(to)) return no('paused');
  return i.kind === 'sport' ? moveSport(d, i, { ...o, to }) : o.scope === 'weekly' ? moveLiftWeekly(d, i, { ...o, to }) : moveLift(d, i, { ...o, to });
}

function moveLift(d: Draft, i: PlannedItem, o: { to: string; clash?: Clash }): Edit | Refused {
  if (i.state !== 'instead' && over(d, i)) return no('done');
  if (i.day === o.to) return no('nothing');
  const there = d.item(o.to, 'main');
  const twin = has(d, o.to, i.routine!);
  if (twin) return no('already', { by: twin });
  // a workout already done there keeps its day: the moved one comes beside it
  const clash = there ? (settled(there) ? 'both' : o.clash) : undefined;
  // nothing can go to a day that has passed, so one from there has no day to trade
  const passed = i.day < d.today;
  if (there && (!clash || (clash === 'swap' && passed))) return no('taken', { choices: passed ? ['both', 'replace'] : ['swap', 'both', 'replace'], by: there });
  const back = clash === 'swap' ? has(d, i.day, there!.routine!, i.key) : undefined;
  if (back) return no('already', { by: back });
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
  return d.done('plan.move', `Moved ${named(i)} from ${dayName(i.day)} to ${dated(o.to)}`, { ...traded, ...(shares.length ? { shares } : {}) });
}

/** The date of a weekday in the week a day is in. */
const inWeekOf = (d: Draft, day: string, wd: number) => { const start = startOfWeek(day, d.l.weekStart); return addDays(start, (wd - weekdayOf(start) + 7) % 7); };

const asWeek = (day: string, routine: Routine): PlannedItem => ({ key: 'main', day, kind: 'lift', routine, from: 'week', state: 'planned' });
const dateFrom = (day: string, wd: number) => addDays(day, (wd - weekdayOf(day) + 7) % 7);
/** The first of these weekly dates that isn't in a break (in a break with no end: the first). */
const unpaused = (d: Draft, day: string) => Array.from({ length: 53 }, (_, n) => addDays(day, 7 * n)).find((x) => !d.paused(x)) ?? day;
const liftOff = (d: Draft, i: PlannedItem) => { if (i.key === 'main') { d.leave(i.day); d.promote(i.day); } else d.p.extras = d.p.extras.filter((x) => x.id !== i.key); };

/**
 * The weekday a weekly move takes a session from: its own, or the nearest it has now when it stands on another (put there
 * once, or from before the week changed). None at all: the move gives it its first.
 */
const usualDay = (home: string, has: (wd: number) => boolean): number | undefined => {
  const gap = (wd: number) => { const n = (wd - weekdayOf(home) + 7) % 7; return Math.min(n, 7 - n); };
  return [0, 1, 2, 3, 4, 5, 6].filter(has).sort((x, y) => gap(x) - gap(y))[0];
};

/** Done or under way, on its own day or on one near it. */
const over = (d: Draft, i: PlannedItem) => settled(i) || (i.state === 'notLogged' && caught(d.l, d.today, Math.max(7, diffDays(d.today, i.day))).done.some(({ item }) => item.day === i.day && item.key === i.key));
/** The same for a change of weekday, where one done sooner that week counts too: a new day would only ask about it again. */
const overThisWeek = (d: Draft, i: PlannedItem) => over(d, i) || (i.state === 'planned' && caught(d.l, d.today, 7, [i]).done.some(({ item }) => item === i));

/**
 * What a weekly move from `a` to `b` finds this week: the session it is about, and whether it can still take its new day.
 * It can when that day is ahead, and the session is too or was itself asked for (one that passed unlogged). One moved by
 * hand this week, when another week's was asked for, stays where it was put.
 */
function thisWeeks(d: Draft, i: PlannedItem, a: number, b: number, same: (x: PlannedItem) => boolean): { occ?: PlannedItem; asked: boolean; can: boolean } {
  const from = startOfWeek(d.today, d.l.weekStart), dA = d.thisWeek(a), dB = d.thisWeek(b);
  const it = d.item(i.day, i.key);
  const asked = !!it && same(it) && i.day >= from && (it.originDay ?? it.day) < addDays(from, 7);
  const occ = asked ? it : Array.from({ length: 14 }, (_, n) => d.day(addDays(from, n)).items).flat().find((x) => same(x) && x.from !== 'extra' && (x.originDay ?? x.day) === dA);
  return { occ, asked, can: dB >= d.today && !d.paused(dB) && !!occ && !overThisWeek(d, occ) && (asked || (occ.day === dA && dA >= d.today)) };
}

/**
 * A workout's weekday for good. Each week that differs from the usual one is turned by itself: what stands on its usual
 * day goes along, what was moved, skipped or put there by hand stays. A week that can't turn (this one when it is done or
 * over, one that has the same workout there by hand) stays whole. `stay`: weeks, by their first day, that must stay; the
 * ones that do are added.
 */
function moveLiftWeekly(d: Draft, i: PlannedItem, o: { to: string; clash?: Clash }, type = 'plan.move', stay = new Set<string>()): Edit | Refused {
  if (d.p.mode !== 'weekly') return no('rotation');
  const base = baseId(i.routine!), home = i.originDay ?? i.day, b = weekdayOf(o.to);
  const a = usualDay(home, (wd) => d.p.weekly[wd] === base);
  // one made for a single day is no routine to repeat
  if (d.l.routines.get(base)?.oneOff !== undefined || !d.l.routines.has(base)) return no('missing');
  if (d.p.weekly[b] === base) return no('already');
  const other = d.p.weekly[b] && d.l.routines.has(d.p.weekly[b]!) ? d.p.weekly[b]! : null;
  if (other && !(o.clash === 'replace' || (o.clash === 'swap' && a !== undefined))) return no('taken', { choices: a !== undefined ? ['swap', 'replace'] : ['replace'], by: asWeek(o.to, d.l.routines.get(other)!) });
  const usual = (l: Lift | null, id: string | null) => !!l && !!id && !l.origin && baseId(l.routine) === id;
  const label = `${named(i)}: ${DAYS[b]}s instead of ${DAYS[a ?? weekdayOf(home)]}s`;
  if (a === undefined) {
    const first = dateFrom(d.today, b), done = overThisWeek(d, i), week = (day: string) => startOfWeek(day, d.l.weekStart);
    const taken = (day: string) => d.under(day).some((x) => x.routine && baseId(x.routine) === base && !(day === i.day && x.key === i.key));
    const open = (l: Lift | null, day: string) => !l || usual(l, other) || (day === i.day && i.key === 'main');
    const free = (day: string) => !d.paused(day) && !settled(d.item(day, 'main')) && !taken(day) && open(d.main(day), day);
    const now = free(first) && !(done && week(i.day) === week(first)), from = now ? first : addDays(first, 7);
    // the one it is about takes the new day of its own week; in a week before that, or with that day taken, it stays
    const own = inWeekOf(d, i.day, b), goes = !done && week(i.day) >= week(from) && free(own);
    const byHand = [...d.p.overrides, ...d.p.extras].map((x) => x.date).filter((day) => day > first && weekdayOf(day) === b && taken(day));
    // a day's own version of the one it takes the place of goes too
    const gone = d.p.overrides.map((x) => x.date).filter((day) => day > first && weekdayOf(day) === b && !byHand.includes(day) && usual(d.main(day), other));
    if (goes) liftOff(d, i);
    const days = [...new Set([first, ...(own >= first ? [own] : []), ...byHand, ...gone])].map((day) => ({ day, there: d.main(day), lift: goes && day === own ? i.routine! : d.l.routines.get(base)!, turns: day === own && week(i.day) >= week(from) ? goes : day >= from && !byHand.includes(day) }));
    d.keepPast();
    d.p.weekly[b] = base;
    for (const { day, there, lift, turns } of days) {
      if (turns) d.place(day, { routine: lift });
      else d.pin(day, there);
    }
    return d.done(type, label, { startsOn: now ? first : unpaused(d, from), ...(other ? { displaced: { routineId: other } } : {}) });
  }

  const swap = !!other && o.clash === 'swap';
  const from = startOfWeek(d.today, d.l.weekStart), dA = d.thisWeek(a), dB = d.thisWeek(b);
  const w = thisWeeks(d, i, a, b, (x) => !!x.routine && baseId(x.routine) === base);
  const stands = (day: string) => w.occ?.key === 'main' && w.occ.day === day;
  const there = d.main(dB), old = d.main(dA);
  /** One of the two is there already by hand, not moved from the other day: that week can't trade, so it stays whole. */
  const twin = (A: string, B: string, not?: PlannedItem) => {
    const by = (day: string, id: string | null, from: string) => d.under(day).some((x) => x.routine && baseId(x.routine) === id && x.originDay !== from && !(not && not.day === day && not.key === x.key));
    return by(B, base, A) || (swap && by(A, other, B));
  };
  const now = !stay.has(from) && w.can && !settled(d.item(dB, 'main')) && !twin(dA, dB, w.occ) && (!there || usual(there, other) || stands(dB)) &&
    // the other one needs its day too
    (!swap || (dA >= d.today && !d.paused(dA) && (!old || stands(dA))));

  const real = d.item(i.day, i.key);
  const asked = real?.routine && baseId(real.routine) === base && (w.asked ? now : home >= addDays(from, 7) && !stay.has(startOfWeek(home, d.l.weekStart)) && !twin(inWeekOf(d, home, a), inWeekOf(d, home, b), real)) ? real : undefined;
  // one from last week, put in this one, goes with this one
  const week = asked && (w.asked ? from : startOfWeek(home, d.l.weekStart));
  // the one asked about, when it isn't simply standing on its usual day
  const lifted = asked && !(asked.key === 'main' && !asked.originDay && asked.day === inWeekOf(d, home, a)) ? asked : undefined;
  if (lifted) liftOff(d, lifted);

  const seen = (day: string) => { const A = inWeekOf(d, day, a), B = inWeekOf(d, day, b); return { A, B, x: d.main(A), y: d.main(B), lift: lifted && inWeekOf(d, week!, a) === A ? { routine: lifted.routine! } : undefined }; };
  const touched = [...d.p.overrides.flatMap((x) => [x.date, x.originDate]), ...d.p.cleared, ...d.p.extras.flatMap((x) => (x.routineId ? [x.date, x.originDate] : [])), ...stay, week]
    .filter((x): x is string => !!x && x >= addDays(from, 7));
  const weeks = [...new Set([...(now ? [from] : []), ...touched.map((x) => startOfWeek(x, d.l.weekStart))])].map(seen);
  const stays = (x: (typeof weeks)[number]) => !x.lift && x.A >= addDays(from, 7) && (stay.has(startOfWeek(x.A, d.l.weekStart)) || twin(x.A, x.B));
  const turning = weeks.filter((x) => !stays(x));
  const staying = [...(now ? [] : [dA, dB].filter((x) => x >= d.today)), ...weeks.filter(stays).flatMap((x) => [x.A, x.B])].map((x) => [x, d.main(x)] as const);
  for (const x of weeks.filter(stays)) stay.add(startOfWeek(x.A, d.l.weekStart));
  if (!now) stay.add(from);

  d.keepPast();
  d.p.weekly[b] = base;
  d.p.weekly[a] = swap ? other : null;

  for (const { A, B, x, y, lift } of turning) {
    const baseOf = (id: string | undefined) => { const r = id ? d.l.routines.get(id) : undefined; return r && baseId(r); };
    /** the week's own one that stands beside another there */
    const besides = (day: string, id: string | null): Lift | null => {
      const e = id ? d.p.extras.find((q) => q.date === day && q.originDate === day && baseOf(q.routineId) === id) : undefined;
      if (e) d.p.extras = d.p.extras.filter((q) => q !== e);
      return e ? { routine: d.l.routines.get(e.routineId!)! } : null;
    };
    const goes = lift ?? (usual(x, base) ? { routine: x!.routine } : besides(A, base)), own = usual(y, other);
    const theirs = own ? y : besides(B, other);
    /** moved away by hand: still from its usual day, which is another one now */
    const again = <T extends { originDate?: string; routineId?: string }>(e: T): T =>
      (e.originDate === A && baseOf(e.routineId) === base ? { ...e, originDate: B } : swap && e.originDate === B && baseOf(e.routineId) === other ? { ...e, originDate: A } : e);
    d.p.overrides = d.p.overrides.map(again);
    d.p.extras = d.p.extras.map(again);
    const put = (day: string, lifts: (Lift | null)[]) => {
      const [first, ...rest] = lifts.flatMap((l) => (l ? [{ routine: l.routine, origin: again({ routineId: l.routine.id, originDate: l.origin }).originDate }] : []));
      d.place(day, first ?? null);
      for (const l of rest) d.beside(day, l, true);
      d.promote(day);
    };
    put(A, [goes && !lift && usual(x, base) ? null : x, swap ? theirs : null]);
    put(B, [own ? null : y, goes]);
  }
  for (const [day, lift] of staying) d.pin(day, lift);
  const startsOn = now ? dB : unpaused(d, addDays(dB, 7));
  return d.done(type, label, { startsOn, ...(other ? { displaced: { routineId: other, ...(swap ? { to: inWeekOf(d, startsOn, a) } : {}) } } : {}) });
}

function moveSport(d: Draft, i: PlannedItem, o: { to: string; scope: Scope; clash?: Clash }): Edit | Refused {
  const sport = i.sport!;
  const home = i.originDay ?? i.day;
  if (o.clash === 'swap' && o.scope === 'weekly' && d.p.mode !== 'weekly') return no('rotation');
  const offOn = (day: string) => { if (!d.p.sportOff.some((x) => x.date === day && x.type === sport)) d.p.sportOff.push({ date: day, type: sport }); };
  const onAgain = (day: string) => { d.p.sportOff = d.p.sportOff.filter((x) => !(x.date === day && x.type === sport)); };
  const shares = (day: string) => { const xs = d.day(day).items.filter((x) => x.kind === 'lift'); return xs.length ? { shares: xs } : {}; };
  const isExtra = !i.key.startsWith('sport:');
  const drop = (key: string) => { d.p.extras = d.p.extras.filter((x) => x.id !== key); };
  if (o.scope === 'once') {
    if (over(d, i)) return no('done');
    if (i.day === o.to) return no('nothing');
    if (o.clash === 'swap' && i.day < d.today) return no('past');
    if (d.day(o.to).items.some((x) => x.sport === sport && !settled(x))) return no('already');
    const usual = d.p.sportTimes[weekdayOf(o.to)]?.[sport];
    const back = i.from !== 'extra' && o.to === home && (d.p.activities[weekdayOf(home)] ?? []).includes(sport) && i.time === usual;
    if (!isExtra) offOn(i.day);
    if (back) { drop(i.key); onAgain(home); }
    else if (isExtra) d.p.extras = d.p.extras.map((x) => (x.id === i.key ? { ...x, date: o.to } : x));
    else d.p.extras.push({ id: newId('px'), date: o.to, activity: sport, ...(i.time ? { time: i.time } : {}), originDate: home });
    let displaced: Edit['displaced'];
    if (o.clash === 'swap') {
      const x = d.item(i.day, 'main'), y = d.item(o.to, 'main');
      if (fixed(x) || fixed(y)) return no('done');
      const twin = tradeTwin(d, x, i.day, y, o.to);
      if (twin) return no('already', { by: twin });
      if (x || y) { d.swap(i.day, o.to); if (y) displaced = { routineId: baseId(y.routine!), to: i.day }; }
    }
    return d.done('plan.move', `Moved ${sport} from ${dayName(i.day)} to ${dated(o.to)}`, { ...shares(o.to), ...(displaced ? { displaced } : {}) });
  }

  // one added by itself on a date is not the week's, even when the week has that sport the same day
  const own = i.from === 'extra' ? undefined : usualDay(home, (wd) => (d.p.activities[wd] ?? []).includes(sport));
  const inWeek = own !== undefined, a = own ?? weekdayOf(home), b = weekdayOf(o.to);
  if ((d.p.activities[b] ?? []).includes(sport)) return no('already');
  const week = (day: string) => startOfWeek(day, d.l.weekStart);
  const dA = d.thisWeek(a), dB = d.thisWeek(b), from = week(d.today), next = addDays(from, 7), first = inWeek ? dB : dateFrom(d.today, b);
  const { occ, can } = thisWeeks(d, i, a, b, (x) => x.sport === sport);
  /** Every week, unless a date has a time of its own. */
  const time = inWeek ? d.p.sportTimes[a]?.[sport] : i.time;
  /** One put there by hand at that very time: that week stays whole, so there are never two at once. */
  const twin = (A: string | undefined, B: string, at: string | undefined, not?: PlannedItem) => d.under(B).some((x) => x.sport === sport && x.time === at && !(A && x.originDay === A) && !(not?.day === B && not.key === x.key));

  // with the workouts trading days too, both start in the same week
  const wd = d.p.weekly[b] && d.l.routines.has(d.p.weekly[b]!) ? b : a;
  const routine = o.clash === 'swap' && d.p.weekly[wd] && d.p.weekly[a] !== d.p.weekly[b] ? d.l.routines.get(d.p.weekly[wd]!) : undefined;
  const trade = routine && ((draft: Draft, stay: Set<string>) => { const back = wd === b ? a : b; return moveLiftWeekly(draft, asWeek(inWeekOf(d, home, wd), routine), { to: inWeekOf(d, home, back), clash: 'swap' }, 'plan.move', stay); });
  // a week in which either can't turn stays whole for both
  const stay = new Set<string>();
  const tried = trade?.(new Draft(d.records, d.today), stay);
  if (tried && !tried.ok) return tried;
  const done = overThisWeek(d, i);
  const now = !stay.has(week(first)) && (inWeek ? can && !twin(dA, dB, occ!.time, occ) : !d.paused(first) && !twin(undefined, first, time, i) && !(done && week(i.day) === week(first)));
  const startsOn = now ? first : unpaused(d, addDays(first, 7));

  /** On a date the week now has it: another time than usual, or not at all (null). */
  const note = (day: string, own: { time?: string } | null) => {
    onAgain(day);
    if (own && own.time === time) return;
    offOn(day);
    if (own) d.p.extras.push({ id: newId('px'), date: day, activity: sport, ...(own.time ? { time: own.time } : {}), originDate: day });
  };
  // each week that isn't simply the usual one, read before anything changes
  const touched = [i.day, ...stay, ...d.p.sportOff.flatMap((x) => (x.type === sport ? [x.date] : [])), ...d.p.extras.flatMap((x) => (x.activity === sport ? [x.date, x.originDate ?? x.date] : []))].filter((x) => x >= next).map(week);
  const weeks = [...new Set([from, ...touched])].map((start) => {
    const A = inWeekOf(d, start, a), B = inWeekOf(d, start, b), usual = d.under(A).find((x) => x.sport === sport && x.from === 'week');
    const away = d.p.extras.find((x) => x.activity === sport && x.originDate === A && x.date !== A);
    const asked = start === from ? (now ? occ : undefined) : week(home) === start && !done && i.from !== 'extra' ? d.under(i.day).find((x) => x.key === i.key) : undefined;
    const goes = asked ?? (away ? undefined : usual);
    return { A, B, usual, away, goes, turns: start === from ? now : !stay.has(start) && (!goes || !twin(A, B, goes.time, goes)) };
  });
  const mine = inWeekOf(d, i.day, b), alone = !inWeek && !done && week(i.day) >= week(startsOn) && !stay.has(week(mine)) && (mine === first ? now : !d.paused(mine) && !twin(undefined, mine, time, i));
  const byHand = inWeek ? [] : [...new Set(d.p.extras.map((x) => x.date))].filter((x) => x > first && x !== mine && weekdayOf(x) === b && twin(undefined, x, time, i));

  d.keepPast();
  if (inWeek) {
    d.p.activities[a] = d.p.activities[a].filter((x) => x !== sport);
    if (!d.p.activities[a].length) delete d.p.activities[a];
    if (d.p.sportTimes[a]) { delete d.p.sportTimes[a][sport]; if (!Object.keys(d.p.sportTimes[a]).length) delete d.p.sportTimes[a]; }
  }
  d.p.activities[b] = [...(d.p.activities[b] ?? []), sport];
  if (time) d.p.sportTimes[b] = { ...d.p.sportTimes[b], [sport]: time };
  if (!inWeek) {
    if (alone) { if (isExtra) drop(i.key); else offOn(i.day); }
    note(first, now ? { time } : null);
    // it stays where it is, so its week has no second one
    if (!alone && !done && week(i.day) >= week(startsOn)) { note(mine, null); stay.add(week(mine)); }
    for (const day of byHand) { note(day, null); stay.add(week(day)); }
    if (week(startsOn) > from) stay.add(from);
  } else for (const { A, B, usual, away, goes, turns } of weeks) {
    if (A >= d.today) onAgain(A);
    if (!turns) {
      stay.add(week(A));
      if (B >= d.today) note(B, null);
      if (usual && A >= d.today && usual.key.startsWith('sport:')) d.p.extras.push({ id: newId('px'), date: A, activity: sport, ...(usual.time ? { time: usual.time } : {}), originDate: A });
      continue;
    }
    if (goes) { if (!goes.key.startsWith('sport:')) drop(goes.key); else if (goes.day < d.today) offOn(goes.day); }
    // this week's own one, when another was asked for
    if (usual && goes && usual.key !== goes.key && A >= d.today && usual.key.startsWith('sport:')) d.p.extras.push({ id: newId('px'), date: A, activity: sport, ...(usual.time ? { time: usual.time } : {}), originDate: A });
    if (away && away.id !== goes?.key) {
      // moved by hand, and now it counts from the new day; onto that very day: nothing left to note but its time
      if (away.date === B) { drop(away.id); note(B, { time: away.time }); }
      else { note(B, null); d.p.extras = d.p.extras.map((x) => (x.id === away.id ? { ...x, originDate: B } : x)); }
    } else note(B, goes ? { time: goes.time } : null);
  }
  const label = `${sport[0].toUpperCase() + sport.slice(1)}: ${DAYS[b]}s instead of ${DAYS[a]}s`;
  if (trade) { const r = trade(d, stay); return r.ok ? { ...r, label, startsOn } : r; }
  return d.done('plan.move', label, { startsOn, ...shares(startsOn) });
}

/** Two days trade their main workouts (one of them may be free); their sports stay where they are. */
export function swapDays(records: AnyRecord[], o: { today: string; a: string; b: string; scope: Scope }): Edit | Refused {
  if (o.a === o.b) return no('nothing');
  const d = new Draft(records, o.today);
  const x = d.item(o.a, 'main'), y = d.item(o.b, 'main');
  if (o.scope === 'weekly') {
    if (d.p.mode !== 'weekly') return no('rotation');
    // the weekdays trade, whatever these two dates have now: one that is done or over just starts later
    const usual = (day: string) => { const id = d.p.weekly[weekdayOf(day)]; const routine = id ? d.l.routines.get(id) : undefined; return routine && asWeek(day, routine); };
    const from = usual(o.a) ?? (usual(o.b) ? undefined : x), back = usual(o.b) ?? y;
    if (weekdayOf(o.a) === weekdayOf(o.b)) return no('nothing');
    return from ? moveLiftWeekly(d, from, { to: o.b, clash: 'swap' }, 'plan.swap') : back ? moveLiftWeekly(d, back, { to: o.a, clash: 'swap' }, 'plan.swap') : no('notPlanned');
  }
  if (o.a < o.today || o.b < o.today) return no('past');
  if (d.paused(o.a) || d.paused(o.b)) return no('paused');
  if (!x && !y) return no('notPlanned');
  if (fixed(x) || fixed(y)) return no('done');
  if (x && y && baseId(x.routine!) === baseId(y.routine!)) return no('nothing');
  const twin = tradeTwin(d, x, o.a, y, o.b);
  if (twin) return no('already', { by: twin });
  d.swap(o.a, o.b);
  return d.done('plan.swap', `Swapped ${dated(o.a)} and ${dated(o.b)}`);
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
  d.keepPast();
  const keep = d.keepToday();
  if (had.includes(o.sport) !== o.on) {
    const next = o.on ? [...had, o.sport] : had.filter((x) => x !== o.sport);
    if (next.length) d.p.activities[o.weekday] = next; else delete d.p.activities[o.weekday];
  }
  const { [o.sport]: _old, ...rest } = d.p.sportTimes[o.weekday] ?? {};
  const times = time ? { ...rest, [o.sport]: time } : rest;
  if (Object.keys(times).length) d.p.sportTimes[o.weekday] = times; else delete d.p.sportTimes[o.weekday];
  keep();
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
  const says = `${i.sport} on ${dated(o.day)} at ${time ?? 'no set time'}`;
  const home = weekdayOf(i.originDay ?? i.day);
  if (o.scope === 'weekly' && i.from !== 'extra' && (d.p.activities[home] ?? []).includes(i.sport!)) {
    d.keepPast();
    const keep = d.keepToday();
    const { [i.sport!]: _old, ...rest } = d.p.sportTimes[home] ?? {};
    const times = time ? { ...rest, [i.sport!]: time } : rest;
    if (Object.keys(times).length) d.p.sportTimes[home] = times; else delete d.p.sportTimes[home];
    // this date had a time of its own: it follows the week again
    const own = d.p.extras.find((x) => x.id === i.key);
    if (own && own.originDate === own.date) { d.p.extras = d.p.extras.filter((x) => x !== own); d.p.sportOff = d.p.sportOff.filter((x) => !(x.date === o.day && x.type === i.sport)); }
    else if (own) d.p.extras = d.p.extras.map((x) => (x === own ? { id: x.id, date: x.date, activity: x.activity, ...(time ? { time } : {}), ...(x.originDate ? { originDate: x.originDate } : {}) } : x));
    keep();
    return d.done('plan.time', `${i.sport} on ${DAYS[home]}s at ${time ?? 'no set time'}`);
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
  const keep = d.keepToday();
  d.p.mode = 'rotation';
  d.p.rotation = { order: [...o.order], pointer: Math.min(Math.max(0, Math.round(o.next ?? 0)), o.order.length - 1), perWeek: Math.min(7, Math.max(1, Math.round(o.perWeek ?? d.p.rotation.perWeek))), since: o.now };
  keep();
  return d.done('plan.rotation', `Rotation: ${o.order.map((id) => d.l.routines.get(id)!.name).join(', ')}`);
}

/** Set the whole repeating week in one go (the starter plan, or back from a rotation). Fields left out stay. */
export function setWeek(records: AnyRecord[], o: { today: string; weekly?: Record<number, string | null>; activities?: Plan['activities']; sportTimes?: Plan['sportTimes'] }, d = new Draft(records, o.today)): Edit | Refused {
  if (Object.values(o.weekly ?? {}).some((id) => id && (!d.l.routines.has(id) || d.l.routines.get(id)!.oneOff))) return no('missing');
  if (Object.values(o.sportTimes ?? {}).some((x) => Object.values(x).some((t) => !isClock(t)))) return no('badTime');
  const next = { mode: 'weekly' as const, weekly: { ...d.p.weekly, ...o.weekly }, activities: o.activities ?? d.p.activities, sportTimes: o.sportTimes ?? d.p.sportTimes };
  if (deepEqual(next, { mode: d.p.mode, weekly: d.p.weekly, activities: d.p.activities, sportTimes: d.p.sportTimes })) return no('nothing');
  d.keepPast();
  const keep = d.keepToday();
  Object.assign(d.p, structuredClone(next));
  keep();
  d.merge();
  return d.done('plan.week', 'Set the week');
}
