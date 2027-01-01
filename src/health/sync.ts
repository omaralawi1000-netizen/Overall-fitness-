/**
 * One sync of the watch: the latest days in, then what is older (once), then weight and food out. What the phone gives and
 * keeps comes in through `WatchPort`, so this runs in the tests as it does in the app (src/native/data/watch.ts).
 *
 * It can stop anywhere, by a crash or because the phone is locked: what was written stays, and the next sync goes on from
 * the last piece that was finished. Reading or sending a piece twice changes nothing.
 */
import type { Engine } from '../engine/engine';
import { WATCH_GONE } from '../engine/backup';
import { echoes, leaving, planSend, planTakeBack, type Echo, type Sent } from './send';
import { awayTooLong, olderWindow, planWatch, recentWindow, watchAction, WATCH_KINDS, type ReadWindow, type WatchKind, type WatchMemory, type WatchRead } from './watch';

/** What Android lets Aven do right now (Watch.kt `state`). */
export interface WatchState { supported: boolean; reads?: WatchKind[]; writes?: ('weight' | 'food')[]; history?: boolean; background?: boolean; ask?: string[] }
/** Kept on the phone, never in a backup: what is connected and sent belongs to this phone. */
export interface WatchKept extends WatchMemory {
  on: boolean;
  send: boolean;
  sent: Sent;
  echoes: Echo[];
  /** what the older days were read for: something allowed later, or that couldn't be read then, has older days of its own */
  could?: string[];
  /** how many syncs in a row some kind couldn't be read: one that never can must not hold up the rest */
  stuck?: number;
  /** the last sync that got through, also when one kind of number didn't */
  syncedAt?: number;
  /** what couldn't be read or sent the last time */
  failed?: (WatchKind | 'send' | 'save')[];
}
/** What this reading has brought in so far: new or changed, from now back to `back`. */
export interface CameIn { back: number; sleep: number; workouts: number; weights: number; days: number }
export interface WatchPort {
  /** what the screens are in */
  lang?: 'en' | 'da';
  state(): WatchState;
  read(w: ReadWindow): Promise<WatchRead>;
  /** SendPlan */
  write(plan: ReturnType<typeof planTakeBack>): Promise<void>;
  /** the step notes up to this moment are saved */
  forgetNotes(upTo: number): void;
  kept(): WatchKept;
  keep(k: WatchKept): void;
  /** after every piece that is saved, for the screen */
  came?(c: CameIn): void;
  /** false: the app went to the background, so no new piece is begun */
  going(): boolean;
}

export const FRESH: WatchKept = { on: false, send: false, sent: {}, echoes: [] };

/** True when it got through what it could; false when it stopped because the app went away, so it goes on as soon as the app is back. */
export async function syncWatch(e: Engine, port: WatchPort): Promise<boolean> {
  const change = (more: Partial<WatchKept>) => port.keep({ ...port.kept(), ...more });
  const s = port.state();
  if (!port.kept().on || !s.supported || !s.reads?.length) return true;

  let came: CameIn = { back: 0, sleep: 0, workouts: 0, weights: 0, days: 0 };
  /** One piece of days read and written; what couldn't be read. */
  const piece = async (w: ReadWindow): Promise<NonNullable<WatchKept['failed']>> => {
    const read = await port.read(w);
    await e.refresh();
    const plan = planWatch(e.allRecords(), read, { tz: e.moment().tz, gone: await e.meta<string[]>(WATCH_GONE), echoes: port.kept().echoes, lang: port.lang }), action = watchAction(plan);
    if (action) { const r = await e.commit(action); if (r.status === 'failed' || r.status === 'conflict') return ['save']; }
    came = { back: w.from, sleep: came.sleep + plan.sleep, workouts: came.workouts + plan.workouts, weights: came.weights + plan.weights, days: came.days + plan.days };
    port.came?.(came);
    if (read.notes?.length) port.forgetNotes(read.notes.at(-1)![0]);
    return WATCH_KINDS.filter((k) => read.kinds[k] === 'failed');
  };

  const { now, tz } = e.moment(), times = port.kept().stuck ?? 0;
  const failed = await piece(recentWindow(port.kept(), now, tz));
  /** Read again at the next sync? A few times; a kind that never can be read is left out then, and the days go on. All of them at
   *  once, or one that could be read a moment ago, is Health Connect asking for a pause: skipping those days would lose them. */
  const again = (lost: string[]) => lost.includes('save') || (lost.length > 0 && (times < 3 || lost.length >= s.reads!.length || (times < 20 && lost.some((k) => !(failed as string[]).includes(k)))));
  const stop = again(failed);
  const allowed = [...s.reads, ...(s.history ? ['history'] : [])], able = allowed.filter((k) => !(failed as string[]).includes(k)), had = (port.kept().could ?? []).filter((k) => allowed.includes(k));
  if (able.some((k) => !had.includes(k)) || awayTooLong(port.kept(), now)) change({ backTo: undefined, backDone: undefined });
  // going on without a kind: when it can be read again, its older days come after all
  change({ could: [...new Set([...had, ...able])].filter((k) => stop || able.includes(k)) });
  change({ failed, ...(failed.includes('save') ? {} : { syncedAt: now }), ...(stop ? {} : { lastAt: now }) });
  await sendAll(e, port);

  let missed = failed.length > 0;
  for (let w = olderWindow(port.kept(), now, tz); w && !stop && port.going() && port.kept().on; w = olderWindow(port.kept(), now, tz)) {
    const lost = await piece(w);
    missed ||= lost.length > 0;
    if (again(lost)) break;
    change({ backTo: w.from, could: port.kept().could?.filter((k) => !(lost as string[]).includes(k) || !(failed as string[]).includes(k)) });
  }
  change({ stuck: missed ? (port.kept().stuck ?? 0) + 1 : 0, ...(!olderWindow(port.kept(), now, tz) ? { backDone: true } : {}) });
  return port.going() || !!port.kept().backDone;
}

/** Weight and food out, if the person wants that and Android allows it. */
export async function sendAll(e: Engine, port: WatchPort): Promise<void> {
  const k = port.kept(), s = port.state();
  if (!k.on || !k.send || !s.writes?.length) return;
  const { now, tz } = e.moment();
  const out = planSend(e.allRecords(), k.sent, { now, tz, may: { weight: s.writes.includes('weight'), food: s.writes.includes('food') } });
  const others = (port.kept().failed ?? []).filter((x) => x !== 'send');
  if (!out.any) { port.keep({ ...port.kept(), sent: out.sent, failed: others }); return; }
  // known as Aven's own before it leaves, or a crash in between would let Samsung's copy in as a new weight, or leave an entry there nobody knows of
  port.keep({ ...port.kept(), echoes: echoes(k.echoes, out.plan), sent: leaving(k.sent, out.plan) });
  try {
    await port.write(out.plan);
    port.keep({ ...port.kept(), sent: out.sent, failed: others });
  } catch { port.keep({ ...port.kept(), failed: [...others, 'send'] }); }
}

/** "Stop sending, and take out what Aven put there." Never beside a sync (src/native/data/watch.ts `takeOut`). When it fails sending is on, so it can be tried again. */
export async function takeBack(port: WatchPort): Promise<boolean> {
  const plan = planTakeBack(port.kept().sent);
  port.keep({ ...port.kept(), sent: leaving(port.kept().sent, plan) });
  try { await port.write(plan); } catch { port.keep({ ...port.kept(), send: true }); return false; }
  port.keep({ ...port.kept(), send: false, sent: {} });
  return true;
}
