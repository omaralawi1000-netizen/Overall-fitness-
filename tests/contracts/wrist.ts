/**
 * The watch, and what the phone does with its notes, for the tests: FromWrist.kt, Wrist.read and the watch's Live.kt written
 * again in TypeScript, so the whole way can be played here (watch-lost.test.ts). FromWristTest.kt holds the Kotlin to this copy:
 * it is given every note played here and must say the same (wrist-traces.json).
 */
import { decide, nextSet, type CoreSet, type CoreState, type JournalLine, type Numbers } from '../../src/contracts/journal';
import { LIMITS } from '../../src/contracts/commands';
import type { Phone } from './phone';

export interface Note { id: string; at: number; workoutId: string; command: string; params: Record<string, unknown>; restOf?: string; undoes?: string; exerciseId?: string; shown?: Numbers }
export interface Told { state: CoreState | { workoutId: string; status: 'finished'; lang: string } | null; note: Note; lastSeq: number; doneSeq: number | null; now: number; offset: number; request: unknown; fits: boolean; late: { line: JournalLine; state: CoreState | null } | null }
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const KEYS = ['kg', 'reps', 'durationSec', 'distanceM'] as const;
const whole = (s: CoreState | null) => (s?.status === 'running' ? s : null);

const newer = (s: CoreState | null, n: Note, at: number) => (s?.sets.find((x) => x.id === n.undoes)?.done?.atWall ?? 0) > at + 1000;

export function request(s: CoreState | null, n: Note, now: number, offset: number) {
  if (!whole(s) || s!.workoutId !== n.workoutId) return null;
  const at = Math.min(n.at, now), last = s!.undo.at(-1);
  if (n.command.startsWith('rest.') && s!.rest?.afterSetId !== n.restOf) return null;
  if (n.command === 'workout.finish' && s!.sets.some((x) => x.done && x.done.atWall > at + 1000)) return null;
  if (n.command === 'undo.last' && (last?.command !== 'set.done' || last.setId !== n.undoes || newer(s, n, at))) return null;
  return { requestId: n.id, command: n.command, source: 'watch', workoutId: n.workoutId, forRev: s!.rev, params: n.params, atWall: at, atMono: Math.max(0, at - offset) };
}
export function fits(s: CoreState | null, n: Note): boolean {
  if (n.command !== 'set.done') return true;
  const next = s?.sets && nextSet(s.sets);
  return !!next && next.id === n.params.setId && (!n.exerciseId || next.exerciseId === n.exerciseId);
}
const numbers = (from?: object): Numbers | null => {
  const o: Numbers = {};
  for (const k of KEYS) { const v = (from as Numbers | undefined)?.[k], lim = LIMITS[k] as { min: number; max: number }; if (typeof v === 'number' && v >= lim.min && v <= lim.max) o[k] = v; }
  return Object.keys(o).length ? o : null;
};
export function late(s: CoreState | null, n: Note, lastSeq: number, doneSeq: number | null, now: number, offset: number): { line: JournalLine; state: CoreState | null } | null {
  const mine = s?.workoutId === n.workoutId ? s : null, running = mine?.status === 'running';
  const seq = (Math.max(mine?.seq ?? 0, lastSeq) || Math.floor(now / 1000)) + 1, at = Math.min(n.at, now);
  const next = mine && { ...copy(mine), seq, rev: mine.rev + 1 };
  let effect: Record<string, unknown> = {};
  const stop = () => { const r = next!.rest!; next!.rest = null; effect.rest = null; if (r.phase === 'running') effect.cancel = r.ticket; };
  if (n.command === 'set.done') {
    const setId = n.params.setId as string, set = mine?.sets.find((x) => x.id === setId), exerciseId = n.exerciseId ?? set?.exerciseId, same = !!set && set.exerciseId === exerciseId;
    const got = numbers(n.params) ?? numbers(n.shown) ?? numbers(set?.plan);
    if (!got) return null;
    const logged = { ...got, atWall: at };
    effect = { setId, logged, ...(exerciseId ? { exerciseId } : {}) };
    if (same && !set.done) next!.sets = next!.sets.map((x): CoreSet => { if (x.id !== setId) return x; const { out: _, ...k } = x; return { ...k, done: { ...logged } }; });
    if (running && next!.rest && !nextSet(next!.sets)) stop();
  } else if (n.command === 'undo.last') {
    if (doneSeq === null || (mine && !mine.sets.some((x) => x.id === n.undoes && x.done)) || newer(mine, n, at)) return null;
    effect = { undoes: doneSeq, undid: 'set.done', setId: n.undoes };
    if (next) {
      next.sets = next.sets.map((x) => { if (x.id !== n.undoes) return x; const { done: _, ...k } = x; return k; });
      next.undo = next.undo.filter((u) => (u as { setId?: string }).setId !== n.undoes);
      if (running && next.rest?.afterSetId === n.undoes) stop();
    }
  } else if (n.command === 'workout.finish') {
    if (running) return null;
    effect = { rest: null, ended: 'finished', end: n.params.end ?? 'now' };
  } else return null;
  return { state: next, line: { kind: 'aven.journal-line', format: 2, workoutId: n.workoutId, seq, rev: next?.rev ?? seq, requestId: n.id, source: 'watch', command: n.command, atWall: at, atMono: Math.max(0, at - offset), effect } as unknown as JournalLine };
}

/** The phone reads the watch's letter (Wrist.read, Core.late). Its notes are done once, whatever comes twice. */
export class Reader {
  read: string[] = [];
  private known = new Set<string>();
  told: Told[] = [];
  constructor(readonly phone: Phone) {}
  take(notes: Note[]) {
    const { phone } = this;
    for (const n of copy(notes)) {
      if (this.known.has(n.id)) continue;
      phone.look();
      const s = phone.core.state, now = phone.c.now(), offset = now - phone.mono, had = phone.core.lines.filter((l) => l.workoutId === n.workoutId);
      const lastSeq = Math.max(0, ...had.map((l) => l.seq)), doneSeq = had.filter((l) => l.command === 'set.done' && l.effect.setId === n.undoes && l.atWall <= n.at + 1000).at(-1)?.seq ?? null;
      const q = request(s, n, now, offset), ok = fits(s, n), l = late(s, n, lastSeq, doneSeq, now, offset);
      this.told.push(copy({ state: s, note: n, lastSeq, doneSeq, now, offset, request: q, fits: ok, late: l }));
      if (q && ok && decide(s, { ...q, boot: phone.boot }).ok) phone.core.handle({ ...q, boot: phone.boot });
      else if (l) { phone.core.lines.push(l.line); if (l.state) phone.core.state = l.state; }
      this.known.add(n.id); // one that says nothing now says nothing later either, when the same letter comes again
    }
    if (notes.length) this.read = notes.map((n) => n.id);
  }
}

/** Aven on the watch: the phone's last letter and his notes, both kept when it is closed or restarted (Live.kt). */
export class Wrist {
  letter: CoreState | null = null;
  notes: Note[] = [];
  private n = 0;
  constructor(readonly reader: Reader) {}
  /** The workout as he sees it there. */
  get state(): CoreState | null {
    return this.notes.reduce<CoreState | null>((s, n) => {
      const q = request(s, n, this.now, s?.clock?.offset ?? 0), d = q && decide(s, { ...q, boot: s!.clock?.boot });
      return d?.ok ? d.state : s;
    }, this.letter);
  }
  private get now() { return this.reader.phone.c.now(); }
  act(command: string, params: Record<string, unknown> = {}): Note | null {
    const s = whole(this.state);
    if (!s) return null;
    const last = s.undo.at(-1), set = s.sets.find((x) => x.id === params.setId);
    const note: Note = { id: `n${this.n++}`, at: this.now, workoutId: s.workoutId, command, params, ...(s.rest ? { restOf: s.rest.afterSetId } : {}), ...(last ? { undoes: (last as { setId: string }).setId } : {}),
      ...(command === 'set.done' && set ? { exerciseId: set.exerciseId, shown: copy(set.plan) } : {}) };
    const q = request(s, note, this.now, s.clock?.offset ?? 0);
    if (!q || !decide(s, { ...q, boot: s.clock?.boot }).ok) return null;
    this.notes.push(note);
    return note;
  }
  /** The phone's letter arrives here. */
  hear() {
    const s = this.reader.phone.core.state;
    this.letter = !s ? null : s.status === 'running' ? { ...copy(s), undo: s.undo.at(-1)?.command === 'set.done' ? [copy(s.undo.at(-1)!)] : [] } : ({ workoutId: s.workoutId, status: 'finished', sets: [], undo: [], rest: null } as unknown as CoreState);
    this.notes = this.notes.filter((n) => !this.reader.read.includes(n.id));
  }
  /** Ours arrives on the phone. */
  say() { this.reader.take(this.notes); }
}
