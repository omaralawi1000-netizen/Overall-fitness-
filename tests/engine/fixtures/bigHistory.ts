/**
 * A long made-up history for the speed checks (tests/engine/scale.test.ts): one week of ordinary use written through the
 * real engine (three workouts of 5 exercises × 4 sets, each set ticked on its own; food, water, sleep, steps, weigh-ins),
 * then copied week after week straight into SQLite with fresh ids, so a history of years is made in seconds and every
 * row has the shape the app really saves. About 230 records and 220 actions a week (Omar: 2,126 records after about
 * nine weeks, 14 Dec 2026).
 */
import type { DatabaseSync } from 'node:sqlite';
import { Engine } from '../../../src/engine/engine';
import { sqliteStore } from '../../../src/engine/sqlite';
import type { NewRecord, Op } from '../../../src/engine/plan';
import type { Session, WorkSet } from '../../../src/engine/model';
import { finishSession, startSession, tickSet } from '../../../src/engine/workout';
import { newId } from '../../../src/engine/util';
import { nodeSql } from '../node-sql';

const DAY = 86_400_000;
export const BIG_START = Date.parse('2024-01-01T08:00:00+01:00'); // a Monday
const TZ = 'Europe/Copenhagen';
const dayKey = (ms: number) => new Date(ms + 3600_000).toISOString().slice(0, 10);

/** One week written through the engine. Returns nothing: the rows are in `db`. */
async function oneWeek(db: DatabaseSync) {
  let t = BIG_START;
  const e = await Engine.open({ name: 'a2.week', store: await sqliteStore(nodeSql(db), 'a2.week'), now: () => t, tz: () => TZ });
  const go = async (type: string, ops: Op[]) => { t += 60_000; const r = await e.commit({ type, label: type, ops }); if (r.status !== "saved") throw new Error(`${type}: ${r.status} ${r.error?.message ?? ""}`); };
  const exercises = ['bench-press', 'overhead-press', 'cable-row', 'back-squat', 'romanian-deadlift'];
  for (let d = 0; d < 7; d++) {
    t = BIG_START + d * DAY;
    const day = dayKey(t);
    for (const [i, meal] of ['breakfast', 'lunch', 'dinner', 'snacks', 'snacks'].entries()) {
      await go('food.log', [{ op: 'create', record: { id: newId('r'), kind: 'food', day, name: `Food ${i}`, meal, foodRef: `dtu:${1000 + i}`, dataSource: 'reference',
        portion: { amount: 150, unit: 'g' }, grams: 150, estimated: false, nutrients: { kcal: 310.5, protein: 24.2, carbs: 30.1, fat: 9.8, fibre: 3.2, sugar: 4.1, satFat: 2.2, sodium: 0.4 } } as NewRecord }]);
    }
    for (let w = 0; w < 4; w++) await go('water', [{ op: 'create', record: { id: newId('r'), kind: 'water', day, ml: 250 } as NewRecord }]);
    await go('sleep', [{ op: 'create', record: { id: newId('r'), kind: 'sleep', day, start: t - 9 * 3600_000, end: t - 1 * 3600_000, minutes: 450, deepMin: 80, remMin: 100, lightMin: 250, awakeMin: 20 } as NewRecord }]);
    await go('health', [{ op: 'create', record: { id: newId('r'), kind: 'healthDay', day, steps: 8400, activeKcal: 520, totalKcal: 2700, restHr: 54, hrv: 61, sleepMin: 450 } as NewRecord }]);
    if (d % 2 === 0) await go('weight', [{ op: 'create', record: { id: newId('r'), kind: 'bodyweight', day, kg: 82.4 } as NewRecord }]);
    if (d === 0 || d === 2 || d === 4) {
      const s = startSession({ now: t, day, name: 'Push', routineId: 'r-push',
        slots: exercises.map((exerciseId) => ({ exerciseId, restSec: 120, sets: [0, 1, 2, 3].map(() => ({ type: 'working' as const, planned: { kg: 80, reps: 8 } })) })) });
      await go('session.start', s.ops);
      for (const set of e.all('set').filter((x) => x.sessionId === s.id).sort((a, b) => a.slotId.localeCompare(b.slotId) || a.order - b.order)) {
        await go('set.tick', tickSet({ session: e.get<'session'>(s.id) as Session, set: e.get<'set'>(set.id) as WorkSet, done: { kg: 80, reps: 8, rpe: 8 }, now: t, restSec: 120 }));
      }
      await go('session.finish', finishSession(e.get<'session'>(s.id) as Session, t));
    }
  }
  e.close();
}

/**
 * Fill `db` (an empty engine database) with `weeks` weeks of history. Each week is the template with every id given a
 * week suffix and every time moved on by the week.
 */
export async function bigHistory(db: DatabaseSync, weeks: number): Promise<{ records: number; actions: number }> {
  const tmpl = new (db.constructor as typeof DatabaseSync)(':memory:');
  await oneWeek(tmpl);
  const recs = tmpl.prepare('SELECT id, v FROM records').all() as { id: string; v: string }[];
  const acts = tmpl.prepare('SELECT id, at, v FROM actions').all() as { id: string; at: number; v: string }[];
  const seq0 = Number(JSON.parse((tmpl.prepare("SELECT v FROM meta WHERE key = 'actionSeq'").get() as { v: string }).v));
  tmpl.close();
  // every id in the template (records and actions), longest first so no id is cut inside a longer one
  const ids = [...recs.map((r) => r.id), ...acts.map((a) => a.id)].sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`"(${ids.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})"`, 'g');
  await sqliteStore(nodeSql(db), 'a2.big'); // the tables
  const putR = db.prepare('INSERT INTO records (id, v) VALUES (?, ?)');
  const putA = db.prepare('INSERT INTO actions (id, at, v) VALUES (?, ?, ?)');
  db.exec('BEGIN');
  for (let w = 0; w < weeks; w++) {
    const shift = w * 7 * DAY;
    const rename = (text: string) => text.replace(pattern, (_m, id: string) => `"${id}~${w}"`);
    for (const r of recs) putR.run(`${r.id}~${w}`, rename(r.v));
    for (const a of acts) {
      const v = JSON.parse(rename(a.v));
      v.at += shift;
      v.seq += w * seq0;
      putA.run(`${a.id}~${w}`, v.at, JSON.stringify(v));
    }
  }
  db.prepare("INSERT OR REPLACE INTO meta (key, v) VALUES ('actionSeq', ?)").run(String(weeks * seq0));
  db.prepare("INSERT OR REPLACE INTO meta (key, v) VALUES ('schema', ?)").run(String((await import('../../../src/engine/model')).SCHEMA));
  db.exec('COMMIT');
  return { records: weeks * recs.length, actions: weeks * acts.length };
}
