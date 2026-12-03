import { afterEach, describe, expect, it } from 'vitest';
import { AUTO_KEEP, autoBackup, type AutoBackupDeps, type BackupFileHandle } from '../../src/engine/autoBackup';
import { parseBackup } from '../../src/engine/backup';
import type { Engine } from '../../src/engine/engine';
import { fresh, water, TZ } from './helpers';

// The whole daily run of the automatic backup, against a stand-in phone: its files, its settings and its clock, with
// the faults Codex found by hand in four looks (3 Dec). The phone app hands the same run Android's real parts
// (src/native/data/autoBackup.ts).

const DAY = 86_400_000, HOUR = 3_600_000, MIN = 60_000;
const FOLDER = 'content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FAven';
const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });

/** The phone's files and settings, and the ways they go wrong. */
function phone() {
  const files = new Map<string, string>();
  const p = {
    files,
    settings: null as string | null,
    settingsReadFails: false,
    settingsSaveFails: false,
    /** reading these files throws, though they are there */
    readFails: new Set<string>(),
    deleteFails: false,
    appFails: false,
    folderFails: false,
    /** runs after a write, to cut it short or swap the file */
    onWrite: null as ((uri: string, text: string) => void) | null,
    /** runs before a read */
    onRead: null as ((uri: string) => void) | null,
  };
  const handle = (uri: string): BackupFileHandle => ({
    uri,
    get exists() { return files.has(uri); },
    async text() {
      p.onRead?.(uri);
      if (p.readFails.has(uri) || !files.has(uri)) throw new Error('could not read');
      return files.get(uri)!;
    },
    async write(text) { files.set(uri, text); p.onWrite?.(uri, text); },
    delete() {
      if (p.deleteFails) throw new Error('refused');
      if (!files.delete(uri)) throw new Error('not there');
    },
  });
  const deps: Omit<AutoBackupDeps, 'engine' | 'now' | 'tz'> = {
    readSettings: () => { if (p.settingsReadFails) throw new Error('disk error'); return p.settings; },
    writeSettings: (text) => { if (p.settingsSaveFails) throw new Error('disk full'); p.settings = text; },
    createFile(place, name) {
      if (place === 'app' ? p.appFails : p.folderFails) throw new Error(place === 'app' ? 'disk full' : 'no permission');
      // a picked folder gives a taken name its own, the way Android's Files does
      let uri = `${place}/${name}`;
      for (let i = 1; files.has(uri); i++) uri = `${place}/${name} (${i})`;
      files.set(uri, '');
      return handle(uri);
    },
    takenInApp: (name) => files.has(`app/${name}`),
    open: handle,
  };
  return { p, files, deps };
}

/** A real engine with `records` water entries, the stand-in phone, and a clock moved by hand. */
async function start(records = 3) {
  const { e } = await fresh();
  open.push(e);
  if (records) await e.commit({ type: 'x', label: 'x', ops: Array.from({ length: records }, (_, i) => water(`w${i}`, 100)) });
  const ph = phone();
  let t = Date.parse('2026-12-01T09:00:00+01:00');
  const s = {
    e, p: ph.p,
    files: ph.files,
    exports: 0,
    broken: false,
    tick(ms: number) { t += ms; },
    /** a new start of the app: what is in memory is gone, the files and settings stay */
    restart() { s.ab = make(); return s.ab; },
    ab: null as unknown as ReturnType<typeof autoBackup>,
    /** a day later, the app opened */
    async day(n = 1) { for (let i = 0; i < n; i++) { t += DAY; await s.ab.backUpNow(); } },
    app: () => [...ph.files.keys()].filter((k) => k.startsWith('app/')),
    folder: () => [...ph.files.keys()].filter((k) => k.startsWith(FOLDER)),
    listed: () => s.ab.state().copies.map((c) => c.uri),
  };
  // the engine as the run sees it: it counts backups made, and can hand out a record that won't pass the restore check
  const eng = {
    get readOnly() { return e.readOnly; },
    allRecords: () => e.allRecords(),
    async stored() {
      s.exports++;
      const st = await e.stored();
      return s.broken ? { ...st, records: st.records.map((r, i) => (i ? r : { ...r, tz: undefined })) } : st;
    },
  } as unknown as Engine;
  const make = () => autoBackup({ ...ph.deps, engine: async () => eng, now: () => t, tz: () => TZ });
  s.ab = make();
  return s;
}
const del = (e: Engine, ids: string[]) => e.commit({ type: 'x', label: 'x', ops: ids.map((id) => ({ op: 'delete' as const, id })) });
const live = (text: string) => (JSON.parse(text) as { records: { deleted?: boolean }[] }).records.filter((r) => !r.deleted).length;

describe('the automatic backup, run day by day on a stand-in phone', () => {
  it('makes one copy a day inside the app, readable as a backup, and none twice on the same day', async () => {
    const s = await start(3);
    await s.ab.backUpNow();
    expect(s.app()).toHaveLength(1);
    const [c] = s.ab.state().copies;
    expect(c).toMatchObject({ place: 'app', live: 3 });
    expect(c.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(s.ab.state()).toMatchObject({ on: true, to: 'inside the app', done: { place: 'app', day: '2026-12-01' } });
    expect(s.ab.state().problem).toBeUndefined();
    const text = await s.ab.readCopy(c);
    expect((await parseBackup(text)).ok).toBe(true);
    expect(live(text)).toBe(3);

    // opened again the same day, in the same run of the app and after a restart: nothing new
    s.tick(2 * HOUR);
    await s.ab.backUpNow();
    await s.restart().backUpNow();
    expect(s.app()).toHaveLength(1);
    expect(s.exports).toBe(1);

    await s.day();
    expect(s.app()).toHaveLength(2);
  });

  it('makes no copy of an empty app, nor of data from a newer version it cannot fully read', async () => {
    const s = await start(0);
    await s.ab.backUpNow(true);
    expect(s.files.size).toBe(0);
    await s.e.commit({ type: 'x', label: 'x', ops: [water('a', 100)] });
    await del(s.e, ['a']);
    await s.ab.backUpNow(true);
    expect(s.files.size).toBe(0);
    const t = await start(3);
    (t.e as { readOnly: boolean }).readOnly = true;
    await t.ab.backUpNow(true);
    expect(t.files.size).toBe(0);
    expect(t.exports).toBe(0);
  });

  it('keeps the newest seven and the fullest, so a week after a mass delete still holds everything from before it', async () => {
    const s = await start(20);
    await s.ab.backUpNow();
    const full = s.app()[0];
    await del(s.e, Array.from({ length: 19 }, (_, i) => `w${i}`));
    await s.day(11);
    expect(s.app()).toHaveLength(AUTO_KEEP + 1);
    expect(s.files.has(full)).toBe(true);
    expect(live(s.files.get(full)!)).toBe(20);
    expect(s.listed().sort()).toEqual(s.app().sort());
    expect(s.ab.state().problem).toBeUndefined();
  });

  it('never deletes the fullest copy when one read of it fails, then or later', async () => {
    // Codex: the fullest file failed one read, a smaller copy was protected instead, and the next read deleted the fullest
    const s = await start(12);
    await s.ab.backUpNow();
    const full = s.app()[0];
    await del(s.e, Array.from({ length: 10 }, (_, i) => `w${i}`));
    await s.day(7);
    let reads = 0;
    s.p.readFails.add(full);
    // it fails the first read only, so a second look before a delete would find it readable
    s.p.onRead = (u) => { if (u === full && ++reads > 1) s.p.readFails.delete(full); };
    await s.day();
    expect(reads).toBe(1);
    expect(s.files.has(full)).toBe(true);
    s.p.onRead = null;
    s.p.readFails.clear();
    await s.day(10);
    expect(s.files.has(full)).toBe(true);
    expect(s.app()).toHaveLength(AUTO_KEEP + 1);
  });

  it('does not let files moved away use up the seven places, and forgets them two weeks after they went', async () => {
    // Codex: six copies moved away in the Files app, then a fuller copy: the only older copy left was deleted
    const s = await start(3);
    await s.ab.backUpNow();
    await s.day(6);
    const [first, ...moved] = s.app();
    const away = new Map(moved.map((u) => [u, s.files.get(u)!]));
    moved.forEach((u) => s.files.delete(u));
    await s.e.commit({ type: 'x', label: 'x', ops: [water('more', 100)] });
    await s.day();
    expect(s.files.has(first)).toBe(true);
    const gone = s.ab.state().copies.filter((c) => c.goneSince !== undefined).map((c) => c.uri);
    expect(gone.sort()).toEqual([...moved].sort());

    // one comes back: it counts again
    s.files.set(moved[0], away.get(moved[0])!);
    await s.day();
    expect(s.ab.state().copies.find((c) => c.uri === moved[0])?.goneSince).toBeUndefined();

    // two weeks later the rest are dropped from the list; nothing that came back or stayed was deleted
    s.tick(15 * DAY);
    await s.ab.backUpNow();
    expect(s.listed()).not.toContain(moved[1]);
    expect(s.listed()).toContain(moved[0]);
    expect(s.files.has(first) && s.files.has(moved[0])).toBe(true);
  });

  it('keeps a copy it cannot read just now on the list, never calling it gone', async () => {
    // Codex: a phone can say a file isn't there when it only can't be asked; that copy vanished from the card
    const s = await start(3);
    await s.ab.backUpNow();
    const [first] = s.app();
    s.p.readFails.add(first);
    await s.day(16);
    expect(s.files.has(first)).toBe(true);
    const c = s.ab.state().copies.find((x) => x.uri === first);
    expect(c).toBeDefined();
    expect(c?.goneSince).toBeUndefined();
  });

  it('deletes nothing more when the fullest copy changes while the others are being checked', async () => {
    // Codex: the fullest was checked, then changed during the scan, and the last other full-enough copy went
    const s = await start(12);
    await s.ab.backUpNow();
    const full = s.app()[0];
    await del(s.e, Array.from({ length: 10 }, (_, i) => `w${i}`));
    await s.day(7);
    const before = new Set(s.app());
    let seen = false;
    s.p.onRead = (u) => { if (u === full) seen = true; else if (seen) s.files.set(full, 'changed during the check'); };
    await s.day();
    for (const u of before) expect(s.files.has(u)).toBe(true);
  });

  it('forgets a copy that was changed (it is not its own any more), and never deletes it', async () => {
    const s = await start(3);
    await s.ab.backUpNow();
    await s.day(6);
    const [first, second] = s.app();
    s.files.set(first, 'edited by hand');
    await s.day();
    expect(s.listed()).not.toContain(first);
    expect(s.listed()).toHaveLength(AUTO_KEEP);
    // a day later the oldest of its own copies goes, so seven stay; the edited file is still there as it was
    await s.day();
    expect(s.files.has(second)).toBe(false);
    expect(s.files.get(first)).toBe('edited by hand');
    expect(s.listed()).toHaveLength(AUTO_KEEP);
  });

  it('takes a new copy back when its list cannot be saved, and writes nothing more until the app opens again', async () => {
    // Codex: twenty failed saves of the list left twenty copies nobody knew about
    const s = await start(3);
    await s.ab.backUpNow();
    s.p.settingsSaveFails = true;
    await s.day();
    expect(s.app()).toHaveLength(1);
    expect(s.ab.state().problem).toMatch(/couldn't be saved/);
    for (let i = 0; i < 5; i++) await s.ab.backUpNow(true);
    s.p.settingsSaveFails = false;
    await s.ab.backUpNow(true);
    expect(s.app()).toHaveLength(1);
    expect(s.exports).toBe(2);
    await s.restart().backUpNow();
    expect(s.app()).toHaveLength(2);
    expect(s.listed()).toHaveLength(2);
  });

  it('deletes nothing once it is turned off, even halfway through', async () => {
    // Codex: Turn off while a copy was being checked, and that copy was deleted anyway
    const s = await start(3);
    await s.ab.backUpNow();
    await s.day(7);
    const all = new Set(s.app());
    const [oldest] = s.app();
    let reads = 0;
    // the oldest is read once to sort the copies out, then again right before it would go: off at that moment
    s.p.onRead = (u) => { if (u === oldest && ++reads === 2) s.ab.setOn(false); };
    await s.day();
    expect(reads).toBe(2);
    expect(s.ab.state().on).toBe(false);
    for (const u of all) expect(s.files.has(u)).toBe(true);
    // and off, a new day makes no copy
    const n = s.files.size;
    await s.day();
    expect(s.files.size).toBe(n);
  });

  it('on a phone too full to save anything, tries once an hour, not at every opening', async () => {
    // Codex: both places failing and the settings unable to save: five openings in five minutes made five backups
    const s = await start(3);
    s.p.appFails = true;
    s.p.settingsSaveFails = true;
    for (let i = 0; i < 5; i++) { await s.ab.backUpNow(); s.tick(MIN); }
    expect(s.exports).toBe(1);
    s.tick(HOUR);
    await s.ab.backUpNow();
    expect(s.exports).toBe(2);
    expect(s.files.size).toBe(0);
  });

  it('after a failure saved in its settings, waits an hour after a restart too', async () => {
    const s = await start(3);
    s.p.appFails = true;
    await s.ab.backUpNow();
    s.p.appFails = false;
    s.tick(10 * MIN);
    await s.restart().backUpNow();
    expect(s.files.size).toBe(0);
    expect(s.exports).toBe(1);
    s.tick(HOUR);
    await s.ab.backUpNow();
    expect(s.app()).toHaveLength(1);
  });

  it('after a failure, waits an hour, but a clock set back never holds it off', async () => {
    const s = await start(3);
    s.p.appFails = true;
    await s.ab.backUpNow();
    expect(s.ab.state().problem).toMatch(/couldn't be made \(disk full\)/);
    s.p.appFails = false;
    s.tick(10 * MIN);
    await s.ab.backUpNow();
    expect(s.files.size).toBe(0);
    s.tick(-30 * DAY);
    await s.ab.backUpNow();
    expect(s.app()).toHaveLength(1);
    expect(s.ab.state().problem).toBeUndefined();
    // and the same after a restart with the failure saved
    const t = await start(3);
    t.p.appFails = true;
    await t.ab.backUpNow();
    t.p.appFails = false;
    t.tick(-30 * DAY);
    await t.restart().backUpNow();
    expect(t.app()).toHaveLength(1);
  });

  it('copies or deletes nothing when its settings are unreadable or in a shape it does not know', async () => {
    // Codex: a stored [] or {} turned it on, and with the on switch missing it deleted an old copy
    const shapes = ['[]', '{}', '""', 'null', 'not json', '{"copies":[]}', '{"on":"yes","copies":[]}', '{"on":true,"copies":null}', '{"on":true,"copies":[{"uri":1}]}'];
    for (const shape of [...shapes, 'unreadable']) {
      const s = await start(3);
      s.files.set('app/old.json', 'an old copy');
      if (shape === 'unreadable') s.p.settingsReadFails = true; else s.p.settings = shape;
      const ab = s.restart();
      await ab.backUpNow(true);
      ab.setOn(true);
      await ab.useFolder(FOLDER);
      expect(ab.state()).toMatchObject({ on: false, unreadable: true });
      expect(ab.state().problem).toMatch(/couldn't be read/);
      expect([...s.files.keys()]).toEqual(['app/old.json']);
      expect(s.exports).toBe(0);
      if (shape !== 'unreadable') expect(s.p.settings).toBe(shape);
    }
  });

  it('takes back a write cut short, and leaves alone a file that turned out to hold something else', async () => {
    const s = await start(3);
    s.p.onWrite = (u, text) => s.files.set(u, text.slice(0, 50));
    await s.ab.backUpNow();
    expect(s.files.size).toBe(0);
    expect(s.ab.state().problem).toMatch(/read back different/);
    expect(s.listed()).toHaveLength(0);

    // Codex: the file was swapped before it was read back, and the clean-up deleted the other file
    const t = await start(3);
    t.p.onWrite = (u) => t.files.set(u, 'someone else\'s file');
    await t.ab.backUpNow();
    expect([...t.files.values()]).toEqual(['someone else\'s file']);
    expect(t.listed()).toHaveLength(0);
  });

  it('keeps a copy that would not pass the restore check, but never lets it push out a good one', async () => {
    // Codex: seven copies of damaged data pushed out the last good one, and the card said nothing
    const s = await start(3);
    await s.ab.backUpNow();
    await s.day(6);
    const good = s.app();
    s.broken = true;
    await s.day(8);
    expect(s.app()).toHaveLength(15);
    for (const u of good) expect(s.files.has(u)).toBe(true);
    expect(s.ab.state().copies.filter((c) => c.bad)).toHaveLength(8);
    expect(s.ab.state().problem).toMatch(/didn't pass the restore check/);

    // good again: old good ones go, beyond the newest seven; the marked ones stay, and the card says copies pile up
    s.broken = false;
    await s.day();
    expect(s.files.has(good[0])).toBe(false);
    expect(s.ab.state().copies.filter((c) => c.bad && s.files.has(c.uri))).toHaveLength(8);
    expect(s.ab.state().problem).toMatch(/15 copies are kept inside the app/);
  });

  it('says so when old copies cannot be deleted, and tidies up once they can', async () => {
    const s = await start(3);
    await s.ab.backUpNow();
    s.p.deleteFails = true;
    await s.day(11);
    expect(s.app()).toHaveLength(12);
    expect(s.ab.state().problem).toMatch(/12 copies are kept inside the app/);
    s.p.deleteFails = false;
    await s.day();
    expect(s.app()).toHaveLength(AUTO_KEEP);
    expect(s.listed()).toHaveLength(AUTO_KEEP);
    expect(s.ab.state().problem).toBeUndefined();
  });

  it('saves to the picked folder; when the folder fails, one copy a day goes inside the app and the folder is tried again an hour later', async () => {
    const s = await start(3);
    await s.ab.useFolder(FOLDER);
    expect(s.folder()).toHaveLength(1);
    expect(s.ab.state()).toMatchObject({ folder: FOLDER, to: 'in Documents/Aven' });

    s.p.folderFails = true;
    await s.day();
    expect(s.app()).toHaveLength(1);
    expect(s.ab.state().problem).toMatch(/Couldn't save in Documents\/Aven \(no permission\)/);
    s.tick(10 * MIN);
    await s.ab.backUpNow();
    expect(s.exports).toBe(2);
    s.tick(HOUR);
    await s.ab.backUpNow();
    expect(s.exports).toBe(3);
    expect(s.app()).toHaveLength(1);

    s.p.folderFails = false;
    s.tick(HOUR);
    await s.ab.backUpNow();
    expect(s.folder()).toHaveLength(2);
    expect(s.ab.state().problem).toBeUndefined();
    // the copy inside the app is never deleted by the folder's tidying
    await s.day(10);
    expect(s.folder()).toHaveLength(AUTO_KEEP);
    expect(s.app()).toHaveLength(1);
  });

  it('makes one copy at a time; a forced one asked for meanwhile follows', async () => {
    const s = await start(3);
    await Promise.all([s.ab.backUpNow(), s.ab.backUpNow(), s.ab.backUpNow(true)]);
    expect(s.exports).toBe(2);
    expect(s.app()).toHaveLength(2);
  });
});
