/**
 * With a key the AI does the understanding. The phone answers a message by itself only when it is short and says one clear
 * thing ("80 for 8", "log that", "no, 250 ml", "200 g skyr and a banana"). A story, a "but", a change of mind, two requests
 * or a reason goes to the AI as it was said, unless it is a list of plain logs that is read to the last word (Omar, 29 Dec: "I want the AI to understand what I'm saying even though I'm
 * just yapping"). Without a key the phone does what it can (meant-*.ts).
 */
const L = '(?<![\\p{L}\\p{N}])', R = '(?![\\p{L}\\p{N}])', re = (body: string, flags = 'iu') => new RegExp(`${L}(?:${body})${R}`, flags);
/** he turns around, gives a reason, isn't sure or takes something back */
const TURNS = re('but|though|actually|wait|hang on|hold on|instead|rather|sorry|i mean|i meant|because|cause|cos|since|except|or|if|unless|not|dont|didnt|doesnt|wasnt|isnt|never|scratch|anyway|anyways|whatever|think|maybe|probably|guess|forgot|remember|supposed|should|would|could|wrong|other|men|dog|faktisk|vent|i stedet|hellere|undskyld|jeg mener|jeg mente|fordi|undtagen|eller|hvis|medmindre|ikke|aldrig|måske|tror|vist|glemte|burde|skulle|ville|kunne|forkert|anden|andet|altså');
/** he weighs it, explains it or tells of someone else: never one clear thing, however short */
const WEIGHS = re('forgot|glemte|i mean|i meant|because|cause|if|unless|should|would|smart|dumb|maybe|do you think|wonder(?:ing)?|supposed|never|(?:not|im not) (?:going|gonna)|but not|he|she|they|brother|friend|wants?|jeg mener|jeg mente|fordi|hvis|medmindre|måske|tror du|burde|skulle|aldrig|men (?:kun|ikke)|han|hun');
/** said at the front, a small word is only how he starts */
const OPENS = /^(?:(?:no|nej|nah|nope|wait|vent|actually|faktisk|sorry|undskyld|ok|okay|yes|yeah|ja|oh|um+|uh+|øh+|so|and|og|hey|hej|coach|please|just|lige)[\s,.!]+)+/iu;
/** a second thing begins */
const AND = '(?:and|then|also|plus|og|så|også|derefter)', SECOND = re(`${AND} (?:${AND} )*(?:i|ive|im|ill|it|its|that|the|my|he|she|they|we|you|log|add|make|change|fix|delete|remove|undo|move|swap|skip|put|take|set|start|stop|finish|tell|show|what|how|when|why|can|do|did|done|had|ate|drank|slept|ran|went|got|am|weigh|jeg|den|det|de|vi|du|min|mit|slet|fjern|ret|lav|flyt|byt|tag|fik|spiste|drak|sov|løb|vejer|hvad|hvordan|hvornår|kan|skal)`);
const WHO = re('i|im|ive|it|its|he|she|they|we|you|that|this|my|jeg|den|det|han|hun|de|vi|du|min|mit', 'giu');
const COUNTED = /^(?:[\d.,x×]+(?:g|kg|ml|cl|dl|l|k|km|lb)?|g|gr|grams?|kg|kilos?|ml|cl|dl|l|lit(?:er|re)s?|lbs?|pounds?|reps?|sets?|sæt|x|for|of|af|and|og|with|med|a|an|en|et|the)$/iu;

export function oneThing(text: string): boolean {
  const t = text.normalize('NFKC').toLowerCase().replace(/['’]/gu, '').trim(), said = t.replace(OPENS, ''), words = said.split(/\s+/u).filter((w) => /[\p{L}\p{N}]/u.test(w)), telling = words.filter((w) => !COUNTED.test(w.replace(/[.,!?;:]+$/u, '')));
  // a few words are one thing, also when they turn: "no, 250 ml", "log it, but log one more rep"; not when they weigh or explain it
  if (words.length <= 7) return !WEIGHS.test(said);
  return telling.length <= 9 && !TURNS.test(said) && !SECOND.test(said) && !/[.!?;\n]\s+\S/u.test(said.replace(/\d\.\s/gu, '')) && (said.match(WHO)?.length ?? 0) <= 2;
}
