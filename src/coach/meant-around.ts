/**
 * A clear request with a reason or a story around it: "get rid of the coffee, I ended up pouring it out", "the bar was loaded
 * wrong so scrap that set". The request is done when it is understood by itself and what is left over asks for nothing: no
 * number, no "not", no food, no lift and no order of its own. Anything else is the Coach's to read (only used without a key).
 */
import type { ModelReply } from './coach';
import type { LocalContext } from './local-log';
import { liftsHere } from './meant-sets';
import { hadLately, readFoods } from './meant-food';
import { mergeDecimals, mergeNumberWords, NUMBER_WORDS } from '../engine/parse/words';

const L = '(?<![\\p{L}\\p{N}])', R = '(?![\\p{L}\\p{N}])', re = (body: string, flags = 'iu') => new RegExp(`${L}(?:${body})${R}`, flags);
/** A thought of its own, told and not asked for: who or what it is about, or why and when. "the bar was …" names the bar. */
const TOLD = /^(?:(?:and|but|so|then|og|men|så) )?(?:(?:i|im|ive|it|its|that|thats|hes?|shes?|theyre|they|we|were|jeg|den|det|han|hun|de|vi)(?!\p{L})|(?:the|my|min|mit) (\p{L}+)(?: (?!it|i|that|they|he|she|den|det|jeg)\p{L}+)? (?:was|were|is|are|felt|feels|hurts|broke|var|er|føles|gør)(?!\p{L})|(?:stangen|vægten|maskinen|skulderen|ryggen|knæet) (?:var|er|gør)(?!\p{L})|(?:because|cause|cos|since|before|after|while|when|fordi|inden|før|efter|mens|woke up|vågnede)(?!\p{L}))/u;
/** a word that is waiting for what follows it: the line can't be cut there */
const OPEN_END = re('(?:of|for|the|a|an|to|with|my|from|on|in|at|and|or|but|so|then|af|til|med|på|fra|den|det|en|et|min|mit|og|men|så|delete|remove|undo|scrap|scratch|cancel|log|add|slet|fjern|fortryd|skriv|tilføj)$');
/** left over, it would still ask for something, or take the request back */
const ASKS = re('not|dont|didnt|doesnt|wasnt|isnt|never|no|had|have|ate|eat|drank|drink|got|took|ran|walked|slept|did|do|weigh|cancel|undo|delete|remove|scrap|log|add|put|make|change|swap|move|skip|remind|set|tell|show|start|stop|instead|actually|wait|unless|if|or|another|more|less|half|double|twice|also|too|plus|same|yesterday|tomorrow|later|tonight|ikke|aldrig|har|havde|spiste|drak|fik|tog|løb|gik|sov|lavede|nej|slet|fjern|fortryd|skriv|tilføj|ret|flyt|byt|spring|vis|vent|hvis|eller|mere|mindre|halv|dobbelt|også|samme|i går|i morgen|senere|i stedet');
const bare = (s: string) => s.toLowerCase().replace(/['’]/gu, '');

export function aroundIt(c: LocalContext, text: string, whole: (words: string) => ModelReply | undefined): ModelReply | undefined {
  const words = text.trim().split(/\s+/u);
  // "the rice from yesterday, take that out": what it is about comes first
  const first = /^((?:the|my|that|den|det|de) .+?),? (delete|remove|undo|scrap|scratch|take|get rid of|lose|slet|fjern|fortryd|tag) (?:that|it|them|den|det|dem)(?: (?:out|off|away|væk|ud|igen))?(?=$|[,. ])(.*)$/iu.exec(text.trim().replace(/[.!]+$/u, ''));
  const said = first && `${/take|tag/iu.test(first[2]) ? 'delete' : first[2]} ${first[1]}${first[3]}`, turned = said ? whole(said) ?? aroundIt(c, said, whole) : undefined;
  if (turned?.actions.length) return turned;
  // "ran five k in twenty seven minutes": the numbers as figures
  const figures = mergeDecimals(mergeNumberWords(words).join(' ')).split(' ').map((w) => ((NUMBER_WORDS[w] ?? 0) > 2 ? String(NUMBER_WORDS[w]) : w)).join(' '), read = figures !== words.join(' ') ? whole(figures) : undefined;
  if (read?.actions.length) return read;
  if (words.length < 3 || words.length > 40) return;
  const lift = liftsHere(c);
  /** it says nothing that has to be done */
  const idle = (said: string) => {
    const t = bare(said).replace(/[.,!;:]/gu, ' ').replace(/\s+/gu, ' ').trim(), told = TOLD.exec(t), when = /^(?:before|after|inden|efter|før)/u.test(t);
    if (!told || /[\d?]/u.test(t) || ASKS.test(t.replace(/(?<!\p{L})(?:i|we) (?:have|had|got|need|needed) to \p{L}+/gu, '').replace(/^(?:woke up|vågnede) (?:twice|to gange|a lot|early)$/u, '').replace(/^(?:before|after|when|while|inden|før|efter|da) i got to(?!\p{L})/u, ''))) return false;
    if (t.split(' ').some((w) => (NUMBER_WORDS[w] !== undefined && !/^(?:one|a|en|et|to)$/u.test(w)) || (!when && w.length > 3 && lift?.(w)))) return false;
    return !(told[1] && hadLately(c, told[1])) && (when || !readFoods(c, t, {}));
  };
  const sure = (s: string) => { const r = whole(s); return r?.actions.length ? r : undefined; };
  let tries = 0;
  // the request first, with as much of the line as is understood
  for (let i = words.length - 2; i >= 2 && tries < 5; i--) {
    if (OPEN_END.test(bare(words[i - 1])) || !idle(words.slice(i).join(' '))) continue;
    tries++;
    const r = sure(words.slice(0, i).join(' ').replace(/[,.;!]+$/u, ''));
    if (r) return r;
  }
  // the story first: the request is what comes after "so", "and" or a comma
  tries = 0;
  for (let i = 3; i <= words.length - 2 && tries < 4; i++) {
    const turn = /^(?:so|and|then|så|og)$/u.test(bare(words[i]));
    if ((!turn && !/[,.;!]$/u.test(words[i - 1])) || !idle(words.slice(0, i).join(' '))) continue;
    tries++;
    const r = sure(words.slice(turn ? i + 1 : i).join(' '));
    if (r) return r;
  }
}
