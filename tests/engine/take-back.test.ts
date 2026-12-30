/**
 * A backup brought in, taken back and put back, as "Your data" does it (OnePlus, 25 Dec: one stray tap on Undo took 1,422
 * records down to 10): the question says how many, what was logged since never goes along, "Put it back" gives back the
 * very same, and none of it makes the history grow by a copy of everything each time (packed.ts). Made-up data only.
 */
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { backupText, exportBackup, parseBackup } from '../../src/engine/backup';
import { askTakeBack, bringIn, lastBroughtIn, lastTakenBack, putBackIn, readBackupFile, undoBringIn } from '../../src/engine/backupFile';
import { Engine } from '../../src/engine/engine';
import type { Action, AnyRecord, Change, Kind } from '../../src/engine/model';
import { isPacked, packAll, unpack } from '../../src/engine/packed';
import type { NewRecord, Op } from '../../src/engine/plan';
import { years } from '../home/years';
import { contents, edit } from './fixtures/bring';
import { fresh, TZ, water } from './helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng(o: Parameters<typeof fresh>[0] = {}) { const f = await fresh(o); open.push(f.e); return f; }
type Eng = Awaited<ReturnType<typeof eng>>;

const YEARS = years().filter((r) => r.id.startsWith('y-')).slice(0, 1422).map((r) => ({ ...r, source: 'import' }) as AnyRecord);
const put = (records: AnyRecord[]): Op[] => records.map((record) => ({ op: 'put', record, when: 'always' }));
/** A backup file with these records, made on another phone. */
async function fileOf(records: AnyRecord[] = YEARS): Promise<string> {
  const { e } = await eng();
  expect((await e.commit({ type: 'food.log', label: 'a year', ops: put(records) })).status).toBe('saved');
  return backupText(await exportBackup(e));
}
async function bring({ e, c }: Eng, text: string): Promise<string> {
  c.tick(60_000);
  const plan = await readBackupFile(e, text, { now: c.now(), tz: TZ });
  if (!plan.ok) throw new Error(plan.lines.join(' '));
  const r = await bringIn(e, plan);
  expect(r.status).toBe('saved');
  c.tick(60_000);
  return r.action!.id;
}
const live = (e: Engine) => e.allRecords().filter((r) => !r.deleted);
const add = (e: Engine, record: Record<string, unknown>) => e.commit({ type: 'x', label: 'x', ops: [{ op: 'create', record: record as unknown as NewRecord }] });
const kb = (x: string) => Math.round(x.length / 1024);

describe('taking a backup back', () => {
  it('asks with the count, takes back exactly that, and one tap puts it all back the same', async () => {
    const f = await eng(), { e } = f;
    await e.commit({ type: 'water.log', label: 'mine', ops: [water('mine', 300)] });
    const id = await bring(f, await fileOf()), all = contents(live(e));
    expect(await askTakeBack(e, id)).toEqual({ title: 'Take back 1,422 records?', lines: ['They came in with this backup and leave this phone: 35 workouts, 315 sets, 399 foods, 89 weigh-ins, 124 activities, 178 health days, 177 nights. Everything you logged yourself stays.'] });
    expect(live(e)).toHaveLength(1423); // the question changed nothing
    const back = await undoBringIn(e, id);
    expect(back.lines).toEqual(['Taken back: 1,422 records.']);
    expect(live(e).map((r) => r.id)).toEqual(['mine']);
    expect(lastBroughtIn(e.actions(), 0)).toBeUndefined();
    const gone = lastTakenBack(e.actions(), 0)!;
    expect([gone.file.id, gone.undo.id]).toEqual([id, back.r.action!.id]);
    expect((await putBackIn(e, gone.undo.id)).lines).toEqual(['Put back: 1,422 records.']);
    expect(contents(live(e))).toEqual(all);
    // and it is a backup brought in again, which can be taken back again, whole
    expect(lastTakenBack(e.actions(), 0)).toBeUndefined();
    expect(lastBroughtIn(e.actions(), 0)?.id).toBe(id);
    expect((await askTakeBack(e, id))?.title).toBe('Take back 1,422 records?');
    await undoBringIn(e, id);
    expect(live(e).map((r) => r.id)).toEqual(['mine']);
  });

  it('nothing made since goes with it, nor what that needs; and putting it back leaves what they did meanwhile', async () => {
    const f = await eng(), { e } = f, id = await bring(f, await fileOf());
    const session = live(e).find((r) => r.kind === 'session')!, slot = live(e).find((r) => r.kind === 'slot' && r.sessionId === session.id)!, food = live(e).find((r) => r.kind === 'food')!, weight = live(e).find((r) => r.kind === 'bodyweight')!;
    // since the backup: a water, a weigh-in, a food, a set in a workout that came with it, and one of its foods corrected
    await add(e, { id: 'w', kind: 'water', ml: 250, day: '2026-11-02' });
    await add(e, { id: 'kg', kind: 'bodyweight', kg: 82, day: '2026-11-02' });
    await e.commit({ type: 'x', label: 'x', ops: put([{ ...(food as AnyRecord), id: 'eaten' } as AnyRecord]) });
    await add(e, { id: 'set', kind: 'set', sessionId: session.id, slotId: slot.id, order: 9, type: 'working', planned: { reps: 8 }, day: session.day });
    await edit(e, food.id, { grams: 321 });
    const whole = live(e).filter((r) => r.id === session.id || ('sessionId' in r && r.sessionId === session.id)).map((r) => r.id);
    const mine = ['w', 'kg', 'eaten', 'set', food.id];
    const ask = (await askTakeBack(e, id))!;
    expect(ask.lines.at(-1)).toMatch(/^These stay, because you changed or used them since: /);
    const n = live(e).length;
    await undoBringIn(e, id);
    expect(ask.title).toBe(`Take back ${(n - live(e).length).toLocaleString('en-GB')} records?`);
    expect(live(e).map((r) => r.id).sort()).toEqual([...new Set([...mine, ...whole])].sort());
    expect(e.get<'food'>(food.id)).toMatchObject({ grams: 321 });
    // and what is logged after taking it back stands when it is put back, everything of the file with it
    await add(e, { id: 'later', kind: 'water', ml: 500, day: '2026-11-02' });
    const kept = contents(live(e));
    await putBackIn(e, lastTakenBack(e.actions(), 0)!.undo.id);
    expect(live(e)).toHaveLength(n + 1);
    expect(contents(live(e))).toEqual(expect.arrayContaining(kept));
    expect(e.get(weight.id)?.deleted).toBeFalsy();
  });

  it('says what goes back to how it was, and what comes back', async () => {
    const a = await eng();
    await a.e.commit({ type: 'x', label: 'x', ops: put(YEARS.slice(0, 5)) });
    const same = backupText(await exportBackup(a.e));
    const f = await eng();
    await bring(f, same);
    // the other phone goes on: one changed, one deleted, one new
    a.c.tick(3_600_000);
    const [x, y] = YEARS;
    await edit(a.e, x.id, { tz: 'Europe/London' });
    await a.e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: y.id }, water('new', 100)] });
    const before = contents(live(f.e)), id = await bring(f, backupText(await exportBackup(a.e)));
    expect(await askTakeBack(f.e, id)).toEqual({ title: 'Take back 1 record?', lines: [expect.any(String), '1 record goes back to what it was, and 1 record the backup took away comes back.'] });
    // the answer counts what the question counted, not all that moved (OnePlus, 27 Dec: 1,642 asked, 1,649 said)
    expect((await undoBringIn(f.e, id)).lines[0]).toBe('Taken back: 1 record.');
    expect(contents(live(f.e))).toEqual(before);
    expect(lastTakenBack(f.e.actions(), 0)?.file.id).toBe(id);
  });

  it('there is nothing to put back once another file came in, or after it was put back', async () => {
    const f = await eng(), text = await fileOf(YEARS.slice(0, 20));
    await undoBringIn(f.e, await bring(f, text));
    const undo = lastTakenBack(f.e.actions(), 0)!.undo.id;
    expect(lastTakenBack(f.e.actions(), f.c.now() + 1)).toBeUndefined(); // too long ago
    const again = await bring(f, text);
    expect(lastTakenBack(f.e.actions(), 0)).toBeUndefined();
    expect((await putBackIn(f.e, undo)).lines[0]).toBe('There was nothing to put back.');
    expect(live(f.e)).toHaveLength(20);
    expect(await askTakeBack(f.e, again)).toMatchObject({ title: 'Take back 20 records?' });
    expect(await askTakeBack(f.e, 'no such change')).toBeUndefined();
  });
});

describe('the history never says the same twice', () => {
  it('each restore, Undo and "put back" costs little, in the file and on the phone, and the file reads the same', async () => {
    const f = await eng(), { e } = f, text = await fileOf();
    let id = await bring(f, text);
    const size = async () => { const b = await exportBackup(e), t = backupText(b); expect((await parseBackup(t))).toEqual({ ok: true, backup: b }); return kb(t); };
    const first = await size(), saved = async () => kb(JSON.stringify(await (e as unknown as { db: { tx: (s: string[], m: string, f: (t: { getAll: (s: string) => Promise<unknown> }) => Promise<unknown>) => Promise<unknown> } }).db.tx(['actions'], 'readonly', (t) => t.getAll('actions'))));
    const firstSaved = await saved();
    for (let i = 0; i < 3; i++) {
      const u = await undoBringIn(e, id);
      await putBackIn(e, u.r.action!.id);
      await undoBringIn(e, id);
      id = await bring(f, text);
    }
    // nine more changes of 1,422 records each; whole copies made this over 7 MB
    expect(await size() - first).toBeLessThan(700);
    expect(await saved() - firstSaved).toBeLessThan(700);
    const again = await Engine.open({ idb: f.idb, name: f.name, now: f.c.now, tz: () => TZ });
    open.push(again);
    expect(again.actions()).toEqual(e.actions());
  }, 30_000); // twelve times 1,422 records: two and a half seconds here, over five on a busy machine at GitHub

  it('an older Aven says "newer Aven 2" about a packed file; a file with nothing said twice stays as it was', async () => {
    const f = await eng(), text = await fileOf(YEARS.slice(0, 30));
    expect(JSON.parse(text).schema).toBe(1);
    await undoBringIn(f.e, await bring(f, text));
    const b = await exportBackup(f.e), packed = backupText(b);
    expect(JSON.parse(packed).schema).toBe(2);
    // the long form, as every file before this one is, is the same backup
    expect(await parseBackup(JSON.stringify(b))).toEqual(await parseBackup(packed));
    // cut out what it points at, or change a word: refused, never half read
    const j = JSON.parse(packed);
    expect(await parseBackup(JSON.stringify({ ...j, actions: j.actions.slice(1).map((a: Action) => ({ ...a, changes: a.changes.map((c) => ({ ...c, as: 'gone' })) })) }))).toMatchObject({ ok: false, problem: 'records' });
    expect(await parseBackup(packed.replace('"kind":"sleep"', '"kind":"water"').replace('"undo"', '"undu"'))).toMatchObject({ ok: false });
  });

  it('a cleared field is not the same as another cleared field', () => {
    const log: Action[] = [{ id: 'a', at: 5, seq: 1, tz: TZ, source: 'tap', type: 'x', label: 'x', changes: [
      { id: 'r1', kind: 'slot', before: { note: 'x' }, after: { note: null } }, { id: 'r2', kind: 'slot', before: { note: 'x' }, after: { restSec: null } }] }];
    expect(unpack(packAll(log))).toEqual(log);
  });

  it('gives back the very same history, whatever is in it', () => {
    const value = fc.oneof(fc.integer({ min: 0, max: 3 }), fc.constant(null), fc.constantFrom('a', 'b'), fc.record({ at: fc.integer({ min: 0, max: 2 }) }));
    const fields = fc.dictionary(fc.constantFrom('id', 'deleted', 'kg', 'day', 'x'), value, { maxKeys: 5 });
    const change = fc.record({ id: fc.constantFrom('r1', 'r2', 'r3', 'r4'), kind: fc.constantFrom<Kind>('set', 'food'), before: fc.option(fields, { nil: undefined }), after: fields })
      .map(({ before, ...c }): Change => ({ ...c, ...(before ? { before } : {}) }));
    fc.assert(fc.property(fc.array(fc.uniqueArray(change, { selector: (c) => c.id, maxLength: 4 }), { maxLength: 8 }), (list) => {
      const log = list.map((changes, i): Action => ({ id: `a${i}`, at: 5, seq: i + 1, tz: TZ, source: 'tap', type: 'x', label: 'x', changes }));
      const plain = JSON.parse(JSON.stringify(log)) as Action[], packed = JSON.parse(JSON.stringify(packAll(plain)));
      expect(unpack(packed)).toEqual(plain);
      expect(JSON.stringify(packed).length).toBeLessThanOrEqual(JSON.stringify(plain).length + 40 * list.length * 4);
      if (!packed.some(isPacked)) expect(packed).toEqual(plain);
    }), { numRuns: 3000 });
  });
});
