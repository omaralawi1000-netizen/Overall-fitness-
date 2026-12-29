// Words the plain pages share: a clock time read from what was typed, a day in words, a set in words, and a refused
// change as a sentence. Nothing here draws or writes anything.
import type { ExerciseInfo } from '../../../engine/training';
import { settingsIn } from '../../../engine/log';
import type { AnyRecord, SetDone } from '../../../engine/model';
import type { Clock } from '../../../engine/when';
import { diffDays, weekdayOf } from '../../../engine/time';
import { fmtNum, kgToDisplay, mToDisplay, type DistanceUnit, type WeightUnit } from '../../../engine/units';
import { setWords } from '../../../progress/words';
import { APP_LANG } from '../../lang';

export const lang = APP_LANG;
export const L = (en: string, da: string) => (lang === 'da' ? da : en);
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export { dateBox, readClock, readDate } from '../../../engine/parse/typed';
const two = (n: number) => String(n).padStart(2, '0');
export const clockText = (c: Clock) => `${two(c.h)}:${two(c.min)}`;
export const lengthText = (min: number) => (min < 60 ? `${Math.round(min)} min` : `${Math.floor(Math.round(min) / 60)} ${L('h', 't')} ${Math.round(min) % 60} min`);

export const WEEKDAYS = lang === 'da' ? ['Søndag', 'Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag'] : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = lang === 'da' ? ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'] : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dateText = (day: string) => `${Number(day.slice(8))}${L('', '.')} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const LONG_MONTHS = lang === 'da' ? ['Januar', 'Februar', 'Marts', 'April', 'Maj', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'December'] : ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthText = (month: string) => `${LONG_MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
export function dayText(day: string, today: string): string {
  const n = diffDays(today, day);
  const word = n === 0 ? L('Today', 'I dag') : n === 1 ? L('Yesterday', 'I går') : n === -1 ? L('Tomorrow', 'I morgen') : WEEKDAYS[weekdayOf(day)];
  return `${word}, ${dateText(day)}`;
}

export const loadText = (kg: number, unit: WeightUnit) => `${fmtNum(kgToDisplay(kg, unit), lang, 2)} ${unit}`;
export const distanceUnit = (records: AnyRecord[]): DistanceUnit => settingsIn(records)?.units.distance ?? 'km';
export const farText = (m: number, unit: DistanceUnit) => `${fmtNum(mToDisplay(m, unit), lang, 2)} ${unit}`;
export const setText = (x: Pick<ExerciseInfo, 'logType'>, d: Omit<SetDone, 'at'> | undefined, unit: WeightUnit, far: DistanceUnit = 'km') => setWords(x, d, { lang, unit, far });

const WHY: Record<string, [string, string]> = {
  badDay: ['That day isn’t right.', 'Den dag er ikke rigtig.'], badTime: ['Write the time like 17:30.', 'Skriv tiden som 17:30.'],
  future: ['That hasn’t happened yet.', 'Det er ikke sket endnu.'], badNumber: ['That number can’t be right.', 'Det tal kan ikke passe.'],
  empty: ['Fill in at least one number.', 'Skriv mindst ét tal.'], missing: ['That one is gone.', 'Den findes ikke mere.'], same: ['Nothing changed.', 'Intet er ændret.'],
  open: ['That workout is still running. Finish it first.', 'Den træning kører stadig. Afslut den først.'],
  measure: ['That exercise is counted another way.', 'Den øvelse tælles på en anden måde.'], unknownExercise: ['That exercise isn’t in the list.', 'Den øvelse er ikke på listen.'],
  name: ['Give it a name.', 'Giv den et navn.'], noName: ['Give it a name.', 'Giv den et navn.'],
  taken: ['That day already has a workout.', 'Den dag har allerede en træning.'], past: ['That day has passed.', 'Den dag er forbi.'], done: ['It’s already done.', 'Den er allerede lavet.'],
  nothing: ['There’s nothing on that day.', 'Der er intet den dag.'], already: ['It’s already like that.', 'Sådan er det allerede.'], rotation: ['Your plan has no fixed days. Change its order instead.', 'Din plan har ingen faste dage. Skift rækkefølgen i stedet.'],
  paused: ['That day is in a break. End the break first.', 'Den dag er i en pause. Slut pausen først.'], notPlanned: ['It isn’t planned that day.', 'Den er ikke planlagt den dag.'],
  builtIn: ['That one comes with the app and can’t be deleted.', 'Den følger med appen og kan ikke slettes.'], inUse: ['It’s in the workout you have open.', 'Den er i den træning, du har åben.'],
  hasHistory: ['You’ve logged sets with it, so how it’s counted can’t change.', 'Du har logget sæt med den, så målingen kan ikke skiftes.'], exists: ['That name is already used.', 'Det navn er allerede brugt.'],
  text: ['Write what the goal is.', 'Skriv hvad målet er.'], target: ['The goal needs a number.', 'Målet skal have et tal.'], reps: ['Write how many reps.', 'Skriv hvor mange gentagelser.'],
  exercise: ['Choose the exercise.', 'Vælg øvelsen.'], date: ['The date has to be after today.', 'Datoen skal være efter i dag.'],
};
export const whyText = (why: string) => { const w = WHY[why]; return w ? L(w[0], w[1]) : L('That can’t be done.', 'Det kan ikke lade sig gøre.'); };
