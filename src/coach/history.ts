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
export interface Past { id: string; role: string; text: string; at: number; more?: string }
/** a screen message: the Coach's expanded answer (More) lives on its card and is kept too */
type Live = Past & { a?: object }

const INDEX = 'a2:coach.hist';
/** chunks live under a generation `g` (0 = the first, then a name each restore makes up), so a restore can write a whole new set and switch only when it is complete */
const chunkKey = (g: number | string, i: number) => (g ? `a2:coach.hist.g${g}.${i}` : `a2:coach.hist.${i}`);
const CHUNK = 200;

const slim = (m: Live): Past => {
  const more = m.more ?? (m.a as { more?: unknown } | undefined)?.more;
  return { id: m.id, role: m.role, text: m.text, at: m.at, ...(typeof more === 'string' && more ? { more } : {}) };
};
const valid = (m: unknown): m is Live => !!m && typeof m === 'object' && typeof (m as Past).id === 'string' && typeof (m as Past).role === 'string' && typeof (m as Past).text === 'string' && Number.isFinite((m as Past).at);
const rows = (v: unknown): Past[] => (Array.isArray(v) ? v.filter(valid).map(slim) : []);
const idx = (k: Kept): { n: number; g: number | string } => {
  const x = k.get<{ n?: unknown; g?: unknown }>(INDEX, {}) ?? {};
  const ok = (v: unknown) => typeof v === 'number' && v >= 0 && Number.isInteger(v);
  return { n: ok(x.n) ? (x.n as number) : 0, g: ok(x.g) ? (x.g as number) : typeof x.g === 'string' && /^[a-z0-9]{1,40}$/.test(x.g) ? x.g : 0 };
};
const saved = (r: boolean | void) => r !== false;

/** Moves messages (oldest first) into the history. True when they are safely kept, so the screen may drop them. */
export function archive(k: Kept, msgs: readonly Live[]): boolean {
  if (!msgs.length) return true;
  const { n, g } = idx(k);
  const last = n ? rows(k.get<unknown>(chunkKey(g, n - 1), [])) : [];
  // a replay can only overlap the newest chunks: as many as the batch could span, and two at least
  const back = Math.min(n, Math.max(2, Math.ceil(msgs.length / CHUNK) + 1));
  const have = new Set<string>();
  for (let i = n - back; i < n; i++) for (const m of i === n - 1 ? last : rows(k.get<unknown>(chunkKey(g, i), []))) have.add(m.id);
  // pruned messages are normally newer than everything kept. One that is not (a replay after a restore moved newer messages in) is checked against all of it
  const newest = last.reduce((t, m) => Math.max(t, m.at), 0);
  if (msgs.some((m) => m.at <= newest && !have.has(m.id))) for (const m of past(k)) have.add(m.id);
  const add = msgs.filter((m) => !have.has(m.id)).map(slim);
  if (!add.length) return true;
  let i = n ? n - 1 : 0;
  let cur = n ? last : [];
  for (const m of add) {
    if (cur.length >= CHUNK) { if (!saved(k.put(chunkKey(g, i), cur))) return false; i++; cur = []; }
    cur.push(m);
  }
  if (!saved(k.put(chunkKey(g, i), cur))) return false;
  return i + 1 === n || saved(k.put(INDEX, { v: 1, n: i + 1, g }));
}

/** Every old message, oldest first. A damaged chunk is skipped, the rest is still read. If a restore switched to a new set while this was reading, it reads again. */
export function past(k: Kept): Past[] {
  for (let tries = 0; ; tries++) {
    const { n, g } = idx(k);
    const out: Past[] = [];
    for (let i = 0; i < n; i++) out.push(...rows(k.get<unknown>(chunkKey(g, i), [])));
    const after = idx(k);
    if ((after.n === n && after.g === g) || tries >= 3) return out;
  }
}

const merged = (...lists: Past[][]): Past[] => {
  const seen = new Map<string, Past>();
  for (const l of lists) for (const m of l) if (!seen.has(m.id)) seen.set(m.id, slim(m));
  return [...seen.values()].sort((a, b) => a.at - b.at);
};

const rowsOf = (l: readonly Live[]): Past[] => l.filter(valid).map(slim);

/** The whole history for a backup: old messages and the ones on screen, each once, oldest first. */
export function everything(k: Kept, live: readonly Live[]): Past[] { return merged(past(k), rowsOf(live)); }

/**
 * A restored backup's messages join the history (a restore never deletes a chat). Those already on screen or here are
 * skipped by id. Returns how many were new, or null when they could not be saved (nothing was changed then).
 */
export function mergeIn(k: Kept, incoming: readonly Past[], live: readonly Live[]): number | null {
  // another tab may archive while this runs (no lock exists): the index and newest chunk are noted BEFORE the history is read,
  // and if either moved by the time the new set is ready, stop and let the person run it again
  const old = idx(k);
  const tip = () => JSON.stringify([k.get<unknown>(INDEX, null), old.n ? k.get<unknown>(chunkKey(old.g, old.n - 1), null) : null]);
  const seen = tip();
  const mine = past(k);
  const known = new Set([...mine, ...rowsOf(live)].map((m) => m.id));
  const fresh = rows(incoming).filter((m) => !known.has(m.id));
  if (!fresh.length) return 0;
  const all = merged(mine, fresh);
  // a whole new set of chunks first; the index moves to it only when every one is saved, so a full phone or a kill leaves the old history as it was
  // every restore stages under its own name, so two tabs restoring at once never touch each other's chunks
  const g = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const n = Math.ceil(all.length / CHUNK);
  const written: number[] = [];
  const undo = () => { for (const i of written) k.put(chunkKey(g, i), []); return null; }; // give the staged space back
  for (let i = 0; i < n; i++) {
    if (!saved(k.put(chunkKey(g, i), all.slice(i * CHUNK, (i + 1) * CHUNK)))) { written.push(i); return undo(); }
    written.push(i);
  }
  if (tip() !== seen || !saved(k.put(INDEX, { v: 1, n, g }))) return undo();
  for (let i = 0; i < old.n; i++) k.put(chunkKey(old.g, i), []); // the old set is no longer read: empty it to give the space back
  return fresh.length;
}

/** The one key a phone backup's Coach store carries the whole history under (src/native/data/backupExtras.ts). */
export const PAST_KEY = 'a2:coach.past';
/** The whole history as the text a backup stores, or nothing when there is none. `msgsKey` is where the screen's own messages are kept. */
export function pastForBackup(k: Kept, msgsKey: string): string | undefined {
  const all = everything(k, rows(k.get<unknown>(msgsKey, [])));
  return all.length ? JSON.stringify(all) : undefined;
}
/** A backup's history joins this phone's (never replacing it). Returns how many messages were new, or null when they could not be saved. */
export function restorePast(k: Kept, text: string | undefined, msgsKey: string): number | null {
  if (!text) return 0;
  let list: unknown;
  try { list = JSON.parse(text); } catch { return 0; }
  return mergeIn(k, rows(list), rows(k.get<unknown>(msgsKey, [])));
}

/** What this phone's talk was before a file's came in, for the Undo of that file. */
const BEFORE = 'a2:coach.before';
interface Before { by: string; at: number; store: Record<string, unknown>; /** the file was taken back: `store` is the talk from it, for putting it back */ back?: true }
/** The parts of the Coach's store that are the talk itself, and what they are on a phone without one. The rest (ratings, spend) is only filled in where there is none. */
export interface TalkKeys { all: readonly string[]; msgs: string; talk: string; none: Record<string, unknown> }

/**
 * The Coach's store from a file. A talk of their own here is never written over: the file's comes in where there is none, or
 * where there is only the first talk (`first`), which then goes to the old chats. The questions that one asked stay asked.
 * Returns what happened to the talk; `mineKept`: the file's stayed out.
 */
export function talkIn(k: Kept, coach: Record<string, string>, keys: TalkKeys, o: { first: boolean; by: string; at: number }): 'in' | 'mineKept' {
  const here = k.get<Live[]>(keys.msgs, []), theirs = rows(coach[keys.msgs] ? JSON.parse(coach[keys.msgs]) : []);
  if (here.length && !(o.first && theirs.length && archive(k, here))) return 'mineKept';
  const parts = Object.keys(keys.none), was = k.get<{ met?: object } | null>(keys.talk, null)?.met;
  k.put(BEFORE, { by: o.by, at: o.at, store: Object.fromEntries(parts.map((p) => [p, k.get<unknown>(p, keys.none[p])])) } satisfies Before);
  for (const p of keys.all) {
    if (coach[p] === undefined || !(parts.includes(p) || k.get<unknown>(p, undefined) === undefined)) continue;
    const v = JSON.parse(coach[p]) as { met?: object };
    k.put(p, p === keys.talk && was && v && !v.met ? { ...v, met: { ...was, open: undefined, done: true } } : v);
  }
  return 'in';
}
/**
 * The Undo of that file (`to` 'before'): the talk from before is back; and the file put back in (`to` 'file'): its talk is
 * again. Not when they have written in the one that is there now since it came. True when they changed places.
 */
export function talkBack(k: Kept, by: string, msgsKey: string, to: 'before' | 'file', at: number): boolean {
  const was = k.get<Before | null>(BEFORE, null);
  if (was?.by !== by || !!was.back !== (to === 'file') || k.get<Live[]>(msgsKey, []).some((m) => m.role === 'me' && m.at > was.at)) return false;
  const now = Object.fromEntries(Object.keys(was.store).map((p) => [p, k.get<unknown>(p, null)]));
  for (const [p, v] of Object.entries(was.store)) k.put(p, v);
  k.put(BEFORE, { by, at, store: now, ...(to === 'before' ? { back: true } : {}) } satisfies Before);
  return true;
}

/**
 * The talk in a backup, for the phone it is brought into: a restore brings the entries, not the changes that made them, so
 * the Undo under an old answer has nothing to undo here. What it did stays on the card, marked `gone`, and the button goes.
 */
export async function withoutDeadUndo(coach: Record<string, string>, msgsKey: string, here: (actionId: string) => Promise<boolean>): Promise<Record<string, string>> {
  let msgs: unknown;
  try { msgs = JSON.parse(coach[msgsKey]); } catch { return coach; }
  if (!Array.isArray(msgs)) return coach;
  for (const m of msgs as { a?: { did?: { actionId: string; gone?: true }[] } }[]) for (const d of m?.a?.did ?? []) if (!await here(d.actionId)) d.gone = true;
  return { ...coach, [msgsKey]: JSON.stringify(msgs) };
}

export { valid as isPast };
