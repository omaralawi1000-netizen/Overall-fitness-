/**
 * Sleep in numbers: last night, your normal, the last seven days and the sleep score. Rules in plain words, with the
 * studies behind them: docs/health.md. Pure functions over the records.
 *
 * The watch delivers a night on fewer than half the days, so a missing night is a normal answer here, never a short night.
 */
import type { AnyRecord, HealthDay, Sleep, SleepStage } from '../engine/model';
import { addDays, dayKeyAt, diffDays, wallClock } from '../engine/time';
import { byText } from '../engine/util';

/** `today` is the app's day (it honours the day start in the settings). */
export interface HealthClock { today: string; now: number; tz: string }

/** All sleep that ended on one day. Minutes are the watch's own count: it tends to read a quarter of an hour too long. */
export interface Night {
  day: string;
  /** where it was slept, so its times can be shown as they were there */
  tz: string;
  /** asleep, naps included */
  minutes: number;
  /** the night itself, from falling asleep to getting up; naps don't move them */
  start?: number;
  end?: number;
  awakeMin?: number;
  /** the watch's guess */
  stages?: { deep?: number; rem?: number; light?: number };
  /** the night's stages in order; a night from old Aven has only the totals */
  stageList?: SleepStage[];
  /** average heart rate while asleep */
  avgHr?: number;
  napMin?: number;
  /** old Aven kept a day's total but only the times of its longest sleep. The rest was a nap or more of the night, nothing
   * says which: `start` and `end` are that one piece, never a bedtime to show */
  napsInside?: true;
  /** the length is only from falling asleep to getting up, for the night itself or for a nap beside a measured night: nobody
   * measured how much of it was awake, so `minutes` is the most it can have been */
  fromTimes?: 'night' | 'nap';
  /** the person wrote it down or corrected it */
  own?: true;
}
export type LastNight =
  | { state: 'known'; night: Night }
  /** early in the day: it may still come */
  | { state: 'notYet'; napMin?: number }
  | { state: 'missing'; napMin?: number }
  /** the watch has only a piece of the night, so how long all of it was is unknown. `recordedMin` is what it has */
  | { state: 'partial'; recordedMin: number; napMin?: number }
  /** two equal sources give different lengths (shortest and longest) */
  | { state: 'conflict'; minutes: [number, number] };

export interface SleepNormal {
  minutes: number;
  /** the middle half of the nights lies between these */
  low: number;
  high: number;
  /** minutes after midnight */
  bed?: number;
  wake?: number;
  /** how many nights `bed` and `wake` stand on: often fewer than `nights`, so say this one beside them */
  timedNights?: number;
  nights: number;
  /** nights left out of all of this, for being too short to say what is usual */
  short?: number;
  from: string;
  to: string;
}
export interface SleepScore {
  day: string;
  /** 0 to 100, Aven's own estimate */
  points: number;
  estimate: true;
  /** what cost points, biggest first. `minutes`: short of your need, awake in the night, away from your usual time */
  off: { why: 'short' | 'awake' | 'time'; points: number; minutes: number }[];
  /** what the night's data couldn't tell, so it cost nothing */
  unchecked: ('awake' | 'time')[];
}
export interface SleepNow {
  lastNight: LastNight;
  /** the newest known night, last night included */
  latest?: { night: Night; ageDays: number };
  score?: SleepScore;
  normal?: SleepNormal;
  /** how many more nights the normal needs (0 once it's there) */
  nightsToNormal: number;
  /** the seven days ending today; no average under three nights */
  week: { nights: number; of: 7; from: string; to: string; avgMin?: number; under6h?: number };
}

/** The need everybody starts with. Adults do well on 7 hours or more; 8 leaves room for the watch reading too long. */
export const SLEEP_NEED_MIN = 480;
const NORMAL_NIGHTS = 7;
const NORMAL_DAYS = 60;
/** Too few whole nights in those (a watch on the charger, another phone): look this far back before giving up. */
const NORMAL_DAYS_FAR = 180;
/** Shorter is a night, but no measure of what somebody usually sleeps: eight pieces made "your usual night" 2 h 38 (Omar's Samsung, 30 Dec). */
const FULL_NIGHT_MIN = 240;
const WEEK_NIGHTS = 3;
/** Less than this in one night is more often a watch that stopped than a night that short. */
const WHOLE_NIGHT_MIN = 180;
/** Up for less than this, and it's still the same night. */
const SAME_NIGHT_GAP = 120;
/** A night this short goes on in the next piece, up to five hours later: three hours, up half the night, three more. */
const SPLIT_UNDER = 300, SPLIT_GAP = 300;
/** Begun in the morning with no night before it, this much is a late night and not a nap (Omar's Samsung, 30 Dec: 07:12 to 10:03, and 06:23 to 08:40 on 25 Dec). */
export const LATE_NIGHT_MIN = 90;
/** Two sources further apart than this disagree. */
const AGREE_WITHIN = 30;
export const SAMSUNG_HEALTH = 'com.sec.android.app.shealth';
const LONGEST_MIN = 18 * 60;
const MIN = 60_000;

/** A night under `CUT_SHORT_UNDER` that stopped this long before the usual time to wake looks cut short, not slept short. */
const CUT_SHORT_UNDER = 300;
const CUT_SHORT_BEFORE = 180;
/** Unless that is when they get up on such days: twice more within half an hour of it, in the days around it or on the same weekday lately. A watch doesn't stop at the same time again and again. */
const SAME_WAKE = 30, SAME_WAKES = 2, DAYS_AROUND = 10, SAME_WEEKDAY = 56;

interface Block { start: number; end: number; minutes: number; awakeMin?: number; stages?: Night['stages']; stageList?: SleepStage[]; avgHr?: number; tz: string; own: boolean; samsung: boolean; fromTimes: boolean }

export const live = <T extends AnyRecord>(rs: AnyRecord[], kind: T['kind']) => rs.filter((r): r is T => r.kind === kind && !r.deleted);
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** The value a share `q` of the way through the sorted numbers. */
export function quantile(xs: number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b), i = (s.length - 1) * q, lo = Math.floor(i);
  return s[lo] + ((s[Math.ceil(i)] ?? s[lo]) - s[lo]) * (i - lo);
}

/** What a night's record keeps, from its stages in order. For the watch sync. */
export function nightFromStages(stageList: SleepStage[]): Pick<Sleep, 'minutes' | 'deepMin' | 'remMin' | 'lightMin' | 'awakeMin' | 'stageList'> {
  // "asleep" and nothing finer: how deep isn't known, and that is not zero
  const told = stageList.some((s) => s.stage === 'light' || s.stage === 'deep' || s.stage === 'rem');
  const of = (...stages: SleepStage['stage'][]) => Math.round(sum(stageList.filter((s) => stages.includes(s.stage)).map((s) => s.min)));
  return { minutes: of('light', 'deep', 'rem', 'asleep'), awakeMin: of('awake'), ...(told ? { lightMin: of('light'), deepMin: of('deep'), remMin: of('rem') } : {}), stageList };
}

function stagesOf(r: Sleep | HealthDay): Night['stages'] {
  const { deepMin: deep, remMin: rem, lightMin: light } = r;
  if (deep === undefined && rem === undefined && light === undefined) return undefined;
  return { ...(deep !== undefined ? { deep } : {}), ...(rem !== undefined ? { rem } : {}), ...(light !== undefined ? { light } : {}) };
}

function blockOf(s: Sleep, c: HealthClock): Block | undefined {
  const elapsed = (s.end - s.start) / MIN;
  const { minutes: counted, awakeMin: up } = s.stageList?.length ? nightFromStages(s.stageList) : { minutes: undefined, awakeMin: undefined };
  const awakeMin = s.awakeMin ?? up, minutes = s.minutes ?? counted ?? elapsed - (awakeMin ?? 0);
  const own = PERSON.includes(s.source);
  if (!(elapsed > 0) || elapsed > LONGEST_MIN || s.end > c.now || !(minutes > 0) || minutes > elapsed + 1) return undefined;
  return { start: s.start, end: s.end, minutes, awakeMin, stages: stagesOf(s), stageList: s.stageList, avgHr: s.avgHr, tz: s.tz ?? c.tz, own, samsung: s.app === SAMSUNG_HEALTH, fromTimes: s.minutes === undefined && awakeMin === undefined && !own };
}

/** The same sleep written by two sources is counted once: the person first, then a source that saw the stages, then
 *  Samsung Health (it has the watch itself, the others copy from it), then the longest. */
function untangle(blocks: Block[]): { kept: Block[] } | { conflict: [number, number] } {
  const rank = (b: Block) => (b.own ? 4 : 0) + (b.stages ? 2 : 0) + (b.samsung ? 1 : 0);
  const kept: Block[] = [], rivals = new Map<Block, Block[]>();
  for (const b of [...blocks].sort((x, y) => rank(y) - rank(x) || y.minutes - x.minutes)) {
    const over = kept.find((k) => b.start < k.end && b.end > k.start);
    if (!over) kept.push(b);
    else if (rank(over) === rank(b)) rivals.set(over, [...(rivals.get(over) ?? []), b]);
  }
  for (const [k, others] of rivals) {
    const least = Math.min(...others.map((o) => o.minutes));
    // several shorter pieces of one long night, one after the other, are the same night written in pieces
    const pieces = others.sort((a, b) => a.start - b.start);
    const inTurn = pieces.every((o, i) => !i || o.start >= pieces[i - 1].end) ? sum(pieces.map((o) => o.minutes)) : 0;
    if (Math.abs(k.minutes - least) > AGREE_WITHIN && Math.abs(k.minutes - inTurn) > AGREE_WITHIN) return { conflict: [Math.round(least), Math.round(k.minutes)] };
  }
  return { kept: kept.sort((a, b) => a.start - b.start) };
}

/** Does it touch the hours nearly everybody sleeps (midnight to six)? */
function inTheNight(b: Pick<Block, 'start' | 'end' | 'tz'>): boolean {
  for (let t = b.start; t < b.end; t += 30 * MIN) if (wallClock(t, b.tz).h < 6) return true;
  return wallClock(b.end - 1, b.tz).h < 6;
}

/**
 * A sleep outside midnight to six is a nap under three hours, and under five when it began in the afternoon. Begun after six
 * in the morning it is more often a late night, and begun in the evening an early one, so from three hours those count.
 */
function isNap(b: Pick<Block, 'start' | 'end' | 'tz'>, minutes: number): boolean {
  const { h } = wallClock(b.start, b.tz);
  return !inTheNight(b) && minutes < (h >= 12 && h < 18 ? CUT_SHORT_UNDER : WHOLE_NIGHT_MIN);
}

/** Asleep from the morning on: with no whole night before it on that day, it is the night, come late. */
function isLateNight(b: Pick<Block, 'start' | 'tz'>, minutes: number): boolean {
  const { h } = wallClock(b.start, b.tz);
  return h >= 6 && h < 12 && minutes >= LATE_NIGHT_MIN;
}

function dayFromBlocks(day: string, blocks: Block[]): LastNight {
  const u = untangle(blocks);
  if ('conflict' in u) return { state: 'conflict', minutes: u.conflict };
  const groups: Block[][] = [];
  for (const b of u.kept) {
    const g = groups.at(-1);
    if (g && (b.start - g.at(-1)!.end) / MIN <= SAME_NIGHT_GAP) g.push(b);
    else groups.push([b]);
  }
  const asleep = (g: Block[]) => sum(g.map((b) => b.minutes));
  const total = Math.round(sum(groups.map(asleep))), longest = (gs: Block[][]) => gs.reduce((a, g) => (asleep(g) > asleep(a) ? g : a));
  let nights = groups.filter((g) => !isNap({ start: g[0].start, end: g.at(-1)!.end, tz: g[0].tz }, asleep(g)));
  const late = nights.some((g) => asleep(g) >= WHOLE_NIGHT_MIN || g.some((b) => b.own)) ? [] : groups.filter((g) => !nights.includes(g) && isLateNight(g[0], asleep(g)));
  if (late.length) nights = groups.filter((g) => nights.includes(g) || late.includes(g));
  if (!nights.length) return { state: 'missing', napMin: total };
  const parts = [longest(nights)], whole = () => sum(parts.map(asleep));
  for (let more = true; more && whole() < SPLIT_UNDER;) {
    const i = nights.indexOf(parts[0]), j = nights.indexOf(parts.at(-1)!), gap = (x: Block[], y: Block[]) => (y[0].start - x.at(-1)!.end) / MIN;
    more = false;
    if (i > 0 && gap(nights[i - 1], nights[i]) <= SPLIT_GAP) { parts.unshift(nights[i - 1]); more = true; }
    if (j + 1 < nights.length && gap(nights[j], nights[j + 1]) <= SPLIT_GAP) { parts.push(nights[j + 1]); more = true; }
  }
  const main = parts.flat(), nap = Math.round(total - asleep(main));
  if (asleep(main) < WHOLE_NIGHT_MIN && !main.some((b) => b.own) && !parts.some((g) => late.includes(g))) return { state: 'partial', recordedMin: Math.round(asleep(main)), ...(nap > 0 ? { napMin: nap } : {}) };
  const start = main[0].start, end = main.at(-1)!.end;
  const gaps = sum(main.slice(1).map((b, i) => (b.start - main[i].end) / MIN));
  const seenAwake = main.map((b) => b.awakeMin).filter((x) => x !== undefined);
  const stage = (k: 'deep' | 'rem' | 'light') => { const v = main.map((b) => b.stages?.[k]).filter((x) => x !== undefined); return v.length ? { [k]: sum(v) } : {}; };
  const beating = main.filter((b) => b.avgHr !== undefined);
  return { state: 'known', night: {
    day, tz: main[0].tz, minutes: total, start, end,
    ...(gaps || seenAwake.length ? { awakeMin: Math.round(gaps + sum(seenAwake)) } : {}),
    ...(main.some((b) => b.stages) ? { stages: { ...stage('deep'), ...stage('rem'), ...stage('light') } } : {}),
    ...(main.every((b) => b.stageList?.length) ? { stageList: main.flatMap((b) => b.stageList!) } : {}),
    // over half of the night's sleep, or it isn't the night's average
    ...(asleep(beating) > asleep(main) / 2 ? { avgHr: Math.round(sum(beating.map((b) => b.avgHr! * b.minutes)) / asleep(beating)) } : {}),
    ...(nap > 0 ? { napMin: nap } : {}),
    ...(main.some((b) => b.fromTimes) ? { fromTimes: 'night' as const } : u.kept.some((b) => b.fromTimes) ? { fromTimes: 'nap' as const } : {}),
    ...(main.some((b) => b.own) ? { own: true as const } : {}),
  } };
}

/** A day old Aven wrote: a total, with the times of its longest sleep. */
function dayFromTotal(h: HealthDay, c: HealthClock): LastNight | undefined {
  const minutes = h.sleepMin;
  if (minutes === undefined || !(minutes > 0) || minutes > LONGEST_MIN) return undefined;
  const { sleepStart: start, sleepEnd: end } = h;
  const timed = start !== undefined && end !== undefined && end > start && end <= c.now;
  const pieces = timed && minutes > (end - start) / MIN + 1;
  const late = timed && !pieces && isLateNight({ start, tz: h.tz ?? c.tz }, minutes);
  if (timed && !late && !(pieces && minutes >= WHOLE_NIGHT_MIN) && isNap({ start, end, tz: h.tz ?? c.tz }, minutes)) return { state: 'missing', napMin: minutes };
  if (minutes < WHOLE_NIGHT_MIN && !late) return { state: 'partial', recordedMin: minutes };
  const stages = stagesOf(h);
  return { state: 'known', night: {
    day: h.day!, tz: h.tz ?? c.tz, minutes, ...(timed ? { start, end } : {}), ...(h.awakeMin !== undefined ? { awakeMin: h.awakeMin } : {}), ...(stages ? { stages } : {}),
    ...(pieces ? { napsInside: true as const } : {}),
  } };
}

const PERSON: Sleep['source'][] = ['tap', 'voice', 'coach'];
/** Did the person say how long this night was? The Coach's own notes from before `sleepSaid` count too. */
export const saidNight = (h: HealthDay): boolean => !!h.sleepMin && (!!h.sleepSaid || h.source === 'coach' || h.source === 'voice');

/**
 * What the person says about their sleep wins over anything measured, always. The night is as long as they said; the watch's
 * times and heart rate stay beside it when that length fits inside them, and its stages too when the two lengths agree
 * (else they add up to another night). What the watch wrote is untouched underneath, so an Undo brings it back. A nap they told goes on top of the night,
 * once: the watch may have seen the same one.
 */
function asSaid(h: HealthDay, got: LastNight | undefined, c: HealthClock): LastNight | undefined {
  const seen = got?.state === 'known' ? got.night : undefined;
  const napSeen = seen?.napMin ?? (got?.state === 'missing' || got?.state === 'partial' ? got.napMin : undefined) ?? 0, nap = Math.max(h.napOwnMin ?? 0, napSeen);
  if (saidNight(h)) {
    const long = (w: { start: number; end: number }) => Math.round((w.end - w.start) / MIN), pair = (start?: number, end?: number) => (start !== undefined && end !== undefined && end <= c.now ? { start, end } : undefined);
    const watch = seen && !seen.napsInside ? pair(seen.start, seen.end) : undefined, own = pair(h.sleepStart, h.sleepEnd);
    // the times they told themselves, else the watch's, and none that the length can't lie inside: "3 h 10 min, 07:12 to 10:03" (OnePlus, 30 Dec)
    const times = [own && long(own) === h.sleepMin ? own : undefined, watch, seen?.napsInside ? undefined : own].find((w) => w && h.sleepMin! <= long(w));
    const fits = !!watch && h.sleepMin! <= long(watch) + AGREE_WITHIN, same = fits && seen && Math.abs(h.sleepMin! - (seen.minutes - napSeen)) <= AGREE_WITHIN;
    return { state: 'known', night: { day: h.day!, tz: seen?.tz ?? h.tz ?? c.tz, minutes: h.sleepMin! + nap, ...times,
      ...(same && times && seen.awakeMin !== undefined && h.sleepMin! + seen.awakeMin <= long(times) ? { awakeMin: seen.awakeMin } : {}), ...(same && seen.stages ? { stages: seen.stages } : {}), ...(same && seen.stageList ? { stageList: seen.stageList } : {}),
      ...(fits && seen?.avgHr !== undefined ? { avgHr: seen.avgHr } : {}), ...(nap ? { napMin: nap } : {}), own: true } };
  }
  if (!h.napOwnMin) return got;
  if (seen) return { state: 'known', night: { ...seen, minutes: seen.minutes + nap - napSeen, napMin: nap } };
  return !got || got.state === 'missing' ? { state: 'missing', napMin: nap } : got.state === 'partial' ? { ...got, napMin: nap } : got;
}

/** What is known about the sleep of each day, from `from` to `to`. A day with nothing at all isn't in it. */
function sleepByDay(records: AnyRecord[], c: HealthClock, from: string, to: string): Map<string, LastNight> {
  const within = (d: string) => d >= from && d <= to;
  const out = new Map<string, LastNight>();
  const healthDays = live<HealthDay>(records, 'healthDay').filter((h) => h.day && within(h.day)).sort((a, b) => a.updatedAt - b.updatedAt);
  for (const h of healthDays) {
    const got = saidNight(h) ? undefined : dayFromTotal(h, c);
    if (got) out.set(h.day!, got);
  }
  // joined before they get a day, so a night in pieces on both sides of midnight stays one
  const joined: Block[][] = [];
  let end = -Infinity;
  // no night in pieces is this long, so older ones can't reach into these days
  const since = Date.parse(`${from}T00:00:00Z`) - 3 * 24 * 60 * MIN;
  for (const b of live<Sleep>(records, 'sleep').filter((s) => !(s.end < since)).flatMap((s) => blockOf(s, c) ?? []).sort((x, y) => x.start - y.start)) {
    if ((b.start - end) / MIN <= SAME_NIGHT_GAP) joined.at(-1)!.push(b); else joined.push([b]);
    end = Math.max(end, b.end);
  }
  const blocks = new Map<string, Block[]>();
  for (const js of joined) {
    // by the calendar, not the day start: up at 03:45 is this morning. A source that is set aside doesn't choose the day
    const u = untangle(js), last = ('kept' in u ? u.kept : js).reduce((a, b) => (b.end > a.end ? b : a)), day = dayKeyAt(last.end, last.tz);
    if (within(day)) blocks.set(day, [...(blocks.get(day) ?? []), ...js]);
  }
  for (const [day, bs] of blocks) {
    const got = dayFromBlocks(day, bs), total = out.get(day);
    // a nap or a piece says less than a total that is already there, also a long nap beside the night the total knows
    const beside = total?.state === 'known' && !bs.some((b) => (total.night.start !== undefined ? b.start < total.night.end! && b.end > total.night.start : inTheNight(b)));
    if (total?.state !== 'known' || !(beside || got.state === 'missing' || got.state === 'partial')) out.set(day, got);
  }
  for (const h of healthDays) {
    const got = asSaid(h, out.get(h.day!), c);
    if (got) out.set(h.day!, got);
  }
  return out;
}

/** Measured against the nights around it, before and after, so a night reads the same whichever day it is looked at from. */
function cutShort(n: LastNight, all: Night[]): boolean {
  if (n.state !== 'known' || n.night.end === undefined || n.night.own || n.night.napsInside) return false;
  const { day } = n.night, away = (o: Night) => Math.abs(diffDays(o.day, day));
  if (nightUnder(n.night, CUT_SHORT_UNDER).under !== true) return false;
  const near = all.filter((o) => away(o) > 0 && away(o) <= NORMAL_DAYS), wake = normalOf(near)?.wake, up = clockMin(n.night.end, n.night.tz);
  if (wake === undefined || turn(up, wake) < CUT_SHORT_BEFORE) return false;
  const again = timedOf(near).filter((o) => (away(o) <= DAYS_AROUND || (away(o) <= SAME_WEEKDAY && away(o) % 7 === 0)) && Math.abs(turn(clockMin(o.end, o.tz), up)) <= SAME_WAKE);
  return again.length < SAME_WAKES;
}

const nightsIn = (days: Map<string, LastNight>, from: string, to: string): Night[] =>
  [...days].flatMap(([d, n]) => (n.state === 'known' && d >= from && d <= to ? [n.night] : [])).sort((a, b) => byText(a.day, b.day));

/**
 * Was the night itself, naps left out, under so many minutes? `unknown` when only a longest possible length is known (time
 * in bed, or a day total with naps inside) and that is longer.
 */
export function nightUnder(n: Night, limit: number): { under: boolean | 'unknown'; minutes: number } {
  const atMost = n.napsInside || n.fromTimes === 'night';
  const minutes = n.minutes - (n.napMin ?? 0);
  return { under: minutes < limit || (atMost ? 'unknown' : false), minutes };
}

const HALF_DAY = 720;
const clockMin = (ms: number, tz: string) => { const w = wallClock(ms, tz); return w.h * 60 + w.min; };
/** From one time of day to another the short way round: 23:50 to 00:10 is 20, not minus 1,420. */
const turn = (from: number, to: number) => ((to - from + 3 * HALF_DAY) % (2 * HALF_DAY)) - HALF_DAY;
/** The middle one of some times of day, wherever on the clock they lie. */
function usualTime(times: number[]): number {
  const angle = (m: number) => (m / HALF_DAY) * Math.PI;
  const around = (Math.atan2(sum(times.map((m) => Math.sin(angle(m)))), sum(times.map((m) => Math.cos(angle(m))))) / Math.PI) * HALF_DAY;
  return (Math.round(around + quantile(times.map((m) => turn(around, m)), 0.5)) + 2 * HALF_DAY) % (2 * HALF_DAY);
}
type Timed = Night & { start: number; end: number };
const timedOf = (nights: Night[]) => nights.filter((n): n is Timed => n.start !== undefined && n.end !== undefined && !n.napsInside);

const isFull = (n: Night) => n.minutes >= FULL_NIGHT_MIN;
/**
 * A night under four hours that was most likely all of it: written down by the person, or three hours or more and still
 * asleep at four in the morning. One that stopped earlier, or began in the morning, is more often a watch that ran out or was put on late.
 */
function shortButWhole(n: Night): boolean {
  if (n.own) return true;
  if (n.minutes < WHOLE_NIGHT_MIN) return false;
  if (n.start === undefined || n.end === undefined || n.napsInside) return true;
  const from = clockMin(n.start, n.tz), to = clockMin(n.end, n.tz);
  return (from >= 18 * 60 || from < 6 * 60) && to >= 4 * 60 && to < HALF_DAY;
}
/** Enough of `ns` to call something usual: seven, and more of them than of all the others. */
const lacks = (ns: Night[], all: Night[]) => Math.max(0, NORMAL_NIGHTS - ns.length, all.length - 2 * ns.length + 1);
const wholeOf = (nights: Night[]) => nights.filter((n) => isFull(n) || shortButWhole(n));
/** How many more whole nights until there is a usual one. */
const moreNeeded = (nights: Night[]) => lacks(wholeOf(nights), nights);
/**
 * The nights that say what is usual: only the full ones, so that a piece or one bad night never pulls the number down (Omar's
 * phone, 30 Dec). For somebody whose nights mostly are under four hours, the short ones that were whole count too: that is their usual.
 */
function telling(nights: Night[]): Night[] {
  const full = nights.filter(isFull);
  return lacks(full, nights) ? wholeOf(nights) : full;
}
function normalOf(all: Night[]): SleepNormal | undefined {
  if (moreNeeded(all)) return undefined;
  const nights = telling(all), mins = nights.map((n) => n.minutes), timed = timedOf(nights);
  return {
    minutes: Math.round(quantile(mins, 0.5)), low: Math.round(quantile(mins, 0.25)), high: Math.round(quantile(mins, 0.75)),
    ...(timed.length >= NORMAL_NIGHTS ? { bed: usualTime(timed.map((n) => clockMin(n.start, n.tz))), wake: usualTime(timed.map((n) => clockMin(n.end, n.tz))), timedNights: timed.length } : {}),
    nights: nights.length, ...(all.length > nights.length ? { short: all.length - nights.length } : {}), from: nights[0].day, to: nights.at(-1)!.day,
  };
}

/** What the length alone gives. It bends: an hour short costs 20 points near the need and less further down, so 7 of 8 hours is 80 (Omar, 20 Oct),
 * three is 19, and only no sleep at all is 0. In a straight line everything from three hours down was 0 (his phone, 30 Dec). */
const LENGTH_BEND = Math.log(0.8) / Math.log(7 / 8);
const forLength = (minutes: number, needMin: number) => Math.round(100 * Math.min(1, minutes / needMin) ** LENGTH_BEND);
/** Points lost between `free` (none) and `all` (every one of `max`), in a straight line. */
const lost = (x: number, free: number, all: number, max: number) => Math.round(Math.min(1, Math.max(0, (x - free) / (all - free))) * max);

function scoreOf(n: Night, earlier: Night[], needMin: number): SleepScore {
  const off: SleepScore['off'] = [];
  const unchecked: SleepScore['unchecked'] = [];
  // the rest takes its share of what the length left, so a short night never loses more than it has
  const length = Math.max(1, forLength(n.minutes, needMin)), share = (points: number) => Math.round((points * length) / 100);
  off.push({ why: 'short', points: 100 - length, minutes: Math.max(0, needMin - n.minutes) });
  if (n.awakeMin === undefined) unchecked.push('awake');
  else off.push({ why: 'awake', points: share(lost(n.awakeMin, 30, 90, 10)), minutes: n.awakeMin });
  const middle = (x: Timed) => clockMin((x.start + x.end) / 2, x.tz);
  const [timed] = timedOf([n]), past = timedOf(telling(earlier));
  if (!timed || past.length < NORMAL_NIGHTS) unchecked.push('time');
  else {
    const away = Math.abs(turn(usualTime(past.map(middle)), middle(timed)));
    off.push({ why: 'time', points: share(lost(away, 60, 180, 10)), minutes: away });
  }
  const costs = off.filter((o) => o.points > 0).sort((a, b) => b.points - a.points);
  return { day: n.day, points: Math.max(0, 100 - sum(costs.map((o) => o.points))), estimate: true, off: costs, unchecked };
}

/**
 * The sleep of each of the last `back` days, with nights that look cut short marked as a piece. `today` is the app's day,
 * or the calendar's when somebody is already up and the app's day hasn't begun (up at 03:45 with a day start of four). A
 * piece doesn't count for that: it is more often a doze on the sofa before the real night.
 */
function sleepDays(records: AnyRecord[], c: HealthClock, back: number): { today: string; days: Map<string, LastNight> } {
  const from = addDays(c.today, -back), next = addDays(c.today, 1);
  const ahead = dayKeyAt(c.now, c.tz) === next;
  // the nights before these days are only there to measure the oldest of them against
  const wide = addDays(from, -NORMAL_DAYS), days = sleepByDay(records, c, wide, ahead ? next : c.today), all = nightsIn(days, wide, next);
  for (const [d, n] of days) {
    if (d < from) days.delete(d);
    else if (n.state === 'known' && cutShort(n, all)) days.set(d, { state: 'partial', recordedMin: n.night.minutes - (n.night.napMin ?? 0), ...(n.night.napMin ? { napMin: n.night.napMin } : {}) });
  }
  const woke = days.get(next)?.state;
  const today = ahead && (woke === 'known' || woke === 'conflict') ? next : c.today;
  if (today !== next) days.delete(next);
  return { today, days };
}
/** Sleep that isn't a whole known night: the piece the watch has, or only a nap. */
export interface OtherSleep { day: string; minutes: number; what: 'piece' | 'nap' }
/** The known nights of the last `back` days, oldest first, the day the newest one could be from, the days with only a piece or a conflict, and the sleep there is on the days without a known night. */
export function knownNights(records: AnyRecord[], c: HealthClock, back = NORMAL_DAYS): { today: string; nights: Night[]; unsure: string[]; others: OtherSleep[] } {
  const { today, days } = sleepDays(records, c, back);
  const others = [...days].flatMap(([day, n]): OtherSleep[] => [...(n.state === 'partial' ? [{ day, minutes: n.recordedMin, what: 'piece' as const }] : []), ...((n.state === 'partial' || n.state === 'missing') && n.napMin ? [{ day, minutes: n.napMin, what: 'nap' as const }] : [])]);
  return { today, nights: nightsIn(days, '', today), unsure: [...days].filter(([, n]) => n.state === 'partial' || n.state === 'conflict').map(([d]) => d), others: others.sort((a, b) => byText(a.day, b.day)) };
}

/** One day's sleep, read the same as on Sleep and recovery however long ago it is; nothing when nobody wrote or measured any. */
export function nightOn(records: AnyRecord[], day: string, c: Pick<HealthClock, 'now' | 'tz'>): LastNight | undefined {
  const now = dayKeyAt(c.now, c.tz), today = day > now ? day : now;
  return sleepDays(records, { ...c, today }, diffDays(today, day)).days.get(day);
}

export function sleepNow(records: AnyRecord[], c: HealthClock, needMin = SLEEP_NEED_MIN): SleepNow {
  const { today, days } = sleepDays(records, c, NORMAL_DAYS);
  const weekFrom = addDays(today, -6);
  const earlier = nightsIn(days, '', addDays(today, -1));
  const timed = (ns: Night[]) => ns.filter((n) => !n.fromTimes);
  let measured = timed(earlier), normal = normalOf(measured);
  if (!normal) { measured = timed(nightsIn(sleepDays(records, c, NORMAL_DAYS_FAR).days, '', addDays(today, -1))); normal = normalOf(measured); }

  let lastNight = days.get(today) ?? { state: 'missing' as const };
  if (lastNight.state === 'missing' && dayKeyAt(c.now, c.tz) === today) {
    if (clockMin(c.now, c.tz) < (normal?.wake ?? 9 * 60) + 60) lastNight = { ...lastNight, state: 'notYet' };
  }
  const known = lastNight.state === 'known' ? lastNight.night : undefined;
  const latest = known ?? earlier.at(-1);
  const week = nightsIn(days, weekFrom, today).filter((n) => !n.fromTimes).map((n) => n.minutes);
  return {
    lastNight,
    ...(latest ? { latest: { night: latest, ageDays: diffDays(today, latest.day) } } : {}),
    ...(known && !known.fromTimes ? { score: scoreOf(known, earlier, needMin) } : {}),
    ...(normal ? { normal } : {}),
    nightsToNormal: moreNeeded(measured),
    week: { nights: week.length, of: 7, from: weekFrom, to: today, ...(week.length >= WEEK_NIGHTS ? { avgMin: Math.round(sum(week) / week.length), under6h: week.filter((m) => m < 360).length } : {}) },
  };
}
