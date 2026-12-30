import type { Bodyweight, GoalPlan } from './model';
import { addDays, dayKeyAt, diffDays } from './time';
import { byText } from './util';

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Live observations in day order. Historical Window entries recorded only a date.
 * Within that date a timed measurement takes precedence over one with unknown time. */
export function recordedWeighIns(weights: Bodyweight[], now: number, today: string, dayStart: number): (Bodyweight & { day: string })[] {
  return weights.flatMap((w) => {
    const day = w.day ?? dayKeyAt(w.at, w.tz, dayStart);
    return w.deleted || !Number.isFinite(w.kg) || w.kg <= 0 || day > today || (!w.dateOnly && w.at > now)
      ? [] : [{ ...w, day }];
  }).sort((a, b) => byText(a.day, b.day) || Number(!!b.dateOnly) - Number(!!a.dateOnly) ||
    (a.dateOnlyOrder ?? 0) - (b.dateOnlyOrder ?? 0) || a.at - b.at || a.updatedAt - b.updatedAt || byText(a.id, b.id));
}

/** Compare real moments across recording zones. A date-only observation has no clock time to compare. */
export function latestWeighIn(weights: Iterable<Bodyweight>): Bodyweight | undefined {
  let timed: Bodyweight | undefined, dateOnly: Bodyweight | undefined;
  for (const w of weights) {
    if (w.dateOnly) {
      if (!dateOnly || w.day! >= dateOnly.day!) dateOnly = w;
    } else if (!timed || w.at >= timed.at) timed = w;
  }
  return timed && (!dateOnly || timed.day! >= dateOnly.day!) ? timed : dateOnly;
}

/** the trusted weigh-in closest to a day, within 14 days of it */
export function nearestWeighIn(byDay: Map<string, Bodyweight>, day: string): Bodyweight | undefined {
  let best: [number, Bodyweight] | undefined;
  for (const [d, w] of byDay) { const gap = Math.abs(diffDays(d, day)); if (gap <= 14 && (!best || gap < best[0])) best = [gap, w]; }
  return best?.[1];
}

/** further from recent weight than a body changes between weigh-ins: more than 3 kg or 4 %, whichever is more */
const far = (kg: number, median: number) => Math.abs(kg - median) > Math.max(3, median * 0.04);

/**
 * Pick the latest plausible weigh-in per day. If same-day readings disagree by more than 1.5 kg, use recent
 * history to identify a plausible group. Without history, that day is too ambiguous to trust.
 * A single weigh-in far from that recent weight (more than 3 kg or 4 %, whichever is more) is odd too: a typo like 180 for
 * 80 must never become the latest weight or bend the trend (Codex, PR #73).
 */
export function trustedWeights(ws: (Bodyweight & { day: string })[]) {
  const days = new Map<string, Bodyweight[]>();
  for (const w of ws) {
    const group = days.get(w.day);
    if (group) group.push(w); else days.set(w.day, [w]);
  }
  const byDay = new Map<string, Bodyweight>(), latestByDay = new Map<string, Bodyweight>();
  const odd: Bodyweight[] = [];
  for (const [day, list] of days) {
    let lo = Infinity, hi = -Infinity;
    for (const w of list) { lo = Math.min(lo, w.kg); hi = Math.max(hi, w.kg); }
    const before: number[] = [];
    for (let i = 1; i <= 7; i++) {
      const prior = byDay.get(addDays(day, -i));
      if (prior) before.push(prior.kg);
    }
    before.sort((a, b) => a - b);
    const median = before.length ? before[Math.floor(before.length / 2)] : undefined;
    const disputed = hi - lo > 1.5;
    if (disputed && median === undefined) { odd.push(...list); continue; }
    const distance = (w: Bodyweight) => Math.abs(w.kg - (median ?? w.kg));
    const anchor = disputed ? list.reduce((a, b) => distance(a) <= distance(b) ? a : b) : undefined;
    // Keep a representative value for daily trends and the last plausible observation for "latest".
    for (const w of list) {
      if ((anchor && Math.abs(w.kg - anchor.kg) > 1.5) ||
        (median !== undefined && (disputed || before.length >= 2) && far(w.kg, median))) { odd.push(w); continue; }
      if (!byDay.has(day) || w === anchor) byDay.set(day, w);
      latestByDay.set(day, w);
    }
  }
  return { byDay, latestByDay, last: latestWeighIn(latestByDay.values()), odd };
}

/** least-squares slope in kg a day */
function slope(points: { x: number; y: number }[]): number {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  const num = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const den = points.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  return den ? num / den : 0;
}

export interface WeightTrend { kgPerWeek: number; days: number; from: string; to: string }
/** The weight trend over the last 28 days: it needs 6 days with a weigh-in, spread over at least 14 days. */
export function weightTrend(byDay: Map<string, Bodyweight>, today: string): WeightTrend | undefined {
  const recent = [...byDay.keys()].filter((d) => diffDays(today, d) < 28).sort();
  if (recent.length < 6 || diffDays(recent.at(-1)!, recent[0]) < 14) return undefined;
  const kgPerDay = slope(recent.map((d) => ({ x: diffDays(d, recent[0]), y: byDay.get(d)!.kg })));
  return { kgPerWeek: r1(kgPerDay * 7), days: recent.length, from: recent[0], to: recent.at(-1)! };
}

export type WeightGoalStatus = 'reached' | 'onPace' | 'behind' | 'ahead' | 'cantJudge' | 'missed';
/** How a weight goal is going, for the Coach and the goal page alike, so they can never disagree. */
export function judgeWeightGoal(g: Pick<GoalPlan, 'target' | 'start' | 'startDate' | 'by'>,
  o: { byDay: Map<string, Bodyweight>; last?: Bodyweight; trend?: WeightTrend; today: string }): { status: WeightGoalStatus; startKg?: number; reachedOn?: string; held?: boolean; neededKgPerWeek?: number } {
  const { byDay, last, trend, today } = o, target = g.target;
  if (target === undefined || !last) return { status: 'cantJudge' };
  // the direction comes from where the goal started, never from which side of the target the latest weight is on: a cut
  // that went past its target is reached, not "behind" (Codex, PR #73). No start and no weigh-in near the start date: can't judge.
  const startKg = g.start ?? nearestWeighIn(byDay, g.startDate)?.kg;
  if (startKg === undefined || startKg === target) return { status: 'cantJudge', ...(startKg !== undefined ? { startKg } : {}) };
  const losing = target < startKg;
  const reachedOn = [...byDay.keys()].sort().find((d) => {
    if (d < g.startDate || (g.by && d > g.by)) return false;
    const kg = byDay.get(d)!.kg;
    return losing ? kg <= target : kg >= target;
  });
  // Once there it stays reached through a normal day's swing (a kilo, or half the way when the way was short). Gained or lost
  // again, it is an open goal like any other that says when it was reached; one whose date has passed was reached in time, and stays so.
  const swing = Math.min(1, Math.abs(startKg - target) / 2), held = losing ? last.kg <= target + swing : last.kg >= target - swing;
  const was = reachedOn ? { reachedOn, held } : {};
  if (reachedOn && (held || (g.by && g.by < today))) return { status: 'reached', startKg, ...was };
  // A weigh-in taken before or after a deadline cannot stand in for what happened on that date.
  if (g.by && g.by <= today) return { status: g.by < today && byDay.has(g.by) ? 'missed' : 'cantJudge', startKg, ...was };
  if (!trend || !g.by || !last.day || last.day < g.startDate) return { status: 'cantJudge', startKg, ...was };
  const weeks = Math.max(diffDays(g.by, today), 1) / 7;
  const neededKgPerWeek = r1((target - last.kg) / weeks);
  // on pace within 0.1 kg a week; going the right way faster is "ahead", slower or the wrong way is "behind"
  const status = Math.abs(trend.kgPerWeek - neededKgPerWeek) <= 0.1 ? 'onPace' : (losing ? trend.kgPerWeek < neededKgPerWeek : trend.kgPerWeek > neededKgPerWeek) ? 'ahead' : 'behind';
  return { status, startKg, neededKgPerWeek, ...was };
}
