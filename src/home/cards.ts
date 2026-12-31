/**
 * What stands above the pill after a swipe up: the week as five sessions, and the widgets (sleep, weight, calories,
 * steps, cardio), each with the page it opens into. Plain data, every word and number ready to draw (src/home/today.ts
 * reads the day). Missing is unknown: a night, a day of food or a day of steps nobody has is a gap, never a zero.
 */
import type { HealthDay } from '../engine/model';
import { addDays, diffDays } from '../engine/time';
import { weightTrend } from '../engine/bodyweight';
import type { PlannedItem } from '../engine/week';
import { sleepingHeart } from '../health/heart';
import { live } from '../health/sleep';
import { stepsNow } from '../health/steps';
import { average, foodByDay } from '../food/totals';
import { goalView, goalWeight } from '../progress/goals';
import type { Practice, Workout } from '../progress/read';
import { HEALTH_GOALS } from './numbers';
import type { Press } from './moments';
import { LATE, cap, clockAt, dayName, itemName, kilos, lengthOf, mean, nextSession, nightly, num, NUMBERS, onDay, planOn, routineLine, sessionsOf, shortDate, span, sportWord, weekCount, weekday, type Day } from './today';
import { NEAR_NIGHT } from './say';
import { usualMinutes, usualPractice } from './usual';

/** The training figures (src/native/home/page/figs.js). */
export type Figure = 'push' | 'pull' | 'legs' | 'upper' | 'full' | 'rest' | 'run' | 'bike' | 'wrestle' | 'row' | 'move';
export interface WeekRow {
  fig: Figure; name: string;
  /** under the figure: "Today", "Thu", or its time when the one before it is on the same day */
  day: string;
  state: 'done' | 'now' | 'next';
  /** in the open list: the day and what it is, and at the right a time */
  sub: string; right: string;
  /** the day it is on, and how long it took or usually takes ('' when nobody knows) */
  on: string; long: string;
}
export interface Week { t: string; say: string[]; /** what comes next, when the first of `say` begins with how much is done: for a page that has that number already */ then?: string; rows: WeekRow[]; /** instead of the rows, when there are none, and where a tap on it goes then */ none: string; go?: Press }

export type CardKey = 'sleep' | 'weight' | 'food' | 'move' | 'heart';
export const CARDS: CardKey[] = ['sleep', 'weight', 'food', 'move', 'heart'];
export interface Card {
  /** its name, the value and one line about it */
  t: string; v: string; s: string;
  fig: 'bars' | 'line';
  /** bars: seven days, null for a day without a number. Line: its points, with `x` from 0 to 1. */
  d: (number | null)[]; x?: number[];
  /** bars: what stands over each on the open page. Line: over its first point. */
  top: string[];
  /** bars: the seven days. Line: its first and its last day. */
  foot: string[];
  /** the sentence at the top while it is open, longest first */
  say: string[];
  /** up to three facts */
  rows: [string, string][];
  /** nothing to read in it yet: a tap goes to where the first one is put in, not to an empty page */
  go?: Press;
}

// ── the week ───────────────────────────────────────────────

const SPORT: Partial<Record<string, Figure>> = { wrestling: 'wrestle', run: 'run', walk: 'run', hike: 'run', stairs: 'run', cycle: 'bike', row: 'row' };
const PART: Record<string, 'push' | 'pull' | 'legs' | undefined> = { chest: 'push', shoulders: 'push', triceps: 'push', back: 'pull', lats: 'pull', traps: 'pull', biceps: 'pull', forearms: 'pull', quads: 'legs', hamstrings: 'legs', glutes: 'legs', calves: 'legs', adductors: 'legs', abductors: 'legs' };
const SAYS: ['push' | 'pull' | 'legs' | 'upper', RegExp][] = [['push', /\bpush\b/i], ['pull', /\bpull\b/i], ['legs', /\b(legs?|lower|ben|underkrop)\b/i], ['upper', /\b(upper|overkrop)\b/i]];
/** The figure of a routine: by its name when that says it, else by the muscles its exercises train first. */
export function figureOf(d: Day, name: string, exercises: string[]): Figure {
  const said = SAYS.find(([, word]) => word.test(name));
  if (said) return said[0];
  const parts = exercises.flatMap((id) => PART[d.t.info(id).muscles[0]] ?? []), share = (p: string) => parts.filter((x) => x === p).length / parts.length;
  if (!parts.length) return 'full';
  for (const p of ['push', 'pull', 'legs'] as const) if (share(p) >= 0.6) return p;
  return share('legs') === 0 ? 'upper' : 'full';
}
export const dayShort = (d: Day, day: string) => (day === d.cal ? d.L('Today', 'I dag') : weekday(d, day).slice(0, 3));
const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(', ');

/** The last thing done, today, and what comes: five in all, fewer when less is known. */
export function week(d: Day): Week {
  const { L } = d, t = L('Your week', 'Din uge');
  type Row = Omit<WeekRow, 'day'> & { time?: string };
  const long = (min?: number | null) => (min ? lengthOf(d, min) : '');
  const lifted = (w: Workout, state: Row['state'] = 'done'): Row => ({ on: w.day, fig: figureOf(d, w.name, w.lifts.map((l) => l.exerciseId)), name: w.name.trim() || L('Workout', 'Træning'), state, sub: join(cap(dayName(d, w.day)), long(w.minutes.value)), right: '', long: long(w.minutes.value) });
  const practised = (p: Practice): Row => ({ on: p.day, fig: SPORT[p.type] ?? 'move', name: p.name ?? sportWord(d, p.type), state: 'done', sub: join(cap(dayName(d, p.day)), long(p.minutes.value)), right: '', long: long(p.minutes.value) });
  const planned = (i: PlannedItem, state: Row['state']): Row => ({ on: i.day, fig: i.routine ? figureOf(d, i.routine.name, i.routine.items.map((x) => x.exerciseId)) : SPORT[i.sport!] ?? 'move', name: itemName(d, i), state,
    sub: join(cap(dayName(d, i.day)), i.routine ? routineLine(d, i.routine) : usualFor(d, i)), right: i.time ?? '', long: long(i.routine ? usualMinutes(d.t, i.routine.id) : usualPractice(d.t, i.sport!)), ...(i.time ? { time: i.time } : {}) });

  const from = addDays(d.key, -14), recent = (day: string) => day >= from && day < d.key;
  const before: Row[] = [...d.t.workouts.filter((w) => recent(w.day)).map((w) => ({ at: w.at, row: lifted(w) })), ...d.t.practices.filter((p) => recent(p.day) && p.sport && !p.partOf).map((p) => ({ at: p.startAt ?? 0, row: practised(p) }))]
    .sort((a, b) => (a.row.on === b.row.on ? a.at - b.at : a.row.on < b.row.on ? -1 : 1)).map((x) => x.row);
  const mine = sessionsOf(d), first = mine.find((s) => !s.done);
  const today: Row[] = mine.map((s) => (s.workout ? lifted(s.workout) : s.practice ? practised(s.practice) : planned(s.item!, s === first ? 'now' : 'next')));
  const plan = planOn(d, d.key), any = d.plan.some((p) => p.items.length);
  if (!today.length && (plan.pause || plan.free === 'rest' || plan.items.length) && any) today.push({ on: d.key, fig: 'rest', name: plan.pause ? L('A break', 'Pause') : L('Rest day', 'Hviledag'), state: 'now', sub: cap(dayName(d, d.key)), right: '', long: '' });
  const ahead: Row[] = d.plan.filter((p) => p.day > d.key).flatMap((p) => p.items).filter((i) => i.state === 'planned').map((i) => planned(i, 'next'));
  // a day with much in it never pushes off what comes: the first things done today make room for it
  if (ahead.length && today.length > 4) today.splice(0, Math.min(today.length - 4, today.filter((r) => r.state === 'done').length));
  // one that is done, then today, then what comes; with less ahead, more of what is done
  const last = before.length && today.length < 4 ? 1 : 0, shown = ahead.slice(0, Math.max(0, 5 - today.length - last)), more = Math.max(last, 5 - today.length - shown.length);
  const rows = [...(more > 0 ? before.slice(-more) : []), ...today, ...shown].slice(0, 5);
  const list = rows.map(({ time, ...r }, i) => ({ ...r, day: i && rows[i - 1].on === r.on && time ? time : dayShort(d, r.on) }));

  const count = weekCount(d), done = Number(count.n), of = d.plan.filter((p) => d.t.weekOf(p.day) === d.t.weekOf(d.key)).flatMap((p) => p.items).filter((i) => i.state !== 'off').length;
  const next = nextSession(d), then = next ? L(`${itemName(d, next)} ${onDay(d, next.day)}${next.time && dayName(d, next.day) === L('today', 'i dag') ? ` at ${next.time}` : ''}.`, `${itemName(d, next)} ${onDay(d, next.day)}.`) : '';
  const words = (n: number) => NUMBERS[d.lang][n] ?? String(n);
  // "today at 18:30" only while that is still to come
  const open = !first ? '' : !first.timed ? (d.real < LATE ? L(`${first.name} today.`, `${first.name} i dag.`) : L(`${first.name} is still open.`, `${first.name} mangler stadig.`))
    : d.real < first.at ? L(`${first.name} today at ${clockAt(first.at)}.`, `${first.name} i dag kl. ${clockAt(first.at)}.`) : L(`${first.name} ${d.real < first.end ? 'since' : 'was at'} ${clockAt(first.at)}.`, `${first.name} ${d.real < first.end ? 'siden' : 'var'} kl. ${clockAt(first.at)}.`);
  const head = plan.pause ? L('Your plan waits until you’re back.', 'Din plan venter, til du er tilbage.') : open ? open
    : of >= done && of ? L(`${words(done)} of ${words(of).toLowerCase()} done this week.`, `${words(done)} af ${words(of).toLowerCase()} klaret i denne uge.`) : done ? L(`${words(done)} done this week.`, `${words(done)} klaret i denne uge.`) : '';
  const say = [`${head} ${then}`.trim(), head || then].filter(Boolean);
  return { t, rows: list, ...(!plan.pause && !open && done ? { then } : {}), say: say.length ? [...new Set(say)] : [L('Your workouts and sports show up here.', 'Dine træninger og sportsdage vises her.')], none: L('Pick a program and your week shows here', 'Vælg et program, så står din uge her'), ...(list.length ? {} : { go: { act: 'open', tab: 'train' } }) };
}
const usualFor = (d: Day, i: PlannedItem) => { const min = usualPractice(d.t, i.sport!); return min ? lengthOf(d, min) : undefined; };

// ── the widgets ────────────────────────────────────────────

const last7 = (d: Day) => [6, 5, 4, 3, 2, 1, 0].map((n) => addDays(d.key, -n));
const letters = (d: Day) => last7(d).map((x) => weekday(d, x)[0]);
/** The day the home is on, the way it is said after midnight: "today", "yesterday". */
const late = (d: Day) => d.cal !== d.key;
const line = (days: string[]) => { const span = Math.max(1, diffDays(days.at(-1)!, days[0])); return days.map((x) => (days.length === 1 ? 1 : diffDays(x, days[0]) / span)); };
const signed = (d: Day, by: number, one: string) => d.L(by > 0 ? `Up ${one}` : `Down ${one}`, by > 0 ? `${one} op` : `${one} ned`);

function sleep(home: Day): Card {
  const d = nightly(home), { L } = d, ln = d.sleep.lastNight, normal = d.sleep.normal, byDay = new Map(d.nights.map((n) => [n.day, n.minutes])), days = last7(d);
  const min = days.map((x) => byDay.get(x) ?? null), base = { t: L('Sleep', 'Søvn'), fig: 'bars' as const, d: min, foot: letters(d), top: min.map((m) => (m === null ? '' : span(m))) };
  const bed = normal?.bed === undefined ? undefined : normal.bed < 720 ? normal.bed + 1440 : normal.bed;
  const usual: [string, string][] = normal ? [[L('A usual night', 'En normal nat'), lengthOf(d, normal.minutes)]] : [];
  if (ln.state !== 'known') {
    // what the watch did get is always said: a piece of the night, or only a nap
    const any = d.nights.length > 0, got = ln.state === 'partial' ? ln.recordedMin : ln.state === 'missing' ? ln.napMin : undefined;
    return { ...base, ...(any || got ? {} : { go: { act: 'open', tab: 'health' } }), v: ln.state === 'notYet' && any ? L('Not in yet', 'Ikke inde') : ln.state === 'conflict' ? L('Not sure', 'Usikkert') : got ? lengthOf(d, got) : L('No night', 'Ingen nat'), s: got ? (ln.state === 'partial' ? L('at least, last night', 'mindst, i nat') : L('a nap', 'en lur')) : normal ? L(`Usually ${lengthOf(d, normal.minutes)}`, `Normalt ${lengthOf(d, normal.minutes)}`) : any ? L('last night', 'i nat') : L('from your watch yet', 'fra dit ur endnu'),
      say: [!any && !got ? L('Sleep with your watch on and your nights show here.', 'Sov med uret på, så står dine nætter her.') : ln.state === 'notYet' ? (home.key === d.key ? L('Last night isn’t in from your watch yet.', 'Nattens søvn mangler endnu fra uret.') : L('This night isn’t in from your watch yet.', 'Denne nat mangler endnu fra uret.')) : ln.state === 'partial' ? L(`Your watch got ${lengthOf(d, ln.recordedMin)} of last night. There may be more.`, `Dit ur fik ${lengthOf(d, ln.recordedMin)} af natten. Der kan være mere.`)
        : ln.state === 'conflict' ? L(`Two sources don’t agree on last night: ${ln.minutes.map((m) => lengthOf(d, m)).join(' or ')}.`, `To kilder er ikke enige om natten: ${ln.minutes.map((m) => lengthOf(d, m)).join(' eller ')}.`) : got ? L(`You slept ${lengthOf(d, got)} in the day. Your watch has no night.`, `Du sov ${lengthOf(d, got)} om dagen. Dit ur har ingen nat.`) : L('Your watch has no sleep from last night.', 'Dit ur har ingen søvn fra i nat.')],
      rows: [...(bed !== undefined ? [[L('Usually asleep', 'Sover normalt'), clockAt(bed / 60)] as [string, string]] : []), ...(normal?.wake !== undefined ? [[L('Usually awake', 'Vågner normalt'), clockAt(normal.wake / 60)] as [string, string]] : [])] };
  }
  const n = ln.night, by = normal ? n.minutes - normal.minutes : 0, start = n.start !== undefined && !n.napsInside ? d.hourOf(n.start) + 24 : undefined, end = n.end !== undefined && !n.napsInside ? d.hourOf(n.end) : undefined;
  const late2 = start !== undefined && bed !== undefined ? Math.round(start * 60 - bed) : 0, woke = end !== undefined && normal?.wake !== undefined ? Math.round(end * 60 - normal.wake) : 0;
  const mins = (m: number) => lengthOf(d, Math.round(m / 5) * 5);
  // more than usual, and still the shortest of the week (or the other way round): the sentence says both, or the bars would seem to say it isn't so
  const week = min.flatMap((m) => (m === null ? [] : [m])), least = week.length >= 5 && week.filter((m) => m <= n.minutes).length === 1, most = week.length >= 5 && week.filter((m) => m >= n.minutes).length === 1;
  const say = normal && by >= NEAR_NIGHT && least ? L('More than usual, but your shortest in a week.', 'Mere end normalt, men din korteste i en uge.') : normal && by <= -NEAR_NIGHT && most ? L('Less than usual, but your longest in a week.', 'Mindre end normalt, men din længste i en uge.') : !normal ? (start !== undefined && end !== undefined ? L(`You slept from ${clockAt(start)} to ${clockAt(end)}.`, `Du sov fra ${clockAt(start)} til ${clockAt(end)}.`) : L('A few more nights and you’ll see your usual.', 'Et par nætter mere, så kan du se dit normale.'))
    : by >= NEAR_NIGHT && late2 <= -20 ? L(`You fell asleep ${mins(-late2)} earlier than usual.`, `Du sov ${mins(-late2)} tidligere end normalt.`) : by <= -NEAR_NIGHT && late2 >= 20 ? L(`You fell asleep ${mins(late2)} later than usual.`, `Du sov ${mins(late2)} senere end normalt.`)
      : by >= NEAR_NIGHT && woke >= 20 ? L(`You slept in ${mins(woke)} longer than usual.`, `Du sov ${mins(woke)} længere om morgenen.`) : by <= -NEAR_NIGHT && woke <= -20 ? L(`You were up ${mins(-woke)} earlier than usual.`, `Du var oppe ${mins(-woke)} tidligere end normalt.`)
        : Math.abs(by) < NEAR_NIGHT ? L('A normal night for you.', 'En normal nat for dig.') : by > 0 ? L('A longer night than usual.', 'En længere nat end normalt.') : L('A shorter night than usual.', 'En kortere nat end normalt.');
  return { ...base, v: lengthOf(d, n.minutes), s: !normal ? L('last night', 'i nat') : Math.abs(by) < NEAR_NIGHT ? L('Your usual night', 'Som normalt') : L(`${lengthOf(d, Math.round(Math.abs(by) / 5) * 5)} ${by > 0 ? 'more' : 'less'} than usual`, `${lengthOf(d, Math.round(Math.abs(by) / 5) * 5)} ${by > 0 ? 'mere' : 'mindre'} end normalt`), say: [say],
    rows: [...(start !== undefined ? [[L('Fell asleep', 'Faldt i søvn'), clockAt(start)] as [string, string]] : []), ...(end !== undefined ? [[L('Woke up', 'Vågnede'), clockAt(end)] as [string, string]] : []), ...usual] };
}

/** The goal weight, and whether he has got there: from the side he came from, so a cut that went past its number is reached and never "1 kg to go". */
export function weightGoal(d: Day): { kg: number; reached: boolean } | undefined {
  const goal = goalWeight(d.t), days = [...d.t.weights.keys()].filter((x) => x <= d.key).sort(), at = days.length ? d.t.weights.get(days.at(-1)!)!.kg : undefined; if (!goal) return undefined;
  if (at === undefined || Math.abs(at - goal.kg) < 0.05) return { kg: goal.kg, reached: at !== undefined };
  const view = goal.card && goalView(d.t, goal.card, d.key), start = view?.start;
  // a number without a start (old Aven's setting): the last time he was on the other side of it is where he came from
  const from = goal.card ? start : days.map((x) => d.t.weights.get(x)!.kg).reverse().find((kg) => (kg - goal.kg) * (at - goal.kg) < 0);
  return { kg: goal.kg, reached: from !== undefined && (from - goal.kg) * (at - goal.kg) < 0 };
}
function weight(d: Day): Card {
  const { L } = d, days = [...d.t.weights.keys()].filter((x) => x <= d.key && diffDays(d.key, x) < 28).sort(), kg = (x: string) => d.t.weights.get(x)!.kg, base = { t: L('Weight', 'Vægt'), fig: 'line' as const };
  const goal = weightGoal(d), target = goal?.kg, reached = !!goal?.reached;
  const goalRow: [string, string][] = target ? [[L('Your goal', 'Dit mål'), `${kilos(d, target)} ${d.unit}`]] : [];
  if (!days.length) {
    const older = [...d.t.weights.keys()].filter((x) => x <= d.key).sort().at(-1);
    return { ...base, ...(older ? {} : { go: { act: 'weigh' } }), v: older ? `${kilos(d, kg(older))} ${d.unit}` : L('No weight', 'Ingen vægt'), s: older ? cap(onDay(d, older)) : L('Add your first', 'Skriv din første'), d: [], x: [], top: [''], foot: ['', ''], say: [older ? L('No weigh-ins in the last four weeks.', 'Ingen vejninger de sidste fire uger.') : L('Weigh in now and then and your line shows here.', 'Vej dig en gang imellem, så står din kurve her.')], rows: goalRow };
  }
  const now = days.at(-1)!, trend = weightTrend(d.t.weights, d.key), rate = trend?.kgPerWeek ?? 0, change = kilos(d, Math.abs(rate)), still = Math.abs(rate) < 0.1, u = d.unit;
  const toGoal = target === undefined ? 0 : target - kg(now), share = Math.abs(rate) / kg(now), arrived = reached || (target !== undefined && Math.abs(toGoal) < 0.3), weeks = rate ? toGoal / rate : 0;
  const pace = !trend || target === undefined || arrived ? '' : still ? L('Your weight is standing still.', 'Din vægt står stille.') : toGoal * rate < 0 ? L('That’s away from your goal.', 'Det er væk fra dit mål.') : share > 0.01 ? L('That’s quick.', 'Det går hurtigt.') : share >= 0.002 ? L('That’s a good pace.', 'Det er et godt tempo.') : L('Slow, but the right way.', 'Langsomt, men den rigtige vej.');
  const fact = !trend ? (days.length < 2 && d.t.weights.size < 12 ? L('Weigh in again and you’ll see where it’s going.', 'Vej dig igen, så ser du, hvor det går hen.') : days.length >= 6 ? L('Two weeks of weigh-ins and you’ll see your pace.', 'To uger med vejninger, så ser du dit tempo.')
      : d.t.weights.size >= 12 ? L('Too few weigh-ins lately to see your pace.', 'For få vejninger på det sidste til at se dit tempo.') : L('A few more weigh-ins and you’ll see your pace.', 'Et par vejninger mere, så ser du dit tempo.'))
    : still ? (pace ? '' : L('Your weight is holding steady.', 'Din vægt holder sig stabil.')) : rate < 0 ? L(`You’re losing ${change} ${u} a week.`, `Du taber ${change} ${u} om ugen.`) : L(`You’re gaining ${change} ${u} a week.`, `Du tager ${change} ${u} på om ugen.`);
  const first = days[0], ago = diffDays(d.key, first), eta = Math.round(weeks);
  return { ...base, v: `${kilos(d, kg(now))} ${u}`, s: reached ? L('Goal reached', 'Mål nået') : arrived ? L('You’re at your goal', 'Du er ved dit mål') : trend ? (still ? L('Steady', 'Stabil') : L(`${rate < 0 ? 'Down' : 'Up'} ${change} a week`, `${change} ${rate < 0 ? 'ned' : 'op'} om ugen`)) : now === d.key ? L('today', 'i dag') : onDay(d, now),
    d: days.map(kg), x: line(days), top: [kilos(d, kg(first))], foot: days.length > 1 ? [cap(ago < 7 ? dayName(d, first) : shortDate(d, first)), cap(dayName(d, now))] : ['', ''], say: reached ? [L(`You’ve reached your goal of ${kilos(d, target!)} ${u}.`, `Du har nået dit mål på ${kilos(d, target!)} ${u}.`)] : [`${fact} ${pace}`.trim(), fact || pace],
    rows: [...(days.length > 1 ? [[ago >= 25 ? L('Four weeks ago', 'For fire uger siden') : cap(onDay(d, first)), `${kilos(d, kg(first))} ${u}`] as [string, string]] : []), ...goalRow, ...(weeks > 0 && weeks <= 52 && !still && !arrived && trend ? [[L('At this pace', 'I det her tempo'), eta < 1 ? L('under a week', 'under en uge') : L(`about ${eta} week${eta === 1 ? '' : 's'}`, `ca. ${eta} uge${eta === 1 ? '' : 'r'}`)] as [string, string]] : [[L('Weigh-ins, four weeks', 'Vejninger, fire uger'), num(d, days.length)] as [string, string]])] };
}

function food(d: Day): Card {
  const { L } = d, by = foodByDay(d.records, d.dayStart, addDays(d.key, -7), d.key), days = last7(d), kcal = days.map((x) => { const v = by.get(x)?.sum.kcal; return v === undefined ? null : Math.round(v); });
  const least = !!by.get(d.key)?.missing.includes('kcal'), now = kcal[6] ?? (d.fed && !least ? 0 : null), goal = d.kcalGoal && Math.round(d.kcalGoal), on = weekday(d, d.key), left = goal && now !== null ? goal - now : 0;
  const before = [1, 2, 3, 4, 5, 6, 7].flatMap((n) => by.get(addDays(d.key, -n)) ?? []), avg = average(before, 'kcal'), off = goal && avg ? avg.value - goal : 0;
  const v = now === null ? (late(d) ? L('Not logged', 'Ikke logget') : L('Nothing yet', 'Intet endnu')) : late(d) || !goal ? num(d, now) : left >= 0 ? L(`${num(d, left)} left`, `${num(d, left)} igen`) : L(`${num(d, -left)} over`, `${num(d, -left)} over`);
  const s = late(d) ? L(`eaten on ${on}`, `spist ${onDay(d, d.key)}`) : goal ? L(`of ${num(d, goal)} today`, `af ${num(d, goal)} i dag`) : now === null ? L('logged today', 'logget i dag') : L('eaten so far', 'spist indtil nu');
  const say = !avg || avg.days < 3 ? L('Log a few days and you’ll see how you eat.', 'Log et par dage, så ser du, hvordan du spiser.')
    : !goal ? L(`About ${num(d, avg.value)} a day on the days you logged.`, `Cirka ${num(d, avg.value)} om dagen på de dage, du loggede.`)
      : Math.abs(off) <= goal * 0.07 ? L('You’ve been close to your goal on the days you logged.', 'Du har ligget tæt på dit mål på de dage, du loggede.')
        : L(`About ${num(d, Math.abs(Math.round(off / 10) * 10))} ${off < 0 ? 'under' : 'over'} your goal on the days you logged.`, `Cirka ${num(d, Math.abs(Math.round(off / 10) * 10))} ${off < 0 ? 'under' : 'over'} dit mål på de dage, du loggede.`);
  return { t: L('Calories', 'Kalorier'), ...(by.size || d.foods.length ? {} : { go: { act: 'open', tab: 'food' } }), v, s, fig: 'bars', d: kcal, foot: letters(d), top: kcal.map((x) => (x === null ? '' : num(d, x))), say: [say],
    rows: [...(now !== null ? [[late(d) ? L(`Eaten on ${on}`, `Spist ${onDay(d, d.key)}`) : L('Eaten today', 'Spist i dag'), least ? L(`at least ${num(d, now)}`, `mindst ${num(d, now)}`) : num(d, now)] as [string, string]] : []), ...(goal ? [[L('Your goal', 'Dit mål'), num(d, goal)] as [string, string]] : []),
      ...(avg ? [[L(`Average, ${avg.days} logged day${avg.days === 1 ? '' : 's'}`, `Snit, ${avg.days} ${avg.days === 1 ? 'logget dag' : 'loggede dage'}`), num(d, avg.value)] as [string, string]] : [])] };
}

function move(d: Day): Card {
  const { L } = d, all = stepsNow(d.records, { today: d.key, now: d.now, tz: d.tz }), newest = all.days.filter((x) => x.day < d.key).sort((a, b) => (a.day < b.day ? -1 : 1)).at(-1), by = new Map(all.days.map((x) => [x.day, x.steps])), goal = HEALTH_GOALS.steps, now = all.today ?? null, on = weekday(d, d.key);
  const steps = last7(d).map((x) => (x === d.key ? now : by.get(x) ?? null)), known = steps.slice(0, 6).filter((x): x is number => x !== null), left = now === null ? 0 : goal - now, walk = Math.max(5, Math.round(left / 110 / 5) * 5);
  const metres = live<HealthDay>(d.records, 'healthDay').filter((h) => h.day === d.key && h.distanceM).sort((a, b) => b.updatedAt - a.updatedAt)[0]?.distanceM, miles = d.settings?.units.distance === 'mi';
  const base = { t: L('Steps', 'Skridt'), fig: 'bars' as const, d: steps, foot: letters(d), top: steps.map((x) => (x === null ? '' : num(d, x))) };
  const say = now === null ? (known.length ? L('Today’s steps aren’t in from your watch yet.', 'Dagens skridt er ikke kommet fra uret endnu.') : newest ? L(`No steps from your watch since ${dayName(d, newest.day)}.`, `Ingen skridt fra dit ur siden ${dayName(d, newest.day)}.`) : L('Steps from your watch show up here.', 'Skridt fra dit ur vises her.'))
    : late(d) ? (left > 0 ? L(`${on} ended ${num(d, left)} steps under your goal.`, `${on} endte ${num(d, left)} skridt under målet.`) : L(`You reached your goal on ${on}.`, `Du nåede dit mål ${onDay(d, d.key)}.`))
      : left <= 0 ? L('You’ve reached your goal today.', 'Du har nået dit mål i dag.')
        // nobody is sent for a walk at bedtime
        : d.real >= LATE ? L(`${num(d, left)} steps short of your goal today.`, `${num(d, left)} skridt fra målet i dag.`) : left <= 4000 ? L(`A ${walk} minute walk gets you to your goal.`, `En gåtur på ${walk} minutter får dig i mål.`) : L(`${num(d, left)} steps to go today.`, `${num(d, left)} skridt igen i dag.`);
  return { ...base, ...(all.days.length || now !== null ? {} : { go: { act: 'open', tab: 'health' } }), v: now === null ? L('No steps', 'Ingen skridt') : num(d, now), s: now === null ? (known.length ? L('today, so far', 'i dag indtil nu') : L('from your watch yet', 'fra dit ur endnu')) : late(d) ? L(`on ${on}`, onDay(d, d.key)) : L(`Goal ${num(d, goal)}`, `Mål ${num(d, goal)}`), say: [say],
    rows: [...(steps[5] !== null ? [[cap(dayName(d, addDays(d.key, -1))), num(d, steps[5])] as [string, string]] : []), ...(known.length > 1 ? [[L(`Average, ${known.length} days`, `Snit, ${known.length} dage`), num(d, Math.round(mean(known)))] as [string, string]] : []),
      ...(metres ? [[late(d) ? L(`Walked on ${on}`, `Gået ${onDay(d, d.key)}`) : L('Walked today', 'Gået i dag'), miles ? `${num(d, metres / 1609.34, 1)} mi` : `${num(d, metres / 1000, 1)} km`] as [string, string]] : [])] };
}

function heart(d: Day): Card {
  const { L } = d, from = addDays(d.key, -84), rows = live<HealthDay>(d.records, 'healthDay').filter((h) => h.day && h.day > from && h.day <= d.key).sort((a, b) => (a.day === b.day ? a.updatedAt - b.updatedAt : a.day! < b.day! ? -1 : 1));
  const of = (k: 'vo2max' | 'restHr') => [...new Map(rows.flatMap((h) => (h[k] ? [[h.day!, h[k]] as [string, number]] : [])))];
  const fit = of('vo2max'), rest = of('restHr'), asleep = sleepingHeart(d.t).nights.filter((n) => n.day > from).map((n) => [n.day, n.bpm] as [string, number]);
  const beats = rest.length ? rest : asleep, vo2 = fit.length > 0, list = vo2 ? fit : beats, base = { t: L('Cardio', 'Kondition'), fig: 'line' as const };
  const wk = d.t.weekOf(d.key), sport = d.t.practices.filter((p) => p.sport && !p.partOf), week = sport.filter((p) => d.t.weekOf(p.day) === wk).length, month = sport.filter((p) => diffDays(d.key, p.day) < 28).length;
  const due = d.plan.filter((p) => d.t.weekOf(p.day) === wk).flatMap((p) => p.items).filter((i) => i.sport && i.state !== 'off').length;
  const sportRow: [string, string][] = due || week ? [[L('Sport this week', 'Sport i denne uge'), due >= week && due ? L(`${week} of ${due} done`, `${week} af ${due} klaret`) : num(d, week)]] : [];
  const sports = month ? L(`${month} sport session${month === 1 ? '' : 's'} in four weeks.`, `${month} gang${month === 1 ? '' : 'e'} sport på fire uger.`) : '';
  if (!list.length) return { ...base, go: { act: 'open', tab: 'health' }, v: L('No data', 'Ingen data'), s: L('from your watch yet', 'fra dit ur endnu'), d: [], x: [], top: [''], foot: ['', ''], say: [sports ? L(`You’ve done ${sports}`, `Du har dyrket ${sports}`) : L('Your fitness shows up here from your watch.', 'Din kondition fra uret vises her.')], rows: sportRow };
  const [start, was] = list[0], [end, now] = list.at(-1)!, digits = vo2 && Math.abs(now - was) < 1 ? 1 : 0, by = Number((now - was).toFixed(digits)), long = diffDays(end, start) >= 14, since = shortDate(d, start), unit = vo2 ? '' : L(' bpm', ' slag');
  const good = vo2 ? by > 0 : by < 0, name = vo2 ? L('Fitness', 'Kondital') : L('Resting heart rate', 'Hvilepuls');
  const fact = !long || !by ? L(vo2 ? 'Your fitness is holding steady.' : 'Your resting heart rate is steady.', vo2 ? 'Din kondition holder sig stabil.' : 'Din hvilepuls er stabil.') : vo2 ? (good ? L('Your fitness is going up.', 'Din kondition er på vej op.') : L('Your fitness is down a little.', 'Din kondition er faldet lidt.')) : good ? L('Your resting heart rate is coming down.', 'Din hvilepuls er på vej ned.') : L('Your resting heart rate is up a little.', 'Din hvilepuls er steget lidt.');
  return { ...base, v: vo2 ? L(`Fitness ${num(d, now)}`, `Kondital ${num(d, now)}`) : `${num(d, now)}${unit}`, s: !long ? (vo2 ? L('from your watch', 'fra dit ur') : L('at rest', 'i hvile')) : by ? L(`${signed(d, by, num(d, Math.abs(by), digits))} since ${since}`, `${signed(d, by, num(d, Math.abs(by), digits))} siden ${since}`) : L(`Steady since ${since}`, `Stabil siden ${since}`),
    d: list.map((x) => x[1]), x: line(list.map((x) => x[0])), top: [num(d, was, digits)], foot: [since, cap(dayName(d, end))], say: [`${fact} ${sports}`.trim(), fact],
    rows: [...(long ? [[cap(onDay(d, start)), `${num(d, was, digits)}${unit}`] as [string, string]] : []), ...(vo2 && beats.length ? [[L('Resting heart rate', 'Hvilepuls'), num(d, beats.at(-1)![1])] as [string, string]] : [[name, `${num(d, now, digits)}${unit}`] as [string, string]]), ...sportRow] };
}

export const cards = (d: Day): Record<CardKey, Card> => ({ sleep: sleep(d), weight: weight(d), food: food(d), move: move(d), heart: heart(d) });
