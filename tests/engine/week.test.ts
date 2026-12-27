import { afterEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { Engine } from '../../src/engine/engine';
import type { ActivityType, AnyRecord, Plan } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { finishSession, startSession } from '../../src/engine/workout';
import {
  addExtra, caughtUp, after, didNotTrain, type DayPlan, doInstead, type Edit, firstWeek, fromThePlan, importedWeek, move, nextInRotation, notLogged, pause, type PlannedItem, type Refused, resume, routineFor, setDay, setRotation, setSport, setSportTime, setWeek, skip, swapDays, dayPlan, weekPlan, whichOne,
} from '../../src/engine/week';
import { deleteRoutine, editRoutine } from '../../src/engine/routines';
import { addDays } from '../../src/engine/time';
import { consequence } from '../../src/engine/week-words';
import { clock, fresh } from './helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });

// Monday 21 December 2026
const MON = '2026-12-21', TUE = '2026-12-22', WED = '2026-12-23', THU = '2026-12-24', FRI = '2026-12-25', SAT = '2026-12-26', SUN = '2026-12-27';
const MON2 = '2026-12-28', TUE2 = '2026-12-29', WED2 = '2026-12-30', THU2 = '2026-12-31', FRI2 = '2027-01-01';
const items = [{ id: 'i1', exerciseId: 'bench-press', warmupSets: 0, workingSets: 3, repMin: 6, repMax: 10, restSec: 120 }];
const NAMES = ['push', 'pull', 'legs', 'arms'];

/** Push Monday, Pull Wednesday, Legs Friday; wrestling Tuesday 17:00 and Thursday. `today` is the clock's day. */
async function week(today = TUE, withPlan = true) {
  // the plan was made on 1 December
  const c = clock(Date.parse('2026-12-01T10:00:00+01:00'));
  const { e } = await fresh({ c });
  open.push(e);
  await e.commit({ type: 't', label: 't', ops: [
    ...NAMES.map((id) => ({ op: 'create' as const, record: { id, kind: 'routine', name: id[0].toUpperCase() + id.slice(1), items } as NewRecord })),
    ...(withPlan ? [{ op: 'create' as const, record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 0: null, 1: 'push', 2: null, 3: 'pull', 4: null, 5: 'legs', 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 },
      overrides: [], cleared: [], activities: { 2: ['wrestling'], 4: ['wrestling'] }, sportTimes: { 2: { wrestling: '17:00' } } } as NewRecord }] : []),
  ] });
  c.set(Date.parse(`${today}T10:00:00+01:00`));
  const all = () => e.allRecords();
  const day = { today };
  /** Does it, checks that the preview said the same, and gives back an Undo that must restore the week exactly. */
  const did = async (r: Edit | Refused) => {
    if (!r.ok) throw new Error(`refused: ${r.why}`);
    const before = show(all(), day.today), preview = show(after(all(), r, day.today), day.today);
    const { action } = await e.commit({ type: r.type, label: r.label, ops: r.ops });
    expect(show(all(), day.today)).toEqual(preview);
    return async () => { expect((await e.undo(action!.id)).status).toBe('saved'); expect(show(all(), day.today)).toEqual(before); };
  };
  const train = async (on: string, routineId?: string, finish = true, at = '12:00') => {
    const now = Date.parse(`${on}T${at}:00+01:00`);
    const { id, ops } = startSession({ now, day: on, name: 'W', routineId, slots: [{ exerciseId: 'bench-press', sets: [{}] }] });
    const s = await e.commit({ type: 'session.start', label: 's', ops });
    const f = finish ? await e.commit({ type: 'session.finish', label: 'f', ops: finishSession(e.get<'session'>(id)!, now + 3_600_000) }) : s;
    return { id, action: f.action!.id };
  };
  const sport = (on: string, type: ActivityType) => e.commit({ type: 'a', label: 'a', ops: [{ op: 'create', record: { id: `a-${on}-${type}`, kind: 'activity', type, durationSec: 3600, day: on } as NewRecord }] });
  const plan = () => all().find((r): r is Plan => r.kind === 'plan' && !r.deleted)!;
  return { e, c, all, did, train, sport, plan, at: (d: string) => brief(dayPlan(all(), d, day.today)), today: day, t: day };
}
const brief = (d: DayPlan) => d.items.map((i) => `${i.routine?.id ?? i.sport}${i.time ? `@${i.time}` : ''}${i.state === 'planned' ? '' : ` ${i.state}`}`).join(' + ') || d.free!;
const show = (records: AnyRecord[], today: string) => weekPlan(records, '2026-12-14', today, 28).map((d) => `${d.day} ${d.state}: ${brief(d)}`);
const why = (r: Edit | Refused) => (r.ok ? 'ok' : r.why);

describe('reading the week', () => {
  it('says what each day has, how it went, and why a day is free', async () => {
    const w = await week(THU);
    await w.train(MON, 'push');
    await w.train(WED, 'legs');
    expect(weekPlan(w.all(), MON, THU).map((d) => `${brief(d)} / ${d.state}`)).toEqual(['push done / done', 'wrestling@17:00 notLogged / notLogged', 'pull instead / other', 'wrestling / planned', 'legs / planned', 'rest / rest', 'rest / rest']);
  });
  it('no plan at all is not a rest day', async () => {
    const w = await week(TUE, false);
    expect(dayPlan(w.all(), TUE, TUE)).toMatchObject({ state: 'none', free: 'none' });
  });
  it('weeks before the plan was made had no plan, never something missed', async () => {
    const w = await week(TUE);
    expect(weekPlan(w.all(), '2026-11-23', TUE, 9).map((d) => d.state)).toEqual([...Array(8).fill('none'), 'notLogged']);
  });
  it('a run and Pull on the same day are each done on their own', async () => {
    const w = await week(WED);
    await w.did(addExtra(w.all(), { today: WED, day: WED, sport: 'run', time: '08:00' }));
    expect(w.at(WED)).toBe('pull + run@08:00');
    await w.sport(WED, 'run');
    expect(w.at(WED)).toBe('pull + run@08:00 done');
    expect(dayPlan(w.all(), WED, WED).state).toBe('planned');
    await w.train(WED, 'pull');
    expect(w.at(WED)).toBe('pull done + run@08:00 done');
  });
  it('a workout running says so', async () => {
    const w = await week(WED);
    await w.train(WED, 'pull', false);
    expect(dayPlan(w.all(), WED, WED)).toMatchObject({ state: 'now', items: [{ state: 'now' }] });
  });
  it('a short bike ride from the watch neither fills a rest day nor does a planned one', async () => {
    const w = await week(SAT);
    const ride = (id: string, o: object) => w.e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id, kind: 'activity', type: 'cycle', day: SAT, at: Date.parse(`${SAT}T08:00:00+01:00`), hcId: id, ...o } as NewRecord }] });
    await ride('a', { durationSec: 400 });
    expect(dayPlan(w.all(), SAT, SAT)).toMatchObject({ state: 'rest', unplanned: [] });
    await ride('b', { durationSec: 3600, startAt: Date.parse(`${SAT}T09:00:00+01:00`) });
    expect(dayPlan(w.all(), SAT, SAT)).toMatchObject({ state: 'done', unplanned: ['b'] });
  });
  it('a practice typed and recorded by the watch settles one planned practice, not two (Codex)', async () => {
    const w = await week(SAT);
    const t = Date.parse(`${WED}T17:00:00+01:00`);
    const sport = (id: string, o: object) => ({ op: 'create' as const, record: { id, kind: 'activity', type: 'wrestling', day: WED, at: t, ...o } as NewRecord });
    await w.e.commit({ type: 't', label: 't', ops: [sport('typed', {}), sport('watch', { startAt: t, durationSec: 5400, hcId: 'h1' })] });
    // Tuesday and Thursday were planned; he went once, on Wednesday
    expect(notLogged(w.all(), SAT).filter((i) => i.sport && i.day >= MON).map((i) => i.day)).toEqual([TUE]);
    // two typed ones are two practices
    await w.e.commit({ type: 't', label: 't', ops: [sport('second', {})] });
    expect(notLogged(w.all(), SAT).filter((i) => i.sport && i.day >= MON)).toEqual([]);
  });
  it('one done a day later is not open, and "I didn\'t train" ends the question', async () => {
    const w = await week(FRI);
    await w.train(TUE, 'push');
    expect(notLogged(w.all(), FRI).map((i) => `${i.day} ${i.routine?.id ?? i.sport}`).slice(0, 3)).toEqual([`${THU} wrestling`, `${WED} pull`, `${TUE} wrestling`]);
    const undo = await w.did(didNotTrain(w.all(), { today: FRI, day: WED }));
    expect(dayPlan(w.all(), WED, FRI)).toMatchObject({ state: 'off', items: [{ state: 'off' }] });
    expect(notLogged(w.all(), FRI).some((i) => i.day === WED)).toBe(false);
    expect(why(didNotTrain(w.all(), { today: FRI, day: WED }))).toBe('nothing');
    await undo();
    // logged after all: that wins
    await w.did(didNotTrain(w.all(), { today: FRI, day: WED }));
    await w.train(WED, 'pull');
    expect(dayPlan(w.all(), WED, FRI).state).toBe('done');
  });
  it('knows which Push is meant', async () => {
    const w = await week(TUE);
    expect(whichOne(w.all(), { today: TUE, routineId: 'push' })?.day).toBe(MON);
    await w.train(MON, 'push');
    expect(whichOne(w.all(), { today: TUE, routineId: 'push' })?.day).toBe(MON2);
    expect(whichOne(w.all(), { today: TUE, sport: 'wrestling' })?.day).toBe(TUE);
    expect(whichOne(w.all(), { today: TUE, routineId: 'arms' })).toBeUndefined();
  });
});

describe('moving once', () => {
  it('to a free day, and back leaves no trace', async () => {
    const w = await week();
    const was = w.plan();
    const undo = await w.did(move(w.all(), { today: TUE, day: WED, key: 'main', to: SAT, scope: 'once' }));
    expect([w.at(WED), w.at(SAT)]).toEqual(['rest', 'pull']);
    expect(w.at(WED2)).toBe('pull');
    await undo();
    await w.did(move(w.all(), { today: TUE, day: WED, key: 'main', to: SAT, scope: 'once' }));
    await w.did(move(w.all(), { today: TUE, day: SAT, key: 'main', to: WED, scope: 'once' }));
    expect(w.at(WED)).toBe('pull');
    expect(w.plan().overrides).toEqual(was.overrides);
  });
  it('asks when the day is taken, and each answer does what it says', async () => {
    const w = await week();
    const go = (clash?: 'swap' | 'both' | 'replace') => move(w.all(), { today: TUE, day: WED, key: 'main', to: FRI, scope: 'once', clash });
    expect(go()).toMatchObject({ ok: false, why: 'taken', choices: ['swap', 'both', 'replace'], by: { routine: { id: 'legs' } } });
    const u1 = await w.did(go('swap'));
    expect([w.at(WED), w.at(FRI)]).toEqual(['legs', 'pull']);
    await u1();
    const u2 = await w.did(go('both'));
    expect([w.at(WED), w.at(FRI)]).toEqual(['rest', 'legs + pull']);
    await u2();
    await w.did(go('replace'));
    expect([w.at(WED), w.at(FRI)]).toEqual(['rest', 'pull']);
    expect(w.at(FRI2)).toBe('legs');
  });
  it('one that has passed can still be moved to today', async () => {
    const w = await week();
    await w.did(move(w.all(), { today: TUE, day: MON, key: 'main', to: TUE, scope: 'once' }));
    expect([w.at(MON), w.at(TUE)]).toEqual(['rest', 'push + wrestling@17:00']);
    expect(notLogged(w.all(), TUE).some((i) => i.day === MON)).toBe(false);
  });
  it('swapping two days and swapping back leaves no trace', async () => {
    const w = await week();
    await w.did(swapDays(w.all(), { today: TUE, a: WED, b: FRI, scope: 'once' }));
    await w.did(swapDays(w.all(), { today: TUE, a: WED, b: FRI, scope: 'once' }));
    expect(w.plan().overrides).toEqual([]);
    expect(w.plan().cleared).toEqual([]);
  });
  it('never touches what is done or in the past', async () => {
    const w = await week(WED);
    await w.train(WED, 'pull');
    expect(why(move(w.all(), { today: WED, day: WED, key: 'main', to: SAT, scope: 'once' }))).toBe('done');
    expect(why(move(w.all(), { today: WED, day: FRI, key: 'main', to: TUE, scope: 'once' }))).toBe('past');
    expect(why(move(w.all(), { today: WED, day: SAT, key: 'main', to: SUN, scope: 'once' }))).toBe('notPlanned');
    // moved onto the day a workout was already done: beside it
    await w.did(move(w.all(), { today: WED, day: FRI, key: 'main', to: WED, scope: 'once' }));
    expect(w.at(WED)).toBe('pull done + legs');
  });
  it('wrestling this Wednesday only: the days trade, and next week is as always', async () => {
    const w = await week(TUE);
    const beside = move(w.all(), { today: TUE, day: TUE, key: 'sport:wrestling', to: WED, scope: 'once' });
    expect(beside).toMatchObject({ ok: true, shares: [{ routine: { id: 'pull' } }] });
    const undo = await w.did(beside);
    expect([w.at(TUE), w.at(WED), w.at(TUE2), w.at(WED2)]).toEqual(['rest', 'pull + wrestling@17:00', 'wrestling@17:00', 'pull']);
    await undo();
    await w.did(move(w.all(), { today: TUE, day: TUE, key: 'sport:wrestling', to: WED, scope: 'once', clash: 'swap' }));
    expect([w.at(TUE), w.at(WED), w.at(TUE2), w.at(WED2)]).toEqual(['pull', 'wrestling@17:00', 'wrestling@17:00', 'pull']);
    // and back again
    const key = dayPlan(w.all(), WED, TUE).items[0].key;
    await w.did(move(w.all(), { today: TUE, day: WED, key, to: TUE, scope: 'once', clash: 'swap' }));
    expect([w.at(TUE), w.at(WED)]).toEqual(['wrestling@17:00', 'pull']);
    expect(w.plan()).toMatchObject({ overrides: [], cleared: [], extras: [], sportOff: [] });
  });
});

describe('moving every week', () => {
  const go = (w: Awaited<ReturnType<typeof week>>, day: string, to: string, clash?: 'swap' | 'replace') => move(w.all(), { today: w.t.today, day, key: 'main', to, scope: 'weekly', clash });
  it('counts from this week when the session is still ahead', async () => {
    const w = await week();
    const r = go(w, WED, SAT);
    expect(r).toMatchObject({ startsOn: SAT });
    const undo = await w.did(r);
    expect([w.at(WED), w.at(SAT), w.at(WED2), w.at('2027-01-02')]).toEqual(['rest', 'pull', 'rest', 'pull']);
    await undo();
  });
  it('waits for next week when this week\'s is done, so it is never planned twice', async () => {
    const w = await week(THU);
    await w.train(WED, 'pull');
    const r = go(w, WED, SAT);
    expect(r).toMatchObject({ startsOn: '2027-01-02' });
    await w.did(r);
    expect([w.at(WED), w.at(SAT), w.at(WED2), w.at('2027-01-02')]).toEqual(['pull done', 'rest', 'rest', 'pull']);
  });
  it('one that has passed unlogged takes its new day this week', async () => {
    const w = await week(THU);
    await w.did(go(w, WED, SAT));
    expect([w.at(WED), w.at(SAT)]).toEqual(['rest', 'pull']);
  });
  it('to a day earlier in the week that has passed: this week keeps its session', async () => {
    const w = await week(WED);
    const r = go(w, FRI, TUE);
    expect(r).toMatchObject({ startsOn: TUE2 });
    await w.did(r);
    expect([w.at(FRI), w.at(TUE2), w.at(FRI2)]).toEqual(['legs', 'legs + wrestling@17:00', 'rest']);
  });
  it('trades with the workout there', async () => {
    const w = await week();
    expect(go(w, WED, FRI)).toMatchObject({ why: 'taken', choices: ['swap', 'replace'] });
    await w.did(go(w, WED, FRI, 'swap'));
    expect([w.at(WED), w.at(FRI), w.at(WED2), w.at(FRI2)]).toEqual(['legs', 'pull', 'legs', 'pull']);
  });
  it('what was planned before stays what it was', async () => {
    const w = await week(THU);
    const past = weekPlan(w.all(), '2026-12-14', THU, 9).map(brief);
    await w.did(setWeek(w.all(), { today: THU, weekly: { 1: 'arms', 2: 'arms', 3: null, 4: null, 5: null }, activities: {} }));
    expect(weekPlan(w.all(), '2026-12-14', THU, 9).map(brief)).toEqual(past);
    expect(w.at(MON2)).toBe('arms');
  });
  it('a sport', async () => {
    const w = await week();
    await w.did(move(w.all(), { today: TUE, day: THU, key: 'sport:wrestling', to: SUN, scope: 'weekly' }));
    expect([w.at(THU), w.at(SUN), w.at(THU2)]).toEqual(['rest', 'wrestling', 'rest']);
    expect(w.plan().activities).toEqual({ 2: ['wrestling'], 0: ['wrestling'] });
  });
});

describe('setting, skipping, adding', () => {
  it('one day, or that weekday every week', async () => {
    const w = await week();
    const undo = await w.did(setDay(w.all(), { today: TUE, day: WED, routineId: 'arms', scope: 'once' }));
    expect([w.at(WED), w.at(WED2)]).toEqual(['arms', 'pull']);
    await undo();
    await w.did(setDay(w.all(), { today: TUE, day: WED, routineId: 'arms', scope: 'weekly' }));
    expect([w.at(WED), w.at(WED2)]).toEqual(['arms', 'arms']);
    await w.did(setDay(w.all(), { today: TUE, day: WED, routineId: null, scope: 'weekly' }));
    expect([w.at(WED), w.at(WED2)]).toEqual(['rest', 'rest']);
  });
  it('today\'s is already done: every week starts next week', async () => {
    const w = await week(WED);
    await w.train(WED, 'pull');
    const r = setDay(w.all(), { today: WED, day: WED, routineId: 'arms', scope: 'weekly' });
    expect(r).toMatchObject({ startsOn: WED2 });
    await w.did(r);
    expect([w.at(WED), w.at(WED2)]).toEqual(['pull done', 'arms']);
  });
  it('Legs today instead of Pull: they trade days when Legs is still to come', async () => {
    const w = await week(WED);
    const r = doInstead(w.all(), { today: WED, day: WED, routineId: 'legs' });
    expect(r).toMatchObject({ displaced: { routineId: 'pull', to: FRI } });
    await w.did(r);
    expect([w.at(WED), w.at(FRI)]).toEqual(['legs', 'pull']);
    const r2 = doInstead(w.all(), { today: WED, day: WED, routineId: 'arms' });
    expect(r2).toMatchObject({ displaced: { routineId: 'legs' } });
    await w.did(r2);
    expect(w.at(WED)).toBe('arms');
  });
  it('skips one part of a day only', async () => {
    const w = await week();
    await w.did(addExtra(w.all(), { today: TUE, day: WED, sport: 'run' }));
    expect(skip(w.all(), { today: TUE, day: WED, key: 'main' })).toMatchObject({ label: 'Skipped Pull on Wednesday 23 Dec' });
    const undo = await w.did(skip(w.all(), { today: TUE, day: WED, key: 'main' }));
    expect([w.at(WED), w.at(WED2)]).toEqual(['run', 'pull']);
    await undo();
    await w.did(skip(w.all(), { today: TUE, day: TUE, key: 'sport:wrestling' }));
    expect([w.at(TUE), w.at(TUE2)]).toEqual(['rest', 'wrestling@17:00']);
    await w.did(addExtra(w.all(), { today: TUE, day: TUE, sport: 'wrestling' }));
    expect(w.at(TUE)).toBe('wrestling@17:00');
    expect(w.plan().sportOff).toEqual([]);
    expect(why(skip(w.all(), { today: TUE, day: MON, key: 'main' }))).toBe('past');
  });
  it('an extra workout on a day that has one, or as the day\'s own on a free day', async () => {
    const w = await week();
    await w.did(addExtra(w.all(), { today: TUE, day: WED, routineId: 'arms' }));
    await w.did(addExtra(w.all(), { today: TUE, day: SAT, routineId: 'arms' }));
    expect([w.at(WED), w.at(SAT)]).toEqual(['pull + arms', 'arms']);
    expect(why(addExtra(w.all(), { today: TUE, day: WED, routineId: 'arms' }))).toBe('already');
    // the day's own is skipped: the extra is what is left
    await w.did(skip(w.all(), { today: TUE, day: WED, key: 'main' }));
    expect(w.at(WED)).toBe('arms');
  });
  it('a sport\'s time, once or every week', async () => {
    const w = await week();
    const undo = await w.did(setSportTime(w.all(), { today: TUE, day: TUE, key: 'sport:wrestling', time: '19:00', scope: 'once' }));
    expect([w.at(TUE), w.at(TUE2)]).toEqual(['wrestling@19:00', 'wrestling@17:00']);
    await undo();
    await w.did(setSportTime(w.all(), { today: TUE, day: TUE, key: 'sport:wrestling', time: '18:30', scope: 'weekly' }));
    expect([w.at(TUE), w.at(TUE2)]).toEqual(['wrestling@18:30', 'wrestling@18:30']);
    expect(why(setSportTime(w.all(), { today: TUE, day: TUE, key: 'sport:wrestling', time: '25:00', scope: 'once' }))).toBe('badTime');
    await w.did(setSport(w.all(), { today: TUE, weekday: 6, sport: 'run', on: true, time: '09:00' }));
    expect(w.at(SAT)).toBe('run@09:00');
    await w.did(setSport(w.all(), { today: TUE, weekday: 6, sport: 'run', on: false }));
    expect(w.at(SAT)).toBe('rest');
  });
});

describe('breaks', () => {
  it('ill since Monday, back when they say so: nothing planned, nothing asked, the plan waits', async () => {
    const w = await week(THU);
    const undo = await w.did(pause(w.all(), { today: THU, from: MON, reason: 'sick' }));
    expect(weekPlan(w.all(), MON, THU).map((d) => d.state)).toEqual(Array(7).fill('paused'));
    expect(notLogged(w.all(), THU, 3)).toEqual([]);
    expect(routineFor(w.all(), FRI)).toBeNull();
    expect(why(addExtra(w.all(), { today: THU, day: FRI, sport: 'run' }))).toBe('paused');
    await undo();
    await w.did(pause(w.all(), { today: THU, from: MON, reason: 'sick' }));
    w.t.today = FRI;
    await w.did(resume(w.all(), { today: FRI }));
    expect([w.at(WED), w.at(FRI)]).toEqual(['paused', 'legs']);
  });
  it('a holiday with dates; training in it still shows', async () => {
    const w = await week();
    await w.did(pause(w.all(), { today: TUE, from: WED, to: SUN, reason: 'holiday' }));
    expect([w.at(TUE), w.at(WED), w.at(MON2)]).toEqual(['wrestling@17:00', 'paused', 'push']);
    await w.train(WED, 'pull');
    expect(dayPlan(w.all(), WED, WED)).toMatchObject({ state: 'done', pause: { reason: 'holiday' } });
    // called off before it began
    await w.did(resume(w.all(), { today: TUE }));
    expect(w.at(FRI)).toBe('legs');
  });
});

describe('a flexible rotation', () => {
  it('goes on to the next when one is finished, and back when that is undone', async () => {
    const w = await week();
    const undo = await w.did(setRotation(w.all(), { today: TUE, now: w.c.now(), order: ['push', 'pull', 'legs'], next: 1 }));
    await undo();
    await w.did(setRotation(w.all(), { today: TUE, now: w.c.now(), order: ['push', 'pull', 'legs'], next: 1 }));
    expect([w.at(TUE), w.at(WED)]).toEqual(['pull + wrestling@17:00', 'open']);
    const s = await w.train(TUE, 'pull');
    expect(w.at(TUE)).toBe('pull done + wrestling@17:00');
    expect(brief(dayPlan(w.all(), WED, WED))).toBe('legs');
    await w.e.undo(s.action);
    expect(brief(dayPlan(w.all(), WED, WED))).toBe('pull');
    await w.train(TUE, 'arms');
    expect(brief(dayPlan(w.all(), WED, WED))).toBe('pull');
  });
  it('an imported one keeps its place', async () => {
    const w = await week(TUE, false);
    await w.e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'plan', kind: 'plan', mode: 'rotation', weekly: {}, rotation: { order: ['push', 'pull', 'legs'], pointer: 2, perWeek: 3 }, overrides: [], cleared: [], activities: {} } as NewRecord }] });
    expect(routineFor(w.all(), TUE)?.id).toBe('legs');
    await w.train(TUE, 'legs');
    expect(routineFor(w.all(), WED)?.id).toBe('push');
    await w.did(deleteRoutine(w.all(), { today: TUE, id: 'push' }));
    expect(routineFor(w.all(), WED)?.id).toBe('pull');
  });
});

describe('the very first plan', () => {
  it('is made, taken back, and made again', async () => {
    const w = await week(TUE, false);
    const set = () => setWeek(w.all(), { today: TUE, weekly: { 1: 'push', 3: 'pull' } });
    const undo = await w.did(set());
    expect([w.at(MON), w.at(WED)]).toEqual(['none', 'pull']);
    await undo();
    expect(dayPlan(w.all(), WED, TUE).free).toBe('none');
    await w.did(set());
    expect(w.at(WED)).toBe('pull');
  });
});

describe('corners the outside check found', () => {
  const go = (w: Awaited<ReturnType<typeof week>>, day: string, to: string, more: { scope?: 'once' | 'weekly'; clash?: 'swap' | 'both' | 'replace'; key?: string } = {}) => move(w.all(), { today: w.t.today, day, key: 'main', to, scope: 'once', ...more });
  const put = (w: Awaited<ReturnType<typeof week>>, id: string, set: object) => w.e.commit({ type: 't', label: 't', ops: [{ op: 'update', id, set: set as Record<string, unknown> }] });

  it('a workout done once and then set for every week: done stays done, the new day starts next week', async () => {
    const w = await week(TUE);
    await w.did(setDay(w.all(), { today: TUE, day: TUE, routineId: 'arms', scope: 'once' }));
    await w.train(TUE, 'arms');
    const r = go(w, TUE, SAT, { scope: 'weekly' });
    expect(r).toMatchObject({ startsOn: '2027-01-02' });
    await w.did(r);
    expect([w.at(TUE), w.at(SAT), w.at('2027-01-02')]).toEqual(['arms done + wrestling@17:00', 'rest', 'arms']);
  });
  it('the first new day already has something put there by hand: this week stays, the next has it', async () => {
    const w = await week(TUE);
    await w.did(setDay(w.all(), { today: TUE, day: WED, routineId: null, scope: 'weekly' }));
    await w.did(setDay(w.all(), { today: TUE, day: TUE, routineId: 'arms', scope: 'once' }));
    await w.did(setDay(w.all(), { today: TUE, day: WED, routineId: 'pull', scope: 'once' }));
    await w.did(go(w, TUE, WED, { scope: 'weekly' }));
    expect([w.at(TUE), w.at(WED), w.at(WED2)]).toEqual(['arms + wrestling@17:00', 'pull', 'arms']);
  });
  it('taking the place of a workout every week also does so in weeks changed by hand', async () => {
    const w = await week(TUE);
    await w.did(skip(w.all(), { today: TUE, day: MON2, key: 'main' }));
    await w.did(go(w, WED, FRI, { scope: 'weekly', clash: 'replace' }));
    expect([w.at(MON2), w.at(WED2), w.at(FRI2)]).toEqual(['rest', 'rest', 'pull']);
  });
  it('a new day in a break waits until after it, and this week keeps its session', async () => {
    const w = await week(TUE);
    await w.did(pause(w.all(), { today: TUE, from: SAT, to: SUN }));
    const r = go(w, WED, SAT, { scope: 'weekly' });
    expect(r).toMatchObject({ startsOn: '2027-01-02' });
    await w.did(r);
    expect([w.at(WED), w.at(SAT), w.at(WED2), w.at('2027-01-02')]).toEqual(['pull', 'paused', 'rest', 'pull']);
    const s = move(w.all(), { today: TUE, day: THU, key: 'sport:wrestling', to: SUN, scope: 'weekly' });
    expect(s).toMatchObject({ startsOn: '2027-01-03' });
    await w.did(s);
    expect([w.at(THU), w.at(THU2), w.at('2027-01-03')]).toEqual(['wrestling', 'rest', 'wrestling']);
  });
  it('wrestling and a workout trading days for good start in the same week', async () => {
    const w = await week(WED);
    await w.train(WED, 'pull');
    const r = go(w, THU, WED, { scope: 'weekly', clash: 'swap', key: 'sport:wrestling' });
    expect(r).toMatchObject({ startsOn: WED2 });
    await w.did(r);
    expect([w.at(WED), w.at(THU), w.at(WED2), w.at(THU2)]).toEqual(['pull done', 'wrestling', 'wrestling', 'pull']);
  });
  it('trading an open rotation day never makes a second workout', async () => {
    const w = await week(TUE);
    await w.did(setRotation(w.all(), { today: TUE, now: w.c.now(), order: ['pull', 'legs'] }));
    await w.did(swapDays(w.all(), { today: TUE, a: TUE, b: SAT, scope: 'once' }));
    expect([w.at(TUE), w.at(SAT)]).toEqual(['wrestling@17:00', 'pull']);
    // back again: today's place in the rotation is its own
    await w.did(go(w, SAT, TUE));
    expect([w.at(TUE), w.at(SAT)]).toEqual(['pull + wrestling@17:00', 'open']);
    await w.did(setDay(w.all(), { today: TUE, day: SAT, routineId: null, scope: 'once' }));
    expect(w.plan().cleared).toContain(SAT);
  });
  it('a skipped workout stays skipped when a guest has come and gone', async () => {
    const w = await week(TUE);
    await w.did(skip(w.all(), { today: TUE, day: FRI, key: 'main' }));
    await w.did(go(w, WED, FRI));
    await w.did(go(w, FRI, SAT));
    expect([w.at(WED), w.at(FRI), w.at(SAT)]).toEqual(['rest', 'rest', 'pull']);
  });
  it('the one left on a day is its main one, after a trade and after a delete', async () => {
    const w = await week(TUE);
    await w.did(addExtra(w.all(), { today: TUE, day: WED, routineId: 'arms' }));
    const undo = await w.did(swapDays(w.all(), { today: TUE, a: WED, b: SAT, scope: 'once' }));
    expect(routineFor(w.all(), WED)?.id).toBe('arms');
    await undo();
    await w.did(deleteRoutine(w.all(), { today: TUE, id: 'pull' }));
    expect(routineFor(w.all(), WED)?.id).toBe('arms');
  });
  it('trading weekdays for good works from a day that is done or over', async () => {
    const w = await week(WED);
    await w.train(WED, 'pull');
    const r = swapDays(w.all(), { today: WED, a: MON, b: WED, scope: 'weekly' });
    expect(r).toMatchObject({ startsOn: WED2 });
    await w.did(r);
    expect([w.at(MON), w.at(WED), w.at(MON2), w.at(WED2)]).toEqual(['push notLogged', 'pull done', 'pull', 'push']);
  });
  it('a second run beside the week\'s own moves by itself, and stays itself', async () => {
    const w = await week(TUE);
    await w.did(setSport(w.all(), { today: TUE, weekday: 6, sport: 'run', on: true, time: '08:00' }));
    await w.did(addExtra(w.all(), { today: TUE, day: SAT, sport: 'run', time: '18:00' }));
    const key = dayPlan(w.all(), SAT, TUE).items[1].key;
    const undo = await w.did(go(w, SAT, FRI, { key }));
    expect(dayPlan(w.all(), FRI, TUE).items[1].key).toBe(key);
    await undo();
    await w.did(go(w, SAT, FRI, { key, scope: 'weekly' }));
    expect([w.at(FRI), w.at(SAT), w.at(FRI2), w.at('2027-01-02')]).toEqual(['legs + run@18:00', 'run@08:00', 'legs + run@18:00', 'run@08:00']);
  });
  it('a sport added on a date it was skipped on before the week lost it', async () => {
    const w = await week(TUE);
    await w.did(skip(w.all(), { today: TUE, day: TUE2, key: 'sport:wrestling' }));
    await w.did(setSport(w.all(), { today: TUE, weekday: 2, sport: 'wrestling', on: false }));
    await w.did(addExtra(w.all(), { today: TUE, day: TUE2, sport: 'wrestling' }));
    expect(w.at(TUE2)).toBe('wrestling');
  });
  it('ill in a holiday: the days before keep their break, and back means back', async () => {
    const w = await week(THU);
    await w.did(pause(w.all(), { today: THU, from: MON, to: SAT, reason: 'holiday' }));
    await w.did(pause(w.all(), { today: THU, from: THU, to: FRI, reason: 'sick' }));
    expect(weekPlan(w.all(), MON, THU).map((d) => d.pause?.reason)).toEqual(['holiday', 'holiday', 'holiday', 'sick', 'sick', 'holiday', undefined]);
    await w.did(resume(w.all(), { today: THU, day: FRI }));
    expect(weekPlan(w.all(), MON, THU).map((d) => d.pause?.reason)).toEqual(['holiday', 'holiday', 'holiday', 'sick', undefined, undefined, undefined]);
  });
  it('a workout logged with only its day settles its plan', async () => {
    const w = await week(THU);
    await w.e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 's', kind: 'session', day: WED, at: Date.parse(`${WED}T18:00:00+01:00`), name: 'Pull', routineId: 'pull', state: 'finished', pausedMs: 0, events: [] } as NewRecord }] });
    expect(w.at(WED)).toBe('pull done');
  });
  it('older data: a workout made for one day, and a rotation that counted only what was left', async () => {
    const w = await week(TUE);
    await w.e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'one', kind: 'routine', name: 'One', items, oneOff: WED } as NewRecord }] });
    await put(w, 'plan', { cleared: [WED] });
    expect(w.at(WED)).toBe('one');
    await w.did(skip(w.all(), { today: TUE, day: WED, key: 'main' }));
    expect(w.at(WED)).toBe('rest');
    await put(w, 'plan', { mode: 'rotation', rotation: { order: ['gone', 'pull', 'legs'], pointer: 1, perWeek: 3 } });
    expect(routineFor(w.all(), TUE)?.id).toBe('legs');
  });
  it('a rotation goes past a routine deleted after it was done', async () => {
    const w = await week(TUE);
    await w.did(setRotation(w.all(), { today: TUE, now: w.c.now(), order: ['push', 'pull', 'legs'], next: 1 }));
    await w.train(TUE, 'pull');
    await w.did(deleteRoutine(w.all(), { today: TUE, id: 'pull' }));
    expect(routineFor(w.all(), WED)?.id).toBe('legs');
    expect(nextInRotation(w.all())?.id).toBe('legs');
  });
  it('past weeks keep a deleted routine, a sport\'s time, and every earlier week', async () => {
    const w = await week(TUE);
    await w.train(MON, 'push');
    await w.sport('2026-12-15', 'wrestling');
    w.c.set(Date.parse(`${TUE}T11:00:00+01:00`));
    await w.did(setSportTime(w.all(), { today: TUE, day: TUE, key: 'sport:wrestling', time: '19:00', scope: 'weekly' }));
    expect([w.at('2026-12-15'), w.at(TUE)]).toEqual(['wrestling@17:00 done', 'wrestling@19:00']);
    // the real clock says when it was deleted
    await w.did(deleteRoutine(w.all(), { today: TUE, id: 'push' }));
    expect([w.at(MON), w.at(MON2)]).toEqual(['push done', 'rest']);
    let on = WED;
    for (let n = 0; n < 40; n++, on = addDays(on, 1)) {
      const r = setDay(w.all(), { today: on, day: addDays(on, 1), routineId: n % 2 ? 'arms' : 'legs', scope: 'weekly' });
      if (r.ok) await w.e.commit(r);
    }
    expect(dayPlan(w.all(), MON, on).items.map((i) => i.routine?.id)).toEqual(['push']);
  });
  it('before the plan was made, every reader says there was none', async () => {
    expect(routineFor((await week(TUE)).all(), '2026-11-23')).toBeNull();
  });
  it('Pull instead of Legs on Friday covers Wednesday\'s Pull; today\'s does not cover one a week ago', async () => {
    const w = await week(SAT);
    await w.train(FRI, 'pull');
    const open = notLogged(w.all(), SAT, 7).flatMap((i) => (i.routine ? [`${i.day} ${i.routine.id}`] : []));
    expect(open).toEqual([`${MON} push`]);
    const v = await week(WED);
    await v.train(WED, 'legs');
    expect(notLogged(v.all(), WED, 7).some((i) => i.routine?.id === 'legs' && i.day === '2026-12-18')).toBe(true);
  });
  it('what is done today stays when the whole week changes', async () => {
    const w = await week(TUE);
    await w.sport(TUE, 'wrestling');
    await w.did(setSport(w.all(), { today: TUE, weekday: 2, sport: 'wrestling', on: false }));
    expect([w.at(TUE), w.at(TUE2)]).toEqual(['wrestling@17:00 done', 'rest']);
    const v = await week(WED);
    await v.train(WED, 'pull');
    await v.did(setWeek(v.all(), { today: WED, weekly: { 3: 'arms' } }));
    expect([v.at(WED), v.at(WED2)]).toEqual(['pull done', 'arms']);
    await v.did(setRotation(v.all(), { today: WED, now: v.c.now() + 7_200_000, order: ['push', 'legs'] }));
    expect(v.at(WED)).toBe('pull done');
  });
  it('refuses a day\'s own copy in the week, and a time that is none', async () => {
    const w = await week(TUE);
    await w.did(editRoutine(w.all(), { today: TUE, id: 'pull', only: WED, edits: [{ do: 'remove', itemId: 'i1' }] }));
    expect(why(setWeek(w.all(), { today: TUE, weekly: { 2: routineFor(w.all(), WED)!.id } }))).toBe('missing');
    expect(why(setWeek(w.all(), { today: TUE, sportTimes: { 2: { wrestling: '25:00' } } }))).toBe('badTime');
  });
  it('a change made ready before the routine changed elsewhere does not go through', async () => {
    const w = await week(TUE);
    const r = deleteRoutine(w.all(), { today: TUE, id: 'arms' });
    await put(w, 'arms', { name: 'Arms and more' });
    if (!r.ok) throw new Error(r.why);
    expect((await w.e.commit(r)).status).not.toBe('saved');
  });
  it('a one-off set for a weekday that is over this week stays, and the series starts next week', async () => {
    const w = await week(WED);
    await w.did(setDay(w.all(), { today: WED, day: SAT, routineId: 'arms', scope: 'once' }));
    await w.did(go(w, SAT, TUE2, { scope: 'weekly' }));
    expect([w.at(SAT), w.at(TUE2), w.at('2027-01-02')]).toEqual(['arms', 'arms + wrestling@17:00', 'rest']);
    await w.did(addExtra(w.all(), { today: WED, day: FRI, sport: 'run' }));
    await w.did(go(w, FRI, MON2, { scope: 'weekly', key: dayPlan(w.all(), FRI, WED).items[1].key }));
    expect([w.at(FRI), w.at(MON2), w.at(FRI2)]).toEqual(['legs + run', 'push + run', 'legs']);
  });
  it('a workout the Coach made for one day is no routine to repeat', async () => {
    const w = await week(TUE);
    await w.e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'one', kind: 'routine', name: 'One', items, oneOff: WED } as NewRecord }] });
    expect(why(go(w, WED, SAT, { scope: 'weekly' }))).toBe('missing');
  });
  it('a one-day workout from before there was a plan can be moved, skipped and replaced', async () => {
    const one = async () => { const w = await week(TUE, false); await w.e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'one', kind: 'routine', name: 'One', items, oneOff: WED } as NewRecord }] }); return w; };
    const w = await one();
    const undo = await w.did(go(w, WED, FRI));
    expect([w.at(WED), w.at(FRI)]).toEqual(['none', 'one']);
    await undo();
    expect(w.at(WED)).toBe('one');
    await w.did(skip(w.all(), { today: TUE, day: WED, key: 'main' }));
    expect(w.at(WED)).toBe('none');
    const v = await one();
    await v.did(addExtra(v.all(), { today: TUE, day: TUE, sport: 'run' }));
    expect(v.at(WED)).toBe('one');
    await v.did(setDay(v.all(), { today: TUE, day: WED, routineId: 'legs', scope: 'once' }));
    expect(v.at(WED)).toBe('legs');
  });
  it('the week\'s own one beside another goes along when it changes weekday again', async () => {
    const w = await week(TUE);
    await w.did(setDay(w.all(), { today: TUE, day: TUE2, routineId: 'legs', scope: 'once' }));
    await w.did(go(w, MON2, TUE2, { scope: 'weekly' }));
    expect(w.at(TUE2)).toBe('legs + push + wrestling@17:00');
    await w.did(go(w, '2027-01-05', SAT, { scope: 'weekly' }));
    expect([w.at(TUE2), w.at('2027-01-02'), w.at('2027-01-05'), w.at('2027-01-09')]).toEqual(['legs + wrestling@17:00', 'push', 'wrestling@17:00', 'push']);
  });
  it('a later week that has the same workout there by hand is not given two', async () => {
    const w = await week(TUE);
    await w.did(setDay(w.all(), { today: TUE, day: '2027-01-02', routineId: 'pull', scope: 'once' }));
    await w.did(go(w, WED, SAT, { scope: 'weekly' }));
    expect([w.at(SAT), w.at(WED2), w.at('2027-01-02')]).toEqual(['pull', 'pull', 'pull']);
  });
  it('no lifting on a day whose other workout is running is refused', async () => {
    const w = await week(WED);
    await w.did(addExtra(w.all(), { today: WED, day: WED, routineId: 'arms' }));
    await w.train(WED, 'arms', false);
    expect(why(setDay(w.all(), { today: WED, day: WED, routineId: null, scope: 'once' }))).toBe('done');
  });
  it('Legs instead of Pull never makes two of either', async () => {
    const w = await week(WED);
    await w.did(addExtra(w.all(), { today: WED, day: WED, routineId: 'arms' }));
    const undo = await w.did(doInstead(w.all(), { today: WED, day: WED, routineId: 'arms' }));
    expect(w.at(WED)).toBe('arms');
    await undo();
    // on Friday it stands beside Legs: Pull takes that place
    await w.did(skip(w.all(), { today: WED, day: WED, key: dayPlan(w.all(), WED, WED).items[1].key }));
    await w.did(addExtra(w.all(), { today: WED, day: FRI, routineId: 'arms' }));
    const r = doInstead(w.all(), { today: WED, day: WED, routineId: 'arms' });
    expect(r).toMatchObject({ displaced: { routineId: 'pull', to: FRI } });
    await w.did(r);
    expect([w.at(WED), w.at(FRI)]).toEqual(['arms', 'legs + pull']);
  });
  it('moving or trading onto a day that has the same workout beside its main one is refused', async () => {
    const w = await week(TUE);
    await w.did(addExtra(w.all(), { today: TUE, day: FRI, routineId: 'pull' }));
    expect(why(go(w, WED, FRI, { clash: 'both' }))).toBe('already');
    expect(why(swapDays(w.all(), { today: TUE, a: WED, b: FRI, scope: 'once' }))).toBe('already');
  });
  it('a run set by hand at the same time is not doubled by the series', async () => {
    const w = await week(MON);
    await w.did(setSport(w.all(), { today: MON, weekday: 2, sport: 'run', on: true, time: '07:00' }));
    for (const day of [THU, THU2]) await w.did(addExtra(w.all(), { today: MON, day, sport: 'run', time: '07:00' }));
    const r = go(w, TUE, THU, { scope: 'weekly', key: 'sport:run' });
    expect(r).toMatchObject({ startsOn: THU2 });
    await w.did(r);
    const runs = (d: string) => dayPlan(w.all(), d, MON).items.filter((i) => i.sport === 'run').length;
    expect([TUE, THU, TUE2, THU2, '2027-01-05', '2027-01-07'].map(runs)).toEqual([1, 1, 1, 1, 0, 1]);
  });
  it('another time once goes along when the sport changes weekday', async () => {
    const w = await week(MON);
    await w.did(setSport(w.all(), { today: MON, weekday: 2, sport: 'run', on: true, time: '07:00' }));
    for (const day of [TUE, TUE2]) await w.did(setSportTime(w.all(), { today: MON, day, key: 'sport:run', time: '09:00', scope: 'once' }));
    await w.did(go(w, TUE, THU, { scope: 'weekly', key: dayPlan(w.all(), TUE, MON).items.find((i) => i.sport === 'run')!.key }));
    const runs = (d: string) => dayPlan(w.all(), d, MON).items.filter((i) => i.sport === 'run').map((i) => i.time).join();
    expect([TUE, THU, TUE2, THU2, '2027-01-07'].map(runs)).toEqual(['', '09:00', '', '09:00', '07:00']);
  });
  it('Monday\'s Pull done on Tuesday is not planned again when its weekday changes', async () => {
    const w = await week(WED);
    await w.train(TUE, 'push');
    const r = go(w, MON, THU, { scope: 'weekly' });
    expect(r).toMatchObject({ startsOn: THU2 });
    await w.did(r);
    expect([w.at(THU), w.at(THU2)]).toEqual(['wrestling', 'push + wrestling']);
  });
  it('wrestling trades days when both have the same workout', async () => {
    const w = await week(MON);
    await w.did(setWeek(w.all(), { today: MON, weekly: { 2: 'pull', 3: null, 4: 'pull' }, activities: { 2: ['wrestling'] } }));
    await w.did(go(w, TUE, THU, { scope: 'weekly', clash: 'swap', key: 'sport:wrestling' }));
    expect([w.at(TUE), w.at(THU)]).toEqual(['pull', 'pull + wrestling@17:00']);
  });
  it('of two runs on a day, the one done is the one nearest in time', async () => {
    const w = await week(TUE);
    await w.did(setSport(w.all(), { today: TUE, weekday: 2, sport: 'run', on: true, time: '18:00' }));
    await w.did(addExtra(w.all(), { today: TUE, day: TUE, sport: 'run', time: '07:00' }));
    await w.e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'r', kind: 'activity', type: 'run', durationSec: 1800, day: TUE, tz: 'Europe/Copenhagen', startAt: Date.parse(`${TUE}T07:20:00+01:00`) } as NewRecord }] });
    expect(w.at(TUE)).toBe('wrestling@17:00 + run@18:00 + run@07:00 done');
    // a run after midnight belongs to the evening, where the day starts at four
    const v = await week(TUE);
    await v.did(setSport(v.all(), { today: TUE, weekday: 2, sport: 'run', on: true, time: '08:00' }));
    await v.did(addExtra(v.all(), { today: TUE, day: TUE, sport: 'run', time: '23:55' }));
    await v.e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} } as NewRecord }, { op: 'create', record: { id: 'r', kind: 'activity', type: 'run', durationSec: 1800, day: TUE, tz: 'Europe/Copenhagen', startAt: Date.parse(`${WED}T00:05:00+01:00`) } as NewRecord }] });
    expect(v.at(TUE)).toBe('wrestling@17:00 + run@08:00 + run@23:55 done');
  });
  it('a first time for a sport, the last routine deleted, and leaving a rotation change nothing that has been', async () => {
    const w = await week(WED);
    await w.did(setSport(w.all(), { today: WED, weekday: 1, sport: 'run', on: true }));
    const v = await week(WED);
    await put(v, 'plan', { sportTimes: {} });
    await v.did(setSportTime(v.all(), { today: WED, day: TUE2, key: 'sport:wrestling', time: '18:00', scope: 'weekly' }));
    expect([v.at(TUE), v.at(TUE2)]).toEqual(['wrestling notLogged', 'wrestling@18:00']);
    await put(v, 'plan', { weekly: { 1: 'push' }, activities: {}, earlier: [] });
    await v.did(deleteRoutine(v.all(), { today: WED, id: 'push' }));
    expect(v.at(TUE)).toBe('rest');
    const x = await week(TUE);
    await x.did(setRotation(x.all(), { today: TUE, now: x.c.now(), order: ['push', 'pull'] }));
    await x.train(TUE, 'push');
    await x.did(setWeek(x.all(), { today: THU, weekly: { 1: 'legs' } }));
    expect(routineFor(x.all(), TUE)?.id).toBe('push');
  });
  it('the next in a rotation follows the last one finished, not the last one begun', async () => {
    const w = await week(TUE);
    await w.did(setRotation(w.all(), { today: TUE, now: w.c.now(), order: ['push', 'pull', 'legs'] }));
    const a = await w.train(TUE, 'push', false, '12:00');
    await w.train(TUE, 'pull', true, '13:00');
    await w.e.commit({ type: 't', label: 't', ops: finishSession(w.e.get<'session'>(a.id)!, Date.parse(`${TUE}T16:00:00+01:00`)) });
    expect(nextInRotation(w.all())?.id).toBe('pull');
  });
  it('two done late answer for two planned, whichever way they pair up', async () => {
    const w = await week(THU);
    await put(w, 'plan', { weekly: { 1: 'pull', 5: 'pull' }, activities: {} });
    await w.train('2026-12-20', 'pull');
    await w.train(THU, 'pull');
    const { open: left, done } = caughtUp(w.all(), THU);
    expect([left.map((i) => i.day), done.map((x) => x.item.day).sort()]).toEqual([[], ['2026-12-18', MON]]);
  });
  it('a break inside a break: the sentence says when it is really over', async () => {
    const w = await week(MON);
    await w.did(pause(w.all(), { today: MON, from: MON, to: SUN, reason: 'holiday' }));
    const r = pause(w.all(), { today: MON, from: WED, to: THU, reason: 'sick' });
    expect(consequence(w.all(), r as Edit, MON)!.en).toBe('Nothing is planned from Wednesday until Monday 28 December');
  });
  it('a one-off made weekly is in its own week once, also when the first new day is in a break', async () => {
    for (const what of [{ routineId: 'arms' }, { sport: 'run' as const }]) {
      const w = await week(MON);
      await w.did(addExtra(w.all(), { today: MON, day: TUE2, ...what }));
      await w.did(pause(w.all(), { today: MON, from: SAT, to: SAT }));
      const key = dayPlan(w.all(), TUE2, MON).items.find((i) => i.sport === 'run' || i.routine)!.key;
      const r = go(w, TUE2, SAT, { scope: 'weekly', key });
      expect(r).toMatchObject({ startsOn: '2027-01-02' });
      await w.did(r);
      const name = what.sport ?? 'arms';
      expect([w.at(SAT), w.at(TUE2), w.at('2027-01-02')]).toEqual(['paused', 'wrestling@17:00', name]);
    }
  });
  it('one of the same there already: that week stays, and it starts the week after', async () => {
    const w = await week(MON);
    for (const day of [TUE, SAT]) await w.did(setDay(w.all(), { today: MON, day, routineId: 'arms', scope: 'once' }));
    const r = go(w, TUE, SAT, { scope: 'weekly' });
    expect(r).toMatchObject({ startsOn: '2027-01-02' });
    await w.did(r);
    expect([w.at(TUE), w.at(SAT), w.at('2027-01-02')]).toEqual(['arms + wrestling@17:00', 'arms', 'arms']);
  });
  it('a later week\'s own version stays that week\'s when the workout becomes weekly', async () => {
    const w = await week(MON);
    await w.did(setDay(w.all(), { today: MON, day: TUE2, routineId: 'arms', scope: 'once' }));
    await w.did(editRoutine(w.all(), { today: MON, id: 'arms', only: TUE2, edits: [{ do: 'set', itemId: 'i1', to: { workingSets: 1 } }] }));
    await w.did(go(w, TUE2, SAT, { scope: 'weekly' }));
    expect([SAT, TUE2, '2027-01-02'].map((d) => dayPlan(w.all(), d, MON).items.map((i) => i.routine?.items[0].workingSets ?? i.sport).join())).toEqual(['3', 'wrestling', '1']);
  });
  it('replacing a workout for good leaves a week whole that has the new one there by hand', async () => {
    const w = await week(MON);
    await w.did(addExtra(w.all(), { today: MON, day: FRI2, routineId: 'push' }));
    await w.did(go(w, MON, FRI, { scope: 'weekly', clash: 'replace' }));
    expect([w.at(MON), w.at(FRI), w.at(MON2), w.at(FRI2), w.at('2027-01-08')]).toEqual(['rest', 'push', 'push', 'legs + push', 'push']);
  });
  it('a break taken back shows the week as it was', async () => {
    const w = await week(MON);
    await w.did(pause(w.all(), { today: MON, from: TUE, to: TUE }));
    await w.did(go(w, TUE2, SAT, { scope: 'weekly', key: 'sport:wrestling' }));
    await w.did(resume(w.all(), { today: MON }));
    expect([w.at(TUE), w.at(SAT), w.at(TUE2), w.at('2027-01-02')]).toEqual(['wrestling@17:00', 'rest', 'rest', 'wrestling@17:00']);
  });
  it('a sport new to the week and the workout it trades with start in the same week', async () => {
    const w = await week(THU);
    await w.did(setWeek(w.all(), { today: THU, weekly: { 2: 'arms', 3: null, 5: null }, activities: {} }));
    await w.train(WED, 'arms');
    await w.did(addExtra(w.all(), { today: THU, day: FRI, sport: 'run' }));
    const r = go(w, FRI, TUE2, { scope: 'weekly', clash: 'swap', key: dayPlan(w.all(), FRI, THU).items[0].key });
    expect(r).toMatchObject({ startsOn: TUE2 });
    await w.did(r);
    expect([w.at(FRI), w.at(TUE2), w.at(FRI2)]).toEqual(['run', 'run', 'arms']);
  });
  it('a time for one date does not become the usual one', async () => {
    const w = await week(TUE);
    await w.did(setSportTime(w.all(), { today: TUE, day: THU, key: 'sport:wrestling', time: '19:00', scope: 'once' }));
    await w.did(go(w, THU, SAT, { scope: 'weekly', key: dayPlan(w.all(), THU, TUE).items[0].key }));
    expect([w.at(SAT), w.at('2027-01-02')]).toEqual(['wrestling@19:00', 'wrestling']);
  });
  it('one that was done on another day has nothing left to move', async () => {
    const w = await week(WED);
    await w.train(TUE, 'push');
    expect(why(go(w, MON, SAT))).toBe('done');
    await w.sport(MON, 'wrestling');
    expect(why(go(w, TUE, SAT, { key: 'sport:wrestling' }))).toBe('done');
  });
  it('one another workout was done instead of is still to do: moved, traded or skipped (OnePlus, 24 Dec)', async () => {
    const other = async () => { const w = await week(WED); await w.train(WED, 'arms'); expect(w.at(WED)).toBe('pull instead'); return w; };
    const a = await other(), pull = { today: WED, day: WED, key: 'main', scope: 'once' as const };
    expect(whichOne(a.all(), { today: WED, routineId: 'pull' })?.day).toBe(WED);
    const undo = await a.did(move(a.all(), { ...pull, to: THU }));
    expect([a.at(WED), a.at(THU), a.at(WED2)]).toEqual(['rest', 'pull + wrestling', 'pull']);
    await undo();
    // Friday's Legs comes to today and is still to do there: the workout done before that was not it
    await a.did(move(a.all(), { ...pull, to: FRI, clash: 'swap' }));
    expect([a.at(WED), a.at(FRI)]).toEqual(['legs', 'pull']);
    const b = await other();
    await b.did(swapDays(b.all(), { today: WED, a: WED, b: SAT, scope: 'once' }));
    expect([b.at(WED), b.at(SAT)]).toEqual(['rest', 'pull']);
    const c = await other();
    await c.did(skip(c.all(), pull));
    expect([c.at(WED), c.at(WED2)]).toEqual(['rest', 'pull']);
    // looked at the day after, it can still find a new day
    const d = await other(); d.today.today = THU;
    await d.did(move(d.all(), { ...pull, today: THU, to: SAT }));
    expect([d.at(WED), d.at(SAT)]).toEqual(['rest', 'pull']);
    // the very one done is done
    const e = await week(WED); await e.train(WED, 'pull');
    expect(why(move(e.all(), { ...pull, to: THU }))).toBe('done');
    expect(why(skip(e.all(), pull))).toBe('done');
  });

  it('Legs instead of Pull when today\'s Legs is done already is refused', async () => {
    const w = await week(WED);
    await w.did(addExtra(w.all(), { today: WED, day: WED, routineId: 'legs' }));
    await w.train(WED, 'legs');
    expect(why(doInstead(w.all(), { today: WED, day: WED, routineId: 'legs' }))).toBe('done');
  });
  it('a new usual time leaves today\'s run that is done as it was', async () => {
    const w = await week(TUE);
    await w.sport(TUE, 'wrestling');
    await w.did(setSport(w.all(), { today: TUE, weekday: 2, sport: 'wrestling', on: true, time: '19:00' }));
    expect([w.at(TUE), w.at(TUE2)]).toEqual(['wrestling@17:00 done', 'wrestling@19:00']);
    const r = setSportTime(w.all(), { today: TUE, day: TUE2, key: 'sport:wrestling', time: '20:00', scope: 'weekly' });
    expect(r).toMatchObject({ label: 'wrestling on Tuesdays at 20:00' });
    await w.did(r);
    expect([w.at(TUE), w.at(TUE2)]).toEqual(['wrestling@17:00 done', 'wrestling@20:00']);
  });
  it('older data: two workouts made for one day, and one from before the plan', async () => {
    const w = await week(TUE, false);
    const one = (id: string, on: string) => ({ op: 'create' as const, record: { id, kind: 'routine', name: id, items, oneOff: on } as NewRecord });
    await w.e.commit({ type: 't', label: 't', ops: [one('a', WED), one('b', WED)] });
    expect(w.at(WED)).toBe('a');
    const x = await week(TUE, false);
    await x.e.commit({ type: 't', label: 't', ops: [one('a', WED), one('b', WED)] });
    await x.did(setSport(x.all(), { today: TUE, weekday: 5, sport: 'run', on: true }));
    expect(x.at(WED)).toBe('a');
    await w.did(skip(w.all(), { today: TUE, day: WED, key: 'main' }));
    expect(w.at(WED)).toBe('none');
    const v = await week(TUE, false);
    await v.e.commit({ type: 't', label: 't', ops: [one('a', MON)] });
    await v.did(setWeek(v.all(), { today: TUE, weekly: { 3: 'pull' }, activities: { 1: ['wrestling'] } }));
    await put(v, 'plan', { earlier: null });
    expect([v.at(MON), v.at(MON2)]).toEqual(['a notLogged', 'wrestling']);
  });
  it('trades across two weeks, then weekly ones: every session still once', async () => {
    const w = await week(MON), today = MON;
    const count = () => weekPlan(w.all(), MON, MON, 14).flatMap((d) => d.items.map((i) => i.routine?.id ?? i.sport!)).sort();
    const was = count();
    for (const step of [
      () => swapDays(w.all(), { today, a: THU, b: FRI, scope: 'once' }), () => swapDays(w.all(), { today, a: MON2, b: THU, scope: 'once' }), () => swapDays(w.all(), { today, a: TUE, b: FRI2, scope: 'weekly' }),
      () => go(w, TUE2, MON, { scope: 'weekly', clash: 'swap' }), () => go(w, MON2, MON, { clash: 'both' }),
    ]) { const r = step(); if (r.ok) await w.did(r); expect(count()).toEqual(was); }
  });
  it('a make-up from last week made weekly lands on its new day', async () => {
    const w = await week(MON);
    await w.did(setDay(w.all(), { today: MON, day: WED, routineId: null, scope: 'once' }));
    await w.did(go(w, '2026-12-16', THU));
    await w.did(go(w, THU, SAT, { scope: 'weekly' }));
    expect([w.at(WED), w.at(THU), w.at(SAT)]).toEqual(['rest', 'wrestling', 'pull']);
  });
  it('later weeks with one there by hand are not given a second by a new weekly one', async () => {
    const w = await week(MON);
    for (const day of [TUE, FRI2]) for (const x of [{ sport: 'run' as const, time: '07:00' }, { routineId: 'arms' }]) await w.did(addExtra(w.all(), { today: MON, day, ...x }));
    const key = (what: string) => dayPlan(w.all(), TUE, MON).items.find((i) => (i.sport ?? i.routine!.id) === what)!.key;
    await w.did(go(w, TUE, FRI, { scope: 'weekly', key: key('run') }));
    await w.did(go(w, TUE, FRI, { scope: 'weekly', clash: 'replace', key: key('arms') }));
    expect([w.at(TUE), w.at(FRI), w.at(FRI2), w.at('2027-01-08')]).toEqual(['wrestling@17:00', 'arms + run@07:00', 'legs + arms + run@07:00', 'arms + run@07:00']);
  });
  it('a week that can\'t trade its sport doesn\'t trade its workout either', async () => {
    const w = await week(MON);
    await w.did(addExtra(w.all(), { today: MON, day: WED2, sport: 'wrestling', time: '17:00' }));
    await w.did(go(w, TUE, WED, { scope: 'weekly', clash: 'swap', key: 'sport:wrestling' }));
    expect([w.at(TUE), w.at(WED), w.at(TUE2), w.at(WED2)]).toEqual(['pull', 'wrestling@17:00', 'wrestling@17:00', 'pull + wrestling@17:00']);
  });
  it('a run done today at that time keeps the weekly one from being today\'s too', async () => {
    const w = await week(TUE);
    await w.did(setSport(w.all(), { today: TUE, weekday: 6, sport: 'run', on: true, time: '08:00' }));
    await w.did(addExtra(w.all(), { today: TUE, day: TUE, sport: 'run', time: '08:00' }));
    await w.sport(TUE, 'run');
    const r = go(w, SAT, TUE2, { scope: 'weekly', key: 'sport:run' });
    expect(r).toMatchObject({ startsOn: TUE2 });
    await w.did(r);
    expect([w.at(TUE), w.at(SAT)]).toEqual(['wrestling@17:00 + run@08:00 done', 'run@08:00']);
  });
  it('a break taken back never shows one workout twice', async () => {
    const w = await week(MON);
    await w.did(addExtra(w.all(), { today: MON, day: THU2, routineId: 'pull' }));
    await w.did(pause(w.all(), { today: MON, from: THU2, to: THU2 }));
    await w.did(go(w, WED, THU, { scope: 'weekly' }));
    await w.did(resume(w.all(), { today: MON, day: THU2 }));
    expect([w.at(THU), w.at(WED2), w.at(THU2)]).toEqual(['pull + wrestling', 'pull', 'pull + wrestling']);
  });
  it('trading by way of a sport, or choosing what already stands beside, makes no second one', async () => {
    const w = await week(MON);
    await w.did(addExtra(w.all(), { today: MON, day: FRI, routineId: 'pull' }));
    await w.did(addExtra(w.all(), { today: MON, day: FRI, sport: 'run' }));
    expect(why(go(w, FRI, WED, { clash: 'swap', key: dayPlan(w.all(), FRI, MON).items.find((i) => i.sport)!.key }))).toBe('already');
    await w.did(setDay(w.all(), { today: MON, day: FRI, routineId: 'pull', scope: 'once' }));
    expect(w.at(FRI)).toBe('pull + run');
    const v = await week(MON);
    await v.did(addExtra(v.all(), { today: MON, day: FRI, routineId: 'pull' }));
    await v.did(setDay(v.all(), { today: MON, day: FRI, routineId: 'pull', scope: 'weekly' }));
    expect(v.at(FRI)).toBe('pull');
  });
  it('no lifting stays no lifting on a coming rotation day that had something set', async () => {
    const w = await week(MON);
    await w.did(setRotation(w.all(), { today: MON, now: w.c.now(), order: ['push', 'pull'] }));
    await w.did(setDay(w.all(), { today: MON, day: WED, routineId: 'legs', scope: 'once' }));
    await w.did(setDay(w.all(), { today: MON, day: WED, routineId: null, scope: 'once' }));
    expect(brief(dayPlan(w.all(), WED, WED))).toBe('open');
  });
  it('a change to another day leaves a second workout planned for today alone', async () => {
    const w = await week(MON);
    await w.train(MON, 'push');
    await w.did(addExtra(w.all(), { today: MON, day: MON, routineId: 'push' }));
    await w.did(setDay(w.all(), { today: MON, day: THU, routineId: 'arms', scope: 'weekly' }));
    expect(w.at(MON)).toBe('push done + push');
  });
  it('one done in the morning doesn\'t settle what is planned for later that day', async () => {
    const w = await week(SAT);
    await w.train(SAT, 'push');
    const undo = await w.did(addExtra(w.all(), { today: SAT, day: SAT, routineId: 'legs' }));
    expect(dayPlan(w.all(), SAT, SAT)).toMatchObject({ state: 'planned', items: [{ state: 'planned' }], unplanned: [expect.any(String)] });
    await undo();
    // nor one moved to today, nor a second of the same
    await w.did(go(w, FRI2, SAT));
    expect(w.at(SAT)).toBe('legs');
    await w.did(addExtra(w.all(), { today: SAT, day: SAT, routineId: 'push' }));
    expect(w.at(SAT)).toBe('legs + push');
    await w.train(SAT, 'legs', true, '18:00');
    expect(w.at(SAT)).toBe('legs done + push');
  });
  it('one done sooner this week stays done when its weekday changes', async () => {
    const w = await week(THU);
    await w.train(WED, 'pull');
    await w.train(THU, 'legs');
    const r = go(w, FRI, SUN, { scope: 'weekly' });
    expect(r).toMatchObject({ startsOn: '2027-01-03' });
    await w.did(r);
    expect([w.at(FRI), w.at(SUN), w.at(FRI2), w.at('2027-01-03')]).toEqual(['legs', 'rest', 'rest', 'legs']);
    // once is a choice for that day, so it still goes
    expect(why(go(w, FRI, SAT))).toBe('ok');
  });
  it('a workout taken off its weekday for good takes the versions made for one day along', async () => {
    const w = await week(TUE), own = () => editRoutine(w.all(), { today: TUE, id: 'legs', only: FRI2, edits: [{ do: 'set', itemId: 'i1', to: { workingSets: 5 } }] });
    await w.did(own());
    await w.did(addExtra(w.all(), { today: TUE, day: TUE, routineId: 'arms' }));
    const back = await w.did(go(w, TUE, FRI, { scope: 'weekly', clash: 'replace' }));
    expect([w.at(FRI), w.at(FRI2)]).toEqual(['arms', 'arms']);
    await back();
    await w.did(setDay(w.all(), { today: TUE, day: FRI, routineId: 'arms', scope: 'weekly' }));
    expect([w.at(FRI), w.at(FRI2)]).toEqual(['arms', 'arms']);
  });
  it('a new weekly workout waits a week when its day was filled by hand', async () => {
    const w = await week(MON);
    await w.did(setDay(w.all(), { today: MON, day: SAT, routineId: 'push', scope: 'once' }));
    await w.did(addExtra(w.all(), { today: MON, day: TUE, routineId: 'arms' }));
    await w.did(go(w, TUE, SAT, { scope: 'weekly' }));
    expect([w.at(TUE), w.at(SAT), w.at('2027-01-02')]).toEqual(['arms + wrestling@17:00', 'push', 'arms']);
  });
  it('two traded, one skipped: it isn\'t back when the other leaves', async () => {
    for (const drop of ['skip', 'replace', 'set'] as const) for (const scope of ['once', 'weekly'] as const) {
      const w = await week(MON), t = { today: MON };
      await w.did(swapDays(w.all(), { ...t, a: WED2, b: FRI2, scope: 'once' }));
      await w.did(drop === 'skip' ? skip(w.all(), { ...t, day: FRI2, key: 'main' }) : drop === 'set' ? setDay(w.all(), { ...t, day: FRI2, routineId: 'arms', scope: 'once' }) : go(w, MON2, FRI2, { clash: 'replace' }));
      await w.did(scope === 'once' ? go(w, WED2, TUE2) : go(w, WED2, MON, { scope, clash: 'swap' }));
      expect(weekPlan(w.all(), MON2, MON, 7).flatMap((d) => d.items.map((i) => i.routine?.id))).not.toContain('pull');
    }
  });
  it('a deleted routine in a past day can\'t be planned again', async () => {
    const w = await week(THU);
    await w.did(deleteRoutine(w.all(), { today: THU, id: 'pull' }));
    expect(why(go(w, WED, FRI, { clash: 'replace' }))).toBe('missing');
    expect(w.at(FRI)).toBe('legs');
  });
  it('a walk on a rest day leaves it a rest day', async () => {
    const w = await week(SAT);
    await w.sport(SAT, 'walk');
    expect(dayPlan(w.all(), SAT, SAT)).toMatchObject({ state: 'rest', unplanned: [`a-${SAT}-walk`] });
  });
});

it('an import that brings a new week or rotation keeps what earlier weeks had', async () => {
  const w = await week(THU);
  const past = weekPlan(w.all(), '2026-12-14', THU, 10).map(brief);
  const set = importedWeek(w.plan(), { weekly: { 2: 'arms' }, rotation: { order: ['push', 'legs'], pointer: 1, perWeek: 3 } }, { today: THU, asOf: 5 });
  expect(set.rotation).toMatchObject({ order: ['push', 'legs'], since: 5 });
  await w.e.commit({ type: 't', label: 't', ops: [{ op: 'update', id: 'plan', set }] });
  expect(weekPlan(w.all(), '2026-12-14', THU, 10).map(brief)).toEqual(past);
  expect(w.at(TUE2)).toBe('arms + wrestling@17:00');
  expect(importedWeek(w.plan(), { weekly: { 2: 'arms' }, rotation: { order: ['push', 'legs'], pointer: 1, perWeek: 2 } }, { today: THU, asOf: 9 })).toEqual({ weekly: { 2: 'arms' }, rotation: { order: ['push', 'legs'], pointer: 1, perWeek: 2, since: 5 } });
});

it('any run of changes keeps every session, skip and one-day change once, previews truthfully, and undoes back to the start', async () => {
  // which of the day's: its workout, its sport, or one beside them
  const key = fc.constantFrom(0, 0, 1, 1, 2, 3);
  const day = fc.integer({ min: 0, max: 13 });
  const scope = fc.constantFrom('once' as const, 'weekly' as const);
  const step = fc.oneof(
    { weight: 4, arbitrary: fc.record({ do: fc.constant('move' as const), day, to: day, key, scope, clash: fc.constantFrom('swap' as const, 'both' as const) }) },
    { weight: 3, arbitrary: fc.record({ do: fc.constant('swap' as const), day, to: day, scope }) },
    { weight: 1, arbitrary: fc.record({ do: fc.constant('train' as const), day }) },
    { weight: 1, arbitrary: fc.record({ do: fc.constant('skip' as const), day, key }) },
    { weight: 1, arbitrary: fc.record({ do: fc.constant('edit' as const), day }) },
    { weight: 2, arbitrary: fc.record({ do: fc.constant('add' as const), day, what: fc.constantFrom({ routineId: 'pull' }, { routineId: 'legs' }, { routineId: 'arms' }, { routineId: 'arms' }, { sport: 'run' as const, time: '07:00' }, { sport: 'run' as const, time: '07:00' }, { sport: 'wrestling' as const, time: '17:00' }, { sport: 'wrestling' as const, time: '19:00' }) }) },
    { weight: 1, arbitrary: fc.record({ do: fc.constant('time' as const), day }) },
  );
  await fc.assert(fc.asyncProperty(fc.constantFrom(MON, TUE, THU, SUN), fc.array(step, { minLength: 1, maxLength: 6 }), async (today, steps) => {
    const w = await week(today);
    const dates = [MON, TUE, WED, THU, FRI, SAT, SUN, MON2, TUE2, WED2, THU2, FRI2, '2027-01-02', '2027-01-03'];
    const twoWeeks = () => weekPlan(w.all(), MON, today, 14).flatMap((d) => d.items);
    const id = (i: PlannedItem) => i.sport ?? (i.routine!.basedOn ?? i.routine!.id);
    const planned = twoWeeks().map(id);
    let edited = 0;
    /** what is added by itself and then made weekly */
    const series: string[] = [];
    const undos: (() => Promise<void>)[] = [];
    for (const s of steps) {
      const on = dates[s.day];
      if (s.do === 'train') { if (undos.length) continue; const r = routineFor(w.all(), on); if (r && on <= today) await w.train(on, r.id); continue; }
      const its = dayPlan(w.all(), on, today).items;
      const it = 'key' in s ? (s.key > 1 ? its[s.key] : its.find((i) => i.key === (s.key ? 'sport:wrestling' : 'main'))) : its.find((i) => (s.do === 'time' ? i.sport : i.key === 'main'));
      const starts = 'key' in s && s.do === 'move' && s.scope === 'weekly' && !!it && (it.from === 'extra' || it.from === 'set' || (it.from === 'moved' && ['arms', 'run'].includes(id(it)) && !series.includes(id(it))));
      if ('key' in s && (!it || (starts && (!['arms', 'run'].includes(id(it)) || series.includes(id(it)))))) continue;
      const before = twoWeeks().map(id);
      const r = s.do === 'move' ? move(w.all(), { today, day: on, key: it!.key, to: dates[s.to], scope: s.scope, clash: s.scope === 'weekly' ? 'swap' : s.clash })
        : s.do === 'swap' ? swapDays(w.all(), { today, a: on, b: dates[s.to], scope: s.scope })
        : s.do === 'skip' ? skip(w.all(), { today, day: on, key: it!.key })
        : s.do === 'add' ? addExtra(w.all(), { today, day: on, ...s.what })
        : s.do === 'time' ? (it && !its.some((i) => i.sport && i.time === '19:00') ? setSportTime(w.all(), { today, day: on, key: it.key, time: '19:00', scope: 'once' }) : null)
        : it ? editRoutine(w.all(), { today, id: it.routine!.id, only: on, edits: [{ do: 'set', itemId: 'i1', to: { workingSets: 4 + undos.length } }] }) : null;
      if (!r?.ok) continue;
      undos.push(await w.did(r));
      if (s.do === 'skip') { planned.splice(planned.indexOf(id(it!)), 1); if (it!.onlyToday) edited--; }
      if (s.do === 'edit' && !it!.onlyToday) edited++;
      if (s.do === 'add') planned.push(s.what.routineId ?? s.what.sport!);
      // a trade of weekdays makes one that stood there by itself weekly too
      const made = starts ? id(it!) : s.do === 'swap' && s.scope === 'weekly' && !series.includes('arms') && Object.values(w.plan().weekly).includes('arms') ? 'arms' : undefined;
      if (made) {
        const what = made, n = (xs: string[]) => xs.filter((x) => x === what).length;
        series.push(what);
        // every week has it from now on, and no week lost one it had
        expect(n(twoWeeks().map(id))).toBeGreaterThanOrEqual(n(before));
        planned.push(...Array<string>(n(twoWeeks().map(id)) - n(before)).fill(what));
      }
      // four weeks from now everything still happens exactly once
      expect(weekPlan(w.all(), '2027-01-18', today).flatMap((d) => d.items.map(id)).sort()).toEqual([...series, 'legs', 'pull', 'push', 'wrestling', 'wrestling'].sort());
      // and in these two weeks nothing is lost, doubled, or back after it was skipped
      expect(twoWeeks().map(id).sort()).toEqual([...planned].sort());
      expect(twoWeeks().filter((i) => i.onlyToday)).toHaveLength(edited);
      // never the same workout to do twice on a day, or one sport twice at the same time (one done and one more to do is fine)
      const same = twoWeeks().filter((i) => i.state !== 'done').map((i) => `${i.day} ${id(i)} ${i.sport ? i.time : ''}`);
      expect(same.filter((x, k) => same.indexOf(x) !== k)).toEqual([]);
    }
    for (const u of undos.reverse()) await u();
    w.e.close();
  }), { numRuns: Number(process.env.RUNS ?? 60) });
}, 60_000);

it('"Your week" opens on the first week with a plan in it, and on this one whenever it has something to say', async () => {
  // made on a Sunday, it starts tomorrow: this week would be seven days of nothing (OnePlus, 27 Dec)
  const a = await week(SUN, false), all = () => a.e.allRecords();
  expect(firstWeek(all(), SUN)).toBe(MON);
  const made = setWeek(all(), { today: SUN, weekly: { 1: 'push', 5: 'legs' } });
  if (!('ops' in made)) throw new Error('no week');
  expect((await a.e.commit({ type: 'week.change', label: 'x', source: 'tap', ops: made.ops })).status).toBe('saved');
  expect([firstWeek(all(), SUN), firstWeek(all(), MON2)]).toEqual([MON2, MON2]);
  // trained this week without a plan: that is what they come to see
  await a.e.commit({ type: 'x', label: 'x', ops: [{ op: 'create', record: { id: 'w', kind: 'session', day: SAT, name: 'Push', routineId: 'push', state: 'finished', startedAt: Date.parse(`${SAT}T10:00:00+01:00`), endedAt: Date.parse(`${SAT}T11:00:00+01:00`), pausedMs: 0, events: [] } as unknown as NewRecord }] });
  expect(firstWeek(all(), SUN)).toBe(MON);
  // a plan that has been there a while, on any day of the week
  const b = await week(SUN); for (const d of [MON, WED, SUN]) expect(firstWeek(b.e.allRecords(), d)).toBe(MON);
});

it('"Your week" begins at the first day the plan has something to say about', async () => {
  // made on a Tuesday: Monday is over and was never part of it. From another Monday on it is the whole week again
  const a = await week(TUE, false), all = () => a.e.allRecords(), shown = (today: string, from = MON) => fromThePlan(weekPlan(all(), from, today, 7), today).map((d) => d.day);
  expect(shown(TUE)).toHaveLength(7); // no plan at all: nothing is hidden, so there is something to tap
  const made = setWeek(all(), { today: TUE, weekly: { 3: 'pull', 5: 'legs' } });
  if (!('ops' in made)) throw new Error('no week');
  await a.e.commit({ type: 'week.change', label: 'x', source: 'tap', ops: made.ops });
  expect([shown(TUE)[0], shown(TUE).length]).toEqual([TUE, 6]);
  expect([shown(MON2, MON2)[0], shown(MON2, MON2).length]).toEqual([MON2, 7]);
});
