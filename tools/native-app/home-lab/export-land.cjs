// Takes the look of Home's land out of the whole-app sketch and writes it where the app reads it: the shaders word for word,
// and every table about the 13 places as data. Nothing about the look is typed over by hand, so when the sketch changes,
// running this again is the whole change.
//   node tools/native-app/home-lab/export-land.cjs <the sketch's www folder>
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const www = process.argv[2]; if (!www) { console.error('Which www folder? (aven2/whole-app-.../www)'); process.exit(1); }
const out = path.join(__dirname, '../../../src/native/modules/aven-home/android/src/main/assets/land');
const read = (f) => fs.readFileSync(path.join(www, f), 'utf8');
const run = (code) => vm.runInNewContext(code, { Math, Float32Array, Uint8Array });
const between = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw new Error(`the sketch has changed: no "${a}" ... "${b}"`); return s.slice(i, j); };

const { vs, fs: frag } = run(`${read('glsl.js')}; GLSL`);
// the comments stay in the sketch; the phone gets the code alone
const bare = (s) => s.split('\n').map((l) => l.replace(/\/\/.*$/, '').trim()).filter(Boolean).join('\n') + '\n';

const places = read('places.js'), home = read('home.js'), shared = read('shared.js');
const T = run(`${between(places, 'const DEF = {', '// the 30 brightest stars')}
  ${between(places, 'const BRIGHT = ', '// the night\'s view')}
  ${between(places, 'const DUSK = {', 'const TIMES = ')}
  ${between(places, 'const WX = {', 'const SEASONS')}
  ${between(places, 'const MOM = {', 'let EVP')}
  ({ BRIGHT, DUSK, DUSK_OF, PLACES, WX, MOM })`);
const lightFrom = run(`(${shared.match(/LIGHT_FROM\s*[:=]\s*(\{[^}]*\})/)[1]})`);
const H = run(`${between(home, 'const WOOD = ', '// gap: as wide')}
  ${between(home, 'const lane = ', 'const DARKG')}
  ${between(home, 'const DARKG = ', '// the colour of the words')}
  ${between(home, 'const INKL = ', 'const along')}
  ${between(home, 'const PAL = ', 'const pal = ')}
  ({ WOOD, LAND, FEET, DRY, SHADE, DARKG, INKL, INKD, INK, PAL })`);
const G = run(`(${home.match(/LIGHT = (\{"al".*?\})[,;]/s)[1]})`);
const EL = run(`(${(home.match(/\bEL = (\[[^\]]*\])/) || read('health.js').match(/\bEL = (\[[^\]]*\])/))[1]})`);
for (const p of T.PLACES) {
  const k = p.prefix;
  p.dusk = T.DUSK[T.DUSK_OF[k]]; p.stand = H.LAND[k]; p.feet = H.FEET[k]; p.dry = H.DRY[k] || 0; p.shade = H.SHADE[k] || 0; p.darkGround = H.DARKG[k] || 0;
  const ink = H.INK[k].slice(); ink[0] = lightFrom[k]; p.ink = { from: ink[0], light: ink[1], dark: ink[2], boost: ink[3] };
  p.light = G[k];
}
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'land.vert'), bare(vs));
fs.writeFileSync(path.join(out, 'land.frag'), bare(frag));
fs.writeFileSync(path.join(out, 'places.json'), JSON.stringify({ places: T.PLACES, stars: T.BRIGHT, weather: T.WX, moments: T.MOM, wood: H.WOOD, inkLight: H.INKL, inkDark: H.INKD, sunSteps: EL, clouds: H.PAL }));
const D = run(`${read('digits.js').replace('return { put,', 'return { CUT, STEPS, SHORT, LINE, LONG, put,')}; ({ cut: DIGITS.CUT, steps: DIGITS.STEPS, short: DIGITS.SHORT, line: DIGITS.LINE, long: DIGITS.LONG, words: DIGITS.WORDS })`);
fs.writeFileSync(path.join(out, 'digits.json'), JSON.stringify(D));
console.log(fs.readdirSync(out).map((f) => `${f} ${fs.statSync(path.join(out, f)).size}`).join('\n'));
