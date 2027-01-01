import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { COMMANDS } from '../../src/contracts/commands';
import { decide, LATE_ALERT_MS, nextSet, readLine, readState, ReferenceCore, repair, type CoreState, type JournalLine } from '../../src/contracts/journal';

interface Step { request: Record<string, unknown>; expect: Record<string, unknown> }
interface Cases { defaults: Record<string, unknown>; start: Record<string, unknown>; cases: { name: string; plan: string; steps: Step[] }[] }
const file: Cases = JSON.parse(readFileSync('src/contracts/examples/journal-cases.json', 'utf8'));
const req = (r: Record<string, unknown>) => ({ ...file.defaults, ...r });

function started() {
  const core = new ReferenceCore();
  expect(core.handle(req(file.start))).toEqual({ status: 'accepted', seq: 1, rev: 1 });
  return core;
}

describe('the journal cases (src/contracts/examples/journal-cases.json)', () => {
  for (const c of file.cases) {
    it(c.name, () => {
      const core = started();
      for (const [i, step] of c.steps.entries()) {
        const at = `step ${i + 1} (${String(step.request.requestId)})`;
        const before = core.lines.length;
        const answer = core.handle(req(step.request));
        const x = step.expect;
        const s = core.state!;
        const line = core.lines.length > before ? core.lines[core.lines.length - 1] : undefined;
        expect(answer.status, at).toBe(x.status);
        if (x.reason !== undefined) expect(answer.status === 'refused' && answer.reason, at).toBe(x.reason);
        if (x.rev !== undefined) expect(s.rev, at).toBe(x.rev);
        if (x.seq !== undefined) expect(answer.status === 'accepted' && answer.seq, at).toBe(x.seq);
        if (x.next !== undefined) expect(nextSet(s.sets)?.id ?? null, at).toBe(x.next);
        if (x.rest !== undefined) x.rest === null ? expect(s.rest, at).toBeNull() : expect(s.rest, at).toMatchObject(x.rest as object);
        if (x.paused !== undefined) expect(!!s.paused, at).toBe(x.paused);
        if (x.shift !== undefined) expect(line?.effect.shiftMs ?? null, at).toBe(x.shift);
        if (x.finished !== undefined) expect(s.status === 'finished', at).toBe(x.finished);
        if (x.logged !== undefined) expect(line?.effect.logged, at).toMatchObject(x.logged as object);
        if (x.arm !== undefined) expect(line?.effect.arm?.ticket ?? null, at).toBe(x.arm);
        if (x.cancel !== undefined) expect(line?.effect.cancel ?? null, at).toBe(x.cancel);
      }
    });
  }

  it('has a case for every live-workout command', () => {
    const used = new Set([String(file.start.command), ...file.cases.flatMap((c) => c.steps.map((s) => String(s.request.command)))]);
    const live = COMMANDS.filter((c) => c.owner === 'core').map((c) => c.name);
    expect(live.filter((n) => !used.has(n))).toEqual([]);
  });
});

describe('the core', () => {
  it('keeps what he did last time beside a set, for the watch to show, and refuses one that can\'t be', () => {
    const withLast = (last: unknown) => { const core = new ReferenceCore(), p = file.start.params as { sets: object[] }; return [core.handle(req({ ...file.start, params: { ...p, sets: p.sets.map((s, i) => (i ? s : { ...s, last })) } })), core] as const; };
    const [yes, core] = withLast({ kg: 62.5, reps: 7 });
    expect(yes.status).toBe('accepted'); expect(core.state!.sets[0].last).toEqual({ kg: 62.5, reps: 7 }); expect(core.state!.sets[1].last).toBeUndefined();
    expect(withLast({ kg: 9000 })[0].status).toBe('refused');
  });
  it('is pure: the same state and request give the same answer, and the old state is never changed', () => {
    const core = started();
    const before = structuredClone(core.state);
    const r = req({ requestId: 'x', command: 'set.done', forRev: 1, params: { setId: 's1' } });
    expect(decide(core.state, r)).toEqual(decide(core.state, r));
    expect(core.state).toEqual(before);
  });

  it('refuses anything that is not a live-workout command', () => {
    expect(decide(null, req({ requestId: 'w', command: 'water.log', params: { ml: 250 } }))).toMatchObject({ ok: false, refused: 'invalid' });
    expect(decide(null, req({ requestId: 'd', command: 'set.done', forRev: 0, params: { setId: 's1' } }))).toMatchObject({ ok: false, refused: 'no_workout' });
  });

  it('a new workout can start once the last one is finished, never under the same id', () => {
    const core = started();
    core.handle(req({ requestId: 'f', command: 'workout.finish', forRev: 1, params: {} }));
    expect(core.handle(req({ ...file.start, requestId: 'again' }))).toMatchObject({ status: 'refused', reason: 'finished' });
    expect(core.handle(req({ ...file.start, requestId: 'next', workoutId: 'w2' }))).toEqual({ status: 'accepted', seq: 1, rev: 1 });
  });

  it('a set with nothing planned cannot be logged until it is changed', () => {
    const core = new ReferenceCore();
    const sets = [{ id: 'a', slotId: 'x', exerciseId: 'plank', exercise: 'Plank', type: 'working', plan: {}, restSec: 0 }];
    core.handle(req({ requestId: 's', command: 'workout.start', forRev: 0, params: { title: 'Core', sets } }));
    expect(core.handle(req({ requestId: 'd', command: 'set.done', forRev: 1, params: { setId: 'a' } }))).toMatchObject({ status: 'refused', reason: 'nothing_to_log' });
    core.handle(req({ requestId: 'c', command: 'set.adjust', forRev: 1, params: { setId: 'a', durationSec: 60 } }));
    expect(core.handle(req({ requestId: 'd2', command: 'set.done', forRev: 2, params: { setId: 'a' } }))).toMatchObject({ status: 'accepted' });
    expect(core.lines.at(-1)!.effect.logged).toMatchObject({ durationSec: 60 });
  });

  it('undo walks back one change at a time: an edit, then a weight change, then a Done', () => {
    const core = started();
    const s0 = structuredClone(core.state!.sets);
    core.handle(req({ requestId: '1', command: 'set.done', forRev: 1, params: { setId: 's1' } }));
    core.handle(req({ requestId: '2', command: 'set.adjust', forRev: 2, params: { setId: 's2', reps: 6 } }));
    core.handle(req({ requestId: '3', command: 'workout.edit', forRev: 3, params: { sets: core.state!.sets.slice(0, 2) } }));
    expect(core.state!.sets).toHaveLength(2);
    core.handle(req({ requestId: 'u1', command: 'undo.last', forRev: 4, params: {} }));
    expect(core.state!.sets).toHaveLength(4);
    core.handle(req({ requestId: 'u2', command: 'undo.last', forRev: 5, params: {} }));
    expect(core.state!.sets[1].plan).toEqual({ kg: 80, reps: 8 });
    core.handle(req({ requestId: 'u3', command: 'undo.last', forRev: 6, params: {} }));
    expect(core.state!.sets).toEqual(s0);
    expect(core.state!.rest).toBeNull();
    expect(core.handle(req({ requestId: 'u4', command: 'undo.last', forRev: 7, params: {} }))).toMatchObject({ status: 'refused', reason: 'nothing_to_undo' });
  });

  it('an edit is checked: ids used twice, insane numbers or an order history can\'t keep are refused, nothing changes', () => {
    const core = started();
    const set = core.state!.sets[0];
    const [s1, s2, s3, s4] = core.state!.sets;
    expect(core.handle(req({ requestId: 'e3', command: 'workout.edit', forRev: 1, params: { sets: [s1, s4, s2, s3] } }))).toMatchObject({ status: 'refused', reason: 'bad_value' });
    expect(core.handle(req({ requestId: 'e6', command: 'workout.edit', forRev: 1, params: { sets: [s1, { ...s2, restSec: 30 }, s3, s4] } }))).toMatchObject({ status: 'refused', reason: 'bad_value' });
    expect(core.handle(req({ requestId: 'e4', command: 'workout.edit', forRev: 1, params: { sets: [s1, { ...s2, exerciseId: 'dip' }] } }))).toMatchObject({ status: 'refused', reason: 'bad_value' });
    expect(core.handle(req({ requestId: 'e5', command: 'workout.edit', forRev: 1, params: { sets: [s4, s1, s2, s3] } }))).toMatchObject({ status: 'accepted' });
    core.handle(req({ requestId: 'u', command: 'undo.last', forRev: 2, params: {} }));
    expect(core.handle(req({ requestId: 'e1', command: 'workout.edit', forRev: 3, params: { sets: [set, set] } }))).toMatchObject({ status: 'refused', reason: 'bad_value' });
    expect(core.handle(req({ requestId: 'e2', command: 'workout.edit', forRev: 3, params: { sets: [{ ...set, plan: { kg: -1 } }] } }))).toMatchObject({ status: 'refused', reason: 'bad_value' });
    expect(core.state!.rev).toBe(3);
  });

  it('whatever arrives in whatever order: revisions only go up, lines are numbered 1, 2, 3, and alarms are never left behind', () => {
    const ids = ['s1', 's2', 's3', 's4', 'zz'];
    const request = fc.oneof(
      fc.record({ command: fc.constant('set.done'), setId: fc.constantFrom(...ids) }),
      fc.record({ command: fc.constant('set.adjust'), setId: fc.constantFrom(...ids), kg: fc.integer({ min: -5, max: 300 }) }),
      fc.record({ command: fc.constantFrom('rest.add', 'rest.less', 'rest.skip', 'undo.last', 'workout.pause', 'workout.resume', 'workout.edit', 'workout.finish', 'rest.alarm', 'rest.alerted', 'clock.moved') }),
    );
    fc.assert(fc.property(fc.array(fc.tuple(request, fc.integer({ min: 0, max: 3 }), fc.integer({ min: 0, max: 200_000 })), { maxLength: 40 }), (steps) => {
      const core = started();
      const armed = new Set<string>();
      let mono = 5_000_000, wall = file.defaults.atWall as number, boot = 1;
      for (const [i, [s, lag, wait]] of steps.entries()) {
        mono += wait;
        wall += wait;
        if (s.command === 'clock.moved') { if (wait % 2) wall += 7_200_000 - wait * 50; else { boot++; mono = wait; } }
        const st = core.state!;
        const params: Record<string, unknown> =
          s.command === 'set.done' ? { setId: s.setId } : s.command === 'set.adjust' ? { setId: s.setId, kg: s.kg }
          : s.command === 'rest.add' ? { sec: 30 } : s.command === 'rest.less' ? { sec: -15 }
          : s.command === 'workout.edit' ? { sets: st.sets.map((x, j) => (j === wait % 4 ? (({ done: _d, ...rest }) => rest)(x) : x)) } : s.command === 'rest.alarm' ? { ticket: st.rest?.ticket ?? 'none' }
          : s.command === 'rest.alerted' ? { ticket: st.rest?.ticket ?? 'none', how: 'asked' } : {};
        const system = s.command === 'rest.alarm' || s.command === 'rest.alerted' || s.command === 'clock.moved';
        const revBefore = st.rev, doneBefore = st.sets.filter((x) => x.done).length;
        const a = core.handle(req({ requestId: `r${i}`, command: s.command === 'rest.less' ? 'rest.add' : s.command, forRev: Math.max(0, st.rev - lag), source: system ? 'system' : 'screen', atMono: mono, atWall: wall, boot, params }));
        expect(core.state!.rev).toBeGreaterThanOrEqual(revBefore);
        if (a.status === 'accepted') {
          const line = core.lines.at(-1)!;
          if (line.effect.arm) armed.add(line.effect.arm.ticket);
          if (line.effect.cancel) armed.delete(line.effect.cancel);
          if (s.command === 'rest.alarm') armed.delete(params.ticket as string); // it fired
          if (system) expect(core.state!.rev).toBe(revBefore);
        }
        // a set is only ever added by a Done, one at a time, and only taken away by an Undo or an edit
        const doneNow = core.state!.sets.filter((x) => x.done).length;
        if (a.status === 'accepted' && s.command === 'set.done') expect(doneNow).toBe(doneBefore + 1);
        else if (a.status === 'refused' || !['undo.last', 'workout.edit'].includes(s.command)) expect(doneNow).toBe(doneBefore);
        // after each step: exactly the running rest's alarm is armed, or none
        const rest = core.state!.rest;
        expect([...armed]).toEqual(rest?.phase === 'running' ? [rest.ticket] : []);
      }
      expect(core.lines.map((l) => l.seq)).toEqual(core.lines.map((_, i) => i + 1));
    }), { numRuns: 300 });
  });
});

describe('repair on every way back in (same boot)', () => {
  const base = (): CoreState => started().state!;
  const withRest = (phase: 'running' | 'owed' | 'settled'): CoreState => ({ ...base(), rest: { afterSetId: 's1', totalSec: 90, endsAtMono: 100_000, endsAtWall: 1, ticket: 'w1#2', phase } });

  it('re-arms a running rest that is not due, and ends one that ran out unrecorded', () => {
    expect(repair(withRest('running'), 99_999)).toEqual({ do: 'arm', ticket: 'w1#2', atMono: 100_000 });
    expect(repair(withRest('running'), 100_000)).toEqual({ do: 'alarm', ticket: 'w1#2' });
  });

  it('asks again for an owed alert inside the window, stays quiet after it', () => {
    expect(repair(withRest('owed'), 100_000 + LATE_ALERT_MS)).toEqual({ do: 'alert', ticket: 'w1#2' });
    expect(repair(withRest('owed'), 100_001 + LATE_ALERT_MS)).toEqual({ do: 'quiet', ticket: 'w1#2', overForMs: LATE_ALERT_MS + 1 });
  });

  it('does nothing with no rest, a settled one or a finished workout', () => {
    expect(repair(null, 0)).toEqual({ do: 'nothing' });
    expect(repair(base(), 0)).toEqual({ do: 'nothing' });
    expect(repair(withRest('settled'), 0)).toEqual({ do: 'nothing' });
    expect(repair({ ...withRest('running'), status: 'finished' }, 0)).toEqual({ do: 'nothing' });
  });
});

describe('reading the formats', () => {
  it('reads a line and a state the core wrote, after a trip through JSON', () => {
    const core = started();
    core.handle(req({ requestId: 'd', command: 'set.done', forRev: 1, params: { setId: 's1' } }));
    const line = JSON.parse(JSON.stringify(core.lines.at(-1))) as JournalLine;
    expect(readLine(line)).toEqual({ ok: true, value: line });
    expect(readState(JSON.parse(JSON.stringify(core.state)))).toMatchObject({ ok: true });
  });

  it('a file from a newer Aven is left alone ("update Aven"), never misread; a stranger is invalid', () => {
    const core = started();
    expect(readLine({ ...core.lines[0], format: 3 })).toEqual({ ok: false, why: 'tooNew', format: 3 });
    expect(readState({ ...core.state, format: 9 })).toEqual({ ok: false, why: 'tooNew', format: 9 });
    expect(readLine({ ...core.lines[0], kind: 'aven.day' })).toMatchObject({ ok: false, why: 'invalid' });
    expect(readLine({ ...core.lines[0], command: 'water.log' })).toMatchObject({ ok: false, why: 'invalid' });
    expect(readLine('nope')).toMatchObject({ ok: false, why: 'invalid' });
  });
});
