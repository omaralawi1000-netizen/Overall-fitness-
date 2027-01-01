import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { readProposal, type Proposal } from '../../src/coach/actions';
import type { Engine } from '../../src/engine/engine';
import { searchFoods } from '../../src/food/search';
import type { NewRecord } from '../../src/engine/plan';
import { BY_NAME, COMMANDS, readRequest } from '../../src/contracts/commands';
import { LOCAL_ONLY, runEngineCommand } from '../../src/contracts/run';
import { startSession } from '../../src/engine/workout';
import { clock, fresh, TZ } from '../engine/helpers';

const file = JSON.parse(readFileSync('src/contracts/examples/commands.json', 'utf8')) as {
  valid: Record<string, unknown>[]; invalid: { why: string; request: Record<string, unknown> }[];
};

describe('the one list of commands', () => {
  it('has unique names, each with a plain description and at least one surface', () => {
    expect(new Set(COMMANDS.map((c) => c.name)).size).toBe(COMMANDS.length);
    for (const c of COMMANDS) {
      expect(c.name).toMatch(/^[a-z]+\.[a-z_]+$/);
      expect(c.says.length, c.name).toBeGreaterThanOrEqual(8);
      expect(c.from.length, c.name).toBeGreaterThan(0);
    }
  });

  it('covers every action the Coach has today, once', () => {
    // A new Coach action that is not in the list fails to compile here.
    const coach: Record<Proposal['name'], true> = { set_target: true, remember: true, forget: true, shorten_workout: true, check_in: true,
      close_check_in: true, quiet_check_ins: true, log_water: true, log_weight: true, move_session: true, skip_sessions: true, log_food: true,
      fix_food: true, fix_log: true, log_set: true, undo_set_log: true, fix_sets: true, copy_foods: true, log_foods: true, log_activity: true, start_workout: true, move_planned: true, change_plan: true, undo_last: true,
      log_sets: true, log_sleep: true, log_measure: true, delete_entry: true };
    const mapped = COMMANDS.flatMap((c) => (c.coach ? [c.coach] : []));
    expect([...mapped].sort()).toEqual(Object.keys(coach).sort());
  });

  it('the live-workout commands are the core\'s alone (every one has a case in journal-cases.json, checked there)', () => {
    for (const c of COMMANDS.filter((x) => x.owner === 'core')) expect(c.coach, c.name).toBeUndefined();
    expect(COMMANDS.filter((x) => x.owner === 'core').map((c) => c.name)).toEqual(['workout.start', 'workout.adopt', 'set.done', 'set.adjust', 'rest.add', 'rest.skip',
      'workout.pause', 'workout.resume', 'undo.last', 'workout.edit', 'workout.finish', 'rest.alarm', 'rest.alerted', 'clock.moved']);
  });

  it('only the system can say a rest is over', () => {
    expect(BY_NAME.get('rest.alarm')!.from).toEqual(['system']);
    expect(BY_NAME.get('rest.alerted')!.from).toEqual(['system']);
  });
});

describe('the example requests (src/contracts/examples/commands.json)', () => {
  for (const r of file.valid) it(`accepts ${String(r.requestId)} (${String(r.command)})`, () => expect(readRequest(r)).toMatchObject({ ok: true }));
  for (const x of file.invalid) it(`turns away: ${x.why}`, () => expect(readRequest(x.request)).toMatchObject({ ok: false }));
});

describe('running an engine command', () => {
  const open: Engine[] = [];
  afterEach(() => { open.splice(0).forEach((e) => e.close()); });
  const at = Date.parse('2026-12-07T09:00:00+01:00');

  it('goes through the Coach\'s checked pipeline, as one Undo-able action named by the request id', async () => {
    const { e } = await fresh({ c: clock(at) });
    open.push(e);
    const r = { requestId: 'tap-water-1', command: 'water.log', source: 'screen', atWall: at, params: { ml: 250 } };
    const a = await runEngineCommand(e, r, { now: at, tz: TZ });
    expect(a).toMatchObject({ status: 'accepted', actionId: 'tap-water-1' });
    expect(e.all('water').map((w) => w.ml)).toEqual([250]);
    // a screen entry is recorded as his tap, never as the Coach's change
    expect(e.actions().find((x) => x.id === 'tap-water-1')?.source).toBe('tap');
    expect(e.all('water')[0].source).toBe('tap');
    // the same request again gets the first answer, not a second glass
    expect(await runEngineCommand(e, r, { now: at, tz: TZ })).toEqual(a);
    expect(e.all('water')).toHaveLength(1);
    await e.undo('tap-water-1');
    expect(e.all('water')).toHaveLength(0);
  });

  it('a log for an earlier day lands on that day', async () => {
    const { e } = await fresh({ c: clock(at) });
    open.push(e);
    const r = { requestId: 'water-yday', command: 'water.log', source: 'screen', atWall: at, params: { ml: 500, day: '2026-12-06' } };
    expect(await runEngineCommand(e, r, { now: at, tz: TZ })).toMatchObject({ status: 'accepted' });
    expect(e.all('water').map((x) => x.day)).toEqual(['2026-12-06']);
  });

  it('logs a set by words through the same list (set.log), checked against the set\'s revision', async () => {
    const { e } = await fresh({ c: clock(at) });
    open.push(e);
    const { ops } = startSession({ id: 'w', now: at, day: '2026-12-07', name: 'Push', slots: [{ id: 'x', exerciseId: 'bench-press', sets: [{ id: 's', planned: { kg: 80, reps: 8 } }] }] });
    await e.commit({ id: 'start', type: 'workout.start', label: 'start', ops });
    const set = e.get<'set'>('s')!;
    const r = { requestId: 'say-1', command: 'set.log', source: 'voice', atWall: at, params: { sessionId: 'w', setId: 's', setRev: set.rev, reps: 8, kg: 80 } };
    expect(await runEngineCommand(e, r, { now: at, tz: TZ })).toMatchObject({ status: 'accepted' });
    expect(e.get<'set'>('s')!.done).toMatchObject({ kg: 80, reps: 8 });
    expect(e.actions().find((x) => x.id === 'say-1')?.source).toBe('voice');
  });

  it('logs a food, a practice and an undo from their own parameters', async () => {
    const { e } = await fresh({ c: clock(at) });
    open.push(e);
    const run = (requestId: string, command: string, params: object) => runEngineCommand(e, { requestId, command, source: 'screen', atWall: at, params }, { now: at, tz: TZ });
    const foodId = searchFoods('skyr')[0].food.id;
    expect(await run('f-1', 'food.log', { foodId, amount: 200, unit: 'g', meal: 'lunch' })).toMatchObject({ status: 'accepted' });
    expect(e.all('food')).toMatchObject([{ grams: 200, meal: 'lunch', source: 'tap' }]);
    expect(await run('a-1', 'activity.log', { type: 'run', minutes: 28, distanceM: 5000 })).toMatchObject({ status: 'accepted' });
    expect(e.all('activity')).toMatchObject([{ type: 'run', distanceM: 5000, durationSec: 1680 }]);
    expect(await run('a-2', 'activity.log', { type: 'chess', minutes: 28 })).toMatchObject({ status: 'refused' });
    expect(await run('u-1', 'change.undo', { actionId: 'f-1' })).toMatchObject({ status: 'accepted' });
    expect(e.all('food')).toEqual([]);
    expect(await run('u-2', 'change.undo', { actionId: 'nope' })).toMatchObject({ status: 'refused' });
  });

  it('every engine command reaches an implementation: the AI\'s reader or the local list, never "unknown action"', () => {
    for (const c of COMMANDS) {
      if (!c.coach || LOCAL_ONLY.has(c.coach)) continue;
      const read = readProposal({ name: c.coach });
      expect('error' in read ? read.error : '', c.name).not.toMatch(/unknown action/);
    }
  });

  it('plan.skip with routine "all" skips every planned workout, as the reader means it', async () => {
    const { e } = await fresh({ c: clock(at) });
    open.push(e);
    await e.commit({ type: 'setup', label: 'setup', ops: [
      { op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} } as NewRecord },
      { op: 'create', record: { id: 'r-push', kind: 'routine', name: 'Push', items: [] } as NewRecord },
      { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 2: 'r-push' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: {} } as NewRecord },
    ] });
    const r = { requestId: 'skip-all', command: 'plan.skip', source: 'screen', atWall: at, params: { from: '2026-12-07', to: '2026-12-13', routine: 'all' } };
    expect(await runEngineCommand(e, r, { now: at, tz: TZ })).toMatchObject({ status: 'accepted' });
  });

  it('quiets a topic he asked the Coach to leave (checkin.quiet)', async () => {
    const { e } = await fresh({ c: clock(at) });
    open.push(e);
    const r = { requestId: 'quiet-weight', command: 'checkin.quiet', source: 'screen', atWall: at, params: { topic: 'weight' } };
    expect(await runEngineCommand(e, r, { now: at, tz: TZ })).toMatchObject({ status: 'accepted', actionId: 'quiet-weight' });
    expect(e.all('coachItem').map((x) => x.quietTopic)).toEqual(['weight']);
  });

  it('a retry of a command whose own change made its check false still gets the first answer', async () => {
    const { e } = await fresh({ c: clock(at) });
    open.push(e);
    const r = { requestId: 'kcal-1', command: 'target.set', source: 'coach', atWall: at, params: { key: 'kcal', value: 2400 } };
    const a = await runEngineCommand(e, r, { now: at, tz: TZ });
    expect(a).toMatchObject({ status: 'accepted', actionId: 'kcal-1' });
    expect(await runEngineCommand(e, r, { now: at, tz: TZ })).toEqual(a);
  });

  it('refuses a live-workout command and an invalid request without touching anything', async () => {
    const { e } = await fresh({ c: clock(at) });
    open.push(e);
    const live = { requestId: 'd', command: 'set.done', source: 'screen', atWall: at, atMono: 1, workoutId: 'w', forRev: 1, params: { setId: 's' } };
    expect(await runEngineCommand(e, live, { now: at, tz: TZ })).toMatchObject({ status: 'refused' });
    expect(await runEngineCommand(e, { requestId: 'w', command: 'water.log', source: 'lock', atWall: at, params: { ml: 250 } }, { now: at, tz: TZ })).toMatchObject({ status: 'refused' });
    expect(e.actions()).toHaveLength(0);
  });
});
