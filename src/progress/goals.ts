/**
 * Goals with a number and a pace. A goal is a memory card the Coach reads too (`MemoryCard.goal`), so a goal set in words
 * keeps its words and can get its number later. Three kinds have a number: a body weight, a lift, and so many sessions a
 * week. Pure functions: a view of how it's going, and the change to save as one action with Undo.
 */
import type { ActionInput } from '../engine/engine';
import type { GoalPlan, MemoryCard, Settings } from '../engine/model';
import type { NewRecord } from '../engine/plan';
import { judgeWeightGoal, nearestWeighIn, weightTrend } from '../engine/bodyweight';
import { epley } from '../engine/training';
import { addDays, dateWords, diffDays } from '../engine/time';
import { newId } from '../engine/util';
import { liftSessions, liftStatus } from './lifts';
import { planned } from './planned';
import { bodyKg, measureOf, score, weekEnd, type DoneSet, type Measure, type Training } from './read';
import { byText } from '../engine/util';

/**
 * reached: really done. ready: the estimate says it's there, go and try it. onPace, ahead, behind: against its date.
 * stuck, down: the lift itself. early: too soon to say. noDate: moving, with no date to hold it against. datePassed.
 * cantJudge: not enough to go on (`why` says what is missing).
 */
export type GoalPace = 'done' | 'dropped' | 'reached' | 'ready' | 'onPace' | 'ahead' | 'behind' | 'stuck' | 'down' | 'early' | 'noDate' | 'datePassed' | 'cantJudge';
export type GoalWhy = 'noNumber' | 'noStart' | 'noWeighIn' | 'fewWeighIns' | 'newGoal' | 'neverDone' | 'fewSessions' | 'break' | 'highReps' | 'notMoving' | 'daysGone' | 'paused';

export interface GoalView {
  id: string;
  text: string;
  kind: 'weight' | 'lift' | 'weekly' | 'words';
  exerciseId?: string;
  /** what start, now and target are in. A lift is in kilos at the goal's own reps; a bodyweight lift in reps. */
  unit?: 'kg' | 'reps' | 'sec' | 'm' | 'sessions';
  start?: number;
  now?: number;
  target?: number;
  /** the reps (or for a weighted lift, the reps the kilos are for) and the load the reps are for */
  reps?: number;
  load?: number;
  /** `now` is worked out from other sets, not lifted */
  estimated?: boolean;
  /** 0 to 100, from start to target */
  percent?: number;
  by?: string;
  daysLeft?: number;
  /** change a week now, and what it takes from here to make the date */
  perWeek?: number;
  neededPerWeek?: number;
  /** the day it gets there at this rate; absent when that is too far off to mean anything */
  eta?: string;
  /** the first day it was there; a weight can have moved away again since, and then `pace` isn't reached */
  reachedOn?: string;
  /** weekly goals: finished weeks that got there, of how many since it was set */
  weeksHit?: { hit: number; of: number };
  pace: GoalPace;
  why?: GoalWhy;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
/** A new weight goal isn't judged in its first two weeks: the trend is still mostly from before it. */
const NEW_DAYS = 14;

/** Goals open on a day (today by default), oldest first, also one closed since. Every goal there ever was with `all`. */
export function goalCards(t: Training, o: { all?: boolean; asOf?: string } = {}): MemoryCard[] {
  const day = o.asOf ?? t.today;
  return t.records.filter((r): r is MemoryCard => r.kind === 'memory' && !r.deleted && r.topic === 'goal' &&
    (o.all || ((!r.goal?.status || (!!r.goal.endedOn && r.goal.endedOn > day)) && r.validFrom <= day && !(r.validUntil && r.validUntil < day))))
    .sort((a, b) => byText(a.goal?.startDate ?? a.validFrom, b.goal?.startDate ?? b.validFrom) || a.createdAt - b.createdAt);
}

const percentOf = (start: number | undefined, now: number | undefined, target: number) =>
  (start === undefined || now === undefined || start === target ? undefined : Math.round(Math.min(1, Math.max(0, (now - start) / (target - start))) * 100));

/** The middle of the slopes between sessions at least 5 days apart: one great or awful day can't bend it. */
function ratePerWeek(points: { day: string; v: number }[]): number | undefined {
  const slopes: number[] = [];
  points.forEach((a, i) => points.slice(i + 1).forEach((b) => { const d = diffDays(b.day, a.day); if (d >= 5) slopes.push(((b.v - a.v) / d) * 7); }));
  if (!slopes.length) return undefined;
  slopes.sort((a, b) => a - b);
  const m = slopes.length >> 1;
  return slopes.length % 2 ? slopes[m] : (slopes[m - 1] + slopes[m]) / 2;
}

// ── lifts ────────────────────────────────────────────────

/** What a set is worth in the goal's own unit: kilos at the goal's reps, or reps at the goal's load. */
function worth(t: Training, m: Measure, s: DoneSet, g: Pick<GoalPlan, 'target' | 'reps'>): number {
  if (m === 'time') return s.durationSec ?? 0;
  if (m === 'distance') return s.distanceM ?? 0;
  const reps = g.reps ?? 1;
  if (m === 'weight') return s.kg && s.reps && s.reps <= Math.max(12, reps) ? epley(s.kg, s.reps) / epley(1, reps) : 0;
  if (!s.reps) return 0;
  const load = g.target ?? 0;
  if (m === 'assisted' && s.kg === undefined) return 0;
  if ((s.kg ?? 0) === load) return s.reps;
  return Math.max(0, (score(m, s, bodyKg(t)) / Math.max(1, bodyKg(t) + (m === 'assisted' ? -load : load)) - 1) * 30);
}
/** Did this set really do it? */
function does(m: Measure, s: DoneSet, g: Pick<GoalPlan, 'target' | 'reps'>): boolean {
  const target = g.target ?? 0, reps = g.reps ?? 1;
  if (m === 'time') return (s.durationSec ?? 0) >= target;
  if (m === 'distance') return (s.distanceM ?? 0) >= target;
  if ((s.reps ?? 0) < reps) return false;
  return m === 'assisted' ? s.kg !== undefined && s.kg <= target : (s.kg ?? 0) >= target;
}
const best = (t: Training, m: Measure, sets: DoneSet[], g: Pick<GoalPlan, 'target' | 'reps'>) => Math.max(0, ...sets.map((s) => worth(t, m, s, g)));

/** A weighted lift is measured in kilos, and an assisted one by its help, even before either was ever written down. */
const goalMeasure = (t: Training, exerciseId: string): Measure => {
  const { logType } = t.info(exerciseId);
  return logType === 'weightReps' ? 'weight' : logType === 'assisted' ? 'assisted' : measureOf(t, exerciseId);
};

function liftGoal(t: Training, base: GoalView, g: GoalPlan, exerciseId: string, asOf: string): GoalView {
  const m = goalMeasure(t, exerciseId);
  const loaded = m === 'weight', byReps = m === 'reps' || m === 'assisted';
  const target = byReps ? g.reps ?? 1 : g.target!;
  const v: GoalView = { ...base, kind: 'lift', exerciseId, unit: loaded ? 'kg' : m === 'time' ? 'sec' : m === 'distance' ? 'm' : 'reps', target, ...(loaded ? { reps: g.reps ?? 1 } : {}), ...(byReps ? { load: g.target ?? 0 } : {}) };
  const all = liftSessions(t, exerciseId, asOf);
  const before = all.filter((x) => x.day <= g.startDate && diffDays(g.startDate, x.day) <= 42);
  // the start is stored as an estimated one-rep max for a weighted lift (as old Aven saved it), else in the goal's unit
  const start = g.start !== undefined ? (loaded ? g.start / epley(1, g.reps ?? 1) : g.start) : best(t, m, (before.length ? before : all.filter((x) => x.day > g.startDate).slice(0, 1)).flatMap((x) => x.sets), g) || undefined;
  if (start !== undefined) v.start = r1(start);
  const hit = all.find((x) => x.day >= g.startDate && x.sets.some((s) => does(m, s, g)));
  if (hit) return { ...v, now: target, percent: 100, reachedOn: hit.day, pace: 'reached' };
  const status = liftStatus(t, exerciseId, asOf);
  const points = status.sessions.map((x) => ({ day: x.day, v: best(t, m, x.sets, g) })).filter((p) => p.v > 0);
  const last = points.slice(-3);
  if (last.length) {
    v.now = r1(Math.max(...last.map((p) => p.v)));
    v.estimated = loaded || byReps;
    // stronger than the goal when it was set (it can be a way back to it): there is no road from there to here to measure
    const pct = v.now >= target ? 100 : (v.start ?? 0) < target ? percentOf(v.start, v.now, target) : undefined;
    if (pct !== undefined) v.percent = Math.min(99, pct);
  }
  const now = v.now ?? 0;
  if (status.trend === 'none') return { ...v, pace: 'cantJudge', why: 'neverDone' };
  if (now >= target && !(g.by && g.by < asOf)) return { ...v, pace: 'ready' };
  if (g.by && g.by < asOf) return { ...v, pace: 'datePassed' };
  if (status.trend === 'away' || status.trend === 'back') return { ...v, pace: 'cantJudge', why: 'break' };
  if (!last.length) return { ...v, pace: 'cantJudge', why: 'highReps' };
  if (status.trend === 'early') return { ...v, pace: 'early', why: 'fewSessions' };
  const rate = points.length >= 4 ? ratePerWeek(points) : undefined;
  if (rate === undefined) return { ...v, pace: 'early', why: 'fewSessions' };
  v.perWeek = r2(rate);
  if (g.by) v.neededPerWeek = r2((target - now) / (Math.max(1, diffDays(g.by, asOf)) / 7));
  if (rate > 0 && (target - now) / rate <= 26) v.eta = addDays(asOf, Math.ceil(((target - now) / rate) * 7));
  if (status.trend === 'down') return { ...v, pace: 'down' };
  if (status.trend === 'stuck') return { ...v, pace: 'stuck' };
  if (!g.by) return rate > 0 ? { ...v, pace: 'noDate' } : { ...v, pace: 'noDate', why: 'notMoving' };
  const need = (target - now) / (Math.max(1, diffDays(g.by, asOf)) / 7);
  return { ...v, pace: rate >= need * 1.3 ? 'ahead' : rate >= need * 0.75 ? 'onPace' : 'behind' };
}

// ── body weight ──────────────────────────────────────────

function weightGoal(t: Training, base: GoalView, g: GoalPlan, asOf: string): GoalView {
  const byDay = new Map([...t.weights].filter(([d]) => d <= asOf));
  const last = asOf === t.today ? t.weight : [...byDay].sort((a, b) => byText(a[0], b[0])).at(-1)?.[1];
  const trend = weightTrend(byDay, asOf);
  const j = judgeWeightGoal(g, { byDay, last, trend, today: asOf }), target = g.target!, there = j.status === 'reached' && j.held;
  const v: GoalView = { ...base, kind: 'weight', unit: 'kg', target, ...(j.startKg !== undefined ? { start: j.startKg } : {}), ...(last ? { now: last.kg } : {}), ...(j.reachedOn ? { reachedOn: j.reachedOn } : {}) };
  const pct = percentOf(j.startKg, last?.kg, target);
  if (pct !== undefined) v.percent = there ? 100 : Math.min(99, pct);
  if (trend) v.perWeek = trend.kgPerWeek;
  if (j.neededKgPerWeek !== undefined) v.neededPerWeek = j.neededKgPerWeek;
  if (there) return { ...v, pace: 'reached' };
  if (!last) return { ...v, pace: 'cantJudge', why: 'noWeighIn' };
  if (j.startKg === undefined || j.startKg === target) return { ...v, pace: 'cantJudge', why: 'noStart' };
  if (g.by && (j.status === 'missed' || g.by < asOf)) return { ...v, pace: 'datePassed' };
  if (!trend || (last.day ?? '') < g.startDate) return { ...v, pace: diffDays(asOf, g.startDate) < NEW_DAYS ? 'early' : 'cantJudge', why: diffDays(asOf, g.startDate) < NEW_DAYS ? 'newGoal' : 'fewWeighIns' };
  const weeks = (target - last.kg) / trend.kgPerWeek;
  if (weeks > 0 && weeks <= 52) v.eta = addDays(asOf, Math.ceil(weeks * 7));
  if (diffDays(asOf, g.startDate) < NEW_DAYS) return { ...v, pace: 'early', why: 'newGoal' };
  if (!g.by) return weeks > 0 && Number.isFinite(weeks) ? { ...v, pace: 'noDate' } : { ...v, pace: 'noDate', why: 'notMoving' };
  return { ...v, pace: j.status === 'onPace' || j.status === 'ahead' || j.status === 'behind' ? j.status : 'cantJudge' };
}

// ── so many sessions a week ──────────────────────────────

function weeklyGoal(t: Training, base: GoalView, g: GoalPlan, asOf: string): GoalView {
  const target = g.target!, days = [...(g.weekly === 'sport' ? [] : t.workouts), ...(g.weekly === 'lifting' ? [] : t.practices.filter((p) => p.sport))].map((x) => x.day);
  const inWeek = (from: string) => days.filter((d) => d >= from && d <= weekEnd(from) && d <= asOf).length;
  const from = t.weekOf(asOf), now = inWeek(from);
  // the week it was set in counts only once it gets there: it may have been set on a Friday
  const first = t.weekOf(g.startDate), past: boolean[] = [];
  // nor does a week with a break in it, as in the weeks in a row
  const paused = (w: string) => !!planned(t, w)?.paused;
  for (let w = addDays(from, -7); w >= first; w = addDays(w, -7)) { const ok = inWeek(w) >= target; if (ok || (w > first && !paused(w))) past.push(ok); }
  const v: GoalView = { ...base, kind: 'weekly', unit: 'sessions', target, now, percent: Math.min(100, Math.round((now / target) * 100)), weeksHit: { hit: past.filter(Boolean).length, of: past.length } };
  if (g.by && g.by < asOf) return { ...v, pace: 'datePassed' };
  if (now >= target) return { ...v, pace: 'reached' };
  if (paused(from)) return { ...v, pace: 'cantJudge', why: 'paused' };
  // one more a day is what's still possible, today too
  const left = diffDays(weekEnd(from), asOf) + 1;
  return target - now <= left ? { ...v, pace: 'onPace' } : { ...v, pace: 'behind', why: 'daysGone' };
}

/** How a goal is going, as seen on a day (today by default). */
export function goalView(t: Training, card: MemoryCard, asOf = t.today): GoalView {
  const g = card.goal, base: GoalView = { id: card.id, text: card.text, kind: 'words', pace: 'cantJudge', why: 'noNumber', ...(g?.by ? { by: g.by, daysLeft: diffDays(g.by, asOf) } : {}) };
  const { why: _why, ...open } = base;
  const exerciseId = card.exerciseIds?.[0];
  // before it got its number (or its new one) it was only words
  const v = !g || g.target === undefined || g.startDate > asOf ? base
    : g.weekly && g.target > 0 ? weeklyGoal(t, open, g, asOf)
      : g.metric === 'weight' ? weightGoal(t, open, g, asOf)
        : g.metric === 'lift' && exerciseId ? liftGoal(t, open, g, exerciseId, asOf) : base;
  if (!g?.status || (g.endedOn && g.endedOn > asOf)) return v;
  const { why: _ended, ...rest } = v;
  return { ...rest, pace: g.status };
}
export const goals = (t: Training, asOf = t.today) => goalCards(t, { asOf }).map((c) => goalView(t, c, asOf));

/**
 * The one goal weight every page shows: the goal on the Goals page. The number that came along from old Aven's settings
 * counts only until there has been a weight goal here: one reached or let go never brings the old number back.
 */
export function goalWeight(t: Training): { kg: number; card?: MemoryCard } | undefined {
  const card = goalCards(t).find((c) => c.goal?.metric === 'weight' && c.goal.target !== undefined);
  if (card) return { kg: card.goal!.target!, card };
  const old = t.records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.body?.goalWeightKg;
  return old !== undefined && !goalCards(t, { all: true }).some((c) => c.goal?.metric === 'weight') ? { kg: old } : undefined;
}

/** "Cut to 80 kg" with its number changed to 79 says 79 too: a goal's own words never name another number than the goal. */
export function newNumber(text: string, was: string, now: string): string {
  const old = was.trim(), next = now.trim();
  if (!old || !next || old === next) return text;
  return text.replace(new RegExp(`(?<![\\d.,])${old.replace('.', '[.,]')}(?!\\d|[.,]\\d)`, 'u'), next);
}

const MONTH = '(?:jan(?:uary?|uar)?|feb(?:ruary?|ruar)?|mar(?:ch|ts)?|apr(?:il)?|may|maj|june?|juni|july?|juli|aug(?:ust)?|sept?(?:ember)?|o[ck]t(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
/** A day as people say it in a goal: "Christmas", "the end of May", "24 Dec", "1/8", "next summer", "nytår" */
const SAID_DAY = `(?:(?:the )?(?:end|start|middle) of |(?:slutningen|starten|midten|udgangen) af )?(?:(?:the|next|this|næste|denne) )?(?:\\d{1,2}(?:st|nd|rd|th|\\.)?(?: of)? ${MONTH}|${MONTH}(?: \\d{1,2}(?:st|nd|rd|th)?(?![\\d.,]))?|\\d{1,2}[/.]\\d{1,2}(?:[/.]\\d{2,4})?(?![\\d.,]| ?(?:kg|lb|km|x|×|%))|christmas(?: eve| day)?|xmas|new year(?:['’]s)?(?: eve| day)?|easter|spring|summer|autumn|fall|winter|month|year|jul(?:en|eaften|eferien)?|nytår(?:saften)?|påske(?:n)?|forår(?:et)?|sommer(?:en|ferien)?|efterår(?:et)?|vinter(?:en)?|måned(?:en)?|år(?:et)?)(?:,? 20\\d\\d)?`;
const BY_DAY = new RegExp(`(\\s*,?\\s+)(by|before|until|til|inden|før|senest)\\s+${SAID_DAY}(?![\\p{L}\\d])`, 'iu');
/** "Cut to 80 kg by Christmas" with its date moved to 31 January says 31 Jan too, and says no day once it has none. */
export function newDay(text: string, was: string | undefined, now: string | undefined, today: string): string {
  if (was === now) return text;
  return text.replace(BY_DAY, (_all, gap: string, by: string) => {
    if (!now) return '';
    const da = /^(?:til|inden|før|senest)$/iu.test(by);
    return `${gap}${da ? 'inden' : 'by'} ${dateWords(now, today, da ? 'da' : 'en')}`;
  }).trim();
}
/** A goal whose own words hold its date in numbers ("Bench 100 kg by 25 Dec"): those words with the date as it is saved, its
 *  year too when that is another one, so a page needn't say it a second time. Undefined for "by Christmas", or no date at all. */
export function withItsDay(text: string, by: string | undefined, today: string): string | undefined {
  const said = by && BY_DAY.exec(text)?.[0];
  return said && /\d/u.test(said) ? newDay(text, undefined, by, today) : undefined;
}

// ── saving ───────────────────────────────────────────────

export interface GoalInput {
  /** the person's own words, or the line the screen made ("Bench press 100 kg × 5") */
  text: string;
  kind: 'weight' | 'lift' | 'weekly' | 'words';
  /** weight: kg. lift: kg (added kg for a bodyweight lift, help for an assisted one), seconds or metres. weekly: sessions. */
  target?: number;
  reps?: number;
  exerciseId?: string;
  weekly?: GoalPlan['weekly'];
  by?: string;
}
export type GoalProblem = 'text' | 'target' | 'reps' | 'exercise' | 'date';

/** What still has to be filled in or can't be right, or null. */
export function goalProblem(t: Training, g: GoalInput): GoalProblem | null {
  if (!g.text.trim()) return 'text';
  if (g.by !== undefined && g.by <= t.today) return 'date';
  if (g.kind === 'words') return null;
  if (g.kind === 'lift') {
    if (!g.exerciseId) return 'exercise';
    const { logType } = t.info(g.exerciseId), byReps = logType === 'bodyweightReps' || logType === 'assisted';
    if (g.reps !== undefined && !(Number.isInteger(g.reps) && g.reps >= 1)) return 'reps';
    if (byReps) return g.reps === undefined ? 'reps' : g.target !== undefined && !(Number.isFinite(g.target) && g.target >= 0) ? 'target' : null;
  }
  return g.target !== undefined && Number.isFinite(g.target) && g.target > 0 && (g.kind !== 'weekly' || Number.isInteger(g.target)) ? null : 'target';
}

/** Where a goal starts from: kept on the goal, so later weigh-ins and workouts can't move it. Absent when not known. */
function startOf(t: Training, g: GoalPlan, exerciseId?: string): number | undefined {
  if (g.metric === 'weight') return t.weight?.day && diffDays(t.today, t.weight.day) <= 14 ? t.weight.kg : nearestWeighIn(t.weights, t.today)?.kg;
  if (g.metric !== 'lift' || !exerciseId) return undefined;
  const weighted = t.info(exerciseId).logType === 'weightReps', m = goalMeasure(t, exerciseId);
  const sets = liftSessions(t, exerciseId).filter((x) => diffDays(t.today, x.day) <= 42).flatMap((x) => x.sets);
  const v = best(t, m, sets, g) * (weighted ? epley(1, g.reps ?? 1) : 1);
  return v > 0 ? r1(v) : undefined;
}

function planOf(t: Training, i: GoalInput): GoalPlan {
  const g: GoalPlan = {
    metric: i.kind === 'weight' || i.kind === 'lift' ? i.kind : 'other', startDate: t.today,
    ...(i.target !== undefined ? { target: i.target } : i.kind === 'lift' ? { target: 0 } : {}),
    ...(i.kind === 'lift' && i.reps !== undefined ? { reps: i.reps } : {}), ...(i.by ? { by: i.by } : {}),
    ...(i.kind === 'weekly' ? { weekly: i.weekly ?? 'any' } : {}),
  };
  const start = startOf(t, g, i.exerciseId);
  return start !== undefined ? { ...g, start } : g;
}

/** A new goal, one action with Undo. Check `goalProblem` first. */
export function addGoal(t: Training, i: GoalInput, label: string, id = newId('g')): ActionInput {
  return { type: 'goal.add', label, ops: [{ op: 'create', record: {
    id, kind: 'memory', day: t.today, text: i.text.trim(), topic: 'goal', scope: 'standing', validFrom: t.today, lastSeen: t.now, origin: 'said',
    ...(i.kind === 'lift' && i.exerciseId ? { exerciseIds: [i.exerciseId] } : {}), goal: planOf(t, i),
  } as NewRecord }] };
}

/**
 * Change a goal, or give a goal that is only words its number. A new number or date for the same thing keeps where it
 * started; something else to measure (another lift, another load, weight instead of a lift) starts today.
 */
export function changeGoal(t: Training, card: MemoryCard, i: GoalInput, label: string): ActionInput {
  const next = planOf(t, i), old = card.goal;
  const exerciseId = i.kind === 'lift' ? i.exerciseId : undefined;
  const sameThing = !!old && old.metric === next.metric && old.weekly === next.weekly && old.target !== undefined && (next.metric !== 'lift' ||
    (card.exerciseIds?.[0] === exerciseId && (t.info(exerciseId!).logType === 'weightReps' || old.target === next.target || ['duration', 'distance'].includes(t.info(exerciseId!).logType))));
  const { start: _start, ...rest } = next;
  const goal: GoalPlan = sameThing ? { ...rest, startDate: old.startDate, ...(old.start !== undefined ? { start: old.start } : {}), ...(old.plan !== undefined ? { plan: old.plan } : {}) } : next;
  const text = i.text.trim();
  return { type: 'goal.change', label, ops: [{ op: 'update', id: card.id, ifRev: card.rev, set: {
    text, goal, exerciseIds: exerciseId ? [exerciseId] : null, lastSeen: t.now, ...(text !== card.text ? { was: [{ text: card.text, at: t.now }, ...(card.was ?? [])] } : {}),
  } }] };
}

/** Close a goal as done, or let it go. It stays in the history. */
export function endGoal(t: Training, card: MemoryCard, status: 'done' | 'dropped', label: string): ActionInput {
  const goal: GoalPlan = { ...(card.goal ?? { metric: 'other', startDate: card.validFrom }), status, endedOn: t.today };
  return { type: 'goal.end', label, ops: [{ op: 'update', id: card.id, ifRev: card.rev, set: { goal, lastSeen: t.now } }] };
}
export const removeGoal = (card: MemoryCard, label: string): ActionInput => ({ type: 'goal.remove', label, ops: [{ op: 'delete', id: card.id }] });
