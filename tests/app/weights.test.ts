import { describe, expect, it, vi } from 'vitest';
import { fresh, TZ } from '../engine/helpers';
import { buildFacts } from '../../src/coach/facts';
import { manualWeight, migrateWindowWeights, parseWeights, putWeight, recent, saveManualWeight, weekChange, weightHistory } from '../../src/app/weights';

describe('the weight log', () => {
  it('reads what is stored and drops anything that is not a real weigh-in', () => {
    const raw = JSON.stringify([{ d: '2026-11-02', kg: 80.04 }, { d: 'x', kg: 80 }, { d: '2026-11-03', kg: 5 }, { d: '2026-11-01', kg: 81 }, { d: '2026-11-02', kg: 79.9 }, null]);
    expect(parseWeights(raw)).toEqual([{ d: '2026-11-01', kg: 81 }, { d: '2026-11-02', kg: 79.9 }]);
    expect(parseWeights('{bad')).toEqual([]);
    expect(parseWeights(null)).toEqual([]);
    expect(parseWeights('{"a":1}')).toEqual([]);
  });
  it('today replaces today, and a number that is not a weight is refused', () => {
    const a = putWeight([], '2026-11-03', 80)!;
    const b = putWeight(a, '2026-11-03', 79.46)!;
    expect(b).toEqual([{ d: '2026-11-03', kg: 79.5 }]);
    expect(putWeight(b, '2026-11-04', NaN)).toBeNull();
    expect(putWeight(b, '2026-11-04', 3)).toBeNull();
    expect(putWeight(b, '2026-11-04', 900)).toBeNull();
  });
  it('the week change needs two weigh-ins inside the week', () => {
    expect(weekChange([])).toBeNull();
    expect(weekChange([{ d: '2026-11-02', kg: 80.6 }, { d: '2026-11-03', kg: 80.4 }], '2026-11-02')).toBeNull();
    expect(weekChange([{ d: '2026-11-09', kg: 80 }])).toBeNull();
    expect(weekChange([{ d: '2026-10-20', kg: 82 }, { d: '2026-11-09', kg: 80 }])).toBeNull();
    expect(weekChange([{ d: '2026-11-02', kg: 80.6 }, { d: '2026-11-05', kg: 80.2 }, { d: '2026-11-09', kg: 80.2 }])).toBe(-0.4);
  });
  it('the chart takes the newest fourteen', () => {
    const l = Array.from({ length: 20 }, (_, i) => ({ d: `2026-10-${String(i + 1).padStart(2, '0')}`, kg: 80 }));
    expect(recent(l)).toHaveLength(14);
    expect(recent(l)[0].d).toBe('2026-10-07');
  });
});

function oldLog(rows: unknown[]) {
  let raw: string | null = JSON.stringify(rows);
  return { getItem: () => raw, removeItem: () => { raw = null; } };
}

describe('Window and Coach share durable weight history', () => {
  const day = '2026-11-02';
  it('opening two tabs imports all valid original values once and respects Undo on a retry', async () => {
    const first = await fresh(), second = await fresh(first);
    const rows = [{ d: day, kg: 80.4 }, { d: day, kg: 80.3 }, { d: day, kg: 80.3 }, { d: '2026-11-01', kg: 80.04 }];
    const storage = oldLog(rows);
    await Promise.all([migrateWindowWeights(first.e, storage), migrateWindowWeights(second.e, storage)]);
    expect(storage.getItem()).toBeNull();
    await first.e.reload();
    expect(first.e.all('bodyweight').map(w => w.kg).sort()).toEqual([80.04, 80.3, 80.4]);
    expect(weightHistory(first.e, first.c.now(), TZ).latest?.kg).toBe(80.3);
    const actions = (await first.e.allActions()).filter(a => a.type === 'weight.importWindow');
    expect(actions).toHaveLength(1);
    expect((await first.e.undo(actions[0].id)).status).toBe('saved');
    await migrateWindowWeights(second.e, oldLog(rows));
    expect(second.e.all('bodyweight')).toHaveLength(0);
    first.e.close(); second.e.close();
  });
  it('preserves the source after a failed migration, imports valid rows in a damaged list, and keeps independent observations', async () => {
    const { e, c } = await fresh();
    const storage = oldLog([{ d: day, kg: 80.4 }, { d: '2026-11-31', kg: 88 }]);
    vi.spyOn(e, 'commit').mockResolvedValueOnce({ status: 'failed' });
    await expect(migrateWindowWeights(e, storage)).rejects.toThrow();
    expect(e.all('bodyweight')).toEqual([]);
    await migrateWindowWeights(e, storage);
    expect(storage.getItem()).toContain('2026-11-31');
    await e.commit({ type: 'coach.log_weight', label: 'Logged from Coach', source: 'coach',
      ops: [{ op: 'create', record: { id: 'coach-reading', kind: 'bodyweight', kg: 80.6, day } }] });
    await migrateWindowWeights(e, storage);
    expect(e.all('bodyweight')).toHaveLength(2);
    expect(weightHistory(e, c.now(), TZ).days).toEqual([{ d: day, kg: 80.6 }]);
    expect(buildFacts(e.allRecords(), { now: c.now(), tz: TZ }).weight.latest?.value).toBe(80.6);
    c.tick(1000);
    const saved = await saveManualWeight(e, day, 80.8, manualWeight(e, day), c.now(), TZ);
    expect(weightHistory(e, c.now(), TZ).latest?.kg).toBe(80.8);
    await e.undo(saved.action!.id);
    expect(weightHistory(e, c.now(), TZ).latest?.kg).toBe(80.6);
    expect(e.all('bodyweight').map(w => w.kg).sort()).toEqual([80.4, 80.6]);
    e.close();
  });
  it('two editors cannot silently overwrite one another and Undo preserves a later change', async () => {
    const a = await fresh(), b = await fresh(a);
    const first = await saveManualWeight(a.e, day, 80, undefined, a.c.now(), TZ);
    await b.e.reload();
    expect((await saveManualWeight(a.e, day, 81, manualWeight(a.e, day), a.c.now(), TZ)).status).toBe('saved');
    const stale = await saveManualWeight(b.e, day, 82, manualWeight(b.e, day), b.c.now(), TZ);
    expect(stale.error?.code).toBe('stale');
    expect((await a.e.undo(first.action!.id)).status).toBe('conflict');
    await b.e.reload();
    expect(weightHistory(b.e, b.c.now(), TZ).days).toEqual([{ d: day, kg: 81 }]);
    a.e.close(); b.e.close();
  });
  it('keeps date-only observations visible across time zones and normalizes undated overnight measurements', async () => {
    const { e, c } = await fresh();
    c.set(Date.parse('2026-11-01T22:30:00Z'));
    const options = { now: c.now(), tz: 'Pacific/Kiritimati' }; // Nov 2 at 12:30, before midnight UTC
    await migrateWindowWeights(e, oldLog([{ d: day, kg: 75.5 }]));
    expect(weightHistory(e, options.now, options.tz).days).toEqual([{ d: day, kg: 75.5 }]);
    expect(buildFacts(e.allRecords(), options).today.weighIn?.value).toBe(75.5);
    c.set(Date.parse('2026-11-03T02:00:00+01:00'));
    await e.commit({ type: 'fixture', label: 'Night worker', ops: [
      { op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', units: { weight: 'kg', length: 'cm', distance: 'km' }, dayStartHour: 4, weekStart: 1, restDefaultSec: 90, targets: {} } },
      { op: 'create', record: { id: 'overnight', kind: 'bodyweight', kg: 75.7 } },
      { op: 'create', record: { id: 'future', kind: 'bodyweight', kg: 76, day, at: c.now() + 60_000 } },
    ] });
    expect(weightHistory(e, c.now(), TZ).days).toEqual([{ d: day, kg: 75.7 }]);
    expect(buildFacts(e.allRecords(), { now: c.now(), tz: TZ }).today.weighIn?.value).toBe(75.7);
    e.close();
  });
});
