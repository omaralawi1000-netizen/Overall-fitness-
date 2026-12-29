import { afterEach, describe, expect, it } from 'vitest';
import { nextSet as coreNext, ReferenceCore, type CoreAnswer, type JournalLine } from '../../src/contracts/journal';
import { handover, liveSync, openWorkout, readHeld, same, type CorePort } from '../../src/contracts/live';
import type { Engine } from '../../src/engine/engine';
import { doneSet } from '../../src/engine/liveWorkout';
import type { Session, WorkSet } from '../../src/engine/model';
import type { Op } from '../../src/engine/plan';
import { nextSet, removeExercise, swapExercise } from '../../src/engine/training';
import { elapsedMs, addSet, adjustRest, discardSession, finishSession, pauseSession, resumeSession, setsOf, skipRest, skipSet, startSession, tickSet, untickSet } from '../../src/engine/workout';
import { clock, diskFull, fresh, TZ } from '../engine/helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
const START = Date.parse('2026-12-22T17:00:00+01:00');

/** The phone's own part, played by the reference core: it lives on when the app is killed, and counts its own time since boot. */
class Phone {
  core = new ReferenceCore();
  marked = new Map<string, number>();
  /** runs just before the core reads a request from the app: a tap on the lock screen in that very moment */
  meanwhile: (() => void) | null = null;
  /** the app is gone at this step: before the core got it, or after it did and before the app heard back */
  dies: { at: 'send' | 'sent' | 'recorded' | 'marked'; left: number } | null = null;
  sent: string[] = [];
  private n = 0;
  constructor(readonly c: ReturnType<typeof clock>, public bootWall = START - 5_000_000, public boot = 7) {}
  get mono() { return this.c.now() - this.bootWall; }
  private stamp() { return { atWall: this.c.now(), atMono: this.mono, boot: this.boot }; }
  get lines(): JournalLine[] { return this.core.lines.filter((l) => l.seq > (this.marked.get(l.workoutId) ?? 0)); }
  /** as text, and read back by the app's own reader (until 24 Dec it was handed over as it was, which hid that the app
   *  could not read a workout with two exercises in turn) */
  held = () => readHeld(JSON.parse(JSON.stringify({ state: this.core.state, lines: this.lines })));
  /** What Core.kt does before anything else, and when Android says the clock was set. */
  look() { const s = this.core.state, k = s?.clock; if (s?.status === 'running' && k?.boot === this.boot && k!.offset !== this.bootWall) this.moved(); }
  /** A button on the locked phone, drawn from what the core holds. */
  lock(command: string, params: Record<string, unknown> = {}): CoreAnswer {
    this.look();
    const s = this.core.state!;
    return this.core.handle({ requestId: `lock${this.n++}`, command, source: 'lock', workoutId: s.workoutId, forRev: s.rev, params, ...this.stamp() });
  }
  lockDone() { const id = coreNext(this.core.state!.sets)!.id; return { id, answer: this.lock('set.done', { setId: id }) }; }
  /** What Core.kt does first when the clock was set or the phone restarted. */
  moved() { const s = this.core.state!; return this.core.handle({ requestId: `clock${this.n++}`, command: 'clock.moved', source: 'system', workoutId: s.workoutId, forRev: 0, params: {}, ...this.stamp() }); }
  private step(at: NonNullable<Phone['dies']>['at']) { if (this.dies?.at === at && this.dies.left-- <= 0) { this.dies = null; throw new Error(`killed at ${at}`); } }
  port: CorePort = {
    look: async () => this.held(),
    send: async (request) => {
      this.step('send');
      const m = this.meanwhile; this.meanwhile = null; m?.();
      this.look();
      this.sent.push(request.command);
      const answer = this.core.handle({ ...request, ...this.stamp() });
      this.step('sent');
      return { answer, ...this.held() };
    },
    recorded: async (workoutId, through) => {
      this.step('recorded');
      this.marked.set(workoutId, Math.max(through, this.marked.get(workoutId) ?? 0));
      this.step('marked');
    },
  };
}

/** Aven on that phone: the saved data and the hand-over. `restart` is a kill and opening it again. */
class App {
  e!: Engine; live!: ReturnType<typeof liveSync>; faults: string[] = [];
  constructor(readonly phone: Phone, readonly c: ReturnType<typeof clock>, private idb: IDBFactory, private name: string) {}
  static async on(phone: Phone, c: ReturnType<typeof clock>) { const f = await fresh({ c }); f.e.close(); const a = new App(phone, c, f.idb, f.name); await a.restart(); return a; }
  async restart() {
    this.e?.close();
    this.e = (await fresh({ idb: this.idb, name: this.name, c: this.c })).e;
    open.push(this.e);
    this.live = liveSync(this.e, this.phone.port, { tz: () => TZ, lang: 'en', now: this.c.now, fault: (w) => this.faults.push(w) });
    await this.live.sync(true);
  }
  async do(ops: Op[]) { const r = await this.e.run({ type: 't', label: 't', ops }).result; await this.live.sync(); return r; }
  get s() { return openWorkout(this.e.allRecords()) as Session; }
  session(id = 'w1') { return this.e.get<'session'>(id) as Session; }
  set(id: string) { return this.e.get<'set'>(id) as WorkSet; }
  start(id = 'w1') { return this.do(startSession({ id, now: this.c.now(), day: '2026-12-22', name: 'Push', slots: [
    { id: `${id}a`, exerciseId: 'bench-press', restSec: 120, sets: [{ id: `${id}a1`, type: 'warmup', planned: { kg: 40, reps: 10 } }, { id: `${id}a2`, planned: { kg: 80, reps: 8 } }, { id: `${id}a3`, planned: { kg: 80, reps: 8 } }] },
    { id: `${id}b`, exerciseId: 'plank', restSec: 60, sets: [{ id: `${id}b1`, planned: { durationSec: 45, reps: 8 } }] }] }).ops); }
  tick(id: string, done: Omit<WorkSet['done'] & object, 'at'> = { kg: 80, reps: 8 }) { return this.do(tickSet({ session: this.s, set: this.set(id), done, now: this.c.now(), restSec: 120 })); }
  /** The two say the same, nothing is left to record, and nothing went wrong. */
  agree() {
    expect(this.faults).toEqual([]);
    expect(this.phone.lines).toEqual([]);
    const s = this.s, st = this.phone.core.state;
    if (!s) { expect(st?.status).not.toBe('running'); return; }
    const want = handover(this.e.allRecords(), s, 'en');
    expect(st && same(st, want), JSON.stringify([st, want])).toBe(true);
    expect(coreNext(st!.sets)?.id).toBe(nextSet(this.e.allRecords(), s.id)?.set.id);
  }
}
async function both() { const c = clock(START), phone = new Phone(c), app = await App.on(phone, c); await app.start(); return { c, phone, app }; }
/** Bench and row in turn, two rounds, then a plank. */
const inTurn = (id = 'w1', now = START) => startSession({ id, now, day: '2026-12-22', name: 'Upper', slots: [
  { id: 'a', exerciseId: 'bench-press', restSec: 120, supersetGroup: 'g', sets: [1, 2].map((n) => ({ id: `a${n}`, planned: { kg: 80, reps: 8 } })) },
  { id: 'b', exerciseId: 'barbell-row', restSec: 90, supersetGroup: 'g', sets: [1, 2].map((n) => ({ id: `b${n}`, planned: { kg: 70, reps: 8 } })) },
  { id: 'p', exerciseId: 'plank', restSec: 60, sets: [{ id: 'p1', planned: { durationSec: 45 } }] }] }).ops;
const doneIds = (a: App, id = 'w1') => setsOf(a.e.allRecords(), id).flatMap((g) => g.sets.filter((s) => s.done).map((s) => s.id));

describe('two exercises in turn on the locked phone', () => {
  it('Done goes back and forth between them, and only a round starts a rest', async () => {
    const c = clock(START), phone = new Phone(c), app = await App.on(phone, c);
    await app.do(inTurn());
    app.agree();
    const did: string[] = [];
    for (let n = 0; n < 5; n++) {
      c.tick(60_000);
      const { id, answer } = phone.lockDone();
      expect(answer.status).toBe('accepted');
      did.push(`${id}:${phone.core.state!.rest?.totalSec ?? 0}`);
      await app.live.sync(true);
      app.agree();
    }
    expect(did).toEqual(['a1:0', 'b1:90', 'a2:0', 'b2:90', 'p1:0']);
    // one hand-over at the start: nothing he did on the lock screen made the app hand it over again
    expect(phone.sent).toEqual(['workout.adopt']);
  });

  it('a Done on the locked phone is in history with its numbers and time, its Undo takes it back, and a tick in the app moves the card on (OnePlus, 24 Dec)', async () => {
    const c = clock(START), phone = new Phone(c), app = await App.on(phone, c);
    await app.do(inTurn());
    c.tick(30_000);
    phone.lockDone();
    await app.live.sync(true);
    expect(app.set('a1').done).toEqual({ kg: 80, reps: 8, at: c.now() });
    // the next one here: a round is over, so the rest runs in both and the card goes on to the bench
    c.tick(30_000);
    const r = doneSet({ records: app.e.allRecords(), now: c.now(), tz: TZ }, 'b1', { kg: 70, reps: 9 });
    if (r.ok) await app.do(r.action.ops);
    app.agree();
    expect(coreNext(phone.core.state!.sets)!.id).toBe('a2');
    expect(phone.core.state!.rest).toMatchObject({ afterSetId: 'b1', totalSec: 90, phase: 'running' });
    // Skip, Done, Undo, Pause and Finish on the locked phone, each read by the app
    for (const [command, check] of [
      ['rest.skip', () => expect(app.s.rest).toBeUndefined()],
      ['done', () => expect(doneIds(app)).toEqual(['a1', 'a2', 'b1'])],
      ['undo.last', () => expect(doneIds(app)).toEqual(['a1', 'b1'])],
      ['workout.pause', () => expect(app.s.state).toBe('paused')],
      ['workout.finish', () => expect(app.session().state).toBe('finished')],
    ] as const) {
      c.tick(20_000);
      const answer = command === 'done' ? phone.lockDone().answer : phone.lock(command);
      expect([command, answer.status]).toEqual([command, 'accepted']);
      await app.live.sync(true);
      app.agree();
      check();
    }
    expect(doneIds(app)).toEqual(['a1', 'b1']);
  });

  it('three in turn with uneven sets, warm-ups and one left out, tapped here and there in turn: the app reads every state', async () => {
    const c = clock(START), phone = new Phone(c), app = await App.on(phone, c);
    const kg = { planned: { kg: 40, reps: 10 } };
    await app.do(startSession({ id: 'w1', now: START, day: '2026-12-22', name: 'Three', slots: [
      { id: 'a', exerciseId: 'bench-press', restSec: 120, supersetGroup: 'g', sets: [{ id: 'aw', type: 'warmup', ...kg }, { id: 'a1', ...kg }, { id: 'a2', ...kg }, { id: 'a3', ...kg }] },
      { id: 'b', exerciseId: 'barbell-row', restSec: 90, supersetGroup: 'g', sets: [{ id: 'b1', ...kg }] },
      { id: 'c', exerciseId: 'chin-up', restSec: 60, supersetGroup: 'g', sets: [{ id: 'c1', planned: { reps: 8 } }, { id: 'c2', planned: { reps: 8 } }] }] }).ops);
    app.agree();
    await app.do(skipSet(app.set('a2')));
    app.agree();
    for (let n = 0; coreNext(phone.core.state!.sets); n++) {
      c.tick(60_000);
      if (n % 2) phone.lockDone();
      else { const r = doneSet({ records: app.e.allRecords(), now: c.now(), tz: TZ }, nextSet(app.e.allRecords(), 'w1')!.set.id); if (r.ok) await app.do(r.action.ops); }
      await app.live.sync(true);
      app.agree();
    }
    expect(doneIds(app).sort()).toEqual(['a1', 'a3', 'aw', 'b1', 'c1', 'c2']);
  });

  it('the app being closed for the whole of it changes nothing, and a set ticked there first turns the round round', async () => {
    const c = clock(START), phone = new Phone(c), app = await App.on(phone, c);
    await app.do(inTurn());
    for (let n = 0; n < 3; n++) { c.tick(60_000); phone.lockDone(); }
    await app.restart();
    app.agree();
    expect(doneIds(app)).toEqual(['a1', 'a2', 'b1']);
    expect(phone.core.state!.rest).toBeNull();
    const free = clock(START), second = new Phone(free), other = await App.on(second, free);
    await other.do(inTurn());
    free.tick(60_000);
    const r = doneSet({ records: other.e.allRecords(), now: free.now(), tz: TZ }, 'b1');
    if (r.ok) await other.do(r.action.ops);
    other.agree();
    expect(coreNext(second.core.state!.sets)!.id).toBe('a1');
    free.tick(60_000);
    second.lockDone();
    expect(second.core.state!.rest).toMatchObject({ afterSetId: 'a1', totalSec: 120 });
    await other.live.sync(true);
    other.agree();
  });
});

describe('the open workout on the phone\'s own part', () => {
  it('a workout started in the app is on the lock screen, with the numbers a tick would log', async () => {
    const { phone, app } = await both();
    app.agree();
    expect(phone.core.state).toMatchObject({ workoutId: 'w1', title: 'Push', status: 'running', unit: 'kg', lang: 'en', rest: null });
    expect(phone.core.state!.sets.map((s) => [s.id, s.plan])).toEqual([['w1a1', { kg: 40, reps: 10 }], ['w1a2', { kg: 80, reps: 8 }], ['w1a3', { kg: 80, reps: 8 }], ['w1b1', { durationSec: 45 }]]);
  });

  it('every change in the app reaches it, and nothing is sent when nothing changed', async () => {
    const { c, phone, app } = await both();
    await app.tick('w1a1', { kg: 40, reps: 10 });
    app.agree();
    expect(phone.core.state!.rest).toMatchObject({ afterSetId: 'w1a1', totalSec: 120, phase: 'running' });
    c.tick(5000);
    const steps: (() => Op[])[] = [
      () => adjustRest(app.s, -15, c.now()), () => adjustRest(app.s, 30, c.now()), () => pauseSession(app.s, c.now()), () => resumeSession(app.s, c.now()), () => skipRest(app.s),
      () => skipSet(app.set('w1a2')), () => untickSet(app.s, app.set('w1a1')), () => addSet({ slot: app.e.get<'slot'>('w1b')!, sets: app.e.all('set'), planned: { durationSec: 30 }, id: 'extra' }),
      () => swapExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1b')!, exerciseId: 'barbell-row' }), () => removeExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1a')! }),
    ];
    for (const s of steps) { await app.do(s()); c.tick(3000); app.agree(); }
    const n = phone.sent.length;
    await app.live.sync(); await app.live.sync(true);
    expect(phone.sent.length).toBe(n);
  });

  it('Undo in the app is followed like any other change', async () => {
    const { phone, app } = await both();
    const { id, result } = app.e.run({ type: 't', label: 't', ops: tickSet({ session: app.s, set: app.set('w1a1'), done: { kg: 40, reps: 10 }, now: app.c.now(), restSec: 120 }) });
    await result; await app.live.sync();
    await app.e.undo(id); await app.live.sync();
    app.agree();
    expect(phone.core.state!.rest).toBeNull();
    expect(coreNext(phone.core.state!.sets)!.id).toBe('w1a1');
  });

  it('Done, +30 and Skip with the app killed are in history when it opens, once', async () => {
    const { c, phone, app } = await both();
    expect(phone.lockDone().answer.status).toBe('accepted');
    c.tick(10_000); phone.lock('rest.add', { sec: 30 });
    c.tick(140_000); phone.lock('rest.skip');
    c.tick(1000); phone.lockDone();
    await app.restart();
    app.agree();
    expect(app.set('w1a1').done).toMatchObject({ kg: 40, reps: 10, at: START });
    expect(app.set('w1a2').done).toMatchObject({ kg: 80, reps: 8 });
    expect(app.s.rest).toMatchObject({ afterSetId: 'w1a2', totalSec: 120 });
    await app.restart();
    app.agree();
    expect(doneIds(app)).toEqual(['w1a1', 'w1a2']);
  });

  it('the newest change to the rest wins: +30 on the notification, then skipped in the app before it read the +30', async () => {
    const { c, phone, app } = await both();
    await app.tick('w1a1', { kg: 40, reps: 10 });
    c.tick(5000); phone.lock('rest.add', { sec: 30 });
    c.tick(1000); await app.e.run({ type: 'rest.skip', label: 'Skipped the rest', ops: skipRest(app.s) }).result;
    await app.live.sync();
    app.agree();
    expect(app.s.rest).toBeFalsy();
    // the other way round the lock screen's is the newest
    await app.tick('w1a2');
    c.tick(5000); await app.e.run({ type: 'rest.adjust', label: 'Rest +30 s', ops: adjustRest(app.s, 30, c.now()) }).result;
    c.tick(1000); phone.lock('rest.skip');
    await app.live.sync();
    app.agree();
    expect(app.s.rest).toBeFalsy();
  });

  it.each(['send', 'sent', 'recorded', 'marked'] as const)('killed at "%s": after opening again every set is there once, and both agree', async (at) => {
    for (const left of [0, 1]) {
      const { c, phone, app } = await both();
      phone.lockDone();
      phone.dies = { at, left };
      await app.live.sync(true);
      await app.tick('w1a2').catch(() => undefined);
      app.faults = [];
      c.tick(4000);
      await app.restart();
      app.agree();
      expect(doneIds(app)).toEqual(['w1a1', 'w1a2']);
    }
  });

  it('the same set ticked on the lock screen and in the app in one moment is one set, with what he typed in the app', async () => {
    const { phone, app } = await both();
    phone.meanwhile = () => { expect(phone.lockDone()).toMatchObject({ id: 'w1a1', answer: { status: 'accepted' } }); };
    await app.tick('w1a1', { kg: 42.5, reps: 9 });
    app.agree();
    expect(app.set('w1a1').done).toMatchObject({ kg: 42.5, reps: 9 });
    expect(doneIds(app)).toEqual(['w1a1']);
    expect(coreNext(phone.core.state!.sets)!.id).toBe('w1a2');
    // and unticking it keeps it unticked
    await app.do(untickSet(app.s, app.set('w1a1')));
    await app.restart();
    expect(doneIds(app)).toEqual([]);
    app.agree();
  });

  it('killed right after such a double tick was read, then unticked: reading it again does not tick it once more', async () => {
    const { phone, app } = await both();
    phone.meanwhile = () => { phone.lockDone(); };
    phone.dies = { at: 'recorded', left: 0 };
    await app.tick('w1a1', { kg: 42.5, reps: 9 });
    expect(phone.lines.length).toBeGreaterThan(0);
    app.faults = [];
    await app.e.run({ type: 't', label: 't', ops: untickSet(app.s, app.set('w1a1')) }).result;
    await app.restart();
    app.agree();
    expect(doneIds(app)).toEqual([]);
  });

  it('two different sets in one moment, one here and one there: both are kept', async () => {
    const { phone, app } = await both();
    phone.meanwhile = () => { phone.lockDone(); };
    await app.tick('w1a3');
    app.agree();
    expect(doneIds(app)).toEqual(['w1a1', 'w1a3']);
  });

  it('an exercise taken out in the app while its set was done on the lock screen comes back with that set', async () => {
    const { phone, app } = await both();
    phone.meanwhile = () => { phone.lockDone(); };
    await app.do(removeExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1a')! }));
    app.agree();
    expect(doneIds(app)).toEqual(['w1a1']);
    expect(setsOf(app.e.allRecords(), 'w1')[0].sets.map((s) => s.id)).toEqual(['w1a1']);
  });

  it('swapped in the app while the old exercise\'s set was done on the lock screen: nothing is lost', async () => {
    const { phone, app } = await both();
    await app.tick('w1a1', { kg: 40, reps: 10 });
    phone.meanwhile = () => { phone.lockDone(); };
    await app.do(swapExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1a')!, exerciseId: 'dumbbell-bench-press', id: 'new' }));
    app.agree();
    expect(app.set('w1a2')).toMatchObject({ done: { kg: 80, reps: 8 }, slotId: 'w1a' });
  });

  it('swapped in the app before any set was done, while two were done on the lock screen: they stay with the exercise he did', async () => {
    const { phone, app } = await both();
    phone.meanwhile = () => { phone.lockDone(); phone.lockDone(); };
    await app.do(swapExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1a')!, exerciseId: 'dumbbell-bench-press', id: 'new' }));
    app.agree();
    expect(setsOf(app.e.allRecords(), 'w1').map((g) => [g.slot.exerciseId, g.sets.map((s) => [s.id, !!s.done])])).toEqual([
      ['bench-press', [['w1a1', true], ['w1a2', true]]], ['dumbbell-bench-press', [['w1a3', false]]], ['plank', [['w1b1', false]]]]);
    expect(app.set('w1a1').done).toMatchObject({ kg: 40, reps: 10 });
    expect(app.set('w1a2').done).toMatchObject({ kg: 80, reps: 8 });
  });

  it('the only set of an exercise done on the lock screen while it was swapped: the new exercise still has one to do', async () => {
    const { phone, app } = await both();
    await app.do(removeExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1a')! }));
    phone.meanwhile = () => { phone.lockDone(); };
    await app.do(swapExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1b')!, exerciseId: 'barbell-row' }));
    app.agree();
    expect(setsOf(app.e.allRecords(), 'w1').map((g) => [g.slot.exerciseId, g.sets.map((s) => !!s.done)])).toEqual([['plank', [true]], ['barbell-row', [false]]]);
  });

  it('the new exercise keeps the plan it got with the swap, when the set it had was done on the old one', async () => {
    const { phone, app } = await both();
    await app.do(removeExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1a')! }));
    phone.meanwhile = () => { phone.lockDone(); };
    const swap = swapExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1b')!, exerciseId: 'barbell-row' });
    await app.do(swap);
    const plan = swap.flatMap((o) => (o.op === 'update' && o.id === 'w1b1' ? [o.set.planned] : []))[0];
    expect(plan).toMatchObject({ repMin: 8, repMax: 12 });
    expect(setsOf(app.e.allRecords(), 'w1')[1].sets[0].planned).toEqual(plan);
  });

  it('swapped and ticked in the app before its set on the old exercise was read from the lock screen: both sets are kept', async () => {
    const { c, phone, app } = await both();
    phone.lockDone();
    c.tick(2000);
    // both saved before the app gets to the lock screen's set
    await app.e.run({ type: 't', label: 't', ops: swapExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1a')!, exerciseId: 'dumbbell-bench-press' }) }).result;
    await app.tick('w1a1', { kg: 30, reps: 12 });
    app.agree();
    expect(setsOf(app.e.allRecords(), 'w1').map((g) => [g.slot.exerciseId, g.sets.map((s) => s.done && [s.done.kg, s.done.reps, s.done.at])])).toEqual([
      ['bench-press', [[40, 10, START]]], ['dumbbell-bench-press', [[30, 12, START + 2000], undefined, undefined]], ['plank', [undefined]]]);
    await app.restart();
    app.agree();
    expect(doneIds(app)).toHaveLength(2);
  });

  it('swapped, then the new exercise taken out, before its set on the old one was read: only what he did comes back', async () => {
    const { phone, app } = await both();
    await app.do(removeExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1a')! }));
    phone.lockDone();
    const slot = () => app.e.get<'slot'>('w1b')!;
    await app.e.run({ type: 't', label: 't', ops: swapExercise({ session: app.s, records: app.e.allRecords(), slot: slot(), exerciseId: 'barbell-row' }) }).result;
    await app.do(removeExercise({ session: app.s, records: app.e.allRecords(), slot: slot() }));
    app.agree();
    expect(setsOf(app.e.allRecords(), 'w1').map((g) => [g.slot.exerciseId, g.sets.map((s) => !!s.done)])).toEqual([['plank', [true]]]);
  });

  it('the same swap race again after he took the first one out: still recorded, and the lock screen goes on', async () => {
    const { phone, app } = await both();
    const swap = async (exerciseId: string, lock: boolean) => {
      if (lock) phone.meanwhile = () => { phone.lockDone(); };
      await app.do(swapExercise({ session: app.s, records: app.e.allRecords(), slot: app.e.get<'slot'>('w1a')!, exerciseId }));
      app.agree();
    };
    await swap('dumbbell-bench-press', true);
    await app.do(removeExercise({ session: app.s, records: app.e.allRecords(), slot: setsOf(app.e.allRecords(), 'w1')[0].slot }));
    await swap('bench-press', false);
    await app.do([{ op: 'update', id: 'w1a2', set: { planned: { kg: 80, reps: 8 } } }]); // a set with no known weight has no Done
    await swap('barbell-row', true);
    expect(setsOf(app.e.allRecords(), 'w1').map((g) => [g.slot.exerciseId, g.sets.filter((s) => s.done).length])).toEqual([['bench-press', 1], ['barbell-row', 0], ['plank', 0]]);
  });

  it('finished or thrown away in the app, the lock screen lets go; an Undo of it brings it back', async () => {
    for (const end of [finishSession, discardSession]) {
      const { phone, app } = await both();
      await app.tick('w1a1');
      const { id, result } = app.e.run({ type: 't', label: 't', ops: end(app.s, app.c.now()) });
      await result; await app.live.sync();
      expect(phone.core.state).toMatchObject({ status: 'finished', rest: null });
      app.agree();
      await app.e.undo(id); await app.live.sync();
      expect(phone.core.state!.status).toBe('running');
      app.agree();
      // lines go on from where they were, so nothing new can pass for something recorded
      phone.lockDone(); await app.restart();
      app.agree();
      expect(doneIds(app)).toEqual(['w1a1', 'w1a2']);
    }
  });

  it('a set ticked on the lock screen just as he finishes in the app counts, and the workout stays finished', async () => {
    const { phone, app } = await both();
    phone.meanwhile = () => { phone.lockDone(); };
    await app.do(finishSession(app.s, app.c.now()));
    app.agree();
    expect(app.session().state).toBe('finished');
    expect(app.session().rest).toBeUndefined();
    expect(doneIds(app)).toEqual(['w1a1']);
  });

  it('a workout already open when the app is updated is taken over as it stands, its rest too', async () => {
    const c = clock(START), empty = new Phone(c), app = await App.on(empty, c);
    empty.port.look = async () => { throw new Error('no core yet'); };
    await app.start(); await app.tick('w1a1', { kg: 40, reps: 10 });
    c.tick(30_000);
    const phone = new Phone(c);
    (app as { phone: Phone }).phone = phone; app.faults = [];
    await app.restart();
    app.agree();
    expect(phone.core.state!.rest).toMatchObject({ phase: 'running', endsAtWall: START + 120_000 });
  });

  it('a workout forgotten yesterday is not put on the lock screen; it comes back when he carries on', async () => {
    const c = clock(START), old = new Phone(c), app = await App.on(old, c);
    await app.start(); await app.tick('w1a1');
    c.tick(20 * 3_600_000);
    const phone = new Phone(c);
    (app as { phone: Phone }).phone = phone;
    await app.restart();
    expect(phone.core.state).toBeNull();
    await app.tick('w1a2');
    app.agree();
    expect(phone.core.state!.status).toBe('running');
  });

  it('the core lost its own data: it goes on after the numbers history knows, so a new Done is never taken for an old one', async () => {
    const { c, phone, app } = await both();
    phone.lockDone(); await app.live.sync(true);
    phone.lockDone(); await app.live.sync(true);
    phone.core = new ReferenceCore(); phone.marked.clear();
    c.tick(5000);
    await app.restart();
    app.agree();
    phone.lockDone();
    await app.restart();
    app.agree();
    expect(doneIds(app)).toEqual(['w1a1', 'w1a2', 'w1a3']);
  });

  it('the same long after, when those old lines are no longer in the history kept in memory', async () => {
    const { phone, app } = await both();
    phone.lockDone(); await app.live.sync(true);
    for (let i = 0; i < 320; i++) await app.e.run({ type: 't', label: 't', ops: [{ op: 'update', id: 'w1', set: { name: `Push ${i}` } }] }).result;
    await app.restart();
    phone.core = new ReferenceCore(); phone.marked.clear();
    await app.restart();
    phone.lockDone();
    await app.restart();
    app.agree();
    expect(doneIds(app)).toEqual(['w1a1', 'w1a2']);
  });

  it('a line that can never be recorded holds back its own workout only, and is kept', async () => {
    const { c, phone, app } = await both();
    phone.lock('set.done', { setId: 'w1a1' });
    phone.core.lines.find((l) => l.command === 'set.done')!.effect.setId = 'gone';
    await app.live.sync(true);
    expect(app.faults.join()).toContain('gone');
    await app.do(finishSession(app.s, c.now()));
    await app.start('w2');
    expect(phone.core.state).toMatchObject({ workoutId: 'w2', status: 'running' });
    expect(phone.lines.map((l) => l.workoutId)).toContain('w1');
  });

  it('after the last set there is no rest to ring for; a set added to it brings the rest back', async () => {
    const { phone, app } = await both();
    for (const id of ['w1a1', 'w1a2', 'w1a3', 'w1b1']) await app.tick(id);
    expect(app.s.rest).toBeTruthy();
    expect(phone.core.state!.rest).toBeNull();
    app.agree();
    await app.do(addSet({ slot: app.e.get<'slot'>('w1b')!, sets: app.e.all('set'), planned: { durationSec: 30 }, id: 'extra' }));
    expect(phone.core.state!.rest).toMatchObject({ afterSetId: 'w1b1', phase: 'running' });
    app.agree();
  });

  it('a workout forgotten while the core still has it leaves the lock screen, and a small change doesn\'t bring it back', async () => {
    const { c, phone, app } = await both();
    c.tick(3 * 3_600_000);
    await app.do([{ op: 'update', id: 'w1', set: { name: 'Push day' } }]);
    expect(phone.core.state!.status).not.toBe('running'); // its buttons do nothing any more
    expect(app.s.state).toBe('active');
    await app.tick('w1a1');
    app.agree();
    expect(phone.core.state!.title).toBe('Push day');
  });

  it('done and undone on the watch, and typed in the app before either was read: what he typed stays', async () => {
    const { phone, app } = await both();
    phone.lockDone(); phone.lock('undo.last');
    await app.e.run({ type: 't', label: 't', ops: tickSet({ session: app.s, set: app.set('w1a1'), done: { kg: 42.5, reps: 9 }, now: app.c.now(), restSec: 120 }) }).result;
    await app.live.sync(true);
    app.agree();
    expect(app.set('w1a1').done).toMatchObject({ kg: 42.5, reps: 9 });
    // and an Undo there of a set that did go into history still takes it back
    phone.lockDone(); await app.live.sync(true);
    expect(doneIds(app)).toEqual(['w1a1', 'w1a2']);
    phone.lock('undo.last'); await app.live.sync(true);
    app.agree();
  });

  it('undone on the watch, but unticked and ticked again in the app before that was read: the new tick stays', async () => {
    const { c, phone, app } = await both();
    phone.lockDone(); await app.live.sync(true);
    phone.lockDone(); await app.live.sync(true);
    phone.core.state!.undo = [{ seq: 3, command: 'set.done', setId: 'w1a2' }]; // as if the hand-over kept what the watch can undo
    phone.lock('undo.last');
    c.tick(4000);
    for (const ops of [() => untickSet(app.s, app.set('w1a2')), () => tickSet({ session: app.s, set: app.set('w1a2'), done: { kg: 85, reps: 5 }, now: c.now(), restSec: 120 })]) await app.e.run({ type: 't', label: 't', ops: ops() }).result;
    await app.live.sync(true);
    app.agree();
    expect(app.set('w1a2').done).toMatchObject({ kg: 85, reps: 5 });
  });

  it('undone on the watch while an untick in the app is still being saved, and that untick fails: the watch\'s Undo still counts', async () => {
    const { phone, app } = await both();
    phone.lockDone(); await app.live.sync(true);
    phone.core.state!.undo = [{ seq: 2, command: 'set.done', setId: 'w1a1' }]; // as if the hand-over kept what the watch can undo
    phone.lock('undo.last');
    // the screen's copy, with the untick on it that is never saved
    const get = app.e.get;
    app.e.get = ((id: string) => (id === 'w1a1' ? { ...get.call(app.e, id), done: undefined } : get.call(app.e, id))) as never;
    await app.live.sync(true);
    app.e.get = get;
    app.faults = [];
    await app.live.sync(true);
    app.agree();
    expect(doneIds(app)).toEqual([]);
  });

  it('a Done that could not be saved, a finish, and the finish undone: the Done is saved before the workout is handed over again', async () => {
    const { c, phone, app } = await both();
    const line = phone.lockDone();
    const real = app.e.commit.bind(app.e);
    app.e.commit = (async (a: { id?: string }) => a.id?.startsWith('journal:') ? { status: 'failed', error: { code: 'full', message: 'full' } } : real(a as never)) as never;
    await app.live.sync(true);
    const { id, result } = app.e.run({ type: 't', label: 't', ops: finishSession(app.s, c.now()) });
    await result; await app.live.sync();
    app.e.commit = real as never; app.faults = [];
    await app.e.undo(id);
    phone.sent = []; await app.live.sync();
    expect(phone.sent).toHaveLength(1); // not first without it, then again with it
    app.agree();
    expect(doneIds(app)).toContain(line.id);
  });

  it('two workouts open (an old bug, a restored backup): the lock screen has the one the app shows', async () => {
    const { c, phone, app } = await both();
    c.tick(60_000);
    await app.start('w2');
    expect(phone.core.state).toMatchObject({ workoutId: 'w2', status: 'running' });
    app.agree();
  });

  it('a full phone: the lock screen\'s set waits in the core, nothing is handed over on top of it, and it is saved later', async () => {
    const { phone, app } = await both();
    phone.lockDone();
    const n = phone.sent.length;
    const back = await diskFull();
    await app.live.sync(true);
    back();
    expect(app.faults.length).toBeGreaterThan(0);
    expect(phone.sent.length).toBe(n);
    expect(phone.lines.length).toBe(1);
    app.faults = [];
    await app.live.sync(true);
    app.agree();
    expect(doneIds(app)).toEqual(['w1a1']);
  });

  it('a change in the app that could not be saved is taken back, and the core never hears of it', async () => {
    const { phone, app } = await both();
    const n = phone.sent.length;
    const back = await diskFull((store) => store === 'records');
    const { result } = app.e.run({ type: 't', label: 't', ops: tickSet({ session: app.s, set: app.set('w1a1'), done: { kg: 40, reps: 10 }, now: app.c.now() }) });
    await app.live.sync(); // asked while the tick is on the screen and not saved yet
    const r = await result;
    back();
    expect(r.status).toBe('failed');
    app.agree();
    expect(phone.sent.length).toBe(n);
    expect(coreNext(phone.core.state!.sets)!.id).toBe('w1a1');
  });

  it('a line from a newer Aven: its own workout waits for it and keeps it, the next workout does not', async () => {
    const { c, phone, app } = await both();
    phone.lockDone();
    phone.core.lines.at(-1)!.format = 99 as never;
    const n = phone.sent.length;
    await app.live.sync(true);
    expect(phone.sent.length).toBe(n);
    expect(app.faults).toEqual([expect.stringContaining('update Aven')]);
    await app.do(discardSession(app.s, c.now()));
    c.tick(60_000);
    await app.start('w2');
    await app.tick('w2a1', { kg: 40, reps: 10 });
    expect(phone.core.state).toMatchObject({ workoutId: 'w2', status: 'running' });
    c.tick(60_000);
    const { id } = phone.lockDone();
    await app.live.sync(true);
    expect(app.set(id).done).toEqual({ kg: 80, reps: 8, at: c.now() });
    expect(phone.lines.some((l) => l.workoutId === 'w1' && l.command === 'set.done')).toBe(true); // still there for a newer Aven
  });

  // whatever is wrong with it: an app that can't read the state must be able to get past it (OnePlus, 24 Dec)
  const broken: [string, (s: Record<string, any>) => void][] = [
    ['a rest that is no whole number', (s) => { s.sets[1].restSec = 1.5; }],
    ['a field nobody knows', (s) => { s.sets[1].tempo = 3; }],
    ['a newer format', (s) => { s.format = 99; }],
    ['one set twice', (s) => { s.sets.push(s.sets[0]); }],
  ];
  it.each(broken)('a state that can\'t be read (%s): sets done on the lock screen are kept, the workout goes on, and so does the next one', async (_, spoil) => {
    const { c, phone, app } = await both();
    c.tick(60_000);
    phone.lockDone();
    spoil(phone.core.state!);
    await app.live.sync(true);
    expect(app.set('w1a1').done).toMatchObject({ kg: 40, reps: 10 });
    expect(app.faults).toEqual([expect.stringContaining('can\'t be read')]);
    app.faults = [];
    app.agree(); // handed over anew
    // and once more, with another workout started before the app looks
    c.tick(60_000);
    phone.lockDone();
    spoil(phone.core.state!);
    await app.e.run({ type: 't', label: 't', ops: finishSession(app.s, c.now()) }).result;
    c.tick(60_000);
    await app.e.run({ type: 't', label: 't', ops: startSession({ id: 'w2', now: c.now(), day: '2026-12-22', name: 'Pull', slots: [{ id: 'w2a', exerciseId: 'barbell-row', restSec: 90, sets: [{ id: 'w2a1', planned: { kg: 60, reps: 8 } }, { id: 'w2a2', planned: { kg: 60, reps: 8 } }] }] }).ops }).result;
    await app.restart();
    expect(app.faults.every((f) => f.includes('can\'t be read'))).toBe(true);
    app.faults = [];
    app.agree();
    expect(phone.core.state).toMatchObject({ workoutId: 'w2', status: 'running' });
    expect(app.set('w1a2').done).toMatchObject({ kg: 80, reps: 8 });
    phone.lockDone();
    await app.live.sync(true);
    app.agree();
    expect(app.set('w2a1').done).toMatchObject({ kg: 60, reps: 8 });
  });

  it('a state the app can never read is still handed every change, so the card and the rest follow', async () => {
    const { c, phone, app } = await both();
    const held = phone.held;
    phone.held = () => { const h = held(); return h.state ? { ...h, state: null, odd: { ...h.state, why: 'odd' } } : h; };
    for (const id of ['w1a1', 'w1a2']) {
      c.tick(60_000);
      await app.tick(id);
      expect(phone.core.state!.sets.find((s) => s.id === id)!.done).toBeDefined();
      expect(phone.core.state!.rest).toMatchObject({ afterSetId: id, phase: 'running' });
    }
  });

  it('a phone stuck by the version before (it could not read two exercises in turn) frees itself: every set is kept, and the next workouts work', async () => {
    const c = clock(START), phone = new Phone(c), app = await App.on(phone, c);
    await app.do(inTurn());
    // from here the old app heard nothing and told nothing, while taps went on in both
    const quietly = async (ops: Op[]) => { c.tick(60_000); expect((await app.e.run({ type: 't', label: 't', ops }).result).status).toBe('saved'); };
    const tick = async (id: string) => { const r = doneSet({ records: app.e.allRecords(), now: c.now(), tz: TZ }, id); if (r.ok) await quietly(r.action.ops); };
    c.tick(60_000);
    phone.lockDone(); // the bench, on the lock screen
    await tick('b1');
    await tick('a2');
    await quietly(finishSession(app.s, c.now()));
    await quietly(startSession({ id: 'w2', now: c.now(), day: '2026-12-22', name: 'Push', slots: [{ id: 'x', exerciseId: 'bench-press', restSec: 120, sets: [{ id: 'x1', planned: { kg: 80, reps: 8 } }, { id: 'x2', planned: { kg: 80, reps: 8 } }] }] }).ops);
    await app.restart(); // the new version
    app.agree();
    expect(doneIds(app)).toEqual(['a1', 'a2', 'b1']);
    expect(app.session('w1').state).toBe('finished');
    expect(phone.core.state).toMatchObject({ workoutId: 'w2', status: 'running' });
    c.tick(60_000);
    phone.lockDone();
    expect(phone.core.state!.rest).toMatchObject({ afterSetId: 'x1', phase: 'running' });
    await app.live.sync(true);
    app.agree();
    expect(doneIds(app, 'w2')).toEqual(['x1']);
  });

  it('an ordinary workout after one with two in turn, and one in turn after that', async () => {
    const c = clock(START), phone = new Phone(c), app = await App.on(phone, c);
    const again = () => inTurn('w3', c.now()).map((o) => JSON.parse(JSON.stringify(o).replace(/"(id|slotId)":"([abp]\d?)"/g, '"$1":"z$2"')) as Op);
    for (const id of ['w1', 'w2', 'w3']) {
      await (id === 'w2' ? app.start(id) : app.do(id === 'w1' ? inTurn() : again()));
      app.agree();
      while (coreNext(phone.core.state!.sets)) { c.tick(60_000); expect(phone.lockDone().answer.status).toBe('accepted'); await app.live.sync(true); app.agree(); }
      await app.do(finishSession(app.s, c.now()));
      app.agree();
      expect(setsOf(app.e.allRecords(), id).every((g) => g.sets.every((s) => !!s.done))).toBe(true);
      c.tick(3_600_000);
    }
    expect(phone.sent.filter((x) => x === 'workout.adopt')).toHaveLength(3);
  });

  it.each([3_600_000, -3_600_000])('the clock is set %i ms in a rest: the rest keeps its length, the workout too, and the set stands where it was', async (jump) => {
    const { c, phone, app } = await both();
    phone.lockDone();
    c.tick(20_000);
    const mono = phone.mono, left = phone.core.state!.rest!.endsAtMono - mono;
    phone.bootWall += jump; c.tick(jump);
    expect(phone.moved().status).toBe('accepted');
    await app.restart();
    app.agree();
    expect(phone.core.state!.rest!.endsAtMono - phone.mono).toBe(left);
    expect(app.s.rest!.endsAt - c.now()).toBe(left);
    expect(c.now() - app.s.startedAt!).toBe(20_000);
    expect(app.set('w1a1').done!.at).toBe(app.s.startedAt);
  });

  it.each([3_600_000, -3_600_000])('the clock is set %i ms and he ticks a set in the app before that is read: the new set keeps its own time', async (jump) => {
    const { c, phone, app } = await both();
    await app.tick('w1a1', { kg: 40, reps: 10 });
    c.tick(65 * 60_000); // longer ago than the jump, so with the clock set back the new times fall in between the old ones
    await app.tick('w1a2');
    c.tick(60_000);
    phone.bootWall += jump; c.tick(jump);
    c.tick(5000);
    await app.tick('w1a3');
    app.agree();
    const now = c.now();
    expect(app.set('w1a3').done!.at).toBe(now);
    expect(app.s.rest).toMatchObject({ afterSetId: 'w1a3', endsAt: now + 120_000 });
    expect(now - app.set('w1a2').done!.at).toBe(65_000);
    expect(now - app.s.startedAt!).toBe(65 * 60_000 + 65_000);
  });

  it.each([3_600_000, -3_600_000])('the clock is set %i ms and he pauses in the app before that is read: the pause is as long as it was', async (jump) => {
    const { c, phone, app } = await both();
    await app.tick('w1a1', { kg: 40, reps: 10 });
    c.tick(30_000);
    phone.bootWall += jump; c.tick(jump);
    await app.do(pauseSession(app.s, c.now()));
    app.agree();
    expect(app.s.pausedAt).toBe(c.now());
    expect(app.s.events.at(-1)!.at).toBe(c.now());
    expect(c.now() - app.s.startedAt!).toBe(30_000);
  });

  it.each([3_600_000, -3_600_000])('the clock is set %i ms in a pause and he carries on in the app before that is read: the rest and the workout keep their length', async (jump) => {
    const { c, phone, app } = await both();
    await app.tick('w1a1', { kg: 40, reps: 10 });
    c.tick(30_000);
    await app.do(pauseSession(app.s, c.now()));
    c.tick(10_000);
    phone.bootWall += jump; c.tick(jump);
    await app.do(resumeSession(app.s, c.now()));
    app.agree();
    expect(app.s.rest!.endsAt - c.now()).toBe(90_000);
    expect(elapsedMs(app.s, c.now())).toBe(30_000);
    // and paused once more, still before it's read
    c.tick(5000);
    phone.bootWall += jump; c.tick(jump);
    await app.do([...pauseSession(app.s, c.now())]);
    app.agree();
    expect(app.s.rest!.pausedLeftMs).toBe(85_000);
    expect(elapsedMs(app.s, c.now())).toBe(35_000);
  });

  it('the phone restarts in a rest: it goes on with what is left, and the next Done is recorded', async () => {
    const { c, phone, app } = await both();
    phone.lockDone();
    c.tick(50_000);
    phone.bootWall = c.now() - 8000; phone.boot++;
    phone.moved();
    expect(phone.core.state!.rest!.endsAtMono - phone.mono).toBe(70_000);
    phone.lockDone();
    await app.restart();
    app.agree();
    expect(doneIds(app)).toEqual(['w1a1', 'w1a2']);
  });

  it('numbers the core would refuse stay in history and never keep the workout off the lock screen', async () => {
    const { phone, app } = await both();
    await app.do([{ op: 'update', id: 'w1a2', set: { planned: { kg: 4000, reps: 8 } } }, { op: 'update', id: 'w1', set: { name: `  ${'x'.repeat(200)}` } }]);
    app.agree();
    expect(phone.core.state!.sets[1].plan).toEqual({}); // without its weight it is no bench set: the lock screen shows Open, not Done (29 Dec)
    await app.tick('w1a2', { kg: 4000, reps: 8 });
    app.agree();
    expect(app.set('w1a2').done).toMatchObject({ kg: 4000, reps: 8 });
  });

  it('a set whose weight isn\'t known has nothing to log on the lock screen', async () => {
    const { phone, app } = await both();
    await app.do([{ op: 'update', id: 'w1a1', set: { planned: { repMin: 8, repMax: 12 } } }]);
    expect(phone.core.state!.sets[0].plan).toEqual({});
    expect(phone.lockDone().answer).toMatchObject({ status: 'refused', reason: 'nothing_to_log' });
  });

  it('a hundred workouts of taps here, taps there, swaps, kills, restarts and a clock set wrong: no set is ever lost, doubled, unticked by itself, moved to another exercise or given another time', async () => {
    let seed = 20261222;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    for (let w = 0; w < 100; w++) {
      const { c, phone, app } = await both();
      /** every set he did: of which exercise, and when by the time since the phone started, which nothing can set (twice: ticked here and
       *  there in one moment, and either may stand) */
      const did = new Map<string, { exercise: string; mono: number }[]>();
      const doing = (id: string, of: string) => did.set(id, [...(did.get(id) ?? []), { exercise: of, mono: phone.mono }]);
      const exercise = (id: string) => app.e.get<'slot'>(app.set(id).slotId)!.exerciseId;
      for (let k = 0; k < 14 && app.s; k++) {
        c.tick(1000 + rnd(90_000));
        const lockTap = () => { if (phone.core.state?.status !== 'running' || !coreNext(phone.core.state.sets)) return; const next = coreNext(phone.core.state.sets)!; const { id, answer } = phone.lockDone(); if (answer.status === 'accepted') doing(id, next.exerciseId); };
        const todo = setsOf(app.e.allRecords(), 'w1').flatMap((g) => g.sets.filter((s) => !s.done));
        const ticked = setsOf(app.e.allRecords(), 'w1').flatMap((g) => g.sets.filter((s) => s.done));
        if (rnd(4) === 0) phone.meanwhile = lockTap;
        if (rnd(5) === 0) phone.dies = { at: (['send', 'sent', 'recorded', 'marked'] as const)[rnd(4)], left: rnd(2) };
        switch (rnd(11)) {
          case 0: case 1: lockTap(); if (rnd(2)) await app.live.sync(true); break;
          case 2: case 3: if (todo.length) { const t = todo[rnd(todo.length)]; doing(t.id, exercise(t.id)); await app.tick(t.id); } break;
          case 4: if (phone.core.state?.rest) phone.lock(rnd(2) ? 'rest.skip' : 'rest.add', {}); break;
          case 5: await app.do(app.s.state === 'paused' ? resumeSession(app.s, c.now()) : pauseSession(app.s, c.now())); break;
          case 6: if (phone.core.state?.status === 'running') phone.lock(phone.core.state.paused ? 'workout.resume' : 'workout.pause'); break;
          case 7: if (ticked.length && !phone.lines.length && !phone.meanwhile) { did.delete(ticked[0].id); await app.do(untickSet(app.s, ticked[0])); } break;
          case 8: await app.restart(); break;
          case 9: { const slot = setsOf(app.e.allRecords(), 'w1')[0].slot; await app.do(swapExercise({ session: app.s, records: app.e.allRecords(), slot, exerciseId: ['bench-press', 'dumbbell-bench-press', 'barbell-row'][rnd(3)], id: `swap${k}` })); break; }
          // set while the two agree: the taps after it, here and there, meet it first
          case 10: phone.dies = null; await app.live.sync(true); if (phone.core.state?.clock?.offset === phone.bootWall) { const jump = [3_600_000, -3_600_000, 90_000_000][rnd(3)]; phone.bootWall += jump; c.tick(jump); } break;
        }
      }
      phone.dies = null; phone.meanwhile = null; phone.look();
      await app.restart(); app.faults = [];
      await app.live.sync(true);
      app.agree();
      // one ticked here on the exercise he had just swapped to, and there on the one before it, is two sets: he did both
      const twins = doneIds(app).filter((id) => { const twin = /^(.+)\.l\d+$/.exec(id)?.[1]; return !!twin && exercise(id) !== exercise(twin) && did.get(twin)?.some((d) => d.exercise === exercise(id) && Math.abs(d.mono + phone.bootWall - app.set(id).done!.at) < 100); });
      expect(doneIds(app).filter((id) => !twins.includes(id)).sort(), `workout ${w}`).toEqual([...did.keys()].sort());
      for (const [id, d] of did) {
        const at = app.set(id).done!.at - phone.bootWall, of = exercise(id);
        expect(d.some((x) => x.exercise === of && Math.abs(x.mono - at) < 100), `workout ${w}, ${id}: ${of} at ${at}, not ${JSON.stringify(d)}`).toBe(true);
      }
    }
  });
});
