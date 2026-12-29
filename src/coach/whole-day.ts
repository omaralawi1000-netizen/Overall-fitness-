import type { AnyRecord, FoodLog } from '../engine/model';
import { mergeNumberWords, NUMBER_WORDS } from '../engine/parse/words';
import { momentOn } from '../engine/when';
import { setsOf } from '../engine/workout';
import { nightOn } from '../health/sleep';
import type { ModelReply } from './coach';
import { namedMeal } from './command-scope';
import { among, amounts, nameWords, sameFood } from './corrections';
import { readSport } from '../engine/parse/sport';
import { foodAnywhere } from '../food/sure';
import { plainName } from '../food/library';
import { bare, exerciseFor } from './own-log';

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
const partWith = (text: string, food: string) => { const own = nameWords(food); return partsOf(text).find((p) => { const w = nameWords(p); return own.some((x) => x.length > 2 && w.includes(x)); }); };
/** the night that is in, near what he says it was */
const nightIn = (live: AnyRecord[], day: string, minutes: number, c: DayCtx) => { const n = nightOn(live, day, c); return n && n !== 'unsure' && Math.abs(n.minutes - minutes) <= 45 ? live.find((r) => (r.kind === 'healthDay' || r.kind === 'sleep') && r.day === day) : undefined; };
const dayOf = (a: Act, today: string) => ('day' in a && a.day) || today;

/** Several parts of a day in one message: meals, the night, training, water, a weigh-in. Three foods for lunch are one meal. */
export function tellsDay(actions: Act[], text: string): boolean {
  const kinds = new Set(actions.flatMap((a) => (a.how !== 'do' ? [] : a.name === 'log_food' ? [a.meal ?? 'food'] : a.name === 'log_sets' || a.name === 'log_activity' ? ['training'] : ['log_water', 'log_sleep', 'log_weight'].includes(a.name) ? [a.name] : [])));
  return kinds.size >= 3 || (kinds.size === 2 && text.trim().split(/\s+/u).length >= 15);
}

const CLOCK = /(?<!\p{L})(?:at|around|kl\.?|klokken|omkring|ved)\s+(?:kl\.?\s*|klokken\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|o['’]?clock)?(?=\s*$|\s+(?:for|in|i|we|and|with|but|this|om|jeg|vi|og|med|men|til)(?!\p{L}))/giu;
/** Which half of the day a bare "six" is: what he ate says it, and training is after noon unless he says morning. */
const HALF: Record<string, (h: number, part: string) => 0 | 12 | undefined> = {
  breakfast: (h) => (h >= 4 ? 0 : undefined), lunch: (h) => (h >= 10 ? 0 : h <= 5 ? 12 : undefined), dinner: (h) => (h >= 3 ? 12 : undefined),
  sport: (h, part) => (h >= 10 || /(?<!\p{L})(?:morning|early|morges|morgenen|tidligt)(?!\p{L})/iu.test(part) ? 0 : 12), other: (h) => (h <= 5 ? 12 : undefined),
};
/**
 * "a wrap for lunch around one" is 13:00, "a kebab at six" for dinner 18:00. With two times in one part it is the first one after the
 * thing, else the last one before it. Half a clock with nothing to tell which half it is, is no time.
 */
function clockIn(part: string, kind: string, thing: string[] = []): { h: number; min: number } | undefined {
  const t = mergeNumberWords(part.toLowerCase().trim().split(/\s+/u), true).map((w) => NUMBER_WORDS[w] ?? w).join(' ');
  const all = [...t.matchAll(CLOCK)], from = Math.max(-1, ...thing.map((w) => t.indexOf(w)));
  const m = all.find((x) => x.index > from) ?? all.at(-1);
  if (!m) return;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  if (h > 23 || min > 59) return;
  if (m[3] === 'am' || m[3] === 'pm') return h > 12 ? undefined : { h: (h % 12) + (m[3] === 'pm' ? 12 : 0), min };
  if (h > 12 || h === 0) return { h, min };
  const half = h === 12 ? 0 : (HALF[kind] ?? HALF.other)(h, t);
  return half === undefined ? undefined : { h: h + half, min };
}
const past = (day: string, clock: { h: number; min: number } | undefined, c: DayCtx, minutes = 0) => { const at = clock && momentOn(day, clock, c.tz, c.dayStart); return at && at + minutes * 60_000 <= c.now ? at : undefined; };

/** With the time he says it was: in the part that names the food or the sport, or the part that names its meal. A time still to come is none. */
function timed(a: Act, text: string, c: DayCtx): Act {
  if (a.how !== 'do') return a;
  if (a.name === 'log_food' && !a.replaces) {
    const own = partWith(text, a.food), meal = a.meal ?? 'other';
    const at = past(dayOf(a, c.today), (own ? clockIn(own, meal, nameWords(a.food)) : undefined) ?? partsOf(text).flatMap((p) => (a.meal && namedMeal(p) === a.meal ? clockIn(p, meal) ?? [] : []))[0], c);
    return at ? { ...a, at } : a;
  }
  if (a.name === 'log_activity' && !a.start) {
    const own = partsOf(text).filter((p) => readSport(p, c.lang)?.type === a.type), start = own.length === 1 ? clockIn(own[0], 'sport') : undefined;
    return start && past(dayOf(a, c.today), start, c, a.minutes ?? 120) ? { ...a, start } : a;
  }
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
      const part = partWith(text, a.food);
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
