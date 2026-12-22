// The home's buttons writing his real data (src/home/write.ts), through a real engine: each press is one engine action
// with its own Undo, decided from the records at the press, never twice, never on a day or a set that has moved on.
import { describe, expect, it } from 'vitest';
import type { NewRecord } from '../../src/engine/plan';
import type { FoodLog, Session, WorkSet } from '../../src/engine/model';
import { discardSession, openDrafts } from '../../src/engine/workout';
import { realFacts } from '../../src/home/real';
import { home, type Facts } from '../../src/home/story';
import { Presenter } from '../../src/home/present';
import { afterPress, homeDock, honest, NOTE, PILL, writeFor, type Write } from '../../src/home/write';

const action = (w: Write) => { if (!w.ok) throw new Error(w.why); return w.action; };
import { fresh, TZ } from '../engine/helpers';

// the helper clock: Monday 2 Nov 2026, 10:00 in Copenhagen (UTC+1)
const at = (d: number, h: number, m = 0) => Date.UTC(2026, 10, d, h - 1, m);
const food = (id: string, d: number, h: number, meal = 'lunch') => ({ op: 'create' as const, record: { id, kind: 'food', at: at(d, h), tz: TZ,
  name: 'Skyr', meal, foodRef: 'dtu:1693', dataSource: 'reference', portion: { amount: 200, unit: 'g' }, grams: 200, estimated: false, nutrients: { kcal: 130, protein: 22 } } as NewRecord });

async function day() {
  const f = await fresh();
  await f.e.commit({ type: 'setup', label: 'setup', ops: [
    { op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 90, targets: { protein: 160 } } as NewRecord },
    { op: 'create', record: { id: 'r-push', kind: 'routine', name: 'Push', items: [{ id: 'i1', exerciseId: 'pull-up', warmupSets: 0, workingSets: 2, repMin: 8, repMax: 10, restSec: 120 }] } as NewRecord },
    { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 1: 'r-push' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: { 1: ['wrestling'] } } as NewRecord },
    // skyr at lunch on four of the last days: his usual lunch
    // (day 0 of November is 31 October)
    food('l1', -5, 12, 'lunch'), food('l2', -3, 12, 'lunch'), food('l3', -1, 12, 'lunch'), food('l4', 0, 12, 'lunch'),
  ] });
  return f;
}
type F = Awaited<ReturnType<typeof day>>;
const facts = (f: F, ms: number) => realFacts(f.e.allRecords(), ms, TZ);
const story = (f: F, ms: number) => home({ ...facts(f, ms), seen: { 'ask:0': 'v1' }, visit: 'v1' } as Facts, 'en');
const press = async (f: F, ms: number) => {
  const h = story(f, ms);
  const w = writeFor(h.pill!.cmd, f.e.allRecords(), ms, TZ, facts(f, ms).food.usual);
  if (!w.ok) return { h, w, result: undefined };
  return { h, w, result: await f.e.commit({ ...w.action, source: 'tap' }) };
};

describe('the home writes his real data', () => {
  it("Start starts today's planned workout once; Undo takes it back and Start works again", async () => {
    const f = await day();
    const t = at(2, 10);
    const h = story(f, t);
    expect(h.pill).toMatchObject({ title: 'Push', detail: '1 exercise', button: 'Start' });
    const cmd = h.pill!.cmd;
    const first = writeFor(cmd, f.e.allRecords(), t, TZ);
    expect(first.ok).toBe(true);
    const r = await f.e.commit(action(first));
    expect(openDrafts(f.e.allRecords())).toMatchObject([{ name: 'Push', routineId: 'r-push', state: 'active' }]);
    // a second tap, or a start from Train meanwhile: never two workouts
    expect(writeFor(cmd, f.e.allRecords(), t, TZ)).toEqual({ ok: false, why: 'busy' });
    await f.e.undo(r.action!.id);
    expect(openDrafts(f.e.allRecords())).toEqual([]);
    expect(writeFor(cmd, f.e.allRecords(), t, TZ).ok).toBe(true);
  });

  it('an extra round of a workout already done today has its own Start (Codex)', async () => {
    const f = await day();
    await f.e.commit({ type: 't', label: 't', ops: [
      { op: 'create', record: { id: 'am', kind: 'session', day: '2026-11-02', at: at(2, 7), tz: TZ, name: 'Push', routineId: 'r-push', state: 'finished', startedAt: at(2, 7), endedAt: at(2, 8), events: [], pausedMs: 0 } as NewRecord },
      { op: 'update', id: 'plan', set: { extras: [{ id: 'px1', date: '2026-11-02', routineId: 'r-push' }] } },
    ] });
    const cmd = story(f, at(2, 10)).pill!.cmd;
    expect(cmd).toEqual({ kind: 'start', sessionId: 'plan:2026-11-02:r-push:px1' });
    const w = writeFor(cmd, f.e.allRecords(), at(2, 10), TZ);
    expect(w.ok).toBe(true);
    await f.e.commit(action(w));
    expect(openDrafts(f.e.allRecords())).toMatchObject([{ routineId: 'r-push', state: 'active' }]);
    // the first one stays done
    expect(writeFor({ kind: 'start', sessionId: 'plan:2026-11-02:r-push' }, f.e.allRecords().filter((r) => r.kind !== 'session' || r.id === 'am'), at(2, 10), TZ)).toEqual({ ok: false, why: 'done' });
  });

  it('a Start tapped while an Undo is still bringing a thrown-away workout back waits for it: never two workouts', async () => {
    const f = await day();
    const t = at(2, 10);
    const cmd = story(f, t).pill!.cmd;
    const started = await f.e.commit(action(writeFor(cmd, f.e.allRecords(), t, TZ)));
    const s = openDrafts(f.e.allRecords())[0] as Session;
    const thrown = await f.e.commit({ type: 'session.discard', label: 'thrown', ops: discardSession(s, t + 60_000) });
    expect(started.status).toBe('saved');
    // the Undo is on its way; the home settles first, as Train's Start does, then decides
    void f.e.undo(thrown.action!.id);
    await f.e.settle();
    expect(writeFor(cmd, f.e.allRecords(), t + 120_000, TZ)).toEqual({ ok: false, why: 'busy' });
  });

  it('Start through a whole workout, end to end on the engine: Start, Done, Skip, Done, then every Undo in turn', async () => {
    const f = await day();
    const ids: string[] = [];
    const step = async (ms: number, button: string) => {
      const { h, result } = await press(f, ms);
      expect(h.pill!.button).toBe(button);
      expect(result!.status).toBe('saved');
      ids.push(result!.action!.id);
    };
    await step(at(2, 10), 'Start');
    await step(at(2, 10, 2), 'Done');
    await step(at(2, 10, 3), 'Skip');
    await step(at(2, 10, 5), 'Done');
    const sets = () => (f.e.allRecords().filter((r) => r.kind === 'set' && !r.deleted) as WorkSet[]).filter((x) => x.done).length;
    expect(sets()).toBe(2);
    for (const id of ids.reverse()) expect((await f.e.undo(id)).status).toBe('saved');
    expect(sets()).toBe(0);
    expect(openDrafts(f.e.allRecords())).toEqual([]);
  });

  it('a Start left on the screen past midnight writes nothing: the day it named is over', async () => {
    const f = await day();
    const cmd = story(f, at(2, 10)).pill!.cmd;
    expect(writeFor(cmd, f.e.allRecords(), at(3, 0, 5), TZ)).toEqual({ ok: false, why: 'stale' });
  });

  it('Done ticks the set it showed with the numbers it showed, starts the rest, and never ticks it twice', async () => {
    const f = await day();
    await press(f, at(2, 10));
    const { h } = await press(f, at(2, 10, 2));
    expect(h.pill).toMatchObject({ title: 'Pull-up × 8', detail: 'Set 1 of 2', button: 'Done' });
    const cmd = h.pill!.cmd as { setId: string };
    const set = f.e.get<'set'>(cmd.setId) as WorkSet;
    expect(set.done).toMatchObject({ reps: 8 });
    expect((openDrafts(f.e.allRecords())[0] as Session).rest).toMatchObject({ totalSec: 120, afterSetId: cmd.setId });
    // the same press again (a double tap, or the set ticked in Train): nothing more
    expect(writeFor(h.pill!.cmd, f.e.allRecords(), at(2, 10, 2), TZ)).toEqual({ ok: false, why: 'done' });
  });

  it('Undo on a set takes back that set alone', async () => {
    const f = await day();
    await press(f, at(2, 10));
    const { h, result } = await press(f, at(2, 10, 2));
    await f.e.undo(result!.action!.id);
    const set = f.e.get<'set'>((h.pill!.cmd as { setId: string }).setId) as WorkSet;
    expect(set.done).toBeUndefined();
    expect((openDrafts(f.e.allRecords())[0] as Session).rest).toBeUndefined();
  });

  it('Skip ends the rest it showed, only while that rest runs', async () => {
    const f = await day();
    await press(f, at(2, 10));
    await press(f, at(2, 10, 2));
    const { h } = await press(f, at(2, 10, 3));
    expect(h.pill).toMatchObject({ button: 'Skip' });
    expect((openDrafts(f.e.allRecords())[0] as Session).rest).toBeUndefined();
    expect(writeFor(h.pill!.cmd, f.e.allRecords(), at(2, 10, 3), TZ)).toEqual({ ok: false, why: 'stale' });
  });

  it('Done on a paused workout brings it back, as Train does', async () => {
    const f = await day();
    await press(f, at(2, 10));
    const s = openDrafts(f.e.allRecords())[0] as Session;
    const cmd = story(f, at(2, 10, 1)).pill!.cmd;
    await f.e.commit({ type: 'session.pause', label: 'pause', ops: [{ op: 'update', id: s.id, set: { state: 'paused', pausedAt: at(2, 10, 1) } }] });
    const w = writeFor(cmd, f.e.allRecords(), at(2, 10, 5), TZ);
    expect(w.ok).toBe(true);
    await f.e.commit(action(w));
    expect((openDrafts(f.e.allRecords())[0] as Session).state).toBe('active');
  });

  it('Log copies his usual lunch as he last ate it, once; Undo removes it; a lunch logged in Food stops it', async () => {
    const f = await day();
    // Tuesday: no workout planned, lunchtime
    const t = at(3, 12);
    const h = story(f, t);
    expect(h.pill).toMatchObject({ title: 'Skyr', detail: '200 g · 22 g protein', button: 'Log' });
    const { result } = await press(f, t);
    const today = (f.e.allRecords().filter((r) => r.kind === 'food' && !r.deleted) as FoodLog[]).filter((r) => r.day === '2026-11-03');
    expect(today).toMatchObject([{ name: 'Skyr', meal: 'lunch', portion: { amount: 200, unit: 'g' }, nutrients: { protein: 22 } }]);
    expect(writeFor(h.pill!.cmd, f.e.allRecords(), t, TZ)).toEqual({ ok: false, why: 'done' });
    await f.e.undo(result!.action!.id);
    expect(writeFor(h.pill!.cmd, f.e.allRecords(), t, TZ).ok).toBe(true);
    const chicken = food('x', 3, 12, 'lunch');
    await f.e.commit({ type: 'food.log', label: 'chicken', ops: [{ ...chicken, record: { ...chicken.record, name: 'Chicken' } as NewRecord }] });
    expect(writeFor(h.pill!.cmd, f.e.allRecords(), t, TZ)).toEqual({ ok: false, why: 'done' });
  });

  it('an old planned-meal marker is copied as the food it stands for, never as its zeros', async () => {
    const f = await fresh();
    const marker = (n: string, d: number) => ({ op: 'create' as const, record: { id: `pm${n}lunch`, kind: 'food', at: at(d, 12), tz: TZ, name: 'meal:lunch', meal: 'lunch',
      dataSource: 'quick', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0 } } as NewRecord });
    await f.e.commit({ type: 'setup', label: 'setup', ops: [marker('a', -5), marker('b', -3), marker('c', -1), marker('d', 0)] });
    const t = at(3, 12);
    const h = home({ ...realFacts(f.e.allRecords(), t, TZ), seen: {}, visit: 'v1' } as Facts, 'en');
    expect(h.pill).toMatchObject({ title: 'Chicken, rice and salad', button: 'Log' });
    await f.e.commit(action(writeFor(h.pill!.cmd, f.e.allRecords(), t, TZ, realFacts(f.e.allRecords(), t, TZ).food.usual)));
    const copy = (f.e.allRecords().filter((r) => r.kind === 'food' && !r.deleted) as FoodLog[]).find((r) => r.day === '2026-11-03');
    expect(copy).toMatchObject({ name: 'Chicken, rice and salad', foodRef: 'window:meal:lunch', nutrients: { protein: 45 } });
  });

  it('a press taken back in Train is free again; a second tap while its Undo shows is not', () => {
    const p = new Presenter();
    const pill = { title: 'Dips × 8', button: 'Done', cmd: { kind: 'doneSet' as const, workoutId: 'w', setId: 's', set: 1, lift: 'Dips', reps: 8 } };
    expect(p.act(pill, 0)).not.toBeNull();
    p.release(pill.cmd);
    expect(p.pressed(pill.cmd)).toBe(true);
    // its 4 s of Undo over, then unticked in Train: Done works again
    p.show({ ...realFacts([], 5000, TZ) } as never, 'en', 5000);
    p.release(pill.cmd);
    expect(p.pressed(pill.cmd)).toBe(false);
    expect(p.act(pill, 6000)).not.toBeNull();
  });

  it('buttons keep their verb only where the tap does the thing; the rest read Open', () => {
    const pill = (cmd: object, button: string) => ({ story: 'running' as const, pill: { title: 't', button, cmd: cmd as never } });
    expect(honest(pill({ kind: 'doneSet', workoutId: 'w', setId: 's', set: 1, lift: 'x', reps: 8 }, 'Done'), 'en').pill!.button).toBe('Done');
    expect(honest(pill({ kind: 'skipRest', workoutId: 'w', afterSetId: 's' }, 'Skip'), 'en').pill!.button).toBe('Skip');
    expect(honest(pill({ kind: 'start', sessionId: 'plan:2026-11-02:r' }, 'Start'), 'en').pill!.button).toBe('Start');
    expect(honest(pill({ kind: 'logMeal', day: 0, slot: 'lunch', meal: 'x', portion: '', protein: 1, ref: 'f' }, 'Log'), 'en').pill!.button).toBe('Log');
    // a sport day, ending a workout, a paused one, a meal with nothing to copy: the screen does it
    expect(honest(pill({ kind: 'start', sessionId: 'activity:2026-11-02:wrestling' }, 'Start'), 'en').pill!.button).toBe('Open');
    expect(honest(pill({ kind: 'end', workoutId: 'w' }, 'End'), 'da').pill!.button).toBe('Åbn');
    expect(honest(pill({ kind: 'open', workoutId: 'w' }, 'Open'), 'en').pill!.button).toBe('Open');
    expect(honest(pill({ kind: 'logMeal', day: 0, slot: 'lunch', meal: 'x', portion: '', protein: 1 }, 'Log'), 'en').pill!.button).toBe('Open');
  });
});

describe('after a press', () => {
  it('a press this home just carried out does nothing when tapped again; a press refused for another reason opens the screen', () => {
    expect(afterPress.refused(true)).toBe('nothing');
    expect(afterPress.refused(false)).toBe('open');
  });

  it("Start's Undo goes with the workout it brings up; Done, Skip and Log keep theirs on the pill", () => {
    expect(afterPress.undoIn({ kind: 'start', sessionId: 'plan:2026-11-02:r-push' } as never)).toBe('note');
    for (const kind of ['doneSet', 'skipRest', 'logMeal']) expect(afterPress.undoIn({ kind } as never)).toBe('pill');
  });

  it('a note never covers the pill, with or without a minimised workout under it', () => {
    for (const mini of [0, 64]) {
      const pillTop = PILL.above + PILL.height + mini;
      const dock = homeDock(true);
      // ui/Toast: 12 above the tab bar, plus the dock and 10 when there is one, plus the minimised bar
      const noteBottom = NOTE.above + (dock ? dock + NOTE.dockGap : 0) + mini;
      expect(noteBottom - pillTop).toBe(8);
    }
    expect(homeDock(false)).toBe(0);
  });
});
