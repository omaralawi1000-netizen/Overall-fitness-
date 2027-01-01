/**
 * Nothing he did is lost between phone and watch (docs/watch.md, "Never dropped"). Random days: sets done on the watch, on the
 * locked phone and in the app, in and out of reach of each other, with the app closed, a restart, the workout finished, thrown
 * away, taken back or followed by the next one, exercises swapped and taken out, and hours in between. Then they meet, and:
 *   a set he pressed Done on is in its own workout, on its own exercise, unless he took it out himself.
 *   AVEN_ORDERS=5000 npx vitest run tests/contracts/watch-lost.test.ts     more of them
 *   AVEN_WRITE_TRACES=1 npx vitest run tests/contracts/watch-lost.test.ts  the notes FromWrist.kt must answer the same (FromWristTest.kt)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { nextSet as coreNext } from '../../src/contracts/journal';
import type { AnyRecord, Session, Slot, WorkSet } from '../../src/engine/model';
import { removeExercise, swapExercise } from '../../src/engine/training';
import { addSet, discardSession, finishAtLastSet, finishSession, forgotten, pauseSession, resumeSession, setsOf, skipRest, skipSet, startSession, untickSet } from '../../src/engine/workout';
import { clock } from '../engine/helpers';
import { App, Phone, START } from './phone';
import { Reader, Wrist, type Told } from './wrist';

const FILE = 'src/native/modules/aven-core/android/src/test/resources/wrist-traces.json', MIN = 60_000;
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** One Done of his: `gone` once he takes it out himself. */
interface Press { where: string; workoutId: string; setId: string; exerciseId: string; at: number; note?: string; gone?: string }

async function day(seed: number, steps = 30) {
  const r = rng(seed), pick = <T>(xs: T[]): T | undefined => xs[Math.floor(r() * xs.length)];
  const c = clock(START), phone = new Phone(c), app = await App.on(phone, c), reader = new Reader(phone), watch = new Wrist(reader);
  const presses: Press[] = [], story: string[] = [];
  let near = true, closed = false, w = 0, extra = 0;
  const say = (x: string) => story.push(`${Math.round((c.now() - START) / 1000)}s ${x}`);
  const all = () => app.e.allRecords();
  const sync = async () => { if (!closed) await app.live.sync(true); };
  const base = (id: string) => id.replace(/\.l\d+$/, '');
  const arrived = (p: Press) => !p.note || reader.told.some((t) => t.note.id === p.note);
  /** He takes a set out where he sees it: what has not come yet is not what he saw. */
  const takeOut = (why: string, of: (p: Press) => boolean) => presses.forEach((p) => { if (!p.gone && of(p) && arrived(p)) p.gone = why; });
  const start = async () => {
    const id = `w${++w}`; say(`start ${id}`);
    await app.do(startSession({ id, now: c.now(), day: '2026-12-22', name: 'Push', slots: [['bench-press', 3], ['barbell-row', 2]].map(([x, n], k) => ({ id: `${id}${'ab'[k]}`, exerciseId: x as string, restSec: 90,
      sets: Array.from({ length: n as number }, (_, i) => ({ id: `${id}${'ab'[k]}${i + 1}`, planned: { kg: 60 + 10 * k, reps: 8 } })) })) }).ops);
  };
  const letters = () => { if (r() < 0.85) watch.say(); if (r() < 0.85) watch.hear(); };
  await start(); watch.hear();

  const app_ = async () => {
    if (closed) return;
    const s = app.s;
    if (!s) { if (r() < 0.5) await start(); return; }
    const groups = setsOf(all(), s.id), sets = groups.flatMap((g) => g.sets.map((set) => ({ set, slot: g.slot }))), open = sets.filter((x) => !x.set.done), done = sets.filter((x) => x.set.done), k = r();
    if (k < 0.3) {
      const x = r() < 0.7 ? open[0] : pick(open);
      if (!x) return;
      say(`app ticks ${x.set.id}`); presses.push({ where: 'app', workoutId: s.id, setId: x.set.id, exerciseId: x.slot.exerciseId, at: c.now() }); await app.tick(x.set.id, { kg: 61, reps: 7 });
    } else if (k < 0.38) {
      const x = pick(done);
      if (!x) return;
      say(`app unticks ${x.set.id}`); takeOut('unticked', (p) => p.workoutId === s.id && base(p.setId) === base(x.set.id) && p.exerciseId === x.slot.exerciseId); await app.do(untickSet(app.e.allRecords(), s, x.set, c.now()));
    } else if (k < 0.44) { const x = pick(open); if (x) { say(`app skips ${x.set.id}`); await app.do(skipSet(x.set)); } }
    else if (k < 0.5) { const g = pick(groups); if (g) { say(`app adds to ${g.slot.id}`); await app.do(addSet({ slot: g.slot, sets: all().filter((x): x is WorkSet => x.kind === 'set'), planned: { kg: 50, reps: 5 }, id: `e${++extra}` })); } }
    else if (k < 0.57) { const g = pick(groups); if (g) { say(`app swaps ${g.slot.id}`); await app.do(swapExercise({ session: s, records: all(), slot: g.slot, exerciseId: pick(['incline-bench-press', 'lat-pulldown', 'cable-row'])! })); } }
    else if (k < 0.62) {
      const g = pick(groups);
      if (!g) return;
      const its = new Set(g.sets.filter((x) => x.done).map((x) => base(x.id)));
      say(`app takes out ${g.slot.id}`); takeOut('taken out', (p) => p.workoutId === s.id && its.has(base(p.setId)) && p.exerciseId === g.slot.exerciseId); await app.do(removeExercise({ session: s, records: all(), slot: g.slot }));
    } else if (k < 0.68) { say('app pause/resume'); await app.do(s.state === 'paused' ? resumeSession(s, c.now()) : pauseSession(s, c.now())); }
    else if (k < 0.73) { say('app skips the rest'); await app.do(skipRest(s)); }
    else if (k < 0.93) {
      // the Finish button (WorkoutLayer): with nothing in it the workout is thrown away
      const empty = !done.length, how = empty ? discardSession(s, c.now()) : forgotten(all(), s, c.now()) ? finishAtLastSet(all(), s) : finishSession(s, c.now());
      say(empty ? 'app finishes an empty one' : 'app finishes');
      const back = await app.do(how);
      if (empty && r() < 0.3) { say('and takes that back'); await app.e.undo((back as { action: { id: string } }).action.id); await sync(); }
      else if (r() < 0.6) await start();
    } else {
      say('app throws it away');
      if (done.length) presses.forEach((p) => { if (p.workoutId === s.id) p.gone ??= 'thrown away'; });
      await app.do(discardSession(s, c.now()));
      if (r() < 0.5) await start();
    }
  };
  const lock = async () => {
    phone.look();
    const s = phone.core.state;
    if (s?.status !== 'running') return;
    const next = coreNext(s.sets), last = s.undo.at(-1);
    if (r() < 0.75) { if (next && phone.lock('set.done', { setId: next.id }).status === 'accepted') { say(`lock ${next.id}`); presses.push({ where: 'lock', workoutId: s.workoutId, setId: next.id, exerciseId: next.exerciseId, at: c.now() }); } }
    else if (last?.command === 'set.done' && phone.lock('undo.last').status === 'accepted') { say(`lock takes back ${last.setId}`); takeOut('undone', (p) => p.workoutId === s.workoutId && p.setId === last.setId && p.where !== 'app'); }
    await sync();
  };
  const wrist = () => {
    const s = watch.state;
    if (s?.status !== 'running') return;
    const next = coreNext(s.sets), last = s.undo.at(-1), k = r();
    if (k < 0.7) { const n = next && watch.act('set.done', { setId: next.id, ...(r() < 0.3 ? { kg: 62.5, reps: 6 } : {}) }); if (n) { say(`watch ${next.id}`); presses.push({ where: 'watch', workoutId: s.workoutId, setId: next.id, exerciseId: next.exerciseId, at: c.now(), note: n.id }); } }
    else if (k < 0.8) { if (last?.command === 'set.done' && watch.act('undo.last')) { say(`watch takes back ${last.setId}`); presses.forEach((p) => { if (!p.gone && p.where !== 'app' && p.workoutId === s.workoutId && p.setId === last.setId) p.gone = 'undone'; }); } }
    else if (k < 0.9) { if (watch.act('rest.skip')) say('watch skips the rest'); }
    else if (k < 0.93 && !next) { if (watch.act('workout.finish')) say('watch finishes'); }
  };

  for (let i = 0; i < steps; i++) {
    c.tick(Math.round(r() < 0.03 ? 180 * MIN + r() * 60 * MIN : r() < 0.2 ? 5 * MIN * r() : 1000 + 90_000 * r()));
    const k = r();
    if (k < 0.42) wrist();
    else if (k < 0.66) await app_();
    else if (k < 0.76) await lock();
    else if (k < 0.86) { near = !near; say(near ? 'together' : 'apart'); }
    else if (k < 0.92) { closed = !closed; say(closed ? 'app closed' : 'app open'); if (!closed) await app.restart(); }
    else if (k < 0.94) { say('phone restarts'); phone.boot++; phone.bootWall = c.now() - 20_000; phone.look(); }
    if (near) { letters(); await sync(); }
  }
  say('meet'); c.tick(5000);
  if (closed) { closed = false; await app.restart(); }
  for (let i = 0; i < 3; i++) { watch.say(); watch.hear(); await sync(); }
  expect(watch.notes, 'every note is read').toEqual([]);

  const records = all(), where = (p: Press) => { const x = records.filter((q): q is WorkSet => q.kind === 'set' && !q.deleted && !!q.done && q.sessionId === p.workoutId && base(q.id) === base(p.setId)), of = (q: WorkSet) => records.find((s): s is Slot => s.kind === 'slot' && s.id === q.slotId); return x.find((q) => { const s = of(q); return s && !s.deleted && s.exerciseId === p.exerciseId; }); };
  const lost = presses.filter((p) => { const s = records.find((q) => q.id === p.workoutId) as Session; return !p.gone && (!where(p) || s.deleted || s.state === 'discarded'); });
  // over: it is as long as he trained, and never holds nothing
  const wrong = records.filter((q): q is Session => q.kind === 'session' && !q.deleted && q.state === 'finished').filter((s) => { const at = records.flatMap((q: AnyRecord) => (q.kind === 'set' && !q.deleted && q.sessionId === s.id && q.done ? [q.done.at] : [])); return !at.length || Math.max(...at) > s.endedAt! + 1000 || s.pausedMs < 0; });
  const at = `day ${seed}\n${story.join('\n')}`;
  expect(app.faults, at).toEqual([]);
  expect(lost, `lost on ${at}`).toEqual([]);
  expect(wrong.map((s) => [s.id, s.endedAt! - START, s.pausedMs]), `length of ${at}`).toEqual([]);
  // one left open for hours is let go of there on purpose, until he carries on
  if (!app.s || !forgotten(records, app.s, c.now())) app.agree();
  app.e.close();
  return { told: reader.told, presses };
}

const DAYS = Number(process.env.AVEN_ORDERS ?? 250);
it(`${DAYS} random days: every set he pressed Done on is there`, async () => {
  const kinds = new Map<string, number>(), told: Told[] = [];
  for (let seed = 1; seed <= DAYS; seed++) {
    const d = await day(seed);
    if (seed <= 30) told.push(...d.told);
    for (const t of d.told) { const k = `${t.note.command} ${t.request && t.fits ? 'as it is' : t.late ? 'late' : 'nothing'}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
    for (const p of d.presses) { const k = `${p.where} ${p.gone ?? 'kept'}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  }
  if (process.env.AVEN_ORDERS) console.log(Object.fromEntries([...kinds].sort()));
  for (const k of ['set.done as it is', 'set.done late', 'undo.last late', 'watch kept', 'watch thrown away', 'app kept', 'lock kept']) expect(kinds.get(k), k).toBeGreaterThan(0);
  // made-up ids differ from run to run: they get a number, in the order they come
  const ids = new Map<string, string>(), text = `[\n${told.map((t) => JSON.stringify(t)).join(',\n')}\n]\n`.replace(/\b[a-z]?0m[a-z0-9]{19}/g, (x) => { if (!ids.has(x)) ids.set(x, `x${ids.size + 1}`); return ids.get(x)!; });
  if (process.env.AVEN_WRITE_TRACES) writeFileSync(FILE, text);
  expect(text === readFileSync(FILE, 'utf8'), 'the rules changed: write the notes again (top of this file), then run the Kotlin tests').toBe(true);
}, 1_200_000);
