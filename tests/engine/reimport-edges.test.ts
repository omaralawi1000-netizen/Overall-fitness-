/**
 * The awkward corners of bringing old Aven in again (reimport.test.ts has the everyday cases): files in the wrong order or
 * without a date, half-read files, Undo in the middle, backups carried between phones. Most were found by the outside
 * review of 22 Dec. Made-up data only (Jonas).
 */
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, parseBackup, previewRestore, restore } from '../../src/engine/backup';
import { readBackupFile, undoBringIn } from '../../src/engine/backupFile';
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

  // the order his phone gets them in: the small file it already holds, then the big one from before, then a fresh one
  const small = (kcal: number, n = 1) => old((d) => {
    d.settings.goals.kcal = kcal; d.sessions = []; d.active = null; d.foods = []; d.savedMeals = []; d.recipes = []; d.entries = []; d.weights = []; d.measurements = []; d.memory = []; d.activities = []; d.steps = []; d.health = [];
    d.water = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, date: '2026-11-01', ml: 200, at: Date.parse('2026-11-01T08:00:00Z') + i }));
  });
  const edited = (d: Any) => { d.schedule.weekly = { ...d.schedule.weekly, 0: 'r1', 6: 'r1' }; return d; };
  it('a big older file brought in between doesn\'t make the next new one look like old Aven started over', async () => {
    const { e } = await eng();
    await bring(e, small(2400), DAY2);
    await bring(e, old(), DAY1);
    const held = e.all('session').length + e.all('food').length + e.all('water').length;
    const { said } = await bring(e, small(2700, 2), DAY3);
    expect(settings(e).targets.kcal).toBe(2700);
    expect(said).not.toMatch(/started over|Deleted in old Aven|a lot at once/);
    expect(e.all('session').length + e.all('food').length + e.all('water').length).toBe(held + 1);
  });

  it('an old Aven that started over says which targets and week it has now, once', async () => {
    const { e } = await eng();
    await bring(e, old());
    const { said } = await bring(e, edited(small(2222)), DAY2);
    expect(settings(e).targets.kcal).not.toBe(2222);
    expect(said).toMatch(/started over/);
    // one line, however much a fresh old Aven has different
    expect(said.split('\n').filter((l) => /^Kept yours|^Different in old Aven/.test(l))).toEqual(['Different in old Aven now, but kept as it is here: Kcal target, your week.']);
    expect((await bring(e, edited(small(2222)), DAY2)).plan.writes).toBe(0);
    // changed there again: which of the two they go by can't be told, so it is said again and never silent
    expect((await bring(e, edited(small(2300)), DAY3)).said).toMatch(/Kept yours: .*\(old Aven says 2300 kcal\)/);
  });

  it('what only an older file still had is not deleted again by the newer one', async () => {
    const { e } = await eng();
    const newer = old((d) => { d.entries = d.entries.filter((x: Any) => x.id !== 'e2'); });
    await bring(e, newer, DAY2);
    await bring(e, old(), DAY1);
    const n = e.all('food').length;
    const again = await bring(e, newer, DAY3);
    expect(again.said).not.toMatch(/Deleted in old Aven/);
    expect(e.all('food')).toHaveLength(n);
    expect((await bring(e, old(), DAY1)).plan.writes).toBe(0);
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

  it('a food that lost its numbers there keeps them here, and new without numbers it still comes in (Codex\'s list, 34)', async () => {
    const { e } = await eng();
    await bring(e, old());
    const was = (e.get('old:food:e1') as Any).nutrients;
    expect(was.kcal).toBeGreaterThan(0);
    await bring(e, old((d) => { d.entries[0].nutrients = undefined; d.entries.push({ ...d.entries[0], id: 'e9' }); }), DAY2);
    expect((e.get('old:food:e1') as Any).nutrients).toEqual(was);
    expect(e.get('old:food:e9')).toMatchObject({ nutrients: {} });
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

describe('the second outside review', () => {
  const NIGHT = Date.parse('2026-11-03T02:00:00+01:00');
  const at = (iso: string) => Date.parse(iso);
  const session = (d: Any) => d.sessions[0];
  const setIn = (slotId: string, more: Any = {}) => ({ id: 'mine', kind: 'set', sessionId: 'old:session:ses1', slotId, order: 9, type: 'working', done: { kg: 85, reps: 5, at: 1 }, day: '2026-10-30', ...more });
  const old3Dec = async (e: Engine, c: ReturnType<typeof clock>, d: Any) => e.commit({ type: 'import.oldAven', label: 'x', source: 'import', ops: mapOld(d, { now: c.now(), tz: TZ }).records.map((record) => ({ op: 'put', record, when: 'absent' })) });

  it('an Undo of an Undo never hides something changed in between', async () => {
    const { e } = await eng();
    await bring(e, old());
    const gone = await bring(e, old((d) => { d.water = []; }), DAY2);
    const back = await undoBringIn(e, gone.r.action!.id);
    expect(e.get<'water'>('old:water:w1')?.deleted ?? null).toBeNull();
    await edit(e, 'old:water:w1', { ml: 650 });
    await e.undo(back.r.action!.id, { skipConflicts: true });
    expect(e.all('water').map((w) => w.ml)).toEqual([650]);
  });

  it('settings an import brought back, with a target added since, stay on its Undo', async () => {
    const { e } = await eng();
    const first = await bring(e, old());
    await e.undo(first.r.action!.id);
    const again = await bring(e, old());
    expect(settings(e).targets.fibre).toBeUndefined();
    await edit(e, 'settings', { targets: { ...settings(e).targets, fibre: 30 } });
    await undoBringIn(e, again.r.action!.id);
    expect(e.all('settings').map((x) => x.targets.fibre)).toEqual([30]);
  });

  it('a note he changed the date of isn\'t deleted along, also after both apps got the same new text', async () => {
    const { e } = await eng();
    const say = (d: Any) => { d.memory[1].text = 'Cut to 79 kg'; };
    await bring(e, old());
    await edit(e, 'old:memory:mem2', { validFrom: '2026-10-05', text: 'Cut to 79 kg' });
    await bring(e, old(say), DAY2);
    await bring(e, old((d) => { say(d); d.memory.pop(); }), DAY3);
    expect(e.all('memory').some((m) => m.id === 'old:memory:mem2')).toBe(true);
  });

  it('a set he added keeps its exercise when old Aven swaps the exercise it is under, and on Undo', async () => {
    const swap = (d: Any) => { session(d).exercises[0].exerciseId = 'dips'; };
    const { e } = await eng();
    await bring(e, old());
    await make(e, setIn('old:slot:ses1:x1'));
    const { said } = await bring(e, old(swap), DAY2);
    expect(e.get<'slot'>('old:slot:ses1:x1')!.exerciseId).toBe('bench-press');
    expect(said).toMatch(/Kept yours: .*Push/);
    const { e: b, c } = await eng();
    await bring(b, old());
    const { r } = await bring(b, old(swap), DAY2);
    c.tick(1000);
    await make(b, setIn('old:slot:ses1:x1'));
    await undoBringIn(b, r.action!.id);
    expect(b.get<'slot'>('old:slot:ses1:x1')!.exerciseId).toBe('dips');
  });

  it('the preview of a restore and the restore agree on what he picked since an earlier one', async () => {
    const { e, c } = await eng(), other = await eng();
    await changeSetting(e, 'name', 'Jonas');
    const start = await asFile(e);
    await changeSetting(e, 'name', 'J');
    await restore(e, start, 'replace');
    other.c.set(c.now() + 60_000);
    await changeSetting(other.e, 'weightUnit', 'lb');
    c.tick(120_000); await changeSetting(e, 'weightUnit', 'lb'); await changeSetting(e, 'weightUnit', 'kg');
    const file = await asFile(other.e);
    expect(previewRestore(e, file, await e.allActions()).settings.took).toEqual([]);
    await restore(e, file, 'merge');
    expect(settings(e).units.weight).toBe('kg');
  });

  it('a target he picked on one phone stays his on a phone where old Aven said the same', async () => {
    const a = await eng(), b = await eng();
    await bring(a.e, kcal(2400));
    a.c.tick(1000); await changeSetting(a.e, 'kcal', 2600);
    await bring(b.e, kcal(2600));
    b.c.tick(5000);
    await restore(b.e, await asFile(a.e), 'merge');
    await bring(b.e, kcal(2300), DAY2);
    expect(settings(b.e).targets.kcal).toBe(2600);
  });

  it('after midnight, his own day start decides what is still today', async () => {
    const { e, c } = await eng({ c: clock(NIGHT) });
    const zero = (d: Any) => { d.settings.dayStartHour = 0; d.schedule.weekly = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null }; };
    await bring(e, old(zero));
    await changeSetting(e, 'dayStartHour', 4);
    await edit(e, 'plan', { extras: [{ id: 'x', date: '2026-11-02', routineId: 'old:routine:r1' }] });
    c.tick(1000);
    await bring(e, old((d) => { zero(d); d.routines = []; }), new Date(c.now()).toISOString());
    expect(push(e)?.deleted).toBeUndefined();
    expect(push(e)).toBeTruthy();
  });

  it('a backup in which a workout was deleted doesn\'t take it from under a set he added on this phone', async () => {
    const a = await eng(), b = await eng();
    await bring(a.e, old());
    await restore(b.e, await asFile(a.e), 'merge');
    await make(b.e, setIn('old:slot:ses1:x1'));
    a.c.tick(60_000);
    await a.e.commit({ type: 'x', label: 'x', ops: a.e.allRecords().filter((r) => r.id === 'old:session:ses1' || ((r.kind === 'slot' || r.kind === 'set') && r.sessionId === 'old:session:ses1')).map((r) => ({ op: 'delete', id: r.id })) });
    const file = await asFile(a.e), seen = previewRestore(b.e, file, await b.e.allActions());
    await restore(b.e, file, 'merge');
    expect(b.e.get('old:session:ses1')?.deleted).toBeUndefined();
    expect(b.e.get('old:slot:ses1:x1')?.deleted).toBeUndefined();
    expect(b.e.get('mine')?.deleted).toBeUndefined();
    expect(seen.settings.kept.join()).toMatch(/Push/);
  });

  it('an import undone and done again before 22 December counts as known', async () => {
    const { e, c } = await eng();
    const first = await old3Dec(e, c, old());
    await e.undo(first.action!.id);
    // back then, bringing something back only noted what was different
    const recs = mapOld(old(), { now: c.now(), tz: TZ }).records;
    const again = await e.commit({ type: 'import.oldAven', label: 'x', source: 'import', ops: recs.map((record): Op => ({ op: 'put', record, when: 'always', revive: true })) });
    const file = await exportBackup(e);
    const actions = file.actions.map((a) => (a.id !== again.action!.id ? a : { ...a, changes: a.changes.map((ch) => ({ ...ch, before: { deleted: ch.before!.deleted }, after: { deleted: null } })) })) as Any;
    const p = await parseBackup(JSON.stringify({ ...file, actions, checksum: await sha256(canonicalJson({ schema: file.schema, records: file.records, actions })) }));
    if (!p.ok) throw new Error(p.detail);
    const phone = await eng();
    await phone.e.commit({ type: 'x', label: 'x', ops: [water('w', 1)] });
    for (const a of p.backup.actions) await phone.e['db'].tx(['actions'], 'readwrite', (t: Any) => t.put('actions', a));
    for (const r of p.backup.records) await phone.e['db'].tx(['records'], 'readwrite', (t: Any) => t.put('records', r));
    await phone.e.reload();
    phone.c.tick(86_400_000);
    await bring(phone.e, old((d) => { d.routines[0].items[0].workingSets = 5; }), new Date(phone.c.now()).toISOString());
    expect(push(phone.e).items.map((i) => i.workingSets)).toEqual([5, 2]);
  });

  it('an old preview, confirmed after a newer reading came in, changes nothing back', async () => {
    const { e, c } = await eng();
    await local(e, w1(300), true);
    const stale = await dryRun(e, mapOld(w1(300), { now: c.now(), tz: TZ, local: true }), { revive: true });
    c.tick(60_000);
    await local(e, w1(500), true);
    await runImport(e, stale);
    expect(e.all('water').map((w) => w.ml)).toEqual([500]);
  });

  it('the import that runs by itself remembers it looked, at most once a day', async () => {
    const { e, c } = await eng();
    await local(e, kcal(2600));
    c.tick(2 * 86_400_000); await local(e, kcal(2600));
    c.tick(3_600_000); await local(e, kcal(2600));
    expect((await e.allActions()).length).toBe(2);
    await bring(e, kcal(2400), new Date(c.now() - 86_400_000).toISOString());
    expect(settings(e).targets.kcal).toBe(2600);
  });

  it('an Undo that had to leave something still knows how new that was', async () => {
    const { e } = await eng();
    const w = (ml: number, date: string, more: Any[] = []) => old((d) => { Object.assign(d.water[0], { ml, date }); d.water.push(...more); });
    await bring(e, old());
    const { r } = await bring(e, w(600, '2026-10-28', [{ id: 'w2', date: '2026-10-30', ml: 100, at: at('2026-10-30T10:00:00Z') }]), DAY3);
    await edit(e, 'old:water:w1', { ml: 700 });
    await undoBringIn(e, r.action!.id);
    await bring(e, w(500, '2026-10-29'), DAY2);
    expect(e.get<'water'>('old:water:w1')).toMatchObject({ ml: 700, day: '2026-10-28' });
  });

  it('a list, routine or workout with something unreadable or doubled in it deletes nothing', async () => {
    const { e } = await eng();
    const two = (d: Any) => { d.water.push({ id: 'w2', date: '2026-10-30', ml: 100, at: at('2026-10-30T10:00:00Z') }); };
    await bring(e, old(two));
    const all = contents(e.allRecords());
    await bring(e, old((d) => { d.water = [d.water[0], d.water[0]]; d.routines[0].items = [d.routines[0].items[0], d.routines[0].items[0]]; d.sessions = [1, 2].map(() => ({ ...session(d), exercises: [session(d).exercises[0]] })); }), DAY2);
    expect(contents(e.allRecords())).toEqual(all);
  });

  it('broken values are not read as cleared ones', async () => {
    const { e } = await eng();
    await bring(e, old((d) => { d.memory[0].was = [{ text: 'Shoulder sore', at: at('2026-10-28T10:00:00Z') }]; }));
    const all = contents(e.allRecords());
    await bring(e, old((d) => { d.settings.goals = []; d.memory[0].exerciseIds = 'x'; d.memory[0].was = 'x'; d.schedule.activities = { 2: [7] }; }), DAY2);
    expect(contents(e.allRecords())).toEqual(all);
  });

  it('a note old Aven dropped because its memory was full is still kept one file later', async () => {
    const { e } = await eng();
    const notes = (from: number, to: number) => old((d) => { d.memory = Array.from({ length: to - from }, (_, i) => ({ id: `n${from + i}`, text: `note ${from + i}`, kind: 'other', at: at('2026-10-01T10:00:00Z') + from + i })); });
    await bring(e, notes(0, 60));
    await bring(e, notes(1, 61), DAY2);
    await bring(e, notes(1, 60), DAY3); // deletes another one himself
    expect(e.get('old:memory:n0')?.deleted).toBeUndefined();
  });

  it('a file whose steps can\'t be read doesn\'t make the next good count look like a clash', async () => {
    const { e } = await eng();
    await bring(e, old());
    await bring(e, old((d) => { d.steps = 'x'; d.health[0].restHr = 50; }), DAY2);
    await bring(e, old((d) => { d.steps[0].count = 9000; d.health[0].restHr = 50; }), DAY3);
    expect(e.get<'healthDay'>('health:2026-10-30')).toMatchObject({ steps: 9000, restHr: 50 });
  });

  it('a target he cleared on purpose stays cleared, also two phones on', async () => {
    const a = await eng(), b = await eng(), older = await eng();
    await changeSetting(older.e, 'protein', 150);
    a.c.tick(60_000); await changeSetting(a.e, 'protein', 160); await changeSetting(a.e, 'protein', null);
    b.c.tick(30_000); await changeSetting(b.e, 'name', 'Jonas');
    b.c.tick(60_000);
    await restore(b.e, await asFile(a.e), 'merge');
    await restore(b.e, await asFile(older.e), 'merge');
    expect(settings(b.e).targets.protein).toBeUndefined();
  });

  it('settings started again after an Undo don\'t hold the undone weight steps', async () => {
    const { e } = await eng();
    const { r } = await bring(e, old());
    await e.undo(r.action!.id);
    await changeSetting(e, 'name', 'Jonas');
    expect(settings(e).weightSteps).toBeUndefined();
  });

  it('settings that don\'t come in, or were deleted here, move nothing to another day', async () => {
    const a = await eng({ c: clock(NIGHT - 3_600_000) }), b = await eng({ c: clock(NIGHT) });
    await changeSetting(a.e, 'dayStartHour', 4);
    await drop(a.e, 'settings');
    await make(b.e, { id: 'g', kind: 'water', ml: 200, day: '2026-11-03' });
    await changeSetting(b.e, 'name', 'Jonas');
    await restore(b.e, await asFile(a.e), 'merge');
    expect(b.e.get<'water'>('g')!.day).toBe('2026-11-03');
    const d = await eng({ c: clock(NIGHT) });
    await changeSetting(d.e, 'dayStartHour', 4);
    await drop(d.e, 'settings');
    await make(d.e, { id: 'g', kind: 'water', ml: 200, day: '2026-11-03' });
    await bring(d.e, old());
    expect(d.e.get<'water'>('g')!.day).toBe('2026-11-03');
  });

  it('an Undo that has to leave the new day start leaves what moved with it', async () => {
    const { e, c } = await eng({ c: clock(NIGHT) });
    const hour = (h: number) => old((d) => { d.settings.dayStartHour = h; });
    await bring(e, hour(0));
    await make(e, { id: 'g', kind: 'water', ml: 200, day: '2026-11-03' });
    c.tick(1000);
    const { r } = await bring(e, hour(4), new Date(c.now()).toISOString());
    expect(e.get<'water'>('g')!.day).toBe('2026-11-02');
    await changeSetting(e, 'dayStartHour', 5);
    await undoBringIn(e, r.action!.id);
    expect(e.get<'water'>('g')!.day).toBe('2026-11-02');
  });

  it('"that day is complete" from the backup isn\'t doubled by tonight\'s moving onto the same day', async () => {
    const a = await eng({ c: clock(NIGHT) }), b = await eng({ c: clock(NIGHT) });
    await changeSetting(a.e, 'dayStartHour', 4);
    await make(a.e, { id: 'n1', kind: 'dayNote', day: '2026-11-02', foodComplete: true });
    await make(b.e, { id: 'f', kind: 'food', name: 'Toast', meal: 'snacks', dataSource: 'custom', portion: { amount: 1, unit: 'g' }, estimated: false, nutrients: { kcal: 100 }, day: '2026-11-03' }, { id: 'n2', kind: 'dayNote', day: '2026-11-03', foodComplete: true });
    b.c.tick(1000);
    await restore(b.e, await asFile(a.e), 'merge');
    expect(b.e.all('dayNote').map((n) => n.day).sort()).toEqual(['2026-11-02', '2026-11-03']);
  });

  it('a set he added follows the workout to the day old Aven gives it', async () => {
    const { e } = await eng();
    await bring(e, old());
    await make(e, setIn('old:slot:ses1:x1'));
    await bring(e, old((d) => { session(d).date = '2026-10-29'; }), DAY2);
    expect(e.get('old:session:ses1')!.day).toBe('2026-10-29');
    expect(e.get('mine')!.day).toBe('2026-10-29');
  });

  it('a set old Aven moved to an exercise he deleted here stays where it is', async () => {
    const { e } = await eng();
    await bring(e, old());
    await e.commit({ type: 'x', label: 'x', ops: ['old:set:ses1:s4', 'old:slot:ses1:x2'].map((id) => ({ op: 'delete', id })) });
    await bring(e, old((d) => { const [a, b] = session(d).exercises; b.sets.push(a.sets.pop()); }), DAY2);
    expect(e.get<'set'>('old:set:ses1:s3')).toMatchObject({ slotId: 'old:slot:ses1:x1' });
  });

  it('an exercise added after one he took out here keeps its place before the rest', async () => {
    const { e } = await eng();
    await bring(e, old());
    await edit(e, 'old:routine:r1', { items: push(e).items.slice(1) });
    await bring(e, old((d) => { d.routines[0].items.splice(1, 0, { ...d.routines[0].items[0], id: 'i9', exerciseId: 'dips' }); }), DAY2);
    expect(push(e).items.map((i) => i.id)).toEqual(['i9', 'i2']);
  });

  it('an import that only looked pushes nothing out of the history', async () => {
    const { e, idb, name, c } = await eng();
    await bring(e, old());
    await bring(e, old(), DAY2); await bring(e, old(), DAY3);
    const small = await Engine.open({ idb, name, now: c.now, tz: () => TZ, historySize: 1 });
    open.push(small);
    expect(small.actions()).toHaveLength(1);
  });

  it('a restore\'s preview counts what it moves, and what differs isn\'t called the same', async () => {
    const a = await eng({ c: clock(NIGHT) }), b = await eng({ c: clock(NIGHT) });
    await changeSetting(a.e, 'dayStartHour', 4);
    await make(b.e, { id: 'g', kind: 'water', ml: 200, day: '2026-11-03' });
    await changeSetting(b.e, 'name', 'Jonas');
    const file = await asFile(a.e), p = previewRestore(b.e, file, await b.e.allActions());
    const { action } = await restore(b.e, file, 'merge');
    expect(p.writes).toBe(action!.changes.length);
    const plain = await eng(), named = await eng();
    await changeSetting(plain.e, 'name', 'X'); await changeSetting(plain.e, 'name', null);
    named.c.tick(5000); await changeSetting(named.e, 'heightCm', 180);
    expect(previewRestore(named.e, await asFile(plain.e), await named.e.allActions())).toMatchObject({ same: 0, newerOnPhone: 1 });
  });

  it('a set or exercise that comes or goes is said as that, not as the workout', async () => {
    const { e } = await eng();
    await bring(e, old());
    const less = await bring(e, old((d) => { session(d).exercises[0].sets.pop(); }), DAY2);
    expect(less.said).toMatch(/Deleted in old Aven, so it goes here too: 1 set from Push \(30 Oct\)/);
    const more = await bring(e, old((d) => { session(d).exercises[0].sets.pop(); session(d).exercises.push({ id: 'x3', exerciseId: 'dips', sets: [] }); }), DAY3);
    expect(more.said).toMatch(/New: 1 exercise in Push \(30 Oct\)/);
    expect(more.r.action!.label).not.toMatch(/nothing new/);
  });
});

describe('two phones side by side (the third outside review)', () => {
  const SES = 'old:session:ses1', BENCH = 'old:slot:ses1:x1';
  const mySet = (more: Any = {}) => ({ id: 'mine', kind: 'set', sessionId: SES, slotId: BENCH, order: 9, type: 'working', done: { kg: 85, reps: 5, at: 1 }, day: '2026-10-30', ...more });
  /** two phones that both brought in the same old Aven file */
  async function pair(d: Any = old()) {
    const a = await eng(), b = await eng();
    await bring(a.e, d); await bring(b.e, d);
    const tick = (ms = 60_000) => { a.c.tick(ms); b.c.tick(ms); };
    tick();
    return { a: a.e, b: b.e, tick, merge: async () => { tick(); const f = await asFile(a.e), p = previewRestore(b.e, f, await b.e.allActions()); return { p, r: await restore(b.e, f, 'merge') }; } };
  }
  const wipe = (e: Engine) => e.commit({ type: 'x', label: 'x', ops: e.allRecords().filter((r) => r.id === SES || ((r.kind === 'slot' || r.kind === 'set') && r.sessionId === SES)).map((r) => ({ op: 'delete', id: r.id })) });
  const live = (e: Engine) => e.allRecords().filter((r) => !r.deleted && (r.id === SES || ((r.kind === 'slot' || r.kind === 'set') && r.sessionId === SES))).length;

  it('changing his name on one phone doesn\'t date the targets there', async () => {
    const { a, b, tick, merge } = await pair();
    await changeSetting(b, 'kcal', 2800); tick();
    await changeSetting(a, 'name', 'J');
    await merge();
    expect(settings(b)).toMatchObject({ name: 'J', targets: { kcal: 2800 } });
  });

  it('a target cleared in old Aven is cleared on the other phone too', async () => {
    const { a, b, merge } = await pair();
    await bring(a, old((d) => { delete d.settings.goals.protein; }), DAY2);
    expect(settings(a).targets.protein).toBeUndefined();
    await merge();
    expect(settings(b).targets.protein).toBeUndefined();
  });

  it('a value he had taken back and forth before counts from the change that stands', async () => {
    const { a, b, tick, merge } = await pair();
    await changeSetting(b, 'kcal', 2800); tick();
    const x = await changeSetting(a, 'kcal', 2500); tick();
    if (x.ok) await a.undo(x.actionId);
    await merge();
    expect(settings(b).targets.kcal).toBe(2800);
  });

  it('a target he cleared here stays clear when old Aven, known only from the other phone, still has it', async () => {
    const a = await eng(), b = await eng();
    await bring(a.e, old());
    b.c.tick(60_000); await changeSetting(b.e, 'protein', 160); await changeSetting(b.e, 'protein', null);
    await restore(b.e, await asFile(a.e), 'merge');
    expect(settings(b.e).targets.protein).toBeUndefined();
    await bring(b.e, old(), DAY2);
    expect(settings(b.e).targets.protein).toBeUndefined();
  });

  it('settings an Undo of a restore had to leave are still the ones he picked', async () => {
    const a = await eng(), b = await eng();
    await changeSetting(a.e, 'weightUnit', 'lb');
    const early = await asFile(a.e);
    a.c.tick(60_000); await changeSetting(a.e, 'weightUnit', 'kg'); await a.e.commit({ type: 'x', label: 'x', ops: [water('w', 1)] });
    b.c.tick(120_000);
    const { action } = await restore(b.e, await asFile(a.e), 'merge');
    b.c.tick(1000); await changeSetting(b.e, 'name', 'J');
    await undoBringIn(b.e, action!.id);
    expect(b.e.all('water')).toHaveLength(0);
    await restore(b.e, early, 'merge');
    expect(settings(b.e).units.weight).toBe('kg');
  });

  it('a routine deleted on the other phone stays while this phone\'s week has it', async () => {
    const free = (d: Any) => { d.schedule.weekly = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null }; };
    const { a, b, tick, merge } = await pair(old(free));
    await drop(a, 'old:routine:r1'); tick();
    await edit(b, 'plan', { weekly: { ...plan(b).weekly, 1: 'old:routine:r1' } });
    const { p } = await merge();
    expect(push(b).deleted).toBeUndefined();
    expect(p.settings.kept.join()).toMatch(/Push/);
  });

  it('a workout deleted there and changed here stays whole', async () => {
    const { a, b, tick, merge } = await pair();
    const all = live(b);
    await wipe(a); tick();
    await edit(b, SES, { note: 'good one' });
    await merge();
    expect(live(b)).toBe(all);
  });

  it('a set added there doesn\'t come in under a workout he deleted here', async () => {
    const { a, b, merge } = await pair();
    await wipe(b);
    await make(a, mySet());
    const { p } = await merge();
    expect(live(b)).toBe(0);
    expect(p.settings.kept.join()).toMatch(/Push \(30 Oct\)/);
  });

  it('a set he corrected here isn\'t credited to another exercise', async () => {
    const { b } = await pair();
    await edit(b, 'old:set:ses1:s2', { done: { kg: 85, reps: 6, at: 1 } });
    const { said } = await bring(b, old((d) => { const [x, y] = d.sessions[0].exercises; y.sets.push(x.sets.splice(1, 1)[0]); }), DAY2);
    expect(b.get<'set'>('old:set:ses1:s2')).toMatchObject({ slotId: BENCH, done: { kg: 85 } });
    expect(said).toMatch(/Kept yours: .*Push/);
  });

  it('nor by a backup from a phone where the exercise was swapped', async () => {
    const { a, b, tick, merge } = await pair();
    await make(b, mySet()); tick();
    await bring(a, old((d) => { d.sessions[0].exercises[0].exerciseId = 'dips'; }), DAY2);
    await merge();
    expect(b.get<'slot'>(BENCH)!.exerciseId).toBe('bench-press');
  });

  it('a set that comes over brings the exercise it was done under, unless sets of his stand under another here', async () => {
    const swap = (d: Any) => { d.sessions[0].exercises[0].exerciseId = 'dips'; };
    const { a, b, merge } = await pair();
    await bring(b, old(swap), DAY2);
    await make(a, mySet());
    await merge();
    expect([b.get<'slot'>(BENCH)!.exerciseId, b.all('set').some((x) => x.id === 'mine')]).toEqual(['bench-press', true]);
    const two = await pair();
    await bring(two.b, old(swap), DAY2);
    await make(two.b, mySet({ id: 'dip' })); await make(two.a, mySet());
    const { p } = await two.merge();
    expect([two.b.get<'slot'>(BENCH)!.exerciseId, two.b.all('set').some((x) => x.id === 'mine')]).toEqual(['dips', false]);
    expect(p.settings.kept.join()).toMatch(/Push \(30 Oct\).*stays out/);
  });

  it('an Undo doesn\'t bring an exercise back into a workout he deleted since', async () => {
    const { b } = await pair();
    const { r } = await bring(b, old((d) => { d.sessions[0].exercises.pop(); }), DAY2);
    await wipe(b);
    await undoBringIn(b, r.action!.id);
    expect(live(b)).toBe(0);
  });

  it('a glass brought back before 22 December and changed since isn\'t hidden by that Undo', async () => {
    const { e, c } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w', 300)] });
    await drop(e, 'w');
    const back = await e.commit({ type: 'import.oldAven', label: 'x', source: 'import', ops: [{ op: 'update', id: 'w', set: { deleted: null } }] });
    const { action } = back, only = { ...action!, changes: [{ ...action!.changes[0], before: { deleted: action!.changes[0].before!.deleted }, after: { deleted: null } }] };
    await e['db'].tx(['actions'], 'readwrite', (t: Any) => t.put('actions', only));
    c.tick(1000);
    await edit(e, 'w', { ml: 750 });
    await e.undo(action!.id, { skipConflicts: true });
    expect(e.all('water').map((w) => w.ml)).toEqual([750]);
  });

  it('a routine whose first import isn\'t in the log is left as it is, without a crash', async () => {
    const { e, c } = await eng();
    const first = await bring(e, old());
    await e.undo(first.r.action!.id);
    const again = await bring(e, old());
    await e['db'].tx(['actions'], 'readwrite', async (t: Any) => {
      await t.delete('actions', first.r.action!.id);
      await t.put('actions', { ...again.r.action!, changes: again.r.action!.changes.map((ch) => ({ ...ch, before: { deleted: ch.before!.deleted }, after: { deleted: null } })) });
    });
    await edit(e, 'old:routine:r1', { name: 'My push' });
    c.tick(86_400_000);
    await bring(e, old((d) => { d.routines[0].items[0].workingSets = 5; }), new Date(c.now()).toISOString());
    expect(push(e).name).toBe('My push');
  });

  it('a phone that never had a rotation takes the first one from old Aven', async () => {
    const { e } = await eng();
    await make(e, WEEK);
    await bring(e, old());
    await bring(e, old((d) => { d.schedule.mode = 'rotation'; d.schedule.rotation = { order: ['r1'], pointer: 0, perWeek: 3 }; }), DAY2);
    expect(plan(e)).toMatchObject({ mode: 'rotation', rotation: { order: ['old:routine:r1'] } });
  });

  it('an empty week that came from old Aven is still an empty week', async () => {
    const a = await eng(), b = await eng();
    await make(b.e, { ...WEEK, weekly: { ...WEEK.weekly, 1: 'r' } });
    a.c.tick(60_000);
    await bring(a.e, old((d) => { d.schedule = { ...d.schedule, weekly: WEEK.weekly, activities: {} }; }));
    await restore(b.e, await asFile(a.e), 'merge');
    expect(plan(b.e).weekly[1]).toBe('r');
  });

  it('a set he added goes along when the workout changes day, by a restore; an Undo leaves the two together', async () => {
    const other = (d: Any) => { d.sessions[0].date = '2026-10-29'; };
    const { a, b, tick, merge } = await pair();
    await make(b, mySet()); tick();
    await bring(a, old(other), DAY2);
    const { p, r } = await merge();
    expect([b.get(SES)!.day, b.get('mine')!.day]).toEqual(['2026-10-29', '2026-10-29']);
    expect(p.writes).toBe(r.action!.changes.length);
    const { e, c } = await eng();
    await bring(e, old());
    const later = await bring(e, old(other), DAY2);
    c.tick(1000);
    await make(e, mySet({ day: '2026-10-29' }));
    await undoBringIn(e, later.r.action!.id);
    expect(e.get(SES)!.day).toBe(e.get('mine')!.day);
  });

  it('the preview counts each thing once', async () => {
    const { b } = await pair();
    const { plan: shown, r } = await bring(b, old((d) => { d.sessions[0].date = '2026-10-29'; d.sessions[0].exercises[0].sets.pop(); }), DAY2);
    expect(shown.writes).toBe(r.action!.changes.length);
  });

  it('a backup that says the same with a later date is the same, not newer', async () => {
    const { a, b, tick, merge } = await pair();
    await edit(a, 'old:water:w1', { ml: 600 }); tick(); await edit(a, 'old:water:w1', { ml: 500 });
    const { p, r } = await merge();
    expect([p.newerInFile, r.status]).toEqual([0, 'noop']);
    expect(b.all('water')).toHaveLength(1);
  });

  it('an older backup merged after a newer one doesn\'t bring an old target back', async () => {
    const { a, b, tick } = await pair();
    const early = await asFile(a);
    await bring(a, old((d) => { d.settings.goals.kcal = 2400; }), DAY2);
    const late = await asFile(a), fresh2 = await eng();
    tick();
    for (const e of [b, fresh2.e]) { await restore(e, late, 'merge'); await restore(e, early, 'merge'); expect(settings(e).targets.kcal).toBe(2400); }
  });

  it('the preview names what a backup removes', async () => {
    const { a, b, tick } = await pair();
    await edit(b, 'old:food:e1', { grams: 250 }); tick();
    await drop(a, 'old:food:e1'); await make(a, { id: 'z', kind: 'water', ml: 1, day: '2026-11-02' }); await drop(a, 'z');
    const shown = await readBackupFile(b, JSON.stringify(await exportBackup(a)), { now: b.moment().now, tz: TZ });
    expect(shown.lines.join('\n')).toMatch(/Will add 0, update 0 .*and remove 1\./);
    expect(shown.lines.join('\n')).toMatch(/Deleted in the backup, so it goes here too: Skyr natural \(30 Oct\)/);
    expect(shown.ok && shown.writes).toBe(2);
  });

  it('a new set from old Aven doesn\'t land under the exercise his own sets hold in place', async () => {
    const { b } = await pair();
    await make(b, mySet());
    const swapped = (d: Any) => { const x = d.sessions[0].exercises[0]; x.exerciseId = 'dips'; x.sets.push({ id: 's9', type: 'working', reps: 9, done: true, completedAt: Date.parse('2026-10-30T16:20:00Z') }); };
    const { said } = await bring(b, old(swapped), DAY2);
    expect(b.all('set').some((x) => x.id === 'old:set:ses1:s9')).toBe(false);
    expect(said).toMatch(/Push \(30 Oct\): 1 set of Dips stays out/);
    expect((await bring(b, old(swapped), DAY3)).said).not.toMatch(/stays out/);
  });

  it('the exercise that comes along with a set leaves his note on it', async () => {
    const { a, b, merge } = await pair();
    await bring(b, old((d) => { d.sessions[0].exercises[0].exerciseId = 'dips'; }), DAY2);
    await edit(b, BENCH, { note: 'elbows in' });
    await make(a, mySet());
    await merge();
    expect(b.get<'slot'>(BENCH)).toMatchObject({ exerciseId: 'bench-press', note: 'elbows in' });
  });

  it('a new set comes in on the day he gave the workout here', async () => {
    const { b } = await pair();
    await b.commit({ type: 'x', label: 'x', ops: b.allRecords().filter((r) => r.id === SES || ((r.kind === 'slot' || r.kind === 'set') && r.sessionId === SES)).map((r) => ({ op: 'update', id: r.id, set: { day: '2026-10-28' } })) });
    await bring(b, old((d) => { d.sessions[0].exercises[0].sets.push({ id: 's9', type: 'working', reps: 9, done: true }); }), DAY2);
    expect(b.get('old:set:ses1:s9')!.day).toBe('2026-10-28');
  });

  it('a week from the other phone doesn\'t name a routine that stays deleted here', async () => {
    const { a, b, tick, merge } = await pair();
    const pull = { id: 'pull', kind: 'routine', name: 'Pull', items: [] };
    await make(a, pull); await merge(); tick();
    await drop(b, 'pull'); tick();
    await edit(a, 'plan', { weekly: { ...plan(a).weekly, 1: 'pull', 5: 'pull' }, overrides: [{ date: '2026-11-05', routineId: 'pull' }] });
    const { p } = await merge();
    expect(plan(b)).toMatchObject({ weekly: { 1: 'old:routine:r1', 5: null }, overrides: [] });
    expect(p.settings.kept.join('\n')).toMatch(/Monday Push \(the backup has Pull, which you deleted here\)/);
  });

  it('old Aven on this phone keeps coming in after a backup from the other one', async () => {
    const a = await eng(), b = await eng();
    await local(b.e, old());
    await a.e.commit({ type: 'x', label: 'x', ops: [water('w', 1)] });
    b.c.tick(60_000);
    await restore(b.e, await asFile(a.e), 'merge');
    b.c.tick(60_000);
    await local(b.e, kcal(2300));
    expect(settings(b.e).targets.kcal).toBe(2300);
  });

  it('an Undo doesn\'t put a set back under an exercise he deleted since', async () => {
    const { b } = await pair();
    const { r } = await bring(b, old((d) => { const [x, y] = d.sessions[0].exercises; y.sets.push(...x.sets.splice(0)); }), DAY2);
    await drop(b, BENCH);
    await undoBringIn(b, r.action!.id);
    expect(b.get<'set'>('old:set:ses1:s2')).toMatchObject({ slotId: 'old:slot:ses1:x2' });
  });

  it('an Undo that has to leave the workout leaves its sets on the same day', async () => {
    const { b } = await pair();
    const { r } = await bring(b, old((d) => { Object.assign(d.sessions[0], { date: '2026-10-29', name: 'Push A' }); }), DAY2);
    await edit(b, SES, { name: 'My push' });
    await undoBringIn(b, r.action!.id);
    expect(new Set(b.allRecords().filter((x) => x.id === SES || ((x.kind === 'set' || x.kind === 'slot') && x.sessionId === SES)).map((x) => x.day)).size).toBe(1);
  });

  it('a set that can\'t move to an exercise deleted here keeps the one it is under', async () => {
    const { a, b, merge } = await pair();
    await b.commit({ type: 'x', label: 'x', ops: ['old:set:ses1:s4', 'old:slot:ses1:x2'].map((id) => ({ op: 'delete', id })) });
    await bring(a, old((d) => { const [x, y] = d.sessions[0].exercises.splice(0); y.sets.push(...x.sets); d.sessions[0].exercises.push(y); }), DAY2);
    await merge();
    for (const x of b.all('set')) expect(b.get(x.slotId)?.deleted ?? null, x.id).toBeNull();
  });

  it('an Undo of a swapped exercise sees a set that came from the other phone since', async () => {
    const swap = old((d) => { d.sessions[0].exercises[0].exerciseId = 'dips'; });
    const { a, b, tick, merge } = await pair();
    await bring(a, swap, DAY2); await make(a, mySet()); tick();
    const { r } = await bring(b, swap, DAY2);
    await merge();
    await undoBringIn(b, r.action!.id);
    expect(b.get<'slot'>(BENCH)!.exerciseId).toBe('dips');
  });

  it('what he changed on one phone beats the same old import on the other, however late that one was', async () => {
    const a = await eng(), b = await eng();
    await bring(a.e, old());
    a.c.tick(60_000); await edit(a.e, 'old:exercise:custom-1', { name: 'Bridge' });
    b.c.tick(86_400_000); await bring(b.e, old());
    await restore(a.e, await asFile(b.e), 'merge');
    expect(a.e.get<'exercise'>('old:exercise:custom-1')!.name).toBe('Bridge');
    await restore(b.e, await asFile(a.e), 'merge');
    expect(b.e.get<'exercise'>('old:exercise:custom-1')!.name).toBe('Bridge');
  });

  it('something corrected in old Aven comes over through the other phone, and an older word doesn\'t go back', async () => {
    const a = await eng(), b = await eng();
    await bring(a.e, w1(250));
    await bring(b.e, w1(500), DAY2);
    const early = await asFile(a.e);
    const f = await asFile(b.e);
    expect(previewRestore(a.e, f, await a.e.allActions()).newerInFile).toBe(1);
    await restore(a.e, f, 'merge'); await restore(b.e, early, 'merge');
    for (const e of [a.e, b.e]) expect(e.get<'water'>('old:water:w1')!.ml).toBe(500);
    await bring(a.e, w1(600), DAY3);
    expect(a.e.get<'water'>('old:water:w1')!.ml).toBe(600);
  });

  it('a target cleared on the other phone doesn\'t come back with the next import', async () => {
    const a = await eng(), b = await eng();
    await bring(b.e, old());
    a.c.tick(60_000); await changeSetting(a.e, 'protein', 150); await changeSetting(a.e, 'protein', null);
    await restore(b.e, await asFile(a.e), 'merge');
    expect(settings(b.e).targets.protein).toBeUndefined();
    await bring(b.e, old(), DAY2);
    expect(settings(b.e).targets.protein).toBeUndefined();
  });

  it('a new set isn\'t credited to the exercise he corrected here', async () => {
    const { b } = await pair();
    await edit(b, BENCH, { exerciseId: 'dips' });
    const { said } = await bring(b, old((d) => { d.sessions[0].exercises[0].sets.push({ id: 's9', type: 'working', reps: 9, done: true }); }), DAY2);
    expect(b.all('set').some((x) => x.id === 'old:set:ses1:s9')).toBe(false);
    expect(said).toMatch(/1 set of .*bench press stays out/i);
  });

  it('a new set follows the day the workout has here, from a backup and when the same file comes in twice', async () => {
    const move = (e: Engine) => e.commit({ type: 'x', label: 'x', ops: e.allRecords().filter((r) => r.id === SES || ((r.kind === 'slot' || r.kind === 'set') && r.sessionId === SES)).map((r) => ({ op: 'update', id: r.id, set: { day: '2026-10-28' } })) });
    const { a, b, merge } = await pair();
    await move(b); await make(a, mySet());
    await merge();
    expect(b.get('mine')!.day).toBe('2026-10-28');
    const more = old((d) => { d.sessions[0].exercises[0].sets.push({ id: 's9', type: 'working', reps: 9, done: true }); });
    await bring(b, more, DAY2); await bring(b, more, DAY3);
    expect(b.get('old:set:ses1:s9')!.day).toBe('2026-10-28');
  });

  it('an Undo doesn\'t put a routine he deleted since back on the week', async () => {
    const on = (id: string) => old((d) => { d.routines.push({ ...d.routines[0], id: 'r2', name: 'Pull' }, { ...d.routines[0], id: 'r3', name: 'Legs' }); d.schedule.overrides = [{ date: '2026-11-20', routineId: id }]; });
    const { e } = await eng();
    await bring(e, on('r2'));
    const { r } = await bring(e, on('r3'), DAY2);
    await drop(e, 'old:routine:r2');
    await undoBringIn(e, r.action!.id);
    expect(plan(e).overrides.map((x) => x.routineId)).toEqual(['old:routine:r3']);
  });

  it('a target picked once and changed by old Aven since counts from that change', async () => {
    const a = await eng(), b = await eng();
    await changeSetting(a.e, 'kcal', 2200);
    const at = async (n: number) => { a.c.tick(60_000); await bring(a.e, kcal(n), new Date(a.c.now()).toISOString()); return asFile(a.e); };
    await at(2200); const wed = await at(2300), thu = await at(2400);
    b.c.tick(600_000);
    await restore(b.e, thu, 'merge'); await restore(b.e, wed, 'merge');
    expect(settings(b.e).targets.kcal).toBe(2400);
  });

  it('a week he made himself on one phone isn\'t replaced by one the other phone copied later', async () => {
    const a = await eng(), b = await eng();
    const mine = { ...WEEK, activities: { 4: ['wrestling'] }, pauses: [{ id: 'p1', from: '2026-12-20', to: '2026-12-27' }] };
    await make(b.e, mine);
    a.c.tick(86_400_000); b.c.tick(86_400_000); await bring(a.e, old());
    const f = await asFile(a.e), p = previewRestore(b.e, f, await b.e.allActions());
    await restore(b.e, f, 'merge');
    expect(plan(b.e)).toMatchObject({ activities: mine.activities, pauses: mine.pauses });
    expect(p.settings.kept.join()).toMatch(/your week/);
    // and the other way round it comes in, and says so
    const back = await readBackupFile(a.e, JSON.stringify(await exportBackup(b.e)), { now: a.c.now(), tz: TZ });
    expect(back.lines.join('\n')).toMatch(/Your week/);
    await restore(a.e, await asFile(b.e), 'merge');
    expect(plan(a.e)).toMatchObject({ activities: mine.activities, pauses: mine.pauses });
  });

  it('something he corrected on one phone stays when old Aven\'s delete arrives through the other', async () => {
    const { a, b, tick, merge } = await pair();
    await edit(b, 'old:food:e1', { grams: 250 });
    tick(); await bring(a, old((d) => { d.entries.shift(); }), DAY2);
    expect(a.get('old:food:e1')!.deleted).toBeTruthy();
    await merge();
    expect(b.get('old:food:e1')!.deleted).toBeUndefined();
  });

  it('a backup from before a merge, picked by mistake, doesn\'t bring the older name back', async () => {
    const a = await eng(), b = await eng();
    await bring(b.e, old((d) => { d.exercises[0].name = 'Bridge'; }), DAY2);
    a.c.tick(2 * 86_400_000); await bring(a.e, old());
    const before = await asFile(a.e);
    await restore(a.e, await asFile(b.e), 'merge');
    expect(a.e.get<'exercise'>('old:exercise:custom-1')!.name).toBe('Bridge');
    await restore(a.e, before, 'merge');
    expect(a.e.get<'exercise'>('old:exercise:custom-1')!.name).toBe('Bridge');
  });

  it('a set corrected in old Aven isn\'t credited to the exercise he put it under here', async () => {
    const { b } = await pair();
    await edit(b, BENCH, { exerciseId: 'incline-bench-press' });
    const heavier = old((d) => { d.sessions[0].exercises[0].sets[1].weightKg = 90; });
    const { said } = await bring(b, heavier, DAY2);
    expect(b.get<'set'>('old:set:ses1:s2')!.done!.kg).toBe(80);
    expect(said).toMatch(/Kept yours/);
    expect((await bring(b, heavier, DAY3)).r.status).toBe('noop');
  });

  it('an exercise he deleted here comes back when a new workout in old Aven used it', async () => {
    const { b } = await pair(old((d) => { d.sessions[0].exercises.pop(); d.routines[0].items.pop(); }));
    await drop(b, 'old:exercise:custom-1');
    const { said, r } = await bring(b, old((d) => { d.routines[0].items.pop(); }), DAY2);
    expect(b.get('old:exercise:custom-1')!.deleted).toBeUndefined();
    expect(b.get('old:set:ses1:s4')).toBeTruthy();
    expect(said).toMatch(/Deleted here, but back.*Neck bridge/);
    await undoBringIn(b, r.action!.id);
    expect(b.get('old:exercise:custom-1')!.deleted).toBeTruthy();
  });

  it('a name set after an Undo doesn\'t keep the other settings out when he imports again', async () => {
    const { e } = await eng();
    const { r } = await bring(e, old());
    await undoBringIn(e, r.action!.id);
    await changeSetting(e, 'name', 'Jon');
    await bring(e, old());
    expect(settings(e)).toMatchObject({ name: 'Jon', dayStartHour: 4, targets: { kcal: 2600 } });
  });

  it('a workout that keeps its day here keeps its parts there', async () => {
    const { b } = await pair();
    await edit(b, SES, { endedAt: Date.parse('2026-10-30T17:30:00+01:00') });
    await bring(b, old((d) => { d.sessions[0].date = '2026-10-29'; }), DAY2);
    const day = b.get(SES)!.day;
    for (const r of b.allRecords()) if ((r.kind === 'slot' || r.kind === 'set') && r.sessionId === SES) expect(r.day).toBe(day);
  });

  it('an Undo doesn\'t move a set he corrected since back under another exercise', async () => {
    const { b } = await pair();
    const { r } = await bring(b, old((d) => { const [x, y] = d.sessions[0].exercises; y.sets.push(x.sets.splice(1, 1)[0]); }), DAY2);
    expect(b.get<'set'>('old:set:ses1:s2')!.slotId).toBe('old:slot:ses1:x2');
    await edit(b, 'old:set:ses1:s2', { done: { reps: 11, at: 1 } });
    await undoBringIn(b, r.action!.id);
    expect(b.get<'set'>('old:set:ses1:s2')).toMatchObject({ slotId: 'old:slot:ses1:x2', done: { reps: 11 } });
  });

  it('a watch activity that got a new id in old Aven isn\'t there twice after a merge', async () => {
    const run = (id: string, more: Any = {}) => old((d) => { d.activities.push({ id, date: '2026-10-31', kind: 'run', durationSec: 1200, at: Date.parse('2026-10-31T07:00:00+01:00'), source: 'watch', hcId: 'hc-run', ...more }); });
    const a = await eng(), b = await eng();
    await bring(a.e, run('ra')); await bring(b.e, run('rb', { note: 'easy' }), DAY2);
    const f = await asFile(a.e);
    expect(previewRestore(b.e, f, await b.e.allActions()).writes).toBe(0);
    await restore(b.e, f, 'merge'); await restore(a.e, await asFile(b.e), 'merge');
    for (const e of [a.e, b.e]) { const runs = e.all('activity').filter((x) => x.hcId === 'hc-run'); expect(runs).toHaveLength(1); expect(runs[0].note).toBe('easy'); }
    // and the next file still knows it, under either id
    await bring(a.e, run('rb', { note: 'hard' }), DAY3);
    expect(a.e.all('activity').filter((x) => x.hcId === 'hc-run')).toHaveLength(1);
  });

  it('a target cleared in old Aven doesn\'t come back from the other phone\'s older import', async () => {
    const a = await eng(), b = await eng();
    await bring(a.e, old()); await bring(b.e, old((d) => { delete d.settings.goals.protein; d.settings.dayStartHour = 0; }), DAY2);
    await restore(b.e, await asFile(a.e), 'merge');
    expect(settings(b.e).targets.protein).toBeUndefined(); expect(settings(b.e).dayStartHour).toBe(0);
    await restore(a.e, await asFile(b.e), 'merge');
    expect(settings(a.e).targets.protein).toBeUndefined(); expect(settings(a.e).dayStartHour).toBe(0);
  });

  it('an exercise he deleted here comes back when a routine in old Aven gets it', async () => {
    const { b } = await pair(old((d) => { d.sessions[0].exercises.pop(); d.routines[0].items.pop(); }));
    await drop(b, 'old:exercise:custom-1');
    const { said } = await bring(b, old((d) => { d.sessions[0].exercises.pop(); }), DAY2);
    expect(push(b).items.map((i) => i.exerciseId)).toContain('old:exercise:custom-1');
    expect(b.get('old:exercise:custom-1')!.deleted).toBeUndefined();
    expect(said).toMatch(/Deleted here, but back.*Neck bridge/);
    expect(said).toMatch(/stays deleted: 0\./); expect(said).not.toMatch(/You deleted it here/);
  });

  it('what he kept against old Aven\'s delete isn\'t replaced by the other phone\'s copy', async () => {
    const { a, b, tick, merge } = await pair();
    await edit(b, 'old:water:w1', { ml: 650 });
    tick(); await bring(a, w1(550), DAY2);
    await bring(b, old((d) => { d.water = []; }), DAY3);
    expect(b.get<'water'>('old:water:w1')).toMatchObject({ ml: 650 });
    await merge();
    expect(b.get<'water'>('old:water:w1')).toMatchObject({ ml: 650 });
  });

  it('a set from the other phone doesn\'t undo his correction of the exercise', async () => {
    const { a, b, merge } = await pair();
    await edit(b, BENCH, { exerciseId: 'incline-bench-press' });
    await make(a, mySet());
    const { p } = await merge();
    expect(b.get<'slot'>(BENCH)!.exerciseId).toBe('incline-bench-press');
    expect(b.get('mine')).toBeUndefined();
    expect(p.settings.kept.join()).toMatch(/stays out/);
  });

  it('a memory whose date he corrected stays when old Aven\'s delete arrives through the other phone', async () => {
    const { a, b, tick, merge } = await pair();
    await edit(b, 'old:memory:mem1', { validFrom: '2026-10-20' });
    tick(); await bring(a, old((d) => { d.memory.shift(); }), DAY2);
    await merge();
    expect(b.get('old:memory:mem1')!.deleted).toBeUndefined();
  });

  it('an Undo that has to leave an exercise leaves its numbers too', async () => {
    const { b } = await pair();
    const { r } = await bring(b, old((d) => { const x = d.sessions[0].exercises[0]; x.exerciseId = 'dips'; x.sets[1] = { ...x.sets[1], weightKg: undefined, reps: 10 }; }), DAY2);
    await make(b, mySet({ done: { reps: 9, at: 1 } }));
    await undoBringIn(b, r.action!.id);
    expect(b.get<'slot'>(BENCH)!.exerciseId).toBe('dips');
    expect(b.get<'set'>('old:set:ses1:s2')!.done!.kg).toBeUndefined();
  });

  it('an Undo that has to leave a set on its new day leaves the workout there too', async () => {
    const { b } = await pair();
    const { r } = await bring(b, old((d) => { d.sessions[0].date = '2026-10-29'; d.sessions[0].exercises[0].sets[1].reps = 7; }), DAY2);
    await edit(b, 'old:set:ses1:s2', { done: { kg: 80, reps: 5, at: 1 } });
    await undoBringIn(b, r.action!.id);
    expect(new Set(b.allRecords().filter((x) => x.id === SES || ((x.kind === 'slot' || x.kind === 'set') && x.sessionId === SES)).map((x) => x.day)).size).toBe(1);
  });

  it('something changed on both phones goes to the later change, whole, and is named', async () => {
    const { a, b, tick, merge } = await pair();
    await edit(b, 'old:food:e1', { grams: 250 }); tick(); await edit(a, 'old:food:e1', { note: 'with berries' });
    const { p } = await merge();
    expect(b.get('old:food:e1')).toMatchObject({ grams: 200, note: 'with berries' });
    expect(p.both.map((r) => r.id)).toEqual(['old:food:e1']);
    const lines = async (e: Engine, from: Engine) => { const x = await readBackupFile(e, JSON.stringify(await exportBackup(from)), { now: e.moment().now, tz: TZ }); return x.lines.join('\n'); };
    await edit(b, 'old:food:e1', { note: 'plain' });
    expect(await lines(b, a)).toMatch(/Changed on both phones.*Skyr/);
  });

  it('a backup merged twice doesn\'t put back what he cleared in between', async () => {
    const { a, b, tick } = await pair();
    await edit(a, 'old:food:e1', { grams: 250, note: 'with berries' });
    const f = await asFile(a);
    tick(); await restore(b, f, 'merge'); tick();
    await edit(b, 'old:food:e1', { note: null });
    await restore(b, f, 'merge');
    expect(b.get('old:food:e1')).toMatchObject({ grams: 250 }); expect((b.get('old:food:e1') as Any).note).toBeUndefined();
  });

  it('a set that only moved with the day start is no change of his', async () => {
    const late = old((d) => { const x = d.sessions[0]; x.date = '2026-11-02'; x.startedAt = Date.parse('2026-11-02T00:10:00+01:00'); x.endedAt = x.startedAt + 600_000; d.settings.dayStartHour = 0; });
    const now = Date.parse('2026-11-02T00:40:00+01:00'), a = await eng({ c: clock(now) }), b = await eng({ c: clock(now) });
    await bring(a.e, late, '2026-11-01T23:30:00.000Z'); await bring(b.e, late, '2026-11-01T23:30:00.000Z');
    a.c.tick(60_000); await edit(a.e, 'old:set:ses1:s2', { done: { kg: 80, reps: 10, at: 1 } });
    b.c.tick(120_000); await changeSetting(b.e, 'dayStartHour', 4);
    expect(b.e.get('old:set:ses1:s2')!.day).toBe('2026-11-01');
    await restore(a.e, await asFile(b.e), 'merge');
    expect(a.e.get<'set'>('old:set:ses1:s2')).toMatchObject({ day: '2026-11-01', done: { reps: 10 } });
  });

  it('an import taken back on one phone leaves no delete on the other', async () => {
    const a = await eng(), b = await eng();
    const { r } = await bring(a.e, old());
    a.c.tick(60_000); await undoBringIn(a.e, r.action!.id);
    b.c.tick(120_000); await restore(b.e, await asFile(a.e), 'merge');
    expect(b.e.get('old:water:w1')).toBeUndefined();
    a.c.tick(60_000); await bring(a.e, old());
    b.c.tick(120_000); await restore(b.e, await asFile(a.e), 'merge');
    expect(b.e.get('old:water:w1')).toBeTruthy(); expect(b.e.get('old:water:w1')!.deleted).toBeUndefined();
  });

  it('a watch activity with a new id in old Aven still gets corrected', async () => {
    const run = (id: string, more: Any = {}) => old((d) => { d.activities.push({ id, date: '2026-10-31', kind: 'run', durationSec: 1200, at: Date.parse('2026-10-31T07:00:00+01:00'), source: 'watch', hcId: 'hc-run', ...more }); });
    const { e } = await eng();
    await bring(e, run('ra')); await bring(e, run('rb'), DAY2);
    await bring(e, run('rb', { durationSec: 1500 }), DAY3);
    expect(e.all('activity').filter((x) => x.hcId === 'hc-run').map((x) => x.durationSec)).toEqual([1500]);
  });

  it('undoing a restore on one phone deletes nothing on the other', async () => {
    const a = await eng(), b = await eng();
    await a.e.commit({ type: 'x', label: 'x', ops: [water('w', 300)] });
    a.c.tick(60_000); b.c.tick(120_000);
    const r = await restore(b.e, await asFile(a.e), 'merge');
    await edit(a.e, 'w', { ml: 400 });
    b.c.tick(60_000); await undoBringIn(b.e, r.action!.id);
    expect(b.e.get('w')!.deleted).toBeTruthy();
    a.c.tick(600_000); await restore(a.e, await asFile(b.e), 'merge');
    expect(a.e.get('w')).toMatchObject({ ml: 400 }); expect(a.e.get('w')!.deleted).toBeUndefined();
  });

  it('a routine from the other phone brings its own exercise back', async () => {
    const { a, b, merge } = await pair(old((d) => { d.sessions[0].exercises.pop(); d.routines[0].items.pop(); }));
    await drop(b, 'old:exercise:custom-1');
    const { id: _i, ...like } = structuredClone(push(a)) as Any;
    await make(a, { kind: 'routine', id: 'neck', name: 'Neck day', items: [{ ...like.items[0], id: 'n1', exerciseId: 'old:exercise:custom-1' }] });
    const { p } = await merge();
    expect(b.get('neck')).toBeTruthy(); expect(b.get('old:exercise:custom-1')!.deleted).toBeUndefined();
    expect(p.back.map((r) => r.id)).toEqual(['old:exercise:custom-1']);
  });

  it('an exercise corrected in a workout made in this app isn\'t undone by a set from the other phone', async () => {
    const a = await eng(), b = await eng();
    const at = Date.parse('2026-11-01T17:00:00+01:00'), day = '2026-11-01';
    await make(a.e, { kind: 'session', id: 'n', name: 'Push', state: 'finished', events: [], startedAt: at, endedAt: at + 1, pausedMs: 0, day }, { kind: 'slot', id: 'n1', sessionId: 'n', exerciseId: 'bench-press', order: 0, day }, mySet({ id: 'n2', sessionId: 'n', slotId: 'n1', day }));
    await restore(b.e, await asFile(a.e), 'merge');
    b.c.tick(60_000); await edit(b.e, 'n1', { exerciseId: 'incline-bench-press' });
    await make(a.e, mySet({ id: 'n3', sessionId: 'n', slotId: 'n1', day }));
    await restore(b.e, await asFile(a.e), 'merge');
    expect(b.e.get<'slot'>('n1')!.exerciseId).toBe('incline-bench-press'); expect(b.e.get('n3')).toBeUndefined();
    // the other way round the correction comes along, with the set
    a.c.tick(120_000); await restore(a.e, await asFile(b.e), 'merge');
    expect(a.e.get<'slot'>('n1')!.exerciseId).toBe('bench-press'); // his later set stands under it there
  });

  it('an Undo doesn\'t bring a set back under another exercise', async () => {
    const { b } = await pair();
    const { r } = await bring(b, old((d) => { d.sessions[0].exercises[0].sets = []; }), DAY2);
    expect(b.get('old:set:ses1:s2')!.deleted).toBeTruthy(); expect(b.get(BENCH)!.deleted).toBeUndefined();
    await edit(b, BENCH, { exerciseId: 'barbell-curl' });
    await undoBringIn(b, r.action!.id);
    expect(b.get('old:set:ses1:s2')!.deleted).toBeTruthy();
  });

  it('after an Undo of the first import, importing again brings those settings back', async () => {
    const { e } = await eng();
    await changeSetting(e, 'name', 'Jon');
    const { r } = await bring(e, old((d) => { delete d.settings.goals.protein; }));
    await bring(e, old(), DAY2);
    await undoBringIn(e, r.action!.id);
    expect(settings(e).targets.kcal).toBeUndefined();
    await bring(e, old(), DAY2);
    expect(settings(e)).toMatchObject({ name: 'Jon', dayStartHour: 4, targets: { kcal: 2600, protein: 170 } });
  });

  it('a workout past midnight stays in one piece when the new day start comes from the other phone', async () => {
    const now = Date.parse('2026-11-02T00:30:00+01:00');
    const a = await eng({ c: clock(now) }), b = await eng({ c: clock(now) });
    await changeSetting(a.e, 'name', 'Jon'); await changeSetting(b.e, 'name', 'Jon');
    await make(a.e, { kind: 'session', id: 'n', name: 'Push', state: 'finished', events: [], startedAt: a.c.now(), endedAt: a.c.now() + 1, pausedMs: 0, day: '2026-11-02' }, { kind: 'slot', id: 'n1', sessionId: 'n', exerciseId: 'bench-press', order: 0, day: '2026-11-02' });
    await restore(b.e, await asFile(a.e), 'merge');
    a.c.tick(600_000); await changeSetting(a.e, 'dayStartHour', 4);
    await make(a.e, mySet({ sessionId: 'n', slotId: 'n1', day: a.e.get('n')!.day }));
    b.c.tick(1_200_000); await edit(b.e, 'n', { name: 'Push hard' });
    expect(a.e.get('n')!.day).toBe('2026-11-01');
    await restore(b.e, await asFile(a.e), 'merge');
    expect(['n', 'n1', 'mine'].map((id) => b.e.get(id)!.day)).toEqual(['2026-11-01', '2026-11-01', '2026-11-01']);
  });

  it('a change taken back on one phone doesn\'t beat a change that stands on the other', async () => {
    const { a, b, tick } = await pair();
    await edit(a, 'old:food:e1', { grams: 250 }); tick();
    const r = await edit(b, 'old:food:e1', { note: 'oops' }); tick(); await b.undo(r.action!.id); tick();
    await restore(a, await asFile(b), 'merge');
    expect(a.get('old:food:e1')).toMatchObject({ grams: 250 });
  });

  it('a workout that came by a backup and only moved with the day start doesn\'t undo corrected reps', async () => {
    const late = old((d) => { const x = d.sessions[0]; x.date = '2026-11-02'; x.startedAt = Date.parse('2026-11-02T00:10:00+01:00'); x.endedAt = x.startedAt + 600_000; d.settings.dayStartHour = 0; });
    const now = Date.parse('2026-11-02T00:40:00+01:00'), a = await eng({ c: clock(now) }), b = await eng({ c: clock(now) });
    await bring(a.e, late, '2026-11-01T23:30:00.000Z'); await restore(b.e, await asFile(a.e), 'merge');
    a.c.tick(60_000); await edit(a.e, 'old:set:ses1:s2', { done: { kg: 80, reps: 10, at: 1 } });
    b.c.tick(120_000); await changeSetting(b.e, 'dayStartHour', 4);
    await restore(a.e, await asFile(b.e), 'merge');
    expect(a.e.get<'set'>('old:set:ses1:s2')).toMatchObject({ day: '2026-11-01', done: { reps: 10 } });
  });

  it('a run from before Health Connect ids learns its id, so correcting it here doesn\'t double it later', async () => {
    const run = (id: string, more: Any = {}) => old((d) => { d.activities.push({ id, date: '2026-10-31', kind: 'run', durationSec: 1200, at: Date.parse('2026-10-31T07:00:00+01:00'), source: 'watch', ...more }); });
    const runs = (e: Engine) => e.all('activity').filter((x) => x.type === 'run');
    const { e } = await eng();
    await bring(e, run('ra')); const n = runs(e).length;
    const { said } = await bring(e, run('rb', { hcId: 'hc-run' }), DAY2);
    expect(said).not.toMatch(/Changed:/);
    await edit(e, 'old:activity:ra', { durationSec: 1500 });
    await bring(e, run('rb', { hcId: 'hc-run' }), DAY3);
    expect(runs(e)).toHaveLength(n); expect(e.get('old:activity:ra')).toMatchObject({ durationSec: 1500 });
  });

  it('an Undo of a merge doesn\'t bring a set back under the exercise the merge put there', async () => {
    const { a, b, tick, merge } = await pair();
    await a.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: BENCH, set: { exerciseId: 'barbell-curl' } }, ...['s1', 's2', 's3'].map((x): Op => ({ op: 'delete', id: `old:set:ses1:${x}` }))] });
    const { r } = await merge(); tick();
    expect(b.get<'slot'>(BENCH)!.exerciseId).toBe('barbell-curl');
    await make(b, mySet());
    await undoBringIn(b, r.action!.id);
    expect(b.get<'slot'>(BENCH)!.exerciseId).toBe('barbell-curl');
    expect(b.get('old:set:ses1:s2')!.deleted).toBeTruthy();
  });

  it('at random: whatever both phones and old Aven did, nothing hangs loose, the preview is right, and twice is once', { timeout: 60_000 }, async () => {
    const X2 = 'old:slot:ses1:x2', SETS = ['old:set:ses1:s1', 'old:set:ses1:s2', 'old:set:ses1:s4'], R = 'old:routine:r1';
    const there: ((d: Any) => void)[] = [
      (d) => { if (d.sessions[0]) d.sessions[0].date = '2026-10-29'; }, (d) => { if (d.sessions[0]?.exercises[0]) d.sessions[0].exercises[0].exerciseId = 'dips'; }, (d) => { d.sessions[0]?.exercises.pop(); }, (d) => { d.sessions = []; },
      (d) => { const [x, y] = d.sessions[0]?.exercises ?? []; if (x?.sets[1] && y) y.sets.push(x.sets.splice(1, 1)[0]); }, (d) => { d.routines = []; d.schedule.weekly[1] = d.schedule.weekly[3] = null; },
      (d) => { d.settings.goals.kcal = 2000; }, (d) => { delete d.settings.goals.protein; }, (d) => { d.schedule.weekly[1] = null; }, (d) => { d.exercises = []; },
    ];
    let n = 0;
    const here: ((e: Engine) => Promise<unknown>)[] = [
      (e) => make(e, mySet({ id: `m${n++}` })), (e) => make(e, mySet({ id: `m${n++}`, slotId: X2 })), wipe, (e) => drop(e, R),
      ...SETS.map((id) => (e: Engine) => edit(e, id, { done: { kg: 91, reps: 3, at: 1 } })), (e) => edit(e, SES, { note: `n${n++}` }), (e) => e.commit({ type: 'x', label: 'x', ops: e.allRecords().filter((r) => !r.deleted && (r.id === X2 || (r.kind === 'set' && r.slotId === X2))).map((r) => ({ op: 'delete', id: r.id })) }),
      (e) => edit(e, 'plan', { weekly: { ...plan(e).weekly, 5: R } }), (e) => changeSetting(e, 'kcal', 2700 + n++), (e) => changeSetting(e, 'protein', null), (e) => edit(e, SES, { day: '2026-10-28' }),
    ];
    const step = fc.record({ on: fc.constantFrom('a' as const, 'b' as const), do: fc.constantFrom('here', 'here', 'there', 'import', 'merge', 'undo'), i: fc.nat(99) });
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 3, maxLength: 14 }), async (steps) => {
      n = 0;
      const a = await eng(), b = await eng(), at = { a, b }, d = old(), last: Record<string, string | undefined> = {};
      const stamp = () => new Date(a.c.now()).toISOString();
      await bring(a.e, d); await bring(b.e, d);
      const sound = (e: Engine) => {
        const rs = new Map(e.allRecords().filter((r) => !r.deleted).map((r) => [r.id, r]));
        for (const r of rs.values()) if (r.kind === 'set' || r.kind === 'slot') { expect(rs.has(r.sessionId), `${r.id} has its workout`).toBe(true); if (r.kind === 'set') { expect(rs.has(r.slotId), `${r.id} has its exercise`).toBe(true); if (/^m/.test(r.id)) expect((rs.get(r.slotId) as Any).exerciseId, `${r.id} is still the same exercise`).toBe((r as Any).slotId === X2 ? 'old:exercise:custom-1' : 'bench-press'); } }
      };
      for (const s of steps) {
        a.c.tick(60_000); b.c.tick(60_000);
        const me = at[s.on], other = at[s.on === 'a' ? 'b' : 'a'];
        if (s.do === 'there') there[s.i % there.length](d);
        // his own taps only happen on what is there, with its parents
        else if (s.do === 'here') {
          const act = here[s.i % here.length], slot = s.i % here.length === 1 ? X2 : BENCH, up = (id: string) => { const r = me.e.get(id); return !!r && !r.deleted; };
          if (s.i % here.length < 2 && (!up(SES) || !up(slot) || (me.e.get<'slot'>(slot) as Any).exerciseId === 'dips')) continue;
          await act(me.e);
        } else if (s.do === 'import') { const { plan: p, r } = await bring(me.e, structuredClone(d), stamp()); expect(p.ok && p.writes).toBe(r.action?.changes.length ?? 0); last[s.on] = r.action?.id ?? last[s.on]; }
        else if (s.do === 'merge') {
          const f = await asFile(other.e), p = previewRestore(me.e, f, await me.e.allActions()), r = await restore(me.e, f, 'merge');
          expect(p.writes).toBe(r.action?.changes.length ?? 0);
          expect((await restore(me.e, f, 'merge')).status).toBe('noop');
          last[s.on] = r.action?.id ?? last[s.on];
        } else if (last[s.on]) { await undoBringIn(me.e, last[s.on]!); last[s.on] = undefined; }
        sound(me.e);
      }
    }), { numRuns: 40 });
  });
});
