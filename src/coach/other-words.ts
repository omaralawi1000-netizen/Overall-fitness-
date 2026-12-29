/**
 * The same short order in the words the readers know. Each line here was once read as something else: "delete the skyr not the oats"
 * took both away, "half the skyr" became half a tub, and "set 2 was 6" six kilos. Used only when the other words read to the end.
 */
const start = String.raw`^\s*(?:(?:no|nej|oh|øh|uh|hey|hov|wait|vent|sorry|actually|faktisk|and|og|please|lige)[\s,]+)*`, end = String.raw`[\s.!]*$`;
const re = (body: string) => new RegExp(`${start}${body}${end}`, 'iu');
const NTH: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4, '5th': 5, første: 1, andet: 2, tredje: 3, fjerde: 4, femte: 5, one: 1, two: 2, three: 3, four: 4, five: 5, et: 1, to: 2, tre: 3, fire: 4, fem: 5 };
const GONE = '(delete|remove|undo|drop|scrap|take (?:off|out|away)|slet|fjern|fortryd|drop)';
const KEEP = re(String.raw`${GONE} ([\p{L} ]+?),?\s+(?:(?:but|and|men|og)\s+)?(?:not|keep|leave|ikke|behold|lad)\s+(?!(?:it|that|this|them|den|det|dem)(?!\p{L}))((?:the |my |min |mit )?[\p{L} ]+?)(?:\s+(?:stay|be|blive|være|stå))?`);
const RATHER = re(String.raw`(?:don['’]?t|do not|not|ikke|du skal ikke) ${GONE} (?:the |my )?[\p{L} ]+?,?\s+(?:(?:but|men)\s+)?(?:just|only|kun|bare)\s+(.+?)`);
const RATHER_DA = re(String.raw`${GONE} ikke [\p{L} ]+?,?\s+(?:men\s+)?(?:kun|bare)\s+(.+?)`);
const HALF = re(String.raw`(?:(?:I|jeg|it|that|there|det|der)\s+)?(?:(?:only|just|kun|bare)\s+)?(?:(?:ate|had|was|got|spiste|fik|var)\s+)?(?:(?:only|just|kun|bare)\s+)?(?:half|halvdelen)\s+(?:(?:of|af)\s+)?((?:the|my) [\p{L} ]+?|\p{L}+(?:en|et|ene))`);
const SET = re(String.raw`(?:(?:the|my|det|mit|on|på)\s+)*((?:[\p{L}]+\s+){0,2}?)(?:(?:the|det)\s+)?(?:(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|første|andet|tredje|fjerde|femte) (?:set|sæt)|(?:set|sæt) (one|two|three|four|five|et|to|tre|fire|fem|\d))\s+(?:was|were|var)(?:\s+(?:only|just|actually|kun|faktisk))?\s+(\d+(?:[.,]\d+)?)( ?(?:kg|kilos?|reps?|gentagelser))?`);

export function otherWords(text: string): string | undefined {
  const keep = KEEP.exec(text);
  if (keep) return `${keep[1]} ${keep[2]}`;
  const rather = RATHER.exec(text) ?? RATHER_DA.exec(text);
  if (rather) return `${rather[1]} ${rather[2]}`;
  const half = HALF.exec(text);
  if (half) return `make ${half[1]} half`;
  const set = SET.exec(text), n = numberedSet(text);
  return set && n ? `change ${set[1]}set ${n} to ${set[4]}${set[5] ?? ''}` : undefined;
}
/** a set by its number and one figure ("the first set was 6"): which one it is, never a new set of so many reps */
export function numberedSet(text: string): number | undefined {
  const set = SET.exec(text), n = set ? NTH[(set[2] ?? set[3]).toLowerCase()] ?? Number(set[3]) : 0;
  return n > 0 && n < 10 ? n : undefined;
}
const TWISTED = new RegExp([
  String.raw`(?:leave|let) (?:it|that) (?:alone|be)|lad (?:det|den) (?:være|ligge)`,
  String.raw`(?:one|set|sæt|den|det) (?:before|før) (?:the |that |den |det )?(?:last|sidste)`,
  String.raw`(?:I mean|I meant|jeg mener|jeg mente) (?:\p{L}+|\d+) (?:more|mere|til)`,
  String.raw`(?:not|ikke) (?:the |on the |det |den )?(?:first|second|third|fourth|første|andet|tredje|fjerde)`,
  String.raw`(?:but|men) (?:not|ikke) (?:today|yet|now|i dag|endnu|nu)|(?:but |men )?(?:not|ikke) (?:the same|det samme|den samme)`,
  String.raw`(?:mon|tues|wednes|thurs|fri|satur|sun|man|tirs|ons|tors|fre|lør|søn)(?:day|dag)(?: \p{L}+){0,2}? (?:no|nej|wait|vent)(?: (?:actually|make it|faktisk|hellere))* (?:on |på )?(?:mon|tues|wednes|thurs|fri|satur|sun|man|tirs|ons|tors|fre|lør|søn)(?:day|dag)`,
].map((x) => String.raw`(?<!\p{L})(?:${x})(?!\p{L})`).join('|'), 'iu');
/** he takes back or points past the last thing in one breath: "add a set, no actually leave it alone" */
export const tooTwisted = (text: string): boolean => TWISTED.test(text);
