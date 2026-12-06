import type { Bodyweight } from './model';
import { dayKeyAt } from './time';

/** Live observations in day order. Historical Window entries recorded only a date.
 * Within that date a timed measurement takes precedence over one with unknown time. */
export function recordedWeighIns(weights: Bodyweight[], now: number, today: string, dayStart: number): (Bodyweight & { day: string })[] {
  return weights.flatMap((w) => {
    const day = w.day ?? dayKeyAt(w.at, w.tz, dayStart);
    return w.deleted || !Number.isFinite(w.kg) || w.kg <= 0 || day > today || (!w.dateOnly && w.at > now)
      ? [] : [{ ...w, day }];
  }).sort((a, b) => a.day.localeCompare(b.day) || Number(!!b.dateOnly) - Number(!!a.dateOnly) ||
    (a.dateOnlyOrder ?? 0) - (b.dateOnlyOrder ?? 0) || a.at - b.at || a.updatedAt - b.updatedAt || a.id.localeCompare(b.id));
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
