// The feel test's world (docs/DESIGN.md 9, built 9 Dec): the made-up Thursday of tests/home/story.test.ts, running on a
// clock of its own, so every moment of the planned frames can be reached on the emulator and pressed for real. Log,
// Start, Done and Skip change this world the way his data would change; Undo puts the world back as it was before that
// one press. Nothing here touches his real data. When the home moves onto his data, this file goes and the facts come
// from the engine instead; story.ts and present.ts stay as they are.
import type { Facts, Lang } from '../../home/story';
import type { Command } from '../../home/present';
import { FRI, pull, T, THU, thursday } from '../../home/thursday';

type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

/** Pull's rows in the demo: four sets; the last one went up to 66 kg (the frames' result). */
const ROWS = [64, 64, 64, 66].map((kg, i) => ({ id: `rows-${i + 1}`, kg, reps: 8 }));
const REST_S = 90;
/** Where the demo Thursday is lived, for the page's sun: Aarhus, as DESIGN.md 9.6 point 9 (the sun 1.5° up at 15:20
 *  on 10 Dec, down at 15:37). The page's own default is Utrecht, where it sets about 50 min later. On his data this is
 *  his phone's place. */
export const WHERE = { lat: 56.15, lon: 10.2 } as const;

export interface World {
  protein: number;
  logged: Slot[];
  pullDone: boolean;
  running?: { id: string; done: number; started: number; last: number; restUntil?: number; restAfter?: string };
  finished?: { endedAt: number; newPlace?: string; best: number };
  /** The place the moment shows (the page's prefix). */
  place: 'ba' | 'ci';
}

/** The clock: wall-clock minutes from a Monday (story.ts), moving in real time from where a moment set it. `real`: the
 *  clock is the phone's own time of day (the sample Thursday's stories, today's date, the real sun); a stepped-to moment
 *  is not. */
export interface Clock { base: number; t0: number; real?: boolean }
export const minutes = (c: Clock, ms: number) => c.base + (ms - c.t0) / 60000;

export interface Moment { name: string; at: number; world: World }
const before: World = { protein: 0, logged: [], pullDone: false, place: 'ba' };
const fed: World = { ...before, protein: 80, logged: ['breakfast', 'lunch'] };
const trained: World = { ...fed, pullDone: true, place: 'ci' };
/** The moments of the planned frames, in the day's order. Long-press the date to step through them. */
export const MOMENTS: Moment[] = [
  { name: 'Wake up', at: T(THU, 6, 40), world: before },
  { name: 'Lunch', at: T(THU, 12, 5), world: { ...before, protein: 38, logged: ['breakfast'] } },
  { name: 'Lunch not logged', at: T(THU, 13, 10), world: { ...before, protein: 38, logged: ['breakfast'] } },
  { name: 'After work', at: T(THU, 14, 40), world: fed },
  { name: 'Before training', at: T(THU, 15, 20), world: fed },
  { name: 'In the middle of Pull', at: T(THU, 15, 46), world: { ...fed, running: { id: 'pull-3', done: 2, started: -26 * 60000, last: -60000, restUntil: 72000, restAfter: 'rows-2' } } },
  { name: 'Just trained', at: T(THU, 16, 25), world: { ...trained, finished: { endedAt: T(THU, 16, 20), newPlace: 'City Bay', best: 66 } } },
  { name: 'Evening', at: T(THU, 19, 40), world: { ...trained, protein: 120 } },
  { name: 'Late evening', at: T(THU, 22, 40), world: { ...trained, protein: 165, logged: ['breakfast', 'lunch', 'dinner'] } },
  { name: 'After midnight', at: T(FRI, 0, 40), world: { ...trained, protein: 165, logged: ['breakfast', 'lunch', 'dinner'] } },
];

/** A moment's world with its relative times (running, rest) made real at `ms`. */
export function enter(m: Moment, ms: number): { world: World; clock: Clock } {
  const r = m.world.running;
  const world = r ? { ...m.world, running: { ...r, started: ms + r.started, last: ms + r.last, restUntil: r.restUntil == null ? undefined : ms + r.restUntil } } : m.world;
  return { world, clock: { base: m.at, t0: ms } };
}

/**
 * Opens on the phone's own time (13 Dec, for the OnePlus feel test): the time of day now is laid on the sample Thursday
 * (before 04:00 on its Friday, so after midnight stays after midnight), with the world of the latest moment at or
 * before it. The stories are still the sample day's; the clock, the date line and the place's sun are real.
 */
export function realNow(ms: number): { world: World; clock: Clock; at: number } {
  const d = new Date(ms);
  const tod = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  const base = d.getHours() < 4 ? T(FRI, 0) + tod : T(THU, 0) + tod;
  let at = 0;
  MOMENTS.forEach((m, i) => { if (m.at <= base) at = i; });
  const { world } = enter(MOMENTS[at], ms);
  return { world, clock: { base, t0: ms, real: true }, at };
}

/** The facts story.ts reads, from the world at this moment. */
export function facts(w: World, c: Clock, ms: number): Omit<Facts, 'seen' | 'visit'> {
  const now = Math.floor(minutes(c, ms));
  const base = thursday(now);
  const r = w.running;
  const resting = r?.restUntil != null && ms < r.restUntil;
  const next = r ? ROWS[r.done] : undefined;
  return {
    ...base,
    sessions: [pull(THU, w.pullDone ? { done: true } : {}), ...base.sessions.slice(1)],
    food: { ...base.food, proteinLogged: w.protein, logged: w.logged },
    running: r && next ? {
      id: r.id, name: { en: 'Pull', da: 'Pull' }, phase: resting ? 'rest' : 'work',
      next: { setId: next.id, lift: { en: 'Rows', da: 'Roning' }, kg: next.kg, reps: next.reps, set: r.done + 1, of: ROWS.length },
      restLeftS: resting ? Math.ceil((r.restUntil! - ms) / 1000) : undefined,
      restAfterSetId: resting ? r.restAfter : undefined,
      idleMin: (ms - r.last) / 60000, elapsedMin: (ms - r.started) / 60000,
    } : undefined,
    finished: w.finished ? {
      id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, endedAt: w.finished.endedAt, newPlace: w.finished.newPlace,
      key: { lift: { en: 'Rows', da: 'Roning' }, kg: w.finished.best, reps: 8, targetKg: 64 },
    } : undefined,
  };
}

/**
 * What a press does to the world. `finish` says the workout just ended (the home then flies to the next place).
 * `open` and `end` (a lift left idle) are handled by the home: Open goes to Train, End finishes.
 */
export function apply(w: World, cmd: Command, c: Clock, ms: number): { world: World; finish?: boolean } {
  switch (cmd.kind) {
    case 'logMeal': {
      const logged = cmd.slot === 'extra' || w.logged.includes(cmd.slot) ? w.logged : [...w.logged, cmd.slot];
      return { world: { ...w, logged, protein: w.protein + cmd.protein } };
    }
    case 'start':
      return { world: { ...w, finished: undefined, running: { id: cmd.sessionId, done: 0, started: ms, last: ms } } };
    case 'doneSet': {
      const r = w.running;
      if (!r || ROWS[r.done]?.id !== cmd.setId) return { world: w };
      const done = r.done + 1;
      if (done >= ROWS.length) return finish(w, c, ms, done);
      return { world: { ...w, running: { ...r, done, last: ms, restUntil: ms + REST_S * 1000, restAfter: cmd.setId } } };
    }
    case 'skipRest': {
      const r = w.running;
      if (!r || r.restAfter !== cmd.afterSetId) return { world: w };
      return { world: { ...w, running: { ...r, restUntil: undefined, last: ms } } };
    }
    case 'end':
      return finish(w, c, ms, w.running?.done ?? 0);
    default:
      return { world: w };
  }
}

/** The workout ends after `done` sets: the result is the heaviest set he did. */
function finish(w: World, c: Clock, ms: number, done: number): { world: World; finish: boolean } {
  const best = Math.max(...ROWS.slice(0, done).map((s) => s.kg), ROWS[0].kg);
  return { world: { ...w, running: undefined, pullDone: true, finished: { endedAt: Math.floor(minutes(c, ms)), best } }, finish: true };
}

const DAYS: Record<Lang, string[]> = {
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  da: ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'],
};
/** The date line: "Thursday 10 Dec" / "Torsdag 10. dec." The demo week is the one of Thursday 10 December. */
export function dateLine(c: Clock, ms: number, l: Lang): string {
  if (c.real) {
    const t = new Date(ms);
    const wd = (t.getDay() + 6) % 7;
    const mon = t.toLocaleString('en', { month: 'short' });
    const monDa = ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'][t.getMonth()];
    return l === 'en' ? `${DAYS.en[wd]} ${t.getDate()} ${mon}` : `${DAYS.da[wd]} ${t.getDate()}. ${monDa}`;
  }
  const d = Math.floor(minutes(c, ms) / 1440);
  const n = 7 + d;
  return l === 'en' ? `${DAYS.en[d % 7]} ${n} Dec` : `${DAYS.da[d % 7]} ${n}. dec.`;
}
/** The hour the place draws, as a decimal (15.5 = 15:30). */
export const hourOf = (c: Clock, ms: number) => (((minutes(c, ms) % 1440) + 1440) % 1440) / 60;
