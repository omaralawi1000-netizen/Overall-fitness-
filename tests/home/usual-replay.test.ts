/**
 * The three meals to pick from (docs/learning.md), played once over somebody's own log on the computer that has it: before every
 * meal in it, was the meal they then had among the three? The file is read where it is, nothing is written, and only shares in a
 * hundred are printed, no food and no date. Free, no AI. Skipped everywhere else. Those numbers stay out of the repo.
 *   A2_OLD_FILES="C:/…/aven-backup.json" npx vitest run --silent=false tests/home/usual-replay.test.ts
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bringIn, readBackupFile } from '../../src/engine/backupFile';
import { addDays } from '../../src/engine/time';
import { keyOf } from '../../src/food/recent';
import { settingsOf } from '../../src/food/day';
import { eatenFoods, mealsFor, SLOTS, slotOf, type Eaten, type Slot } from '../../src/home/usual';
import { clock, fresh, TZ } from '../engine/helpers';

const FILES = (process.env.A2_OLD_FILES ?? '').split(';').filter((f) => f && existsSync(f));
const keys = (xs: Eaten['food'][]) => [...new Set(xs.map(keyOf))];
/** The same meal, give or take one food, as the app counts it. */
const like = (a: string[], b: string[]) => { const both = a.filter((k) => b.includes(k)).length; return both >= 0.5 * (a.length + b.length - both); };

/** Shares in a hundred, per slot and for all, over every meal (`from`: only since that day). */
export function replay(foods: Eaten[], from = '') {
  const zero = () => ({ meals: 0, three: 0, same: 0, amounts: 0, named: 0, right: 0, none: 0 }), by = Object.fromEntries([...SLOTS, 'all'].map((s) => [s, zero()])) as Record<Slot | 'all', ReturnType<typeof zero>>;
  const groups = new Map<string, Eaten[]>();
  for (const f of foods) { const k = `${f.day} ${slotOf(f.food)}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(f); }
  const t0 = performance.now();
  for (const [k, had] of groups) {
    const [day, slot] = k.split(' ') as [string, Slot];
    if (day < from) continue;
    const { three, named } = mealsFor(foods, day, slot, TZ), ate = keys(had.map((x) => x.food)), hit = three.find((m) => like(keys(m.foods), ate)), exact = three.find((m) => { const mine = keys(m.foods); return mine.length === ate.length && mine.every((x) => ate.includes(x)); });
    const near = exact?.foods.every((f) => had.some((x) => keyOf(x.food) === keyOf(f) && x.food.portion.unit === f.portion.unit && Math.abs(x.food.portion.amount - f.portion.amount) <= 0.1 * f.portion.amount));
    for (const c of [by[slot], by.all]) { c.meals++; if (hit) c.three++; if (exact) c.same++; if (near) c.amounts++; if (named) c.named++; if (named && like(keys(named.foods), ate)) c.right++; if (!three.length) c.none++; }
  }
  const share = (n: number, of: number) => (of ? Math.round((100 * n) / of) : 0);
  return { ms: (performance.now() - t0) / Math.max(1, by.all.meals), shares: Object.fromEntries(Object.entries(by).filter(([, c]) => c.meals).map(([s, c]) => [s, { amongThree: share(c.three, c.meals), exactlyTheSameFoods: share(c.same, c.meals), sameAmountsToo: share(c.amounts, c.meals), saidByName: share(c.named, c.meals), nameWasRight: share(c.right, c.named), nothingToOffer: share(c.none, c.meals) }])) };
}

describe('the replay', () => {
  it('counts a meal that was there, one that was named, and one that was new', () => {
    const f = (d: number, name: string, amount = 200) => ({ day: `2026-12-${String(d).padStart(2, '0')}`, food: { id: `${name}${d}`, kind: 'food', name, meal: 'breakfast', at: Date.UTC(2026, 11, d, 7), createdAt: 0, tz: TZ, portion: { amount, unit: 'g' }, nutrients: { protein: 20, kcal: 200 } } as unknown as Eaten['food'] });
    // 7 weekdays: the first has nothing to offer, the seventh is something else, the sixth was named
    expect(replay([f(7, 'Skyr'), f(8, 'Skyr'), f(9, 'Skyr'), f(10, 'Skyr', 300), f(11, 'Skyr', 300), f(14, 'Skyr', 300), f(15, 'Eggs')]).shares.all).toEqual({ amongThree: 71, exactlyTheSameFoods: 71, sameAmountsToo: 57, saidByName: 29, nameWasRight: 50, nothingToOffer: 14 });
  });
});
describe.skipIf(!FILES.length)('over a real log', () => {
  it('prints shares only', async () => {
    const { e, c } = await fresh({ c: clock(Date.now()) });
    for (const [n, f] of FILES.entries()) { const p = await readBackupFile(e, readFileSync(f, 'utf8'), { now: c.now(), tz: TZ }); if (!p.ok) throw new Error(`file ${n + 1} can't be read`); await bringIn(e, p); }
    const foods = eatenFoods(e.allRecords(), settingsOf(e.allRecords())?.dayStartHour ?? 0), last = foods.reduce((a, x) => (x.day > a ? x.day : a), '');
    console.log('the whole log', JSON.stringify(replay(foods), null, 1));
    console.log('its last eight weeks', JSON.stringify(replay(foods, addDays(last, -56)), null, 1));
    e.close();
  }, 600_000);
});
