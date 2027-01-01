// What the food screens show (src/food/day.ts): an empty day is "nothing logged", never 0 kcal (Omar, 2 Dec).
import { describe, expect, it } from 'vitest';
import type { AnyRecord, FoodLog } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { wallClock } from '../../src/engine/time';
import { foodById } from '../../src/food/library';
import { amountLabel, copyDay, copyFoods, dayTitle, dayView, dialFor, figureText, markComplete, preview, sourceBadge, startQty, toQty, weekStrip } from '../../src/food/day';

let n = 0;
const env = (day: string, h = 8) => ({ v: 1, at: Date.parse(`${day}T${String(h).padStart(2, '0')}:00:00+01:00`), tz: 'Europe/Copenhagen', day, source: 'tap' as const, createdAt: 0, updatedAt: 0, rev: 1 });
const food = (day: string, o: Partial<FoodLog> = {}): FoodLog => ({
  id: `f${n++}`, kind: 'food', ...env(day), name: 'Skyr', meal: 'breakfast', dataSource: 'reference', foodRef: 'dtu:1693',
  portion: { amount: 150, unit: 'g' }, grams: 150, estimated: false, nutrients: { kcal: 90, protein: 16 }, ...o,
} as FoodLog);
const settings = { id: 'settings', kind: 'settings', ...env('2026-12-01'), language: 'en', dayStartHour: 0, weekStart: 1,
  units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { kcal: 2500, protein: 160 } } as AnyRecord;

describe('the day', () => {
  it('says once that a food has usual numbers (OnePlus, 30 Dec: "Typical values · typical values")', () => {
    const f = foodById('dtu:1693')!, from = (source: typeof f.source, typical: boolean) => sourceBadge({ ...f, source }, typical);
    expect([from('approx', true), from('official', true), from('official', false), from('own', true)]).toEqual(['Typical values', 'DTU · typical values', 'DTU', 'Your food · typical values']);
  });
  it('an empty day shows nothing logged and no number, with all four meals ready to add to', () => {
    const v = dayView([settings], '2026-12-06');
    expect(v.status).toBe('empty');
    expect(v.kcal).toEqual({ value: null, trust: 'unknown', goal: 2500 });
    expect(dayView([settings, food('2026-12-06', { nutrients: { kcal: 90 } })], '2026-12-06').macros[0].figure).toMatchObject({ value: null, gap: true });
    expect(figureText(v.kcal)).toBe('–');
    expect(v.line).toBe('Nothing logged yet');
    expect(v.meals.map((m) => [m.name, m.rows.length, m.kcal.value])).toEqual([['Breakfast', 0, null], ['Lunch', 0, null], ['Dinner', 0, null], ['Snacks', 0, null]]);
  });

  it('a logged day is "at least" until marked complete, then whole', () => {
    const recs = [settings, food('2026-12-06'), food('2026-12-06', { meal: 'dinner', nutrients: { kcal: 650, protein: 40 } })];
    const v = dayView(recs, '2026-12-06');
    expect([v.status, v.kcal.value, v.kcal.trust, v.line]).toEqual(['partial', 740, 'atLeast', 'Logged so far']);
    expect(figureText(v.kcal)).toBe('≥ 740');
    expect(v.meals.find((m) => m.meal === 'dinner')!.rows[0]).toMatchObject({ amount: '150 g', kcal: 650 });

    const mark = markComplete(recs, '2026-12-06', true, { at: Date.now(), tz: 'Europe/Copenhagen' })!;
    const created = { ...(mark.ops[0] as { record: NewRecord }).record, ...env('2026-12-06', 22) } as AnyRecord;
    const done = dayView([...recs, created], '2026-12-06');
    expect([done.status, done.kcal.trust, figureText(done.kcal), done.line]).toEqual(['complete', 'whole', '740', 'Day complete']);
    // marking again changes nothing; taking it back updates the same note
    expect(markComplete([...recs, created], '2026-12-06', true, { at: 0, tz: 'UTC' })).toBeNull();
    expect(markComplete([...recs, created], '2026-12-06', false, { at: 0, tz: 'UTC' })!.ops[0]).toMatchObject({ op: 'update', set: { foodComplete: false } });
  });

  it('a food without calories makes its meal and the day a floor, and estimates are said', () => {
    const v = dayView([food('2026-12-06', { nutrients: { protein: 5 }, estimated: true }), food('2026-12-06')], '2026-12-06');
    expect(v.meals[0].kcal).toEqual({ value: 90, trust: 'atLeast' });
    expect(v.line).toBe('Logged so far, some estimated');
  });

  it('a meal the log has beyond the four everyday ones is shown after them', () => {
    expect(dayView([food('2026-12-06', { meal: 'pre-workout' })], '2026-12-06').meals.map((m) => m.name)).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Pre-workout']);
  });

  it('amounts read as said', () => {
    expect(amountLabel({ portion: { amount: 2, unit: 'portion', label: '1 æg ~55 g' } })).toBe('2 × æg (about 110 g)');
    expect(amountLabel({ portion: { amount: 1, unit: 'portion', label: '1 skive' } })).toBe('1 skive');
    expect(amountLabel({ portion: { amount: 330, unit: 'ml' } })).toBe('330 ml');
  });

  it('so many of a portion never reads "8 × 1 slice" (OnePlus, 31 Dec)', () => {
    const of = (amount: number, label: string, had: Partial<FoodLog> = {}) => amountLabel({ portion: { amount, unit: 'portion', label }, ...had });
    expect(of(1, '1 slice ~45 g')).toBe('1 slice ~45 g');
    expect(of(8, '1 slice ~45 g')).toBe('8 × slice (about 360 g)');
    // what was saved wins over the label
    expect(of(2, '1 slice ~45 g', { grams: 100 })).toBe('2 × slice (about 100 g)');
    expect(of(1.5, '1 dl ~40 g')).toBe('1.5 dl (about 60 g)');
    expect(of(2, '1 glass 200 ml')).toBe('2 × glass (400 ml)');
    expect(of(2, '1 serving (2 slices (33 g))')).toBe('2 × serving (66 g)');
    expect(of(2, '1 can ~110 g drained')).toBe('2 × can (about 220 g)');
    expect(of(2, '6 nuggets ~110 g')).toBe('2 × 6 nuggets ~110 g');
    expect(of(2, '1/2 grapefruit ~120 g')).toBe('2 × 1/2 grapefruit ~120 g');
  });

  it('a food kept under its Danish name is shown in the app’s language; one named by hand keeps its name', () => {
    const rows = (o: Partial<FoodLog>) => dayView([food('2026-12-06', o)], '2026-12-06').meals[0].rows[0];
    expect(rows({ name: 'Skyr, 0.2 % fedt' }).name).toBe('Skyr, 0.2 % fat');
    expect(rows({ name: 'My skyr' }).name).toBe('My skyr');
    const egg = { foodRef: 'dtu:1663', portion: { amount: 2, unit: 'portion' as const, label: '1 æg ~55 g' } };
    expect([amountLabel(egg), amountLabel(egg, 'da')]).toEqual(['2 × egg (about 110 g)', '2 × æg (ca. 110 g)']);
  });

  it('never says "at least 0": a number some food lacks is unknown until the rest adds up to something', () => {
    const fat = (...own: (number | undefined)[]) => dayView(own.map((v) => food('2026-12-06', { nutrients: { kcal: 90, ...(v === undefined ? {} : { fat: v }) } })), '2026-12-06').macros[2].figure;
    expect(figureText(fat(undefined, 0.4))).toBe('–');
    expect(fat(undefined, 12)).toMatchObject({ value: 12, gap: true });
    expect(fat(0, 0).value).toBe(0); // known to be none, not unknown
    expect(fat(0, 0).gap).toBeUndefined();
  });
});

describe('the week strip and titles', () => {
  it('starts on Monday and marks logged and complete days', () => {
    const recs = [settings, food('2026-12-02'), { id: 'dn', kind: 'dayNote', ...env('2026-12-03'), foodComplete: true } as AnyRecord];
    const w = weekStrip(recs, '2026-12-03', '2026-12-04');
    expect(w.map((d) => d.letter).join('')).toBe('MTWTFSS');
    expect(w.map((d) => d.status.slice(0, 1)).join('')).toBe('eepceee') // the week of 30 Nov;
    expect(w.filter((d) => d.future).map((d) => d.date)).toEqual([5, 6]);
  });
  it('a day you say you ate nothing on is a real zero, not unknown', () => {
    const v = dayView([settings, { id: 'dn', kind: 'dayNote', ...env('2026-12-03'), foodComplete: true } as AnyRecord], '2026-12-03');
    expect(v.status).toBe('complete');
    expect(v.kcal).toMatchObject({ value: 0, trust: 'whole' });
  });
  it('names days plainly', () => {
    expect([dayTitle('2026-12-06', '2026-12-06'), dayTitle('2026-12-05', '2026-12-06'), dayTitle('2026-12-03', '2026-12-06')]).toEqual(['Today', 'Yesterday', 'Thu 3 December']);
  });
});

describe('copying', () => {
  it('copies foods to another day as new records with the same numbers', () => {
    const a = copyFoods([food('2026-12-05')], { day: '2026-12-06', meal: 'lunch' }, { at: 5, tz: 'Europe/Copenhagen' })!;
    const r = (a.ops[0] as { record: FoodLog }).record;
    expect(r).toMatchObject({ day: '2026-12-06', meal: 'lunch', name: 'Skyr', nutrients: { kcal: 90, protein: 16 }, at: 5 });
    expect(r.id).not.toMatch(/^f\d+$/);
    expect('rev' in r || 'createdAt' in r).toBe(false);
  });
});

describe('copying a whole day', () => {
  const clockOf = (r: FoodLog) => { const c = wallClock(r.at, r.tz); return `${c.h}:${String(c.min).padStart(2, '0')}`; };
  const copied = (a: ReturnType<typeof copyDay>) => a!.ops.map((o) => (o as { record: FoodLog }).record);
  const day = [settings, food('2026-12-05'), food('2026-12-05', { ...env('2026-12-05', 19), meal: 'dinner', name: 'Chili', nutrients: { kcal: 700 } }), food('2026-12-04', { name: 'Other day' })];
  it('every meal lands in its own meal, at the time it was eaten, so what is usual for him stays right', () => {
    const a = copyDay(day, { from: '2026-12-05', to: '2026-12-08' }, { tz: 'Europe/Copenhagen' });
    expect(copied(a).map((r) => [r.day, r.meal, r.name, clockOf(r)])).toEqual([['2026-12-08', 'breakfast', 'Skyr', '8:00'], ['2026-12-08', 'dinner', 'Chili', '19:00']]);
    expect(a!.label).toBe('Copied 2 foods');
  });
  it('a snack after midnight stays on its day, also in the summer-time week', () => {
    const night = { ...settings, dayStartHour: 4 } as AnyRecord, late = food('2027-03-26', { at: Date.parse('2027-03-27T01:30:00+01:00') });
    const [r] = copied(copyDay([night, late], { from: '2027-03-26', to: '2027-03-29' }, { tz: 'Europe/Copenhagen' }));
    expect([r.day, new Date(r.at).toISOString()]).toEqual(['2027-03-29', '2027-03-29T23:30:00.000Z']);
  });
  it('nothing to copy, or onto itself: nothing happens', () => {
    expect(copyDay(day, { from: '2026-12-01', to: '2026-12-08' }, { tz: 'Europe/Copenhagen' })).toBeNull();
    expect(copyDay(day, { from: '2026-12-05', to: '2026-12-05' }, { tz: 'Europe/Copenhagen' })).toBeNull();
  });
});

describe('the amount', () => {
  const skyr = foodById('dtu:1693')!;
  const egg = foodById('dtu:1663')!;
  it('starts from what you logged last time, else a portion, else 100 g', () => {
    expect(startQty(skyr, [food('2026-12-01', { portion: { amount: 250, unit: 'g' } })])).toEqual({ amount: 250, unit: 'g' });
    const e = startQty(egg);
    expect(e.unit === 'portion' || e.amount === 100).toBe(true);
    expect(startQty({ ...skyr, portions: [] })).toEqual({ amount: 100, unit: 'g' });
    // a serving the food doesn't know any more: the logged weight, not 100 g
    expect(startQty({ ...skyr, portions: [] }, [food('2026-12-01', { portion: { amount: 1, unit: 'portion', label: '1 bar' }, grams: 55 })])).toEqual({ amount: 55, unit: 'g' });
    // an old food with no library id is matched by name, as the usual list builds it
    expect(startQty({ ...skyr, id: 'log:Old bar', portions: [] }, [food('2026-12-01', { foodRef: undefined, name: 'Old bar', portion: { amount: 55, unit: 'g' }, grams: 55 })])).toEqual({ amount: 55, unit: 'g' });
    // logged in grams, the food now per 100 ml with no density: a fresh amount it can measure, not the old grams
    expect(startQty({ ...skyr, basis: 'ml', portions: [], density: undefined }, [food('2026-12-01', { portion: { amount: 250, unit: 'g' } })])).toEqual({ amount: 100, unit: 'ml' });
  });
  it('the dial counts grams in fives and portions in halves, and the preview follows', () => {
    expect(dialFor({ amount: 150, unit: 'g' })).toMatchObject({ step: 5, min: 5 });
    const d = dialFor({ amount: 1, unit: 'portion', portionId: 'p' });
    expect([d.step, toQty(d, 2)]).toEqual([0.5, { amount: 2, unit: 'portion', portionId: 'p' }]);
    const p = preview(skyr, { amount: 200, unit: 'g' })!;
    expect(p.grams).toBe(200);
    expect(p.nutrients.kcal).toBe(Math.round(skyr.per100.kcal! * 2));
  });
});
