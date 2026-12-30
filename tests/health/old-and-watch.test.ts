/**
 * The first day on a new phone: old Aven's backup is brought in and the watch is read, in either order, and both know the
 * same days (the Samsung, 30 Dec). One workout must stay one. Made-up data only (Jonas).
 */
import { describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import { FRESH, syncWatch, type WatchKept } from '../../src/health/sync';
import { sleepNow } from '../../src/health/sleep';
import { WATCH_KINDS, type ReadWindow, type WatchRead } from '../../src/health/watch';
import { bring, contents, old, type Any } from '../engine/fixtures/bring';
import { clock, fresh, TZ } from '../engine/helpers';

const SAMSUNG = 'com.sec.android.app.shealth', at = (s: string) => Date.parse(`${s}+01:00`);
const RUN = at('2026-10-30T07:00:00'), WALK = at('2026-08-20T17:00:00');
/** old Aven had read these off the same watch */
const jonas = (change: (d: Any) => void = () => {}) => old((d) => {
  d.activities.push(
    { id: 'a3', date: '2026-10-30', kind: 'run', durationSec: 1800, startAt: RUN, at: RUN, source: 'watch', hcId: 'hc-run', avgHr: 150 },
    { id: 'a4', date: '2026-08-20', kind: 'walk', durationSec: 2400, startAt: WALK, at: WALK, source: 'watch', hcId: 'hc-walk' });
  change(d);
});
/** the watch as Health Connect has it today; `now`: other ids than old Aven knew, as after Health Connect was emptied and filled again */
const health = (now: (id: string) => string = (id) => id) => {
  const e = (id: string) => ({ id: now(id), app: SAMSUNG, seen: 1 }), day = (d: string, steps: number) => ({ day: d, steps }), night = at('2026-10-29T23:00:00');
  return {
    workouts: [{ ...e('hc-run'), type: 33, start: RUN + 400, end: RUN + 1800_000, avgHr: 151, distanceM: 5000 }, { ...e('hc-walk'), type: 53, start: WALK, end: WALK + 2400_000 }, { ...e('hc-new'), type: 33, start: at('2026-11-02T07:00:00'), end: at('2026-11-02T07:20:00') }],
    days: [day('2026-10-30', 9100), day('2026-11-02', 700)],
    sleep: [{ ...e('hc-night'), start: night, end: night + 7 * 3600_000, stages: [[4, night, night + 7 * 3600_000]] as [number, number, number][], heart: [] }],
    weights: [{ ...e('hc-kg'), at: at('2026-10-31T08:00:00'), kg: 81 }],
  };
};
function reader(there: ReturnType<typeof health>) {
  let kept: WatchKept = { ...FRESH, on: true };
  const now = { there };
  const sync = (e: Engine) => syncWatch(e, {
    state: () => ({ supported: true, reads: [...WATCH_KINDS], history: true }), kept: () => kept, keep: (k) => { kept = k; }, going: () => true, forgetNotes: () => {}, write: async () => {},
    read: async (w: ReadWindow): Promise<WatchRead> => ({ ...w, kinds: Object.fromEntries(WATCH_KINDS.map((k) => [k, 'ok'])), points: [], workouts: now.there.workouts.filter((x) => x.start >= w.from && x.start < w.to),
      days: now.there.days.filter((x) => at(`${x.day}T12:00:00`) >= w.from && at(`${x.day}T00:00:00`) < w.to), sleep: now.there.sleep.filter((x) => x.start >= w.from && x.start < w.to), weights: now.there.weights.filter((x) => x.at >= w.from && x.at < w.to) }),
  });
  return { sync, now };
}
const NOW = at('2026-11-02T10:00:00');
/** one line per workout from the file or the watch */
const done = (e: Engine) => e.all('activity').filter((a) => a.type === 'run' || a.type === 'walk').map((a) => `${a.type} ${a.day}`).sort();
const ONCE = ['run 2026-10-30', 'run 2026-11-02', 'walk 2026-08-20'];

for (const [ids, there] of [['the same ids', health()], ['new ids', health((id) => `${id}-again`)]] as const) {
  describe(`Health Connect with ${ids}`, () => {
    const both = async (first: 'file' | 'watch') => {
      const { e } = await fresh({ c: clock(NOW) }), w = reader(there);
      if (first === 'file') { await bring(e, jonas()); await w.sync(e); } else { await w.sync(e); await bring(e, jonas()); await w.sync(e); }
      return { e, w };
    };
    it.each(['file', 'watch'] as const)('%s first: every workout once, and nothing moves when both come again', async (first) => {
      const { e, w } = await both(first);
      expect(done(e)).toEqual(ONCE);
      expect(e.all('activity').find((a) => a.day === '2026-10-30' && a.type === 'run')).toMatchObject({ durationSec: 1800, distanceM: 5000 });
      // one record for the day, with both sides in it, and one night
      expect(e.all('healthDay').filter((d) => d.day === '2026-10-30')).toMatchObject([{ steps: expect.any(Number), restHr: 52 }]);
      expect(e.all('sleep')).toHaveLength(1);
      expect(sleepNow(e.allRecords(), { today: '2026-10-30', now: at('2026-10-30T10:00:00'), tz: TZ }).lastNight).toMatchObject({ state: 'known' });
      const was = contents(e.allRecords());
      await w.sync(e); await bring(e, jonas()); await w.sync(e);
      expect(done(e)).toEqual(ONCE);
      expect(contents(e.allRecords())).toEqual(was);
    });
    it('one deleted here stays deleted', async () => {
      const { e, w } = await both('file');
      const run = e.all('activity').find((a) => a.day === '2026-10-30' && a.type === 'run')!;
      await e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: run.id }] });
      await w.sync(e); await bring(e, jonas()); await w.sync(e);
      expect(done(e)).toEqual(ONCE.slice(1));
    });
    it('the file taken back with Undo leaves what the watch has', async () => {
      const { e, w } = await both('file');
      await e.undo(e.actions().find((a) => a.type === 'import.oldAven')!.id, { skipConflicts: true });
      const again = reader(there);
      await again.sync(e);
      expect(done(e)).toEqual(ONCE);
      expect(e.all('bodyweight').some((x) => x.day === '2026-10-31')).toBe(true);
      await bring(e, jonas()); await w.sync(e); await again.sync(e);
      expect(done(e)).toEqual(ONCE);
    });
  });
}

it('two real workouts at the same time of two days, or one right after the other, stay two', async () => {
  const { e } = await fresh({ c: clock(NOW) }), t = health();
  t.workouts = [{ ...t.workouts[0], id: 'x1', start: RUN + 1800_000, end: RUN + 3600_000 }, { ...t.workouts[0], id: 'x2', start: RUN + 86_400_000, end: RUN + 86_400_000 + 1800_000 }];
  await bring(e, jonas()); await reader(t).sync(e);
  expect(done(e)).toEqual(['run 2026-10-30', 'run 2026-10-30', 'run 2026-10-31', 'walk 2026-08-20']);
});
