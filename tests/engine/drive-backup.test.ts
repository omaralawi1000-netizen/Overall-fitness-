import { afterEach, describe, expect, it } from 'vitest';
import { readBackupFile, bringIn } from '../../src/engine/backupFile';
import { DRIVE_FOLDER, DriveError, driveBackup, refusal, signInProblem, toBin, type DriveCopy, type DriveDeps } from '../../src/engine/driveBackup';
import type { Engine } from '../../src/engine/engine';
import type { NewRecord, Op } from '../../src/engine/plan';
import { sha256 } from '../../src/engine/util';
import { clock, fresh, water, TZ } from './helpers';

// The Google Drive backup against a stand-in Google: its files, its search, its resumable upload and the ways it says no.
// Not covered here: Google's own sign-in window and the real Drive (docs/native-app.md, "The copy in Google Drive").

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });

type F = { id: string; name: string; mimeType: string; parents: string[]; properties: Record<string, string>; text: string; createdTime: string; trashed: boolean };
/** One Google account's Drive, as an app with `drive.file` sees it. */
function google() {
  const g = {
    files: new Map<string, F>(),
    offline: false,
    /** what the next calls whose path matches answer instead */
    says: null as null | { on: RegExp; status: number; body?: string; times: number },
    noDigest: false,
    /** what arrives instead of what was sent */
    garble: null as null | ((t: string) => string),
    /** passes that still work */
    passes: new Set<string>(),
    calls: [] as string[],
    onPut: null as null | (() => void),
    backups: () => [...g.files.values()].filter((f) => f.properties.aven2 === 'backup' && !f.trashed),
    binned: () => [...g.files.values()].filter((f) => f.trashed),
    now: () => 0,
  };
  let n = 0;
  const uploads = new Map<string, Partial<F>>();
  const j = (v: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(v), { status, headers });
  const fetch: DriveDeps['fetch'] = async (url, init) => {
    const u = new URL(url);
    g.calls.push(`${init.method} ${u.pathname}`);
    if (g.offline) throw new TypeError('Network request failed');
    if (g.says && g.says.times > 0 && g.says.on.test(`${init.method} ${u.pathname}`)) { g.says.times--; return new Response(g.says.body ?? '', { status: g.says.status }); }
    if (!g.passes.has(init.headers.Authorization?.replace('Bearer ', ''))) return j({ error: { code: 401 } }, 401);
    const make = (m: Partial<F>, text: string) => {
      const f: F = { id: `f${++n}`, name: m.name!, mimeType: m.mimeType!, parents: m.parents ?? ['root'], properties: m.properties ?? {}, text, createdTime: new Date(g.now()).toISOString(), trashed: false };
      for (const [k, v] of Object.entries(f.properties)) if (new TextEncoder().encode(k + v).length > 124) throw new Error('property too long');
      for (const p of f.parents) if (p !== 'root' && !g.files.has(p)) throw new Error('no such folder');
      g.files.set(f.id, f);
      return f;
    };
    if (u.pathname === '/drive/v3/about') return j({ user: { emailAddress: 'omar@example.com' } });
    if (u.pathname === '/upload/drive/v3/files' && init.method === 'POST') {
      uploads.set(`u${++n}`, JSON.parse(init.body!));
      return j({}, 200, { Location: `https://www.googleapis.com/session/u${n}` });
    }
    if (u.pathname.startsWith('/session/')) {
      g.onPut?.();
      const text = g.garble ? g.garble(init.body!) : init.body!;
      const f = make(uploads.get(u.pathname.split('/')[2])!, text);
      return j({ id: f.id, ...(g.noDigest ? {} : { sha256Checksum: await sha256(text) }) });
    }
    if (u.pathname === '/drive/v3/files' && init.method === 'POST') return j({ id: make(JSON.parse(init.body!), '').id });
    if (u.pathname === '/drive/v3/files') {
      const q = /^properties has \{ key='(\w+)' and value='(\w+)' \} and trashed=false$/.exec(u.searchParams.get('q')!);
      if (!q) throw new Error(`Google would not understand ${u.searchParams.get('q')}`);
      const all = [...g.files.values()].filter((f) => f.properties[q[1]] === q[2] && !f.trashed).sort((a, b) => (a.createdTime < b.createdTime ? 1 : -1));
      const from = Number(u.searchParams.get('pageToken') ?? 0), size = 5; // small pages, so paging is always used
      return j({ files: all.slice(from, from + size), ...(all.length > from + size ? { nextPageToken: String(from + size) } : {}) });
    }
    const f = g.files.get(decodeURIComponent(u.pathname.split('/')[4] ?? ''));
    if (!f) return j({ error: { code: 404 } }, 404);
    if (init.method === 'PATCH') { Object.assign(f, JSON.parse(init.body!)); return j({ id: f.id }); }
    return new Response(f.text);
  };
  return { g, fetch };
}

/** A phone with a real engine, connected to that Google account. */
async function phone(goo: ReturnType<typeof google>, name = 'S26 Ultra', c = clock()) {
  const { e } = await fresh({ c });
  open.push(e);
  goo.g.now = c.now;
  let passes = 0;
  const p = {
    e, c, settings: null as string | null, settingsFull: false,
    /** Google wants the person before giving a pass */
    needsPerson: false,
    asked: 0, dropped: [] as string[],
    coach: undefined as Record<string, string> | undefined,
    current: '',
    b: null as unknown as ReturnType<typeof driveBackup>,
    restart() { p.b = driveBackup(deps); },
    add: (id: string) => e.commit({ type: 'x', label: 'x', ops: [water(id, 100)] }),
  };
  const deps: DriveDeps = {
    readSettings: () => p.settings,
    writeSettings: (t) => { if (p.settingsFull) throw new Error('disk full'); p.settings = t; },
    async token(o) {
      if (o.ask) p.asked++;
      else if (p.needsPerson) throw new DriveError('signin');
      if (!p.current) { p.current = `${name}-${++passes}`; goo.g.passes.add(p.current); }
      return p.current;
    },
    async dropToken(t) { p.dropped.push(t); if (p.current === t) p.current = ''; },
    fetch: goo.fetch,
    engine: async () => e,
    extras: () => ({ coach: p.coach }),
    device: () => name,
    now: c.now, tz: () => TZ,
  };
  p.restart();
  return p;
}
const session = (id: string, endedAt?: number): Op => ({ op: 'create', record: { id, kind: 'session', name: 'Push', state: endedAt ? 'finished' : 'active', events: [], startedAt: 1, ...(endedAt ? { endedAt } : {}), pausedMs: 0, day: '2026-11-02' } as unknown as NewRecord });

describe('the backup in Google Drive', () => {
  it('sends nothing until it is connected, then a whole backup into its own folder', async () => {
    const goo = google(), p = await phone(goo);
    await p.add('w1');
    await p.b.backUpNow('force');
    expect(goo.g.calls).toEqual([]);

    await p.b.connect();
    await p.b.backUpNow('force');
    const [f] = goo.g.backups();
    expect(goo.g.files.get(f.parents[0])).toMatchObject({ name: DRIVE_FOLDER, mimeType: 'application/vnd.google-apps.folder' });
    expect(f.name).toMatch(/^aven2-2026-11-02-\d{6}\.json$/);
    expect(p.b.state()).toMatchObject({ on: true, account: 'omar@example.com', at: p.c.now() });
    expect(p.b.state().problem).toBeUndefined();
    expect(await p.b.copies()).toMatchObject([{ live: 1, device: 'S26 Ultra', mine: true, bad: false }]);
  });

  it('brings everything back on a new phone, records and Coach, and the new phone never bins the lost one\'s copies', async () => {
    const goo = google(), lost = await phone(goo);
    lost.coach = { 'a2:coach.msgs': '[{"id":"m1"}]' };
    for (let i = 0; i < 12; i++) await lost.add(`w${i}`);
    await lost.b.connect();
    await lost.b.backUpNow('force');

    const c2 = clock(lost.c.now() + DAY), now = await phone(goo, 'New phone', c2);
    await now.b.connect();
    await now.b.backUpNow('force'); // empty: nothing sent
    expect(goo.g.backups()).toHaveLength(1);
    const [copy] = await now.b.copies();
    expect(copy).toMatchObject({ live: 12, device: 'S26 Ultra', mine: false });
    const plan = await readBackupFile(now.e, await now.b.read(copy.id), { now: c2.now(), tz: TZ });
    if (!plan.ok || plan.kind !== 'aven2') throw new Error('not readable');
    expect(plan.writes).toBe(12);
    expect(plan.backup.extras?.coach).toEqual(lost.coach);
    expect((await bringIn(now.e, plan)).status).toBe('saved');
    const byId = (e: Engine) => e.allRecords().sort((a, b) => (a.id < b.id ? -1 : 1));
    expect(byId(now.e)).toEqual(byId(lost.e));

    // months of use on the new phone: the old phone's copy is still there
    for (let d = 0; d < 60; d++) { c2.tick(DAY); await now.add(`n${d}`); await now.b.backUpNow(); }
    expect(goo.g.backups().some((f) => f.id === copy.id)).toBe(true);
    expect(goo.g.backups().length).toBeLessThanOrEqual(1 + 7 + 6 + 1);
    expect(goo.g.binned().length).toBeGreaterThan(40); // to the bin, never deleted
  });

  it('waits three hours between copies, but not after a finished workout, and sends nothing when nothing changed', async () => {
    const goo = google(), p = await phone(goo), n = () => goo.g.backups().length + goo.g.binned().length;
    await p.add('w1'); await p.b.connect(); await p.b.backUpNow('force');
    p.c.tick(HOUR); await p.add('w2'); await p.b.backUpNow();
    expect(n()).toBe(1);
    await p.e.commit({ type: 'x', label: 'x', ops: [session('live')] });
    await p.b.backUpNow('change');
    expect(n()).toBe(1);
    await p.e.commit({ type: 'x', label: 'x', ops: [session('done', p.c.now())] });
    await p.b.backUpNow('change');
    expect(n()).toBe(2);
    p.c.tick(5 * HOUR); await p.b.backUpNow();
    expect(n()).toBe(2); // nothing changed
    await p.add('w3'); await p.b.backUpNow('change');
    expect(n()).toBe(2); // a food or water entry waits for the app to be opened or left
    p.restart(); await p.b.backUpNow();
    expect(n()).toBe(3);
    p.coach = { 'a2:coach.msgs': '[1]' }; p.c.tick(4 * HOUR); await p.b.backUpNow();
    expect(n()).toBe(4); // a Coach chat alone counts as a change
    p.c.tick(8 * DAY); await p.b.backUpNow();
    expect(n()).toBe(5); // a fresh one after a week anyway, in case he emptied the folder
  });

  it('a failure loses nothing: offline, full, busy; it says why, waits ten minutes and comes right', async () => {
    const goo = google(), p = await phone(goo);
    await p.add('w1'); await p.b.connect();
    goo.g.offline = true; await p.b.backUpNow();
    expect(p.b.state()).toMatchObject({ problem: 'offline', at: undefined });
    goo.g.offline = false; await p.b.backUpNow();
    expect(goo.g.backups()).toHaveLength(0); // still waiting
    p.c.tick(11 * MIN);
    goo.g.says = { on: /PUT/, status: 403, body: '{"error":{"errors":[{"reason": "storageQuotaExceeded"}]}}', times: 1 };
    await p.b.backUpNow();
    expect(p.b.state()).toMatchObject({ problem: 'full', detail: '403 storageQuotaExceeded' });
    p.c.tick(11 * MIN); await p.b.backUpNow();
    expect(p.b.state().problem).toBeUndefined();
    expect(goo.g.backups()).toHaveLength(1);
  });

  it('a pass Google no longer takes is replaced once by itself; access taken away asks him to connect again', async () => {
    const goo = google(), p = await phone(goo);
    await p.add('w1'); await p.b.connect();
    goo.g.passes.clear(); await p.b.backUpNow('force');
    expect(p.dropped).toHaveLength(1);
    expect(goo.g.backups()).toHaveLength(1);
    p.needsPerson = true; await p.add('w2'); await p.b.backUpNow('force');
    expect(p.b.state()).toMatchObject({ on: true, problem: 'signin' });
    expect(p.asked).toBe(1); // never opens Google's window by itself
    p.needsPerson = false; await p.b.connect(); await p.b.backUpNow('force');
    expect(p.b.state().problem).toBeUndefined();
    expect(goo.g.backups()).toHaveLength(1); // the same day's newer copy takes the older one's place
    expect(goo.g.binned()).toHaveLength(1);
  });

  it('a copy that arrives damaged is binned and never counts; without Google\'s digest it is read back instead', async () => {
    const goo = google(), p = await phone(goo);
    await p.add('w1'); await p.b.connect();
    goo.g.garble = (t) => t.slice(0, -5);
    await p.b.backUpNow('force');
    expect(p.b.state()).toMatchObject({ problem: 'mismatch', at: undefined });
    expect(goo.g.backups()).toHaveLength(0);
    goo.g.noDigest = true; await p.b.backUpNow('force');
    expect(p.b.state().problem).toBe('mismatch');
    goo.g.garble = null; await p.b.backUpNow('force');
    expect(p.b.state().problem).toBeUndefined();
    expect(goo.g.backups()).toHaveLength(1);
  });

  it('a folder thrown in the bin is made again', async () => {
    const goo = google(), p = await phone(goo);
    await p.add('w1'); await p.b.connect(); await p.b.backUpNow('force');
    for (const f of goo.g.files.values()) f.trashed = true;
    await p.b.backUpNow('force');
    const [f] = goo.g.backups();
    expect(goo.g.files.get(f.parents[0])!.trashed).toBe(false);
  });

  it('turned off while a copy is on its way: that copy stays, nothing is binned, and no more follow', async () => {
    const goo = google(), p = await phone(goo);
    await p.b.connect();
    for (let i = 0; i < 9; i++) { p.c.tick(DAY); await p.add(`w${i}`); if (i < 8) await p.b.backUpNow('force'); }
    const binned = goo.g.binned().length;
    goo.g.onPut = () => p.b.turnOff();
    await p.b.backUpNow('force');
    expect(goo.g.binned()).toHaveLength(binned);
    p.c.tick(DAY); const n = goo.g.calls.length; await p.add('x'); await p.b.backUpNow();
    expect(goo.g.calls).toHaveLength(n);
  });

  it('runs one at a time, and a forced one asked for meanwhile follows', async () => {
    const goo = google(), p = await phone(goo);
    await p.add('w1'); await p.b.connect();
    await Promise.all([p.b.backUpNow('force'), p.b.backUpNow('force'), p.b.backUpNow('look')]);
    expect(goo.g.backups().length + goo.g.binned().length).toBe(2);
  });

  it('says so once a day when the copies have stopped for a week', async () => {
    const goo = google(), p = await phone(goo);
    await p.add('w1'); await p.b.connect(); await p.b.backUpNow('force');
    p.needsPerson = true;
    p.c.tick(6 * DAY); expect(p.b.staleDays()).toBeNull();
    p.c.tick(2 * DAY); expect(p.b.staleDays()).toBe(8);
    expect(p.b.staleDays()).toBeNull();
    p.c.tick(DAY); p.restart(); expect(p.b.staleDays()).toBe(9);
    p.b.turnOff(); p.c.tick(DAY); expect(p.b.staleDays()).toBeNull();
  });

  it('keeps working when its settings can\'t be read or saved', async () => {
    const goo = google(), p = await phone(goo);
    p.settings = '{"half'; p.restart();
    expect(p.b.state().on).toBe(false);
    p.settingsFull = true;
    await p.add('w1'); await p.b.connect(); await p.b.backUpNow('force');
    expect(goo.g.backups()).toHaveLength(1);
  });

  it('knows what Google means', async () => {
    const say = async (status: number, body = '') => (await refusal(new Response(body, { status }))).problem;
    expect(await say(401)).toBe('signin');
    expect(await say(403, '{"error":{"message":"Google Drive API has not been used in project 1 before or it is disabled."}}')).toBe('apioff');
    expect(await say(403, '{"error":{"errors":[{"reason":"insufficientPermissions"}]}}')).toBe('scope');
    expect(await say(403, '{"error":{"errors":[{"reason":"userRateLimitExceeded"}]}}')).toBe('busy');
    expect(await say(503)).toBe('busy');
    expect(await say(404)).toBe('gone');
    expect(await say(400)).toBe('drive');
    expect(signInProblem('ERR_DRIVE', '16: [28444] Developer console is not set up correctly.')).toBe('setup');
    expect(signInProblem('ERR_DRIVE', '10: ')).toBe('setup');
    expect(signInProblem('ERR_DRIVE', '16: closed')).toBe('cancelled');
    expect(signInProblem('ERR_DRIVE', '7: no network')).toBe('offline');
    expect(signInProblem('ERR_SIGNIN', 'x')).toBe('signin');
    expect(signInProblem('ERR_DRIVE', 'something new')).toBe('drive');
  });
});

describe('which copies go to the bin', () => {
  const at = Date.parse('2026-12-21T20:00:00+01:00');
  const c = (id: string, days: number, o: Partial<DriveCopy> = {}): DriveCopy => ({ id, at: at - days * DAY, live: 100, device: 'p', mine: true, bad: false, ...o });
  it('keeps the last 7 days, the newest of 6 months, and the fullest; never another phone\'s or a marked one', () => {
    const all = [...Array.from({ length: 300 }, (_, i) => c(`d${i + 1}`, i + 1)), c('full', 290.5, { live: 900 }), c('theirs', 200, { mine: false }), c('odd', 200, { bad: true })];
    const gone = new Set(toBin(all, c('new', 0), TZ).map((x) => x.id));
    const left = all.filter((x) => !gone.has(x.id)).map((x) => x.id);
    expect(left).toEqual(['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd21', 'd51', 'd82', 'd112', 'd143', 'full', 'theirs', 'odd']);
  });
  it('several on one day keep only the newest, and the new copy stays even when the clock was set back', () => {
    expect(toBin([c('a', 0.1), c('b', 0.2)], c('new', 0), TZ).map((x) => x.id)).toEqual(['a', 'b']);
    expect(toBin([c('later', -3)], c('new', 0), TZ)).toEqual([]);
  });
});
