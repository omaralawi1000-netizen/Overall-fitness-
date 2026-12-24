/**
 * What is left of today, after the change the answer makes. The model writes its words and the change in one go, so its FACTS
 * are from before the change: on 22 Dec it set a moussaka from 25 g protein to 10 and said "around 145 g of protein left"
 * (it was 160). The app has the entries, so the app does the sum. Only that slip is mended: the count from before the change,
 * said as today's total or what is left. Any other figure stays: checked against today's count, "Var de 200 g rå, … så mangler
 * du ca. 84 g" (right, for its own case) became today's 68 in a live run the same day.
 * Its own sum is mended too (24 Dec): the count from before plus its estimates of the foods it logs. The app logs a food it
 * knows with that food's own figures, so "you're at 2,660 now" stood over a day of 2,611.
 */
import type { TargetKey } from './actions';
import type { FactSheet } from './facts';
import { sentencesOf } from './language';
import { numbersIn } from './untrusted';

const NUTRIENT: Record<TargetKey, string> = {
  protein: 'protein\\p{L}*', kcal: 'kcal|calorie\\p{L}*|kalori\\p{L}*', carbs: 'carb\\p{L}*|kulhydrat\\p{L}*', fat: 'fat|fedt\\p{L}*',
  fibre: 'fibre|fiber\\p{L}*', waterMl: 'water|vand\\p{L}*',
};
const KEYS = Object.keys(NUTRIENT) as TargetKey[];
const ABOUT = '(?:about|around|roughly|approximately|just|only|some|another|ca\\.?|cirka|omkring|kun|lige|~)';
const AMOUNT = new RegExp(`(?<![\\d.,\\p{L}])(\\d+(?:[.,]\\d+)*)\\s*(kcal|calories|kalorier|grams?|gram|g|ml)(?!\\p{L})(?:\\s+(?:more\\s+|mere\\s+)?(?:of\\s+|af\\s+)?(?:your\\s+|dit\\s+)?(${KEYS.map((k) => NUTRIENT[k]).join('|')})(?!\\p{L}))?`, 'giu');
/** only these between two amounts: "1,200 kcal and 145 g protein left" is one count */
const JOIN = new RegExp(`^\\s*(?:,|&|\\+|and|plus|og|\\s)+\\s*(?:${ABOUT}\\s*)?$`, 'iu');
const LEFT_AFTER = /^\s*(?:still |stadig |endnu )?(?:left|remaining|to go(?! with)|short|tilbage|at gå|igen)(?!\p{L})/iu;
const LEFT_BEFORE = new RegExp(`(?<!\\p{L})(?:left:?|remaining:?|leaves(?: you)?(?: with| at)?|leaving(?: you)?(?: with| at)?|short(?: by)?|still need|tilbage:?|mangler(?: du| altså)?(?: stadig| endnu| nu)?)\\s*(?:${ABOUT}\\s*)?$`, 'iu');
const TOTAL_AFTER = /^\s*(?:so far|indtil nu|hidtil)(?!\p{L})/iu;
const TOTAL_BEFORE = new RegExp(`(?<!\\p{L})(?:(?:you(?:['’]re| are)|(?:brings|puts|takes) you)(?: now| up)*(?: at| to)|(?:brings|puts|takes) you|(?:du er|er du|(?:bringer|sætter) dig)(?: nu| op| oppe)*(?: på))\\s*(?:${ABOUT}\\s*)?$`, 'iu');
/** another day, a plan or a what-if: not what is left now. "After that change" is now. */
const NOT_NOW = /(?<!\p{L})(?:if|would|could|you['’]d|yesterday|tomorrow|(?:this|last|next|per|a|each|every) (?:week|day|meal)|(?:after|before) (?:your |the |a )?(?:breakfast|lunch|dinner|training|practice|workout|snack)|hvis|ville|kunne|i går|i morgen|om (?:dagen|ugen)|denne uge|sidste uge|pr\.? (?:dag|måltid)|(?:efter|før|inden) (?:morgenmad\p{L}*|frokost\p{L}*|aftensmad\p{L}*|træning\p{L}*))(?!\p{L})/iu;

interface Count { total?: number; left?: number; target?: number }
function countsOf(s: FactSheet): Record<TargetKey, Count> {
  return Object.fromEntries(KEYS.map((k) => {
    const target = s.person.targets.find((f) => f.id === `target.${k}`)?.value;
    const total = k === 'waterMl' ? s.today.water?.value : s.today.food.find((f) => f.id === `today.${k}`)?.value;
    return [k, { target, total, left: target !== undefined && total !== undefined ? target - total : undefined }];
  })) as Record<TargetKey, Count>;
}
/** the same figure, said the way people say it: 1,186 as "about 1,200", 143 as "about 145" */
const is = (n: number, real: number) => n === Math.round(real) || [5, 10, 50, 100].some((step) => real >= step * 10 && n === Math.round(real / step) * step);

interface Figure { at: number; digits: string; n: number; key: TargetKey; kind: 'left' | 'total' }
/** the amounts a sentence gives as today's total or as what is left of today */
function figuresIn(s: string): Figure[] {
  const named = KEYS.filter((k) => new RegExp(`(?<!\\p{L})(?:${NUTRIENT[k]})(?!\\p{L})`, 'iu').test(s));
  const found = [...s.matchAll(AMOUNT)].map((m) => ({ at: m.index, end: m.index + m[0].length, digits: m[1], unit: m[2].toLowerCase(), nutrient: m[3] }));
  const out: Figure[] = [];
  for (let i = 0; i < found.length;) {
    let last = i;
    while (last + 1 < found.length && JOIN.test(s.slice(found[last].end, found[last + 1].at))) last++;
    const pre = s.slice(i ? found[i - 1].end : 0, found[i].at), post = s.slice(found[last].end, found[last + 1]?.at);
    const kind = LEFT_AFTER.test(post) || LEFT_BEFORE.test(pre) ? 'left' : TOTAL_AFTER.test(post) || TOTAL_BEFORE.test(pre) ? 'total' : undefined;
    for (const { at, digits, unit, nutrient } of found.slice(i, last + 1)) {
      const key = /^(?:kcal|cal|kal)/.test(unit) ? 'kcal' : unit === 'ml' ? 'waterMl'
        : nutrient ? KEYS.find((k) => new RegExp(`^(?:${NUTRIENT[k]})$`, 'iu').test(nutrient)) : named.length === 1 ? named[0] : undefined;
      if (kind && key) out.push({ at, digits, n: numbersIn(digits)[0], key, kind });
    }
    i = last + 1;
  }
  return out;
}

/** The foods this answer logs, as it guessed them and as they stand in the log: "about 560 kcal and 50 g protein together" over
 * two foods that came to 452 and 34 (24 Dec). A guess that is one of theirs, or all of them together, gets the log's figure. */
export function recountFoods(text: string, foods: { was: { kcal: number; protein: number }; now: { kcal: number; protein: number } }[], lang: 'en' | 'da'): string {
  if (!foods.length) return text;
  const sum = (k: 'was' | 'now') => ({ kcal: foods.reduce((n, f) => n + f[k].kcal, 0), protein: foods.reduce((n, f) => n + f[k].protein, 0) });
  const pairs = [{ was: sum('was'), now: sum('now') }, ...foods], close = (a: number, b: number) => Math.abs(a - b) <= Math.max(2, b * 0.05);
  return text.replace(AMOUNT, (all, digits: string, unit: string, nutrient: string | undefined) => {
    const key = /^(?:kcal|cal|kal)/iu.test(unit) ? 'kcal' as const : nutrient && /^protein/iu.test(nutrient) ? 'protein' as const : undefined, n = numbersIn(digits)[0];
    if (!key || pairs.some((p) => close(n, p.now[key]))) return all;
    const guess = pairs.find((p) => is(n, p.was[key]));
    return guess ? all.replace(digits, () => Math.round(guess.now[key]).toLocaleString(lang === 'da' ? 'da-DK' : 'en-GB')) : all;
  });
}

export function recountToday(text: string, before: FactSheet, after: FactSheet, lang: 'en' | 'da', guessed: Partial<Record<TargetKey, number>> = {}): string {
  const was = countsOf(before), now = countsOf(after);
  /** the count it had, and the one it worked out itself */
  const olds = (key: TargetKey, kind: Figure['kind']) => { const old = was[key][kind], add = guessed[key]; return old === undefined ? [] : add ? [old, kind === 'left' ? old - add : old + add] : [old]; };
  const sentences = sentencesOf(text).map((s) => ({ s, figures: figuresIn(s) }));
  // an answer that has the new count somewhere did its own sum: "it was 145 g left, now 160"
  const knows = (key: TargetKey, kind: Figure['kind']) => sentences.some(({ figures }) => figures.some((f) => f.key === key && f.kind === kind && is(f.n, now[key][kind] ?? NaN)));
  let out = text;
  for (const { s, figures } of sentences) {
    if (NOT_NOW.test(s)) continue;
    const stale = figures.filter(({ n, key, kind }) => {
      const real = now[key][kind];
      return real !== undefined && n !== now[key].target && olds(key, kind).some((old) => old !== real && is(n, old)) && !is(n, real) && !knows(key, kind);
    });
    if (!stale.length) continue;
    // nothing left, or over it: the sentence was about an amount that isn't there
    const fixed = stale.some((f) => now[f.key][f.kind]! <= 0) ? '' : stale.reduceRight((t, f) =>
      t.slice(0, f.at) + Math.round(now[f.key][f.kind]!).toLocaleString(lang === 'da' ? 'da-DK' : 'en-GB') + t.slice(f.at + f.digits.length), s);
    out = out.replace(s, () => fixed);
  }
  return out === text ? text : out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
