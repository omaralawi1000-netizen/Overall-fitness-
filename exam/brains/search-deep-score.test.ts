// Scores the big search test's answers for free, no model calls (13 Dec): which figures no passage, question or earlier
// line backs (the app's own `unsupportedNumbers`), how new the newest year each answer names is, how many sources it
// cites, and whether the Coach searched when it should. Reads docs/research/coach-search-deep-2026-12-13/results.json
// (written by tools/coach/search-deep-test.mjs) and writes scores.json beside it.
// Run:  npx vitest run -c exam/vitest.config.ts exam/brains/search-deep-score.test.ts
// Limits: Claude's own search (c, c1) hands back its result text encrypted, so its figures can only be checked against
// the lines it quoted (cited_text). Gemini's route (d) is checked against Google's own summary, which may itself be wrong.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { unsupportedNumbers, type Passage } from '../../src/coach/search';

const DIR = process.env.OUT ?? 'docs/research/coach-search-deep-2026-12-13';
const FILE = join(DIR, 'results.json');

interface Route { searches?: number; passages?: { url: string; text: string }[]; answer?: string; error?: string; usd?: number; firstWordsMs?: number; wholeMs?: number; sources?: string[] }
interface Row { id: string; expect: 'search' | 'no' | 'either'; text: string; before?: { content: string }[]; routes: Record<string, Route> }

const newestYear = (s: string) => Math.max(0, ...[...s.matchAll(/\b(20[0-2]\d)\b/g)].map((m) => Number(m[1])));
const cites = (s: string) => new Set([...s.matchAll(/\[(\d{1,2})\]/g)].map((m) => m[1])).size;
const med = (xs: number[]) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

test.skipIf(!existsSync(FILE))('score the search test', () => {
  const { results } = JSON.parse(readFileSync(FILE, 'utf8')) as { results: Row[] };
  const per: Record<string, unknown[]> = {};
  for (const row of results) {
    const said = [row.text, ...(row.before ?? []).map((b) => b.content)].join('\n');
    for (const [k, r] of Object.entries(row.routes)) {
      if (!r.answer) continue;
      const searched = (r.searches ?? 0) > 0;
      const passages: Passage[] = (r.passages ?? []).map((p, i) => ({ n: i + 1, url: p.url, title: '', text: p.text }));
      const unbacked = searched ? unsupportedNumbers(r.answer, { passages, said, sheet: [] }) : [];
      (per[k] ??= []).push({ id: row.id, expect: row.expect, searched, unbacked, newestYear: newestYear(r.answer) || null, cites: cites(r.answer), usd: r.usd, firstWordsMs: r.firstWordsMs, wholeMs: r.wholeMs });
    }
  }
  type S = { id: string; expect: string; searched: boolean; unbacked: number[]; newestYear: number | null; cites: number };
  const summary = Object.fromEntries(Object.entries(per).map(([k, xs]) => {
    const s = xs as S[];
    const searched = s.filter((x) => x.searched);
    return [k, {
      answers: s.length,
      searched: searched.length,
      rightDecision: s.filter((x) => x.expect === 'either' || (x.expect === 'search') === x.searched).length,
      unbackedFigures: searched.reduce((n, x) => n + x.unbacked.length, 0),
      answersWithUnbacked: searched.filter((x) => x.unbacked.length).map((x) => `${x.id}: ${x.unbacked.join(', ')}`),
      medianNewestYear: med(searched.map((x) => x.newestYear ?? NaN)),
      medianCites: med(searched.map((x) => x.cites)),
    }];
  }));
  writeFileSync(join(DIR, 'scores.json'), JSON.stringify({ scored: new Date().toISOString(), summary, per }, null, 2));
  console.log(JSON.stringify(summary, null, 1));
  expect(Object.keys(summary).length).toBeGreaterThan(0);
});
