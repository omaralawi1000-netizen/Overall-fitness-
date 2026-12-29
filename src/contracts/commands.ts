/**
 * DRAFT contract (docs/contracts.md): the one list of commands (MASTER-PLAN.md §2.1).
 *
 * Every way of changing his data (a tap, the Coach, a lock-screen button, the watch, voice) names one of these commands.
 * Each command has a name, a plain description, who decides it, its parameters, and its Undo. Two owners:
 * - `core`: the live workout. The native workout core accepts or refuses on the spot and writes a journal line
 *   (`journal.ts`); the engine records the line later and never judges it again.
 * - `engine`: everything else. Code checks, applies through the engine's action log (one action, Undo-able) and
 *   verifies by reading back (today's Coach pipeline in `src/coach/actions.ts`: validate, check, apply, verify, Undo).
 *
 * The request envelope is the same for both: a request id (a retry or a double tap with the same id gets the first
 * answer), the source, the wall-clock time and, for the core, the revision the button was drawn for.
 */
import type { Proposal } from '../coach/actions';
import type { Source } from '../engine/model';
import { isDayKey } from '../engine/time';

export const COMMANDS_FORMAT = 1;

export type Owner = 'core' | 'engine';
/** Where a request came from. The engine's own `Source` is derived from it when a line is recorded. */
export type Surface = 'screen' | 'lock' | 'watch' | 'coach' | 'voice' | 'system';
export const SURFACES: readonly Surface[] = ['screen', 'lock', 'watch', 'coach', 'voice', 'system'];
/** The source history records for each surface (a lock-screen button is a tap). */
export const SURFACE_SOURCE: Record<Surface, Source> = { screen: 'tap', lock: 'tap', watch: 'watch', coach: 'coach', voice: 'voice', system: 'system' };

export type Param =
  | { t: 'id' }
  | { t: 'text'; min?: number; max: number }
  | { t: 'day' }
  | { t: 'num'; min: number; max: number; int?: true }
  | { t: 'one'; of: readonly string[] }
  | { t: 'bool' }
  /** a whole list of workout sets (journal.ts `CoreSet[]`), checked by journal.ts */
  | { t: 'sets' }
  /** the rest a workout taken over is in (journal.ts `workout.adopt`) */
  | { t: 'rest' };
type P = Param & { optional?: true };

export interface CommandSpec {
  name: string;
  /** plain words, for people and for the Coach's picker */
  says: string;
  owner: Owner;
  params: Record<string, P>;
  /** how it is undone: the core's `undo.last`, the engine's Undo of its action, or not at all (time passing) */
  undo: 'undo.last' | 'engine' | 'none';
  /** the surfaces allowed to send it */
  from: readonly Surface[];
  /** the Coach action this command is today (src/coach/actions.ts), until the Coach calls commands by name */
  coach?: Proposal['name'];
}

const id: P = { t: 'id' };
const day: P = { t: 'day' };
const opt = (p: Param): P => ({ ...p, optional: true });
const n = (min: number, max: number, int?: true): Param => ({ t: 'num', min, max, ...(int ? { int } : {}) });
const PEOPLE: readonly Surface[] = ['screen', 'lock', 'watch', 'coach', 'voice'];
const ENGINE: readonly Surface[] = ['screen', 'coach', 'voice'];

/** The sane-number limits the core checks itself (MASTER-PLAN.md §2.2: "is the number sane"). */
export const LIMITS = { kg: n(0, 1000), reps: n(1, 500, true), durationSec: n(1, 86_400, true), distanceM: n(0, 1_000_000), restAddSec: n(-600, 600, true) } as const;

const NUMBERS: Record<string, P> = { kg: opt(LIMITS.kg), reps: opt(LIMITS.reps), durationSec: opt(LIMITS.durationSec), distanceM: opt(LIMITS.distanceM) };
/** What the lock screen's words are written in. */
const words: Record<string, P> = { lang: opt({ t: 'one', of: ['en', 'da'] }), unit: opt({ t: 'one', of: ['kg', 'lb'] }) };

export const COMMANDS: readonly CommandSpec[] = [
  // ── the live workout: the native core decides (journal.ts) ──
  { name: 'workout.start', owner: 'core', undo: 'none', from: ['screen', 'coach', 'voice'], says: 'Start a workout: the engine prepares the id and the sets, the core takes it over.',
    params: { title: { t: 'text', min: 1, max: 80 }, routineId: opt(id), sets: { t: 'sets' }, ...words } },
  { name: 'workout.adopt', owner: 'core', undo: 'none', from: ['screen'], says: 'Take the open workout as history has it now: after every change made in the app, an Undo, an update or a restart.',
    params: { title: { t: 'text', min: 1, max: 80 }, routineId: opt(id), sets: { t: 'sets' }, rest: opt({ t: 'rest' }), paused: opt({ t: 'bool' }), afterSeq: n(0, 1e9, true), ...words } },
  { name: 'set.done', owner: 'core', undo: 'undo.last', from: PEOPLE, says: 'Log a set, with these numbers or as planned, and start its rest. The lock screen and the watch log only the next one.',
    params: { setId: id, ...NUMBERS } },
  { name: 'set.adjust', owner: 'core', undo: 'undo.last', from: PEOPLE, says: 'Change the next set\'s weight, reps, time or distance before it is done.',
    params: { setId: id, ...NUMBERS } },
  { name: 'rest.add', owner: 'core', undo: 'none', from: PEOPLE, says: 'Make the rest longer (+30) or shorter (−15).',
    params: { sec: LIMITS.restAddSec } },
  { name: 'rest.skip', owner: 'core', undo: 'none', from: PEOPLE, says: 'End the rest now.', params: {} },
  { name: 'workout.pause', owner: 'core', undo: 'none', from: PEOPLE, says: 'Pause the workout; its rest stands still.', params: {} },
  { name: 'workout.resume', owner: 'core', undo: 'none', from: PEOPLE, says: 'Carry on with a paused workout.', params: {} },
  { name: 'undo.last', owner: 'core', undo: 'none', from: PEOPLE, says: 'Undo the last set logged, change or edit of the running workout.', params: {} },
  { name: 'workout.edit', owner: 'core', undo: 'undo.last', from: ['screen', 'coach', 'voice'], says: 'Swap, add, delete or reorder sets: the engine works out the new list, the core commits it.',
    params: { sets: { t: 'sets' } } },
  { name: 'workout.finish', owner: 'core', undo: 'none', from: PEOPLE, says: 'Finish the workout or throw it away; the core lets go of it.',
    params: { how: opt({ t: 'one', of: ['finished', 'discarded', 'closed'] }), end: opt({ t: 'one', of: ['now', 'lastSet'] }) } },
  { name: 'rest.alarm', owner: 'core', undo: 'none', from: ['system'], says: 'An alarm or the service timer says a rest may be over.',
    params: { ticket: id } },
  { name: 'rest.alerted', owner: 'core', undo: 'none', from: ['system'], says: 'The rest-over alert was asked of Android, or left quiet because it is too late.',
    params: { ticket: id, how: { t: 'one', of: ['asked', 'quiet'] } } },
  { name: 'clock.moved', owner: 'core', undo: 'none', from: ['system'], says: 'The phone\'s clock was set, or the phone restarted: the core puts its times right.', params: {} },

  // ── everything else: the engine decides (today's Coach actions) ──
  { name: 'target.set', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'set_target', says: 'Set a daily target (kcal, protein, carbs, fat, fibre, water).',
    params: { key: { t: 'one', of: ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'waterMl'] }, value: n(0, 10_000) } },
  { name: 'memory.remember', owner: 'engine', undo: 'engine', from: ['coach'], coach: 'remember', says: 'Remember something about him.',
    params: { text: { t: 'text', min: 2, max: 200 }, topic: { t: 'one', of: ['about', 'goal', 'promise', 'preference', 'health', 'life'] }, from: opt(day), until: opt(day), replacesId: opt(id) } },
  { name: 'memory.forget', owner: 'engine', undo: 'engine', from: ['screen', 'coach'], coach: 'forget', says: 'Forget a remembered note.', params: { memoryId: id } },
  { name: 'workout.shorten', owner: 'engine', undo: 'engine', from: ['coach'], coach: 'shorten_workout', says: 'Trim the remaining sets to fit the minutes left.',
    params: { sessionId: id, minutes: n(1, 600, true) } },
  { name: 'checkin.ask', owner: 'engine', undo: 'engine', from: ['coach'], coach: 'check_in', says: 'Ask him a question after a workout or wrestling, as he asked.',
    params: { after: { t: 'one', of: ['workout', 'wrestling'] }, question: { t: 'text', min: 2, max: 160 }, eventDay: { t: 'text', max: 10 }, memoryId: id, nextStart: opt({ t: 'bool' }) } },
  { name: 'checkin.close', owner: 'engine', undo: 'engine', from: ['screen', 'coach'], coach: 'close_check_in', says: 'Close a check-in, with what he answered.',
    params: { itemId: id, outcome: opt({ t: 'text', max: 200 }) } },
  { name: 'checkin.quiet', owner: 'engine', undo: 'engine', from: ['screen', 'coach'], coach: 'quiet_check_ins', says: 'Stop starting a topic he asked the Coach to leave.',
    params: { topic: { t: 'one', of: ['consistency', 'food', 'sleep', 'weight'] } } },
  { name: 'water.log', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'log_water', says: 'Log water.', params: { ml: n(1, 6000), day: opt(day) } },
  { name: 'weight.log', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'log_weight', says: 'Log a weigh-in.', params: { kg: n(20, 400), day: opt(day) } },
  { name: 'plan.move', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'move_session', says: 'Move the session planned on one day to another, this week only.', params: { from: day, to: day } },
  { name: 'plan.move_item', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'move_planned', says: 'Move one planned session or sport to another day, or let two days trade.',
    params: { day, key: { t: 'text', max: 60 }, to: day, clash: opt({ t: 'one', of: ['swap'] }) } },
  { name: 'plan.skip', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'skip_sessions', says: 'Skip planned sessions between two days, all or one routine\'s.',
    params: { from: day, to: day, routine: opt({ t: 'text', max: 60 }) } },
  // one step of a change in the Coach's words (change-plan.ts CHANGE_PLAN_TOOL says what each field holds)
  { name: 'plan.change', owner: 'engine', undo: 'engine', from: ['coach', 'voice'], coach: 'change_plan', says: 'Change a routine or the week: swap, add, remove, new, day, move, break.',
    params: { change: { t: 'text', min: 2, max: 20 }, routine: opt({ t: 'text', max: 60 }), exercise: opt({ t: 'text', max: 80 }), to: opt({ t: 'text', max: 600 }), when: opt({ t: 'text', max: 80 }) } },
  { name: 'food.log_estimate', owner: 'engine', undo: 'engine', from: ['coach', 'voice'], coach: 'log_food', says: 'Log a food he said he ate, from an estimate, shown as an estimate.',
    params: { food: { t: 'text', min: 2, max: 80 }, amount: n(0.1, 3000), unit: { t: 'one', of: ['g', 'ml', 'piece', 'portion'] }, kcal: n(0, 4000), protein: n(0, 250),
      meal: opt({ t: 'one', of: ['breakfast', 'lunch', 'dinner', 'snack'] }), day: opt(day), countWord: opt({ t: 'text', max: 40 }), recipeYield: opt(n(1, 100)) } },
  // a sentence with several foods is one action, so one Undo, holding one of these for each
  { name: 'food.log', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'log_foods', says: 'Log a food from the app\'s own list, with its real numbers.',
    params: { foodId: id, amount: n(0.1, 3000), unit: { t: 'one', of: ['g', 'ml', 'portion'] }, portionId: opt(id), estimated: opt({ t: 'bool' }),
      meal: opt({ t: 'one', of: ['breakfast', 'lunch', 'dinner', 'snack'] }), day: opt(day) } },
  { name: 'activity.log', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'log_activity', says: 'Log wrestling, a run or another sport, with only what he said about it.',
    params: { type: { t: 'text', min: 2, max: 20 }, title: opt({ t: 'text', max: 60 }), minutes: opt(n(1, 1440)), distanceM: opt(n(1, 1_000_000)), rounds: opt(n(1, 100, true)),
      intensity: opt(n(1, 3, true)), day: opt(day) } },
  { name: 'workout.start_routine', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'start_workout', says: 'Start one of his workouts now.', params: { routineId: id } },
  { name: 'change.undo', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'undo_last', says: 'Take back an earlier change by its action id.', params: { actionId: id } },
  { name: 'food.fix', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'fix_food', says: 'Correct the amount of one of today\'s foods; code scales its numbers.', params: { foodId: id, amount: n(0.1, 3000) } },
  { name: 'log.fix', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'fix_log', says: 'Correct the amount of a water log or a weigh-in.', params: { entryId: id, amount: n(1, 6000) } },
  { name: 'set.log', owner: 'engine', undo: 'engine', from: ['coach', 'voice'], coach: 'log_set', says: 'Log or correct a set by words, outside a workout the core is running.',
    params: { sessionId: id, setId: id, setRev: n(0, 1e9, true), reps: LIMITS.reps, kg: opt(LIMITS.kg), correct: opt({ t: 'bool' }) } },
  { name: 'sets.log', owner: 'engine', undo: 'engine', from: ['coach', 'voice'], coach: 'log_sets', says: 'Log sets he says he did: into the workout that is open, else into that day\'s.',
    params: { exercise: { t: 'text', max: 80 }, sets: n(1, 20, true), reps: LIMITS.reps, kg: LIMITS.kg, day } },
  // several sets, or a whole meal, in one sentence are one action, so one Undo, holding one of these for each
  { name: 'set.fix', owner: 'engine', undo: 'engine', from: ['coach', 'voice'], coach: 'fix_sets', says: 'Put a set of the open workout right, make it a warm-up, or take it away.',
    params: { setId: id, setRev: n(0, 1e9, true), drop: opt({ t: 'bool' }), warm: opt({ t: 'bool' }), reps: opt(LIMITS.reps), kg: opt(LIMITS.kg), rpe: opt(n(1, 10)) } },
  { name: 'food.copy', owner: 'engine', undo: 'engine', from: ['coach', 'voice'], coach: 'copy_foods', says: 'Log a food of an earlier day once more, all of it or a part.',
    params: { foodId: id, times: n(0.05, 20), day, meal: opt({ t: 'one', of: ['breakfast', 'lunch', 'dinner', 'snack'] }) } },
  { name: 'sleep.log', owner: 'engine', undo: 'engine', from: ['coach', 'voice'], coach: 'log_sleep', says: 'Log how long he says he slept. It wins over what the watch measured.', params: { minutes: n(20, 1080), day } },
  { name: 'measurement.log', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'log_measure', says: 'Log a body measurement.',
    params: { part: { t: 'one', of: ['waist', 'chest', 'hips', 'arm', 'thigh', 'neck'] }, cm: n(10, 300), day } },
  { name: 'entry.delete', owner: 'engine', undo: 'engine', from: ENGINE, coach: 'delete_entry', says: 'Delete one food, water, weigh-in, measurement or practice.', params: { entryId: id } },
  { name: 'set.undo_log', owner: 'engine', undo: 'none', from: ['coach', 'voice'], coach: 'undo_set_log', says: 'Undo a set the Coach just logged by words.',
    params: { setId: id, setRev: n(0, 1e9, true), actionId: id } },
];

export const BY_NAME: ReadonlyMap<string, CommandSpec> = new Map(COMMANDS.map((c) => [c.name, c]));

/** One request, from any surface, for any command. */
export interface CommandRequest {
  /** a retry or a second tap of the same drawn button carries the same id and gets the first answer */
  requestId: string;
  command: string;
  params: Record<string, unknown>;
  source: Surface;
  /** wall-clock ms */
  atWall: number;
  /** core commands only: the running workout and the revision the button was drawn for */
  workoutId?: string;
  forRev?: number;
  /** core commands only: the phone's time-since-boot clock in ms (rests are timed on it) */
  atMono?: number;
  /** core commands only, filled in by the core: which run of the phone this is (time-since-boot starts again with it) */
  boot?: number;
}

/** The answer every surface gets. A second request with the same id gets the first answer again. */
export type CommandAnswer =
  | { status: 'accepted'; rev?: number; seq?: number; actionId?: string; label?: string }
  | { status: 'refused'; reason: string; rev?: number };

function readParam(p: Param, v: unknown): string | undefined {
  switch (p.t) {
    case 'id': return typeof v === 'string' && v.length > 0 && v.length <= 100 ? undefined : 'not an id';
    case 'text': return typeof v === 'string' && v.trim().length >= (p.min ?? 0) && v.length <= p.max ? undefined : `text of ${p.min ?? 0}–${p.max} characters`;
    case 'day': return isDayKey(v) ? undefined : 'not YYYY-MM-DD';
    case 'num': return typeof v === 'number' && Number.isFinite(v) && v >= p.min && v <= p.max && (!p.int || Number.isInteger(v)) ? undefined : `a ${p.int ? 'whole ' : ''}number ${p.min}–${p.max}`;
    case 'one': return typeof v === 'string' && p.of.includes(v) ? undefined : `one of ${p.of.join(', ')}`;
    case 'bool': return typeof v === 'boolean' ? undefined : 'true or false';
    case 'sets': return Array.isArray(v) ? undefined : 'a list of sets';
    case 'rest': return readRest(v);
  }
}

function readRest(v: unknown): string | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'not a rest';
  const o = v as Record<string, unknown>;
  const unknown = Object.keys(o).find((k) => !['afterSetId', 'totalSec', 'endsAtWall', 'leftMs'].includes(k));
  if (unknown) return `unknown field ${unknown}`;
  const bad = readParam({ t: 'id' }, o.afterSetId) ?? readParam({ t: 'num', min: 0, max: 86_400 }, o.totalSec);
  if (bad) return bad;
  if (typeof o.endsAtWall !== 'number' || !Number.isFinite(o.endsAtWall)) return 'no end time';
  return o.leftMs === undefined ? undefined : readParam({ t: 'num', min: 0, max: 86_400_000 }, o.leftMs);
}

/** Check a command's parameters against its spec: nothing missing, nothing unknown, every value in range. */
export function readParams(spec: CommandSpec, raw: unknown): { ok: true; params: Record<string, unknown> } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'params must be an object' };
  const o = raw as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!Object.hasOwn(spec.params, k)) return { ok: false, error: `unknown parameter ${k}` };
  for (const [k, p] of Object.entries(spec.params)) {
    if (o[k] === undefined) { if (p.optional) continue; return { ok: false, error: `${k} is missing` }; }
    const bad = readParam(p, o[k]);
    if (bad) return { ok: false, error: `${k}: ${bad}` };
  }
  return { ok: true, params: o };
}

/** Check a whole request: a known command, from a surface allowed to send it, with the fields its owner needs. */
export function readRequest(raw: unknown): { ok: true; request: CommandRequest; spec: CommandSpec } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'not an object' };
  const o = raw as Record<string, unknown>;
  if (typeof o.requestId !== 'string' || !o.requestId || o.requestId.length > 100) return { ok: false, error: 'no request id' };
  const spec = typeof o.command === 'string' ? BY_NAME.get(o.command) : undefined;
  if (!spec) return { ok: false, error: `unknown command ${String(o.command)}` };
  if (!SURFACES.includes(o.source as Surface)) return { ok: false, error: 'unknown source' };
  if (!spec.from.includes(o.source as Surface)) return { ok: false, error: `${spec.name} cannot come from ${String(o.source)}` };
  if (typeof o.atWall !== 'number' || !Number.isFinite(o.atWall)) return { ok: false, error: 'no wall-clock time' };
  if (spec.owner === 'core') {
    if (typeof o.workoutId !== 'string' || !o.workoutId) return { ok: false, error: 'no workout id' };
    if (typeof o.forRev !== 'number' || !Number.isSafeInteger(o.forRev) || o.forRev < 0) return { ok: false, error: 'no revision' };
    if (typeof o.atMono !== 'number' || !Number.isFinite(o.atMono) || o.atMono < 0) return { ok: false, error: 'no time-since-boot' };
    if (o.boot !== undefined && (typeof o.boot !== 'number' || !Number.isFinite(o.boot))) return { ok: false, error: 'boot is not a number' };
  }
  const params = readParams(spec, o.params ?? {});
  if (!params.ok) return params;
  return { ok: true, spec, request: { ...(o as unknown as CommandRequest), params: params.params } };
}
