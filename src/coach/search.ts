/**
 * Web search for the Coach (docs/coach/MODELS-AND-SEARCH.md §4 and §7, route B, built 13 Dec 2026). The app asks Brave's
 * LLM Context search itself and hands the passages to the Coach's one streamed call; the Coach may search once more.
 * - When: his own words ask ("look up", "søg", "slå op", "latest research"), or the Coach judges that the question is
 *   plainly outside what it knows (it has the `search` tool on every message; arm 1 measured that it judges this right,
 *   15 of 15). Normal questions never search. Searches the Coach starts itself are capped per day by the page.
 * - Limits code keeps, whatever the model asks: two searches a turn, a repeated or too-short query is refused without
 *   counting, a query that holds the person's name or their own numbers is refused, 15 s and $0.06 a turn.
 * - What goes out: the query, Denmark as the country and the language. Never the fact sheet.
 * - The passages stay in the app as plain text, so every web figure in the answer can be checked against them
 *   (`unsupportedNumbers`), which Claude's own search can't do (its results come back encrypted).
 * The web Coach page reaches Brave through a small relay, because Brave's API sends no CORS headers
 * (tools/search-relay/README.md); the phone app can call Brave directly. Both use `braveSearch` with a different base.
 */
import { numbersIn } from './untrusted';
import { tokens } from '../engine/parse/words';

/** one passage from a search, numbered across the whole turn: [1], [2]… */
export interface Passage { n: number; url: string; title: string; text: string; age?: string }
export interface Found { passages: Passage[]; ms: number; error?: string }
/** one Brave pass; the language picks the search language, the country is always Denmark */
/** `deep` asks Brave for more of each page (its own "complex research" budget) for a question that needs it; `fresh` asks
 * only for pages from the last year (Brave's `freshness=py`), for something that changes (a record, a list, an event) */
export type Searcher = (query: string, lang: 'en' | 'da', deep?: boolean, fresh?: boolean) => Promise<Found>;

/** $ per search (Brave Search API, $5 per 1,000 requests, checked 9 Dec 2026), for the spend meter */
export const SEARCH_USD = 0.005;
/** code's limits for one turn (run 2 of the Brave test, 13 Dec: two searches, 5 pages and about 4,000 tokens a pass) */
export const SEARCH_LIMITS = { searches: 2, ms: 15_000, usd: 0.06, tokens: 4096, urls: 5, deepTokens: 12288 } as const;

const W0 = '(?<![\\p{L}\\p{N}_])', W1 = '(?![\\p{L}\\p{N}_])';
/** the words that ask for a search, English and Danish (plan §4 "When it fires", case 1) */
const ASK = new RegExp(`${W0}(?:search(?: for| up| online| the web)?|look (?:it |that |this )?up|look up|google(?: it)?|find out online|check online|what(?:'s| is| does) the (?:latest|newest|new) (?:research|studies|science)|what does (?:the )?research say|latest research|newest research|søg(?: efter| på nettet)?|slå (?:det |op |efter )?op|slå op|google det|nyeste forskning|ny forskning|hvad siger forskningen|tjek på nettet|find ud af)${W1}`, 'iu');
/** "it", "their", "det": a sentence that points back at something else can't be sent on its own */
const POINTS_BACK = new RegExp(`${W0}(?:it|its|it's|their|them|they|that|those|these|this one|det|den|dem|deres|dens|dets|disse|dét)${W1}`, 'iu');

/** "don't search", "no need to look it up", "søg ikke", "uden at søge": the person says no web this time (Codex, PR #176) */
const NO_SEARCH = new RegExp(`${W0}(?:(?:do not|don'?t|dont|no need to|without|never|not)\\s+(?:\\w+\\s+)?(?:search\\w*|look(?:ing)? (?:it |that |this )?up|googl\\w*|check(?:ing)? online)|no (?:web )?search(?:es|ing)?|(?:søg|slå \\S+ op|google)\\s+(?:\\S+\\s+)?ikke|ikke\\s+(?:\\S+\\s+)?(?:søg\\w*|slå\\w* op|googl\\w*)|ikke\\s+(?:\\S+\\s+)?slå\\s+(?:\\S+\\s+)?op|slå\\s+(?:\\S+\\s+)?ikke\\s+(?:\\S+\\s+)?op|uden at (?:søge|slå|google)|ingen søgning)${W1}`, 'iu');
/** The person says not to search: no first pass and no search tool on this turn. */
export const refusesSearch = (text: string): boolean => NO_SEARCH.test(plainQuotes(text));
/** Does the person's own message ask for a search? */
// his own records stay out only for the sentence that asks for them: "Look up the latest creatine research. Then check
// my training log" still searches (Codex round 83)
export const asksToSearch = (text: string): boolean => !refusesSearch(text) && clauses(plainQuotes(text)).some((s) => ASK.test(s) && !OWN.test(s));
const clauses = (t: string) => t.split(/(?<=[.!?])\s+|\n+/u);
/** a phone keyboard's ’ and ‘ read as ' ("Don’t search" is a refusal; Codex, PR #176) */
function plainQuotes(t: string): string { return t.replace(/[\u2018\u2019\u02BC\u00B4`]/g, "'"); }
/** "search my food log", "slå min vægt op", "find in my notes": his own records, which the app already holds, never the web (Codex, PR #176) */
const OWN = new RegExp(`${W0}(?:search|look up|find|check|søg|slå|find|tjek)\\s+(?:(?:in|through|for|i|efter|på|op)\\s+)?(?:my|mine|min|mit|mine)${W1}`, 'iu');

/**
 * The query code sends on the first pass: the sentence that asks, minus the asking words. Undefined when that sentence
 * can't stand alone ("look up their protein"): then the Coach writes the query with the tool, since it knows what "their"
 * means. His own sentence goes out as he wrote it; he typed it as a search request (plan §4).
 */
export function queryFrom(said: string): string | undefined {
  const text = plainQuotes(said);
  const sentence = text.split(/(?<=[.!?])\s+(?=\p{Lu})|\n+/u).find((s) => ASK.test(s) && !OWN.test(s));
  if (!sentence) return undefined;
  const q = sentence
    .replace(new RegExp(`^(?:\\s*(?:please|can you|could you|kan du|vil du|gider du)[\\s,]*)*`, 'iu'), '')
    .replace(ASK, ' ')
    .replace(/^[\s,:;.!?-]+|[\s,:;.!?]+$/gu, '')
    .replace(/^(?:me|for me|mig|for mig|og|and|on|om|på)\s+/iu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (q.split(' ').filter((w) => /\p{L}{2}/u.test(w)).length < 3 || POINTS_BACK.test(q)) return undefined;
  return q;
}

/**
 * Why a query may not go out, or undefined when it may: shorter than 3 letters, the same as one this turn already ran,
 * or holding the person's name or one of their own numbers that they didn't write themselves (plan §4 "What goes out").
 */
export function refuseQuery(query: string, o: { done: string[]; name?: string; sheet: number[]; said: string }): string | undefined {
  const q = query.trim();
  if ((q.match(/\p{L}/gu) ?? []).length < 3) return 'too short';
  // a stand-in the model sends when it means not to search ("dummy" in the 13 Dec live check): no Brave call, no cost
  if (PLACEHOLDER.test(q)) return 'not a real query';
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
  if (o.done.some((d) => norm(d) === norm(q))) return 'already searched';
  const first = o.name?.split(' ')[0];
  if (first && first.length > 1 && new RegExp(`${W0}${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${W1}`, 'iu').test(q)) return 'holds the person\'s name';
  const said = new Set(numbersIn(o.said));
  const sheet = new Set(o.sheet);
  // a year passes ("protein research 2026"); a figure with a unit after it doesn't, though it looks like one ("2000 kcal") (Codex, PR #176)
  const own = measured(q).filter((x) => sheet.has(x.n) && !said.has(x.n) && !x.year && x.n >= 10).map((x) => x.n);
  if (own.length) return 'holds the person\'s own numbers';
  return undefined;
}

/** The passages as the Coach reads them: numbered, with their address, title and age. */
export const renderPassages = (ps: Passage[]): string =>
  ps.map((p) => `[${p.n}] ${p.url}${p.title ? ` (${p.title})` : ''}${p.age ? ` · ${p.age}` : ''}: ${p.text}`).join('\n');

/** A Brave LLM Context pass. `base` is Brave itself (the phone app, tests) or the page's relay (the web page). */
export function braveSearch(o: { base: string; key: () => string; fetchFn?: typeof fetch; timeoutMs?: number }): Searcher {
  const pass = async (query: string, lang: 'en' | 'da', deep: boolean, fresh: boolean): Promise<Found> => {
    const t0 = Date.now();
    // plain strings and a plain timer: React Native has no AbortSignal.timeout, and its URL can't be written to
    const params = Object.entries({ q: query, country: 'DK', search_lang: lang, maximum_number_of_tokens: String(deep ? SEARCH_LIMITS.deepTokens : SEARCH_LIMITS.tokens), maximum_number_of_urls: String(SEARCH_LIMITS.urls), ...(fresh ? { freshness: 'py' } : {}) }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), o.timeoutMs ?? 6000);
    try {
      const res = await (o.fetchFn ?? fetch)(`${o.base.replace(/\/$/, '')}/res/v1/llm/context?${params}`, { headers: { accept: 'application/json', 'x-subscription-token': o.key() }, signal: stop.signal });
      if (!res.ok) return { passages: [], ms: Date.now() - t0, error: `search ${res.status}` };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const j: any = await res.json();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const passages = (j?.grounding?.generic ?? []).map((g: any): Passage => {
        // a page's date sits in `sources[url].age` (full date, YYYY-MM-DD, relative, ISO); the YYYY-MM-DD one is kept
        // (Brave's docs, checked 14 Dec 2026: until then no date ever reached the Coach)
        const age = pageDate(j?.sources?.[g.url]?.age) ?? pageDate(g.age);
        return {
          n: 0, url: String(g.url ?? ''), title: String(g.title ?? ''),
          text: (Array.isArray(g.snippets) ? g.snippets : [g.snippets]).filter((s: unknown) => typeof s === 'string' && s).join(' … '),
          ...(age ? { age } : {}),
        };
      }).filter((p: Passage) => /^https?:\/\//.test(p.url) && p.text);
      return { passages, ms: Date.now() - t0 };
    } catch {
      return { passages: [], ms: Date.now() - t0, error: stop.signal.aborted ? 'search timed out' : 'search failed' };
    } finally { clearTimeout(timer); }
  };
  // one call is one Brave request: a fallback or a second pass is the caller's, so each is counted and capped (Codex, PR #176)
  return (query, lang, deep = false, fresh = false) => pass(query, lang, deep, fresh);
}

/** a page date as YYYY-MM-DD from Brave's `age` (an array in four forms, or a string) */
function pageDate(age: unknown): string | undefined {
  const xs = (Array.isArray(age) ? age : [age]).filter((x): x is string => typeof x === 'string');
  const iso = xs.map((x) => /\b(\d{4}-\d{2}-\d{2})/.exec(x)?.[1]).find(Boolean);
  return iso ?? xs.find(Boolean);
}

/** words that mean the answer can have changed: the newest, a record, a rule or list, the next event, a price (Danish too) */
export const CURRENT = /(?<![\p{L}])(?:latest|newest|current(?:ly)?|right now|nowadays|this (?:year|season|month)|up to date|records?|world records?|next|upcoming|rules?|list|banned|prohibited|prices?|costs?|20[2-3]\d|nyeste|seneste|aktuel\w*|nuværende|lige nu|i år|rekord\w*|næste|kommende|regl\w*|liste\w*|forbud\w*|forbudt|pris\w*|koster)(?![\p{L}])/iu;

/**
 * The best source is old: the newest dated passage is more than a year before today (YYYY-MM-DD). Undated passages don't
 * count either way. For something that changes, the code then asks Brave again for the last year only.
 */
export function staleSources(ps: Passage[], today: string): boolean {
  const days = ps.map((p) => (p.age && /^\d{4}-\d{2}-\d{2}$/.test(p.age) ? Date.parse(p.age) : NaN)).filter((t) => !Number.isNaN(t));
  return days.length > 0 && Date.parse(today) - Math.max(...days) > 365 * 86_400_000;
}

/** a source's address the screen may open: a plain https page, nothing else */
export function publicLink(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return;
  try {
    const url = new URL(raw);
    if (url.protocol === 'https:' && url.hostname.includes('.') && !url.username && !url.password) return url.href;
  } catch { /* malformed or relative link */ }
}

/** What a pasted Brave Search key looks like (never a Claude or OpenAI one), checked before it is saved. */
export const looksLikeBraveKey = (k: string) => /^[\w-]{20,}$/.test(k) && !k.startsWith('sk-');

/** what the person sees for a source: the site's name without "www." */
export const siteOf = (url: string): string => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };

const PLACEHOLDER = /^["'`]?(?:dummy|test(?:ing)?|placeholder|query|search|none|null|undefined|n\/?a|foo|bar|baz|example|xxx+|abc|lorem ipsum|\.{3}|…)["'`]?\.?$/iu;

/**
 * The answer's source marks renumbered 1, 2, 3… in the order the answer first names them, so the person sees [1] [2]
 * under an answer and never a lone [9]. A mark with no passage behind it is dropped. `order` holds the old numbers, in
 * their new order.
 */
export function renumberCites(text: string, has: (n: number) => boolean, keep = false): { text: string; order: number[] } {
  const order: number[] = [];
  const out = text.replace(/\s?\[(\d{1,3})\]/g, (m, d: string) => {
    const n = Number(d);
    if (!has(n)) return '';
    if (!order.includes(n)) order.push(n);
    return keep ? m : m.replace(d, String(order.indexOf(n) + 1));
  });
  return { text: out, order };
}

/** "[3]" and "[1][2]" in an answer: which passages it named */
export const citedIn = (text: string): number[] => [...new Set([...text.matchAll(/\[(\d{1,3})\]/g)].map((m) => Number(m[1])))];

const DANISH_WORDS = /(?<!\p{L})(?:og|er|det|du|har|ikke|på|af|med|jeg|dig|din|dit|til|kan|skal|om)(?!\p{L})/gu;
/** what a number word counts: servings, containers, pieces and times, in English and Danish */
const COUNTED = /^(?:portions?|servings?|cups?|pots?|pieces?|eggs?|slices?|scoops?|bars?|glass(?:es)?|bottles?|cans?|tablespoons?|teaspoons?|tbsp|tsp|bowls?|handfuls?|tablets?|capsules?|pills?|meals?|times|days?|weeks?|packs?|packets?|containers?|cartons?|boxes|box|bags?|units?|shakes?|fillets?|breasts?|portion(?:er)?|skål(?:e)?|kop(?:per)?|æg|stk|styk(?:ker)?|skiver?|glas|dåser?|bægre|bæger|gange|dage|dag|uger?|tabletter|tablet|kapsler?|måltider|måltid|poser?|pakker?|bøtter?|stykker)$/u;
/** "double the dose", "half a pot", "both of them": a number word before an article counts what follows it */
/** counted things that are a food or a pill of their own, not a serving of the food the figure is about */
const OWN_THING = /^(?:eggs?|æg|bars?|shakes?|fillets?|breasts?|tablets?|tabletter|capsules?|kapsler?|kapsel|pills?|scoops?|meals?|måltider|måltid)$/u;
const PILLS = /^(?:tablets?|tabletter|capsules?|kapsler?|kapsel|pills?|scoops?)$/u;
/** containers: a count of them counts what they hold when the answer names it ("two cups of tea") */
const CONTAINER = /^(?:cups?|glass(?:es)?|bottles?|cans?|bowls?|pots?|packs?|packets?|containers?|cartons?|boxes|box|bags?|handfuls?|tablespoons?|teaspoons?|tbsp|tsp|slices?|skål(?:e)?|kop(?:per)?|glas|dåser?|bægre|bæger|poser?|pakker?|bøtter?|skiver?)$/u;
const DANISH_CONTAINER = /^(?:skål(?:e)?|kop(?:per)?|glas|dåser?|bægre|bæger|poser?|pakker?|bøtter?|skiver?)$/u;
const DANISH_VERB = /^(?:giver|gi|er|var|har|indeholder|svarer|bliver|om|hver|dagligt|daglig|kan|skal)$/u;
/** a dose per kg body weight ("1.6 g per kg", "3 mg/kg", "5 mg pr. kg"): the figure at `at` keeps its denominator */
const perKgAt = (s: string, at: number): boolean => /^[\d.,]+\s*\p{L}*\.?(?:\s+\p{L}+){0,3}?\s*(?:\/|per|pr\.)\s*(?:kg|kilo(?:gram)?s?)(?!\p{L})/iu.test(s.slice(at));
/** what a count binds to, from the words after it: a food or pill of its own ("two eggs"), or a container's contents
 * ("two cups of tea"); a serving, a day or an unnamed container counts for any figure */
const boundTo = (words: string[]): string[] | undefined => {
  const ws = words.slice(0, 4).filter((w) => !FILLER.test(w));
  const own = ws.slice(0, 2).find((w) => OWN_THING.test(w));
  if (own) return [stem(own)];
  const c = ws.slice(0, 2).find((w) => CONTAINER.test(w));
  if (!c) return undefined;
  // what it holds follows "of"/"af" ("two cups of tea"), or comes right after a Danish container ("to kopper te");
  // "two cups give 190 mg" names no contents
  const rest = words.slice(words.indexOf(c) + 1);
  const held = /^(?:of|af)$/u.test(rest[0] ?? '') ? rest.slice(1).filter((w) => !FILLER.test(w))[0]
    : DANISH_CONTAINER.test(c) && rest[0] && !FILLER.test(rest[0]) && !DANISH_VERB.test(rest[0]) ? rest[0] : undefined;
  return held && !COUNTED.test(held) ? [stem(held)] : undefined;
};
const QUANTITY_LEAD = /^(?:the|a|an|en|et|den|det)$/u;
const MULTIPLIER = /^(?:half|halv|double|dobbelt|both|begge)$/u;
/** words that say nothing about what a count counts */
const FILLER = /^(?:of|af|the|a|an|en|et|den|det|de|for|til|med|with|and|og|in|i|at|på|per|my|min|mine|mit|from|fra|is|are|er|var|was|be|that|som|g|kg|mg|µg|ml|dl|cl|l|each|every|hver|about|around|roughly|cirka|ca|omkring|have|has|had|take|eat|ate|drink|you|your|du|din|dit|spis|tag|drik|have|har|it|its|this|these|those|they|them)$/u;
const stem = (w: string) => (w.length > 3 ? w.replace(/(?:es|er|s|e)$/u, '') : w);
/** the words a count in his message counts: "two eggs for breakfast" counts eggs and breakfast, never caffeine */
const countedAfter = (s: string, end: number): string[] => (s.slice(end).toLowerCase().match(/\p{L}+/gu) ?? []).slice(0, 4).filter((w) => !FILLER.test(w)).slice(0, 3).map(stem);
/** the words a size in an answer sizes, on both sides in its own sentence: "Each pot is 200 g", "200 g of skyr" */
const sizedAround = (s: string, at: number, end: number): string[] => {
  const start = Math.max(-1, ...[...s.slice(0, at).matchAll(/[!?\n]|\.(?!\d)/g)].map((m) => m.index!));
  const stop = s.slice(end).search(/[!?\n]|\.(?!\d)/);
  const before = (s.slice(start + 1, at).toLowerCase().match(/\p{L}+/gu) ?? []).filter((w) => !FILLER.test(w)).slice(-2);
  const after = (s.slice(end, stop < 0 ? s.length : end + stop).toLowerCase().match(/\p{L}+/gu) ?? []).slice(0, 4).filter((w) => !FILLER.test(w)).slice(0, 2);
  return [...before, ...after].map(stem);
};
const mentions = (text: string, words: string[]) => {
  const has = new Set((text.toLowerCase().match(/\p{L}+/gu) ?? []).map(stem));
  return words.some((w) => has.has(w));
};
const NUMBER_WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, to: 2, tre: 3, fire: 4, fem: 5, seks: 6, half: 0.5, halv: 0.5, both: 2, begge: 2, double: 2, dobbelt: 2 };
/** a nutrient right after a "g": "20 g protein" is a figure to check, "300 g skyr" is an amount the Coach suggests */
// a food named after a nutrient ("30 g protein bar", "proteinbar", "proteinpulver") is the food, not grams of protein (Codex, PR #176)
const NUTRIENT_AFTER = /^[ \t]*(?:of[ \t]+)?(?:protein|fat|fedt|carbs?|kulhydrat\w*|sugar|sukker|fibers?|fibre|kostfibre|salt|mættet|saturat\w*)(?![ \t-]?(?:bars?|barer?|shakes?|powder|pulver|puddings?|budding|drinks?|drik|yog(?:h)?urts?|cookies?|chips|crisps|brød|bread|balls?|kugler?|snacks?|cereals?|müsli|muesli|pancakes?|pandekager?|wafers?|ice[ \t]?cream)(?![\p{L}]))/iu;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'ma[jy]', 'jun', 'jul', 'aug', 'sep', 'o[ck]t', 'nov', 'dec'];
const MONTH = '(january|februar[y]?|march|marts|april|maj|may|june?|juni|july|juli|august|september|o[ck]tober|november|december|jan|feb|mar|apr|aug|sept?|o[ck]t|nov|dec)\\.?';
const DATE = new RegExp(`(?<![\\p{L}\\d])(?:${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?|(\\d{1,2})(?:st|nd|rd|th|\\.)?\\s+(?:of\\s+)?${MONTH}(?:,?\\s+(\\d{4}))?|(\\d{4})-(\\d{2})-(\\d{2}))(?![\\p{L}\\d])`, 'giu');
/** calendar dates in a text: "November 18, 2026", "18. november 2026", "2026-11-18", with where each sits */
function datesIn(text: string): { at: number; len: number; m: number; d: number; y?: number }[] {
  const month = (w: string) => MONTHS.findIndex((m) => new RegExp(`^${m}`, 'i').test(w)) + 1;
  return [...text.matchAll(DATE)].map((x) => {
    const [m, d, y] = x[1] ? [month(x[1]), x[2], x[3]] : x[5] ? [month(x[5]), x[4], x[6]] : [Number(x[8]), x[9], x[7]];
    return { at: x.index!, len: x[0].length, m, d: Number(d), ...(y ? { y: Number(y) } : {}) };
  }).filter((x) => x.m >= 1 && x.m <= 12 && x.d >= 1 && x.d <= 31);
}

/**
 * Numbers in an answer that neither the passages, the person's own words nor their fact sheet back up (plan §4 step 3):
 * what is left is a figure the Coach made up. Its own arithmetic passes, kept narrow so a made-up figure can't hide in it:
 * a known figure times a count or amount from his words or the answer ("two" puddings, "a 250 g pot", two 200 g pots), a
 * figure per 100 g or per the weight a passage names scaled to such an amount, and a sum or difference of two figures the
 * answer itself shows (215 g target − 40 g = 175 g). Calories and grams of a nutrient are backed only by figures that measure the same thing, never a weight. A
 * round amount the Coach suggests ("300 g skyr") is not a web figure. Times, years, [n] marks and 0 or 1 are left out.
 * Checked on the 19 answers of the Brave test (no false alarm) and on made-up figures (tests/coach/search.test.ts).
 */
export function unsupportedNumbers(answer: string, o: { passages: Passage[]; said: string; sheet: number[] }): number[] {
  const r = (n: number) => Math.round(n * 100) / 100;
  // no binding of a figure to its [n] mark: real answers mis-mark (Brave run 2, the pudding's 150 kcal came from source 5,
  // marked [1]), so a bound check would hide true figures; a food log, which saves his intake, is held to one source
  // instead (logBacked)
  // a source's date the answer names ("as of November 18, 2026") is no figure when a passage carries that date, in its
  // age or its text (Codex round 51); a date no passage has stays checked
  const known = o.passages.flatMap((p) => datesIn(`${p.age ?? ''} ${p.text}`));
  const undated = datesIn(answer).filter((d) => known.some((k) => k.m === d.m && k.d === d.d && (!k.y || !d.y || k.y === d.y)))
    .reduceRight((t, d) => t.slice(0, d.at) + ' '.repeat(d.len) + t.slice(d.at + d.len), answer);
  // a clock time ("at 7.30") is no figure, but a measurement in any unit, in any case, stays: "50.00 mg" or "50.00 MG" is a dose (Codex rounds 68 and 71)
  const text = undated.replace(/\[\d{1,3}\]/g, ' ').replace(/(?<![\d.,])\d{1,2}[:.]\d{2}(?![\d.,]*\d)(?!\s*(?:mg|µg|μg|mcg|ug|g|grams?|ml|dl|cl|l|kg|kilos?|kcal|kj|kalorie\w*|calories|liters?|litres?|milli\p{L}*|micro\p{L}*|mikro\p{L}*|kilo\p{L}*|deci\p{L}*|centi\p{L}*|iu|ie|%)(?!\p{L}))/giu, ' ');
  const wordNumbers = (s: string) => {
    const hits = [...s.toLowerCase().matchAll(/\p{L}+|\d+/gu)];
    const words = hits.map((m) => m[0]);
    const danish = (s.toLowerCase().match(DANISH_WORDS) ?? []).length >= 2;
    // "to" is the Danish two only in Danish text and before a word ("to kopper"); in English "comes to 122" is no count (Codex, PR #176)
    // and a number word counts only before what it counts ("two pots", "double the dose", "to store kopper"): "double
    // check" or "fire" is no multiplier (Codex round 75)
    // a size and a unit may stand between ("two 200 g pots"), and "half is 100 mg" halves what came before
    const counts = (i: number) => QUANTITY_LEAD.test(words[i + 1] ?? '') || (MULTIPLIER.test(words[i]) && /^(?:is|are|er|of|af|that|det)$/u.test(words[i + 1] ?? ''))
      || ((rest) => COUNTED.test(rest[0] ?? '') || COUNTED.test(rest[1] ?? ''))(words.slice(i + 1).filter((x, j, a) => !(/^\d+$/.test(x) || (/^(?:g|kg|mg|ml|dl|cl|l)$/u.test(x) && /^\d+$/.test(a[j - 1] ?? ''))) || j > 3));
    return words.flatMap((w, i) => (!counts(i) ? [] : w === 'to' ? (danish ? [{ n: 2, at: hits[i].index! }] : []) : NUMBER_WORDS[w] !== undefined ? [{ n: NUMBER_WORDS[w], at: hits[i].index! }] : []));
  };
  // in his own words an English "two" to "six" counts whatever it is before: "two Arla Protein puddings" is two (Codex
  // round 88); the answer's number words still count only before what they count
  const hisWords = (s: string) => [...wordNumbers(s), ...[...s.toLowerCase().matchAll(/(?<!\p{L})(two|three|four|five|six)(?!\p{L})/gu)]
    .filter((m) => !wordNumbers(s).some((w) => w.at === m.index)).map((m) => ({ n: NUMBER_WORDS[m[1]], at: m.index! }))];
  // every figure keeps what it measures, so a serving weight can't back calories or protein ("log 100 g" is no 100 kcal)
  // with each figure the count of pieces or portions its source gives it for ("per 2 pieces"), so "one piece has 62 kcal"
  // from 124 kcal per 2 pieces is sound arithmetic, as logBacked already takes it (Codex round 47)
  // each in its own table column: "per 2 pieces | per 1 piece" never halves the 1-piece column (Codex round 51)
// and a serving with its weight ("One egg (50 g) contains 72 kcal") is a weight basis too: 100 g of egg is 144 kcal, as
  // logBacked already takes it (Codex round 55)
  const pass = o.passages.flatMap((p) => {
    const ws = withBases(p.text);
    return ws.map((x) => {
      const col = columnAt(p.text, ws, x);
      const units = (['piece', 'portion'] as const).map((u) => ({ c: servingsAt(p.text, x.at, u, col), w: servingWeight(p.text, x.at, u, col) }));
      // only for a figure with no per-weight basis of its own: "One portion (200 g): 61 kcal … per 100 g" stays per 100 g
      // (Codex round 56), and is never split by the portion count either: "Two portions (400 g): 61 kcal … per 100 g" is no
      // 30.5 kcal (Codex round 58)
      const weighed = x.perWeight ? [] : units.flatMap(({ c, w }) => (typeof c === 'number' && c > 0 && w ? [{ g: c * w.g, u: (w.unit === 'ml' ? 'ml' : 'g') as Unit }] : []));
      return { ...x, src: `${p.title} ${p.text}`, based: !!x.perWeight || weighed.length > 0, count: units.map(({ c }) => c).find((c): c is number => typeof c === 'number' && c > 0), perKg: perKgAt(p.text, x.at), bases: [...x.bases, ...weighed.map((w) => w.g)], units: [...x.units, ...weighed.map((w) => w.u)], serves: x.ownWeight ? [] : units.map(({ c }) => c).filter((c): c is number => typeof c === 'number' && c > 1) };
    });
  });
  // a bare count of his keeps what it counts: "I eat two eggs" backs 2 only where the answer's sentence names eggs, never
  // "2 g of caffeine" (Codex round 89)
  const saidNums = [...measured(o.said).map((x) => ({ ...x, counted: x.kind === 'bare' ? countedAfter(o.said, x.at + String(x.n).length) : [] })),
    ...wordNumbers(o.said).map(({ n, at }) => ({ n, v: n, kind: 'bare' as Kind, counted: countedAfter(o.said, at + (o.said.slice(at).match(/^\p{L}+/u)?.[0].length ?? 0)) }))];
  const sheet = o.sheet.map((n) => ({ n, v: n, kind: 'bare' as Kind }));
  // each amount keeps its unit, so a figure per 100 ml never scales to 200 g of oil (Codex round 57); a bare count fits any,
  // and only a bare count multiplies or divides a figure directly: a weight scales through the figure's weight basis, so
  // "2 g of skyr" is never twice 61 kcal (Codex round 59)
  const unitIn = (x: { kind: Kind; vol: boolean }): Unit => (x.kind === 'weight' ? unitOf(x) : 'any');
  // a weight of his counts only in grams or ml: "200 mg" is 0.2 g, never 200 g (Codex round 70)
  // a count of his multiplies only figures about what it counts: "I eat two eggs" never doubles a caffeine dose, from the
  // answer's sentence or the figure's own source (Codex round 78)
  // and an amount of his scales only figures about what it measures: "I eat 200 g of skyr" never backs 200 g of caffeine;
  // (Codex round 85)
  const weighs = (x: { at: number; n: number }) => sizedAround(o.said, x.at, x.at + String(x.n).length + 1);
  const said = [...measured(o.said).map((x) => ({ k: x.kind === 'weight' ? x.grams : x.n, u: unitIn(x), about: unitIn(x) === 'any' ? countedAfter(o.said, x.at + String(x.n).length) : weighs(x) })),
    ...hisWords(o.said).map(({ n: k, at }) => ({ k, u: 'any' as Unit, about: countedAfter(o.said, at + (o.said.slice(at).match(/^\p{L}+/u)?.[0].length ?? 0)) }))];
  // a weight's step is its own last written digit: "0.0001 g" is checked to 0.0001 g, never to 0.01 g (Codex round 66)
  const found = measured(text).map((x) => ({ ...x, step: (x.kind === 'weight' && x.places ? 10 ** -x.places : x.n < 1 ? 0.01 : x.decimal ? 0.1 : 1) * (x.n ? x.v / x.n : 1) }))
    // a dose is checked however small: "0.5 g of caffeine" needs its source as much as 200 mg does (Codex round 62)
    .filter((x) => (x.n > 1 || x.kind === 'kcal' || x.kind.startsWith('n:') || x.dose) && !x.year)
    // a small count of things ("2 eggs", "3 servings") is no figure to source, like a suggested amount; a count of pills
    // or scoops is a dose and stays checked (Codex round 87)
    .filter((x) => !(x.kind === 'bare' && Number.isInteger(x.n) && x.n <= 20 && ((w) => COUNTED.test(w) && !PILLS.test(w))((/^\s+(\p{L}+)/u.exec(text.slice(x.at + String(x.n).length))?.[1] ?? '').toLowerCase())));
  // an amount in kg or l counts in grams too ("log 1 kg" is 1,000 g)
  const his: { k: number; u: Unit; about?: string[] }[] = [...said, ...measured(o.said).filter((x) => x.kind !== 'weight' && x.grams !== x.n).map((x) => ({ k: x.grams, u: unitIn(x), about: weighs(x) }))];
  // the answer's own counts ("two eggs", "2 pieces") scale only figures in their own sentence: "Two eggs for breakfast.
  // Take 400 mg of caffeine" never doubles the caffeine (Codex round 76); a food's size it named stays for the whole answer
  // ("Each pot is 200 g. Two pots come to 300 kcal")
  // and a count of a food or a pill ("two eggs", "2 tablets") scales only a figure whose source names it: "Take 400 mg of
  // caffeine with two eggs" never doubles the dose; a serving, pot or day counts for any figure (Codex round 87)
  // and a count of containers scales only a figure whose source names what they hold: "Take 400 mg of caffeine with two
  // cups of tea" never doubles the dose (Codex round 88)
  const counts = (at: number) => boundTo((text.slice(at).toLowerCase().match(/\p{L}+/gu) ?? []).slice(1, 8));
  const mine = [...wordNumbers(text).map(({ n: k, at }) => ({ k, u: 'any' as Unit, at, of: counts(at) })),
    ...[...text.matchAll(/(?<![\d.,])(\d{1,2})\s+(\p{L}+)/gu)].filter((m) => COUNTED.test(m[2].toLowerCase())).map((m) => ({ k: Number(m[1]), u: 'any' as Unit, at: m.index!, of: boundTo((text.slice(m.index!).toLowerCase().match(/\p{L}+/gu) ?? []).slice(0, 7)) }))];
  // the answer's own amounts of a food only in grams and ml: "a 0.5 kg serving" scales like 500 g, and "2 kg" is never
  // 2 g; a record of "520 kg" is no amount and backs nothing (Codex rounds 60 and 74)
  // and each scales only figures about what it sizes, by the figure's sentence or its source: "200 g of skyr with
  // breakfast" never backs 200 g of caffeine (Codex round 84)
  const sizes = measured(text).filter((x) => x.amount).map((x) => ({ k: x.grams, u: unitIn(x), at: x.at, about: sizedAround(text, x.at, x.at + String(x.n).length + 1) }));
  const sentence = (at: number) => {
    const start = Math.max(-1, ...[...text.slice(0, at).matchAll(/[!?\n]|\.(?!\d)/g)].map((m) => m.index!));
    const end = text.slice(at).search(/[!?\n]|\.(?!\d)/);
    return [start + 1, end < 0 ? text.length : at + end];
  };
  // "two 200 g pots" is 400 g: a small count times an amount
  // worked out once a sentence and page: a page has dozens of figures, and this runs on every update while an answer streams
  const counted = new Map<string, { k: number; u: Unit }[]>();
  const countsFor = (at: number, src: string) => {
    const [a, b] = sentence(at), key = `${a} ${src}`, known = counted.get(key);
    if (known) return known;
    const about = `${text.slice(a, b)} ${src}`;
    const single = [...[...his, ...sizes].filter((h) => !h.about?.length || mentions(about, h.about)), ...mine.filter((m) => m.at >= a && m.at < b && (!m.of || mentions(src, m.of)))].filter((x) => x.k > 0);
    const all = [...single, ...single.filter((x) => x.u === 'any' && Number.isInteger(x.k) && x.k <= 10).flatMap((x) => single.filter((j) => j.k >= 10).map((j) => ({ k: x.k * j.k, u: j.u })))];
    counted.set(key, all);
    return all;
  };
  // a figure is given per some weight ("per 100 g", "per 200 g", a "200 g" pot): scaling divides by that weight, the one
  // its own sentence names when it names one (Codex, PR #176); his and the sheet's figures by any the passages name
  const namedW = pass.filter((x) => x.kind === 'weight' && x.grams > 0);
  const bases = namedW.length ? namedW.map((x) => x.grams) : [100], baseUnits: Unit[] = namedW.length ? namedW.map(unitOf) : ['any'];
  const fits = (b: Unit, u: Unit) => b === 'any' || u === 'any' || b === u;
  const near = (n: number, step: number, list: number[]) => list.some((d) => Math.abs(d - n) <= step / 2 + 1e-9);
  const ok = new Set<(typeof found)[number]>();
  for (const x of found) {
    // a weight is compared in grams (or ml) whatever unit it is written in, on both sides: 0.2 g is the source's 200 mg,
    // and 200 g is never 200 mg (Codex rounds 62 and 63); a bare figure of his or the sheet keeps its own number
    // mass and volume stay apart: 200 mg is no 0.2 ml (Codex round 67)
    const measures = (b: { kind: Kind }): b is { kind: Kind; vol: boolean } => (b.kind === 'weight' || b.kind.startsWith('n:')) && 'vol' in b;
    const inGrams = (b: { v: number; kind: Kind }) => (x.kind === 'weight' && b.kind === 'weight' && 'grams' in b && typeof b.grams === 'number' ? b.grams : b.v);
    const [xv, xstep] = x.kind === 'weight' && x.n ? [x.grams, (x.step * x.grams) / x.n] : [x.v, x.step];
    // energy in kJ or kcal backs the other converted (1 kcal = 4.184 kJ), never a serving weight (Codex round 84)
    const energy = x.kind === 'kj' || x.kind === 'kcal' ? pass.filter((b) => b.kind === (x.kind === 'kj' ? 'kcal' : 'kj')).map((b) => ({ ...b, kind: x.kind, v: x.kind === 'kj' ? b.v * 4.184 : b.v / 4.184 })) : [];
    const xPerKg = perKgAt(text, x.at);
    // his own amount backs a figure as written only in a sentence about what it measures (Codex round 85)
    const own = text.slice(...sentence(x.at));
    const base = [...pass.filter((b) => backs(b.kind, x.kind, true)), ...energy, ...[...sheet, ...saidNums.filter((b) => (b.kind !== 'bare' || x.kind === 'bare' || !b.counted.length || mentions(own, b.counted)) && (!('at' in b) || b.kind !== 'weight' || x.amount || mentions(own, weighs(b as { at: number; n: number }))))].map((b) => ({ ...b, bases, units: baseUnits, serves: [] as number[] }))]
      .filter((b) => backs(b.kind, x.kind) && !(x.kind === 'weight' && measures(b) && b.vol !== x.vol))
      // a dose per kg body weight is another dose than one per day: each side keeps its denominator (Codex round 91)
      .filter((b) => ('perKg' in b && b.perKg === true) === xPerKg).map((b) => ({ ...b, v: inGrams(b) }));
    // a figure for several pieces divides to one piece only where the sentence counts no other number of them: "Two eggs
    // contain 72 kcal" from 144 kcal per two eggs is wrong; "one egg has 72 kcal" is sound; and a figure the source gives
    // for a count of pieces scales by the answer's count only through one piece, never times or over it whole (Codex round 90)
    const [ca, cb] = sentence(x.at);
    const onePiece = (src: string) => /(?<![\p{L}\d])(?:one|each|per|en|et|hver|1)\s+\p{L}/iu.test(text.slice(ca, cb))
      || !mine.some((m) => m.at >= ca && m.at < cb && m.k !== 1 && (!m.of || mentions(src, m.of)));
    const scaled = base.flatMap((b) => [...(onePiece('src' in b && typeof b.src === 'string' ? b.src : '') ? b.serves.map((c) => b.v / c) : []), ...countsFor(x.at, 'src' in b && typeof b.src === 'string' ? b.src : '').flatMap(({ k, u }) => [...(u === 'any' ? (b.serves.length ? b.serves.map((c) => (b.v / c) * k) : [b.v * k, b.v / k]) : []), ...b.bases.flatMap((w, i) => (fits(b.units[i] ?? 'any', u) ? [(b.v * k) / w] : []))])]);
    // a weight matches within the precision it is written to, never by rounding to hundredths of a gram: 4000 µg is no
    // 10 µg (Codex round 65)
    const same = (v: number) => (x.kind === 'weight' || ((x.kind === 'kj' || x.kind === 'kcal') && !Number.isInteger(v)) ? Math.abs(v - xv) <= xstep / 2 + 1e-12 : r(v) === r(xv));
    // a source figure given for a weight backs the same number as written only for that weight: with "per 100 g", "A 200 g
    // portion of skyr contains 61 kcal" is wrong; a portion the sentence states about that food must be one of the
    // figure's bases, or a weight the sentence also names (Codex round 88)
    const [sa, sb] = sentence(x.at);
    const weightsHere = measured(text).filter((w) => w.kind === 'weight' && w.at >= sa && w.at < sb).map((w) => w.grams);
    const asWritten = (b: (typeof base)[number]) => {
      const src = 'src' in b && typeof b.src === 'string' ? b.src : undefined;
      if (!('based' in b) || !b.based || !b.bases.length || src === undefined) return true;
      const stated = sizes.filter((z) => z.at >= sa && z.at < sb && z.u !== 'any' && (!z.about.length || mentions(src, z.about)));
      return !stated.length || weightsHere.some((w) => b.bases.some((g) => Math.abs(g - w) < 1e-9));
    };
    // and a figure the source gives for a number of pieces backs the same number only for that many: "One egg contains 72
    // kcal" never backs "Two eggs contain 72 kcal" (Codex round 91)
    const sameCount = (b: (typeof base)[number]) => {
      const c = 'count' in b && typeof b.count === 'number' ? b.count : undefined;
      const src = 'src' in b && typeof b.src === 'string' ? b.src : '';
      if (c === undefined) return true;
      const ks = mine.filter((m) => m.at >= sa && m.at < sb && (!m.of || mentions(src, m.of))).map((m) => m.k);
      return !ks.length || ks.includes(c) || (c === 1 && /(?<![\p{L}\d])(?:one|each|per|en|et|hver|1)\s+\p{L}/iu.test(text.slice(sa, sb)));
    };
    if (x.amount || base.some((b) => same(b.v) && asWritten(b) && sameCount(b)) || near(xv, xstep, scaled)) ok.add(x);
  }
  // a sum or a difference of two figures the answer shows, each already backed and measuring the same thing: twice, so
  // "215 − 40" can use a derived 40
  for (let round = 0; round < 2; round++) {
    const shown = [...ok];
    for (const x of found) {
      if (ok.has(x)) continue;
      // weights in grams on every side: 200 mg + 100 mg is never 300 g (Codex round 64)
      const g = x.kind === 'weight' && x.n > 0;
      const [xv, half] = g ? [x.grams, (x.step * x.grams) / x.n / 2] : [x.v, x.step / 2];
      const same = shown.filter((a) => joins(a.kind, x.kind) && (!g || ((a.kind === 'weight' || a.kind.startsWith('n:')) && a.vol === x.vol))).map((a) => (g ? a.grams : a.v));
      if (same.some((a) => same.some((b) => a !== b && (Math.abs(a - b - xv) <= half + 1e-9 || Math.abs(a + b - xv) <= half + 1e-9)))) ok.add(x);
    }
  }
  return [...new Set(found.filter((x) => !ok.has(x)).map((x) => x.n))];
}

/**
 * A figure's column in a table row: the n-th figure of its kind sits under the heading's n-th serving (Codex round 37); a
 * cell with both kJ and kcal ("520 kJ / 124 kcal") is one column, not two (Codex round 45).
 */
function columnAt(text: string, pass: { kind: Kind; at: number }[], x: { kind: Kind; at: number }): number {
  const [l0, l1] = [text.lastIndexOf('\n', x.at - 1), (text.indexOf('\n', x.at) + 1 || text.length + 1) - 1];
  const ats = [...new Set(pass.filter((y) => y.kind === x.kind && y.at > l0 && y.at < l1).map((y) => y.at))].sort((p, q) => p - q);
  const kjAt = new Set(pass.filter((y) => y.kind === 'kj').map((y) => y.at));
  const cells: number[][] = [];
  for (const at of ats) {
    const cur = cells.at(-1), prev = cur?.at(-1);
    const pair = cur?.length === 1 && prev !== undefined && kjAt.has(prev) !== kjAt.has(at) && at - prev < 25 && !/[|\t]/.test(text.slice(prev, at));
    if (pair) cur.push(at); else cells.push([at]);
  }
  return Math.max(0, cells.findIndex((c) => c.includes(x.at)));
}

/**
 * A food log's kcal and protein from the web, checked for its amount (Codex, PR #176): a figure from the passages scaled
 * from the weight it is given for ("per 200 g", "per 100 g", a "200 g" pot) to the amount logged, so 122 kcal per 200 g
 * logs 61 kcal for 100 g, and an unscaled per-100 g figure doesn't pass for 200 g. Pieces, cups and portions: a figure the
 * source gives for one, times the count logged, so two 124 kcal portions log 248 kcal. Calories and protein come from one
 * source (two foods' figures can't make up a third), or from his own words.
 */
export function logBacked(a: { kcal: number; protein: number; amount: number; unit: string; food?: string }, o: { passages: Passage[]; said: string; sheet: number[] }): boolean {
  const said = measured(o.said);
  const his = (value: number, kind: Kind) => said.some((x) => x.v === value && backs(x.kind, kind));
  if (his(a.kcal, 'kcal') && his(a.protein, 'n:protein')) return true;
  const close = (v: number, value: number) => Math.abs(v - value) <= 0.5 + 1e-9;
  // grams and ml scale from the weight each figure is given for (withBases), so a "500 g pot" can't stand in for "per
  // 100 g"; any other unit scales by the count (Codex, PR #176)
  const weighed = /^(?:g|ml)$/.test(a.unit);
  // a portion's weight in his words ("one 200 g portion") lets a per-100 g figure count for portions; without it a figure
  // given per weight is no figure for a piece or portion (Codex, PR #176)
  const portionGrams = /(\d+(?:[.,]\d+)?)\s*(g|gram|grams|ml)\s+(?:portions?|servings?|pieces?|cups?|bowls?|skåle?|portion(?:er)?|stk\.?|styk(?:ker)?)(?![\p{L}])/iu.exec(o.said);
  const pg = portionGrams ? Number(portionGrams[1].replace(',', '.')) : undefined;
  // grams and ml stay apart: a figure per 100 ml backs no gram log, as foods are not all as dense as water (Codex round 35)
  const fitsUnit = (u: Unit, want: string) => u === 'any' || u === (want === 'ml' ? 'ml' : 'g');
  const pgUnit = portionGrams?.[2].toLowerCase() ?? '';
  // which food entry a figure belongs to, so one passage about two foods can't give skyr's protein and peanut butter's
  // calories (Codex round 34); his own words back any entry
  const from = (text: string) => {
    const pass = withBases(text);
    const entry = entries(text, pass);
    const ANY = new Set([-1]);
    return (value: number, kind: Kind): Set<number> => (his(value, kind) ? ANY : new Set(pass.filter((x) => backs(x.kind, kind, true)).filter((x) => {
      const col = columnAt(text, pass, x);
      // a figure given for a piece or portion with no weight ("One egg contains 72 kcal") is no figure for grams
      // (Codex round 33)
      if (weighed) {
        if (x.perWeight || servingsAt(text, x.at, 'piece') === undefined) return x.bases.some((b, i) => fitsUnit(x.units[i], a.unit) && close((x.v * a.amount) / b, value));
        // a serving with its weight ("One egg (50 g) contains 72 kcal") converts to grams; without one it can't (Codex
        // round 41)
        // in a table, the figure's own column gives its count and weight: "per 2 pieces (60 g) | per 1 piece (30 g)" (Codex
        // round 50)
        return (['piece', 'portion'] as const).some((u) => {
          const c = servingsAt(text, x.at, u, col), w = servingWeight(text, x.at, u, col);
          return typeof c === 'number' && w !== undefined && fitsUnit(w.unit as Unit, a.unit) && close((x.v / c / w.g) * a.amount, value);
        });
      }
      // a figure with its own weight basis ("61 kcal … per 100 g") is per that weight even when the sentence names a
      // portion: the portion's weight, from his words or the source's "One portion (200 g)", converts it (Codex round 39)
      if (x.perWeight && x.bases.length) {
        const w = pg !== undefined ? { g: pg, unit: pgUnit } : servingWeight(text, x.at, a.unit);
        return w !== undefined && x.bases.some((b, i) => fitsUnit(x.units[i], w.unit) && close((x.v * a.amount * w.g) / b, value));
      }
      const count = servingsAt(text, x.at, a.unit, col);
      if (count === null) return false;
      if (count) return close((x.v * a.amount) / count, value);
      if (x.perWeight) return false;
      return close(x.v * a.amount, value);
    }).map((x) => key(text, entry, x.at))));
  };
  // a figure's entry, or in a table comparing foods in columns its food's own column: entry × 1000 + cell (Codex round 57)
  const key = (text: string, entry: ReturnType<typeof entries>, at: number) => entry(at) * 1000 + (foodColumn(text, at)?.cell ?? 0);
  // in a passage about several foods the entry must be about the food logged: skyr is never logged with peanut butter's
  // 637 kcal and 25 g protein (Codex round 44)
  // short names count too: Danish "is" (ice cream), "te" or "7up" are the food; only units and percentages drop out
  // (Codex round 79)
  const food = tokens(a.food ?? '').filter((t) => /\p{L}/u.test(t) && !/^(?:g|kg|mg|ml|dl|cl|l|\d+(?:g|kg|mg|ml|dl|cl|l))$/u.test(t));
  // a percentage in the food's name ("Greek yogurt 0%") must be the entry's too: the 10 % one's figures never back it
  // (Codex round 45)
  const pcts = [...(a.food ?? '').matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => Number(m[1].replace(',', '.')));
  const hasPct = (t: string, v: number) => [...t.matchAll(/(?<![\d.,])(\d+(?:[.,]\d+)?)\s*%/g)].some((m) => Number(m[1].replace(',', '.')) === v);
  // every word of the food's name, not one shared word: "Arla milk" never backs "Arla Skyr" (Codex round 74)
  // a named food with no word left to check is never a match by default (Codex round 79)
  const names = (t: string) => { const has = new Set(tokens(t)); return (food.length > 0 || !(a.food ?? '').trim()) && food.every((x) => has.has(x)) && pcts.every((v) => hasPct(t, v)); };
  // a column of a food comparison is about the food its heading names, however few entries the passage has
  // and a passage about one food must name the food logged too, in its title or text: peanut butter's page never backs a
  // skyr log (Codex round 73)
  const about = (entry: ReturnType<typeof entries>, text: string, at: number, e: number, title = '') => {
    const col = foodColumn(text, at);
    if (col) return names(col.name);
    return entry.count < 2 ? names(`${title} ${text}`) : names(entry.text(Math.floor(e / 1000)));
  };
  return o.passages.some((p) => {
    const fits = from(p.text);
    const pass = withBases(p.text);
    const entry = entries(p.text, pass);
    // a key's position, for the column it names
    const at = (e: number) => pass.find((x) => key(p.text, entry, x.at) === e)?.at ?? 0;
    const ok = (e: number) => about(entry, p.text, at(e), e, p.title);
    const k = fits(a.kcal, 'kcal'), pr = fits(a.protein, 'n:protein');
    if (!k.size || !pr.size) return false;
    if (k.has(-1) && pr.has(-1)) return true;
    // one figure from his words, the other from an entry: that entry must be the food's
    if (k.has(-1) || pr.has(-1)) return [...(k.has(-1) ? pr : k)].some((e) => e === -1 || ok(e));
    return [...k].some((e) => pr.has(e) && ok(e));
  });
}

/** a heading cell that names no food: a basis, a serving, a unit or a column label */
const NOT_FOOD = /\b(?:per|pr|pro|each|serving|portion|piece|pieces|stk|pcs?|value|amount|mængde|indhold|nutrient|næring\w*)\b|^\s*(?:kj|kcal|g|mg|ml|%)\s*$/iu;

/**
 * A table comparing foods in columns ("Nutrition per 100 g | Skyr | Peanut butter" over "Energy | 61 kcal | 637 kcal"):
 * the cell a figure sits in and the food the heading names above it, so each food's column is its own entry (Codex
 * round 57). Undefined outside such a table.
 */
function foodColumn(text: string, at: number): { cell: number; name: string } | undefined {
  const lines = text.split('\n');
  const starts: number[] = [];
  lines.reduce((pos, l) => (starts.push(pos), pos + l.length + 1), 0);
  let row = 0;
  while (row + 1 < lines.length && starts[row + 1] <= at) row++;
  const cellsOf = (l: string) => l.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split(/\s*[|\t]\s*/);
  if (!/[|\t]/.test(lines[row])) return undefined;
  const cell = (lines[row].slice(0, at - starts[row]).replace(/^\s*\|/, '').match(/[|\t]/g) ?? []).length;
  for (let i = row - 1; i >= 0; i--) {
    const l = lines[i];
    if (!/[|\t]/.test(l)) return undefined;
    if (/^[\s|:-]+$/.test(l) || measured(l).some((x) => x.kind === 'kcal' || x.kind === 'kj' || x.kind.startsWith('n:'))) continue;
    const cells = cellsOf(l);
    const foods = cells.slice(1).filter((c) => /\p{L}{2}/u.test(c) && !NOT_FOOD.test(c));
    if (foods.length < 2) return undefined;
    return cell > 0 && foods.includes(cells[cell] ?? '') ? { cell, name: cells[cell] } : undefined;
  }
  return undefined;
}

/**
 * A passage cut into food entries (Codex round 34): sentences and table lines run together until one gives energy, or
 * protein, a second time; "Skyr: 61 kcal and 10 g protein per 100 g. Peanut butter: 637 kcal …" is two entries, a
 * "per 2 pieces" heading with its Energy and Protein rows is one. Returns the entry a position is in.
 */
function entries(text: string, pass: { kind: Kind; at: number }[]): ((at: number) => number) & { count: number; text: (e: number) => string } {
  const ends = [...text.matchAll(/[!?\n]|\.(?!\d)/g)].map((m) => m.index!).concat(text.length);
  const sentence = (at: number) => ends.findIndex((e) => at <= e);
  const kinds = ends.map(() => new Set<string>());
  for (const x of pass) {
    const k = x.kind === 'kcal' || x.kind === 'kj' ? 'energy' : x.kind === 'n:protein' ? 'protein' : '';
    if (k) kinds[sentence(x.at)].add(k);
  }
  const id: number[] = [];
  let n = 0, have = new Set<string>();
  for (const ks of kinds) {
    if ([...ks].some((k) => have.has(k))) { n++; have = new Set(); }
    for (const k of ks) have.add(k);
    id.push(n);
  }
  // an entry's words run from just after the previous entry's last figure to its own last sentence, so a name on the
  // line above its figures ("Peanut butter\nEnergy 637 kcal") is its own (Codex round 44)
  const last = (e: number) => Math.max(-1, ...id.map((x, i) => (x === e && kinds[i].size ? i : -1)));
  const of = Object.assign((at: number) => id[sentence(at)], {
    count: new Set(id.filter((_, i) => kinds[i].size)).size,
    text: (e: number) => {
      const prev = e > 0 ? last(e - 1) : -1;
      // it ends at its own last figure, so the next food's name line ("Peanut butter" under skyr's rows) is never skyr's;
      // only the last entry keeps the words after its figures (Codex round 48)
      const end = e < Math.max(...id) ? last(e) : Math.max(...id.map((x, i) => (x === e ? i : -1)));
      return text.slice(prev >= 0 ? ends[prev] + 1 : 0, end >= 0 ? ends[end] : 0);
    },
  });
  return of;
}

const COUNT_WORDS: Record<string, number> = { one: 1, a: 1, an: 1, en: 1, et: 1, two: 2, to: 2, three: 3, tre: 3, four: 4, fire: 4, five: 5, fem: 5, six: 6, seks: 6, half: 0.5, halv: 0.5 };
const PIECE_WORDS = 'pieces?|bars?|slices?|eggs?|scoops?|nuggets?|stk\\.?|styk(?:ker)?|skiver?|æg|barer?';
const PORTION_WORDS = 'portions?|servings?|cups?|bowls?|portion(?:er)?|kopper?|skåle?';
const SERVING = new RegExp(`(?<![\\p{L}\\p{N}])(\\d+(?:[.,]\\d+)?|one|an?|two|three|four|five|six|half|en|et|to|tre|fire|fem|seks|halv)\\s+(${PIECE_WORDS}|${PORTION_WORDS})(?![\\p{L}])`, 'giu');
/** "per pot", "pr. bæger", "each serving": a figure given for one serving, no count needed (Codex round 88) */
const PER_SERVING = new RegExp(`(?<![\\p{L}])(?:per|pr\\.?|each|hver)\\s+(${PIECE_WORDS}|${PORTION_WORDS}|pots?|tubs?|bottles?|cans?|packs?|bæger|bægre|bøtter?|flasker?|dåser?)(?![\\p{L}])`, 'iu');
/** the weight of one serving in the logged unit as the source gives it, in the figure's sentence or the heading above:
 *  "One portion (200 g)", "Two pieces (60 g)", "a 200 g portion" (Codex round 39) */
function servingWeight(text: string, at: number, unit: string, col = 0): { g: number; unit: string } | undefined {
  const start = Math.max(-1, ...[...text.slice(0, at).matchAll(/[!?\n]|\.(?!\d)/g)].map((m) => m.index!));
  const end = text.slice(at).search(/[!?\n]|\.(?!\d)/);
  const sentence = text.slice(start + 1, end < 0 ? text.length : at + end);
  const words = unit === 'piece' ? PIECE_WORDS : PORTION_WORDS;
  const num = (v: string) => COUNT_WORDS[v.toLowerCase()] ?? Number(v.replace(',', '.'));
  const read = (line: string, heading = false) => {
    // a heading with several columns: only the figure's own column counts (Codex round 50)
    const cols = heading ? [...[...line.matchAll(SERVING)].map((m) => ({ at: m.index!, m: m as RegExpMatchArray | undefined })), ...[...line.matchAll(/(?:per|pr\.?|pro|\/)\s*\d+(?:[.,]\d+)?\s*(?:g|ml)(?![\p{L}])/giu)].map((m) => ({ at: m.index!, m: undefined }))].sort((p, q) => p.at - q.at) : [];
    const only = cols.length > 1 ? cols[col]?.m : undefined;
    if (cols.length > 1 && !only) return undefined;
    for (const m of only ? [only] : line.matchAll(SERVING)) {
      if (!new RegExp(`^(?:${words})$`, 'iu').test(m[2])) continue;
      const w = /^\s*\(?\s*(\d+(?:[.,]\d+)?)\s*(g|ml)(?![\p{L}])/iu.exec(line.slice(m.index! + m[0].length));
      const n = num(m[1]);
      if (w && n > 0) return { g: Number(w[1].replace(',', '.')) / n, unit: w[2].toLowerCase() };
    }
    const pre = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(g|ml)\\s+(?:${words})(?![\\p{L}])`, 'iu').exec(line);
    return pre ? { g: Number(pre[1].replace(',', '.')), unit: pre[2].toLowerCase() } : undefined;
  };
  const own = read(sentence);
  if (own) return own;
  const above = headingAbove(text, start, true);
  return above ? read(above, true) : undefined;
}

const WEIGHT_HEAD = /(?:per|pr\.?|pro|\/)\s*\d+(?:[.,]\d+)?\s*(?:g|ml)(?![\p{L}])/iu;
const NAMES_SERVING = new RegExp(SERVING.source, 'iu');
const WEIGHED_SERVING = new RegExp(`\\d\\s*(?:g|ml)\\s+(?:${PIECE_WORDS}|${PORTION_WORDS})(?![\\p{L}])`, 'iu');
/**
 * The nearest line above a figure's sentence that names a serving ("Nutrition per 2 pieces"), a "200 g portion" too when
 * `weighed`. A nearer heading that gives only a weight ("Nutrition per 100 g") ends the serving's rows: then none (Codex
 * round 53).
 */
function headingAbove(text: string, start: number, weighed = false): string | undefined {
  const serving = (line: string) => NAMES_SERVING.test(line) || (weighed && WEIGHED_SERVING.test(line));
  const line = text.slice(0, start + 1).split('\n').reverse().find((l) => serving(l) || WEIGHT_HEAD.test(l));
  return line && serving(line) ? line : undefined;
}

/**
 * The serving a figure is given for, in the logged unit (Codex, PR #176): "Two portions contain 248 kcal" is 2 portions,
 * "One cup (8 pieces) … 240 kcal" is 1 portion or 8 pieces, a "per 2 pieces" heading counts for the rows under it.
 * A number: that many of the logged unit. null: the source names servings, but none in the logged unit (no match).
 * undefined: it names none.
 */
function servingsAt(text: string, at: number, unit: string, col = 0): number | null | undefined {
  const start = Math.max(-1, ...[...text.slice(0, at).matchAll(/[!?\n]|\.(?!\d)/g)].map((m) => m.index!));
  const end = text.slice(at).search(/[!?\n]|\.(?!\d)/);
  const sentence = text.slice(start + 1, end < 0 ? text.length : at + end);
  // no serving in its own sentence: the nearest line above that names one (a table heading)
  // a weight heading in between ("Nutrition per 100 g") ends the serving heading's rows (Codex round 53)
  const above = headingAbove(text, start);
  const found = [...sentence.matchAll(SERVING)];
  const ms = found.length ? found : above ? [...above.matchAll(SERVING)] : [];
  if (!ms.length) return undefined;
  const want = new RegExp(`^(?:${unit === 'piece' ? PIECE_WORDS : PORTION_WORDS})$`, 'iu');
  // a heading with several columns ("per 2 pieces | per 1 piece", "per 100 g | per 2 pieces"): the figure's own column
  // decides, so the 1-piece column is never scaled as 2 (Codex round 37)
  const cols = found.length || !above ? [] : [...ms.map((x) => ({ at: x.index!, m: x as RegExpMatchArray | undefined })), ...[...above.matchAll(/(?:per|pr\.?|pro|\/)\s*\d+(?:[.,]\d+)?\s*(?:g|ml)(?![\p{L}])/giu)].map((x) => ({ at: x.index!, m: undefined }))].sort((p, q) => p.at - q.at);
  const m = cols.length > 1 ? cols[col]?.m : ms.find((x) => want.test(x[2]));
  if (!m || !want.test(m[2])) return null;
  const n = COUNT_WORDS[m[1].toLowerCase()] ?? Number(m[1].replace(',', '.'));
  return n > 0 ? n : 1;
}

/**
 * What a source the answer named keeps for the talk's next messages: its start (what the page is), the text around every
 * figure the answer took from it, so a follow-up still reads the 62 kcal it cited even when that sat past the start (13 Dec
 * preview run: a cut at 600 characters lost it, and the next answer took the figure back), and then, while room is left,
 * the text around the source's own nutrition figures, so an answer that scaled them (61 kcal per 100 g → 122 kcal in
 * 200 g) keeps the figures it worked from (Codex, PR #176). At most about 1,500 characters a source.
 */
export function keptText(passage: string, answer: string, cap = 1500): string {
  const head = 300, around = 180;
  const clip = (i: number, r: number): [number, number] => [Math.max(0, i - r), Math.min(passage.length, i + r)];
  const merge = (spans: [number, number][]) => {
    const out: [number, number][] = [];
    for (const sp of [...spans].sort((a, b) => a[0] - b[0])) { const last = out.at(-1); if (last && sp[0] <= last[1]) last[1] = Math.max(last[1], sp[1]); else out.push([...sp]); }
    return out;
  };
  const size = (spans: [number, number][]) => spans.reduce((t, [a, b]) => t + b - a + 2, 0);
  let merged = merge([[0, Math.min(head, passage.length)]]);
  // every window is added only while the whole still fits, so a figure the page repeats can't crowd out the rest
  // (Codex, PR #176); a window that doesn't fit is tried once more, narrower
  const add = (i: number, r: number) => {
    for (const w of [r, 60]) { const next = merge([...merged, clip(i, w)]); if (size(next) <= cap) { merged = next; return; } }
  };
  // the answer's figures, the rarest on the page first: a figure the page names once is the one that matters
  const hits = measured(answer.replace(/\[\d{1,3}\]/g, ' ')).filter((x) => x.n > 0 && x.n !== 1).map(({ n }) => {
    const forms = [...new Set([String(n), String(n).replace('.', ',')])].map((f) => f.replace('.', '\\.'));
    return [...passage.matchAll(new RegExp(`(?<![\\d.,])(?:${forms.join('|')})(?!\\d|[.,]\\d)`, 'g'))].map((m) => m.index!);
  }).sort((a, b) => a.length - b.length);
  // what the page's figures are given per ("Nutrition per 200 g"), once for each weight, before anything else: a kept
  // figure without its basis would be read as per 100 g (Codex, PR #176)
  const per = measured(passage).filter((x) => x.kind === 'weight' && BASIS_BEFORE.test(passage.slice(Math.max(0, x.at - 12), x.at)));
  for (const g of [...new Set(per.map((x) => x.grams))]) add(per.find((x) => x.grams === g)!.at, 40);
  // and the servings they are given for ("Nutrition per 2 pieces"), the first three, once each: rows kept without their heading would be
  // read as one piece each (Codex round 34)
  const servings = [...passage.matchAll(SERVING)];
  for (const key of [...new Set(servings.map((m) => m[0].toLowerCase()))].slice(0, 3)) add(servings.find((m) => m[0].toLowerCase() === key)!.index!, 40);
  for (const at of hits) for (const i of at) add(i, around);
  // the source's own nutrition figures, in page order, while they fit
  for (const x of measured(passage).filter((y) => y.kind === 'kcal' || y.kind === 'kj' || y.kind.startsWith('n:'))) add(x.at, 100);
  let out = '';
  for (const [a, b] of merged) out += (a > 0 ? '… ' : '') + passage.slice(a, b);
  return out + (merged.at(-1)![1] < passage.length ? ' …' : '');
}

/** what a figure measures; `n:protein`, `n:fat`… keep each nutrient apart, so fat can't back protein (Codex, PR #176) */
type Kind = 'kcal' | 'kj' | 'weight' | 'other' | 'bare' | 'iu' | `n:${string}`;
/** which figures can back a figure: calories only from calories, grams of a nutrient only from grams of that same
 *  nutrient, never from a serving weight. A table value is read through its label ("Protein | 10" is protein); a number
 *  in a passage with no label is no nutrient evidence ("Product number 250" is no 250 kcal; Codex, PR #176). His own
 *  bare numbers and his fact sheet still back */
// a weight too needs a weight behind it, a nutrient's grams included ("Protein 10.1 g" backs "10.1 g per 100 g"): 200
// kcal never backs "200 g of caffeine" (Codex round 64)
const backs = (from: Kind, to: Kind, web = false) => (to === 'kcal' || to.startsWith('n:') ? from === to || (from === 'bare' && !web)
  : to === 'weight' ? from === 'weight' || from.startsWith('n:') || (from === 'bare' && !web)
    // a percentage only from a percentage: a 200 mg dose never backs "200% better" (Codex round 80)
    : to === 'other' || to === 'iu' || to === 'kj' ? from === to || (from === 'bare' && !web) : true);
/** which figures a sum or difference may combine: calories with calories, a nutrient with itself or with grams
 *  ("215 g target − 40 g protein = 175 g"), never two different nutrients */
const joins = (a: Kind, x: Kind) => a === x || a === 'bare' || x === 'bare'
  || (a === 'weight' && x.startsWith('n:')) || (x === 'weight' && a.startsWith('n:'));
/** a nutrient's one name, in English or Danish */
const nutrientName = (w: string): string => {
  const x = /\p{L}+/u.exec(w.toLowerCase())?.[0] ?? '';
  return /^(?:mætte|saturat)/.test(x) ? 'saturated' : /^(?:fat|fedt)/.test(x) ? 'fat' : /^(?:carb|kulhydrat)/.test(x) ? 'carbs'
    : /^(?:sugar|sukker)/.test(x) ? 'sugar' : /^(?:fib|kostfib)/.test(x) ? 'fibre' : /^protein/.test(x) ? 'protein' : x;
};
// a table label right before the figure, with an optional basis between ("Protein pr. 100 g 10 gram", the Arla label),
// markdown bold included ("**Calories**: 250")
// plurals too: Open Food Facts writes "Proteins 18 g" (Codex round 59 found that row was never read as protein)
const NUTRIENT_BEFORE = /(?:(?:mættede?|saturated)\s+(?:fedt\w*|fat)|proteins?|fats?|fedt|carbs?|carbohydrates?|kulhydrat\w*|sugars?|sukker\w*|fib(?:er|re)s?|kostfibre|salt|mættede?|saturates?)(?:\s+(?:pr\.?|per|pro)\s*100\s*(?:g|gram|ml))?(?:\s*\((?:g|gram)\))?[\s:|=*]{0,6}$/iu;
const KCAL_BEFORE = /(?:kcal|kalorie\w*|calories|energ(?:i|y))[\s:|=(),*]{0,8}$/iu;
const BASIS_BEFORE = /(?:per|pr\.?|pro|each|\/)\s*$/iu;

/** the numbers in a text with what each one measures, read from the unit after it or the label before it */
/**
 * A passage's figures, each with the weights it can be given for (Codex, PR #176): a "per 100 g" in its own sentence when
 * there is one ("500 g pot. 61 kcal per 100 g" is per 100 g, never per 500 g), else the page's "per" weights (a table
 * under a "per 100 g" heading), else every weight the page names (a "200 g pot: 122 kcal"), else 100 g.
 */
function withBases(t: string): (ReturnType<typeof measured>[number] & { bases: number[]; units: Unit[]; perWeight?: boolean; ownWeight?: boolean })[] {
  const xs = measured(t);
  const weights = xs.filter((x) => x.kind === 'weight' && x.grams > 0);
  const isPer = (x: { at: number }) => BASIS_BEFORE.test(t.slice(Math.max(0, x.at - 12), x.at));
  const pagePer = weights.filter(isPer);
  // with each basis its unit, so a figure per 100 ml never backs 100 g (Codex round 35); the 100 g nobody named fits either
  const fall = pagePer.length ? pagePer : weights;
  const fallback = fall.length ? fall.map((x) => x.grams) : [100];
  const fallUnits: Unit[] = fall.length ? fall.map(unitOf) : ['any'];
  const ends = [...t.matchAll(/[!?\n]|(?<!\b(?:pr|ca))\.(?!\d)/giu)].map((m) => m.index!);
  const sentence = (at: number) => [Math.max(-1, ...ends.filter((e) => e < at)), Math.min(t.length, ...ends.filter((e) => e >= at))];
  const lineOf = (at: number) => [t.lastIndexOf('\n', at - 1), (t.indexOf('\n', at) + 1 || t.length + 1) - 1];
  return xs.map((x) => {
    const [a, b] = sentence(x.at);
    const own = weights.filter((w) => w.at > a && w.at < b && isPer(w));
    // ownWeight: the basis is in the figure's own sentence, so no serving count splits it (Codex round 58)
    if (own.length) return { ...x, bases: own.map((w) => w.grams), units: own.map(unitOf), perWeight: true, ownWeight: true };
    // a figure whose own sentence names its serving ("One egg (50 g) contains 72 kcal") is per that serving, never per
    // the "per 100 g" another food's sentence or line gives, before it or after it (Codex rounds 42 and 54)
    // and so is one given "per pot" (Codex round 88)
    if ([...t.slice(a + 1, b).matchAll(SERVING)].length || PER_SERVING.test(t.slice(a + 1, b))) return { ...x, bases: [], units: [], perWeight: false };
    // a table row takes the basis of the heading above it, not every heading on the page: "per 100 g" rows can't be read
    // as the "per 200 g serving" rows further down (Codex, PR #176). A heading line with two columns keeps both.
    const above = weights.filter((w) => isPer(w) && w.at < x.at).at(-1);
    // a serving heading between that weight heading and this row starts a new section: "Nutrition per 2 pieces" rows
    // never inherit the "per 100 g" above them (Codex round 40)
    const servingAfter = above && [...t.slice(lineOf(above.at)[1], lineOf(x.at)[0] + 1).matchAll(SERVING)].length > 0;
    if (servingAfter) return { ...x, bases: [], units: [], perWeight: false };
    if (above) {
      const [s0, s1] = lineOf(above.at);
      const hs = weights.filter((w) => isPer(w) && w.at > s0 && w.at < s1);
      const heads = hs.map((w) => w.grams), hu = hs.map(unitOf);
      // columns: the row's n-th figure of a kind sits under the heading's n-th basis ("Per 100 g | per 30 g" over
      // "Energy | 61 kcal | 18.3 kcal"), so the first column can't be scaled as the second (Codex, PR #176)
      const [r0, r1] = lineOf(x.at);
      const col = xs.filter((y) => y.kind === x.kind && y.at > r0 && y.at < r1).indexOf(x);
      // a serving column counts as a column too ("per 100 g | per 2 pieces"): a figure under it has no weight basis, so
      // the 2-piece figures never back 100 g (Codex round 38)
      const servs = [...t.slice(s0 + 1, s1).matchAll(SERVING)].map((m) => ({ at: s0 + 1 + m.index!, w: undefined }));
      const all = [...hs.map((w) => ({ at: w.at, w: w as typeof w | undefined })), ...servs].sort((p, q) => p.at - q.at);
      if (all.length > 1 && col >= 0 && col < all.length) {
        const w = all[col].w;
        return { ...x, bases: w ? [w.grams] : [], units: w ? [unitOf(w)] : [], perWeight: true };
      }
      return { ...x, bases: heads, units: hu, perWeight: true };
    }
    return { ...x, bases: fallback, units: fallUnits, perWeight: pagePer.length > 0 };
  }).flatMap((x) => (x.kind === 'kj' ? [x, { ...x, kind: 'kcal' as Kind, v: x.v / KJ_PER_KCAL }] : [x]));
}
/** a page that gives energy only in kJ still backs the kcal worked out from it (Codex, PR #176) */
const KJ_PER_KCAL = 4.184;
type Unit = 'g' | 'ml' | 'any';
const unitOf = (w: { vol: boolean }): Unit => (w.vol ? 'ml' : 'g');

/** a weight followed by a food's name is an amount the Coach suggests ("30 g peanut butter"), whatever the number; a bare
 *  "25 g." is not (Codex, PR #176) */
/** a supplement or a daily dose is advice that needs a source, never a free amount: "Take 50 g of creatine daily" (Codex
 *  round 61) */
const SUPPLEMENT = /^\s*(?:mg|µg|μg|mcg|ug|g|grams?|ml)\s+(?:(?:of|af)\s+)?(?:creatine|kreatin|caffeine|koffein|beta[\s-]?alanin\w*|citrullin\w*|vitamin\w*|omega|fish\s+oil|fiskeolie|magnesium|zinc|zink|iron|jern|calcium|kalk|melatonin|ashwagandha|electrolytes?|elektrolytter|sodium bicarbonate|natron|nitrate|nitrat|hmb|bcaa\w*|eaa\w*|glutamin\w*|leucin\w*|taurin\w*)(?![\p{L}])/iu;
// a dose, a supplement or "take": "Eat 100 g of oats a day" stays the Coach's own food suggestion
const DOSE = /(?<![\p{L}])(?:doses?|dosis|dosering|supplement\w*|tilskud\w*|take|taking|tag)(?![\p{L}])/iu;
const sentenceAt = (t: string, at: number): string => {
  const start = Math.max(-1, ...[...t.slice(0, at).matchAll(/[!?\n]|\.(?!\d)/g)].map((m) => m.index!));
  const end = t.slice(at).search(/[!?\n]|\.(?!\d)/);
  return t.slice(start + 1, end < 0 ? t.length : at + end);
};
const isDose = (t: string, at: number, after: string): boolean => SUPPLEMENT.test(after) || DOSE.test(sentenceAt(t, at));
/** a lift, a record or a body weight: "the squat record is 500 kg by John" is a figure to check, never a food amount (Codex round 86) */
const LIFTED = /(?<![\p{L}])(?:records?|rekord\w*|squat\w*|bench\w*|deadlift\w*|dødløft\w*|bænkpres\w*|press\w*|lift\w*|løft\w*|total|1rm|e1rm|pr|max|weigh\w*|vej\w*|body\s?weight|kropsvægt|barbell\w*|vægtstang\w*)(?![\p{L}])/iu;

const AMOUNT_OF_FOOD = /^\s*(?:g|grams?|ml|kg|kilos?|dl|cl|l|lit(?:er|re)s?)\s+(?:(?:of|af)\s+)?(?!(?:per|pr|pro|each|a|an|i|in|by|at|on|for|from|to|with|is|was|and|or|than|over|under|til|på|ved|med|fra|og|eller|end)(?![\p{L}]))\p{L}/iu;

/** a unit spelled out reads as its short form: "2000 milligrams" is 2000 mg, "1 kilo" is 1 kg (Codex round 72) */
const SPELLED: [RegExp, string][] = [
  [/^(?:milligram(?:s|mer)?|milligramme?s?)$/i, 'mg'], [/^(?:microgram(?:s|mer)?|mikrogram(?:mer)?|microgramme?s?)$/i, 'µg'],
  [/^(?:kilo(?:gram(?:s|mer)?|grammes?)?|kilos)$/i, 'kg'], [/^millilit(?:er|re)s?$/i, 'ml'], [/^decilit(?:er|re)s?$/i, 'dl'],
  [/^centilit(?:er|re)s?$/i, 'cl'], [/^lit(?:er|re)s?$/i, 'l'],
];
const shortUnit = (after: string) => after.replace(/^(\s*)(\p{L}+)/u, (w, sp: string, u: string) => {
  const hit = SPELLED.find(([re]) => re.test(u));
  return hit ? sp + hit[1] : w;
});

function measured(t: string): { n: number; v: number; kind: Kind; grams: number; vol: boolean; amount: boolean; dose: boolean; decimal: boolean; places: number; year: boolean; at: number }[] {
  return [...t.matchAll(/\d[\d.,]*/g)].flatMap((m) => {
    const [n] = numbersIn(m[0]);
    if (n === undefined) return [];
    const before = t.slice(Math.max(0, m.index! - 40), m.index!);
    const after = shortUnit(t.slice(m.index! + m[0].length));
    const unit = /^\s*(?:mg|µg|μg|mcg|ug|g|gram\w*|ml|dl|cl|l|kg)(?!\p{L})/iu.exec(after);
    let label: RegExpExecArray | null = null;
    // in a table the row's label names the nutrient for every cell: "Protein | 10 g | 25 g" (Codex round 66)
    const rowLabel = () => {
      const line = t.slice(t.lastIndexOf('\n', m.index! - 1) + 1, m.index!);
      if (!/[|\t]/.test(line)) return null;
      const label = line.replace(/^\s*\|/, '').split(/[|\t]/)[0];
      return /\d/.test(label) ? null : NUTRIENT_BEFORE.exec(`${label.trim()} `);
    };
    const named = unit && (NUTRIENT_AFTER.exec(after.slice(unit[0].length)) ?? (!BASIS_BEFORE.test(before) ? NUTRIENT_BEFORE.exec(before) : null) ?? rowLabel());
    const kind: Kind = /^\s*(?:kcal|kalorie\w*|calories)/iu.test(after) ? 'kcal'
      : /^\s*kj\b/iu.test(after) ? 'kj'
        : unit ? (named ? `n:${nutrientName(named[0].replace(/^\s*(?:of\s+)?/iu, ''))}` : 'weight')
          : /^\s*%/u.test(after) ? 'other'
            // international units are a dose of their own: never a year, never mass (Codex round 81)
            : /^\s*(?:iu|i\.u\.|ie)(?!\p{L})/iu.test(after) ? 'iu'
            : KCAL_BEFORE.test(before) ? 'kcal'
              : (label = BASIS_BEFORE.test(before) ? null : NUTRIENT_BEFORE.exec(before)) ? `n:${nutrientName(label[0])}` : 'bare';
    const year = Number.isInteger(n) && n >= 1900 && n <= 2100 && kind === 'bare';
    // a weight in grams or ml whatever unit it came in, so "per 1 kg" scales from 1,000 g (Codex, PR #176)
    // "mcg", "ug" and the Greek μ are micrograms too (Codex round 69)
    const per = /^\s*(kg|l|dl|cl|mg|µg|μg|mcg|ug)(?!\p{L})/iu.exec(after)?.[1].toLowerCase().replace(/^(?:μg|mcg|ug)$/, 'µg');
    const grams = per === 'kg' || per === 'l' ? n * 1000 : per === 'dl' ? n * 100 : per === 'cl' ? n * 10 : per === 'mg' ? n / 1000 : per === 'µg' ? n / 1e6 : n;
    // v is what figures are compared by: a nutrient in grams whatever unit it came in ("10000 mg protein" is 10 g; Codex,
    // PR #176), anything else as written
    return [{ n, v: kind.startsWith('n:') ? grams : n, kind, grams, vol: /^\s*(?:ml|dl|cl|l)(?!\p{L})/iu.test(after), amount: kind === 'weight' && (/^\s*(?:g|gram|ml)\b/iu.test(after) && n % 50 === 0 || AMOUNT_OF_FOOD.test(after)) && !isDose(t, m.index!, after) && !LIFTED.test(sentenceAt(t, m.index!)), dose: kind === 'weight' && isDose(t, m.index!, after), decimal: /[.,]\d$/.test(m[0].replace(/[.,]$/, '')), places: Number.isInteger(n) ? 0 : (/[.,](\d+)$/.exec(m[0].replace(/[.,]$/, ''))?.[1].length ?? 0), year, at: m.index! }];
  });
}
