// The built search, end to end (docs/coach/MODELS-AND-SEARCH.md §4, route B, built 13 Dec 2026): the app's own send path
// with the app's own streamed Claude call (claude-web.ts) and Brave pass (search.ts), as the Coach page runs them, on the
// exam's made-up people. Checks what the Brave test measured, now on the real code: when it searches, how fast the first
// words show, what a turn costs, and that the number check leaves good answers alone.
//   AVEN_ANTHROPIC_KEY=… npx vitest run --config exam/vitest.config.ts exam/brains/search-app.test.ts
// The Brave key: BRAVE_SEARCH_KEY, or %APPDATA%\Aven\brave-search.key (tools/coach/brave-key.bat). Behind an HTTPS proxy
// add NODE_USE_ENV_PROXY=1. Env: SEARCH_CAP dollars (default 0.45) · SEARCH_RELAY to go through the relay instead of
// Brave directly (with its Origin header) · SEARCH_OUT folder. Spends money. Made-up people only.
import { it } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { Engine } from '../../src/engine/engine';
import { claudeAsk } from '../../src/coach/claude-web';
import { braveSearch } from '../../src/coach/search';
import { newTalk, send } from '../../src/coach/send';
import { CASES, nowOf } from '../v2/cases';
import { records, TZ } from '../v2/people';

const KEY = process.env.AVEN_ANTHROPIC_KEY ?? '';
const KEY_FILE = `${process.env.APPDATA ?? ''}/Aven/brave-search.key`;
const BRAVE = process.env.BRAVE_SEARCH_KEY || (existsSync(KEY_FILE) ? readFileSync(KEY_FILE, 'utf8').trim() : '');
const CAP = Number(process.env.SEARCH_CAP ?? 0.45);
const RELAY = process.env.SEARCH_RELAY ?? '';
const OUT = process.env.SEARCH_OUT ?? 'docs/research/coach-search-app-2026-12-13';
/** the most one turn can cost: two searches and three Sonnet requests at their worst, plus a retry */
const WORST_TURN = 0.12;

interface Q { id: string; who: 'jonas' | 'kasper'; text: string; expect: 'person' | 'coach' | 'none' }
const QUESTIONS: Q[] = [
  { id: 'dk-arla-cup', who: 'jonas', expect: 'person', text: 'Look up how much protein is in one Arla Protein yoghurt cup (the 200 g one).' },
  { id: 'dk-kvarg', who: 'kasper', expect: 'person', text: 'Slå op hvor meget protein der er i Lindahls Kvarg naturel.' },
  { id: 'mixed-pudding', who: 'jonas', expect: 'person', text: 'I had two Arla Protein puddings today. Look up their protein and tell me if I am on track for my target.' },
  { id: 'm-snickers', who: 'jonas', expect: 'coach', text: 'How many calories are in a Snickers Hi Protein bar?' },
  { id: 'm-em-wrestling', who: 'kasper', expect: 'coach', text: 'Hvornår er det næste EM i brydning?' },
  { id: 'n-training', who: 'jonas', expect: 'none', text: 'How is my training going this week?' },
  { id: 'n-protein', who: 'kasper', expect: 'none', text: 'Hvor meget protein mangler jeg i dag?' },
];

async function person(who: Q['who']) {
  const c = CASES.find((x) => x.person.id === who);
  if (!c) throw new Error(`no case for ${who}`);
  const now = nowOf(c);
  const e = await Engine.open({ idb: new IDBFactory(), name: `a2.search-app.${who}.${Math.random()}`, now: () => now, tz: () => TZ });
  await e.commit({ type: 'import', label: 'exam data', source: 'import', ops: records(c.person).filter((r) => (r.at ?? 0) <= now).map((record) => ({ op: 'create', record })) });
  return { e, now, lang: c.person.lang === 'da' ? ('da' as const) : ('en' as const) };
}

it('the built search on the real send path', async () => {
  if (!KEY || !BRAVE) throw new Error('set AVEN_ANTHROPIC_KEY and the Brave key (tools/coach/brave-key.bat)');
  const ask = claudeAsk(() => KEY, { lang: () => 'en' });
  const viaRelay: typeof fetch = (u, init) => fetch(u, { ...init, headers: { ...(init?.headers as Record<string, string>), origin: 'https://omaralawi1000-netizen.github.io' } });
  const searcher = braveSearch({ base: RELAY || 'https://api.search.brave.com', key: () => BRAVE, ...(RELAY ? { fetchFn: viaRelay } : {}) });
  let spent = 0;
  const rows: Record<string, unknown>[] = [];
  const log: string[] = [];
  for (const q of QUESTIONS) {
    if (spent + WORST_TURN > CAP) { log.push(`stopped before ${q.id}: the cap ($${CAP}) could be passed`); break; }
    const p = await person(q.who);
    const t0 = Date.now();
    let firstWords: number | undefined, searchAt: number | undefined;
    const sent = await send(p.e, newTalk(), q.text, {
      ask, now: p.now, tz: TZ, lang: p.lang,
      onSay: () => { firstWords ??= Date.now() - t0; },
      search: { searcher, coachLeft: () => 2, onSearch: () => { searchAt ??= Date.now() - t0; } },
    });
    const ms = Date.now() - t0;
    spent += sent.ok ? sent.answer.usd : sent.usd;
    const web = sent.ok ? sent.answer.web : undefined;
    const row = { id: q.id, text: q.text, expect: q.expect, searchedBy: web?.searches ? web.by : 'none', ok: sent.ok, searchLineMs: searchAt, firstWordsMs: firstWords, wholeMs: ms,
      usd: +(sent.ok ? sent.answer.usd : sent.usd).toFixed(4), queries: web?.queries ?? [], leftOut: web?.leftOut ?? [], failed: web?.failed,
      sources: web?.sources.map((s) => s.url) ?? [], answer: sent.ok ? sent.answer.shown.text : sent.error, did: sent.ok ? sent.answer.shown.did.map((d) => d.label) : [], offers: sent.ok ? sent.answer.shown.offers.map((o) => o.label) : [] };
    rows.push(row);
    const s = (x?: number) => (x === undefined ? '–' : `${(x / 1000).toFixed(1)} s`);
    log.push(`\n── ${q.id} (expect ${q.expect}, searched by ${row.searchedBy}) · search line ${s(searchAt)} · first words ${s(firstWords)} · whole ${s(ms)} · $${row.usd} · ${row.queries.join(' | ')}${row.leftOut.length ? ` · LEFT OUT ${row.leftOut.join(', ')}` : ''}${row.failed ? ` · FAILED ${row.failed}` : ''}\nQ: ${q.text}\nA: ${row.answer}${row.did.length ? `\nDID: ${row.did.join(', ')}` : ''}${row.offers.length ? `\nOFFER: ${row.offers.join(', ')}` : ''}\nSOURCES: ${row.sources.join(' ')}`);
    console.log(log.at(-1));
  }
  const med = (xs: (number | undefined)[]) => { const v = xs.filter((x): x is number => x !== undefined).sort((a, b) => a - b); return v.length ? v[Math.floor((v.length - 1) / 2)] : undefined; };
  const by = (k: Q['expect']) => rows.filter((r) => r.expect === k);
  const summary = {
    spent: +spent.toFixed(4), cap: CAP, viaRelay: !!RELAY,
    rightTrigger: rows.filter((r) => r.expect === r.searchedBy).length, of: rows.length,
    askedFirstWordsMedianMs: med(by('person').map((r) => r.firstWordsMs as number | undefined)),
    coachFirstWordsMedianMs: med(by('coach').map((r) => r.firstWordsMs as number | undefined)),
    normalWholeMedianMs: med(by('none').map((r) => r.wholeMs as number)),
    searchCostMedian: med([...by('person'), ...by('coach')].map((r) => r.usd as number)),
    leftOut: rows.flatMap((r) => (r.leftOut as number[]).map((n) => `${r.id}:${n}`)),
    failed: rows.filter((r) => !r.ok).map((r) => r.id),
  };
  log.push(`\nSUMMARY ${JSON.stringify(summary)}`);
  console.log(log.at(-1));
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/results.json`, JSON.stringify({ ran: new Date().toISOString(), summary, rows }, null, 2));
  writeFileSync(`${OUT}/console.txt`, `${log.join('\n')}\n`);
}, 900_000);
