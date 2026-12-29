import { memoryPeriod } from '../engine/derived';
import type { AnyRecord, FoodLog, MemoryCard } from '../engine/model';
import type { Engine } from '../engine/engine';
import { foodName } from '../food/library';
import { foodAnywhere } from '../food/sure';
import type { ModelReply } from './coach';
import type { Talk } from './send';

/**
 * His own words (Omar, 29 Dec: "the coach can learn one time and then do it... learns also from my words"). A word is an ordinary note
 * of the Coach's, `"my shake" means 40 g whey with 300 ml milk`, so it stands with the other notes, where he changes or forgets it. The
 * phone's reader, the food helper and the AI all go by that one note; nothing else is kept.
 */
export interface OwnWord { id: string; say: string; means: string }
const W0 = '(?<![\\p{L}\\p{N}])', W1 = '(?![\\p{L}\\p{N}])', Q = '["“”„»«\']';
const NOTE = new RegExp(`^\\s*${Q}([^"“”„»«]{1,48}?)${Q}\\s+(?:means|is|betyder|er)\\s+(.{2,}?)[\\s.]*$`, 'iu');
const key = (say: string) => say.toLowerCase().normalize('NFC').replace(/\s+/gu, ' ').trim();
export const readWord = (note: string): Omit<OwnWord, 'id'> | undefined => { const m = NOTE.exec(note); return m ? { say: m[1].trim(), means: m[2].trim() } : undefined; };
export const wordNote = (say: string, means: string, lang: 'en' | 'da'): string => `"${say}" ${lang === 'da' ? 'betyder' : 'means'} ${means}`.slice(0, 200);
/** a note in a line of its own: a word's note has quotation marks already */
export const noteWords = (note: string): string => (readWord(note) ? note : `"${note}"`);

/** the words that count today, the newest meaning of each */
export function ownWords(records: AnyRecord[], today: string): OwnWord[] {
  const notes = records.filter((r): r is MemoryCard => r.kind === 'memory' && !r.deleted && memoryPeriod(r, today) === 'current').sort((a, b) => b.lastSeen - a.lastSeen), had = new Set<string>();
  return notes.flatMap((n) => { const w = readWord(n.text); if (!w || had.has(key(w.say))) return []; had.add(key(w.say)); return [{ id: n.id, ...w }]; });
}
/** the note that says what this word means now */
export const wordFor = (say: string, records: AnyRecord[], today: string): OwnWord | undefined => ownWords(records, today).find((w) => key(w.say) === key(say));

// ── told: "when I say my shake, I mean 40 g whey with 300 ml milk" ──
const FRONT = '^\\s*(?:(?:hey|hej|ok|okay|so|og|and|coach|remember|husk|please|lige|note|just so you know|bare så du ved det|from now on|fremover|for the record)(?: that| at|:)?[\\s,:]+)*';
const TEACH = [
  `(?:when(?:ever)? i say|if i say|når jeg siger|hvis jeg siger)\\s+(.+?)[\\s,]+(?:(?:then |so |så )?(?:i mean|i am talking about|i'm talking about|it means|it's|it is|that's|that means|that is|mener jeg|betyder det|er det|taler jeg om|snakker jeg om))\\s+(.+)`,
  '(?:by|with|med)\\s+(.+?)[\\s,]+(?:i (?:always )?mean|mener jeg(?: altid)?)\\s+(.+)',
  `(${Q}.+?${Q}|(?:my|min|mit|mine) .+?)\\s+(?:always means|means|betyder(?: altid)?|is always|er altid)\\s+(.+)`,
].map((x) => new RegExp(FRONT + x + '$', 'iu'));
/** "my shake is 40 g whey with 300 ml milk": a word that is always his own, and food with how much. "My weight is 82 kg" is a weight */
const IS = new RegExp(`${FRONT}(${Q}?(?:my|min|mit|mine) (?:\\p{L}+ )?(?:shake|bar|drink|smoothie|bowl|mix|snack|breakfast|lunch|bolle|drik|skål|mellemmåltid|morgenmad|frokost)${Q}?)\\s+(?:is|er|=|contains|has|indeholder)\\s+(.+)$`, 'iu'), MADE_OF = /\d\s*(?:g|gr|grams?|ml|cl|dl|l|scoops?|x)?\s+(?:of |af )?(?!kcal|cal|protein$|g\b|ml\b)\p{L}{3,}/iu, TODAY = /(?<!\p{L})(?:today|now|this time|i dag|nu|denne gang)(?!\p{L})/iu;
const CALL = new RegExp(`${FRONT}(?:i call|jeg kalder)\\s+(.+?)\\s+(?:for )?((?:my|min|mit) (?:\\p{L}+ ?){1,3})$`, 'iu');
const AFTER = /[\s,.]*(?:\b(?:from now on|okay|ok|please|remember that|got it|fremover|husk det|ikke også|tak|thanks)\b[\s,.!]*)+$/iu;
const bare = (x: string) => x.trim().replace(new RegExp(`^${Q}+|${Q}+$|[\\s.,!]+$`, 'gu'), '').trim();
/** What he teaches in one plain sentence; anything longer, somebody else's words or a second wish is the AI's to read. */
export function teaches(text: string): { say: string; means: string } | undefined {
  const t = text.normalize('NFKC').replace(/[’`]/gu, "'").replace(/\s+/gu, ' ').trim().replace(AFTER, '');
  if (t.length > 220 || /\?/u.test(t)) return;
  const call = CALL.exec(t), is = IS.exec(t), hit = TEACH.map((re) => re.exec(t)).find(Boolean) ?? (is && MADE_OF.test(is[2]) && !TODAY.test(is[2]) ? is : undefined), say = bare(call ? call[2] : hit?.[1] ?? ''), means = bare(call ? call[1] : hit?.[2] ?? '');
  if (!say || means.length < 2 || say.split(' ').length > 5 || means.length > 140) return;
  // "by the way I mean...", "by that I mean" point at what was just said
  if (/^(?:that|this|it|the way|det|den|dette|yes|no|ja|nej)$/iu.test(say) || key(say) === key(means)) return;
  if (/(?:[.!;]\s+\S|\b(?:and|og|then|så) (?:please |lige )?(?:log|add|put|move|start|delete|undo|logger?|tilføj|flyt|slet|start)\b|\b(?:haha|lol|just kidding|for sjov|not |ikke )\b)/iu.test(means)) return;
  return { say, means };
}

// ── used ──
/** "push" the workout is not in "push ups" or "push press" */
const NOT_LIFT = `(?![- ]?(?:ups?|downs?|press\\p{L}*)${W1})`;
/** The message with his words written out, when it holds any and says them plainly. "Two of my shakes" and "half my shake" are the AI's to work out. */
export function writtenOut(text: string, words: OwnWord[]): string | undefined {
  let out = text;
  for (const w of [...words].sort((a, b) => b.say.length - a.say.length)) {
    const said = w.say.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&').replace(/\s+/gu, '\\s+');
    out = out.replace(new RegExp(`${W0}${said}(?:'s)?${W1}${NOT_LIFT}`, 'giu'), () => w.means);
  }
  return out === text ? undefined : out;
}
/** One of his words in another shape ("two of my shakes", "that bar, the usual one"): only the AI, which has the note, can read it. */
export const touches = (text: string, words: OwnWord[]): boolean => words.some((w) => { const core = w.say.split(' ').at(-1)!.replace(/[^\p{L}]/gu, ''); return core.length > 2 && new RegExp(`${W0}${core}(?:'?s|e?n|e?t|er|ene?|erne)?${W1}${NOT_LIFT}`, 'iu').test(text); });
/** beside his word something changes how much, or what is said about it */
export const bends = (text: string): boolean => new RegExp(`${W0}(?:half|halv\\p{L}*|double|dobbelt\\p{L}*|twice|two|three|to|tre|\\d+ ?x|of|af|most|some|rest\\p{L}*|without|uden|but|men|not|no|don'?t|ikke|nej|instead|i stedet|except|undtagen|minus|plus|extra|ekstra|more|mere|less|mindre|bigger|smaller|større|mindre)${W1}`, 'iu').test(text);

// ── learned from a correction ──
const ONCE = new RegExp(`${W0}(?:today|this time|just now|this once|for once|instead|changed my mind|i dag|denne gang|den her gang|i stedet|for en gangs skyld|ombestemte)${W1}`, 'iu');
const USUAL = '(?:usual|normal|regular|standard|go-to|favou?rite|sædvanlige|vanlige|normale|faste|yndlings)';
const HIS = new RegExp(`${W0}((?:the|my|den|det|min|mit|mine) ${USUAL} \\p{L}+|(?:my|min|mit|mine) (?:\\p{L}+ )?(?:shake|bar|drink|smoothie|bowl|mix|snack|bolle|drik|skål|mellemmåltid))${W1}`, 'iu');
/**
 * "min faste fra Espresso House, a medium iced americano with oat milk": he says what a word of his stands for while he logs it. "Jonas's
 * omelette": whose it is, he told the Coach before. A helper that only knows foods would lose that, so the Coach gets the line.
 */
export function saysWhose(text: string, talked: string): boolean {
  if (text.trim().split(/\s+/u).length >= 9 && new RegExp(`${W0}(?:the|my|min|mit|mine) ${USUAL}${W1}`, 'iu').test(text)) return true;
  const names = [...text.matchAll(/(?<!\p{L})(\p{L}{3,})['’]s(?= \p{L})/giu)].map((m) => m[1].toLowerCase()), before = talked.toLowerCase();
  return names.some((x) => !/^(?:mom|dad|mum|that|what|let|here|there|today|yesterday)$/u.test(x) && new RegExp(`${W0}${x}${W1}`, 'u').test(before));
}
const DAYS = 90 * 86_400_000;
type Swap = { id: string; from: string; /** every name of it */ words: string; to: string; show: string; amount: string };
/** the food an answer puts in the place of another */
function swapIn(e: Engine, reply: ModelReply, now: number, lang: 'en' | 'da'): Swap | undefined {
  const acts = reply.actions.filter((a) => a.how === 'do'), gone = new Set(acts.flatMap((a) => (a.name === 'delete_entry' ? [a.entryId] : a.name === 'log_food' && a.replaces ? [a.replaces]
    : a.name === 'undo_last' && a.actionId ? (e.actions().find((x) => x.id === a.actionId)?.changes ?? []).map((x) => x.id) : [])));
  const came = acts.flatMap((a) => (a.name === 'log_food' ? [{ name: a.food, show: a.food, amount: a.amount, unit: a.unit as string }]
    : a.name === 'log_foods' ? a.items.map((i) => { const f = foodAnywhere(i.foodId, e.allRecords(), now); return { name: f?.name ?? '', show: f ? foodName(f, lang) : '', amount: i.qty.amount, unit: i.qty.unit as string }; }) : []));
  const was = gone.size === 1 ? e.get<'food'>([...gone][0]) : undefined;
  if (!was || was.kind !== 'food' || came.length !== 1 || !came[0].name || key(was.name) === key(came[0].name)) return;
  const food = was.foodRef ? foodAnywhere(was.foodRef, e.allRecords(), now) : undefined;
  return { id: was.id, from: was.name, words: `${was.name} ${food?.name ?? ''} ${food?.nameEn ?? ''}`, to: came[0].name, show: came[0].show, amount: `${came[0].amount} ${came[0].unit === 'g' || came[0].unit === 'ml' ? `${came[0].unit} ` : ''}` };
}
/** how often the same food was put in the place of the same other one before, where that still stands */
function swappedBefore(e: Engine, s: Swap, now: number): number {
  const named = (x: unknown, name: string) => key(String((x as Partial<FoodLog> | undefined)?.name ?? '')) === key(name), foods = e.allRecords().filter((r): r is FoodLog => r.kind === 'food' && r.id !== s.id);
  return e.actions().filter((a) => !a.undoneBy && now - a.at < DAYS && a.changes.some((x) => x.kind === 'food' && named(x.before, s.from) && named(x.after, s.to))).length
    + foods.filter((f) => f.deleted && named(f, s.from) && now - f.updatedAt < DAYS && foods.some((g) => !g.deleted && named(g, s.to) && Math.abs(g.createdAt - f.updatedAt) < 60_000)).length;
}

/**
 * He corrects what a word meant ("the usual bar", then "no, the Barebells"). His own word for something is learned at once, with the
 * correction's Undo. With an everyday word ("a bar") it can have been a one-off: the second time it is asked, once.
 */
export function learnedFrom(e: Engine, talk: Pick<Talk, 'convo'>, text: string, reply: ModelReply, now: number, today: string, lang: 'en' | 'da'): { how: 'do' | 'offer'; say: string; means: string; ask?: string } | undefined {
  if (reply.actions.some((a) => a.name === 'remember') || ONCE.test(text)) return;
  const s = swapIn(e, reply, now, lang);
  if (!s) return;
  const told = talk.convo.filter((t) => t.role === 'person').slice(-3).reverse().map((t) => t.text), his = told.map((t) => HIS.exec(t)?.[1]).find(Boolean);
  const means = (t: string | undefined) => `${t && /\d/u.test(t) ? '' : s.amount}${s.show}`;
  // asked the second time only: after a no it isn't asked again
  const again = swappedBefore(e, s, now) === 1, offer = (say: string, line: string | undefined) => (!again || reply.say.includes('?') || reply.actions.some((a) => a.how === 'offer') ? undefined
    : { how: 'offer' as const, say, means: means(line), ask: lang === 'da' ? `Skal jeg huske, at "${say}" er ${s.show}, når du siger det?` : `Shall I remember that "${say}" is ${s.show} when you say it?` });
  if (his) {
    const say = his.toLowerCase(), line = told.find((t) => t.toLowerCase().includes(say));
    // a meaning he gave himself isn't thrown out by one swap
    return wordFor(say, e.allRecords(), today) ? offer(say, line) : { how: 'do', say, means: means(line) };
  }
  const words = key(s.words).split(/[^\p{L}]+/u).filter((w) => w.length > 2 && !key(`${s.to} ${s.show}`).split(/[^\p{L}]+/u).includes(w)), line = told.find((t) => words.some((w) => new RegExp(`${W0}${w}${W1}`, 'iu').test(t)));
  const word = line && words.find((w) => new RegExp(`${W0}${w}${W1}`, 'iu').test(line));
  return word ? offer(word, line) : undefined;
}
