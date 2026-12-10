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
  const pathname = decodeURIComponent(q.url.split('?')[0]);
  let f = pathname.startsWith('/engine/') ? join(root, '..', pathname) : join(root, pathname.replace(/^\/app\//, '/')); if (f.endsWith('/')) f += 'index.html';
  try { const d = await readFile(f); r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); r.end(d); } catch { r.writeHead(404); r.end(); }
}).listen(0);
const base = `http://localhost:${srv.address().port}/coach.html`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await pw.chromium.launch();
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
  if (/make me a training plan/.test(last)) { await new Promise((res) => setTimeout(res, 1500)); r = reply('Three full-body days: Monday, Wednesday, Friday.'); }
  else if (/Ask me after wrestling practice/.test(last)) r = reply('Okay.', [{ how: 'do', name: 'check_in', after: 'wrestling', question: 'How did the earlier lunch feel at practice?', eventDay: '', memoryId: '' }]);
  else if (/tapped More/.test(last)) r = reply(String(body.messages.at(-2)?.content).includes('Undone:')
    ? 'Keep a glass nearby and sip with meals.' : 'Spread it over the morning, a glass with each meal.');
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
await p.fill('#say', 'log 500 ml water and tell me when to drink more');
await p.click('#go');
await p.waitForSelector('[data-undo]');
await sleep(600);
await shot('4-did');
check('the change shows as done with Undo', await p.isVisible('.did >> text=500'));
check('the water is in the data', (await water()) === w0 + 1);
// More describes a write only while its receipt still holds.
await p.click('[data-more]');
await p.waitForSelector('.card .more');
check('More unfolds under the current answer', (await p.textContent('.card .more')).includes('Spread it'));
await p.click('[data-undo]');
await sleep(400);
check('Undo takes it back', (await water()) === w0 && (await p.isVisible('.did.undone')));
check('Undo clears the previously displayed detail', await p.locator('.msg.co').last().locator('.card .more').count() === 0);
await p.locator('.msg.co').last().locator('[data-more]').click();
await p.locator('.card .more').filter({ hasText: 'Keep a glass nearby' }).waitFor();
const refreshedMore = sent.at(-1).body;
const priorAnswer = String(refreshedMore.messages.at(-2)?.content);
check('More explains the advice after Undo using fresh facts and the remaining receipts',
  priorAnswer.includes('Undone: logged 500 ml water') && !priorAnswer.includes('(Done in the app:') &&
  !JSON.stringify(refreshedMore.system).includes('today.water: 500 ml') && !(await p.locator('.card .more').last().innerText()).includes('Spread it'));

// 6. an offer: nothing changes until Apply
await p.fill('#say', 'how is my protein?');
await p.click('#go');
await p.waitForSelector('[data-apply]');
await sleep(500);
await shot('5-offer');
await p.click('[data-apply]');
await p.waitForSelector('[data-apply]', { state: 'detached' });
check('Apply runs the offered change', await p.isVisible('.did >> text=185'));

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
await p.locator('.msg.co').last().locator('.did').filter({ hasText: /protein target 185 → 190 g/ }).waitFor();
check('the accepted protein target has Undo', await p.locator('.msg.co').last().locator('[data-undo]').isVisible());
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
await p.locator('.msg.co').filter({ hasText: 'You are under your protein target most days.' }).locator('[data-thumb=down]').click();
await p.waitForSelector('.why input');
await p.fill('.why input', 'too vague');
await shot('6-why');
await p.click('.why .solid');
const fb = await p.evaluate(() => JSON.parse(localStorage.getItem('a2:coach.feedback')));
check('the thumbs-down is saved with its note, message and facts', fb.length === 1 && fb[0].thumb === 'down' && fb[0].note === 'too vague' && fb[0].said === 'how is my protein?' && /FACTS|Targets|target/i.test(fb[0].facts) && fb[0].earlier.length === 4 && fb[0].said === 'how is my protein?', { n: fb.length });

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
check('the talk is still there after a reload', (await p.locator('.msg.me').count()) === 8);
check('the key never reaches the page text', !(await p.content()).includes('sk-ant-test'));

// 9. Danish
await p.click('#menuB'); await sleep(500);
await p.click('[data-l=da]'); await sleep(300);
check('Danish words', (await p.textContent('#sheetH')) === 'Indstillinger' && (await p.getAttribute('#say', 'placeholder')) === 'Spørg din Coach…');
await p.click('#scrim', { position: { x: 20, y: 20 } });

await p.evaluate(() => localStorage.removeItem('a2:lang'));
await p.reload(); await p.waitForSelector('.msg.co [data-thumb]');
check('with no pick, the page follows the language in the data', (await p.getAttribute('#say', 'placeholder')) === 'Spørg din Coach…');
// A real Coach page schedules the invitation. A later open imports the completed practice and displays one question.
await p.fill('#say', 'Ask me after wrestling practice how my earlier lunch felt.');
await p.click('#go');
await p.waitForFunction(() => document.querySelectorAll('.did').length > 0 && [...document.querySelectorAll('.did')].some((el) => el.textContent.includes('How did the earlier lunch feel')));
const recorded = () => p.evaluate(() => JSON.parse(localStorage.getItem('a2:coach.msgs')).filter((m) => m.role === 'checkIn').length);
await p.reload(); await p.waitForSelector('.msg.co [data-thumb]');
check('no practice recorded yet means silence', (await recorded()) === 0);
await p.evaluate(() => {
  const d = JSON.parse(localStorage.getItem('aven.v1'));
  const now = new Date();
  const day = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  d.activities.push({ id: 'check-in-practice', kind: 'wrestling', date: day, at: now.getTime(), durationSec: 1800 });
  localStorage.setItem('aven.v1', JSON.stringify(d));
});
await p.reload();
await p.waitForSelector('.card.note:text-is("How did the earlier lunch feel at practice?")');
await p.reload(); await p.waitForSelector('.card.note:text-is("How did the earlier lunch feel at practice?")');
check('the next logged practice produces one persistent question', (await recorded()) === 1);
const sentBeforePrivacy = sent.length;
await p.fill('#say', "Don't ask me about consistency again. Don't save the reason about my family.");
await p.click('#go');
await p.waitForFunction(() => [...document.querySelectorAll('.did')].some((el) => /topic turned off|emnet slået fra/.test(el.textContent)));
await p.reload(); await p.waitForSelector('.msg.co [data-thumb]');
check('a private withdrawal keeps the preference and leaves its explanation out of the stored chat', sent.length === sentBeforePrivacy && await p.evaluate(() =>
  ['a2:coach.talk', 'a2:coach.msgs'].every((key) => !localStorage.getItem(key).includes('my family')) &&
  document.querySelector('#log').textContent.includes('Private check-in request')));
// One online Coach-only visit under the deployment subpath also installs the workout for an offline gym session.
const gym = await browser.newContext({ viewport: { width: 384, height: 832 }, isMobile: true, locale: 'en-GB' });
let providerCalls = 0;
await gym.route('https://api.anthropic.com/**', (route) => { providerCalls++; return route.abort(); });
const app = new URL('./app/', base);
const firstVisit = await gym.newPage();
await firstVisit.goto(new URL('coach.html?first', app).href);
await firstVisit.waitForFunction(() => !!navigator.serviceWorker.controller);
await firstVisit.close();
await gym.setOffline(true);
const workout = await gym.newPage();
const workoutResponse = await workout.goto(new URL('./?workout', app).href);
await workout.waitForFunction(() => window.__ready && window.__saver, null, { timeout: 90000 });
check('a first Coach-only visit installed the workout for an offline open', workoutResponse.fromServiceWorker() && await workout.evaluate(() => !navigator.onLine));
await workout.evaluate(() => window.__aven.startWorkout());
await workout.waitForFunction(() => window.__saver.engine.all('set').length > 1 && !window.__saver.engine.busy());
await workout.evaluate(() => window.__aven.logSet());
await workout.waitForFunction(() => window.__saver.engine.all('set').some((s) => s.done));
const shortChat = await gym.newPage();
const chatResponse = await shortChat.goto(new URL('coach.html?reopen', app).href);
await shortChat.getByRole('button', { name: 'I have 15 minutes left' }).click();
check('an offline reopen loaded the Coach at its own address', chatResponse.fromServiceWorker() && await shortChat.title() === 'Aven Coach');
const useFinish = shortChat.locator('[data-apply]');
await useFinish.waitFor();
check('the no-key workout preview names the remaining lifts', /bench/i.test(await useFinish.textContent()));
await useFinish.click();
await shortChat.locator('[data-undo]').waitFor();
await workout.waitForFunction(() => window.__saver.engine.all('set').some((s) => s.trimmed));
check('a workout shortened from chat kept the logged set', await workout.evaluate(() => window.__saver.engine.all('set').some((s) => s.done && !s.trimmed)));
await shortChat.locator('[data-undo]').click();
await workout.waitForFunction(() => window.__saver.engine.all('set').every((s) => !s.trimmed));
check('chat Undo restored the pending workout without any provider call', providerCalls === 0);
await workout.evaluate(() => { window.__aven.minimise(); window.__aven.show('coach'); });
await workout.fill('#askI', 'Log 250 ml water');
await workout.click('#askGo');
await workout.waitForURL(/\/app\/coach\.html$/);
await workout.locator('.did').filter({ hasText: /250 ml/ }).waitFor();
await workout.reload();
await workout.locator('.did').filter({ hasText: /250 ml/ }).waitFor();
check('a free-form question from Window reaches the real Coach once, offline', providerCalls === 0 &&
  await workout.locator('.did').filter({ hasText: /250 ml/ }).count() === 1 &&
  await workout.evaluate(() => !history.state?.avenWindowQuestion && !location.href.includes('250')));
await gym.close();
// Screen-reader semantics for an offered move, including a real failed IndexedDB write followed by a retry.
const moveCtx = await browser.newContext({ viewport: { width: 384, height: 832 }, locale: 'en-GB', timezoneId: 'UTC' });
const setupMove = await moveCtx.newPage();
await setupMove.clock.setFixedTime(new Date('2026-11-03T12:00:00Z'));
await setupMove.goto(new URL('./', base).href);
await setupMove.waitForFunction(() => window.__ready && window.__saver && !window.__saver.engine.busy());
await setupMove.evaluate(async () => {
  const engine = window.__saver.engine;
  const prior = engine.all('plan')[0];
  const routine = { id: 'receipt-pull', kind: 'routine', name: 'Pull', items: [] };
  const book = { mode: 'weekly', weekly: { 4: routine.id }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: {} };
  const result = await engine.commit({ type: 'fixture', label: 'Thursday Pull', ops: [
    { op: 'create', record: routine },
    prior ? { op: 'update', id: prior.id, set: book } : { op: 'create', record: { id: 'receipt-plan', kind: 'plan', ...book } },
  ] });
  if (result.status !== 'saved') throw Error(result.status);
  localStorage.setItem('a2:lang', 'en');
  localStorage.setItem('a2:coach.key', JSON.stringify('sk-ant-test-0123456789abcdefghijkl'));
  localStorage.setItem('a2:coach.aven', JSON.stringify('no'));
});
const moveUI = await moveCtx.newPage();
await moveUI.clock.setFixedTime(new Date('2026-11-03T12:00:00Z'));
await moveUI.route('https://api.anthropic.com/**', (route) => route.fulfill({ json: reply('Skal jeg flytte dit Pull-pas til fredag?', [
  { how: 'offer', name: 'move_session', from: '2026-11-05', to: '2026-11-06' },
]) }));
await moveUI.goto(base);
await moveUI.locator('[data-start]').first().waitFor();
await moveUI.fill('#say', 'Kan du flytte mit Pull-pas til fredag?');
await moveUI.click('#go');
const applyMove = moveUI.getByRole('button', { name: /Anvend: flyttede Pull.*fre 6/ });
await applyMove.waitFor();
// Reload also exercises the language saved with the offer.
await moveUI.reload();
await applyMove.waitFor();
await moveUI.evaluate(() => {
  window.receiptAnnouncements = [];
  const status = document.getElementById('coachStatus');
  new MutationObserver(() => window.receiptAnnouncements.push(status.textContent)).observe(status, { childList: true });
  const transact = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function(stores, mode, ...rest) {
    if (mode === 'readwrite' && Array.from(stores).includes('actions')) {
      IDBDatabase.prototype.transaction = transact;
      throw new DOMException('Simulated storage limit', 'QuotaExceededError');
    }
    return transact.call(this, stores, mode, ...rest);
  };
});
await applyMove.click();
const retryMove = moveUI.getByRole('button', { name: /Prøv igen:.*Pull/ });
await retryMove.waitFor();
const readMoves = () => setupMove.evaluate(async () => {
  const engine = window.__saver.engine;
  await engine.reload();
  return { overrides: engine.all('plan')[0].overrides, count: (await engine.allActions()).filter(a => a.type === 'coach.move_session').length };
});
const afterFailure = await readMoves();
check('a failed move announces the error once, focuses retry and preserves Thursday', !afterFailure.count && !afterFailure.overrides.length
  && await retryMove.evaluate(el => document.activeElement === el)
  && await moveUI.evaluate(() => JSON.stringify(window.receiptAnnouncements) === JSON.stringify(['Den ændring kunne ikke laves.'])));
await retryMove.click();
const undoMove = moveUI.getByRole('button', { name: 'Fortryd', exact: true });
await undoMove.waitFor();
const afterSave = await readMoves();
const receipt = 'Gjort: flyttede Pull tor 5. nov. → fre 6. nov.';
check('a verified move announces Friday once in Danish, exposes the status and focuses Undo', afterSave.count === 1
  && afterSave.overrides.some(o => o.date === '2026-11-06' && o.routineId === 'receipt-pull')
  && await moveUI.getByRole('status').textContent() === receipt
  && await moveUI.getByRole('status').getAttribute('lang') === 'da'
  && await moveUI.evaluate(text => window.receiptAnnouncements.filter(a => a === text).length === 1, receipt)
  && await undoMove.evaluate(el => document.activeElement === el));
await moveUI.keyboard.press('Enter');
await moveUI.locator('.did.undone').waitFor();
check('keyboard-reachable Undo restores the original session', !(await readMoves()).overrides.length);
await moveCtx.close();
// A new athlete without a key can record exact measurements with the network disconnected.
const noKey = await browser.newContext({ locale: 'en-GB' });
const measurePage = await noKey.newPage();
let measureCalls = 0;
measurePage.on('request', (req) => { if (req.url().includes('api.anthropic.com')) measureCalls++; });
await measurePage.goto(base);
await measurePage.waitForSelector('.setup input[type=password]');
await noKey.setOffline(true);
for (const [command, label] of [['Log 78 kg bodyweight.', '78 kg'], ['Log 300 ml of water.', '300 ml']]) {
  await measurePage.fill('#say', command);
  await measurePage.click('#go');
  await measurePage.locator('.did').filter({ hasText: label }).waitFor();
}
await measurePage.locator('[data-undo]').last().click();
await measurePage.locator('.did.undone').filter({ hasText: '300 ml' }).waitFor();
check('no key, offline: records bodyweight and water, and undoes water without a provider request', measureCalls === 0);
await noKey.setOffline(false);
await measurePage.reload();
await measurePage.locator('.did').filter({ hasText: '78 kg' }).waitFor();
check('the bodyweight receipt remains available after reopen', await measurePage.locator('.did').filter({ hasText: '78 kg' }).isVisible());
await noKey.close();
check('no page errors', errs.length === 0, errs);
await (await import('./coach-import.mjs')).coachImportSources(browser, base);
check('file consent, named device refresh and pausing keep the selected athlete’s data separate', true);
await (await import('./coach-receipts.mjs')).coachReceiptRecovery(browser, base);
await (await import('./coach-history.mjs')).coachHistory(browser, base);
await (await import('./coach-conversation-transfer.mjs')).conversationTransfer(browser, base);
check('interrupted Coach requests recover their original receipts and Undo after re-opening', true);
await (await import('./coach-set.mjs')).windowSetLog(browser, base);
check('Window set logging, Danish correction and Undo share the original workout row', true);
await (await import('./coach-weight.mjs')).sharedWeightHistory(browser, base);
check('Coach and Window share legacy weigh-ins, later measurements and action-specific Undo across open tabs', true);
await (await import('./coach-research.mjs')).researchAndInterrupt(browser, base);
check('a current urgent report interrupts a slow reply; verified research links survive reload', true);
console.log(out.join('\n'));
await browser.close(); srv.close();
process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
