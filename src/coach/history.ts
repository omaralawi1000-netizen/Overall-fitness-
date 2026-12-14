/**
 * The Coach's old conversations (docs/coach/IN-APP.md "Old chats"). The screen keeps its newest 80 messages; everything
 * that falls off (or is cleared by "New conversation") is moved here first, in small chunks, so nothing is lost.
 *
 * - What the model sees is NOT touched: that is `talk.convo` in send.ts. This file only keeps the person's own history.
 * - Messages are kept slim (who, what, when). The answer cards (facts, checks, Undo) stay only on the live 80.
 * - Chunks of 200: adding a message writes one small chunk, and opening the app reads none of them.
 * - Order of writes is archive first, then the screen drops them. A kill in between leaves a copy in both, never none;
 *   the next save sees the ids already archived and does not add them twice.
 * - Everything starts with `a2`, so "Delete all my data" removes them too.
 */

/** Small saved values: the web page's localStorage, the phone's own key-value store. `put` says false when it could not save. */
export interface Kept { get<T>(k: string, d: T): T; put(k: string, v: unknown): boolean | void }

/** `role` is whatever the screen calls it (me, co, and on the phone line lead, checkIn) */
export interface Past { id: string; role: string; text: string; at: number }
type Live = Past

const INDEX = 'a2:coach.hist';
const chunkKey = (i: number) => `a2:coach.hist.${i}`;
const CHUNK = 200;

const slim = (m: Past): Past => ({ id: m.id, role: m.role, text: m.text, at: m.at });
const valid = (m: unknown): m is Past => !!m && typeof m === 'object' && typeof (m as Past).id === 'string' && typeof (m as Past).role === 'string' && typeof (m as Past).text === 'string' && Number.isFinite((m as Past).at);
const rows = (v: unknown): Past[] => (Array.isArray(v) ? v.filter(valid).map(slim) : []);
const count = (k: Kept): number => { const n = (k.get<{ n?: unknown }>(INDEX, {}) ?? {}).n; return typeof n === 'number' && n >= 0 && Number.isInteger(n) ? n : 0; };
const saved = (r: boolean | void) => r !== false;

/** Moves messages (oldest first) into the history. True when they are safely kept, so the screen may drop them. */
export function archive(k: Kept, msgs: readonly Past[]): boolean {
  if (!msgs.length) return true;
  const n = count(k);
  const last = n ? rows(k.get<unknown>(chunkKey(n - 1), [])) : [];
  const before = n > 1 ? rows(k.get<unknown>(chunkKey(n - 2), [])) : [];
  const have = new Set([...before, ...last].map((m) => m.id));
  const add = msgs.filter((m) => !have.has(m.id)).map(slim);
  if (!add.length) return true;
  let i = n ? n - 1 : 0;
  let cur = n ? last : [];
  for (const m of add) {
    if (cur.length >= CHUNK) { if (!saved(k.put(chunkKey(i), cur))) return false; i++; cur = []; }
    cur.push(m);
  }
  if (!saved(k.put(chunkKey(i), cur))) return false;
  return i + 1 === n || saved(k.put(INDEX, { v: 1, n: i + 1 }));
}

/** Every old message, oldest first. A damaged chunk is skipped, the rest is still read. */
export function past(k: Kept): Past[] {
  const out: Past[] = [];
  for (let i = 0; i < count(k); i++) out.push(...rows(k.get<unknown>(chunkKey(i), [])));
  return out;
}

const merged = (...lists: Past[][]): Past[] => {
  const seen = new Map<string, Past>();
  for (const l of lists) for (const m of l) if (!seen.has(m.id)) seen.set(m.id, slim(m));
  return [...seen.values()].sort((a, b) => a.at - b.at);
};

/** The whole history for a backup: old messages and the ones on screen, each once, oldest first. */
export function everything(k: Kept, live: readonly Live[]): Past[] { return merged(past(k), rows(live)); }

/**
 * A restored backup's messages join the history (a restore never deletes a chat). Those already on screen or here are
 * skipped by id. Returns how many were new.
 */
export function mergeIn(k: Kept, incoming: readonly Past[], live: readonly Live[]): number {
  const mine = past(k);
  const known = new Set([...mine, ...rows(live)].map((m) => m.id));
  const fresh = rows(incoming).filter((m) => !known.has(m.id));
  if (!fresh.length) return 0;
  const all = merged(mine, fresh);
  const n = Math.ceil(all.length / CHUNK);
  for (let i = 0; i < n; i++) if (!saved(k.put(chunkKey(i), all.slice(i * CHUNK, (i + 1) * CHUNK)))) return 0;
  return saved(k.put(INDEX, { v: 1, n })) ? fresh.length : 0;
}

/** The one key a phone backup's Coach store carries the whole history under (src/native/data/backupExtras.ts). */
export const PAST_KEY = 'a2:coach.past';
/** The whole history as the text a backup stores, or nothing when there is none. `msgsKey` is where the screen's own messages are kept. */
export function pastForBackup(k: Kept, msgsKey: string): string | undefined {
  const all = everything(k, rows(k.get<unknown>(msgsKey, [])));
  return all.length ? JSON.stringify(all) : undefined;
}
/** A backup's history joins this phone's (never replacing it). Returns how many messages were new. */
export function restorePast(k: Kept, text: string | undefined, msgsKey: string): number {
  if (!text) return 0;
  let list: unknown;
  try { list = JSON.parse(text); } catch { return 0; }
  return mergeIn(k, rows(list), rows(k.get<unknown>(msgsKey, [])));
}

export { valid as isPast };
