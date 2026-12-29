/**
 * Plays the rule in docs/learning.md on made-up people, free, with no AI. They eat and log for four months, and before every
 * meal each rule says what it thinks they will have. Nobody real is in here. The numbers are in docs/learning.md.
 *   npx rolldown tools/learning/play.ts -p node -o /tmp/play.mjs && node /tmp/play.mjs 60
 * The numbers of the rule can be tried from outside: FADE, TAP, LOOK, OFFER. ONLY=job plays the lives with that in their name.
 */
import type { FoodLog } from '../../src/engine/model';
import { addDays, weekdayOf } from '../../src/engine/time';
import { type Slot, usualMeals } from '../../src/home/usual';
import { rng } from '../../tests/parse/gen/grammar';

const TZ = 'Europe/Copenhagen', START = '2026-08-03', HOUR: Record<Slot, number> = { breakfast: 7.5, lunch: 12, snack: 15.5, dinner: 18.5 };
const SLOTS = Object.keys(HOUR) as Slot[], TRAINS = [1, 2, 4, 6];
const ms = (day: string, h: number) => Date.parse(`${day}T00:00:00+02:00`) + h * 3600_000;
const free = (wd: number) => wd === 0 || wd === 6;

// ── the people ──
/** One logged meal. `tapped`: logged by taking the app's guess, so it proves less than one they looked up themselves. */
interface Ate { day: string; n: number; slot: Slot; foods: string[]; tapped?: boolean }
type Table = [meal: string[], share: number][];
interface Life {
  eats: (n: number, slot: Slot, wd: number) => Table;
  /** the share of meals they log */
  logs: (n: number) => number;
  /** the day their life changes */
  turn?: number;
  /** how often they take a guess that isn't what they ate */
  lazy?: number;
  /** what they told the Coach they usually eat */
  told?: Partial<Record<Slot, string[]>>;
  /** they tell the Coach their days are different now, or tap "not any more" on the second wrong guess in a row */
  says?: 'new days' | 'not any more';
}
const DAYS = 120;
const steady = (_n: number, s: Slot, wd: number): Table => {
  if (s === 'breakfast') return free(wd) ? [[['pancakes', 'berries'], 0.6], [['skyr', 'berries'], 0.2]] : [[['skyr', 'berries'], 0.72], [['skyr'], 0.13], [['oats', 'banana'], 0.08]];
  if (s === 'lunch') return free(wd) ? [] : [[['rye bread', 'egg'], 0.5], [['chicken wrap'], 0.2]];
  if (s === 'snack') return [[['protein shake'], 0.45], [['banana'], 0.2]];
  return [[['chicken', 'rice'], 0.22], [['pasta', 'meat sauce'], 0.15], ...(wd === 5 ? [[['pizza'], 0.55] as Table[number]] : [])];
};
const newJob = (n: number, s: Slot, wd: number): Table => (n < 60 || s === 'dinner' ? steady(n, s, wd) : s === 'breakfast' ? [[['oats', 'milk'], 0.8]] : s === 'lunch' ? (free(wd) ? [] : [[['canteen plate'], 0.6]]) : [[['apple'], 0.5]]);
const byTraining = (n: number, s: Slot, wd: number): Table => (s === 'breakfast' ? [[TRAINS.includes(wd) ? ['oats', 'banana'] : ['eggs', 'rye bread'], 0.85]] : steady(n, s, wd));
/** Cooks a big pot on Sunday, a new one nearly every week, and has it for dinner until Thursday, mostly. */
const POTS = ['chili', 'curry', 'stew', 'lasagne', 'pasta bake', 'soup', 'rice bowl', 'meatballs'];
const bigPot = (n: number, s: Slot, wd: number): Table => { const week = Math.floor((n + weekdayOf(START)) / 7), pot = POTS[(week * 5 + (week >> 2)) % POTS.length]; return s === 'dinner' && wd !== 5 && wd !== 6 ? [[[pot], 0.8]] : steady(n, s, wd); };
const most = () => 0.9;
const LIVES: Record<string, Life> = {
  'eats much the same': { eats: steady, logs: most },
  'logs one meal in three': { eats: steady, logs: () => 0.35 },
  'another breakfast on training days': { eats: byTraining, logs: most },
  'cooks a new big pot every Sunday': { eats: bigPot, logs: most },
  'never the same thing': { eats: () => [], logs: most },
  'told the Coach on day one': { eats: steady, logs: most, told: { breakfast: ['skyr', 'berries'], lunch: ['rye bread', 'egg'] } },
  'told the Coach something untrue': { eats: steady, logs: most, told: { breakfast: ['eggs', 'avocado'], lunch: ['salad'] } },
  'two weeks away from day 45': { eats: (n, s, wd) => (n >= 45 && n < 59 ? [] : steady(n, s, wd)), logs: (n) => (n >= 45 && n < 59 ? 0.3 : 0.9), turn: 59 },
  'stops for two months, same food after': { eats: steady, logs: (n) => (n >= 21 && n < 80 ? 0 : 0.9), turn: 80 },
  'stops for two months, other food after': { eats: (n, s, wd) => newJob(n < 80 ? 0 : 60, s, wd), logs: (n) => (n >= 21 && n < 80 ? 0 : 0.9), turn: 80 },
  'new job on day 60': { eats: newJob, logs: most, turn: 60 },
  'new job, taps a wrong guess 3 in 10': { eats: newJob, logs: most, turn: 60, lazy: 0.3 },
  'new job, taps not any more': { eats: newJob, logs: most, turn: 60, says: 'not any more' },
  'new job, tells the Coach': { eats: newJob, logs: most, turn: 60, says: 'new days' },
};
/** What the shares leave over goes to fourteen other dishes. */
const fill = (t: Table, slot: Slot): Table => { const left = 1 - t.reduce((s, x) => s + x[1], 0); return [...t, ...Array.from({ length: 14 }, (_, k): Table[number] => [[`${slot} dish ${k}`], left / 14])]; };
/** The same meal, give or take one food: at least half of all the foods are in both. */
const like = (a: string[], b: string[]) => { const both = a.filter((f) => b.includes(f)).length; return both >= 0.5 * (a.length + b.length - both); };

// ── the rules: up to three guesses, the first one said out loud only when it is sure enough ──
interface Said { one?: string[]; three: string[][] }
interface Now { past: Ate[]; day: string; n: number; slot: Slot; told?: string[]; /** meals they said "not any more" to, and when */ off: Map<string, number> }
type Rule = (now: Now) => Said;
const key = (foods: string[]) => foods.join('+');
const often = (xs: Ate[]) => { const sum = new Map<string, number>(); for (const a of xs) sum.set(key(a.foods), (sum.get(key(a.foods)) ?? 0) + 1); return [...sum].sort((a, b) => b[1] - a[1]); };

/** What the app does today (src/home/usual.ts): the same food in the same meal on four of the last fourteen days. */
const built: Rule = ({ past, day, slot }) => {
  const logs = past.slice(-60).flatMap((a) => a.foods.map((name, k) => ({ day: a.day, food: { id: `${a.day}|${name}`, kind: 'food', name, meal: a.slot, at: ms(a.day, HOUR[a.slot]) + k * 60_000, tz: TZ, nutrients: { protein: 10, kcal: 100 }, portion: { amount: 1, unit: 'portion' }, dataSource: 'own' } as unknown as FoodLog })));
  const one = usualMeals(logs, day, TZ).meals[slot]?.refs.map((r) => r.split('|')[1]);
  return { one, three: one ? [one] : [] };
};
/** Always the same as last time. */
const last: Rule = ({ past, slot }) => { const xs = past.filter((a) => a.slot === slot).reverse(), three = [...new Set(xs.map((a) => key(a.foods)))].slice(0, 3).map((k) => k.split('+')); return { one: three[0], three }; };
/** Gemini's rule as I read it: three times within 21 logged days, and the most often one wins. */
const three21: Rule = ({ past, slot }) => {
  const days = new Set([...new Set(past.map((a) => a.day))].slice(-21)), top = often(past.filter((a) => a.slot === slot && days.has(a.day))), three = top.slice(0, 3).map(([k]) => k.split('+'));
  return { one: top[0]?.[1] >= 3 ? three[0] : undefined, three };
};
/** Codex's rule as I read it: three of the last four times like this one (the same meal, on a weekday or in the weekend). */
const three4: Rule = ({ past, day, slot }) => {
  const xs = past.filter((a) => a.slot === slot && free(weekdayOf(a.day)) === free(weekdayOf(day))), top = often(xs.slice(-4));
  return { one: top[0]?.[1] >= 3 ? top[0][0].split('+') : undefined, three: often(xs.slice(-21)).slice(0, 3).map(([k]) => k.split('+')) };
};

const num = (k: string, d: number) => Number(process.env[k] ?? d);
const FADE = num('FADE', 0.85), TAP = num('TAP', 0.25), LOOK = num('LOOK', 10), OFFER = num('OFFER', 0.5);
/** What they mostly had, later times counting more: the first food, and what mostly comes with it. */
function mostly(xs: Ate[], told?: string[]): string[] | undefined {
  const weigh = xs.slice(-20).reverse().map((a, k) => ({ foods: a.foods, w: FADE ** k * (a.tapped ? TAP : 1) }));
  if (told) weigh.push({ foods: told, w: 2 * FADE ** (2 * xs.length) });
  const sum = new Map<string, number>(), beside = new Map<string, number>();
  for (const { foods, w } of weigh) sum.set(foods[0], (sum.get(foods[0]) ?? 0) + w);
  const first = [...sum].sort((p, q) => q[1] - p[1])[0];
  if (!first) return undefined;
  for (const { foods, w } of weigh) if (foods[0] === first[0]) for (const f of foods.slice(1)) beside.set(f, (beside.get(f) ?? 0) + w);
  return [first[0], ...[...beside].filter(([, w]) => w >= 0.5 * first[1]).map(([f]) => f)];
}
const KINDS: ((day: string) => string)[] = [(d) => String(weekdayOf(d)), (d) => String(TRAINS.includes(weekdayOf(d))), (d) => String(free(weekdayOf(d))), () => ''];
/** The plan: one guess for this weekday, one for a training or rest day, one for a weekday or weekend, one for any day. Each is
 * played back over the last times: what would it have said, and was that right? The one with the best record speaks. Nothing
 * is stored, so the same log always gives the same answer. */
const plan: Rule = ({ past, day, slot, told, off }) => {
  const mine = past.filter((a) => a.slot === slot), all: { foods: string[]; sure: number }[] = [];
  for (const of of KINDS) {
    const same = mine.filter((a) => of(a.day) === of(day)), foods = mostly(same, told);
    if (!foods || (off.has(foods[0]) && mine.filter((a) => a.n > off.get(foods[0])! && a.foods[0] === foods[0] && !a.tapped).length < 2)) continue;
    let right = 0, seen = 0;
    for (let k = Math.max(0, same.length - LOOK); k < same.length; k++) {
      const said = mostly(same.slice(0, k), told), w = 0.9 ** (same.length - 1 - k);
      if (said) { seen += w; if (like(said, same[k].foods)) right += w; }
    }
    all.push({ foods, sure: (right + (told ? 1.2 : 0.4)) / (seen + (told ? 1.6 : 1.2)) });
  }
  all.sort((a, b) => b.sure - a.sure);
  const one = all[0]?.sure >= OFFER ? all[0].foods : undefined, end = free(weekdayOf(day)), three: string[][] = [];
  // the three: the sure guess if there is one, what they had last time, and what they have most often on a weekday, or in the weekend
  for (const foods of [one, mine.at(-1)?.foods, told, ...often(mine.filter((a) => free(weekdayOf(a.day)) === end).slice(-21)).map(([k]) => k.split('+')), ...often(mine.slice(-21)).map(([k]) => k.split('+'))]) if (foods && three.length < 3 && !three.some((x) => like(x, foods))) three.push(foods);
  return { one, three };
};
const RULES: Record<string, Rule> = { 'built today': built, 'same as last time': last, 'three in 21 days': three21, 'three of four': three4, 'the plan': plan };

// ── playing it ──
/** The most anybody could get right: they know the person's own habits, not the day. */
function ceiling(life: Life): number {
  let sum = 0, all = 0;
  for (let n = 0; n < DAYS; n++) for (const slot of SLOTS) { const t = fill(life.eats(n, slot, weekdayOf(addDays(START, n))), slot), w = life.logs(n); sum += w * Math.max(...t.map(([m]) => t.reduce((s, [x, p]) => s + (like(x, m) ? p : 0), 0))); all += w; }
  return sum / all;
}
function run(life: Life, rule: Rule, people: number, from: number) {
  const c = { by: Object.fromEntries(SLOTS.map((s) => [s, [0, 0, 0]])) as Record<Slot, number[]>, meals: 0, right: 0, wrong: 0, three: 0, untrue: 0, first: [] as number[], stale: [] as number[], again: [] as number[], listed: [] as number[] };
  for (let seed = from; seed < from + people; seed++) {
    const r = rng(seed * 104729), off = new Map<string, number>();
    let past: Ate[] = [], first = 999, stale = 0, again = 999, listed = 999, missed = 0;
    for (let n = 0; n < DAYS; n++) {
      const day = addDays(START, n), turned = life.turn !== undefined && n >= life.turn;
      if (life.says === 'new days' && n === life.turn) past = [];
      for (const slot of SLOTS) {
        let roll = r.next(), foods: string[] = [];
        for (const [m, p] of fill(life.eats(n, slot, weekdayOf(day)), slot)) { foods = m; roll -= p; if (roll <= 0) break; }
        const logged = r.next() < life.logs(n), lazy = r.next() < (life.lazy ?? 0);
        if (!logged) continue;
        const { one, three } = rule({ past, day, n, slot, told: life.told?.[slot], off }), ok = !!one && like(one, foods);
        c.meals++; if (ok) c.right++; else if (one) c.wrong++;
        if (three.some((x) => like(x, foods))) c.three++;
        const b = c.by[slot]; b[0]++; if (ok) b[1]++; if (three.some((x) => like(x, foods))) b[2]++;
        if (ok) first = Math.min(first, n + 1);
        if (turned && slot === 'breakfast') {
          if (one && !ok) { stale++; if (life.says === 'not any more' && ++missed >= 2) { off.set(one[0], n); missed = 0; } } else missed = 0;
          if (ok) again = Math.min(again, n - life.turn! + 1);
          if (three.some((x) => like(x, foods))) listed = Math.min(listed, n - life.turn! + 1);
        }
        if (one && !ok && lazy) c.untrue++;
        past.push({ day, n, slot, foods: one && !ok && lazy ? one : foods, tapped: !!one && (ok || lazy) });
      }
    }
    c.first.push(first); if (life.turn !== undefined) { c.stale.push(stale); c.again.push(again); c.listed.push(listed); }
  }
  return c;
}
const mid = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const people = Number(process.argv[2] ?? 60), from = num('FROM', 1), only = process.env.ONLY ?? '', brief = !!process.env.BRIEF;
for (const [name, life] of Object.entries(LIVES).filter(([n]) => n.includes(only))) {
  if (!brief) console.log(`\n${name} (${people} people; at most ${Math.round(100 * ceiling(life))} in 100 can be guessed)`);
  for (const [rn, rule] of Object.entries(RULES).filter(([rn]) => !brief || rn === 'the plan')) {
    const t0 = performance.now(), c = run(life, rule, people, from), pc = (x: number, of = c.meals) => String(Math.round((100 * x) / Math.max(1, of))).padStart(3);
    console.log(`${brief ? name.padEnd(40) : `  ${rn.padEnd(18)}`} right ${pc(c.right)}  wrong ${pc(c.wrong)}  right when it speaks ${pc(c.right, c.right + c.wrong)}  among three ${pc(c.three)}  first day ${String(mid(c.first)).padStart(3)}`
      + (life.turn !== undefined ? `  after the change: ${mid(c.stale)} wrong breakfasts, right again on day ${mid(c.again)}, among three on day ${mid(c.listed)}` : '') + (life.lazy ? `  untrue logs ${pc(c.untrue)}` : '') + `  ${((performance.now() - t0) / c.meals).toFixed(2)} ms`);
    if (rule === plan && !brief) console.log(`    by meal, said and among three: ${SLOTS.map((s) => `${s} ${pc(c.by[s][1], c.by[s][0]).trim()} and ${pc(c.by[s][2], c.by[s][0]).trim()}`).join(', ')}`);
  }
}

// ── a question they may skip: four chances a week for four months. No answer never means they don't care, only not now ──
if (!only) {
  console.log('\na question that may be skipped (asked, not answered, share of the answers they would have given that it got)');
  for (const answers of [0.9, 0.7, 0.5, 0.2, 0]) for (const skips of [99, 3, 2]) {
    let asked = 0, silent = 0, got = 0, would = 0;
    for (let seed = 1; seed <= 2000; seed++) {
      const r = rng(seed * 7919);
      let row = 0, quiet = 0, wait = 28;
      for (let n = 0; n < DAYS; n++) {
        if (!TRAINS.includes(n % 7)) continue;
        const yes = r.next() < answers; if (yes) would++;
        if (n < quiet) continue;
        asked++; if (yes) { got++; row = 0; wait = 28; } else { silent++; if (++row >= skips) { quiet = n + wait; wait *= 2; row = skips - 1; } }
      }
    }
    const pp = (x: number) => (x / 2000).toFixed(1).padStart(5);
    console.log(`  answers ${String(Math.round(answers * 100)).padStart(3)} in 100, ${skips === 99 ? 'never quiet     ' : `quiet after ${skips}   `}  asked ${pp(asked)}  not answered ${pp(silent)}  got ${would ? Math.round((100 * got) / would) : 0} %`);
  }
}
