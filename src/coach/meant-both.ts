/**
 * Food in the middle of a workout. "Log that" is the set in front of him, but "log a banana" is a banana, and "log it, and a
 * banana" is both (OnePlus rule of 28 Dec: tried on a phone full of data). A line is cut where people breathe; each piece is
 * either about the sets or something of its own, and a set is never logged from words that name something else.
 */
import type { ModelReply } from './coach';
import { workoutOver } from './local-in-app';
import type { LocalContext } from './local-log';
import { isClear, readFoods, tidy, together } from './meant-food';
import { isLost } from './meant-life';
import { liftsHere, setTalk } from './meant-sets';

const VERB = '(?:please |lige |just |bare |also |så |then |now |nu |i |jeg |jeg har |ive )*(?:log|add|put|save|record|write|track|enter|chuck in|throw in|had|have|having|ate|eat|eating|drank|drink|got|get|logge?|tilføj|skriv|læg|tag|spiste|spiser|fik|får|drak|drikker)(?: (?:in|down|on|me|mig|også|also|lige|just|ind|ned|på))*';
const ARTICLE = '(?:a|an|some|the|my|that|another|en|et|noget|lidt|min|mit|den|det)';
const HEAD = new RegExp(`^(?:(?:and|og|then|så|also|også|plus|but|men|with|med|ok|okay|yeah|ja|you know what) )*(?:(${VERB})(?: |$))?`, 'u');
const TAIL = /(?: (?:too|also|as well|også|oveni|for me|please|tak|thanks|now|nu|instead|i stedet))+$/u;
/** words that say which set, or how it went: when nothing else is left of a piece it is about the set ("8 clean", "log an easy one") */
const OF_SETS = /(?<!\p{L})(?:sets?|sæt(?:tet)?|reps?|gentagelser?|gange?|times|x|kg|kilos?|lbs?|pounds?|plates?|rpe|ones?|round|easy|clean|hard|deep|tough|ugly|solid|paused?|good|bad|heavy|light|slow|fast|strict|strong|sloppy|sweaty|fried|cheat|burn|bounce|touch|go|drop|dropset|failed|failure|lette?|tungt?e?|hårdt?e?|rent?|warm ?ups?|opvarmning|last|sidste|first|første|next|næste|same|samme|more|mere|extra|ekstra|less|mindre|half|halv|it|this|that|these|those|dem|den|det|with|without|med|uden|and|og|to|of|the|a|an|en|et|my|spot|spotter|help|hjælp|belt|bælte|straps|stropper|grinder|pr|pb|was|were|is|var|er|very|really|too|for|mand?|bar|at|on|all|again|igen|til|time)(?!\p{L})/gu;
/** not a food, and not a set either: the readers after this one know them, or say that they don't */
const ELSE = /^(?:(?:my|the|a|an|en|et|min|mit) )?(?:breakfast|brekkie|lunch|dinner|supper|snack|morgenmad|frokost|aftensmad|weight|bodyweight|sleep|run|walk|ride|bike ride|swim|steps|vægt|søvn|løbetur|gåtur|cykeltur|tur)$/u;

type Kind = 'food' | 'else' | 'set';
function kindOf(c: LocalContext, piece: string, isLift: (w: string) => boolean): { kind: Kind; words: string } {
  const head = HEAD.exec(piece)!, verb = head[1], words = piece.slice(head[0].length).replace(TAIL, '').trim(), bare = words.replace(new RegExp(`^${ARTICLE} `, 'u'), '');
  if (!words || !/\p{L}{2,}/u.test(words) || new RegExp(`^${ARTICLE}$`, 'u').test(words)) return { kind: 'set', words };
  if (verb && ELSE.test(words)) return { kind: 'else', words };
  // so many grams is never a set, whatever stands behind it
  const weighed = /\d ?(?:g|gram|grams|ml|cl|dl|l|liters?|litres?) (?:of |af )?\p{L}{3,}/u.test(words);
  if (!weighed && (!/\p{L}{2,}/u.test(words.replace(OF_SETS, ' ')) || /^(?:that|it|this|det|den) (?:was|is|var|er|felt|føltes)(?!\p{L})/u.test(words) || isLift(bare))) return { kind: 'set', words };
  const article = bare !== words, foods = readFoods({ ...c, noKey: true }, words, {});
  if (foods?.acts.length) return { kind: 'food', words };
  if (foods && (weighed || (verb && (article || /^\d/u.test(words))) || /^(?:an?|some|en|et|noget|lidt) /u.test(words))) return { kind: 'food', words };
  // "log a zyn": nobody here knows what it is, and it isn't the set
  return { kind: verb && /^(?:an?|some|my|en|et|noget|lidt|min|mit) /u.test(words) && !/\d/u.test(words) ? 'else' : 'set', words };
}

/** Undefined: the line is about sets alone, or no workout is open. An empty answer: it is about something else alone. */
export function besidesSets(c: LocalContext, text: string, read: { exact: (words: string) => ModelReply | undefined; whole: (words: string) => ModelReply | undefined }): { reply?: ModelReply } | undefined {
  const isLift = text.length <= 160 && !/\?/u.test(text) ? liftsHere(c) : undefined;
  if (!isLift) return;
  const line = tidy(text.replace(/(?<!\p{L})(?:(?:and|og) )?(?:then|så)(?!\p{L})/giu, ' , '));
  // "log it, no wait, a banana": only what comes last
  const turn = /^(.+?)(?: ,)? (?:no|wait|nej|vent)(?: ,?(?:no|wait|nej|vent|sorry|rather|hellere))*(?: ,)? (\p{L}.*)$/u.exec(line);
  if (turn && new RegExp(`^${VERB} `, 'u').test(`${turn[1]} `)) {
    const [a, b] = [turn[1], turn[2]].map((x) => kindOf(c, x, isLift).kind);
    if (a !== b && a !== 'else' && b !== 'else') { const reply = read.whole(b === 'food' && !new RegExp(`^${VERB} `, 'u').test(turn[2]) ? `log ${turn[2]}` : turn[2]); if (reply) return { reply }; }
  }
  const pieces = line.split(new RegExp(` ?, ?| (?:and|og|plus|then|så) (?=\\p{L}|\\d)| (?:with|med) (?=(?:an?|some|en|et|noget|lidt) )| (?=(?:log|add|put|tilføj|skriv|læg) )`, 'u')).map((x) => x.trim()).filter(Boolean);
  const kinds = pieces.map((x) => ({ piece: x, ...kindOf(c, x, isLift) })), others = kinds.filter((x) => x.kind !== 'set');
  if (!others.length) return;
  const mine = kinds.filter((x) => x.kind === 'set');
  // plain numbers ("80 for 7") have a reader of their own
  const own = mine.map((x) => x.piece).join(', '), sets = mine.length ? (workoutOver(own) ? undefined : setTalk(c, own)) ?? read.exact(own) : undefined;
  if (!sets || isLost(sets, own) || others.some((x) => x.kind === 'else')) return {};
  const foods = readFoods(c, others.map((x) => x.words).join(' , '), {});
  if (!foods || (!c.noKey && !isClear(foods))) return {};
  // one thing is asked at a time: the clear half is done, and the question is about the other
  if (!sets.actions.length || !sets.actions.every((a) => a.how === 'do')) return isClear(foods) && c.noKey ? { reply: { ...sets, actions: [...foods.acts, ...sets.actions] } }
    : { reply: { ...sets, say: `${sets.say} ${c.lang === 'da' ? 'Sig så maden igen bagefter.' : 'Then say the food again.'}` } };
  return { reply: together(c, foods.ask ? 'That one is done.' : 'Both done.', foods.ask ? 'Den er klaret.' : 'Begge dele er klaret.', sets.actions, foods) };
}
