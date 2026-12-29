/** What earlier homes got wrong or had to get right on odd days: nights that cross midnight, thin logs, half-made routines. */
import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { homeDay } from '../../src/home/home';
import { writes } from '../../src/home/press';
import { readDay, waitsToday } from '../../src/home/today';
import { at, food, full, plan, practice, pull, push, rec, routine, settings, TZ, workout } from './log';

const read = (records: AnyRecord[], now: number) => homeDay(records, { now, tz: TZ, lang: 'en' });
const moment = (records: AnyRecord[], now: number, key: string) => read(records, now).moments.find((m) => m.key === key)!;
const on = (records: AnyRecord[], now: number) => { const d = read(records, now); return d.moments[d.now]; };
const words = (records: AnyRecord[], now: number) => JSON.stringify(read(records, now).moments);
const only = (type: string, time: string, wd = 4) => plan({ weekly: {}, activities: { [wd]: [type] }, sportTimes: { [wd]: { [type]: time } } });
/** The same food in the same meal on these December days. */
const often = (days: number[], h: number, m: number, meal: string, name: string, protein: number | undefined) => days.map((d) => food(d, h, m, meal, name, protein));

describe('the day is theirs, not the calendar’s', () => {
  it('a practice at half past one belongs to the evening it follows, and is still ahead after midnight', () => {
    const late = [settings(), only('wrestling', '01:30')];
    for (const ms of [at(17, 23), at(18, 0, 30)]) expect(moment(late, ms, 'training').pill, String(ms)).toMatchObject({ t1: 'Wrestling', right: '01:30' });
    expect(moment([...late, rec('a1', 'activity', at(18, 1, 30), { type: 'wrestling', durationSec: 3600, day: '2026-12-17' })], at(18, 3), 'training').pill).toMatchObject({ t1: 'Wrestling', t2: '24 Dec' });
  });
  it('a workout at one at night settles the day before, not the new one', () => {
    const late = rec('w', 'session', at(18, 1), { name: 'Pull', state: 'finished', events: [], routineId: 'r-pull', startedAt: at(18, 1), endedAt: at(18, 2), pausedMs: 0 });
    const friday = [settings(), pull, push, plan({ weekly: { 4: 'r-pull', 5: 'r-push' } }), late];
    expect(moment(friday, at(18, 10), 'training').pill).toMatchObject({ t1: 'Push', b: { act: 'start', routine: 'r-push' } });
  });
  it('a snack at one at night counts on the day before', () => {
    const snack = [settings(), food(18, 1, 0, 'snack', 'Skyr', 20)];
    expect(moment(snack, at(18, 2), 'dinner').n).toBe('130');
    expect(moment(snack, at(18, 10), 'lunch').n).toBe('150');
  });
  it('a rotation names what is next today, and no day after it', () => {
    const turns = [settings(), pull, push, plan({ mode: 'rotation', weekly: {}, activities: {}, sportTimes: {}, rotation: { order: ['r-pull', 'r-push'], pointer: 0, perWeek: 3 } })];
    expect(moment(turns, at(17, 14), 'training').pill).toMatchObject({ t1: 'Pull', b: { act: 'start' } });
    expect(words(turns, at(17, 14))).not.toContain('Push');
  });
  it('a practice logged settles the one that was planned', () => {
    const both = [settings(), only('wrestling', '18:30'), practice(17, 18, 30, 90)];
    expect(moment(both, at(17, 20, 10), 'training').pill).toMatchObject({ t1: 'Wrestling', t2: '24 Dec' });
  });
});

describe('a usual meal', () => {
  const lunch = (days: number[], more: AnyRecord[] = []) => moment([settings(), ...often(days, 12, 5, 'lunch', 'Skyr', 20), ...more], at(17, 12), 'lunch').pill!;
  it('is the same five of the last six times on days like this one, and never on four', () => {
    expect(lunch([10, 11, 14, 15, 16])).toMatchObject({ t1: 'Skyr', b: { act: 'log' } });
    expect(lunch([11, 14, 15, 16]).b).toMatchObject({ act: 'food' });
    // two weekend lunches say nothing about a Thursday
    expect(lunch([11, 12, 13, 14, 15, 16]).b).toMatchObject({ act: 'food' });
    // once something else, and it is still the usual one; twice, and it isn't
    expect(lunch([9, 10, 11, 14, 15], often([16], 12, 0, 'lunch', 'Soup', 9))).toMatchObject({ t1: 'Skyr' });
    expect(lunch([8, 9, 10, 11, 14], often([15, 16], 12, 0, 'lunch', 'Soup', 9)).b).toMatchObject({ act: 'food' });
  });
  it('is not named when nobody knows its protein, and says "at least" when only a part of it is known', () => {
    expect(moment([settings(), ...often([10, 11, 14, 15, 16], 12, 0, 'lunch', 'Soup', undefined)], at(17, 12), 'lunch').pill!.b).toMatchObject({ act: 'food' });
    const honey = [10, 11, 14, 15, 16].flatMap((d) => [food(d, 12, 0, 'lunch', 'Skyr', 20), food(d, 12, 1, 'lunch', 'Honey', undefined)]);
    expect(moment([settings(), ...honey], at(17, 12), 'lunch').pill).toMatchObject({ t1: 'Skyr and Honey', t2: 'At least 20 g protein', b: { refs: ['f16-12-0', 'f16-12-1'] } });
  });
  it('is everything they eat with it: skyr and blueberries, logged with one tap', () => {
    const bowl = (d: number, berries = true) => [food(d, 7, 30, 'breakfast', 'Skyr, natural', 55), ...(berries ? [food(d, 7, 31, 'breakfast', 'Blueberries, raw', 1)] : [])];
    const pill = (records: AnyRecord[]) => moment([settings(), ...records], at(17, 7, 30), 'morning').pill!;
    const both = [9, 10, 11, 14, 15].flatMap((d) => bowl(d));
    expect(pill(both)).toMatchObject({ t1: 'Skyr and Blueberries', t2: '56 g protein', b: { act: 'log', refs: ['f15-7-30', 'f15-7-31'] } });
    // left out once, and it is still part of it; mostly left out, and it isn't
    expect(pill([...both, ...bowl(16, false)])).toMatchObject({ t1: 'Skyr and Blueberries', b: { refs: ['f15-7-30', 'f15-7-31'] } });
    expect(pill([9, 10, 11, 14, 15, 16].flatMap((d) => bowl(d, d < 11)))).toMatchObject({ t1: 'Skyr, natural', t2: '55 g protein' });
  });
  it('goes quiet after three days with other food and without it, and is back once they have it again', () => {
    const skyr = often([2, 3, 4, 7, 8], 7, 30, 'breakfast', 'Skyr', 38), lunches = (days: number[]) => often(days, 12, 0, 'lunch', 'Soup', 9);
    const pill = (more: AnyRecord[]) => moment([settings(), ...skyr, ...more], at(17, 7, 30), 'morning').pill!;
    expect(pill(lunches([9, 10]))).toMatchObject({ t1: 'Skyr' });
    expect(pill([])).toMatchObject({ t1: 'Skyr' }); // a week with nothing logged is not a no
    expect(pill(lunches([9, 10, 11])).b).toMatchObject({ act: 'food' });
    expect(pill([...lunches([9, 10, 11]), ...often([16], 7, 30, 'breakfast', 'Skyr', 38)])).toMatchObject({ t1: 'Skyr' });
  });
  it('is one sitting: another snack the same evening is not part of the afternoon’s', () => {
    const records = [settings(), ...[9, 10, 11, 14, 15].flatMap((d) => [food(d, 15, 0, 'snack', 'Skyr', 20), food(d, 21, 0, 'snack', 'Nuts', 6)])];
    expect(JSON.stringify(read(records, at(17, 15)).moments)).not.toContain('Skyr and');
  });
  it('that was only tapped as planned, in the old app, is copied as the food it stands for', () => {
    const tap = (d: number) => rec(`pm${d}lunch`, 'food', at(d, 12), { name: 'meal:lunch', meal: 'lunch', dataSource: 'quick', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0 } });
    const records = [settings(), ...[9, 10, 11, 14, 15].map(tap)], pill = moment(records, at(17, 12), 'lunch').pill!;
    expect(pill).toMatchObject({ t1: 'Chicken, rice and salad', b: { act: 'log' } });
    const w = writes(pill.b as never, records, { now: at(17, 12), tz: TZ, lang: 'en' });
    expect(w).toMatchObject({ ops: [{ record: { name: 'Chicken, rice and salad', day: '2026-12-17', nutrients: { protein: 45 } } }] });
  });
  it('is not asked for on a day they marked complete', () => {
    const done = rec('n', 'dayNote', at(17, 14), { day: '2026-12-17', foodComplete: true });
    const said = words([...full, food(17, 7, 30, 'breakfast', 'Skyr and oats', 38, 620), done], at(17, 21));
    expect(said).not.toMatch(/(Lunch|Dinner|lunch) (isn|aren)’t logged|"act":"log"/);
    expect(said).toContain('That’s all your food for today.');
  });
});

describe('a routine that is only half made', () => {
  const thursday = (r: AnyRecord) => on([settings(), r, plan({ weekly: { 4: r.id } })], at(17, 14));
  it('shows its name alone without exercises, and is called Workout without a name', () => {
    expect(thursday(routine('r-e', 'Push', [])).pill).toMatchObject({ t1: 'Push', t2: '' });
    expect(thursday(routine('r-b', '  ', ['bench-press'])).pill).toMatchObject({ t1: 'Workout' });
  });
  it('done today is over, and what comes next is named', () => {
    const did = [settings(), pull, push, plan(), ...workout(17, 15, 'Pull', 'r-pull', { 'barbell-row': [64, 8] })];
    expect(words(did, at(17, 21))).toContain('Push');
    expect(on(did, at(17, 21)).pill!.b?.act).not.toBe('start');
  });
});

describe('late in the evening', () => {
  it('a lunch at eleven at night has no dinner left to cover the rest', () => {
    const said = (h: number) => words([settings(), ...often([10, 11, 14, 15, 16], 19, 0, 'dinner', 'Beef and potatoes', 96), food(17, h, 10, 'lunch', 'Chicken and rice', 54)], at(17, h, 15));
    expect(said(12)).toContain('Dinner covers the rest');
    expect(said(23)).not.toContain('Dinner covers');
  });
  it('a workout nobody started waits for today until half past nine, and no longer', () => {
    const plain = [settings(), pull, push, plan({ weekly: { 4: 'r-pull', 5: 'r-push' }, activities: {}, sportTimes: {} })];
    expect(waitsToday(readDay(plain, { now: at(17, 21, 20), tz: TZ, lang: 'en' }))?.item?.routine?.name).toBe('Pull');
    expect(waitsToday(readDay(plain, { now: at(17, 21, 40), tz: TZ, lang: 'en' }))).toBeUndefined();
  });
});
