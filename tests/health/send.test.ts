import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';
import { echoes, planSend, planTakeBack, type Sent } from '../../src/health/send';
import { planWatch, WATCH_KINDS } from '../../src/health/watch';
import { TODAY, TZ, at } from './made';

const now = at(TODAY, '20:00'), may = { weight: true, food: true };
const env = (id: string, day: string, time: string, source: AnyRecord['source'] = 'tap') => ({ id, day, at: at(day, time), tz: TZ, v: 1, source, createdAt: 0, updatedAt: 0, rev: 1 });
const kilos = (id: string, day: string, kg: number, source?: AnyRecord['source']): AnyRecord => ({ ...env(id, day, '07:00', source), kind: 'bodyweight', kg });
const food = (id: string, meal: string, time: string, nutrients: object, source?: AnyRecord['source'], day = TODAY): AnyRecord => ({ ...env(id, day, time, source), kind: 'food', name: id, meal, dataSource: 'custom', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients }) as AnyRecord;
const send = (rs: AnyRecord[], sent: Sent = {}, o: object = {}) => planSend(rs, sent, { now, tz: TZ, may, ...o });

describe('weight and food to Samsung Health', () => {
  const rs = [kilos('w1', TODAY, 76.24), food('oats', 'breakfast', '08:00', { kcal: 300, protein: 10.04 }), food('skyr', 'breakfast', '08:10', { kcal: 120, protein: 20 }), food('soup', 'mine:late', '19:00', { kcal: 400 })];

  it('one weigh-in a day and one entry a meal; a number nobody knows is left out', () => {
    expect(send(rs).plan).toEqual({
      weights: [{ id: `aven2-w-${TODAY}`, at: at(TODAY, '07:00'), kg: 76.24 }],
      foods: [{ id: `aven2-n-${TODAY}-breakfast`, start: at(TODAY, '08:00'), end: at(TODAY, '08:01'), meal: 1, name: 'Breakfast', kcal: 420, protein: 30 }, { id: `aven2-n-${TODAY}-mine:late`, start: at(TODAY, '19:00'), end: at(TODAY, '19:01'), meal: 0, name: 'Aven', kcal: 400 }],
      goneWeights: [], goneFoods: [],
    });
  });
  it('sends nothing twice, only what changed, and takes out what was deleted', () => {
    const { sent } = send(rs);
    expect(send(rs, sent).any).toBe(false);
    expect(send([rs[0], rs[1], rs[3]], sent).plan).toMatchObject({ weights: [], foods: [{ id: `aven2-n-${TODAY}-breakfast`, kcal: 300 }], goneFoods: [] });
    const less = send([rs[1], rs[2]], sent);
    expect(less.plan).toMatchObject({ weights: [], foods: [], goneWeights: [`aven2-w-${TODAY}`], goneFoods: [`aven2-n-${TODAY}-mine:late`] });
    expect(send([rs[1], rs[2]], less.sent).any).toBe(false);
    expect(planTakeBack(sent)).toMatchObject({ goneWeights: [`aven2-w-${TODAY}`], goneFoods: [expect.any(String), expect.any(String)] });
  });
  it('leaves out what old Aven sends itself and what the watch wrote', () => {
    expect(send([kilos('w1', TODAY, 76, 'import'), kilos('w2', TODAY, 77, 'watch'), food('a', 'lunch', '12:00', { kcal: 500 }, 'import')]).any).toBe(false);
  });
  it('without permission for one of them it waits, and what is there already stays', () => {
    const { sent } = send(rs), off = send([], sent, { may: { weight: false, food: true } });
    expect(off.plan.goneWeights).toEqual([]);
    expect(off.sent).toHaveProperty(`aven2-w-${TODAY}`);
    expect(off.plan.goneFoods).toHaveLength(2);
  });
  it('leaves days older than 90 as they are there, and can still take them out one day', () => {
    const old = addDays(TODAY, -100), id = `aven2-w-${old}`, after = send([kilos('w0', old, 75)], { [id]: 'x' });
    expect(after).toMatchObject({ any: false, sent: { [id]: '' } });
    expect(send([], after.sent)).toMatchObject({ any: false, sent: { [id]: '' } });
    expect(planTakeBack(after.sent).goneWeights).toEqual([id]);
  });
  it('a weight that comes back from Samsung Health never becomes a second one, not even after it was moved or changed', () => {
    const { plan } = send(rs), known = echoes([], plan);
    expect(echoes(known, plan)).toBe(known);
    const copy = { id: 's1', app: 'com.sec.android.app.shealth', seen: now, at: at(TODAY, '07:00'), kg: 76.2 };
    const read = { from: at(addDays(TODAY, -14), '00:00'), to: now, kinds: Object.fromEntries(WATCH_KINDS.map((k) => [k, 'ok' as const])), days: [], sleep: [], workouts: [], points: [], weights: [copy] };
    for (const here of [rs, [kilos('w1', addDays(TODAY, -1), 76.24)], [kilos('w1', TODAY, 75.1)], []]) expect(planWatch(here, read, { tz: TZ, echoes: known }).ops).toEqual([]);
    // a real one from a scale on another day does come in
    expect(planWatch(rs, { ...read, weights: [{ ...copy, at: at(addDays(TODAY, -2), '07:00') }] }, { tz: TZ, echoes: known }).ops).toHaveLength(1);
  });
});
