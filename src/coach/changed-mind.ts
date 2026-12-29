/**
 * He changes his mind in the middle of a line: "a banana, no wait, an apple", "200 g chicken. actually 250", "a burger and fries,
 * no just the burger" (OnePlus, 29 Dec: the phone logged both halves, or put the second one on the food before it). Such a line has one
 * meaning, so it is put together first and read once. What can't be put together logs nothing and says so: a wrong entry is worse.
 * With a key the AI reads it (one-thing.ts).
 */
import { fold } from '../engine/parse/words';
import type { ModelReply } from './coach';
import { say, type LocalContext } from './local-log';
import { DAY, MEAL, re, readFoods, tidy } from './meant-food';
import { sameWord } from './short-answer';

const L = '(?<![\\p{L}\\p{N}])', R = '(?![\\p{L}\\p{N}])';
const TURN = 'no|nope|nah|nej|næ|wait|vent|hold on|hang on|hov|actually|faktisk|sorry|undskyld|correction|rettelse|(?:scratch|scrap|strike|undo|forget) that|glem det|never ?mind|i mean|i meant|jeg mener|jeg mente|or rather|rather|eller rettere|rettere|forresten|make (?:that|it)|gør det til|lav det til|(?:nah? )?let[’\']?s say';
const MID = new RegExp(`${L}(?:(?:oh|ah|åh|but|men|or|eller|and|og)[\\s,]+)?(?:(?:${TURN})${R}[\\s,.;:!…–—-]*)+`, 'iu');
const LEAD = /^(?:(?:no|nej|nah|nope|wait|vent|actually|faktisk|sorry|undskyld|ok|okay|yes|yeah|ja|oh|um+|uh+|øh+|so|and|og|hey|hej|coach|please|just|lige|oops|ups|hov|you know what|ved du hvad)(?![\p{L}\p{N}])[\s,.!]*)+/iu;
/** "a coffee, no sugar": without it, and no change of mind */
const WITHOUT = /^(?:(?:but|men|and|og)\s+)?(?:no|nej)\s*$/iu, FRESH = /^(?:\d|(?:an?|en|et|one|two|three|four|five|six|to|tre|fire|fem|seks|half|halv\p{L}*|the|just|only|kun|bare|it was|det var|make|i|jeg|wait|vent|det gjorde)(?![\p{L}\p{N}]))/iu;
const NOT = /^(?:i |jeg )?(?:don['’]?t|do not|didn['’]?t|did not|never|nothing|none|neither|leave it|cancel|skip it|not (?:that|it)|ikke|lad være|intet|ingenting|drop det|det gjorde jeg (?:ikke|aldrig)|nåede (?:den|det) ikke|fik (?:den|det) ikke|spiste (?:den|det) ikke)(?![\p{L}\p{N}])/iu;
const ONLY = /^(?:(?:just|only|kun|bare)(?![\p{L}\p{N}])\s*)+/iu, SAID = /^(?:(?:it was|that was|its|it['’]s|it is|det var|det er|to be|i had|i ate|i drank|jeg fik|jeg spiste|jeg drak|had|ate|drank|fik|spiste|drak|log|add|make (?:it|that)|just|only|kun|bare|about|around|like|more like|ca\.?|cirka)(?![\p{L}\p{N}])\s*)+/iu;
const UNIT = '(?:g|gram|grams|kg|ml|cl|dl|l|liters?|litres?|min|mins|minutes?|minutter|hours?|timer?|h)', AMOUNT = new RegExp(`^(\\d+(?:\\.\\d+)?)(?: (${UNIT}))?$`, 'iu');
const LOGS = ['log_foods', 'log_food', 'log_water', 'log_weight', 'log_sleep', 'log_activity', 'log_measure', 'fix_food', 'fix_log', 'copy_foods'];

/** What he says first and after each turn, with the words he turns on; or nothing when he doesn't turn in the middle. */
export function halves(text: string): { said: string; turn: string }[] | undefined {
  const out: { said: string; turn: string }[] = [];
  let turn = '';
  let left = text.normalize('NFKC').trim().replace(/[.!\s]+$/u, ''), from = LEAD.exec(left)?.[0].length ?? 0;
  for (let m; (m = MID.exec(left.slice(from)));) {
    const at = from + m.index, before = left.slice(0, at).replace(/[\s,.;:!…–—-]+$/u, ''), after = left.slice(at + m[0].length);
    if (before.length <= (out.length ? 0 : LEAD.exec(before)?.[0].length ?? 0) || !/[\p{L}\p{N}]/u.test(before)) { from = at + m[0].length; continue; }
    if (!after || (WITHOUT.test(m[0]) && !FRESH.test(after))) { from = at + m[0].length; continue; }
    out.push({ said: before, turn });
    turn = m[0].trim(); left = after; from = 0;
  }
  return out.length ? [...out, { said: left, turn }] : undefined;
}

export const lost = (c: LocalContext) => say(c, 'I didn’t get which one you ended up with, so nothing is logged. Say just the one that counts, like “200 g skyr”.', 'Jeg fangede ikke, hvad det endte med, så der er ikke logget noget. Sig bare det, der gælder, f.eks. “200 g skyr”.');
const isLog = (r?: ModelReply) => !!r && (!!r.pick || r.actions.some((a) => LOGS.includes(a.name)));

/** Undefined: no change of mind here, or one that isn't about something to log ("undo that, actually leave it"). */
export function changedMind(c: LocalContext, text: string, read: (words: string) => ModelReply | undefined): ModelReply | undefined {
  if (text.length > 200) return;
  const parts = halves(text);
  if (!parts) return;
  const first = parts[0].said.replace(LEAD, '');
  if (/^(?:undo|delete|remove|scrap|cancel|move|slet|fortryd|fjern|flyt)(?!\p{L})|^(?:(?:log|add|save|gem) )?(?:that|it|this|them|den|det|dem)(?![\p{L}\p{N}])/iu.test(first) || /\?/u.test(text)) return;
  if (!isLog(read(first)) && !isLog(read(`log ${first}`))) return;
  let now: string | undefined = tidy(first);
  for (const { said: p, turn } of parts.slice(1)) {
    if (NOT.test(p) || /^(?:no|nej)$/iu.test(p)) return say(c, 'Okay, nothing is logged.', 'Okay, der er ikke logget noget.');
    const next: string | undefined = now && put(c, now, p, /(?:^|[\s,])(?:no|nej)$/iu.test(turn));
    // "a banana, sorry it's late": he only says sorry
    now = !next && /^(?:sorry|undskyld)[\s,.]*$/iu.test(turn) && !/\d/u.test(p) && !isLog(read(p)) ? now : next;
  }
  if (!now) return lost(c);
  const r = read(now) ?? read(`log ${now}`), own = now === parts.at(-1)!.said;
  return r && (isLog(r) || (own && r.actions.some((a) => a.how === 'do'))) ? r : lost(c);
}

/** What the line says once its last half counts. */
function put(c: LocalContext, was: string, raw: string, no: boolean): string | undefined {
  // "no actually repeat lunch", "no wait, log the set": an order of its own, and the only one that counts
  if (/^(?:repeat|copy|same|gentag|samme|start|move|flyt|(?:log|save|do|gem) (?:the|my|that|it|same|det|den|sættet))(?![\p{L}\p{N}])/iu.test(raw)) return raw;
  const only = ONLY.test(raw.trim()), b = tidy(raw.trim().replace(SAID, '')).replace(/^(?:the|den|det) (?=\p{L}+$)/u, '').trim();
  if (!b) return;
  const n = AMOUNT.exec(b);
  if (n) {
    const v = Number(n[1]), all = [...was.matchAll(new RegExp(`${L}(\\d+(?:\\.\\d+)?|an?|en|et|one)(?: (${UNIT}))?(?= |$)`, 'giu'))].map((m) => ({ at: m.index, len: m[0].length, v: Number(m[1]) || 1, unit: m[2] }));
    if (!all.length) return was.split(' ').length <= 4 && /^\p{L}/u.test(was) ? `${b} ${was.replace(/^(?:(?:i|jeg|had|ate|drank|fik|spiste|drak|log|add|the|some|noget|lidt) )+/u, '')}` : undefined;
    const like = n[2] ? all.filter((x) => x.unit) : all.filter((x) => (x.unit ? v >= 15 || x.v < 15 : v < 15)), one = all.length === 1 ? all : like.length === 1 ? like : [];
    // "a latte, actually 300": of something counted, a big number is its size
    return one.length ? `${was.slice(0, one[0].at)}${n[1]}${n[2] ? ` ${n[2]}` : one[0].unit ? ` ${one[0].unit}` : v >= 15 && one[0].v < 15 ? ' g' : ''}${was.slice(one[0].at + one[0].len)}` : undefined;
  }
  const WHEN = re(`(?:(?:for|to|at|on|from|til|på|fra) )?(?:(?:the|my|min) )?(?:${MEAL}|${DAY}|today|i dag)`, 'giu'), bare = b.replace(WHEN, ' ').replace(/[ ,]+/gu, ' ').trim(), when = (x: string) => [...x.matchAll(WHEN)].map((m) => m[0]).join(' ');
  // "for lunch, no wait, dinner"
  if (!bare) return when(was).split(' ').length <= 4 ? `${was.replace(WHEN, ' ').replace(/\s+/gu, ' ').trim()} ${re(MEAL).test(b) && !/^(?:for|to|til)/u.test(b) ? 'for ' : ''}${b}` : undefined;
  const told = was.replace(WHEN, ' ').replace(/^(?:(?:i|jeg|had|ate|drank|have|fik|spiste|drak|log|add|got) )+/u, ''), items = told.split(/ ?, ?| (?:and|og|plus|with|med) /u).map((x) => x.trim()).filter(Boolean), end = when(b) ? '' : ` ${when(was)}`;
  const words = (x: string) => fold(x).split(' ').filter((w) => w.length > 2 && !/^\d/u.test(w)), own = (x: string) => words(x).some((w) => words(bare).some((y) => sameWord(w, y) || sameWord(y, w) || (w.length > 3 && y.length > 3 && w.slice(0, -1) === y.slice(0, -1))));
  const named = items.filter(own), sized = /^(?:\d|an? |en |et |half|halv)/u.test(bare);
  // "actually no eggs" of a banana and two eggs
  if (no && !only && !sized && items.length > 1 && named.length === 1 && bare.split(' ').length < 3) return `${items.filter((x) => x !== named[0]).join(' , ')}${end}`.trim();
  // "just the apple" of a banana and an apple is that one, as it was said
  if (only && named.length && !sized) return `${named.join(' , ')}${end}`.trim();
  if (items.length > 1 && !only) return;
  const much = !sized && items.length === 1 ? new RegExp(`^(?:\\d+(?:\\.\\d+)?)(?: ${UNIT})?(?: (?:of|af))?(?= )`, 'iu').exec(items[0])?.[0] : undefined;
  const line = `${much ? `${much} ` : ''}${bare}`;
  return readFoods(c, line, {}) ? `${line}${end}`.trim() : undefined;
}

/** "I forgot the peanut butter, about 20 g": something that wasn't said yet, and never a change to what stands there. */
export function forgot(text: string): { line: string; sized: boolean } | undefined {
  const m = /^(?:(?:oh|ah|åh|and|og|also|damn|shit|crap|fuck|ups|oops|hov|wait|vent|sorry|undskyld|ok|okay|no|nej)(?!\p{L})[\s,.!]*)*(?:i |jeg )?(?:(?:totally|completely|almost|just|helt|lige|har) )*(?:forgot|glemte|glemt)(?: (?:to (?:log|add|mention|say|tell you|write|count)|at (?:logge|skrive|sige|nævne|tilføje)))?(?: (?:about|that|at))?(?: (?:i (?:also )?(?:had|ate|drank)|jeg (?:også )?(?:fik|spiste|drak)))?\s+(.+?)[.!\s]*$/iu.exec(text.normalize('NFKC').trim());
  if (!m || m[1].length > 80 || /(?<!\p{L})(?:(?:add|log|put|skriv|tilføj) (?:it|that|them|den|det|dem)|(?:i|jeg) (?:did|do|have|tog|lavede|har))(?!\p{L})/iu.test(m[1])) return;
  const t = tidy(m[1].replace(/(?<!\p{L})ca\./giu, 'ca')).replace(/ (?:too|also|as well|også|in it|in that|on it|i den|i det|på)$/u, ''), end = new RegExp(`^(?:(?:the|my|some|den|det|min|mit|noget|lidt) )?(\\p{L}[\\p{L} -]*?) ?,? (?:(?:it was|there was|det var|about|around|like|ca\\.?|cirka|omkring) )*(\\d+(?:\\.\\d+)? ${UNIT}(?! of)|\\d+|half|halv)$`, 'iu').exec(t);
  return end ? { line: `${end[2]} ${end[1]}`, sized: true } : { line: t.replace(/^(?:the|den|det) /u, ''), sized: false };
}

const TAKE = /^(?:you know what[\s,]+|ved du hvad[\s,]+)?(?:undo|scrap|cancel|delete|remove|forget|scratch|drop|fortryd|slet|fjern|glem|annuller) (?:that|this|it|(?:the |that |det |den )?(?:last|sidste)(?: (?:one|thing))?|den|det)(?![\p{L}\p{N}])[\s,.!]*(.*)$/iu;
/** "undo that" while "Again?" stands open: nothing was logged just now, so that offer goes and what stood before stays. The rest of the line, if any. */
export function dropsOffer(c: LocalContext, text: string): { rest: string } | undefined {
  const [offer] = c.talk.pending, last = c.talk.convo.at(-1), m = c.talk.pending.length === 1 && offer.proposal.name.startsWith('log_') && last?.role === 'coach' && /\?/u.test(last.text) ? TAKE.exec(text.normalize('NFKC').trim().replace(LEAD, '')) : null;
  return m ? { rest: m[1].replace(/^(?:(?:and|og|just|bare|lige|instead|i stedet|then|så)(?!\p{L})[\s,]*)+/iu, '').replace(/[.!\s]+$/u, '') } : undefined;
}
export function notThat(c: LocalContext, text: string, read: (words: string) => ModelReply | undefined): ModelReply | undefined {
  const d = dropsOffer(c, text);
  if (!d) return;
  const stays = say(c, 'Okay, I left that out. What you logged before is still there.', 'Okay, det er ikke logget. Det, du loggede før, står der stadig.');
  if (!d.rest) return stays;
  const r = read(d.rest), offer = c.talk.pending[0].proposal, same = r?.actions[0], foods = (a: { name: string; items?: unknown }) => (a.name === 'log_foods' ? JSON.stringify((a.items as { foodId: string }[]).map((x) => x.foodId)) : undefined);
  // "just log a banana", and the banana is there already: once is what he asks for
  return same?.how === 'offer' && foods(same) !== undefined && foods(same) === foods(offer) ? say(c, 'It’s logged once already, so I left it at that.', 'Den er allerede logget én gang, så det bliver ved den.') : r;
}
