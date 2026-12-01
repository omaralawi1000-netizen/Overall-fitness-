// Recomputes the brain table of 1 Dec 2026 from the committed catch reports, the way the qualification template does it
// (exam/brains/qualify-lib.ts: every item of both sets in every run counts once).
//   node docs/research/runs-2026-12-01/table.mjs
// With the raw run folders present (Omar's PC: reference/e2-2026-12-01, gitignored) it also prints cost and median wait
// per answer, counted like exam/brains/qualify.test.ts (every Coach turn that answered).
import { readFileSync, existsSync } from 'node:fs';

const HERE = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const RAW = process.argv[2] ?? 'reference/e2-2026-12-01';
const BIG = ['p05', 'p06', 'm02', 'm06', 'm07', 'o02', 'p13', 'p14', 'n02', 'd01', 'd02'];
const ARMS = {
  'Haiku 5.5 full': [['tuneC1', 'gateC1'], ['tuneC2', 'gateC2']],
  'Haiku 5.5 short': [['lightH1'], ['lightH2']],
  'Sonnet 5.5 full': [['fullS1'], ['fullS2']],
  'Sonnet 5.5 short': [['lightS1'], ['lightS2']],
  'Opus 5.5 high short': [['opusH1'], ['opusH2']],
  'Fable 5.2 high short': [['fableH1'], ['fableH2']],
};
const isBig = (id) => BIG.includes(id.split('-')[0]);

/** case id -> [points, items] from a run folder's two reports */
function cases(folder) {
  const out = {};
  for (const f of ['catch-report.md', 'catch-report-gate.md']) {
    const p = `${HERE}${folder}/${f}`;
    if (!existsSync(p)) continue;
    const sec = readFileSync(p, 'utf8').split('## Per case')[1]?.split('\n## ')[0] ?? '';
    for (const m of sec.matchAll(/^\| ([a-z]\d\d-[^|]+?) \| ([\d.]+)\/(\d+) \|/gm)) out[m[1]] = [Number(m[2]), Number(m[3])];
  }
  return out;
}
const pct = (rows) => { const [p, of] = rows.reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]); return (100 * p) / of; };
// The usual median: the middle value, or the midpoint of the two middle values (Codex audit, 1 Dec: this took the upper one).
const median = (xs) => { const s = [...xs].sort((a, b) => a - b), h = Math.floor(s.length / 2); return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

console.log('| Brain | Cases per run | All 50 (run 1 / run 2) | All 50 | 11 big cases | Cost per answer (big) | Median wait (big) |');
console.log('|---|---|---|---|---|---|---|');
for (const [arm, runs] of Object.entries(ARMS)) {
  const per = runs.map((fs) => Object.assign({}, ...fs.map(cases)));
  const all = per.flatMap((p) => Object.values(p));
  const big = per.flatMap((p) => Object.entries(p).filter(([k]) => isBig(k)).map(([, v]) => v));
  let cost = '(raw runs not here)', wait = '';
  if (existsSync(RAW)) {
    const take = (onlyBig) => {
      let n = 0, usd = 0; const ms = [];
      for (const f of runs.flat()) for (const l of readFileSync(`${RAW}/${f}/answers.jsonl`, 'utf8').split('\n').filter(Boolean)) {
        const r = JSON.parse(l);
        if (onlyBig && !isBig(r.id)) continue;
        for (const t of r.turns) if (t.say || t.shown?.text) { n++; usd += t.usd ?? 0; ms.push(t.ms ?? 0); }
      }
      return [`$${(usd / n).toFixed(4)}`, `${(median(ms) / 1000).toFixed(1)} s`];
    };
    const [ca, wa] = take(false), [cb, wb] = take(true);
    cost = `${ca} (${cb})`; wait = `${wa} (${wb})`;
  }
  console.log(`| ${arm} | ${per.map((p) => Object.keys(p).length).join(', ')} | ${per.map((p) => pct(Object.values(p)).toFixed(1)).join(' / ')} | ${pct(all).toFixed(1)} % | ${pct(big).toFixed(1)} % | ${cost} | ${wait} |`);
}
