// Tries the Coach search preview the way Omar would, in a real browser on the PC: a lookup, a food log from it (must come
// as an Apply button, then tapped), and a normal question (must not search). Keys come from this PC only (the
// AVEN_ANTHROPIC_KEY variable and %APPDATA%\Aven\brave-search.key) and go only into the test browser's own storage; they
// are never printed or saved. Screenshots and timings go to docs/research/coach-search-preview-2026-12-13/.
// Run: node tools/coach/try-preview.mjs   (costs about $0.10: three Sonnet answers and one or two Brave searches)
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const URL = 'https://omaralawi1000-netizen.github.io/Overall-fitness-/preview/app/coach.html';
// MODE=varied: eight non-food questions instead (training, recovery, injury, supplements, sleep, wrestling, new research,
// and one that should answer without a search): does the Coach judge well when to search? About $0.15.
const VARIED = process.env.MODE === 'varied';
const OUT = VARIED ? 'docs/research/coach-search-varied-2026-12-13' : 'docs/research/coach-search-preview-2026-12-13';
const claude = process.env.AVEN_ANTHROPIC_KEY ?? '';
const brave = readFileSync(join(process.env.APPDATA ?? '', 'Aven', 'brave-search.key'), 'utf8').trim();
if (!claude || !brave) throw new Error('missing AVEN_ANTHROPIC_KEY or the Brave key file');
mkdirSync(OUT, { recursive: true });

let browser;
for (const o of [{}, { channel: 'msedge' }, { channel: 'chrome' }]) {
  try { browser = await chromium.launch(o); break; } catch { /* next */ }
}
if (!browser) throw new Error('no browser: install with npx playwright install chromium');
const ctx = await browser.newContext({ viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-GB', timezoneId: 'Europe/Copenhagen' });
await ctx.addInitScript(([c, b]) => {
  if (!localStorage.getItem('a2:coach.key')) { localStorage.setItem('a2:coach.key', JSON.stringify(c)); localStorage.setItem('a2:coach.brave', JSON.stringify(b)); localStorage.setItem('a2:lang', 'en'); }
}, [claude, brave]);
const page = await ctx.newPage();
await page.goto(URL, { waitUntil: 'networkidle' });

const rows = [];
async function ask(text, shot) {
  await page.evaluate(() => {
    const w = (window.__t = { t0: performance.now(), search: null, first: null, done: null });
    // the first question of a fresh chat wipes the welcome card, so "more Coach bubbles than before" never holds:
    // a new answer is any last Coach bubble that is not the one from before and is not the waiting dots
    const before = [...document.querySelectorAll('.msg.co')].pop() ?? null;
    let sent = false;
    const tick = () => {
      const now = performance.now();
      const sm = document.querySelector('.wait small');
      if (!w.search && sm && !sm.hidden && /Search|Søg/.test(sm.textContent ?? '')) w.search = { ms: now - w.t0, text: sm.textContent };
      const lastCo = [...document.querySelectorAll('.msg.co')].pop() ?? null;
      const fresh = lastCo && lastCo !== before && !lastCo.querySelector('.wait') && lastCo.dataset.id !== before?.dataset.id;
      const goOff = document.querySelector('#go').disabled;
      if (goOff) sent = true;
      if (!w.first && fresh && (lastCo.querySelector('.txt')?.textContent ?? '').trim()) w.first = now - w.t0;
      if (!w.done && sent && !goOff && fresh) w.done = now - w.t0;
      if (!w.done) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.fill('#say', text);
  await page.click('#go');
  await page.waitForFunction(() => window.__t.done !== null, null, { timeout: 90_000 });
  await page.waitForTimeout(1200);
  const t = await page.evaluate(() => window.__t);
  const last = page.locator('.msg.co').last();
  const answer = (await last.locator('.txt').innerText()).trim();
  const chips = await last.locator('a.src.web').allInnerTexts();
  const apply = await last.locator('[data-apply]').allInnerTexts();
  const did = await last.locator('.did').allInnerTexts();
  await page.screenshot({ path: join(OUT, shot), type: 'jpeg', quality: 80 });
  const row = { text, searched: t.search?.text ?? null, searchLineMs: t.search ? Math.round(t.search.ms) : null, firstWordsMs: t.first ? Math.round(t.first) : null, wholeMs: Math.round(t.done), answer, chips, apply, did };
  rows.push(row);
  console.log(`\n── ${text}\nsearch: ${row.searched ?? 'none'} (${row.searchLineMs ?? '-'} ms) · first words ${row.firstWordsMs} ms · whole ${row.wholeMs} ms\nA: ${answer}\nchips: ${chips.join(' | ')}\napply: ${apply.join(' | ')}\ndid: ${did.join(' | ')}`);
  return row;
}

if (VARIED) {
  const QS = [
    ['training', 'My bench has been stuck at 100 kg for six weeks. What should I change?'],
    ['recovery', 'Look up whether a sauna after training helps recovery.'],
    ['injury', 'The inside of my elbow hurts when I do pull-ups. What is it likely to be and what should I do?'],
    ['supplements', 'Is there anything new on beta-alanine for wrestlers?'],
    ['sleep', 'What does research say about napping before an evening wrestling practice?'],
    ['wrestling', 'When is the next Danish senior wrestling championship?'],
    ['research', 'Any new studies this year on training to failure versus leaving reps in reserve?'],
    ['no-search', 'How many sets per week should I do for legs?'],
  ];
  for (const [i, [id, q]] of QS.entries()) await ask(q, `${i + 1}-${id}.jpg`);
} else {
await ask('Look up the protein in Arla Skyr', '1-lookup.jpg');
const log = await ask('log 150 g of it', '2-log-offer.jpg');
if (log.apply.length) {
  await page.locator('.msg.co').last().locator('[data-apply]').click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(OUT, '3-applied.jpg'), type: 'jpeg', quality: 80 });
  rows.push({ tapped: 'Apply', after: await page.locator('.msg.co').last().innerText() });
}
await ask('How should I warm up before heavy squats?', '4-normal.jpg');
}
const spent = await page.evaluate(() => localStorage.getItem('a2:coach.spend'));
// what each search turn found and which figures the check left out, so a "couldn't confirm" line can be traced
const web = await page.evaluate(() => (JSON.parse(localStorage.getItem('a2:coach.msgs') ?? '[]')).filter((m) => m.a?.web).map((m) => ({ text: m.text, queries: m.a.web.q, leftOut: m.a.web.lo ?? [], passages: m.a.web.p ?? [] })));
for (const w of web) if (w.leftOut.length) console.log(`left out: ${w.leftOut.join(', ')} (from "${w.queries.join('", "')}")`);
writeFileSync(join(OUT, 'results.json'), JSON.stringify({ ran: new Date().toISOString(), url: URL, rows, spend: spent, web }, null, 2));
await browser.close();
console.log(`\nspend line: ${spent}`);
