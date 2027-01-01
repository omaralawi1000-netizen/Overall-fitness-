/**
 * What the Coach's two tools share (change-plan.ts, in-app.ts): one step as the model wrote it, and reading its words, so
 * "friday", "3x5-8 rest 180" and "my push day" mean the same in both.
 */
import { CATALOG, type CatalogExercise } from '../engine/data/exercises';
import type { AnyRecord, CustomExercise, Routine, RoutineItem } from '../engine/model';
import type { DayEvent } from '../engine/phone';
import { matchExercises, SURE, TIE } from '../engine/parse/workout';
import type { Op } from '../engine/plan';
import { type ItemNumbers, MUSCLE_WORDS, newItem } from '../engine/routines';
import { type Focus, pickFor } from '../engine/stand-ins';
import { addDays, isDayKey, weekdayOf } from '../engine/time';
import { exerciseInfo, routineList } from '../engine/training';
import { newId } from '../engine/util';
import type { Clash } from '../engine/week';
import { runs } from '../engine/workout';

/** How a tool answers a call that did nothing: the same again, or no change it knows. A round of only these is the last one (claude-web.ts). */
export const NOTHING_NEW = 'NOTHING NEW';

/** One call of a tool, as the model wrote it. Replayed from these on the records of the moment it is saved. */
export interface PlanStep { change: string; routine: string; exercise: string; to: string; when: string; /** what it should do, and why: looked back at weeks later (worked.ts) */ why?: string }
export type Lang = 'en' | 'da';
export interface Env { today: string; now: number; tz: string; lang: Lang; /** this phone doesn't let Aven send notifications (yet): no reminder can come */ mute?: boolean; /** what is in their calendar, read for this message only (in-app-day.ts `readyFor`) */ events?: DayEvent[]; /** Aven may not read it */ noCalendar?: boolean; /** false: no phone here, so no calendar and no clock */ phone?: boolean }
/** `made`: what the step chose by itself (a stand-in, which Push), written into it so a later replay chooses the same.
 *  `says`: more for the model to know, never shown. */
export type Tried = { ops: Op[]; label: string; made?: Partial<PlanStep>; says?: string } | { why: string };

// ── reading what the model wrote ─────────────────────────

export const WD: [RegExp, number][] = [[/\b(?:sun(?:day)?s?|søndage?)\b/iu, 0], [/\b(?:mon(?:day)?s?|mandage?)\b/iu, 1], [/\b(?:tue(?:s(?:day)?)?s?|tirsdage?)\b/iu, 2], [/\b(?:wed(?:nesday)?s?|onsdage?)\b/iu, 3], [/\b(?:thu(?:rs(?:day)?)?s?|torsdage?)\b/iu, 4], [/\b(?:fri(?:day)?s?|fredage?)\b/iu, 5], [/\b(?:sat(?:urday)?s?|lørdage?)\b/iu, 6]];
export const weekdays = (s: string) => WD.flatMap(([re, n]) => (re.test(s) ? [n] : []));
export const clashIn = (s: string) => /\b(swap|both|replace)\b/iu.exec(s)?.[1].toLowerCase() as Clash | undefined;
export const timeIn = (s: string) => { const m = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/u.exec(s); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : undefined; };
export const ALL = /^(?:all|every\w*|alle?|alt)$/iu;
export const EVERY = /\b(?:every|each|always|weekly|for good|from now|permanent\w*|hver|altid|fast|fremover)\b/iu;
const dateFor = (today: string, wd: number, back?: boolean) => addDays(today, back ? -((weekdayOf(today) - wd + 7) % 7) : (wd - weekdayOf(today) + 7) % 7);
/** The days a text names: dates as they are, weekdays as the next one, or the last one with `back` (today counts in both). Null: none named. */
export function daysIn(s: string, today: string, back?: boolean): string[] | null {
  const dates = (s.match(/\d{4}-\d{2}-\d{2}/gu) ?? []).filter(isDayKey);
  if (dates.length) return dates;
  if (/\b(?:today|tonight|(?<!from )now|this (?:morning|afternoon|evening)|i dag|i aften|nu)\b/iu.test(s)) return [today];
  if (/\b(?:day after tomorrow|i overmorgen)\b/iu.test(s)) return [addDays(today, 2)];
  if (/\b(?:tomorrow|i morgen)\b/iu.test(s)) return [addDays(today, 1)];
  if (/\b(?:day before yesterday|i forgårs)\b/iu.test(s)) return [addDays(today, -2)];
  if (/\b(?:yesterday|last night|i går|i nat)\b/iu.test(s)) return [addDays(today, -1)];
  const wds = weekdays(s);
  return wds.length ? wds.map((n) => dateFor(today, n, back)) : null;
}
/** A day in words becomes its date, so a button tapped tomorrow still means the day it was offered for (Codex, PR #212). */
export const dated = (s: string, today: string, back?: boolean) => {
  const days = EVERY.test(s) ? null : daysIn(s, today, back);
  return days ? [days.join(' to '), clashIn(s), timeIn(s)].filter(Boolean).join(' ') : s;
};
/** words of `when` that name no day the app can read: "next time" is not every time */
export const unread = (s: string) => !EVERY.test(s) && !daysIn(s, '2026-01-01') && /\p{L}/u.test(s.replace(/\b(?:swap|both|replace)\b/giu, ''));

const n = (s: string) => Number(s.replace(',', '.'));
const KG = /(?:@\s*)?(\d+(?:[.,]\d+)?)\s*(?:kg|kilos?)(?!\p{L})/u;
/** "85 kg": what the sets left in the open workout weigh. A routine holds no weight, the app works it out from last time. */
export const weightOf = (text: string): number | undefined => { const m = KG.exec(text.toLowerCase()); return m ? n(m[1]) : undefined; };
/** "3x5-8 rest 180", "4 sets", "8-12 reps", "3x45s", "2 warm-ups"; a weight is no number of reps */
export function numbersOf(text: string): ItemNumbers {
  let s = ` ${text.toLowerCase().replace(/[–—]/gu, '-').replace(/×/gu, 'x').replace(KG, ' ')} `;
  const out: ItemNumbers = {};
  const take = (re: RegExp, f: (m: RegExpExecArray) => void) => { const m = re.exec(s); if (m) { f(m); s = s.replace(m[0], ' '); } };
  take(/(?:rest|pause|hvil)\D{0,4}(\d+):([0-5]\d)(?:\s*min\w*)?/u, (m) => { out.restSec = n(m[1]) * 60 + n(m[2]); });
  // "2-3 min" is in between; "rest 3" can only be minutes, "rest 5 seconds" says what it is
  if (out.restSec === undefined) take(/(?:rest|pause|hvil)\D{0,4}(\d+(?:[.,]\d+)?)(?:\s*-\s*(\d+(?:[.,]\d+)?))?\s*(min\w*|se[ck]\w*|s\b)?/u, (m) => {
    const mid = m[2] ? (n(m[1]) + n(m[2])) / 2 : n(m[1]);
    out.restSec = Math.round(mid * (m[3] ? (m[3].startsWith('min') ? 60 : 1) : mid < 10 ? 60 : 1));
  });
  take(/(\d+)\s*(?:warm-?\s?ups?(?: sets?)?|opvarmnings?\w*)|(?:warm-?\s?ups?|opvarmning)\D{0,3}(\d+)/u, (m) => { out.warmupSets = n(m[1] ?? m[2]); });
  const sets = (m: RegExpExecArray) => { out.workingSets = n(m[1]); };
  // "4xmax" is four sets of as many as go: the usual reps stand, the sets are what they said
  take(/(\d+)\s*x\s*(?=\d)/u, sets);
  if (out.workingSets === undefined) take(/(\d+)\s*x\s*(?:max\w*|amrap|failure|f(?!\p{L})|(?:til )?udmattelse)/u, sets);
  if (out.workingSets === undefined) take(/(\d+)\s*(?:sets?|sæt)(?!\p{L})(?:\s*(?:of|x|a|á|af))?/u, sets);
  take(/(\d+(?:[.,]\d+)?)\s*(km|min\w*|s|sec\w*|sek\w*|m)(?!\p{L})/u, (m) => {
    if (m[2] === 'km') out.targetDistanceM = n(m[1]) * 1000; else if (m[2] === 'm') out.targetDistanceM = n(m[1]);
    else out.targetDurationSec = n(m[1]) * (m[2].startsWith('min') ? 60 : 1);
  });
  take(/(\d+)\s*(?:-|to|til)\s*(\d+)/u, (m) => { out.repMin = n(m[1]); out.repMax = n(m[2]); });
  if (out.repMin === undefined) take(/(\d+)/u, (m) => { out.repMin = out.repMax = n(m[1]); });
  return out;
}

// ── finding what a name means ────────────────────────────

/** the English name: what the model reads and writes */
export const titleOf = (id: string, records: AnyRecord[]) => exerciseInfo(id, records).name;
const pool = (records: AnyRecord[]) => [...CATALOG, ...(records.filter((r): r is CustomExercise => r.kind === 'exercise' && !r.deleted) as unknown as CatalogExercise[])];
/** Among some exercises (a routine's), else among all the app knows. */
export function findExercise(records: AnyRecord[], said: string, within?: string[]): { id: string } | { close: string[]; both?: true } {
  const all = pool(records);
  if (all.some((x) => x.id === said.trim()) && (!within || within.includes(said.trim()))) return { id: said.trim() };
  const hits = matchExercises(said, within ? all.filter((x) => within.includes(x.id)) : all);
  const [a, b] = hits;
  if (a && a.score >= (within ? 0.4 : SURE)) {
    // "curl" where the routine has two of them; among all exercises a tie goes to the usual one
    if (within && b && a.score < 0.9 && a.score - b.score < TIE) return { close: hits.filter((h) => a.score - h.score < TIE).map((h) => titleOf(h.exercise.id, records)), both: true };
    return { id: a.exercise.id };
  }
  return { close: (hits.length ? hits.map((h) => h.exercise.id) : within ?? []).slice(0, 6).map((id) => titleOf(id, records)) };
}
export const fold = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\b(?:day|dag|workout|routine|the|my)\b/gu, ' ').trim();
export function findRoutine(records: AnyRecord[], said: string): Routine | undefined {
  const all = routineList(records), w = fold(said), plain = (s: string) => s.trim().toLowerCase();
  const exact = all.find((r) => plain(r.name) === plain(said));
  if (exact || !w) return exact;
  // "Pull" and "Pull Day" can both exist: a name that fits two is asked about, never guessed
  const same = all.filter((r) => fold(r.name) === w), fits = same.length ? same : all.filter((r) => ` ${fold(r.name)} `.includes(` ${w} `));
  return fits.length === 1 ? fits[0] : undefined;
}

// ── a routine in words ───────────────────────────────────

/** "3x5-8", "3x40s" */
export const RANGE = (i: RoutineItem, records: AnyRecord[]) => {
  const type = exerciseInfo(i.exerciseId, records).logType;
  return type === 'duration' ? `${i.workingSets ?? 3}x${i.targetDurationSec ?? 40}s` : type === 'distance' ? (i.targetDistanceM ? `${i.workingSets ?? 1}x${i.targetDistanceM}m` : `${i.workingSets ?? 1}x`)
    : `${i.workingSets ?? 3}x${i.repMin === i.repMax ? i.repMin : `${i.repMin}-${i.repMax}`}`;
};
export const listed = (records: AnyRecord[], items: RoutineItem[]) => runs(items).map((run) => run.map((i) => `${titleOf(i.exerciseId, records)} ${RANGE(i, records)}${i.note ? ` (note: ${i.note})` : ''}`).join(' + ')).join(', ');
/** "bench press 3x5-8 rest 150, incline dumbbell press 3x8-10 + cable fly 3x12, plank 3x40s": the exercises of a routine; a plus means done in turn. */
export function itemsIn(records: AnyRecord[], said: string): { items: RoutineItem[] } | { why: string } {
  const items: RoutineItem[] = [];
  for (const [part, more] of said.split(/[;\n]|,(?!\d)(?!\s*(?:rest|pause|hvil)\b)/iu).flatMap((x) => { const each = x.split(/\s\+\s/u).map((y) => y.trim()).filter(Boolean); return each.map((y, k) => [y, k > 0] as const); })) {
    // the numbers start at the first figure that isn't in a name; "21s" is no name in the app
    const m = /^(.*?)\s*[:,]?\s*(\d.*)?$/u.exec(part)!, got = findExercise(records, m[1].trim() || part);
    if (!('id' in got)) return { why: `"${m[1].trim()}" is not an exercise in the app. Closest: ${got.close.join(', ') || 'nothing'}` };
    if (items.some((i) => i.exerciseId === got.id)) return { why: `${titleOf(got.id, records)} is in it twice` };
    if (more) items.at(-1)!.supersetGroup ??= newId('ss');
    items.push({ ...newItem(records, got.id, numbersOf(m[2] ?? '')), ...(more ? { supersetGroup: items.at(-1)!.supersetGroup } : {}) });
  }
  return items.length ? { items } : { why: 'to needs the exercises' };
}

const AREAS: [RegExp, string[]][] = [
  [/^(?:push|pres)$/u, ['chest', 'shoulders', 'triceps']], [/^(?:pull|træk)$/u, ['back', 'biceps']], [/^(?:arms?|arme?)$/u, ['biceps', 'triceps']], [/^(?:legs?|lower(?: body)?|ben|underkrop)$/u, ['quads', 'hamstrings', 'calves']],
  [/^(?:upper(?: body)?|overkrop)$/u, ['back', 'chest', 'shoulders', 'biceps', 'triceps']], [/^(?:full ?body|whole body|hele kroppen|helkrop)$/u, ['quads', 'chest', 'back', 'hamstrings', 'shoulders', 'core']],
  [/^(?:abs?|stomach|mave|mavemuskler)$/u, ['core']], [/^(?:lats?|traps?)$/u, ['back']], [/^(?:pecs?|brystet)$/u, ['chest']], [/^(?:delts?|shoulder|skulder)$/u, ['shoulders']], [/^(?:hams?|hammies)$/u, ['hamstrings']], [/^(?:quad|forlår)$/u, ['quads']], [/^(?:bum|butt|bag?ller?|numse|balder)$/u, ['glutes']], [/^calf$/u, ['calves']],
];
/** "chest and triceps, some shoulders, no dips": muscles and nothing but muscles; undefined when a word is something else. */
export function musclesIn(said: string, records: AnyRecord[]): { focus: Focus[]; skip: string[] } | undefined {
  const focus: Focus[] = [], skip: string[] = [];
  for (const raw of said.toLowerCase().split(/[,;+&\n]|(?<!\p{L})(?:and|og|with|med)(?!\p{L})/u).map((x) => x.trim()).filter(Boolean)) {
    const not = /^(?:no|not|without|but no|uden|ikke|ingen) (.+)$/u.exec(raw)?.[1];
    if (not) { const x = findExercise(records, not); if (!('id' in x)) return; skip.push(x.id); continue; }
    const light = /^(?:some|a (?:bit|little)(?: of)?|lidt|noget) /u.test(raw), w = raw.replace(/^(?:some|a (?:bit|little)(?: of)?|lidt|noget|only|just|kun|bare) /u, '').replace(/ (?:day|workout|dag|træning|only|kun)$/u, '');
    const found = Object.keys(MUSCLE_WORDS).filter((m) => m !== 'cardio' && (m === w || MUSCLE_WORDS[m].da.toLowerCase() === w)), all = found.length ? found : AREAS.find(([re]) => re.test(w))?.[1];
    if (!all) return;
    for (const muscle of all) if (!focus.some((f) => f.muscle === muscle)) focus.push({ muscle, ...(light ? { light } : {}) });
  }
  return focus.length ? { focus, skip } : undefined;
}
/** What a workout for one day is made of: muscles ("chest and triceps", the app picks from what they do) or its exercises. */
export function dayItems(records: AnyRecord[], said: string, lang: Lang): { items: RoutineItem[]; name?: string } | { why: string } {
  const m = musclesIn(said, records);
  if (!m) return itemsIn(records, said);
  const items = pickFor(records, m.focus, m.skip).map((id) => newItem(records, id));
  const words = m.focus.map((f) => MUSCLE_WORDS[f.muscle][lang]);
  return { items, ...(words.length <= 3 ? { name: words.map((w, i) => (i ? w.toLowerCase() : w)).join(' + ') } : {}) };
}
