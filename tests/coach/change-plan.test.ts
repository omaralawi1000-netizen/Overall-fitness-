// The Coach's hands for the plan (src/coach/change-plan.ts): each change on its own, then through the whole conversation.
import { afterEach, describe, expect, it } from 'vitest';
import { CHANGE_PLAN_TOOL, PLAN_LIMITS, planDesk, planNote, planStamp, planSteps } from '../../src/coach/change-plan';
import { numbersOf, type PlanStep } from '../../src/coach/plan-words';
import { currentSlot } from '../../src/coach/own-log';
import { cardText, coachChat, type Kept } from '../../src/coach/chat';
import type { ModelReply } from '../../src/coach/coach';
import type { Ask } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import type { Routine } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { addDays } from '../../src/engine/time';
import { routineList, startRoutine } from '../../src/engine/training';
import { dayPlan } from '../../src/engine/week';
import { finishSession, runs, setsOf, tickSet } from '../../src/engine/workout';
import { clock, fresh, TZ } from '../engine/helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
// Tuesday 22 December 2026: Push. Wrestling Monday and Wednesday, Pull Thursday, Legs Saturday.
const TODAY = '2026-12-22', WED = '2026-12-23', THU = '2026-12-24', FRI = '2026-12-25', SAT = '2026-12-26', TUE2 = '2026-12-29';
const it1 = (id: string, exerciseId: string, more = {}) => ({ id, exerciseId, warmupSets: 0, workingSets: 3, repMin: 6, repMax: 10, restSec: 120, ...more });

async function person(o: { mode?: 'weekly' | 'rotation'; empty?: boolean } = {}) {
  const c = clock(Date.parse('2026-12-01T10:00:00+01:00'));
  const { e } = await fresh({ c });
  open.push(e);
  const rec = (record: Record<string, unknown>) => ({ op: 'create' as const, record: record as unknown as NewRecord });
  const mode = o.mode ?? 'weekly';
  await e.commit({ type: 'setup', label: 'setup', ops: [
    rec({ id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} }),
    ...(o.empty ? [] : [
      rec({ id: 'push', kind: 'routine', name: 'Push', items: [it1('p1', 'bench-press'), it1('p2', 'incline-db-press'), it1('p3', 'chest-fly-cable'), it1('p4', 'lateral-raise'), it1('p5', 'tricep-pushdown')] }),
      rec({ id: 'pull', kind: 'routine', name: 'Pull', items: [it1('q1', 'barbell-row'), it1('q2', 'lat-pulldown'), it1('q3', 'db-curl'), it1('q4', 'hammer-curl')] }),
      rec({ id: 'legs', kind: 'routine', name: 'Legs', items: [it1('l1', 'back-squat'), it1('l2', 'romanian-deadlift'), it1('l3', 'leg-extension')] }),
      rec({ id: 'plan', kind: 'plan', mode, weekly: mode === 'weekly' ? { 0: null, 1: null, 2: 'push', 3: null, 4: 'pull', 5: null, 6: 'legs' } : {}, rotation: { order: mode === 'rotation' ? ['push', 'pull', 'legs'] : [], pointer: 0, perWeek: 3 },
        overrides: [], cleared: [], activities: { 1: ['wrestling'], 3: ['wrestling'] }, sportTimes: { 1: { wrestling: '18:30' }, 3: { wrestling: '18:30' } } }),
    ]),
  ] });
  c.set(Date.parse(`${TODAY}T18:00:00+01:00`));
  const all = () => e.allRecords();
  const state = () => JSON.stringify(all().filter((r) => !r.deleted).map(({ rev: _r, updatedAt: _u, stamp: _s, ...r }) => r).sort((a, b) => (a.id < b.id ? -1 : 1)));
  const env = (lang: 'en' | 'da' = 'en') => ({ today: TODAY, now: c.now(), tz: TZ, lang });
  const start = async (routineId = 'push') => {
    const { id, ops } = startRoutine({ routine: e.get<'routine'>(routineId) as Routine, records: all(), now: c.now(), day: TODAY });
    await e.commit({ type: 'session.start', label: 's', ops });
    return id;
  };
  const done = async (sessionId: string, exerciseId: string, sets = 1) => {
    for (let k = 0; k < sets; k++) { const set = setsOf(all(), sessionId).find((g) => g.slot.exerciseId === exerciseId)!.sets.find((x) => !x.done)!; await e.commit({ type: 'set.tick', label: 't', ops: tickSet({ session: e.get<'session'>(sessionId)!, set, done: { kg: 60, reps: 8 }, now: c.now() }) }); }
  };
  return { e, c, all, state, env, start, done,
    names: (id = 'push') => (e.get<'routine'>(id) as Routine).items.map((i) => i.exerciseId),
    item: (exerciseId: string, id = 'push') => (e.get<'routine'>(id) as Routine).items.find((i) => i.exerciseId === exerciseId)!,
    on: (day: string) => dayPlan(all(), day, TODAY).items.map((i) => i.routine?.name ?? i.sport),
    live: (id: string) => setsOf(all(), id).map((g) => ({ x: g.slot.exerciseId, sets: g.sets.length, done: g.sets.filter((s) => s.done).length, planned: g.sets.find((s) => !s.done)?.planned })) };
}
type P = Awaited<ReturnType<typeof person>>;
const st = (change: string, o: Partial<PlanStep & { told: string }> = {}) => ({ change, routine: '', exercise: '', to: '', when: '', told: 'yes', ...o });
/** Prepares the calls, saves what they made, and checks that one Undo brings back exactly what was there. */
async function make(p: P, ...calls: ReturnType<typeof st>[]) {
  const desk = planDesk(p.all(), p.env()), says = calls.map((x) => desk.run(x));
  const made = planSteps(p.all(), desk.steps(), p.env());
  if ('why' in made) return { says, saved: false, undo: async () => {} };
  const before = p.state(), { status, action } = await p.e.commit({ type: 'coach.change_plan', label: made.label, ops: made.ops });
  expect(status).toBe('saved');
  return { says, saved: true, label: made.label, undo: async () => { expect((await p.e.undo(action!.id)).status).toBe('saved'); expect(p.state()).toBe(before); } };
}

describe('an exercise', () => {
  it('swapped every time: the sets, reps and rest stay, and one Undo brings it back', async () => {
    const p = await person(), r = await make(p, st('swap', { exercise: 'cable fly', to: 'pec deck', when: 'every time' }));
    expect(r.says[0]).toMatch(/^READY: Push: Cable Fly → Pec Deck \(every time\)\./);
    expect(p.names()).toEqual(['bench-press', 'incline-db-press', 'pec-deck', 'lateral-raise', 'tricep-pushdown']);
    expect(p.item('pec-deck')).toMatchObject({ id: 'p3', workingSets: 3, repMin: 6, repMax: 10, restSec: 120 });
    await r.undo();
  });
  it('swapped only today: that day has its own, the routine stays', async () => {
    const p = await person(), r = await make(p, st('swap', { exercise: 'cable fly', to: 'pec deck', when: 'today' }));
    expect(r.says[0]).toContain('(only today)');
    expect(p.names()).toContain('chest-fly-cable');
    expect(dayPlan(p.all(), TODAY, TODAY).items[0].routine!.items.map((i) => i.exerciseId)).toContain('pec-deck');
    expect(dayPlan(p.all(), TUE2, TODAY).items[0].routine!.items.map((i) => i.exerciseId)).toContain('chest-fly-cable');
    // for good, later the same day: today follows, but keeps what was chosen for today
    await make(p, st('swap', { exercise: 'lateral raise', to: 'cable lateral raise' }));
    expect(dayPlan(p.all(), TODAY, TODAY).items[0].routine!.items.map((i) => i.exerciseId)).toEqual(['bench-press', 'incline-db-press', 'pec-deck', 'cable-lateral-raise', 'tricep-pushdown']);
    await make(p, st('swap', { exercise: 'cable fly', to: 'dumbbell fly' }));
    expect(p.names()).toContain('db-fly');
    expect(dayPlan(p.all(), TODAY, TODAY).items[0].routine!.items.map((i) => i.exerciseId)).toContain('pec-deck');
    await r.undo().catch(() => {}); // newer changes rest on it: refused, never half undone
  });
  it('with nothing named to take its place it gets the best one', async () => {
    const p = await person(), r = await make(p, st('swap', { exercise: 'fly' }));
    expect(r.says[0]).toContain('Cable Fly → Dumbbell Fly');
  });
  it('added, taken out, given other numbers, moved up', async () => {
    const p = await person();
    await make(p, st('add', { exercise: 'face pull', routine: 'pull day', to: '3x12-15 rest 60' }));
    expect(p.item('face-pull', 'pull')).toMatchObject({ workingSets: 3, repMin: 12, repMax: 15, restSec: 60 });
    await make(p, st('remove', { exercise: 'triceps pushdown' }));
    expect(p.names()).not.toContain('tricep-pushdown');
    const r = await make(p, st('numbers', { exercise: 'squat', to: '5 sets of 5' }));
    expect(r.label).toBe('Legs: Back Squat 3x6-10 → 5x5 (every time)');
    await make(p, st('numbers', { exercise: 'all', routine: 'legs', to: '2 sets, rest 2 min' }));
    expect((p.e.get<'routine'>('legs') as Routine).items.map((i) => [i.workingSets, i.restSec])).toEqual([[2, 120], [2, 120], [2, 120]]);
    await make(p, st('order', { exercise: 'lateral raise', routine: 'push', to: '1' }));
    expect(p.names()[0]).toBe('lateral-raise');
  });
  it('counts the sets and minutes, so the model does not', async () => {
    const p = await person(), d = planDesk(p.all(), p.env());
    expect(d.run(st('numbers', { exercise: 'all', routine: 'push', to: '2 sets' }))).toContain('In all: Push 15 → 10 sets, 47 → about 32 min.');
    expect(d.run(st('swap', { exercise: 'cable fly', to: 'pec deck' }))).not.toContain('In all');
  });
  it('says what is wrong, and what can be done', async () => {
    const p = await person(), say = (x: ReturnType<typeof st>) => planDesk(p.all(), p.env()).run(x);
    expect(say(st('swap', { exercise: 'curl', to: 'preacher curl' }))).toMatch(/"curl" can be (Hammer Curl or Dumbbell Curl|Dumbbell Curl or Hammer Curl): say which/);
    expect(say(st('swap', { exercise: 'deadlift', to: 'leg curl' }))).toMatch(/^READY: Legs: Romanian Deadlift → Leg Curl/);
    expect(say(st('swap', { exercise: 'cable fly', to: 'zottman thing' }))).toMatch(/NOT POSSIBLE: "zottman thing" is not an exercise in the app/);
    expect(say(st('swap', { exercise: 'cable fly', to: 'bench press' }))).toContain('Push has Barbell Bench Press already');
    expect(say(st('swap', { exercise: 'cable fly', routine: 'arms', to: 'pec deck' }))).toContain('no routine is called "arms". There is: Legs, Pull, Push');
    expect(say(st('swap', { exercise: 'cable fly', routine: 'push', to: 'pec deck', when: WED }))).toContain(`Push is not planned on ${WED}; it is next on ${TODAY}`);
    expect(say(st('add', { exercise: 'face pull' }))).toContain('say which routine');
    expect(say(st('numbers', { exercise: 'bench', to: 'heavier' }))).toContain('to needs numbers');
    expect(say(st('dance'))).toContain('there is no change called "dance"');
    for (const x of [undefined, null, 'swap', {}, { change: 4 }]) expect(planDesk(p.all(), p.env()).run(x)).toMatch(/^NOTHING NEW/);
  });
  it('a better version of a step takes its place, and the same again says so', async () => {
    const p = await person(), d = planDesk(p.all(), p.env()), first = st('numbers', { exercise: 'bench', routine: 'push', to: '5 sets' });
    expect(d.run(first)).toMatch(/^READY/); expect(d.run(first)).toMatch(/^NOTHING NEW: you prepared exactly that already/);
    expect(d.run(st('numbers', { exercise: 'bench', routine: 'push', to: '5x5' }))).toMatch(/^READY/); expect(d.steps().map((x) => x.to)).toEqual(['5x5']);
    expect(d.run(st('numbers', { exercise: 'bench', routine: 'push', to: 'rest 180' }))).toMatch(/^READY/); expect(d.steps()).toHaveLength(2);
  });
});

describe('other gear', () => {
  it('a trip with only dumbbells: every workout on those days, in one call, and the routines stay', async () => {
    const p = await person(), r = await make(p, st('gear', { to: 'dumbbells', when: '2026-12-22 to 2027-01-04' }));
    expect(r.label).toBe('Push: Barbell Bench Press → Dumbbell Bench Press, Cable Fly → Dumbbell Fly, Triceps Pushdown → Triceps Kickback (only today and Tuesday 29 December); Pull: Barbell Row → One-arm Dumbbell Row, Lat Pulldown → Chest-supported Dumbbell Row (only Thursday 24 December and Thursday 31 December); Legs: Back Squat → Goblet Squat, Leg Extension → Walking Lunge (only Saturday 26 December and Saturday 2 January)');
    expect(p.names('pull')).toEqual(['barbell-row', 'lat-pulldown', 'db-curl', 'hammer-curl']);
    const on = (day: string) => dayPlan(p.all(), day, TODAY).items.find((i) => i.routine)!.routine!.items.map((i) => i.exerciseId);
    expect(on(THU)).toEqual(['one-arm-db-row', 'chest-supported-row', 'db-curl', 'hammer-curl']);
    expect(on('2027-01-07')).toEqual(['barbell-row', 'lat-pulldown', 'db-curl', 'hammer-curl']);
    await r.undo();
  });
  it('for good, and in the workout that is open: what is done stays', async () => {
    const p = await person(), r = await make(p, st('gear', { to: 'nothing', routine: 'pull', when: 'every time' }));
    expect(r.label).toBe('Pull: Barbell Row → Back Extension, − Lat Pulldown, − Dumbbell Curl, − Hammer Curl (every time)');
    expect(r.says[0]).toContain('In all: Pull 12 → 3 sets, 37 → about 7 min.');
    await r.undo();
    const id = await p.start(); await p.done(id, 'bench-press', 3);
    const now = await make(p, st('gear', { to: 'dumbbells', when: 'today' }));
    expect(now.label).toBe('Cable Fly → Dumbbell Fly, Triceps Pushdown → Triceps Kickback (in this workout)');
    expect(p.live(id).map((x) => x.x)).toEqual(['bench-press', 'incline-db-press', 'db-fly', 'lateral-raise', 'db-kickback']);
    await now.undo();
  });
  it('says what is missing', async () => {
    const p = await person(), say = (o: object) => planDesk(p.all(), p.env()).run(st('gear', o));
    expect(say({ to: 'dumbbells', when: 'tomorrow' })).toContain('put one on that day first');
    expect(say({ to: 'the hotel gym', when: 'today' })).toContain('to needs what is there');
    expect(say({ to: 'barbell, dumbbells, cables, machines', when: 'thursday' })).toContain('all of it can be done with that already');
  });
});

describe('the workout that is open', () => {
  it('a machine is taken: only this workout changes, with the sets still to do', async () => {
    const p = await person(), id = await p.start();
    await p.done(id, 'bench-press');
    const r = await make(p, st('swap', { exercise: 'cable fly', to: 'pec deck', when: 'today' }));
    expect(r.says[0]).toContain('Cable Fly → Pec Deck (in this workout)');
    expect(p.live(id).map((x) => x.x)).toEqual(['bench-press', 'incline-db-press', 'pec-deck', 'lateral-raise', 'tricep-pushdown']);
    expect(p.names()).toContain('chest-fly-cable');
    await r.undo();
    // one with a set done: the rest of its sets go to the new one, the done set stays where it was done
    await make(p, st('swap', { exercise: 'bench', to: 'db bench press', when: 'today' }));
    expect(p.live(id).slice(0, 2)).toMatchObject([{ x: 'bench-press', sets: 1, done: 1 }, { x: 'db-bench-press', sets: 2, done: 0 }]);
    // all its sets done: no extra set appears out of nowhere
    expect((await make(p, st('swap', { exercise: 'barbell bench', to: 'dip', when: 'today' }))).says[0]).toContain('its sets are done already');
  });
  it('for good in the middle of it changes both, unless a set is done already', async () => {
    const p = await person(), id = await p.start();
    await make(p, st('swap', { exercise: 'cable fly', to: 'pec deck', when: 'every time' }));
    expect([p.names()[2], p.live(id)[2].x]).toEqual(['pec-deck', 'pec-deck']);
    await p.done(id, 'bench-press');
    await make(p, st('swap', { exercise: 'bench', to: 'machine chest press', when: 'every time' }));
    expect([p.names()[0], p.live(id)[0].x]).toEqual(['machine-chest-press', 'bench-press']);
  });
  it('other numbers, order, one more and one less', async () => {
    const p = await person(), id = await p.start();
    await p.done(id, 'bench-press', 2);
    const r = await make(p, st('numbers', { exercise: 'incline', to: '4x5 rest 180', when: 'today' }));
    expect(r.label).toBe('Incline Dumbbell Press 3x6-10 → 4x5, rest 180 s (in this workout)');
    expect(p.live(id)[1]).toMatchObject({ sets: 4, planned: { repMin: 5, repMax: 5 } });
    expect(setsOf(p.all(), id)[1].slot.restSec).toBe(180);
    await r.undo();
    expect((await make(p, st('numbers', { exercise: 'bench', to: '1 set', when: 'today' }))).says[0]).toContain('2 sets are done already');
    await make(p, st('numbers', { exercise: 'bench', to: '2 sets', when: 'today' }));
    expect(p.live(id)[0]).toMatchObject({ sets: 2, done: 2 });
    await make(p, st('add', { exercise: 'plank', to: '2x45s', when: 'today' }));
    expect(p.live(id).at(-1)).toMatchObject({ x: 'plank', sets: 2, planned: { durationSec: 45 } });
    await make(p, st('order', { exercise: 'plank', to: '2', when: 'today' }));
    expect(p.live(id).map((x) => x.x).slice(0, 3)).toEqual(['bench-press', 'plank', 'incline-db-press']);
    await make(p, st('remove', { exercise: 'plank', when: 'today' }));
    expect(p.live(id).map((x) => x.x)).not.toContain('plank');
    expect((await make(p, st('remove', { exercise: 'bench', when: 'today' }))).says[0]).toContain('they stay');
    expect(p.names()).toHaveLength(5); // none of it touched the routine
  });
  it('is in what the model reads', async () => {
    const p = await person(), id = await p.start();
    await p.done(id, 'bench-press');
    const s = planNote(p.all(), TODAY);
    expect(s).toContain('- Push (Tuesdays): Barbell Bench Press 3x6-10');
    expect(s).toContain('OPEN WORKOUT now, Push: Barbell Bench Press (1 of 3 sets done)');
  });
});

describe('the week', () => {
  it('for good: a day, a sport, a rest day; the answer shows the days after it', async () => {
    const p = await person();
    const r = await make(p, st('move', { routine: 'pull', to: 'friday', when: 'every week' }));
    expect(r.says[0]).toMatch(/Pull is on Fridays from now on\. The next days are then: Tue 12-22 Push, Wed 12-23 wrestling 18:30, Thu 12-24 free \(was Pull\), Fri 12-25 Pull \(was free\), Sat 12-26 Legs/);
    expect([p.on(THU), p.on(FRI)]).toEqual([[], ['Pull']]);
    await r.undo();
    await make(p, st('also', { to: 'running', when: 'every friday 17:00' }));
    expect(dayPlan(p.all(), FRI, TODAY).items).toMatchObject([{ sport: 'run', time: '17:00' }]);
    await make(p, st('off', { to: 'wrestling', when: 'every wednesday' }));
    expect(p.on(WED)).toEqual([]);
    // a friend's sport, not only the ones the app knew
    await make(p, st('also', { to: 'soccer', when: 'every wednesday 19:00' }));
    expect(dayPlan(p.all(), WED, TODAY).items).toMatchObject([{ sport: 'football', time: '19:00' }]);
    await make(p, st('day', { to: 'rest', when: 'every saturday' }));
    expect(p.on(SAT)).toEqual([]);
  });
  it('a workout for one day from muscles: what they do for them, in place of that day, and only then', async () => {
    const p = await person(), r = await make(p, st('day', { to: 'chest and triceps, some shoulders', when: 'tomorrow' }));
    expect(r.label).toMatch(/^Tomorrow: Chest \+ triceps \+ shoulders\. Barbell Bench Press 3x6-10, Incline Dumbbell Press 3x6-10, Cable Fly 3x6-10, Close-grip Bench Press 3x6-10, Triceps Pushdown 3x6-10, Lateral Raise 3x6-10$/);
    expect(r.says[0]).toMatch(/About \d+ min, only for that day\. /);
    expect([p.on(WED), p.on(addDays(WED, 7)), routineList(p.all()).length]).toEqual([['Chest + triceps + shoulders', 'wrestling'], ['wrestling'], 3]);
    await r.undo();
    const t = await make(p, st('day', { to: 'back, biceps, no hammer curl', when: THU }));
    expect(t.says[0]).toContain('It takes the place of Pull, which that day then goes without');
    expect(p.on(THU)).toEqual(['Back + biceps']);
    // "no, make it arms": the first one goes, it doesn't wait behind the second
    await make(p, st('day', { to: 'arms', when: THU }));
    expect(p.on(THU)).toEqual(['Biceps + triceps']);
    expect(p.all().filter((x) => x.kind === 'routine' && !x.deleted && x.oneOff).length).toBe(1);
    expect((await make(p, st('day', { to: 'chest', when: 'every thursday' }))).says[0]).toContain('a workout for every week is a routine');
    expect((await make(p, st('day', { to: 'Fullbody Blaster', when: THU }))).says[0]).toContain('no routine is called "Fullbody Blaster"');
  });
  it('and from exercises, with a name; one that is done stays, and this comes beside it', async () => {
    const p = await person(), id = await p.start();
    await p.done(id, 'bench-press', 2);
    await p.e.commit({ type: 'x', label: 'x', ops: finishSession(p.e.get<'session'>(id)!, p.c.now()) });
    await make(p, st('day', { routine: 'Finisher', to: 'db curl 3x12, plank 3x45s', when: 'today' }));
    expect(p.on(TODAY)).toEqual(['Push', 'Finisher']);
  });
  it('once: legs today trades with the day that had them, and nothing else moves', async () => {
    const p = await person(), r = await make(p, st('day', { to: 'legs', when: 'today' }));
    expect([p.on(TODAY), p.on(SAT), p.on(TUE2)]).toEqual([['Legs'], ['Push'], ['Push']]);
    await r.undo();
    expect((await make(p, st('move', { routine: 'pull', to: 'saturday' }))).says[0]).toContain('that day has Legs already. Add one of these to when: swap, both, replace');
    await make(p, st('move', { routine: 'pull', to: 'saturday', when: 'swap' }));
    expect([p.on(THU), p.on(SAT)]).toEqual([['Legs'], ['Pull']]);
  });
  it('one that another workout was done instead of can still be moved, not next week\'s in its place (OnePlus, 24 Dec)', async () => {
    const p = await person(), id = await p.start('pull');
    await p.done(id, 'barbell-row');
    await p.e.commit({ type: 'f', label: 'f', ops: finishSession(p.e.get<'session'>(id)!, p.c.now() + 1) });
    const r = await make(p, st('move', { routine: 'push', to: 'tomorrow' }));
    expect(r.saved, r.says[0]).toBe(true);
    expect([p.on(TODAY), p.on(WED), p.on(TUE2)]).toEqual([[], ['Push', 'wrestling'], ['Push']]);
    await r.undo();
  });
  it('a whole new plan is one change: the workouts and the week, with one Undo', async () => {
    const p = await person();
    const r = await make(p, st('new', { routine: 'Upper', to: 'bench press 3x5-8, rest 180, barbell row 3x8-10, plank 3x45s' }), st('new', { routine: 'Lower', to: 'squat 3x5-8, leg curl 3x10-12' }), st('week', { to: 'monday rest, tuesday Upper, thursday Lower, saturday Upper' }));
    expect(r.says.every((x) => x.startsWith('READY'))).toBe(true);
    expect([p.on(TODAY), p.on(THU), p.on(SAT), p.on(WED)]).toEqual([['Upper'], ['Lower'], ['Upper'], ['wrestling']]);
    const upper = p.all().find((x): x is Routine => x.kind === 'routine' && x.name === 'Upper')!;
    expect(upper.items).toMatchObject([{ exerciseId: 'bench-press', repMin: 5, repMax: 8, restSec: 180 }, { exerciseId: 'barbell-row', workingSets: 3 }, { exerciseId: 'plank', targetDurationSec: 45 }]);
    await r.undo();
  });
  it('a day without its workout is asked about, never read as a rest day', async () => {
    const p = await person(), say = (to: string) => planDesk(p.all(), p.env()).run(st('week', { to }));
    expect(say('monday, thursday Push')).toContain('"monday" has no workout with it');
    expect(say('monday and thursday Push')).toMatch(/^READY/);
    expect(say('Push')).toContain('names no weekday');
  });
  it('a new user with nothing: the first plan, sports too', async () => {
    const p = await person({ empty: true });
    expect(planNote(p.all(), TODAY)).toContain('none yet');
    const r = await make(p, st('new', { routine: 'Full body', to: 'squat 3x5-8, bench 3x5-8, row 3x8-10' }), st('week', { to: 'thursday and saturday Full body' }), st('also', { to: 'wrestling', when: 'every monday and wednesday 18:30' }));
    expect(r.saved).toBe(true);
    expect([p.on(WED), p.on(THU), p.on(SAT)]).toEqual([['wrestling'], ['Full body'], ['Full body']]);
    await r.undo();
  });
  it('several changes to the week are said once, as it ends up', async () => {
    const p = await person(), r = await make(p, st('off', { to: 'wrestling', when: 'every monday and wednesday' }), st('also', { to: 'wrestling 17:00', when: 'every tuesday and thursday' }), st('move', { routine: 'pull', to: 'friday', when: 'every week' }), st('numbers', { exercise: 'squat', to: '4 sets' }));
    expect(r.label).toBe('Legs: Back Squat 3x6-10 → 4x6-10 (every time); The week is now: Push on Tuesdays, wrestling on Tuesdays and Thursdays at 17:00, Pull on Fridays and Legs on Saturdays');
    await r.undo();
  });
  it('a plan to read first is a button; "set it up" puts it in', async () => {
    const p = await person(), calls = [st('new', { routine: 'Upper', to: 'bench press 3x5-8, barbell row 3x8-10' }), st('week', { to: 'tuesday and friday Upper' })];
    const d = planDesk(p.all(), p.env(), 'make me a new plan'), says = calls.map((x) => d.run(x));
    expect(says[0]).toContain('With a week it is a plan they read first');
    expect(says[1]).toContain('becomes a button');
    expect(d.told()).toBe(false);
    for (const said of ['make me a new plan and set it up', 'lav en ny plan til mig og sæt den op']) { const g = planDesk(p.all(), p.env(), said); calls.forEach((x) => g.run(x)); expect(g.told()).toBe(true); }
    // one new workout on its day takes nothing away
    const one = planDesk(p.all(), p.env(), 'make me an upper day on fridays'); one.run(calls[0]); one.run(st('day', { to: 'Upper', when: 'every friday' }));
    expect(one.told()).toBe(true);
  });
  it('sick, and back again', async () => {
    const p = await person(), r = await make(p, st('break', { routine: 'sick', when: 'today' }));
    expect(r.label).toBe('Nothing is planned until you say you are back');
    expect(p.on(THU)).toEqual([]);
    await make(p, st('back', { when: 'thursday' }));
    expect([p.on(WED), p.on(THU)]).toEqual([[], ['Pull']]);
  });
  it('routines that go in turn: legs today, and nothing is said to be lost', async () => {
    const p = await person({ mode: 'rotation' });
    expect(planNote(p.all(), TODAY)).toContain('They go in turn, on any day. Next: Push.');
    const r = await make(p, st('day', { to: 'legs', when: 'today' }));
    expect(r.label).toBe('Legs today');
    expect((await make(p, st('day', { to: 'legs', when: 'every friday' }))).says[0]).toContain('use week to give them days');
  });
});

// what Codex found by reading the code (PR #212, 24 Dec)
describe('never something other than what was said', () => {
  const said = (p: P, ...calls: ReturnType<typeof st>[]) => { const d = planDesk(p.all(), p.env()); return calls.map((x) => d.run(x)).at(-1)!; };
  it('a day in words is that day, also when the button is tapped the day after', async () => {
    const p = await person(), d = planDesk(p.all(), p.env());
    d.run(st('numbers', { exercise: 'all', to: '4 sets', when: 'tomorrow' }));
    expect(d.steps()).toEqual([]);
    d.run(st('numbers', { exercise: 'all', to: '4 sets', when: 'today' }));
    d.run(st('swap', { exercise: 'hammer curl', when: 'thursday' }));
    d.run(st('move', { routine: 'pull', to: 'friday' }));
    d.run(st('also', { to: 'running 7:30', when: 'day after tomorrow' }));
    d.run(st('day', { to: 'rest', when: 'every tuesday' }));
    expect(d.steps().map((x) => [x.to, x.when])).toEqual([['4 sets', TODAY], [expect.stringMatching(/^[a-z-]+$/), THU], [FRI, THU], ['running 7:30', THU], ['rest', 'every tuesday']]);
    // on Wednesday "today" is not Wednesday's workout
    expect(planSteps(p.all(), d.steps().slice(0, 1), { ...p.env(), today: WED })).toEqual({ why: expect.stringContaining('day has passed') });
  });
  it('a time it can not read is asked about, never made every time', async () => {
    const p = await person(), fly = { exercise: 'cable fly', to: 'pec deck' };
    for (const when of ['yesterday', 'i går']) expect(said(p, st('swap', { ...fly, when })), when).toContain('that day has passed');
    for (const when of ['next time', 'in two weeks', 'once']) expect(said(p, st('swap', { ...fly, when })), when).toContain('no day the app can read');
    for (const when of ['i aften', 'tonight', 'this evening', 'right now']) expect(said(p, st('swap', { ...fly, when })), when).toContain('(only today)');
    for (const when of ['', 'every time', 'from now on', 'permanently', 'fremover']) expect(said(p, st('swap', { ...fly, when })), when).toContain('(every time)');
    expect(said(p, st('break', { when: 'when I travel' }))).toContain('no day the app can read');
  });
  it('a move from a day that does not have it is not a move of another one', async () => {
    const p = await person();
    expect(said(p, st('move', { routine: 'push', when: 'wednesday', to: 'friday' }))).toContain(`Push is not planned on ${WED}; it is on ${TODAY}`);
    expect(said(p, st('move', { routine: 'push', when: 'every tuesday', to: 'friday' }))).toContain('READY');
    expect(said(p, st('move', { routine: 'push', to: 'friday' }))).toContain('READY');
  });
  it('"Pull" and "Pull Day" are two routines', async () => {
    const p = await person();
    await make(p, st('new', { routine: 'Pull Day', to: 'face pull 3x15' }));
    expect(said(p, st('rename', { routine: 'Pull Day', to: 'Rear delts' }))).toContain('Pull Day → Rear delts');
    expect(said(p, st('rename', { routine: 'pull', to: 'Back' }))).toContain('Pull → Back');
    expect(said(p, st('rename', { routine: 'my pull workout', to: 'Back' }))).toContain('no routine is called');
  });
  it('a long plan is whole or refused, never cut', async () => {
    const p = await person(), ids = ['bench press', 'incline dumbbell press', 'pec deck', 'lateral raise', 'triceps pushdown', 'face pull', 'hammer curl', 'leg extension', 'leg press', 'barbell row', 'calf raise'];
    const to = ids.map((x) => `${x} 3x8-12 rest 120 2 warm-ups with a slow lowering`).join(', ');
    expect(to.length).toBeGreaterThan(600);
    const made = planSteps(p.all(), [st('new', { routine: 'All of it', to })], p.env());
    expect('ops' in made && ((made.ops[0] as { record: unknown }).record as Routine).items.map((i) => [i.restSec, i.warmupSets])).toEqual(ids.map(() => [120, 2]));
    expect(said(p, st('new', { routine: 'x', to: to.repeat(6) }))).toContain('too long');
  });
  it('"tirsdag fri" is a rest day', async () => {
    const p = await person(), r = await make(p, st('week', { to: 'mandag Push, tirsdag fri, torsdag Pull, fri Legs' }));
    expect([p.on(TUE2), p.on(THU), p.on(FRI)]).toEqual([[], ['Pull'], ['Legs']]);
    await r.undo();
    expect(said(p, st('week', { to: 'monday Push, wed and fri' }))).toContain('has no workout with it');
  });
  it('in the open workout: all of it, an add with the usual numbers, more than twelve sets, no second Pec Deck', async () => {
    const p = await person(), id = await p.start();
    await p.done(id, 'bench-press', 3);
    const all = await make(p, st('numbers', { exercise: 'all', to: '2 sets', when: 'today' }));
    expect(p.live(id).map((x) => x.sets)).toEqual([3, 2, 2, 2, 2]);
    await all.undo();
    const add = await make(p, st('add', { exercise: 'face pull', to: '3 sets', when: 'today' }));
    expect(p.live(id).at(-1)).toMatchObject({ x: 'face-pull', sets: 3 });
    await add.undo();
    expect(said(p, st('add', { exercise: 'face pull', to: '3x12 1 warm-up', when: 'today' }))).toContain('warm-ups');
    await make(p, st('add', { exercise: 'pec deck', when: 'today' }));
    await make(p, st('swap', { exercise: 'cable fly', to: 'pec deck', when: 'every time' }));
    expect(p.names()).toContain('pec-deck');
    expect(p.live(id).filter((x) => x.x === 'pec-deck')).toHaveLength(1);
  });
  it('fifteen sets stay fifteen when only the rest changes', async () => {
    const p = await person();
    await p.e.commit({ type: 't', label: 't', ops: [{ op: 'update', id: 'push', set: { items: [it1('p1', 'bench-press', { workingSets: 15 })] } }] });
    const id = await p.start(); await make(p, st('numbers', { exercise: 'bench', to: 'rest 180', when: 'today' }));
    expect(p.live(id)[0].sets).toBe(15);
  });
  it('a trip that starts in the middle of a workout changes that one too, and a button tapped a day late the days left', async () => {
    const p = await person(), id = await p.start(); await p.done(id, 'bench-press', 3);
    const trip = st('gear', { to: 'dumbbells', when: '2026-12-22 to 2026-12-27' }), r = await make(p, trip);
    expect(p.live(id).map((x) => x.x)).toEqual(['bench-press', 'incline-db-press', 'db-fly', 'lateral-raise', 'db-kickback']);
    expect(r.label).toContain('(in this workout); Pull: Barbell Row → One-arm Dumbbell Row');
    await r.undo();
    const late = planSteps(p.all(), [trip], { ...p.env(), today: WED });
    expect('label' in late && late.label).toMatch(/^Pull: /);
  });
});

describe('what a turn holds', () => {
  it('steps build on each other; one that fails leaves the others; clear empties it; the calls run out', async () => {
    const p = await person(), d = planDesk(p.all(), p.env());
    d.run(st('swap', { exercise: 'cable fly', to: 'pec deck' }));
    expect(d.run(st('numbers', { exercise: 'pec deck', to: '4 sets' }))).toMatch(/^READY: Push: Pec Deck 3x6-10 → 4x6-10/);
    expect(d.run(st('swap', { exercise: 'cable fly', to: 'dip' }))).toContain('What you prepared before stays');
    expect(d.run(st('numbers', { exercise: 'pec deck', to: '4 sets' }))).toContain('exactly that already');
    expect(d.steps()).toHaveLength(2);
    expect(d.told()).toBe(true);
    d.run(st('order', { exercise: 'pec deck', to: '1', told: 'no' }));
    expect(d.told()).toBe(false); // one of them is only a suggestion: all wait for the button
    d.run(st('clear'));
    expect([d.steps().length, d.told()]).toEqual([0, true]);
    for (let k = 0; k < PLAN_LIMITS.calls; k++) d.run(st('ideas'));
    expect(d.left()).toBe(false);
  });
  it('the stamp moves with what the change rests on, and with nothing else', async () => {
    const p = await person(), steps = [st('swap', { exercise: 'cable fly', to: 'pec deck' })];
    const stamp = () => { const m = planSteps(p.all(), steps, p.env()); return 'ops' in m ? planStamp(p.all(), m.ops) : m.why; };
    const was = stamp();
    await make(p, st('numbers', { exercise: 'squat', to: '4 sets' }));
    expect(stamp()).toBe(was);
    await make(p, st('numbers', { exercise: 'bench', to: '4 sets' }));
    expect(stamp()).not.toBe(was);
    // an exercise for the workout that is open belongs to that workout
    const id = await p.start(), add = () => { const m = planSteps(p.all(), [st('add', { exercise: 'plank', when: 'today' })], p.env()); return 'ops' in m ? planStamp(p.all(), m.ops) : m.why; };
    expect(add()).toContain(id);
    await p.e.commit({ type: 'session.finish', label: 'f', ops: finishSession(p.e.get<'session'>(id)!, p.c.now() + 1000) });
    expect(add()).not.toContain(id);
  });
  it('reads numbers the way they are written', () => {
    const n = (s: string) => numbersOf(s);
    expect(n('3x5-8 rest 180')).toEqual({ workingSets: 3, repMin: 5, repMax: 8, restSec: 180 });
    expect(n('4 sets of 8-12')).toEqual({ workingSets: 4, repMin: 8, repMax: 12 });
    // "pull-up 4xmax" became three sets of four (24 Dec)
    expect(n('4xmax')).toEqual({ workingSets: 4 }); expect(n('3 x AMRAP rest 90')).toEqual({ workingSets: 3, restSec: 90 });
    expect(n('3 × 45 s, rest 1.5 min')).toEqual({ workingSets: 3, targetDurationSec: 45, restSec: 90 });
    expect(n('3 sæt á 10, pause 2 min')).toEqual({ workingSets: 3, repMin: 10, repMax: 10, restSec: 120 });
    expect(n('5 km')).toEqual({ targetDistanceM: 5000 });
    expect(n('2 warm-ups')).toEqual({ warmupSets: 2 });
    expect(n('rest 3')).toEqual({ restSec: 180 });
    expect([n('rest 5 seconds'), n('pause 5 sekunder'), n('rest 45s'), n('rest 2:30'), n('rest 2-3 min'), n('rest 60-90')].map((x) => x.restSec)).toEqual([5, 5, 45, 150, 150, 75]);
    expect(n('rest 90 3 sets')).toEqual({ restSec: 90, workingSets: 3 });
    expect(n('3x8-10 rest 2:30')).toEqual({ workingSets: 3, repMin: 8, repMax: 10, restSec: 150 });
    expect(n('heavier please')).toEqual({});
  });
  it('the tool has no optional fields: Claude refuses the grammar otherwise', () => {
    const s = CHANGE_PLAN_TOOL.input_schema as { properties: Record<string, { type: string }>; required: string[] };
    expect(s.required).toEqual(Object.keys(s.properties));
    expect(Object.values(s.properties).every((x) => x.type === 'string')).toBe(true);
  });
  it('ideas: what they did before, and what the plan does twice or never', async () => {
    const p = await person(), d = planDesk(p.all(), p.env());
    expect(d.run(st('ideas', { exercise: 'cable fly', routine: 'push' }))).toMatch(/^In place of Cable Fly \(chest\), best first:\n- Dumbbell Fly: same movement/);
    expect(d.run(st('ideas'))).toMatch(/No routine does the same thing twice\.\nPlanned sets a week .*Nothing at all: calves, core\./);
    expect(d.steps()).toEqual([]);
  });
});

// ── the whole conversation ───────────────────────────────

const say = (s: string, actions: ModelReply['actions'] = []): ModelReply => ({ say: s, actions });
function kept(): Kept { const map = new Map<string, string>(); return { get: <T>(k: string, d: T) => (map.has(k) ? (JSON.parse(map.get(k)!) as T) : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } }; }
/** A model that calls the tool, then says something. */
function talk(p: P, turns: { calls?: ReturnType<typeof st>[]; say: string }[], lang: 'en' | 'da' = 'en') {
  const heard: { tool: string[]; tools?: Parameters<Ask>[3]; last: string }[] = [];
  const ask: Ask = async (_m, req, _e, tools) => { const t = turns.shift()!; heard.push({ tool: (t.calls ?? []).map((x) => tools!.plan!.run('change_plan', x)), tools, last: req.turns.at(-1)!.text }); return { reply: say(t.say), usd: 0.001, ms: 5 }; };
  const chat = coachChat({ engine: () => p.e, kept: kept(), ask, lang: () => lang, tz: () => TZ, now: p.c.now });
  const tell = async (text: string) => { chat.mine(text); const r = await chat.answer(text); if (!r.ok) throw new Error(r.error); return r.msg; };
  return { chat, tell, heard };
}

describe('in the conversation', () => {
  it('told to: done at once with an Undo, the words stay, nothing asked twice', async () => {
    const p = await person(), before = p.state(), t = talk(p, [{ calls: [st('swap', { exercise: 'cable fly', to: 'pec deck', when: 'every time' })], say: 'Same movement, and it is easier to load. Start light and find 10 clean reps.' }]);
    const m = await t.tell('swap cable flies for pec deck');
    expect(cardText(m)).toBe('Same movement, and it is easier to load. Start light and find 10 clean reps.');
    expect(m.a!.did).toMatchObject([{ label: 'Push: Cable Fly → Pec Deck (every time)' }]);
    expect(p.names()).toContain('pec-deck');
    expect(t.heard).toHaveLength(1);
    expect(t.heard[0].tools!.plan!.note).toContain('- Push (Tuesdays)');
    expect(await t.chat.undo(m.id, m.a!.did[0].actionId)).toBeTruthy();
    expect(p.state()).toBe(before);
  });
  it('"should I swap it?" gets an answer and a button; the button does exactly that', async () => {
    const p = await person(), before = p.state(), t = talk(p, [{ calls: [st('ideas', { exercise: 'hammer curl' }), st('swap', { exercise: 'hammer curl', to: 'face pull', routine: 'pull', told: 'no' })], say: 'Yes. You curl twice in Pull and nothing hits your rear shoulders, so I would take face pulls. Want it?' }]);
    const m = await t.tell('is it smart to swap hammer curls for something else?');
    expect(p.state()).toBe(before);
    expect(m.a!.offer).toMatchObject({ label: 'Pull: Hammer Curl → Face Pull (every time)' });
    expect(await t.chat.apply(m.id)).toBeTruthy();
    expect(p.names('pull')).toEqual(['barbell-row', 'lat-pulldown', 'db-curl', 'face-pull']);
  });
  it('a note is never the button under a question about the plan', async () => {
    const p = await person(), chat = (q: string) => coachChat({ engine: () => p.e, kept: kept(), ask: async () => ({ reply: say(q, [{ how: 'offer', name: 'remember', text: 'Shoulders are sore every week', topic: 'health' }]), usd: 0, ms: 1 }), lang: () => 'en', tz: () => TZ, now: p.c.now });
    const ask = async (q: string) => { const c = chat(q), t = 'my shoulders are sore every week, what would you change?'; c.mine(t); const r = await c.answer(t); return r.ok ? r.msg.a!.offer : r.error; };
    expect(await ask('I would take the landmine press. Want me to make the swap?')).toBeFalsy();
    expect(await ask('That is good to know. Should I remember that?')).toMatchObject({ label: expect.stringContaining('Shoulders') });
  });
  it('a question never changes anything, whatever the model claims about being told', async () => {
    const p = await person(), before = p.state(), t = talk(p, [{ calls: [st('swap', { exercise: 'cable fly', to: 'pec deck', told: 'yes' })], say: 'I would. Pec Deck is easier to push hard.' }]);
    const m = await t.tell('should I swap cable flies for pec deck?');
    expect(p.state()).toBe(before);
    expect(m.a!.offer).toBeTruthy();
  });
  it.each([['two days maybe, I play football tuesdays at 7', 1], ['jeg spiller fodbold om tirsdagen, måske træne to gange', 1], ['maybe I start with football on tuesdays', 0], ['should I play football tuesdays?', 0]] as const)('a sport of their week, "%s": %i saved at once', async (words, saved) => {
    const p = await person(), t = talk(p, [{ calls: [st('also', { to: 'football', when: 'every tuesday 19:00', told: 'yes' })], say: 'Two days fit around it.' }]), m = await t.tell(words);
    expect(m.a!.did.length).toBe(saved); expect(!!m.a!.offer).toBe(!saved);
  });
  it.each(["I'm considering swapping cable flies for pec deck", 'Jeg overvejer at skifte cable fly ud med pec deck', 'maybe pec deck is better than cable flies'])('"%s" weighs it: a button', async (words) => {
    const p = await person(), before = p.state(), t = talk(p, [{ calls: [st('swap', { exercise: 'cable fly', to: 'pec deck', told: 'yes' })], say: 'I would.' }]);
    const m = await t.tell(words);
    expect(p.state()).toBe(before);
    expect(m.a!.offer).toBeTruthy();
  });
  it.each(['yes, set it up', 'ok do the swap', 'ja tak, byt den', 'sounds good'])('"%s" is a yes to that button', async (yes) => {
    const p = await person(), t = talk(p, [{ calls: [st('swap', { exercise: 'cable fly', to: 'pec deck', told: 'no' })], say: 'I would take Pec Deck. Want it?' }, { say: 'Start light.' }]);
    await t.tell('what could I do instead of cable flies?'); await t.tell(yes);
    expect(p.names()).toContain('pec-deck');
  });
  it('"yes" to the button runs that very change, once', async () => {
    const p = await person(), t = talk(p, [{ calls: [st('swap', { exercise: 'cable fly', to: 'pec deck', told: 'no' })], say: 'I would take Pec Deck. Want it?' }, { say: 'Done. Pec Deck is in Push.' }]);
    await t.tell('what could I do instead of cable flies?');
    const m = await t.tell('yes');
    expect(m.a!.did).toHaveLength(1);
    expect(p.names().filter((x) => x === 'pec-deck')).toHaveLength(1);
  });
  it('a button from before the routine changed says no instead of guessing', async () => {
    const p = await person(), t = talk(p, [{ calls: [st('swap', { exercise: 'cable fly', to: 'pec deck', told: 'no' })], say: 'I would take Pec Deck. Want it?' }]);
    const m = await t.tell('what could I do instead of cable flies?');
    await make(p, st('remove', { exercise: 'cable fly' }));
    expect(await t.chat.apply(m.id)).toBeFalsy();
    expect(p.names()).not.toContain('pec-deck');
  });
  it('says it changed the plan without having done it: the words are taken back', async () => {
    const p = await person(), t = talk(p, [{ say: 'Done, I swapped it for Pec Deck.' }, { say: 'Done, I swapped it for Pec Deck.' }]);
    const m = await t.tell('swap cable flies for pec deck');
    expect(m.text).not.toMatch(/swapped/i);
    expect(p.names()).toContain('chest-fly-cable');
  });
  it('in Danish, with the Danish line', async () => {
    const p = await person(), t = talk(p, [{ calls: [st('swap', { exercise: 'cable fly', to: 'pec deck' })], say: 'Samme bevægelse, bare lettere at gøre tungere.' }], 'da');
    const m = await t.tell('byt cable fly ud med pec deck');
    expect(cardText(m)).toBe('Samme bevægelse, bare lettere at gøre tungere.');
    expect(m.a!.did[0].label).toMatch(/^Push: Kabelflyes → .*\(hver gang\)$/);
  });
});

describe('two exercises in turn', () => {
  const groups = (items: { exerciseId: string; supersetGroup?: string }[]) => runs(items).map((r) => r.map((i) => i.exerciseId).join('+'));
  it('in a routine: the later one moves up, for good or for one day, and apart again', async () => {
    const p = await person(), items = () => groups((p.e.get<'routine'>('push') as Routine).items);
    const r = await make(p, st('together', { exercise: 'triceps pushdown', to: 'incline dumbbell press', when: 'every time' }));
    expect(items()).toEqual(['bench-press', 'incline-db-press+tricep-pushdown', 'chest-fly-cable', 'lateral-raise']);
    expect(r.label).toContain('in turn (every time)');
    // a third goes behind the two that are in turn already
    await make(p, st('together', { exercise: 'incline dumbbell press', to: 'lateral raise', when: 'every time' }));
    expect(items()).toEqual(['bench-press', 'incline-db-press+tricep-pushdown+lateral-raise', 'chest-fly-cable']);
    await make(p, st('together', { exercise: 'triceps pushdown', to: 'apart', when: 'every time' }));
    expect(items()).toEqual(['bench-press', 'incline-db-press', 'tricep-pushdown', 'lateral-raise', 'chest-fly-cable']);
    expect(planDesk(p.all(), p.env()).run(st('together', { exercise: 'bench press', to: 'apart', when: 'every time' }))).toMatch(/^NOT POSSIBLE: it is done on its own already/);
    expect(planDesk(p.all(), p.env()).run(st('together', { exercise: 'bench press', to: 'barbell row', when: 'every time' }))).toMatch(/^NOT POSSIBLE/);
  });
  it('a new routine with a plus, and the prompt says which ones are in turn', async () => {
    const p = await person();
    await make(p, st('new', { routine: 'Arms', to: 'bench press 3x5-8 rest 180, dumbbell curl 3x10-12 + triceps pushdown 3x10-12, plank 3x45s' }));
    const arms = p.all().find((r): r is Routine => r.kind === 'routine' && r.name === 'Arms')!;
    expect(groups(arms.items)).toEqual(['bench-press', 'db-curl+tricep-pushdown', 'plank']);
    expect(planNote(p.all(), TODAY)).toContain('a plus: done in turn'); expect(planNote(p.all(), TODAY)).toMatch(/Curl 3x10-12 \+ .*Pushdown 3x10-12, Plank/);
  });
  it('in the open workout, and numbers without a name go to the one whose turn it is', async () => {
    const p = await person(), id = await p.start(), here = () => groups(setsOf(p.all(), id).map((g) => g.slot));
    await make(p, st('together', { exercise: 'bench press', to: 'lateral raise', when: 'today' }));
    expect(here()[0]).toBe('bench-press+lateral-raise');
    await p.done(id, 'bench-press');
    expect(currentSlot(p.all(), id)!.slot.exerciseId).toBe('lateral-raise');
    await p.done(id, 'lateral-raise');
    expect(currentSlot(p.all(), id)!.slot.exerciseId).toBe('bench-press');
    await make(p, st('together', { exercise: 'lateral raise', to: 'apart', when: 'today' }));
    expect(here().slice(0, 2)).toEqual(['bench-press', 'lateral-raise']);
  });
});
