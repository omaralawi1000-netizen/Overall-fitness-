/**
 * The awkward corners of bringing old Aven in again (reimport.test.ts has the everyday cases): files in the wrong order or
 * without a date, half-read files, Undo in the middle, backups carried between phones. Most were found by the outside
 * review of 22 Dec. Made-up data only (Jonas).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, parseBackup, previewRestore, restore } from '../../src/engine/backup';
import { undoBringIn } from '../../src/engine/backupFile';
import { Engine } from '../../src/engine/engine';
import { dryRun, mapOld, runImport } from '../../src/engine/importOld';
import type { AnyRecord } from '../../src/engine/model';
import type { NewRecord, Op } from '../../src/engine/plan';
import { changeSetting } from '../../src/engine/settings';
import { canonicalJson, sha256 } from '../../src/engine/util';
import { clock, fresh, TZ, water } from './helpers';
import { bring, contents, DAY1, DAY2, DAY3, edit, old, plan, push, settings, type Any } from './fixtures/bring';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng(o: Parameters<typeof fresh>[0] = {}) { const f = await fresh(o); open.push(f.e); return f; }
const kcal = (n: number) => old((d) => { d.settings.goals.kcal = n; });
const w1 = (ml: number, more: Any = {}) => old((d) => { Object.assign(d.water[0], { ml }, more); });
const make = (e: Engine, ...rs: Any[]) => e.commit({ type: 'x', label: 'x', ops: rs.map((record): Op => ({ op: 'create', record: record as NewRecord })) });
const drop = (e: Engine, id: string) => e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id }] });
const WEEK = { kind: 'plan', id: 'plan', mode: 'weekly', weekly: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: {} };
const asFile = async (e: Engine) => { const p = await parseBackup(JSON.stringify(await exportBackup(e))); if (!p.ok) throw new Error(p.detail); return p.backup; };
/** old Aven's saved data on this phone, read the way the Coach page does */
const local = async (e: Engine, d: Any, revive = false) => runImport(e, await dryRun(e, mapOld(d, { now: e.moment().now, tz: TZ, local: true }), { revive }));

describe('which file is newer', () => {
  it('a newer file with nothing new in it still counts as the newest word', async () => {
    const { e } = await eng();
    await bring(e, kcal(2600), DAY1);
    expect((await bring(e, kcal(2600), DAY3)).r.status).toBe('noop');
    const shown = e.actions().length;
    await bring(e, kcal(2400), DAY2);
    expect(settings(e).targets.kcal).toBe(2600);
    expect(shown).toBe(1); // nothing in the history for it: nothing changed
    await e.reload();
    expect(e.actions()).toHaveLength(1);
  });

  it('a value kept against old Aven is noted even when nothing else came in, so it is said once', async () => {
    const { e } = await eng();
    await bring(e, old());
    await changeSetting(e, 'kcal', 2900);
    expect((await bring(e, kcal(2400), DAY2)).said).toMatch(/Kept yours/);
    expect((await bring(e, kcal(2400), DAY3)).said).not.toMatch(/Kept yours/);
    await changeSetting(e, 'kcal', 2400); // he goes along with it after all: old Aven leads again
    await bring(e, kcal(2300), '2026-11-02T08:45:00.000Z');
    expect(settings(e).targets.kcal).toBe(2300);
  });

  it('old Aven\'s data on this phone that hasn\'t moved since doesn\'t reverse a newer file', async () => {
    const { e, c } = await eng();
    await local(e, old());
    c.tick(60_000);
    await bring(e, kcal(2400), new Date(c.now()).toISOString()); // from his other phone
    c.tick(86_400_000);
    expect((await local(e, old())).status).toBe('noop');
    expect(settings(e).targets.kcal).toBe(2400);
    // used again on this phone: it is the newer one now
    await local(e, old((d) => { d.settings.goals.kcal = 2200; d.water.push({ id: 'w9', date: '2026-11-03', ml: 300, at: c.now() - 1000 }); }));
    expect(settings(e).targets.kcal).toBe(2200);
  });

  it('old Aven on this phone, opened day after day, keeps coming in', async () => {
    const { e, c } = await eng();
    await local(e, old());
    c.tick(86_400_000);
    await local(e, kcal(2400));
    expect(settings(e).targets.kcal).toBe(2400);
    await local(e, kcal(2300));
    expect(settings(e).targets.kcal).toBe(2300);
  });

  it('two files without a date can\'t be told apart: the second only adds, and says why', async () => {
    const { e } = await eng();
    await bring(e, kcal(2400), null);
    const { said } = await bring(e, old((d) => { d.water.push({ id: 'w0', date: '2026-10-29', ml: 200, at: Date.parse('2026-10-29T09:00:00Z') }); d.entries = []; }), null);
    expect(settings(e).targets.kcal).toBe(2400);
    expect(e.all('food')).toHaveLength(4);
    expect(e.all('water')).toHaveLength(2);
    expect(said).toMatch(/can't tell/i);
  });

  it('an import from before this was noted counts as brought in no later than that day', async () => {
    const { e, c } = await eng({ c: clock(Date.parse('2026-11-04T10:00:00Z')) });
    await e.commit({ type: 'import.oldAven', label: 'x', source: 'import', ops: mapOld(kcal(2400), { now: c.now(), tz: TZ }).records.map((record) => ({ op: 'put', record, when: 'absent' })) });
    await bring(e, kcal(2000), DAY2); // after his last workout there, before that import: could be either
    expect(settings(e).targets.kcal).toBe(2400);
    c.tick(86_400_000);
    await bring(e, kcal(2200), '2026-11-05T09:00:00.000Z');
    expect(settings(e).targets.kcal).toBe(2200);
  });

  it('a file from an old Aven that started over, brought in twice, deletes nothing the second time either', async () => {
    const { e } = await eng();
    const waters = (...ids: string[]) => old((d) => {
      Object.assign(d, { foods: [], savedMeals: [], recipes: [], entries: [], exercises: [], routines: [], sessions: [], active: null, weights: [], measurements: [], activities: [], steps: [], health: [], memory: [] });
      d.water = ids.map((id, i) => ({ id, date: '2026-10-30', ml: 100 + i, at: Date.parse('2026-10-30T09:00:00Z') + i })); d.schedule.weekly = WEEK.weekly;
    });
    await bring(e, waters('a', 'b', 'c', 'd'));
    const fresh = waters('v', 'w', 'x', 'y', 'z');
    expect((await bring(e, fresh, DAY2)).said).toMatch(/started over/);
    const again = await bring(e, fresh, DAY2);
    expect(again.plan.writes).toBe(0);
    expect(again.said).not.toMatch(/started over/); // said once
    expect(e.all('water')).toHaveLength(9);
    // from there on it is simply old Aven: a glass deleted there goes here
    await bring(e, waters('v', 'w', 'x', 'y'), DAY3);
    expect(e.all('water').map((x) => x.id.at(-1)).sort().join('')).toBe('abcdvwxy');
  });
});

describe('Undo in the middle', () => {
  it('a first import into settings he already had comes in again after its Undo', async () => {
    const { e } = await eng();
    await changeSetting(e, 'name', 'Jonas');
    const { r } = await bring(e, old());
    expect(settings(e).dayStartHour).toBe(4);
    await undoBringIn(e, r.action!.id);
    expect(settings(e).dayStartHour).toBe(0);
    await bring(e, old());
    expect(settings(e).dayStartHour).toBe(4);
  });

  it('what an undone import said is not mixed into the next one', async () => {
    const { e } = await eng();
    await bring(e, w1(300));
    const { r } = await bring(e, w1(500), DAY2);
    await undoBringIn(e, r.action!.id);
    await bring(e, w1(300, { date: '2026-10-29' }), DAY3); // only the day corrected
    await edit(e, 'old:water:w1', { ml: 500 });
    await bring(e, w1(400, { date: '2026-10-29' }), '2026-11-02T08:45:00.000Z');
    expect(e.get('old:water:w1')).toMatchObject({ ml: 500, day: '2026-10-29' });
  });

  it('an Undo that had to leave something keeps knowing what old Aven said about it', async () => {
    const { e } = await eng();
    await bring(e, w1(300));
    const { r } = await bring(e, old((d) => { d.water[0].ml = 500; d.entries.push({ ...d.entries[0], id: 'e9' }); }), DAY2);
    await edit(e, 'old:water:w1', { ml: 300 });
    await undoBringIn(e, r.action!.id);
    expect(e.get('old:food:e9')!.deleted).toBeDefined();
    await bring(e, w1(400), DAY3);
    expect(e.get('old:water:w1')).toMatchObject({ ml: 300 });
  });

  it('an earlier import undone after a later one takes back only its own part', async () => {
    const { e } = await eng();
    await bring(e, old());
    const { r } = await bring(e, kcal(2400), DAY2);
    await bring(e, old((d) => { d.settings.goals.kcal = 2400; d.settings.goals.protein = 190; }), DAY3);
    await undoBringIn(e, r.action!.id);
    expect(settings(e).targets).toMatchObject({ kcal: 2600, protein: 190 });
    await bring(e, old((d) => { d.settings.goals.kcal = 2400; d.settings.goals.protein = 200; }), '2026-11-02T08:45:00.000Z');
    expect(settings(e).targets).toMatchObject({ kcal: 2400, protein: 200 });
  });

  it('Undo and Undo of the Undo leave what is known as it was', async () => {
    const { e } = await eng();
    await bring(e, w1(300));
    const { r } = await bring(e, w1(500), DAY2);
    const u = await undoBringIn(e, r.action!.id);
    await e.undo(u.r.action!.id);
    expect(e.get('old:water:w1')).toMatchObject({ ml: 500 });
    await bring(e, w1(400), DAY3);
    expect(e.get('old:water:w1')).toMatchObject({ ml: 400 });
  });

  it('a set that came in later can be taken back from a workout that was already here', async () => {
    const { e } = await eng();
    await bring(e, old());
    const { r } = await bring(e, old((d) => { d.sessions[0].exercises[0].sets.push({ id: 's9', type: 'working', weightKg: 80, reps: 5, done: true, completedAt: d.sessions[0].endedAt }); }), DAY2);
    expect((await e.undo(r.action!.id)).status).toBe('saved');
    expect(e.all('set')).toHaveLength(4);
  });

  it('something an import brought back and he then changed isn\'t hidden by its Undo', async () => {
    const { e } = await eng();
    await bring(e, old());
    await bring(e, old((d) => { d.water = []; }), DAY2);
    const { r } = await bring(e, old(), DAY3);
    await edit(e, 'old:water:w1', { ml: 750 });
    expect((await e.undo(r.action!.id)).status).toBe('conflict');
    expect(e.get('old:water:w1')!.deleted).toBeUndefined();
  });

  it('doing a delete again (Undo of its Undo) doesn\'t take a workout from under a set he added', async () => {
    const { e } = await eng();
    await bring(e, old());
    const { r } = await bring(e, old((d) => { d.sessions = []; }), DAY2);
    const u = await undoBringIn(e, r.action!.id);
    await make(e, { id: 'set-new', kind: 'set', sessionId: 'old:session:ses1', slotId: 'old:slot:ses1:x1', order: 9, type: 'working' });
    expect((await e.undo(u.r.action!.id)).status).toBe('conflict');
    await undoBringIn(e, u.r.action!.id);
    expect(e.all('session')).toHaveLength(1);
    expect(e.all('set')).toHaveLength(5);
  });

  it('a routine a workout he planned here uses stays, on Undo and when old Aven deletes it', async () => {
    const { e } = await eng();
    const two = (d: Any) => { d.routines.push({ id: 'r2', name: 'Pull', items: [], createdAt: 1, updatedAt: 1 }, { id: 'r3', name: 'Legs', items: [], createdAt: 1, updatedAt: 1 }); };
    const { r } = await bring(e, old(two));
    await make(e, { id: 's-new', kind: 'session', name: 'Pull', state: 'planned', events: [], pausedMs: 0, routineId: 'old:routine:r2' }, { id: 'day', kind: 'routine', name: 'Legs', items: [], oneOff: '2026-11-04', basedOn: 'old:routine:r3' });
    await bring(e, old(), DAY2);
    expect(e.get('old:routine:r2')!.deleted).toBeUndefined();
    expect(e.get('old:routine:r3')!.deleted).toBeUndefined();
    await undoBringIn(e, r.action!.id);
    expect(e.get('old:routine:r2')!.deleted).toBeUndefined();
    expect(e.get('old:routine:r3')!.deleted).toBeUndefined();
    expect(e.all('food')).toHaveLength(0);
  });
});

describe('a file that can only be read in part', () => {
  it('a repeated id doesn\'t make the one it hides look deleted', async () => {
    const { e } = await eng();
    const two = old((d) => { d.water.push({ ...d.water[0], id: 'w2' }); });
    await bring(e, two);
    await bring(e, old((d) => { d.water.push({ ...d.water[0] }); const s = d.sessions[0].exercises[0].sets; s[2] = { ...s[1] }; }), DAY2);
    expect(e.all('water')).toHaveLength(2);
    expect(e.all('set').filter((s) => s.id.startsWith('old:set:ses1:s')).length).toBeGreaterThanOrEqual(4);
    expect(e.get('old:set:ses1:s3')!.deleted).toBeUndefined();
  });

  it('broken lists inside a routine, the week and the settings change nothing here, now or later', async () => {
    const { e } = await eng();
    const good = (d: Any) => { d.schedule.overrides = [{ date: '2026-11-05', routineId: 'r1' }]; };
    await bring(e, old(good));
    const before = contents(e.allRecords());
    const { said, plan: p } = await bring(e, old((d) => {
      good(d); d.routines[0].items[1].exerciseId = 7; d.schedule.overrides = 'broken'; d.settings.goals = 'broken'; d.entries[0].nutrients.kcal = 'many'; d.weights[0].kg = 82.4;
    }), DAY2);
    expect(p.writes).toBe(0);
    expect(contents(e.allRecords())).toEqual(before);
    expect(said).toMatch(/read.*part|partly/i);
    await bring(e, old((d) => { good(d); d.routines[0].items[1].workingSets = 4; d.settings.goals.kcal = 2400; d.schedule.weekly[5] = 'r1'; }), DAY3);
    expect(push(e).items[1].workingSets).toBe(4);
    expect(settings(e).targets).toEqual({ kcal: 2400, protein: 170, waterMl: 2500 });
    expect(plan(e)).toMatchObject({ weekly: { 5: 'old:routine:r1' }, overrides: [{ date: '2026-11-05' }] });
  });

  it('own exercises or foods that can\'t be read, or are gone there, don\'t cut the workouts and meals loose from them', async () => {
    const { e } = await eng();
    const logged = (d: Any) => { d.entries[0].snap = { ...d.entries[0].snap, foodId: 'my-skyr' }; };
    await bring(e, old(logged));
    for (const [change, day] of [[(d: Any) => { d.exercises = 'broken'; d.foods = 'broken'; }, DAY2], [(d: Any) => { d.exercises = []; d.foods = d.foods.slice(1); }, DAY3]] as const) {
      await bring(e, old((d) => { logged(d); change(d); }), day);
      expect(e.get('old:slot:ses1:x2')).toMatchObject({ exerciseId: 'old:exercise:custom-1' });
      expect(push(e).items[1].exerciseId).toBe('old:exercise:custom-1');
      expect(e.get('old:food:e1')).toMatchObject({ foodRef: 'old:foodItem:my-skyr' });
    }
    expect(e.get('old:exercise:custom-1')!.deleted).toBeUndefined(); // still used
  });
});

describe('putting one record together', () => {
  it('the day of an export kept a half-day step count: the next file fills it up', async () => {
    const { e } = await eng();
    await bring(e, old((d) => { d.steps.push({ date: '2026-11-01', count: 4100 }); }));
    await bring(e, old((d) => { d.steps.push({ date: '2026-11-01', count: 9800 }); }), DAY2);
    expect(e.get('health:2026-11-01')).toMatchObject({ steps: 9800 });
  });

  it('a day total he corrected down here stays, and it says so; one that only grew on takes the larger', async () => {
    const { e } = await eng();
    const steps = (n: number) => old((d) => { d.steps[0].count = n; });
    await bring(e, steps(10_000));
    await edit(e, 'health:2026-10-30', { steps: 8000 });
    expect((await bring(e, steps(11_000), DAY2)).said).toMatch(/Kept yours.*watch day/);
    expect(e.get('health:2026-10-30')).toMatchObject({ steps: 8000 });
    await edit(e, 'health:2026-10-30', { steps: 11_500 });
    await bring(e, steps(12_000), DAY3);
    expect(e.get('health:2026-10-30')).toMatchObject({ steps: 12_000 });
  });

  it('a note he changed only the date of isn\'t deleted along', async () => {
    const { e } = await eng();
    await bring(e, old());
    await edit(e, 'old:memory:mem1', { validFrom: '2026-10-20' });
    await bring(e, old((d) => { d.memory = d.memory.slice(1); }), DAY2);
    expect(e.get('old:memory:mem1')!.deleted).toBeUndefined();
  });

  it('another exercise in a routine\'s place comes without the first one\'s note and time', async () => {
    const { e } = await eng();
    await bring(e, old((d) => { Object.assign(d.routines[0].items[1], { note: 'slow', targetDurationSec: 40 }); }));
    await bring(e, old((d) => { d.routines[0].items[1].exerciseId = 'dips'; }), DAY2);
    expect(push(e).items[1]).toEqual({ id: 'i2', exerciseId: 'dips', warmupSets: 0, workingSets: 2, repMin: 10, repMax: 15, restSec: 60 });
  });

  it('a food he pointed at another product here keeps that product\'s numbers', async () => {
    const { e, c } = await eng();
    const logged = (d: Any) => { d.entries[0].snap = { ...d.entries[0].snap, foodId: 'my-skyr' }; };
    const m = mapOld(old(logged), { now: c.now(), tz: TZ }).records.filter((r) => r.kind !== 'foodItem')
      .map((r): AnyRecord => (r.kind === 'food' && r.foodRef ? { ...r, foodRef: r.foodRef.replace('old:foodItem:', 'old:') } : r));
    await e.commit({ type: 'import.oldAven', label: 'x', source: 'import', ops: m.map((record) => ({ op: 'put', record, when: 'absent' })) });
    await edit(e, 'old:food:e1', { foodRef: 'off:123' });
    c.tick(86_400_000);
    await bring(e, old((d) => { logged(d); d.entries[0].qty.amount = 300; d.entries[0].base = 300; d.entries[0].nutrients = { kcal: 189 }; }), new Date(c.now()).toISOString());
    expect(e.get('old:food:e1')).toMatchObject({ foodRef: 'off:123', grams: 200, nutrients: { kcal: 126 } });
  });

  it('of two copies of one watch activity, the one that is here is the one that updates it', async () => {
    const { e } = await eng();
    const b = { id: 'b', hcId: 'H', date: '2026-10-30', kind: 'run', durationSec: 1800, at: Date.parse('2026-10-30T07:00:00Z') };
    await bring(e, old((d) => { d.activities.push(b); }));
    await bring(e, old((d) => { d.activities.push({ ...b, id: 'a' }, { ...b, durationSec: 2400 }); }), DAY2);
    expect(e.get('old:activity:b')).toMatchObject({ durationSec: 2400 });
    expect(e.get('old:activity:a')).toBeUndefined();
  });
});

describe('a new day start that comes in at night', () => {
  const night = () => clock(Date.parse('2026-11-02T02:00:00+01:00'));
  const glass = (e: Engine) => make(e, { id: 'mine', kind: 'water', ml: 300, day: '2026-11-02' });
  it('moves tonight\'s own things with it, also when no settings were made here yet, and says so', async () => {
    const { e } = await eng({ c: night() });
    await glass(e);
    const { said } = await bring(e, old());
    expect(e.get('mine')).toMatchObject({ day: '2026-11-01' });
    expect(said).toMatch(/300 ml water/);
  });

  it('leaves "that day is complete" where the food it is about stays', async () => {
    const { e } = await eng({ c: night() });
    const start = (h: number) => old((d) => { d.settings.dayStartHour = h; d.entries.push({ ...d.entries[0], id: 'late', date: '2026-11-02', at: Date.parse('2026-11-02T00:30:00Z') }); });
    await bring(e, start(0));
    await make(e, { id: 'note', kind: 'dayNote', day: '2026-11-02', foodComplete: true });
    await bring(e, start(4), new Date(e.moment().now).toISOString());
    expect(e.get('note')).toMatchObject({ day: '2026-11-02' });
  });

  it('also with settings from a backup', async () => {
    const a = await eng({ c: night() });
    await changeSetting(a.e, 'dayStartHour', 4);
    const b = await eng({ c: night() });
    await glass(b.e);
    await restore(b.e, await asFile(a.e), 'merge');
    expect(b.e.get('mine')).toMatchObject({ day: '2026-11-01' });
  });
});

describe('backups between phones', () => {
  it('a target that came from the other phone keeps that phone\'s memory of old Aven', async () => {
    const a = await eng();
    await bring(a.e, kcal(2400));
    const b = await eng();
    await bring(b.e, kcal(2600));
    b.c.tick(1000); await changeSetting(b.e, 'kcal', 2550);
    a.c.tick(5000); await changeSetting(a.e, 'kcal', 2600);
    b.c.tick(9000);
    await restore(b.e, await asFile(a.e), 'merge');
    expect(settings(b.e).targets.kcal).toBe(2600);
    b.c.tick(86_400_000);
    await bring(b.e, kcal(2300), new Date(b.c.now()).toISOString());
    expect(settings(b.e).targets.kcal).toBe(2600);
  });

  it('a week he cleared here isn\'t filled again by an older backup', async () => {
    const { e, c } = await eng();
    await make(e, { id: 'mine', kind: 'routine', name: 'Mine', items: [] }, { ...WEEK, weekly: { ...WEEK.weekly, 1: 'mine' } });
    const file = await asFile(e);
    c.tick(1000);
    await edit(e, 'plan', { weekly: WEEK.weekly });
    await restore(e, file, 'merge');
    expect(plan(e).weekly[1]).toBeNull();
  });

  it('a rotation five times a week counts as a choice, also before there is a routine in it', async () => {
    const a = await eng(), b = await eng({ c: clock(a.c.now() + 5000) });
    await make(a.e, { ...WEEK, mode: 'rotation', rotation: { order: [], pointer: 0, perWeek: 5 } });
    await make(b.e, WEEK);
    await restore(b.e, await asFile(a.e), 'merge');
    expect(plan(b.e)).toMatchObject({ mode: 'rotation', rotation: { perWeek: 5 } });
  });

  it('a week he deleted here stays deleted', async () => {
    const { e, c } = await eng();
    await make(e, { id: 'mine', kind: 'routine', name: 'Mine', items: [] }, { ...WEEK, weekly: { ...WEEK.weekly, 1: 'mine' } });
    const file = await asFile(e);
    c.tick(1000);
    await drop(e, 'plan');
    await restore(e, file, 'merge');
    expect(e.get('plan')!.deleted).toBeDefined();
  });

  it('a setting picked on purpose stays picked on the next phone, even when it is what the app starts with', async () => {
    const a = await eng(), z = await eng();
    await changeSetting(z.e, 'weightUnit', 'lb');
    a.c.tick(5000); await changeSetting(a.e, 'weightUnit', 'lb'); a.c.tick(5000); await changeSetting(a.e, 'weightUnit', 'kg');
    for (const first of ['merge', 'replace'] as const) {
      const b = await eng({ c: clock(a.c.now() + 1000) });
      if (first === 'merge') await changeSetting(b.e, 'name', 'Jonas');
      await restore(b.e, await asFile(a.e), first);
      await restore(b.e, await asFile(z.e), 'merge');
      expect(settings(b.e).units.weight).toBe('kg');
    }
  });

  it('a backup whose history is broken is refused as damaged, before anything is read from it', async () => {
    const { e } = await eng();
    await changeSetting(e, 'name', 'Jonas');
    const b = await exportBackup(e);
    const ok = b.actions[0];
    for (const bad of [null, { ...ok, changes: 'x' }, { ...ok, changes: [null] }, { ...ok, changes: [{ id: 'a', kind: 'water' }] }, { ...ok, at: 'now' }, { ...ok, old: 'x' }, { ...ok, old: { a: 3 } }, { ...ok, picked: [1] }, { ...ok, saved: 5 }]) {
      const actions = [bad] as Any, checksum = await sha256(canonicalJson({ schema: b.schema, records: b.records, actions }));
      expect(await parseBackup(JSON.stringify({ ...b, actions, checksum }))).toMatchObject({ ok: false, problem: 'records' });
    }
  });

  it('the preview reads the whole history, like the restore', async () => {
    const { e, c, idb, name } = await eng();
    const other = await eng();
    await changeSetting(other.e, 'weightUnit', 'lb');
    c.tick(5000); await changeSetting(e, 'weightUnit', 'lb'); await changeSetting(e, 'weightUnit', 'kg');
    await e.commit({ type: 'x', label: 'x', ops: [water('w', 1)] });
    const small = await Engine.open({ idb, name, now: c.now, tz: () => TZ, historySize: 1 });
    open.push(small);
    const file = await asFile(other.e);
    expect(previewRestore(small, file, await small.allActions()).settings.took).toEqual([]);
    await restore(small, file, 'merge');
    expect(settings(small).units.weight).toBe('kg');
  });
});

describe('things old Aven has that didn\'t come over right before', () => {
  it('his own weight jump per exercise comes in, follows a later change, and his own change here stays', async () => {
    const { e } = await eng();
    const steps = (x: Any) => old((d) => { d.increments = x; });
    await bring(e, steps({ 'bench-press': 1.25, 'custom-1': 5 }));
    expect(settings(e).weightSteps).toEqual({ 'bench-press': 1.25, 'old:exercise:custom-1': 5 });
    await edit(e, 'settings', { weightSteps: { ...settings(e).weightSteps, 'bench-press': 2 } });
    const { said, r } = await bring(e, steps({ 'bench-press': 1, 'custom-1': 2.5, dips: 5 }), DAY2);
    expect(settings(e).weightSteps).toEqual({ 'bench-press': 2, 'old:exercise:custom-1': 2.5, dips: 5 });
    expect(said).toMatch(/Weight step for Neck bridge: 5 → 2.5 kg/);
    expect(said).toMatch(/Kept yours: Weight step for .*bench press 2 kg \(old Aven says 1 kg\)/i);
    await undoBringIn(e, r.action!.id);
    expect(settings(e).weightSteps).toEqual({ 'bench-press': 2, 'old:exercise:custom-1': 5 });
  });

  it('a phone that brought old Aven in before weight jumps came over gets them now', async () => {
    const { e, c } = await eng();
    const early = mapOld(old(), { now: c.now(), tz: TZ }).records.map((r) => { const x = structuredClone(r) as Any; delete x.weightSteps; return x as AnyRecord; });
    await e.commit({ type: 'import.oldAven', label: 'x', source: 'import', ops: early.map((record) => ({ op: 'put', record, when: 'absent' })) });
    c.tick(86_400_000);
    await bring(e, old(), new Date(c.now()).toISOString());
    expect(settings(e).weightSteps).toEqual({ 'bench-press': 2.5 });
  });

  it('stairs, a warm-up and recovery are what they are, also when they came in as "other" before, and never twice', async () => {
    const { e, c } = await eng();
    const kinds = ['stairs', 'warmup', 'recovery'];
    const acts = (id: string, hc: boolean) => old((d) => { d.activities = kinds.map((kind, i) => ({ id: `${id}${i}`, kind, date: '2026-10-29', durationSec: 600, at: Date.parse('2026-10-29T12:00:00Z') + i, ...(hc ? { hcId: `H${i}` } : {}) })); });
    const early = mapOld(acts('a', false), { now: c.now(), tz: TZ }).records.map((r): AnyRecord => (r.kind === 'activity' ? { ...r, type: 'other', name: r.type } : r));
    await e.commit({ type: 'import.oldAven', label: 'x', source: 'import', ops: early.map((record) => ({ op: 'put', record, when: 'absent' })) });
    c.tick(86_400_000);
    await bring(e, acts('b', true), new Date(c.now()).toISOString()); // old Aven set up again: new ids
    expect(e.all('activity').map((a) => [a.type, a.name])).toEqual(kinds.map((k) => [k, undefined]));
    c.tick(86_400_000);
    expect((await bring(e, acts('a', true), new Date(c.now()).toISOString())).plan.writes).toBe(0);
  });
});
