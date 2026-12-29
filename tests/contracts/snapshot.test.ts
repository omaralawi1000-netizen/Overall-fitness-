import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { Engine } from '../../src/engine/engine';
import type { NewRecord } from '../../src/engine/plan';
import { BRIEF_MAX, buildSnapshot, fitBrief, readSnapshot, writeSnapshot, type DaySnapshot, type Files } from '../../src/contracts/snapshot';
import { clock, fresh, TZ } from '../engine/helpers';

const example = readFileSync('src/contracts/examples/day-snapshot.json', 'utf8');
const at = Date.parse('2026-12-07T18:00:00+01:00');
const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng() { const f = await fresh({ c: clock(at) }); open.push(f.e); return f.e; }

/** Files in memory, counting how many times a half-written file could have been seen (never). */
function memFiles(): Files & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    read: async (p) => map.get(p) ?? null,
    write: async (p, t) => { map.set(p, t); },
    move: async (from, to) => { map.set(to, map.get(from)!); map.delete(from); },
  };
}

describe('building the day snapshot', () => {
  it('with no data yet: example numbers, said so, and no number claimed', async () => {
    const s = await buildSnapshot(await eng(), at, TZ);
    expect(s).toMatchObject({ kind: 'aven.day', format: 1, real: false, number: null, day: '2026-12-07', builtAt: at, seq: 0 });
    expect(s.brief.title.length).toBeLessThanOrEqual(BRIEF_MAX);
  });

  it('from his data: today\'s number, food, water, and a running number that follows the engine', async () => {
    const e = await eng();
    await e.commit({ id: 'set', type: 't', label: 't', ops: [{ op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1,
      units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { kcal: 2800, protein: 180, waterMl: 3000 } } as NewRecord }] });
    const first = await buildSnapshot(e, at, TZ);
    await e.commit({ id: 'f1', type: 'food.log', label: 'f', ops: [{ op: 'create', record: { id: 'f1', kind: 'food', day: '2026-12-07', name: 'Skyr', meal: 'breakfast',
      dataSource: 'reference', portion: { amount: 200, unit: 'g' }, grams: 200, estimated: false, nutrients: { kcal: 130, protein: 22 } } as NewRecord }] });
    await e.commit({ id: 'w1', type: 'water.log', label: 'w', ops: [{ op: 'create', record: { id: 'w1', kind: 'water', ml: 500, day: '2026-12-07' } as NewRecord }] });
    const s = await buildSnapshot(e, at, TZ);
    expect(s).toMatchObject({ real: true, number: { what: 'kcalLeft', value: 2670, unit: 'kcal' }, food: { kcal: 130, protein: 22, kcalGoal: 2800, entries: 1 }, water: { ml: 500, goalMl: 3000 } });
    expect(s.seq).toBeGreaterThan(first.seq);
    expect(readSnapshot(JSON.stringify(s))).toEqual({ ok: true, value: s });
  });

  it('the running number is the saved counter, even after the clock was set back and the recent-history list is short', async () => {
    const c = clock(at);
    const { e, idb, name } = await fresh({ c });
    open.push(e);
    const w = (id: string) => ({ op: 'create' as const, record: { id, kind: 'water', ml: 250, day: '2026-12-07' } as NewRecord });
    await e.commit({ id: 'a', type: 'water.log', label: 'w', ops: [w('w1')] });
    c.set(at - 3_600_000); // the phone's clock goes back an hour
    await e.commit({ id: 'b', type: 'water.log', label: 'w', ops: [w('w2')] });
    const later = await Engine.open({ idb, name, now: c.now, tz: () => TZ, historySize: 1 });
    open.push(later);
    expect((await buildSnapshot(later, at, TZ)).seq).toBe(2);
  });

  it('a change still being saved is never in a snapshot', async () => {
    const e = await eng();
    e.run({ id: 'pending', type: 'water.log', label: 'w', ops: [{ op: 'create', record: { id: 'wp', kind: 'water', ml: 500, day: '2026-12-07' } as NewRecord }] });
    expect(e.all('water')).toHaveLength(1); // shown at once, not saved yet
    const s = await buildSnapshot(e, at, TZ);
    expect(s).toMatchObject({ seq: 0, real: false });
    await e.settle();
    expect(await buildSnapshot(e, at, TZ)).toMatchObject({ seq: 1, water: { ml: 500 } });
  });

  it('a long headline is cut at a word, never mid-word, and never over the limit', () => {
    const long = 'Protein is well behind today and the heavy leg session is tomorrow morning early';
    const cut = fitBrief(long);
    expect(cut.length).toBeLessThanOrEqual(BRIEF_MAX);
    expect(cut.endsWith('…')).toBe(true);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
    expect(long[cut.length - 1]).toBe(' ');
    expect(fitBrief('Short.')).toBe('Short.');
  });
});

describe('writing and reading it', () => {
  const snap = (seq: number, builtAt: number): DaySnapshot => ({ ...(JSON.parse(example) as DaySnapshot), seq, builtAt });

  it('the example file reads as a snapshot', () => {
    expect(readSnapshot(example)).toMatchObject({ ok: true, value: { day: '2026-12-07', number: { value: 1240 } } });
  });

  it('is written to a spare file and swapped in whole', async () => {
    const f = memFiles();
    expect(await writeSnapshot(f, snap(5, 1000), 'day.json')).toBe('written');
    expect([...f.map.keys()]).toEqual(['day.json']);
    expect(readSnapshot(f.map.get('day.json')!)).toMatchObject({ ok: true, value: { seq: 5 } });
  });

  it('an app-open during a background save: the slower, older write never replaces the newer one', async () => {
    const f = memFiles();
    const background = snap(7, 1000); // built first, from the data as it was
    const appOpen = snap(8, 2000); // a change was saved, then the app opened and wrote at once
    expect(await writeSnapshot(f, appOpen, 'day.json')).toBe('written');
    expect(await writeSnapshot(f, background, 'day.json')).toBe('older');
    expect(readSnapshot(f.map.get('day.json')!)).toMatchObject({ ok: true, value: { seq: 8 } });
  });

  it('with the same data, the later build wins (the brief follows the time of day)', async () => {
    const f = memFiles();
    await writeSnapshot(f, snap(8, 2000), 'day.json');
    expect(await writeSnapshot(f, snap(8, 1500), 'day.json')).toBe('older');
    expect(await writeSnapshot(f, snap(8, 2000), 'day.json')).toBe('older');
    expect(await writeSnapshot(f, snap(8, 2500), 'day.json')).toBe('written');
  });

  it('a surface ignores a snapshot older than what it shows', () => {
    const text = JSON.stringify(snap(7, 1000));
    expect(readSnapshot(text, { seq: 8, builtAt: 0 })).toEqual({ ok: false, why: 'older' });
    expect(readSnapshot(text, { seq: 6, builtAt: 9999 })).toMatchObject({ ok: true });
  });

  it('a file from a newer Aven is left untouched and read as "update Aven"; a broken one is invalid', async () => {
    const f = memFiles();
    const newer = JSON.stringify({ ...snap(1, 1), format: 2 });
    f.map.set('day.json', newer);
    expect(readSnapshot(newer)).toEqual({ ok: false, why: 'tooNew', format: 2 });
    expect(await writeSnapshot(f, snap(99, 99), 'day.json')).toBe('tooNew');
    expect(f.map.get('day.json')).toBe(newer);
    expect(readSnapshot('{"kind":"aven.day"')).toMatchObject({ ok: false, why: 'invalid' });
    expect(readSnapshot(JSON.stringify({ ...snap(1, 1), brief: { title: 'x'.repeat(61), body: '', by: 'rules' } }))).toMatchObject({ ok: false, why: 'invalid' });
  });
});
