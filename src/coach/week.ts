import { NUMBER_WORDS } from '../engine/parse/words';
import type { CoachTurn } from './coach';
import { DAYS } from './training-facts';

export interface WeekBudget { days: number; scope: 'total' | 'lifting'; weekdays?: string[] }

const COUNT = String.raw`([1-7]|one|two|three|four|five|six|seven|en|to|tre|fire|fem|seks|syv)`;
const LIMIT = new RegExp(String.raw`(?<![\p{L}\d])${COUNT}[- ]+(?:(gym|lifting|strength|training|workout)\s+)?(?:days?|(?:styrke|trænings)?dage?)(?![\p{L}\d])`, 'iu');
const PLANNING = /\b(?:plan\w*|program\w*|routine|split|train|workouts?|available|gym|lifting|styrke|træne|træning|ugen)\b/iu;
const FOLLOWUP = /^(?:(?:ok(?:ay)?|yes|no|ja|nej)[ ,]+)?(?:and\b|instead\b|make it\b|what about\b|keep\b|can (?:we|you) (?:keep|swap|fit)|og\b|i stedet\b|hvad med\b|behold\b|kan (?:vi|du) (?:beholde|bytte))|^(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|^(?:man|tirs|ons|tors|fre|lør|søn)dag\b/iu;

const aliases = ['sunday sun søndag søn', 'monday mon mandag man', 'tuesday tue tues tirsdag tir',
  'wednesday wed onsdag ons', 'thursday thu thurs torsdag tor', 'friday fri fredag fre', 'saturday sat lørdag lør'];
const weekday = new Map(aliases.flatMap((names, i) => names.split(' ').map((n) => [n, DAYS[i]] as const)));
const DAY = `(?:${[...weekday.keys()].join('|')})(?![\\p{L}])`;
const DAY_LIST = new RegExp(String.raw`(?:only have|have|available(?: on)?|can (?:only )?train(?: on)?|kan (?:kun )?træne|har(?: kun)?)\s+(${DAY}(?:(?:\s*,\s*(?:(?:and|og)\s+)?|\s+(?:and|og)\s+)${DAY})+)`, 'iu');

function namedBudget(text: string): WeekBudget | undefined {
  const match = DAY_LIST.exec(text);
  if (!match) return;
  const after = text.slice(match.index + match[0].length);
  if (/^\s+(?:off|or|eller|fri)\b/iu.test(after)) return;
  const lifting = /^\s+(?:for (?:strength|lifting|(?:the )?gym)|til styrke)/iu.test(after);
  if (!lifting && !/^\s*(?:total|in total|in all|i alt|samlet|to train|til træning)\b/iu.test(after)
    && !/(?:only have|can (?:only )?train|kan (?:kun )?træne|har kun)/iu.test(match[0])) return;
  const weekdays = [...new Set([...match[1].matchAll(new RegExp(DAY, 'giu'))].map((m) => weekday.get(m[0].toLowerCase())!))];
  return { days: weekdays.length, scope: lifting ? 'lifting' : 'total', weekdays };
}

function statedBudget(text: string): WeekBudget | undefined {
  const match = LIMIT.exec(text);
  if (!match) return namedBudget(text);
  const before = text.slice(0, match.index);
  const after = text.slice(match.index + match[0].length);
  // A duration, deadline or absence is not an allowance for training days.
  if (/^\s+(?:off\b|rest\b|left\b|away\b|ago\b|until\b|before\b|from\b|without\b|in (?!total\b)|fri\b|til (?!styrke)|uden\b|siden\b|før\b)/iu.test(after)) return;
  const lifting = /gym|lifting|strength|styrke/iu.test(match[0]) || /^\s+(?:for (?:the gym|lifting|strength)|til styrke)/iu.test(after);
  if (!lifting && !/(?:only|just|have|available|limited to|can train|kun|har|kan træne|ledig)\s*$/iu.test(before)
    && !/^\s*(?:total|in all|in total|alt|i alt|samlet|til rådighed|(?:training )?plan|a week|om ugen)\b/iu.test(after)) return;
  return { days: Number(match[1]) || NUMBER_WORDS[match[1].toLowerCase()], scope: lifting ? 'lifting' : 'total' };
}

/** A limit belongs to the current plan. A new task or notice doesn't inherit a past week's limits. */
export function weekBudget(convo: Pick<CoachTurn, 'role' | 'text' | 'notice'>[]): WeekBudget | undefined {
  const current = convo.at(-1);
  if (!current || current.role !== 'person' || current.notice) return;
  const said = convo.filter((t) => t.role === 'person' && !t.notice).map((t) => t.text.trim());
  let index = said.length - 1;
  for (; index >= 0; index--) {
    const words = said[index];
    const budget = statedBudget(words);
    if (budget && (PLANNING.test(words) || /(?:\bdays? (?:total|in total)|\bdage? i alt)\b/iu.test(words) || (index > 0 && PLANNING.test(said[index - 1])))) return budget;
    if (!FOLLOWUP.test(words)) return;
  }
}

export function budgetNote(budget: WeekBudget, sports: Record<string, string[]>): string {
  const { days, scope, weekdays } = budget;
  const named = weekdays ? ` (${weekdays.join(', ')})` : '';
  if (scope === 'lifting') return `PERSON'S WEEK: ${days} days available for lifting${named}. Their separately stated sports still have their own place in the week.`;
  const occupied = Object.entries(sports).filter(([, activities]) => activities.length).map(([day]) => day);
  const clashes = weekdays ? occupied.filter((d) => !weekdays.includes(d)) : [];
  const remaining = Math.max(0, days - (occupied.length - clashes.length));
  if (clashes.length) return `PERSON'S WEEK: ${days} training days total${named}. Scheduled sport falls outside those days on ${clashes.join(', ')}. Resolve that clash with the person before moving anything.`;
  if (occupied.length > days) return `PERSON'S WEEK: ${days} training days total${named}; the usual sport schedule already uses ${occupied.length} dates (${occupied.join(', ')}). Ask which commitment can change if the usual week still stands.`;
  const rest = occupied.length
    ? ` If the usual sport dates stand (${occupied.join(', ')}), that leaves ${remaining} other training date${remaining === 1 ? '' : 's'}.` : '';
  return `PERSON'S WEEK: up to ${days} distinct training days total${named}, including any sport and runs.${rest}`;
}

const WEEKDAY = new RegExp(`^(${DAY})[.]?\\s*[:–—-]\\s*(.+)`, 'iu');
const TRAINING = /^(?:(?:short|easy|long|hard|light|shorter|rolig|let|lang|kort)\s+)*(?:run(?:ning)?|jog|full[- ]body|strength|lift(?:ing)?|upper(?:[- ]body)?|lower(?:[- ]body)?|push|pull|legs|practice|match|race|wrestling|football|swim\w*|gym|løb\p{L}*|helkrop\p{L}*|styrke\p{L}*|overkrop|underkrop|brydning|fodbold|kamp|træning)\b/iu;

/** Only count plainly assigned weekdays in a single schedule. Alternatives, rest days and prose stay unscored. */
export function overBudget(say: string, budget?: WeekBudget): boolean {
  if (budget?.scope !== 'total' || /\b(?:option|alternative|instead|week\s*\d|mulighed|alternativ|i stedet|uge\s*\d)/iu.test(say)) return false;
  const days = new Set<string>();
  for (const line of say.split(/\n|;/u)) {
    const entry = WEEKDAY.exec(line.replace(/^\s*[-•]\s*|\*{1,2}/gu, '').trim());
    if (entry && TRAINING.test(entry[2]) && !/\b(?:optional|if|or|valgfri|hvis|eller)\b/iu.test(entry[2])) days.add(weekday.get(entry[1].toLowerCase())!);
  }
  return days.size > budget.days || !!budget.weekdays && [...days].some((day) => !budget.weekdays!.includes(day));
}
