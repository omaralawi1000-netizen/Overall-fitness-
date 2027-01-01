/**
 * The Coach's hands for the food log beyond logging and fixing (in-app.ts has the tool): move, copy or remove foods and
 * whole meals on any day, close a day, and the saved ones: meals, recipes, foods of their own.
 */
import type { AnyRecord, FoodItem, FoodLog, FoodPart } from '../engine/model';
import type { Op } from '../engine/plan';
import { addDays, diffDays } from '../engine/time';
import { dayWord } from '../engine/week-words';
import { fmtNum } from '../engine/units';
import { noonOf } from '../engine/when';
import { settingsIn } from '../engine/log';
import { after } from '../engine/week';
import { amountLabel, copyFoods, markComplete } from '../food/day';
import { addOwnFood, addRecipe, changeItem, itemFood, logMeal, partOf, recipeNumbers, removeItem, saveMeal, savedItems, type OwnFoodInput } from '../food/items';
import { loggedName } from '../food/library';
import { changeFood, defaultMeal, foodRecord, logFoods, pickOf, removeFoods, type LogItem } from '../food/log';
import { readSurely } from '../food/sure';
import { dayFood } from '../food/totals';
import type { Food } from '../food/types';
import { eatenFoods, lessonsIn, mealsFor, type Slot } from '../home/usual';
import { namedMeal } from './command-scope';
import { daysIn, type Env, EVERY, type PlanStep, type Tried } from './plan-words';

export const FOOD_CHANGES = new Set(['eat', 'move_food', 'copy_food', 'remove_food', 'wrong_food', 'day_eaten', 'save_meal', 'log_saved', 'recipe', 'own_food', 'forget_saved']);

const MEAL: Record<string, [string, string]> = { breakfast: ['breakfast', 'morgenmad'], lunch: ['lunch', 'frokost'], dinner: ['dinner', 'aftensmad'], snack: ['snacks', 'mellemmåltid'] };
const foodsOn = (records: AnyRecord[], day: string) => records.filter((r): r is FoodLog => r.kind === 'food' && !r.deleted && r.day === day).sort((a, b) => a.at - b.at);
const fold = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const FILLER = /(?<!\p{L})(?:the|my|a|an|some|of|from|for|at|in|on|to|whole|entire|all|food|foods|meal|that|this|it|den|det|de|min|mit|mine|hele|til|fra|på|maden|mad|noget|alt)(?!\p{L})/giu;
const ALL = /^(?:all|everything|all of it|the whole day|whole day|alt|det hele|hele dagen)$/iu;
const num = (s: string) => Number(s.replace(',', '.'));
const n0 = (v: number) => Math.round(v);

/** "yesterday", "Friday", "Friday 11 December" */
export const dayIs = (day: string, env: Env) => (diffDays(day, env.today) === -1 ? (env.lang === 'da' ? 'i går' : 'yesterday') : dayWord(day, env.today, env.lang));

/** What "my usual breakfast" means: counted as for Home's one-tap meal, only less strictly, since they ask for it themselves. */
export const usualOf = (records: AnyRecord[], env: Env, slot: Slot) => mealsFor(eatenFoods(records, settingsIn(records)?.dayStartHour ?? 0), env.today, slot, env.tz, lessonsIn(records)).asked;

/** The foods a text means on a day: all, a meal, or named ones ("the skyr", "skyr 500 g", "lunch rice and chicken"). */
function foodsNamed(records: AnyRecord[], said: string, day: string, env: Env): { foods: FoodLog[]; meal?: string } | { why: string } {
  const on = foodsOn(records, day), say = (f: FoodLog) => `${loggedName(f)} ${amountLabel(f)} (${f.meal})`;
  if (!on.length) return { why: `nothing is logged on ${dayIs(day, env)}` };
  const id = on.find((f) => f.id === said.trim());
  if (id) return { foods: [id] };
  if (ALL.test(said.trim())) return { foods: on };
  const meal = namedMeal(said) ?? (/(?<!\p{L})snacks?(?!\p{L})/iu.test(said) ? 'snack' : undefined);
  const here = meal ? on.filter((f) => f.meal === meal) : on;
  const words = (s: string) => fold(s.replace(FILLER, ' ')).split(' ').filter((w) => w.length > 1 && !/^\d+(?:g|ml|kg|stk|pcs|x)?$/u.test(w) && !['gram', 'grams', 'portion', 'portions', 'breakfast', 'morgenmad', 'morgenmaden', 'lunch', 'frokost', 'frokosten', 'dinner', 'aftensmad', 'aftensmaden', 'snack', 'snacks', 'mellemmåltid'].includes(w));
  if (meal && !words(said).length) return here.length ? { foods: here, meal } : { why: `there is no ${meal} on ${dayIs(day, env)}. There is: ${on.map(say).join(', ')}` };
  const like = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a)));
  const hits = (part: string) => {
    const w = words(part), has = (f: FoodLog) => { const x = fold(`${f.name} ${loggedName(f)} ${loggedName(f, 'da')} ${f.brand ?? ''}`).split(' '); return !!w.length && w.every((k) => x.some((y) => like(k, y))); };
    const named = here.filter(has), figure = (part.match(/\d+(?:[.,]\d+)?/gu) ?? []).map(num);
    const exact = figure.length ? named.filter((f) => figure.includes(f.portion.amount) || figure.includes(f.grams ?? -1)) : [];
    return exact.length ? exact : named;
  };
  const whole = hits(said), parts = whole.length ? [said] : said.split(/[,;\n]|\s(?:and|og|&|\+)\s/iu).filter((p) => words(p).length);
  const out: FoodLog[] = [];
  for (const p of parts) {
    const got = hits(p);
    if (!got.length) return { why: `"${p.trim()}" is not in ${dayIs(day, env)}'s log. There is: ${on.map(say).join(', ')}` };
    // logged twice by mistake: either of them is the one, and the later one goes
    if (got.length > 1 && new Set(got.map(say)).size === 1) got.splice(0, got.length - 1);
    if (got.length > 1) return { why: `"${p.trim()}" can be ${got.map(say).join(' or ')}: say it with its amount or meal` };
    if (!out.includes(got[0])) out.push(got[0]);
  }
  return out.length ? { foods: out } : { why: `thing needs a food, a meal or all. There is: ${on.map(say).join(', ')}` };
}

/** These same foods in the same amounts are in that meal of that day already: he tapped his usual breakfast and says it too. */
export const loggedAlready = (records: AnyRecord[], foods: FoodLog[], day: string, meal?: string) => {
  const key = (f: FoodLog, m = f.meal) => `${m} ${f.name} ${f.portion.amount} ${f.portion.unit}`, on = foodsOn(records, day).map((f) => key(f));
  return foods.every((f) => on.includes(key(f, (meal ?? f.meal) as FoodLog['meal'])));
};

const partKcal = (xs: { nutrients: FoodPart['nutrients'] }[], k: 'kcal' | 'protein') => n0(xs.reduce((s, x) => s + (x.nutrients[k] ?? 0), 0));
/** what a day adds up to, for the model: it never counts itself */
function dayIsThen(records: AnyRecord[], day: string): string {
  const { sum } = dayFood(records, day, settingsIn(records)?.dayStartHour ?? 0), goal = settingsIn(records)?.targets;
  const of = (v = 0, g?: number) => `${n0(v)}${g ? ` of ${n0(g)}` : ''}`;
  return ` The log of ${day} is then ${of(sum.kcal, goal?.kcal)} kcal and ${of(sum.protein, goal?.protein)} g protein.`;
}

const USUAL_MEAL = /(?<!\p{L})(?:usual|normal|sædvanlig\p{L}*|plejer)(?!\p{L})/iu, LOGGED = 'logged ';
/** A meal eaten before, as `to` of an `eat` step: these very logs. */
export const eatenBefore = (foods: FoodLog[]) => LOGGED + foods.map((f) => f.id).join(' ');
/** The foods of a meal to eat now: their usual one, a saved one, one eaten before, or foods with amounts. The app counts them, so numbers of the model's own don't get in. */
function mealParts(records: AnyRecord[], said: string, env: Env): { parts: FoodPart[]; refs?: string } | { why: string } {
  const ids = said.startsWith(LOGGED) ? said.slice(LOGGED.length).split(' ') : undefined;
  const slot = !ids && USUAL_MEAL.test(said) ? (namedMeal(said) ?? (/snack|mellemmåltid/iu.test(said) ? 'snack' : undefined)) as Slot | undefined : undefined, usual = slot && usualOf(records, env, slot);
  if (slot && !usual) return { why: `no ${slot} is eaten often enough to be the usual one: name the foods` };
  const refs = ids ?? usual?.refs;
  if (refs) {
    const foods = refs.flatMap((id) => records.find((r): r is FoodLog => r.id === id && r.kind === 'food' && !r.deleted) ?? []);
    return foods.length === refs.length ? { parts: foods.map(partOf), refs: eatenBefore(foods) } : { why: 'that meal is no longer in the log' };
  }
  const saved = savedItems(records, 'meal').find((x) => fold(x.name) === fold(said));
  if (saved?.parts?.length) return { parts: saved.parts };
  const parts = partsFrom(records, said, env, true);
  return Array.isArray(parts) ? { parts } : parts;
}

export function foodStep(records: AnyRecord[], s: PlanStep, env: Env): Tried {
  const da = env.lang === 'da', t = (en: string, d: string) => (da ? d : en), thing = s.exercise.trim(), at = env.now, tz = env.tz;
  const day = daysIn(s.when, env.today, true)?.[0] ?? env.today;
  if (day > env.today && s.change !== 'copy_food') return { why: 'that day has not come yet' };
  const w = { at: day === env.today ? at : noonOf(day, tz, at), tz, dayStartHour: settingsIn(records)?.dayStartHour ?? 0 };
  const some = (foods: FoodLog[], meal?: string) => (meal && foods.length > 1 ? `${MEAL[meal][da ? 1 : 0]} (${foods.length})` : foods.length > 3 ? t(`${foods.length} foods`, `${foods.length} ting`) : foods.map((f) => `${loggedName(f, env.lang)}, ${amountLabel(f, env.lang)}`).join('; '));
  const then = (ops: Op[], ...days: string[]) => { const now = after(records, { ops }, env.today); return [...new Set(days)].map((d) => dayIsThen(now, d)).join(''); };

  switch (s.change) {
    case 'move_food': case 'copy_food': {
      const mine = s.change === 'copy_food' && /(?<!\p{L})(?:usual|normal|sædvanlig|plejer)/iu.test(thing), slot = mine ? (namedMeal(thing) ?? (/snack|mellemmåltid/iu.test(thing) ? 'snack' : undefined)) as Slot | undefined : undefined, usual = slot && usualOf(records, env, slot);
      if (mine && !slot) return { why: 'say which meal: usual breakfast, lunch, dinner or snack' };
      if (slot && !usual) return { why: `no ${slot} is eaten often enough to be the usual one: copy the one from a day` };
      const got = usual ? { foods: usual.refs.flatMap((id) => records.find((r): r is FoodLog => r.id === id && r.kind === 'food') ?? []), meal: undefined } : foodsNamed(records, thing, day, env);
      if ('why' in got) return got;
      const meal = namedMeal(s.to) ?? (/snack/iu.test(s.to) ? 'snack' : undefined), to = daysIn(s.to, env.today, true)?.[0] ?? (s.change === 'copy_food' ? env.today : undefined);
      if (!meal && !to) return { why: 'to needs a meal, a day or both' };
      if (to && to > env.today) return { why: 'food is logged on a day that has come' };
      const where = [...(to && (to !== day || s.change === 'copy_food') ? [dayIs(to, env)] : []), ...(meal ? [MEAL[meal][da ? 1 : 0]] : [])].join(', ');
      if (s.change === 'copy_food') {
        const made = copyFoods(got.foods, { day: to!, ...(meal ? { meal } : {}) }, { at: to === env.today ? at : noonOf(to!, tz, at), tz });
        if (!made?.ops) return { why: 'there is nothing to copy' };
        return { ops: made.ops, label: `${t('Copied', 'Kopierede')} ${some(got.foods, got.meal)} ${t('to', 'til')} ${where}: ${partKcal(got.foods, 'kcal')} kcal, ${partKcal(got.foods, 'protein')} g protein`, says: `${loggedAlready(records, got.foods, to!, meal) ? ' The same foods are in that meal already: this logs them a second time.' : ''}${then(made.ops, to!)}` };
      }
      const ops = got.foods.flatMap((f): Op[] => { const set = { ...(meal && f.meal !== meal ? { meal } : {}), ...(to && f.day !== to ? { day: to } : {}) }; return Object.keys(set).length ? [{ op: 'update', id: f.id, ifRev: f.rev, set }] : []; });
      return ops.length ? { ops, label: `${t('Moved', 'Flyttede')} ${some(got.foods, got.meal)} ${t('to', 'til')} ${where}`, ...(to && to !== day ? { says: then(ops, day, to) } : {}) } : { why: 'it stands there already' };
    }
    case 'remove_food': {
      const got = foodsNamed(records, thing, day, env);
      if ('why' in got) return got;
      const ops = removeFoods(got.foods).ops!;
      return { ops, label: `${t('Removed', 'Slettede')} ${some(got.foods, got.meal)}${day === env.today ? '' : ` (${dayIs(day, env)})`}`, says: then(ops, day) };
    }
    case 'wrong_food': return wrongFood(records, s, day, env, then);
    case 'day_eaten': {
      const on = !/^(?:no|not|open|nej|ikke|åben)/iu.test(s.to.trim()), a = markComplete(records, day, on, { at: w.at, tz });
      if (!a?.ops) return { why: on ? 'that day is closed already' : 'that day is open already' };
      return { ops: a.ops, label: on ? t(`All food for ${dayIs(day, env)} is logged`, `Al mad for ${dayIs(day, env)} er skrevet ned`) : t(`Food for ${dayIs(day, env)} is open again`, `Mad for ${dayIs(day, env)} er åben igen`), says: dayIsThen(records, day) };
    }
    case 'eat': {
      if (!thing) return { why: 'thing needs a short name for the meal' };
      const got = mealParts(records, s.to.trim(), env);
      if ('why' in got) return got;
      // had that meal already today: this one is a snack
      const usual = defaultMeal(w.at, tz, w.dayStartHour), meal = foodsOn(records, day).some((f) => f.meal === usual) ? 'snack' : usual;
      const { parts } = got, made = logMeal({ name: thing, type: 'meal', parts } as FoodItem, { ...w, meal });
      if ('error' in made) return { why: made.error };
      const ops = made.action.ops!, sums = `${fmtNum(partKcal(parts, 'kcal'), env.lang)} kcal, ${partKcal(parts, 'protein')} g protein`;
      return { ops, ...(got.refs ? { made: { to: got.refs } } : {}), label: `${t('Logged', 'Loggede')} ${thing}: ${sums}${day === env.today ? '' : ` (${dayIs(day, env)})`}`,
        says: ` Counted by the app: ${parts.map((p) => `${p.name} ${amountLabel(p)}, ${n0(p.nutrients.kcal ?? 0)} kcal${p.estimated ? ' (estimate)' : ''}`).join('; ')}. Together ${partKcal(parts, 'kcal')} kcal and ${partKcal(parts, 'protein')} g protein. Once eaten:${then(ops, day)}` };
    }
    case 'save_meal': {
      if (!thing) return { why: 'thing needs a name for the meal' };
      const got = foodsNamed(records, s.to || 'all', day, env);
      // not something that stands in the log: foods with amounts, read like when they are logged
      const read = 'why' in got ? partsFrom(records, s.to, env) : got.foods.map(partOf);
      if (!Array.isArray(read)) return { why: `${read.why}. ${'why' in got ? got.why : ''}` };
      const says = `${read.map((p) => `${p.name} ${amountLabel(p, env.lang)}`).join(', ')}: ${partKcal(read, 'kcal')} kcal, ${partKcal(read, 'protein')} g protein`;
      const old = savedItems(records, 'meal').find((x) => fold(x.name) === fold(thing));
      if (old) return { ops: [{ op: 'update', id: old.id, ifRev: old.rev, set: { parts: read } }], label: `${t('Changed the saved meal', 'Rettede det gemte måltid')} ${old.name}: ${says}` };
      const made = saveMeal(thing, read);
      return 'error' in made ? { why: made.error } : { ops: made.action.ops!, label: `${t('Saved the meal', 'Gemte måltidet')} ${thing}: ${says}` };
    }
    case 'log_saved': {
      const it = savedNamed(records, thing);
      if ('why' in it) return it;
      const meal = namedMeal(s.to);
      if (it.type === 'meal' && GRAMS.test(s.to)) return { why: `${it.name} is several foods: say how much of the whole meal, like half or 2, or log the foods with their own grams` };
      const times = howMany(s.to), made = it.type === 'meal' ? logMeal(it, { ...w, times, ...(meal ? { meal } : {}) }) : logOne(it, s.to, { ...w, ...(meal ? { meal } : {}) });
      if ('error' in made) return { why: made.error };
      const ops = made.action.ops!, rows = ops.flatMap((o) => (o.op === 'create' ? [o.record as unknown as FoodLog] : []));
      return { ops, label: `${t('Logged', 'Loggede')} ${it.type === 'meal' && times !== 1 ? `${fmtNum(times, env.lang, 2)} × ` : ''}${it.name}${rows.length === 1 ? `, ${amountLabel(rows[0], env.lang).replace(/^(?=\D+$)/u, '1 ')}` : ''}: ${partKcal(rows, 'kcal')} kcal, ${partKcal(rows, 'protein')} g protein${day === env.today ? '' : ` (${dayIs(day, env)})`}`, says: then(ops, day) };
    }
    case 'recipe': {
      if (!thing) return { why: 'thing needs the name of the dish' };
      let rest = s.to; const take = (re: RegExp) => { const m = re.exec(rest); if (m) rest = rest.replace(m[0], ' '); return m ? num(m[1]) : undefined; };
      const servings = take(/[,;.]?\s*(?:serves|makes|for|til)\s*(\d+)(?:\s*(?:servings?|portions?|people|portioner|personer))?/iu) ?? take(/[,;.]?\s*(\d+)\s*(?:servings?|portions?|portioner|personer)/iu);
      const cookedGrams = take(/[,;.]?\s*(?:cooked|weighs|vejer|færdig)\s*(?:weight\s*)?(\d+)\s*g(?:rams?)?/iu);
      const parts = partsFrom(records, rest, env);
      if (!Array.isArray(parts)) return parts;
      const n = recipeNumbers({ parts, servings, cookedGrams }), old = savedItems(records, 'recipe').find((x) => fold(x.name) === fold(thing));
      const label = (verb: string) => `${verb} ${thing}: ${servings && servings > 1 ? `${servings} ${t('servings of', 'portioner à')} ` : ''}${n0(n.perServing.kcal ?? 0)} kcal, ${n0(n.perServing.protein ?? 0)} g protein`;
      const says = ` In it: ${parts.map((p) => `${p.name} ${amountLabel(p)}${p.estimated ? ' (estimate)' : ''}`).join(', ')}. It is saved, not logged: log_saved logs a serving.`;
      if (old) { const made = changeItem(old, { ingredients: parts, ...(servings ? { servings } : {}), ...(cookedGrams ? { cookedGrams } : {}) }); return 'error' in made ? { why: made.error } : { ops: made.action.ops!, label: label(t('Changed the recipe', 'Rettede opskriften')), says }; }
      const made = addRecipe(thing, parts, { servings, cookedGrams });
      return 'error' in made ? { why: made.error } : { ops: made.action.ops!, label: label(t('Saved the recipe', 'Gemte opskriften')), says };
    }
    case 'own_food': {
      const f = ownFrom(thing, s.to);
      if ('why' in f) return f;
      const old = savedItems(records, 'own').find((x) => fold(x.name) === fold(thing)), made = old ? changeItem(old, f) : addOwnFood(f);
      if ('error' in made) return { why: made.error };
      return { ops: made.action.ops!, label: `${old ? t('Changed your food', 'Rettede din mad') : t('Added your food', 'Tilføjede din mad')} ${thing}: ${n0(f.per100.kcal!)} kcal${f.per100.protein !== undefined ? `, ${f.per100.protein} g protein` : ''} ${t('per', 'pr.')} 100 ${f.basis}`, says: ' It is saved, not logged: log_saved logs some of it.' };
    }
    default: {
      const it = savedNamed(records, thing);
      return 'why' in it ? it : { ops: removeItem(it).ops!, label: `${t('Forgot', 'Glemte')} ${it.name}`, says: ' What was logged from it stays.' };
    }
  }
}

/** "since 5 December", "the last nine days", "every time": the days up to today such a correction goes over */
const SINCE = /(?<!\p{L})(?:since|from|after|siden|fra)(?!\p{L})/iu, LAST = /(?:last|past|sidste|seneste)\s+(?:(\d+)\s+)?(day|week|month|dag|uge|måned)/iu;
export function spanIn(when: string, today: string): { from: string; to: string } | undefined {
  const days = daysIn(when, today, true) ?? [], last = LAST.exec(when);
  if (last) return { from: addDays(today, 1 - Number(last[1] ?? 1) * (/^(?:week|uge)/iu.test(last[2]) ? 7 : /^m/iu.test(last[2]) ? 31 : 1)), to: today };
  if (days.length > 1) { const [a, b] = [...days].sort(); return { from: a, to: b > today ? today : b }; }
  if (days.length && SINCE.test(when)) return { from: days[0], to: today };
  return EVERY.test(when) || /(?<!\p{L})(?:all|alle)(?!\p{L})/iu.test(when) ? { from: addDays(today, -365), to: today } : undefined;
}

/** "The rice I've been logging was cooked, not dry": the food it really was, on one day or in every log of it, with one Undo.
 *  Each keeps its own amount unless they said another. */
function wrongFood(records: AnyRecord[], s: PlanStep, day: string, env: Env, then: (ops: Op[], ...days: string[]) => string): Tried {
  const span = spanIn(s.when, env.today) ?? { from: day, to: day }, one = span.from === span.to, t = (en: string, d: string) => (env.lang === 'da' ? d : en);
  const inside = records.filter((r): r is FoodLog => r.kind === 'food' && !r.deleted && !!r.day && r.day >= span.from && r.day <= span.to).sort((a, b) => a.at - b.at);
  const hits = inside.filter((f) => { const got = foodsNamed([f], s.exercise, f.day!, env); return 'foods' in got && !got.meal; });
  if (!hits.length) { const got = foodsNamed(records, s.exercise, span.to, env); return { why: 'why' in got ? got.why : 'thing needs the food by its name, not the meal' }; }
  const names = [...new Set(hits.map((f) => loggedName(f, env.lang)))];
  if (names.length > 1) return { why: `"${s.exercise}" can be ${names.join(' or ')}: say which` };
  // "200 g" is another amount of the same food; "cooked rice" the same amount of another; "cooked rice 200 g" both
  const AMOUNT = /(\d+(?:[.,]\d+)?)\s*(g|gram|grams|ml)(?!\p{L})/iu, amount = s.to.includes('=') ? null : AMOUNT.exec(s.to), food = s.to.replace(amount?.[0] ?? '', ' ').replace(/\s+/gu, ' ').trim();
  const ops: Op[] = []; let name = names[0];
  for (const f of hits) {
    if (!/\p{L}/u.test(food)) {
      if (!amount) return { why: 'to needs the food it really was, or the right amount' };
      const made = changeFood(f, { qty: { amount: num(amount[1]), unit: amount[2].toLowerCase() === 'ml' ? 'ml' : 'g' } });
      if ('error' in made) return { why: made.error };
      ops.push(...made.action.ops!.map((o) => ({ ...o, ifRev: f.rev }) as Op));
      continue;
    }
    const basis = f.ml !== undefined && f.grams === undefined ? 'ml' : 'g', size = amount ? num(amount[1]) : f.grams ?? f.ml;
    if (!size) return { why: `${loggedName(f)} was logged without a weight: say in to how much it was` };
    // one with its own numbers ("rice, cooked 100 g = 130 kcal 2.7 protein") is scaled to what was eaten
    const read = partsFrom(records, food.includes('=') ? food : `${size} ${basis} ${food}`, env);
    if (!Array.isArray(read)) return read;
    if (read.length !== 1) return { why: 'to needs one food' };
    const p = read[0], k = size / (p.grams ?? p.ml ?? size), r1 = (v: number) => Math.round(v * k * 10) / 10;
    name = p.name;
    ops.push({ op: 'update', id: f.id, ifRev: f.rev, set: { name: p.name, foodRef: p.foodRef ?? null, brand: p.brand ?? null, dataSource: p.dataSource, state: null, estimated: !!p.estimated,
      portion: { amount: size, unit: basis }, grams: basis === 'g' ? size : null, ml: basis === 'ml' ? size : null, nutrients: Object.fromEntries(Object.entries(p.nutrients).map(([n, v]) => [n, r1(v as number)])) } });
  }
  const now = after(records, { ops }, env.today), changed = hits.map((f) => now.find((r) => r.id === f.id) as unknown as FoodLog), n = hits.length;
  const kcal = `${partKcal(hits, 'kcal')} → ${partKcal(changed, 'kcal')} kcal`, times = n > 1 ? t(` in ${n} places`, ` ${n} steder`) : '';
  const what = name === names[0] ? `${names[0]}${n > 1 ? '' : `, ${amountLabel(hits[0], env.lang)}`} → ${amountLabel(changed[0], env.lang)}` : `${names[0]} → ${loggedName(changed[0], env.lang)}`;
  return { ops, label: `${t('Corrected', 'Rettede')} ${what}${times}${one && span.to !== env.today ? ` (${dayIs(span.to, env)})` : ''}: ${kcal}`,
    says: one ? then(ops, span.to) : ` ${n} logs from ${hits[0].day} to ${hits.at(-1)!.day}, ${partKcal(hits.slice(-1), 'kcal')} → ${partKcal(changed.slice(-1), 'kcal')} kcal and ${partKcal(hits.slice(-1), 'protein')} → ${partKcal(changed.slice(-1), 'protein')} g protein in the last one.${then(ops, hits.at(-1)!.day!)}` };
}

function savedNamed(records: AnyRecord[], said: string): FoodItem | { why: string } {
  const all = savedItems(records), w = fold(said);
  const exact = all.filter((x) => fold(x.name) === w), fits = exact.length ? exact : all.filter((x) => w && (` ${fold(x.name)} `.includes(` ${w} `) || ` ${w} `.includes(` ${fold(x.name)} `)));
  if (fits.length === 1) return fits[0];
  return { why: fits.length ? `"${said}" can be ${fits.map((x) => x.name).join(' or ')}` : `nothing saved is called "${said}". Saved: ${all.map((x) => x.name).slice(0, 30).join(', ') || 'nothing yet'}` };
}

const GRAMS = /(\d+(?:[.,]\d+)?)\s*(g|gram|grams|ml)(?!\p{L})/iu;
/** "half", "double", "2 servings", "1/2"; one when no number is said */
const howMany = (said: string) => (/(?<!\p{L})(?:half|halv|halvdelen)(?!\p{L})|1\/2|½/iu.test(said) ? 0.5 : /(?<!\p{L})(?:double|twice|dobbelt)/iu.test(said) ? 2 : num(/\d+(?:[.,]\d+)?/u.exec(said)?.[0] ?? '1') || 1);
/** some of a saved recipe or own food: "2 servings", "half", "300 g", else one serving (or its first portion, else 100) */
function logOne(it: FoodItem, said: string, w: { at: number; tz: string; dayStartHour: number; meal?: string }) {
  const food = itemFood(it);
  if (!food) return { error: `the weight of ${it.name} is not known: save it again with grams, or log it as an estimate` };
  const { meal, ...when } = w, grams = GRAMS.exec(said), much = howMany(said);
  const p = food.portions.find((x) => /whole|hele/iu.test(said) && x.id === 'whole') ?? food.portions[0];
  // 100 ml of an oil weighs 90 g. A drink said in grams is near enough its millilitres; a millilitre of oats is not a gram
  const unit = grams?.[2].toLowerCase() === 'ml' ? 'ml' : 'g';
  if (grams && unit === 'ml' && food.basis === 'g' && !food.density) return { error: `${it.name} is kept by weight: say how many grams` };
  return logFoods([{ food, qty: grams ? { amount: num(grams[1]), unit: food.density ? unit : food.basis } : p ? { amount: much, unit: 'portion', portionId: p.id } : { amount: 100, unit: food.basis }, ...(meal ? { meal } : {}) }], when);
}

/** the likeliest of several kinds: cooked when they said cooked, raw when they said raw ("cooked potatoes" is no potato flour) */
const COOKED = /(?<!\p{L})(?:cooked|boiled|fried|baked|roasted|grilled|steamed|kogte?|stegte?|bagte?|grillede?|dampede?)(?!\p{L})/iu, UNCOOKED = /(?<!\p{L})(?:raw|dry|uncooked|rå|tørr?(?:e|et)?)(?!\p{L})/iu;
const asSaid = (foods: Food[], said: string): Food => [COOKED, UNCOOKED].flatMap((how) => (how.test(said) ? foods.find((f) => how.test(`${f.name} ${f.nameEn ?? ''}`)) ?? [] : []))[0] ?? foods[0];

/** "650 g chicken and rice", when that is a dish in their own log: the numbers it has there, for this much of it. "1 banana" is as much as they had last. */
function ownDish(records: AnyRecord[], line: string, one: boolean): FoodPart | undefined {
  const m = /^(\d+(?:[.,]\d+)?)\s*(g|gram|grams|ml)?\s+(?:of\s+)?(\D+)$/iu.exec(line), name = m && fold(m[3]);
  if (!m || !name || (one ? !!m[2] || num(m[1]) !== 1 : !m[2])) return;
  const last = records.reduce<FoodLog | undefined>((a, r) => (r.kind === 'food' && !r.deleted && (!a || r.at > a.at) && (fold(r.name) === name || fold(loggedName(r)) === name || fold(loggedName(r, 'da')) === name) ? r : a), undefined);
  if (!last) return;
  const basis = m[2]?.toLowerCase() === 'ml' ? 'ml' as const : 'g' as const, had = one ? undefined : last[basis === 'ml' ? 'ml' : 'grams'];
  if (one) return partOf(last);
  if (!had) return;
  const { grams: _g, ml: _m, ...rest } = partOf(last), size = num(m[1]);
  return { ...rest, portion: { amount: size, unit: basis }, ...(basis === 'ml' ? { ml: size } : { grams: size }), nutrients: Object.fromEntries(Object.entries(last.nutrients).map(([k, v]) => [k, Math.round((v as number) * (size / had) * 10) / 10])) };
}

/**
 * "400 g minced beef, 1 onion 100 g, 2 dl cream": each found in the food list and worked out there. One that isn't in it
 * comes with its numbers ("naan 120 g = 350 kcal 11 protein") and stays marked as an estimate.
 */
function partsFrom(records: AnyRecord[], text: string, env: Env, /** only what the app can count itself */ counted = false): FoodPart[] | { why: string } {
  const out: FoodPart[] = [], unsure: string[] = [];
  // "oats 80 g" is read like "80 g oats"
  for (const line of text.split(/[;\n]|,(?!\d)/u).map((x) => x.trim().replace(/^(\D*\p{L}\D*?)\s*[:,]?\s+(\d+(?:[.,]\d+)?\s*(?:g|gram|grams|kg|ml|dl|cl|l|stk|pcs)\.?)$/iu, '$2 $1')).filter((x) => /\p{L}/u.test(x))) {
    const own = /^(.+?)\s*=\s*(\d+(?:[.,]\d+)?)\s*kcal(?:\D+?(\d+(?:[.,]\d+)?)\s*(?:g\s*)?(?:protein|p)?)?/iu.exec(line);
    if (own && counted) { unsure.push(`"${line}": leave the numbers out, the app counts them`); continue; }
    if (own) {
      const q = /(\d+(?:[.,]\d+)?)\s*(g|ml)(?!\p{L})/iu.exec(own[1]), amount = q ? num(q[1]) : 1, unit = (q?.[2].toLowerCase() ?? 'portion') as 'g' | 'ml' | 'portion';
      out.push({ name: own[1].replace(q?.[0] ?? '', ' ').replace(/\s+/gu, ' ').trim(), dataSource: 'estimate', portion: { amount, unit }, ...(unit === 'g' ? { grams: amount } : unit === 'ml' ? { ml: amount } : {}), estimated: true, nutrients: { kcal: num(own[2]), ...(own[3] ? { protein: num(own[3]) } : {}) } });
      continue;
    }
    const dish = counted ? ownDish(records, line, false) : undefined;
    if (dish) { out.push(dish); continue; }
    const read = readSurely(line, records, env.now), last = counted && !read.picks.some((x) => x.food && x.qty) ? ownDish(records, line, true) : undefined;
    if (last) { out.push(last); continue; }
    if (!read.picks.length) { unsure.push(`"${line}" needs an amount and a food`); continue; }
    for (const x of read.picks) {
      // several kinds fit ("minced beef"): the likeliest, and the answer names it, so a wrong one is said again by its name
      const p = x.food || !x.alternatives.length ? x : pickOf(x.row, asSaid(x.alternatives, line), []);
      if (p.food && p.qty) {
        const r = foodRecord({ food: p.food, qty: p.qty, estimated: p.estimated || !!x.problem } as LogItem, { at: 0, tz: 'UTC' });
        if ('error' in r) unsure.push(r.error); else out.push(partOf(r.record as unknown as FoodLog));
      } else unsure.push(p.problem === 'needsGrams' ? `"${line}" needs grams or ml` : `"${line}" is not in the food list: ${counted ? 'use the plain foods it is made of, or another one' : `write it with its numbers, "${line} = 250 kcal 12 protein"`}`);
    }
  }
  return unsure.length ? { why: unsure.join('. ') } : out.length ? out : { why: 'to needs the foods with their amounts' };
}

/** "per 100 g: kcal 380, protein 8, carbs 60, fat 12, fibre 5; bar 45 g" */
function ownFrom(name: string, text: string): OwnFoodInput & { basis: 'g' | 'ml' } | { why: string } {
  if (!name) return { why: 'thing needs the name of the food' };
  const [head, ...tail] = text.split(';'), per = /per\s*(\d+(?:[.,]\d+)?)?\s*(g|ml)(?!\p{L})/iu.exec(head), size = num(per?.[1] ?? '100') || 100, basis = (per?.[2].toLowerCase() ?? 'g') as 'g' | 'ml';
  const figures = head.replace(per?.[0] ?? '', ' ');
  const of = (words: string) => { const m = new RegExp(`(?<!\\p{L})(?:${words})\\s*:?\\s*(\\d+(?:[.,]\\d+)?)|(\\d+(?:[.,]\\d+)?)\\s*g?\\s*(?:${words})(?!\\p{L})`, 'iu').exec(figures); return m ? Math.round((num(m[1] ?? m[2]) / size) * 1000) / 10 : undefined; };
  const kcal = of('kcal|calories|kalorier'), salt = of('salt'), per100 = { kcal, protein: of('protein'), carbs: of('carbs|carbohydrates?|kulhydrat'), fat: of('fat|fedt'), fibre: of('fibre|fiber|kostfibre'), sugar: of('sugars?|sukker'), satFat: of('saturated|mættet'), sodium: salt === undefined ? undefined : Math.round(salt * 400) };
  if (kcal === undefined) return { why: 'to needs the numbers from the label: "per 100 g: kcal 380, protein 8, carbs 60, fat 12"' };
  const portions = tail.flatMap((x) => { const m = /^(.*?)(\d+(?:[.,]\d+)?)\s*(?:g|ml)\s*$/iu.exec(x.trim()); return m && m[1].replace(/[=:]/gu, '').trim() ? [{ label: m[1].replace(/[=:]/gu, '').trim(), amount: num(m[2]) }] : []; });
  return { name, basis, per100: Object.fromEntries(Object.entries(per100).filter(([, v]) => v !== undefined)), ...(portions.length ? { portions } : {}) };
}
