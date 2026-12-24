/** Goals by date: a new calorie goal starts today and leaves the days before it as they looked. Made-up data only. */
import { describe, expect, it } from 'vitest';
import { exportBackup, parseBackup, restore } from '../../src/engine/backup';
import type { Engine } from '../../src/engine/engine';
import type { FoodLog, Settings } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { changeSetting, undoSetting } from '../../src/engine/settings';
import { joinTargets, targetsOn } from '../../src/engine/target-days';
import { apply, check, savedReceipt } from '../../src/coach/actions';
import { buildFacts } from '../../src/coach/facts';
import { dayView } from '../../src/food/day';
import { foodWeek } from '../../src/progress/review';
import { bring, old } from './fixtures/bring';
import { clock, fresh, TZ } from './helpers';
import { Log } from '../progress/log';

const noon = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+01:00`);
const settings = (e: Engine) => e.all('settings')[0] as Settings;
const goal = (e: Engine, day: string) => targetsOn(settings(e), day).kcal ?? null;
const set = async (e: Engine, key: 'kcal' | 'protein', v: number | null) => { const r = await changeSetting(e, key, v); if (!r.ok) throw new Error(r.reason); return r.actionId; };
const eat = (day: string, kcal: number, protein = 100): NewRecord => ({ id: `f${day}`, kind: 'food', at: noon(day), day, name: 'food', meal: 'lunch', dataSource: 'quick', estimated: false,
  portion: { amount: 1, unit: 'portion' }, nutrients: { kcal, protein } } as unknown as NewRecord & FoodLog);
async function monday() {
  const c = clock(noon('2026-11-02'));
  const { e } = await fresh({ c });
  await set(e, 'kcal', 2600);
  return { e, c, to: (day: string, time?: string) => c.set(noon(day, time)) };
}

describe('a goal and the days before it', () => {
  it('starts on the day it is set; the days before keep the one they had', async () => {
    const { e, to } = await monday();
    to('2026-11-10');
    await set(e, 'kcal', 2200);
    to('2026-11-20');
    await set(e, 'kcal', 2400);
    expect(['2026-11-02', '2026-11-09', '2026-11-10', '2026-11-19', '2026-11-20', '2026-12-24'].map((d) => goal(e, d))).toEqual([2600, 2600, 2200, 2200, 2400, 2400]);
  });
  it('before the first goal there was none, so no day then was missed', async () => {
    const { e } = await monday();
    expect([goal(e, '2026-11-01'), goal(e, '2026-11-02')]).toEqual([null, 2600]);
  });
  it('several tries on one day leave one goal for that day', async () => {
    const { e, to } = await monday();
    to('2026-11-10');
    for (const v of [2500, 2300, 2100]) await set(e, 'kcal', v);
    expect([goal(e, '2026-11-09'), goal(e, '2026-11-10')]).toEqual([2600, 2100]);
    expect(settings(e).targetsWas!.kcal).toHaveLength(2);
  });
  it('a goal taken away stays on the days that had it', async () => {
    const { e, to } = await monday();
    to('2026-11-10');
    await set(e, 'kcal', null);
    expect([goal(e, '2026-11-09'), goal(e, '2026-11-10')]).toEqual([2600, null]);
  });
  it('one goal has nothing to do with another', async () => {
    const { e, to } = await monday();
    to('2026-11-10');
    await set(e, 'protein', 170);
    expect(targetsOn(settings(e), '2026-11-09')).toEqual({ kcal: 2600 });
    expect(targetsOn(settings(e), '2026-11-10')).toEqual({ kcal: 2600, protein: 170 });
  });
  it('a change at 01:30 belongs to the evening before when the day starts at 04:00', async () => {
    const { e, to } = await monday();
    await changeSetting(e, 'dayStartHour', 4);
    to('2026-11-10', '01:30');
    await set(e, 'kcal', 2200);
    expect([goal(e, '2026-11-08'), goal(e, '2026-11-09')]).toEqual([2600, 2200]);
  });
  it('settings from before this was kept: their one goal counts for every day', () => {
    expect(targetsOn({ targets: { kcal: 2600 } }, '2025-01-01')).toEqual({ kcal: 2600 });
    expect(targetsOn(undefined, '2025-01-01')).toEqual({});
  });
});

describe('Undo', () => {
  it('takes the change away as if it never was, days later too', async () => {
    const { e, to } = await monday();
    const was = settings(e);
    to('2026-11-10');
    const id = await set(e, 'kcal', 2200);
    to('2026-11-12');
    expect((await undoSetting(e, id)).status).toBe('saved');
    expect(settings(e)).toMatchObject({ targets: was.targets, targetsWas: was.targetsWas });
  });
  it('of one goal leaves another one, changed the same day, alone', async () => {
    const { e, to } = await monday();
    await set(e, 'protein', 170);
    to('2026-11-10');
    const id = await set(e, 'kcal', 2200);
    await set(e, 'protein', 150);
    expect((await undoSetting(e, id)).status).toBe('saved');
    expect(targetsOn(settings(e), '2026-11-09')).toEqual({ kcal: 2600, protein: 170 });
    expect(targetsOn(settings(e), '2026-11-10')).toEqual({ kcal: 2600, protein: 150 });
  });
});

describe('the Coach', () => {
  const ask = async (e: Engine, c: { now: () => number }, key: 'kcal' | 'protein', value: number, id: string) => {
    const x = check({ name: 'set_target', key, value }, 'command', { records: e.allRecords(), now: c.now(), tz: TZ, lang: 'en' } as Parameters<typeof check>[2]);
    if (!x.ok) throw new Error(x.reason);
    return apply(e, x, id, { now: c.now(), tz: TZ, lang: 'en' });
  };
  it('keeps the days before too, on a new phone and on one with goals', async () => {
    const c = clock(noon('2026-11-02')), { e } = await fresh({ c });
    expect(await ask(e, c, 'kcal', 2600, 'a1')).toHaveProperty('did');
    expect([goal(e, '2026-11-01'), goal(e, '2026-11-02')]).toEqual([null, 2600]);
    c.set(noon('2026-11-10'));
    expect(await ask(e, c, 'kcal', 2200, 'a2')).toHaveProperty('did');
    expect([goal(e, '2026-11-09'), goal(e, '2026-11-10')]).toEqual([2600, 2200]);
  });
  it('still says a goal was set after another one was set the same day', async () => {
    const { e, c, to } = await monday();
    to('2026-11-10');
    await ask(e, c, 'kcal', 2200, 'a1');
    await ask(e, c, 'protein', 160, 'a2');
    expect(await ask(e, c, 'kcal', 2200, 'a1').catch((x: Error) => x.message)).toMatch(/already 2200/);
    expect(await savedReceipt(e, 'a1')).toHaveProperty('did');
  });
  it('counts the days that reached the goal they had', async () => {
    const { e, to } = await monday();
    await set(e, 'protein', 100);
    await e.commit({ type: 't', label: 't', ops: ['2026-11-03', '2026-11-04', '2026-11-05'].map((d) => ({ op: 'create', record: eat(d, 2500, 120) })) });
    to('2026-11-10');
    await set(e, 'protein', 150);
    const f = buildFacts(e.allRecords(), { now: noon('2026-11-10'), tz: TZ }).food28.facts.find((x) => x.id === 'food28.proteinTargetDays');
    expect(f).toMatchObject({ value: 3, unit: 'of 3 logged days' });
  });
});

describe('what the screens show', () => {
  it('Food on last week’s day is held against last week’s goal', async () => {
    const { e, to } = await monday();
    await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: eat('2026-11-05', 2500) }, { op: 'create', record: eat('2026-11-10', 2500) }] });
    to('2026-11-10');
    await set(e, 'kcal', 2200);
    expect(dayView(e.allRecords(), '2026-11-05').kcal).toMatchObject({ goal: 2600 });
    expect(dayView(e.allRecords(), '2026-11-10').kcal).toMatchObject({ goal: 2200 });
  });
  it('the weekly review holds each day against its own goal', () => {
    const l = new Log('2026-11-08'); // the goal went from 100 to 150 g on Thursday
    l.settings({ targets: { protein: 150 }, targetsWas: { protein: [{ to: '2026-11-04', value: 100 }] } });
    for (const d of ['02', '03', '04', '05', '06']) {
      l.put(eat(`2026-11-${d}`, 2500, 120) as unknown as FoodLog);
      l.put({ id: `day:2026-11-${d}`, kind: 'dayNote', day: `2026-11-${d}`, foodComplete: true } as never);
    }
    expect(foodWeek(l.read(), '2026-11-02')).toMatchObject({ proteinGoal: 150, proteinDays: { hit: 3, missed: 2, unknown: 2 } });
  });
  it('a week from before there was a goal has none missed', () => {
    const l = new Log('2026-11-15');
    l.settings({ targets: { protein: 150 }, targetsWas: { protein: [{ to: '2026-11-10', value: null }] } });
    l.put(eat('2026-11-03', 2500, 50) as unknown as FoodLog);
    l.put({ id: 'day:2026-11-03', kind: 'dayNote', day: '2026-11-03', foodComplete: true } as never);
    expect(foodWeek(l.read(), '2026-11-02').proteinGoal).toBeUndefined();
  });
});

describe('from old Aven and from a backup', () => {
  // old Aven notes a change on the day it starts: { from, kcal: the new one, prev: the one before }
  const hist = (targets: unknown[]) => old((d) => { d.targets = targets; d.settings.goals.kcal = 2600; });
  it('his old calorie goals come over with their days', async () => {
    const { e } = await fresh({ c: clock(noon('2026-11-02')) });
    await bring(e, hist([{ from: '2026-08-01', kcal: 3000 }, { from: '2026-10-01', kcal: 2600, prev: 3000 }]));
    expect(['2026-07-31', '2026-08-01', '2026-09-30', '2026-10-01', '2026-11-02'].map((d) => goal(e, d))).toEqual([null, 3000, 3000, 2600, 2600]);
  });
  it('reading old Aven again fills in the days a phone knew nothing about, and says nothing about it', async () => {
    const c = clock(noon('2026-11-02')), { e } = await fresh({ c });
    await bring(e, hist([]));
    c.set(noon('2026-11-05'));
    await set(e, 'kcal', 2300);
    const { said } = await bring(e, hist([{ from: '2026-10-01', kcal: 2600, prev: 3000 }]), '2026-11-05T09:00:00.000Z');
    expect(said).not.toMatch(/targetsWas|undefined|\[object/);
    expect(['2026-09-30', '2026-10-01', '2026-11-04', '2026-11-05'].map((d) => goal(e, d))).toEqual([3000, 2600, 2600, 2300]);
  });
  it('unreadable old goals are left out, never guessed', async () => {
    const { e } = await fresh({ c: clock(noon('2026-11-02')) });
    await bring(e, hist([{ from: 'x', kcal: 1 }, null, { from: '2026-10-01', kcal: 2600, prev: 'many' }]));
    expect(goal(e, '2026-01-01')).toBe(2600);
  });
  it('a backup carries them, also onto a phone with a goal of its own', async () => {
    const a = await monday();
    a.to('2026-11-10');
    await set(a.e, 'kcal', 2200);
    const p = await parseBackup(JSON.stringify(await exportBackup(a.e)));
    if (!p.ok) throw new Error(p.detail);
    const c = clock(noon('2026-11-12')), { e } = await fresh({ c });
    await restore(e, p.backup, 'replace');
    expect([goal(e, '2026-11-01'), goal(e, '2026-11-09'), goal(e, '2026-11-10')]).toEqual([null, 2600, 2200]);
    const d = clock(noon('2026-11-20')), other = (await fresh({ c: d })).e;
    await set(other, 'kcal', 2000);
    await restore(other, p.backup, 'merge');
    expect(['2026-11-05', '2026-11-12', '2026-11-20'].map((x) => goal(other, x))).toEqual([2600, 2200, 2000]);
  });
  it('two histories are put together day by day: what this phone knows wins', () => {
    const mine = { targets: { kcal: 2000 }, targetsWas: { kcal: [{ to: '2026-10-31', value: null }, { to: '2026-11-19', value: 2100 }] } };
    const file = { targets: { kcal: 2200 }, targetsWas: { kcal: [{ to: '2026-09-30', value: 3000 }] } };
    expect(joinTargets(mine, file)).toEqual({ kcal: [{ to: '2026-09-30', value: 3000 }, { to: '2026-10-31', value: 2200 }, { to: '2026-11-19', value: 2100 }] });
    expect(joinTargets({ targets: {} }, { targets: {} })).toBeUndefined();
  });
});
