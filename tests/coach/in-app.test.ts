// The Coach's hands for the rest of the app (src/coach/in-app.ts): what the old Coach could, each thing on its own with one
// Undo, then through the whole conversation.
import { afterEach, describe, expect, it } from 'vitest';
import { guideFor, PAGES, pageNamed } from '../../src/coach/app-guide';
import { planDesk, planStamp, planSteps } from '../../src/coach/change-plan';
import { coachChat, type Kept } from '../../src/coach/chat';
import type { ModelReply } from '../../src/coach/coach';
import { buildFacts, renderFacts } from '../../src/coach/facts';
import { IN_APP_TOOL, inAppNote } from '../../src/coach/in-app';
import type { Ask } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import type { FoodLog, MemoryCard, Routine, Session, Settings } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { startRoutine } from '../../src/engine/training';
import { openDrafts, setsOf, tickSet } from '../../src/engine/workout';
import { addOwnFood, savedItems } from '../../src/food/items';
import { clock, fresh, TZ } from '../engine/helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
// Tuesday 22 December 2026, 18:00. Push is on Tuesdays; the last one was a week ago.
const TODAY = '2026-12-22', MON = '2026-12-21', LAST = '2026-12-15';
const at = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+01:00`);
const it1 = (id: string, exerciseId: string, more = {}) => ({ id, exerciseId, warmupSets: 0, workingSets: 3, repMin: 6, repMax: 10, restSec: 120, ...more });

async function person(o: { bare?: boolean } = {}) {
  const c = clock(at('2026-12-01', '10:00')), { e } = await fresh({ c });
  open.push(e);
  const rec = (record: Record<string, unknown>) => ({ op: 'create' as const, record: record as unknown as NewRecord });
  const food = (id: string, day: string, meal: string, name: string, grams: number, kcal: number, protein: number) => rec({ id, kind: 'food', day, at: at(day, meal === 'breakfast' ? '08:00' : '12:30'), tz: TZ, meal, name, dataSource: 'dtu', portion: { amount: grams, unit: 'g' }, grams, estimated: false, nutrients: { kcal, protein } });
  if (!o.bare) await e.commit({ type: 'setup', label: 'setup', ops: [
    rec({ id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { kcal: 2400, protein: 160 } }),
    rec({ id: 'push', kind: 'routine', name: 'Push', items: [it1('p1', 'bench-press'), it1('p2', 'lateral-raise')] }),
    rec({ id: 'legs', kind: 'routine', name: 'Legs', items: [it1('l1', 'back-squat')] }),
    rec({ id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 0: null, 1: null, 2: 'push', 3: null, 4: null, 5: null, 6: 'legs' }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: {} }),
    food('f1', MON, 'breakfast', 'Skyr naturel', 500, 315, 55), food('f2', MON, 'breakfast', 'Blueberries', 200, 114, 1.4), food('f3', TODAY, 'lunch', 'Chicken breast', 180, 297, 56),
  ] });
  const all = () => e.allRecords();
  const start = async (when: string) => {
    c.set(when.includes('T') ? Date.parse(when) : at(when, '17:00'));
    const { id, ops } = startRoutine({ routine: e.get<'routine'>('push') as Routine, records: all(), now: c.now(), day: when.slice(0, 10) });
    await e.commit({ type: 'session.start', label: 's', ops });
    return id;
  };
  const tick = async (id: string, exerciseId: string, done: { kg: number; reps: number }, minutes = 3) => {
    c.set(c.now() + minutes * 60_000);
    const set = setsOf(all(), id).find((g) => g.slot.exerciseId === exerciseId)!.sets.find((x) => !x.done)!;
    await e.commit({ type: 'set.tick', label: 't', ops: tickSet({ session: e.get<'session'>(id)!, set, done, now: c.now() }) });
  };
  if (!o.bare) {
    const id = await start(LAST);
    for (const r of [8, 8, 7]) await tick(id, 'bench-press', { kg: 80, reps: r });
    for (const r of [12, 12, 10]) await tick(id, 'lateral-raise', { kg: 10, reps: r });
    const s = planSteps(all(), [{ change: 'finish', routine: '', exercise: '', to: '', when: '' }], { today: LAST, now: c.now(), tz: TZ, lang: 'en' });
    if ('why' in s) throw new Error(s.why);
    await e.commit({ type: 'coach.change_plan', label: s.label, ops: s.ops });
  }
  c.set(at(TODAY, '18:00'));
  const state = () => JSON.stringify(all().filter((r) => !r.deleted).map(({ rev: _r, updatedAt: _u, stamp: _s, ...r }) => Object.fromEntries(Object.entries(r).sort(([a], [b]) => (a < b ? -1 : 1))) as { id: string }).sort((a, b) => (a.id < b.id ? -1 : 1)));
  const env = (lang: 'en' | 'da' = 'en') => ({ today: TODAY, now: c.now(), tz: TZ, lang });
  return { e, c, all, state, env, start, tick,
    foods: (day: string) => all().filter((r): r is FoodLog => r.kind === 'food' && !r.deleted && r.day === day).map((f) => `${f.meal} ${f.name} ${f.portion.amount}`).sort(),
    goals: () => all().filter((r): r is MemoryCard => r.kind === 'memory' && !r.deleted && r.topic === 'goal'),
    settings: () => e.get<'settings'>('settings') as Settings,
    session: (day: string) => all().find((r): r is Session => r.kind === 'session' && !r.deleted && r.day === day)! };
}
type P = Awaited<ReturnType<typeof person>>;
const st = (change: string, thing = '', to = '', when = '', told = 'yes') => ({ change, thing, to, when, told });
type St = ReturnType<typeof st>;
const said = (p: P, x: St, lang: 'en' | 'da' = 'en') => planDesk(p.all(), p.env(lang)).run(x);
/** Prepares the calls, saves what they made as one change, and checks that one Undo brings back exactly what was there. */
async function make(p: P, calls: St[], lang: 'en' | 'da' = 'en') {
  const desk = planDesk(p.all(), p.env(lang)), says = calls.map((x) => desk.run(x));
  for (const x of says) expect(x).toMatch(/^READY/u);
  const made = planSteps(p.all(), desk.steps(), p.env(lang));
  if ('why' in made) throw new Error(made.why);
  const before = p.state(), { status, action } = await p.e.commit({ type: 'coach.change_plan', label: made.label, ops: made.ops });
  expect(status).toBe('saved');
  return { says, label: made.label, undo: async () => { expect((await p.e.undo(action!.id)).status).toBe('saved'); expect(p.state()).toBe(before); } };
}

describe('food', () => {
  it('"same breakfast as yesterday" copies the whole meal to today, with what the day is then', async () => {
    const p = await person(), r = await make(p, [st('copy_food', 'breakfast', '', 'yesterday')]);
    expect(p.foods(TODAY)).toEqual(['breakfast Blueberries 200', 'breakfast Skyr naturel 500', 'lunch Chicken breast 180']);
    expect(r.label).toBe('Copied breakfast (2) to today: 429 kcal, 56 g protein');
    expect(r.says[0]).toContain('is then 726 of 2400 kcal and 112 of 160 g protein');
    await r.undo();
  });
  it('a button to copy a meal is for that meal as it was: corrected since, it is not the same one', async () => {
    const p = await person(), stamp = () => { const steps = planDesk(p.all(), p.env()); steps.run(st('copy_food', 'breakfast', '', 'yesterday')); const m = planSteps(p.all(), steps.steps(), p.env()); return 'ops' in m ? planStamp(p.all(), m.ops) : ''; }, was = stamp();
    expect(stamp()).toBe(was);
    await make(p, [st('wrong_food', 'skyr', '300 g', 'yesterday')]);
    expect(stamp()).not.toBe(was);
  });
  it('one food out of a meal, to another meal and another day', async () => {
    const p = await person(), r = await make(p, [st('move_food', 'the chicken', 'dinner yesterday')]);
    expect(p.foods(MON)).toContain('dinner Chicken breast 180'); expect(p.foods(TODAY)).toEqual([]);
    expect(r.label).toBe('Moved Chicken breast, 180 g to yesterday, dinner');
    await r.undo();
    const da = await make(p, [st('move_food', 'chicken', 'aftensmad')], 'da');
    expect(da.label).toMatch(/^Flyttede .*180 g til aftensmad$/u);
  });
  it('a food with its amount, a meal, or the whole day goes', async () => {
    const p = await person(), r = await make(p, [st('remove_food', 'skyr 500 g', '', 'yesterday')]);
    expect(p.foods(MON)).toEqual(['breakfast Blueberries 200']); expect(r.label).toBe('Removed Skyr naturel, 500 g (yesterday)');
    await r.undo();
    await make(p, [st('remove_food', 'all', '', 'yesterday')]);
    expect(p.foods(MON)).toEqual([]);
  });
  it('"my usual breakfast" is what they eat most mornings, the same as Home\'s button', async () => {
    const p = await person();
    expect(said(p, st('copy_food', 'usual breakfast'))).toContain('no breakfast is eaten often enough');
    for (const day of ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']) await make(p, [st('copy_food', 'breakfast', day, MON)]);
    const r = await make(p, [st('copy_food', 'my usual breakfast')]);
    expect(p.foods(TODAY).filter((x) => x.startsWith('breakfast'))).toEqual(['breakfast Blueberries 200', 'breakfast Skyr naturel 500']);
    await r.undo(); expect(inAppNote(p.all(), p.env())).toMatch(/^USUAL MEALS .*breakfast Skyr naturel and blueberries \(429 kcal, 56 g protein\)\.$/iu);
  });
  it('what is not there is said with what is', async () => {
    const p = await person();
    expect(said(p, st('remove_food', 'pizza'))).toContain('"pizza" is not in today\'s log. There is: Chicken breast 180 g (lunch)');
    expect(said(p, st('copy_food', 'dinner', '', 'yesterday'))).toContain('there is no dinner on yesterday');
    expect(said(p, st('move_food', 'chicken', 'next week'))).toContain('to needs a meal, a day or both');
  });
  it('"that\'s all I ate today" closes the day, and it opens again', async () => {
    const p = await person(), r = await make(p, [st('day_eaten')]);
    expect(r.label).toBe('All food for today is logged'); expect(r.says[0]).toContain('297 of 2400 kcal');
    expect(said(p, st('day_eaten'))).toContain('closed already');
    expect((await make(p, [st('day_eaten', '', 'no')], 'da')).label).toBe('Mad for i dag er åben igen');
  });
  it('a meal is saved from what stands there, or from words, and logged with one word', async () => {
    const p = await person();
    await make(p, [st('save_meal', 'My breakfast', 'breakfast', 'yesterday')]);
    expect(savedItems(p.all(), 'meal')[0]).toMatchObject({ name: 'My breakfast', parts: [{ name: 'Skyr naturel' }, { name: 'Blueberries' }] });
    const r = await make(p, [st('log_saved', 'my breakfast', 'breakfast')]);
    expect(p.foods(TODAY)).toHaveLength(3); expect(r.label).toBe('Logged My breakfast: 429 kcal, 56 g protein');
    await r.undo();
    const half = await make(p, [st('log_saved', 'my breakfast', 'half, breakfast')]);
    expect(half.label).toBe('Logged 0.5 × My breakfast: 215 kcal, 28 g protein'); expect(p.foods(TODAY)).toEqual(['breakfast Blueberries 100', 'breakfast Skyr naturel 250', 'lunch Chicken breast 180']); await half.undo();
    expect((await make(p, [st('log_saved', 'my breakfast', '2 servings, breakfast')])).label).toBe('Logged 2 × My breakfast: 858 kcal, 113 g protein');
    expect(said(p, st('log_saved', 'my breakfast', '300 g'))).toContain('say how much of the whole meal');
    const w = await make(p, [st('save_meal', 'Evening oats', 'oats 80 g, milk 200 ml')]);
    expect(w.label).toMatch(/^Saved the meal Evening oats: .*80 g.*200 ml.*kcal/u);
  });
  it('a recipe from its ingredients: per serving, saved once, changed under the same name', async () => {
    const p = await person(), r = await make(p, [st('recipe', 'Bolognese', '400 g minced beef, 100 g onion, my sauce 300 g = 180 kcal 5 protein, serves 4')]);
    expect(r.label).toMatch(/^Saved the recipe Bolognese: 4 servings of \d+ kcal, \d+ g protein$/u); expect(r.says[0]).toContain('my sauce 300 g (estimate)');
    const log = await make(p, [st('log_saved', 'bolognese', '2 servings, dinner')]);
    expect(p.foods(TODAY).filter((x) => x.startsWith('dinner'))).toEqual(['dinner Bolognese 2']); await log.undo();
    await make(p, [st('recipe', 'bolognese', '400 g minced beef, 100 g onion, serves 2')]);
    expect(savedItems(p.all(), 'recipe')).toHaveLength(1);
  });
  it('a food of their own from its label, then one bar of it', async () => {
    const twice = planDesk((await person()).all(), (await person()).env()); for (const protein of [20, 21]) twice.run(st('own_food', 'Date bar', `per 100 g: kcal 417, protein ${protein}`)); expect(twice.steps()).toHaveLength(1);
    const p = await person(), r = await make(p, [st('own_food', 'Gym bar', 'per 100 g: kcal 380, protein 33, carbs 40, fat 12, salt 0.5; bar 45 g')]);
    expect(r.label).toBe('Added your food Gym bar: 380 kcal, 33 g protein per 100 g');
    expect((await make(p, [st('log_saved', 'gym bar')])).label).toBe('Logged Gym bar, 1 bar: 171 kcal, 15 g protein');
    expect(said(p, st('log_saved', 'gym bar', '100 ml'))).toContain('say how many grams');
    expect((await make(p, [st('forget_saved', 'gym bar')])).label).toBe('Forgot Gym bar');
    expect(p.foods(TODAY)).toContain('dinner Gym bar 1');
  });
});

it('100 ml of an oil they saved is 90 g of it, and 100 g is 100 g', async () => {
  const p = await person(), oil = addOwnFood({ name: 'My oil', basis: 'g', per100: { kcal: 900 }, density: 0.9 }); if ('error' in oil) throw new Error(oil.error); await p.e.commit(oil.action);
  expect((await make(p, [st('log_saved', 'my oil', '100 ml')])).label).toContain(': 810 kcal');
  expect((await make(p, [st('log_saved', 'my oil', '100 g')])).label).toContain(': 900 kcal');
});

describe('a food that was another one', () => {
  // rice logged as dry on four lunches, weighed cooked; one of them half as much
  const rice = async (lang: 'en' | 'da' = 'en') => {
    const p = await person(), days = ['2026-12-16', '2026-12-17', '2026-12-20', TODAY];
    await p.e.commit({ type: 'import', label: 'rice', ops: days.map((day, i) => ({ op: 'create' as const, record: { id: `r${i}`, kind: 'food', day, at: at(day, '12:15'), tz: TZ, meal: 'lunch', name: 'Rice, dry', state: 'dry', dataSource: 'custom', portion: { amount: i ? 250 : 125, unit: 'g' }, grams: i ? 250 : 125, estimated: false, nutrients: { kcal: i ? 875 : 437, protein: i ? 18 : 9 } } as unknown as NewRecord })) });
    return { p, lang, kcal: () => p.all().filter((r): r is FoodLog => r.kind === 'food' && !r.deleted && r.id.startsWith('r')).map((f) => Math.round(f.nutrients.kcal!)) };
  };
  it('every log of it at once, each with its own amount, and one Undo', async () => {
    const { p, kcal } = await rice(), r = await make(p, [st('wrong_food', 'rice', 'cooked rice', 'since 2026-12-16')]);
    const now = kcal();
    expect(now).toHaveLength(4);
    for (const k of now.slice(1)) { expect(k).toBeGreaterThan(300); expect(k).toBeLessThan(450); }
    expect(now[0]).toBeCloseTo(now[1] / 2, -1);
    expect(r.label).toMatch(/^Corrected Rice, dry → .*(?:cooked|boiled|kogt).* in 4 places: 3062 → 1\d{3} kcal$/iu);
    expect(r.says[0]).toContain('4 logs from 2026-12-16 to 2026-12-22, 875 → ');
    await r.undo();
    expect(said(p, st('wrong_food', 'rice', 'cooked potatoes'))).toMatch(/Potato, boiled|Kartoffel, kogt/u);
    // all of them, without naming a day; and only the last few days
    expect(said(p, st('wrong_food', 'rice', 'cooked rice', 'every time'))).toContain('in 4 places');
    expect(said(p, st('wrong_food', 'rice', 'cooked rice', 'last 3 days'))).toContain('in 2 places');
  });
  it('one day of it, the right amount, or a food with its own numbers', async () => {
    const { p, kcal } = await rice();
    const one = await make(p, [st('wrong_food', 'rice', 'cooked rice')]);
    expect(kcal().slice(0, 3)).toEqual([437, 875, 875]); expect(one.says[0]).toContain(`The log of ${TODAY} is then`);
    await one.undo();
    const less = await make(p, [st('wrong_food', 'rice', '200 g', 'every time')]);
    expect(kcal()).toEqual([699, 700, 700, 700]); expect(less.label).toContain('Rice, dry → 200 g in 4 places');
    await less.undo();
    await make(p, [st('wrong_food', 'the rice', 'fried rice 100 g = 180 kcal 4 protein', 'since 2026-12-20')]);
    expect(kcal()).toEqual([437, 875, 450, 450]);
  });
  it('says so when it is not there, not one food, or not named', async () => {
    const { p } = await rice();
    expect(said(p, st('wrong_food', 'pasta', 'cooked pasta', 'every time'))).toMatch(/^NOT POSSIBLE.*is not in/u);
    expect(said(p, st('wrong_food', 'lunch', 'cooked rice', 'every time'))).toContain('by its name');
    expect(said(p, st('wrong_food', 'rice', '', 'every time'))).toContain('to needs the food it really was');
  });
});

describe('the open workout', () => {
  it('finish: the sets that were done and how long it was', async () => {
    const p = await person(), id = await p.start(TODAY);
    await p.tick(id, 'bench-press', { kg: 82.5, reps: 8 }); await p.tick(id, 'bench-press', { kg: 82.5, reps: 7 }); p.c.set(p.c.now() + 5 * 60_000);
    const r = await make(p, [st('finish')]);
    expect(openDrafts(p.all())).toHaveLength(0); expect(p.session(TODAY).state).toBe('finished');
    expect(r.label).toMatch(/^Finished Push \(\d+ min\)$/u); expect(r.says[0]).toContain('2 of 6 sets were done');
    await r.undo(); expect(openDrafts(p.all())).toHaveLength(1);
  });
  it('pause, go on, throw away', async () => {
    const p = await person(), id = await p.start(TODAY);
    await make(p, [st('pause')]); expect(p.session(TODAY).state).toBe('paused');
    p.c.set(p.c.now() + 60_000); await make(p, [st('resume')]); expect(p.session(TODAY).state).toBe('active');
    await p.tick(id, 'bench-press', { kg: 80, reps: 8 });
    const r = await make(p, [st('discard')]); expect(r.says[0]).toContain('1 sets that were done go with it'); expect(openDrafts(p.all())).toHaveLength(0); await r.undo();
  });
  it('the rest: more, less, over, and one of a length they say', async () => {
    const p = await person(), id = await p.start(TODAY);
    expect(said(p, st('rest', '', 'skip'))).toContain('no rest is running');
    await p.tick(id, 'bench-press', { kg: 80, reps: 8 });
    const left = () => (p.session(TODAY).rest!.endsAt - p.c.now()) / 1000;
    await make(p, [st('rest', '', '3 min')]); expect(left()).toBe(180);
    await make(p, [st('rest', '', '+30')]); expect(left()).toBe(210);
    await make(p, [st('rest', '', '-60')]); expect(left()).toBe(150);
    await make(p, [st('rest', '', '+5 seconds')]); expect(left()).toBe(155);
    for (const [says, sec] of [['1 min 30 s', 90], ['30 more seconds', 30], ['45', 45], ['4', 240], ['2,5 min', 150]] as const) { await make(p, [st('rest', '', says)]); expect([says, left()]).toEqual([says, sec]); }
    await make(p, [st('rest', '', 'skip')]); expect(p.session(TODAY).rest ?? null).toBeNull();
  });
  it('without one, it says so', async () => {
    const p = await person();
    for (const x of ['pause', 'resume', 'discard']) expect(said(p, st(x)), x).toContain('no workout is open');
    expect(said(p, st('finish'))).toContain(`The last ones: Push ${LAST}`);
  });
  it('a note stands on the exercise now and next time', async () => {
    const p = await person(), id = await p.start(TODAY);
    await make(p, [st('exercise_note', 'bench press', 'grip on the ring, slow down')]);
    expect((p.e.get<'routine'>('push') as Routine).items[0].note).toBe('grip on the ring, slow down');
    expect(setsOf(p.all(), id)[0].slot.note).toBe('grip on the ring, slow down');
    await make(p, [st('exercise_note', 'bench press')]); expect((p.e.get<'routine'>('push') as Routine).items[0].note ?? '').toBe('');
  });
  it('how it went today stands in today\'s workout only', async () => {
    const p = await person(), id = await p.start(TODAY), r = await make(p, [st('exercise_note', 'bench press', 'left shoulder felt tight', 'today')]);
    expect(setsOf(p.all(), id)[0].slot.note).toBe('left shoulder felt tight'); expect((p.e.get<'routine'>('push') as Routine).items[0].note ?? '').toBe('');
    expect(r.label).toContain('left shoulder felt tight'); await r.undo(); expect(setsOf(p.all(), id)[0].slot.note).toBeUndefined();
    await make(p, [st('exercise_note', 'bench press', 'too light', LAST)]); expect(setsOf(p.all(), p.session(LAST).id)[0].slot.note).toBe('too light');
  });
});

describe('"just give me something"', () => {
  it('a workout that stands in no plan begins, with today\'s weights from the log', async () => {
    const p = await person(), week = JSON.stringify(p.e.get('plan')), m = await make(p, [st('start', 'Quick upper', 'bench press 3x8-10, seated cable row 3x10 rest 90, dumbbell curl 2x12')]), s = openDrafts(p.all())[0];
    expect(m.label).toBe('Started Quick upper: Barbell Bench Press 3x8-10, Seated Cable Row 3x10, Dumbbell Curl 2x12');
    expect(m.says[0]).toMatch(/About \d+ min\. Today's weights, from their log: Barbell Bench Press [\d.]+ kg\. It is only for today/u);
    expect(s).toMatchObject({ name: 'Quick upper', state: 'active' }); expect(s.routineId).toBeUndefined(); expect(setsOf(p.all(), s.id).map((g) => g.sets.length)).toEqual([3, 3, 2]);
    expect(JSON.stringify(p.e.get('plan'))).toBe(week); expect(p.all().filter((r) => r.kind === 'routine' && !r.deleted)).toHaveLength(2);
    await m.undo();
  });
  it('one of their own, or an empty one; a better list takes the first one\'s place', async () => {
    const p = await person(), legs = await make(p, [st('start', 'legs')]); expect(openDrafts(p.all())[0]).toMatchObject({ name: 'Legs', routineId: 'legs' }); await legs.undo();
    // "I'm at the gym, what do I do?" got an empty workout beside a routine of their own (24 Dec)
    expect(said(p, st('start'))).toContain('a routine of theirs as thing (Push');
    const none = await make(p, [st('start', 'empty')]); expect(openDrafts(p.all())[0].name).toBe('Workout'); expect(none.label).toBe('Started an empty workout'); await none.undo();
    const d = planDesk(p.all(), p.env()); d.run(st('start', 'Quick', 'bench press 3x8')); d.run(st('start', 'Quick one', 'bench press 3x8, seated cable row 3x10')); expect(d.steps().map((x) => x.exercise)).toEqual(['Quick one']);
  });
  it('the exercises named as the thing, or beside the word empty, are still a workout (24 Dec, fifth round)', async () => {
    const p = await person(), a = await make(p, [st('start', 'leg press 3x10, lat pulldown 3x10')]);
    expect(a.label).toBe('Started Workout: Leg Press 3x10, Lat Pulldown 3x10'); await a.undo();
    const b = await make(p, [st('start', 'empty', 'leg press 3x10')]); expect(b.label).toBe('Started Workout: Leg Press 3x10'); await b.undo();
    const c = await make(p, [st('start', 'chest')]); expect(c.label).toMatch(/^Started Chest: /u); await c.undo();
    // a name with a figure in it is no list
    expect(said(p, st('start', 'Push 2'))).toContain('a routine of theirs as thing');
  });
  it('not beside an open one, not for tomorrow, and not with an exercise nobody knows', async () => {
    const p = await person(); expect(said(p, st('start', 'x', 'bench press', '2026-12-23'))).toContain('it begins right now'); expect(said(p, st('start', 'x', 'zottman thing 3x8'))).toContain('is not an exercise in the app');
    expect(said(p, st('open', 'workout'))).toContain('no workout is open');
    await p.start(TODAY); expect(said(p, st('start', 'x', 'bench press'))).toContain('Push is open'); expect(said(p, st('open', 'workout'))).toMatch(/^READY/u);
  });
});

describe('a workout that is over', () => {
  const kg = (p: P) => setsOf(p.all(), p.session(LAST).id)[0].sets.map((s) => (s.done ? `${s.done.kg}x${s.done.reps}` : '-'));
  it('one wrong set, last week', async () => {
    const p = await person(), r = await make(p, [st('fix_set', 'bench press set 2', '82.5 kg', LAST)]);
    expect(kg(p)).toEqual(['80x8', '82.5x8', '80x7']); expect(r.label).toBe('Barbell Bench Press, set 2 80 kg × 8 → 82.5 kg × 8, Push (Tuesday 15 December)');
    await r.undo(); expect(kg(p)).toEqual(['80x8', '80x8', '80x7']);
  });
  it('the last set, all of them, one that was not done, one more, one deleted', async () => {
    const p = await person();
    await make(p, [st('fix_set', 'last bench set', '9 reps')]); expect(kg(p)[2]).toBe('80x9');
    await make(p, [st('fix_set', 'all bench sets', '77.5 kg')]); expect(kg(p)).toEqual(['77.5x8', '77.5x8', '77.5x9']);
    await make(p, [st('fix_set', 'bench set 3', 'delete')]); expect(kg(p)).toEqual(['77.5x8', '77.5x8']);
    await make(p, [st('fix_set', 'bench', 'add 70x12')]); expect(kg(p)).toEqual(['77.5x8', '77.5x8', '70x12']);
    expect(said(p, st('fix_set', 'bench', '80x8'))).toContain('say which set of Barbell Bench Press');
    expect(said(p, st('fix_set', 'deadlift set 1', '80x8'))).toContain('is in no workout');
  });
  it('its name, how long, when, a note, and gone', async () => {
    const p = await person();
    await make(p, [st('fix_workout', 'push', '55 minutes', LAST)]);
    await make(p, [st('fix_workout', '', 'name Push heavy', LAST)]); await make(p, [st('fix_workout', '', 'note shoulder felt fine', LAST)]);
    expect(p.session(LAST)).toMatchObject({ name: 'Push heavy', note: 'shoulder felt fine' });
    const r = await make(p, [st('fix_workout', '', 'delete', LAST)]); expect(p.session(LAST)).toBeUndefined(); await r.undo();
  });
  it('logged as the wrong exercise', async () => {
    const p = await person(), r = await make(p, [st('wrong_exercise', 'bench press', 'dumbbell bench press', LAST)]);
    expect(setsOf(p.all(), p.session(LAST).id)[0].slot.exerciseId).toBe('db-bench-press'); await r.undo();
  });
  it('"did push like last time yesterday" writes it down with last time\'s sets', async () => {
    const p = await person(), r = await make(p, [st('same_workout', 'push', '50 minutes', 'yesterday')]);
    expect(setsOf(p.all(), p.session(MON).id)[0].sets.map((s) => s.done?.reps)).toEqual([8, 8, 7]);
    expect(r.label).toContain('Logged Push (yesterday) as last time: Barbell Bench Press 3 × 80 kg × 7'); await r.undo();
    expect(said(p, st('same_workout', 'legs'))).toContain('there is no earlier Legs to copy');
  });
  it('a planned day without training stops being asked about', async () => {
    const p = await person(); expect((await make(p, [st('not_trained')], 'da')).label).toBe('Ingen træning i dag');
  });
});

describe('goals', () => {
  it('a lift with a date: what stands now, and the pace it takes', async () => {
    const p = await person(), r = await make(p, [st('goal', '', 'bench press 100 kg x5', '2027-06-01')]);
    expect(p.goals()[0]).toMatchObject({ text: 'Barbell Bench Press 100 kg × 5', exerciseIds: ['bench-press'], goal: { metric: 'lift', target: 100, reps: 5, by: '2027-06-01' } });
    expect(r.label).toBe('Goal: Barbell Bench Press 100 kg × 5 by 1 June 2027'); expect(r.says[0]).toMatch(/It stands like this: now .* kg.*goal 100 kg for 5.*by 2027-06-01 \(161 days\).*the date asks for 0.57 kg a week/u);
    await r.undo(); expect(p.goals()).toHaveLength(0);
  });
  it('the same goal again is the same goal with a new number', async () => {
    const p = await person();
    await make(p, [st('goal', '', 'weight 80 kg', '2027-04-01')]); await make(p, [st('goal', '', 'weight 78 kg')]);
    expect(p.goals()).toHaveLength(1); expect(p.goals()[0]).toMatchObject({ text: 'Weigh 78 kg', goal: { target: 78, by: '2027-04-01' } });
    await make(p, [st('goal', 'weight', '', '2027-05-01')]); expect(p.goals()[0].goal).toMatchObject({ target: 78, by: '2027-05-01' });
  });
  it('the Coach sees on every message how each goal stands, and what was agreed', async () => {
    const p = await person();
    await make(p, [st('goal', '', 'bench press 100 kg x5', '2027-06-01')]); await make(p, [st('goal', '', '4 lifting a week')]); await make(p, [st('goal', 'bench', 'plan: bench twice a week')]);
    const facts = renderFacts(buildFacts(p.all(), { now: p.c.now(), tz: TZ }), '');
    expect(facts).toMatch(/- Barbell Bench Press 100 kg × 5: now 86.9 kg .*the date asks for 0.57 kg a week.*Agreed: bench twice a week/u); expect(facts).toMatch(/- 4 workouts a week: .*goal 4 a week/u);
  });
  it('workouts a week, reps, seconds, or only words', async () => {
    const p = await person();
    await make(p, [st('goal', '', '4 lifting a week')]); await make(p, [st('goal', '', 'pull-ups 12 reps')]); await make(p, [st('goal', '', 'plank 120 s')]); await make(p, [st('goal', 'feel strong at wrestling')]);
    expect(p.goals().map((g) => [g.goal?.metric, g.goal?.target])).toEqual([['other', 4], ['lift', 0], ['lift', 120], ['other', undefined]]);
  });
  it('what was agreed about it, reached, dropped', async () => {
    const p = await person();
    await make(p, [st('goal', '', 'bench press 100 kg x5')]); await make(p, [st('goal', 'feel lighter')]);
    await make(p, [st('goal', 'bench', 'plan: 2.5 kg more every second week')]); expect(p.goals().find((g) => g.exerciseIds)!.goal!.plan).toBe('2.5 kg more every second week');
    expect((await make(p, [st('goal', 'the bench goal', 'done')], 'da')).label).toBe('Mål nået: Barbell Bench Press 100 kg × 5');
    expect((await make(p, [st('goal', 'feel lighter', 'drop')])).label).toBe('Let the goal go: Feel lighter');
    expect(said(p, st('goal', 'marathon', 'done'))).toContain('say which goal');
  });
  it('not one that can not be: a date that has passed, a lift without a number', async () => {
    const p = await person();
    expect(said(p, st('goal', '', 'weight 80 kg', '2026-12-01'))).toContain('the date has to be after today');
    expect(said(p, st('goal', '', 'bench press 100 kg'))).toMatch(/^(?:NOT POSSIBLE: say for how many reps|READY)/u);
    expect(said(p, st('goal', '', 'weight 80 kg', 'next summer'))).toContain('YYYY-MM-DD');
  });
});

describe('a promise for the week', () => {
  const notes = (p: P) => p.all().flatMap((r) => (r.kind === 'memory' && !r.deleted && r.focus ? [`${r.text} (${r.focus.kind} ${r.focus.target}, week ${r.focus.week})`] : []));
  const facts = (p: P) => renderFacts(buildFacts(p.all(), { now: p.c.now(), tz: TZ })).split('\n').filter((l) => l.includes('[promise]') || /ended 2026/u.test(l));
  it('"I will log every day this week" is counted by the app, and the Coach sees how it goes', async () => {
    const p = await person(), r = await make(p, [st('promise', 'log food', 'every day', 'this week')]);
    // a Tuesday, and Monday has food on it
    expect(r.label).toBe('Promised: Log everything you eat on 7 days');
    expect(notes(p)).toEqual(['Log everything you eat on 7 days (logFood 7, week 2026-12-21)']);
    expect(facts(p)[0]).toMatch(/until 2026-12-27\): still running, 2 of 7$/u);
    await r.undo();
  });
  it('next week, a new number in the same go, and one said again is one', async () => {
    const p = await person(), r = await make(p, [st('promise', 'protein', '150 g', 'next week'), st('promise', 'protein', '170 g', 'next week')]);
    expect(r.label).toBe('Promised for next week: 170 g of protein a day');
    expect(notes(p)).toEqual(['170 g of protein a day (protein 170, week 2026-12-28)']);
    expect(said(p, st('promise', 'protein', '170 g', 'next week'))).toContain('they promised exactly that already');
  });
  it('sessions, sets, a muscle and a lift, in both languages; anything else is a note', async () => {
    const p = await person(), label = (x: St, lang: 'en' | 'da' = 'en') => said(p, x, lang).split('. It counts')[0];
    expect(label(st('promise', 'all my workouts'))).toBe('READY: Promised: Get all 2 planned sessions in');
    expect(label(st('promise', 'finish all my sets'))).toBe('READY: Promised: Finish the sets you planned');
    expect(label(st('promise', 'chest sets', '12'))).toBe('READY: Promised: At least 12 sets for chest');
    expect(label(st('promise', 'beat bench press', '', 'next week'))).toBe('READY: Promised for next week: Beat your best set in Barbell Bench Press');
    expect(label(st('promise', 'logge mad', '5 dage', 'næste uge'), 'da')).toBe('READY: Lovede for næste uge: Log al maden 5 dage');
    expect(said(p, st('promise', 'stop smoking'))).toContain('Anything else goes in remember');
  });
  it('a button made last week still means that week, and says it is over', async () => {
    const p = await person(), desk = planDesk(p.all(), p.env());
    desk.run(st('promise', 'sessions', '3', '', 'no'));
    expect(planSteps(p.all(), desk.steps(), { ...p.env(), today: '2026-12-29', now: at('2026-12-29') })).toEqual({ why: 'that week is over' });
  });
});

describe('settings, exercises and pages', () => {
  it('a setting by its name or by what it is called on the screen', async () => {
    const p = await person(), r = await make(p, [st('setting', 'restSeconds', '90')]);
    expect(p.settings().restDefaultSec).toBe(90); await r.undo();
    await make(p, [st('setting', 'default rest', '150')]); expect(p.settings().restDefaultSec).toBe(150);
    expect(said(p, st('setting', 'wallpaper', 'blue'))).toContain('there is no setting called "wallpaper"');
    expect(said(p, st('setting', 'goalWeightKg', '80'))).toContain('use goal');
    expect(said(p, st('setting', 'language', 'da'))).toContain('no language switch');
  });
  it('a reminder to train: at their time, at the usual one when they name none, and off again', async () => {
    const p = await person(), r = await make(p, [st('setting', 'trainAt', '19:30')]);
    expect(r.label).toBe('Reminder to train: off → 19:30');
    expect(r.says[0]).toContain('The first one comes today at 19:30: Push.');
    expect(inAppNote(p.all(), p.env())).toContain('The reminder to train comes at 19:30');
    await make(p, [st('setting', 'reminder to train', 'off')]); expect(p.settings().trainAt).toBeUndefined();
    // an hour before they usually start; it is 18:00, so today's has passed
    expect((await make(p, [st('setting', 'trainAt', 'on')])).says[0]).toContain('The first one comes Saturday at 16:00: Legs.');
    expect(said(p, st('setting', 'trainAt', 'after work'))).toContain('trainAt takes a time like 17:30');
    const bare = await person({ bare: true }); expect(said(bare, st('setting', 'trainAt', '17:00'))).toContain('Nothing is planned');
  });
  it('also in an app that has none yet', async () => {
    const p = await person({ bare: true }); await make(p, [st('setting', 'name', 'Jonas')]); expect(p.settings()).toMatchObject({ name: 'Jonas', language: expect.any(String) });
  });
  it('an exercise of their own, into the routine in the same go, the smallest jump, a copied routine', async () => {
    const p = await person(), desk = planDesk(p.all(), p.env());
    expect(desk.run(st('new_exercise', 'Tyre flip', 'shoulders, chest; barbell; reps'))).toMatch(/^READY: New exercise: Tyre flip/u);
    expect(desk.run({ change: 'add', routine: 'push', exercise: 'tyre flip', to: '3x8-10', when: '', told: 'yes' })).toMatch(/^READY: Push: \+ Tyre flip/u);
    await make(p, [st('new_exercise', 'Tyre flip', 'shoulders; barbell')]); 
    await make(p, [st('new_exercise', 'tyre flip', 'back, quads')]); await make(p, [st('new_exercise', 'tyre flip', 'name Big tyre flip')]);
    expect(p.all().find((r) => r.kind === 'exercise' && !r.deleted)).toMatchObject({ name: 'Big tyre flip', muscles: ['back', 'quads'] }); await make(p, [st('forget_exercise', 'big tyre flip')]);
    await make(p, [st('weight_jump', 'lateral raise', '1.25 kg')]); expect(p.settings().weightSteps).toEqual({ 'lateral-raise': 1.25 }); await make(p, [st('weight_jump', 'lateral raise')]); expect(p.settings().weightSteps).toEqual({});
    await make(p, [st('copy_routine', 'push', 'Push B')]); expect(p.all().some((r) => r.kind === 'routine' && r.name === 'Push B')).toBe(true);
  });
  it('knows its own app, and opens a page', () => {
    expect(guideFor('can I scan a barcode?')).toContain('scans a barcode'); expect(guideFor('hvor finder jeg indstillinger')).toContain('You, Settings');
    expect(guideFor('xyzzy').split('\n').length).toBeGreaterThan(10);
    for (const [x, page] of [['goals', 'goals'], ['Your week', 'week'], ['weekly review', 'review'], ['Indstillinger', 'settings'], ['add food', 'add_food'], ['sleep', 'sleep']]) expect(pageNamed(x), x).toBe(page);
    expect(Object.keys(PAGES).every((k) => IN_APP_TOOL.description.includes(k))).toBe(true);
  });
  it('the prompt names what the tool can be called with', async () => {
    const p = await person(); expect(inAppNote(p.all(), p.env())).toBe('');
    await make(p, [st('save_meal', 'My breakfast', 'breakfast', 'yesterday')]); await p.start(TODAY); p.c.set(p.c.now() + 10 * 60_000);
    expect(inAppNote(p.all(), p.env())).toBe('The open workout, Push: running, 10 min.\nSAVED FOOD (do_in_app log_saved): saved meals: My breakfast.');
    // "your workout shows 2580 minutes" (24 Dec)
    p.c.set(p.c.now() + 43 * 3_600_000); expect(inAppNote(p.all(), p.env())).toContain(`The open workout, Push: left open since ${TODAY}.`);
  });
});

describe('in the conversation', () => {
  function kept(): Kept { const map = new Map<string, string>(); return { get: <T>(k: string, d: T) => (map.has(k) ? (JSON.parse(map.get(k)!) as T) : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } }; }
  function talk(p: P, turns: { calls?: St[]; say: string }[]) {
    const heard: string[][] = [];
    const ask: Ask = async (_m, _req, _e, tools) => { const t = turns.shift()!; heard.push((t.calls ?? []).map((x) => tools!.plan!.run('do_in_app', x))); return { reply: { say: t.say, actions: [] } as ModelReply, usd: 0.001, ms: 5 }; };
    const chat = coachChat({ engine: () => p.e, kept: kept(), ask, lang: () => 'en', tz: () => TZ, now: p.c.now });
    return { chat, heard, tell: async (text: string) => { chat.mine(text); const r = await chat.answer(text); if (!r.ok) throw new Error(r.error); return r.msg; } };
  }
  it('a setting they ask for is set, whatever the model thinks of it; one it comes up with waits for a tap', async () => {
    const p = await person(), told = (said: string) => { const d = planDesk(p.all(), p.env(), said); d.run(st('setting', 'trainAt', '17:30', '', 'no')); return d.steps().length === 1 && d.told(); };
    for (const said of ['mind mig om at træne klokken halv seks', 'can you remind me to train at half past five', 'ok, sæt påmindelsen til halv seks']) expect(told(said), said).toBe(true);
    for (const said of ['I keep forgetting to train', 'should I get a reminder?', 'jeg glemmer altid at træne']) expect(told(said), said).toBe(false);
  });
  it('told: it is done at once, with one Undo for all of it', async () => {
    const p = await person(), t = talk(p, [{ calls: [st('copy_food', 'breakfast', '', 'yesterday'), st('day_eaten')], say: 'That puts you at 726 kcal, a light day.' }]), m = await t.tell("I had the same breakfast as yesterday, and that's all I'm eating today");
    expect(m.a!.did.map((d) => d.label)).toEqual(['Copied breakfast (2) to today: 429 kcal, 56 g protein; All food for today is logged']); expect(m.text).toContain('726');
    expect(p.foods(TODAY)).toHaveLength(3);
    await t.chat.undo(m.id, m.a!.did[0].actionId); expect(p.foods(TODAY)).toHaveLength(1);
  });
  it('a workout that began is one tap away', async () => {
    const p = await person(), t = talk(p, [{ calls: [st('start', 'Quick upper', 'bench press 3x8-10')], say: 'Bench first.' }]), m = await t.tell('at the gym now, just give me something');
    expect(m.a).toMatchObject({ open: 'workout', did: [{ label: 'Started Quick upper: Barbell Bench Press 3x8-10' }] });
  });
  it('"yeah" to its one offer is done by the phone; a second question goes to the model', async () => {
    const offer = { calls: [st('save_meal', 'Breakfast', 'breakfast', 'yesterday', 'no')], say: 'You eat that often. Want me to save it as a meal?' };
    const p = await person(), t = talk(p, [offer]); const first = await t.tell('what did I eat yesterday morning');
    expect(first.text).toBe(offer.say); // the question says by itself that nothing has changed
    const m = await t.tell('yeah go for it'); expect(m.text).toMatch(/^Did in the app: Saved the meal Breakfast/u); expect(savedItems(p.all(), 'meal')).toHaveLength(1);
    const q = await person(), two = talk(q, [{ ...offer, say: 'Did you sleep well? Want me to save it as a meal?' }, { say: 'Good to hear.' }]); await two.tell('what did I eat yesterday morning'); await two.tell('yeah');
    expect(two.heard).toHaveLength(2);
  });
  it('an idea of its own waits behind the button', async () => {
    const p = await person(), t = talk(p, [{ calls: [st('save_meal', 'Breakfast', 'breakfast', 'yesterday', 'no')], say: 'You eat that often. Should I save it as a meal?' }]), m = await t.tell('what did I eat yesterday morning');
    expect(m.a!.did).toEqual([]); expect(m.a!.offer?.label).toMatch(/^Saved the meal Breakfast/u); expect(savedItems(p.all(), 'meal')).toHaveLength(0);
    await t.chat.apply(m.id); expect(savedItems(p.all(), 'meal')).toHaveLength(1);
  });
  it('a page opens from a button under the answer, and changes nothing', async () => {
    const p = await person(), before = p.state(), t = talk(p, [{ calls: [st('how', 'where do I set a goal?'), st('open', 'goals')], say: 'Your goals are under You.' }]), m = await t.tell('where do I set a goal?');
    expect(m.a).toMatchObject({ open: 'goals', did: [] }); expect(t.heard[0][0]).toContain('You, Goals'); expect(p.state()).toBe(before);
  });
  it('what an offer rests on changed: refused, not guessed at', async () => {
    const p = await person(), d = planDesk(p.all(), p.env()); d.run(st('fix_set', 'bench set 1', '85 kg', LAST));
    const made = planSteps(p.all(), d.steps(), p.env()); if ('why' in made) throw new Error(made.why);
    const stamp = planStamp(p.all(), made.ops); await make(p, [st('fix_set', 'bench set 1', '82 kg', LAST)]);
    const now = planSteps(p.all(), d.steps(), p.env()); expect('ops' in now && planStamp(p.all(), now.ops)).not.toBe(stamp);
  });
  it('a button tapped the next day still means the day it was offered for', async () => {
    const p = await person(), d = planDesk(p.all(), p.env()); d.run(st('copy_food', 'breakfast', '', 'yesterday')); d.run(st('move_food', 'chicken', 'dinner yesterday'));
    expect(d.steps().map((s) => [s.to, s.when])).toEqual([[TODAY, MON], [`dinner yesterday ${MON}`, TODAY]]);
  });
});

// Read again for the faults Codex found beside it (24 Dec): the right one of two, the right day, the right number.
describe('never the wrong one', () => {
  it('logged twice by mistake: one of the two goes', async () => {
    const p = await person();
    await make(p, [st('copy_food', 'chicken', '', TODAY)]); expect(p.foods(TODAY)).toHaveLength(2);
    await make(p, [st('remove_food', 'chicken')]); expect(p.foods(TODAY)).toEqual(['lunch Chicken breast 180']);
  });
  it('"my usual" without a meal is asked, and a second time of the same is said', async () => {
    const p = await person();
    expect(said(p, st('copy_food', 'usual'))).toContain('say which meal');
    await make(p, [st('copy_food', 'breakfast', '', 'yesterday')]);
    expect(said(p, st('copy_food', 'breakfast', '', 'yesterday'))).toContain('a second time');
  });
  it('an hour and ten is 70 minutes, not one', async () => {
    const p = await person(), min = () => { const s = p.session(LAST); return Math.round((s.endedAt! - s.startedAt!) / 60_000); };
    for (const [to, n] of [['1 hour 10', 70], ['1.5 hours', 90], ['1 t 10 min', 70], ['55 minutes', 55]] as const) { await make(p, [st('fix_workout', 'push', to, LAST)]); expect(min(), to).toBe(n); }
    expect((await make(p, [st('same_workout', 'push', '1 hour', 'yesterday')])).label).toContain('Logged Push'); const s = p.session(MON); expect(s.durationSec ?? (s.endedAt! - s.startedAt!) / 1000).toBe(3600);
  });
  it('the workout with exactly that name, not a newer one that only begins like it', async () => {
    const p = await person();
    await make(p, [st('fix_workout', '', 'name Push heavy', LAST)]); await make(p, [st('same_workout', 'push', '', 'yesterday')]);
    expect((await make(p, [st('fix_workout', 'Push heavy', 'note good one')])).label).toContain('Tuesday 15 December');
  });
  it('the same exercise twice in one workout: the last set is in the block done last', async () => {
    const p = await person(), id = p.session(LAST).id, rec = (r: object) => ({ op: 'create' as const, record: r as NewRecord });
    await p.e.commit({ type: 'seed', label: 'seed', ops: [rec({ id: 'x2', kind: 'slot', day: LAST, at: at(LAST, '17:40'), sessionId: id, exerciseId: 'bench-press', order: 9 }), rec({ id: 'x2s', kind: 'set', day: LAST, at: at(LAST, '17:40'), sessionId: id, slotId: 'x2', order: 0, type: 'working', done: { kg: 60, reps: 15, at: at(LAST, '19:40') } })] });
    expect((await make(p, [st('fix_set', 'last bench set', '14 reps')])).label).toContain('60 kg × 15 → 60 kg × 14');
  });
  it('two goals alike: the plain one, and a number never lands on a goal about something else', async () => {
    const p = await person();
    await make(p, [st('goal', '', 'incline dumbbell press 40 kg x5')]); await make(p, [st('goal', '', 'bench press 100 kg x5')]); await make(p, [st('goal', 'Win a wrestling tournament')]);
    await make(p, [st('goal', 'wrestling', '3 sport a week')]);
    expect(p.goals().map((g) => g.text).sort()).toEqual(['Barbell Bench Press 100 kg × 5', 'Incline Dumbbell Press 40 kg × 5', 'Win a wrestling tournament', 'Wrestling']);
    expect((await make(p, [st('goal', 'bench press', 'done')])).label).toBe('Goal reached: Barbell Bench Press 100 kg × 5');
  });
  it('"I didn\'t train today" just after midnight is asked for its date, never put on the day that has just begun', async () => {
    const p = await person(); p.c.set(at(TODAY, '00:20'));
    expect(said(p, st('not_trained'))).toContain(`say the date in when: ${MON} for the day that just ended`);
    expect(said(p, st('day_eaten', '', '', 'today'))).toMatch(/^NOT POSSIBLE yet/);
    expect(said(p, st('not_trained', '', '', TODAY))).toMatch(/^READY/);
  });
});
