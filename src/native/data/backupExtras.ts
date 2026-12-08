/**
 * What a backup from the phone carries beside the records (src/engine/backup.ts `Extras`): the Coach's own store (its
 * conversation, ratings and spend; never the Claude key, which stays in secure storage) and the live workout's lines
 * the history doesn't hold yet. Memory, ping history and settings are already records; there are no photos yet.
 */
import { CHAT_KEYS, type Msg } from '../../coach/chat';
import { FEEDBACK_KEY } from '../../coach/feedback';
import type { Extras, ExtrasSource } from '../../engine/backup';
import { kept } from '../coach/kept';
import * as core from '../modules/aven-core';

const COACH_KEYS = [...Object.values(CHAT_KEYS), FEEDBACK_KEY];

/** Read at the backup's cut-off, in one step (no waiting in between). */
export function phoneExtras(): ExtrasSource {
  const coach: Record<string, string> = {};
  for (const k of COACH_KEYS) {
    const v = kept.get<unknown>(k, undefined);
    if (v !== undefined) coach[k] = JSON.stringify(v);
  }
  return { coach, journal: core.unrecorded().lines };
}

/**
 * The Coach's store from a file, brought in only where this phone has no conversation yet (a new install, a moved
 * phone): a conversation already here is never overwritten. Returns a line saying what happened, or nothing.
 */
export function bringInCoach(x: Extras | undefined): string | undefined {
  if (!x?.coach || !Object.keys(x.coach).length) return undefined;
  if (kept.get<Msg[]>(CHAT_KEYS.msgs, []).length) return 'The Coach conversation on this phone was kept; the one in the file was not brought in.';
  for (const [k, v] of Object.entries(x.coach)) if (COACH_KEYS.includes(k)) kept.put(k, JSON.parse(v));
  return 'The Coach conversation came back.';
}
