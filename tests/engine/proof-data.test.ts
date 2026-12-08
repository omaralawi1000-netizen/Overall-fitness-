/**
 * Realistic made-up data for the phone rehearsals (Stage 0 checkpoint 2: E8a, E9a, E9c on an emulator). An invented
 * lifter's ten weeks in old Aven's backup format, brought into Aven 2 the way Omar's own data came in (readBackupFile,
 * bringIn), then saved out as an Aven 2 backup. The test checks the file comes back whole; with AVEN_WRITE_PROOF_DATA=1
 * it also writes both files to D:\aven2-build\proofs\data\ (never into git: proof inputs, not fixtures).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { countKinds, exportBackup, parseBackup, restore } from '../../src/engine/backup';
import { bringIn, readBackupFile } from '../../src/engine/backupFile';
import type { Engine } from '../../src/engine/engine';
import { KINDS } from '../../src/engine/model';
import type { NewRecord, Op } from '../../src/engine/plan';
import { fresh, TZ } from './helpers';
import { oldData } from './fixtures/oldBackup';

const DAY = 86_400_000;
const START = Date.parse('2026-09-21T00:00:00+02:00'); // a Monday
const WEEKS = 10;
/** A fixed sequence, so the made-up data is the same every run. */
function rng(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const dayKey = (ms: number) => new Date(ms + 2 * 3600_000).toISOString().slice(0, 10);

/** Ten weeks: three workouts a week with progression, three or four meals a day, water, weigh-ins, sleep, wrestling, notes to the Coach. */
export function madeUpOldAven() {
  const r = rng(7);
  const d = oldData() as Record<string, unknown> & { [k: string]: unknown[] | unknown };
  const routines = [
    { id: 'r-push', name: 'Push', items: [['bench-press', 3, 6, 8, 150], ['overhead-press', 3, 8, 10, 120], ['custom-1', 2, 10, 15, 60]] },
    { id: 'r-pull', name: 'Pull', items: [['deadlift', 3, 4, 6, 180], ['cable-row', 3, 10, 12, 90], ['pull-up', 3, 6, 10, 120]] },
    { id: 'r-legs', name: 'Legs', items: [['back-squat', 4, 5, 8, 180], ['romanian-deadlift', 3, 8, 10, 120], ['leg-press', 3, 10, 12, 90]] },
  ] as const;
  const start: Record<string, number> = { 'bench-press': 70, 'overhead-press': 42.5, deadlift: 120, 'cable-row': 60, 'pull-up': 0, 'back-squat': 95, 'romanian-deadlift': 80, 'leg-press': 160, 'custom-1': 0 };
  d.routines = routines.map((x) => ({ id: x.id, name: x.name, createdAt: START - 20 * DAY, updatedAt: START - 10 * DAY,
    items: x.items.map(([exerciseId, workingSets, repMin, repMax, restSec], i) => ({ id: `${x.id}-i${i}`, exerciseId, warmupSets: i === 0 ? 1 : 0, workingSets, repMin, repMax, restSec })) }));
  d.schedule = { mode: 'weekly', weekly: { 0: null, 1: 'r-push', 2: null, 3: 'r-pull', 4: null, 5: 'r-legs', 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 2: ['wrestling'] } };
  const sessions: unknown[] = [];
  const entries: unknown[] = [];
  const water: unknown[] = [];
  const weights: unknown[] = [];
  const health: unknown[] = [];
  const steps: unknown[] = [];
  const activities: unknown[] = [];
  const foods = [
    ['Oats', 'reference', 389, 16.9, 66, 6.9, 80], ['Skyr natural', 'reference', 63, 11, 4, 0.2, 250], ['Chicken breast', 'reference', 165, 31, 0, 3.6, 200],
    ['Rice, cooked', 'reference', 130, 2.7, 28, 0.3, 250], ['Rye bread', 'reference', 210, 6, 38, 2.5, 90], ['Banana', 'reference', 89, 1.1, 23, 0.3, 120],
    ['Salmon', 'reference', 208, 20, 0, 13, 180], ['Potatoes, boiled', 'reference', 87, 1.9, 20, 0.1, 300], ['Whey shake', 'off', 380, 78, 6, 5, 30],
  ] as const;
  const meals = ['breakfast', 'lunch', 'dinner', 'snacks'];
  let n = 0;
  for (let day = 0; day < WEEKS * 7; day++) {
    const ms = START + day * DAY;
    const date = dayKey(ms);
    const dow = (day % 7) + 1; // 1 = Monday
    for (const meal of meals) {
      if (meal === 'snacks' && r() < 0.4) continue;
      const f = foods[Math.floor(r() * foods.length)];
      const g = Math.round(f[6] * (0.8 + r() * 0.5));
      const at = ms + ({ breakfast: 7.5, lunch: 12.5, dinner: 18.5, snacks: 15.5 } as Record<string, number>)[meal] * 3600_000;
      entries.push({ id: `e${n++}`, date, mealId: meal, at, snap: { name: f[0], source: f[1], basis: 'g', per100: { kcal: f[2], protein: f[3], carbs: f[4], fat: f[5] }, portions: [] },
        qty: { amount: g, unit: 'g' }, base: g, nutrients: { kcal: Math.round((f[2] * g) / 100), protein: Math.round((f[3] * g) / 10) / 10 } });
    }
    for (let w = 0; w < 3 + Math.floor(r() * 3); w++) water.push({ id: `w${n++}`, date, ml: 500, at: ms + (9 + w * 3) * 3600_000 });
    if (r() < 0.8) weights.push({ id: `bw${n++}`, date, kg: Math.round((84 - day * 0.04 + (r() - 0.5)) * 10) / 10, at: ms + 7 * 3600_000 });
    health.push({ date, restHr: 50 + Math.floor(r() * 6), sleepMin: 380 + Math.floor(r() * 90), hrv: 55 + Math.floor(r() * 15) });
    steps.push({ date, count: 6000 + Math.floor(r() * 7000) });
    if (dow === 2) activities.push({ id: `a${n++}`, date, kind: 'wrestling', durationSec: 5400, rounds: 6, intensity: 3, at: ms + 19.5 * 3600_000 });
    const routine = { 1: routines[0], 3: routines[1], 5: routines[2] }[dow];
    if (!routine || r() < 0.08) continue; // a missed workout now and then
    const week = Math.floor(day / 7);
    const t0 = ms + 16 * 3600_000;
    let t = t0;
    const exercises = routine.items.map(([exerciseId, workingSets, repMin, repMax], i) => {
      const kg = start[exerciseId] ? start[exerciseId] + 2.5 * Math.floor(week / 2) : undefined;
      const sets = [];
      if (i === 0) sets.push({ id: `s${n++}`, type: 'warmup', ...(kg ? { weightKg: Math.round(kg * 0.5) } : {}), reps: 10, done: true, completedAt: (t += 4 * 60_000) });
      for (let s = 0; s < workingSets; s++) {
        const reps = repMin + Math.floor(r() * (repMax - repMin + 1));
        sets.push({ id: `s${n++}`, type: 'working', ...(kg ? { weightKg: kg } : {}), reps, done: true, completedAt: (t += 3 * 60_000), target: { repMin, repMax, ...(kg ? { weightKg: kg } : {}) } });
      }
      return { id: `x${n++}`, exerciseId, sets };
    });
    sessions.push({ id: `ses${n++}`, name: routine.name, routineId: routine.id, date, startedAt: t0, endedAt: t + 5 * 60_000, pausedMs: 0, status: 'done', exercises });
  }
  Object.assign(d, { sessions, entries: [...(d.entries as unknown[]), ...entries], water, weights, health, steps, activities: [...(d.activities as unknown[]), ...activities], active: null });
  const chat = Array.from({ length: 24 }, (_, i) => ({ id: `c${i}`, at: START + i * 3 * DAY, role: i % 2 ? 'assistant' : 'user', text: i % 2 ? `Noted. Week ${i >> 1} looks steady.` : `How did my training go this week? (${i >> 1})` }));
  return JSON.stringify({ app: 'aven', v: 1, exportedAt: new Date(START + WEEKS * 7 * DAY).toISOString(), data: d, chat });
}

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
async function eng() { const f = await fresh(); open.push(f.e); return f.e; }

describe('made-up data for the phone rehearsals', () => {
  it('comes in through the real import, goes out as an Aven 2 backup and comes back whole', async () => {
    const text = madeUpOldAven();
    const e = await eng();
    const plan = await readBackupFile(e, text, { now: START + WEEKS * 7 * DAY, tz: TZ });
    if (!plan.ok) throw new Error(plan.lines.join(' '));
    expect((await bringIn(e, plan)).status).toBe('saved');
    // the kinds old Aven never had: a day note, a night's sleep, the Coach's ping history
    const at = START + 60 * DAY;
    const ops: Op[] = [
      { op: 'create', record: { id: 'dn1', kind: 'dayNote', day: dayKey(at), note: 'Slept badly, kept it light.', foodComplete: true } as NewRecord },
      { op: 'create', record: { id: 'sl1', kind: 'sleep', day: dayKey(at), start: at - 8 * 3600_000, end: at - 30 * 60_000, minutes: 450, deepMin: 80, remMin: 95 } as NewRecord },
      { op: 'create', record: { id: 'ci1', kind: 'coachItem', stage: 'observation', text: 'Bench has gone up 10 kg in ten weeks.' } as NewRecord },
      { op: 'create', record: { id: 'ci2', kind: 'coachItem', stage: 'accepted', text: 'Add a fourth set of rows on Pull day.' } as NewRecord },
    ];
    expect((await e.commit({ type: 'proof', label: 'Made-up extras', ops })).status).toBe('saved');
    const out = await exportBackup(e, new Date(START + WEEKS * 7 * DAY));
    const counts = countKinds(out.records);
    expect(Object.keys(counts).sort()).toEqual([...KINDS].sort());
    expect(counts.session).toBeGreaterThan(20);
    expect(counts.set).toBeGreaterThan(250);
    expect(counts.food).toBeGreaterThan(200);
    // the file comes back into a clean install the same, record for record
    const parsed = await parseBackup(JSON.stringify(out));
    if (!parsed.ok) throw new Error(parsed.detail);
    const back = await eng();
    expect((await restore(back, parsed.backup, 'merge')).status).toBe('saved');
    const again = await exportBackup(back, new Date(START + WEEKS * 7 * DAY));
    const strip = (x: Record<string, unknown>) => { const { updatedAt: _u, ...rest } = x; return rest; };
    expect(again.records.map((x) => strip(x as unknown as Record<string, unknown>))).toEqual(out.records.map((x) => strip(x as unknown as Record<string, unknown>)));
    if (process.env.AVEN_WRITE_PROOF_DATA) {
      const dir = join('D:', 'aven2-build', 'proofs', 'data');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'made-up-old-aven.json'), text);
      writeFileSync(join(dir, 'made-up-aven2.json'), JSON.stringify(out));
      console.log(`proof data: ${JSON.stringify(counts)}`);
    }
  });
});
