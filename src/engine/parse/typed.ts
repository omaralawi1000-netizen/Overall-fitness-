// What is typed in a box meant for one thing: a time of day, a date. (A whole sentence is index.ts's job.)
import { isDayKey } from '../time';
import type { Clock } from '../when';

const two = (n: number) => String(n).padStart(2, '0');

/** "17:30", "17.30", "1730" or "17"; undefined when it isn't a time of day. */
export function readClock(s: string): Clock | undefined {
  const m = /^\s*(\d{1,2})(?:\s*[:.]\s*(\d{2})|(\d{2}))?\s*$/.exec(s);
  if (!m) return undefined;
  const h = Number(m[1]), min = Number(m[2] ?? m[3] ?? 0);
  return h < 24 && min < 60 ? { h, min } : undefined;
}

/** A date as it is written here, day first: "1/3", "1.3.2027", "1/3 27". Without a year it is the next one to come. */
export function readDate(s: string, today: string): string | undefined {
  const m = /^\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.\s-]\s*(\d{4}|\d{2}))?\.?\s*$/.exec(s);
  if (!m) return undefined;
  const on = (y: number) => `${y}-${two(Number(m[2]))}-${two(Number(m[1]))}`, year = Number(today.slice(0, 4));
  const day = m[3] ? on(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : on(year) > today ? on(year) : on(year + 1);
  return isDayKey(day) ? day : undefined;
}
export const dateBox = (day: string) => `${Number(day.slice(8))}/${Number(day.slice(5, 7))} ${day.slice(0, 4)}`;
