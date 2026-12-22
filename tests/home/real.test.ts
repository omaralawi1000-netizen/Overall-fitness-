// The home on his own data (src/home/real.ts): what his records say, laid out for story.ts, and the story that follows.
// Thursday 17 Dec 2026 in Copenhagen (UTC+1); his plan has days, not hours.
import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { mealDay, realFacts } from '../../src/home/real';
import { honest } from '../../src/home/write';
import { home, type Facts } from '../../src/home/story';
import { Presenter } from '../../src/home/present';
import { diffDays } from '../../src/engine/time';

const TZ = 'Europe/Copenhagen';
/** story.ts minutes at Monday 14 Dec 2026 00:00 (real.ts counts from one fixed Monday). */
const W = diffDays('2026-12-14', '2024-01-01') * 1440;
const THU = W / 1440 + 3;
/** Copenhagen wall clock on a December day (UTC+1). */
const at = (d: number, h: number, m = 0) => Date.UTC(2026, 11, d, h - 1, m);
const base = (id: string, kind: string, ms: number, more: object = {}) =>
  ({ id, kind, v: 1, at: ms, tz: TZ, source: 'tap', createdAt: ms, updatedAt: ms, rev: 1, ...more }) as unknown as AnyRecord;

const settings = base('settings', 'settings', at(1, 9), {
  language: 'en', dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { protein: 160 },
});
const pull = base('r-pull', 'routine', at(1, 9), { name: 'Pull', items: Array.from({ length: 5 }, (_, i) => ({ id: `i${i}`, exerciseId: 'x', warmupSets: 0, workingSets: 3, repMin: 8, repMax: 10, restSec: 90 })) });
const legs = base('r-legs', 'routine', at(1, 9), { name: 'Legs', items: [] });
/** Weekly: Pull on Thursday, Legs on Friday, wrestling on Tuesday. */
const weekly = base('plan', 'plan', at(1, 9), {
  mode: 'weekly', weekly: { 4: 'r-pull', 5: 'r-legs' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: { 2: ['wrestling'] },
});
const food = (id: string, ms: number, meal: string, name: string, protein: number | undefined, grams = 200) =>
  base(id, 'food', ms, { name, meal, dataSource: 'custom', portion: { amount: grams, unit: 'g' }, grams, estimated: false, nutrients: protein === undefined ? { kcal: 300 } : { kcal: 300, protein } });
/** Skyr at lunch, about noon, on five of the last fourteen days. */
const skyrs = [3, 5, 8, 10, 14].map((d, i) => food(`skyr${i}`, at(d, 12, i * 5), 'lunch', 'Skyr', 20));

const story = (records: AnyRecord[], ms: number) => {
  const f = realFacts(records, ms, TZ);
  return { f, h: home({ ...f, seen: {}, visit: 'v1' } as Facts, 'en') };
};

describe('the home on his own data', () => {
  it('opens empty-handed only when there is nothing at all: then it asks for the first log', () => {
    const { f, h } = story([], at(17, 10));
    expect(f.dataDays).toBe(0);
    expect(h.story).toBe('first');
  });

  it('puts the clock on a fixed Monday: Thursday stays a Thursday, 10:00 is minute 600', () => {
    expect(realFacts([settings], at(17, 10), TZ).now).toBe(W + 3 * 1440 + 600);
  });

  it("offers today's planned workout through the day, with no time he never set", () => {
    const { f, h } = story([settings, pull, legs, weekly, food('b', at(17, 8), 'breakfast', 'Oats', 15)], at(17, 10));
    const today = f.sessions.find((s) => s.id === 'plan:2026-12-17:r-pull')!;
    expect(today).toMatchObject({ anytime: true, at: W + 3 * 1440, exercises: 5 });
    expect(h.story).toBe('before');
    expect(h.pill).toMatchObject({ title: 'Pull', detail: '5 exercises', button: 'Start' });
    expect(h.line).toBeUndefined();
    expect(h.num).toBeUndefined();
  });

  it('in a break nothing is planned and nothing is said to be missing; a sport with its time has it', () => {
    const plan = weekly as AnyRecord & { kind: 'plan' };
    const paused = { ...plan, pauses: [{ id: 'z', from: '2026-12-16', reason: 'sick' as const }] };
    expect(realFacts([settings, pull, legs, paused], at(17, 22), TZ).sessions).toEqual([]);
    const timed = { ...plan, activities: { 4: ['wrestling' as const] }, sportTimes: { 4: { wrestling: '17:30' } } };
    const s = realFacts([settings, pull, legs, timed], at(17, 10), TZ).sessions.find((x) => x.id === 'activity:2026-12-17:wrestling')!;
    expect(s).toMatchObject({ at: W + 3 * 1440 + 17 * 60 + 30 });
    expect(s.anytime).toBeUndefined();
  });

  it('a sport at 01:30 with a day that starts at 04:00 is that night, not the night before', () => {
    const late = { ...(weekly as AnyRecord & { kind: 'plan' }), weekly: {}, activities: { 4: ['wrestling' as const] }, sportTimes: { 4: { wrestling: '01:30' } } };
    const on = (ms: number, more: AnyRecord[] = []) => realFacts([settings, late, ...more], ms, TZ).sessions.filter((x) => x.id === 'activity:2026-12-17:wrestling');
    const night = W + 4 * 1440 + 90;
    expect(on(at(17, 10))).toMatchObject([{ at: night }]);
    expect(on(at(17, 10))[0].done).toBeUndefined();
    // after midnight it is still ahead, and one logged then settles it
    expect(on(at(18, 0, 30))).toMatchObject([{ at: night }]);
    expect(on(at(18, 0, 30))[0].done).toBeUndefined();
    expect(on(at(18, 3), [base('a1', 'activity', at(18, 1, 30), { type: 'wrestling', durationSec: 3600, day: '2026-12-17' })])).toMatchObject([{ at: night, done: true }]);
  });

  it('says once after 21:00 that no Pull was logged, and in the small hours only names it', () => {
    const records = [settings, pull, legs, weekly, food('b', at(17, 8), 'breakfast', 'Oats', 15)];
    expect(story(records, at(17, 21, 30)).h).toMatchObject({ story: 'missed', line: 'No Pull logged today.' });
    expect(story(records, at(17, 3)).h).toMatchObject({ story: 'quiet', line: 'Pull today.' });
  });

  it('a workout he started today settles the plan; the next one is named by its day', () => {
    const did = base('w1', 'session', at(17, 15), { name: 'Pull', state: 'finished', events: [], routineId: 'r-pull', startedAt: at(17, 15), endedAt: at(17, 16), pausedMs: 0 });
    const { f, h } = story([settings, pull, legs, weekly, did, food('b', at(17, 8), 'breakfast', 'Oats', 15)], at(17, 18));
    expect(f.sessions.find((s) => s.id.startsWith('plan:2026-12-17'))?.done).toBe(true);
    expect(f.finished).toMatchObject({ id: 'w1', endedAt: W + 3 * 1440 + 16 * 60 });
    expect(h).toMatchObject({ story: 'quiet', line: 'Legs tomorrow.' });
  });

  it('a rotation says only what is next today, never which later day', () => {
    const rotation = base('plan', 'plan', at(1, 9), { mode: 'rotation', weekly: {}, rotation: { order: ['r-pull', 'r-legs'], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: {} });
    const { f } = story([settings, pull, legs, rotation], at(17, 10));
    expect(f.sessions.map((s) => s.id)).toEqual(['plan:2026-12-17:r-pull']);
  });

  it('a practice before the day-start hour is that night: ahead at 23:00, and still there after midnight', () => {
    const late = { ...weekly, weekly: {}, activities: { 1: ['wrestling'] }, sportTimes: { 1: { wrestling: '01:00' } } } as AnyRecord;
    const monday = (ms: number) => realFacts([settings, late], ms, TZ).sessions.filter((s) => s.id.includes('2026-12-14'));
    for (const ms of [at(14, 23), at(15, 0, 30)]) expect(monday(ms), String(ms)).toMatchObject([{ at: W + 1440 + 60 }]);
    expect(monday(at(15, 0, 30))[0].done).toBeUndefined();
  });

  it('a sport day is a session of its own, settled by a logged activity', () => {
    const tue = at(15, 10);
    expect(story([settings, weekly, food('b', at(15, 8), 'breakfast', 'Oats', 15)], tue).h.pill).toMatchObject({ title: 'Wrestling', button: 'Start' });
    const done = base('a1', 'activity', at(15, 9), { type: 'wrestling', durationSec: 3600, day: '2026-12-15' });
    expect(realFacts([settings, weekly, done], tue, TZ).sessions.find((s) => s.id === 'activity:2026-12-15:wrestling')?.done).toBe(true);
  });

  it('learns a usual meal from his log: the same food, at that hour, on 4 of 14 days', () => {
    const { f, h } = story([settings, ...skyrs], at(17, 12, 10));
    expect(f.food.usual).toEqual([{ slot: 'lunch', at: 12 * 60 + 10, timesIn14Days: 5, ref: 'skyr4', meal: { name: { en: 'Skyr', da: 'Skyr' }, portion: { en: '200 g', da: '200 g' }, protein: 20 } }]);
    expect(h.story).toBe('mealNow');
    expect(h.pill).toMatchObject({ title: 'Skyr', detail: '200 g · 20 g protein', button: 'Log' });
    expect(story([settings, ...skyrs], at(17, 13, 20)).h).toMatchObject({ story: 'mealMissed', line: 'Did you eat lunch?' });
  });

  it('three times is not usual, a food without protein is never offered, and other hours do not count', () => {
    expect(realFacts([settings, ...skyrs.slice(0, 3)], at(17, 12), TZ).food.usual).toEqual([]);
    const noProtein = [3, 5, 8, 10].map((d, i) => food(`np${i}`, at(d, 12), 'lunch', 'Soup', undefined));
    expect(realFacts([settings, ...noProtein], at(17, 12), TZ).food.usual).toEqual([]);
    const spread = [3, 5, 8, 10].map((d, i) => food(`sp${i}`, at(d, 9 + i * 3), 'lunch', 'Bread', 10));
    expect(realFacts([settings, ...spread], at(17, 12), TZ).food.usual).toEqual([]);
  });

  it("today's food: known amounts are logged, a food without protein makes its meal unknown, never zero", () => {
    const f = realFacts([settings, food('b', at(17, 8), 'breakfast', 'Oats', 15.5), food('l', at(17, 12), 'lunch', 'Soup', undefined),
      food('p', at(17, 15), 'pre-workout', 'Shake', 30)], at(17, 16), TZ).food;
    expect(f).toMatchObject({ proteinGoal: 160, logged: ['breakfast', 'snack'], unknown: ['lunch'], proteinLogged: 45.5, skipped: [] });
  });

  it('without his usual meals known, an evening with only breakfast logged claims no protein gap', () => {
    const h = story([settings, food('b', at(17, 8), 'breakfast', 'Oats', 15)], at(17, 19)).h;
    expect(h.story).not.toBe('behind');
    expect(h.num).toBeUndefined();
  });

  it('with no plan and no usual meals the home is never empty: after the one question, a true thing he logged', () => {
    const did = base('w0', 'session', at(14, 17), { name: 'Push', state: 'finished', events: [], startedAt: at(14, 17), endedAt: at(14, 18), pausedMs: 0 });
    const f = realFacts([settings, did, food('l', at(17, 12), 'lunch', 'Soup', undefined)], at(17, 15), TZ);
    expect(f.lastWorkout).toEqual({ name: { en: 'Push', da: 'Push' }, endedAt: W + 18 * 60 });
    const seen = { [`ask:${THU}`]: 'v1' };
    expect(home({ ...f, seen: {}, visit: 'v1' } as Facts).line).toBe('Anything planned today?');
    expect(home({ ...f, seen, visit: 'v2' } as Facts)).toMatchObject({ story: 'quiet', line: 'Last workout: | Push, 3 days ago.' });
    const fed = realFacts([settings, did, food('b', at(17, 8), 'breakfast', 'Oats', 15)], at(17, 15), TZ);
    expect(home({ ...fed, seen, visit: 'v2' } as Facts).num).toMatchObject({ value: '15', label: 'protein logged today · goal 160 g' });
  });

  it('a day he marked complete in Food answers every meal not logged: no "Did you eat lunch?"', () => {
    const done = base('n', 'dayNote', at(17, 9), { day: '2026-12-17', foodComplete: true });
    const f = realFacts([settings, ...skyrs, food('b', at(17, 8), 'breakfast', 'Oats', 15), done], at(17, 13, 20), TZ);
    expect(f.food.skipped).toEqual(['lunch', 'dinner', 'snack']);
    expect(home({ ...f, seen: {}, visit: 'v1' } as Facts).story).not.toBe('mealMissed');
  });

  it("last night's held line ends with the day: the app left open overnight offers Friday's Legs in the morning", () => {
    const records = [settings, pull, legs, weekly, food('b', at(17, 8), 'breakfast', 'Oats', 15)];
    const p = new Presenter();
    const t0 = at(17, 21, 30);
    expect(p.show(realFacts(records, t0, TZ), 'en', 0)).toMatchObject({ story: 'missed' });
    p.show(realFacts(records, t0, TZ), 'en', 2000);
    const fri = p.show(realFacts(records, at(18, 10), TZ), 'en', 3000);
    expect(fri).toMatchObject({ story: 'before', pill: { title: 'Legs', button: 'Start' } });
  });

  it('a routine with no exercises shows its name alone: no empty second line; a blank name is called Workout', () => {
    const push = base('r-push', 'routine', at(1, 9), { name: 'Push', items: [] });
    const blank = base('r-blank', 'routine', at(1, 9), { name: '  ', items: [] });
    const plan = (id: string) => base('plan', 'plan', at(1, 9), { mode: 'weekly', weekly: { 4: id }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: {} });
    const b = food('b', at(17, 8), 'breakfast', 'Oats', 15);
    const pill = story([settings, push, plan('r-push'), b], at(17, 10)).h.pill!;
    expect(pill.title).toBe('Push');
    expect(pill.detail).toBeUndefined();
    expect(story([settings, blank, plan('r-blank'), b], at(17, 10)).h.pill).toMatchObject({ title: 'Workout' });
  });

  it("a sport day's Start opens Train: the home logs no wrestling it can't measure", () => {
    const h = story([settings, pull, legs, weekly, food('b', at(15, 8), 'breakfast', 'Oats', 15)], at(15, 10)).h;
    expect(h.pill).toMatchObject({ title: 'Wrestling', button: 'Start' });
    expect(honest(h, 'en').pill!.button).toBe('Log');
    expect(honest({ story: 'quiet' as const }, 'en')).toEqual({ story: 'quiet' });
  });

  it('a workout started at 01:00 before a 04:00 day start settles the day before, not that day', () => {
    const late = base('w3', 'session', at(18, 1), { name: 'Pull', state: 'finished', events: [], routineId: 'r-pull', startedAt: at(18, 1), endedAt: at(18, 2), pausedMs: 0 });
    const f = realFacts([settings, pull, legs, weekly, late], at(18, 10), TZ);
    expect(f.sessions.find((s) => s.id === 'plan:2026-12-18:r-legs')?.done).toBeUndefined();
  });

  it('a story shown on one Thursday comes back the next Thursday', () => {
    const next = realFacts([settings], at(24, 10), TZ).now;
    expect(Math.floor(next / 1440)).toBe(THU + 7);
    expect(Math.floor(next / 1440) % 7).toBe(3);
  });

  it('a usual 00:15 snack before his 04:00 day start belongs to the evening before: logged at 20:00, not offered at 23:45', () => {
    const snacks = [3, 5, 8, 10].map((d, i) => food(`sn${i}`, at(d + 1, 0, 15), 'snack', 'Skyr', 20));
    const f = realFacts([settings, ...snacks, food('e', at(17, 20), 'snack', 'Skyr', 20)], at(17, 23, 45), TZ);
    expect(f.food.usual[0]).toMatchObject({ slot: 'snack', at: 15 });
    expect(f.food.tomorrowSettled).toContain('snack');
    expect(home({ ...f, seen: {}, visit: 'v1' } as Facts).pill).toBeUndefined();
  });

  it('an unknown amount today keeps the day unknown even when its meal counts on the day before', () => {
    const snacks = [3, 5, 8, 10].map((d, i) => food(`sn${i}`, at(d + 1, 0, 15), 'snack', 'Skyr', 20));
    const f = realFacts([settings, ...snacks, food('l', at(17, 12), 'lunch', 'Chicken', 25), food('x', at(17, 16), 'snack', 'Cake', undefined)], at(17, 19), TZ);
    expect(f.food.unknown).toContain('snack');
    const h = home({ ...f, seen: { [`ask:${THU}`]: 'v1' }, visit: 'v2' } as Facts);
    expect(h.num).toBeUndefined();
  });

  it('counts the food day from his day-start hour: a 01:00 snack still belongs to the day before', () => {
    const f = realFacts([settings, food('n', at(18, 1), 'snack', 'Skyr', 20)], at(18, 2), TZ).food;
    expect(f.logged).toEqual(['snack']);
    expect(realFacts([settings, food('n', at(18, 1), 'snack', 'Skyr', 20)], at(18, 10), TZ).food.logged).toEqual([]);
  });

  it("tonight's usual 00:15 snack counts in today's protein even when this morning's is logged: no false gap", () => {
    const goal40 = { ...settings, targets: { protein: 40 } } as AnyRecord;
    const snacks = [3, 5, 8, 10].map((d, i) => food(`sn${i}`, at(d + 1, 0, 15), 'snack', 'Skyr', 20));
    const records = [goal40, ...snacks, food('m', at(17, 0, 15), 'snack', 'Skyr', 20), food('l', at(17, 12), 'lunch', 'Chicken', 25)];
    const f = realFacts(records, at(17, 19), TZ);
    expect(f.food.tonightToCome).toEqual(['snack']);
    expect(home({ ...f, seen: {}, visit: 'v1' } as Facts).story).not.toBe('behind');
    // without tonight's snack the same day is 15 g short
    expect(home({ ...f, food: { ...f.food, tonightToCome: [] }, seen: {}, visit: 'v1' } as Facts).story).toBe('behind');
  });

  it('a snack eaten either side of midnight is one habit', () => {
    const mid = { ...settings, dayStartHour: 0 } as AnyRecord;
    const snacks = [[3, 23, 50], [6, 23, 55], [9, 0, 5], [12, 0, 10]].map(([d, h, m], i) => food(`sm${i}`, at(d, h, m), 'snack', 'Skyr', 20));
    expect(realFacts([mid, ...snacks], at(17, 10), TZ).food.usual).toMatchObject([{ slot: 'snack', timesIn14Days: 4 }]);
  });

  it('a habit is counted in days: five snacks on one evening never hide a snack eaten at noon on four days', () => {
    const mid = { ...settings, dayStartHour: 0 } as AnyRecord;
    const noon = [3, 6, 9, 12].map((d, i) => food(`sn${i}`, at(d, 12), 'snack', 'Skyr', 20));
    const evening = [0, 5, 10, 15, 20].map((m, i) => food(`se${i}`, at(13, 20, m), 'snack', 'Skyr', 20));
    expect(realFacts([mid, ...noon, ...evening], at(17, 10), TZ).food.usual).toMatchObject([{ slot: 'snack', at: 12 * 60, timesIn14Days: 4 }]);
  });

  it('before his day-start hour no goal is claimed: the total is still the day before, the next meal may be the new day', () => {
    expect(realFacts([settings, food('e', at(17, 20), 'dinner', 'Chicken', 140)], at(18, 3, 45), TZ).food.proteinGoal).toBeUndefined();
    expect(realFacts([settings], at(18, 4, 15), TZ).food.proteinGoal).toBe(160);
  });

  it("a meal button keeps its occurrence's day: tomorrow's 00:15 snack is logged on tomorrow, today's lunch now", () => {
    const midnight = { ...settings, dayStartHour: 0 } as AnyRecord;
    const usual = [{ slot: 'snack', at: 15 }, { slot: 'lunch', at: 720 }];
    expect(mealDay([midnight], at(17, 23, 45), TZ, usual, THU + 1, 'snack')).toBe('2026-12-18');
    expect(mealDay([midnight], at(17, 11), TZ, usual, THU, 'lunch')).toBeUndefined();
    // with a 04:00 day start the same 00:15 snack after midnight still counts on today: logged now
    expect(mealDay([settings], at(17, 23, 45), TZ, usual, THU + 1, 'snack')).toBeUndefined();
  });

  describe('a workout running now', () => {
    const rows = base('x-rows', 'exercise', at(1, 9), { name: 'Rows', nameDa: 'Roning', logType: 'weightReps', equipment: [], muscles: [] });
    const w = (more: object = {}) => base('w2', 'session', at(17, 15), { name: 'Pull', state: 'active', events: [], startedAt: at(17, 15), pausedMs: 0, ...more });
    const slot = base('s1', 'slot', at(17, 15), { sessionId: 'w2', exerciseId: 'x-rows', order: 0 });
    const set = (id: string, order: number, more: object = {}) => base(id, 'set', at(17, 15), { sessionId: 'w2', slotId: 's1', order, type: 'working', planned: { kg: 62.5, reps: 8 }, ...more });

    it('resting: the time left and the next set with its load kept to the half kilo', () => {
      const records = [settings, rows, slot, set('a', 0, { done: { kg: 62.5, reps: 8, at: at(17, 15, 20) } }), set('b', 1), set('c', 2),
        w({ rest: { startedAt: at(17, 15, 20), endsAt: at(17, 15, 21, ), totalSec: 60, afterSetId: 'a' } })];
      const ms = at(17, 15, 20) + 30_000;
      const { f, h } = story(records, ms);
      expect(f.running).toMatchObject({ id: 'w2', phase: 'rest', restLeftS: 30, restAfterSetId: 'a', next: { setId: 'b', kg: 62.5, reps: 8, set: 2, of: 3 }, elapsedMin: 20 });
      expect(h.pill).toMatchObject({ title: 'Rest 0:30', detail: 'Next: Rows · 62.5 kg × 8', button: 'Skip' });
    });

    it('a bodyweight set shows its reps only; a weighed lift with no load known waits in Train', () => {
      const dips = base('x-rows', 'exercise', at(1, 9), { name: 'Dips', logType: 'bodyweightReps', equipment: [], muscles: [] });
      expect(story([settings, dips, slot, set('a', 0, { planned: { reps: 8 } }), w()], at(17, 15, 5)).h.pill)
        .toMatchObject({ title: 'Dips × 8', detail: 'Set 1 of 1', button: 'Done' });
      expect(story([settings, rows, slot, set('a', 0, { planned: { reps: 8 } }), w()], at(17, 15, 5)).h.pill)
        .toMatchObject({ title: 'Pull', button: 'End' });
    });

    it('a workout he paused says so and opens Train', () => {
      const records = [settings, rows, slot, set('a', 0), w({ state: 'paused', pausedAt: at(17, 15, 10) })];
      expect(story(records, at(17, 15, 12)).h.pill).toMatchObject({ title: 'Pull is paused', button: 'Open' });
    });

    it('resumed after a long pause: back to the set, not "paused"', () => {
      const records = [settings, rows, slot, set('a', 0), w({ pausedMs: 60 * 60000, events: [{ type: 'start', at: at(17, 15) }, { type: 'pause', at: at(17, 15, 1) }, { type: 'resume', at: at(17, 16, 1) }] })];
      expect(story(records, at(17, 16, 2)).h.pill).toMatchObject({ title: 'Rows · 62.5 kg × 8', button: 'Done' });
    });

    it('a timed exercise is never shown in reps, even with a rep range in its plan', () => {
      const plank = base('x-plank', 'exercise', at(1, 9), { name: 'Plank', logType: 'duration', equipment: [], muscles: [] });
      const ps = base('s2', 'slot', at(17, 15), { sessionId: 'w2', exerciseId: 'x-plank', order: 0 });
      const records = [settings, plank, ps, base('p', 'set', at(17, 15), { sessionId: 'w2', slotId: 's2', order: 0, type: 'working', planned: { reps: 8 } }), w()];
      expect(story(records, at(17, 15, 40)).h.pill).toMatchObject({ title: 'Pull', button: 'End' });
    });

    it('with no set to show it is simply in progress', () => {
      const records = [settings, rows, slot, set('a', 0, { planned: { durationSec: 60 } }), w()];
      expect(story(records, at(17, 15, 40)).h.pill).toMatchObject({ title: 'Pull', detail: 'In progress · 40 min', button: 'End' });
    });
  });
});
