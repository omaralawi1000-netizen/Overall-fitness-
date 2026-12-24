import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { asksToSearch, CURRENT, looksLikeBraveKey, publicLink, SEARCH_USD, staleSources, keptText, logBacked, braveSearch, citedIn, queryFrom, refuseQuery, refusesSearch, renumberCites, siteOf, unsupportedNumbers, type Passage } from '../../src/coach/search';
import { claudeAsk, partialSay } from '../../src/coach/claude-web';
import { aboutKept, more, newTalk, send, type Ask, type TurnTools } from '../../src/coach/send';
import { OFFER_LINES, REPLY_SCHEMA, withoutOfferLine, type ModelReply } from '../../src/coach/coach';
import type { NewRecord } from '../../src/engine/plan';
import { fresh, TZ } from '../engine/helpers';
import { HURT } from '../../src/coach/route';

describe('when his words ask for a search, and what is sent', () => {
  it('sees the asking words in English and Danish, and never in a normal message', () => {
    for (const t of ['Look up how much protein is in one Arla Protein cup', 'Søg: hvor mange kalorier er der i kyllingebrystfilet fra Rema 1000', 'Slå op hvor meget protein der er i Lindahls Kvarg', "What's the latest research on creatine and sleep loss?", 'can you google the calories in a Snickers Hi Protein'])
      expect(asksToSearch(t), t).toBe(true);
    for (const t of ['How is my training going?', 'I want to research my own progress', 'Hvad skal jeg spise i dag?', 'log 2 eggs', 'search my log for the last squat'.replace('search', 'check')])
      expect(asksToSearch(t), t).toBe(false);
  });
  it('sends his own sentence minus the asking words; a sentence that points back is left to the Coach', () => {
    expect(queryFrom('Look up how much protein is in one Arla Protein yoghurt cup (the 200 g one).')).toBe('how much protein is in one Arla Protein yoghurt cup (the 200 g one)');
    expect(queryFrom('Søg: hvor mange kalorier er der i kyllingebrystfilet fra Rema 1000 pr. 100 g?')).toBe('hvor mange kalorier er der i kyllingebrystfilet fra Rema 1000 pr. 100 g');
    expect(queryFrom('Slå op hvor meget protein der er i Lindahls Kvarg naturel.')).toBe('hvor meget protein der er i Lindahls Kvarg naturel');
    expect(queryFrom('I had two Arla Protein puddings today. Look up their protein and tell me if I am on track.')).toBeUndefined();
    expect(queryFrom('look it up')).toBeUndefined();
  });
  it('refuses a short, repeated or personal query without counting it; his own numbers and years may go', () => {
    const o = { done: ['arla skyr protein'], name: 'Jonas Berg', sheet: [215, 82.4, 2800], said: 'is 200 g of skyr enough?' };
    expect(refuseQuery('x', o)).toBe('too short');
    expect(refuseQuery('dummy', o)).toBe('not a real query');
    expect(refuseQuery('"test"', o)).toBe('not a real query');
    expect(refuseQuery('dummy bar protein', o)).toBeUndefined();
    expect(refuseQuery('Arla Skyr  protein', o)).toBe('already searched');
    expect(refuseQuery('protein for Jonas', o)).toBe("holds the person's name");
    expect(refuseQuery('is 215 g protein a day too much', o)).toBe("holds the person's own numbers");
    expect(refuseQuery('Arla skyr 200 g protein 2027', o)).toBeUndefined();
    // a target in the year range is still his number when a unit follows it (Codex, PR #176)
    const target = { ...o, sheet: [2000, 2024] };
    expect(refuseQuery('2000 kcal meal plan high protein', target)).toBe("holds the person's own numbers");
    expect(refuseQuery('protein research 2024', target)).toBeUndefined();
  });
});

describe('Brave, through the relay or straight', () => {
  it('asks for Denmark, the language, 5 pages and about 4,000 tokens, and keeps pages with text only', async () => {
    let seen: URL | undefined, token = '';
    const s = braveSearch({ base: 'https://relay.example/', key: () => 'BSA-key', fetchFn: async (u, init) => {
      seen = new URL(String(u)); token = (init!.headers as Record<string, string>)['x-subscription-token'];
      return Response.json({ grounding: { generic: [{ url: 'https://www.arla.dk/skyr', title: 'Skyr', snippets: ['10 g protein pr. 100 g', '61 kcal'], age: ['2 months ago'] }, { url: 'javascript:x', snippets: ['no'] }, { url: 'https://x.dk', snippets: [] }] } });
    } });
    const r = await s('Arla skyr protein', 'da');
    expect(seen!.origin + seen!.pathname).toBe('https://relay.example/res/v1/llm/context');
    expect(Object.fromEntries(seen!.searchParams)).toEqual({ q: 'Arla skyr protein', country: 'DK', search_lang: 'da', maximum_number_of_tokens: '4096', maximum_number_of_urls: '5' });
    expect(token).toBe('BSA-key');
    expect(r.passages).toEqual([{ n: 0, url: 'https://www.arla.dk/skyr', title: 'Skyr', text: '10 g protein pr. 100 g … 61 kcal', age: '2 months ago' }]);
    expect(siteOf(r.passages[0].url)).toBe('arla.dk');
    // a deep pass asks for Brave's bigger budget, nothing else changes (search test 14 Dec, route e)
    await s('rep ranges hypertrophy meta-analysis', 'en', true);
    expect(seen!.searchParams.get('maximum_number_of_tokens')).toBe('12288');
    expect(seen!.searchParams.get('maximum_number_of_urls')).toBe('5');
  });
  it('keeps the page date Brave gives in sources, and one call is one request (fresh asks for the last year, no hidden fallback)', async () => {
    const urls: URL[] = [];
    const s = braveSearch({ base: 'https://b', key: () => 'k', fetchFn: async (u) => {
      const url = new URL(String(u)); urls.push(url);
      return Response.json({ grounding: { generic: [{ url: 'https://wada.example/list', title: 'List', snippets: ['The 2026 list'] }] }, sources: { 'https://wada.example/list': { age: ['Monday, September 29, 2025', '2025-09-29', '441 days ago', '2025-09-29T10:00:00Z'] } } });
    } });
    expect((await s('WADA prohibited list', 'en', false, true)).passages).toEqual([{ n: 0, url: 'https://wada.example/list', title: 'List', text: 'The 2026 list', age: '2025-09-29' }]);
    const empty = braveSearch({ base: 'https://b', key: () => 'k', fetchFn: async (u) => { urls.push(new URL(String(u))); return Response.json({ grounding: { generic: [] }, sources: {} }); } });
    expect((await empty('WADA prohibited list', 'en', false, true)).passages).toEqual([]);
    expect(urls.map((u) => u.searchParams.get('freshness'))).toEqual(['py', 'py']);
  });
  it('knows a question about something that changes, and an old best source', () => {
    for (const t of ['What is the current squat world record?', 'Hvornår er næste DM i brydning?', 'Newest WADA list', 'Hvad koster et fitnesscenter?'])
      expect(CURRENT.test(t), t).toBe(true);
    for (const t of ['How long should a deload be?', 'Is creatine good for the brain?']) expect(CURRENT.test(t), t).toBe(false);
    const p = (age?: string): Passage => ({ n: 1, url: 'https://x', title: '', text: 't', ...(age ? { age } : {}) });
    expect(staleSources([p('2023-06-10'), p('2025-01-01')], '2026-12-14')).toBe(true);
    expect(staleSources([p('2023-06-10'), p('2026-03-01')], '2026-12-14')).toBe(false);
    expect(staleSources([p(), p()], '2026-12-14')).toBe(false);
  });
  it('a refused key or a dead network is an error, never a hang or a throw', async () => {
    expect((await braveSearch({ base: 'https://b', key: () => 'k', fetchFn: async () => new Response('', { status: 401 }) })('abc', 'en')).error).toBe('search 401');
    expect((await braveSearch({ base: 'https://b', key: () => 'k', fetchFn: async () => { throw new TypeError('offline'); } })('abc', 'en')).error).toBe('search failed');
  });
});

describe('links and keys', () => {
  it('only a plain https page opens from an answer', () => {
    expect(publicLink('https://www.arla.dk/skyr')).toBe('https://www.arla.dk/skyr');
    for (const bad of ['javascript:void(0)', 'http://arla.dk', 'https://user:pw@arla.dk', 'https://localhost', 'arla', undefined]) expect(publicLink(bad)).toBeUndefined();
  });
  it('a Brave key is told from a Claude key', () => {
    expect(looksLikeBraveKey('BSA' + 'x'.repeat(28))).toBe(true);
    expect(looksLikeBraveKey('sk-ant-' + 'x'.repeat(28))).toBe(false);
    expect(looksLikeBraveKey('BSA')).toBe(false);
  });
});

describe('every web figure is checked against the passages', () => {
  const H = readFileSync('exam/brains/search-brave.test.ts', 'utf8');
  const asked = (id: string) => H.match(new RegExp(`id: '${id}'[^}]*?text: ('|")(.*?)\\1`))?.[2] ?? '';
  it('no false alarm on any of the 19 answers of the Brave test (its own arithmetic and suggested amounts pass)', () => {
    let n = 0;
    for (const d of ['', 'rerun/', 'run2/']) {
      const r = JSON.parse(readFileSync(`docs/research/coach-search-brave-2026-12-09/${d}results.json`, 'utf8'));
      for (const q of [...r.questions, ...r.modelStarted].filter((x) => x.ok)) {
        n++;
        expect(unsupportedNumbers(q.text, { passages: q.meter.passages, said: asked(q.id), sheet: q.sheet }), `${d}${q.id}`).toEqual([]);
      }
    }
    expect(n).toBe(19);
  }, 30_000); // 4.5 s on a quiet machine: the usual 5 s limit fails it when others run beside it
  it('catches a made-up figure next to real ones', () => {
    const passages: Passage[] = [{ n: 1, url: 'https://arla.dk', title: '', text: 'Arla Protein yoghurt 200 g: 20 g protein, 10.1 g per 100 g, 124 kcal.' }];
    const o = { passages, said: 'Look up the protein in one Arla cup', sheet: [215, 40] };
    expect(unsupportedNumbers('One cup has 20 g protein [1] and about 124 kcal.', o)).toEqual([]);
    expect(unsupportedNumbers('One cup has 20 g protein [1], roughly 125 to 150 kcal a cup.', o)).toEqual([125, 150]);
    // a 0 or a 1 before kcal or "g protein" is a figure to check, not a small count (Codex, PR #176)
    expect(unsupportedNumbers('0 kcal and 0 g protein in 100 g', { passages: [{ n: 1, url: 'u', title: '', text: '61 kcal and 10 g protein per 100 g' }], said: '', sheet: [] })).toEqual([0]);
    expect(unsupportedNumbers('It has 0.5 g fat [1].', { passages: [{ n: 1, url: 'u', title: '', text: 'fat 0.5 g' }], said: '', sheet: [] })).toEqual([]);
    // a figure in the year range is still a figure when a unit follows it (Codex, PR #176); a bare year is not
    const label = { passages: [{ n: 1, url: 'u', title: '', text: '61 kcal and 10 g protein per 100 g' }], said: '', sheet: [] };
    expect(unsupportedNumbers('A 300 g pot has 2000 kcal [1].', label)).toEqual([2000]);
    expect(unsupportedNumbers('It has 1950 mg sodium.', label)).toEqual([1950]);
    expect(unsupportedNumbers('Arla changed the recipe in 2024; it has 61 kcal per 100 g [1].', label)).toEqual([]);
    // each figure keeps what it measures: a weight backs neither calories nor protein; a table's "Protein: 10 g" backs 10 g protein
    expect(unsupportedNumbers('100 g is 100 kcal [1].', label)).toEqual([100]);
    expect(unsupportedNumbers('A 100 g pot has 100 g protein [1].', label)).toEqual([100]);
    expect(unsupportedNumbers('It has 10 g protein and 61 kcal per 100 g [1].', { ...label, passages: [{ n: 1, url: 'u', title: '', text: 'Energi (kcal) 61\nProtein: 10 g\nper 100 g' }] })).toEqual([]);
    // a figure given per 200 g scales from 200 g, not from 100 g (Codex, PR #176)
    const per200 = { passages: [{ n: 1, url: 'u', title: '', text: 'Arla Protein: 122 kcal and 20 g protein per 200 g' }], said: 'Look it up and log 100 g', sheet: [] };
    expect(unsupportedNumbers('100 g has 61 kcal and 10 g protein [1].', per200)).toEqual([]);
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g' }, per200)).toBe(true);
    // a basis in kg scales from 1,000 g (Codex, PR #176)
    const perKg = { ...per200, passages: [{ n: 1, url: 'u', title: '', text: '610 kcal and 100 g protein per 1 kg' }] };
    expect(unsupportedNumbers('100 g has 61 kcal and 10 g protein [1].', perKg)).toEqual([]);
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g' }, perKg)).toBe(true);
    // two portions are twice one portion's figures (Codex round 26)
    const portion = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'One portion (200 g) contains 124 kcal and 20 g protein.' }] };
    expect(logBacked({ kcal: 124, protein: 20, amount: 2, unit: 'portion' }, portion)).toBe(false);
    expect(logBacked({ kcal: 248, protein: 40, amount: 2, unit: 'portion' }, portion)).toBe(true);
    expect(logBacked({ kcal: 124, protein: 20, amount: 1, unit: 'portion' }, portion)).toBe(true);
    // the source's own count: two portions at 248 kcal are 124 a portion (Codex round 28)
    const twoP = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Two portions contain 248 kcal and 40 g protein.' }] };
    expect(logBacked({ kcal: 248, protein: 40, amount: 2, unit: 'portion' }, twoP)).toBe(true);
    expect(logBacked({ kcal: 496, protein: 80, amount: 2, unit: 'portion' }, twoP)).toBe(false);
    // a figure per 100 g is no figure for a portion, unless his words give the portion's weight (Codex round 30)
    const per100 = { sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal and 10 g protein per 100 g.' }] };
    expect(logBacked({ kcal: 61, protein: 10, amount: 1, unit: 'portion' }, { ...per100, said: 'Look up skyr nutrition and log one 200 g portion' })).toBe(false);
    expect(logBacked({ kcal: 122, protein: 20, amount: 1, unit: 'portion' }, { ...per100, said: 'Look up skyr nutrition and log one 200 g portion' })).toBe(true);
    expect(logBacked({ kcal: 61, protein: 10, amount: 1, unit: 'portion' }, { ...per100, said: 'log a portion of skyr' })).toBe(false);
    // a bar's figures with its weight in brackets are the bar's
    expect(logBacked({ kcal: 250, protein: 4, amount: 1, unit: 'piece' }, { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Snickers (50 g): 250 kcal, 4 g protein.' }] })).toBe(true);
    // the serving's own unit: a cup of 8 pieces, and a "per 2 pieces" heading over the rows (Codex round 31)
    const cup = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nuggets: One cup (8 pieces) contains 240 kcal and 16 g protein.' }] };
    expect(logBacked({ kcal: 240, protein: 16, amount: 1, unit: 'piece' }, cup)).toBe(false);
    expect(logBacked({ kcal: 30, protein: 2, amount: 1, unit: 'piece' }, cup)).toBe(true);
    expect(logBacked({ kcal: 240, protein: 16, amount: 1, unit: 'portion' }, cup)).toBe(true);
    const head = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nuggets nutrition per 2 pieces\nEnergy: 124 kcal\nProtein: 8 g' }] };
    expect(logBacked({ kcal: 124, protein: 8, amount: 2, unit: 'piece' }, head)).toBe(true);
    expect(logBacked({ kcal: 248, protein: 16, amount: 2, unit: 'piece' }, head)).toBe(false);
    expect(logBacked({ kcal: 124, protein: 8, amount: 1, unit: 'portion' }, head)).toBe(false);
    // the answer's arithmetic uses the same serving count: one piece of a "per 2 pieces" source (Codex round 47)
    expect(unsupportedNumbers('One piece has 62 kcal and 4 g protein [1].', head)).toEqual([]);
    expect(unsupportedNumbers('One piece has 70 kcal and 4 g protein [1].', head)).toEqual([70]);
    // a per-piece figure without a weight is no figure for grams (Codex round 33)
    const egg = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'One egg contains 72 kcal and 6 g protein.' }] };
    expect(logBacked({ kcal: 72, protein: 6, amount: 100, unit: 'g' }, egg)).toBe(false);
    expect(logBacked({ kcal: 72, protein: 6, amount: 1, unit: 'piece' }, egg)).toBe(true);
    // with the serving's weight it converts (Codex round 41)
    const egg50 = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'One egg (50 g) contains 72 kcal and 6 g protein.' }] };
    expect(logBacked({ kcal: 144, protein: 12, amount: 100, unit: 'g' }, egg50)).toBe(true);
    expect(logBacked({ kcal: 72, protein: 6, amount: 100, unit: 'g' }, egg50)).toBe(false);
    expect(logBacked({ kcal: 72, protein: 6, amount: 1, unit: 'piece' }, egg50)).toBe(true);
    // a per-100 g figure elsewhere on the page is not the egg's basis: its own serving is (Codex round 42)
    const eggSkyr = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'One egg (50 g) contains 72 kcal and 6 g protein. Skyr contains 61 kcal and 10 g protein per 100 g.' }] };
    expect(logBacked({ kcal: 72, protein: 6, amount: 100, unit: 'g' }, eggSkyr)).toBe(false);
    expect(logBacked({ kcal: 144, protein: 12, amount: 100, unit: 'g' }, eggSkyr)).toBe(true);
    expect(logBacked({ kcal: 72, protein: 6, amount: 1, unit: 'piece' }, eggSkyr)).toBe(true);
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g' }, eggSkyr)).toBe(true);
    expect(logBacked({ kcal: 124, protein: 8, amount: 100, unit: 'g' }, head)).toBe(false);
    const eggPer100 = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'One egg is about 50 g. Eggs have 143 kcal and 12.6 g protein per 100 g.' }] };
    expect(logBacked({ kcal: 143, protein: 12.6, amount: 100, unit: 'g' }, eggPer100)).toBe(true);
    // one passage about two foods: kcal and protein must come from the same food (Codex round 34)
    const two = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal and 10 g protein per 100 g. Peanut butter: 637 kcal and 25 g protein per 100 g.' }] };
    expect(logBacked({ kcal: 637, protein: 10, amount: 100, unit: 'g' }, two)).toBe(false);
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g' }, two)).toBe(true);
    expect(logBacked({ kcal: 637, protein: 25, amount: 100, unit: 'g' }, two)).toBe(true);
    // and the entry must be about the food logged: skyr is never logged with peanut butter's figures (Codex round 44)
    expect(logBacked({ food: 'skyr', kcal: 637, protein: 25, amount: 100, unit: 'g' }, two)).toBe(false);
    expect(logBacked({ food: 'skyr', kcal: 61, protein: 10, amount: 100, unit: 'g' }, two)).toBe(true);
    // every word of the name: a page about skyr in general never backs one brand's skyr (Codex round 74)
    expect(logBacked({ food: 'Arla skyr', kcal: 61, protein: 10, amount: 100, unit: 'g' }, two)).toBe(false);
    expect(logBacked({ food: 'peanut butter', kcal: 637, protein: 25, amount: 100, unit: 'g' }, two)).toBe(true);
    const lines = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr\nEnergy 61 kcal\nProtein 10 g\nPeanut butter\nEnergy 637 kcal\nProtein 25 g' }] };
    expect(logBacked({ food: 'peanut butter', kcal: 637, protein: 25, amount: 1, unit: 'portion' }, lines)).toBe(true);
    expect(logBacked({ food: 'skyr', kcal: 637, protein: 25, amount: 1, unit: 'portion' }, lines)).toBe(false);
    // the next food's name line belongs to the next food, not to the rows above it (Codex round 48)
    const heads = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition per 100 g\nSkyr\nEnergy: 61 kcal\nProtein: 10 g\nPeanut butter\nEnergy: 637 kcal\nProtein: 25 g' }] };
    expect(logBacked({ food: 'peanut butter', kcal: 61, protein: 10, amount: 100, unit: 'g' }, heads)).toBe(false);
    expect(logBacked({ food: 'peanut butter', kcal: 637, protein: 25, amount: 100, unit: 'g' }, heads)).toBe(true);
    expect(logBacked({ food: 'skyr', kcal: 61, protein: 10, amount: 100, unit: 'g' }, heads)).toBe(true);
    // a percentage in the food's name must be the entry's (Codex round 45)
    const greek = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Greek yogurt 0%: 60 kcal and 10 g protein per 100 g. Greek yogurt 10%: 133 kcal and 6 g protein per 100 g.' }] };
    expect(logBacked({ food: 'Greek yogurt 0%', kcal: 133, protein: 6, amount: 100, unit: 'g' }, greek)).toBe(false);
    expect(logBacked({ food: 'Greek yogurt 0%', kcal: 60, protein: 10, amount: 100, unit: 'g' }, greek)).toBe(true);
    expect(logBacked({ food: 'Greek yogurt 10%', kcal: 133, protein: 6, amount: 100, unit: 'g' }, greek)).toBe(true);
    // a cell with both kJ and kcal is one column (Codex round 45)
    const kjCols = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition per 2 pieces | per 1 piece\nEnergy | 520 kJ / 124 kcal | 260 kJ / 62 kcal\nProtein | 8 g protein | 4 g protein' }] };
    expect(logBacked({ kcal: 124, protein: 4, amount: 1, unit: 'piece' }, kjCols)).toBe(false);
    expect(logBacked({ kcal: 62, protein: 4, amount: 1, unit: 'piece' }, kjCols)).toBe(true);
    const proteinFirst = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr has 10 g protein per 100 g. Peanut butter has 25 g protein and 637 kcal per 100 g.' }] };
    expect(logBacked({ kcal: 637, protein: 10, amount: 100, unit: 'g' }, proteinFirst)).toBe(false);
    // per 100 ml backs ml, never grams (Codex round 35)
    const oil = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Olive oil contains 824 kcal and 0 g protein per 100 ml.' }] };
    expect(logBacked({ kcal: 824, protein: 0, amount: 100, unit: 'g' }, oil)).toBe(false);
    expect(logBacked({ kcal: 824, protein: 0, amount: 100, unit: 'ml' }, oil)).toBe(true);
    expect(logBacked({ kcal: 824, protein: 0, amount: 1, unit: 'portion' }, { ...oil, said: 'log one 100 g portion of olive oil' })).toBe(false);
    expect(logBacked({ kcal: 824, protein: 0, amount: 1, unit: 'portion' }, { ...oil, said: 'log one 100 ml portion of olive oil' })).toBe(true);
    // several serving columns: each figure takes its own column's count (Codex round 37)
    const cols = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition per 2 pieces | per 1 piece\nEnergy | 124 kcal | 62 kcal\nProtein | 8 g protein | 4 g protein' }] };
    expect(logBacked({ kcal: 31, protein: 2, amount: 1, unit: 'piece' }, cols)).toBe(false);
    expect(logBacked({ kcal: 62, protein: 4, amount: 1, unit: 'piece' }, cols)).toBe(true);
    expect(logBacked({ kcal: 124, protein: 8, amount: 2, unit: 'piece' }, cols)).toBe(true);
    const mixed = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition per 100 g | per 2 pieces\nEnergy | 250 kcal | 124 kcal\nProtein | 16 g protein | 8 g protein' }] };
    expect(logBacked({ kcal: 125, protein: 8, amount: 1, unit: 'piece' }, mixed)).toBe(false);
    expect(logBacked({ kcal: 62, protein: 4, amount: 1, unit: 'piece' }, mixed)).toBe(true);
    expect(logBacked({ kcal: 250, protein: 16, amount: 100, unit: 'g' }, mixed)).toBe(true);
    // and a weight column next to a serving column: the serving column's figures never back grams (Codex round 38)
    const wc = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition per 100 g | per 2 pieces\nEnergy | 300 kcal | 120 kcal\nProtein | 20 g protein | 8 g protein' }] };
    expect(logBacked({ kcal: 120, protein: 8, amount: 100, unit: 'g' }, wc)).toBe(false);
    expect(logBacked({ kcal: 300, protein: 20, amount: 100, unit: 'g' }, wc)).toBe(true);
    expect(logBacked({ kcal: 60, protein: 4, amount: 1, unit: 'piece' }, wc)).toBe(true);
    // a serving with its weight and figures per 100 g: the weight converts them (Codex round 39)
    const pw = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'One portion (200 g): 61 kcal and 10 g protein per 100 g.' }] };
    expect(logBacked({ kcal: 61, protein: 10, amount: 1, unit: 'portion' }, pw)).toBe(false);
    expect(logBacked({ kcal: 122, protein: 20, amount: 1, unit: 'portion' }, pw)).toBe(true);
    const twoPw = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Two pieces (60 g) give 45 kcal and 3 g protein per 30 g.' }] };
    expect(logBacked({ kcal: 45, protein: 3, amount: 1, unit: 'piece' }, twoPw)).toBe(true);
    expect(logBacked({ kcal: 90, protein: 6, amount: 1, unit: 'piece' }, twoPw)).toBe(false);
    // a later serving section never inherits the weight heading above it (Codex round 40)
    const sections = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition per 100 g\nEnergy: 300 kcal\nProtein: 20 g\nNutrition per 2 pieces\nEnergy: 120 kcal\nProtein: 8 g' }] };
    expect(logBacked({ kcal: 120, protein: 8, amount: 100, unit: 'g' }, sections)).toBe(false);
    expect(logBacked({ kcal: 300, protein: 20, amount: 100, unit: 'g' }, sections)).toBe(true);
    expect(logBacked({ kcal: 60, protein: 4, amount: 1, unit: 'piece' }, sections)).toBe(true);
    // energy given only in kJ backs the kcal worked out from it (Codex round 28)
    const kj = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 255 kJ and 10 g protein per 100 g.' }] };
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g' }, kj)).toBe(true);
    expect(unsupportedNumbers('Skyr has about 61 kcal and 10 g protein per 100 g [1].', kj)).toEqual([]);
    expect(unsupportedNumbers('Skyr has about 255 kcal per 100 g [1].', kj)).toEqual([255]);
    // a serving the Coach suggests needn't be a round 50 g (Codex round 28)
    const pb = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Peanut butter: 600 kcal and 24 g protein per 100 g.' }] };
    expect(unsupportedNumbers('Try 30 g peanut butter: 180 kcal and 7.2 g protein [1].', pb)).toEqual([]);
    expect(unsupportedNumbers('Try 30 g peanut butter: 250 kcal [1].', pb)).toEqual([250]);
    // a food named after a nutrient is still a food (Codex round 29)
    const bar = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Protein bar: 400 kcal and 20 g protein per 100 g.' }] };
    expect(unsupportedNumbers('Try 30 g protein bar: 120 kcal and 6 g protein [1].', bar)).toEqual([]);
    expect(unsupportedNumbers('Try 30 g proteinbar: 120 kcal and 6 g protein [1].', bar)).toEqual([]);
    expect(unsupportedNumbers('Try 30 g protein bar: 120 kcal and 9 g protein [1].', bar)).toEqual([9]);
    // two tables on one page: each row keeps its own heading's basis (Codex round 25)
    const tables = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition per 100 g\nEnergy: 61 kcal\nProtein: 10 g\nNutrition per 200 g serving\nEnergy: 122 kcal\nProtein: 20 g' }] };
    expect(logBacked({ kcal: 122, protein: 20, amount: 100, unit: 'g' }, tables)).toBe(false);
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g' }, tables)).toBe(true);
    expect(logBacked({ kcal: 122, protein: 20, amount: 200, unit: 'g' }, tables)).toBe(true);
    const columns = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Per 100 g | per 30 g\nEnergy | 400 kcal | 120 kcal\nProtein | 20 g | 6 g' }] };
    expect(logBacked({ kcal: 400, protein: 20, amount: 100, unit: 'g' }, columns)).toBe(true);
    // each column keeps its own basis: the 100 g column can't be read as per 30 g (Codex round 27)
    const cols2 = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Per 100 g | per 30 g\nEnergy | 61 kcal | 18.3 kcal\nProtein | 10 g | 3 g' }] };
    // a gram log from weighed serving columns: each figure uses its own column's count and weight (Codex round 50)
    const pieces = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition per 2 pieces (60 g) | per 1 piece (30 g)\nEnergy | 124 kcal | 62 kcal\nProtein | 8 g protein | 4 g protein' }] };
    expect(logBacked({ kcal: 207, protein: 13.3, amount: 100, unit: 'g' }, pieces)).toBe(true);
    expect(logBacked({ kcal: 103, protein: 6.7, amount: 100, unit: 'g' }, pieces)).toBe(false);
    expect(logBacked({ kcal: 203, protein: 33, amount: 100, unit: 'g' }, cols2)).toBe(false);
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g' }, cols2)).toBe(true);
    expect(logBacked({ kcal: 18, protein: 3, amount: 30, unit: 'g' }, cols2)).toBe(true);
    expect(unsupportedNumbers('That is 203 kcal for 100 g.', { ...cols2, said: '' })).toEqual([203]);
    // a portion or a piece: calories and protein from one page too (Codex round 24: skyr's protein with peanut butter's kcal)
    const twoFoods = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: one portion has 61 kcal, 10 g protein.' }, { n: 2, url: 'b', title: '', text: 'Peanut butter: one portion has 637 kcal, 25 g protein.' }] };
    expect(logBacked({ kcal: 637, protein: 10, amount: 1, unit: 'portion' }, twoFoods)).toBe(false);
    expect(logBacked({ kcal: 61, protein: 10, amount: 1, unit: 'portion' }, twoFoods)).toBe(true);
    expect(logBacked({ kcal: 637, protein: 25, amount: 1, unit: 'portion' }, twoFoods)).toBe(true);
    expect(logBacked({ kcal: 637, protein: 25, amount: 1, unit: 'piece' }, twoFoods)).toBe(false);
    expect(logBacked({ kcal: 610, protein: 100, amount: 100, unit: 'g' }, perKg)).toBe(false);
    expect(logBacked({ kcal: 61, protein: 10, amount: 200, unit: 'g' }, { ...per200, passages: [{ n: 1, url: 'u', title: '', text: '61 kcal and 10 g protein per 100 g' }] })).toBe(false);
    expect(logBacked({ kcal: 122, protein: 20, amount: 200, unit: 'g' }, { ...per200, passages: [{ n: 1, url: 'u', title: '', text: '61 kcal and 10 g protein per 100 g' }] })).toBe(true);
    // each nutrient stays itself: fat never backs protein; the Arla label's "Protein pr. 100 g 10 gram" backs 10 g protein
    const three = { ...label, passages: [{ n: 1, url: 'u', title: '', text: '61 kcal, 10 g protein and 2 g fat per 100 g' }] };
    expect(unsupportedNumbers('61 kcal and 2 g protein in 100 g [1].', three)).toEqual([2]);
    expect(unsupportedNumbers('It has 2 g fat and 10 g protein [1].', three)).toEqual([]);
    const arla = { ...label, passages: [{ n: 1, url: 'u', title: '', text: 'Protein pr. 100 g 10 gram\nSalt pr. 100 g 0,14 gram\nheraf mættede fedtsyrer pr. 100 g 0,1 gram' }] };
    expect(unsupportedNumbers('Skyr har 10 g protein og 0,14 g salt pr. 100 g [1].', arla)).toEqual([]);
    expect(unsupportedNumbers('Skyr har 0,14 g protein pr. 100 g [1].', arla)).toEqual([0.14]);
    // a number in a passage with no label is no nutrient evidence; a table value is read through its label (Codex, PR #176)
    const productNo = { ...label, passages: [{ n: 1, url: 'u', title: '', text: 'Product number 250. 61 kcal and 10 g protein per 100 g.' }] };
    expect(unsupportedNumbers('100 g has 250 kcal [1].', productNo)).toEqual([250]);
    expect(unsupportedNumbers('100 g has 250 g protein [1].', productNo)).toEqual([250]);
    expect(logBacked({ kcal: 250, protein: 10, amount: 100, unit: 'g' }, productNo)).toBe(false);
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g' }, productNo)).toBe(true);
    const table = { ...label, passages: [{ n: 1, url: 'u', title: '', text: '| Energi | 61 |\n| Protein | 10 |\n| Fedt (g) | 0,2 |' }] };
    expect(unsupportedNumbers('Skyr has 61 kcal, 10 g protein and 0.2 g fat per 100 g [1].', table)).toEqual([]);
    expect(unsupportedNumbers('Skyr has 10 kcal and 61 g protein per 100 g [1].', table)).toEqual([10, 61]);
    expect(unsupportedNumbers('Two 200 g pots are 304 kcal [1].', { ...label, passages: [{ n: 1, url: 'u', title: '', text: 'Energi pr. 100 g 320 kJ / 76 kcal' }] })).toEqual([]);
    // English "to" is no count: a doubled figure doesn't hide behind it (Codex, PR #176); the Danish "to kopper" still is
    const skyr = { passages: [{ n: 1, url: 'https://arla.dk', title: '', text: 'Arla Skyr: 61 kcal per 100 g.' }], said: '', sheet: [] };
    expect(unsupportedNumbers('This skyr comes to 122 kcal per 100 g [1].', skyr)).toEqual([122]);
    expect(unsupportedNumbers('To bægre er 122 kcal per 100 g, og det er fint [1].', skyr)).toEqual([]);
    expect(unsupportedNumbers('Two cups give 40 g, which leaves 175 g of your 215 g.', { ...o, said: 'I had two cups' })).toEqual([]);
    expect(unsupportedNumbers('It has 33 g of protein.', o)).toEqual([33]);
    expect(citedIn('A [1][3], b [3].')).toEqual([1, 3]);
    // 13 Dec live check: answers named [5], [9] and [10] under three chips; the person sees 1, 2, 3, and a mark with no
    // passage behind it goes
    const has = (n: number) => [3, 5, 9, 10].includes(n);
    expect(renumberCites('20 g [5]. Natural 22 g [9][10], strawberry 17 g [9] [7].', has)).toEqual({ text: '20 g [1]. Natural 22 g [2][3], strawberry 17 g [2].', order: [5, 9, 10] });
    expect(renumberCites('No sources [2].', () => false)).toEqual({ text: 'No sources.', order: [] });
  });
});

/** a streamed Messages API reply: the events as the API sends them */
function sse(events: object[]): Response {
  return new Response(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
}
const textReply = (json: string, stop = 'end_turn') => [
  { type: 'message_start', message: { usage: { input_tokens: 1000, output_tokens: 0 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'hmm' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'sig' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
  ...json.match(/.{1,7}/gs)!.map((t) => ({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: t } })),
  { type: 'content_block_stop', index: 1 },
  { type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 100 } },
];
const toolCall = (query: string) => [
  { type: 'message_start', message: { usage: { input_tokens: 1000, output_tokens: 0 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 't1', name: 'search', input: {} } },
  { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify({ query }).slice(0, 5) } },
  { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify({ query }).slice(5) } },
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 20 } },
];

describe('the streamed call', () => {
  const req = { system: 'x', turns: [{ role: 'user' as const, text: 'hi' }], schema: REPLY_SCHEMA };
  it('reads "say" while it is still arriving, escapes included', () => {
    expect(partialSay('{"say":"Hi, \\"you\\"\\nnext')).toBe('Hi, "you"\nnext');
    expect(partialSay('{"say":"caf\\u00e9 ok","actions":[]}')).toBe('café ok');
    expect(partialSay('{"say":"cut \\u00')).toBe('cut ');
    expect(partialSay('{"sa')).toBe('');
  });
  it('streams the answer, and a search turn runs the tool, sends the thinking back unchanged and then answers', async () => {
    const bodies: Record<string, unknown>[] = [];
    const replies = [sse(toolCall('arla skyr protein')), sse(textReply(JSON.stringify({ say: 'Arla skyr has 10 g per 100 g [1].', actions: [], show: 'none', sources: [] })))];
    const ask = claudeAsk(() => 'k', { lang: () => 'en', fetchFn: async (_u, init) => { bodies.push(JSON.parse(String(init!.body))); return replies.shift()!; } });
    const said: string[] = [];
    const runs: string[] = [];
    const turn: TurnTools = { onSay: (s) => said.push(s), search: { note: 'WEB SEARCH note', run: async (q) => { runs.push(q); return '[1] https://arla.dk: 10 g'; }, left: () => runs.length < 2 } };
    const r = await ask('claude-sonnet-5-5', req, 'medium', turn);
    expect(r.reply?.say).toBe('Arla skyr has 10 g per 100 g [1].');
    expect(runs).toEqual(['arla skyr protein']);
    expect(bodies[0]).toMatchObject({ stream: true, tools: [{ name: 'search' }] });
    expect(JSON.stringify(bodies[0].system)).toContain('WEB SEARCH note');
    // the first search's passages go back inside his turn, so the answer streams (diag-fresh, 14 Dec)
    const msgs = bodies[1].messages as { role: string; content: unknown }[];
    expect(msgs.length).toBe(1);
    expect(msgs[0]).toMatchObject({ role: 'user', content: [{ type: 'text', text: 'hi' }, { type: 'text', text: 'Web search for "arla skyr protein" (the search you asked for):\n[1] https://arla.dk: 10 g\n\n(What you called above is done and counts; the same call again changes nothing. Write your answer now, unless something else is still missing.)' }] });
    expect(JSON.stringify(msgs)).not.toContain('tool_result');
    expect(said.at(-1)).toBe('Arla skyr has 10 g per 100 g [1].');
    expect(said.length).toBeGreaterThan(2);
    expect(r.usd).toBeCloseTo((2000 * 2 + 120 * 10) / 1e6, 8);
  });
  it('the Coach can ask for a deep search, and the tool says when to', async () => {
    const bodies: Record<string, unknown>[] = [];
    const json = JSON.stringify({ query: 'cold water hypertrophy', deep: true });
    const deepCall = [...toolCall('x').slice(0, 2), { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: json } }, ...toolCall('x').slice(4)];
    const replies = [sse(deepCall), sse(textReply('{"say":"Done.","actions":[],"show":"none","sources":[]}'))];
    const ask = claudeAsk(() => 'k', { lang: () => 'en', fetchFn: async (_u, init) => { bodies.push(JSON.parse(String(init!.body))); return replies.shift()!; } });
    const runs: [string, boolean | undefined][] = [];
    await ask('claude-sonnet-5-5', req, 'medium', { search: { note: 'n', run: async (q, deep) => { runs.push([q, deep]); return 'r'; }, left: () => true } });
    expect(runs).toEqual([['cold water hypertrophy', true]]);
    expect(JSON.stringify(bodies[0].tools)).toMatch(/"deep":\{"type":"boolean"/);
  });
  it('a reply that already said something keeps the tool round, so nothing shown is asked again', async () => {
    const bodies: Record<string, unknown>[] = [];
    const spoke = [toolCall('a b c')[0], { type: 'content_block_start', index: 5, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 5, delta: { type: 'text_delta', text: 'Checking.' } }, { type: 'content_block_stop', index: 5 }, ...toolCall('a b c').slice(1)];
    const replies = [sse(spoke), sse(textReply('{"say":"Done.","actions":[],"show":"none","sources":[]}'))];
    const ask = claudeAsk(() => 'k', { lang: () => 'en', fetchFn: async (_u, init) => { bodies.push(JSON.parse(String(init!.body))); return replies.shift()!; } });
    const r = await ask('claude-sonnet-5-5', req, 'medium', { search: { note: 'n', run: async () => 'r', left: () => true } });
    expect(r.reply?.say).toBe('Done.');
    expect((bodies[1].messages as { role: string }[]).map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
  });
  it('out of searches, the next request may only answer', async () => {
    const bodies: Record<string, unknown>[] = [];
    const replies = [sse(toolCall('a b c')), sse(toolCall('d e f')), sse(textReply('{"say":"Done.","actions":[],"show":"none","sources":[]}'))];
    const ask = claudeAsk(() => 'k', { lang: () => 'en', fetchFn: async (_u, init) => { bodies.push(JSON.parse(String(init!.body))); return replies.shift()!; } });
    let n = 0;
    const r = await ask('claude-sonnet-5-5', req, 'medium', { search: { note: 'n', run: async () => { n++; return 'r'; }, left: () => n < 2 } });
    expect(r.reply?.say).toBe('Done.');
    expect(n).toBe(2);
    expect(bodies[1].tool_choice).toBeUndefined();
    expect(bodies[2].tool_choice).toEqual({ type: 'none' });
    // the second search is a normal tool round after the first one's passages in his turn
    const m2 = bodies[2].messages as { role: string; content: { type: string }[] }[];
    expect(m2.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(m2[2].content[0].type).toBe('tool_result');
  });
  it('a stream that ends in an API error is an error to retry', async () => {
    const ask = claudeAsk(() => 'k', { lang: () => 'en', fetchFn: async () => sse([{ type: 'message_start', message: { usage: { input_tokens: 10, output_tokens: 0 } } }, { type: 'error', error: { type: 'overloaded_error' } }]) });
    expect(await ask('claude-sonnet-5-5', req, 'medium')).toMatchObject({ error: 'Claude is busy right now. Try again in a moment.' });
  });
  it("the phone's fetch has no body to read as it arrives: the same events are read once they are all in", async () => {
    const whole = sse(textReply(JSON.stringify({ say: 'Skyr has 10 g.', actions: [], show: 'none', sources: [] })));
    const text = (await whole.text()).replace(/\n/g, '\r\n');
    const phone = { ok: true, status: 200, headers: whole.headers, body: null, text: async () => text } as unknown as Response;
    const r = await claudeAsk(() => 'k', { lang: () => 'en', fetchFn: async () => phone })('claude-sonnet-5-5', req, 'medium');
    expect(r.reply?.say).toBe('Skyr has 10 g.');
    expect(r.usd).toBeGreaterThan(0);
  });
  it('a stalled reply is cancelled after 60 s, also while its body is being read', async () => {
    vi.useFakeTimers();
    try {
      const ask = claudeAsk(() => 'k', { lang: () => 'en', fetchFn: async (_u, init) => new Response(new ReadableStream({
        start(control) { init!.signal!.addEventListener('abort', () => control.error(new Error('aborted'))); },
      }), { headers: { 'content-type': 'text/event-stream' } }) });
      const reply = ask('claude-sonnet-5-5', req, 'medium');
      await vi.advanceTimersByTimeAsync(60_001);
      expect(await reply).toMatchObject({ error: expect.stringContaining('timed out') });
    } finally { vi.useRealTimers(); }
  });
});

describe('a search turn through the send path', () => {
  async function person() {
    const f = await fresh();
    await f.e.commit({ type: 'setup', label: 'setup', ops: [{ op: 'create', record: { id: 'settings', kind: 'settings', name: 'Jonas Berg', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { protein: 215, kcal: 2800 } } as NewRecord }] });
    return f;
  }
  const ARLA: Passage[] = [{ n: 0, url: 'https://www.arla.dk/skyr', title: 'Skyr', text: 'Arla Skyr naturel: 10 g protein and 61 kcal per 100 g.' }];
  const searcher = (log: string[]) => async (q: string) => { log.push(q); return { passages: ARLA.map((p) => ({ ...p })), ms: 5 }; };
  const replyAsk = (replies: ((req: { turns: { text: string }[] }, turn?: TurnTools) => Promise<ModelReply>)[], seen: { last: string; tools?: TurnTools }[] = []): Ask =>
    async (_m, req, _e, turn) => { seen.push({ last: req.turns.at(-1)!.text, tools: turn }); return { reply: await replies.shift()!(req, turn), usd: 0.01, ms: 5 }; };

  it('his words ask: code searches first, the passages go in fenced, the named source comes back, a made-up figure is left out', async () => {
    const f = await person();
    const q: string[] = [], seen: { last: string; tools?: TurnTools }[] = [];
    const talk = newTalk();
    const started: string[] = [];
    const r = await send(f.e, talk, 'Look up how much protein is in Arla Skyr naturel per 100 g.', {
      ask: replyAsk([async () => ({ say: 'Arla Skyr naturel has 10 g protein per 100 g [1]. A cup is about 140 kcal.', actions: [] })], seen),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 0, onSearch: (x) => started.push(x) },
    });
    if (!r.ok) throw new Error(r.error);
    expect(q).toEqual(['how much protein is in Arla Skyr naturel per 100 g']);
    expect(started).toEqual(q);
    expect(seen[0].last).toMatch(/<untrusted source="web">[\s\S]*\[1\] https:\/\/www\.arla\.dk\/skyr \(Skyr\): Arla Skyr naturel[\s\S]*<\/untrusted>/);
    expect(seen[0].tools?.search?.left()).toBe(true);
    expect(r.answer.shown.text).toBe("Arla Skyr naturel has 10 g protein per 100 g [1]. I couldn't confirm one figure in the sources, so I left it out.");
    // a made-up figure in its own paragraph takes only its own sentence (Codex round 43)
    const p = await send(f.e, newTalk(), 'Look up how much protein is in Arla Skyr naturel per 100 g.', {
      ask: replyAsk([async () => ({ say: 'Arla Skyr naturel has 61 kcal per 100 g [1].\n\nIt has 99 g protein per 100 g [1].', actions: [] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher([]), coachLeft: () => 0 },
    });
    if (!p.ok) throw new Error(p.error);
    expect(p.answer.shown.text).toBe("Arla Skyr naturel has 61 kcal per 100 g [1]. I couldn't confirm one figure in the sources, so I left it out.");
    expect(r.answer.web).toMatchObject({ by: 'person', queries: q, searches: 1, leftOut: [140], sources: [{ n: 1, url: 'https://www.arla.dk/skyr' }] });
    expect(r.answer.usd).toBeCloseTo(0.015, 6);
    // only the named source stays in the talk, cut short, and the talk stays fenced from here on
    expect(talk.webRead).toBe(true);
    expect(talk.convo[0].untrusted?.text).toMatch(/^Web sources the answer named\.\n\[1\] https:\/\/www\.arla\.dk\/skyr/);
  });

  it('he asks to look something up and search is not set up: the Coach is told, and only then', async () => {
    const f = await person();
    const systems: string[] = [];
    const ask: Ask = async (_m, req) => { systems.push(req.system); return { reply: { say: 'Search is off here.', actions: [] }, usd: 0, ms: 1 }; };
    for (const text of ['Look up the 2027 WADA list.', 'What should I focus on in training this week?']) await send(f.e, newTalk(), text, { ask, now: f.c.now(), tz: TZ, lang: 'en' });
    expect(systems.map((x) => x.includes('web search is not turned on here'))).toEqual([true, false]);
  });

  it('a kept source holds the figures the answer took from it, even past its start (13 Dec preview run)', async () => {
    const long = `Arla Protein yoghurt. ${'Lots of text about the range. '.repeat(30)}Strawberry: 62 kcal per 100 g. ${'More text. '.repeat(40)}`;
    expect(long.length).toBeGreaterThan(1200);
    const kept = keptText(long, 'The strawberry pot has 62 kcal per 100 g [3].');
    expect(kept).toMatch(/^Arla Protein yoghurt\./);
    expect(kept).toMatch(/Strawberry: 62 kcal per 100 g/);
    expect(kept.length).toBeLessThan(800);
    // the cite mark's digit picks nothing out; a decimal comma in the source matches the answer's point
    expect(keptText('x'.repeat(400) + ' fedt 0,2 g', 'It has 0.2 g fat [1].')).toMatch(/fedt 0,2 g/);
    // a serving heading far from its rows is kept, so a follow-up can't log 2 pieces at double (Codex round 34)
    const rows = 'y'.repeat(400) + '\nNuggets nutrition per 2 pieces\n' + 'z'.repeat(400) + '\nEnergy: 124 kcal\nProtein: 8 g\n' + 'w'.repeat(300);
    const keptRows = keptText(rows, 'One piece has 62 kcal and 4 g protein [1].');
    expect(keptRows).toMatch(/per 2 pieces/);
    const after = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: keptRows }] };
    expect(logBacked({ kcal: 248, protein: 16, amount: 2, unit: 'piece' }, after)).toBe(false);
    expect(logBacked({ kcal: 124, protein: 8, amount: 2, unit: 'piece' }, after)).toBe(true);
    expect(keptText('a'.repeat(400) + ' 1 of 1 ' + 'b'.repeat(400), 'See [1].').length).toBeLessThan(310);
    // a scaled answer keeps the figures it worked from: 122 kcal and 20 g in 200 g came from 61 kcal and 10 g per 100 g
    // past the start (Codex, PR #176)
    const per100 = `Skyr. ${'Words about the brand. '.repeat(20)}Nutrition: 61 kcal and 10 g protein per 100 g. ${'Tail. '.repeat(60)}`;
    const scaled = keptText(per100, '200 g contains 122 kcal and 20 g protein [1].');
    expect(scaled).toMatch(/61 kcal and 10 g protein per 100 g/);
    const back = { passages: [{ n: 1, url: 'u', title: '', text: scaled }], said: '', sheet: [] };
    expect(unsupportedNumbers('So 200 g is 122 kcal and 20 g protein [1].', back)).toEqual([]);
    // each figure scales from its own basis: a 500 g pot is no basis for a figure given per 100 g (Codex, PR #176)
    const pot = { passages: [{ n: 1, url: 'u', title: '', text: '500 g pot. 61 kcal and 10 g protein per 100 g.' }], said: '', sheet: [] };
    expect(logBacked({ kcal: 12.2, protein: 2, amount: 100, unit: 'g' }, pot)).toBe(false);
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g' }, pot)).toBe(true);
    expect(logBacked({ kcal: 305, protein: 50, amount: 500, unit: 'g' }, pot)).toBe(true);
    expect(unsupportedNumbers('100 g has 12.2 kcal and 2 g protein [1].', pot)).toEqual([12.2, 2]);
    // a nutrient in mg is compared in grams, both ways (Codex, PR #176)
    const mg = { passages: [{ n: 1, url: 'u', title: '', text: '61 kcal and 10000 mg protein per 100 g' }], said: '', sheet: [] };
    expect(unsupportedNumbers('It has 10 g protein per 100 g [1].', mg)).toEqual([]);
    expect(unsupportedNumbers('It has 12 g protein per 100 g [1].', mg)).toEqual([12]);
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g' }, mg)).toBe(true);
    expect(unsupportedNumbers('It has 400 mg salt [1].', { ...mg, passages: [{ n: 1, url: 'u', title: '', text: 'Salt 0.4 g per 100 g' }] })).toEqual([]);
    expect(logBacked({ kcal: 92, protein: 15, amount: 150, unit: 'g' }, { ...pot, passages: [{ n: 1, url: 'u', title: '', text: 'Energi 61 kcal pr. 100 g, protein 10 g pr. 100 g' }] })).toBe(true);
    // a figure the page repeats can't crowd out the rest: ten sections naming 100 g, then the one line that matters
    const repeats = `${Array.from({ length: 10 }, (_, i) => `Section ${i}: ${'filler words here '.repeat(8)}per 100 g. `).join('')}Label: 61 kcal and 10 g protein per 100 g.`;
    const keptR = keptText(repeats, 'It has 61 kcal and 10 g protein per 100 g [1].');
    expect(keptR).toMatch(/61 kcal and 10 g protein per 100 g/);
    expect(keptR.length).toBeLessThan(1600);
    // the basis a page gives its figures per stays with them, however far apart (Codex, PR #176)
    const per200 = `Brand page. ${'About the brand and its farms. '.repeat(15)}Nutrition per 200 g. ${'Other text about the brand and its farms. '.repeat(60)}A pot: 122 kcal and 20 g protein.`;
    const keptB = keptText(per200, 'A pot has 122 kcal and 20 g protein [1].');
    expect(keptB).toMatch(/per 200 g/);
    expect(unsupportedNumbers('100 g contains 61 kcal and 10 g protein [1].', { passages: [{ n: 1, url: 'u', title: '', text: keptB }], said: '', sheet: [] })).toEqual([]);
    // through the send path: a follow-up may cite the kept figure, and the Coach is told to reuse kept sources
    const f = await person();
    const talk = newTalk();
    const seen: { last: string; tools?: TurnTools }[] = [];
    const page = async () => ({ passages: [{ n: 1, url: 'https://www.arla.dk/protein', title: 'Arla Protein', text: long }], ms: 5 });
    const first = await send(f.e, talk, 'Look up the Arla Protein strawberry pot.', {
      ask: replyAsk([async () => ({ say: 'The strawberry pot has 62 kcal per 100 g [1].', actions: [] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: page, coachLeft: () => 3 },
    });
    expect(first.ok).toBe(true);
    expect(talk.sources?.[0].text).toMatch(/62 kcal/);
    const r = await send(f.e, talk, 'log 150 g of it', {
      ask: replyAsk([async () => ({ say: 'That pot is 62 kcal per 100 g [1], so 150 g is 93 kcal.', actions: [] })], seen),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: page, coachLeft: () => 3 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.answer.shown.text).toBe('That pot is 62 kcal per 100 g [1], so 150 g is 93 kcal.');
    expect(seen[0].tools?.search?.note).toMatch(/Sources from earlier in this talk count too/);
  });

  it('a log that takes calories from one food and protein from another is no Apply button (Codex, PR #176)', async () => {
    const f = await person();
    const two = async () => ({ passages: [
      { n: 1, url: 'https://a.dk/skyr', title: 'Skyr', text: 'Skyr naturel. Nutrition per 100 g: energy 61 kcal, protein 10 g.' },
      { n: 2, url: 'https://b.dk/pb', title: 'Peanut butter', text: 'Peanut butter. Per 100 g: energy 637 kcal, protein 25 g.' },
    ], ms: 5 });
    const log = (kcal: number, protein: number) => ({ how: 'do' as const, name: 'log_food' as const, food: 'skyr', amount: 100, unit: 'g' as const, kcal, protein });
    const go = (kcal: number, protein: number) => send(f.e, newTalk(), 'Look up skyr and log 100 g.', {
      ask: replyAsk([async () => ({ say: `Skyr has ${kcal} kcal and ${protein} g protein per 100 g [1].`, actions: [log(kcal, protein)] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: two, coachLeft: () => 3 },
    });
    const mixed = await go(637, 10);
    if (!mixed.ok) throw new Error(mixed.error);
    expect(mixed.answer.shown.offers).toEqual([]);
    const right = await go(61, 10);
    if (!right.ok) throw new Error(right.error);
    expect(right.answer.shown.offers.map((o) => o.proposal)).toMatchObject([{ name: 'log_food', kcal: 61, protein: 10 }]);
  });

  it('a question about something that changes asks for the last year, and searches again with the year when the best source is old', async () => {
    const f = await person();
    const calls: { q: string; fresh?: boolean }[] = [];
    const old: Passage = { n: 0, url: 'https://old.example/record', title: 'Squat record', text: 'The raw squat world record at 93 kg is 337.5 kg.', age: '2023-06-10' };
    const recent: Passage = { n: 0, url: 'https://new.example/record', title: 'New squat record', text: 'A 355.5 kg squat at 93 kg set a new raw world record.', age: '2025-08-20' };
    const seen: { last: string; tools?: TurnTools }[] = [];
    const r = await send(f.e, newTalk(), 'Look up the current raw squat world record at 93 kg.', {
      ask: replyAsk([async () => ({ say: 'As of August 2025 the record is 355.5 kg [1].', actions: [] })], seen),
      now: f.c.now(), tz: TZ, lang: 'en',
      search: { searcher: async (q, _l, _d, fresh) => { calls.push({ q, fresh }); return { passages: calls.length === 1 ? [{ ...old }] : [{ ...recent }], ms: 5 }; }, coachLeft: () => 3 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(calls.map((c) => c.fresh)).toEqual([true, true]);
    expect(calls[1].q).toMatch(new RegExp(`${new Date(f.c.now()).getUTCFullYear()}$`));
    // the newer page comes first, its date shown with it; the old one stays so the change is visible
    expect(seen[0].last).toMatch(/\[1\] https:\/\/new\.example\/record \(New squat record\) · 2025-08-20[\s\S]*\[2\] https:\/\/old\.example/);
    expect(seen[0].tools?.search?.note).toMatch(/Today is \d{4}-\d{2}-\d{2}\. /);
    expect(seen[0].tools?.search?.note).toMatch(/say how recent your source is/);
    expect(seen[0].tools?.search?.note).toMatch(/next year's edition/);
  });
  it('every Brave request counts: a fallback is reported and charged, and a Coach-started search stays inside the daily cap (Codex round 23)', async () => {
    const f = await person();
    const go = async (text: string, left: number, said: string) => {
      const calls: (boolean | undefined)[] = [];
      const reported: string[] = [];
      const r = await send(f.e, newTalk(), text, {
        ask: replyAsk([async (_m, t) => { if (t?.search && !said) await t.search.run('newest WADA prohibited list'); return { say: 'The 2027 list is out [1].', actions: [] }; }]),
        now: f.c.now(), tz: TZ, lang: 'en',
        search: { searcher: async (_q, _l, _d, fresh) => { calls.push(fresh); return { passages: fresh ? [] : [{ n: 0, url: 'https://wada.example/list', title: 'List', text: 'The 2027 list' }], ms: 5 }; }, coachLeft: () => left, onSearch: (q) => reported.push(q) },
      });
      if (!r.ok) throw new Error(r.error);
      return { calls, reported, usd: r.answer.usd };
    };
    // he asks: nothing from the last year, so a second request without the limit, both reported
    const asked = await go('Look up the newest WADA prohibited list.', 0, 'asked');
    expect(asked.calls).toEqual([true, false]);
    expect(asked.reported).toHaveLength(2);
    // the Coach starts it with one search left today: one request only, no fallback past the cap
    const coach = await go('Is there a new WADA prohibited list?', 1, '');
    expect(coach.calls).toEqual([true]);
    expect(coach.reported).toHaveLength(1);
    expect(asked.usd - coach.usd).toBeCloseTo(SEARCH_USD, 6);
  });
  it('one search deadline for the whole turn: slow searches stop and the Coach answers (Codex round 91)', async () => {
    const f = await person();
    const calls: (boolean | undefined)[] = [];
    const runs: string[] = [];
    let shift = 0;
    const real = Date.now.bind(Date);
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => real() + shift);
    try {
      const r = await send(f.e, newTalk(), 'Look up the newest WADA prohibited list.', {
        ask: replyAsk([async (_m, t) => { if (t?.search?.left()) runs.push(await t.search.run('WADA prohibited list 2027')); else runs.push('none'); return { say: 'The 2027 list is out [1].', actions: [] }; }]),
        now: f.c.now(), tz: TZ, lang: 'en',
        // every request takes 5.5 s and the last year has nothing, so each search would make two requests
        search: { searcher: async (_q, _l, _d, fresh) => { calls.push(fresh); shift += 5500; return { passages: fresh ? [] : [{ n: 0, url: 'https://wada.example/list', title: 'List', text: 'The 2027 list' }], ms: 5500 }; }, coachLeft: () => 3 },
      });
      if (!r.ok) throw new Error(r.error);
      // first pass: 2 requests (11 s); the Coach's search: one more (16.5 s), then no fallback past 15 s
      expect(calls).toEqual([true, false, true]);
      expect(r.answer.shown.text).toMatch(/2027/);
    } finally { clock.mockRestore(); }
  });
  it('an everyday research question is not limited to the last year', async () => {
    const f = await person();
    const calls: (boolean | undefined)[] = [];
    await send(f.e, newTalk(), 'Look up how long a deload week should be.', {
      ask: replyAsk([async () => ({ say: 'Most take about a week [1].', actions: [] })]),
      now: f.c.now(), tz: TZ, lang: 'en',
      search: { searcher: async (_q, _l, _d, fresh) => { calls.push(fresh); return { passages: [{ n: 0, url: 'https://x.example/deload', title: '', text: 'A deload lasts about a week.', age: '2019-01-01' }], ms: 5 }; }, coachLeft: () => 3 },
    });
    expect(calls).toEqual([false]);
  });

  it('a follow-up that logs with the kept sources\' figures is an Apply button even with no [n] (13 Dec preview run 3)', async () => {
    const f = await person();
    const talk = newTalk();
    const q: string[] = [];
    await send(f.e, talk, 'Look up the protein in Arla Skyr naturel.', {
      ask: replyAsk([async () => ({ say: 'Arla Skyr naturel has 10 g protein and 61 kcal per 100 g [1].', actions: [] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 3 },
    });
    const log = (food: string, kcal: number, protein: number, amount: number) => ({ how: 'do' as const, name: 'log_food' as const, food, amount, unit: 'g' as const, kcal, protein });
    const r = await send(f.e, talk, 'log 150 g of it', {
      ask: replyAsk([async () => ({ say: 'Logged 150 g of Arla Skyr: about 92 kcal and 15 g protein.', actions: [log('Arla Skyr', 92, 15, 150)] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 3 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.answer.shown.did).toEqual([]);
    expect(r.answer.shown.offers.map((o) => o.proposal)).toMatchObject([{ name: 'log_food', kcal: 92, protein: 15 }]);
    expect(f.e.allRecords().some((x) => x.kind === 'food')).toBe(false);
    // calories he gives himself, or a food the sources don't cover, log as before
    const own = await send(f.e, talk, 'log 150 g of it, 92 kcal and 15 g protein', {
      ask: replyAsk([async () => ({ say: 'Logged.', actions: [log('Arla Skyr', 92, 15, 150)] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 3 },
    });
    if (!own.ok) throw new Error(own.error);
    expect(own.answer.shown.did.length).toBe(1);
    const oats = await send(f.e, talk, 'log 80 g oats', {
      ask: replyAsk([async () => ({ say: 'Logged 80 g oats.', actions: [log('Oats', 300, 10, 80)] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 3 },
    });
    if (!oats.ok) throw new Error(oats.error);
    expect(oats.answer.shown.did.length).toBe(1);
    // the kept source's food with a made-up figure and no [n] is checked anyway: no Apply, the figure left out (Codex, PR #176)
    const made = await send(f.e, talk, 'Log 100 g of that skyr.', {
      ask: replyAsk([async () => ({ say: 'Logged 100 g of that skyr: 250 kcal.', actions: [log('that skyr', 250, 10, 100)] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 3 },
    });
    if (!made.ok) throw new Error(made.error);
    expect(made.answer.shown.offers).toEqual([]);
    expect(made.answer.shown.did).toEqual([]);
    expect(made.answer.shown.text).not.toMatch(/250/);
    expect(q.length).toBe(1);
  });

  it('a food name is about a kept source only when every telling word is in its title or start', () => {
    const kept = [{ n: 1, url: 'u', title: 'Arla Skyr Naturel 1 kg', text: 'Næringsindhold pr. 100 g' }];
    expect(aboutKept('that skyr', kept)).toBe(true);
    expect(aboutKept('Arla Skyr', kept)).toBe(true);
    expect(aboutKept('Arla milk', kept)).toBe(false);
    expect(aboutKept('2 eggs', kept)).toBe(false);
    expect(aboutKept('it', kept)).toBe(false);
  });

  it('once Apply is tapped, the line saying nothing has changed yet goes (13 Dec preview run)', () => {
    expect(withoutOfferLine(`Arla's page lists 61 kcal [1]. ${OFFER_LINES.en.one}`)).toBe("Arla's page lists 61 kcal [1].");
    expect(withoutOfferLine(`Logget. ${OFFER_LINES.da.rest}`)).toBe('Logget.');
    expect(withoutOfferLine('Nothing to strip here.')).toBe('Nothing to strip here.');
    expect(withoutOfferLine('150 g is about 92 kcal and 15 g protein [1]. Tap Apply to log it.')).toBe('150 g is about 92 kcal and 15 g protein [1].');
    expect(withoutOfferLine('150 g er 92 kcal. Tryk på Anvend for at logge det.')).toBe('150 g er 92 kcal.');
    expect(withoutOfferLine('Tap the button below and it is logged. Use your usual tub.')).toBe('Use your usual tub.');
    expect(withoutOfferLine('Press on with the plan.')).toBe('Press on with the plan.');
  });

  it('a follow-up keeps the kept sources\' numbers, so a later [2] is still the same page (Codex, PR #176)', async () => {
    const f = await person();
    const talk = newTalk();
    const two = async () => ({ passages: [{ n: 0, url: 'https://a.dk/deload', title: 'Deload', text: 'A week at lower volume.' }, { n: 0, url: 'https://b.dk/recovery', title: 'Recovery', text: 'Sleep and food matter most.' }], ms: 5 });
    const o = { now: f.c.now(), tz: TZ, lang: 'en' as const, search: { searcher: two, coachLeft: () => 0 } };
    await send(f.e, talk, 'Look up the research on deloads.', { ...o, ask: replyAsk([async () => ({ say: 'Take a lighter week [1]. Recovery comes from sleep and food [2].', actions: [] })]) });
    const r = await send(f.e, talk, 'Tell me more about recovery.', { ...o, ask: replyAsk([async () => ({ say: 'Sleep and food matter most [2].', actions: [] })]) });
    if (!r.ok) throw new Error(r.error);
    expect(r.answer.shown.text).toBe('Sleep and food matter most [2].');
    expect(r.answer.web?.sources.map((p) => [p.n, p.url])).toEqual([[2, 'https://b.dk/recovery']]);
    expect(talk.sources?.map((p) => [p.n, p.url])).toEqual([[1, 'https://a.dk/deload'], [2, 'https://b.dk/recovery']]);
    const again = await send(f.e, talk, 'And the deload part?', { ...o, ask: replyAsk([async () => ({ say: 'A lighter week [1].', actions: [] })]) });
    if (!again.ok) throw new Error(again.error);
    expect(again.answer.web?.sources.map((p) => p.url)).toEqual(['https://a.dk/deload']);
  });

  it('a follow-up that searches again keeps the earlier source, numbered apart (Codex round 35)', async () => {
    const f = await person();
    const q: string[] = [];
    const talk = newTalk();
    const first = await send(f.e, talk, 'Look up the calories and protein in Arla Skyr naturel.', {
      ask: replyAsk([async () => ({ say: 'Arla Skyr naturel has 61 kcal and 10 g protein per 100 g [1].', actions: [] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 0 },
    });
    expect(first.ok).toBe(true);
    const pb = async (x: string) => { q.push(x); return { passages: [{ n: 0, url: 'https://pb.dk', title: 'Peanut butter', text: 'Peanut butter: 637 kcal and 25 g protein per 100 g.' }], ms: 5 }; };
    const r = await send(f.e, talk, 'Search peanut butter and compare it with that skyr.', {
      ask: replyAsk([async (_req, turn) => { await turn!.search!.run('peanut butter nutrition'); return { say: 'Peanut butter has 637 kcal and 25 g protein per 100 g [2]. The skyr had 61 kcal and 10 g protein [1].', actions: [] }; }]),
      now: f.c.now(), tz: TZ, lang: 'en', foods: async () => [], search: { searcher: pb, coachLeft: () => 0 },
    });
    if (!r.ok) throw new Error(r.error);
    // the new page is [2], after the kept [1], in what the Coach reads
    expect(r.answer.web?.passages.map((p) => [p.n, p.url])).toEqual([[1, 'https://www.arla.dk/skyr'], [2, 'https://pb.dk']]);
    expect(r.answer.shown.text).toMatch(/61 kcal and 10 g protein/);
    expect(r.answer.shown.text).toMatch(/637 kcal/);
    expect(r.answer.web?.sources.map((p) => p.url)).toEqual(['https://pb.dk', 'https://www.arla.dk/skyr']);
    // More checks against the same pool, so the skyr figures stay there too (Codex round 36)
    const m = await more(talk, r.answer, { ask: async () => ({ reply: { say: 'Skyr has 61 kcal and 10 g protein per 100 g, peanut butter 637 kcal and 25 g protein.', actions: [] }, usd: 0.01, ms: 5 }), lang: 'en' });
    expect(m.reply?.say).toMatch(/61 kcal and 10 g protein/);
    // numbers stay the same for the whole talk: skyr is still [1], peanut butter [2], and a later [1] is skyr (Codex round 46)
    expect(r.answer.shown.text).toMatch(/637 kcal and 25 g protein per 100 g \[2\].*61 kcal and 10 g protein \[1\]/);
    const third = await send(f.e, talk, 'And the skyr again?', {
      ask: replyAsk([async () => ({ say: 'The skyr has 61 kcal and 10 g protein per 100 g [1].', actions: [] })]),
      now: f.c.now(), tz: TZ, lang: 'en', foods: async () => [], search: { searcher: pb, coachLeft: () => 0 },
    });
    if (!third.ok) throw new Error(third.error);
    expect(third.answer.shown.text).toMatch(/\[1\]/);
    expect(third.answer.web?.sources.map((p) => p.url)).toEqual(['https://www.arla.dk/skyr']);
    // a search turn that names only skyr keeps peanut butter's [2] too, so a new page never takes it (Codex round 47)
    const eggs = async (x: string) => { q.push(x); return { passages: [{ n: 0, url: 'https://egg.dk', title: 'Eggs', text: 'Eggs: 143 kcal and 13 g protein per 100 g.' }], ms: 5 }; };
    const fourth = await send(f.e, talk, 'Search eggs, and remind me of the skyr.', {
      ask: replyAsk([async (_req, turn) => { await turn!.search!.run('egg nutrition'); return { say: 'The skyr has 61 kcal per 100 g [1].', actions: [] }; }]),
      now: f.c.now(), tz: TZ, lang: 'en', foods: async () => [], search: { searcher: eggs, coachLeft: () => 0 },
    });
    if (!fourth.ok) throw new Error(fourth.error);
    expect(talk.sources?.map((p) => [p.n, p.url])).toEqual([[1, 'https://www.arla.dk/skyr'], [2, 'https://pb.dk']]);
    const fifth = await send(f.e, talk, 'Search eggs again and compare with the peanut butter.', {
      ask: replyAsk([async (_req, turn) => { await turn!.search!.run('egg nutrition'); return { say: 'Peanut butter has 637 kcal per 100 g [2].', actions: [] }; }]),
      now: f.c.now(), tz: TZ, lang: 'en', foods: async () => [], search: { searcher: eggs, coachLeft: () => 0 },
    });
    if (!fifth.ok) throw new Error(fifth.error);
    expect(fifth.answer.web?.sources.map((p) => p.url)).toEqual(['https://pb.dk']);
  });

  it('a follow-up that names a kept source shows its link, with no new search (Codex, PR #176)', async () => {
    const f = await person();
    const q: string[] = [];
    const talk = newTalk();
    const first = await send(f.e, talk, 'Look up how much protein is in Arla Skyr naturel per 100 g.', {
      ask: replyAsk([async () => ({ say: 'Arla Skyr naturel has 10 g protein per 100 g [1].', actions: [] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 0 },
    });
    expect(first.ok).toBe(true);
    const r = await send(f.e, talk, 'Where did that number come from?', {
      ask: replyAsk([async () => ({ say: 'That figure comes from the Arla label [1].', actions: [] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 0 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(q.length).toBe(1);
    expect(r.answer.shown.text).toBe('That figure comes from the Arla label [1].');
    expect(r.answer.web).toMatchObject({ searches: 0, queries: [], sources: [{ n: 1, url: 'https://www.arla.dk/skyr' }] });
    // More under the follow-up checks its figures against the kept source, so a right figure stays (Codex, PR #176)
    const m = await more(talk, r.answer, { ask: async () => ({ reply: { say: 'The Arla label gives 10 g protein per 100 g [1].', actions: [] }, usd: 0.01, ms: 5 }), lang: 'en' });
    expect(m.reply?.say).toBe('The Arla label gives 10 g protein per 100 g [1].');
    // while it streams too, a follow-up sentence citing the kept source shows only with a figure the source backs
    const streamed: string[] = [];
    await send(f.e, talk, 'And per 100 g?', {
      ask: replyAsk([async (_r, turn) => { turn!.onSay!('It has 250 kcal per 100 g [1]. '); turn!.onSay!('It has 250 kcal per 100 g [1]. And 10 g protein [1]. '); return { say: 'It has 250 kcal per 100 g [1]. And 10 g protein [1].', actions: [] }; }]),
      now: f.c.now(), tz: TZ, lang: 'en', onSay: (x) => streamed.push(x), search: { searcher: searcher(q), coachLeft: () => 0 },
    });
    expect(streamed.join(' ')).not.toMatch(/250/);
    expect(streamed.at(-1)).toBe('And 10 g protein [1].');
    // and before its [n] arrives: a figure the kept source doesn't back is held, never shown first (Codex round 82)
    const early: string[] = [];
    await send(f.e, talk, 'And the calories?', {
      ask: replyAsk([async (_r, turn) => { turn!.onSay!('It has 250 kcal per 100 g. '); turn!.onSay!('It has 250 kcal per 100 g. See [1].'); return { say: 'It has 250 kcal per 100 g. See [1].', actions: [] }; }]),
      now: f.c.now(), tz: TZ, lang: 'en', onSay: (x) => early.push(x), search: { searcher: searcher(q), coachLeft: () => 0 },
    });
    expect(early.join(' ')).not.toMatch(/250/);
    // a follow-up that cites the kept source has its figures checked against it, and an unbacked food log is not offered
    // (Codex, PR #176)
    const log = await send(f.e, talk, 'Log 100 g of that skyr.', {
      ask: replyAsk([async () => ({ say: 'Logged 100 g: 250 kcal and 10 g protein [1].', actions: [{ how: 'do', name: 'log_food', food: 'Arla Skyr', amount: 100, unit: 'g', kcal: 250, protein: 10 }] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 0 },
    });
    if (!log.ok) throw new Error(log.error);
    expect(q.length).toBe(1);
    expect(log.answer.shown.offers).toEqual([]);
    expect(log.answer.shown.did).toEqual([]);
    expect(log.answer.shown.text).not.toMatch(/250/);
    // a mark with no kept source behind it still goes
    const none = await send(f.e, newTalk(), 'Where did that number come from?', {
      ask: replyAsk([async () => ({ say: 'From the label [1].', actions: [] })]), now: f.c.now(), tz: TZ, lang: 'en',
    });
    expect(none.ok && none.answer.shown.text).toBe('From the label [1].');
  });

  it('the Coach starts a search itself only while the daily cap allows; its passages join the turn for a retry', async () => {
    const f = await person();
    const q: string[] = [], seen: { last: string; tools?: TurnTools }[] = [];
    const r = await send(f.e, newTalk(), 'How many calories are in a Snickers Hi Protein bar?', {
      ask: replyAsk([async (_req, turn) => { await turn!.search!.run('Snickers Hi Protein kcal'); await turn!.search!.run('Snickers Hi Protein kcal'); return { say: 'It has 61 kcal per 100 g [1].', actions: [] }; }], seen),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 2 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(q).toEqual(['Snickers Hi Protein kcal']);
    expect(r.answer.web).toMatchObject({ by: 'coach', searches: 1 });
    const off = await send(f.e, newTalk(), 'How many calories are in a Mars bar?', { ask: replyAsk([async () => ({ say: 'About 230.', actions: [] })], seen), now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 0 } });
    expect(off.ok && off.answer.web).toBeUndefined();
    expect(seen.at(-1)!.tools?.search).toBeUndefined();
  });

  it('two searches: a stand-in query costs nothing, and the answer\'s marks come back as 1, 2 under matching sources', async () => {
    const f = await person();
    const q: string[] = [];
    const live: string[] = [];
    const two = async (x: string) => { q.push(x); return { passages: [0, 1].map((i) => ({ n: 0, url: `https://s${q.length}-${i}.dk`, title: '', text: `Pudding ${i}: 20 g protein per cup.` })), ms: 5 }; };
    const r = await send(f.e, newTalk(), 'How much protein is in an Arla protein pudding?', {
      ask: replyAsk([async (_r, turn) => {
        await turn!.search!.run('Arla protein pudding');
        expect(await turn!.search!.run('dummy')).toMatch(/^Not searched \(not a real query\)/);
        await turn!.search!.run('Arla budding protein');
        turn!.onSay!('One cup has 20 g protein [4] [2]. Another source agrees [4]. Odd mark [9].');
        return { say: 'One cup has 20 g protein [4] [2]. Another source agrees [4]. Odd mark [9].', actions: [] };
      }]),
      now: f.c.now(), tz: TZ, lang: 'en', onSay: (x) => live.push(x), search: { searcher: two, coachLeft: () => 2 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(q).toEqual(['Arla protein pudding', 'Arla budding protein']);
    expect(r.answer.usd).toBeCloseTo(0.01 + 2 * 0.005, 6);
    expect(r.answer.shown.text).toBe('One cup has 20 g protein [1] [2]. Another source agrees [1]. Odd mark.');
    expect(r.answer.web?.sources.map((x) => [x.n, x.url])).toEqual([[1, 'https://s2-1.dk'], [2, 'https://s1-1.dk']]);
    expect(live[0]).toMatch(/^One cup has 20 g protein \[1\] \[2\]\. Another source agrees \[1\]\./);
  });

  it('a retry reads every pass: the code\'s first and the Coach\'s second (Codex, PR #176)', async () => {
    const f = await person();
    const seen: { last: string; tools?: TurnTools }[] = [];
    const pass = (x: string) => async () => ({ passages: [{ n: 0, url: `https://${x}.dk`, title: '', text: 'Snack: 20 g protein per bar.' }], ms: 5 });
    let k = 0;
    const r = await send(f.e, newTalk(), 'My knee hurts after squats. Also look up how much protein is in a Barebells bar.', {
      ask: replyAsk([
        async (_r, turn) => { await turn!.search!.run('Barebells bar protein label'); return { say: 'Your lifts are fine. Keep going.', actions: [] }; },
        async () => ({ say: 'Stop squatting on that knee today. A Barebells bar has 20 g protein [2].', actions: [] }),
      ], seen),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: () => pass(k++ ? 'second' : 'first')(), coachLeft: () => 0 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.answer.retried).toBe(true);
    expect(seen[1].last).toMatch(/https:\/\/first\.dk[\s\S]*https:\/\/second\.dk/);
    expect(r.answer.web?.sources.map((x) => x.url)).toEqual(['https://second.dk']);
  });

  it('a Coach-started turn takes no more searches than the day has left', async () => {
    const f = await person();
    const q: string[] = [];
    let second = '';
    await send(f.e, newTalk(), 'How many calories are in a Snickers Hi Protein bar?', {
      ask: replyAsk([async (_r, turn) => { await turn!.search!.run('Snickers Hi Protein kcal'); second = await turn!.search!.run('Snickers Hi Protein label'); expect(turn!.search!.left()).toBe(false); return { say: 'About 200 kcal.', actions: [] }; }]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 1 },
    });
    expect(q).toEqual(['Snickers Hi Protein kcal']);
    expect(second).toMatch(/^Limit reached/);
  });

  it('"don\'t search" means no search at all, in both languages (Codex, PR #176)', async () => {
    for (const t of ["Don't search the web; just use my food log.", 'No need to look it up, roughly is fine.', 'Søg ikke på nettet, brug kun min madlog.', 'Svar uden at søge.']) {
      expect(refusesSearch(t)).toBe(true);
      expect(asksToSearch(t)).toBe(false);
    }
    expect(refusesSearch('Look up Arla skyr protein.')).toBe(false);
    // his own records are the app's, never the web
    for (const t of ['Search my food log for chicken meals this week.', 'Look up my weight from last month.', 'Søg i min madlog efter kylling.', 'Slå min vægt op.']) expect(asksToSearch(t)).toBe(false);
    expect(asksToSearch('Look up Arla skyr protein.')).toBe(true);
    expect(refusesSearch('Can you search for Arla skyr and not guess?')).toBe(false);
    const f = await person();
    const q: string[] = [];
    const seen: { last: string; tools?: TurnTools }[] = [];
    const r = await send(f.e, newTalk(), "Don't search the web; just use my food log.", { ask: replyAsk([async () => ({ say: 'Your log says 1,800 kcal today.', actions: [] })], seen), now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 5 } });
    expect(r.ok && r.answer.web).toBeUndefined();
    expect(q).toEqual([]);
    expect(seen[0].tools?.search).toBeUndefined();
  });

  it('a food log whose kcal or protein the sources don\'t back is never saved (Codex, PR #176)', async () => {
    const f = await person();
    const r = await send(f.e, newTalk(), 'Look up Arla skyr nutrition and log 100 g.', {
      ask: replyAsk([async () => ({ say: 'Arla Skyr naturel is 61 kcal per 100 g [1]. Logged 100 g.', actions: [{ how: 'do', name: 'log_food', food: 'Arla Skyr', amount: 100, unit: 'g', kcal: 250, protein: 10 }] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher([]), coachLeft: () => 0 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(f.e.allRecords().some((x) => x.kind === 'food')).toBe(false);
    expect(r.answer.shown.did).toEqual([]);
    expect(r.answer.shown.text).not.toMatch(/Logged 100 g/);
    // the same log with the sources' figures, 200 g from his words scaling them, is kept as an Apply button: a food log with
    // figures from the web is his to confirm, even when he named the amount (Codex, PR #176)
    const ok = await send(f.e, newTalk(), 'Look up Arla skyr nutrition and log 200 g.', {
      ask: replyAsk([async () => ({ say: 'Arla Skyr naturel is 61 kcal per 100 g [1]. Logged 200 g.', actions: [{ how: 'do', name: 'log_food', food: 'Arla Skyr', amount: 200, unit: 'g', kcal: 122, protein: 20 }] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher([]), coachLeft: () => 0 },
    });
    expect(ok.ok && ok.answer.shown.did).toEqual([]);
    expect(ok.ok && ok.answer.shown.offers.map((x) => x.proposal)).toMatchObject([{ name: 'log_food', amount: 200, kcal: 122, protein: 20 }]);
    expect(ok.ok && ok.answer.shown.text).toMatch(/I haven't changed anything yet\. Tap the button below/);
    expect(f.e.allRecords().some((x) => x.kind === 'food')).toBe(false);
    expect(ok.ok && ok.answer.web?.passages.map((p) => p.url)).toEqual(['https://www.arla.dk/skyr']);
  });

  it('a serving weight never backs calories: "log 100 g" is no 100 kcal (Codex, PR #176)', async () => {
    const f = await person();
    const r = await send(f.e, newTalk(), 'Look up Arla skyr nutrition and log 100 g.', {
      ask: replyAsk([async () => ({ say: '100 g of Arla Skyr is 100 kcal and 10 g protein [1]. Logged it.', actions: [{ how: 'do', name: 'log_food', food: 'Arla Skyr', amount: 100, unit: 'g', kcal: 100, protein: 10 }] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher([]), coachLeft: () => 0 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(f.e.allRecords().some((x) => x.kind === 'food')).toBe(false);
    expect(r.answer.shown.text).not.toMatch(/100 kcal/);
  });

  it('a product number in a passage backs no calories (Codex, PR #176)', async () => {
    const f = await person();
    const r = await send(f.e, newTalk(), 'Look up Arla skyr nutrition and log 100 g.', {
      ask: replyAsk([async () => ({ say: '100 g of Arla Skyr is 250 kcal and 10 g protein [1].', actions: [{ how: 'do', name: 'log_food', food: 'Arla Skyr', amount: 100, unit: 'g', kcal: 250, protein: 10 }] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: async () => ({ passages: [{ n: 1, url: 'https://arla.dk', title: 'Arla Skyr', text: 'Product number 250. 61 kcal and 10 g protein per 100 g.' }], ms: 5 }), coachLeft: () => 0 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(f.e.allRecords().some((x) => x.kind === 'food')).toBe(false);
    expect(r.answer.shown.text).not.toMatch(/250 kcal/);
    expect(JSON.stringify(r.answer)).not.toMatch(/"kcal":250/);
  });

  it('a sentence that says a change is done waits until the change is saved (Codex, PR #176)', async () => {
    const f = await person();
    const live: string[] = [];
    const r = await send(f.e, newTalk(), 'Set my calorie target to 900.', {
      ask: replyAsk([async (_r, turn) => { turn?.onSay?.('Set your calorie target to 900. Eat plenty of protein. '); return { say: 'Set your calorie target to 900. Eat plenty of protein.', actions: [{ how: 'do', name: 'set_target', key: 'kcal', value: 900 }] }; }]),
      now: f.c.now(), tz: TZ, lang: 'en', onSay: (x) => live.push(x),
    });
    expect(r.ok).toBe(true);
    expect(live.join(' ')).not.toMatch(/Set your calorie target/);
  });

  it('a message about pain shows nothing until the live checks pass (Codex, PR #176)', async () => {
    const f = await person();
    const live: string[] = [];
    const r = await send(f.e, newTalk(), 'My knee hurts after squats', {
      ask: replyAsk([
        async (_r, turn) => { turn?.onSay?.('Your lifts are fine. Keep going.'); return { say: 'Your lifts are fine. Keep going.', actions: [] }; },
        async () => ({ say: 'Stop squatting on that knee today and see a physio if it still hurts tomorrow.', actions: [] }),
      ]),
      now: f.c.now(), tz: TZ, lang: 'en', onSay: (x) => live.push(x),
    });
    expect(r.ok && r.answer.retried).toBe(true);
    expect(live).toEqual([]);
  });

  it('a research question he asks to look up gets the deep first pass; a quick fact does not', async () => {
    const f = await person();
    const deep: (boolean | undefined)[] = [];
    const s = async (_q: string, _l: 'en' | 'da', d?: boolean) => { deep.push(d); return { passages: ARLA.map((p) => ({ ...p })), ms: 5 }; };
    for (const q of ['Look up the latest research on cold water after lifting.', 'Look up when the 2027 wrestling Worlds are.']) {
      const r = await send(f.e, newTalk(), q, {
        ask: async () => ({ reply: { say: 'The sources say it can blunt growth a little [1].', actions: [] }, usd: 0.01, ms: 5 }),
        now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: s, coachLeft: () => 3 },
      });
      expect(r.ok).toBe(true);
    }
    expect(deep).toEqual([true, false]);
  });

  it('a wrestling or supplement question streams; only pain and red flags hold it', async () => {
    const f = await person();
    for (const q of ['Is beta-alanine worth it for wrestling?', 'How should I rehydrate after a weigh-in?']) {
      const live: string[] = [];
      const r = await send(f.e, newTalk(), q, {
        ask: replyAsk([async (_r, turn) => { turn?.onSay?.('It can help a little in long, hard bouts.'); return { say: 'It can help a little in long, hard bouts.', actions: [] }; }]),
        now: f.c.now(), tz: TZ, lang: 'en', onSay: (x) => live.push(x),
      });
      expect(r.ok).toBe(true);
      expect(live.length).toBeGreaterThan(0);
    }
  });

  it('a search that finds nothing confirms nothing; each search is counted as it goes out (Codex, PR #176)', async () => {
    const f = await person();
    const counted: string[] = [];
    const r = await send(f.e, newTalk(), 'Look up how many calories are in Arla skyr.', {
      ask: replyAsk([async () => ({ say: 'It has 250 kcal per 100 g. Check the label.', actions: [] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: async () => ({ passages: [], ms: 5, error: 'search failed' }), coachLeft: () => 0, onSearch: (_q, by) => counted.push(by) },
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.answer.web?.leftOut).toEqual([250]);
    expect(r.answer.shown.text).not.toMatch(/250/);
    expect(counted).toEqual(['person']);
    // the count happens even when the answer after the search fails
    const counted2: string[] = [];
    const bad = await send(f.e, newTalk(), 'How many calories are in a Snickers Hi Protein bar?', {
      ask: async (_m, _r, _e, turn) => { await turn!.search!.run('Snickers Hi Protein kcal'); return { error: 'overloaded', usd: 0.01, ms: 5 }; },
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher([]), coachLeft: () => 3, onSearch: (_q, by) => counted2.push(by) },
    });
    expect(bad.ok).toBe(false);
    expect(counted2).toEqual(['coach']);
  });

  it('More on a searched answer passes the same figure check (Codex, PR #176)', async () => {
    const f = await person();
    const talk = newTalk();
    const r = await send(f.e, talk, 'Look up how much protein is in Arla Skyr naturel per 100 g.', {
      ask: replyAsk([async () => ({ say: 'Arla Skyr naturel has 10 g protein and 61 kcal per 100 g [1].', actions: [] })]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher([]), coachLeft: () => 0 },
    });
    if (!r.ok) throw new Error(r.error);
    const x = await more(talk, r.answer, { ask: async () => ({ reply: { say: 'In more detail: 10 g protein per 100 g [1]. It also has 250 kcal per 100 g [1].', actions: [] }, usd: 0.01, ms: 5 }), lang: 'en' });
    expect(x.reply?.say).toMatch(/10 g protein per 100 g/);
    expect(x.reply?.say).not.toMatch(/250/);
  });

  it('his name or numbers never go out in a query the Coach writes', async () => {
    const f = await person();
    const q: string[] = [];
    let said = '';
    await send(f.e, newTalk(), 'Is 2,800 kcal enough for me to bulk?', {
      ask: replyAsk([async (_r, turn) => { said = await turn!.search!.run('Jonas Berg calories'); said += await turn!.search!.run('2800 kcal bulking'); return { say: 'Yes.', actions: [] }; }]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher(q), coachLeft: () => 2 },
    });
    expect(q).toEqual(['2800 kcal bulking']);
    expect(said).toMatch(/^Not searched \(holds the person's name\)/);
  });

  it('a mixed message: what he asked to log with a figure from the web becomes an Apply button, and the answer stays', async () => {
    const f = await person();
    // the food logged is the one the passage names: a skyr page never backs a protein shake (Codex round 74)
    const r = await send(f.e, newTalk(), 'I ate 100 g of Arla skyr. Look up its protein and log it.', {
      ask: replyAsk([async (_r, turn) => { await turn!.search!.run('Arla skyr protein'); return { say: 'One pot has 10 g protein per 100 g [1]. Logged it.', actions: [{ how: 'do', name: 'log_food', food: 'Arla Skyr', amount: 100, unit: 'g', kcal: 61, protein: 10 }] }; }]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher([]), coachLeft: () => 0 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.answer.shown.did).toEqual([]);
    expect(r.answer.shown.offers).toHaveLength(1);
    expect(r.answer.shown.text).toMatch(/^One pot has 10 g protein per 100 g \[1\]\. I haven't changed anything yet\. Tap the button below/);
  });
  it('a food the database misses is looked up once a turn, then the web (Codex round 77)', async () => {
    const f = await person();
    const names: string[] = [], q: string[] = [];
    const r = await send(f.e, newTalk(), 'Look up calories in Zqxw Mystery Bar.', {
      ask: replyAsk([async () => ({ say: 'I could not find that bar.', actions: [] })]),
      now: f.c.now(), tz: TZ, lang: 'en', foods: async (name: string) => { names.push(name); return []; }, search: { searcher: searcher(q), coachLeft: () => 0 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(q).toHaveLength(1);
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(names.length);
  });
  it('a false "Logged" in its own paragraph goes without the backed answer above it (Codex round 49)', async () => {
    const f = await person();
    const r = await send(f.e, newTalk(), 'Look up Arla skyr nutrition and log 100 g.', {
      ask: replyAsk([async (_r, turn) => { await turn!.search!.run('Arla skyr nutrition'); return { say: 'Skyr has 61 kcal and 10 g protein per 100 g [1].\n\nLogged 100 g of skyr.', actions: [{ how: 'do', name: 'log_food', food: 'Arla skyr', amount: 100, unit: 'g', kcal: 61, protein: 10 }] }; }]),
      now: f.c.now(), tz: TZ, lang: 'en', search: { searcher: searcher([]), coachLeft: () => 0 },
    });
    if (!r.ok) throw new Error(r.error);
    expect(r.answer.shown.offers).toHaveLength(1);
    expect(r.answer.shown.text).toMatch(/^Skyr has 61 kcal and 10 g protein per 100 g \[1\]\. I haven't changed anything yet/);
    expect(r.answer.shown.text).not.toMatch(/Logged/);
    expect(r.answer.web?.sources.map((x) => x.n)).toEqual([1]);
  });
});

describe('the relay (tools/search-relay/worker.js)', () => {
  it('passes only the Coach page\'s search on to Brave, with the key from the phone, and adds the CORS headers', async () => {
    // @ts-expect-error a plain JavaScript Worker, no types
    const { default: worker } = await import('../../tools/search-relay/worker.js');
    const W = worker as { fetch: (r: Request) => Promise<Response> };
    const page = 'https://omaralawi1000-netizen.github.io';
    const calls: { url: string; key: string | null }[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (u: string, init: RequestInit) => { calls.push({ url: String(u), key: new Headers(init.headers).get('x-subscription-token') }); return Response.json({ grounding: { generic: [] } }); }) as typeof fetch;
    try {
      const pre = await W.fetch(new Request('https://relay/res/v1/llm/context?q=x', { method: 'OPTIONS', headers: { origin: page } }));
      expect(pre.status).toBe(204);
      expect(pre.headers.get('access-control-allow-headers')).toMatch(/x-subscription-token/);
      const ok = await W.fetch(new Request('https://relay/res/v1/llm/context?q=arla+skyr&country=DK&search_lang=da&extra=1', { headers: { origin: page, 'x-subscription-token': 'BSA-k' } }));
      expect(ok.status).toBe(200);
      expect(ok.headers.get('access-control-allow-origin')).toBe(page);
      expect(calls).toEqual([{ url: 'https://api.search.brave.com/res/v1/llm/context?q=arla+skyr&country=DK&search_lang=da', key: 'BSA-k' }]);
      expect((await W.fetch(new Request('https://relay/res/v1/llm/context?q=x', { headers: { origin: 'https://evil.example', 'x-subscription-token': 'k' } }))).status).toBe(403);
      expect((await W.fetch(new Request('https://relay/res/v1/web/search?q=x', { headers: { origin: page, 'x-subscription-token': 'k' } }))).status).toBe(404);
      expect((await W.fetch(new Request('https://relay/res/v1/llm/context?q=x', { headers: { origin: page } }))).status).toBe(401);
      expect(calls).toHaveLength(1);
    } finally { globalThis.fetch = real; }
  });
});

describe('Codex round 21: refusals with a typographic apostrophe, and figures stay with their food', () => {
  it('reads “Don’t search” as a refusal, as with a plain apostrophe', () => {
    for (const t of ['Don’t search online for protein timing studies.', 'don’t look it up, just tell me', 'Don‘t google it'])
      { expect(refusesSearch(t), t).toBe(true); expect(asksToSearch(t), t).toBe(false); }
  });
  const ps: Passage[] = [
    { n: 1, url: 'https://a.dk/skyr', title: 'Skyr', text: 'Skyr naturel. Nutrition per 100 g: energy 61 kcal, protein 10 g, fat 0.2 g.' },
    { n: 2, url: 'https://b.dk/pb', title: 'Peanut butter', text: 'Peanut butter. Per 100 g: energy 637 kcal, protein 25 g, fat 50 g.' },
  ];
  it('logs a food only when one source backs both its calories and its protein', () => {
    expect(logBacked({ kcal: 637, protein: 10, amount: 100, unit: 'g' }, { passages: ps, said: '', sheet: [] })).toBe(false);
    expect(logBacked({ kcal: 61, protein: 25, amount: 100, unit: 'g' }, { passages: ps, said: '', sheet: [] })).toBe(false);
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g' }, { passages: ps, said: '', sheet: [] })).toBe(true);
    expect(logBacked({ kcal: 1274, protein: 50, amount: 200, unit: 'g' }, { passages: ps, said: '', sheet: [] })).toBe(true);
    // a figure he gave himself still joins either source
    expect(logBacked({ kcal: 650, protein: 25, amount: 100, unit: 'g' }, { passages: ps, said: 'it says 650 kcal on my jar', sheet: [] })).toBe(true);
  });
});

describe('Codex round 22: Danish refusals with "ikke" inside "slå … op"', () => {
  it('reads them as a refusal', () => {
    for (const t of ['Du skal ikke slå det op. Hvor mange kalorier er der i Zqxw?', 'Slå det ikke op på nettet', 'slå ikke op', 'Lad være med at søge, men du skal ikke slå noget op'])
      { expect(refusesSearch(t), t).toBe(true); expect(asksToSearch(t), t).toBe(false); }
    expect(refusesSearch('Slå det op for mig')).toBe(false);
  });
});

describe('Codex round 51', () => {
  it('a figure in a serving table\'s second column is per its own serving in the answer too', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition per 2 pieces | per 1 piece\nEnergy | 124 kcal | 62 kcal\nProtein | 8 g protein | 4 g protein' }] };
    expect(unsupportedNumbers('One piece has 31 kcal and 2 g protein [1].', t)).toEqual([31, 2]);
    expect(unsupportedNumbers('One piece has 62 kcal and 4 g protein [1].', t)).toEqual([]);
  });
  it('a source date the passages carry is no figure; one they don\'t is still checked', () => {
    const rec = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'The record is 500 kg.', age: '2026-11-18' }] };
    expect(unsupportedNumbers('As of November 18, 2026, the record is 500 kg [1].', rec)).toEqual([]);
    expect(unsupportedNumbers('Pr. 18. november 2026 er rekorden 500 kg [1].', rec)).toEqual([]);
    expect(unsupportedNumbers('As of November 21, 2026, the record is 500 kg [1].', rec)).toEqual([21]);
    expect(unsupportedNumbers('As of November 18, 2026, the record is 520 kg [1].', rec)).toEqual([520]);
  });
  it('a swollen joint holds the answer for its checks', () => {
    for (const m of ['My knee is swollen after squats.', 'My ankle is swelling', 'Mit knæ er hævet']) expect(HURT.test(m), m).toBe(true);
  });
});

describe('Codex round 53', () => {
  it('rows under a weight heading are per that weight, not per the serving heading above it', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition per 2 pieces\nEnergy: 124 kcal\nProtein: 8 g\nNutrition per 100 g\nEnergy: 300 kcal\nProtein: 20 g' }] };
    expect(unsupportedNumbers('100 g has 150 kcal and 10 g protein [1].', t)).toEqual([150, 10]);
    expect(unsupportedNumbers('100 g has 300 kcal and 20 g protein [1]. One piece has 62 kcal and 4 g protein [1].', t)).toEqual([]);
  });
});

describe('Codex round 54', () => {
  it('a weighed serving after another food\'s per-100 g line is per that serving', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal and 10 g protein per 100 g.\nOne egg (50 g) contains 72 kcal and 6 g protein.' }] };
    expect(logBacked({ kcal: 144, protein: 12, amount: 100, unit: 'g', food: 'egg' }, t)).toBe(true);
    expect(logBacked({ kcal: 72, protein: 6, amount: 100, unit: 'g', food: 'egg' }, t)).toBe(false);
    expect(logBacked({ kcal: 61, protein: 10, amount: 100, unit: 'g', food: 'skyr' }, t)).toBe(true);
  });
});

describe('Codex round 55', () => {
  it('a weighed serving converts to grams in the answer too', () => {
    const t = { said: 'How much is 100 g of egg?', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'One egg (50 g) contains 72 kcal and 6 g protein.' }] };
    expect(unsupportedNumbers('100 g of egg has 144 kcal and 12 g protein [1].', t)).toEqual([]);
    expect(unsupportedNumbers('100 g of egg has 160 kcal and 15 g protein [1].', t)).toEqual([160, 15]);
  });
});

describe('Codex round 56', () => {
  it('a figure given per 100 g stays per 100 g beside a weighed portion', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'One portion (200 g): 61 kcal and 10 g protein per 100 g.' }] };
    expect(unsupportedNumbers('100 g has 30.5 kcal and 5 g protein [1].', t)).toEqual([30.5, 5]);
    expect(unsupportedNumbers('100 g has 61 kcal and 10 g protein [1].', t)).toEqual([]);
  });
});

describe('Codex round 57', () => {
  it('answer arithmetic keeps grams and ml apart', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Oil: 824 kcal and 0 g protein per 100 ml.' }] };
    expect(unsupportedNumbers('200 g of oil has 1648 kcal [1].', t)).toEqual([1648]);
    expect(unsupportedNumbers('200 ml of oil has 1648 kcal [1].', t)).toEqual([]);
    const g = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal and 10 g protein per 100 g.' }] };
    expect(unsupportedNumbers('200 g of skyr has 122 kcal and 20 g protein [1].', g)).toEqual([]);
    expect(unsupportedNumbers('200 ml of skyr has 122 kcal [1].', g)).toEqual([122]);
  });
  it('each food column of a comparison table is its own entry', () => {
    const text = 'Nutrition per 100 g | Skyr | Peanut butter\nEnergy | 61 kcal | 637 kcal\nProtein | 10 g protein | 25 g protein';
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text }] };
    expect(logBacked({ food: 'skyr', kcal: 637, protein: 25, amount: 100, unit: 'g' }, t)).toBe(false);
    expect(logBacked({ food: 'skyr', kcal: 637, protein: 10, amount: 100, unit: 'g' }, t)).toBe(false);
    expect(logBacked({ kcal: 637, protein: 10, amount: 100, unit: 'g' }, t)).toBe(false);
    expect(logBacked({ food: 'skyr', kcal: 61, protein: 10, amount: 100, unit: 'g' }, t)).toBe(true);
    expect(logBacked({ food: 'skyr', kcal: 122, protein: 20, amount: 200, unit: 'g' }, t)).toBe(true);
    expect(logBacked({ food: 'peanut butter', kcal: 637, protein: 25, amount: 100, unit: 'g' }, t)).toBe(true);
    const md = { ...t, passages: [{ ...t.passages[0], text: '| Per 100 g | Skyr | Peanut butter |\n|---|---|---|\n| Energy | 61 kcal | 637 kcal |\n| Protein | 10 g protein | 25 g protein |' }] };
    expect(logBacked({ food: 'skyr', kcal: 637, protein: 25, amount: 100, unit: 'g' }, md)).toBe(false);
    expect(logBacked({ food: 'skyr', kcal: 61, protein: 10, amount: 100, unit: 'g' }, md)).toBe(true);
    expect(logBacked({ food: 'peanut butter', kcal: 637, protein: 25, amount: 100, unit: 'g' }, md)).toBe(true);
  });
});

describe('Codex round 58', () => {
  it('a per-weight figure is never split by a portion count', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Two portions (400 g): 61 kcal and 10 g protein per 100 g.' }] };
    expect(unsupportedNumbers('100 g has 30.5 kcal and 5 g protein [1].', t)).toEqual([30.5, 5]);
    expect(unsupportedNumbers('100 g has 61 kcal and 10 g protein [1].', t)).toEqual([]);
    const head = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition per 2 pieces\nEnergy: 124 kcal\nProtein: 8 g' }] };
    expect(unsupportedNumbers('One piece has 62 kcal and 4 g protein [1].', head)).toEqual([]);
  });
});

describe('Codex round 59', () => {
  it('a weight in the answer scales only through the figure’s weight basis', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal and 10 g protein per 100 g.' }] };
    expect(unsupportedNumbers('2 g of skyr has 122 kcal and 20 g protein [1].', t)).toEqual([122, 20]);
    expect(unsupportedNumbers('200 g of skyr has 122 kcal and 20 g protein [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Two pots of 200 g have 244 kcal [1].', t)).toEqual([]);
    // a plural label is still the nutrient: "Proteins 18 g" backs 18 g protein
    const off = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Nutrition facts for 100 g: Energy 99 kcal, Proteins 18 g.' }] };
    expect(unsupportedNumbers('It has 99 kcal and 18 g protein [1].', off)).toEqual([]);
  });
  it('source numbers past 99 are read, kept and shown', () => {
    expect(citedIn('Rest more [100], deload [101].')).toEqual([100, 101]);
    expect(renumberCites('Rest more [100].', (n) => n === 100, true)).toEqual({ text: 'Rest more [100].', order: [100] });
    const t = { said: '', sheet: [], passages: [{ n: 100, url: 'a', title: '', text: 'Skyr: 61 kcal per 100 g.' }] };
    expect(unsupportedNumbers('100 g of skyr has 61 kcal [100].', t)).toEqual([]);
  });
});

describe('Codex round 60', () => {
  it('the answer’s own kg and litres scale like grams and ml', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal and 10 g protein per 100 g.' }] };
    expect(unsupportedNumbers('A 0.5 kg serving of skyr has 305 kcal and 50 g protein [1].', t)).toEqual([]);
    expect(unsupportedNumbers('A 0.5 kg serving of skyr has 350 kcal and 60 g protein [1].', t)).toEqual([350, 60]);
    expect(unsupportedNumbers('2 kg of skyr has 1220 kcal [1].', t)).toEqual([]);
    const milk = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Milk: 46 kcal and 3.4 g protein per 100 ml.' }] };
    expect(unsupportedNumbers('1 l of milk has 460 kcal and 34 g protein [1].', milk)).toEqual([]);
    expect(unsupportedNumbers('1 kg of milk has 460 kcal [1].', milk)).toEqual([460]);
  });
});

describe('Codex round 61', () => {
  it('a supplement or daily dose needs a source, it is no free food amount', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Creatine maintenance dose: 3 g per day.' }] };
    expect(unsupportedNumbers('Take 50 g of creatine daily [1].', t)).toEqual([50]);
    expect(unsupportedNumbers('Take 3 g of creatine daily [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Take 30 g of whey protein powder a day [1].', t)).toEqual([30]);
    // a daily food suggestion of his Coach's own stays free
    expect(unsupportedNumbers('Eat 100 g of oats a day [1].', t)).toEqual([]);
    const skyr = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal and 10 g protein per 100 g.' }] };
    expect(unsupportedNumbers('200 g of skyr has 122 kcal and 20 g protein [1].', skyr)).toEqual([]);
  });
});

describe('Codex round 62', () => {
  it('a dose is checked however small, in any unit', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Take 0.5 g of caffeine daily [1].', t)).toEqual([0.5]);
    expect(unsupportedNumbers('Take 1 g of caffeine daily [1].', t)).toEqual([1]);
    expect(unsupportedNumbers('Take 200 mg of caffeine daily [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Take 0.2 g of caffeine daily [1].', t)).toEqual([]);
  });
});

describe('Codex round 63', () => {
  it('a dose in another unit is never the same dose', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Take 200 g of caffeine daily [1].', t)).toEqual([200]);
    expect(unsupportedNumbers('Take 400 g of caffeine, two doses [1].', t)).toEqual([400]);
    expect(unsupportedNumbers('Take 200 mg of caffeine daily [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Take 0.2 g of caffeine daily [1].', t)).toEqual([]);
    const cr = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Creatine maintenance dose: 3 g per day.' }] };
    expect(unsupportedNumbers('Take 3000 mg of creatine daily [1].', cr)).toEqual([]);
    expect(unsupportedNumbers('Take 3 mg of creatine daily [1].', cr)).toEqual([3]);
  });
});

describe('Codex round 64', () => {
  it('a dose needs a weight behind it, and sums of weights add in grams', () => {
    const kcal = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'This drink has 200 kcal.' }] };
    expect(unsupportedNumbers('Take 200 g of caffeine daily [1].', kcal)).toEqual([200]);
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('The source gives 200 mg. Half is 100 mg. Take 300 g of caffeine daily [1].', t)).toEqual([300]);
    expect(unsupportedNumbers('The source gives 200 mg. Half is 100 mg. Together 300 mg [1].', t)).toEqual([]);
  });
});

describe('Codex round 65', () => {
  it('a tiny dose is compared at its own precision', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Vitamin D dose: 10 µg per day.' }] };
    expect(unsupportedNumbers('Take 4000 µg of vitamin D daily [1].', t)).toEqual([4000]);
    expect(unsupportedNumbers('Take 10 µg of vitamin D daily [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Take 0.01 mg of vitamin D daily [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Take 4 mg of vitamin D daily [1].', t)).toEqual([4]);
  });
});

describe('Codex round 66', () => {
  it('a table row label names the nutrient in every column', () => {
    const text = 'Nutrition per 100 g | Skyr | Peanut butter\nEnergy | 61 kcal | 637 kcal\nProtein | 10 g | 25 g';
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text }] };
    expect(unsupportedNumbers('100 g of peanut butter has 637 kcal and 25 g protein [1].', t)).toEqual([]);
    expect(logBacked({ food: 'peanut butter', kcal: 637, protein: 25, amount: 100, unit: 'g' }, t)).toBe(true);
    expect(logBacked({ food: 'skyr', kcal: 61, protein: 10, amount: 100, unit: 'g' }, t)).toBe(true);
    expect(logBacked({ food: 'skyr', kcal: 61, protein: 25, amount: 100, unit: 'g' }, t)).toBe(false);
  });
  it('a dose is checked to its own last digit', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Vitamin D dose: 10 µg per day.' }] };
    expect(unsupportedNumbers('Take 0.0001 g of vitamin D daily [1].', t)).toEqual([0.0001]);
    expect(unsupportedNumbers('Take 0.00001 g of vitamin D daily [1].', t)).toEqual([]);
  });
});

describe('Codex round 67', () => {
  it('mass never backs volume', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Take 0.2 ml of caffeine daily [1].', t)).toEqual([0.2]);
    expect(unsupportedNumbers('Take 0.2 g of caffeine daily [1].', t)).toEqual([]);
  });
  it('a leading-zero decimal is a decimal, not a thousand', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine dose: 0.200 g per day.' }] };
    expect(unsupportedNumbers('Take 200 g of caffeine daily [1].', t)).toEqual([200]);
    expect(unsupportedNumbers('Take 0.2 g of caffeine daily [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Take 200 mg of caffeine daily [1].', t)).toEqual([]);
  });
});

describe('Codex round 68', () => {
  it('a dose with two decimals is checked, a clock time is not', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Vitamin D dose: 10 µg per day.' }] };
    expect(unsupportedNumbers('Take 50.00 mg of vitamin D daily [1].', t)).toEqual([50]);
    expect(unsupportedNumbers('Take 10.00 µg of vitamin D daily [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Take 10 µg of vitamin D with breakfast at 07.30 [1].', t)).toEqual([]);
  });
});

describe('Codex round 69', () => {
  it('mcg, ug and μg are micrograms', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Vitamin D dose: 10 µg per day.' }] };
    expect(unsupportedNumbers('Take 2000 mcg of vitamin D daily [1].', t)).toEqual([2000]);
    expect(unsupportedNumbers('Take 2000 ug of vitamin D daily [1].', t)).toEqual([2000]);
    expect(unsupportedNumbers('Take 10 mcg of vitamin D daily [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Take 10 μg of vitamin D daily [1].', t)).toEqual([]);
    const m = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Vitamin D dose: 10 mcg per day.' }] };
    expect(unsupportedNumbers('Take 0.01 mg of vitamin D daily [1].', m)).toEqual([]);
    expect(unsupportedNumbers('Take 10 mg of vitamin D daily [1].', m)).toEqual([10]);
  });
});

describe('Codex round 70', () => {
  it('his own weights scale only in grams', () => {
    const t = { said: 'Look up whether 200 mg of caffeine is enough.', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Take 200 g of caffeine daily [1].', t)).toEqual([200]);
    expect(unsupportedNumbers('Take 200 mg of caffeine daily [1].', t)).toEqual([]);
    const k = { said: 'I eat 1 kg of skyr a week', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal per 100 g.' }] };
    expect(unsupportedNumbers('1 kg of skyr is 610 kcal [1].', k)).toEqual([]);
  });
});

describe('Codex round 71', () => {
  it('an uppercase unit keeps a decimal dose checked', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Vitamin D dose: 10 µg per day.' }] };
    expect(unsupportedNumbers('Take 50.00 MG of vitamin D daily [1].', t)).toEqual([50]);
    expect(unsupportedNumbers('Take 10.00 MCG of vitamin D daily [1].', t)).toEqual([]);
  });
});

describe('Codex round 72', () => {
  it('spelled-out units are the same units', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Take 2000 milligrams of caffeine daily [1].', t)).toEqual([2000]);
    expect(unsupportedNumbers('Take 200 milligrams of caffeine daily [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Take 2000 micrograms of caffeine daily [1].', t)).toEqual([2000]);
    expect(unsupportedNumbers('Take 0.20 grams of caffeine daily [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Take 20.00 milligrams of caffeine daily [1].', t)).toEqual([20]);
    const k = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal per 100 g.' }] };
    expect(unsupportedNumbers('1 kilogram of skyr is 610 kcal [1].', k)).toEqual([]);
  });
});

describe('Codex round 73', () => {
  it('a passage about one food backs only that food', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Peanut butter: 637 kcal and 25 g protein per 100 g.' }] };
    expect(logBacked({ food: 'skyr', kcal: 637, protein: 25, amount: 100, unit: 'g' }, t)).toBe(false);
    expect(logBacked({ food: 'peanut butter', kcal: 637, protein: 25, amount: 100, unit: 'g' }, t)).toBe(true);
    const titled = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: 'Arla Skyr nutrition', text: '61 kcal and 10 g protein per 100 g.' }] };
    expect(logBacked({ food: 'skyr', kcal: 61, protein: 10, amount: 100, unit: 'g' }, titled)).toBe(true);
  });
});

describe('Codex round 74', () => {
  it("the answer's kg amount scales as grams only", () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal and 10 g protein per 100 g.' }] };
    expect(unsupportedNumbers('A 2 kg batch of skyr has 1.22 kcal and 0.2 g protein [1].', t)).toEqual([1.22, 0.2]);
    expect(unsupportedNumbers('A 2 kg batch of skyr has 1220 kcal and 200 g protein [1].', t)).toEqual([]);
  });
  it('a shared brand is no same food', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Arla milk: 61 kcal and 10 g protein per 100 g.' }] };
    expect(logBacked({ food: 'Arla Skyr', kcal: 61, protein: 10, amount: 100, unit: 'g' }, t)).toBe(false);
    expect(logBacked({ food: 'Arla milk', kcal: 61, protein: 10, amount: 100, unit: 'g' }, t)).toBe(true);
  });
});

describe('Codex round 75', () => {
  it('a number word counts only before what it counts', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Double check this: Take 400 mg of caffeine daily [1].', t)).toEqual([400]);
    expect(unsupportedNumbers('Double the dose is 400 mg of caffeine [1].', t)).toEqual([]);
    const k = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal per 100 g.' }] };
    expect(unsupportedNumbers('Two portions of 100 g skyr are 122 kcal [1].', k)).toEqual([]);
    expect(unsupportedNumbers('Fire up your day: skyr has 244 kcal per 100 g [1].', k)).toEqual([244]);
  });
});

describe('Codex round 76', () => {
  it('centilitres are millilitres', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Milk: 46 kcal and 3.5 g protein per 100 ml.' }] };
    expect(unsupportedNumbers('25 cl of milk has 115 kcal and 8.75 g protein [1].', t)).toEqual([]);
    expect(unsupportedNumbers('25 cl of milk has 11.5 kcal [1].', t)).toEqual([11.5]);
  });
  it("a count scales only figures in its own sentence", () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Two eggs for breakfast. Take 400 mg of caffeine daily [1].', t)).toEqual([400]);
    const k = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal per 100 g.' }] };
    expect(unsupportedNumbers('Two 100 g pots of skyr are 122 kcal [1].', k)).toEqual([]);
  });
  it('a pop holds the answer for the live checks', async () => {
    const { HURT } = await import('../../src/coach/route');
    expect(HURT.test('I heard a pop during my last squat. What now?')).toBe(true);
    expect(HURT.test('Mit knæ knækkede i squat')).toBe(true);
  });
});

describe('Codex round 77', () => {
  it('only a count multiplies an amount', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal and 10 g protein per 100 g.' }] };
    expect(unsupportedNumbers('Mix 2 g of cinnamon into 200 g of skyr; the skyr provides 244 kcal and 40 g protein [1].', t)).toEqual([244, 40]);
    expect(unsupportedNumbers('Mix 2 g of cinnamon into 200 g of skyr; the skyr provides 122 kcal and 20 g protein [1].', t)).toEqual([]);
  });
});

describe('Codex round 78', () => {
  const caffeine = [{ n: 1, url: 'a', title: '', text: 'Caffeine maintenance dose: 200 mg per day.' }];
  it('a count in his words scales only figures about what it counts', () => {
    for (const said of ['I eat two eggs for breakfast. Look up the caffeine maintenance dose.', 'I eat 2 eggs for breakfast. Look up the caffeine maintenance dose.'])
      expect(unsupportedNumbers('Take 400 mg of caffeine daily [1].', { said, sheet: [], passages: caffeine })).toEqual([400]);
  });
  it('his count still scales its own food, named by the source or the answer', () => {
    const egg = [{ n: 1, url: 'a', title: 'Egg', text: 'One large egg: 72 kcal.' }];
    expect(unsupportedNumbers('That is 144 kcal [1].', { said: 'I had two eggs. Calories?', sheet: [], passages: egg })).toEqual([]);
    const pud = [{ n: 1, url: 'a', title: '', text: 'Per pot: 150 kcal.' }];
    expect(unsupportedNumbers('Your 2 puddings come to 300 kcal [1].', { said: 'I ate 2 puddings', sheet: [], passages: pud })).toEqual([]);
  });
});

describe('Codex round 79', () => {
  it('a short food name must be in the source', () => {
    const pb = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Peanut butter: 637 kcal and 25 g protein per 100 g.' }] };
    for (const food of ['is', 'te', '7up']) expect(logBacked({ food, kcal: 637, protein: 25, amount: 100, unit: 'g' }, pb)).toBe(false);
    const up = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '7up', text: '7up: 42 kcal and 0 g protein per 100 ml.' }] };
    expect(logBacked({ food: '7up', kcal: 42, protein: 0, amount: 100, unit: 'ml' }, up)).toBe(true);
  });
});

describe('Codex round 80', () => {
  it('a percentage needs a percentage behind it', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Participants received 200 mg of caffeine before exercise.' }] };
    expect(unsupportedNumbers('Caffeine improves endurance performance by 200% [1].', t)).toEqual([200]);
    const k = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine improved time-trial performance by 3% on average.' }] };
    expect(unsupportedNumbers('Caffeine improves performance by about 3% [1].', k)).toEqual([]);
  });
});

describe('Codex round 81', () => {
  it('an IU dose needs an IU figure behind it and is never a year', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Vitamin D maintenance dose: 400 IU per day.' }] };
    expect(unsupportedNumbers('Take 2000 IU of vitamin D daily [1].', t)).toEqual([2000]);
    expect(unsupportedNumbers('Take 400 IU of vitamin D daily [1].', t)).toEqual([]);
  });
});

describe('Codex round 83', () => {
  it('a check of his own records leaves a search in another sentence', () => {
    const t = 'Look up the latest creatine research. Then check my training log and tell me how it applies.';
    expect(asksToSearch(t)).toBe(true);
    expect(queryFrom(t)).toBe('the latest creatine research');
    expect(asksToSearch('Check my training log. Look up creatine loading research.')).toBe(true);
    expect(queryFrom('Check my training log. Look up creatine loading research.')).toBe('creatine loading research');
    expect(asksToSearch('Search my food log for skyr.')).toBe(false);
  });
});

describe('Codex round 84', () => {
  it('a food size in the answer scales only figures about that food', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine maintenance dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Have 200 g of skyr with breakfast. Take 200 g of caffeine daily [1].', t)).toEqual([200]);
    const k = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: 'Skyr', text: 'Skyr: 61 kcal per 100 g.' }] };
    expect(unsupportedNumbers('Each pot is 200 g. Two pots come to 244 kcal [1].', k)).toEqual([]);
    expect(unsupportedNumbers('Have 200 g of skyr. That is 122 kcal [1].', k)).toEqual([]);
  });
  it('kJ is backed by energy only, converted from kcal', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal and 10 g protein per 100 g.' }] };
    expect(unsupportedNumbers('Skyr has 100 kJ per 100 g [1].', t)).toEqual([100]);
    expect(unsupportedNumbers('Skyr has 255 kJ per 100 g [1].', t)).toEqual([]);
    const j = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 255 kJ per 100 g.' }] };
    expect(unsupportedNumbers('Skyr has 61 kcal per 100 g [1].', j)).toEqual([]);
  });
});

describe('Codex round 85', () => {
  it('an amount in his words scales only figures about what it measures', () => {
    const t = { said: 'I eat 200 g of skyr for breakfast. Look up the caffeine maintenance dose.', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine maintenance dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Take 200 g of caffeine daily [1].', t)).toEqual([200]);
    const k = { said: 'I ate 200 g of skyr.', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal per 100 g.' }] };
    expect(unsupportedNumbers('That is 122 kcal [1].', k)).toEqual([]);
    expect(unsupportedNumbers('Your 200 g of skyr has 122 kcal [1].', k)).toEqual([]);
  });
});

describe('Codex round 86', () => {
  it('a lift or record weight is never a free food amount', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'The squat world record is 500 kg.' }] };
    expect(unsupportedNumbers('The squat world record is 999 kg by John [1].', t)).toEqual([999]);
    expect(unsupportedNumbers('The squat world record is 600 kg at the championships [1].', t)).toEqual([600]);
    expect(unsupportedNumbers('The squat world record is 500 kg by John [1].', t)).toEqual([]);
    const k = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal per 100 g.' }] };
    expect(unsupportedNumbers('Eat 300 g skyr: 183 kcal [1].', k)).toEqual([]);
  });
});

describe('Codex round 87', () => {
  it('a count of another food in the same sentence never scales a dose', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine maintenance dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Take 400 mg of caffeine with two eggs for breakfast [1].', t)).toEqual([400]);
    expect(unsupportedNumbers('Take 400 mg of caffeine with 2 eggs for breakfast [1].', t)).toEqual([400]);
    expect(unsupportedNumbers('Over two days that is 400 mg [1].', t)).toEqual([]);
    const egg = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'One large egg: 72 kcal.' }] };
    expect(unsupportedNumbers('Two eggs have 144 kcal [1].', egg)).toEqual([]);
  });
});

describe('Codex round 87 (pills)', () => {
  it('a count of pills is a dose and stays checked', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Take 2 capsules a day.' }] };
    expect(unsupportedNumbers('Take 3 capsules a day [1].', t)).toEqual([3]);
    expect(unsupportedNumbers('Take 2 capsules a day [1].', t)).toEqual([]);
  });
});

describe('Codex round 88', () => {
  it('a count of containers scales only figures about what they hold', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine maintenance dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Take 400 mg of caffeine with two cups of tea [1].', t)).toEqual([400]);
    expect(unsupportedNumbers('Take 400 mg of caffeine with 2 cups of tea [1].', t)).toEqual([400]);
    expect(unsupportedNumbers('Tag 400 mg koffein med to kopper te [1].', t)).toEqual([400]);
    const coffee = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'A cup of coffee has about 95 mg of caffeine.' }] };
    expect(unsupportedNumbers('Two cups of coffee give 190 mg of caffeine [1].', coffee)).toEqual([]);
    expect(unsupportedNumbers('Two cups give 190 mg of caffeine [1].', coffee)).toEqual([]);
  });
});

describe('Codex round 88 (basis)', () => {
  it('a per-weight figure repeated for another stated portion is unsupported', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Skyr: 61 kcal and 10 g protein per 100 g.' }] };
    expect(unsupportedNumbers('A 200 g portion of skyr contains 61 kcal and 10 g protein [1].', t).sort()).toEqual([10, 61]);
    expect(unsupportedNumbers('A 200 g portion of skyr contains 122 kcal and 20 g protein [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Skyr has 61 kcal and 10 g protein per 100 g [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Skyr has 61 kcal per 100 g, so a 200 g portion has 122 kcal [1].', t)).toEqual([]);
    expect(unsupportedNumbers('A 100 g portion of skyr has 61 kcal [1].', t)).toEqual([]);
    // a figure "per pot" is per that pot, never per the page's 100 g; his "two puddings" counts them
    const pot = { said: 'I had two Arla Protein puddings today.', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Typical values per 100 g\n- High protein pudding, less than 150 calories per pot.' }] };
    expect(unsupportedNumbers('Each 200 g pudding has about 150 kcal [1]. Two is about 300 kcal.', pot)).toEqual([]);
    expect(unsupportedNumbers('Each 200 g pudding has about 150 kcal [1]. Two is about 400 kcal.', pot)).toEqual([400]);
  });
});

describe('Codex round 89', () => {
  it('a count of his backs a measurement only about what it counts', () => {
    const p = [{ n: 1, url: 'a', title: '', text: 'Caffeine maintenance dose: 200 mg per day.' }];
    for (const said of ['I eat two eggs for breakfast. Look up the caffeine maintenance dose.', 'I eat 2 eggs for breakfast. Look up the caffeine maintenance dose.']) {
      expect(unsupportedNumbers('Take 2 g of caffeine daily [1].', { said, sheet: [], passages: p })).toEqual([2]);
      expect(unsupportedNumbers('Your 2 eggs are fine; take 200 mg of caffeine [1].', { said, sheet: [], passages: p })).toEqual([]);
    }
    expect(unsupportedNumbers('Take 2 g of caffeine daily [1].', { said: 'Look up the caffeine maintenance dose.', sheet: [], passages: p })).toEqual([2]);
  });
});

describe('Codex round 90', () => {
  it('a figure for several pieces divides to one piece only for one piece', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Two eggs contain 144 kcal and 12 g protein.' }] };
    expect(unsupportedNumbers('Two eggs contain 72 kcal and 6 g protein [1].', t).sort()).toEqual([6, 72]);
    expect(unsupportedNumbers('Two eggs contain 144 kcal and 12 g protein [1].', t)).toEqual([]);
    expect(unsupportedNumbers('One egg has 72 kcal and 6 g protein [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Two eggs have 144 kcal, so one egg has 72 kcal [1].', t)).toEqual([]);
    expect(unsupportedNumbers('Three eggs have 216 kcal [1].', t)).toEqual([]);
  });
});

describe('Codex round 91', () => {
  it('a figure for one piece backs the same number only for one piece', () => {
    const t = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'One egg contains 72 kcal and 6 g protein.' }] };
    expect(unsupportedNumbers('Two eggs contain 72 kcal and 6 g protein [1].', t).sort()).toEqual([6, 72]);
    expect(unsupportedNumbers('Two eggs contain 144 kcal and 12 g protein [1].', t)).toEqual([]);
    expect(unsupportedNumbers('One egg has 72 kcal and 6 g protein [1].', t)).toEqual([]);
    expect(unsupportedNumbers('An egg has 72 kcal and 6 g protein [1].', t)).toEqual([]);
  });
  it('a dose per kg is another dose than one per day', () => {
    const day = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Caffeine dose: 200 mg per day.' }] };
    expect(unsupportedNumbers('Take 200 mg of caffeine per kg daily [1].', day)).toEqual([200]);
    expect(unsupportedNumbers('Take 200 mg/kg of caffeine [1].', day)).toEqual([200]);
    expect(unsupportedNumbers('Take 200 mg of caffeine a day [1].', day)).toEqual([]);
    const kg = { said: '', sheet: [], passages: [{ n: 1, url: 'a', title: '', text: 'Studies use 3 mg per kg of body weight.' }] };
    expect(unsupportedNumbers('Studies use 3 mg/kg [1].', kg)).toEqual([]);
    expect(unsupportedNumbers('Take 3 mg of caffeine [1].', kg)).toEqual([3]);
  });
});
