/**
 * Routines: make, copy, change and delete them, for one day only or every time, and keep what a workout changed. No
 * screens and no storage; every change is one action's operations (or why not), see week.ts. Rules: docs/week.md.
 */
import { CATALOG_BY_ID } from './data/exercises';
import type { AnyRecord, LogType, Routine, RoutineItem, Session, WorkSet } from './model';
import type { NewRecord, Op } from './plan';
import { countable, exerciseInfo, performances, SETS } from './training';
import { newId } from './util';
import { baseId, Draft, type Edit, type Refused } from './week';
import { paired, runs, setsOf } from './workout';

const no = (why: Refused['why'], more: Partial<Refused> = {}): Refused => ({ ok: false, why, ...more });
const live = (records: AnyRecord[], id: string) => records.find((r): r is Routine => r.kind === 'routine' && r.id === id && !r.deleted);

// ── one exercise in a routine ────────────────────────────

const whole = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));
/** What one set of it is: "8–10", "40 s", "200 m"; nothing when it isn't known. A plank said "2 × 1", which is its reps (OnePlus, 27 Dec). */
export const eachSet = (it: Pick<RoutineItem, 'repMin' | 'repMax' | 'targetDurationSec' | 'targetDistanceM'>, logType: string): string =>
  (logType === 'duration' || logType === 'distance' ? (it.targetDurationSec ? `${it.targetDurationSec}\u00a0s` : it.targetDistanceM ? `${it.targetDistanceM}\u00a0m` : '') : [...new Set([it.repMin, it.repMax].filter((x) => x !== undefined))].join('–'));
export type ItemNumbers = Partial<Pick<RoutineItem, 'warmupSets' | 'workingSets' | 'repMin' | 'repMax' | 'restSec' | 'targetDurationSec' | 'targetDistanceM'>>;

/** Sane numbers on an item. A rep range that would turn round moves its other end along. */
function withNumbers(item: RoutineItem, set: ItemNumbers): RoutineItem {
  const has = (k: keyof ItemNumbers) => typeof set[k] === 'number' && Number.isFinite(set[k]);
  const out = { ...item };
  if (has('warmupSets')) out.warmupSets = whole(set.warmupSets!, 0, 6);
  if (has('workingSets')) out.workingSets = whole(set.workingSets!, 1, 20);
  if (has('restSec')) out.restSec = whole(set.restSec!, 0, 1200);
  if (has('repMin')) out.repMin = whole(set.repMin!, 1, 200);
  if (has('repMax')) out.repMax = whole(set.repMax!, 1, 200);
  if (out.repMin > out.repMax) { if (has('repMax') && !has('repMin')) out.repMin = out.repMax; else out.repMax = out.repMin; }
  if (has('targetDurationSec')) out.targetDurationSec = whole(set.targetDurationSec!, 1, 86_400);
  if (has('targetDistanceM')) out.targetDistanceM = whole(set.targetDistanceM!, 1, 1_000_000);
  return out;
}

const BIG = new Set(['push', 'pull', 'squat', 'hinge', 'lunge']);
const timed = (t: LogType) => t === 'duration' || t === 'distance';

/**
 * An exercise as it would go into a routine: the way it is in the newest routine that has it, else the sets last done of
 * it, else 3 sets, with fewer reps and more rest for the big lifts (old Aven's planDay.ts).
 */
export function newItem(records: AnyRecord[], exerciseId: string, set: ItemNumbers = {}): RoutineItem {
  const known = records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted).sort((a, b) => b.updatedAt - a.updatedAt)
    .flatMap((r) => r.items).find((i) => i.exerciseId === exerciseId);
  const x = exerciseInfo(exerciseId, records);
  const last = performances(records, exerciseId)[0]?.sets.filter(countable).length;
  const big = BIG.has(CATALOG_BY_ID.get(exerciseId)?.movement ?? '');
  const base: RoutineItem = timed(x.logType)
    ? { id: newId('ri'), exerciseId, warmupSets: 0, workingSets: last ?? 1, repMin: 1, repMax: 1, restSec: 60, ...(x.logType === 'duration' ? { targetDurationSec: 40 } : {}) }
    : { id: newId('ri'), exerciseId, warmupSets: 0, workingSets: last ?? 3, ...(big ? { repMin: 6, repMax: 10, restSec: 150 } : { repMin: 10, repMax: 15, restSec: 90 }) };
  // an older routine may lack a number
  if (known) { const { supersetGroup: _s, note: _n, ...same } = known; for (const [k, v] of Object.entries(same)) if (v !== undefined) Object.assign(base, { [k]: v }); base.id = newId('ri'); }
  return withNumbers(base, set);
}

// ── editing ──────────────────────────────────────────────

export type RoutineEdit =
  | { do: 'rename'; name: string }
  /** an empty note is taken off; with `itemId`, the note on one exercise */
  | { do: 'note'; note: string; itemId?: string }
  /** at the end, or at a place (0 = first). `item`: with these numbers instead of the usual ones */
  | { do: 'add'; exerciseId: string; at?: number; item?: ItemNumbers }
  | { do: 'remove'; itemId: string }
  | { do: 'set'; itemId: string; to: ItemNumbers }
  /** to a place in the list (0 = first) */
  | { do: 'move'; itemId: string; to: number }
  /** another exercise in its place, with the same sets, reps and rest */
  | { do: 'swap'; itemId: string; exerciseId: string }
  /** done in turn with the exercise after it (a superset), or one after the other again */
  | { do: 'pair'; itemId: string; on: boolean };

interface Body { name: string; note?: string; items: RoutineItem[] }

const grouped = ({ supersetGroup: _g, ...i }: RoutineItem, group: string | undefined): RoutineItem => (group ? { ...i, supersetGroup: group } : i);

/** null: the edit names an exercise that isn't in the list or has none after it to pair with, or an empty name. */
function apply(b: Body, e: RoutineEdit, records: AnyRecord[], made: RoutineItem | null): Body | null {
  const at = 'itemId' in e && e.itemId ? b.items.findIndex((i) => i.id === e.itemId) : -1;
  if ('itemId' in e && e.itemId && at < 0) return null;
  const put = (item: RoutineItem) => ({ ...b, items: b.items.map((i, k) => (k === at ? item : i)) });
  switch (e.do) {
    case 'rename': return e.name.trim() ? { ...b, name: e.name.trim().slice(0, 80) } : null;
    case 'note': {
      const note = e.note.trim() || undefined;
      if (!e.itemId) return { ...b, note };
      const { note: _n, ...rest } = b.items[at];
      return put(note ? { ...rest, note } : rest);
    }
    case 'add': { const items = [...b.items]; items.splice(whole(e.at ?? items.length, 0, items.length), 0, made!); return { ...b, items }; }
    case 'remove': {
      const items = b.items.filter((_, k) => k !== at);
      // a superset of one is no superset
      const alone = (g: string) => items.filter((i) => i.supersetGroup === g).length < 2;
      return { ...b, items: items.map((i) => (i.supersetGroup && alone(i.supersetGroup) ? grouped(i, undefined) : i)) };
    }
    case 'pair': { const groups = paired(b.items, at, e.on); return at < b.items.length - 1 ? { ...b, items: b.items.map((i, k) => grouped(i, groups[k])) } : null; }
    case 'set': return put(withNumbers(b.items[at], e.to));
    case 'move': { const items = [...b.items]; const [i] = items.splice(at, 1); items.splice(whole(e.to, 0, items.length), 0, i); return { ...b, items }; }
    case 'swap': {
      const old = b.items[at];
      if (old.exerciseId === e.exerciseId) return b;
      const was = exerciseInfo(old.exerciseId, records).logType, now = exerciseInfo(e.exerciseId, records).logType;
      // reps mean nothing on a plank: another kind of exercise takes its own usual numbers and keeps the sets, warm-ups and rest
      if (timed(was) || timed(now)) return put({ ...newItem(records, e.exerciseId, { warmupSets: old.warmupSets, workingSets: old.workingSets, restSec: old.restSec }), id: old.id, ...(old.supersetGroup ? { supersetGroup: old.supersetGroup } : {}) });
      const { note: _n, targetDurationSec: _t, targetDistanceM: _m, ...same } = old;
      return put({ ...same, exerciseId: e.exerciseId });
    }
  }
}

const bodyOf = (r: Routine): Body => ({ name: r.name, note: r.note, items: r.items });
const fields = (b: Body) => ({ name: b.name, items: b.items, note: b.note ?? null });

/**
 * Change a routine. `only: day` changes it for that day and never the routine itself: the day gets its own copy, which
 * later edits for that day go into. Without it the routine is changed for good; when the id is a day's copy (the routine
 * was opened from today), both the copy and the routine change.
 */
export function editRoutine(records: AnyRecord[], o: { today: string; id: string; edits: RoutineEdit[]; only?: string }): Edit | Refused {
  const r = live(records, o.id);
  if (!r) return no('missing');
  // an added exercise is the same item in the day's copy and in the routine
  const made = o.edits.map((e) => (e.do === 'add' ? newItem(records, e.exerciseId, e.item) : null));
  if (o.edits.some((e) => 'exerciseId' in e && !knownExercise(records, e.exerciseId))) return no('missing');
  const run = (b: Body, lenient = false) => o.edits.reduce<Body | null>((x, e, i) => x && (apply(x, e, records, made[i]) ?? (lenient ? x : null)), b);
  if (o.only === undefined) {
    const body = run(bodyOf(r));
    if (!body) return no('missing');
    // two routines never share a name, after a rename either
    const name = o.edits.some((e) => e.do === 'rename') ? freeName(body.name, names(records, baseId(r))) : r.name;
    const ops: Op[] = [{ op: 'update', id: r.id, set: { ...fields(body), name }, ifRev: r.rev }];
    const base = r.basedOn ? live(records, r.basedOn) : undefined;
    // what was only in today's copy (an exercise added for today) has nothing to change in the routine
    if (base) { const b = run(bodyOf(base), true)!; ops.push({ op: 'update', id: base.id, set: { ...fields(b), name: b.name === base.name ? b.name : name }, ifRev: base.rev }); }
    return { ok: true, type: 'routine.edit', label: `Changed ${r.name}`, ops };
  }
  if (o.only < o.today) return no('past');
  const d = new Draft(records, o.today);
  if (d.paused(o.only)) return no('paused');
  // the routine and its copy for that day are the same session
  const its = d.day(o.only).items.filter((x) => x.routine && baseId(x.routine) === baseId(r));
  const i = its.find((x) => x.state !== 'done' && x.state !== 'now');
  if (!i) return no(its.length ? 'done' : 'notPlanned');
  const now = i.routine!, body = run(bodyOf(now));
  if (!body) return no('missing');
  const label = `Changed ${r.name} for ${o.only} only`;
  // the day already has its own: the edit goes into that
  if (now.oneOff) return { ok: true, type: 'routine.editDay', label, ops: [{ op: 'update', id: now.id, set: fields(body), ifRev: now.rev }] };
  const copy = { id: newId('r'), kind: 'routine' as const, name: body.name, items: body.items, ...(body.note ? { note: body.note } : {}), oneOff: o.only, basedOn: now.id };
  d.add({ op: 'create', record: copy as NewRecord });
  d.l.routines.set(copy.id, copy as unknown as Routine);
  if (i.key === 'main') d.place(o.only, { routine: copy as unknown as Routine, origin: i.originDay });
  else d.p.extras = d.p.extras.map((x) => (x.id === i.key ? { ...x, routineId: copy.id } : x));
  return d.done('routine.editDay', label);
}

/** A day's own copy goes away again: the day has the routine as it is. `id` is the copy's. */
export function resetDay(records: AnyRecord[], o: { today: string; id: string }): Edit | Refused {
  const copy = live(records, o.id);
  const base = copy?.basedOn ? live(records, copy.basedOn) : undefined;
  if (!copy?.oneOff || !base) return no('missing');
  const d = new Draft(records, o.today);
  const i = d.day(copy.oneOff).items.find((x) => x.routine?.id === copy.id);
  if (!i) return no('notPlanned');
  if (i.state === 'done' || i.state === 'now') return no('done');
  if (i.key === 'main') d.place(i.day, { routine: base, origin: i.originDay });
  else d.p.extras = d.p.extras.map((x) => (x.id === i.key ? { ...x, routineId: base.id } : x));
  return d.done('routine.resetDay', `${base.name} as usual on ${copy.oneOff}`);
}

// ── making, copying, deleting ────────────────────────────

/** An exercise that exists: a built-in one, or one of their own that isn't deleted. */
export const knownExercise = (records: AnyRecord[], id: string) => CATALOG_BY_ID.has(id) || records.some((r) => r.id === id && r.kind === 'exercise' && !r.deleted);

const names = (records: AnyRecord[], notId?: string) => new Set(records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted && !r.oneOff && r.id !== notId).map((r) => r.name.trim().toLowerCase()));
/** "Pull 2" when there is a Pull, "Pull 3" when there is that too. */
export function freeName(name: string, taken: Set<string>): string {
  if (!taken.has(name.toLowerCase())) return name;
  const stem = name.replace(/ \d+$/, '');
  for (let n = 2; ; n++) if (!taken.has(`${stem} ${n}`.toLowerCase())) return `${stem} ${n}`;
}

/** A new routine, empty or with exercises. Two routines never share a name (the plan and the Coach go by it): the second gets a number. */
export function createRoutine(records: AnyRecord[], o: { name: string; exerciseIds?: string[]; items?: RoutineItem[]; note?: string; id?: string }): (Edit & { id: string }) | Refused {
  const name = o.name.trim().slice(0, 80);
  if (!name) return no('noName');
  const items = o.items ?? (o.exerciseIds ?? []).map((x) => newItem(records, x));
  if (items.some((i) => !knownExercise(records, i.exerciseId))) return no('missing');
  const id = o.id ?? newId('r');
  const free = freeName(name, names(records));
  return { ok: true, id, type: 'routine.create', label: `Made ${free}`, ops: [{ op: 'create', record: { id, kind: 'routine', name: free, items, ...(o.note?.trim() ? { note: o.note.trim() } : {}) } as NewRecord }] };
}

/** A copy that is its own routine from then on (also a way to keep a day's own version). */
export function copyRoutine(records: AnyRecord[], o: { id: string; name?: string }): (Edit & { id: string }) | Refused {
  const r = live(records, o.id);
  if (!r) return no('missing');
  const made = createRoutine(records, { name: o.name ?? r.name, note: r.note, items: r.items.filter((i) => knownExercise(records, i.exerciseId)).map((i) => ({ ...i, id: newId('ri') })) });
  return made.ok ? { ...made, type: 'routine.copy', label: `Copied ${r.name}` } : made;
}

/** Delete a routine: off the week, the rotation and every day from today on. Workouts done from it stay as they are. */
export function deleteRoutine(records: AnyRecord[], o: { today: string; id: string }): Edit | Refused {
  const r = live(records, o.id);
  if (!r) return no('missing');
  if (r.oneOff && r.basedOn) return resetDay(records, o);
  const d = new Draft(records, o.today);
  d.drop(r.id);
  return d.done('routine.delete', `Deleted ${r.name}`);
}

/** The weekdays a routine is on every week (0 = Sunday), for "it is on Mondays and Thursdays" before it is deleted. */
export function weekdaysOf(records: AnyRecord[], id: string): number[] {
  const plan = records.find((r) => r.kind === 'plan' && !r.deleted);
  return plan?.kind === 'plan' && plan.mode === 'weekly' ? [1, 2, 3, 4, 5, 6, 0].filter((wd) => plan.weekly[wd] === id) : [];
}

/** About how long it takes, in minutes: a minute a set (or its set time), the rests between (in a superset only after the
 *  round), a minute to change equipment. An older routine may lack a number. */
export function minutesOf(r: Pick<Routine, 'items'>): number {
  let sec = 0, last = 0;
  const work = (i: RoutineItem) => Math.max(1, i.workingSets ?? SETS), rest = (i: RoutineItem) => i.restSec ?? 90;
  for (const run of runs(r.items)) {
    for (const i of run) sec += 60 + ((i.warmupSets ?? 0) + work(i)) * (i.targetDurationSec ?? 60) + (i.warmupSets ?? 0) * rest(i);
    for (let n = 1; n <= Math.max(...run.map(work)); n++) sec += last = rest(run.filter((i) => work(i) >= n).at(-1)!);
  }
  // no change before the first one, no rest after the last set
  sec -= r.items.length ? 60 + last : 0;
  return Math.round(sec / 60);
}

// ── keeping what a workout changed ───────────────────────

export interface WorkoutChange {
  what: 'added' | 'left out' | 'swapped' | 'sets' | 'warm-ups' | 'rest' | 'note' | 'order' | 'pair';
  exerciseId?: string;
  /** swapped: the one it took the place of */
  instead?: string;
  /** pair: the one after it, done in turn with it (`now` 1) or not any more (0) */
  with?: string;
  was?: number; now?: number;
  /** note: what it says now; empty when it was taken off */
  note?: string;
  /** what keeps it: hand the chosen changes' edits to `editRoutine` together, in this order */
  edits: RoutineEdit[];
}

/**
 * How a workout differed from its routine, each difference with the edits that would keep it for next time. Sets only
 * skipped or not reached change nothing; an exercise taken out, added or swapped does. Null: no routine to compare with.
 */
export function workoutChanges(records: AnyRecord[], sessionId: string): { routineId: string; changes: WorkoutChange[] } | null {
  const s = records.find((r): r is Session => r.kind === 'session' && r.id === sessionId);
  const r = s?.routineId ? live(records, s.routineId) : undefined;
  if (!s || !r) return null;
  // begun from a one-day copy: only what the workout itself changed counts, not what was already for that day only
  const plan = records.find((x): x is Routine => x.kind === 'routine' && !x.deleted && x.basedOn === r.id && x.oneOff !== undefined && (x.oneOff === s.day || x.oneOff === s.plannedDay)) ?? r;
  const usual = new Map(r.items.map((i) => [i.id, i]));
  const slots = setsOf(records, sessionId).map((g) => {
    // targets cut to save time today are still in the plan of the exercise
    const all = records.filter((x): x is WorkSet => x.kind === 'set' && x.slotId === g.slot.id && !x.deleted);
    return { slot: g.slot, work: all.filter((x) => x.type === 'working').length, warm: all.filter((x) => x.type === 'warmup').length, item: undefined as RoutineItem | undefined };
  });
  const cut = new Set(records.filter((x): x is WorkSet => x.kind === 'set' && x.sessionId === sessionId && !x.deleted && !!x.trimmed).map((x) => x.slotId));
  const hidden = new Set(records.flatMap((x) => (x.kind === 'slot' && !x.deleted && cut.has(x.id) && !slots.some((g) => g.slot.id === x.id) ? [x.exerciseId] : [])));
  const left = [...plan.items];
  /** The slots a workout starts with are numbered as its routine (`startSession`). */
  const from = (g: (typeof slots)[number]) => left.findIndex((i) => g.slot.id === `${s.id}.x${plan.items.indexOf(i)}`);
  for (const g of slots) { const k = from(g); if (k >= 0 && left[k].exerciseId === g.slot.exerciseId) g.item = left.splice(k, 1)[0]; }
  for (const g of slots) if (!g.item) { const k = left.findIndex((i) => i.exerciseId === g.slot.exerciseId); if (k >= 0) g.item = left.splice(k, 1)[0]; }
  const changes: WorkoutChange[] = [];
  const muscle = (id: string) => exerciseInfo(id, records).muscles[0];
  // out and in for the same muscle is a swap
  for (const g of slots) if (!g.item) {
    const k = left.findIndex((i) => !hidden.has(i.exerciseId) && muscle(i.exerciseId) !== undefined && muscle(i.exerciseId) === muscle(g.slot.exerciseId));
    if (k >= 0) g.item = left.splice(k, 1)[0];
  }
  // so is one swapped in its place for another muscle
  for (const g of slots) if (!g.item) {
    const k = from(g);
    if (k >= 0) g.item = left.splice(k, 1)[0];
  }
  for (const g of slots) {
    const mine = g.item && usual.get(g.item.id);
    if (mine && g.item!.exerciseId !== g.slot.exerciseId && mine.exerciseId !== g.slot.exerciseId) changes.push({ what: 'swapped', exerciseId: g.slot.exerciseId, instead: mine.exerciseId, edits: [{ do: 'swap', itemId: mine.id, exerciseId: g.slot.exerciseId }] });
  }
  for (const i of left) if (!hidden.has(i.exerciseId) && usual.has(i.id)) changes.push({ what: 'left out', exerciseId: i.exerciseId, edits: [{ do: 'remove', itemId: i.id }] });
  const added: WorkoutChange[] = [];
  for (const [at, g] of slots.entries()) {
    if (!g.item) {
      // left out for that day only, and done after all
      if (r.items.some((i) => i.exerciseId === g.slot.exerciseId && !plan.items.some((p) => p.id === i.id))) continue;
      const planned = records.find((x): x is WorkSet => x.kind === 'set' && x.slotId === g.slot.id && x.type === 'working')?.planned;
      added.push({ what: 'added', exerciseId: g.slot.exerciseId, edits: [{ do: 'add', exerciseId: g.slot.exerciseId, at, item: { workingSets: Math.max(1, g.work), warmupSets: g.warm, repMin: planned?.repMin, repMax: planned?.repMax, restSec: g.slot.restSec } }] });
      continue;
    }
    const mine = usual.get(g.item.id), asked = g.item;
    // another exercise, or one more, for that day only: its numbers say nothing about the routine's
    if (!mine || (mine !== asked && mine.exerciseId !== asked.exerciseId)) continue;
    const diff = (what: 'sets' | 'warm-ups' | 'rest', field: 'workingSets' | 'warmupSets' | 'restSec', usually: number | undefined, now: number | undefined) => { const was = mine[field] ?? usually; if (now !== undefined && was !== undefined && now !== was && now !== (asked[field] ?? usually)) changes.push({ what, exerciseId: g.slot.exerciseId, was, now, edits: [{ do: 'set', itemId: g.item!.id, to: { [field]: now } }] }); };
    if (g.work > 0) diff('sets', 'workingSets', SETS, g.work);
    diff('warm-ups', 'warmupSets', 0, g.warm);
    diff('rest', 'restSec', undefined, g.slot.restSec);
    // a swapped one's own note went with it (`swap`), so only a new one counts there
    const note = g.slot.note?.trim() ?? '';
    if (note !== (asked.note?.trim() ?? '') && (note || asked.exerciseId === g.slot.exerciseId)) changes.push({ what: 'note', exerciseId: g.slot.exerciseId, note, edits: [{ do: 'note', note, itemId: mine.id }] });
  }
  const did = slots.flatMap((g) => (g.item && usual.has(g.item.id) ? [g.item.id] : []));
  const was = plan.items.filter((i) => did.includes(i.id)).map((i) => i.id);
  if (did.join() !== was.join()) {
    // the places these had in the routine, in the new order; what wasn't there that day keeps its own
    const out = new Set(left.flatMap((i) => (hidden.has(i.exerciseId) ? [] : [i.id]))), next = [...did];
    const order = r.items.filter((i) => !out.has(i.id)).map((i) => (did.includes(i.id) ? next.shift()! : i.id));
    changes.push({ what: 'order', edits: order.map((itemId, to) => ({ do: 'move', itemId, to })) });
  }
  // two next to each other in both, done in turn in one of them
  const pairs = (list: { id: string; supersetGroup?: string }[]) => new Set(runs(list).flatMap((run) => run.slice(1).map((x, k) => `${run[k].id} ${x.id}`)));
  const now = pairs(slots.map((g) => ({ id: g.item?.id ?? g.slot.id, supersetGroup: g.slot.supersetGroup }))), then = pairs(plan.items);
  for (const [k, { slot, item }] of slots.entries()) {
    const next = slots[k + 1], both = `${item?.id} ${next?.item?.id}`;
    if (!item || !next?.item || now.has(both) === then.has(both) || r.items[r.items.findIndex((i) => i.id === item.id) + 1]?.id !== next.item.id || !usual.has(item.id)) continue;
    changes.push({ what: 'pair', exerciseId: slot.exerciseId, with: next.slot.exerciseId, now: now.has(both) ? 1 : 0, edits: [{ do: 'pair', itemId: item.id, on: now.has(both) }] });
  }
  // last, each into its place among the others
  return { routineId: r.id, changes: [...changes, ...added] };
}

/** A workout done freely, kept as a routine: its exercises with the sets, warm-ups and rest they had, in turn where they were. */
export function routineFromWorkout(records: AnyRecord[], o: { sessionId: string; name: string }): (Edit & { id: string }) | Refused {
  const items = setsOf(records, o.sessionId).filter((g) => knownExercise(records, g.slot.exerciseId)).map((g): RoutineItem => {
    const work = g.sets.filter((s) => s.type === 'working');
    const reps = work.flatMap((s) => (s.done?.reps ? [s.done.reps] : []));
    const p = work[0]?.planned;
    // a range that holds what was done
    const range = p?.repMin !== undefined ? { repMin: p.repMin, repMax: p.repMax } : reps.length ? { repMin: Math.min(...reps), repMax: Math.max(...reps, Math.min(...reps) + 2) } : {};
    const d = work.find((s) => s.done)?.done;
    const item = withNumbers(newItem(records, g.slot.exerciseId), { workingSets: Math.max(1, work.length), warmupSets: g.sets.length - work.length, restSec: g.slot.restSec, ...range, targetDurationSec: d?.durationSec, targetDistanceM: d?.distanceM });
    return grouped(item, g.slot.supersetGroup);
  });
  return items.length ? createRoutine(records, { name: o.name, items }) : no('empty');
}

// ── a shorter one, and a name ────────────────────────────

export interface Shorter {
  /** what stays, in the routine's order */
  items: RoutineItem[];
  /** exercises left out whole */
  out: RoutineItem[];
  minutes: number;
  /** hand these to `editRoutine` with `only: today` to train it this way; empty when all of it fits */
  edits: RoutineEdit[];
}

/**
 * The routine cut to about `minutes`: two sets of each big lift, then the rest of their sets, then two of each smaller
 * exercise, then the rest. That order never changes, and it is cut at the first thing that doesn't fit, so a minute less
 * can never bring anything back. A superset goes in or out whole. The first exercise always stays, so very few minutes
 * may answer with a few more.
 */
export function shorten(r: Pick<Routine, 'items'>, minutes: number): Shorter {
  const isBig = (i: RoutineItem) => BIG.has(CATALOG_BY_ID.get(i.exerciseId)?.movement ?? '');
  const groups = runs(r.items);
  // nothing big in it: the first one is the one to keep
  const big = groups.some((g) => g.some(isBig)) ? groups.filter((g) => g.some(isBig)) : groups.slice(0, 1);
  const steps = [big, groups.filter((g) => !big.includes(g))].flatMap((part) => [
    ...part.map((g) => g.map((i) => [i.id, Math.min(2, Math.max(1, i.workingSets ?? SETS))] as const)),
    ...part.flatMap((g) => Array.from({ length: Math.max(0, Math.max(...g.map((i) => i.workingSets ?? SETS)) - 2) }, (_, n) => g.filter((i) => (i.workingSets ?? SETS) >= n + 3).map((i) => [i.id, n + 3] as const))),
  ]);
  const cut = (sets: Map<string, number>) => r.items.flatMap((i) => (sets.has(i.id) ? [{ ...i, workingSets: sets.get(i.id)! }] : []));
  let sets = new Map<string, number>();
  for (const step of steps) {
    const more = new Map([...sets, ...step]);
    if (sets.size && minutesOf({ items: cut(more) }) > minutes) break;
    sets = more;
  }
  const items = cut(sets), out = r.items.filter((i) => !sets.has(i.id));
  return { items, out, minutes: minutesOf({ items }), edits: [
    ...out.map((i): RoutineEdit => ({ do: 'remove', itemId: i.id })),
    ...items.flatMap((i): RoutineEdit[] => (i.workingSets < (r.items.find((x) => x.id === i.id)!.workingSets ?? SETS) ? [{ do: 'set', itemId: i.id, to: { workingSets: i.workingSets } }] : [])),
  ] };
}

export interface Words { en: string; da: string }
const AREA: Record<string, 'push' | 'pull' | 'legs'> = { chest: 'push', triceps: 'push', shoulders: 'push', back: 'pull', biceps: 'pull', forearms: 'pull', quads: 'legs', hamstrings: 'legs', glutes: 'legs', calves: 'legs' };
const NAMED: Record<'push' | 'pull' | 'legs' | 'upper' | 'full', Words> = {
  push: { en: 'Push', da: 'Push' }, pull: { en: 'Pull', da: 'Pull' }, legs: { en: 'Legs', da: 'Ben' }, upper: { en: 'Upper body', da: 'Overkrop' }, full: { en: 'Full body', da: 'Hele kroppen' },
};
/** The muscles as the exercises name them. */
export const MUSCLE_WORDS: Record<string, Words> = {
  chest: { en: 'Chest', da: 'Bryst' }, back: { en: 'Back', da: 'Ryg' }, shoulders: { en: 'Shoulders', da: 'Skuldre' }, biceps: { en: 'Biceps', da: 'Biceps' }, triceps: { en: 'Triceps', da: 'Triceps' },
  forearms: { en: 'Forearms', da: 'Underarme' }, quads: { en: 'Quads', da: 'Lår' }, hamstrings: { en: 'Hamstrings', da: 'Baglår' }, glutes: { en: 'Glutes', da: 'Baller' }, calves: { en: 'Calves', da: 'Lægge' },
  core: { en: 'Core', da: 'Mave' }, cardio: { en: 'Cardio', da: 'Kondition' },
};

/** A name for what is in it so far, to offer until they type their own. Null while it is empty. */
export function suggestName(records: AnyRecord[], exerciseIds: string[]): Words | null {
  const muscles = exerciseIds.flatMap((id) => { const x = exerciseInfo(id, records); const m = x.muscles[0]; return m ? [{ m, pulls: CATALOG_BY_ID.get(id)?.movement === 'pull' }] : []; });
  if (!muscles.length) return null;
  const count = new Map<string, number>();
  for (const { m } of muscles) count.set(m, (count.get(m) ?? 0) + 1);
  // one muscle for everything ("Chest"), or nothing but core and cardio: the muscle itself
  const top = [...count].sort((a, b) => b[1] - a[1])[0][0];
  // a face pull is for the shoulders and still belongs to a pull day
  const areas = muscles.flatMap(({ m, pulls }) => (AREA[m] ? [pulls && m === 'shoulders' ? 'pull' as const : AREA[m]] : []));
  if (!areas.length || (count.size === 1 && AREA[top] !== 'legs')) return MUSCLE_WORDS[top] ?? { en: top, da: top };
  const share = (a: string) => areas.filter((x) => x === a).length / areas.length;
  for (const a of ['push', 'pull', 'legs'] as const) if (share(a) >= 0.8) return NAMED[a];
  return share('legs') === 0 || share('legs') < 0.2 ? NAMED.upper : NAMED.full;
}
