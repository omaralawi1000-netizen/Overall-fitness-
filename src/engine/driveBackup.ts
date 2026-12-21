/**
 * The copy that leaves the phone: full backups in the person's own Google Drive, made by the app itself, and brought
 * back on any phone. The rules and the whole run, with Google's sign-in, the network, the settings and the clock handed
 * in (the phone's side is src/native/data/driveBackup.ts). Same file as every other backup (backup.ts), so a copy
 * downloaded by hand from Drive also comes in through "Bring in a backup".
 *
 * - Asks Google only for `drive.file`: it can see and change the files it made, nothing else in the Drive.
 * - When: as the app opens or is left, if the last copy is 3 hours old, and soon after a workout is finished. Nothing is
 *   sent when nothing changed, except a fresh copy once a week in case the old ones were deleted in Drive.
 * - Every copy is a new file, never written over. Google's own digest of what arrived must equal ours before it counts.
 * - Each install tidies up only after itself (`install`), so a new, almost empty phone or a test phone can never push out
 *   the copies of the phone that was lost. Of its own it keeps the newest of each of the last 7 days and of each of the
 *   last 6 months, and the one with the most records. The rest goes to Drive's bin (30 days), never deleted outright.
 * - A copy that wouldn't pass the restore check is kept, marked, never counted, and nothing is binned that time.
 * - An empty app sends nothing. Failures wait 10 minutes; a week without a good copy is said out loud (`staleDays`).
 * Tests: tests/engine/drive-backup.test.ts, against a stand-in Google Drive.
 */
import { exportBackup, parseBackup, type ExtrasSource } from './backup';
import type { Engine } from './engine';
import { dayKeyAt } from './time';
import { canonicalJson, newId, sha256 } from './util';

export const DRIVE_FOLDER = 'Aven 2 backups';
export const KEEP_DAYS = 7, KEEP_MONTHS = 6;
const HOUR = 3_600_000, DAY = 24 * HOUR;
const GAP = 3 * HOUR, HOLD = 10 * 60_000, STALE = 7 * DAY;
const API = 'https://www.googleapis.com';

export type DriveProblem =
  | 'signin' | 'cancelled' | 'scope' | 'setup' | 'noplay' | 'offline' | 'apioff' | 'full' | 'busy' | 'mismatch' | 'gone' | 'badcopy' | 'drive' | 'phone';
export class DriveError extends Error {
  constructor(public problem: DriveProblem, public detail = '') {
    super(`${DRIVE_SAYS[problem].replace(/ It tries again by itself\.$/, '').replace(/\.$/, '')}${detail ? ` (${detail})` : ''}`);
  }
}

/** What went wrong, for the card. */
export const DRIVE_SAYS: Record<DriveProblem, string> = {
  signin: 'Google needs you to connect again.',
  cancelled: 'Google\'s window was closed before it finished.',
  scope: 'Google Drive was left unticked. Connect again and allow it.',
  setup: 'Google doesn\'t know this app yet. The one-time setup in Google Cloud isn\'t finished.',
  noplay: 'This phone has no working Google Play services.',
  offline: 'No connection to Google Drive. It tries again by itself.',
  apioff: 'The Google Drive API is off in your Google Cloud project.',
  full: 'Your Google Drive is full. Free some space there.',
  busy: 'Google Drive is busy. It tries again by itself.',
  mismatch: 'The copy arrived damaged, so it doesn\'t count. It tries again by itself.',
  gone: 'That copy is no longer in your Drive.',
  badcopy: 'The last copy didn\'t pass the restore check. It was kept, and no older copy was removed.',
  drive: 'Google Drive didn\'t answer as expected. It tries again by itself.',
  phone: 'The copy couldn\'t be made on this phone. It tries again by itself.',
};

/** One copy in Drive. `mine`: made by this install. */
export interface DriveCopy { id: string; at: number; live: number; device: string; mine: boolean; bad: boolean }

export interface DriveState {
  on: boolean;
  /** this install's own mark on its copies; a reinstall gets a new one */
  install: string;
  /** the Google account the copies go to */
  account?: string;
  connectedAt?: number;
  /** when the last copy landed, and what was in it */
  at?: number;
  sum?: string;
  /** when the last copy that passes the restore check landed */
  goodAt?: number;
  failedAt?: number;
  problem?: DriveProblem;
  detail?: string;
  /** the last day it said the copies had stopped */
  saidDay?: string;
}

export interface DriveDeps {
  /** the saved settings text, null before the first save; may throw */
  readSettings(): string | null;
  writeSettings(text: string): void;
  /** Google's pass for `drive.file`. `ask`: may show Google's window (from a tap), always letting the person pick the account. Throws a DriveError. */
  token(o: { ask: boolean; account?: string }): Promise<string>;
  /** a pass Google refused: forget it, so the next one is new */
  dropToken(token: string): Promise<void>;
  fetch(url: string, init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }): Promise<Response>;
  engine(): Promise<Engine>;
  extras?: () => ExtrasSource;
  /** what the person calls this phone */
  device(): string;
  now(): number;
  tz(): string;
}

/**
 * Google's sign-in refusing, as one of ours. `message` starts with Google's own number (CommonStatusCodes): 16 closed
 * by the person, 7 network, 10 or "[28444] Developer console is not set up correctly" an app Google doesn't know.
 */
export function signInProblem(code: string, message: string): DriveProblem {
  if (code === 'ERR_SIGNIN') return 'signin';
  if (code === 'ERR_SCOPE') return 'scope';
  const n = /^(-?\d+):/.exec(message)?.[1];
  if (n === '10' || /28444|developer console|UNREGISTERED_ON_API_CONSOLE/i.test(message)) return 'setup';
  if (code === 'ERR_CANCELLED' || n === '16' || n === '12501') return 'cancelled';
  if (n === '7' || n === '15' || n === '20') return 'offline';
  if (n === '4' || n === '5') return 'signin';
  if (n === '17' || n === '1' || n === '2' || n === '3' || n === '9') return 'noplay';
  return 'drive';
}

/** Which of this install's copies go to the bin after a new one landed. `fresh` always stays. */
export function toBin(copies: readonly DriveCopy[], fresh: DriveCopy, tz: string): DriveCopy[] {
  const mine = [fresh, ...copies.filter((c) => c.mine && !c.bad && c.id !== fresh.id)].sort((a, b) => b.at - a.at);
  const keep = new Set<string>([fresh.id, [...mine].sort((a, b) => b.live - a.live || b.at - a.at)[0].id]);
  for (const [size, limit] of [[10, KEEP_DAYS], [7, KEEP_MONTHS]]) {
    const seen = new Set<string>();
    for (const c of mine) {
      const k = dayKeyAt(c.at, tz).slice(0, size);
      if (!seen.has(k) && seen.size < limit) { seen.add(k); keep.add(c.id); }
    }
  }
  return mine.filter((c) => !keep.has(c.id));
}

/** Google's refusal as one of ours. */
export async function refusal(res: Response): Promise<DriveError> {
  let said = '';
  try { said = (await res.text()).slice(0, 2000); } catch { /* the status is all there is */ }
  const problem: DriveProblem = res.status === 401 ? 'signin'
    : /storageQuotaExceeded/i.test(said) ? 'full'
    : /accessNotConfigured|SERVICE_DISABLED|has not been used|is disabled/i.test(said) ? 'apioff'
    : /insufficient/i.test(said) ? 'scope'
    : res.status === 429 || res.status >= 500 || /rateLimit|quotaExceeded/i.test(said) ? 'busy'
    : res.status === 404 ? 'gone'
    : 'drive';
  const reason = /"reason":\s*"([^"]+)"/.exec(said)?.[1];
  return new DriveError(problem, `${res.status}${reason ? ` ${reason}` : ''}`);
}

type FileRow = { id: string; createdTime?: string; sha256Checksum?: string; properties?: Record<string, string> };
const two = (n: number) => String(n).padStart(2, '0');

export function driveBackup(d: DriveDeps) {
  let state: DriveState | null = null;
  let busy: Promise<void> | null = null;
  let forcedNext = false;
  /** kept in memory too, for a phone too full to save its settings */
  let failedAt: number | undefined;
  const listeners = new Set<() => void>();

  function get(): DriveState {
    if (state) return state;
    try {
      const p = JSON.parse(d.readSettings() ?? 'null') as Partial<DriveState> | null;
      if (p && typeof p.on === 'boolean' && typeof p.install === 'string' && p.install) state = p as DriveState;
    } catch { /* unreadable: as if never connected; the copies in Drive are untouched and a new connect finds them */ }
    return (state ??= { on: false, install: newId('i') });
  }
  function set(p: Partial<DriveState>) {
    state = { ...get(), ...p };
    try { d.writeSettings(JSON.stringify(state)); } catch { /* a full phone: right for this run, tried again with the next change */ }
    listeners.forEach((l) => l());
  }
  const asError = (err: unknown) => (err instanceof DriveError ? err : new DriveError('phone', String((err as Error)?.message ?? err)));
  const fail = (err: unknown) => {
    const x = asError(err);
    failedAt = d.now();
    set({ problem: x.problem, detail: x.detail, failedAt });
  };

  // ── Google Drive ────────────────────────────────────────────────────────────────────────────────────────────────────

  async function send(url: string, method: string, token: string, body?: string, type = 'application/json; charset=UTF-8'): Promise<Response> {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 120_000);
    try {
      return await d.fetch(url, { method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'Content-Type': type }) }, ...(body === undefined ? {} : { body }), signal: stop.signal });
    } catch (err) {
      throw new DriveError('offline', String((err as Error)?.message ?? err));
    } finally { clearTimeout(timer); }
  }
  /** One call as the connected account; a refused pass is dropped and a new one tried once. */
  async function call(path: string, method = 'GET', body?: unknown): Promise<Response> {
    for (let again = false; ; again = true) {
      const token = await d.token({ ask: false, account: get().account });
      const res = await send(API + path, method, token, body === undefined ? undefined : JSON.stringify(body));
      if (res.ok) return res;
      if (res.status === 401 && !again) { await d.dropToken(token); continue; }
      throw await refusal(res);
    }
  }
  const json = async <T>(r: Promise<Response>): Promise<T> => {
    const res = await r;
    try { return (await res.json()) as T; } catch (err) { throw new DriveError('drive', String(err)); }
  };
  const asked = (what: string) => `properties has { key='aven2' and value='${what}' } and trashed=false`;

  async function files(what: string, fields: string): Promise<FileRow[]> {
    const out: FileRow[] = [];
    let page = '';
    do {
      const q = new URLSearchParams({ q: asked(what), orderBy: 'createdTime desc', pageSize: '100', fields: `nextPageToken,files(${fields})`, ...(page ? { pageToken: page } : {}) });
      const r = await json<{ files?: FileRow[]; nextPageToken?: string }>(call(`/drive/v3/files?${q.toString()}`));
      out.push(...(r.files ?? []));
      page = r.nextPageToken ?? '';
    } while (page);
    return out;
  }
  const asCopy = (f: FileRow): DriveCopy => {
    const p = f.properties ?? {};
    return { id: f.id, at: Number(p.at) || Date.parse(f.createdTime ?? '') || 0, live: Number(p.live) || 0, device: p.device || 'a phone', mine: p.install === get().install, bad: p.check === 'bad' };
  };
  async function copies(): Promise<DriveCopy[]> {
    return (await files('backup', 'id,createdTime,properties')).map(asCopy).sort((a, b) => b.at - a.at);
  }
  /** Looked up every time: a copy put in a folder that was binned meanwhile would be binned with it. */
  async function folder(): Promise<string> {
    const [f] = await files('folder', 'id');
    if (f) return f.id;
    return (await json<{ id: string }>(call('/drive/v3/files?fields=id', 'POST', { name: DRIVE_FOLDER, mimeType: 'application/vnd.google-apps.folder', properties: { aven2: 'folder' } }))).id;
  }
  const bin = (id: string) => call(`/drive/v3/files/${encodeURIComponent(id)}?fields=id`, 'PATCH', { trashed: true });

  /** The whole file or nothing (Google's resumable upload makes the file only once every byte is in), then proven the same. */
  async function upload(text: string, at: number, live: number, bad: boolean): Promise<DriveCopy> {
    const t = new Date(at);
    const device = [...d.device()].slice(0, 28).join(''); // Drive holds 124 bytes for the name and value together
    const properties = { aven2: 'backup', install: get().install, device, at: String(at), live: String(live), ...(bad ? { check: 'bad' } : {}) };
    const name = `aven2-${dayKeyAt(at, d.tz())}-${two(t.getHours())}${two(t.getMinutes())}${two(t.getSeconds())}.json`;
    const start = await call('/upload/drive/v3/files?uploadType=resumable&fields=id,sha256Checksum', 'POST', { name, mimeType: 'application/json', parents: [await folder()], properties });
    const to = start.headers.get('location');
    if (!to) throw new DriveError('drive', 'no upload address');
    const res = await send(to, 'PUT', await d.token({ ask: false, account: get().account }), text, 'application/json');
    if (!res.ok) throw await refusal(res);
    const f = await json<FileRow>(Promise.resolve(res));
    const mine = await sha256(text);
    const theirs = f.sha256Checksum ?? await sha256(await (await call(`/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`)).text());
    if (theirs !== mine) {
      try { await bin(f.id); } catch { /* left there; it fails the restore check by itself */ }
      throw new DriveError('mismatch');
    }
    return { id: f.id, at, live, device, mine: true, bad };
  }

  // ── The run ─────────────────────────────────────────────────────────────────────────────────────────────────────────

  async function run(why: 'force' | 'look' | 'change') {
    const s = get();
    if (!s.on) return;
    const now = d.now();
    const since = (t: number | undefined) => (t === undefined || t > now ? Infinity : now - t); // a clock set back holds nothing off
    if (why !== 'force' && Math.min(since(s.failedAt), since(failedAt)) < HOLD) return;
    try {
      const e = await d.engine();
      if (e.readOnly || !e.allRecords().some((r) => !r.deleted)) return;
      const finished = () => e.all('session').some((x) => x.endedAt !== undefined && x.updatedAt > (s.at ?? 0));
      if (why !== 'force' && !(why === 'look' && since(s.at) >= GAP) && !finished()) return;
      const b = await exportBackup(e, new Date(now), d.extras);
      const live = b.records.filter((r) => !r.deleted).length;
      if (!live) return;
      const sum = await sha256(canonicalJson({ records: b.checksum, coach: b.extras?.coach ?? null, journal: b.extras?.journal ?? null }));
      if (why !== 'force' && sum === s.sum && since(s.at) < STALE) return;
      const text = JSON.stringify(b);
      const bad = !(await parseBackup(text)).ok;
      if (!get().on) return;
      const fresh = await upload(text, now, live, bad);
      failedAt = undefined;
      set({ at: now, sum, ...(bad ? {} : { goodAt: now }), failedAt: undefined, problem: bad ? 'badcopy' : undefined, detail: undefined });
      if (bad) return;
      // the copy is safe by now: a failed tidy-up is left for next time
      try { for (const c of toBin(await copies(), fresh, d.tz())) if (get().on) await bin(c.id); } catch { /* next time */ }
    } catch (err) { fail(err); }
  }

  /** One run at a time. A forced one asked for meanwhile follows it. Never throws. */
  function backUpNow(why: 'force' | 'look' | 'change' = 'look'): Promise<void> {
    if (busy) { forcedNext ||= why === 'force'; return busy; }
    busy = (async () => {
      await run(why);
      while (forcedNext) { forcedNext = false; await run('force'); }
    })().finally(() => { busy = null; });
    return busy;
  }

  return {
    state: get,
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; },
    backUpNow,
    /**
     * From a tap: Google's window (which account, may it use Drive), then on. The first copy is the caller's next step
     * (`backUpNow('force')`). Throws a DriveError, with nothing changed.
     */
    async connect(): Promise<void> {
      try {
        const token = await d.token({ ask: true });
        const res = await send(`${API}/drive/v3/about?fields=user(emailAddress)`, 'GET', token);
        if (!res.ok) throw await refusal(res);
        const account = (await json<{ user?: { emailAddress?: string } }>(Promise.resolve(res))).user?.emailAddress;
        const moved = account !== get().account;
        failedAt = undefined;
        set({ on: true, account, connectedAt: d.now(), failedAt: undefined, problem: undefined, detail: undefined, ...(moved ? { at: undefined, sum: undefined, goodAt: undefined } : {}) });
      } catch (err) {
        const x = asError(err);
        set({ problem: x.problem, detail: x.detail });
        throw x;
      }
    },
    /** Stops the copies. What is in Drive stays there. */
    turnOff() { set({ on: false, problem: undefined, detail: undefined, failedAt: undefined }); },
    /** Every copy in the Drive, from any phone, newest first. Throws a DriveError. */
    copies,
    /** A copy's text, for the same steps as any backup file (what would change first, then "Bring it in"). */
    async read(id: string): Promise<string> { return (await call(`/drive/v3/files/${encodeURIComponent(id)}?alt=media`)).text(); },
    /** Days since the last good copy, once they have stopped for a week; at most once a day. Null when all is well. */
    staleDays(): number | null {
      const s = get(), now = d.now(), from = s.goodAt ?? s.connectedAt;
      if (!s.on || from === undefined || now - from <= STALE) return null;
      const day = dayKeyAt(now, d.tz());
      if (s.saidDay === day) return null;
      set({ saidDay: day });
      return Math.floor((now - from) / DAY);
    },
  };
}
