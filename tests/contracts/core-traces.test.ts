/**
 * The Kotlin core (src/native/modules/aven-core) must answer exactly as the TypeScript reference does. The hand-written
 * cases (journal-cases.json) cover the rules one by one; these traces cover what nobody thought to write: long runs of
 * mixed requests (stale buttons, repeated ids, edits, pauses, clocks set, restarts, workouts taken over, decimals, numbers out of range, wrong sources, alarms early, late
 * and old, a second workout after Finish). The reference makes them here; the Kotlin test (RulesTest) replays them and
 * must give the same answer, the same line and the same final state for every one.
 *
 * The file is made from a fixed seed, so it only changes when the reference's rules change. Then this test fails, and
 * `AVEN_WRITE_TRACES=1 npx vitest run tests/contracts/core-traces.test.ts` writes it again for the Kotlin side.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nextSet, ReferenceCore, type CoreSet } from '../../src/contracts/journal';

const FILE = 'src/native/modules/aven-core/android/src/test/resources/journal-traces.json';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SETS: CoreSet[] = [
  { id: 's1', slotId: 'x0', exerciseId: 'bench-press', exercise: 'Bench press', type: 'warmup', plan: { kg: 40, reps: 10 }, restSec: 60 },
  { id: 's2', slotId: 'x0', exerciseId: 'bench-press', exercise: 'Bench press', type: 'working', plan: { kg: 80, reps: 8 }, restSec: 60 },
  { id: 's3', slotId: 'x1', exerciseId: 'plank', exercise: 'Plank', type: 'working', plan: {}, restSec: 0 },
  { id: 's4', slotId: 'x2', exerciseId: 'run', exercise: 'Run', type: 'working', plan: { durationSec: 600, distanceM: 1500.5 }, restSec: 120 },
  { id: 's5', slotId: 'x2', exerciseId: 'run', exercise: 'Run', type: 'working', plan: { durationSec: 300 }, restSec: 120 },
];

type Step = { request: Record<string, unknown>; answer: unknown; line: unknown };

function makeTrace(seed: number): { steps: Step[]; state: unknown } {
  const r = rng(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];
  const core = new ReferenceCore();
  let workout = `w${seed}`;
  let mono = 1_000_000 + Math.floor(r() * 1000);
  let wall = 1_765_040_000_000;
  let boot = 3;
  const ids: string[] = [];
  const steps: Step[] = [];
  const n = 10 + Math.floor(r() * 25);
  for (let i = 0; i < n; i++) {
    const wait = pick([0, 1, 500, 30_000, 60_000, 61_000, 120_000]);
    mono += wait;
    wall += wait;
    const st = core.state;
    const rev = st?.rev ?? 0;
    const sets = st?.sets ?? SETS;
    const next = nextSet(sets);
    const ticket = st?.rest?.ticket;
    let command = i === 0 ? 'workout.start' : pick(['set.done', 'set.done', 'set.done', 'set.done', 'set.adjust', 'rest.add', 'rest.add', 'workout.pause', 'workout.resume', 'clock.moved', 'workout.adopt', 'rest.skip', 'undo.last', 'workout.edit',
      'rest.alarm', 'rest.alarm', 'rest.alerted', 'workout.finish', 'workout.start', 'water.log']);
    if (st?.status === 'finished' && r() < 0.6) { command = 'workout.start'; workout = `w${seed}-${i}`; }
    let params: Record<string, unknown> = {};
    let source = pick(['screen', 'lock', 'watch', 'coach', 'voice']);
    switch (command) {
      case 'workout.start': params = { title: pick(['Push', ' ', 'Legs']), ...(r() < 0.5 ? { routineId: 'r1' } : {}), sets: r() < 0.9 ? SETS : [SETS[0], SETS[2], SETS[1]] }; source = pick(['screen', 'coach', 'lock']); break;
      case 'set.done': params = { setId: r() < 0.7 ? next?.id ?? 's1' : pick(['s1', 's2', 's3', 's4', 'zz']), ...(r() < 0.4 ? { kg: pick([85, 82.5, -1]), reps: pick([5, 6]), ...(r() < 0.5 ? { rpe: pick([8, 8.5, 11]) } : {}), ...(r() < 0.3 ? { rir: 2, label: 'Ticked a set' } : {}) } : {}) }; break;
      case 'set.adjust': params = { setId: r() < 0.85 ? next?.id ?? 's1' : 's4', ...(r() < 0.6 ? { kg: pick([82.5, 0, 1000, 1000.5, -1, 60]) } : {}), ...(r() < 0.4 ? { reps: pick([8, 0, 2.5, 500]) } : {}), ...(r() < 0.2 ? { durationSec: 45 } : {}) }; break;
      case 'rest.add': params = { sec: pick([30, 30, -15, -15, -60, 0, 601, 15.5]) }; break;
      case 'workout.edit': {
        const kind = pick(['drop', 'reorder', 'bad', 'same', 'done', 'undone', 'out', 'rename']);
        const list = structuredClone(sets);
        const strip = ({ done: _done, ...x }: CoreSet): CoreSet => x;
        params = { ...(kind === 'rename' ? { title: pick(['Push', 'Heavy push', '']), label: 'Renamed' } : {}), ...(r() < 0.3 ? { ops: [{ op: 'update', id: 's1', set: { planned: { kg: 60.5 } } }] } : {}), ...(r() < 0.15 ? { undoes: 2 } : {}),
          sets: kind === 'undone' ? list.map((s) => (r() < 0.5 ? strip(s) : s)) : kind === 'out' ? list.map((s, j) => (j === 1 ? { ...s, out: r() < 0.9 } : s)) : kind === 'drop' ? list.filter((_, j) => j !== list.length - 1) : kind === 'reorder' ? [...list.slice(2, 3), ...list.slice(0, 2), ...list.slice(3)]
          : kind === 'bad' ? [...list, list[0]] : kind === 'done' ? list.map((s, j) => (j === 0 ? { ...s, done: { kg: 1, atWall: wall } } : s)) : list };
        source = pick(['screen', 'voice', 'watch']);
        break;
      }
      case 'rest.alarm': params = { ticket: r() < 0.8 ? ticket ?? 'none' : `${workout}#1` }; source = r() < 0.9 ? 'system' : 'lock'; break;
      case 'rest.alerted': params = { ticket: ticket ?? 'none', how: pick(['asked', 'quiet', 'loud']) }; source = 'system'; break;
      case 'workout.adopt': params = { title: 'Taken over', afterSeq: pick([0, 0, 40]), sets: sets.map((s, j) => (j < 2 ? { ...s, done: { ...s.plan, atWall: wall - 60_000 + j } } : s)), ...(r() < 0.3 ? { lang: 'da', unit: pick(['lb', 'stone']) } : {}),
        ...(r() < 0.3 ? { paused: true } : {}), ...(r() < 0.6 ? { rest: { afterSetId: 's2', totalSec: 90, endsAtWall: wall + pick([30_000, -5_000, 9_000_000]), ...(r() < 0.4 ? { leftMs: pick([20_000.5, 0]) } : {}) } } : {}) };
        source = r() < 0.9 ? 'screen' : 'lock'; break;
      case 'workout.finish': params = r() < 0.5 ? {} : { how: pick(['finished', 'discarded', 'closed', 'gone']), ...(r() < 0.5 ? { end: 'lastSet' } : {}) }; break;
      case 'clock.moved': source = 'system'; if (r() < 0.6) wall += pick([3_600_000, -7_200_000, 2500]); else if (r() < 0.8) { boot++; mono = 20_000 + Math.floor(r() * 90_000); } break;
      case 'water.log': params = { ml: 250 }; break;
    }
    const system = command === 'rest.alarm' || command === 'rest.alerted' || command === 'clock.moved';
    const repeat = ids.length && r() < 0.08;
    const request: Record<string, unknown> = {
      requestId: repeat ? pick(ids) : `${seed}-${i}`, command, source, atWall: wall, atMono: mono, boot,
      workoutId: r() < 0.05 ? 'other' : workout,
      forRev: command === 'workout.start' || system || (command === 'workout.adopt' && st?.status !== 'running') ? 0 : Math.max(0, rev - (r() < 0.15 ? 1 : 0)),
      params,
    };
    if (r() < 0.02) delete request.requestId;
    if (r() < 0.02) request.forRev = -1;
    ids.push(String(request.requestId));
    const before = core.lines.length;
    const answer = core.handle(request);
    steps.push({ request, answer, line: core.lines.length > before ? core.lines.at(-1) : null });
  }
  return { steps, state: core.state };
}

const traces = () => JSON.stringify({ about: 'Made by tests/contracts/core-traces.test.ts from the TypeScript reference. Do not edit by hand.', traces: Array.from({ length: 140 }, (_, i) => makeTrace(i + 1)) });

describe('the traces the Kotlin core replays', () => {
  it('match what the reference answers now', () => {
    const now = traces();
    if (process.env.AVEN_WRITE_TRACES) writeFileSync(FILE, now);
    expect(readFileSync(FILE, 'utf8'), 'the rules changed: write the traces again (see the top of this file)').toBe(now);
  });

  it('cover every answer the core can give', () => {
    const all = JSON.parse(traces()).traces.flatMap((t: { steps: Step[] }) => t.steps) as Step[];
    const reasons = new Set(all.map((s) => { const a = s.answer as { status: string; reason?: string }; return a.status === 'accepted' ? 'accepted' : a.reason; }));
    expect([...reasons].sort()).toEqual(['accepted', 'already_running', 'bad_value', 'finished', 'invalid', 'no_change', 'no_rest', 'no_workout', 'not_due', 'not_next', 'nothing_to_log', 'nothing_to_undo', 'old_ticket', 'other_workout', 'stale'].sort());
  });
});
