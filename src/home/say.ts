/**
 * The sentences that come round nearly every day: protein reached, after lunch, after dinner, before a practice, a normal
 * night. Read as a month they were one sentence each, thirteen times over (23 Dec 2026). So each has a few, all of them
 * true, and none says again what the big number beside it says. They take turns by what has happened (days, practices,
 * workouts), never by chance: the same day always says the same.
 */
import { diffDays } from '../engine/time';
import type { Practice } from '../progress/read';
import { cap, clockAt, low, NUMBERS, num, weekday, type Day, type Session } from './today';
import { slotOf, type Slot } from './usual';

export const turn = <T>(n: number, xs: T[]): T => xs[n % xs.length];
export const dayNumber = (d: Day) => diffDays(d.key, '2020-01-01');
const word = (d: Day, n: number) => low(NUMBERS[d.lang][n] ?? String(n));
export const slotName = (d: Day, s: Slot) => d.L({ breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' }, { breakfast: 'Morgenmad', lunch: 'Frokost', dinner: 'Aftensmad', snack: 'Snack' })[s];
/** The training of today in one line; and when its usual time is long gone. */
export const isToday = (d: Day, s: Session, running = false) => (s.timed && !running ? d.L(`${cap(s.text)} is at ${clockAt(s.at)}.`, `${cap(s.text)} er kl. ${clockAt(s.at)}.`) : d.L(`Today is ${s.text}.`, `I dag er det ${s.text}.`));
export const stillTime = (d: Day, s: Session) => d.L(`There’s still time for ${s.text}.`, `Der er stadig tid til ${s.text}.`);
export const howWas = (d: Day, s: Session) => d.L(`How was ${s.text}?`, `Hvordan gik ${s.text}?`);
export const notLogged = (d: Day, s: Slot) => d.L(`${slotName(d, s)} isn’t logged yet.`, `${slotName(d, s)} er ikke logget endnu.`);
/** The meal that comes before a training: with its hour, where it has one and there is room, and without. */
export const mealFirst = (d: Day, m: Slot, s: Session): string[] => {
  const eat = d.L(`Have ${low(slotName(d, m))} and you’re ready for ${s.text}`, `Spis ${low(slotName(d, m))}, så er du klar til ${s.text}`);
  return [s.timed && d.real < s.at ? `${eat} ${d.L('at', 'kl.')} ${clockAt(s.at)}.` : '', `${eat}.`];
};
const theMeal = (d: Day, s: Slot) => d.L(slotName(d, s), { breakfast: 'Morgenmaden', lunch: 'Frokosten', dinner: 'Aftensmaden', snack: 'Snacks' }[s]);

/** This near the goal it is reached for all that matters: 1 g to go never sounds like a miss. */
export const CLOSE = 5;

/** The protein goal is reached: a run of days when there is one worth telling, else what made it. */
export function proteinMet(d: Day): string[] {
  const { L } = d, goal = Math.round(d.goal!), plain = L('You hit your protein today.', 'Du nåede dit protein i dag.');
  // grams per meal on every day; a day with a food without a protein number has no sum
  const meals = new Map<string, Map<Slot, number>>(), unknown = new Set<string>();
  for (const { food, day } of d.foods) {
    if (day > d.key) continue;
    const by = meals.get(day) ?? new Map<Slot, number>(), s = slotOf(food);
    meals.set(day, by.set(s, (by.get(s) ?? 0) + (food.nutrients.protein ?? 0)));
    if (food.nutrients.protein === undefined) unknown.add(day);
  }
  const days = [...meals.keys()].sort().reverse(), had = (day: string) => (unknown.has(day) && day !== d.key ? undefined : [...meals.get(day)!.values()].reduce((a, b) => a + b, 0));
  const met = (day: string) => Math.round(had(day) ?? -1) >= goal;
  let run = 1;
  while (days[run] && diffDays(d.key, days[run]) === run && met(days[run])) run++;
  if (run === 7 || run === 14) return [run === 7 ? L('A whole week on your protein goal.', 'En hel uge på dit proteinmål.') : L('Two whole weeks on your protein goal.', 'To hele uger på dit proteinmål.'), plain];
  if (run === 3 || run === 5 || (run > 14 && run % 7 === 0)) return [L(`That’s ${word(d, run)} days in a row on your protein goal.`, `Det er ${word(d, run)} dage i træk på dit proteinmål.`), plain];
  // only days with dinner in them count as missed: half a day in the log says nothing
  const last = days.filter((x) => x < d.key && meals.get(x)!.has('dinner')).slice(0, 3);
  if (last.length === 3 && diffDays(d.key, last[2]) <= 7 && last.every((x) => (had(x) ?? goal) < goal - CLOSE)) return [L('Back on your protein goal.', 'Tilbage på dit proteinmål.'), plain];
  const ways = (day: string): string[] => {
    const [most, second] = [...meals.get(day)!].sort((a, b) => b[1] - a[1]), over = Math.round(had(day) ?? goal) - goal;
    return [plain, ...(most && most[0] !== 'snack' && most[1] >= (second?.[1] ?? 0) + 8 ? [L(`${slotName(d, most[0])} did the most, ${Math.round(most[1])} g.`, `${theMeal(d, most[0])} gav mest, ${Math.round(most[1])} g.`)] : []),
      L('That’s your protein for today.', 'Så er dit protein i hus for i dag.'), ...(over >= 10 ? [L(`Protein goal met, with ${over} g to spare.`, `Proteinmålet er nået, med ${over} g i overskud.`)] : [])];
  };
  // from the first day on, so today knows what was said last and never says it again
  let said = '';
  days.filter(met).reverse().forEach((x, i) => { said = turn(i, ways(x).filter((w) => w !== said)); });
  return [said || plain, plain];
}

/** Lunch is in and there is training to come. */
export function afterLunch(d: Day, next: Session, at: string, g: number, left: number): string[] {
  const { L } = d, plain = next.timed ? L(`That’s lunch. Next up is ${next.text} at ${at}.`, `Det var frokosten. Næste er ${next.text} kl. ${at}.`) : L(`That’s lunch. Next up is ${next.text}.`, `Det var frokosten. Næste er ${next.text}.`);
  return [turn(dayNumber(d), [plain, ...(g ? [L(`Lunch gave you ${g} g. Next up is ${next.text}.`, `Frokosten gav dig ${g} g. Næste er ${next.text}.`)] : []),
    ...(d.meals.dinner && d.meals.dinner.protein >= left - CLOSE ? [L('That’s lunch. Dinner covers the rest.', 'Det var frokosten. Aftensmaden klarer resten.')] : [])]), plain];
}

/** Lunch is in, no training to come, and the usual dinner is known. */
export function lunchThenDinner(d: Day, g: number, left: number): string[] {
  const { L } = d, that = L('That’s lunch.', 'Det var frokosten.'), short = left - d.meals.dinner!.protein, gave = g ? [gaveYou(d, 'lunch', g)] : [];
  if (short <= CLOSE) return [turn(dayNumber(d), [L(`${that} Dinner covers the rest.`, `${that} Aftensmaden klarer resten.`), ...gave])];
  const bigger = L(`${that} Make dinner a bigger one.`, `${that} Spis lidt mere til aften.`);
  return [turn(dayNumber(d), [bigger, ...(short <= 25 ? [L(`Your usual dinner leaves ${short} g. A snack covers it.`, `Din faste aftensmad mangler ${short} g. En snack klarer det.`)] : []), ...gave]), bigger];
}

/** Dinner is in and some protein is left: what would cover it, when something would. The number has the grams already. */
export function afterDinner(d: Day, left: number, usualLeft: number | undefined): string[] {
  const { L } = d, that = L('That’s dinner.', 'Det var aftensmaden.'), snack = d.meals.snack;
  const had = snack && d.foods.some((f) => f.day === d.key && f.food.name.toLowerCase() === snack.name.en.toLowerCase());
  const small = L(`${that} A snack covers the rest.`, `${that} En snack klarer resten.`), grams = L(`${that} ${left} g of protein to go.`, `${that} ${left} g protein mangler.`);
  if (snack && !had && snack.protein >= left) return [`${that} ${L(`${snack.name.en} covers the rest.`, `${snack.name.da} klarer resten.`)}`, small];
  if (left > 25) return [grams];
  return [turn(dayNumber(d), [small, ...(usualLeft !== undefined && left <= usualLeft - 8 ? [L(`${that} Closer than most days.`, `${that} Tættere på end de fleste dage.`)] : left <= d.goal! * 0.12 ? [L(`${that} Almost there on protein.`, `${that} Du er næsten i mål med protein.`)] : [])]), small];
}

export const activityOf = (d: Day, p: Practice) => { const r = d.records.find((x) => x.id === p.ids[0]); return r?.kind === 'activity' ? r : undefined; };
const farOf = (d: Day, m: number) => (d.settings?.units.distance === 'mi' ? `${num(d, m / 1609.34, 1)} mi` : `${num(d, m / 1000, 1)} km`);
/** How many of this sport in the month of that day, up to and with it. */
const nth = (d: Day, type: string, before: Practice[]) => before.filter((p) => p.type === type && p.day.slice(0, 7) === d.key.slice(0, 7)).length + 1;

/** Further than any before it, or quicker than every one of about its length. */
function isBest(d: Day, p: Practice, m: number, before: Practice[]): boolean {
  const runs = before.flatMap((x) => { const far = activityOf(d, x)?.distanceM; return far ? [{ far, min: x.minutes.value }] : []; }), min = p.minutes.value;
  if (!runs.length) return false;
  const alike = runs.filter((x) => Math.abs(x.far - m) <= m * 0.1 && x.min);
  return runs.every((x) => x.far < m) || (!!min && alike.length > 0 && alike.every((x) => x.min! / x.far > min / m));
}

/** A practice is done and logged. The number is how long it took. A best is Train's to tell, distance and all, so then this stays plain. */
export function afterPractice(d: Day, s: Session): string[] {
  const { L } = d, p = s.practice!, plain = L(`That’s ${s.text} done for today.`, `${s.text === low(s.name) ? s.name : s.text[0].toUpperCase() + s.text.slice(1)} er klaret for i dag.`);
  const before = d.t.practices.filter((x) => x.type === p.type && x.day < d.key), n = nth(d, p.type, before), m = activityOf(d, p)?.distanceM;
  if (m && isBest(d, p, m, before)) return [plain];
  return [turn(before.length, [plain, ...(m ? [L(`${farOf(d, m)}, and done for today.`, `${farOf(d, m)}, og klaret for i dag.`)] : []), ...(n >= 3 ? [L(`That makes ${word(d, n)} this month.`, `Det er nummer ${word(d, n)} i denne måned.`)] : [])]), plain];
}

/** Before a practice. How long it takes and when it starts stand in the pill, how long until then is the number. */
export function beforePractice(d: Day, s: Session, start: string, dinner: string | undefined): string[] {
  const { L } = d, type = s.item!.sport!, head = L(`${s.name} at ${start}.`, `${s.name} kl. ${start}.`), before = d.t.practices.filter((p) => p.type === type && p.day < d.key), last = before.at(-1);
  const was = last && diffDays(d.key, last.day) < 7 ? activityOf(d, last) : undefined, how = was?.intensity;
  const n = nth(d, type, before), on = last && weekday(d, last.day);
  const more = [
    ...(how === 3 ? [L(`${on}’s was a hard one.`, `Den i ${low(on!)}s var hård.`)] : how === 1 ? [L(`${on}’s was an easy one.`, `Den i ${low(on!)}s var let.`)] : []),
    ...(was?.distanceM ? [L(`${on}’s was ${farOf(d, was.distanceM)}.`, `Den i ${low(on!)}s var ${farOf(d, was.distanceM)}.`)] : []),
    ...(n >= 3 ? [L(`Number ${word(d, n)} this month.`, `Nummer ${word(d, n)} i denne måned.`)] : []),
    ...(dinner ? [L(`Dinner is around ${dinner}.`, `Aftensmad cirka ${dinner}.`)] : []),
  ];
  return more.length ? [`${head} ${turn(before.length, more)}`, head] : [head];
}

/** So many minutes from the usual and it is a night like most, wherever that is said: "a normal night" once stood over "20 min more than usual" (OnePlus, 27 Dec). */
export const NEAR_NIGHT = 20;
export const usualNight = (d: Day) => turn(dayNumber(d), [d.L('About as much as you usually sleep.', 'Omtrent som du plejer at sove.'), d.L('You slept as usual.', 'Du sov, som du plejer.'), d.L('A normal night for you.', 'En normal nat for dig.')]);

/** Food was logged on a day without a full record, by someone who doesn't log every meal: what is there, not what is missing. */
export const gaveYou = (d: Day, s: Slot, g: number) => d.L(`${slotName(d, s)} gave you ${num(d, g)} g of protein.`, `${theMeal(d, s)} gav dig ${num(d, g)} g protein.`);
