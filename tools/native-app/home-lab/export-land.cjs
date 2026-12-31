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

// The glass itself is drawn by the app's own views (assets/glass), so they stay with the words on them. What lies behind it is the land's:
// the finishing pass once more, small and soft all over, up to where the glass would take on its own colour. (uAt: where in the picture it is put)
const swap = (s, a, b) => { if (s.split(a).length !== 2) throw new Error(`the sketch has changed: "${a}" is there ${s.split(a).length - 1} times`); return s.replace(a, () => b); };
let land = swap(frag, '\nvoid main() {\n  vec2 fc = gl_FragCoord.xy;\n', '\n#ifdef FROST\nuniform vec2 uAt;\n#endif\nvoid main() {\n  vec2 fc = gl_FragCoord.xy;\n#ifdef FROST\n  fc -= uAt;\n#endif\n');
land = swap(land, ', bar = false;\n  if (nearG) {\n', ', bar = false;\n#ifdef FROST\n  nearG = false; gD = -1e4; gP = gAl = gCv = 1.0;\n#endif\n  if (nearG) {\n');
// no number in it (glass never shows it), and hardly any grain: that comes on at the screen's own pixels, with the glass
land = swap(land, '\n  float nA = numL(sN, 0.0);\n', '\n#ifdef FROST\n  float nA = 0.0;\n#else\n  float nA = numL(sN, 0.0) * uNumE.y;\n#endif\n');
// the digits themselves can be away (.y, while they fly over the glass) and their light and reflection still there: those go and come slower (NumberPage.echo)
land = swap(land, 'uniform float uNumE;', 'uniform vec2 uNumE;'); land = swap(land, ' * edge * uNumE * ', ' * edge * uNumE.x * ');
land = swap(land, '? numAt(0.0) : 0.0;', '? numAt(0.0) * uNumE.y : 0.0;'); land = swap(land, 'numFa(numAt(0.0), s, p, m)', 'numFa(numAt(0.0) * uNumE.y, s, p, m)'); land = swap(land, ', numAt(0.0) * rail);', ', numAt(0.0) * uNumE.y * rail);');
// the clouds of a trip go round in a circle: said here too, because the OnePlus's chip drew their edge out into flat streaks instead (30 Dec)
land = swap(land, 'vec3(x * B.x + A.w, ', 'vec3(fract(x * B.x + A.w), ');
land = swap(land, ' * (3.0 / 255.0);', ' * GRIT;'); land = swap(land, '\nvoid main() {\n', '\n#ifdef FROST\n#define GRIT (0.5 / 255.0)\n#else\n#define GRIT (3.0 / 255.0)\n#endif\nvoid main() {\n');

// Clouds, waves and mist are made of soft noise, asked for dozens of times a pixel. The sketch works out each of its corners; the app lays
// them ready (land/Noise.kt), under the one row of the axis picture so no further picture is needed, and takes four with one look. The same noise, cheaper.
const NOISE = 'float vn(vec2 x) { vec2 i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); vec4 c = texelFetch(uAX, (ivec2(i) & 255) + ivec2(0, 1), 0); vec2 m = mix(c.xz, c.yw, f.x); return mix(m.x, m.y, f.y); }';
land = swap(land, land.match(/float vn\(vec2 x\) \{[^}]*\}/)[0], NOISE);
// Blending by hand: the OnePlus's chip gives the nearest dot where it was asked to blend four (squares in the glass, stairs on the mountains, 31 Dec; why is not known).
// So the blur behind the glass and the enlarging of the land read single dots and mix them here. The same picture where a chip does blend.
const BLEND = `#ifdef FROST
vec4 blend(sampler2D s, vec2 uv, float l) { ivec2 z = textureSize(s, 0) - 1; vec2 p = uv * vec2(z + 1) - 0.5, f = fract(p); ivec2 i = ivec2(floor(p)), a = clamp(i, ivec2(0), z), b = clamp(i + 1, ivec2(0), z); return mix(mix(texelFetch(s, a, 0), texelFetch(s, ivec2(b.x, a.y), 0), f.x), mix(texelFetch(s, ivec2(a.x, b.y), 0), texelFetch(s, b, 0), f.x), f.y); }
#else
#define blend textureLod
#endif`;
const BLUR = land.match(/vec3 blurS\(vec2 fc, float R\) \{[\s\S]*?\n\}/)[0];
land = swap(land, BLUR, `${BLEND}\n${BLUR.replaceAll('textureLod(', 'blend(')}`);
land = swap(land, `  vec2 t0 = (c - 1.0) / uPs, t3 = (c + 2.0) / uPs, t1 = (c + w2 / w12) / uPs;
  vec4 m = textureLod(uScene, t1, 0.0), a = textureLod(uScene, vec2(t1.x, t0.y), 0.0), b = textureLod(uScene, vec2(t0.x, t1.y), 0.0), d = textureLod(uScene, vec2(t3.x, t1.y), 0.0), e = textureLod(uScene, vec2(t1.x, t3.y), 0.0);`,
  `vec2 g = w2 / w12; ivec2 z = textureSize(uScene, 0) - 1, i = ivec2(floor(c)), p0 = clamp(i - 1, ivec2(0), z), p1 = clamp(i, ivec2(0), z), p2 = clamp(i + 1, ivec2(0), z), p3 = clamp(i + 2, ivec2(0), z);
#define DOT(X, Y) dot_(ivec2(X.x, Y.y))
vec4 m = mix(mix(DOT(p1, p1), DOT(p2, p1), g.x), mix(DOT(p1, p2), DOT(p2, p2), g.x), g.y), a = mix(DOT(p1, p0), DOT(p2, p0), g.x), b = mix(DOT(p0, p1), DOT(p0, p2), g.y), d = mix(DOT(p3, p1), DOT(p3, p2), g.y), e = mix(DOT(p1, p3), DOT(p2, p3), g.x);`);
// On the way back from a page the place isn't drawn again: its two pictures, without the number's reflection and with it, fade into each other (Land.pair). uMelt below nought says how far.
land = swap(land, ', uMelt) : s / w;', ', uMelt) : uMelt < -0.001 ? mix(s / w, blend(uPrev, fc / uRes, l).rgb, -uMelt) : s / w;');
land = swap(land, 'vec4 crisp(vec2 uv, float sh) {', 'vec4 dot_(ivec2 p) { vec4 c = texelFetch(uScene, p, 0); return uMelt < -0.001 ? mix(c, texelFetch(uPrev, p, 0), -uMelt) : c; }\nvec4 crisp(vec2 uv, float sh) {');
land = swap(land, 'if (uSk > 0.97) return texelFetch(uScene, ivec2(gl_FragCoord.xy), 0);', 'if (uSk > 0.97) return dot_(ivec2(gl_FragCoord.xy));'); land = swap(land, ' * (1.0 - uMelt) * ', ' * (1.0 - max(uMelt, 0.0)) * ');
// at night the rock keeps its own light up to the sky, so the number behind it must end there too: half of it shone through the edge as a white rim (the OnePlus, 31 Dec)
land = swap(land, 'float a = n * m.r * thru * uSkyful;', 'float a = n * mix(m.r, smoothstep(0.40, 1.0, m.r), uNL) * thru * uSkyful;');
if (land.split('texture(uAX,').length !== 4 || land.split(', 0.5))').length < 4) throw new Error('the sketch reads its axis another way now');
land = land.replace(/(texture\(uAX, vec2\([^;]*?), 0\.5\)\)/g, '$1, 0.5 / 257.0))');

// the land that answers the Coach's voice: only where VOICE is asked for. Elsewhere it is a plain nought, so the chip leaves all of it out
land = swap(land, 'uniform vec4 uVk;', '\n#ifdef VOICE\nuniform vec4 uVk;\n#else\nconst vec4 uVk = vec4(0.0);\n#endif\n');

// A phone may allow a program as few as 224 numbers (a single float counts as four). The sketch keeps room for 24 panes of glass and packs the
// rest together; the app never has more than 20 (LandInput.PANES), which leaves its last pass with 219. The gym's own room and wood aren't here at all.
for (const n of ['uHb[24]', 'uHm[24]', 'uHt[24]']) land = swap(land, `uniform vec4 ${n};`, `uniform vec4 ${n.replace('24', '20')};`);
if (land.split('NL(24)').length !== 3) throw new Error('the sketch goes through its panes of glass another way now');
land = land.replaceAll('NL(24)', 'NL(20)');
land = swap(land, 'uniform float uWood;', 'const float uWood = 0.0;'); if (land.includes('uniform vec4 uGf;')) land = swap(land, 'uniform vec4 uGf;', 'const vec4 uGf = vec4(1.0);');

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
// The words beside the number lay on the windmills' sails and on the green mountain, where nobody can read them: there they stand on one line above it,
// as they do at the cliffs. (Until the sketch has it too.)
for (const k of ['ba', 'tr']) H.LAND[k].lab = 1;
H.LAND.ba.dx = -0.06;   // and the last digit doesn't lie on a sail either
for (const p of T.PLACES) {
  const k = p.prefix;
  p.dusk = T.DUSK[T.DUSK_OF[k]]; p.stand = H.LAND[k]; p.feet = H.FEET[k]; p.dry = H.DRY[k] || 0; p.shade = H.SHADE[k] || 0; p.darkGround = H.DARKG[k] || 0;
  const ink = H.INK[k].slice(); ink[0] = lightFrom[k]; p.ink = { from: ink[0], light: ink[1], dark: ink[2], boost: ink[3] };
  p.light = G[k];
}
// Every list is asked only for what is in it. Where no pane lies under a pixel its number is -1 (the pill on its own, with no widget in it): that read outside the list,
// and what a chip gives there is its own affair. And a loop that skips (`continue`) over a list made NVIDIA's compiler say the same of the rings on the water
// (C1068, the OnePlus's PC, 31 Dec): those go round without skipping, and the numbers of the past go upwards.
const within = (s) => {
  const all = (s, a, b, n) => { const k = s.match(a)?.length ?? 0; if (k !== n) throw new Error(`the sketch reads its lists another way now: ${a} is there ${k} times, not ${n}`); return s.replace(a, b); };
  s = all(s, /\b(uH[bmt])\[gI\]/g, '$1[max(gI, 0)]', 12); s = all(s, /\b(uH[mt])\[k\]/g, '$1[max(k, 0)]', 4);
  s = all(s, /int o = int\(uHn\.y\);/g, 'int o = clamp(int(uHn.y), 0, 19);', 3); s = all(s, /i < uFlN;/g, 'i < min(uFlN, 22);', 1);
  s = all(s, /for \(int i = NL\(4\); i >= 0; i--\) \{/g, 'for (int j = 0; j < NL(5); j++) { int i = 4 - j;', 2);
  return all(s, /if \(uRip\[i\]\.w < 0\.004\) continue;([\s\S]*?\bacc \+= [^;]*;)/g, 'if (uRip[i].w >= 0.004) {$1 }', 1);
};
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'land.vert'), bare(vs));
fs.writeFileSync(path.join(out, 'land.frag'), bare(within(land)));
fs.writeFileSync(path.join(out, 'places.json'), JSON.stringify({ places: T.PLACES, stars: T.BRIGHT, weather: T.WX, moments: T.MOM, wood: H.WOOD, inkLight: H.INKL, inkDark: H.INKD, sunSteps: EL, clouds: H.PAL }));
const D = run(`${read('digits.js').replace('return { put,', 'return { CUT, STEPS, SHORT, LINE, LONG, put,')}; ({ cut: DIGITS.CUT, steps: DIGITS.STEPS, short: DIGITS.SHORT, line: DIGITS.LINE, long: DIGITS.LONG, words: DIGITS.WORDS })`);
fs.writeFileSync(path.join(out, 'digits.json'), JSON.stringify(D));
console.log(fs.readdirSync(out).map((f) => `${f} ${fs.statSync(path.join(out, f)).size}`).join('\n'));
