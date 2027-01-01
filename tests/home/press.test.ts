// The home's buttons writing through a real engine: one press is one action with its own Undo, decided from the records
// at the press, never twice.
import { describe, expect, it } from 'vitest';
import type { FoodLog } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { homeDay } from '../../src/home/home';
import type { MomentKey, Press } from '../../src/home/moments';
import { pressed, UNDO_MS, withUndo, writes } from '../../src/home/press';
import { clock, fresh } from '../engine/helpers';
import { at, DAYS, food, full, plan, TZ } from './log';

async function open(name: string, records = DAYS[name].records, ms = DAYS[name].now) {
  const c = clock(ms), { e } = await fresh({ c });
  const s = await e.commit({ type: 'setup', label: 'setup', ops: records.map((r) => { const { v: _v, rev: _r, createdAt: _c, updatedAt: _u, source: _s, ...rest } = r as unknown as Record<string, unknown>; return { op: 'create' as const, record: rest as unknown as NewRecord }; }) });
  if (s.status !== 'saved') throw new Error(JSON.stringify(s).slice(0, 600));
  const now = () => ({ now: c.now(), tz: TZ, lang: 'en' as const });
  const day = () => homeDay(e.allRecords(), now());
  const button = (key: MomentKey): Press => { const b = day().moments.find((m) => m.key === key)!.pill?.b; if (!b) throw new Error('no button'); return b; };
  return { e, c, now, day, button };
}
const meals = (e: Awaited<ReturnType<typeof open>>['e'], day: string, slot: string) => e.all('food').filter((f) => (f as FoodLog).meal === slot && (f as FoodLog).day === day) as FoodLog[];

describe('the home writes what its button says', () => {
  it('logs the usual lunch once, on its day; Undo takes it away and the button is back', async () => {
    const { e, now, day, button } = await open('noon'), p = button('lunch');
    expect(p).toMatchObject({ act: 'log', slot: 'lunch' });
    const w = writes(p, e.allRecords(), now());
    if (typeof w === 'string') throw new Error(w);
    const r = await e.commit(w);
    expect(meals(e, '2026-12-17', 'lunch')).toMatchObject([{ name: 'Chicken and rice', at: at(17, 12), nutrients: { protein: 54 } }]);
    expect(writes(p, e.allRecords(), now())).toBe('done');
    expect(day().moments.find((m) => m.key === 'lunch')!.pill?.b).not.toMatchObject({ act: 'log', slot: 'lunch' });
    await e.undo(r.action!.id);
    expect(meals(e, '2026-12-17', 'lunch')).toHaveLength(0);
    expect(button('lunch')).toEqual(p);
    expect(typeof writes(p, e.allRecords(), now())).toBe('object');
  });

  it('logs every part of a usual meal in one action, and nothing when a part of it is gone', async () => {
    const rice = [10, 11, 13, 14, 15, 16].map((d) => food(d, 12, 6, 'lunch', 'Salad', 2, 60));
    const { e, now, button } = await open('noon', [...DAYS.noon.records, ...rice]), p = button('lunch');
    const w = writes(p, e.allRecords(), now());
    if (typeof w === 'string') throw new Error(w);
    expect(w.label).toBe('Logged Chicken and rice and Salad');
    const r = await e.commit(w);
    expect(meals(e, '2026-12-17', 'lunch').map((f) => f.name)).toEqual(['Chicken and rice', 'Salad']);
    await e.undo(r.action!.id);
    expect(meals(e, '2026-12-17', 'lunch')).toHaveLength(0);
    await e.commit({ type: 'food.delete', label: 'x', ops: [{ op: 'delete', id: 'f16-12-6' }] });
    expect(writes(p, e.allRecords(), now())).toBe('gone');
  });

  it('a dinner logged after midnight counts on the day it was for', async () => {
    const { e, c, now, button } = await open('noon');
    c.set(at(18, 0, 30));
    const p = button('dinner');
    const w = writes(p, e.allRecords(), now());
    if (typeof w === 'string') throw new Error(w);
    await e.commit(w);
    expect(meals(e, '2026-12-17', 'dinner')).toMatchObject([{ at: at(18, 0, 30) }]);
  });

  it('writes nothing when the food it would copy is gone', async () => {
    const { e, now, button } = await open('noon');
    expect(writes({ ...button('lunch'), refs: ['nothing'] } as Press, e.allRecords(), now())).toBe('gone');
  });

  it('ends a break that has no end, and Undo brings it back', async () => {
    const sick = full.filter((r) => r.id !== 'plan').concat(plan({ pauses: [{ id: 'z', from: '2026-12-15', reason: 'sick' }] }));
    const { e, now, day } = await open('sick', sick, at(17, 15)), key = day().moments[day().now].key;
    const p: Press = { act: 'resume' }, before = day();
    expect(before.moments.map((m) => m.pill?.b?.act)).toContain('resume');
    const w = writes(p, e.allRecords(), now());
    if (typeof w === 'string') throw new Error(w);
    const r = await e.commit(w);
    expect(day().moments.map((m) => m.pill?.b?.act)).not.toContain('resume');
    expect(writes(p, e.allRecords(), now())).toBe('done');
    expect(pressed(before, key, p, 'a1', 0)).toMatchObject({ t1: 'You’re back' });
    await e.undo(r.action!.id);
    expect(day().moments.map((m) => m.pill?.b?.act)).toContain('resume');
  });
});

describe('Undo in the pill', () => {
  it('stands for a while where the press was made, with the words that were pressed', () => {
    const c = { ...DAYS.noon, tz: TZ, lang: 'da' as const }, day = homeDay(DAYS.noon.records, c), pill = day.moments[1].pill!;
    const p = pressed(day, 'lunch', pill.b!, 'a1', c.now)!;
    const after = homeDay(DAYS['after lunch'].records, { ...DAYS['after lunch'], tz: TZ, lang: 'da' });
    expect(withUndo(after, p, c.now + 1).moments[1].pill).toEqual({ t1: pill.t1, t2: pill.t2, done: true, b: { act: 'undo', id: 'a1', text: 'Fortryd', quiet: true } });
    expect(withUndo(after, p, c.now + 1).moments[3]).toEqual(after.moments[3]);
    expect(withUndo(after, p, c.now + UNDO_MS)).toBe(after);
  });
});
