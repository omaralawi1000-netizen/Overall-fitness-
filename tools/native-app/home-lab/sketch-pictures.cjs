// The sketch's own pictures, to lay next to the ones the native land draws: one picture and everything its shaders were told, for each spot.
//   node sketch-pictures.cjs <the sketch's www folder> <where to put them> <width> <height> <pixels a point> [bare|full] <place:sun[:azimuth[:hour[:how far the widgets are up]]]> ...
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const [, , www, out, w, h, d, what, ...spots] = process.argv, PLACES = 'sf ci al ba tr cl me rb du ve fa gs bf'.split(' ');
(async () => {
  const server = http.createServer((q, r) => { const f = path.join(www, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }[path.extname(f)] || 'application/octet-stream' }); r.end(/places\.js$/.test(f) ? String(b).replace('const UV = new Map();', 'const UV = window.__UV = new Map();') : /home\.js$/.test(f) ? String(b).replaceAll('/ 1000, 0, 0.05)', '/ 1000, 0, 0.6)') : b);   // (a computer without a graphics chip draws a picture a second: it may take bigger steps to where everything rests)
  }); }).listen(0, '127.0.0.1');
  await new Promise(r => server.on('listening', r)); fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: Math.round(w / d), height: Math.round(h / d) }, deviceScaleFactor: +d, timezoneId: 'Europe/Copenhagen' });
  p.on('pageerror', e => console.log('page: ' + e.message));
  for (const s of spots) {
    const [pl, el, az = 220, hour = 12, up = 0] = s.split(':'), place = PLACES.indexOf(pl), t0 = Date.now();
    await p.addInitScript(i => localStorage.setItem('aven-place', JSON.stringify({ at: i })), place);
    await p.goto(`http://127.0.0.1:${server.address().port}/home.html?t=${hour}`); await p.waitForFunction(() => window.__ready && document.fonts.status === 'loaded', null, { timeout: 240000 }); await p.waitForTimeout(1500);
    if (what !== 'bare') { await p.evaluate(u => { if (u) HOME.test.wid.at(u); }, +up); await p.waitForFunction(() => !HOME.moving(), null, { timeout: 60000, polling: 200 }); }   // everything has come to rest
    const r = await p.evaluate(async ([o, bare]) => {
      HOME.bare(bare); await window.__set(o); const png = document.querySelector('canvas').toDataURL('image/png'), told = {};
      for (const [n, u] of __UV) told[n] = typeof u[1][0] === 'object' ? [...u[1][0]] : [...u[1]];
      return { png, told, strips: HOME.strips.map(q => [...q]), cut: HOME.strips.cut };
    }, [{ place, sunEl: +el, sunAz: +az, moonEl: -10, moonAz: 180, moonInc: 0, lst: 0, time: 60, wx: 'Clear', view: null, aurora: 0, season: 'Winter', hour: +hour, still: true, noInk: true }, what === 'bare']);
    const f = path.join(out, s.replace(/:/g, '_')); fs.writeFileSync(f + '.png', Buffer.from(r.png.split(',')[1], 'base64')); delete r.png; fs.writeFileSync(f + '.json', JSON.stringify(r)); console.log(s, Date.now() - t0, 'ms');
  }
  await b.close(); server.close();
})().catch(e => { console.log(e); process.exit(1); });
