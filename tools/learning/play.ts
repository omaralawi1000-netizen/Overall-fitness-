/**
 * Plays the rules in docs/learning.md on made-up people, free, with no AI. They eat and log for four months, and before every
 * meal each rule says what it thinks they will have. Nobody real is in here. The numbers are in docs/learning.md.
 *   npx rolldown tools/learning/play.ts -p node -o /tmp/play.mjs && node /tmp/play.mjs 100 && ONLY=job node /tmp/play.mjs 30
 * FROM=1000 takes other people than the ones the rules were tried on; ONLY plays the lives with that in their name.
 */
import type { FoodLog } from '../../src/engine/model';
import { addDays, weekdayOf } from '../../src/engine/time';
import { type Slot, usualMeals } from '../../src/home/usual';
import { rng } from '../../tests/parse/gen/grammar';

const TZ = 'Europe/Copenhagen', START = '2026-08-03', DAYS = 120, HOUR: Record<Slot, number> = { breakfast: 7.5, lunch: 12, snack: 15.5, dinner: 18.5 };
const SLOTS = Object.keys(HOUR) as Slot[];
const ms = (day: string, h: number) => Date.parse(`${day}T00:00:00+02:00`) + h * 3600_000;
const free = (day: string) => [0, 6].includes(weekdayOf(day));

// ── the people ──
/** A meal somebody had, whether they wrote it down, and whether they would take a guess that isn't quite it. */
interface Meal { slot: Slot; foods: string[]; logged: boolean; lazy: boolean }
/** `trains`: the weekdays they plan to train, known beforehand. `turn`: the day their life changes. `told`: what they said they usually eat. */
interface Person { trains: number[]; days: { day: string; ate: Meal[] }[]; turn?: number; told?: Partial<Record<Slot, string[]>> }

/** A stranger: how many dishes they turn between, how often something new, weekends, training days, a pot for days, how much
 * they log, how careful they are with the button and when they change their ways: all drawn by lot. */
function stranger(seed: number): Person {
  const r = rng(seed * 7907 + 13), u = (a: number, b: number) => a + (b - a) * r.next();
  let id = 0;
  const trains = [0, 1, 2, 3, 4, 5, 6].filter(() => r.next() < 0.5), dish = (s: Slot) => Array.from({ length: r.int(1, 3) }, (_, k) => `${s}${id++}.${k}`);
  const dishes = (s: Slot) => { const z = u(0.4, 1.8); return Array.from({ length: r.int(1, s === 'dinner' ? 7 : 4) }, (_, k) => ({ foods: dish(s), w: 1 / (k + 1) ** z })); };
  const one = (s: Slot) => ({ by: r.next() < 0.5 ? 'weekend' : r.next() < 0.35 ? 'training' : 'any', a: dishes(s), b: dishes(s), fresh: Math.min(0.75, u(0.05, 0.45) + (s === 'dinner' ? 0.2 : s === 'lunch' ? 0.1 : 0)),
    day: r.next() < 0.2 ? { wd: r.int(0, 6), foods: dish(s) } : undefined, pot: (s === 'dinner' || s === 'lunch') && r.next() < 0.25, left: 0, had: [] as string[], eats: r.next() < 0.12 ? 0.2 : u(0.75, 1) });
  const own = Object.fromEntries(SLOTS.map((s) => [s, one(s)])) as Record<Slot, ReturnType<typeof one>>, days = u(0.4, 1), meals = u(0.55, 1), lazy = u(0, 0.3);
  return { trains, days: Array.from({ length: DAYS }, (_, n) => {
    const day = addDays(START, n), wd = weekdayOf(day), opened = r.next() < days;
    return { day, ate: SLOTS.flatMap((slot): Meal[] => {
      const o = own[slot];
      if (r.next() < 1 / 80) o.a = dishes(slot);
      const t = (o.by === 'weekend' && free(day)) || (o.by === 'training' && trains.includes(wd)) ? o.b : o.a;
      let roll = r.next() * t.reduce((s, x) => s + x.w, 0), foods = t[0].foods;
      for (const x of t) { roll -= x.w; if (roll <= 0) { foods = x.foods; break; } }
      if (r.next() < o.fresh) foods = dish(slot);
      if (o.day?.wd === wd && r.next() < 0.7) foods = o.day.foods;
      if (o.pot) { if (o.left > 0) { o.left--; if (r.next() < 0.8) foods = o.had; } else if (r.next() < 0.4) { o.left = r.int(1, 3); o.had = foods; } }
      if (foods.length > 1 && r.next() < 0.25) foods = r.next() < 0.5 ? foods.slice(0, -1) : [...foods.slice(0, -1), `side${id++}`];
      const eats = r.next() < o.eats, writes = r.next() < meals, careless = r.next() < lazy;
      return eats ? [{ slot, foods, logged: opened && writes, lazy: careless }] : [];
    }) };
  }) };
}

type Table = [foods: string[], share: number][];
interface Life { eats: (n: number, slot: Slot, day: string) => Table; logs: (n: number) => number; turn?: number; lazy?: number; told?: Person['told'] }
const steady = (_n: number, s: Slot, day: string): Table => {
  if (s === 'breakfast') return free(day) ? [[['pancakes', 'berries'], 0.6], [['skyr', 'berries'], 0.2]] : [[['skyr', 'berries'], 0.72], [['skyr'], 0.13], [['oats', 'banana'], 0.08]];
  if (s === 'lunch') return free(day) ? [] : [[['rye bread', 'egg'], 0.5], [['chicken wrap'], 0.2]];
  if (s === 'snack') return [[['protein shake'], 0.45], [['banana'], 0.2]];
  return [[['chicken', 'rice'], 0.22], [['pasta', 'meat sauce'], 0.15], ...(weekdayOf(day) === 5 ? [[['pizza'], 0.55] as Table[number]] : [])];
};
const newJob = (n: number, s: Slot, day: string): Table => (n < 60 || s === 'dinner' ? steady(n, s, day) : s === 'breakfast' ? [[['oats', 'milk'], 0.8]] : s === 'lunch' ? (free(day) ? [] : [[['canteen plate'], 0.6]]) : [[['apple'], 0.5]]);
const POTS = ['chili', 'curry', 'stew', 'lasagne', 'pasta bake', 'soup', 'rice bowl', 'meatballs'];
const bigPot = (n: number, s: Slot, day: string): Table => { const wd = weekdayOf(day), week = Math.floor((n + weekdayOf(START)) / 7); return s === 'dinner' && wd !== 5 && wd !== 6 ? [[[POTS[(week * 5 + (week >> 2)) % POTS.length]], 0.8]] : steady(n, s, day); };
const most = () => 0.9, away = (n: number) => (n >= 21 && n < 80 ? 0 : 0.9);
const LIVES: Record<string, Life> = {
  'eats much the same': { eats: steady, logs: most },
  'logs one meal in three': { eats: steady, logs: () => 0.35 },
  'cooks a new big pot every Sunday': { eats: bigPot, logs: most },
  'never the same thing': { eats: () => [], logs: most },
  'told the Coach on day one': { eats: steady, logs: most, told: { breakfast: ['skyr', 'berries'], lunch: ['rye bread', 'egg'] } },
  'told the Coach something untrue': { eats: steady, logs: most, told: { breakfast: ['eggs', 'avocado'], lunch: ['salad'] } },
  'new job on day 60': { eats: newJob, logs: most, turn: 60 },
  'new job, takes a wrong guess 3 in 10': { eats: newJob, logs: most, turn: 60, lazy: 0.3 },
  'stops for two months, same food after': { eats: steady, logs: away, turn: 80 },
  'stops for two months, other food after': { eats: (n, s, day) => newJob(n < 80 ? 0 : 60, s, day), logs: away, turn: 80 },
};
function lived(life: Life, seed: number): Person {
  const r = rng(seed * 104729);
  return { trains: [1, 2, 4, 6], turn: life.turn, told: life.told, days: Array.from({ length: DAYS }, (_, n) => {
    const day = addDays(START, n);
    return { day, ate: SLOTS.map((slot): Meal => {
      const t = life.eats(n, slot, day), left = 1 - t.reduce((s, x) => s + x[1], 0);
      let roll = r.next(), foods = [`${slot} dish 0`];
      // what the shares leave over goes to fourteen other dishes
      for (const [m, p] of [...t, ...Array.from({ length: 14 }, (_, k): Table[number] => [[`${slot} dish ${k}`], left / 14])]) { foods = m; roll -= p; if (roll <= 0) break; }
      return { slot, foods, logged: r.next() < life.logs(n), lazy: r.next() < (life.lazy ?? 0) };
    }) };
  }) };
}

// ── the rules: what is on offer, and what is said by name on Home ──
/** One logged meal of this slot. `tapped`: by taking the app's guess. */
interface Ate { day: string; foods: string[]; tapped?: boolean }
interface Now { past: Ate[]; day: string; slot: Slot; trains: number[]; told?: string[] }
interface Said { named?: string[]; three: string[][] }
/** The same meal, give or take one food: at least half of all the foods are in both. */
const like = (a: string[], b: string[]) => { const both = a.filter((f) => b.includes(f)).length; return both >= 0.5 * (a.length + b.length - both); };
const often = (xs: Ate[]) => { const sum = new Map<string, number>(); for (const a of xs.slice(-21)) sum.set(a.foods.join('+'), (sum.get(a.foods.join('+')) ?? 0) + 1); return [...sum].sort((a, b) => b[1] - a[1]).map(([k]) => k.split('+')); };
const firstThree = (xs: (string[] | undefined)[]) => { const out: string[][] = []; for (const x of xs) if (x && out.length < 3 && !out.some((y) => like(x, y))) out.push(x); return out; };

/** What the app does today (src/home/usual.ts): the same food in the same meal on four of the last fourteen days. */
const built = ({ past, day, slot }: Now): Said => {
  const logs = past.slice(-14).flatMap((a) => a.foods.map((name, k) => ({ day: a.day, food: { id: `${a.day}|${name}`, kind: 'food', name, meal: slot, at: ms(a.day, HOUR[slot]) + k * 60_000, tz: TZ, nutrients: { protein: 10, kcal: 100 }, portion: { amount: 1, unit: 'portion' }, dataSource: 'own' } as unknown as FoodLog })));
  const named = usualMeals(logs, day, TZ).meals[slot]?.refs.map((r) => r.split('|')[1]);
  return { named, three: named ? [named] : [] };
};
const mostLogged = ({ past }: Now): Said => ({ three: firstThree(often(past)) });

/** Days like this one: a weekday or the weekend, and a day with training planned or not. */
const LIKE_TODAY = [(day: string) => free(day), (day: string, trains: number[]) => trains.includes(weekdayOf(day))];
/** The plan: what they had last time and the two they have most often on a weekday, or in the weekend. By name on Home only
 * when it was the same at least five of the last six times on days like this. */
const NEED = Number(process.env.NEED ?? 5), OF = Number(process.env.OF ?? 6);
const plan = ({ past, day, trains, told }: Now): Said => {
  let named: string[] | undefined, n = NEED - 1;
  for (const of of LIKE_TODAY) {
    const xs = past.filter((a) => of(a.day, trains) === of(day, trains)).slice(-OF);
    for (const a of [...xs].reverse()) { const same = xs.filter((x) => like(x.foods, a.foods)).length; if (same > n) { n = same; named = a.foods; } }
  }
  // told holds until they did something else twice
  if (!named && told && past.slice(-OF).filter((a) => !like(a.foods, told)).length < 2) named = told;
  return { named, three: firstThree([named, past.at(-1)?.foods, told, ...often(past.filter((a) => free(a.day) === free(day))), ...often(past)]) };
};

/** The clever one that lost: a guess for four kinds of day, each played back over its last ten times; the best record speaks. */
function mostly(xs: Ate[]): string[] | undefined {
  const sum = new Map<string, number>(), at = xs.slice(-20).reverse(), top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1])[0];
  at.forEach((a, k) => sum.set(a.foods[0], (sum.get(a.foods[0]) ?? 0) + 0.85 ** k * (a.tapped ? 0.5 : 1)));
  const first = top(sum);
  return first && [first[0], ...new Set(at.find((a) => a.foods[0] === first[0])!.foods.slice(1))];
}
const playback = ({ past, day, trains }: Now): Said => {
  let best: { foods: string[]; sure: number } | undefined;
  for (const of of [...LIKE_TODAY, (d: string) => weekdayOf(d), () => 0]) {
    const same = past.filter((a) => of(a.day, trains) === of(day, trains)), foods = mostly(same);
    if (!foods) continue;
    let right = 0.4, seen = 1.2;
    for (let k = Math.max(1, same.length - 10); k < same.length; k++) { const w = 0.9 ** (same.length - 1 - k); seen += w; if (like(mostly(same.slice(0, k))!, same[k].foods)) right += w; }
    if (!best || right / seen > best.sure) best = { foods, sure: right / seen };
  }
  const named = best && best.sure >= 0.67 ? best.foods : undefined;
  return { named, three: named ? [named] : [] };
};
const RULES: Record<string, (now: Now) => Said> = { 'built today': built, 'three most logged': mostLogged, 'the plan': plan, 'clever playback': playback };

// ── playing it ──
const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
function play(name: string, people: Person[]) {
  console.log(`\n${name} (${people.length} people; in 100 logged meals)`);
  for (const [rn, rule] of Object.entries(RULES)) {
    const c = { meals: 0, right: 0, wrong: 0, three: 0, early: [0, 0], untrue: 0 }, by = Object.fromEntries(SLOTS.map((s) => [s, [0, 0]])), first: number[] = [], stale: number[] = [], again: number[] = [], there: number[] = [], t0 = performance.now();
    for (const p of people) {
      const past = Object.fromEntries(SLOTS.map((s) => [s, []])) as unknown as Record<Slot, Ate[]>;
      let f = 999, s = 0, a = 999, l = 999;
      p.days.forEach(({ day, ate }, n) => { for (const x of ate) {
        if (!x.logged) continue;
        const { named, three } = rule({ past: past[x.slot], day, slot: x.slot, trains: p.trains, told: p.told?.[x.slot] }), ok = !!named && like(named, x.foods), listed = three.some((y) => like(y, x.foods));
        c.meals++; by[x.slot][0]++; if (ok) c.right++; else if (named) c.wrong++;
        if (listed) { c.three++; by[x.slot][1]++; f = Math.min(f, n + 1); }
        if (n < 28) { c.early[0]++; if (listed) c.early[1]++; }
        if (p.turn !== undefined && n >= p.turn && x.slot === 'breakfast') { if (named && !ok) s++; if (ok) a = Math.min(a, n - p.turn + 1); if (listed) l = Math.min(l, n - p.turn + 1); }
        const took = !!named && !ok && x.lazy;
        if (took) c.untrue++;
        past[x.slot].push({ day, foods: took ? named : x.foods, tapped: ok || took });
      } });
      first.push(f); stale.push(s); again.push(a); there.push(l);
    }
    const pc = (x: number, of = c.meals) => String(Math.round((100 * x) / Math.max(1, of))).padStart(3);
    console.log(`  ${rn.padEnd(18)} by name right ${pc(c.right)} wrong ${pc(c.wrong)}   among three ${pc(c.three)} (first four weeks ${pc(c.early[1], c.early[0])}; ${SLOTS.map((s) => `${s} ${pc(by[s][1], by[s][0]).trim()}`).join(', ')}), from day ${mid(first)}`
      + (people[0].turn !== undefined ? `; breakfast after the change: wrong by name ${mid(stale)}, right by name from day ${mid(again)}, among three from day ${mid(there)}` : '') + `; untrue logs ${pc(c.untrue)}; ${((performance.now() - t0) / c.meals).toFixed(2)} ms`);
  }
}
const N = Number(process.argv[2] ?? 100), FROM = Number(process.env.FROM ?? 1), only = process.env.ONLY, seeds = Array.from({ length: N }, (_, i) => FROM + i);
if (only === undefined) {
  play('strangers', seeds.map(stranger));

  // a question they may let stand: four chances a week for four months
  console.log('\na question that may be skipped');
  for (const answers of [0.7, 0.5, 0.2, 0]) for (const skips of [3, 2]) {
    let asked = 0, got = 0, would = 0;
    for (let seed = 1; seed <= 2000; seed++) {
      const r = rng(seed * 7919);
      let row = 0, quiet = 0, wait = 28;
      for (let n = 0; n < DAYS; n++) {
        if (![1, 2, 4, 6].includes(n % 7)) continue;
        const yes = r.next() < answers; if (yes) would++;
        if (n < quiet) continue;
        asked++; if (yes) { got++; row = 0; wait = 28; } else if (++row >= skips) { quiet = n + wait; wait *= 2; row = skips - 1; }
      }
    }
    console.log(`  answers ${String(Math.round(answers * 100)).padStart(2)} in 100, quiet after ${skips}: asked ${(asked / 2000).toFixed(1)} times, got ${would ? Math.round((100 * got) / would) : 0} % of the answers`);
  }
  // "should I always do this?", looked at every day for four months
  console.log('\n"should I always do this?", asked once');
  for (const [need, of] of [[5, 6], [8, 9], [12, 14]]) for (const same of [0.5, 0.7, 0.9]) {
    const when: number[] = [];
    for (let seed = 1; seed <= 4000; seed++) { const r = rng(seed * 6553), xs: number[] = []; let day = 999; for (let n = 0; n < DAYS && day === 999; n++) { xs.push(r.next() < same ? 1 : 0); if (xs.length >= of) { const one = xs.slice(-of).reduce((a, b) => a + b, 0); if (Math.max(one, of - one) >= need) day = n + 1; } } when.push(day); }
    console.log(`  ${need} of ${of}, the same ${Math.round(same * 100)} in 100 times (else one other thing): ${Math.round(when.filter((d) => d < 999).length / 40)} in 100 are asked, mostly on day ${mid(when)}`);
  }
}
for (const [name, life] of Object.entries(LIVES).filter(([n]) => only !== undefined && n.includes(only))) play(name, seeds.map((s) => lived(life, s)));
