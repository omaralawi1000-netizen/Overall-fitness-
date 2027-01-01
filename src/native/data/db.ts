/**
 * The app's one real database: Omar's data, in the phone's SQLite (aven2.db), opened once and shared by every screen.
 * The test databases (selfTest.ts) are separate files and never touch it.
 */
import { DB_NAME, Engine, type Result } from '../../engine/engine';
import { CHAT_WORDS } from '../../coach/words';
import { APP_LANG } from '../lang';
import { forgetNote, toast } from '../nav';
import { sqliteStore } from '../../engine/sqlite';
import { openSql } from './expoSql';
import { canTryAgain, notSaved } from '../../engine/notSaved';
import { mendWaterGoal } from '../../engine/importOld';
import { phone } from './phone';
import { noteProblem } from './problems';

const open = async () => Object.assign(await Engine.open({ name: DB_NAME, store: await sqliteStore(await openSql('aven2.db'), DB_NAME) }), { phone });

/** Written down, and in the phone's log for the rehearsal, which opens Aven new many times (data-proof.mjs). */
const notOpened = (err: unknown) => { console.warn(`[aven-db] not opened: ${String(err)}`); noteProblem('database', err); };

let opening: Promise<Engine> | null = null;
export function appEngine(): Promise<Engine> {
  if (!opening) {
    // a second try by itself: the pages wait for this one promise and would stand empty until Aven is opened again
    opening = open().catch((err) => { notOpened(err); return open(); });
    // once per try, however many are waiting on it
    opening.catch((err) => { opening = null; notOpened(err); });
    // behind the first page, and never in its way
    opening.then(mendWaterGoal).catch((err) => noteProblem('database', err));
  }
  return opening;
}

/** Undo from the app's note. When the engine keeps things as they are (he changed it since), that is said, never silent. */
export function takeBack(e: Engine, id: string): void {
  void e.undo(id).then((r) => {
    if (r.status === 'conflict') toast(CHAT_WORDS[APP_LANG].undoChanged);
    else if (r.status === 'failed' && r.error?.code !== 'alreadyUndone') toast(CHAT_WORDS[APP_LANG].undoFailed);
  });
}

/**
 * A tap's change shows at once and is saved behind it. If the save fails, the engine takes the change
 * back; this says so and why, with Try again where that can help (same action id, so it can never land twice). Never
 * silent (Codex, 13 Dec). The note goes by itself, so it never stays over the page's own buttons (OnePlus, 24 Dec).
 */
export function sayIfNotSaved(e: Engine, id: string, result: Promise<Result>, label: string): void {
  void result.then((r) => { if (r.status === 'failed') noteProblem('saving', r.error); }, () => undefined);
  e.watchSave(id, result, (tryAgain, error) => {
    forgetNote(id);
    toast(notSaved(APP_LANG, error, label), canTryAgain(error) ? () => {
      if (!tryAgain()) toast(`Not saved: ${label}. It changed since, so do it again if you still want it.`, undefined, 'Undo', { sticky: true, ms: 8000 });
    } : undefined, 'Try again', { sticky: true, ms: canTryAgain(error) ? 20_000 : 8000 });
  });
}
