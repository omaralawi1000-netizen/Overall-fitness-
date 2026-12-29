/**
 * Made-up people who train, sleep and eat for a while, with or without something that really matters for their lifts:
 * to count how often the patterns (src/progress/patterns.ts) are right and wrong. The numbers are in docs/patterns.md.
 */
import type { AnyRecord } from '../../src/engine/model';
import { addDays, weekdayOf } from '../../src/engine/time';
import { rng } from '../parse/gen/grammar';

export const TZ = 'Europe/Copenhagen';
/** always an hour ahead of UTC here: nobody made up travels or changes the clock */
const ms = (day: string, h: number) => Date.parse(`${day}T00:00:00+01:00`) + h * 3600_000;

export interface Person {
  seed: number;
  days?: number;
  /** what really does something, in percent of what they lift */
  real?: { /** an hour more sleep */ sleep?: number; /** oats before, against another meal */ oats?: number; /** 40 g more carbs before */ carbs?: number; /** trained the day before */ tired?: number };
  /** good and bad weeks: how far form swings by the week, in percent, and whether habits swing by the week too */
  swings?: number; habits?: boolean;
  /** a hard week takes sleep, food and form at once */
  hardWeeks?: boolean;
  /** share of nights the watch has, of workouts with the meal before them logged, and of days logged whole */
  nights?: number; meals?: number; whole?: number;
  /** `loose`: every set as many reps as they have in them, so the later ones drop. `steady`: the same top set for weeks, eight reps, and what a day does shows in the sets after it */
  sets?: 'loose' | 'steady';
  /** trains in the morning only this often, else at five; and how much better that goes */
  mornings?: number; morning?: number; /** only two sets of each in the morning */ hurry?: boolean;
  /** from this day on they have oats before every other workout */
  trying?: string;
}

const ROUTINES = [['bench-press', 'overhead-press', 'lateral-raise', 'triceps-pushdown'], ['barbell-row', 'lat-pulldown', 'barbell-curl', 'seated-cable-row'], ['back-squat', 'romanian-deadlift', 'leg-press', 'leg-curl']];
const DISHES: [name: string, kcal: number, carbs: number][] = [['Oats', 380, 62], ['Skyr', 190, 14], ['Rye bread with egg', 330, 34], ['Banana', 105, 27], ['Chicken and rice', 560, 66], ['Protein shake', 160, 6]];

export function live(p: Person, today: string): AnyRecord[] {
  const r = rng(p.seed * 7919).next, n = p.days ?? 400, out: AnyRecord[] = [], real = p.real ?? {};
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  let id = 0;
  const put = (kind: string, at: number, day: string, o: Record<string, unknown>, source = 'tap') => { const x = { id: `p${id++}`, v: 1, kind, at, day, tz: TZ, source, createdAt: at, updatedAt: at, rev: 1, ...o }; out.push(x as unknown as AnyRecord); return x.id; };
  out.push({ id: 'settings', v: 1, kind: 'settings', at: 0, tz: TZ, source: 'tap', createdAt: 0, updatedAt: 0, rev: 1, language: 'en', dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} } as unknown as AnyRecord);
  const base = 0.9 + 0.5 * r(), gain = 0.05 + 0.25 * r(), daysOf = [[1, 3, 5], [1, 2, 4, 6], [2, 4, 6], [1, 2, 4, 5]][Math.floor(r() * 4)];
  const kg: Record<string, number> = {}, own = Object.fromEntries(ROUTINES.flat().map((x) => [x, 40 + 60 * r()]));
  const nights = p.nights ?? 0.6, meals = p.meals ?? 0.6, whole = p.whole ?? 0.3, evening = r() < 0.6, caps = r() < 0.5;
  let form = 0, sleepy = 0, taste = 0, hard = 0, turn = 0, tried = 0, trainedBefore = false;
  for (let i = 0; i < n; i++) {
    const day = addDays(today, i - n + 1), wd = weekdayOf(day);
    if (wd === 1) {
      form = 0.6 * form + 0.8 * gauss() * (p.swings ?? 1);
      if (p.habits) { sleepy = 0.6 * sleepy + 0.8 * gauss() * 0.7; taste = 0.6 * taste + 0.8 * gauss(); }
      hard = p.hardWeeks && r() < 0.3 ? 1 : 0;
    }
    const slept = Math.max(4, Math.min(10, 7 + sleepy - hard + (wd === 0 || wd === 6 ? 0.5 : 0) + gauss() * 0.9)), trains = daysOf.includes(wd) && r() < 0.88;
    const up = 6.5 + r();
    if (r() < nights) put('sleep', ms(day, up), day, { start: ms(day, up - slept - 0.2), end: ms(day, up), minutes: Math.round(slept * 60), awakeMin: 12 }, 'watch');
    const early = p.mornings !== undefined && r() < p.mornings, hour = p.mornings !== undefined ? (early ? 9 + r() : 17 + r()) : evening ? (r() < 0.75 ? 17 + r() : 10 + r()) : r() < 0.6 ? 11 + r() : 16 + r(), log = r() < whole;
    const eat = (at: number, d: (typeof DISHES)[number], x: number, meal: string) => put('food', ms(day, at), day, { name: d[0], meal, dataSource: 'reference', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { kcal: Math.round(d[1] * x), carbs: Math.round(d[2] * x), protein: 20, fat: 8 } });
    let dish: (typeof DISHES)[number] | undefined, much = 1;
    if (trains) {
      const trying = p.trying !== undefined && day >= p.trying;
      if (trying) dish = r() < 0.85 === (tried++ % 2 === 0) ? DISHES[0] : DISHES[1 + Math.floor(r() * 5)];
      else dish = r() < 0.85 ? DISHES[Math.max(0, Math.min(5, Math.floor(r() * 6 + (p.habits ? taste : 0) + hard * 1.5)))] : undefined;
      much = 0.7 + 0.8 * r();
      if (dish && (r() < meals || log || trying)) eat(hour - 0.7 - 2 * r(), dish, much, 'snack');
    }
    if (log) { eat(7.6, DISHES[2], 1, 'breakfast'); eat(20.5, DISHES[4], 1 + r() * 2.5, 'dinner'); put('dayNote', ms(day, 22), day, { text: '', foodComplete: true }); }
    if (trains) {
      const feel = (early ? p.morning ?? 0 : 0) + form - hard * 2.5 + gauss() * 1.8 + (real.sleep ?? 0) * (slept - 7) + (real.oats ?? 0) * (dish === DISHES[0] ? 1 : 0) + ((real.carbs ?? 0) * (dish ? dish[2] * much - 35 : -35)) / 40 - (real.tired ?? 0) * (trainedBefore ? 1 : 0);
      const at = ms(day, hour), sid = put('session', at, day, { name: 'Push', state: 'finished', events: [], startedAt: at, endedAt: at + 3600_000, pausedMs: 0 });
      ROUTINES[turn++ % 3].forEach((x, order) => {
        // what the lift would be for one rep today, and the sets they do with the weight they are on
        const most = own[x] * base * (1 + (gain * i) / 365) * (1 + (feel + gauss() * 2) / 100), step = 2.5;
        kg[x] ??= Math.round((most * 0.76) / step) * step;
        let reps = Math.max(1, Math.floor((most / kg[x] - 1) * 30 + r()));
        if (caps) reps = Math.min(10, reps);
        const slot = put('slot', at, day, { sessionId: sid, exerciseId: x, order });
        const own_ = p.sets && [0, 1, 2, 3].slice(0, (p.hurry && early) || r() < 0.1 ? 2 : r() < 0.1 ? 4 : 3).map((k) => Math.max(1, Math.floor((most * (1 - 0.03 * k) * (1 + gauss() * 0.01) / kg[x] - 1) * 30 + r()))).map((q) => (p.sets === 'steady' ? Math.min(8, q) : q));
        if (own_) reps = own_[0];
        (own_ || [reps, Math.max(1, reps - 1), Math.max(1, reps - 1)]).forEach((q, k) => put('set', at + 60_000 * k, day, { sessionId: sid, slotId: slot, order: k, type: 'working', done: { kg: kg[x], reps: q, at: at + 60_000 * k } }));
        if (p.sets === 'steady' ? own_!.every((q) => q >= 8) : reps >= 10) kg[x] += step;
        else if (reps < 4) kg[x] = Math.max(step, kg[x] - step);
      });
    }
    trainedBefore = trains;
  }
  return out;
}
/** where everybody's `today` is */
export const END = '2026-12-10';
