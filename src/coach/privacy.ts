/** "I don't remember if it's 160", "kan simpelthen ikke huske": he forgot, he isn't asking for the message to be left out */
export const FORGOT = /(?<!\p{L})(?:(?:I|we)(?: \p{L}+)? (?:do not|don['’]t|never)(?: \p{L}+)? (?:remember|keep|store)|(?:kan|kunne|jeg|vi)(?: \p{L}+){0,3} ikke(?: \p{L}+)? huske?)(?!\p{L})/giu;
const WITHHELD = /(?:\b(?:do not|don['’]t|never)\s+(?:save|store|remember|retain|keep)\b|\b(?:off the record|keep this (?:private|between us)|(?:keep|leave) (?:this|that|it) out of (?:my |the |our )?(?:chat )?(?:history|notes)|(?:do not|don['’]t) (?:put|include|record) (?:this|that|it) in (?:my |the |our )?(?:chat )?(?:history|notes))\b|(?:gem|husk|behold) (?:det |dette |denne besked |min forklaring )?ikke\b|(?:du må )?ikke (?:gemmes?|gem|huske?|beholde)\b)/iu;
/** "No, don't save that." opens a turn: it turns down what was just offered or said, and is nothing to keep out itself */
const BACK = /^\W*(?:(?:no|nope|nah|nej|ok|okay|actually|please)\W+)*(?:(?:do not|don['’]t|never) (?:save|store|remember|keep|retain) (?:that|it)|(?:gem|husk|behold) (?:(?:det|den) ikke|ikke (?:det|den)))(?: (?:please|tak|now|nu))?\s*(?:[.!,;]+|$)/iu;
/** "no, don't save that" and no more */
export const turnsDown = (text: string): boolean => BACK.test(text) && !text.replace(BACK, '').trim();
/** A turn withheld from history can be used to answer it once. Guest advice always starts outside the owner's context. */
export function privateTurn(text: string): boolean {
  return WITHHELD.test(text.replace(FORGOT, ' ').replace(BACK, ' '));
}
/** "Off the record." and no more: it is about what they say next */
export const privateNext = (text: string): boolean => privateTurn(text) && (text.replace(WITHHELD, ' ').match(/[\p{L}\d]+/gu) ?? []).length < 3;

/** The turns of a talk aloud: what one of them said until the other did. After "no, don't save that" something new begins. */
export function runsOf<T extends { who: 'me' | 'coach'; text: string }>(lines: readonly T[]): T[][] {
  const runs: T[][] = [];
  for (const l of lines) if (runs.at(-1)?.[0].who === l.who && !turnsDown(runs.at(-1)!.at(-1)!.text)) runs.at(-1)!.push(l); else runs.push([l]);
  return runs;
}
/** Without what they said off the record and the reply to it. */
export function onRecord<T extends { who: 'me' | 'coach'; text: string }>(lines: readonly T[]): T[] {
  let off = false, next = false;
  return runsOf(lines).filter((run) => {
    if (run[0].who === 'coach') return !off;
    const said = run.map((l) => l.text).join(' ');
    off = next || privateTurn(said);
    next = privateNext(said);
    return !off;
  }).flat();
}

export function asGuest(text: string, previous = false): boolean {
  if (/\b(?:this is my (?:own )?account|(?:i am|i['’]m) (?:the (?:account )?owner(?: again)?|back on my (?:own )?(?:phone|account))|det (?:her )?er min (?:egen )?konto|jeg er (?:kontoens ejer|ejeren) igen)\b/iu.test(text)) return false;
  return previous || /\b(?:(?:i am|i['’]m) (?:a guest|(?:borrowing|using) (?:a |my |the )?(?:(?:friend|partner|brother|sister|mother|father|coach|teammate)['’]s|someone else['’]s|another person['’]s) (?:phone|account))|(?:this (?:phone|account) belongs to (?:my|a) friend)|jeg (?:er gæst|låner (?:en vens|min vens|min partners|min brors|min søsters|en andens) (?:telefon|mobil|konto)))\b/iu.test(text);
}

/** Older clients could keep a withheld request or a borrower's words in provider history. */
export function hasLegacyPrivateTurn(turns: { role: string; text: string }[]): boolean {
  return turns.some(turn => turn.role === 'person' && (privateTurn(turn.text) || asGuest(turn.text)));
}
