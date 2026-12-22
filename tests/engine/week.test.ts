import { afterEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { Engine } from '../../src/engine/engine';
import type { ActivityType, AnyRecord, Plan } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { finishSession, startSession } from '../../src/engine/workout';
import {
  addExtra, after, didNotTrain, type DayPlan, doInstead, type Edit, importedWeek, move, notLogged, pause, type Refused, resume, routineFor, setDay, setRotation, setSport, setSportTime, setWeek, skip, swapDays, dayPlan, weekPlan, whichOne,
} from '../../src/engine/week';
import { deleteRoutine } from '../../src/engine/routines';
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
    const before = show(all(), day.today), preview = show(after(all(), r), day.today);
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

it('any run of changes keeps every workout once a week, previews truthfully, and undoes back to the start', async () => {
  const key = fc.constantFrom('main', 'sport:wrestling');
  const day = fc.integer({ min: 0, max: 13 });
  const step = fc.oneof(
    fc.record({ do: fc.constant('move' as const), day, to: day, key, scope: fc.constantFrom('once' as const, 'weekly' as const), clash: fc.constantFrom('swap' as const, 'both' as const) }),
    fc.record({ do: fc.constant('swap' as const), day, to: day, scope: fc.constantFrom('once' as const, 'weekly' as const) }),
    fc.record({ do: fc.constant('train' as const), day }),
  );
  await fc.assert(fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 6 }), async (steps) => {
    const w = await week(TUE);
    const dates = [MON, TUE, WED, THU, FRI, SAT, SUN, MON2, TUE2, WED2, THU2, FRI2, '2027-01-02', '2027-01-03'];
    const undos: (() => Promise<void>)[] = [];
    for (const s of steps) {
      if (s.do === 'train') { if (undos.length) continue; const r = routineFor(w.all(), dates[s.day]); if (r && dates[s.day] <= TUE) await w.train(dates[s.day], r.id); continue; }
      const r = s.do === 'move' ? move(w.all(), { today: TUE, day: dates[s.day], key: s.key, to: dates[s.to], scope: s.scope, clash: s.scope === 'weekly' ? 'swap' : s.clash })
        : swapDays(w.all(), { today: TUE, a: dates[s.day], b: dates[s.to], scope: s.scope });
      if (r.ok) undos.push(await w.did(r));
      // four weeks from now everything still happens exactly once
      const later = weekPlan(w.all(), '2027-01-18', TUE).flatMap((d) => d.items.map((i) => i.routine?.id ?? i.sport)).sort();
      expect(later).toEqual(['legs', 'pull', 'push', 'wrestling', 'wrestling']);
      // and in these two weeks nothing is lost or doubled
      const near = weekPlan(w.all(), MON, TUE, 14).flatMap((d) => d.items.map((i) => i.routine?.id)).filter(Boolean).sort();
      expect(near).toEqual(['legs', 'legs', 'pull', 'pull', 'push', 'push']);
      expect(weekPlan(w.all(), MON, TUE, 14).flatMap((d) => d.items.filter((i) => i.sport))).toHaveLength(4);
    }
    for (const u of undos.reverse()) await u();
    w.e.close();
  }), { numRuns: Number(process.env.RUNS ?? 60) });
}, 60_000);
