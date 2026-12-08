/**
 * The test Thursday the home's rules are replayed on (tests/home/story.test.ts) and the feel test runs on in the app: a
 * normal day of Omar's kind, made up. Times are minutes from a Monday 00:00 (story.ts); Thursday is day 3.
 */
import type { Facts } from './story';

export const T = (d: number, h: number, m = 0) => d * 1440 + h * 60 + m;
export const THU = 3;
export const FRI = 4;

export const breakfast = { slot: 'breakfast' as const, at: 6 * 60 + 45, timesIn14Days: 12,
  meal: { name: { en: 'Skyr bowl', da: 'Skyrskål' }, portion: { en: '1 bowl', da: '1 skål' }, protein: 38 } };
export const lunch = { slot: 'lunch' as const, at: 12 * 60, timesIn14Days: 9,
  meal: { name: { en: 'Chicken wrap', da: 'Kyllingewrap' }, portion: { en: '1 wrap', da: '1 wrap' }, protein: 42 } };
export const dinner = { slot: 'dinner' as const, at: 19 * 60 + 30, confirmed: true, timesIn14Days: 3,
  meal: { name: { en: 'Chicken and rice', da: 'Kylling og ris' }, portion: { en: '350 g', da: '350 g' }, protein: 45 } };
export const skyr = { name: { en: 'Skyr', da: 'Skyr' }, portion: { en: '1 cup', da: '1 bæger' }, protein: 33 };

export const pull = (d: number, extra: Partial<Facts['sessions'][number]> = {}) => ({
  id: `pull-${d}`, name: { en: 'Pull', da: 'Pull' }, at: T(d, 15, 20), minutes: 55, exercises: 5,
  key: { lift: { en: 'Rows', da: 'Roning' }, kg: 64, reps: 8, why: { en: 'You had reps left | on rows last week.', da: 'Du havde reps tilbage | på roning i sidste uge.' } },
  ...extra,
});

/** A normal Thursday: work 07:00-14:30, Pull 15:20, bed 23:30, alarm 06:30, work again Friday at 07:00. */
export function thursday(now: number, over: Partial<Facts> = {}): Facts {
  return {
    now, dataDays: 40,
    fixed: [
      { start: T(THU, 7), end: T(THU, 14, 30), label: { en: 'Work', da: 'Arbejde' }, busy: true },
      { start: T(FRI, 7), end: T(FRI, 14, 30), label: { en: 'Work', da: 'Arbejde' }, busy: true },
    ],
    sessions: [pull(THU), { ...pull(FRI + 1), id: 'legs', name: { en: 'Legs', da: 'Ben' }, at: T(FRI + 1, 11) }],
    food: { proteinGoal: 160, proteinLogged: 0, usual: [breakfast, lunch, dinner], extras: [skyr], logged: [], skipped: [], unknown: [] },
    sleep: { lastWake: T(THU, 6, 20), bedtime: T(THU, 23, 30), lastNightMin: 7 * 60 + 25, usualMin: 7 * 60 + 20, nights: 30, alarm: { at: T(FRI, 6, 30), inMin: T(FRI, 6, 30) - now } },
    seen: {}, visit: 'v1',
    ...over,
  };
}
