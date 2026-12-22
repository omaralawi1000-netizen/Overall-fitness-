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
