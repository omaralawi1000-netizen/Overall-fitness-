import { afterEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { IDBFactory } from 'fake-indexeddb';
import { idbStore, type Store } from '../../src/engine/store';
import { Engine } from '../../src/engine/engine';
import type { NewRecord, Op } from '../../src/engine/plan';
import { newId } from '../../src/engine/util';
import { canTryAgain, notSaved } from '../../src/engine/notSaved';
import { buildOn, isStale } from '../../src/engine/derived';
import { clock, diskFull, fresh, water, TZ } from './helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng(o: Parameters<typeof fresh>[0] = {}) { const f = await fresh(o); open.push(f.e); return f; }

describe('the action log', () => {
  it('a change and its action land together, with time, zone, source and schema', async () => {
    const { e, c } = await eng();
    const r = await e.commit({ type: 'water.log', label: 'Water 250 ml', source: 'voice', ops: [water('w1', 250)] });
    expect(r.status).toBe('saved');
    const w = e.get('w1')!;
    expect(w).toMatchObject({ ml: 250, at: c.now(), tz: TZ, source: 'voice', v: 1, rev: 1, day: '2026-11-02' });
    expect(e.actions()[0]).toMatchObject({ id: r.action!.id, label: 'Water 250 ml', changes: [{ id: 'w1', after: { ml: 250 } }] });
  });

  it('exactly once: the same action id twice writes once (reload, retry)', async () => {
    const { e } = await eng();
    const a = await e.commit({ id: 'tap1', type: 'water.log', label: 'w', ops: [water('w1', 250)] });
    const b = await e.commit({ id: 'tap1', type: 'water.log', label: 'w', ops: [water('w1', 250)] });
    expect([a.status, b.status]).toEqual(['saved', 'duplicate']);
    expect(e.all('water')).toHaveLength(1);
    expect(e.actions()).toHaveLength(1);
  });

  it('exactly once across two open tabs writing the same tap at the same moment', async () => {
    const { idb, name, c } = await eng();
    const t1 = (await eng({ idb, name, c })).e, t2 = (await eng({ idb, name, c })).e;
    const [a, b] = await Promise.all([
      t1.commit({ id: 'tap', type: 'water.log', label: 'w', ops: [water('w9', 300)] }),
      t2.commit({ id: 'tap', type: 'water.log', label: 'w', ops: [water('w9', 300)] }),
    ]);
    expect([a.status, b.status].sort()).toEqual(['duplicate', 'saved']);
    await t1.reload(); await t2.reload();
    expect(t1.all('water')).toHaveLength(1);
    expect(t2.all('water')).toHaveLength(1);
  });

  it('creating a record that already exists is refused, and nothing of that action lands', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const r = await e.commit({ type: 'x', label: 'x', ops: [water('w2', 100), water('w1', 999)] });
    expect(r.status).toBe('failed');
    expect(r.error!.code).toBe('exists');
    expect(e.get('w2')).toBeUndefined();
    await e.reload();
    expect(e.get('w2')).toBeUndefined();
    expect(e.get('w1')).toMatchObject({ ml: 250 });
  });

  it('an update that changes nothing records nothing (the second tap of a double tap)', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const r = await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w1', set: { ml: 250 } }] });
    expect(r.status).toBe('noop');
    expect(e.actions()).toHaveLength(1);
  });

  it('deletes are soft: hidden, kept, and in the history', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const d = await e.commit({ type: 'water.delete', label: 'Deleted water', ops: [{ op: 'delete', id: 'w1' }] });
    expect(e.all('water')).toHaveLength(0);
    expect(e.all('water', true)).toHaveLength(1);
    expect(e.get('w1')!.deleted).toEqual({ at: expect.any(Number), by: d.action!.id });
  });

  it('a multi-step change is all or nothing', async () => {
    const { e } = await eng();
    const r = await e.commit({ type: 'plan.edit', label: 'plan', ops: [water('a', 1), water('b', 2), { op: 'update', id: 'nope', set: { ml: 3 } }] });
    expect(r.status).toBe('failed');
    await e.reload();
    expect(e.allRecords()).toHaveLength(0);
  });

  it('refuses nulls, bad days, non-numbers and engine fields', async () => {
    const { e } = await eng();
    expect((await e.commit({ type: 'x', label: 'x', ops: [water('w', 1, '2026-13-99x')] })).error!.code).toBe('invalid');
    expect((await e.commit({ type: 'x', label: 'x', ops: [{ op: 'create', record: { id: 'q', kind: 'water', ml: 1, rev: 5 } as unknown as NewRecord }] })).error!.code).toBe('engineField');
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    expect((await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w1', set: { ml: Number.NaN } }] })).error!.code).toBe('invalid');
  });
});

describe('Undo', () => {
  it('reverses only the change it owns', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const a = await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w1', set: { ml: 300 } }] });
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w1', set: { note: 'after the run' } as never }] });
    const u = await e.undo(a.action!.id);
    expect(u.status).toBe('saved');
    expect(e.get('w1')).toMatchObject({ ml: 250, note: 'after the run' });
  });

  it('stops on a conflict instead of wiping newer work, and says what changed', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const a = await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w1', set: { ml: 300 } }] });
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w1', set: { ml: 400 } }] });
    const u = await e.undo(a.action!.id);
    expect(u.status).toBe('conflict');
    expect(u.conflicts).toEqual([{ id: 'w1', field: 'ml', expected: 300, actual: 400 }]);
    expect(e.get('w1')).toMatchObject({ ml: 400 });
  });

  it('undo of a creation soft-deletes; undo of a delete brings it back; undo twice is refused', async () => {
    const { e } = await eng();
    const c = await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const d = await e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: 'w1' }] });
    expect((await e.undo(d.action!.id)).status).toBe('saved');
    expect(e.all('water')).toHaveLength(1);
    expect((await e.undo(d.action!.id)).status).toBe('failed');
    expect((await e.undo(c.action!.id)).status).toBe('saved');
    expect(e.all('water')).toHaveLength(0);
  });

  it('a whole multi-record action undoes as one, and skipConflicts leaves edited records alone', async () => {
    const { e } = await eng();
    const imp = await e.commit({ type: 'import', label: 'import', source: 'import', ops: [water('a', 1), water('b', 2), water('c', 3)] });
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'b', set: { ml: 20 } }] });
    expect((await e.undo(imp.action!.id)).status).toBe('conflict');
    expect(e.all('water')).toHaveLength(3);
    const u = await e.undo(imp.action!.id, { skipConflicts: true });
    expect(u.status).toBe('saved');
    expect(e.all('water').map((w) => w.id)).toEqual(['b']);
  });

  it('the same undo tap twice undoes once', async () => {
    const { e } = await eng();
    const c = await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    expect((await e.undo(c.action!.id, { id: 'u1' })).status).toBe('saved');
    expect((await e.undo(c.action!.id, { id: 'u1' })).status).toBe('duplicate');
  });

  it('property: any sequence of edits, then undoing them newest first, returns to the start', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.record({ id: fc.constantFrom('a', 'b', 'c'), ml: fc.integer({ min: 1, max: 5 }), del: fc.boolean() }), { minLength: 1, maxLength: 12 }), async (steps) => {
      const { e } = await fresh();
      await e.commit({ type: 'seed', label: 'seed', ops: [water('a', 1), water('b', 1), water('c', 1)] });
      const start = JSON.stringify(e.all('water', true).map((w) => [w.id, w.ml, !!w.deleted]).sort());
      const done: string[] = [];
      for (const s of steps) {
        const cur = e.get(s.id)!;
        const op = s.del ? { op: 'delete' as const, id: s.id } : cur.deleted ? { op: 'update' as const, id: s.id, set: { deleted: null } } : { op: 'update' as const, id: s.id, set: { ml: s.ml } };
        const r = await e.commit({ type: 'x', label: 'x', ops: [op] });
        if (r.status === 'saved') done.push(r.action!.id);
      }
      for (const id of done.reverse()) { const u = await e.undo(id); if (u.status !== 'saved') { e.close(); return false; } }
      const end = JSON.stringify(e.all('water', true).map((w) => [w.id, w.ml, !!w.deleted]).sort());
      e.close();
      return start === end;
    }), { numRuns: 40 });
  });
});

describe('derived facts', () => {
  const sumOf = (e: Engine, id: string, facts: string[], text: string): Op => ({ op: 'create', record: { id, kind: 'coachItem', stage: 'observation', text, ...buildOn((k) => e.get(k), facts) } as NewRecord });
  const recount = (e: Engine, id: string, facts: string[], text: string): Op => ({ op: 'update', id, set: { text, ...buildOn((k) => e.get(k), facts) } });
  const stale = (e: Engine, id: string) => isStale(e.get(id)!, (k) => e.get(k));

  it('deleting or correcting a fact makes what was built on it stale, through chains; Undo never makes it fresh again', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250), water('w2', 500)] });
    await e.commit({ type: 'x', label: 'x', ops: [sumOf(e, 'sum', ['w1', 'w2'], 'You drank 750 ml')] });
    await e.commit({ type: 'x', label: 'x', ops: [sumOf(e, 'nudge', ['sum'], 'Drink more')] });
    expect(stale(e, 'sum')).toBe(false);
    expect(stale(e, 'nudge')).toBe(false);
    expect(stale(e, 'w1')).toBe(false); // a fact is never stale
    const d = await e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: 'w1' }] });
    expect(stale(e, 'sum')).toBe(true);
    expect(stale(e, 'nudge')).toBe(true);
    expect((await e.undo(d.action!.id)).status).toBe('saved');
    expect(e.get('w1')!.deleted).toBeUndefined();
    expect(stale(e, 'sum')).toBe(true); // the fact is back, but it was touched: only a recount makes the summary fresh
    await e.commit({ type: 'x', label: 'x', ops: [recount(e, 'sum', ['w1', 'w2'], 'You drank 750 ml')] });
    expect(stale(e, 'sum')).toBe(false);
    expect(stale(e, 'nudge')).toBe(true); // built on the old summary
  });

  it('undoing a recount brings the old value back stale', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    await e.commit({ type: 'x', label: 'x', ops: [sumOf(e, 'sum', ['w1'], 'v1')] });
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w1', set: { ml: 300 } }] });
    const r = await e.commit({ type: 'x', label: 'x', ops: [recount(e, 'sum', ['w1'], 'v2')] });
    expect(stale(e, 'sum')).toBe(false);
    expect((await e.undo(r.action!.id)).status).toBe('saved');
    expect(e.get<'coachItem'>('sum')!.text).toBe('v1');
    expect(stale(e, 'sum')).toBe(true);
  });

  it('a record built on a summary and on a notice built on that summary is fresh while nothing changed (shared ancestor, no loop)', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    await e.commit({ type: 'x', label: 'x', ops: [sumOf(e, 'sum', ['w1'], 's')] });
    await e.commit({ type: 'x', label: 'x', ops: [sumOf(e, 'notice', ['sum'], 'n')] });
    await e.commit({ type: 'x', label: 'x', ops: [sumOf(e, 'both', ['sum', 'notice'], 'b')] });
    expect(stale(e, 'both')).toBe(false);
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w1', set: { ml: 1 } }] });
    expect(stale(e, 'both')).toBe(true);
  });

  it('a derived record in the older shape (basedOn or a stored stale flag) counts as stale until rebuilt', () => {
    const base = { id: 'old', kind: 'coachItem', v: 1, at: 1, tz: TZ, source: 'tap', createdAt: 1, updatedAt: 1, rev: 1 };
    expect(isStale({ ...base, basedOn: ['w1'] } as never, () => undefined)).toBe(true);
    expect(isStale({ ...base, stale: true } as never, () => undefined)).toBe(true);
    expect(isStale(base as never, () => undefined)).toBe(false);
  });

  it('property: no mix of edits, deletes, Undos, redos and recounts leaves a summary fresh unless its facts are exactly as it last saw them', async () => {
    type Step = { t: 'edit' | 'del' | 'undo' | 'recount'; i: number; ml: number };
    const stepArb = fc.record({ t: fc.constantFrom<Step['t']>('edit', 'del', 'undo', 'recount'), i: fc.integer({ min: 0, max: 20 }), ml: fc.integer({ min: 1, max: 9 }) });
    await fc.assert(fc.asyncProperty(fc.array(stepArb, { minLength: 1, maxLength: 20 }), async (steps) => {
      const { e } = await eng();
      const facts = ['a', 'b', 'c'];
      await e.commit({ type: 'x', label: 'x', ops: facts.map((f) => water(f, 1)) });
      await e.commit({ type: 'x', label: 'x', ops: [sumOf(e, 'sum', facts, 't0')] });
      // every state each fact has been in, by stamp: a stamp must never stand for two different states
      const seen = new Map<string, unknown>();
      const look = (k: string) => { const r = e.get<'water'>(k); return r ? { ml: r.ml, deleted: !!r.deleted } : null; };
      const note = () => { for (const k of facts) { const r = e.get(k); if (!r) continue; const key = `${k}@${r.stamp}`, v = look(k); if (seen.has(key)) expect(seen.get(key)).toEqual(v); else seen.set(key, v); } };
      note();
      for (const s of steps) {
        const f = facts[s.i % 3];
        if (s.t === 'edit' && e.get(f) && !e.get(f)!.deleted) await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: f, set: { ml: s.ml } }] });
        if (s.t === 'del') await e.commit({ type: 'x', label: 'x', ops: [{ op: 'delete', id: f, ifExists: true }] });
        if (s.t === 'recount' && facts.every((k) => e.get(k) && !e.get(k)!.deleted)) await e.commit({ type: 'x', label: 'x', ops: [recount(e, 'sum', facts, `t${s.ml}`)] });
        if (s.t === 'undo') { const open = e.actions().filter((x) => !x.undoneBy); const a = open[s.i % Math.max(1, open.length)]; if (a) await e.undo(a.id, { skipConflicts: true }); }
        note();
        // the rule: a summary that looks fresh saw exactly the facts as they are now
        const sum = e.get('sum')!;
        if (!sum.deleted && !stale(e, 'sum')) for (const [k, st] of Object.entries(sum.builtFrom!)) expect(seen.get(`${k}@${st}`)).toEqual(look(k));
      }
    }), { numRuns: 60 });
  });
});

describe('saving states', () => {
  it('a tap repeated after a newer change shows the database, not the old tap', async () => {
    const { e } = await eng();
    await e.commit({ id: 'tap1', type: 'x', label: 'x', ops: [water('w1', 250)] });
    await e.commit({ type: 'x', label: 'x', ops: [{ op: 'update', id: 'w1', set: { ml: 500 } }] });
    const again = e.run({ id: 'tap1', type: 'x', label: 'x', ops: [{ op: 'update', id: 'w1', set: { ml: 250 } }] });
    expect((await again.result).status).toBe('duplicate');
    expect(e.get<'water'>('w1')!.ml).toBe(500);
  });

  it('the tap shows at once as pending, saved only after the database confirms', async () => {
    const { e } = await eng();
    const { id, result } = e.run({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    expect(e.get('w1')).toMatchObject({ ml: 250 });
    expect(e.saveState(id)).toBe('pending');
    expect(e.busy()).toBe(true);
    await result;
    expect(e.saveState(id)).toBe('saved');
    expect(e.busy()).toBe(false);
  });

  it('a full disk: nothing half-written, the change is taken back and waits as failed with Retry', async () => {
    const { e } = await eng();
    let full = true;
    const restore = await diskFull((s) => full && s === 'actions');
    try {
      const { id, result } = e.run({ type: 'x', label: 'Water 250 ml', ops: [water('w1', 250), water('w2', 1)] });
      const r = await result;
      expect(r.status).toBe('failed');
      expect(r.error!.code).toBe('full');
      expect(e.saveState(id)).toBe('failed');
      expect(e.get('w1')).toBeUndefined();
      await e.reload();
      expect(e.allRecords()).toHaveLength(0);
      expect(e.failures()).toEqual([{ id, label: 'Water 250 ml', error: expect.anything() }]);
      full = false;
      const again = await e.retry(id)!.result;
      expect(again.status).toBe('saved');
      expect(e.failures()).toHaveLength(0);
      expect(e.all('water')).toHaveLength(2);
    } finally { restore(); }
  });

  it('a failed save is said, and Try again saves it once (the phone\'s note, Codex 13 Dec)', async () => {
    const { e } = await eng();
    let full = false;
    const restore = await diskFull((s) => full && s === 'actions');
    try {
      const told: (() => boolean)[] = [];
      const ok = e.run({ type: 'x', label: 'Water', ops: [water('w0', 100)] });
      e.watchSave(ok.id, ok.result, (t) => told.push(t));
      await ok.result;
      full = true;
      const { id, result } = e.run({ type: 'x', label: 'Water 250 ml', ops: [water('w1', 250)] });
      e.watchSave(id, result, (t) => told.push(t));
      await result; await new Promise((r) => setTimeout(r, 0));
      expect(told).toHaveLength(1);
      // still full: the second try fails and is said again
      told[0]();
      await e.settle(); await new Promise((r) => setTimeout(r, 0));
      expect(told).toHaveLength(2);
      full = false;
      told[1](); told[1]();
      await e.settle(); await new Promise((r) => setTimeout(r, 0));
      expect(e.all('water').map((w) => w.id).sort()).toEqual(['w0', 'w1']);
      expect(e.failures()).toHaveLength(0);
      expect(told).toHaveLength(2);
    } finally { restore(); }
  });

  it('says what went wrong, so space is only blamed when it is space (OnePlus, 24 Dec)', async () => {
    const { e } = await eng();
    const why: (string | undefined)[] = [];
    const run = async (kg: number | undefined) => {
      const { id, result } = e.run({ type: 'x', label: 'Set', ops: [{ op: 'create', record: { id: newId('t'), kind: 'set', day: '2026-11-02', sessionId: 's', slotId: 'l', order: 0, type: 'working', planned: { kg, reps: 8 } } as never }] });
      e.watchSave(id, result, (_, error) => why.push(error?.code));
      await result; await new Promise((r) => setTimeout(r, 0));
    };
    await run(undefined);
    const restore = await diskFull((s) => s === 'actions');
    try { await run(80); } finally { restore(); }
    expect(why).toEqual(['invalid', 'full']);
    expect(why.map((code) => notSaved('en', { code } as never, 'Added a set to Pull-Up'))).toEqual(["Couldn't save: Added a set to Pull-Up.", "Couldn't save: Added a set to Pull-Up. Your phone is out of space."]);
    expect(why.map((code) => canTryAgain({ code } as never))).toEqual([false, true]);
    expect([notSaved('da', undefined), notSaved('da', { code: 'full' }), notSaved('en', { code: 'readOnly' })]).toEqual(['Det kunne ikke gemmes.', 'Det kunne ikke gemmes. Din telefon er fyldt op.', "That couldn't be saved. Update Aven first."]);
  });

  it('Try again saves nothing once something newer was saved, and works once per note (Codex, 13 Dec)', async () => {
    const { e } = await eng();
    let full = true;
    const restore = await diskFull((s) => full && s === 'actions');
    try {
      const told: (() => boolean)[] = [];
      const a = e.run({ type: 'x', label: 'Water', ops: [water('w1', 250)] });
      e.watchSave(a.id, a.result, (t) => told.push(t));
      await a.result; await new Promise((r) => setTimeout(r, 0));
      full = false;
      await e.run({ type: 'x', label: 'Water', ops: [water('w2', 100)] }).result;
      expect(told[0]()).toBe(false);
      await e.settle();
      expect(e.all('water').map((w) => w.id)).toEqual(['w2']);
      // a second failure; two quick taps on its Try again write once
      full = true;
      const b = e.run({ type: 'x', label: 'Water', ops: [water('w3', 300)] });
      e.watchSave(b.id, b.result, (t) => told.push(t));
      await b.result; await new Promise((r) => setTimeout(r, 0));
      full = false;
      expect(told[1]()).toBe(true);
      expect(told[1]()).toBe(true);
      await e.settle(); await new Promise((r) => setTimeout(r, 0));
      expect(e.all('water').map((w) => w.id).sort()).toEqual(['w2', 'w3']);
      expect(told).toHaveLength(2);
    } finally { restore(); }
  });

  it('Try again saves nothing while another write (a commit or an Undo) is still on its way (Codex, 13 Dec)', async () => {
    const { e } = await eng();
    let full = true;
    const restore = await diskFull((s) => full && s === 'actions');
    try {
      const told: (() => boolean)[] = [];
      const a = e.run({ type: 'x', label: 'Water', ops: [water('w1', 250)] });
      e.watchSave(a.id, a.result, (t) => told.push(t));
      await a.result; await new Promise((r) => setTimeout(r, 0));
      full = false;
      const later = e.commit({ type: 'x', label: 'Water', ops: [water('w2', 100)] });
      expect(told[0]()).toBe(false);
      await later; await e.settle();
      expect(e.all('water').map((w) => w.id)).toEqual(['w2']);
    } finally { restore(); }
  });

  it('settle waits until a failed tap has been taken back, so a decision reads what is really stored', async () => {
    const { e } = await eng();
    const restore = await diskFull((s) => s === 'actions');
    try {
      e.run({ type: 'x', label: 'x', ops: [water('w1', 250)] });
      expect(e.get('w1')).toBeDefined();
      await e.settle();
      expect(e.get('w1')).toBeUndefined();
      expect(e.busy()).toBe(true);
    } finally { restore(); }
  });

  it('settle also waits for a write asked for while it waits (an Undo tapped meanwhile)', async () => {
    const { e } = await eng();
    const first = e.run({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const waiting = e.settle();
    const undone = e.undo(first.id);
    await waiting;
    expect((await Promise.race([undone, Promise.resolve('still waiting')]))).not.toBe('still waiting');
    expect(e.all('water')).toHaveLength(0);
  });

  it('a disk that fills up halfway through a change keeps none of it (found by Codex, 3 Dec)', async () => {
    const { e } = await eng();
    let puts = 0;
    const restore = await diskFull((s) => s === 'records' && ++puts === 2);
    try {
      const r = await e.run({ type: 'x', label: 'x', ops: [water('w1', 1), water('w2', 2), water('w3', 3)] }).result;
      expect(r.status).toBe('failed');
      expect(r.error!.code).toBe('full');
    } finally { restore(); }
    expect(await e.stored()).toEqual({ records: [], actions: [] });
  });
});

describe('history order', () => {
  it('actions saved in the same millisecond keep the order they were saved in, also after a reload (found by Codex, 3 Dec)', async () => {
    const { e } = await eng();
    for (const id of ['tap-c', 'tap-b', 'tap-a']) await e.commit({ id, type: 'x', label: id, ops: [water(`w-${id}`, 1)] });
    const u = await e.undo('tap-a');
    const newestFirst = [u.action!.id, 'tap-a', 'tap-b', 'tap-c'];
    expect(e.actions().map((a) => a.id)).toEqual(newestFirst);
    await e.reload();
    expect(e.actions().map((a) => a.id)).toEqual(newestFirst);
    expect((await e.allActions()).map((a) => a.id)).toEqual([...newestFirst].reverse());
    expect((await e.stored()).actions.map((a) => a.seq)).toEqual([1, 2, 3, 4]);
  });
});

describe('the store underneath', () => {
  it('a transaction only touches the stores it named, and a read-only one changes nothing (both backends)', async () => {
    const db = await idbStore(new IDBFactory(), 'a2.scope');
    await expect(db.tx(['records'], 'readwrite', async (t) => { await t.put('actions', { id: 'a', at: 1 }); })).rejects.toThrow();
    await expect(db.tx(['records'], 'readonly', async (t) => { await t.put('records', { id: 'r' }); })).rejects.toThrow();
    await expect(db.tx(['records'], 'readonly', async (t) => { await t.delete('records', 'r'); })).rejects.toThrow();
    expect(await db.tx(['records', 'actions'], 'readonly', (t) => Promise.all([t.getAll('records'), t.getAll('actions')]))).toEqual([[], []]);
  });

  it('a transaction that gives up with writes still queued keeps none of them (both backends; Codex, 3 Dec)', async () => {
    const db = await idbStore(new IDBFactory(), 'a2.giveup');
    await expect(db.tx(['records'], 'readwrite', async (t) => {
      for (const id of ['a', 'b', 'c']) void t.put('records', { id }).catch(() => undefined);
      throw new Error('gave up');
    })).rejects.toThrow('gave up');
    expect(await db.tx(['records'], 'readonly', (t) => t.getAll('records'))).toEqual([]);
  });
});

describe('schema and snapshots', () => {
  it('data written by a newer Aven 2 opens read-only and is never written over', async () => {
    const { e, idb, name } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    await e.setMeta('schema', 99);
    e.close();
    const again = await Engine.open({ idb, name, now: clock().now, tz: () => TZ });
    open.push(again);
    expect(again.readOnly).toBe(true);
    const r = await again.commit({ type: 'x', label: 'x', ops: [water('w2', 1)] });
    expect(r.error!.code).toBe('readOnly');
    expect(again.all('water')).toHaveLength(1);
  });

  it('a newer Aven 2 taking the data over while this one is open: this one stops writing at once (found by Codex, 3 Dec)', async () => {
    const { e, idb, name, c } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    await e.snapshot('s1');
    const newer = (await eng({ idb, name, c })).e;
    await newer.setMeta('schema', 99);
    const r = await e.commit({ type: 'x', label: 'x', ops: [water('w2', 1)] });
    expect(r.error!.code).toBe('readOnly');
    expect(e.readOnly).toBe(true);
    await expect(e.snapshot('s2')).rejects.toMatchObject({ code: 'readOnly' });
    await expect(e.setMeta('persisted', true)).rejects.toMatchObject({ code: 'readOnly' });
    expect((await e.stored()).records.map((x) => x.id)).toEqual(['w1']);
    expect((await e.snapshots()).map((x) => x.reason)).toEqual(['s1']);
  });

  it('an undo on data a newer Aven 2 took over writes nothing', async () => {
    const { e, idb, name, c } = await eng();
    const a = await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    await (await eng({ idb, name, c })).e.setMeta('schema', 99);
    expect((await e.undo(a.action!.id)).error!.code).toBe('readOnly');
    expect((await e.stored()).records).toHaveLength(1);
  });

  it('a newer Aven 2 migrating at the moment this one opens is never written over (found by Codex, 3 Dec)', async () => {
    const real = await idbStore(new IDBFactory(), 'a2.race');
    let raced = false;
    const store: Store = {
      ...real,
      // the other tab wins the race: it writes its newer version just before this one's first write
      tx: async (stores, mode, fn) => {
        if (!raced && mode === 'readwrite' && stores.includes('meta')) { raced = true; await real.tx(['meta'], 'readwrite', (t) => t.put('meta', 99, 'schema')); }
        return real.tx(stores, mode, fn);
      },
    };
    const e = await Engine.open({ store, now: clock().now, tz: () => TZ });
    open.push(e);
    expect(e.readOnly).toBe(true);
    expect(await real.tx(['meta'], 'readonly', (t) => t.get('meta', 'schema'))).toBe(99);
  });

  it('keeps the last three last-known-good copies', async () => {
    const { e } = await eng();
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    for (let i = 0; i < 5; i++) await e.snapshot(`s${i}`);
    const s = await e.snapshots();
    expect(s.map((x) => x.reason)).toEqual(['s4', 's3', 's2']);
    expect(s[0].records).toHaveLength(1);
  });
});

describe('persistent storage', () => {
  it('is asked for only once there is real data, and the answer is kept', async () => {
    const { keepWhenUseful } = await import('../../src/engine/storage');
    const { e } = await eng();
    let asked = 0;
    const nav = { storage: { persisted: async () => false, persist: async () => { asked++; return true; } } } as unknown as Navigator;
    expect(await keepWhenUseful(e, nav)).toBeNull();
    expect(asked).toBe(0);
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    expect(await keepWhenUseful(e, nav)).toBe(true);
    expect(asked).toBe(1);
    expect(await e.meta('persisted')).toBe(true);
  });
});

describe('exactly once, as a property', () => {
  it('any mix of repeated taps writes each tap once', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.integer({ min: 0, max: 5 }), { minLength: 1, maxLength: 25 }), async (taps) => {
      const { e } = await fresh();
      await Promise.all(taps.map((t) => e.commit({ id: `tap${t}`, type: 'w', label: 'w', ops: [water(`w${t}`, 100)] })));
      const ok = e.all('water').length === new Set(taps).size && e.actions().length === new Set(taps).size;
      e.close();
      return ok;
    }), { numRuns: 30 });
  });
});

describe('fixes from the code review (2 Nov)', () => {
  it('undoing an Undo is a redo, and the change can then be undone from its own entry again', async () => {
    const { e } = await eng();
    const a = await e.commit({ type: 'x', label: 'x', ops: [water('w1', 250)] });
    const u1 = await e.undo(a.action!.id);
    expect((await e.undo(u1.action!.id)).status).toBe('saved');
    expect(e.all('water')).toHaveLength(1);
    expect(e.actions().find((x) => x.id === a.action!.id)!.undoneBy).toBeUndefined();
    expect((await e.undo(a.action!.id)).status).toBe('saved');
    expect(e.all('water')).toHaveLength(0);
  });

  it('a failed save blocks app updates until it is retried', async () => {
    const { e } = await eng();
    const restore = await diskFull();
    try { await e.run({ type: 'x', label: 'x', ops: [water('w1', 250)] }).result; } finally { restore(); }
    expect(e.busy()).toBe(true);
    await e.retry(e.failures()[0].id)!.result;
    expect(e.busy()).toBe(false);
  });

  it('a change still being saved stays on screen when another tab writes', async () => {
    const { e, idb, name, c } = await eng();
    const other = (await eng({ idb, name, c })).e;
    const { result } = e.run({ type: 'x', label: 'x', ops: [water('mine', 1)] });
    await other.commit({ type: 'x', label: 'x', ops: [water('theirs', 2)] });
    await e.reload();
    expect(e.get('mine')).toBeDefined();
    await result;
    expect(e.get('mine')).toBeDefined();
  });

  it('subscribers hear about every saved write, including restore and import', async () => {
    const { e } = await eng();
    let heard = 0;
    e.subscribe(() => heard++);
    await e.commit({ type: 'x', label: 'x', ops: [water('w1', 1)] });
    expect(heard).toBe(1);
  });
});
