// The still pictures Home stands on while its moving place gets ready (stand in src/native/home/page/places.js): the page's
// own picture of every place at nine heights of the sun, morning and evening apart, without number, moon or glass.
// Again whenever the look of a place changes: node tools/native-app/home-stills.cjs <folder with the 13 places' pictures> [first place] [last place]
// They land in that folder (<place>_s_<light>.webp). Needs Playwright (CHROMIUM_PATH for a Chromium of your own).
const { chromium } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path');
const [, , pictures, from = '0', to = '12'] = process.argv, page = path.join(__dirname, '../../src/native/home/page');
const LIGHTS = [['n', -14, 130], ['d', 22, 180], ...[-8, -5, -2.5, -0.5, 2, 5, 9].flatMap((el, i) => [[`a${i + 1}`, el, el > 4 ? 150 : 130], [`p${i + 1}`, el, el > 4 ? 210 : 230]])];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

(async () => {
  const server = http.createServer((q, r) => {
    const name = path.normalize(decodeURIComponent(q.url.split('?')[0])), file = [page, pictures].map((d) => path.join(d, name)).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    r.writeHead(file ? 200 : 404, { 'content-type': TYPES[path.extname(name)] || 'application/octet-stream' }); if (file) fs.createReadStream(file).pipe(r); else r.end();
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const tab = await browser.newPage({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 });   // the shape of the places' own pictures
  await tab.goto(`http://127.0.0.1:${server.address().port}/index.html`);
  await tab.waitForFunction(() => window.__set && window.__tFirst, null, { timeout: 120_000 });
  for (let place = +from; place <= +to; place++) for (const [light, sunEl, sunAz] of LIGHTS) {
    const [prefix, url] = await tab.evaluate(async (o) => {
      HOME.bare(true); await window.__set({ ...o, time: 0 }); await window.__set({ ...o, time: 0.02 });   // twice: the water shows the picture before
      return [HOME.PLACES[o.place].prefix, document.getElementById('c').toDataURL('image/webp', 0.72)];
    }, { place, sunEl, sunAz, moonEl: -30, aurora: 0, noInk: true, wx: 'Clear' });
    fs.writeFileSync(path.join(pictures, `${prefix}_s_${light}.webp`), Buffer.from(url.split(',')[1], 'base64')); console.log(prefix, light);
  }
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
