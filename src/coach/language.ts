import type { CoachTurn } from './coach';

export type CoachLanguage = 'en' | 'da';

// Count distinctive everyday words. Routine names, units, numbers and shared words such as "protein" carry no vote.
const danish = new Set('jeg mig min mit mine du din dit dine det den de dig er har havde vil kan skal må ikke og eller men til på fra med af et en hvad hvor hvordan hvornår hvorfor noget mere lidt kun nu her ja nej tak flyt flytte loggede husk ændr sæt fortryd minutter tilbage vand vægt vejede spiste drak fredag torsdag onsdag tirsdag mandag lørdag søndag'.split(' '));
const english = new Set('me my mine you your it the a an is are have had will would can should not and or but to on from with of what where how when why some more less only now here yes no please move remember change set undo minutes left water weight weighed ate drank friday thursday wednesday tuesday monday saturday sunday'.split(' '));

function languageIn(text: string): CoachLanguage | undefined {
  const request = /\b(?:reply|respond|answer|write|svar|besvar|skriv)\s+(?:(?:please|venligst)\s+)?(?:(?:in|på)\s+)?(english|engelsk|danish|dansk)\b/giu;
  const asks = [...text.matchAll(request)].at(-1);
  if (asks) return /^(?:english|engelsk)$/i.test(asks[1]) ? 'en' : 'da';
  const shortRequest = /(?:^|[.!?]\s+)(?:please\s+|venligst\s+)?(?:in\s+|på\s+)?(english|engelsk|danish|dansk)\s*(?:[, ]+\s*(?:please|tak))?[.!?]?$/iu.exec(text.trim());
  if (shortRequest) return /^(?:english|engelsk)$/i.test(shortRequest[1]) ? 'en' : 'da';
  const tokens = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  let da = 0, en = 0;
  for (const word of tokens) {
    if (danish.has(word)) da++;
    if (english.has(word)) en++;
  }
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
