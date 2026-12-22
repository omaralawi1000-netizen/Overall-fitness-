/**
 * What is left of today, after the change the answer makes. The model writes its words and the change in one go, so its FACTS
 * are from before the change: on 22 Dec it set a moussaka from 25 g protein to 10 and said "around 145 g of protein left"
 * (it was 160). The app has the entries, so the app does the sum: a figure given as today's total or what is left that no
 * longer fits is replaced. Everything else in the answer stays as it was.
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
const TOTAL_BEFORE = new RegExp(`(?<!\\p{L})(?:(?:you(?:['’]re| are)|(?:brings|puts|takes) you)(?: now| up)*(?: at| to)|(?:du er|er du|(?:bringer|sætter) dig)(?: nu| op| oppe)*(?: på))\\s*(?:${ABOUT}\\s*)?$`, 'iu');
/** another day, a plan or a what-if: not what is left now. "After that change" is now. */
const NOT_NOW = /(?<!\p{L})(?:if|would|could|you['’]d|yesterday|tomorrow|(?:this|last|next|per|a|each|every) (?:week|day|meal)|(?:after|before) (?:your |the |a )?(?:breakfast|lunch|dinner|training|practice|workout|snack)|hvis|ville|kunne|i går|i morgen|om (?:dagen|ugen)|denne uge|sidste uge|pr\.? (?:dag|måltid)|(?:efter|før|inden) (?:morgenmad\p{L}*|frokost\p{L}*|aftensmad\p{L}*|træning\p{L}*))(?!\p{L})/iu;

/** a part of the day: "you still need 40 g at dinner" is his plan, so there only the old figure itself is replaced */
const MEAL = /(?<!\p{L})(?:breakfast|lunch|dinner|snack|meal|morgenmad|frokost|aftensmad|mellemmåltid|måltid)/iu;

interface Count { total?: number; left?: number; target?: number }
function countsOf(s: FactSheet): Record<TargetKey, Count> {
  return Object.fromEntries(KEYS.map((k) => {
    const target = s.person.targets.find((f) => f.id === `target.${k}`)?.value;
    const total = k === 'waterMl' ? s.today.water?.value : s.today.food.find((f) => f.id === `today.${k}`)?.value;
    return [k, { target, total, left: target !== undefined && total !== undefined ? target - total : undefined }];
  })) as Record<TargetKey, Count>;
}
/** close enough to be the same figure said the way people say it ("about 1,200" for 1,186) */
const near = (n: number, real: number, k: TargetKey) => Math.abs(n - real) <= (k === 'kcal' || k === 'waterMl' ? 25 : 2.5);

export function recountToday(text: string, before: FactSheet, after: FactSheet, lang: 'en' | 'da'): string {
  const was = countsOf(before), is = countsOf(after);
  const moved = KEYS.filter((k) => was[k].total !== is[k].total || was[k].target !== is[k].target);
  if (!moved.length) return text;
  let out = text;
  for (const s of sentencesOf(text)) {
    const fixed = recountSentence(s, was, is, moved, lang);
    if (fixed !== s) out = out.replace(s, () => fixed);
  }
  return out.replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

function recountSentence(s: string, was: Record<TargetKey, Count>, is: Record<TargetKey, Count>, moved: TargetKey[], lang: 'en' | 'da'): string {
  if (NOT_NOW.test(s)) return s;
  const named = KEYS.filter((k) => new RegExp(`(?<!\\p{L})(?:${NUTRIENT[k]})(?!\\p{L})`, 'iu').test(s));
  const found = [...s.matchAll(AMOUNT)].map((m) => ({ at: m.index, end: m.index + m[0].length, digits: m[1], unit: m[2].toLowerCase(), nutrient: m[3] }));
  let out = '', from = 0;
  for (let i = 0; i < found.length;) {
    let last = i;
    while (last + 1 < found.length && JOIN.test(s.slice(found[last].end, found[last + 1].at))) last++;
    const pre = s.slice(i ? found[i - 1].end : 0, found[i].at), post = s.slice(found[last].end, found[last + 1]?.at);
    const kind = LEFT_AFTER.test(post) || LEFT_BEFORE.test(pre) ? 'left' : TOTAL_AFTER.test(post) || TOTAL_BEFORE.test(pre) ? 'total' : undefined;
    for (const f of found.slice(i, last + 1)) {
      const key = /^(?:kcal|cal|kal)/.test(f.unit) ? 'kcal' : f.unit === 'ml' ? 'waterMl'
        : f.nutrient ? KEYS.find((k) => new RegExp(`^(?:${NUTRIENT[k]})$`, 'iu').test(f.nutrient)) : named.length === 1 ? named[0] : undefined;
      if (!kind || !key || !moved.includes(key)) continue;
      const real = is[key][kind], old = was[key][kind], n = numbersIn(f.digits)[0];
      if (real === undefined || n === real || (kind === 'total' && n === is[key].target) || (n !== old && (near(n, real, key) || MEAL.test(s)))) continue;
      // nothing left, or over it: the sentence was about an amount that isn't there
      if (real <= 0) return '';
      out += s.slice(from, f.at) + Math.round(real).toLocaleString(lang === 'da' ? 'da-DK' : 'en-GB');
      from = f.at + f.digits.length;
    }
    i = last + 1;
  }
  return out + s.slice(from);
}
