/**
 * "What can I eat right now?" without a key. With one the Coach thinks it up and the app only counts (in-app.ts `eat`);
 * here nobody can think along, so it is a simple default: meals from their own log that suit the hour, up to three to tap.
 * They are meals this person really had, so a lot left for the day never turns into one enormous plate.
 */
import type { AnyRecord, FoodLog } from '../engine/model';
import { settingsIn } from '../engine/log';
import { addDays } from '../engine/time';
import { fmtNum } from '../engine/units';
import { defaultMeal } from '../food/log';
import { foodById, loggedName } from '../food/library';
import { dayFood } from '../food/totals';
import { eatenFoods, mealName, slotOf, type Slot } from '../home/usual';
import { namedMeal } from './command-scope';
import { mealIdea } from './change-plan';
import type { ModelReply, Offer } from './coach';
import { eatenBefore } from './in-app-food';
import type { Env } from './plan-words';

const has = (body: string) => new RegExp(`(?<!\\p{L})(?:${body})(?!\\p{L})`, 'iu');
const ASKS = has("(?:what|which|anything|something)(?: \\p{L}+[’']?\\p{L}*){0,4} (?:can|could|should|shall|do|to|might|would)(?: \\p{L}+){0,4} (?:eat|snack on|cook|have for (?:breakfast|lunch|dinner|a snack))|(?:meal|food|snack|dinner|lunch|breakfast) (?:ideas?|suggestions?)|(?:suggest|recommend)(?: me)?(?: \\p{L}+){0,3} (?:to eat|meals?|food|snacks?|dinner|lunch|breakfast)|what[’']?s for (?:breakfast|lunch|dinner)|i[’']?m (?:\\p{L}+ )?(?:hungry|starving)"
  + "|hvad (?:\\p{L}+ )?(?:kan|skal|bør|burde|må|kunne)(?: \\p{L}+){0,4} (?:spise|lave|have til (?:morgenmad|frokost|aftensmad))|(?:forslag|idéer|ideer) til (?:\\p{L}+ )?(?:mad|måltid\\p{L}*|morgenmad|frokost|aftensmad|snacks?|mellemmåltid\\p{L}*)|foreslå(?: \\p{L}+){0,3} (?:mad|måltid\\p{L}*|spise|frokost|aftensmad|morgenmad)|jeg er (?:\\p{L}+ )?(?:sulten|skrupsulten|hundesulten)");
const SWEET = has('sweet(?:er)?|dessert|sødt?|sødere'), SWEETER = has('sweeter|sødere'), SAVOURY = has('savou?ry|salty|salte?t?'), WANTS = has("want|craving|crave|feel like|fancy|need|give me|vil(?: gerne)? have|har lyst til|lyst til|trænger til|giv mig");
/** told, not asked; or a question about food that has a longer answer than a meal */
const TOLD = has('had|ate|drank|log|logged|spiste|fik|drak|har spist'), WIDER = has('did|before|after|per day|a day|every ?day|to (?:lose|gain|build|bulk|cut)|instead|in general|yesterday|tomorrow|før|efter|om dagen|hver dag|for at|i stedet|i går|i morgen');
const OTHER = has('something else|anything else|other(?: ones?| ideas?)?|others|more ideas|noget andet|andre|flere'), LIGHT = has('lighter|smaller|less|lettere|mindre'), BIG = has('bigger|larger|more food|starving|(?:really|very|so|super) hungry|større|(?:meget|mega|virkelig|skrup|hunde)[ -]?sulten');
const WITHOUT = /(?:(?:don[’']?t|do not) (?:have|like|want)(?: any)?|no|without|out of|har ikke(?: nogen| noget)?|har ingen|ingen|uden|kan ikke lide) ((?:\p{L}+)(?:(?:,| or| and| eller| og) \p{L}+)*)/iu;
const NTH: [RegExp, number][] = [[has('first|første'), 0], [has('second|anden|andet'), 1], [has('third|tredje'), 2], [has('last|sidste'), -1]];
const TAKES = /^(?:(?:ok|okay|yes|yeah|ja|then|så)[\s,]+)*(?:(?:i[’']?ll (?:have|take|go with|eat)|i (?:had|ate|want|choose|pick)|let[’']?s (?:do|go with)|give me|log|jeg (?:tager|tog|spiser|spiste|vælger|vil have))\s+)?(?:the|den|det)?\s*(.+?)(?:\s+(?:one|please|tak))*[.!]*$/iu;
/** by name only: good enough for a default, and the Coach knows better */
const SWEET_FOOD = /banan|apple|æble|pære|pear|orange|appelsin|berr|bær|grape|drue|mango|melon|frugt|fruit|skyr|yog|ice ?cream|(?<!\p{L})is(?!\p{L})|chok|choc|honey|honning|cake|kage|cookie|protein ?bar|pudding|jam|marmelade|dadler|(?<!\p{L})dates?(?!\p{L})|granola|müsli|muesli|slik|candy|desser|smoothie|shake/iu;

/** nobody eats these by themselves; and what is a small thing to eat as it is */
const WITH_FOOD = /honey|honning|sugar(?! added)|sukker|butter|smør(?!rebrød)|margarine|(?<!\p{L})oil|olie|mayo|ketchup|sauce|sovs|dressing|syrup|sirup|flour|(?<!\p{L})mel(?!\p{L})|cream(?! cheese)|fløde|mustard|sennep|spice|krydderi|(?<!\p{L})salt(?!\p{L})/iu;
const AS_IT_IS = /banan|apple|æble|pære|pear|orange|appelsin|berr|bær|grape|drue|melon|frugt|fruit|skyr|yog|quark|kvark|cottage|hytteost|(?<!\p{L})eggs?(?!\p{L})|(?<!\p{L})æg(?!\p{L})|carrot|gulerod|gulerød|cucumber|agurk|tomato?|radish|radise|protein ?bar|shake|nuts|nødder|mandler|almond|knækbrød|crispbread|rice cake|riskiks|tuna|tun(?!\p{L})/iu;
const RAW_MEAT = /kød|meat|fjerkræ|poultry|fisk|fish/iu;

const start = (w: string) => w.toLowerCase().slice(0, Math.max(3, w.length - 1));
interface Eaten { foods: FoodLog[]; slot: Slot; days: number; kcal: number; protein: number; key: string }

/** What they ate together in the last two months, each meal once with how many days it was eaten, plus single foods as snacks. */
function eatenMeals(records: AnyRecord[], env: Env): Eaten[] {
  const since = addDays(env.today, -60), together = new Map<string, FoodLog[]>(), out = new Map<string, Eaten>();
  for (const { food, day } of eatenFoods(records.filter((r) => r.kind === 'food' && (r.day ?? '9') >= since), settingsIn(records)?.dayStartHour ?? 0)) {
    // a day still to come is a plan, and one without calories can't be judged
    if (day < since || day > env.today || food.nutrients.kcal === undefined) continue;
    for (const k of [`${day} ${slotOf(food)}`, `one ${food.id}`]) (together.get(k) ?? together.set(k, []).get(k)!).push(food);
  }
  for (const [k, foods] of together) {
    const one = k.startsWith('one ');
    // one thing out of a dinner is a snack only when it can be eaten as it is, or was
    if (one) {
      const [f] = foods, info = f.foodRef ? foodById(f.foodRef) : undefined, day = f.day ?? '', beside = together.get(`${day} ${slotOf(f)}`);
      if (WITH_FOOD.test(f.name) || (info?.state === 'raw' && RAW_MEAT.test(info.group ?? '')) || (slotOf(f) !== 'snack' && (beside?.length ?? 2) > 1 && !AS_IT_IS.test(f.name))) continue;
    }
    const slot: Slot = one ? 'snack' : slotOf(foods[0]), key = `${slot} ${foods.map((f) => f.foodRef ?? f.name.toLowerCase()).sort().join('|')}`, was = out.get(key);
    const at = (xs: FoodLog[]) => Math.max(...xs.map((f) => f.at)), newest = was && at(was.foods) > at(foods) ? was.foods : foods, sum = (n: 'kcal' | 'protein') => newest.reduce((x, f) => x + (f.nutrients[n] ?? 0), 0);
    out.set(key, { foods: [...newest].sort((a, b) => (b.nutrients.protein ?? 0) - (a.nutrients.protein ?? 0)), slot, days: (was?.days ?? 0) + 1, kcal: sum('kcal'), protein: sum('protein'), key });
  }
  return [...out.values()].filter((m) => m.kcal >= 40);
}

export function whatToEat(records: AnyRecord[], text: string, before: Offer[], env: Env): ModelReply | undefined {
  const da = env.lang === 'da', t = (en: string, d: string) => (da ? d : en), no = before.length ? WITHOUT.exec(text)?.[1] : undefined;
  if (before.length && text.length <= 60) {
    const said = TAKES.exec(text.trim())?.[1] ?? '', words = said.toLowerCase().match(/\p{L}{3,}/gu) ?? [], nth = NTH.find(([re]) => re.test(said) && words.length <= 2)?.[1];
    const named = words.length && !no ? before.filter((x) => words.every((w) => x.label.toLowerCase().includes(w))) : [], pick = nth !== undefined ? before.at(nth) : named.length === 1 ? named[0] : undefined;
    if (pick) return { say: t('Enjoy.', 'Velbekomme.'), actions: [{ how: 'do', ...pick.proposal }] };
  }
  const taste = SWEET.test(text) ? 'sweet' : SAVOURY.test(text) ? 'savoury' : undefined;
  const asks = !WIDER.test(text) && (ASKS.test(text) || (!!taste && !TOLD.test(text) && (WANTS.test(text) || /^\p{L}+ \p{L}+[?.!]*$/u.test(text.trim()))));
  // about the ones it just gave: others than those
  const again = before.length > 0 && text.length <= 80 && !TOLD.test(text) && (!!no || [OTHER, LIGHT, BIG, SWEETER].some((re) => re.test(text)));
  if (!asks && !again) return;

  const { sum } = dayFood(records, env.today, settingsIn(records)?.dayStartHour ?? 0), goal = settingsIn(records)?.targets?.kcal;
  const today = eatenFoods(records.filter((r) => r.kind === 'food' && r.day === env.today), 0).map((x) => x.food);
  // nothing written down yet is not the same as nothing eaten: then what is left isn't known
  const left = goal && today.length ? Math.round(goal - (sum.kcal ?? 0)) : undefined;
  const said = namedMeal(text) ?? (has('tonight|i aften').test(text) ? 'dinner' : undefined), hour = (said ?? defaultMeal(env.now, env.tz, settingsIn(records)?.dayStartHour)) as Slot;
  const slot: Slot = taste === 'sweet' || (!said && today.some((f) => slotOf(f) === hour)) ? 'snack' : hour, tight = left !== undefined && left < 250, over = left !== undefined && left <= 0;
  const not = (no?.match(/\p{L}{3,}/gu) ?? []).filter((w) => !/^(?:and|or|og|eller)$/iu.test(w)).map(start), shown = new Set(before.flatMap((x) => (x.proposal.name === 'change_plan' ? [x.proposal.steps[0].to] : [])));
  const all = eatenMeals(records, env), fits = all.filter((m) => {
    const sweet = m.foods.every((f) => SWEET_FOOD.test(f.name)), names = m.foods.map((f) => `${f.name} ${loggedName(f)} ${loggedName(f, 'da')}`.toLowerCase());
    return (!taste || sweet === (taste === 'sweet')) && !not.some((w) => names.some((n) => n.includes(w))) && !(again && shown.has(eatenBefore(m.foods)))
      && (left === undefined || m.kcal <= (tight ? Math.max(left, 200) : left)) && !(m.slot !== 'snack' && m.foods.every((f) => today.some((x) => x.name === f.name)));
  });
  if (!all.length) return { say: t('I don’t know yet what you eat. Log your food for a few days, and I’ll suggest from that. With a Claude key I can come up with meals of my own.', 'Jeg ved ikke endnu, hvad du spiser. Log din mad et par dage, så foreslår jeg ud fra det. Med en Claude-nøgle kan jeg selv finde på måltider.'), actions: [] };
  const big = BIG.test(text), light = LIGHT.test(text) || (tight && !big), near = (m: Eaten) => (light || m.slot === slot ? 0 : 1), cost = (m: Eaten) => m.kcal - (tight ? 4 * m.protein : 0);
  const best = fits.sort((a, b) => near(a) - near(b) || (light ? cost(a) - cost(b) : big ? b.kcal - a.kcal : b.days - a.days || b.foods[0].at - a.foods[0].at)), meals: NonNullable<ModelReply['meals']> = [];
  for (const m of best) {
    const idea = mealIdea(records, { change: 'eat', routine: '', exercise: mealName(m.foods, env.lang), to: eatenBefore(m.foods), when: '' }, env);
    if ('why' in idea || meals.some((x) => x.label.split(' · ')[0] === idea.label.split(' · ')[0])) continue;
    meals.push({ label: idea.label, proposal: idea.proposal });
    if (meals.length === 3) break;
  }
  const much = over ? Math.round(-left / 10) * 10 : 0, done = much >= 50 ? t(`You’re ${fmtNum(much, 'en')} kcal over today’s calories. `, `Du er ${fmtNum(much, 'da')} kcal over dagens kalorier. `) : t('You’re at your calories for today. ', 'Du har nået dine kalorier i dag. ');
  if (!meals.length && over && !again) return { say: `${done}${t('If you’re hungry, skyr, an egg or some vegetables fill you for the fewest calories.', 'Er du sulten, mætter skyr, et æg eller lidt grønt for færrest kalorier.')}`, actions: [] };
  if (!meals.length) return { say: taste && !again ? t(`I don’t see anything ${taste} in what you usually eat.`, `Jeg kan ikke se noget ${taste === 'sweet' ? 'sødt' : 'salt'} i det, du plejer at spise.`) : t('Nothing else in your log fits.', 'Der er ikke andet i din log, der passer.'), actions: [] };
  const room = left === undefined ? '' : over ? `${done}${t('If you’re hungry, these fill you for little: ', 'Er du sulten, mætter de her for lidt: ')}`
    : t(`You have ${fmtNum(left, 'en')} kcal left today. `, `Du har ${fmtNum(left, 'da')} kcal tilbage i dag. `);
  return { say: `${room}${over ? t('things you eat already.', 'ting, du spiser i forvejen.') : t('These are things you eat already.', 'Det her er ting, du spiser i forvejen.')}`, actions: [], meals };
}
