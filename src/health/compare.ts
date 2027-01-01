/** Is the middle of one group of days really away from another's, or do days just differ this much? */
import { sum } from './sleep';

const mean = (xs: number[]) => sum(xs) / xs.length;
/** How many standard errors 95% takes with this few numbers (Student's t, to within 1% from 3 freedoms up). */
const spreads = (freedoms: number) => 1.96 + 2.5 / freedoms + 3 / freedoms ** 2;

/** The difference between two averages and how far off it can be. Both groups need two numbers or more. */
export function apart(a: number[], b: number[]): { by: number; margin: number } {
  const error = (xs: number[]) => sum(xs.map((x) => (x - mean(xs)) ** 2)) / (xs.length - 1) / xs.length;
  return { by: mean(a) - mean(b), margin: spreads(Math.min(a.length, b.length) - 1) * Math.sqrt(error(a) + error(b)) };
}

/**
 * The same, for days that come in periods: the difference inside each period, averaged, and how far off that can be judged
 * from how much the periods disagree. `steady`: no single period makes it, at least half the difference is left without any
 * one of them. Every period needs days of both kinds; at least two periods.
 */
export function withinPeriods(periods: [number[], number[]][]): { by: number; margin: number; steady: boolean } {
  const each = periods.map(([a, b]) => ({ by: mean(a) - mean(b), weight: (a.length * b.length) / (a.length + b.length) }));
  const average = (ps: typeof each) => sum(ps.map((p) => p.by * p.weight)) / sum(ps.map((p) => p.weight));
  const all = sum(each.map((p) => p.weight)), by = average(each), k = each.length;
  const error = Math.sqrt((sum(each.map((p) => (p.weight * (p.by - by)) ** 2)) * k) / (k - 1)) / all;
  const steady = each.every((p) => average(each.filter((q) => q !== p)) / by >= 0.5);
  return { by, margin: spreads(k - 1) * error, steady };
}
