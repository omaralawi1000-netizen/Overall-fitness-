/** Aven and the phone's own part beside each other, for the tests: the real engine, the real hand-over, and the reference core. */
import { afterEach, expect } from 'vitest';
import { nextSet as coreNext, ReferenceCore, type CoreAnswer, type JournalLine } from '../../src/contracts/journal';
import { handover, liveSync, openWorkout, readHeld, same, type CorePort } from '../../src/contracts/live';
import type { Engine } from '../../src/engine/engine';
import type { Session, WorkSet } from '../../src/engine/model';
import type { Op } from '../../src/engine/plan';
import { nextSet } from '../../src/engine/training';
import { startSession, tickSet } from '../../src/engine/workout';
import { clock, fresh, TZ } from '../engine/helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
export const START = Date.parse('2026-12-22T17:00:00+01:00');

/** The phone's own part, played by the reference core: it lives on when the app is killed, and counts its own time since boot. */
export class Phone {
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
export class App {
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
export async function both() { const c = clock(START), phone = new Phone(c), app = await App.on(phone, c); await app.start(); return { c, phone, app }; }
