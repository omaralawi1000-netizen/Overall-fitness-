import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { Engine } from '../../src/engine/engine';
import type { Session, Slot, WorkSet } from '../../src/engine/model';
import { readLine, ReferenceCore, type CoreSet, type JournalLine } from '../../src/contracts/journal';
import { exportBackup, restore } from '../../src/engine/backup';
import { elapsedMs, startSession } from '../../src/engine/workout';
import { lastRecorded, lineActionId, readUnrecorded, recordedBefore, recordJournal } from '../../src/contracts/record';
import { clock, fresh, TZ } from '../engine/helpers';

const file = JSON.parse(readFileSync('src/contracts/examples/journal-cases.json', 'utf8'));
const req = (r: Record<string, unknown>) => ({ ...file.defaults, ...r });
const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng() { const f = await fresh({ c: clock(file.defaults.atWall) }); open.push(f.e); return f.e; }

/** A short workout run through the reference core: Done, a wrist weight change, Done, +30, the alarm, Undo, Done, Finish. */
function workout() {
  const core = new ReferenceCore();
  const steps = [
    file.start,
    { requestId: '1', command: 'set.done', forRev: 1, source: 'lock', params: { setId: 's1' } },
    { requestId: '2', command: 'set.adjust', forRev: 2, source: 'watch', params: { setId: 's2', kg: 82.5 } },
    { requestId: '3', command: 'set.done', forRev: 3, source: 'watch', params: { setId: 's2' } },
    { requestId: '4', command: 'rest.add', forRev: 4, source: 'lock', params: { sec: 30 } },
    { requestId: '5', command: 'rest.alarm', forRev: 0, source: 'system', atMono: 5_120_000, params: { ticket: 'w1#5' } },
    { requestId: '6', command: 'undo.last', forRev: 5, params: {} },
    { requestId: '7', command: 'set.done', forRev: 6, params: { setId: 's2' } },
    { requestId: '8', command: 'workout.finish', forRev: 7, params: {} },
  ];
  for (const s of steps) expect(core.handle(req(s)).status, String(s.requestId)).toBe('accepted');
  return core.lines;
}

const sets = (e: Engine) => e.all('set').filter((s) => s.sessionId === 'w1').sort((a, b) => a.id.localeCompare(b.id));

describe('recording the journal into history', () => {
  it('records each line once, in order, as the core decided it', async () => {
    const e = await eng();
    const lines = workout();
    expect(await recordJournal(e, lines, { tz: TZ })).toEqual({ w1: { through: lines.length } });
    const s = e.get<'session'>('w1') as Session;
    expect(s).toMatchObject({ name: 'Push', routineId: 'r-push', state: 'finished' });
    const [s1, s2, s3] = sets(e) as WorkSet[];
    expect(s1.done).toMatchObject({ kg: 60, reps: 8 });
    expect(s2.done).toMatchObject({ kg: 82.5, reps: 8 });
    expect(s2.planned).toMatchObject({ kg: 82.5, reps: 8 });
    expect(s3.done).toBeUndefined();
    expect(await lastRecorded(e, lines)).toBe(lines.length);
  });

  it('sets the watch brings late land in their own workout, finished, forgotten or thrown away while empty, and not in one he threw away with sets in it', async () => {
    const t0 = file.defaults.atWall as number, line = (seq: number, command: string, sec: number, effect: object) => ({ kind: 'aven.journal-line', format: 2, workoutId: 'w1', seq, rev: seq, requestId: `n${seq}`, source: 'watch',
      command, atWall: t0 + sec * 1000, atMono: 0, effect }) as unknown as JournalLine;
    const did = (seq: number, setId: string, sec: number, kg: number) => line(seq, 'set.done', sec, { setId, exerciseId: 'bench-press', logged: { kg, reps: 8, atWall: t0 + sec * 1000 } });
    const run = async (how: string | null, late: JournalLine[], before = false) => {
      const e = await eng(), core = new ReferenceCore();
      core.handle(req(file.start));
      if (before) core.handle(req({ requestId: 'b', command: 'set.done', forRev: 1, params: { setId: 's2' }, atWall: t0 + 30_000, atMono: file.defaults.atMono + 30_000 }));
      if (how) core.handle(req({ requestId: 'f', command: 'workout.finish', forRev: core.state!.rev, params: { how }, atWall: t0 + 900_000, atMono: file.defaults.atMono + 900_000 }));
      await recordJournal(e, core.lines, { tz: TZ });
      const all = late.map((l, i) => ({ ...l, seq: core.lines.length + 1 + i }));
      expect(await recordJournal(e, all, { tz: TZ, after: recordedBefore(all) })).toEqual({ w1: { through: core.lines.length + late.length } });
      return e;
    };
    const over = await run('finished', [did(0, 's1', 60, 60), did(0, 's2', 200, 62.5), line(0, 'workout.finish', 400, { rest: null, ended: 'finished', end: 'lastSet' })]);
    const w = over.get<'session'>('w1') as Session;
    expect(w).toMatchObject({ state: 'finished', endedAt: t0 + 900_000 });
    expect(w.rest).toBeFalsy();
    expect(sets(over).map((s) => s.done?.kg)).toEqual([60, 62.5, undefined, undefined]);
    // taken back on the watch and done again with the right weight
    const fixed = await run('finished', [did(0, 's1', 60, 60), { ...line(0, 'undo.last', 64, { undoes: 3, undid: 'set.done', setId: 's1' }) }, did(0, 's1', 70, 57.5)]);
    expect(sets(fixed)[0].done).toMatchObject({ kg: 57.5, at: t0 + 70_000 });
    // left open and forgotten here, while he trained on with the watch and finished there
    const left = await run(null, [did(0, 's1', 9_000, 60), line(0, 'workout.finish', 9_300, { rest: null, ended: 'finished', end: 'now' })]);
    expect(left.get<'session'>('w1')).toMatchObject({ state: 'finished' }); expect(sets(left)[0].done).toMatchObject({ kg: 60 });
    // Finish with nothing in it throws it away: with the set that comes, it is a workout after all
    const back = await run('discarded', [did(0, 's1', 60, 60)]);
    expect(back.get<'session'>('w1')).toMatchObject({ state: 'finished', endedAt: t0 + 60_000 }); expect(sets(back)[0].done).toMatchObject({ kg: 60 });
    const gone = await run('discarded', [did(0, 's1', 60, 60)], true);
    expect(gone.get<'session'>('w1')).toMatchObject({ state: 'discarded' }); expect(sets(gone)[0].done).toBeUndefined();
  });

  it('keeps the rest he really took, whichever device ended it', async () => {
    const at = (sec: number) => ({ atWall: file.defaults.atWall + sec * 1000, atMono: file.defaults.atMono + sec * 1000 });
    const e = await eng(), core = new ReferenceCore();
    for (const s of [file.start, { requestId: '1', command: 'set.done', forRev: 1, source: 'watch', params: { setId: 's1' }, ...at(60) },
      { requestId: '2', command: 'rest.skip', forRev: 2, source: 'watch', params: {}, ...at(131) },
      { requestId: '3', command: 'set.done', forRev: 3, source: 'watch', params: { setId: 's2' }, ...at(170) },
      { requestId: '4', command: 'set.done', forRev: 4, source: 'lock', params: { setId: 's3' }, ...at(400) }]) expect(core.handle(req(s)).status).toBe('accepted');
    await recordJournal(e, core.lines, { tz: TZ });
    const [s1, s2, s3] = sets(e) as WorkSet[];
    expect(s1.restAfter).toMatchObject({ sec: 71, started: true }); expect(s2.restAfter).toMatchObject({ sec: 230 }); expect(s2.restAfter!.started).toBeUndefined();
    expect(s3.restAfter).toBeUndefined();
  });

  it('a Done taken back on the watch or the lock screen: the rest before it runs on to the next one, and none stands after the last', async () => {
    const at = (sec: number) => ({ atWall: file.defaults.atWall + sec * 1000, atMono: file.defaults.atMono + sec * 1000 });
    const e = await eng(), core = new ReferenceCore();
    for (const s of [file.start, { requestId: '1', command: 'set.done', forRev: 1, source: 'watch', params: { setId: 's1' }, ...at(60) },
      { requestId: '2', command: 'set.done', forRev: 2, source: 'lock', params: { setId: 's2' }, ...at(79) },
      { requestId: '3', command: 'undo.last', forRev: 3, source: 'screen', params: {}, ...at(82) },
      { requestId: '4', command: 'set.done', forRev: 4, source: 'watch', params: { setId: 's2' }, ...at(107) },
      { requestId: '5', command: 'set.done', forRev: 5, source: 'screen', params: { setId: 's3' }, ...at(117) },
      { requestId: '6', command: 'undo.last', forRev: 6, source: 'screen', params: {}, ...at(119) },
      { requestId: '7', command: 'workout.finish', forRev: 7, source: 'screen', params: {}, ...at(130) }]) expect(core.handle(req(s)).status).toBe('accepted');
    await recordJournal(e, core.lines, { tz: TZ });
    const [s1, s2] = sets(e) as WorkSet[];
    expect(s1.restAfter).toMatchObject({ sec: 47 }); expect(s2.done).toBeTruthy(); expect(s2.restAfter).toBeUndefined();
  });

  it('Done or Pause on the lock screen after hours away: the hours are a pause, not training', async () => {
    const t0 = file.defaults.atWall, MIN = 60_000, later = (min: number) => ({ atWall: t0 + min * MIN, atMono: file.defaults.atMono + min * MIN });
    for (const [command, params] of [['set.done', { setId: 's2' }], ['workout.pause', {}]] as const) {
      const e = await eng(), core = new ReferenceCore();
      for (const s of [file.start, { requestId: '1', command: 'set.done', forRev: 1, params: { setId: 's1' }, ...later(6) }, { requestId: '2', command, forRev: 2, params, ...later(156) }]) expect(core.handle(req(s)).status).toBe('accepted');
      await recordJournal(e, core.lines, { tz: TZ });
      expect(elapsedMs(e.get<'session'>('w1') as Session, t0 + 156 * MIN) / MIN, command).toBe(6);
    }
  });

  it('reading the journal twice changes nothing', async () => {
    const e = await eng();
    const lines = workout();
    await recordJournal(e, lines, { tz: TZ });
    const actions = e.actions().length;
    const records = JSON.stringify(e.allRecords());
    expect(await recordJournal(e, lines, { tz: TZ })).toEqual({ w1: { through: lines.length } });
    expect(e.actions().length).toBe(actions);
    expect(JSON.stringify(e.allRecords())).toBe(records);
  });

  it('the app killed after Done was saved but before history: the next start records it once', async () => {
    const e = await eng();
    const lines = workout();
    await recordJournal(e, lines.slice(0, 2), { tz: TZ }); // the app died here
    expect(await lastRecorded(e, lines)).toBe(2);
    await recordJournal(e, lines, { tz: TZ });
    expect(e.actions().filter((a) => a.id === lineActionId(lines[1]))).toHaveLength(1);
    expect((sets(e)[0] as WorkSet).done).toMatchObject({ kg: 60 });
  });

  it('the core hands over only unmarked lines: every later pass carries on where the last one stopped', async () => {
    const e = await eng();
    const lines = workout();
    // as the phone does it: each pass gets only the lines after the last one marked recorded, then marks what it did
    let marked = 0;
    for (const cut of [2, 6, lines.length]) {
      const batch = lines.filter((l) => l.seq > marked && l.seq <= cut);
      const r = await recordJournal(e, batch, { tz: TZ, after: recordedBefore(batch) });
      expect(r, `pass up to line ${cut}`).toEqual({ w1: { through: cut } });
      marked = r.w1.through;
    }
    expect(e.get<'session'>('w1')).toMatchObject({ state: 'finished' });
    const once = await eng();
    await recordJournal(once, lines, { tz: TZ });
    const view = (x: Engine) => sets(x).map((s) => [s.id, (s as WorkSet).done ? { ...(s as WorkSet).done, at: 0 } : null]);
    expect(view(e)).toEqual(view(once));
  });

  it('a later pass, with only the lines after it, never stops at a gap that is not there (the stall of 10 Dec)', async () => {
    const e = await eng();
    const lines = workout();
    await recordJournal(e, lines.slice(0, 2), { tz: TZ });
    expect(await recordJournal(e, lines.slice(2), { tz: TZ })).toEqual({ w1: { through: lines.length } });
    const other = await eng(); // a phone whose history came from a backup: the note is not in it, the core's mark is
    await recordJournal(other, lines.slice(0, 2), { tz: TZ });
    await other.setMeta('core.recorded', {});
    expect(await recordJournal(other, lines.slice(2), { tz: TZ, after: recordedBefore(lines.slice(2)) })).toEqual({ w1: { through: lines.length } });
  });

  it('a line this app cannot read stops its workout there: the line after it is neither recorded nor marked', () => {
    const lines = workout();
    const other = { ...lines[3], workoutId: 'w2', seq: 1 };
    const newer = { ...lines[2], format: 3 };
    expect(readUnrecorded([newer, lines[3], other], readLine)).toEqual({ lines: [other], unreadable: 1 });
    expect(readUnrecorded([lines[2], { broken: true }, other], readLine)).toEqual({ lines: [], unreadable: 1 });
    expect(readUnrecorded([{ workoutId: 'w1' }, lines[3], other], readLine)).toEqual({ lines: [other], unreadable: 1 });
    expect(readUnrecorded(lines.slice(2), readLine)).toEqual({ lines: lines.slice(2), unreadable: 0 });
  });

  it('a recovery file carries on after the rest timer\'s own lines, which leave no action in history', async () => {
    const first = await eng();
    const lines = workout();
    const timerOnly = lines.findIndex((l) => l.command === 'rest.alarm') + 1; // lines up to here are in history or change nothing
    expect((await recordJournal(first, lines.slice(0, timerOnly), { tz: TZ })).w1).toEqual({ through: timerOnly });
    expect(first.actions().some((a) => a.id === lineActionId(lines[timerOnly - 1]))).toBe(false);
    const rest = lines.slice(timerOnly);
    const file = await exportBackup(first, new Date(), () => ({ journal: rest }));
    expect(file.extras?.journal?.after).toEqual({ w1: timerOnly });
    const e = await eng();
    expect((await restore(e, file, 'replace')).status).toBe('saved');
    expect(await recordJournal(e, rest, { tz: TZ, after: file.extras!.journal!.after })).toEqual({ w1: { through: lines.length } });
  });

  it('a workout id that is also a name on every object (constructor) still starts from its own cut-off', async () => {
    const e = await eng();
    const lines = workout().map((l) => ({ ...l, workoutId: 'constructor' }));
    expect(await recordJournal(e, lines.slice(0, 1), { tz: TZ, after: recordedBefore(lines.slice(0, 1)) })).toEqual({ constructor: { through: 1 } });
    const odd = workout().map((l) => ({ ...l, workoutId: '__proto__' }));
    expect(Object.entries(await recordJournal(await eng(), odd.slice(0, 1), { tz: TZ, after: recordedBefore(odd.slice(0, 1)) }))).toEqual([['__proto__', { through: 1 }]]);
    expect((await recordJournal(await eng(), lines.slice(1), { tz: TZ, after: {} })).constructor).toEqual({ through: 0, parked: { seq: 2, why: 'line 1 is missing' } });
  });

  it('a line that cannot be recorded is parked, and the lines after it wait; nothing is dropped', async () => {
    const e = await eng();
    const lines = workout();
    const broken: JournalLine[] = lines.map((l) => (l.seq === 4 ? { ...l, effect: { ...l.effect, setId: 'missing' } } : l));
    const r = await recordJournal(e, broken, { tz: TZ });
    expect(r.w1).toMatchObject({ through: 3, parked: { seq: 4 } });
    expect(await lastRecorded(e, lines)).toBe(3);
    expect(e.get<'session'>('w1')).toMatchObject({ state: 'active' });
    // once fixed, recording carries on from where it stopped
    expect(await recordJournal(e, lines, { tz: TZ })).toEqual({ w1: { through: lines.length } });
    expect(e.get<'session'>('w1')).toMatchObject({ state: 'finished' });
  });

  it('a line that cannot be recorded stops only its own workout; another workout in the batch is still recorded', async () => {
    const e = await eng();
    const broken = workout().map((l) => (l.seq === 2 ? { ...l, effect: { ...l.effect, setId: 'missing' } } : l));
    const other = new ReferenceCore();
    const start = file.start as { params: { title: string; sets: { id: string; slotId: string }[] } };
    const sets2 = start.params.sets.map((x) => ({ ...x, id: `b-${x.id}`, slotId: `b-${x.slotId}` }));
    other.handle(req({ ...file.start, workoutId: 'w2', requestId: 'w2-start', params: { ...start.params, sets: sets2 } }));
    other.handle(req({ requestId: 'w2-d', workoutId: 'w2', command: 'set.done', forRev: 1, params: { setId: 'b-s1' } }));
    const r = await recordJournal(e, [...broken, ...other.lines], { tz: TZ });
    expect(r.w1).toMatchObject({ through: 1, parked: { seq: 2 } });
    expect(r.w2).toEqual({ through: 2 });
    expect(e.get<'session'>('w2')).toMatchObject({ state: 'active' });
  });

  it('a workout planned ahead in history is started by the core\'s Start, and its first Done starts the rest', async () => {
    const e = await eng();
    const start = file.start as { params: { sets: CoreSet[] } };
    const bySlot = new Map<string, CoreSet[]>();
    for (const x of start.params.sets) bySlot.set(x.slotId, [...(bySlot.get(x.slotId) ?? []), x]);
    const { ops } = startSession({ id: 'w1', planned: true, now: file.defaults.atWall, day: '2026-12-06', name: 'Push',
      slots: [...bySlot].map(([id, xs]) => ({ id, exerciseId: xs[0].exerciseId, restSec: xs[0].restSec, sets: xs.map((x) => ({ id: x.id, planned: x.plan })) })) });
    await e.commit({ id: 'plan-ahead', type: 'plan', label: 'plan', ops });
    expect(e.get<'session'>('w1')).toMatchObject({ state: 'planned' });
    const lines = workout().slice(0, 2);
    expect(await recordJournal(e, lines, { tz: TZ })).toEqual({ w1: { through: 2 } });
    const s = e.get<'session'>('w1') as Session;
    expect(s).toMatchObject({ state: 'active', startedAt: file.defaults.atWall });
    expect(s.rest).toMatchObject({ afterSetId: 's1' });
  });

  it('works from what is saved, not from the copy on screen (which can show a change that is not saved)', async () => {
    const e = await eng();
    const core = new ReferenceCore();
    core.handle(req(file.start));
    await recordJournal(e, core.lines, { tz: TZ });
    const edited = core.state!.sets.map((x) => (x.slotId === 'x1' ? { ...x, restSec: 180 } : x));
    core.handle(req({ requestId: 'e', command: 'workout.edit', forRev: 1, params: { sets: edited } }));
    core.handle(req({ requestId: 'f', command: 'workout.finish', forRev: 2, params: {} }));
    // The screen's copy shows 180 from a tap still being saved (that save will fail); the database says 90. Set
    // directly, because a real pending save is a race the test can't hold open.
    const shown = (e as unknown as { records: Map<string, Slot> }).records;
    shown.set('x1', { ...shown.get('x1')!, restSec: 180 });
    expect(await recordJournal(e, core.lines, { tz: TZ })).toEqual({ w1: { through: 3 } });
    expect((await e.storedRecords()).find((r) => r.id === 'x1')).toMatchObject({ restSec: 180 });
  });

  it('a clean install restored from a recovery file carries on from the file\'s cut-off line', async () => {
    const first = await eng();
    const lines = workout();
    await recordJournal(first, lines.slice(0, 3), { tz: TZ });
    const file = await exportBackup(first); // cut off after line 3: the file says so
    const e = await eng();
    expect((await restore(e, file, 'replace')).status).toBe('saved');
    const rest = lines.slice(3);
    // without the cut-off, the restored history looks like nothing was recorded
    expect((await recordJournal(e, rest, { tz: TZ })).w1).toEqual({ through: 0, parked: { seq: 4, why: 'line 1 is missing' } });
    expect(await recordJournal(e, rest, { tz: TZ, after: { w1: 3 } })).toEqual({ w1: { through: lines.length } });
    expect(e.get<'session'>('w1')).toMatchObject({ state: 'finished' });
    expect((sets(e)[1] as WorkSet).done).toMatchObject({ kg: 82.5, reps: 8 });
    // once recorded, the journal's own actions mark it; the cut-off is no longer needed
    expect(await recordJournal(e, lines, { tz: TZ })).toEqual({ w1: { through: lines.length } });
  });

  it('a missing line stops recording: nothing is recorded past a gap', async () => {
    const e = await eng();
    const lines = workout().filter((l) => l.seq !== 3);
    const r = await recordJournal(e, lines, { tz: TZ });
    expect(r.w1).toEqual({ through: 2, parked: { seq: 4, why: 'line 3 is missing' } });
    expect(await lastRecorded(e, lines)).toBe(2);
  });

  it('an edit (delete a set, swap an exercise) and its undo land in history', async () => {
    const e = await eng();
    const core = new ReferenceCore();
    core.handle(req(file.start));
    const st = core.state!;
    const edited = [st.sets[0], st.sets[1], { ...st.sets[3], exerciseId: 'lat-pulldown', exercise: 'Lat pulldown' }];
    expect(core.handle(req({ requestId: 'e', command: 'workout.edit', forRev: 1, params: { sets: edited } })).status).toBe('accepted');
    await recordJournal(e, core.lines, { tz: TZ });
    expect(sets(e).map((s) => s.id)).toEqual(['s1', 's2', 's4']);
    expect(e.all('slot').find((s) => s.id === 'x1')).toMatchObject({ exerciseId: 'lat-pulldown' });
    expect(core.handle(req({ requestId: 'u', command: 'undo.last', forRev: 2, params: {} })).status).toBe('accepted');
    expect(await recordJournal(e, core.lines, { tz: TZ })).toEqual({ w1: { through: 3 } });
    expect(sets(e).map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4']);
    expect(e.all('slot').find((s) => s.id === 'x1')).toMatchObject({ exerciseId: 'cable-row' });
  });

  it('every recorded action says where the tap came from', async () => {
    const e = await eng();
    const lines = workout();
    await recordJournal(e, lines, { tz: TZ });
    const source = (seq: number) => e.actions().find((a) => a.id === lineActionId({ workoutId: 'w1', seq }))?.source;
    expect([source(2), source(3), source(4)]).toEqual(['tap', 'watch', 'watch']);
  });

  it('a change to an exercise\'s rest in an edit reaches history', async () => {
    const e = await eng();
    const core = new ReferenceCore();
    core.handle(req(file.start));
    const edited = core.state!.sets.map((x) => (x.slotId === 'x1' ? { ...x, restSec: 180 } : x));
    core.handle(req({ requestId: 'e', command: 'workout.edit', forRev: 1, params: { sets: edited } }));
    await recordJournal(e, core.lines, { tz: TZ });
    expect(e.all('slot').find((s) => s.id === 'x1')).toMatchObject({ restSec: 180 });
  });

  it('undo of a weight added to a set takes the weight away in history too', async () => {
    const e = await eng();
    const core = new ReferenceCore();
    const sets = [{ id: 'a', slotId: 'x', exerciseId: 'pull-up', exercise: 'Pull-up', type: 'working', plan: { reps: 8 }, restSec: 60 }];
    core.handle(req({ requestId: 's', command: 'workout.start', forRev: 0, params: { title: 'Pull', sets } }));
    core.handle(req({ requestId: 'kg', command: 'set.adjust', forRev: 1, params: { setId: 'a', kg: 10 } }));
    core.handle(req({ requestId: 'u', command: 'undo.last', forRev: 2, params: {} }));
    await recordJournal(e, core.lines, { tz: TZ });
    expect((e.get<'set'>('a') as WorkSet).planned).toEqual({ reps: 8 });
  });

  it('an edit that changes nothing, then its undo, then Finish: all recorded, nothing parked', async () => {
    const e = await eng();
    const core = new ReferenceCore();
    core.handle(req(file.start));
    core.handle(req({ requestId: 'e', command: 'workout.edit', forRev: 1, params: { sets: core.state!.sets } }));
    core.handle(req({ requestId: 'u', command: 'undo.last', forRev: 2, params: {} }));
    core.handle(req({ requestId: 'f', command: 'workout.finish', forRev: 3, params: {} }));
    expect(await recordJournal(e, core.lines, { tz: TZ })).toEqual({ w1: { through: 4 } });
    expect(e.get<'session'>('w1')).toMatchObject({ state: 'finished' });
    expect(await lastRecorded(e, core.lines)).toBe(4);
  });

  it('what is recorded is read from the database, not from the recent-history window', async () => {
    const { e, idb, name, c } = await fresh({ c: clock(file.defaults.atWall) });
    open.push(e);
    const core = new ReferenceCore();
    core.handle(req(file.start));
    core.handle(req({ requestId: 'd', command: 'set.done', forRev: 1, params: { setId: 's1' } }));
    // the set Done logged is then deleted by an edit: re-recording the old Done would find no set
    core.handle(req({ requestId: 'e', command: 'workout.edit', forRev: 2, params: { sets: core.state!.sets.slice(1) } }));
    await recordJournal(e, core.lines, { tz: TZ });
    const later = await Engine.open({ idb, name, now: c.now, tz: () => TZ, historySize: 1 });
    open.push(later);
    expect(later.actions()).toHaveLength(1);
    expect(await recordJournal(later, core.lines, { tz: TZ })).toEqual({ w1: { through: 3 } });
    expect(later.actions()).toHaveLength(1);
  });

  it('after the workout, his own Undo of one recorded change still works (no bookkeeping in the way)', async () => {
    const e = await eng();
    const core = new ReferenceCore();
    core.handle(req(file.start));
    core.handle(req({ requestId: 'kg', command: 'set.adjust', forRev: 1, params: { setId: 's1', kg: 65 } }));
    core.handle(req({ requestId: 'f', command: 'workout.finish', forRev: 2, params: {} }));
    await recordJournal(e, core.lines, { tz: TZ });
    expect((await e.undo(lineActionId(core.lines[1]))).status).toBe('saved');
    expect((e.get<'set'>('s1') as WorkSet).planned).toMatchObject({ kg: 60 });
  });
});
