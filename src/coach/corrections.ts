/**
 * "No, 250 ml" right after "500 ml water" changes the entry that was just saved. It never adds a second one.
 *
 * - `correctionReply` reads only the plainest corrections on the phone, with or without a key: the whole message is one
 *   amount, and it is about what the Coach saved in the turn just before (`justLogged`).
 * - Everything else goes to the model, which names the entry by its id (`fix_food`, `fix_log`, or `log_food` in the place of
 *   a wrong one). Code never guesses from free text which entry was meant: that failed eight outside reviews on 13 Dec
 *   (PR #171). `fixScope` decides whether the change runs at once or shows its button first.
 */
import type { Engine } from '../engine/engine';
import type { Activity, AnyRecord, Bodyweight, FoodLog, Measurement, Water } from '../engine/model';
import { readBodyweight, readWater } from '../engine/parse/body';
import { understand } from '../engine/parse';
import { readSport } from '../engine/parse/sport';
import { mergeNumberWords, NUMBER_WORDS, tokens } from '../engine/parse/words';
import { isEntry, type Entry, type Proposal } from './actions';
import type { ModelReply } from './coach';
import { displayToM } from '../engine/units';
import { foodById, plainName } from '../food/library';
import { measure, mlOf, mlPerGram, pickOf } from '../food/log';
import { isKindOf } from '../food/sure';
import type { Food } from '../food/types';
import type { Quantity } from '../engine/parse/food';
import { logDate } from './log-date';
import { asNamed, minutesSaid, ofEach, turned } from './short-answer';
import { ADVICE, millilitres, numbersIn, saysNotTo } from './untrusted';

/** what a correction is about: the changes of a turn, or one entry that is known already */
export type About = readonly string[] | { entry: string };
/** The live entries the Coach's last turn wrote or changed. An undone change leaves nothing to correct. */
export function justLogged(e: Engine, actionIds: About = []): Entry[] {
  if ('entry' in actionIds) { const r = e.get(actionIds.entry); return r && !r.deleted && isEntry(r) ? [r] : []; }
  const seen = new Map<string, Entry>();
  for (const id of actionIds) {
    const action = e.actions().find((a) => a.id === id);
    if (!action || action.undoneBy) continue;
    for (const { id: record } of action.changes) {
      const r = e.get(record);
      if (r && !r.deleted && isEntry(r)) seen.set(r.id, r);
    }
  }
  return [...seen.values()];
}

const E = String.raw`(?![\p{L}\p{N}])`;
/** words that say the last thing was wrong */
const NO = String.raw`no|nope|nah|nej|næh|wait|vent|wrong|forkert|correction|rettelse|(?:that['’]s|that is|det er) (?:wrong|not right|forkert|ikke rigtigt)|I mean[t]?|jeg mente|jeg mener|sorry|undskyld|oops|ups|hov`;
const WAS = String.raw`(?:it|that|this) (?:was|is|should be|should have been)|(?:it|that)['’]s|should be|det (?:var|er|skal være|skulle (?:være|have været))|make (?:it|that)|change (?:it|that) to|(?:ret|lav|gør|ændr) det til`;
const LEAD = new RegExp(String.raw`^\s*(?:(?:${NO}|${WAS}|actually|faktisk|oh|hmm|only|just|kun|bare|lige)${E}[\s,.:;!–-]*)+`, 'iu');
const STRONG = new RegExp(String.raw`^\s*(?:(?:oh|hmm)[\s,]+)?(?:${NO}|${WAS})${E}`, 'iu');
const SOFT = new RegExp(String.raw`^\s*(?:(?:oh|hmm)[\s,]+)?(?:actually|faktisk|only|kun)${E}`, 'iu');
const TAIL = /(?:[\s,]+(?:instead|i stedet(?: for)?|rather|actually|faktisk|sorry|undskyld|please|tak))+[\s.!]*$/iu;
/** the same without "please" and "tak": courtesy corrects nothing ("250 ml water, please" is a new glass) */
const STRONG_TAIL = /[\s,]+(?:instead|i stedet(?: for)?|rather|actually|faktisk|sorry|undskyld)(?:[\s,]+(?:please|tak))?[\s.!]*$/iu;
const NOT_OLD = /[\s,(]+(?:not|ikke)\s+[^,;.]{1,40}[).!\s]*$/iu;
const OLD_FIRST = /^(?:not|ikke)\s+[^,;.]{1,40}?(?:,\s*(?:but|men|it was|det var)?|\s+(?:but|men))\s*/iu;
/** one more, not another amount for the same one */
const MORE = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:more|another|extra|also|too|as well|plus|again|mere|endnu|også|ekstra|oveni|igen|en til|et til)${E}`, 'iu');

/** "-250 ml" is no amount anyone had: never read as 250 */
const MINUS = /(?<!\S)[-−–]\d/u;

/** What is left of a correction once "no", "it was" and "not 500" are gone; undefined when the message corrects nothing. */
function corrected(text: string): { body: string; strong: boolean; not?: string } | undefined {
  if (/\?/u.test(text) || MORE.test(text) || ADVICE.test(text) || saysNotTo(text) || MINUS.test(text)) return;
  const strong = STRONG.test(text) || NOT_OLD.test(text) || OLD_FIRST.test(text) || STRONG_TAIL.test(text);
  if (!strong && !SOFT.test(text)) return;
  const body = text.replace(LEAD, '').replace(OLD_FIRST, '').replace(LEAD, '').replace(TAIL, '').replace(NOT_OLD, '')
    .replace(/^(?:I|jeg)\s+(?:(?:only|just|kun)\s+)?(?:had|ate|drank|weigh(?:ed)?|fik|spiste|drak|vejer|vejede)\s+(?:only|just|kun)?\s*/iu, '')
    .replace(/[\s.!,]+$/u, '').trim();
  const not = /[\s,(](?:not|ikke)\s+([^,;.]{1,40})[).!\s]*$/iu.exec(text)?.[1] ?? /^\W*(?:not|ikke)\s+([^,;.]{1,40}?)(?:,|\s+(?:but|men)(?!\p{L}))/iu.exec(text)?.[1];
  return { body, strong, ...(not ? { not } : {}) };
}

/** The line puts something right that was said before: only who saw that can read it. */
export const takesBack = (text: string): boolean => !!corrected(text);

const UNIT: [RegExp, 'g' | 'ml' | 'count', number][] = [
  [/^(?:kg|kilos?)$/iu, 'g', 1000], [/^(?:g|gr|grams?)$/iu, 'g', 1],
  [/^(?:ml|millilit(?:er|re)s?)$/iu, 'ml', 1], [/^cl$/iu, 'ml', 10], [/^(?:dl|decilit(?:er|re)s?)$/iu, 'ml', 100], [/^(?:l|lit(?:er|re)s?)$/iu, 'ml', 1000],
  [/^(?:portions?|portioner|servings?|pieces?|stk\.?|styk(?:ker)?|x)$/iu, 'count', 1],
];
interface Said { amount: number; unit?: 'g' | 'ml' | 'count'; /** portions, by that word */ portions?: true; food: string }
/** "2 eggs", "to æg", "150 g", "1,5 portion", "two of them": one amount, and the food's name when it was said. */
function amountSaid(body: string): Said | undefined {
  const words = mergeNumberWords(body.replace(/\d[\d.,]*\d/gu, (n) => String(numbersIn(n)[0])).replace(/^(?:about|around|roughly|like|ca\.?|cirka|omkring)\s+/iu, '').split(/\s+/u), true);
  const glued = /^(\d+(?:\.\d+)?)(\p{L}+)$/u.exec(words[0] ?? '');
  const [first, ...rest] = glued ? [glued[1], glued[2], ...words.slice(1)] : words;
  const amount = NUMBER_WORDS[(first ?? '').toLowerCase()] ?? (/^\d+(?:\.\d+)?$/u.test(first ?? '') ? Number(first) : NaN);
  if (!(amount > 0)) return;
  const found = UNIT.find(([re]) => re.test(rest[0] ?? ''));
  const food = (found ? rest.slice(1) : rest).join(' ').replace(/^(?:of|af)\s+/iu, '').replace(/^(?:it|that|this|them|those|these|den|det|dem|de|the)$/iu, '').trim();
  // a second amount belongs to a second thing: one plain correction only
  if (/\d/u.test(food) || /(?:^|\s)(?:and|og|with|med)(?:\s|$)|[,;]/iu.test(food)) return;
  return { amount: amount * (found?.[2] ?? 1), ...(found ? { unit: found[1] } : {}), ...(/^(?:portion|serving)/iu.test(rest[0] ?? '') ? { portions: true as const } : {}), food };
}

/** plurals off, English and Danish alike: "eggs" is egg, "forårsruller" is forårsrulle */
export const nameWords = (s: string) => tokens(s).filter((w) => !['a', 'an', 'the', 'of', 'af', 'den', 'det', 'de', 'min', 'my'].includes(w)).map((w) => w.replace(/s$/u, '').replace(/(?<=\p{L}{3})(?:er|e|r)$/u, ''));
/** "eggs" is the entry "Boiled eggs". The order counts: chocolate milk is no milk chocolate. */
function calls(said: string, name: string): boolean {
  const a = nameWords(said).join(' ');
  return !!a && ` ${nameWords(name).join(' ')} `.includes(` ${a} `);
}

/** The app's own list has a food in both languages: "eggs" is "Æg, høne, frilands høns, rå", "banana" is "Banan, rå". */
function names(said: string, entry: FoodLog): boolean {
  const listed = entry.foodRef ? foodById(entry.foodRef) : undefined;
  return calls(said, entry.name) || (!!listed && (calls(said, listed.nameEn ?? '') || (nameWords(said).length === 1 && isKindOf(listed, said))));
}
/** The same food, also when the new name says more: "boiled eggs" for the entry "egg". Never enough on the phone alone: oat
 * milk is no milk, so the Coach decides there. */
export const sameFood = (said: string, entry: FoodLog): boolean => names(said, entry) || calls(entry.name, said);

/** "2 slices, 80 g": how many of what one portion of it holds */
function heldBy(entry: FoodLog): { n: number; what: string } | undefined {
  const m = entry.portion.unit === 'portion' ? /^(\d+(?:[.,]\d+)?)\s+(\p{L}[\p{L}\s-]*)/u.exec(entry.portion.label ?? '') : null;
  return m && !/^(?:oz|ounces?|fl|lbs?|mg)$/iu.test(m[2].split(/\s/u)[0]) && !UNIT.some(([re, unit]) => unit !== 'count' && re.test(m[2].split(/\s/u)[0])) ? { n: Number(m[1].replace(',', '.')), what: m[2].trim() } : undefined;
}

/** the amount in the unit the entry can be scaled by, or undefined when it can't be told ("2" for 200 g) */
function forFood(entry: FoodLog, said: Said): Extract<Proposal, { name: 'fix_food' }> | undefined {
  const { amount: old, unit } = entry.portion;
  const counted = unit === 'piece' || unit === 'portion', ml = mlOf(entry, entry.foodRef ? foodById(entry.foodRef) : undefined);
  // a portion of "2 slices, 80 g" is counted in slices, as he says it: "no, 3" is one and a half of it, not three (Codex, 24 Dec)
  const each = counted && !said.portions && (!said.unit || said.unit === 'count') ? heldBy(entry)?.n ?? 1 : 1;
  if (each !== 1 && !said.food && Number.isInteger(old) && old > 1) return; // two portions of two slices: which of them he counts is for the Coach
  // "no, 200" after a latte is 200 ml of it: nobody has two hundred of anything
  if (counted && !said.unit && said.amount >= 30 && (ml || entry.grams)) return { name: 'fix_food', foodId: entry.id, amount: said.amount, unit: ml ? 'ml' : 'g' };
  const fix = { name: 'fix_food' as const, foodId: entry.id, amount: each === 1 ? said.amount : Math.round((said.amount / each) * 1000) / 1000 };
  if (said.unit === 'count') return counted ? fix : undefined;
  if (!said.unit) return counted ? fix : (!said.food || said.amount >= 20) && said.amount >= old / 10 && said.amount <= old * 10 ? fix : undefined;
  return said.unit === unit || (said.unit === 'g' ? entry.grams : ml) ? { ...fix, unit: said.unit } : undefined;
}

/** "no, 7" after 200 g of skyr: seven grams or seven pots, nobody can know (OnePlus, 28 Dec: it became 735 g). */
const tooSmall = (entry: FoodLog, said?: Said): boolean => !!said && !said.unit && !said.food && (entry.portion.unit === 'g' || entry.portion.unit === 'ml') && !forFood(entry, said);

/** An amount alone that fits two of the entries just saved: "no, 250 ml" after a glass of milk and a glass of water. */
function unclear(last: Entry[], body: string): boolean {
  const said = amountSaid(body);
  if (!said || said.food) return false;
  const { unit, amount } = said;
  return last.filter((r) => r.kind === 'food' ? forFood(r, said) : r.kind === 'water' ? unit === 'ml' || (!unit && amount >= 50)
    : r.kind === 'bodyweight' ? (unit === 'g' && amount >= 30_000) || (!unit && amount >= 30 && amount <= 300) : !unit && !!r.durationSec).length > 1;
}

/** "no, 3 cups", "nej, 3 skiver", "no, 80 g": the food in the app's list knows what its cup or slice weighs. */
function reweigh(entry: FoodLog, body: string): Extract<Proposal, { name: 'fix_food' }> | undefined {
  const food = entry.foodRef ? foodById(entry.foodRef) : undefined;
  if (!food) return;
  for (const [text, named] of [[body, true], [`${body} skyr`, false]] as const) {
    const u = understand(`I ate ${text}`);
    if (u.kind !== 'food' || u.rows.length !== 1 || !(named ? names(u.rows[0].query, entry) : u.rows[0].query === 'skyr')) continue;
    const qty = pickOf(u.rows[0], food, []).qty;
    return qty && asMuch(entry, food, qty);
  }
}
/** This much of the food instead of what the entry says. */
export function asMuch(entry: FoodLog, food: Food, qty: Quantity): Extract<Proposal, { name: 'fix_food' }> | undefined {
  const m = measure(food, qty);
  if (!m) return;
  if (m.portion.unit === entry.portion.unit && m.portion.label === entry.portion.label) return { name: 'fix_food', foodId: entry.id, amount: m.portion.amount };
  if (qty.unit === 'ml' && entry.portion.unit === 'g' && m.grams) return { name: 'fix_food', foodId: entry.id, amount: qty.amount, unit: 'ml' };
  // what was said in millilitres stays in them, though the food is known by its weight
  const k = mlPerGram(food), ml = qty.unit === 'g' || !mlOf(entry, food) ? undefined : qty.unit === 'ml' ? qty.amount : m.ml ?? (k && m.grams ? Math.round(m.grams * k * 10) / 10 : undefined);
  if (ml) return { name: 'fix_food', foodId: entry.id, amount: ml, unit: 'ml' };
  const g = entry.grams && m.grams ? { name: 'fix_food' as const, foodId: entry.id, amount: m.grams, unit: 'g' as const } : undefined;
  return g ?? (entry.ml && m.ml ? { name: 'fix_food', foodId: entry.id, amount: m.ml, unit: 'ml' } : undefined);
}

/** The unit he gave this entry, through a chain of corrections: "180 lb", "no, 179", "no, 178" is pounds all the way.
 * `before` is what he said, newest first; the message before the first correction is the log itself. */
function unitSaid(before: readonly string[], unit: RegExp): string | undefined {
  for (const text of before) {
    const found = unit.exec(text)?.[1];
    if (found || !corrected(text)) return found;
  }
}

/** "no, 250" takes the unit of what was said before: "2 glasses of water" then "no, 3" is three glasses. */
function water(body: string, before: readonly string[]): number | undefined {
  const plain = body.replace(/\s*(?:(?:of|af)\s+)?(?:water|vand)$/iu, '').trim();
  const unit = unitSaid(before, /(?<![\p{L}])(ml|cl|dl|l|lit(?:er|re)s?|glass(?:es)?|glas|bottles?|flasker?)(?![\p{L}])/iu);
  const read = readWater(`${plain} water`) ?? (/^[\d.,]+$/u.test(plain) || plain.toLowerCase() in NUMBER_WORDS ? readWater(`${plain} ${unit ?? 'ml'} water`) : null);
  return read && 'ml' in read ? Math.round(read.ml) : undefined;
}

type Practice = NonNullable<Extract<Proposal, { name: 'fix_log' }>['practice']>;
/** "no, 60 minutes", "nej, det var 4 km", "no, it was football": what was said about the practice, and nothing else. */
function practice(entry: Activity, body: string, before: readonly string[], lang: 'en' | 'da'): Practice | undefined {
  // a bare number is in the one unit the entry has
  const km = /(?<!\p{L})(km|k|kilomet(?:er|re)s?|met(?:er|re)s?|mi|miles?)(?!\p{L})/iu, both = entry.durationSec && entry.distanceM ? before[0] ?? '' : '';
  const unit = !/^\d+(?:[.,]\d+)?$/u.test(body) ? '' : both ? (km.test(both) === (minutesSaid(both) !== undefined) ? undefined : km.test(both) ? ` ${km.exec(both)![1]}` : ' min') : entry.durationSec && !entry.distanceM ? ' min' : entry.distanceM && !entry.durationSec ? ` ${unitSaid(before, km) ?? 'km'}` : undefined;
  if (unit === undefined) return;
  const own = readSport(`did ${body}`, lang);
  const read = own ?? readSport(`did wrestling ${body}${unit}`, lang);
  if (!read || read.rest || read.start) return;
  const { type, name, minutes, distance, rounds, intensity } = read;
  const other = own && (type !== entry.type || (type === 'other' && name !== entry.name));
  const said = { ...(other ? { type, name: name ?? null } : {}), ...(minutes ? { minutes } : {}), ...(distance ? { distance } : {}), ...(rounds ? { rounds } : {}), ...(intensity ? { intensity } : {}) };
  return own || Object.keys(said).length ? said : undefined;
}

/** A plain correction of what was just logged, read on the phone; `before` is what he said earlier, newest first. Undefined when it is anything else. */
export function correctionReply(e: Engine, actionIds: About | undefined, before: readonly string[], text: string, today: string, lang: 'en' | 'da', doubt = false): ModelReply | undefined {
  const last = justLogged(e, actionIds), own = ownLogged(e, actionIds);
  if (!last.length && !own) return;
  const read = corrected(text);
  if (!read) return;
  if (!last.length) return own && fixOwn(own, read.body, lang);
  const when = logDate(read.body, today);
  const day = when.explicit ? when.day : undefined;
  if (when.explicit && !day) return;
  // between midnight and the hour his day starts, "yesterday" can be two days: asked here too, like when he logs (Codex, 24 Dec)
  if (day && doubt) {
    const on = new Date(`${last[0].day ?? today}T12:00:00Z`).toLocaleDateString(lang === 'da' ? 'da-DK' : 'en-GB', { weekday: 'long', timeZone: 'UTC' });
    return { say: lang === 'da' ? `Lige nu står det på ${on}. Hvilken dag var det?` : `Right now it is on ${on}. Which day was it?`, actions: [] };
  }
  const body = when.withoutDate;
  const done = (actions: Proposal[]): ModelReply => ({ say: lang === 'da' ? 'Rettet.' : 'Corrected.', actions: actions.map((a) => ({ how: 'do' as const, ...a })) });
  // "no, that was yesterday": the same entries on the right day
  if (!body) return day ? done(last.filter((r) => r.day !== day).map((r) => ({ name: 'fix_log', entryId: r.id, day }))) : undefined;
  const on = day ? { day } : {};
  const already = (r: Entry, amount: number, now: number): ModelReply | undefined => amount === now && (!day || r.day === day)
    ? { say: lang === 'da' ? 'Det står der allerede.' : 'It already says that.', actions: [] } : undefined;
  const drinks = last.filter((r): r is Water => r.kind === 'water');
  const weights = last.filter((r): r is Bodyweight => r.kind === 'bodyweight');
  const foods = last.filter((r): r is FoodLog => r.kind === 'food');
  const practices = last.filter((r): r is Activity => r.kind === 'activity');
  // "no, 200 g each": all the foods of that line
  const each = foods.length > 1 && !day ? ofEach(body) : undefined, much = each ? amountSaid(each) : undefined;
  if (each) {
    const all = foods.flatMap((f) => (much && !much.food && forFood(f, much)) || ((!much || much.food || much.unit) && reweigh(f, each)) || []);
    return all.length === foods.length ? done(all) : undefined;
  }
  const said = amountSaid(body);
  if (unclear(last, body)) return;
  if (foods.length) {
    const named = said?.food ? foods.filter((f) => names(said.food, f) || calls(said.food, heldBy(f)?.what ?? '')) : foods;
    // "250 ml milk, not oat milk", "not the apple, one banana": another food takes its place, which is the Coach's to do
    const wrong = read.not?.replace(/^[\d.,]+\s*(?:g|ml|dl|cl|l)?(?!\p{L})\s*/iu, '');
    if (said?.food && wrong && nameWords(wrong).join(' ') !== nameWords(said.food).join(' ')) return;
    // "10 g of butter" after peanut butter, with butter logged earlier: that is the butter, for the model to find
    if (said?.food && named.length === 1 && nameWords(said.food).join(' ') !== nameWords(named[0].name).join(' ') &&
      e.all('food').some((f) => f.id !== named[0].id && nameWords(f.name).join(' ') === nameWords(said.food).join(' '))) return;
    if (said && named.length === 1 && !day) {
      const fix = forFood(named[0], said);
      if (fix) return already(named[0], fix.amount, fix.unit && fix.unit !== named[0].portion.unit ? NaN : named[0].portion.amount) ?? done([fix]);
    }
  }
  const again = day ? [] : foods.flatMap((f) => (tooSmall(f, said) ? undefined : reweigh(f, body)) ?? []);
  if (again.length === 1) return done(again);
  if (drinks.length === 1 && (!foods.length || /(?:water|vand)$/iu.test(body))) {
    const ml = water(body, before);
    if (ml !== undefined) return already(drinks[0], ml, drinks[0].ml) ?? done([{ name: 'fix_log', entryId: drinks[0].id, amount: ml, ...on }]);
  }
  if (practices.length === 1 && last.length === 1) {
    const said = practice(practices[0], body, before, lang);
    if (said) {
      const p = practices[0], { type, minutes: m, distance: d, rounds: n, intensity: f } = said;
      const same = (!day || day === p.day) && !type && (!m || m * 60 === p.durationSec) && (!d || Math.round(displayToM(d.value, d.unit ?? 'km')) === p.distanceM) && (!n || n === p.rounds) && (!f || f === p.intensity);
      return same ? already(p, 0, 0) : done([{ name: 'fix_log', entryId: p.id, practice: said, ...on }]);
    }
  }
  if (weights.length === 1 && last.length === 1) {
    const plain = body.replace(/^(?:my |min )?(?:body ?)?(?:weight|vægt)\s+/iu, '');
    const unit = /^[\d.,]+$/u.test(plain) ? unitSaid(before, /(?<![\p{L}])(kg|kilos?|lbs?|pounds?)(?![\p{L}])/iu) : undefined;
    const kg = readBodyweight(`weight ${plain}${unit ? ` ${unit}` : ''}`);
    if (kg && 'kg' in kg) {
      const amount = Math.round(kg.kg * 10) / 10;
      return already(weights[0], amount, weights[0].kg) ?? done([{ name: 'fix_log', entryId: weights[0].id, amount, ...on }]);
    }
  }
  // "slept 6 hours and I weigh 82.5 kg", "no, 6.5": only the night can be that
  return own && !day && !foods.length ? fixOwn(own, body, lang) : undefined;
}

/** The night or the measurement the last turn wrote: those are said again, not changed by an id. */
type Own = { sleep: string } | { part: Measurement['part']; day: string; actionId: string; what: string };
function ownLogged(e: Engine, actionIds: About = []): Own | undefined {
  if ('entry' in actionIds) return;
  const all = actionIds.flatMap((id): Own[] => {
    const a = e.actions().find((x) => x.id === id), r = a && !a.undoneBy ? a.changes.flatMap((x) => e.get(x.id) ?? []).find((x) => !x.deleted) : undefined;
    return !a || !r?.day ? [] : r.kind === 'healthDay' && r.sleepSaid ? [{ sleep: r.day }] : r.kind === 'measurement' ? [{ part: r.part, day: r.day, actionId: a.id, what: a.label }] : [];
  });
  return all.length === 1 ? all[0] : undefined;
}
function fixOwn(own: Own, body: string, lang: 'en' | 'da'): ModelReply | undefined {
  const say = lang === 'da' ? 'Rettet.' : 'Corrected.';
  if ('sleep' in own) {
    const minutes = minutesSaid(body, 'h');
    return minutes && minutes >= 60 && minutes <= 960 ? { say, actions: [{ how: 'do', name: 'log_sleep', minutes, day: own.sleep }] } : undefined;
  }
  const cm = Number(/^(\d{2,3}(?:[.,]\d)?)\s*(?:cm|centimeters?)?$/iu.exec(body)?.[1].replace(',', '.'));
  return cm ? { say, actions: [{ how: 'do', name: 'undo_last', actionId: own.actionId, what: own.what }, { how: 'do', name: 'log_measure', part: own.part, cm, day: own.day }] } : undefined;
}

/**
 * The same without a "no", on a phone without a key: "28 min" after "ran 5 km", "250 g" after "200 g skyr", "the skyr was 250 g".
 * Read only when nothing else takes the line. A second glass is as likely as another size of the first, so water is asked about.
 */
export function afterwards(e: Engine, actionIds: readonly string[] | undefined, before: readonly string[], text: string, now: number, today: string, lang: 'en' | 'da', lifting?: (v: number) => boolean): ModelReply | undefined {
  const last = justLogged(e, actionIds), own = ownLogged(e, actionIds), when = e.actions().find((a) => a.id === actionIds?.at(-1))?.at ?? 0;
  const foods = last.filter((r): r is FoodLog => r.kind === 'food'), flipped = turned(text), t = flipped ? asNamed(flipped, foods.map((f) => `${f.name} ${(f.foodRef && foodById(f.foodRef)?.nameEn) ?? ''}`)) : text.trim().replace(/[.!\s]+$/u, '').replace(/^(?:(?:the|my|min) )?(?:(?:body ?)?weight|scale|vægten?)\s+(?:was|is|said|var|er|sagde)\s+(?=\d)/iu, '');
  if ((!last.length && !own) || now - when > 10 * 60_000 || text.length > 60) return;
  const [r] = last, bare = /^\d+(?:[.,]\d+)?$/u.test(t) ? Number(t.replace(',', '.')) : undefined;
  // between two sets a number alone is the next set, unless it can't be one: 6.5 is a night, and 28 the minutes of the run just logged
  const ours = bare !== undefined && ((!last.length && own && 'sleep' in own && !Number.isInteger(bare) && bare < 15) || (last.length === 1 && r.kind === 'activity' && !r.durationSec && bare >= 20));
  if (bare !== undefined && !ours && lifting?.(bare)) return;
  // "2" after 200 g of brie is nothing anyone can know
  if (bare !== undefined && bare < 15 && foods.some((f) => f.portion.unit === 'g' || f.portion.unit === 'ml')) return;
  if (last.length === 1 && r.kind === 'activity') {
    const minutes = minutesSaid(t, r.distanceM && !r.durationSec ? 'min' : undefined);
    return correctionReply(e, actionIds, before, `no, ${minutes ? `${minutes} min` : t}`, today, lang);
  }
  if (last.length === 1 && r.kind === 'water') {
    const ml = /\d/u.test(t) || t.toLowerCase().split(' ')[0] in NUMBER_WORDS ? water(t, before) : undefined;
    return !ml || ml < 50 || ml > 3000 ? undefined : { say: lang === 'da' ? `Er det ${ml} ml mere? Var det i stedet for de ${r.ml} ml, så sig “nej, ${ml}”.` : `Is that ${ml} ml more? If it was instead of the ${r.ml} ml, say “no, ${ml}”.`, actions: [{ how: 'offer', name: 'log_water', ml, day: r.day ?? today }] };
  }
  return correctionReply(e, actionIds, before, `no, ${t}`, today, lang);
}

/** "no, 150" after two foods, "no, 7" after 200 g of one, on a phone without a key: which one or how much it was is asked, never "I can’t tell what that number is". */
export function whichOne(e: Engine, actionIds: About | undefined, text: string, now: number, today: string, lang: 'en' | 'da'): ModelReply | undefined {
  const read = corrected(text), last = justLogged(e, actionIds), all = last.filter((r): r is FoodLog | Water => r.kind === 'food' || r.kind === 'water'), said = read && amountSaid(read.body), [only] = last;
  if (last.length === 1 && only.kind === 'food' && tooSmall(only, said)) {
    const own = only.foodRef ? foodById(only.foodRef) : undefined, name = (own ? plainName(own, lang) : only.name).split(',')[0].toLowerCase(), like = `${only.portion.amount === 150 ? 200 : 150} ${only.portion.unit}`;
    return { say: lang === 'da' ? `Hvor meget ${name} var det? Sig det med enheden, f.eks. “${like}”.` : `How much ${name} was it? Say it with the unit, like “${like}”.`, actions: [],
      ...(only.foodRef ? { pick: { actions: [], row: { raw: text, amount: 1, dim: 'count' as const, query: '' }, foods: [only.foodRef], day: only.day ?? today, said: text, guess: { at: now, firm: true as const, by: { entry: only.id } } } } : {}) };
  }
  if (!said || said.food || all.length < 2 || !unclear(last, read.body)) return;
  const [f] = all, own = f.kind === 'food' && f.foodRef ? foodById(f.foodRef) : undefined, name = f.kind === 'water' ? (lang === 'da' ? 'vandet' : 'water') : (own ? plainName(own, lang) : f.name).split(',')[0].toLowerCase();
  const what = `${said.amount} ${said.unit === 'ml' || (!said.unit && (f.kind === 'water' || mlOf(f, own))) ? 'ml' : 'g'}`;
  return { say: lang === 'da' ? `Hvilken af dem var det? Sig den med navnet, f.eks. “${name} var ${what}”.` : `Which one was that? Say it with the name, like “the ${name} was ${what}”.`, actions: [] };
}

const isFix = (p: Proposal): p is Extract<Proposal, { name: 'fix_log' | 'fix_food' }> => p.name === 'fix_log' || p.name === 'fix_food';
/** the entry a proposal changes: the model names it by the id on the fact sheet */
const changes = (p: Proposal): string | undefined => p.name === 'fix_log' ? p.entryId : p.name === 'fix_food' ? p.foodId : p.name === 'log_food' ? p.replaces : undefined;

/** he tells the app something: not a question, not a what-if, not a "don't" */
const told = (text: string) => !/\?/u.test(text) && !ADVICE.test(text) && !saysNotTo(text) && !MINUS.test(text);
/** "it was only 150 g. How much protein is left?" states the change and then asks: the question takes nothing back. Only one
 * that starts with what or how much does: "it was 150 g. Is that right?" is still in doubt. */
const ASKS_ON = /^(?:(?:so|and|then|now|ok|så|og|nu)[ ,]+)*(?:how (?:much|many)|what(?! if)|hvor (?:meget|mange)|hvad(?! hvis| nu hvis))(?!\p{L})[^?]*\?$/iu;
const statement = (text: string): string => {
  const parts = text.trim().split(/(?<=[.!?])\s+|\n+/u), kept = parts.filter((x) => !ASKS_ON.test(x));
  return kept.length ? kept.join(' ') : text;
};
/** words about something already logged: "it was only 150 g", "the water I logged was really 250", "ret vandet til 250" */
const ABOUT_OLD = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:was|were|logged|really|actually|only|should|change|set|update|fix|correct|make|wrong|not|no|instead|var|loggede|logget|egentlig|faktisk|kun|skulle|ret|ændr|sæt|opdater|lav|forkert|ikke|nej)${E}`, 'iu');
/** every amount in his words, spoken numbers and volumes in ml included */
export const amounts = (text: string): number[] => {
  const spoken = mergeNumberWords(text.toLowerCase().split(/[^\p{L}\d.,]+/u), true).map((w) => NUMBER_WORDS[w] ?? w).join(' ');
  return [text, spoken].flatMap((t) => [...numbersIn(t), ...millilitres(t)]);
};
/** "176 lb" in kg, rounded as a weigh-in is */
const inKg = (text: string): number[] => [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:lbs?|pounds?|pund)(?!\p{L})/giu)].map((m) => Math.round(Number(m[1].replace(',', '.')) * 4.5359237) / 10);
export const among = (said: number[], n: number) => said.some((x) => Math.abs(x - n) < 0.05);

/** his words name this entry: "the pancakes", "the water", "my weigh-in", "wrestling" */
function mentions(r: AnyRecord, text: string): boolean {
  const words = nameWords(text.replace(/[.,!?;:](?!\d)/gu, ' '));
  return r.kind === 'food' ? nameWords(r.name).some((w) => w.length > 1 && words.includes(w)) || (!!r.foodRef && words.some((w) => names(w, r as FoodLog)))
    : r.kind === 'water' ? /(?<!\p{L})(?:water|vand)/iu.test(text) : r.kind === 'bodyweight' ? /(?<!\p{L})(?:weigh|scale|vej|vægt)/iu.test(text)
      : r.kind === 'activity' && nameWords(r.name ?? r.type).some((w) => words.includes(w));
}
/** the one entry of that day his words can mean: the day's only water, weigh-in or practice when he names it, or the one food he names */
function onlyOne(chosen: Entry, text: string, records: AnyRecord[]): boolean {
  const day = records.filter((r) => !r.deleted && r.kind === chosen.kind && r.day === chosen.day);
  return mentions(chosen, text) && (chosen.kind === 'food' ? day.filter((r) => mentions(r, text)) : day).length === 1;
}
/** "one more" after eggs and bananas could be either; "one more egg", or after eggs alone, could not */
const clear = (chosen: Entry, last: Entry[], text: string) => last.length === 1 || mentions(chosen, text);

/**
 * May a change to an entry the model named run at once? The amount (or the new food) must be in his own words, and it must
 * be the entry the Coach just saved or the only one his words can mean. Otherwise the button shows first. Undefined when
 * the proposal changes no entry.
 */
/** how much an entry holds, in the unit a fix of it is said in */
const holds = (r: Entry): number | undefined => r.kind === 'food' ? r.portion.amount : r.kind === 'water' ? r.ml : r.kind === 'bodyweight' ? r.kg : r.kind === 'activity' && r.durationSec ? r.durationSec / 60 : undefined;
/** 83.9 after a weigh-in of 83.6 and half a litre of water can only be the weigh-in */
const fitsOnly = (chosen: Entry, last: Entry[], amount: number): boolean => {
  const near = (r: Entry) => { const now = holds(r); return !!now && Math.abs(amount - now) <= (r.kind === 'bodyweight' ? 0.1 : amount > now ? 1 : 0.6) * now; };
  return near(chosen) && !last.some((r) => r.id !== chosen.id && near(r));
};
export function fixScope(p: Proposal, last: Entry[], words: string, records: AnyRecord[], today: string): 'allow' | 'preview' | 'mismatch' | undefined {
  const text = statement(words);
  const id = changes(p);
  if (!id) return;
  const chosen = records.find((r): r is Entry => r.id === id && !r.deleted && isEntry(r));
  if (!chosen) return 'preview';
  const just = last.some((r) => r.id === id);
  const read = just ? corrected(text) : undefined;
  const about = told(text) && !MORE.test(text) && ABOUT_OLD.test(text);
  const said = [...amounts(text), ...(chosen.kind === 'activity' ? [readSport(`did wrestling ${text}`)?.minutes ?? NaN] : chosen.kind === 'bodyweight' ? inKg(text) : [])];
  // after a turn that saved several things: he names this one, or the bare amount fits only this one
  const bare = read && amountSaid(read.body);
  const sure = !just || clear(chosen, last, text) || (isFix(p) && p.amount !== undefined && fitsOnly(chosen, last, p.amount)) || (!!bare && !bare.food && !unclear(last, read.body));
  if (p.name === 'log_food') {
    if (chosen.kind !== 'food' || !sure) return 'preview';
    if (just && about && sameFood(p.food, chosen) && among(said, p.amount)) return 'allow';
    if (!read?.strong) return 'preview';
    const named = nameWords(p.food).some((w) => nameWords(read.body).includes(w));
    return (named || sameFood(p.food, chosen)) && (among(said, p.amount) || (p.amount === chosen.portion.amount && p.unit === chosen.portion.unit)) ? 'allow' : 'preview';
  }
  // "one more" as the same entry made bigger: 3 becomes 4
  const now = chosen.kind === 'food' ? chosen.portion.amount : chosen.kind === 'water' ? chosen.ml : undefined;
  if (isFix(p) && just && clear(chosen, last, text) && told(text) && MORE.test(text) && now !== undefined && p.amount !== undefined && among(said, p.amount - now)) return 'allow';
  if (!isFix(p) || (p.amount !== undefined && !among(said, p.amount))) return 'mismatch';
  const when = logDate(text, today);
  if (when.explicit && when.day !== chosen.day) return 'mismatch';
  // his words name another entry than the one the model picked
  const spoken = nameWords(text);
  const named = (r: AnyRecord) => r.kind === 'food' && (nameWords(r.name).every((w) => spoken.includes(w)) || (!!r.foodRef && spoken.some((w) => sameFood(w, r))));
  if (chosen.kind === 'food' && !named(chosen) && records.some((r) => !r.deleted && r.id !== id && r.kind === 'food' && r.day === chosen.day && named(r))) return 'mismatch';
  if (!sure && p.amount !== undefined) return 'preview';
  // the model read which entry he means, the new figure is his and fits no other: "make that 83.9", "der stod 83,9"
  const his = just && p.amount !== undefined && told(text) && !MORE.test(text) && text.split(/\s+/u).length <= 14 && fitsOnly(chosen, last, p.amount);
  return read || his || (about && (just || ((when.explicit || chosen.day === today) && onlyOne(chosen, text, records)))) ? 'allow' : 'preview';
}

/** a measure that isn't the entry's own: it takes a guess to turn it into grams or millilitres */
const MEASURE = /(?<!\p{L})(?:cups?|kop(?:per|pen)?|glass(?:es)?|glas|bowls?|skåle?|plates?|tallerken\p{L}*|slices?|skiver?|pieces?|stk|stykker?|spoons?|tbsp|tsp|spsk|tsk|spiseske\p{L}*|teske\p{L}*|handfuls?|håndfuld\p{L}*|cans?|dåser?|bottles?|flasker?|scoops?|portions?|portioner|servings?|tubs?|bægre?|bæger|mugs?|krus|pints?|shots?|half ?(?:an )?hour|hours?|timer?)(?!\p{L})/iu;
/** a share or a sum instead of an amount: "only half of it", "double that", "one less" */
const RELATIVE = new RegExp(String.raw`(?<![\p{L}\p{N}])(?:half|halv\p{L}*|double|dobbelt\p{L}*|twice|triple|third|quarter|kvart|tredjedel|less|fewer|mindre|færre|more|mere|flere|another|extra|ekstra|rest|resten|left|all of|hele)${E}`, 'iu');
/** "I still had my shoes on, take a kilo off" */
const OFF = /(?<!\p{L})(?:take .{0,20}off|subtract|minus|knock .{0,20}off|træk .{0,20}fra|trækkes? .{0,20}fra)(?!\p{L})/iu;
/** "half" sent as 0.5 is the share of what stands there, not half a gram; "one fewer" sent as 1 is one less than there was */
const BY = /(\d+(?:[.,]\d+)?|one|en|et|two|to|three|tre)\s*(?:g|gram\p{L}*|ml)?\s+(?:\p{L}+\s+)?(less|fewer|mindre|færre|more|extra|mere|flere|ekstra)(?!\p{L})/iu;
export function shareOf(now: number, amount: number, words: string): number {
  // "one fewer", "50 g more": the number is the step, not what is left
  const by = BY.exec(words), step = by && (Number(by[1].replace(',', '.')) || NUMBER_WORDS[by[1].toLowerCase()] || 1);
  if (by && step === amount) return /less|fewer|mindre|færre/iu.test(by[2]) ? (now > step ? now - step : amount) : now + step;
  return now >= 2 && amount === 0.5 && /(?<![\p{L}])hal[fv]/iu.test(words) && !/(?<![\d.,])0[.,]5(?!\d)/u.test(words) ? now / 2 : amount;
}
/** "two scoops, not one" of a 30 g scoop is 60 g: he counts in what stands there, the model does the sum */
function timesOver(r: Entry, amount: number, now: number, text: string): boolean {
  if (!now || r.kind === 'bodyweight' || (r.kind === 'food' && !['g', 'ml'].includes(r.portion.unit))) return false;
  const counts = mergeNumberWords(text.toLowerCase().replace(/\d+(?:[.,]\d+)?\s*(?:g|gr|grams?|ml|l|cl|dl|kg|min\p{L}*|kcal)(?!\p{L})/giu, ' ').split(/[^\p{L}\d.,]+/u), true).map((w) => NUMBER_WORDS[w] ?? Number(w.replace(',', '.'))).filter((n) => n > 0 && n <= 12);
  return counts.some((n) => Math.abs(amount - n * now) < 0.51 || counts.some((of) => of !== n && Math.abs(amount - now * n / of) < 0.51));
}
/**
 * The model says which entry he means and what it should be ("the eggs were 4", "I only ate half the oatmeal"). It has
 * understood him, and Undo is there, so it is done. Only what speaks against it stops it: an amount that isn't in his words or
 * a sum of them, another day than he said, another food he named, or two entries it could be just as well.
 */
export function understoodFix(p: Proposal, last: Entry[], words: string, records: AnyRecord[], today: string): boolean {
  const id = changes(p), chosen = records.find((r): r is Entry => r.id === id && !r.deleted && isEntry(r));
  const text = statement(words);
  if (!chosen || !told(text) || !isFix(p)) return false;
  const said = [...amounts(text), ...(chosen.kind === 'activity' ? [readSport(`did wrestling ${text}`)?.minutes ?? NaN] : chosen.kind === 'bodyweight' ? inKg(text) : [])];
  const now = chosen.kind === 'food' ? chosen.portion.amount : chosen.kind === 'water' ? chosen.ml : chosen.kind === 'bodyweight' ? chosen.kg : 0;
  if (p.amount !== undefined) {
    // a plain amount is the new one; with "more" or "half" beside it, it can be what to add or the share
    const step = Math.abs(p.amount - now), off = OFF.test(text) && p.amount < now && (among(said, step) || (step === 1 && /(?<!\p{L})(?:a|one|et|en|1) ?(?:kg|kilo)/iu.test(text)));
    // "fire kopper", "a small bowl": how much that is in ml or g is the model's to work out. A plain number, or one with the entry's own unit, is the amount itself
    const his = [...text.matchAll(/(?<![\p{L}\d.,])(\d+(?:[.,]\d+)?)\s*(kg|kilos?|g|gr|grams?|ml|cl|dl|l|lit(?:er|re)s?|min\p{L}*)(?!\p{L})/giu)], weighed = chosen.kind === 'water' || (chosen.kind === 'food' && ['g', 'ml'].includes(chosen.portion.unit));
    const guess = weighed && !his.length && said.length <= 1 && MEASURE.test(text);
    if (!guess && !off && !among(said, p.amount) && !timesOver(chosen, p.amount, now, text) && !(RELATIVE.test(text) && (!MORE.test(text.replace(/(?<!\p{L})(?:again|igen)(?!\p{L})/giu, ' ')) || !said.length || among(said, step) || said.some((n) => n < 1)))) return false;
    // "half of it" is half of what stands there, nothing else
    if (/(?<!\p{L})hal[fv]/iu.test(text) && !said.some((n) => n >= 1) && Math.abs(p.amount - now / 2) > 0.51) return false;
  }
  const when = logDate(text, today);
  if (when.explicit && when.day !== chosen.day) return false;
  const spoken = nameWords(text.replace(/[.,!?;:](?!\d)/gu, ' ')), named = (r: AnyRecord) => r.kind === 'food' && nameWords(r.name).every((w) => spoken.includes(w));
  if (chosen.kind === 'food' && !mentions(chosen, text) && records.some((r) => !r.deleted && r.id !== id && (r.day === chosen.day || r.day === today) && named(r))) return false;
  // of several things just saved, "no, 250 ml" can be two of them; an older one the model names by itself is the one it understood
  // (in a longer line he says which one, if in words of his own: "the ramen was chicken and I only drank half the beer")
  if (last.some((r) => r.id === id)) return clear(chosen, last, text) || onlyOne(chosen, text, records) || text.trim().split(/\s+/u).length >= 10;
  // the same yoghurt twice at lunch: nothing he said tells them apart
  return !(chosen.kind === 'food' && mentions(chosen, text) && !among(said, now) && records.some((r) => r.kind === 'food' && !r.deleted && r.id !== id && r.day === chosen.day && r.meal === chosen.meal && r.name === chosen.name));
}

/** "I had a chicken wrap too": one more thing, and nothing in it takes back what stands there */
export const asWell = (words: string): boolean => /(?<!\p{L})(?:too|also|as well|også|oveni)(?!\p{L})/iu.test(words) && !/(?<!\p{L})(?:not|no|nope|actually|instead|wrong|sorry|wait|replace|change|meant|ikke|nej|faktisk|egentlig|i stedet|forkert|vent|ret|mente)(?!\p{L})/iu.test(words);
/** The wrong food put right: the model says which entry, his words say that it was something else, and nothing in them names another one. */
export function understoodSwap(food: string, was: FoodLog, words: string, records: AnyRecord[], today: string): boolean {
  const text = statement(words), when = logDate(text, today);
  if (!told(text) || !nameWords(food).length || !ABOUT_OLD.test(text) || (when.explicit && when.day !== was.day)) return false;
  return mentions(was, text) || !records.some((r) => r.kind === 'food' && !r.deleted && r.id !== was.id && r.day === was.day && mentions(r, text));
}

/** "add 250 ml more, I had a second glass", "one more": more of what the last turn saved, the amount in his own words. */
export const moreOf = (p: Proposal, last: Entry[], text: string): boolean => told(text) && MORE.test(text) &&
  (p.name === 'log_water' ? last.some((r) => r.kind === 'water' && clear(r, last, text)) && among(amounts(text), p.ml)
    : p.name === 'log_food' && !p.replaces && last.some((r) => r.kind === 'food' && sameFood(p.food, r) && clear(r, last, text)) && among(amounts(text), p.amount));

/** "No, …" about a food the last turn saved, answered with a new log of that food: he decides with the button, so it is never counted twice unseen. */
export const maybeTwice = (p: Proposal, last: Entry[], text: string): boolean =>
  p.name === 'log_food' && !p.replaces && !!corrected(text) && last.some((r) => r.kind === 'food' && sameFood(p.food, r));
