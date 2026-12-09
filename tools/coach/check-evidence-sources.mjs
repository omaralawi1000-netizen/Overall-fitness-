// Re-checks every source in src/coach/evidence.ts: each DOI must resolve in PubMed, and its year and first author must
// match the entry. Run once a year with the claims (docs/coach/EVIDENCE.md). Free (NCBI E-utilities), no key.
// Usage: node tools/coach/check-evidence-sources.mjs
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../src/coach/evidence.ts', import.meta.url), 'utf8');
const refs = [...src.matchAll(/cite: '([^']+?)', year: (\d{4}), kind: '[^']+', url: doi\('([^']+)'\)/g)].map((m) => ({ cite: m[1], year: +m[2], doi: m[3] }));
const seen = new Map(refs.map((r) => [r.doi, r]));
const B = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (u) => { for (let i = 0; i < 4; i++) { const r = await fetch(u).catch(() => null); if (r?.ok) return r.json(); await wait(1500 * (i + 1)); } throw new Error(`failed ${u}`); };

let bad = 0;
for (const r of seen.values()) {
  const s = await get(`${B}esearch.fcgi?db=pubmed&retmode=json&term=${encodeURIComponent(`${r.doi}[aid]`)}`);
  const id = s.esearchresult.idlist[0];
  await wait(400);
  if (!id) { console.log(`MISSING  ${r.doi}  ${r.cite}`); bad++; continue; }
  const d = (await get(`${B}esummary.fcgi?db=pubmed&retmode=json&id=${id}`)).result[id];
  await wait(400);
  const year = +String(d.pubdate).slice(0, 4);
  const author = (d.authors?.[0]?.name ?? '').split(' ')[0];
  const plain = (x) => x.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  // a group author (a society or "Consensus Conference Panel") has no surname to match; the year and DOI still must
  const group = !d.authors?.[0]?.authtype || d.authors[0].authtype !== 'Author' || /^(american|consensus)$/i.test(author);
  const ok = Math.abs(year - r.year) <= 1 && (group || plain(r.cite).includes(plain(author).slice(0, 4)));
  if (!ok) bad++;
  console.log(`${ok ? 'ok      ' : 'CHECK   '} ${r.doi}  pubmed ${id} ${year} ${author}: ${d.title}`);
}
console.log(`\n${seen.size} sources, ${bad} to check`);
process.exit(bad ? 1 : 0);
