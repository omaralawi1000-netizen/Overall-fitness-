/**
 * Old Aven brought in again: he keeps using the old app while the new one is built, so every later file has to bring the
 * phone up to date without losing anything he made here (22 Dec). Made-up data only (Jonas).
 */
import fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';
import { exportBackup, parseBackup, previewRestore, restore } from '../../src/engine/backup';
import { askTakeBack, bringIn, readBackupFile, undoBringIn } from '../../src/engine/backupFile';
import { Engine } from '../../src/engine/engine';
import { dryRun, mapOld, mendWaterGoal, runImport } from '../../src/engine/importOld';
import type { AnyRecord } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { changeSetting } from '../../src/engine/settings';
import { clock, diskFull, fresh, TZ, water } from './helpers';
import { bring, contents, DAY1, DAY2, DAY3, edit, old, plan, push, settings, text, type Any } from './fixtures/bring';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng(o: Parameters<typeof fresh>[0] = {}) { const f = await fresh(o); open.push(f.e); return f; }

describe('a later file from old Aven brings the phone up to date', () => {
  it('changed targets, a new training day, a routine with more sets and a corrected food all come in', async () => {
    const { e, c } = await eng();
    await bring(e, old());
    c.tick(86_400_000);
    const { plan: p, r, said } = await bring(e, old((d) => {
      d.settings.goals.kcal = 2400; delete d.settings.goals.protein;
      d.routines.push({ id: 'r2', name: 'Pull', items: [{ id: 'i9', exerciseId: 'custom-1', warmupSets: 0, workingSets: 3, repMin: 8, repMax: 12, restSec: 90 }], createdAt: 1, updatedAt: 1 });
      d.schedule.weekly[5] = 'r2';
      d.routines[0].items[0].workingSets = 5;
      d.foods[0].per100.kcal = 66;
      d.entries[0].qty.amount = 300; d.entries[0].base = 300; d.entries[0].nutrients = { kcal: 189, protein: 33 };
      d.sessions[0].exercises[0].sets[1].reps = 7;
      d.weights[0].kg = 81.9;
    }), DAY2);
    expect(r.status).toBe('saved');
    expect(settings(e).targets).toEqual({ kcal: 2400, waterMl: 2500 });
    expect(plan(e).weekly).toMatchObject({ 1: 'old:routine:r1', 5: 'old:routine:r2' });
    expect(push(e).items[0].workingSets).toBe(5);
    expect(e.get<'foodItem'>('old:foodItem:my-skyr')!.per100!.kcal).toBe(66);
    expect(e.get('old:food:e1')).toMatchObject({ grams: 300, portion: { amount: 300 }, nutrients: { kcal: 189 } });
    expect(e.get<'set'>('old:set:ses1:s2')!.done).toMatchObject({ reps: 7, kg: 80 });
    expect(e.get('old:bodyweight:bw1')).toMatchObject({ kg: 81.9 });
    expect(p.writes).toBe(8); // 1 new routine, 7 changed
    expect(said).toMatch(/New: 1 routine/);
    expect(said).toMatch(/kcal target 2400 kcal \(was 2600\)/i);
    expect(said).toMatch(/protein target not set \(was 170 g\)/i);
    expect(said).toMatch(/Friday: free → Pull/);
    expect(said).toMatch(/Push: Barbell bench press|Push: Bench press/i);
    expect(said).toMatch(/3 → 5 sets/);
    expect(said).toMatch(/Proteinskyr/);
    expect(said).toMatch(/Skyr natural \(30 Oct\) now 300 g/);
    // and the same file once more has nothing left to say
    const again = await bring(e, old((d) => {
      d.settings.goals.kcal = 2400; delete d.settings.goals.protein;
      d.routines.push({ id: 'r2', name: 'Pull', items: [{ id: 'i9', exerciseId: 'custom-1', warmupSets: 0, workingSets: 3, repMin: 8, repMax: 12, restSec: 90 }], createdAt: 1, updatedAt: 1 });
      d.schedule.weekly[5] = 'r2';
      d.routines[0].items[0].workingSets = 5;
      d.foods[0].per100.kcal = 66;
      d.entries[0].qty.amount = 300; d.entries[0].base = 300; d.entries[0].nutrients = { kcal: 189, protein: 33 };
      d.sessions[0].exercises[0].sets[1].reps = 7;
      d.weights[0].kg = 81.9;
    }), DAY2);
    expect(again.plan.writes).toBe(0);
    expect(again.r.status).toBe('noop');
  });

  it('an import brought in by the app as it was on 3 and 13 December (no notes kept about it) is brought up to date too', async () => {
    const { e, c } = await eng();
    // what the earlier version wrote: the records as they were, one action, nothing about the file
    const m = mapOld(old(), { now: c.now(), tz: TZ });
    const early = m.records.map((x) => { const y = structuredClone(x) as Any; if (y.kind === 'settings') delete y.body; if (y.kind === 'activity') delete y.hcId; return y as AnyRecord; });
    await e.commit({ id: 'i00early0000001', type: 'import.oldAven', label: 'x', source: 'import', ops: early.map((record) => ({ op: 'put', record, when: 'absent' })) });
    expect(e.actions()[0]).not.toHaveProperty('saved');
    c.tick(86_400_000 * 3);
    await bring(e, old((d) => { d.settings.goals.kcal = 2400; d.schedule.weekly[5] = 'r1'; }), '2026-11-05T08:00:00.000Z');
    expect(settings(e)).toMatchObject({ targets: { kcal: 2400 }, body: { heightCm: 181 } });
    expect(plan(e).weekly[5]).toBe('old:routine:r1');
  });

  it('brought in again on another trip: another time zone changes nothing', async () => {
    const { e, c } = await eng();
    await bring(e, old());
    c.tick(1000);
    const m = mapOld(old(), { now: c.now(), tz: 'America/New_York', asOf: Date.parse(DAY2) });
    expect(await dryRun(e, m, { revive: true })).toMatchObject({ toAdd: 0, toUpdate: 0, toRemove: 0, already: m.records.length });
  });

  it('a workout that was running in old Aven comes in once it is finished, and one he reopened there is not taken for deleted', async () => {
    const { e } = await eng();
    await bring(e, old());
    const { r } = await bring(e, old((d) => { d.sessions.push({ ...d.active, status: 'done', endedAt: d.active.startedAt + 3_600_000 }); d.active = null; d.sessions[0].status = 'active'; }), DAY2);
    expect(r.status).toBe('saved');
    expect(e.all('session').map((s) => s.id).sort()).toEqual(['old:session:ses1', 'old:session:ses2']);
    expect(e.all('set')).toHaveLength(4);
  });
});

describe('what he made in the new app is never lost', () => {
  it('he changed the same thing in both apps: this phone\'s stays, the rest comes in, and it says so', async () => {
    const { e } = await eng();
    await bring(e, old());
    await changeSetting(e, 'kcal', 2900);
    await edit(e, 'plan', { weekly: { ...plan(e).weekly, 1: null, 6: 'old:routine:r1' } });
    await edit(e, 'old:routine:r1', { items: push(e).items.map((i, n) => (n ? i : { ...i, workingSets: 4 })) });
    const { said, r } = await bring(e, old((d) => {
      d.settings.goals.kcal = 2400; d.settings.goals.waterMl = 3000;
      d.schedule.weekly[1] = null; d.schedule.weekly[5] = 'r1';
      d.routines[0].items[0].workingSets = 5; d.routines[0].items[1].workingSets = 3; d.routines[0].name = 'Push A';
    }), DAY2);
    expect(settings(e).targets).toEqual({ kcal: 2900, protein: 170, waterMl: 3000 });
    expect(plan(e).weekly).toMatchObject({ 1: null, 3: 'old:routine:r1', 5: 'old:routine:r1', 6: 'old:routine:r1' });
    expect(push(e)).toMatchObject({ name: 'Push A', items: [{ workingSets: 4 }, { workingSets: 3 }] });
    expect(said).toMatch(/Kept yours.*kcal target.*2900.*2400/i);
    expect(said).toMatch(/Kept yours.*4 sets.*5 sets/i);
    // the choice is made once: the next file with nothing new in it leaves his alone and doesn't ask again
    const next = await bring(e, old((d) => {
      d.settings.goals.kcal = 2400; d.settings.goals.waterMl = 3000;
      d.schedule.weekly[1] = null; d.schedule.weekly[5] = 'r1';
      d.routines[0].items[0].workingSets = 5; d.routines[0].items[1].workingSets = 3; d.routines[0].name = 'Push A';
      d.water.push({ id: 'w2', date: '2026-11-02', ml: 300, at: Date.parse('2026-11-02T08:10:00Z') });
    }), DAY3);
    expect(next.r.action!.changes.map((x) => x.id)).toEqual(['old:water:w2']);
    expect(settings(e).targets.kcal).toBe(2900);
    expect(push(e).items[0].workingSets).toBe(4);
    expect(next.said).not.toMatch(/Kept yours/);
    expect(r.status).toBe('saved');
  });

  it('something he changed only here stays, silently', async () => {
    const { e } = await eng();
    await bring(e, old());
    await edit(e, 'old:food:e1', { grams: 250, portion: { amount: 250, unit: 'g' }, nutrients: { kcal: 158 } });
    await changeSetting(e, 'weightUnit', 'lb');
    const { plan: p, r, said } = await bring(e, old(), DAY2);
    expect(p.writes).toBe(0);
    expect(r.status).toBe('noop');
    expect(said).not.toMatch(/Kept yours/);
    expect(e.get('old:food:e1')).toMatchObject({ grams: 250 });
    expect(settings(e).units.weight).toBe('lb');
  });

  it('numbers that belong together never come from both apps', async () => {
    const { e } = await eng();
    await bring(e, old());
    await edit(e, 'old:food:e1', { grams: 250, portion: { amount: 250, unit: 'g' }, nutrients: { kcal: 158, protein: 27 } });
    const { said } = await bring(e, old((d) => { d.entries[0].qty.amount = 300; d.entries[0].base = 300; d.entries[0].nutrients = { kcal: 189, protein: 33 }; d.entries[0].mealId = 'lunch'; }), DAY2);
    expect(e.get('old:food:e1')).toMatchObject({ grams: 250, portion: { amount: 250 }, nutrients: { kcal: 158, protein: 27 }, meal: 'lunch' });
    expect(said).toMatch(/Kept yours.*Skyr natural/);
  });

  it('settings and plan he had already made here before the first import are kept, and what he never touched is filled in', async () => {
    const { e } = await eng();
    await changeSetting(e, 'kcal', 3000);
    await changeSetting(e, 'restSeconds', 200);
    await changeSetting(e, 'restSeconds', 120); // picked on purpose: the same number the app starts with
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'create', record: { id: 'mine', kind: 'routine', name: 'Mine', items: [] } as NewRecord },
      { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 0: null, 1: 'mine', 2: null, 3: null, 4: null, 5: null, 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: {} } as NewRecord }] });
    const { said } = await bring(e, old());
    expect(settings(e)).toMatchObject({ language: 'da', dayStartHour: 4, restDefaultSec: 120, name: 'Jonas', targets: { kcal: 3000, protein: 170, waterMl: 2500 }, body: { heightCm: 181 } });
    expect(plan(e)).toMatchObject({ weekly: { 1: 'mine', 3: 'old:routine:r1' }, activities: { 2: ['wrestling'] } });
    expect(said).toMatch(/Kept yours.*kcal target.*3000.*2600/i);
  });

  it('a field only the new app knows survives', async () => {
    const { e } = await eng();
    await bring(e, old());
    await edit(e, 'plan', { pauses: [{ id: 'p', from: '2026-11-02' }] });
    await edit(e, 'old:routine:r1', { items: push(e).items.map((i, n) => (n ? i : { ...i, tempo: '3-1-1' })) });
    await bring(e, old((d) => { d.schedule.weekly[5] = 'r1'; d.routines[0].items[0].workingSets = 5; }), DAY2);
    expect(plan(e)).toMatchObject({ pauses: [{ id: 'p' }], weekly: { 5: 'old:routine:r1' } });
    expect(push(e).items[0]).toMatchObject({ workingSets: 5, tempo: '3-1-1' });
  });

  it('exercises added to one routine in both apps are both there', async () => {
    const { e } = await eng();
    await bring(e, old());
    const item = { warmupSets: 0, workingSets: 3, repMin: 8, repMax: 12, restSec: 90 };
    await edit(e, 'old:routine:r1', { items: [...push(e).items, { id: 'here', exerciseId: 'lateral-raise', ...item }] });
    await bring(e, old((d) => { d.routines[0].items = [d.routines[0].items[0], { id: 'there', exerciseId: 'dips', ...item }]; }), DAY2);
    expect(push(e).items.map((i) => i.id)).toEqual(['i1', 'there', 'here']); // i2 was taken out in old Aven, untouched here
  });
});

describe('something deleted in one of the apps', () => {
  it('deleted here stays deleted, even when old Aven changed it since, and it says so', async () => {
    const { e } = await eng();
    await bring(e, old());
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: 'old:food:e2' }, { op: 'delete', id: 'old:session:ses1' }] });
    const { said, plan: p } = await bring(e, old((d) => {
      d.entries[1].nutrients.kcal = 90;
      d.sessions[0].exercises[0].sets.push({ id: 's9', type: 'working', weightKg: 80, reps: 5, done: true, completedAt: d.sessions[0].endedAt });
    }), DAY2);
    expect(p.writes).toBe(0); // no set comes in for a workout that isn't here
    expect(e.get('old:food:e2')!.deleted).toBeDefined();
    expect(e.get('old:set:ses1:s9')).toBeUndefined();
    expect(said).toMatch(/Banana/);
    expect(said).toMatch(/stays? deleted/i);
  });

  it('deleted in old Aven goes here too, as part of the same Undo; what still needs it stays', async () => {
    const { e } = await eng();
    await bring(e, old((d) => { d.routines.push({ id: 'r3', name: 'Old legs', items: [], createdAt: 1, updatedAt: 1 }); }));
    const { said, r } = await bring(e, old((d) => {
      d.entries = d.entries.filter((x: Any) => x.id !== 'e2'); // a banana logged twice
      d.sessions[0].exercises[0].sets = d.sessions[0].exercises[0].sets.filter((x: Any) => x.id !== 's3');
      d.memory = d.memory.slice(1);
    }), DAY2);
    expect(e.get('old:food:e2')!.deleted).toBeDefined();
    expect(e.get('old:set:ses1:s3')!.deleted).toBeDefined();
    expect(e.get('old:memory:mem1')!.deleted).toBeDefined();
    expect(e.get('old:routine:r3')!.deleted).toBeDefined();
    expect(e.all('session')).toHaveLength(1);
    expect(said).toMatch(/Deleted in old Aven.*Banana/);
    expect((await undoBringIn(e, r.action!.id)).r.status).toBe('saved');
    expect(e.get('old:food:e2')!.deleted).toBeUndefined();
    expect(e.all('set')).toHaveLength(4);
  });

  it('deleted in old Aven but changed or used here stays, and it says so', async () => {
    const { e } = await eng();
    await bring(e, old());
    await edit(e, 'old:set:ses1:s2', { done: { kg: 85, reps: 6, at: 1 } }); // he fixed a set of that workout here
    await edit(e, 'old:food:e3', { note: 'pizza' });
    await edit(e, 'plan', { weekly: { ...plan(e).weekly, 6: 'old:routine:r1' } }); // and planned Push on Saturdays
    const { said } = await bring(e, old((d) => {
      d.sessions = []; d.entries = d.entries.filter((x: Any) => x.id !== 'e3');
      d.routines = []; d.schedule.weekly = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
    }), DAY2);
    expect(e.all('session')).toHaveLength(1);
    expect(e.all('set')).toHaveLength(4);
    expect(e.all('slot')).toHaveLength(2);
    expect(e.get('old:food:e3')!.deleted).toBeUndefined();
    expect(push(e).deleted).toBeUndefined();
    expect(plan(e).weekly).toMatchObject({ 1: null, 3: null, 6: 'old:routine:r1' });
    expect(said).toMatch(/Kept yours.*Push/);
  });

  it('a day that points at a routine he deleted here is left as it is', async () => {
    const { e } = await eng();
    await bring(e, old((d) => { d.routines.push({ id: 'r2', name: 'Pull', items: [], createdAt: 1, updatedAt: 1 }); }));
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: 'old:routine:r2' }] });
    await bring(e, old((d) => { d.routines.push({ id: 'r2', name: 'Pull', items: [], createdAt: 1, updatedAt: 1 }); d.schedule.weekly[5] = 'r2'; d.schedule.weekly[6] = 'r1'; }), DAY2);
    expect(plan(e).weekly).toMatchObject({ 5: null, 6: 'old:routine:r1' });
  });

  it('brought back in old Aven comes back here', async () => {
    const { e } = await eng();
    await bring(e, old());
    await bring(e, old((d) => { d.water = []; }), DAY2);
    expect(e.all('water')).toHaveLength(0);
    await bring(e, old(), DAY3);
    expect(e.all('water').map((w) => w.id)).toEqual(['old:water:w1']);
  });

  it('a damaged part of the file is never read as deleted', async () => {
    const { e } = await eng();
    await bring(e, old());
    const { r } = await bring(e, old((d) => {
      d.water = 'broken'; delete d.memory; d.weights = [{ date: '2026-10-30', kg: 82 }];
      d.sessions[0].exercises[0].exerciseId = 7; d.entries[0].date = 'soon';
    }), DAY2);
    expect(r.status).toBe('noop');
    expect(e.all('water')).toHaveLength(1);
    expect(e.all('memory')).toHaveLength(2);
    expect(e.all('bodyweight')).toHaveLength(1);
    expect(e.all('slot')).toHaveLength(2);
    expect(e.all('set')).toHaveLength(4);
    expect(e.get('old:food:e1')!.deleted).toBeUndefined();
  });

  it('health days and a full memory list are never read as deleted (old Aven drops its oldest by itself)', async () => {
    const { e } = await eng();
    await bring(e, old());
    await bring(e, old((d) => { d.steps = []; d.health = []; d.memory = Array.from({ length: 60 }, (_, i) => ({ id: `n${i}`, text: `Note ${i}`, kind: 'other', at: 1_790_000_000_000 + i })); }), DAY2);
    expect(e.all('healthDay')).toHaveLength(2);
    expect(e.get('old:memory:mem1')!.deleted).toBeUndefined();
  });

  it('old Aven emptied or set up from new: nothing here is emptied, only new things come in', async () => {
    const { e } = await eng();
    await bring(e, old());
    const { said, plan: p } = await bring(e, old((d) => {
      Object.assign(d, { foods: [], savedMeals: [], recipes: [], entries: [], exercises: [], routines: [], sessions: [], active: null, weights: [], measurements: [], activities: [], steps: [], health: [], memory: [],
        water: [{ id: 'new', date: '2026-11-02', ml: 200, at: Date.parse('2026-11-02T08:00:00Z') }] });
      d.settings.goals = { waterMl: 2500 }; d.schedule.weekly = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
    }), DAY2);
    expect(p.writes).toBe(1);
    expect(settings(e).targets.kcal).toBe(2600);
    expect(plan(e).weekly[1]).toBe('old:routine:r1');
    expect(e.all('session')).toHaveLength(1);
    expect(e.all('water')).toHaveLength(2);
    expect(said).toMatch(/started over|set up again/i);
  });
});

describe('an older file after a newer one', () => {
  it('never rolls anything back; what is missing here comes in', async () => {
    for (const notes of [true, false]) {
      const { e, c } = await eng();
      const newer = old((d) => { d.settings.goals.kcal = 2400; d.routines[0].items[0].workingSets = 5; d.water.push({ id: 'w2', date: '2026-11-02', ml: 300, at: Date.parse(DAY2) - 1000 }); d.entries = d.entries.filter((x: Any) => x.id !== 'e2'); });
      if (notes) await bring(e, newer, DAY2);
      else {
        // brought in by the app as it was: when the file was made isn't known, only what is in it
        await e.commit({ type: 'import.oldAven', label: 'x', source: 'import', ops: mapOld(newer, { now: c.now(), tz: TZ }).records.map((record) => ({ op: 'put', record, when: 'absent' })) });
      }
      const { said, plan: p } = await bring(e, old(), DAY1);
      expect(p.writes).toBe(1); // the banana the newer file no longer had
      expect(settings(e).targets.kcal).toBe(2400);
      expect(push(e).items[0].workingSets).toBe(5);
      expect(e.all('water')).toHaveLength(2);
      expect(said).toMatch(/older/i);
      // and the newer file again afterwards is still the newest word
      await bring(e, newer, DAY2);
      expect(settings(e).targets.kcal).toBe(2400);
    }
  });

  it('a file from a phone whose clock ran ahead doesn\'t shut out every later one', async () => {
    const { e, c } = await eng();
    await bring(e, old(), '2031-01-01T00:00:00.000Z');
    c.tick(86_400_000);
    await bring(e, old((d) => { d.settings.goals.kcal = 2400; }), '2026-11-03T09:30:00.000Z');
    expect(settings(e).targets.kcal).toBe(2400);
  });

  it('a file without its date is dated by the newest thing in it', async () => {
    const { e } = await eng();
    await bring(e, old((d) => { d.settings.goals.kcal = 2400; }), null);
    await bring(e, old((d) => { d.settings.goals.kcal = 2000; }), '2026-10-01T00:00:00.000Z');
    expect(settings(e).targets.kcal).toBe(2400);
  });
});

describe('one Undo takes an import back', () => {
  it('a second import with changes, additions and deletes goes back to exactly what was here', async () => {
    const { e } = await eng();
    await bring(e, old());
    await changeSetting(e, 'kcal', 2900);
    const before = contents(e.allRecords());
    const { r } = await bring(e, old((d) => {
      d.settings.goals.protein = 190; d.settings.goals.kcal = 2400; d.settings.units.weight = 'lb'; d.schedule.weekly[5] = 'r1'; d.schedule.activities = { 4: ['run'] };
      d.routines[0].items[0].workingSets = 5; d.water = []; d.entries[0].nutrients.kcal = 130;
    }), DAY2);
    const u = await undoBringIn(e, r.action!.id);
    expect(u.r.status).toBe('saved');
    expect(contents(e.allRecords())).toEqual(before);
    // taken back by him: the import that runs by itself leaves it alone, one he starts brings it in again
    const m = () => mapOld(old((d) => { d.settings.goals.protein = 190; d.settings.goals.kcal = 2400; d.water = []; }), { now: e.moment().now, tz: TZ, asOf: Date.parse(DAY2) });
    const auto = await dryRun(e, m());
    expect(auto.writes).toBe(0);
    expect((await runImport(e, auto)).status).toBe('noop');
    await runImport(e, await dryRun(e, m(), { revive: true }));
    expect(settings(e).targets).toMatchObject({ protein: 190, kcal: 2900 });
    expect(e.all('water')).toHaveLength(0);
  });

  it('leaves what he did since, with everything it hangs on', async () => {
    const { e } = await eng();
    const { r } = await bring(e, old());
    // since then: a set added to an imported workout, a workout with his own exercise, a food corrected
    await e.commit({ type: 'x', label: 'x', ops: [
      { op: 'create', record: { id: 'set-new', kind: 'set', sessionId: 'old:session:ses1', slotId: 'old:slot:ses1:x1', order: 9, type: 'working', done: { kg: 80, reps: 5, at: 1 } } as NewRecord },
      { op: 'update', id: 'old:food:e1', set: { note: 'mine' } },
      { op: 'create', record: { id: 'r-new', kind: 'routine', name: 'Neck', items: [{ id: 'a', exerciseId: 'old:exercise:custom-1', warmupSets: 0, workingSets: 3, repMin: 8, repMax: 12, restSec: 60 }] } as NewRecord }] });
    expect((await e.undo(r.action!.id)).status).toBe('conflict'); // the plain Undo never takes the ground from under them
    const u = await undoBringIn(e, r.action!.id);
    expect(u.r.status).toBe('saved');
    const live = e.allRecords().filter((x) => !x.deleted).map((x) => x.id).sort();
    expect(live).toEqual(['old:exercise:custom-1', 'old:food:e1', 'old:session:ses1', 'old:set:ses1:s1', 'old:set:ses1:s2', 'old:set:ses1:s3', 'old:set:ses1:s4', 'old:slot:ses1:x1', 'old:slot:ses1:x2', 'r-new', 'set-new']);
    expect(u.lines.join('\n')).toMatch(/Skyr natural/);
    expect(u.lines.join('\n')).toMatch(/stayed/i);
  });

  it('power lost or a full phone halfway: nothing is written, and trying again brings all of it in', async () => {
    const { e, idb, name, c } = await eng();
    await bring(e, old());
    const before = contents(e.allRecords());
    const later = old((d) => { d.settings.goals.kcal = 2400; d.water = []; d.schedule.weekly[5] = 'r1'; });
    let n = 0;
    const undoFault = await diskFull((s) => s === 'records' && ++n > 1); // the second record of the import fails
    const { r } = await bring(e, later, DAY2);
    undoFault();
    expect(r.status).toBe('failed');
    const again = (await eng({ idb, name, c })).e; // the app opened again
    expect(contents(again.allRecords())).toEqual(before);
    expect((await bring(again, later, DAY2)).r.status).toBe('saved');
    expect(settings(again).targets.kcal).toBe(2400);
    expect(again.all('water')).toHaveLength(0);
  });

  it('something he changes between the preview and "Bring it in" is respected', async () => {
    const { e } = await eng();
    await bring(e, old());
    const p = await readBackupFile(e, text(old((d) => { d.settings.goals.kcal = 2400; d.water = []; }), DAY2), { now: e.moment().now, tz: TZ });
    if (!p.ok) throw new Error('no plan');
    await changeSetting(e, 'kcal', 3100);
    await edit(e, 'old:water:w1', { ml: 750 });
    const r = await bringIn(e, p);
    expect(settings(e).targets.kcal).toBe(3100);
    expect(e.get('old:water:w1')).toMatchObject({ ml: 750 });
    expect(e.get('old:water:w1')!.deleted).toBeUndefined();
    expect(r.said!.join('\n')).toMatch(/Kept yours.*3100/); // what it says afterwards is what it did
  });
});

describe('a backup restored onto a new phone', () => {
  const asFile = async (e: Engine) => { const p = await parseBackup(JSON.stringify(await exportBackup(e))); if (!p.ok) throw new Error(p.detail); return p.backup; };

  it('the file\'s settings win over the empty ones the new phone made, key by key', async () => {
    const a = await eng();
    await bring(a.e, old());
    const file = await asFile(a.e);
    const b = await eng({ c: clock(a.c.now() + 86_400_000) });
    await changeSetting(b.e, 'language', 'en'); await changeSetting(b.e, 'weightUnit', 'lb'); // touched while looking around
    await b.e.commit({ type: 'x', label: 'x', ops: [{ op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: {} } as NewRecord }] });
    const p = previewRestore(b.e, file, await b.e.allActions());
    expect(p.newerOnPhone).toBe(0);
    expect(p.newerInFile).toBe(2);
    const r = await restore(b.e, file, 'merge');
    expect(r.status).toBe('saved');
    expect(settings(b.e)).toMatchObject({ dayStartHour: 4, restDefaultSec: 150, name: 'Jonas', targets: { kcal: 2600, protein: 170 }, body: { heightCm: 181 }, units: { weight: 'lb' } });
    expect(plan(b.e).weekly[1]).toBe('old:routine:r1');
    expect((await restore(b.e, file, 'merge')).status).toBe('noop');
    await b.e.undo(r.action!.id);
    expect(settings(b.e)).toMatchObject({ dayStartHour: 0, units: { weight: 'lb' }, targets: {} });
  });

  it('what he really set on both phones: the newer one wins, and nothing he set is dropped', async () => {
    const a = await eng(), b = await eng({ c: clock(a.c.now() + 5000) });
    await changeSetting(a.e, 'kcal', 2500); await changeSetting(a.e, 'protein', 180);
    await changeSetting(b.e, 'kcal', 2800); await changeSetting(b.e, 'name', 'Jonas');
    await restore(b.e, await asFile(a.e), 'merge');
    expect(settings(b.e)).toMatchObject({ name: 'Jonas', targets: { kcal: 2800, protein: 180 } });
    const c2 = await eng();
    await changeSetting(c2.e, 'kcal', 2100); await changeSetting(c2.e, 'fibre', 30);
    c2.c.tick(-10_000);
    await restore(c2.e, await asFile(b.e), 'merge');
    expect(settings(c2.e)).toMatchObject({ name: 'Jonas', targets: { kcal: 2800, protein: 180, fibre: 30 } });
  });

  it('a week he already set up on the new phone is kept, and the file says so instead of dropping its own silently', async () => {
    const a = await eng();
    await bring(a.e, old());
    const file = await exportBackup(a.e), b = await eng({ c: clock(a.c.now() + 5000) });
    await changeSetting(b.e, 'name', 'Jonas');
    await b.e.commit({ type: 'x', label: 'x', ops: [{ op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 0: null, 1: 'mine', 2: null, 3: null, 4: null, 5: null, 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: {} } as NewRecord }] });
    const p = await readBackupFile(b.e, JSON.stringify(file), { now: b.e.moment().now, tz: TZ });
    if (!p.ok) throw new Error('no plan');
    expect(p.lines.join('\n')).toMatch(/Your settings: .*kcal target 2600 kcal[,.]/);
    expect(p.lines.join('\n')).toMatch(/Kept yours: your week/);
    await bringIn(b.e, p);
    expect(plan(b.e).weekly[1]).toBe('mine');
  });

  it('old Aven brought in on the new phone afterwards still knows what he had changed himself', async () => {
    const a = await eng();
    await bring(a.e, old());
    await changeSetting(a.e, 'kcal', 2900);
    await bring(a.e, old((d) => { d.settings.goals.kcal = 2500; d.settings.goals.protein = 180; }), DAY2); // his 2900 stays
    await edit(a.e, 'old:food:e1', { note: 'mine' });
    for (const mode of ['merge', 'replace'] as const) {
      const b = await eng({ c: clock(a.c.now() + 5000) });
      await restore(b.e, await asFile(a.e), mode);
      const { said } = await bring(b.e, old((d) => {
        d.settings.goals.kcal = 2500; d.settings.goals.protein = 180; d.settings.goals.waterMl = 3000;
        d.schedule.weekly[5] = 'r1'; d.entries[0].mealId = 'lunch'; d.water = [];
      }), DAY3);
      expect(settings(b.e).targets).toEqual({ kcal: 2900, protein: 180, waterMl: 3000 });
      expect(plan(b.e).weekly[5]).toBe('old:routine:r1');
      expect(b.e.get('old:food:e1')).toMatchObject({ meal: 'lunch', note: 'mine' });
      expect(b.e.all('water')).toHaveLength(0);
      expect(said).not.toMatch(/Kept yours/);
      // and an older old-Aven file is still seen as older
      await bring(b.e, old(), DAY1);
      expect(settings(b.e).targets.protein).toBe(180);
    }
  });

  it('a phone set back to an older copy is brought up to date by the next file', async () => {
    const { e, c } = await eng();
    await bring(e, old());
    const early = await asFile(e);
    c.tick(1000);
    const newer = old((d) => { d.settings.goals.kcal = 2400; d.water.push({ id: 'w2', date: '2026-11-02', ml: 300, at: Date.parse(DAY2) - 1000 }); });
    await bring(e, newer, DAY2);
    c.tick(1000);
    await restore(e, early, 'replace');
    expect(e.all('water')).toHaveLength(1);
    await bring(e, newer, DAY2);
    expect(settings(e).targets.kcal).toBe(2400);
    expect(e.all('water')).toHaveLength(2);
  });

  it('Undo of a restore leaves a workout he has added to since', async () => {
    const a = await eng();
    await bring(a.e, old());
    const b = await eng();
    const r = await restore(b.e, await asFile(a.e), 'merge');
    await b.e.commit({ type: 'x', label: 'x', ops: [{ op: 'create', record: { id: 'set-new', kind: 'set', sessionId: 'old:session:ses1', slotId: 'old:slot:ses1:x1', order: 9, type: 'working' } as NewRecord }, water('w', 1)] });
    const u = await undoBringIn(b.e, r.action!.id);
    expect(u.r.status).toBe('saved');
    expect(b.e.all('session')).toHaveLength(1);
    expect(b.e.all('set')).toHaveLength(5);
    expect(b.e.all('food')).toHaveLength(0);
  });
});

describe('random histories in both apps', () => {
  // one value each, so what should be there is easy to say independently of the code
  const FOODS = Array.from({ length: 12 }, (_, i) => `f${i}`);
  type World = Record<string, number | null>; // null: deleted, free or not set
  const start = (): World => ({ ...Object.fromEntries(FOODS.map((f, i) => [f, 100 + i])), kcal: 2600, protein: 170, fibre: null, d1: 1, d3: 1, d5: null, sets1: 3, sets2: 2, turn: 0 });
  const file = (w: World) => old((d) => {
    const e = d.entries[0];
    d.entries = FOODS.filter((f) => w[f] !== null).map((f) => ({ ...e, id: f, qty: { amount: w[f], unit: 'g' }, base: w[f], nutrients: { kcal: w[f] } }));
    d.settings.goals = Object.fromEntries((['kcal', 'protein', 'fibre'] as const).filter((k) => w[k] !== null).map((k) => [k, w[k]]));
    d.routines.push({ ...d.routines[0], id: 'r2', name: 'Pull' });
    for (const k of [1, 3, 5]) d.schedule.weekly[k] = w[`d${k}`] === null ? null : `r${w[`d${k}`]}`;
    d.schedule.rotation = { order: ['r1', 'r2'], pointer: w.turn, perWeek: 3 };
    d.routines[0].items.forEach((i: Any, n: number) => { i.workingSets = w[`sets${n + 1}`]; });
  });
  const read = (e: Engine): World => ({
    ...Object.fromEntries(FOODS.map((f) => { const r = e.get<'food'>(`old:food:${f}`); return [f, r && !r.deleted ? r.grams! : null]; })),
    ...Object.fromEntries((['kcal', 'protein', 'fibre'] as const).map((k) => [k, settings(e).targets[k] ?? null])),
    ...Object.fromEntries([1, 3, 5].map((k) => [`d${k}`, plan(e).weekly[k] ? Number(plan(e).weekly[k]!.at(-1)) : null])),
    sets1: push(e).items[0].workingSets, sets2: push(e).items[1].workingSets, turn: plan(e).rotation.pointer,
  });
  const change = async (e: Engine, key: string, v: number | null) => {
    const id = `old:food:${key}`;
    if (FOODS.includes(key)) { const r = e.get(id); if (!r || r.deleted) return; await (v === null ? e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id }] }) : edit(e, id, { grams: v, portion: { amount: v, unit: 'g' }, nutrients: { kcal: v } })); }
    else if (key.startsWith('d')) await edit(e, 'plan', { weekly: { ...plan(e).weekly, [key[1]]: v === null ? null : `old:routine:r${1 + (v % 2)}` } });
    else if (key.startsWith('sets')) await edit(e, 'old:routine:r1', { items: push(e).items.map((i, n) => (`sets${n + 1}` === key ? { ...i, workingSets: 1 + ((v ?? 0) % 6) } : i)) });
    else if (key === 'turn') await edit(e, 'plan', { rotation: { ...plan(e).rotation, pointer: (v ?? 0) % 2 } });
    else await changeSetting(e, key as 'kcal', key === 'kcal' ? 1500 + (v ?? 0) : v === null ? null : 20 + (v % 60));
  };
  const there = (w: World, key: string, v: number | null) => {
    if (FOODS.includes(key)) { if (w[key] !== null) w[key] = v; } // old Aven never gives a deleted food its id back
    else if (key.startsWith('d')) w[key] = v === null ? null : 1 + (v % 2);
    else if (key.startsWith('sets')) w[key] = 1 + ((v ?? 0) % 6);
    else if (key === 'turn') w[key] = (v ?? 0) % 2;
    else w[key] = key === 'kcal' ? 1500 + (v ?? 0) : v === null ? null : 20 + (v % 60);
  };
  const KEYS = Object.keys(start());
  const step = fc.oneof(
    { weight: 5, arbitrary: fc.record({ do: fc.constantFrom('here' as const, 'there' as const), key: fc.constantFrom(...KEYS), v: fc.option(fc.integer({ min: 1, max: 400 }), { freq: 4 }) }) },
    { weight: 3, arbitrary: fc.record({ do: fc.constantFrom('import' as const, 'importAndUndo' as const, 'olderFile' as const, 'merged' as const, 'replaced' as const) }) });

  it('every value ends up as the person or old Aven last had it, whatever the order of changes, imports, Undos and new phones', { timeout: 60_000 }, async () => {
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 3, maxLength: 14 }), async (steps) => {
      let { e, c } = await eng();
      const w = start();
      let t = Date.parse(DAY1), base: World = { ...w };
      const at = () => new Date(t).toISOString();
      const first = { d: file(w), at: at() };
      await bring(e, first.d, first.at);
      expect(read(e)).toEqual(w);
      for (const s of steps) {
        c.tick(60_000); t += 60_000;
        if (s.do === 'here') await change(e, s.key, s.v);
        else if (s.do === 'there') there(w, s.key, s.v);
        else if (s.do === 'import' || s.do === 'importAndUndo') {
          const mine = read(e), all = contents(e.allRecords());
          const { plan: p, r } = await bring(e, file(w), at());
          const want: World = {};
          for (const k of KEYS) want[k] = mine[k] === w[k] || base[k] === w[k] ? mine[k] : base[k] === mine[k] ? w[k] : mine[k];
          // deleted here stays deleted
          for (const f of FOODS) if (mine[f] === null) want[f] = null;
          expect(read(e)).toEqual(want);
          expect(r.status).toBe(p.writes ? 'saved' : 'noop');
          expect((await bring(e, file(w), at())).r.status).toBe('noop');
          if (s.do === 'importAndUndo' && r.action) {
            // the answer counts what the question counted
            const asked = await askTakeBack(e, r.action.id), back = await undoBringIn(e, r.action.id);
            expect(back.lines).toEqual([`${asked!.title.replace('Take back', 'Taken back:').replace('?', '.')}`]);
            expect(contents(e.allRecords())).toEqual(all);
          } else base = { ...w };
        } else if (s.do === 'olderFile') {
          if (!e.actions().some((a) => a.type === 'import.oldAven' && !a.undoneBy && !a.addsOnly && a.saved!.from > Date.parse(first.at))) continue;
          const mine = read(e);
          await bring(e, first.d, first.at);
          expect(read(e)).toEqual(mine); // everything in the first file has been here, so there is nothing it can add
        } else {
          const mine = read(e), text = JSON.stringify(await exportBackup(e)), p = await parseBackup(text);
          if (!p.ok) throw new Error(p.detail);
          ({ e, c } = await eng({ c: clock(c.now() + 1000) }));
          if (s.do === 'merged') await changeSetting(e, 'name', 'Jonas'); // a new phone makes its own settings first
          expect((await restore(e, p.backup, s.do === 'merged' ? 'merge' : 'replace')).status).toBe('saved');
          expect(read(e)).toEqual(mine);
        }
      }
    }), { numRuns: 60 });
  });

  it('with Undos long after, files out of order or without a date, and phones in between: his own changes stay, everything else follows old Aven', { timeout: 60_000 }, async () => {
    const FOODS = Array.from({ length: 10 }, (_, i) => `f${i}`), KEYS = [...FOODS, 'kcal', 'protein', 'bench-press', 'dips'];
    const GONE = FOODS.slice(0, 4); // few enough to be believed when they are gone there
    const file = (w: World) => old((d) => {
      const x = d.entries[0];
      d.entries = FOODS.filter((f) => w[f] !== null).map((f) => ({ ...x, id: f, qty: { amount: w[f], unit: 'g' }, base: w[f], nutrients: { kcal: w[f] } }));
      d.settings.goals = { kcal: w.kcal, protein: w.protein }; d.increments = { 'bench-press': w['bench-press'], dips: w.dips };
    });
    const read = (e: Engine): World => ({
      ...Object.fromEntries(FOODS.map((f) => { const r = e.get<'food'>(`old:food:${f}`); return [f, r && !r.deleted ? r.grams! : null]; })),
      kcal: settings(e)?.targets.kcal ?? null, protein: settings(e)?.targets.protein ?? null, 'bench-press': settings(e)?.weightSteps?.['bench-press'] ?? null, dips: settings(e)?.weightSteps?.dips ?? null,
    });
    const step = fc.oneof(
      { weight: 5, arbitrary: fc.record({ do: fc.constantFrom('here' as const, 'there' as const), key: fc.constantFrom(...KEYS), v: fc.option(fc.integer({ min: 1, max: 90 }), { freq: 5 }), n: fc.constant(0) }) },
      { weight: 4, arbitrary: fc.record({ do: fc.constantFrom('import' as const, 'import' as const, 'older' as const, 'undated' as const, 'undo' as const, 'auto' as const, 'merged' as const, 'replaced' as const), key: fc.constant(''), v: fc.constant(null), n: fc.nat(5) }) });
    await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 4, maxLength: 18 }), async (steps) => {
      let { e, c } = await eng();
      const w: World = Object.fromEntries(KEYS.map((k, i) => [k, 200 + 2 * i])), his: World = {}, files: { d: Any; at: string }[] = [];
      let imports: string[] = [];
      const bringNow = async () => { const f = { d: file(w), at: new Date(c.now()).toISOString() }; files.push(f); const { r } = await bring(e, f.d, f.at); if (r.action) imports.push(r.action.id); };
      await bringNow();
      for (const s of steps) {
        c.tick(60_000);
        // even numbers are old Aven's, odd ones his here
        if (s.do === 'there') { if (s.v === null ? GONE.includes(s.key) : w[s.key] !== null) w[s.key] = s.v === null ? null : 200 + 2 * s.v; }
        else if (s.do === 'here') {
          const id = `old:food:${s.key}`, v = s.v === null ? null : 201 + 2 * s.v, now = settings(e);
          if (FOODS.includes(s.key)) { const r = e.get(id); if (!r || r.deleted) continue; await (v === null ? e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id }] }) : edit(e, id, { grams: v, portion: { amount: v, unit: 'g' }, nutrients: { kcal: v } })); }
          else if (v === null) continue;
          else await edit(e, 'settings', s.key === 'kcal' || s.key === 'protein' ? { targets: { ...now.targets, [s.key]: v } } : { weightSteps: { ...now.weightSteps, [s.key]: v } });
          his[s.key] = v;
        } else if (s.do === 'import') await bringNow();
        else if (s.do === 'older') { const f = files[s.n % files.length]; await bring(e, f.d, f.at); }
        else if (s.do === 'undated') { const { r } = await bring(e, file(w), null); if (r.action) imports.push(r.action.id); }
        else if (s.do === 'auto') await runImport(e, await dryRun(e, mapOld(file(w), { now: c.now(), tz: TZ, asOf: c.now() })));
        else if (s.do === 'undo') { if (imports.length > 1) await undoBringIn(e, imports.splice(1 + (s.n % (imports.length - 1)), 1)[0]); } // the first one stays: what he changed hangs on it
        else {
          const p = await parseBackup(JSON.stringify(await exportBackup(e)));
          if (!p.ok) throw new Error(p.detail);
          const mine = read(e);
          ({ e, c } = await eng({ c: clock(c.now() + 1000) })); imports = [''];
          if (s.do === 'merged') await changeSetting(e, 'name', 'Jonas');
          await restore(e, p.backup, s.do === 'merged' ? 'merge' : 'replace');
          expect(read(e)).toEqual(mine);
        }
        expect(read(e)).toMatchObject(his);
      }
      c.tick(60_000);
      await bringNow();
      expect(read(e)).toEqual({ ...w, ...his });
    }), { numRuns: 60 });
  });
});

describe('a water goal the old file wrote in litres', () => {
  const litres = (n: number) => old((d) => { d.settings.goals.waterMl = n; });
  /** What the build of 30 Dec left on Omar's phone: the 2 as it stood in the file. */
  const asBefore = async (type = 'import.oldAven') => {
    const { e } = await eng();
    await changeSetting(e, 'protein', 170);
    const r = await e.commit({ type, label: 'Imported', source: 'import', ops: [{ op: 'update', id: 'settings', set: { targets: { ...settings(e).targets, kcal: 2500, waterMl: 2 } } }] });
    return { e, id: r.action!.id };
  };

  it.each([[2, 2000], [2.5, 2500], [3, 3000], [2500, 2500], [500, 500]])('%s in the file is %s ml', async (n, ml) => {
    const { e } = await eng();
    await bring(e, litres(n));
    expect(settings(e).targets!.waterMl).toBe(ml);
    const before = settings(e).rev;
    await mendWaterGoal(e); // nothing to mend
    expect(settings(e).rev).toBe(before);
  });

  it('is put right where it already came in, once, and nothing else is touched', async () => {
    const { e } = await asBefore(), rest = contents(e.allRecords()).filter((r) => r.id !== 'settings');
    await changeSetting(e, 'kcal', 2900); // another goal changed since is no change of this one
    await mendWaterGoal(e);
    expect(settings(e).targets).toMatchObject({ kcal: 2900, waterMl: 2000 });
    const rev = settings(e).rev;
    await mendWaterGoal(e);
    expect(settings(e).rev).toBe(rev);
    expect(contents(e.allRecords()).filter((r) => r.id !== 'settings')).toEqual(rest);
  });

  it('but never when he changed it himself since', async () => {
    const { e } = await asBefore();
    await edit(e, 'settings', { targets: { ...settings(e).targets, waterMl: 3 } });
    await mendWaterGoal(e);
    expect(settings(e).targets!.waterMl).toBe(3);
    await changeSetting(e, 'waterMl', 2700);
    await mendWaterGoal(e);
    expect(settings(e).targets!.waterMl).toBe(2700);
  });

  it('and the file can still be taken back whole after it, or not when he set a goal of his own', async () => {
    const { e, id } = await asBefore();
    await mendWaterGoal(e);
    expect((await e.undo(id)).status).toBe('saved');
    expect(settings(e).targets?.waterMl).toBeUndefined();
    const b = await asBefore('restore.merge');
    await mendWaterGoal(b.e);
    expect(settings(b.e).targets!.waterMl).toBe(2000);
    await changeSetting(b.e, 'waterMl', 2700);
    expect((await b.e.undo(b.id)).status).toBe('conflict');
    expect(settings(b.e).targets!.waterMl).toBe(2700);
  });

  it('the same old file brought in once more leaves it alone', async () => {
    const { e } = await eng();
    await bring(e, litres(2));
    const { said } = await bring(e, litres(2), DAY2);
    expect(settings(e).targets!.waterMl).toBe(2000);
    expect(said).not.toMatch(/water (goal|target)|2 ml/i);
  });
});
