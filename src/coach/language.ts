import { diffDays, isDayKey } from '../engine/time';
import { dayWord } from '../engine/week-words';
import type { CoachTurn } from './coach';

export type CoachLanguage = 'en' | 'da';

// Count distinctive everyday words ("to" is two in Danish). Routine names, units, numbers and shared words such as "protein" carry no vote.
const danish = new Set('jeg mig min mit mine du din dit dine det den de dig er har havde vil kan skal må ikke og eller men til på fra med om af et en gange ugen hvad kun en et også lige igen sidste glem glemte vent spist fik fået tog drukket begge hvor hvordan hvornår hvorfor noget mere lidt kun nu her ja nej tak flyt flytte loggede husk ændr sæt fortryd minutter tilbage vand vægt vejede spiste drak fredag torsdag onsdag tirsdag mandag lørdag søndag tabe tabt bedre stærkere blive være træne træner træning spille spiller sove'.split(' '));
const english = new Set('that this those these them they we he she and then one two three four five make another last just about got too also again wait forgot forget skip actually both me my mine you your it the a an is are have had will would can should not and or but on from with of what where how when why some more less only now here yes no please move remember change set undo minutes left water weight weighed ate drank friday thursday wednesday tuesday monday saturday sunday want lose better stronger'.split(' '));

const DANISH_COUNTS = /^(?:skiver?|stykker?|glas|kop(?:per)?|dåser?|flasker?|håndfuld|skefuld|spsk|tsk|bægre?|bæger|pakker?|poser?|skåle?|tallerken(?:er)?)$/u;
const ENGLISH_COUNTS = /^(?:slices?|pieces?|glass(?:es)?|cups?|cans?|bottles?|handfuls?|spoonfuls?|tbsp|tsp|packs?|bags?|bowls?|plates?)$/u;

function languageIn(text: string): CoachLanguage | undefined {
  const request = /\b(?:reply|respond|answer|write|svar|besvar|skriv)\s+(?:(?:please|venligst)\s+)?(?:(?:in|på)\s+)?(english|engelsk|danish|dansk)\b/giu;
  const asks = [...text.matchAll(request)].at(-1);
  if (asks) return /^(?:english|engelsk)$/i.test(asks[1]) ? 'en' : 'da';
  const shortRequest = /(?:^|[.!?]\s+)(?:please\s+|venligst\s+)?(?:in\s+|på\s+)?(english|engelsk|danish|dansk)\s*(?:[, ]+\s*(?:please|tak))?[.!?]?$/iu.exec(text.trim());
  if (shortRequest) return /^(?:english|engelsk)$/i.test(shortRequest[1]) ? 'en' : 'da';
  // "30 min" is minutes, not Danish for mine
  const tokens = text.toLowerCase().replace(/\d\s*min(?!\p{L})/gu, ' ').match(/\p{L}+/gu) ?? [];
  let da = 0, en = 0;
  for (const word of tokens) {
    if (danish.has(word)) da++;
    if (english.has(word)) en++;
  }
  // "2 skiver rugbrod" has none of those: what he counts in says it, when nothing else does
  if (da === en) for (const word of tokens) { if (DANISH_COUNTS.test(word)) da++; if (ENGLISH_COUNTS.test(word)) en++; }
  return da > en ? 'da' : en > da ? 'en' : undefined;
}

/** Neutral or mixed input (a number, an exercise name, "OK") can continue the preceding conversation. */
export function turnLanguage(text: string, fallback: CoachLanguage, history: CoachTurn[] = []): CoachLanguage {
  const current = languageIn(text);
  if (current) return current;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role !== 'person') continue;
    const previous = languageIn(history[i].text);
    if (previous) return previous;
  }
  return fallback;
}

/** short forms that never end a sentence, and units that can but don't when a number follows ("maks. 3", "min. 8 timer") */
const SHORT = '[Cc]a|[Pp]r|[Kk]l|[Nn]r|[Dd]r|[Dd]vs|[Ff]\\.eks|[Bb]l\\.a|[Ee]vt|[Ii]nkl|[Ee]kskl|[Ii]ncl|[Ee]xcl|[Aa]pprox|[Ee]\\.g|[Ii]\\.e|[Vv]s';
const UNIT = '[Ss]tk|[Mm]in|[Mm]aks|[Mm]ax';
/** no `i` flag: with it `\p{Ll}` matches capitals too, and "PR." (a record) would read as "pr." */
const BETWEEN = new RegExp(`\\n+|(?<=[.!?…])(?<!(?<!\\p{L})(?:${SHORT})\\.)(?!(?<=(?<!\\p{L})(?:${UNIT})\\.)\\s+\\d)(?!(?<=\\.)[\\s"'“„(*_]+\\p{Ll})\\s+`, 'u');
const HALF = new RegExp(`(?:[^.!?…\\s]|(?<!\\p{L})(?:${SHORT}|${UNIT})\\.)\\s*$`, 'u');

/**
 * The Coach's own text in sentences, for the checks that take one out. "ca. 115 kcal pr. stk., afhænger af størrelsen" is
 * one sentence: a full stop before a small letter doesn't end it. While an answer is still coming (`finished` false), a
 * last sentence that may go on is left out.
 */
export function sentencesOf(text: string, finished = true): string[] {
  const parts = text.split(BETWEEN).filter((x) => x.trim());
  return finished || !HALF.test(text) ? parts : parts.slice(0, -1);
}

/** "1. Bench 2. Rows 3. Squats" in one line is a list: each on its own line */
export const listLines = (text: string): string => (/(?:^|\s)1\. \S.*\s2\. \S/u.test(text) ? text.replace(/(?<=\S) +(?=[1-9]\. \p{Lu})/gu, '\n') : text);

/** "on Saturday 2026-12-19", "(2026-12-19)", "since 2026-11-06": the raw dates the Coach copies out of its facts, said as a person says them. */
export function plainDates(text: string, today: string, lang: CoachLanguage): string {
  const names = '(?:mon|tues|wednes|thurs|fri|satur|sun|man|tirs|ons|tors|fre|lør|søn)(?:day|dag)|today|tomorrow|yesterday|i dag|i morgen|i går';
  return text.replace(new RegExp(`(?:(?<!\\p{L})(on|på)\\s+)?(?:(?<!\\p{L})(${names}),?\\s+)?(?:(?<!\\p{L})(?:on|den|d\\.)\\s+)?(\\()?(?<![\\d-])(20\\d\\d-\\d\\d-\\d\\d)(?![\\d-])(\\))?`, 'giu'), (all, lead: string | undefined, named: string | undefined, open: string | undefined, day: string, close: string | undefined) => {
    if (!isDayKey(day)) return all;
    const n = diffDays(day, today), word = n === -1 ? (lang === 'da' ? 'i går' : 'yesterday') : dayWord(day, today, lang), on = Math.abs(n) > 1 && (lead || (lang === 'en' && /(?<!\p{L})on\s+\(?20\d\d/u.test(all)));
    return `${on ? `${lead ?? 'on'} ` : ''}${open && !named ? '(' : ''}${word}${close && !(open && named) ? ')' : ''}`;
  });
}
