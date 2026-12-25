// End-to-end checks of the Coach page (src/app/coach.html) in a real Chromium, with made-up data only and Claude mocked
// (no key, no cost). Run: npm run build, then  node tests/e2e/coach.mjs [--shots <dir>]
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { oldData } from '../engine/fixtures/oldBackup.ts';

const pw = await import('playwright').catch(() => import('/opt/node22/lib/node_modules/playwright/index.mjs'));
const root = join(import.meta.dirname, '../../dist/app');
const shots = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shots) await mkdir(shots, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer(async (q, r) => {
  let f = join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  try { const d = await readFile(f); r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); r.end(d); } catch { r.writeHead(404); r.end(); }
}).listen(0);
const base = `http://localhost:${srv.address().port}/coach.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await pw.chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const ctx = await browser.newContext({ viewport: { width: 384, height: 832 }, deviceScaleFactor: shots ? 2 : 1, hasTouch: true, isMobile: true, locale: 'en-GB' });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
const out = [];
const check = (name, ok, info) => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? ' · ' + JSON.stringify(info) : ''}`);
const shot = async (name) => { if (shots) await p.screenshot({ path: join(shots, `${name}.png`) }); };

// Claude, mocked: answers by what the person said; records every request
const sent = [];
const reply = (say, actions = []) => ({ stop_reason: 'end_turn', usage: { input_tokens: 2000, output_tokens: 120, cache_read_input_tokens: 9000 }, content: [{ type: 'text', text: JSON.stringify({ say, actions, show: 'none', sources: [] }) }] });
await p.route('https://api.anthropic.com/**', async (route) => {
  const body = route.request().postDataJSON();
  const headers = route.request().headers();
  sent.push({ body, key: headers['x-api-key'] });
  const last = body.messages.at(-1).content;
  let r;
  if (/wrestling Worlds/.test(last)) {
    // web search: the answer streams as server-sent events, naming its source
    const json = JSON.stringify({ say: 'The 2027 Worlds are in Las Vegas, 11 to 19 September [1]. Plan your peak for early September.', actions: [], show: 'none', sources: [] });
    const ev = [{ type: 'message_start', message: { usage: { input_tokens: 4000, output_tokens: 0 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      ...json.match(/.{1,9}/gs).map((text) => ({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } })), { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 90 } }];
    await route.fulfill({ status: 200, contentType: 'text/event-stream', body: ev.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join('') });
    return;
  }
  else if (/make me a training plan/.test(last)) { await new Promise((res) => setTimeout(res, 1500)); r = reply('Three full-body days: Monday, Wednesday, Friday.'); }
  else if (/tapped More/.test(last)) r = reply('Spread it over the morning, a glass with each meal.');
  else if (/water/.test(last)) r = reply('Logged 500 ml of water. Keep sipping through the day.', [{ how: 'do', name: 'log_water', ml: 500 }]);
  else if (/yes please/.test(last)) r = reply('Done: it is now 190 g.', [{ how: 'do', name: 'set_target', key: 'protein', value: 190 }]);
  else if (/fat target to 70/.test(last)) r = reply('Fat target set to 70 g.', [{ how: 'do', name: 'set_target', key: 'fat', value: 70 }]);
  else if (/push protein/.test(last)) r = reply('You hit 185 all week. Go to 190?', [{ how: 'offer', name: 'set_target', key: 'protein', value: 190 }]);
  else if (/protein/.test(last)) r = reply('You are under your protein target most days. Raise it a little?', [{ how: 'offer', name: 'set_target', key: 'protein', value: 185 }]);
  else r = reply('Your training is steady. Keep the same plan this week and add 2.5 kg to bench when all sets hit 6.');
  await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r) });
});

// 1. first run: the key card
await p.goto(base);
// old Aven's data is in Danish; the person picked English on this page (the data's language is checked at the end)
await p.evaluate((d) => { localStorage.setItem('aven.v1', d); localStorage.setItem('a2:lang', 'en'); }, JSON.stringify(oldData()));
await p.reload();
await p.waitForSelector('.setup input[type=password]');
await sleep(500);
await shot('1-key');
check('first run asks for the key', await p.isVisible('text=Add your Claude key'));
await p.fill('.setup input', 'nope');
await p.click('.setup .solid');
check('a wrong key is refused in words', await p.isVisible('text=doesn\'t look like a Claude key'));
await p.fill('.setup input', 'sk-ant-test-0123456789abcdefghijkl');
await p.click('.setup .solid');

// 2. the Aven copy
await p.waitForSelector('[data-aven]');
await sleep(400);
await shot('2-aven');
const before = await p.evaluate(() => localStorage.getItem('aven.v1'));
await p.click('[data-aven]');
await p.waitForSelector('[data-start]');
await sleep(500);
check('old Aven is unchanged', (await p.evaluate(() => localStorage.getItem('aven.v1'))) === before);
const line = await p.textContent('#data');
check('the header counts the copied data', /\d+ workouts?/.test(line), line);
await shot('3-welcome');

// 3. a question, through the real send path
check('the greeting uses the name in the data', /, Jonas$/.test(await p.textContent('#hi')), await p.textContent('#hi'));
await p.click('[data-start]');
await p.waitForSelector('.msg.co .card:not(.note)', { state: 'attached' });
await p.waitForFunction(() => document.querySelectorAll('.msg.co [data-thumb=up]').length === 1);
const req = sent.at(-1);
check('the request carries the pasted key, the brain and its rulebook, cached', req.key === 'sk-ant-test-0123456789abcdefghijkl' && req.body.model === 'claude-sonnet-5-5' && req.body.system[0].cache_control && /FACTS \(computed/.test(JSON.stringify(req.body.system)), req.body.model);
check('the facts hold the copied log', /bench|Bench|session/i.test(JSON.stringify(req.body.system)));

// 4. a change it was asked for: done, with Undo
const water = () => p.evaluate(() => new Promise((res) => { const r = indexedDB.open('a2.data'); r.onsuccess = () => { const q = r.result.transaction('records').objectStore('records').getAll(); q.onsuccess = () => res(q.result.filter((x) => x.kind === 'water' && !x.deleted).length); }; }));
const w0 = await water();
await p.fill('#say', 'log 500 ml water');
await p.click('#go');
await p.waitForSelector('[data-undo]');
await sleep(600);
await shot('4-did');
check('the change shows as done with Undo', await p.isVisible('.did >> text=500'));
check('the water is in the data', (await water()) === w0 + 1);
await p.click('[data-undo]');
await sleep(400);
check('Undo takes it back', (await water()) === w0 && (await p.isVisible('.did.undone')));

// 5. More under the newest answer (the phone's own log above needs none)
check('a log made on the phone has no More', (await p.locator('[data-more]').count()) === 0);
await p.fill('#say', 'what should I focus on this week?');
await p.click('#go');
await p.click('[data-more]');
await p.waitForSelector('.card .more');
check('More unfolds under the answer', (await p.textContent('.card .more')).includes('Spread it'));

// 6. an offer: nothing changes until Apply
await p.fill('#say', 'how is my protein?');
await p.click('#go');
await p.waitForSelector('[data-apply]');
await sleep(500);
await shot('5-offer');
await p.click('[data-apply]');
await p.waitForSelector('[data-apply]', { state: 'detached' });
check('Apply runs the offered change', await p.isVisible('.did >> text=185'));
// the tick stays beside its line, never on a row of its own (13 Dec preview run)
check('the tick sits beside the logged line', await p.$eval('.did', (d) => Math.abs(d.querySelector('i').getBoundingClientRect().top - d.querySelector('span').getBoundingClientRect().top) < 8));

// 6a. an offer accepted in words retires its Apply button, so it can't be applied twice (Codex, PR #144)
await p.fill('#say', 'push protein higher?');
await p.click('#go');
await p.waitForSelector('[data-apply]');
await sleep(900);
// a different change of the same kind leaves the offer standing
await p.fill('#say', 'set my fat target to 70');
await p.click('#go');
await p.waitForSelector('text=Fat target set');
await sleep(300);
check('an unrelated change keeps the Apply button', (await p.locator('[data-apply]').count()) === 1);
// a yes counts only right after the offer
await p.fill('#say', 'push protein higher?');
await p.click('#go');
await p.waitForFunction(() => document.querySelectorAll('[data-apply]').length === 2);
await sleep(900);
await p.fill('#say', 'yes please');
await p.click('#go');
await p.waitForSelector('.did >> text=→ 190'); // the receipt, not the Coach's own words, says it
await sleep(300);
check('a yes in words retires that offer\'s Apply button', (await p.locator('[data-apply]').count()) === 1);

// 6b. a big question says what the wait is
await p.fill('#say', 'make me a training plan for the next 8 weeks');
await p.click('#go');
await p.waitForSelector('.wait small:not([hidden])');
check('a big question says it takes about half a minute', /half a minute/.test(await p.textContent('.wait small')));
await shot('5b-big-wait');
await p.waitForSelector('text=Three full-body days');
check('the request for it went to the big brain', sent.at(-1).body.model === 'claude-opus-5-5', sent.at(-1).body.model);
await sleep(900);

// 7. thumbs-down keeps the whole turn
await p.locator('.msg.co').filter({ hasText: 'under your protein target' }).locator('[data-thumb=down]').click();
await p.waitForSelector('.why input');
await p.fill('.why input', 'too vague');
await shot('6-why');
await p.click('.why .solid');
const fb = await p.evaluate(() => JSON.parse(localStorage.getItem('a2:coach.feedback')));
check('the thumbs-down is saved with its note, message and facts', fb.length === 1 && fb[0].thumb === 'down' && fb[0].note === 'too vague' && fb[0].said === 'how is my protein?' && /FACTS|Targets|target/i.test(fb[0].facts) && fb[0].earlier.length === 6 && fb[0].said === 'how is my protein?', { n: fb.length });

// 8. settings, export, and the talk survives a reload
await p.click('#menuB');
await sleep(600);
await shot('7-settings');
check('settings count the rating', /1 rating · 1 thumbs-down/.test(await p.textContent('#fbS')));
const dl = p.waitForEvent('download');
await p.click('#fbB');
const file = await dl;
check('one tap exports the ratings as a file', /^aven2-coach-feedback-\d{4}-\d\d-\d\d\.json$/.test(file.suggestedFilename()), file.suggestedFilename());
await p.click('#scrim', { position: { x: 20, y: 20 } });
await p.reload();
await p.waitForSelector('.msg.co [data-thumb]');
check('the talk is still there after a reload', (await p.locator('.msg.me').count()) === 9);
check('the key never reaches the page text', !(await p.content()).includes('sk-ant-test'));

// 8b. web search: the Brave key in Settings, the search line, the streamed answer, the numbered source (a non-food
// question: a food's figures come from the food database, never from this search; Codex, PR #176)
const searchedFor = [];
await p.route('https://aven-search.omaralawi1000.workers.dev/**', async (route) => {
  searchedFor.push({ url: route.request().url(), key: route.request().headers()['x-subscription-token'] });
  await new Promise((res) => setTimeout(res, 700));
  await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ grounding: { generic: [{ url: 'https://uww.org/events/worlds-2027', title: 'Senior World Championships 2027', snippets: ['The 2027 Senior World Championships are in Las Vegas, 11-19 September 2027.'] }] } }) });
});
await p.click('#menuB'); await sleep(500);
check('Settings says how to turn web search on', /Brave Search key/.test(await p.textContent('#webS')));
await p.click('#webB');
await p.waitForSelector('text=Add your Brave Search key');
await p.fill('.setup input', 'BSAtest0123456789abcdefghij');
await p.click('.setup .solid');
await p.fill('#say', 'Look up when the 2027 wrestling Worlds are.');
await p.click('#go');
await p.waitForSelector('text=Searching: when the 2027 wrestling Worlds are');
await shot('8-searching');
check('the search line shows what it looks up', true);
await p.waitForSelector('a.src.web');
await sleep(700);
await shot('9-searched');
const lastCo = p.locator('.msg.co').last();
check('the streamed answer shows with its source number and a link to the source', (await lastCo.locator('sup.cite').count()) === 1 && (await lastCo.locator('a.src.web').getAttribute('href')) === 'https://uww.org/events/worlds-2027' && /uww\.org/.test(await lastCo.locator('a.src.web').textContent()));
check('the relay got the query, Denmark and the key from this phone', searchedFor.length === 1 && /q=when(?:\+|%20)the(?:\+|%20)2027/.test(searchedFor[0].url) && /country=DK/.test(searchedFor[0].url) && searchedFor[0].key === 'BSAtest0123456789abcdefghij', searchedFor);
check('Claude got the passages fenced and the search tool', /<untrusted source="web">[\s\S]*uww\.org/.test(String(sent.at(-1).body.messages.at(-1).content)) && sent.at(-1).body.tools?.[0]?.name === 'search' && sent.at(-1).body.stream === true);
await p.click('#menuB'); await sleep(500);
check('Settings counts the search', /On · 1 search this month/.test(await p.textContent('#webS')), await p.textContent('#webS'));
await p.click('#scrim', { position: { x: 20, y: 20 } });
check('the Brave key never reaches the page text', !(await p.content()).includes('BSAtest'));

// 9. Danish
await p.click('#menuB'); await sleep(500);
await p.click('[data-l=da]'); await sleep(300);
check('Danish words', (await p.textContent('#sheetH')) === 'Indstillinger' && (await p.getAttribute('#say', 'placeholder')) === 'Spørg din Coach…');
await p.click('#scrim', { position: { x: 20, y: 20 } });

await p.evaluate(() => localStorage.removeItem('a2:lang'));
await p.reload(); await p.waitForSelector('.msg.co [data-thumb]');
check('with no pick, the page follows the language in the data', (await p.getAttribute('#say', 'placeholder')) === 'Spørg din Coach…');
check('no page errors', errs.length === 0, errs);
console.log(out.join('\n'));
await browser.close(); srv.close();
process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
