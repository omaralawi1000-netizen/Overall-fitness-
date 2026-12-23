// "Anything he says": about a thousand sentences people say to a gym and food app (exam/brains/said/*.txt), sent through
// the app's real send path. What is right is written beside each sentence before any run, and code reads it from the log
// afterwards: the right things saved, on the right day and meal, and nothing else. No judge.
//   npx vitest run --config exam/vitest.config.ts exam/brains/said-live.test.ts            (PHONE=1: what the phone reads itself, free)
//   AVEN_ANTHROPIC_KEY=… CAP_USD=1 npx vitest run --config … exam/brains/said-live.test.ts  (with the app's own model)
// Env: SET file names (default all) · CASES comma list of ids · EVERY n: each n-th case · CAP_USD stop once this much is spent
//   (default 0.40) · AT_ONCE how many at a time (default 6) · MODEL another model from exam/providers.ts · OUT a file for the answers (and OUT.txt, to read)
// The format of a line is in exam/brains/said/README.md.
import { it } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { claudeAsk } from '../../src/coach/claude-web';
import type { Ask } from '../../src/coach/send';
import { Ledger } from '../providers';
import { askCoach } from '../v2/ask-coach';
import { readCases, runCase, type Row } from './said-lib';

it('understands what was said', async () => {
  const dir = join(import.meta.dirname, 'said'), sets = process.env.SET?.split(','), picked = process.env.CASES?.split(',');
  const every = Number(process.env.EVERY ?? 1), cap = Number(process.env.CAP_USD ?? 0.4), phone = !!process.env.PHONE, model = process.env.MODEL;
  const key = process.env.AVEN_ANTHROPIC_KEY ?? '';
  if (!phone && !model && !key) throw new Error('set AVEN_ANTHROPIC_KEY, MODEL or PHONE=1');
  const cases = readdirSync(dir).filter((f) => f.endsWith('.txt') && (!sets || sets.includes(f.slice(0, -4)))).sort()
    .flatMap((f) => readCases(readFileSync(join(dir, f), 'utf8'), f.slice(0, -4))).filter((c) => !picked || picked.includes(c.id)).filter((_, i) => i % every === 0);
  const ledger = new Ledger(join(mkdtempSync(join(tmpdir(), 'aven-said-')), 'spend.jsonl'), cap);
  const askFor = (lang: 'en' | 'da'): Ask | undefined => phone ? undefined
    : model ? async (_m, req) => { const r = await askCoach(model, req, { ledger, purpose: 'said', effort: 'high' }); return { reply: r.reply, error: r.error, usd: r.usd, ms: r.ms }; }
      : claudeAsk(() => key, { lang: () => lang });
  const rows: Row[] = [];
  let usd = 0, next = 0;
  const worker = async () => {
    while (next < cases.length && usd < cap) {
      const c = cases[next++], r = await runCase(c, askFor(c.lang));
      usd += r.usd; rows.push(r);
      if (process.env.OUT && rows.length % 25 === 0) writeFileSync(process.env.OUT, JSON.stringify({ usd, rows }, null, 1));
    }
  };
  await Promise.all(Array.from({ length: Number(process.env.AT_ONCE ?? 6) }, worker));
  rows.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  const report = rows.filter((x) => x.how !== 'ok').map((r) => `== ${r.id} ${r.how}: ${r.wrong.join('; ')}\n   wants: ${r.want}\n${r.turns.map((t) => `   ${t}`).join('\n')}`);
  const count = (xs: Row[]) => `${xs.filter((r) => r.how === 'ok').length} right, ${xs.filter((r) => r.how === 'button').length} on a button, ${xs.filter((r) => r.how === 'wrong').length} wrong${xs.some((r) => r.how === 'coach') ? `, ${xs.filter((r) => r.how === 'coach').length} left to the Coach` : ''} of ${xs.length}`;
  for (const g of [...new Set(rows.map((r) => r.group))]) report.push(`${g}: ${count(rows.filter((r) => r.group === g))}`);
  report.push(`ALL: ${count(rows)}${rows.length < cases.length ? ` (stopped at the cap, ${cases.length} asked for)` : ''}, $${usd.toFixed(3)}`);
  console.log(report.join('\n'));
  if (process.env.OUT) writeFileSync(`${process.env.OUT}.txt`, report.join('\n'));
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify({ model: model ?? (phone ? 'phone' : 'the app’s own'), usd, rows }, null, 1));
});
