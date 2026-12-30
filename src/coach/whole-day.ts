import type { AnyRecord, FoodLog } from '../engine/model';
import { clocksIn, type SaidClock } from '../engine/parse/clock';
import { momentOn, type Clock } from '../engine/when';
import { setsOf } from '../engine/workout';
import { nightOn } from '../health/sleep';
import type { ModelReply } from './coach';
import { namedMeal } from './command-scope';
import { among, amounts, nameWords, sameFood } from './corrections';
import { readSport } from '../engine/parse/sport';
import { foodAnywhere } from '../food/sure';
import { plainName } from '../food/library';
import { bare, exerciseFor, sportOf } from './own-log';

/**
 * The whole day told in one go (Omar, 29 Dec, one of the five he said yes to): "slept seven hours, skyr for breakfast, a wrap around one,
 * trained push, wrestling, pasta for dinner, like two litres of water". The AI reads it. Here: what was in the log before he told it doesn't
 * go in twice, "two litres" is the whole day's water, and a time he says goes with the food.
 */
type Act = ModelReply['actions'][number];
export interface DayCtx { records: AnyRecord[]; now: number; tz: string; today: string; dayStart: number; lang: 'en' | 'da' }

const ONCE_MORE = /(?<!\p{L})(?:another|again|one more|second|seconds|extra|more|igen|endnu|til|ekstra|mere)(?!\p{L})/iu;
/** "I had skyr for breakfast, then a wrap around one": one part each */
const partsOf = (text: string) => text.split(/[;\n]|[.,](?!\d)|(?<!\p{L})(?:then|afterwards|derefter|bagefter|så)(?!\p{L})/iu).filter((x) => x.trim());
const LATER = /(?<!\p{L})(?:tomorrow|i morgen|supposed|going to|gonna|skulle have)(?!\p{L})/iu;
const named = (food: string) => nameWords(food).filter((x) => x.length > 2 && !/^(?:with|and|med|from|the)$/u.test(x));
/** the parts that name this food; what is only planned is none of them */
const partsWith = (text: string, food: string) => { const own = named(food); return partsOf(text).filter((p) => { const w = nameWords(p); return !LATER.test(p) && own.some((x) => w.includes(x)); }); };
/** the part it is told in: with the food named twice ("chicken for lunch … mom's chicken and rice") the one that names its meal */
const partWith = (text: string, food: string, meal?: string) => { const all = partsWith(text, food); return all.length < 2 ? all[0] : all.find((p) => meal && namedMeal(p) === meal); };
/** the night that is in, near what he says it was */
const nightIn = (live: AnyRecord[], day: string, minutes: number, c: DayCtx) => { const n = nightOn(live, day, c); return n?.state === 'known' && Math.abs(n.night.minutes - minutes) <= 45 ? live.find((r) => (r.kind === 'healthDay' || r.kind === 'sleep') && r.day === day) : undefined; };
const dayOf = (a: Act, today: string) => ('day' in a && a.day) || today;

/** Several parts of a day in one message: meals, the night, training, water, a weigh-in. Three foods for lunch are one meal. */
export function tellsDay(actions: Act[], text: string): boolean {
  const kinds = new Set(actions.flatMap((a) => (a.how !== 'do' ? [] : a.name === 'log_food' ? [a.meal ?? 'food'] : a.name === 'log_sets' || a.name === 'log_activity' ? ['training'] : ['log_water', 'log_sleep', 'log_weight'].includes(a.name) ? [a.name] : [])));
  return kinds.size >= 3 || (kinds.size === 2 && text.trim().split(/\s+/u).length >= 15);
}

/** Which half of the day a bare "six" is: what he ate says it, and training is after noon unless he says morning. */
const HALF: Record<string, (h: number, part: string) => 0 | 12 | undefined> = {
  breakfast: (h) => (h >= 4 ? 0 : undefined), lunch: (h) => (h >= 10 ? 0 : h <= 5 ? 12 : undefined), dinner: (h) => (h >= 3 ? 12 : undefined),
  sport: (h, part) => (h >= 10 || /(?<!\p{L})(?:morning|early|morges|morgenen|tidligt)(?!\p{L})/iu.test(part) ? 0 : 12), other: (h) => (h <= 5 ? 12 : undefined),
};
/** "a wrap for lunch around one" is 13:00, "a kebab at six" for dinner 18:00. Half a clock with nothing to tell which half it is, is no time. */
function halved(x: SaidClock, kind: string, part: string): Clock | undefined {
  // nobody has dinner at noon: that time was something else's
  if (x.h >= 12 && ((kind === 'dinner' && x.h < 15) || (kind === 'breakfast' && x.h > 12) || (kind === 'lunch' && x.h > 17))) return;
  const half = x.sure || x.h === 0 || x.h >= 12 ? 0 : (HALF[kind] ?? HALF.other)(x.h, part);
  return half === undefined ? undefined : { h: x.h + half, min: x.min };
}
/** With two times in one part it is the first one after the thing, else the last one before it. */
function clockIn(part: string, kind: string, lang: 'en' | 'da', thing: string[] = []): Clock | undefined {
  const all = clocksIn(part, lang).filter((x) => !x.end), from = Math.max(-1, ...thing.map((w) => part.toLowerCase().indexOf(w)));
  const x = all.find((y) => y.at > from) ?? all.at(-1);
  return x && halved(x, kind, part);
}
const TRAINED = /(?<!\p{L})(?:train(?:ed|ing)?|gym|work(?:ed)? ?out|lift(?:ed|ing)|push|pull|legs?|upper|lower|full body|træn(?:ede|et|e|ing)?|styrke\p{L}*|ben|overkrop|underkrop|center|fitness)(?!\p{L})/iu;
/** "trained push at five … was done around quarter past six": when the workout began, and how long it took */
function workoutTime(text: string, day: string, c: DayCtx): { start: Clock; minutes?: number } | undefined {
  const parts = partsOf(text).filter((p) => !LATER.test(p)), k = parts.findIndex((p) => TRAINED.test(p) && clocksIn(p, c.lang).some((x) => !x.end) && !readSport(p, c.lang));
  if (k < 0) return;
  const from = clocksIn(parts[k], c.lang).find((x) => !x.end)!, start = halved(from, 'sport', parts[k]), at = past(day, start, c);
  if (!start || !at) return;
  const till = parts.slice(k).flatMap((p) => clocksIn(p, c.lang).filter((x) => x.end))[0];
  // the first such time after it began
  const min = till && [0, 12].map((h) => (till.h + h) * 60 + till.min - start.h * 60 - start.min).find((x) => x >= 10 && x <= 240);
  return { start, ...(min && past(day, start, c, min) ? { minutes: min } : {}) };
}
const past = (day: string, clock: Clock | undefined, c: DayCtx, minutes = 0) => { const at = clock && momentOn(day, clock, c.tz, c.dayStart); return at && at + minutes * 60_000 <= c.now ? at : undefined; };

/** "a banana before training", "en shake efter træning": half an hour before that day's workout began, a quarter after it ended */
const BY_TRAINING = new RegExp(`(?<!\\p{L})(before|pre|after|post|før|inden|efter)[\\s-]+(?:(?:my|the|i|we|jeg|vi|min)\\s+)?${TRAINED.source.replace('(?<!\\p{L})', '')}`, 'iu');
function aroundTraining(part: string | undefined, text: string, day: string, c: DayCtx): number | undefined {
  const by = part && BY_TRAINING.exec(part)?.[1].toLowerCase();
  if (!by) return;
  const told = workoutTime(text, day, c), start = told && past(day, told.start, c), done = c.records.filter((r) => r.kind === 'session' && !r.deleted && r.day === day && !!r.startedAt).at(-1);
  const from = start ?? (done?.kind === 'session' ? done.startedAt : undefined), to = start ? (told!.minutes ? start + told!.minutes * 60_000 : undefined) : done?.kind === 'session' ? done.endedAt : undefined;
  const at = /^(?:before|pre|før|inden)$/u.test(by) ? from && from - 30 * 60_000 : to && to + 15 * 60_000;
  return at && at <= c.now ? at : undefined;
}
/** With the time he says it was: in the part that names the food or the sport, or the part that names its meal. A time still to come is none. */
function timed(a: Act, text: string, c: DayCtx): Act {
  if (a.how !== 'do') return a;
  if (a.name === 'log_food' && !a.replaces) {
    const timedParts = partsWith(text, a.food).filter((p) => clocksIn(p, c.lang).some((x) => !x.end)), own = timedParts.find((p) => a.meal && namedMeal(p) === a.meal) ?? (timedParts.length === 1 ? timedParts[0] : undefined), meal = a.meal ?? 'other';
    const at = past(dayOf(a, c.today), (own ? clockIn(own, meal, c.lang, named(a.food)) : undefined) ?? partsOf(text).flatMap((p) => (a.meal && !LATER.test(p) && namedMeal(p) === a.meal ? clockIn(p, meal, c.lang) ?? [] : []))[0], c) ?? aroundTraining(partWith(text, a.food, a.meal), text, dayOf(a, c.today), c);
    return at ? { ...a, at } : a;
  }
  if (a.name === 'log_activity' && !a.start) {
    const own = partsOf(text).filter((p) => !LATER.test(p) && sportOf(p, c.lang).type === a.type && clocksIn(p, c.lang).length > 0), start = own.length === 1 ? clockIn(own[0], 'sport', c.lang) : undefined;
    return start && past(dayOf(a, c.today), start, c, a.minutes ?? 120) ? { ...a, start } : a;
  }
  if (a.name === 'log_sets') return { ...a, ...workoutTime(text, dayOf(a, c.today), c) };
  return a;
}
/** what the entry is called in his log */
const called = (r: FoodLog, c: DayCtx) => { const f = r.foodRef ? foodAnywhere(r.foodRef, c.records, c.now) : undefined; return (f ? plainName(f, c.lang) : r.name).split(',')[0]; };

/** What he told, without what was in already. Every entry in the log answers for one thing he says. */
export function toldDay(reply: ModelReply, text: string, c: DayCtx): ModelReply {
  let actions = reply.actions.map((a) => timed(a, text, c));
  if (!tellsDay(actions, text)) return actions.some((a, i) => a !== reply.actions[i]) ? { ...reply, actions } : reply;
  const live = c.records.filter((r) => !r.deleted), used = new Set<string>(), there: string[] = [], said = amounts(text);
  const waters = actions.filter((a) => a.how === 'do' && a.name === 'log_water');
  let total: string | undefined;
  const take = (r: AnyRecord | undefined, name: string) => { if (!r) return false; used.add(r.id); if (!there.includes(name)) there.push(name); return true; };
  actions = actions.flatMap((a): Act[] => {
    if (a.how !== 'do') return [a];
    const day = dayOf(a, c.today), free = live.filter((r) => r.day === day && !used.has(r.id));
    if (a.name === 'log_food' && !a.replaces) {
      const part = partWith(text, a.food, a.meal);
      if (part && ONCE_MORE.test(part)) return [a];
      const old = free.find((r): r is FoodLog => r.kind === 'food' && (!a.meal || r.meal === a.meal) && (sameFood(a.food, r) || r.name.toLowerCase() === a.food.toLowerCase()));
      const name = old && called(old, c);
      if (!old || !name || !take(old, name)) return [a];
      // he says how much this time: the entry was not right
      const now = part && among(amounts(part), a.amount) && a.unit === old.portion.unit && a.amount !== old.portion.amount;
      if (now) there.pop();
      return now ? [{ how: 'do', name: 'fix_food', foodId: old.id, amount: a.amount }] : [];
    }
    if (a.name === 'log_activity') return take(free.find((r) => r.kind === 'activity' && r.type === a.type), a.title ?? a.type) ? [] : [a];
    if (a.name === 'log_sets') {
      const id = exerciseFor(live, bare(a.exercise), undefined);
      const done = !!id && live.some((s) => s.kind === 'session' && s.day === day && s.state === 'finished' && setsOf(live, s.id).some((g) => g.slot.exerciseId === id && g.sets.some((x) => x.done)));
      if (done && !there.includes(bare(a.exercise))) there.push(bare(a.exercise));
      return done ? [] : [a];
    }
    if (a.name === 'log_weight') return take(free.find((r) => r.kind === 'bodyweight' && Math.abs(r.kg - a.kg) < 0.05), `${a.kg} kg`) ? [] : [a];
    // the watch's night is closer than "like seven hours"
    if (a.name === 'log_sleep' && !a.napMin) return take(nightIn(live, day, a.minutes, c), c.lang === 'da' ? 'søvn' : 'sleep') ? [] : [a];
    if (a.name === 'log_water' && waters.length === 1 && a.ml >= 1000 && among(said, a.ml)) {
      const had = free.reduce((n, r) => n + (r.kind === 'water' ? r.ml : 0), 0);
      if (!had) return [a];
      const n = (x: number) => x.toLocaleString(c.lang === 'da' ? 'da-DK' : 'en-GB');
      total = c.lang === 'da' ? `${n(had)} ml vand stod der i forvejen.` : `${n(had)} ml water was already there.`;
      return a.ml - had >= 50 ? [{ ...a, ml: a.ml - had }] : [];
    }
    return [a];
  });
  const line = [there.length ? `${c.lang === 'da' ? 'Stod der i forvejen' : 'Already in your log'}: ${there.join(', ')}.` : '', total ?? ''].filter(Boolean).join(' ');
  return { ...reply, actions, say: line ? `${reply.say}\n\n${line}`.trim() : reply.say };
}
