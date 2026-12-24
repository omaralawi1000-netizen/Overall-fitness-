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
import { noteProblem } from './problems';

let opening: Promise<Engine> | null = null;
export function appEngine(): Promise<Engine> {
  if (!opening) {
    opening = (async () => Engine.open({ name: DB_NAME, store: await sqliteStore(await openSql('aven2.db'), DB_NAME) }))();
    // once per try, however many are waiting on it
    opening.catch((err) => { opening = null; noteProblem('database', err); });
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
 * A tap's change shows at once and is saved behind it. If the save fails (the phone's storage is full), the engine takes
 * the change back; this says so, with Try again (same action id, so it can never land twice). Never silent (Codex, 13 Dec).
 */
export function sayIfNotSaved(e: Engine, id: string, result: Promise<Result>, label: string): void {
  void result.then((r) => { if (r.status === 'failed') noteProblem('saving', r.error); }, () => undefined);
  e.watchSave(id, result, (tryAgain) => {
    forgetNote(id);
    toast(`Couldn't save: ${label}. Your phone may be out of space.`, () => {
      if (!tryAgain()) toast(`Not saved: ${label}. It changed since, so do it again if you still want it.`, undefined, 'Undo', { sticky: true });
    }, 'Try again', { sticky: true });
  });
}
