import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { discardWorkout } from '../../src/engine/liveWorkout';
import { finishWorkout } from '../../src/engine/logWorkout';
import type { Session, WorkSet } from '../../src/engine/model';
import { ReferenceCore, type JournalLine } from '../../src/contracts/journal';
import { recordedBefore, recordJournal } from '../../src/contracts/record';
import { clock, fresh, TZ } from '../engine/helpers';

const file = JSON.parse(readFileSync('src/contracts/examples/journal-cases.json', 'utf8')), MIN = 60_000, t0 = file.defaults.atWall as number;
const req = (r: Record<string, unknown>) => ({ ...file.defaults, ...r });
const line = (seq: number, setId: string, min: number, kg = 60, command = 'set.done') => ({ kind: 'aven.journal-line', format: 2, workoutId: 'w1', seq, rev: seq, requestId: `n${seq}`, source: 'watch', command,
  atWall: t0 + min * MIN, atMono: 0, effect: { setId, exerciseId: 'bench-press', logged: { kg, reps: 8, atWall: t0 + min * MIN } } }) as unknown as JournalLine;

/** Started on the phone; `onPhone` sets ticked there; the app's own button after `after` minutes; then the watch's sets come. */
async function late(onPhone: string[], after: number, press: 'finish' | 'discard' | null, lines: (n: number) => JournalLine[]) {
  const c = clock(t0), { e } = await fresh({ c }), core = new ReferenceCore();
  core.handle(req(file.start));
  onPhone.forEach((setId, i) => core.handle(req({ requestId: setId, command: 'set.done', forRev: i + 1, params: { setId }, atWall: t0 + MIN, atMono: file.defaults.atMono + MIN })));
  await recordJournal(e, core.lines, { tz: TZ });
  c.tick(after * MIN);
  const ctx = { records: e.allRecords(), now: c.now(), tz: TZ };
  // what WorkoutLayer's Finish does: nothing ticked and nothing waiting is thrown away
  const act = press === null ? null : press === 'finish' && onPhone.length ? finishWorkout(ctx, 'w1') : discardWorkout(ctx, 'w1');
  if (act) { if (!act.ok) throw new Error(act.why); await e.commit(act.action); }
  c.tick(MIN);
  const all = lines(core.lines.length + 1);
  const out = await recordJournal(e, all, { tz: TZ, after: recordedBefore(all) });
  const done = e.allRecords().filter((r): r is WorkSet => r.kind === 'set' && !r.deleted && !!r.done).sort((a, b) => a.id.localeCompare(b.id));
  const w = e.allRecords().find((r) => r.id === 'w1') as Session;
  e.close();
  return { w, done: done.map((s) => [s.id, s.done!.kg]), out };
}

it('every set done on the watch, Finish pressed on the phone before one has come: the workout is not thrown away', async () => {
  const r = await late([], 60, 'finish', (n) => [line(n, 's1', 10), line(n + 1, 's2', 20)]);
  expect(r.done).toEqual([['s1', 60], ['s2', 60]]);
  expect(r.w).toMatchObject({ state: 'finished' });
});
it('one set on the phone, finished as forgotten the next day, and the watch\'s sets come after: the workout is as long as he trained', async () => {
  const r = await late(['s1'], 20 * 60, 'finish', (n) => [line(n, 's2', 20), line(n + 1, 's3', 45)]);
  expect(r.done.map((d) => d[0])).toEqual(['s1', 's2', 's3']);
  expect(r.w.endedAt).toBeGreaterThanOrEqual(t0 + 45 * MIN);
});
it('the same set twice, on both or from the watch again, counts once and keeps the first numbers', async () => {
  const r = await late(['s1'], 60, 'finish', (n) => [line(n, 's1', 1, 70), line(n + 1, 's2', 20, 65), line(n + 2, 's2', 21, 90)]);
  expect(r.done).toEqual([['s1', 60], ['s2', 65]]); expect(r.out.w1.parked).toBeUndefined();
});
it('hours later, the phone\'s workout still open: the sets go in, and it stays open', async () => {
  const r = await late(['s1'], 20 * 60, null, (n) => [line(n, 's2', 20), line(n + 1, 's3', 45)]);
  expect(r.done.map((d) => d[0])).toEqual(['s1', 's2', 's3']); expect(r.w).toMatchObject({ state: 'active' }); expect(r.w.pausedMs).toBe(0);
});
