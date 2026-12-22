/**
 * What the phone itself has to know about the rest on the workout screen, so it can say when it is over with the app
 * locked or closed (docs/workout.md, "When the phone is locked"; the app's side is src/native/data/restAlert.ts). Read
 * from the saved workout alone, so it is right after any change: a tick, −15/+15, skip, an untick, pause, finish, Undo,
 * the Coach, or a save that failed and was taken back.
 */
import type { AnyRecord, SetDone, Settings, WorkSet } from './model';
import { countable, exerciseInfo, nextSet, performances, shownSets, type ExerciseInfo } from './training';
import type { WeightUnit } from './units';
import { openDrafts, setsOf } from './workout';

export interface RunningRest {
  /** the same for one rest however often its end moves */
  id: string;
  endsAt: number;
  unit: WeightUnit;
  /** the set to do after it, with the number and values the screen shows; null when every set is done */
  next: { exercise: ExerciseInfo; set: WorkSet; number: number | null; values: Omit<SetDone, 'at'> } | null;
}

/** The rest running in the open workout, or null when there is none to wait for (no workout, no rest, paused). */
export function runningRest(records: AnyRecord[]): RunningRest | null {
  // the same open workout as the screen (screens/train/data.ts, useTrain): the newest
  const session = openDrafts(records).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0];
  const rest = session?.rest;
  if (!rest || session.state === 'paused' || rest.pausedLeftMs !== undefined) return null;
  // paused once it was over: resuming puts its end at that very moment, and it has been said already
  if (session.events.some((x) => x.type === 'resume' && x.at === rest.endsAt)) return null;
  return {
    id: `${session.id}/${rest.afterSetId ?? ''}/${rest.startedAt}`,
    endsAt: Math.round(rest.endsAt),
    unit: records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.units.weight ?? 'kg',
    next: upNext(records, session.id),
  };
}

function upNext(records: AnyRecord[], sessionId: string): RunningRest['next'] {
  const next = nextSet(records, sessionId);
  if (!next) return null;
  const sets = setsOf(records, sessionId).find((g) => g.slot.id === next.slot.id)!.sets;
  const last = performances(records, next.slot.exerciseId, sessionId)[0]?.sets.filter(countable).map((s) => s.done!) ?? [];
  const { set, number, values } = shownSets(sets, last).find((s) => s.set.id === next.set.id)!;
  return { exercise: exerciseInfo(next.slot.exerciseId, records), set, number, values };
}

/**
 * Sends each new rest to the phone, one at a time and always the latest: `tell` skips what the phone already knows,
 * `again` sends it regardless (back in the app: the phone may have been told nothing while it was closed). One that
 * could not be sent goes again at once (the phone's side may just have been restarting), then with the next change.
 */
export function restTeller<T>(send: (rest: T | null) => Promise<void>, failed: (why: unknown) => void) {
  let want: T | null = null;
  let known: string | undefined; // what the phone has, or is being told
  let busy = false;
  const go = async () => {
    if (busy) return;
    busy = true;
    let failing: string | undefined; // what could not be sent just now: tried once more, then left
    while (known !== JSON.stringify(want)) {
      const now = known = JSON.stringify(want);
      try { await send(want); failing = undefined; } catch (e) {
        known = undefined;
        failed(e);
        if (failing === now && now === JSON.stringify(want)) break;
        failing = now;
      }
    }
    busy = false;
  };
  return {
    tell(rest: T | null) { want = rest; void go(); },
    again(rest: T | null) { want = rest; known = undefined; void go(); },
  };
}
