// End-to-end checks of the app (Today + workout) in a real Chromium, with made-up data only (Jonas, tests/engine/fixtures/jonas.ts).
// Run: npm run build, then  node tests/e2e/app.mjs [url]   (default: serves dist/app itself; software GL, so no frame-rate claims)
// SHOTS=dir also saves a screenshot of each screen there.
import http from 'node:http';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { jonas } from '../engine/fixtures/jonas.ts';

const pw = await import('playwright').catch(() => import('/opt/node-tools/node_modules/playwright/index.mjs'));
const root = join(import.meta.dirname, '../../dist/app');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };
let srv = null, base = process.argv[2];
if (!base) {
  srv = http.createServer(async (q, r) => {
    let f = join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
    try { const d = await readFile(f); r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); r.end(d); } catch { r.writeHead(404); r.end(); }
  }).listen(0);
  base = `http://localhost:${srv.address().port}/`;
}
const SHOTS = process.env.SHOTS; if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
// the Galaxy S26 Ultra's screen in CSS pixels, in Aarhus
const ctx = await browser.newContext({ viewport: { width: 384, height: 800 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, timezoneId: 'Europe/Copenhagen', locale: 'en-GB' });
// the weather is the one outside address the app asks; answered here so the checks never depend on the network
await ctx.route('**/api.open-meteo.com/**', (r) => r.fulfill({ json: { current: { temperature_2m: 4.2, weather_code: 3, is_day: 0 }, daily: {} } }));
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
const ev = (f, a) => p.evaluate(f, a);
const out = [];
const check = (name, ok, info) => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${info !== undefined ? ' · ' + JSON.stringify(info) : ''}`);
const shot = (n) => (SHOTS ? p.screenshot({ path: join(SHOTS, `${n}.png`) }) : null);
const ready = (pred = '') => p.waitForFunction(`window.__aven && window.__aven.today() ${pred}`, null, { timeout: 30000 });
const open = async (q = '', pred = '') => { await p.goto(base + '?nosw&quiet' + q); await ready(pred); await sleep(400); };
// a tap on the dimmed sky closes whatever is open (the veil's own handler)
const tapOutside = () => ev(() => document.getElementById('veil').click());
const facts = () => ev(() => { const e = __aven.engine, ss = e.all('session'); const slots = (id) => new Set(e.all('slot').filter((x) => x.sessionId === id).map((x) => x.id));
  // the sessions this run made (the copied ones from old Aven start with old:)
  return ss.filter((s) => !s.id.startsWith('old:')).map((s) => ({ name: s.name, state: s.state, done: e.all('set').filter((x) => slots(s.id).has(x.slotId) && x.done).length })); });

// 1. a fresh phone: nothing to show is said plainly, and every number is a dash, not an example
const reqs = []; p.on('request', (r) => reqs.push(r.url()));
await open();
let r = await ev(() => ({ mode: __aven.today().mode, go: document.getElementById('start').dataset.go, nums: ['vSleep', 'vProt', 'vW'].map((id) => document.getElementById(id).textContent) }));
check('a fresh phone shows no made-up numbers, and a first step (log a weight)', r.mode === 'none' && r.go === 'weigh' && r.nums.every((n) => n === '–'), r);
await shot('01-fresh');

// 2. the type is ours: both faces load from this address, nothing from anywhere else
r = await ev(() => ({ hk: document.fonts.check('600 16px "Hanken Grotesk"'), br: document.fonts.check('600 40px "Bricolage Grotesque"') }));
const external = reqs.filter((u) => !u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:') && !u.includes('api.open-meteo.com'));
check('type is self-hosted and loaded; the weather is the only outside call', r.hk && r.br && external.length === 0, { ...r, external });

// 3. old Aven on the phone: one tap brings it in, old Aven itself is only read
const old = JSON.stringify(jonas({ today: 'push' }));
await ev((d) => localStorage.setItem('aven.v1', d), old);
await open();
r = await ev(() => ({ go: document.getElementById('start').dataset.go, hidden: document.getElementById('start').hidden }));
check('with old Aven data on the phone, Today offers to bring it', r.go === 'bring' && !r.hidden, r);
await p.click('#start');
await ready(".mode === 'planned'"); await sleep(600);
r = await ev(() => ({ lab: document.getElementById('heroLab').textContent, num: document.getElementById('heroNum').textContent, h: document.getElementById('heroH').textContent, start: document.getElementById('startTx').textContent,
  old: localStorage.getItem('aven.v1').length, flag: localStorage.getItem('a2:coach.aven') }));
check("after bringing it, Today is today's real plan: Push, bench up 2.5 kg", /Bench/.test(r.lab) && r.num.replace(/\s/g, '') === '82.5' && /Push/.test(r.h) && /Push/.test(r.start) && r.flag === '1', r);
check('old Aven is unchanged', (await ev(() => localStorage.getItem('aven.v1'))) === old);
r = await ev(() => ['vSleep', 'vProt', 'vW'].map((id) => document.getElementById(id).textContent));
check('the three numbers are the real ones (7h32 sleep, 27 g protein, 82.3 kg)', r[0] === '7h32' && r[1] === '27' && r[2] === '82.3', r);
await shot('02-today');

// 4. a weigh-in typed on Today is a real record, and Undo takes exactly it back
await p.click('[data-card="weight"]'); await sleep(700);
await p.fill('#wVal', 'abc'); await p.click('[data-wsave]'); await sleep(300);
r = await ev(() => __aven.engine.all('bodyweight').length);
check('a weigh-in that is not a weight is refused and nothing is saved', r === 14, r);
await p.fill('#wVal', '81,9'); await shot('03-weigh-in'); await p.click('[data-wsave]'); await sleep(700);
r = await ev(() => ({ n: __aven.engine.all('bodyweight').length, tile: document.getElementById('vW').textContent, last: __aven.tiles().weight }));
check('a weigh-in with a comma is saved and shown at once', r.n === 15 && r.tile === '81.9' && r.last.kg === 81.9, r);
await p.click('#toastUndo'); await sleep(500);
r = await ev(() => ({ n: __aven.engine.all('bodyweight').length, tile: document.getElementById('vW').textContent }));
check('Undo removes the weigh-in again', r.n === 14 && r.tile === '82.3', r);

// 5. a food tapped on Today counts at once, its name is text (never markup), and Undo removes it
await p.click('[data-card="food"]'); await sleep(700); await p.click('[data-add="skyr"]'); await sleep(600);
r = await ev(() => ({ p: __aven.tiles().protein.g, tile: document.getElementById('vProt').textContent }));
check('a quick food adds its protein to Today', r.p === 49 && r.tile === '49', r);
await p.click('#toastUndo'); await sleep(400); await tapOutside(); await sleep(500);
await ev(() => __aven.saver.addFood({ id: 'evil', name: '<img src=x onerror="window.__pwned=1">', p: 1, k: 1, c: 0, f: 0 }));
await p.click('[data-card="food"]'); await sleep(700);
r = await ev(() => ({ pwned: !!window.__pwned, imgs: document.querySelectorAll('#card img').length, text: document.getElementById('card').innerText.includes('<img') }));
check('a saved food name is shown as text, never run as markup', !r.pwned && r.imgs === 0 && r.text, r);
await ev(() => __aven.saver.removeFood('evil')); await tapOutside(); await sleep(500);

// 6. the workout: start, log a set, Undo it, log again; the engine holds every tap as it happens
await p.click('#start'); await sleep(1400);
r = await ev(() => ({ view: __aven.S.view, lift: document.getElementById('liftName').textContent, kg: document.getElementById('kg').textContent, bar: !document.getElementById('bar').hidden, race: !document.getElementById('race').hidden, tue: document.getElementById('tue').textContent }));
check('Start opens the workout on the first lift, with the plates and last time', r.view === 'workout' && /Bench/.test(r.lift) && r.kg.replace(/\s/g, '') === '82.5' && r.bar && r.race && /80 × 8/.test(r.tue), r);
await shot('04-workout');
await p.click('#log'); await sleep(1000);
let f = await facts();
check('a logged set is in the engine at once', f.some((s) => s.state === 'active' && s.done === 1), f);
await shot('05-rest');
await p.click('#undoSet'); await sleep(700);
f = await facts();
check('Undo un-logs it in the engine', f.some((s) => s.state === 'active' && s.done === 0), f);
await p.click('#log'); await sleep(1000); await p.click('#log'); await sleep(400); await p.click('#log'); await sleep(1000);

// 7. the app is killed mid-workout: it comes back in the workout, on the right set, with the rest still running
await p.waitForFunction(() => !__aven.engine.busy(), null, { timeout: 8000 });
await open('', "&& __aven.S.active");
await sleep(600);
r = await ev(() => ({ view: __aven.S.view, li: __aven.S.li, si: __aven.S.si, logged: __aven.S.logs[0].filter(Boolean).length, rest: !!__aven.S.rest }));
check('after the page is killed the workout comes back where it was', r.view === 'workout' && r.li === 0 && r.logged === 2 && (r.si === 2 || (r.rest && r.si === 1)), r);

// 8. finish: hold to finish, the finish screen, then Today shows the session as done, also after a reload
await p.click('#minimise'); await sleep(900);
r = await ev(() => ({ view: __aven.S.view, lab: document.getElementById('heroLab').textContent, start: document.getElementById('startTx').textContent }));
check('the workout can be put down: Today shows it running, with a way back', r.view === 'today' && r.lab.includes('Bench') && r.start.length > 0, r);
await p.click('#start'); await sleep(1200);
// the last bench set (after the rest, if it is still running), then finish early from the lift's card
if (await ev(() => !!__aven.S.rest)) { await p.click('#log'); await sleep(500); }
await p.click('#log'); await sleep(1600);
r = await ev(() => ({ card: document.getElementById('card').classList.contains('on'), hold: document.getElementById('log').classList.contains('hold') }));
check("the lift's last set opens its done card and turns the button into Hold to finish", r.card && r.hold, r);
await tapOutside(); await sleep(500);
const box = await p.locator('#log').boundingBox();
await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await p.mouse.down(); await sleep(1500); await p.mouse.up(); await sleep(2200);
r = await ev(() => ({ fin: document.getElementById('finH').textContent, on: document.getElementById('fin').classList.contains('on') }));
check('holding Finish ends the workout and names it', r.fin === 'Push, done' && r.on, r);
await shot('06-finish');
await p.click('#finGo'); await sleep(1500);
f = await facts();
check('the engine holds one finished Push with the three bench sets and nothing open', f.length === 1 && f[0].state === 'finished' && f[0].done === 3, f);
r = await ev(() => ({ lab: document.getElementById('heroLab').textContent, h: document.getElementById('heroH').textContent, mini: !document.getElementById('ridgeMini').hidden }));
check('Today shows the session done, with its ridge', /done/.test(r.lab) && r.mini, r);
await shot('07-today-done');
const doneBefore = r;
await open();
r = await ev(() => ({ lab: document.getElementById('heroLab').textContent, h: document.getElementById('heroH').textContent, mini: !document.getElementById('ridgeMini').hidden, active: __aven.S.active }));
check('after a reload Today still shows it done, the same way', r.lab === doneBefore.lab && r.h === doneBefore.h && r.mini && !r.active, r);

// 9. Danish stays after a reload, and every key the app wrote starts with a2:
await p.click('#me'); await sleep(400); await open();
r = await ev(() => ({ tab: document.querySelector('#dock [data-tab="train"] span').textContent, keys: Object.keys(localStorage).filter((k) => k !== 'aven.v1') }));
check('Danish stays after a reload, and every key starts with a2:', r.tab === 'Træn' && r.keys.length > 0 && r.keys.every((k) => k.startsWith('a2:')), r);
await shot('08-danish');

// 10. installable and offline: manifest and icons, then a second open with the network gone
const man = await (await ctx.request.get(base + 'manifest.webmanifest')).json();
const icons = await Promise.all(man.icons.map(async (i) => (await ctx.request.get(base + i.src)).status()));
check('manifest is standalone with working icons', man.display === 'standalone' && icons.every((c) => c === 200) && man.icons.some((i) => i.purpose === 'maskable'), { display: man.display, icons });
await p.goto(base + '?quiet'); await ready();
const sw = await ev(() => navigator.serviceWorker.ready.then((x) => !!x.active));
await sleep(1500);
await ctx.setOffline(true);
let offline = true; try { await p.reload(); await ready(); r = await ev(() => __aven.today().mode); } catch (e) { offline = false; r = String(e).slice(0, 120); }
await ctx.setOffline(false);
check('a saved app opens with no network', sw && offline, { sw, offline, r });

// 11. a second workout in the same open app starts clean: a finished one leaves its Hold to finish and a hidden mic behind
await ev(() => { document.getElementById('mic').hidden = true; document.getElementById('log').classList.add('hold'); });
await p.click('#dock [data-tab="train"]'); await sleep(600); await p.click('#card .rt'); await sleep(1600);
r = await ev(() => ({ view: __aven.S.view, mic: !document.getElementById('mic').hidden, hold: document.getElementById('log').classList.contains('hold'), rest: document.getElementById('faceRest').classList.contains('off') }));
check('a new workout opens on the set face, with the mic and no Hold to finish', r.view === 'workout' && r.mic && !r.hold && r.rest, r);

check('no errors on the page', errs.length === 0, errs);
console.log(out.join('\n'));
await browser.close(); srv?.close();
process.exit(out.some((l) => l.startsWith('FAIL')) ? 1 : 0);
