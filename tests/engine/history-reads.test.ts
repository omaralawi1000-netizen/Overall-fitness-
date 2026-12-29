/**
 * Reading only what is needed (docs/engine/DATA-MODEL.md, "Speed as the data grows") must show exactly what reading
 * everything would. Runs on IndexedDB here and on SQLite through sqlite-backend.test.ts.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { Engine } from '../../src/engine/engine';
import type { Action } from '../../src/engine/model';
import { clock, TZ, water } from './helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
let n = 0;
async function two(historySize: number) {
  const idb = new IDBFactory();
  const c = clock();
  const name = `a2.reads${n++}`;
  const o = { idb, name, now: c.now, tz: () => TZ, historySize };
  const a = await Engine.open(o);
  const b = await Engine.open(o);
  open.push(a, b);
  return { a, b, c, reopen: async () => { const e = await Engine.open(o); open.push(e); return e; } };
}
/** The newest `size` actions as reading the whole log gives them, newest first. */
const newest = async (e: Engine, size: number): Promise<Action[]> => (await e.allActions()).reverse().slice(0, size);

describe('the recent history list without reading the whole log', () => {
  it('on open: the same newest actions as reading them all, also when many were saved at the same moment', async () => {
    const { a, c, reopen } = await two(5);
    for (let i = 0; i < 12; i++) {
      // ids sort against the saving order, so only the saving order (seq) decides which of a moment's actions are newest
      await a.commit({ id: `a${String(20 - i).padStart(2, '0')}`, type: 'water', label: `w${i}`, ops: [water(`w${i}`, 250)] });
      if (i % 4 === 3) c.tick(1000); // several actions share each moment, and one moment straddles the cut-off
    }
    const e = await reopen();
    expect(e.actions().map((x) => x.id)).toEqual((await newest(e, 5)).map((x) => x.id));
    expect(e.actions()).toEqual(await newest(e, 5));
    expect(e.all('water')).toHaveLength(12);
  });

  it('a history shorter than the list reads it all', async () => {
    const { a, reopen } = await two(300);
    for (let i = 0; i < 3; i++) await a.commit({ type: 'water', label: `w${i}`, ops: [water(`w${i}`, 250)] });
    expect((await reopen()).actions()).toEqual(await newest(a, 300));
  });

  it('an Undo, and an Undo of that Undo, leave memory exactly as reading everything again would', async () => {
    const { a, c, reopen } = await two(4);
    const first = await a.commit({ type: 'water', label: 'w0', ops: [water('w0', 250)] });
    for (let i = 1; i < 6; i++) { c.tick(1000); await a.commit({ type: 'water', label: `w${i}`, ops: [water(`w${i}`, 250)] }); }
    c.tick(1000);
    // the undone action is older than the list in memory; the newest one is in it
    expect((await a.undo(first.action!.id)).status).toBe('saved');
    const newestId = a.actions().find((x) => x.label === 'w5')!.id;
    c.tick(1000);
    const u = await a.undo(newestId);
    c.tick(1000);
    expect((await a.undo(u.action!.id)).status).toBe('saved'); // redo
    const fresh = await reopen();
    expect(a.actions()).toEqual(fresh.actions());
    expect(a.allRecords().sort((x, y) => x.id.localeCompare(y.id))).toEqual(fresh.allRecords().sort((x, y) => x.id.localeCompare(y.id)));
    expect(a.actions().find((x) => x.id === newestId)!.undoneBy).toBeUndefined();
  });

  it('a clock set back: a change and an Undo take the same place in the list as reading everything gives', async () => {
    const { a, c, reopen } = await two(2);
    c.set(2000);
    await a.commit({ id: 'a', type: 'water', label: 'a', ops: [water('wa', 250)] });
    await a.commit({ id: 'b', type: 'water', label: 'b', ops: [water('wb', 250)] });
    c.set(1000);
    expect((await a.undo('b', { id: 'u' })).status).toBe('saved');
    expect(a.actions()).toEqual((await reopen()).actions());
    await a.commit({ id: 'c', type: 'water', label: 'c', ops: [water('wc', 250)] });
    expect(a.actions()).toEqual((await reopen()).actions());
  });
});

describe('two copies of the app on the same data', () => {
  it('a copy that saves after another one did catches up with it, without waiting for a message', async () => {
    const { a, b } = await two(300);
    await a.commit({ type: 'water', label: 'from a', ops: [water('wa', 250)] });
    await b.commit({ type: 'water', label: 'from b', ops: [water('wb', 300)] });
    expect(b.get('wa')).toMatchObject({ ml: 250 });
    expect(b.actions().map((x) => x.label)).toEqual(['from b', 'from a']);
  });

  it('refresh: catches up when the other copy saved, and stays as it is when nothing was saved', async () => {
    const { a, b } = await two(300);
    await a.commit({ type: 'water', label: 'from a', ops: [water('wa', 250)] });
    await b.refresh();
    expect(b.get('wa')).toMatchObject({ ml: 250 });
    const before = b.allRecords();
    await b.refresh();
    expect(b.allRecords()).toEqual(before);
    await a.undo(a.actions()[0].id);
    await b.refresh();
    expect(b.get('wa')?.deleted).toBeTruthy();
  });

  it('a change still being saved stays on screen through a refresh', async () => {
    const { a, b } = await two(300);
    await a.commit({ type: 'water', label: 'from a', ops: [water('wa', 250)] });
    const { result } = b.run({ type: 'water', label: 'tap', ops: [water('wb', 300)] });
    await b.refresh();
    expect(b.get('wb')).toMatchObject({ ml: 300 });
    expect((await result).status).toBe('saved');
    expect(b.get('wa')).toBeTruthy();
  });
});
