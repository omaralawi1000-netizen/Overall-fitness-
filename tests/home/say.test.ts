/** The sentences that come round nearly every day (src/home/say.ts): true, never twice in a row, and never a nag. */
import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { homeDay } from '../../src/home/home';
import type { MomentKey } from '../../src/home/moments';
import type { Lang } from '../../src/home/today';
import { at, food, full, night, plan, practice, pull, push, settings, TZ, usualFood, usualNights, usualTraining, workout } from './log';

const said = (records: AnyRecord[], now: number, key: MomentKey, lang: Lang = 'en') => homeDay(records, { now, tz: TZ, lang }).moments.find((m) => m.key === key)!.say[0];
/** One day's three meals; the protein of each. */
const meals = (d: number, b: number, l: number, e: number) => [food(d, 7, 30, 'breakfast', 'Skyr and oats', b), food(d, 12, 5, 'lunch', 'Chicken and rice', l), food(d, 19, 0, 'dinner', 'Beef and potatoes', e)];
const base = [settings(), pull, push, plan()];
const after = (days: AnyRecord[][], lang: Lang = 'en', last = 17) => said([...base, ...days.flat()], at(last, 21), 'dinner', lang);
const same = (from: number, to: number, b: number, l: number, e: number) => Array.from({ length: to - from + 1 }, (_, i) => meals(from + i, b, l, e));

describe('the protein goal', () => {
  it('counts a run of days only where one is worth telling', () => {
    expect(after(same(15, 17, 40, 55, 60))).toBe('That’s three days in a row on your protein goal.');
    expect(after(same(15, 17, 40, 55, 60), 'da')).toBe('Det er tre dage i træk på dit proteinmål.');
    expect(after(same(11, 17, 40, 55, 60))).toBe('A whole week on your protein goal.');
    expect(after(same(4, 17, 40, 55, 60))).toBe('Two whole weeks on your protein goal.');
  });
  it('a day missing from the log ends the run without a word about it', () => {
    expect(after([meals(14, 40, 55, 60), meals(16, 40, 55, 60), meals(17, 40, 55, 60)])).not.toContain('in a row');
  });
  it('says it is back after three full days under it, and not after days only half logged', () => {
    expect(after([...same(14, 16, 20, 30, 40), meals(17, 40, 55, 60)])).toBe('Back on your protein goal.');
    const half = [14, 15, 16].map((d) => [food(d, 7, 30, 'breakfast', 'Skyr and oats', 30)]);
    expect(after([...half, meals(17, 40, 55, 60)])).not.toContain('Back');
  });
  it('is right at it within 5 g: 3 g never sounds like a miss', () => {
    expect(after([meals(17, 37, 50, 60)])).toBe('That’s dinner. You’re right at your protein goal.');
    expect(said([...base, ...meals(16, 37, 50, 60)], at(18, 1), 'dinner')).not.toContain('to go');
  });
  it('never says the same thing two evenings running', () => {
    let before = '';
    for (let d = 2; d <= 28; d++) { const s = after(same(1, d, 40, 55 + (d % 3) * 6, 60), 'en', d); expect(s).not.toBe(before); before = s; }
  });
  it('says the same all evening', () => {
    const day = [...base, ...same(12, 17, 40, 55, 70).flat()];
    expect(said(day, at(17, 20), 'dinner')).toBe(said(day, at(17, 23), 'dinner'));
  });
});

describe('meals that aren’t there', () => {
  const now = at(17, 19);
  it('are asked for when they are logged on most days', () => expect(said([...base, ...same(4, 16, 38, 54, 58).flat(), food(17, 7, 30, 'breakfast', 'Skyr and oats', 38)], now, 'dinner')).toBe('Lunch isn’t logged yet.'));
  it('are left alone for someone who logs now and then', () => {
    const some = [4, 7, 10, 13, 16].flatMap((d) => meals(d, 38, 54, 58));
    expect(said([...base, ...some, food(17, 7, 30, 'breakfast', 'Skyr and oats', 38)], now, 'dinner')).toBe('Breakfast gave you 38 g of protein.');
    expect(said([...base, ...some], now, 'dinner')).not.toContain('logged yet');
  });
});

describe('training', () => {
  it('that is long overdue can still be done, it isn’t what comes next', () => {
    const s = said([...full, night(17, [22, 52], [6, 32]), ...meals(17, 38, 54, 40)], at(17, 21), 'dinner');
    expect(s).toBe('That’s dinner. There’s still time for Pull.');
  });
  it('a run is your run, wrestling is wrestling', () => {
    const runs = plan({ activities: { 4: ['run'] }, sportTimes: { 4: { run: '17:30' } }, weekly: {} });
    expect(said([settings(), runs], at(17, 17, 45), 'training')).toBe('You’re on your run now. Log it after.');
    expect(said([settings(), runs], at(17, 17, 45), 'training', 'da')).toBe('Du er på din løbetur nu. Log den bagefter.');
    expect(said([...base, ...usualTraining.filter((r) => r.id !== 'p16')], at(16, 18, 50), 'training')).toBe('You’re at wrestling now. Log it after.');
  });
  it('before a practice: how the last one was, within the week only', () => {
    const hard = (d: number) => ({ ...practice(d, 18, 30, 90), intensity: 3 }) as unknown as AnyRecord;
    expect(said([...base, hard(14)], at(16, 15), 'training')).toBe('Wrestling at 18:30. Monday’s was a hard one.');
    expect(said([...base, hard(14)], at(16, 15), 'training', 'da')).toBe('Brydning kl. 18:30. Den i mandags var hård.');
    expect(said([...base, hard(7)], at(16, 15), 'training')).toBe('Wrestling at 18:30.');
  });
  it('after one: which of the month it was', () => {
    const three = [2, 7, 9].map((d) => practice(d, 18, 30, 90));
    expect([14, 16].map((d) => said([...base, ...three, ...(d === 16 ? [practice(14, 18, 30, 90)] : []), practice(d, 18, 30, 90)], at(d, 20, 30), 'training'))).toContain('That makes four this month.');
  });
  it('the furthest and the quickest run are told by Train: here the sentence stays plain, without the distance', () => {
    const run = (d: number, km: number, min: number) => ({ ...practice(d, 17, 30, min), type: 'run', distanceM: km * 1000 }) as unknown as AnyRecord;
    const after = (...runs: [day: number, km: number, min: number][]) => said([settings(), ...runs.map((r) => run(...r))], at(runs.at(-1)![0], 19), 'training');
    const plain = 'That’s your run done for today.';
    expect([after([10, 5, 29], [12, 5, 28], [14, 8, 48]), after([9, 8, 48], [12, 5, 29], [14, 5, 27])]).toEqual([plain, plain]);
    const usual = [after([10, 8, 46], [14, 5, 29]), after([9, 8, 46], [10, 5, 27], [14, 5, 29]), after([8, 8, 46], [9, 5, 27], [10, 5, 27], [14, 5, 29])];
    expect(usual).toContain('5 km, and done for today.');
    expect(after([14, 5, 29])).toBe(plain);   // the first one ever has nothing to beat
  });
  it('a workout’s name is said once (OnePlus, 24 Dec)', () => {
    const legs = (lang?: 'da') => said([...base, ...workout(15, 9, 'Legs', undefined, { 'back-squat': [100, 5] }, 7)], at(15, 10), 'training', lang);
    expect([legs(), legs('da')]).toEqual(['That’s Legs done. It took 7 min.', 'Legs er klaret. Det tog 7 min.']);
  });
  it('a workout nobody gave a name is yours, not "Workout" (OnePlus, 24 Dec)', () => {
    const after = (name: string, lang?: 'da', before: AnyRecord[] = []) => said([...base, ...before, ...workout(15, 9, name, undefined, { 'pull-up': [5, 8] }, 7)], at(15, 10), 'training', lang);
    expect([after('Workout'), after('Workout', 'da'), after('Træning')]).toEqual(['That’s your workout done. It took 7 min.', 'Din træning er klaret. Det tog 7 min.', 'That’s your workout done. It took 7 min.']);
    expect(after('Workout', undefined, workout(8, 9, 'Pull', undefined, { 'pull-up': [0, 10] }))).toBe('A new best on pull-up: +5 kg. Your workout took 7 min.');
  });
  it('extra weight on a pull-up is a best too, and says that it is extra', () => {
    const pull = (lang?: 'da') => said([...base, ...workout(8, 9, 'Pull', undefined, { 'pull-up': [0, 10] }), ...workout(15, 9, 'Pull', undefined, { 'pull-up': [5, 8] }, 7)], at(15, 10), 'training', lang);
    expect([pull(), pull('da')]).toEqual(['A new best on pull-up: +5 kg. Pull took 7 min.', 'Ny rekord i pull-up: +5 kg. Pull tog 7 min.']);
  });
  it('a best on one lift never stands over the number of another (OnePlus, 27 Dec)', () => {
    const pull = (was: Record<string, [number, number]>, now: Record<string, [number, number]>, lang: Lang = 'en') => {
      const m = homeDay([...base, ...workout(8, 9, 'Pull', undefined, was), ...workout(15, 9, 'Pull', undefined, now, 7)], { now: at(15, 10), tz: TZ, lang }).moments.find((x) => x.key === 'training')!;
      return `${m.n} ${m.u} ${m.l.replace(/\n/gu, ' ')} | ${m.say[0]}`;
    };
    const was: Record<string, [number, number]> = { 'deadlift': [120, 5], 'pull-up': [0, 10] };
    expect(pull(was, { 'deadlift': [120, 5], 'pull-up': [0, 12] })).toBe('12 reps pull-up | A new best on pull-up: 12 reps. Pull took 7 min.');
    expect(pull(was, { 'deadlift': [120, 5], 'pull-up': [0, 12] }, 'da')).toMatch(/^12 reps .* \| Ny rekord i .*: 12 reps\. Pull tog 7 min\.$/u);
    // the same weight for more, on the second lift: that lift, and that set
    expect(pull({ 'deadlift': [120, 5], 'barbell-row': [60, 8] }, { 'deadlift': [120, 5], 'barbell-row': [60, 10] })).toMatch(/^60 kg .*row, 10 reps \| A new best on .*row\. Pull took 7 min\.$/u);
  });
  it('a best also says what it beat, now and then', () => {
    const lift = (n: number) => said([...base, ...Array.from({ length: n }, (_, i) => workout(3 + i, 9, 'Pull', 'r-pull', { 'barbell-row': [60 + i * 2, 8] })).flat()], at(2 + n, 11), 'training');
    expect([3, 4].map(lift)).toEqual(expect.arrayContaining([expect.stringMatching(/^Your best yet, up from 6\d\. Pull took 52 min\.$/), 'That’s your best yet. Pull took 52 min.']));
  });
});

describe('the night to come', () => {
  it('keeps to five minutes, and never comes out later than the full night needs', () => {
    const odd = Array.from({ length: 14 }, (_, i) => night(16 - i, [23, 7], [6, 36]));
    const d = homeDay([...base, ...odd, ...usualFood, ...meals(17, 38, 54, 58)], { now: at(17, 22), tz: TZ, lang: 'en' }), m = d.moments[4];
    expect(m.say[0]).toMatch(/Be asleep by 23:05\.$/);
    expect(m.pill!.b).toMatchObject({ act: 'alarm', h: 6, min: 35 });
  });
  it('the evening before training is said in two ways, and both have the time', () => {
    const daily = plan({ weekly: { 0: 'r-pull', 1: 'r-pull', 2: 'r-pull', 3: 'r-pull', 4: 'r-pull', 5: 'r-pull', 6: 'r-pull' } });
    for (const lang of ['en', 'da'] as const) {
      const nights = [15, 16, 17].map((d) => said([settings(), pull, push, daily, ...usualNights].filter((r) => r.at <= at(d, 21)), at(d, 21), 'night', lang));
      expect(new Set(nights).size).toBe(2);
      for (const s of nights) expect(s).toMatch(/Pull.*(tomorrow|i morgen)/);
      for (const s of nights) expect(s).toMatch(/\d\d:\d\d/);
    }
  });
  it('a night like most is said in more than one way', () => {
    const mornings = [12, 13, 14, 15, 16, 17].map((d) => said([...base, ...usualNights, night(17, [23, 45], [6, 30])].filter((r) => r.at <= at(d, 7)), at(d, 7), 'morning'));
    expect(new Set(mornings.map((s) => s.split('. ')[0])).size).toBeGreaterThan(1);
    for (const s of mornings) expect(s).toMatch(/usual|normal/);
  });
});

it('the same day always says the same', () => {
  for (const lang of ['en', 'da'] as const) expect(homeDay(full, { now: at(17, 12), tz: TZ, lang })).toEqual(homeDay([...full].reverse(), { now: at(17, 12), tz: TZ, lang }));
});
