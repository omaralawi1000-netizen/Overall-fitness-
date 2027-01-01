/** "I don't remember if it's 160", "kan simpelthen ikke huske": he forgot, he isn't asking for the message to be left out */
export const FORGOT = /(?<!\p{L})(?:(?:I|we)(?: \p{L}+)? (?:do not|don['’]t|never)(?: \p{L}+)? (?:remember|keep|store)|(?:kan|kunne|jeg|vi)(?: \p{L}+){0,3} ikke(?: \p{L}+)? huske?)(?!\p{L})/giu;
/** A turn withheld from history can be used to answer it once. Guest advice always starts outside the owner's context. */
export function privateTurn(text: string): boolean {
  return /(?:\b(?:do not|don['’]t|never)\s+(?:save|store|remember|retain|keep)\b|\b(?:off the record|keep this (?:private|between us)|(?:keep|leave) (?:this|that|it) out of (?:my |the |our )?(?:chat )?(?:history|notes)|(?:do not|don['’]t) (?:put|include|record) (?:this|that|it) in (?:my |the |our )?(?:chat )?(?:history|notes))\b|(?:gem|husk|behold) (?:det |dette |denne besked |min forklaring )?ikke\b|(?:du må )?ikke (?:gemmes?|gem|huske?|beholde)\b)/iu.test(text.replace(FORGOT, ' '));
}

export function asGuest(text: string, previous = false): boolean {
  if (/\b(?:this is my (?:own )?account|(?:i am|i['’]m) (?:the (?:account )?owner(?: again)?|back on my (?:own )?(?:phone|account))|det (?:her )?er min (?:egen )?konto|jeg er (?:kontoens ejer|ejeren) igen)\b/iu.test(text)) return false;
  return previous || /\b(?:(?:i am|i['’]m) (?:a guest|(?:borrowing|using) (?:a |my |the )?(?:(?:friend|partner|brother|sister|mother|father|coach|teammate)['’]s|someone else['’]s|another person['’]s) (?:phone|account))|(?:this (?:phone|account) belongs to (?:my|a) friend)|jeg (?:er gæst|låner (?:en vens|min vens|min partners|min brors|min søsters|en andens) (?:telefon|mobil|konto)))\b/iu.test(text);
}

/** Older clients could keep a withheld request or a borrower's words in provider history. */
export function hasLegacyPrivateTurn(turns: { role: string; text: string }[]): boolean {
  return turns.some(turn => turn.role === 'person' && (privateTurn(turn.text) || asGuest(turn.text)));
}
