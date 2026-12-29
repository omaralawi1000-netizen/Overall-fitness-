/**
 * Plays the ways Home could adapt (docs/adaptive.md) on made-up people, free, with no AI. They open the app for four months, each
 * time for one thing, and each rule has said beforehand what stands in the top spot. Nobody real is in here.
 *   npx rolldown tools/learning/home.ts -p node -o /tmp/home.mjs && FROM=1000 node /tmp/home.mjs 300
 * What people open for is made up too: it shows which rule is better, not how good it will be. FROM: other people than the ones the rules
 * were tried on. WEEK=1 prints two weeks of the lives at the bottom, opening by opening. A rule knows only what a phone knows: when they
 * got up from the watch, or from the first opening; when they eat from what they logged. TRUTH=1 tells it both.
 */
import { rng } from '../../tests/parse/gen/grammar';

type W = 'week' | 'sleep' | 'weight' | 'food' | 'steps' | 'heart';
const ALL: W[] = ['week', 'sleep', 'weight', 'food', 'steps', 'heart'], DAYS = 120;

/** One opening: `want` is the truth, `trace` whether the app can see it afterwards (something logged or opened, not only looked at). */
interface Open { h: number; want: W; trace: boolean; gym: boolean; why: string }
/** What the app knows about a day, whoever they are. Hours go on past 24 after midnight. */
interface Day { free: boolean; woke: number; plan?: number; trained?: number; meals: { usual: number; logged?: number }[]; sleepNew: boolean; opens: Open[]; note?: string }
interface Person { name: string; watch: boolean; food: boolean; has: W[]; days: Day[] }

interface Life {
  name?: string; watch: boolean; food: boolean; wake: (n: number, free: boolean) => number; awake: number;
  /** weekday → hour they plan to train; `told`: the app knows the plan; `gym`: at a gym, not at home */
  train: Record<number, number>; told: boolean; gym: boolean; miss: number; late: number; extra: number;
  /** how likely they open the app for this at that point */
  look: { sleep: number; weigh: number; meal: number; before: number; at: number; after: number; evening: Partial<Record<W, number>> };
  /** habits of their own, that no rule for everybody can know: hours after waking */
  own: { w: W; after: number; p: number; from: number; to: number }[]; idle: number; taste: W[]; taps: number;
  off?: (n: number) => string | undefined;
}

function live(l: Life, seed: number): Person {
  const r = rng(seed), spread = (x: number, by: number) => x + (r.next() - 0.5) * 2 * by, has = ALL.filter((w) => (w === 'sleep' || w === 'heart' ? l.watch : w === 'food' ? l.food : true));
  const days = Array.from({ length: DAYS }, (_, n): Day => {
    const wd = n % 7, free = wd > 4, woke = spread(l.wake(n, free), 0.5), opens: Open[] = [], off = l.off?.(n);
    const add = (h: number, want: W, why: string, trace = r.next() < l.taps, gym = false) => { if (has.includes(want)) opens.push({ h, want, trace, gym, why }); };
    const sleepNew = l.watch && r.next() < 0.9;
    if (sleepNew && r.next() < l.look.sleep) add(woke + 0.2 + r.next(), 'sleep', 'how did I sleep');
    if (!off && r.next() < l.look.weigh) add(woke + 0.3 + r.next() * 0.5, 'weight', 'weighs in', true);
    const meals = [1, 5.5, 11.5].map((a) => { const at = spread(woke + a, 0.7); if (!l.food || r.next() >= l.look.meal * (off ? 0.6 : 1)) return { usual: woke + a }; const h = at + 0.2; add(h, 'food', 'logs a meal', true); return { usual: woke + a, logged: h }; });
    const plan = off ? undefined : l.train[wd]; let trained: number | undefined;
    if (plan !== undefined ? r.next() >= l.miss : !off && r.next() < l.extra) trained = plan === undefined ? spread(woke + 9, 2) : r.next() < l.late ? spread(plan, 3) : spread(plan, 0.4);
    if (plan !== undefined && r.next() < l.look.before) add(plan - 0.5 - r.next() * 2, 'week', 'what do I train today');
    if (trained !== undefined) {
      if (r.next() < l.look.at) add(trained - 0.05, 'week', 'starts training', true, l.gym);
      if (r.next() < l.look.after) add(trained + 1.4, 'week', 'how did it go', r.next() < l.taps, false);
    }
    for (const w of ALL) if (r.next() < (l.look.evening[w] ?? 0)) add(woke + 13 + r.next() * 2, w, 'evening look');
    for (const o of l.own) if (n >= o.from && n < o.to && r.next() < o.p) add(woke + o.after + (r.next() - 0.5), o.w, 'own habit');
    for (let k = r.next() < l.idle ? 1 : 0; k > 0; k--) add(woke + 1 + r.next() * (l.awake - 1), l.taste[Math.floor(r.next() ** 2 * l.taste.length)], 'just looking');
    return { free, woke, plan: l.told ? plan : undefined, trained, meals, sleepNew, opens: opens.sort((a, b) => a.h - b.h), note: off };
  });
  return { name: l.name ?? 'stranger', watch: l.watch, food: l.food, has, days };
}

/** A stranger: everything drawn by lot, also a change of habits half of the time. */
function stranger(seed: number): Person {
  const r = rng(seed * 7919 + 5), u = (a: number, b: number) => a + (b - a) * r.next(), some = (p: number, a = 0.2, b = 1) => (r.next() < p ? u(a, b) : 0);
  const taste = [...ALL].map((w) => [r.next(), w] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1]), wake = u(5, 9.5), later = u(0, 2.5), hour = u(7, 20), split = Math.floor(u(30, 100));
  const own = Array.from({ length: r.int(0, 3) }, () => { const change = r.next(); return { w: ALL[r.int(0, 5)], after: u(0.5, 15), p: u(0.3, 0.9), from: change < 0.25 ? split : 0, to: change > 0.75 ? split : DAYS }; });
  return live({ watch: r.next() < 0.65, food: r.next() < 0.6, wake: (_, free) => wake + (free ? later : 0), awake: u(15, 17),
    train: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].filter(() => r.next() < 0.45).map((d) => [d, r.next() < 0.8 ? hour : u(7, 20)])), told: r.next() < 0.7, gym: r.next() < 0.7, miss: u(0, 0.35), late: u(0, 0.4), extra: u(0, 0.12),
    look: { sleep: some(0.75), weigh: some(0.6, 0.1), meal: u(0.3, 1), before: some(0.6, 0.1, 0.7), at: u(0.5, 1), after: some(0.6), evening: Object.fromEntries(ALL.map((w) => [w, some(0.25, 0.1, 0.7)])) },
    own, idle: u(0, 0.8), taste, taps: u(0.15, 0.7) }, seed * 104729 + 1);
}

const LIVES: Record<string, Life> = {
  // lifts after school, two evenings of a sport without the phone; a missed workout, a rest day, a trip (three time zones) and a cold in week seven and eight
  student: { watch: true, food: true, wake: (_, free) => (free ? 9 : 6.8), awake: 16.3, train: { 0: 18.5, 1: 16, 2: 18.5, 3: 16, 5: 12 }, told: true, gym: true, miss: 0.12, late: 0.15, extra: 0.05,
    look: { sleep: 0.7, weigh: 0.5, meal: 0.75, before: 0.4, at: 0.95, after: 0.5, evening: { food: 0.4, week: 0.2 } }, own: [], idle: 0.4, taste: ['food', 'week', 'sleep', 'weight', 'steps', 'heart'], taps: 0.4,
    off: (n) => (n >= 46 && n < 50 ? 'trip' : n >= 52 && n < 55 ? 'cold' : undefined) },
  // a nurse: one week of nights in three, logs no food, weighs herself never, walks a lot, trains at home when it fits
  nurse: { watch: true, food: false, wake: (n, free) => (Math.floor(n / 7) % 3 === 2 && !free ? 15 : free ? 8 : 5.5), awake: 16, train: {}, told: false, gym: false, miss: 0, late: 0, extra: 0.3,
    look: { sleep: 0.85, weigh: 0, meal: 0, before: 0, at: 0.9, after: 0.3, evening: { steps: 0.7 } }, own: [{ w: 'steps', after: 8, p: 0.5, from: 0, to: DAYS }], idle: 0.3, taste: ['steps', 'sleep', 'heart', 'week', 'weight', 'food'], taps: 0.3 },
  // a father with no watch, wants to lose weight: weighs every morning, writes every meal, trains twice before work at a gym
  father: { watch: false, food: true, wake: (_, free) => (free ? 7 : 5.8), awake: 16.5, train: { 1: 6.5, 4: 6.5 }, told: true, gym: true, miss: 0.25, late: 0.05, extra: 0.02,
    look: { sleep: 0, weigh: 0.9, meal: 0.9, before: 0, at: 0.9, after: 0.2, evening: { food: 0.6, weight: 0.15 } }, own: [], idle: 0.3, taste: ['weight', 'food', 'week', 'steps', 'sleep', 'heart'], taps: 0.3 },
};

/** The day as the phone sees it. */
function known(day: Day, past: { day: Day; woke: number }[], watch: boolean): Day {
  const woke = watch && day.sleepNew ? day.woke : (day.opens[0]?.h ?? day.woke) - 0.3;
  const meals = day.meals.map((m, i) => { const at = past.flatMap((d) => d.day.meals[i].logged === undefined ? [] : [d.day.meals[i].logged! - d.woke]).slice(-14); return { logged: m.logged, usual: at.length >= 4 ? woke + at.reduce((a, b) => a + b, 0) / at.length : -99 }; });
  return { ...day, woke, meals };
}

// ── the rules: what stands in the top spot, best first ──
interface Seen { day: Day; past: { day: Day; o: Open }[]; today: Open[]; h: number; gym: boolean; person: Person }
type Rule = (s: Seen) => W[];
const part = (h: number, d: Day) => Math.min(4, Math.floor((h - d.woke) / 3.2));
const clock: Rule = ({ h }) => [h < 10 ? 'sleep' : h < 14 ? 'food' : h < 18 ? 'week' : h < 21 ? 'food' : 'steps'];
/** What is going on: something new or something that is next, from their own day, not the clock. */
const now: Rule = ({ day, h, today, person, past }) => {
  const out: W[] = [], did = (w: W) => today.some((o) => o.want === w && o.trace);
  const at = day.plan;
  if (at !== undefined && !(day.trained !== undefined && day.trained < h - 2) && h > at - 1.5 && h < at + 2) out.push('week');
  if (h - day.woke < 2.5) {
    const like = past.filter((x) => x.day.free === day.free), days = new Set(like.map((x) => x.day)), weighed = [...days].slice(-6).filter((d) => like.some((x) => x.day === d && x.o.want === 'weight' && x.o.trace && x.o.h - d.woke < 3)).length;
    if (weighed >= 4 && !did('weight')) out.push('weight');
    if (day.sleepNew && !did('sleep')) out.push('sleep');
  }
  if (person.food && day.meals.some((m) => (m.logged === undefined || m.logged > h - 0.01) && Math.abs(h - m.usual) < 1)) out.push('food');
  return out;
};
/** Counted: what this person used most at this part of their day, the last `keep` days like this, half the uses or more. */
const habit = (need: number, share: number, keep = 21): Rule => ({ day, h, past }) => {
  const p = part(h, day), from = past.filter((x) => x.o.trace && part(x.o.h, x.day) === p).slice(-keep), n = new Map<W, number>();
  for (const x of from) n.set(x.o.want, (n.get(x.o.want) ?? 0) + 1);
  return [...n].filter(([, k]) => k >= need && k / from.length >= share).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
};
const most: Rule = ({ past }) => { const n = new Map<W, number>(); for (const x of past) if (x.o.trace) n.set(x.o.want, (n.get(x.o.want) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1]).map((x) => x[0]); };
const gym: Rule = (s) => (s.gym && s.past.filter((x) => x.o.gym).length >= 3 ? ['week'] : []);
const then = (...rs: Rule[]): Rule => (s) => rs.flatMap((r) => r(s));
const H = habit(4, 0.5);
const RULES: [string, Rule][] = [
  ['stands still (week on top)', () => []], ['stands still, their most used on top', most], ['the clock, same for all', clock], ['what they use most at this hour', H],
  ['what is going on', now], ['going on, then habit', then(now, H)], ['habit, then going on', then(H, now)], ['going on, habit, most used', then(now, H, most)], ['  the same + at the gym', then(gym, now, H, most)],
];
/** `trade`: the needed one and the one on top change places; `sort`: all of them in order of how likely, which moves the others too */
interface Score { n: number; hit: number; early: number; en: number; late: number; ln: number; moved: number; idle: number; gone: number }
function play(p: Person, rule: Rule, sort = false, show = false): Score {
  const s: Score = { n: 0, hit: 0, early: 0, en: 0, late: 0, ln: 0, moved: 0, idle: 0, gone: 0 }, past: Seen['past'] = [], base = [...p.has], gone: { day: Day; woke: number }[] = [];
  let top: W = base[0], last = -9; const place = new Map<W, number>();
  p.days.forEach((true_, n) => {
    const today: Open[] = [], day = process.env.TRUTH ? true_ : known(true_, gone, p.watch);
    gone.push({ day: true_, woke: day.woke });
    for (const o of true_.opens) {
      const order = [...new Set([...rule({ day, past, today, h: o.h, gym: o.gym, person: p }), ...base])].filter((w) => p.has.includes(w));
      // the same picture for whoever comes back within ten minutes, unless something was logged meanwhile
      const t = n * 24 + o.h, still = t - last < 1 / 6 && !today.at(-1)?.trace, was = top; if (!still) top = order[0];
      const list = sort ? order : base.map((w) => (w === base[0] ? top : w === top ? base[0] : w)), at = list.indexOf(o.want), hit = o.want === top;
      s.n++; if (hit) s.hit++; if (n < 7) { s.en++; if (hit) s.early++; } if (n >= 28) { s.ln++; if (hit) s.late++; }
      if (top !== was) { s.moved++; if (!hit) s.idle++; }
      if (!hit && place.has(o.want) && place.get(o.want) !== at) s.gone++;
      list.forEach((w, i) => place.set(w, i));
      if (show && n >= 42 && n < 56) console.log(`${n - 41}`.padStart(3), `${Math.floor(o.h % 24)}`.padStart(2, '0') + ':' + `${Math.floor((o.h % 1) * 60)}`.padStart(2, '0'), (day.note ?? '').padEnd(5), top.padEnd(7), hit ? '=' : ' ', o.want.padEnd(7), o.why);
      last = t; today.push(o); past.push({ day, o });
    }
  });
  return s;
}
const sum = (xs: Score[]) => xs.reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k as keyof Score] + b[k as keyof Score]])) as unknown as Score);
function table(title: string, people: Person[]) {
  console.log(`\n${title}: ${people.length} people, ${(people.flatMap((p) => p.days).reduce((a, d) => a + d.opens.length, 0) / people.length / DAYS).toFixed(1)} openings a day. Of 100 openings:`);
  console.log(`${'the top spot holds'.padEnd(40)} right  week 1  after 4 w   changed  changed for nothing  wanted one not where it was`);
  const line = (name: string, xs: Score[]) => { const s = sum(xs), c = (a: number, b: number) => (100 * a / b).toFixed(0).padStart(4); console.log(name.padEnd(40), c(s.hit, s.n), c(s.early, s.en).padStart(8), c(s.late, s.ln).padStart(9), c(s.moved, s.n).padStart(11), c(s.idle, s.n).padStart(12), c(s.gone, s.n).padStart(16)); return xs; };
  for (const [name, rule] of RULES) line(name, people.map((p) => play(p, rule)));
  const best = RULES.at(-2)![1]; line('going on, habit, most used: ALL move', people.map((p) => play(p, best, true)));
  const a = people.map((p) => play(p, RULES[2][1])), b = people.map((p) => play(p, best)), c = people.map((p) => play(p, RULES[1][1]));
  console.log(`better than the clock for ${b.filter((x, i) => x.hit > a[i].hit).length}, than standing still with their most used for ${b.filter((x, i) => x.hit > c[i].hit).length} of ${people.length}`);
}
const N = Number(process.argv[2] ?? 150), FROM = Number(process.env.FROM ?? 0);
table('Strangers', Array.from({ length: N }, (_, i) => stranger(FROM + i)));
for (const [name, l] of Object.entries(LIVES)) {
  table(name, Array.from({ length: 30 }, (_, i) => live({ ...l, name }, FROM * 31 + i + 7)));
  if (process.env.WEEK) play(live({ ...l, name }, FROM * 31 + 7), RULES.at(-1)![1], false, true);
}
