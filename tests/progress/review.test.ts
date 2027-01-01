import { afterEach, describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import type { WeekFocus } from '../../src/engine/model';
import { readTraining } from '../../src/progress/read';
import { didItHappen, foodWeek, pickFocus, priorities, review, reviewDue, weekResults } from '../../src/progress/review';
import { focusLine, paceLine, standoutLine, targetLine } from '../../src/progress/words';
import { goalView } from '../../src/progress/goals';
import { clock, fresh, TZ } from '../engine/helpers';
import { at, Log, plus } from './log';

const MON = '2026-10-05';
const w = (n: number) => plus(MON, n * 7);
type Tops = Record<string, [number, number]>;
const day = (tops: Tops, sets = 3) => Object.fromEntries(Object.entries(tops).map(([k, v]) => [k, Array(sets).fill(v)]));
/** Weeks of push and legs, Monday and Thursday, a little better each week. */
function steady(l: Log, weeks: number, from = 0) {
  for (let i = from; i < from + weeks; i++) {
    l.workout(w(i), day({ 'bench-press': [80 + i, 8], 'overhead-press': [50 + i, 8] }));
    l.workout(plus(w(i), 3), day({ 'back-squat': [100 + i, 8], 'seated-cable-row': [60 + i, 10] }), { name: 'Legs' });
  }
}
const eat = (l: Log, d: string, protein: number, whole = true) => {
  l.put({ kind: 'food', day: d, at: at(d, '12:00'), name: 'Food', meal: 'lunch', dataSource: 'quick', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { protein, kcal: 2000 } });
  if (whole) l.put({ kind: 'dayNote', day: d, foodComplete: true });
};
const kinds = (l: Log, from: string) => priorities(l.read(), from).map((p) => p.focus.kind);

describe('when a week is looked back on', () => {
  it('from noon on its last day and all of the next day', () => {
    const l = new Log('2026-10-11');
    l.settings();
    expect(reviewDue(l.read('2026-10-11', '09:00'))).toBeNull();
    expect(reviewDue(l.read('2026-10-11', '12:00'))).toBe(MON);
    expect(reviewDue(l.read('2026-10-12', '02:00'))).toBe(MON); // still Sunday night
    expect(reviewDue(l.read('2026-10-12', '22:00'))).toBe(MON);
    expect(reviewDue(l.read('2026-10-13', '08:00'))).toBeNull();
  });
});

describe('what to work on', () => {
  it('nothing known gives nothing to work on; a first week and a good week say keep going', () => {
    const l = new Log(plus(w(0), 6));
    expect(priorities(l.read(), MON)).toEqual([]);
    expect(review(l.read(), MON)).toMatchObject({ results: [], next: [], usual: null, goals: [], week: { kind: 'empty' } });
    steady(l, 1);
    expect(kinds(l, MON)).toEqual(['keep']);
    const good = new Log(plus(w(5), 6));
    steady(good, 6);
    expect(priorities(good.read(), w(5))).toEqual([{ focus: { week: w(6), kind: 'keep', target: 2 }, now: 2 }]);
    // one run in a week aims at what the weeks before had, and at two when there were none
    const runs = (weeks: number[]) => { const r = new Log(plus(w(5), 6)); weeks.forEach((n, i) => { for (let k = 0; k < n; k++) r.practice(plus(w(6 - weeks.length + i), k * 2), { type: 'run', durationSec: 1800 }); }); return priorities(r.read(), w(5))[0]; };
    expect(runs([3, 3, 1])).toEqual({ focus: { week: w(6), kind: 'keep', target: 3 }, now: 1 });
    expect(runs([1])).toEqual({ focus: { week: w(6), kind: 'keep', target: 2 }, now: 1 });
  });

  it('sets left, a lift that stands still and a dropped muscle', () => {
    const l = new Log(plus(w(5), 6));
    for (let i = 0; i < 6; i++) {
      l.workout(w(i), day({ 'bench-press': [80, 8], 'overhead-press': [50 + i, 8] }));
      l.workout(plus(w(i), 3), { ...day({ 'back-squat': [100 + i, 8] }), ...(i < 5 ? day({ 'seated-cable-row': [60 + i, 10] }, 4) : {}), ...(i === 5 ? { 'leg-press': [null, null, null] } : {}) });
    }
    const p = priorities(l.read(), w(5));
    expect(p.map((x) => x.focus)).toEqual([
      { week: w(6), kind: 'beat', exerciseId: 'bench-press', target: 1 },
      { week: w(6), kind: 'finishSets', target: 90 },
      { week: w(6), kind: 'muscle', muscle: 'back', target: 3 },
    ]);
    expect(p[2]).toMatchObject({ now: 0, usual: 4 });
  });

  it('a stuck lift that was swapped out of its routine, or not done for two weeks, is not next week’s work', () => {
    const stuck = (items: string[]) => {
      const l = new Log(plus(w(5), 6));
      l.put({ id: 'push', kind: 'routine', name: 'Push', order: 0, items: items.map((exerciseId, i) => ({ id: `i${i}`, exerciseId, sets: 3 })) });
      for (let i = 0; i < 6; i++) {
        l.workout(w(i), day({ 'bench-press': [80, 8], 'overhead-press': [50 + i, 8] }), { routineId: 'push' });
        l.workout(plus(w(i), 3), day({ 'back-squat': [100 + i, 8], 'seated-cable-row': [60 + i, 10] }), { name: 'Legs' });
      }
      return l;
    };
    expect(kinds(stuck(['bench-press', 'overhead-press']), w(5))).toEqual(['beat']);
    expect(kinds(stuck(['incline-db-press', 'overhead-press']), w(5))).toEqual(['keep']);
    const gone = new Log(plus(w(7), 6));
    for (let i = 0; i < 8; i++) {
      gone.workout(w(i), day({ ...(i < 6 ? { 'bench-press': [80, 8] as [number, number] } : { 'dumbbell-bench-press': [30, 8] as [number, number] }), 'overhead-press': [50 + i, 8] }));
      gone.workout(plus(w(i), 3), day({ 'back-squat': [100 + i, 8], 'seated-cable-row': [60 + i, 10] }), { name: 'Legs' });
    }
    expect(kinds(gone, w(7))).toEqual(['keep']);
  });

  it('a light week and the first week back judge no lift and no muscle', () => {
    const light = new Log(plus(w(6), 6));
    for (let i = 0; i < 6; i++) { light.workout(w(i), day({ 'bench-press': [80, 8], 'overhead-press': [50, 8] })); light.workout(plus(w(i), 3), day({ 'back-squat': [100, 8], 'seated-cable-row': [60, 10] })); }
    expect(kinds(light, w(5))).toEqual(['beat']);
    light.workout(w(6), day({ 'bench-press': [60, 8], 'overhead-press': [37.5, 8] }));
    light.workout(plus(w(6), 3), day({ 'back-squat': [75, 8] }));
    expect(kinds(light, w(6))).toEqual(['keep']);
    const back = new Log(plus(w(8), 6));
    steady(back, 5);
    back.workout(w(8), day({ 'bench-press': [70, 8] }));
    back.workout(plus(w(8), 2), day({ 'bench-press': [70, 8] }));
    expect(kinds(back, w(8))).toEqual(['keep']);
  });

  it('protein only from whole days; days with food missing ask for logging instead', () => {
    const l = new Log(plus(w(0), 6));
    l.settings({ targets: { protein: 150 } });
    for (let i = 0; i < 5; i++) eat(l, plus(MON, i), 100, false);
    expect(foodWeek(l.read(), MON)).toMatchObject({ daysLogged: 5, daysComplete: 0, proteinDays: { hit: 0, missed: 0, unknown: 7 } });
    // food on most days: nobody knows it wasn't everything, so there is nothing to ask for (Omar's own weeks, 22 Dec)
    expect(kinds(l, MON)).toEqual([]);
    const few = new Log(plus(w(0), 6));
    for (let i = 0; i < 3; i++) eat(few, plus(MON, i), 100, false);
    expect(kinds(few, MON)).toEqual(['logFood']);
    const whole = new Log(plus(w(0), 6));
    whole.settings({ targets: { protein: 150 } });
    for (let i = 0; i < 5; i++) eat(whole, plus(MON, i), i ? 100 : 148);
    expect(foodWeek(whole.read(), MON).proteinDays).toEqual({ hit: 1, missed: 4, unknown: 2 });
    expect(priorities(whole.read(), MON)[0]).toMatchObject({ focus: { kind: 'protein', target: 150 }, now: 110 });
  });
});

describe('did it happen?', () => {
  const f = (o: Partial<WeekFocus>): WeekFocus => ({ week: w(5), kind: 'keep', target: 2, ...o });
  const beat = f({ kind: 'beat', exerciseId: 'bench-press', target: 1 });

  it('yes, no, not logged, still running and can’t tell are five different answers', () => {
    const l = new Log(plus(w(5), 6));
    steady(l, 5);
    const t = () => l.read(w(6));
    expect(didItHappen(t(), f({}))).toEqual({ outcome: 'notLogged', now: 0 });
    expect(didItHappen(t(), beat).outcome).toBe('notLogged');
    expect(didItHappen(l.read(w(5)), beat).outcome).toBe('running');
    expect(didItHappen(l.read(w(4)), beat).outcome).toBe('running');
    l.workout(w(5), { 'bench-press': 'blank' });
    expect(didItHappen(t(), f({ kind: 'muscle', muscle: 'chest', target: 3 })).outcome).toBe('unknown');
    l.workout(plus(w(5), 1), { 'bench-press': [[80, 8]] });
    expect(didItHappen(t(), beat).outcome).toBe('no');
    expect(didItHappen(t(), f({})).outcome).toBe('yes');
    l.workout(plus(w(5), 2), { 'bench-press': [[90, 8]] });
    expect(didItHappen(l.read(plus(w(5), 2)), beat).outcome).toBe('yes'); // no need to wait for Sunday
  });

  it('finished sets and protein are judged when the week is over, and half-logged food never proves a no', () => {
    const l = new Log(w(1));
    l.settings({ targets: { protein: 150 } });
    l.workout(MON, { 'bench-press': [[80, 8], [80, 8], [80, 8], null] });
    const sets: WeekFocus = { week: MON, kind: 'finishSets', target: 90 }, protein: WeekFocus = { week: MON, kind: 'protein', target: 150 };
    expect(didItHappen(l.read(plus(MON, 2)), sets)).toEqual({ outcome: 'running', now: 75 });
    expect(didItHappen(l.read(), sets)).toEqual({ outcome: 'no', now: 75 });
    expect(didItHappen(l.read(), protein).outcome).toBe('notLogged');
    eat(l, MON, 80);
    expect(didItHappen(l.read(), protein).outcome).toBe('unknown'); // one day is no week
    l.records = l.records.filter((r) => r.kind !== 'food' && r.kind !== 'dayNote');
    for (let i = 0; i < 3; i++) eat(l, plus(MON, i), 90, false);
    expect(didItHappen(l.read(), protein).outcome).toBe('unknown');
    for (let i = 3; i < 7; i++) eat(l, plus(MON, i), 150);
    expect(didItHappen(l.read(), protein).outcome).toBe('yes');
  });

  it('sets nobody planned don’t hide planned ones left open; a first time and an unknown week prove nothing', () => {
    const l = new Log(w(1));
    l.workout(MON, { 'bench-press': [null, null, null], 'lat-pulldown': Array(30).fill([50, 10]) });
    for (const r of l.records) if (r.kind === 'set' && r.done) delete (r as { planned?: unknown }).planned;
    expect(didItHappen(l.read(), { week: MON, kind: 'finishSets', target: 90 })).toEqual({ outcome: 'no', now: 0 });
    expect(didItHappen(l.read(), { week: MON, kind: 'beat', exerciseId: 'lat-pulldown', target: 1 }).outcome).toBe('unknown');
    const sport = new Log(w(1));
    sport.practice(MON);
    expect(didItHappen(sport.read(), { week: MON, kind: 'muscle', muscle: 'chest', target: 6 })).toEqual({ outcome: 'notLogged' });
  });

  it('with nothing picked, last week is held against nothing', () => {
    const l = new Log(plus(w(6), 6));
    steady(l, 7);
    expect(weekResults(l.read(), w(6))).toEqual([]);
  });
  it('"log everything you eat": yes only when marked, no only when days are empty, else nobody knows', () => {
    const focus: WeekFocus = { week: MON, kind: 'logFood', target: 4 };
    const after = (marked: number, logged: number) => { const l = new Log(plus(w(1), 6)); for (let i = 0; i < logged; i++) eat(l, plus(MON, i), 100, i < marked); return didItHappen(l.read(), focus); };
    expect(after(0, 7)).toEqual({ outcome: 'unknown', now: 7 });
    expect(after(4, 7)).toEqual({ outcome: 'yes', now: 7 });
    expect(after(0, 2)).toEqual({ outcome: 'no', now: 2 });
  });
});

describe('picking what to work on', () => {
  const open: Engine[] = [];
  afterEach(() => { open.splice(0).forEach((e) => e.close()); });
  it('is kept for its week, can be changed, has Undo, and comes back in the next review', async () => {
    const c = clock(at('2026-10-11', '18:00')), { e } = await fresh({ c });
    open.push(e);
    const t = () => readTraining(e.allRecords(), { now: c.now(), tz: TZ });
    const beat: WeekFocus = { week: w(1), kind: 'beat', exerciseId: 'bench-press', target: 1 }, keep: WeekFocus = { week: w(1), kind: 'keep', target: 2 };
    await e.commit(pickFocus(t(), w(1), [{ focus: beat, text: 'Beat your best set in Bench press' }, { focus: keep, text: 'Keep going' }], 'x'));
    c.tick(86_400_000);
    expect(weekResults(t(), w(1)).map((r) => [r.focus.kind, r.outcome, r.text])).toEqual([['beat', 'running', 'Beat your best set in Bench press'], ['keep', 'running', 'Keep going']]);
    const goal: WeekFocus = { week: w(1), kind: 'protein', target: 150 };
    await e.commit(pickFocus(t(), w(1), [{ focus: goal, text: '150 g' }], 'x'));
    await e.commit(pickFocus(t(), w(1), [{ focus: { ...goal, target: 120 }, text: '120 g' }], 'x'));
    expect(weekResults(t(), w(1)).map((r) => [r.focus.target, r.text])).toEqual([[120, '120 g']]);
    await e.commit(pickFocus(t(), w(1), [{ focus: beat, text: 'Beat your best set in Bench press' }, { focus: keep, text: 'Keep going' }], 'x'));
    const changed = await e.commit(pickFocus(t(), w(1), [{ focus: keep, text: 'Keep going' }], 'x'));
    expect(changed.action!.changes).toHaveLength(1);
    expect(weekResults(t(), w(1))).toHaveLength(1);
    await e.undo(changed.action!.id);
    expect(weekResults(t(), w(1))).toHaveLength(2);
    expect(e.all('memory').find((m) => m.focus?.kind === 'beat')).toMatchObject({ topic: 'promise', scope: 'oneOff', validFrom: w(1), validUntil: plus(w(1), 6), origin: 'agreed' });
  });
});

describe('the lines', () => {
  it('read well in English and Danish', () => {
    const l = new Log('2026-10-20');
    const t = l.read(), en = { lang: 'en', unit: 'kg' } as const, da = { lang: 'da', unit: 'kg' } as const;
    const beat: WeekFocus = { week: MON, kind: 'beat', exerciseId: 'bench-press', target: 1 };
    expect(focusLine(t, beat, en)).toBe('Beat your best set in Barbell Bench Press');
    expect(focusLine(t, beat, da)).toBe('Slå dit bedste sæt i Bænkpres med stang');
    expect(focusLine(t, { week: MON, kind: 'muscle', muscle: 'back', target: 8 }, da)).toBe('Mindst 8 sæt for ryg');
    const record = (kind: 'kg' | 'e1rm' | 'duration', value: number) => ({ kind: 'record', more: 0, record: { exerciseId: 'bench-press', kind, value, previous: 1, day: MON, workoutId: 'w', setId: 's' } }) as const;
    expect(standoutLine(t, record('kg', 82.5), da)).toBe('Ny rekord i Bænkpres med stang: 82,5 kg');
    expect(standoutLine(t, record('kg', 100), { lang: 'en', unit: 'lb' })).toBe('New best in Barbell Bench Press: 220.46 lb');
    expect(standoutLine(t, record('e1rm', 107.3), en)).toBe('Your strongest set in Barbell Bench Press');
    expect(standoutLine(t, record('duration', 95), en)).toBe('New best in Barbell Bench Press: 1:35');
    // extra weight says it is extra, and a set at a weight says both numbers
    const best = (exerciseId: string, r: object) => standoutLine(t, { kind: 'record', more: 0, record: { exerciseId, day: MON, workoutId: 'w', setId: 's', ...r } } as never, en);
    expect(best('pull-up', { kind: 'kg', value: 12.5, previous: 0 })).toBe('New best in Pull-up: +12.5 kg');
    expect(best('pull-up', { kind: 'reps', value: 12, previous: 11, kg: 10 })).toBe('New best in Pull-up: 12 reps, +10 kg');
    expect(best('bench-press', { kind: 'reps', value: 17, previous: 15, kg: 60, atWeight: true })).toBe('New best in Barbell Bench Press: 60 kg × 17');
    expect(targetLine({ kind: 'again', sets: [] }, 'da')).toBe('Sidst var lettere, så tilbage til vægten fra før');
    const card = l.put({ kind: 'memory', text: 'x', topic: 'goal', scope: 'standing', validFrom: MON, lastSeen: 1, origin: 'said', goal: { metric: 'weight', target: 80, startDate: MON } } as never);
    expect(paceLine(goalView(l.read(), card), 'en')).toBe('No weigh-in yet.');
  });
});
