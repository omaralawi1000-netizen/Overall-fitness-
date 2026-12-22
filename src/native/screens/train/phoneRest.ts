// What the phone itself has to know about the rest on the workout screen (data/restAlert.ts tells it): when it ends and
// the words for its alert. Read from the saved workout alone, so it is right after any change: a tick, −15/+15, skip, an
// untick, pause, finish, Undo, the Coach, or a save that failed and was taken back.
import type { AnyRecord, Settings } from '../../../engine/model';
import { countable, exerciseInfo, nextSet, performances, shownSets } from '../../../engine/training';
import { openDrafts, setsOf } from '../../../engine/workout';
import { nextLine, t, type Lang } from './words';

/** One rest as the phone is told it (modules/aven-core, RestRules.kt reads it): when it ends, and its alert's words. */
export interface PhoneRest { id: string; endsAt: number; title: string; over: string; next: string }

/** The rest running in the open workout, or null when there is none to wait for (no workout, no rest, paused). */
export function phoneRest(records: AnyRecord[], lang: Lang): PhoneRest | null {
  // the same open workout as the screen (data.ts, useTrain): the newest
  const session = openDrafts(records).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0];
  const rest = session?.rest;
  if (!rest || session.state === 'paused' || rest.pausedLeftMs !== undefined) return null;
  return {
    id: `${session.id}/${rest.afterSetId ?? ''}/${rest.startedAt}`,
    endsAt: Math.round(rest.endsAt),
    title: t(lang, 'rest'),
    over: t(lang, 'restOver'),
    next: nextWords(records, session.id, lang),
  };
}

function nextWords(records: AnyRecord[], sessionId: string, lang: Lang): string {
  const next = nextSet(records, sessionId);
  if (!next) return t(lang, 'allDone');
  const x = exerciseInfo(next.slot.exerciseId, records);
  const sets = setsOf(records, sessionId).find((g) => g.slot.id === next.slot.id)!.sets;
  const last = performances(records, next.slot.exerciseId, sessionId)[0]?.sets.filter(countable).map((s) => s.done!) ?? [];
  const shown = shownSets(sets, last).find((s) => s.set.id === next.set.id)!;
  const unit = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.units.weight ?? 'kg';
  const line = nextLine(x, shown.set, String(shown.number ?? ''), shown.values, unit, lang);
  return `${line.name} · ${line.set} · ${line.numbers}`;
}

/**
 * Sends each new rest to the phone, one at a time and always the latest: `tell` skips what the phone already knows,
 * `again` sends it regardless (back in the app: the phone may have been told nothing while it was closed). One that
 * could not be sent goes again at once (the phone's side may just have been restarting), then with the next change.
 */
export function restTeller(send: (rest: PhoneRest | null) => Promise<void>, failed: (why: unknown) => void) {
  let want: PhoneRest | null = null;
  let known: string | undefined; // what the phone has, or is being told
  let busy = false;
  const go = async () => {
    if (busy) return;
    busy = true;
    let failing: string | undefined; // what could not be sent just now: tried once more, then left
    while (known !== JSON.stringify(want)) {
      const now = known = JSON.stringify(want);
      try { await send(want); } catch (e) {
        known = undefined;
        failed(e);
        if (failing === now && now === JSON.stringify(want)) break;
        failing = now;
      }
    }
    busy = false;
  };
  return {
    tell(rest: PhoneRest | null) { want = rest; void go(); },
    again(rest: PhoneRest | null) { want = rest; known = undefined; void go(); },
  };
}
