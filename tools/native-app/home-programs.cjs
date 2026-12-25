// Home draws its places in two ways (ONE in src/native/home/page/places.js): one program for all of them on a phone that can't
// make programs in the background, one for each place elsewhere. They have to give the same picture. This draws every place at
// five times of day both ways and says where they differ by more than one step of 255.
// After any change to the shader in index.html: node tools/native-app/home-programs.cjs <folder with the 13 places' pictures>
// Needs Playwright (CHROMIUM_PATH for a Chromium of your own).
const { chromium } = require('playwright'), fs = require('fs'), http = require('http'), path = require('path');
const pictures = process.argv[2], page = path.join(__dirname, '../../src/native/home/page');
const LIGHTS = {
  noon: { sunEl: 45, sunAz: 180, hour: 12 }, sunset: { sunEl: 3, sunAz: 250, hour: 19 }, dusk: { sunEl: -5, sunAz: 270, hour: 20.5 },
  night: { sunEl: -35, sunAz: 330, hour: 23, moonEl: 25, moonAz: 170 }, 'half past four': { sunEl: -14, sunAz: 40, hour: 4.5 },
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

(async () => {
  const server = http.createServer((q, r) => {
    const name = path.normalize(decodeURIComponent(q.url.split('?')[0])), file = [page, pictures].map((d) => path.join(d, name)).find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
    r.writeHead(file ? 200 : 404, { 'content-type': TYPES[path.extname(name)] || 'application/octet-stream' }); if (file) fs.createReadStream(file).pipe(r); else r.end();
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const [each, one] = await Promise.all(['each', 'one'].map(async (way) => {
    const tab = await browser.newPage({ viewport: { width: 300, height: 590 } });
    await tab.addInitScript(() => { let s = 7; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; });   // the same grain twice
    await tab.goto(`http://127.0.0.1:${server.address().port}/index.html?${way}`);
    await tab.waitForFunction(() => window.__set && window.__tFirst, null, { timeout: 120_000 });
    return tab;
  }));
  const draw = (tab, o) => tab.evaluate(async (o) => {
    await window.__set(o); const c = document.getElementById('c'), k = document.createElement('canvas'); k.width = c.width; k.height = c.height;
    const g = k.getContext('2d'); g.drawImage(c, 0, 0); return [HOME.PLACES[o.place].name, btoa(Array.from(g.getImageData(0, 0, k.width, k.height).data, (v) => String.fromCharCode(v)).join(''))];
  }, o);
  let worst = 0;
  for (let place = 0; place < 13; place++) for (const [light, at] of Object.entries(LIGHTS)) {
    const [[name, a], [, b]] = await Promise.all([each, one].map((tab) => draw(tab, { place, time: 60, ...at })));
    const x = Buffer.from(a, 'base64'), y = Buffer.from(b, 'base64'); let most = 0, sum = 0; for (let i = 0; i < x.length; i++) { most = Math.max(most, Math.abs(x[i] - y[i])); sum += x[i]; }
    if (sum / x.length < 70) console.log(name, light, 'is nearly black: nothing was drawn?');
    if (most > 1) console.log(name, light, 'differs by', most); worst = Math.max(worst, most);
  }
  console.log(worst > 1 ? 'The two ways differ.' : 'The same picture both ways, 13 places at five lights.');
  await browser.close(); server.close(); process.exit(worst > 1 ? 1 : 0);
})();
