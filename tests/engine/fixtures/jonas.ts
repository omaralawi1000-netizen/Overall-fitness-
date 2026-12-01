/**
 * Made-up old Aven data for the app's checks (tests/app/day.test.ts, tests/e2e/app.mjs) (persona Jonas, invented; the repo is public), in old Aven's format
 * (tests/engine/fixtures/oldBackup.ts has the shape). Built around the real clock, so "today" always has something to show:
 * six weeks of Push / Pull / Legs with real set times, weigh-ins, sleep and today's breakfast.
 *   today: 'push'  Push is planned today (its bench press reached the top of the range last time, so it goes up 2.5 kg)
 *          'rest'  nothing today, Push tomorrow
 */
const TZ = 'Europe/Copenhagen';
const parts = (t: number): Record<string, number> => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  .formatToParts(t).filter((p) => p.type !== 'literal').map((p) => [p.type, +p.value]));
const keyOf = (t: number) => { const p = parts(t); return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`; };
/** a local Copenhagen time on a day */
const at = (day: string, h: number, m = 0) => { const [y, mo, d] = day.split('-').map(Number), guess = Date.UTC(y, mo - 1, d, h, m), p = parts(guess);
  return guess - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - guess); };
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const dow = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

type Item = [exerciseId: string, sets: number, repMin: number, repMax: number, restSec: number, top: number, step: number];
const ROUTINES: Record<string, [string, Item[]]> = {
  push: ['Push', [['bench-press', 3, 6, 8, 150, 80, 2.5], ['overhead-press', 3, 6, 8, 120, 47.5, 2.5], ['incline-db-press', 3, 8, 12, 90, 26, 2], ['lateral-raise', 3, 12, 15, 60, 10, 1], ['tricep-pushdown', 3, 10, 12, 60, 27.5, 2.5]]],
  pull: ['Pull', [['barbell-row', 3, 6, 8, 120, 70, 2.5], ['lat-pulldown', 3, 8, 12, 90, 62.5, 2.5], ['face-pull', 3, 12, 15, 60, 20, 2.5], ['db-curl', 3, 10, 12, 60, 14, 2]]],
  legs: ['Legs', [['back-squat', 3, 5, 8, 180, 100, 2.5], ['romanian-deadlift', 3, 8, 10, 120, 90, 2.5], ['leg-press', 3, 10, 12, 90, 160, 5], ['standing-calf-raise', 3, 12, 15, 60, 60, 5]]],
};

export function jonas({ now = Date.now(), today: mode = 'push' }: { now?: number; today?: 'push' | 'rest' } = {}) {
  const today = keyOf(now - 4 * 3600e3); // the day starts at 04:00
  const first = mode === 'push' ? 0 : 1;
  const weekly: Record<number, string | null> = { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null };
  weekly[dow(addDays(today, first))] = 'push'; weekly[dow(addDays(today, first + 2))] = 'pull'; weekly[dow(addDays(today, first + 4))] = 'legs';
  const routines = Object.entries(ROUTINES).map(([id, [name, items]]) => ({ id, name, createdAt: at(addDays(today, -60), 10), updatedAt: at(addDays(today, -60), 10),
    items: items.map(([exerciseId, workingSets, repMin, repMax, restSec], i) => ({ id: `${id}-${i}`, exerciseId, warmupSets: i ? 0 : 1, workingSets, repMin, repMax, restSec })) }));

  // six weeks back: every planned day was trained. j counts sessions of the routine from the newest (0) back
  const days: string[] = []; for (let i = 42; i >= 1; i--) { const d = addDays(today, -i); if (weekly[dow(d)]) days.push(d); }
  const count: Record<string, number> = {}; for (const d of days) count[weekly[dow(d)]!] = (count[weekly[dow(d)]!] ?? 0) + 1;
  const seen: Record<string, number> = {}, sessions: unknown[] = [];
  for (const d of days) {
    const rid = weekly[dow(d)]!, [name, items] = ROUTINES[rid], j = count[rid] - 1 - (seen[rid] = (seen[rid] ?? -1) + 1);
    const start = at(d, 17, 5 + (j % 3) * 7); let t = start + 4 * 60e3; let sid = 0;
    const exercises = items.map(([exerciseId, n, repMin, repMax, restSec, top, step], k) => {
      const kg = Math.round((top - step * Math.ceil(j / 2)) * 100) / 100;
      // the second session at a weight reaches the top of the range; the first one at it starts at the bottom
      const reps = j === 0 && k === 0 ? [repMax, repMax, repMax] : j % 2 === 0 ? [repMax, repMax - 1, repMax - 1] : [repMin + 1, repMin, repMin];
      const sets: unknown[] = [];
      if (k === 0) { t += 150e3; sets.push({ id: `${d}-${sid++}`, type: 'warmup', weightKg: Math.round(kg * 0.5 / 2.5) * 2.5, reps: 8, done: true, completedAt: t }); t += 90e3; }
      for (let s = 0; s < n; s++) { t += 40e3 + reps[s] * 3e3; sets.push({ id: `${d}-${sid++}`, type: 'working', weightKg: kg, reps: reps[s], done: true, completedAt: t, target: { repMin, repMax, weightKg: kg } }); t += restSec * 1e3 + ((j + s) % 3) * 15e3; }
      t += 60e3; return { id: `${d}-x${k}`, exerciseId, sets };
    });
    sessions.push({ id: `ses-${d}`, name, routineId: rid, date: d, startedAt: start, endedAt: t, pausedMs: 0, status: 'done', exercises });
  }

  const weights: unknown[] = []; for (let i = 27; i >= 1; i -= 2) { const d = addDays(today, -i); weights.push({ id: `bw-${d}`, date: d, kg: Math.round((82.3 + i * 0.045 + ((i * 7) % 5 - 2) * 0.08) * 10) / 10, at: at(d, 7, 10) }); }
  const sleep = [412, 455, 390, 470, 441, 398, 452];
  const health = sleep.map((m, i) => ({ date: addDays(today, i - 6), sleepMin: m, restHr: 52 + (i % 3) }));
  const food = (id: string, day: string, h: number, name: string, kcal: number, protein: number, grams: number) => ({ id, date: day, mealId: 'breakfast', at: at(day, h), qty: { amount: grams, unit: 'g' }, base: grams, nutrients: { kcal, protein },
    snap: { name, source: 'reference', basis: 'g', per100: { kcal: kcal / grams * 100, protein: protein / grams * 100 }, portions: [] } });
  const entries = [food('f1', today, 7, 'Skyr', 126, 22, 200), food('f2', today, 7, 'Oats', 152, 5.3, 40)];
  for (let i = 1; i <= 6; i++) { const d = addDays(today, -i); entries.push(food(`f${i}a`, d, 8, 'Skyr', 126, 22, 200), food(`f${i}b`, d, 13, 'Chicken', 330, 62, 200), food(`f${i}c`, d, 19, 'Salmon', 410, 40 + i * 4, 200)); }

  return {
    v: 1,
    settings: { name: 'Jonas', language: 'en', dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120,
      goals: { kcal: 2600, protein: 170, waterMl: 2500 }, meals: [{ id: 'breakfast', name: '' }], theme: 'dark', palette: 'ember' },
    foods: [], favourites: [], savedMeals: [], recipes: [], choices: {}, increments: {},
    entries, water: [], exercises: [], routines,
    schedule: { mode: 'weekly', weekly, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: {} },
    sessions, active: null, weights, measurements: [], photos: [], activities: [], notes: [], steps: [], health,
    catchUps: [], targets: [], marks: {}, hcGone: [], memory: [], reviews: [], demo: false,
  };
}
