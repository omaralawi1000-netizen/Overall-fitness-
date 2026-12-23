(() => {
const SET = (new URLSearchParams(location.search).get('set') || 'me');
// the journey: each finished workout carries you to the next place. hz = the waterline or horizon in the picture.
const DEF = { body: 0, mirror: 0, wave: 1, swell: 0, caustic: 0, lights: 0, sand: 0, heat: 0, refl: 1, grain: 0, falls: 0, steam: 0, spot: [0.5, 0.5],
  train: 0, spill: 0, forest: 0, par: 1, streak: 0,
  lean: 0.012,   // the most the picture leans across (drift and tilt together): more where the depth is smooth, less where edges tear
  // lit: the side the dawn and dusk pictures are lit from (the sun and the moon stay on it); zoom and pan per place;
  // starMir: stars in a calm mirror; aur: aurora tier (2 full, 1 low arc, 0.3 only in a great storm); climate remaps weather
  lit: 1, zoom: 1, pan: [0, 0], starMir: 0, aur: 0, climate: '', cityGlow: 0, dome: 0, beacon: null, turb: 0, starCap: 1, lightSet: 0, nightPlate: 0, auLift: 0,
  // the night sky: the place's latitude (null: where you are) and the way its camera faces (degrees from north); places
  // that can show the aurora face north, where it is; the southern places face south, to the Magellanic Clouds and Crux
  lat: null, view: 180, nightFlat: 0, nightGain: 1, nightDet: 0, grade: 1,
  // the depth pass (3 Dec 2026): motes in the air [kind, strength], one rare moment
  mote: [0, 0], moment: '' };
// the 30 brightest stars (Yale Bright Star Catalogue, tools/real_sky.py): RA, Dec (degrees, J2000), magnitude, colour index
const BRIGHT = [[101.29, -16.72, -1.46, 0.06], [95.99, -52.70, -0.72, 0.40], [213.92, 19.18, -0.04, 1.19], [219.90, -60.84, -0.01, 0.77], [279.23, 38.78, 0.03, 0.02], [79.17, 46.00, 0.08, 0.92], [78.63, -8.20, 0.12, -0.02], [114.83, 5.23, 0.38, 0.54], [24.43, -57.24, 0.46, -0.12], [88.79, 7.41, 0.50, 1.60], [210.96, -60.37, 0.61, -0.16], [297.70, 8.87, 0.77, 0.29], [68.98, 16.51, 0.85, 1.38], [247.35, -26.43, 0.96, 1.60], [201.30, -11.16, 0.98, -0.16], [116.33, 28.03, 1.14, 1.15], [344.41, -29.62, 1.16, 0.13], [191.93, -59.69, 1.25, -0.18], [310.36, 45.28, 1.25, 0.10], [186.65, -63.10, 1.33, -0.18], [152.09, 11.97, 1.35, -0.04], [104.66, -28.97, 1.50, -0.14], [187.79, -57.11, 1.63, 1.60], [263.40, -37.10, 1.63, -0.14], [81.28, 6.35, 1.64, -0.14], [81.57, 28.61, 1.65, -0.04], [138.30, -69.72, 1.68, 0.10], [84.05, -1.20, 1.70, -0.18], [332.06, -46.96, 1.74, -0.04], [193.51, 55.96, 1.77, 0.02]];
// the night's view: a photographer turns to the best of the sky. Each place keeps its own side (its view, plus or minus 70
// degrees) and, per night, faces the azimuth there that holds the most below the text at 21, 23, 1 and 3 o'clock: the
// Milky Way (the core brightest, Carina and Cygnus next) and the brightest stars. It stays for the night, so the sky turns
// as it should; a northern place faces north on an aurora night. December evenings: Cygnus in the north-west for the
// northern places, Orion over the alpine lake, Carina and the Magellanic Clouds over the southern ones
const GAL = (() => { const out = [], aG = 192.85948 * Math.PI / 180, dG = 27.12825 * Math.PI / 180;
  for (let l = 0; l < 360; l += 4) { const x = (122.93192 - l) * Math.PI / 180, d = Math.asin(Math.cos(dG) * Math.cos(x));
    const a = aG + Math.atan2(Math.sin(x), -Math.sin(dG) * Math.cos(x));
    const w = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(l * Math.PI / 180), 1.5) + 0.5 * Math.exp(-(((l - 290) / 30) ** 2));
    out.push([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d), w]); }
  for (const [ra, de, m] of BRIGHT) { const a = ra * Math.PI / 180, d = de * Math.PI / 180;
    out.push([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d), 0.35 * (1 + 0.6 * (1.5 - m))]); }
  return out; })();
function mwScore(lat, lst, az, hz, asp, sl0) {   // how much of the band a camera (as skyDir in the shader) holds below the text, above the land
  const f = 0.5 * asp / Math.tan(Math.PI / 6), tp = (hz - 0.5) / f, cp = 1 / Math.hypot(1, tp), spi = tp * cp;
  const sl = Math.sin(lat), cl = Math.cos(lat), sL = Math.sin(lst), cL = Math.cos(lst), sa = Math.sin(az), ca = Math.cos(az);
  let sc = 0;
  for (const [x, y, z, w] of GAL) {
    const a = x * cL + y * sL, b = x * sL - y * cL, E = -b, N = -a * sl + z * cl, Up = a * cl + z * sl;
    if (Up < 0.05) continue;
    const fw = E * sa + N * ca, rt = E * ca - N * sa, zc = fw * cp + Up * spi, yc = Up * cp - fw * spi;
    if (zc <= 0) continue;
    const px = 0.5 + rt * f / zc / asp, py = 0.5 - yc * f / zc;
    const top = sl0 ? sl0[Math.min(sl0.length - 1, Math.floor(px * sl0.length))] - 0.012 : hz;
    if (px > 0.04 && px < 0.96 && py > 0.26 && py < top) sc += w * Math.exp(-0.08 / Up);
  }
  return sc;
}
const viewCache = {};
// where the land begins in each column (picture y from the top), read back once from the sky mask's mip level 5
function skylineOf(tex) {
  const lv = 5, L = tex.low, w = L ? L.w : Math.max(1, tex.w >> lv), h = L ? L.h : Math.max(1, tex.h >> lv); let px = L && L.d;
  if (!px) {
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex.t, lv);
    px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
  }
  const out = new Float32Array(w);
  for (let x = 0; x < w; x++) { let y = 0; while (y < h && px[(y * w + x) * 4] >= 128) y++; out[x] = y / h; }
  return out;
}
function nightView(P, lst, hourNow, north, key) {
  if (north) return P.view > 90 && P.view < 270 ? 0 : P.view;
  if (key && viewCache[key] != null) return viewCache[key];
  const lat = (P.lat ?? state.lat) * Math.PI / 180, asp = P.day.w / P.day.h;
  let best = P.view, bs = -1;
  for (let dz = -70; dz <= 70; dz += 10) {
    const az = (P.view + dz + 360) % 360;
    let sc = 0.5 * Math.cos(dz * Math.PI / 180);   // a little loyalty to the place's own way
    for (const h of [21, 23, 1, 3]) sc += mwScore(lat, (lst + 15.04 * ((((h - hourNow) % 24) + 36) % 24 - 12)) * Math.PI / 180, az * Math.PI / 180, P.hz, asp, P.skyline);
    if (sc > bs) { bs = sc; best = az; }
  }
  if (key) viewCache[key] = best;
  return best;
}
const BS = new Float32Array(120), BSC = new Float32Array(32);
BRIGHT.forEach(([ra, de, m, bv], i) => { const a = ra * Math.PI / 180, d = de * Math.PI / 180;
  BS.set([Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d), m], i * 4); BSC[i] = bv; });
// one loop around the world: Denmark, Norway, the Faroes, Iceland, Greenland, then south through Europe and Africa,
// across to the salt flat and the Pacific, and home by the city
// dusk and dawn by climate (3 Dec 2026): z zenith, m middle, h horizon, b Belt of Venus, cl/ch lit clouds low/high,
// t land tint, w = [horizon band height, alpenglow, clouds lit only near the sun]
const DUSK = {
  // Danish December: a sun that barely clears the horizon, a long pale twilight; gold only under the clouds near the sun
  nordic: { s: [1.0, 0.76, 0.54], p: 0.45, z: [0.40, 0.47, 0.62], m: [0.72, 0.70, 0.78], h: [0.97, 0.83, 0.66], b: [0.88, 0.72, 0.76], cl: [1.06, 0.93, 0.76], ch: [1.0, 0.88, 0.88], t: [0.96, 0.97, 1.03], w: [0.45, 0.0, 0.7] },
  // the North Atlantic: moist air, rose and salmon clouds over a peach horizon, a cool grey-blue above
  atlantic: { s: [1.0, 0.64, 0.42], p: 0.10, z: [0.33, 0.41, 0.60], m: [0.74, 0.60, 0.70], h: [0.99, 0.73, 0.56], b: [0.86, 0.64, 0.72], cl: [1.06, 0.88, 0.74], ch: [1.0, 0.74, 0.80], t: [1.0, 0.99, 1.0], w: [0.35, 0.0, 0.3] },
  // Iceland and Greenland: clean cold air, a deep blue zenith, a thin amber band, alpenglow on the snow
  arctic: { s: [1.0, 0.70, 0.56], p: 0.15, z: [0.24, 0.32, 0.56], m: [0.60, 0.54, 0.74], h: [0.99, 0.76, 0.50], b: [0.84, 0.66, 0.78], cl: [1.04, 0.86, 0.80], ch: [0.98, 0.80, 0.88], t: [0.97, 0.98, 1.03], w: [0.22, 0.8, 0.4] },
  // the Alps: clear deep blue, pale gold low down, the peaks glowing rose
  alpine: { s: [1.0, 0.72, 0.60], p: 0.15, z: [0.22, 0.36, 0.64], m: [0.55, 0.62, 0.82], h: [1.0, 0.84, 0.62], b: [0.90, 0.70, 0.76], cl: [1.04, 0.87, 0.82], ch: [1.0, 0.84, 0.86], t: [1.0, 1.0, 1.0], w: [0.25, 1.0, 0.3], thin: 0.22 },   // salmon, not orange (Fable review 3)
  // the desert: dust lays a deep orange-red band low down, clear deep blue above it
  desert: { s: [1.0, 0.45, 0.20], p: 0.0, z: [0.18, 0.32, 0.64], m: [0.46, 0.54, 0.74], h: [0.94, 0.46, 0.24], b: [0.80, 0.56, 0.56], cl: [1.10, 0.76, 0.52], ch: [1.02, 0.68, 0.62], t: [1.06, 0.95, 0.86], w: [0.16, 0.0, 0.2] },
  // the high salt flat: thin clean air, the deepest blue, a clean orange-gold, a strong pink belt (and its mirror)
  altiplano: { s: [1.0, 0.62, 0.36], p: 0.05, z: [0.16, 0.26, 0.60], m: [0.54, 0.56, 0.80], h: [1.0, 0.72, 0.46], b: [0.92, 0.66, 0.76], cl: [1.06, 0.86, 0.70], ch: [1.0, 0.72, 0.82], t: [1.0, 1.0, 1.02], w: [0.20, 0.6, 0.3] },
  // the tropics: the most vivid, a magenta upper sky, towering clouds lit pink and orange
  tropic: { s: [1.0, 0.56, 0.32], p: 0.0, z: [0.30, 0.28, 0.60], m: [0.84, 0.48, 0.70], h: [1.0, 0.64, 0.34], b: [0.95, 0.60, 0.75], cl: [1.10, 0.80, 0.60], ch: [1.04, 0.60, 0.80], t: [1.03, 0.98, 0.98], w: [0.40, 0.0, 0.1] },
  // a city: haze, a muted brown-orange low down, a dull blue above
  city: { s: [0.96, 0.62, 0.40], p: 0.35, z: [0.36, 0.40, 0.54], m: [0.64, 0.57, 0.58], h: [0.86, 0.62, 0.44], b: [0.74, 0.60, 0.62], cl: [1.02, 0.86, 0.70], ch: [0.94, 0.80, 0.78], t: [1.02, 0.98, 0.93], w: [0.30, 0.0, 0.3] },
};
const DUSK_OF = { ba: 'nordic', bf: 'nordic', rb: 'nordic', fa: 'atlantic', cl: 'atlantic', ve: 'arctic', me: 'arctic', gs: 'arctic', al: 'alpine', du: 'desert', sf: 'altiplano', tr: 'tropic', ci: 'city' };
const ORDER = ['sf', 'ci', 'al', 'ba', 'tr', 'cl', 'me', 'rb', 'du', 've', 'fa', 'gs', 'bf'];
const PLACES = [
  { name: 'Barley field', sky: 'cumulus', skyOff: 0.0, prefix: 'ba', piv: 0.64, lean: 0.018, lat: 56.0, view: 20,  hz: 0.5218, grain: 1, turb: 1, dome: 0.12, aur: 0.3, auLift: 0.028, mote: [1, 1.0], moment: 'birds' },
  { name: 'Beech forest', sky: 'cumulus', skyOff: 0.379, prefix: 'bf', skyless: 1, lat: 55.7, view: 160,  hz: 0.66, forest: 1, dayEl: [-3, 2.2], trunk: [0.7544, -0.0341, 0.3738, -1.5651, 0.068, 0.5, 180], dome: 0.06, par: 1.8, aur: 0.3, mote: [2, 0.9],
    zoom: 1.25, pan: [-0.044, -0.070] },   // framed so the number stands in the gap between two near trunks, on the leaves (23 Dec 2026)
  { name: 'Rail bridge', sky: 'atlantic', skyOff: 0.758, prefix: 'rb', piv: 0.62, wet: 1, lat: 55.5, view: 340,  hz: 0.645, body: 0.85, refl: 0.55, wave: 0.8, streak: 1, train: 1, spot: [0.5, 0.6124],
    zoom: 1.25, pan: [0, -0.0154], aur: 1, lightSet: 1, dome: 0.16, auLift: 0.03 },
  { name: 'Waterfall cliffs', sky: 'atlantic', skyOff: 0.137, prefix: 'fa', lean: 0.006, wet: 1, lat: 62.1, view: 350,  hz: 0.507, body: 0.9, wave: 1.3, swell: 1, refl: 0.35, falls: 1, spot: [0.4956, 0.666],
    lit: -1, zoom: 1.06, pan: [0.05, 0], aur: 1, lightSet: 2, dome: 0.15, auLift: 0.06 },
  { name: 'Steam vent', sky: 'cumulus', skyOff: 0.516, prefix: 've', nightGain: 1.15, lat: 64.0, view: 10,  hz: 0.5449, steam: 1, spot: [0.50, 0.547], aur: 2, auLift: 0.10, lowLift: 2.4 },   // lowLift: its dark lava fields lifted near sunrise and sunset (at 3 degrees the ground was darker than after sunset, its bottom third near black under a bright sky: Fable review of round 4, 3 Dec 2026)
  { name: 'Glacier lagoon', sky: 'cirrus', skyOff: 0.895, prefix: 'me', lean: 0.018, wet: 1, wave: 0.5, lat: 64.05, view: 330,  hz: 0.577, ice: 1, lit: -1, aur: 2, starMir: 1, auLift: 0.165, mote: [3, 0.45], moment: 'ice' },
  { name: 'Cloud spill', sky: 'anvil', skyOff: 0.274, prefix: 'gs', piv: 0.62, nightGain: 0.78, moonGain: 0.62, nightDet: 1, lat: 65.6, view: 25,  hz: 0.4785, spill: 1, spot: [0.535, 0.505], lit: -1, aur: 2, auLift: 0.06 },
  { name: 'Sea cliffs', sky: 'atlantic', skyOff: 0.653, prefix: 'cl', lift: 4.0, wet: 1, lat: 58.9, view: 345,  hz: 0.509, body: 0.9, wave: 1.6, swell: 1, refl: 0.35, aur: 1, beacon: [0.1385, 0.3905], solid: [0.765, 0.517, 0.805, 0.553], auLift: 0.02 },
  { name: 'Alpine lake', sky: 'cumulus', skyOff: 0.032, prefix: 'al', lean: 0.018, lift: 1.0, wet: 1, lat: 46.5, view: 175,  hz: 0.6212, body: 0.25, wave: 0.7, lit: -1, starMir: 1, dome: 0.12, gaps: 1, moment: 'meteor' },
  { name: 'Desert dunes', sky: 'cirrus', skyOff: 0.411, prefix: 'du', nightFlat: 0.3, lat: -24.7, view: 190,  hz: 0.4397, sand: 1, heat: 1, lit: -1, climate: 'desert' },
  { name: 'Salt flat', sky: 'anvil', skyOff: 0.79, prefix: 'sf', moment: 'meteor', piv: 0.60, wet: 1, lat: -20.1, view: 170,  hz: 0.5006, body: 0.55, mirror: 0.55, wave: 0.45, heat: 0.5, starMir: 1 },
  { name: 'Island lagoon', sky: 'tradewind', skyOff: 0.169, prefix: 'tr', wet: 1, lat: -16.5, view: 185,  hz: 0.4949, body: 0.9, wave: 0.8, caustic: 1, refl: 0.5, pan: [0, 0.04], starMir: 1, climate: 'tropic' },
  { name: 'City bay', sky: 'cumulus', skyOff: 0.548, prefix: 'ci', lean: 0.018, wet: 1, lat: null, view: 180,  hz: 0.6103, body: 0.3, wave: 0.9, lights: 1, cityGlow: 1, starCap: 0.08, nightPlate: 1, moment: 'ferry' },
].filter(p => ORDER.includes(p.prefix)).sort((a, b) => ORDER.indexOf(a.prefix) - ORDER.indexOf(b.prefix)).map(p => ({ dir: '', ...DEF, ...p }));
// the moonless night sky per place, from its cause (3 Dec 2026; exposure kept at a long-exposure photo's: median Y ~0.013-0.02):
// a dry dark site (dunes, salt flat): the darkest, least saturated zenith, the most stars, strong airglow, green and orange;
// Denmark: hazy, paler, fewer stars, a warm low dome; the North Atlantic and Iceland: cooler, a thin green airglow band;
// the Alps: crisp and deep; the tropics: humid, a softer horizon; the city: the lightest sky, amber-brown, a few stars
const NSKY = {
  dk:     { zen: [0.050, 0.086, 0.268], hor: [0.182, 0.252, 0.455], air: [0.35, 0.30], stars: 0.72 },
  wood:   { zen: [0.056, 0.096, 0.270], hor: [0.178, 0.272, 0.445], air: [0.35, 0.30], stars: 0.72 },   // under the beeches: the mist takes the night's colour, cooler and quieter than an open sky
  desert: { zen: [0.046, 0.080, 0.330], hor: [0.175, 0.265, 0.590], air: [0.55, 0.45], stars: 1.0 },
  atl:    { zen: [0.040, 0.108, 0.295], hor: [0.165, 0.300, 0.500], air: [1.30, 0.70], stars: 0.92 },
  alp:    { zen: [0.048, 0.084, 0.340], hor: [0.185, 0.275, 0.560], air: [0.80, 0.60], stars: 1.0 },
  trop:   { zen: [0.046, 0.096, 0.325], hor: [0.185, 0.305, 0.560], air: [0.90, 0.80], stars: 0.95 },
  city:   { zen: [0.058, 0.086, 0.315], hor: [0.360, 0.290, 0.500], air: [0, 0], stars: 1.0 },   // zenith bluer, 3 Dec 2026 (grey-mauve read as murky)
};
const NSKY_OF = { ba: 'dk', bf: 'wood', rb: 'dk', fa: 'atl', ve: 'atl', me: 'atl', gs: 'atl', cl: 'atl', al: 'alp', du: 'desert', sf: 'desert', tr: 'trop', ci: 'city' };
for (const pl of PLACES) { pl.nsky = NSKY[NSKY_OF[pl.prefix]] || NSKY.trop; pl.starCap *= pl.nsky.stars; }
const TIMES = ['dawn', 'day', 'dusk'];
const ORBIT = { src: 'orbit.jpg', hz: 0.45 };

// weather presets: targets that the shader values ease toward
const WX = {
  Clear:  { cloud: 0.08, rain: 0, snow: 0, fog: 0, storm: 0, wind: 0.2 },
  Clouds: { cloud: 0.55, rain: 0, snow: 0, fog: 0, storm: 0, wind: 0.35 },
  Grey:   { cloud: 0.92, rain: 0, snow: 0, fog: 0.1, storm: 0, wind: 0.3 },
  Wind:   { cloud: 0.35, rain: 0, snow: 0, fog: 0, storm: 0, wind: 1.0 },
  Rain:   { cloud: 0.88, rain: 0.8, snow: 0, fog: 0.15, storm: 0, wind: 0.45 },
  Storm:  { cloud: 1.0, rain: 1.0, snow: 0, fog: 0.1, storm: 1, wind: 0.95 },
  Snow:   { cloud: 0.95, rain: 0, snow: 0.85, fog: 0.42, storm: 0, wind: 0.25 },
  Fog:    { cloud: 0.45, rain: 0, snow: 0, fog: 0.85, storm: 0, wind: 0.05 },
};
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

const canvas = document.getElementById('c');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: !!navigator.webdriver });   // kept between frames only for tests
if (!gl) {   // no WebGL here: the home without the place
  Object.assign(HOME, { state: { at: 0, fly: null, lat: 56.2, lon: 10.2 }, PLACES, flying: () => false, FLIGHT_MS: 1, sunEl: ms => sunPos(new Date(ms), 56.2, 10.2).el }); HOME.plain(); return;
}
canvas.addEventListener('webglcontextlost', () => location.reload());   // the phone took the chip away (it does that to pages out of sight): begin again, the app sends the day again
const src = id => document.getElementById(id).textContent;
// two programs (3 Dec 2026, compile time): the scene pass (the place, kept a frame so the water can mirror it) and the
// finishing pass (weather, the film grade, the melt). Both compile in the background: nothing here asks for a result until
// the driver says it is done, so the page never waits on the compiler; the poster shows until then
const PAR = /[?&]nopar/.test(location.search) ? null : gl.getExtension('KHR_parallel_shader_compile');   // ?nopar: test a browser without background compiling
const HALF = !!gl.getExtension('EXT_color_buffer_float');   // the scene in 16-bit float where it can be drawn into
const T0 = performance.now();
// a small log for a phone that stands still where a computer does not: HOME.log() in the console gives it as text
const LOG = [], say = s => { LOG.push(((performance.now() - T0) / 1000).toFixed(3) + ' ' + s); if (LOG.length > 600) LOG.splice(60, 100); };   // (the opening is kept)
HOME.log = () => LOG.join('\n');
const MOVE = { is: '', t: 0, n: 0, worst: 0, at: 0, js: 0 };
function sayMove(is, gap, js) {   // what moved, how many pictures it got, its longest standstill and when that was, the longest work of our own for one picture
  const M = MOVE, t = performance.now();
  if (is !== M.is) { if (M.n > 4) say(`${M.is}: ${M.n} pictures in ${((t - M.t) / 1000).toFixed(2)} s, ${(M.n * 1000 / (t - M.t)).toFixed(0)} a second, longest ${M.worst.toFixed(0)} ms at ${M.at.toFixed(2)} s, own work up to ${M.js.toFixed(0)} ms`); Object.assign(M, { is, t, n: 0, worst: 0, at: 0, js: 0 }); }
  M.n++; if (gap > M.worst && gap < 6e4) { M.worst = gap; M.at = (t - M.t) / 1000; } M.js = Math.max(M.js, js);
  if (gap > 60 && gap < 6e4 && is !== 'rest') say(`stood still ${gap.toFixed(0)} ms (${is}, own work ${js.toFixed(0)} ms)`);
}
const mkS = (type, s) => { const sh = gl.createShader(type); gl.shaderSource(sh, s); gl.compileShader(sh); return sh; };
const build = fs => { const p = gl.createProgram(); gl.attachShader(p, mkS(gl.VERTEX_SHADER, src('vs'))); gl.attachShader(p, mkS(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); say('program asked for: ' + (fs.match(/#define (POST|ONE|F_\w+)/g) || []).map(d => d.slice(8)).join(' ')); return { p, loc: new Map(), ok: false }; };
const FSRC = src('fs');
// on Windows Chrome draws WebGL through Direct3D, whose shader compiler unrolls every loop: there loop bounds come from a
// uniform (always 0 more), which it cannot see through
const D3D = (() => { const e = gl.getExtension('WEBGL_debug_renderer_info'); return /Direct3D|D3D/i.test(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : ''); })();
const head = defs => FSRC.replace('\n', '\n' + [D3D ? '#define NL(n) ((n) + uZero)' : '#define NL(n) (n)', ...defs.map(d => '#define ' + d)].join('\n') + '\n');
const PQ = build(head(['POST']));
// each place's scene program holds only what that place has (its water, train, falls, aurora...)
// A phone without background making stands still for up to 0.7 s for every program it makes. So there all places share one, made
// once under the poster (3 programs before, now 2), and no flight ever waits for one. ?each and ?one: test either on any browser
let ONE = !/[?&]each\b/.test(location.search) && (!PAR || /[?&]one\b/.test(location.search));
const ALL = ['ONE', 'SKY', 'NL', 'WATER', 'BODY', 'AUR', 'TRAIN', 'FALLS', 'STEAM', 'SPILL', 'FOREST', 'SAND', 'GRAIN', 'TURB', 'ICE', 'BEACON', 'CITY', 'SHORE', 'VILLAGE', 'CAUSTIC', 'HEAT', 'NDET', 'GAPS'].map((f, i) => (i ? 'F_' : '') + f);
const oneOf = pl => ONE && !pl.codeClouds;   // (a place whose cloud photo did not come draws its clouds in code, with a program of its own)
HOME.pastUnit = pl => (pl && pl.nightPlate && !oneOf(pl) ? 13 : 11);
const featOf = (pl, full = true) => oneOf(pl) ? ALL : [!pl.skyless && 'F_SKY', full && !pl.skyless && 'F_NL', pl.wet && 'F_WATER', pl.body > 0 && 'F_BODY', pl.aur > 0 && 'F_AUR', pl.train && 'F_TRAIN',
  pl.falls && 'F_FALLS', pl.steam && 'F_STEAM', pl.spill && 'F_SPILL', pl.forest && 'F_FOREST', pl.sand && 'F_SAND', pl.grain && 'F_GRAIN',
  pl.turb && 'F_TURB', pl.ice && 'F_ICE', pl.beacon && 'F_BEACON', (pl.lights || pl.nightPlate) && 'F_CITY', pl.lightSet === 1 && 'F_SHORE',
  pl.lightSet === 2 && 'F_VILLAGE', pl.caustic && 'F_CAUSTIC', pl.heat && 'F_HEAT', pl.nightDet && 'F_NDET', pl.codeClouds && 'F_CODECLOUDS', pl.gaps && 'F_GAPS'].filter(Boolean);
const PROGS = new Map();
function progFor(pl, full = true) {
  const f = featOf(pl, full), key = f.join(' ');
  if (!PROGS.has(key)) PROGS.set(key, build(head(f)));
  return PROGS.get(key);
}
window.__progs = () => [PQ.p, ...[...PROGS.values()].map(v => v.p)];
window.__progSrc = name => {   // for tools/progtime.mjs: 'post', a place prefix, or a prefix with '-lite'
  const [pre, lite] = name.split('-'), pl = PLACES.find(q => q.prefix === pre), f = pre === 'post' ? ['POST'] : featOf(pl, !lite);
  return { vs: src('vs'), fs: head(f), feats: f };
};
// a place is first drawn by its light program (no stars, moon or aurora: about 3.7 s less to compile at the rail bridge),
// then by the full one once it is ready, the night lights fading in over 1.5 s, like eyes getting used to the dark
const NLF = new Map(), LITE = new Set();   // place name -> when its full program was first ready; places drawn light
window.__nlf = () => ({ lite: [...LITE], full: [...NLF].map(([k, v]) => [k, Math.round(v.t), v.after]) });   // test: which places were drawn light, when their full program came
function sceneProg(pl, startFull) {
  if (!PAR) {   // no background compiling: only the full one, made while the poster stands or when a flight asks for it; never because the next place is near
    const key = featOf(pl, true).join(' '); if (!PROGS.has(key) && UP.live) return null;
    const full = progFor(pl, true); progOk(full); if (!NLF.has(pl.name)) NLF.set(pl.name, { t: performance.now(), after: false }); return full;
  }
  { const key = featOf(pl, true).join(' '), full = PROGS.get(key); if (full && progOk(full)) { if (!NLF.has(pl.name)) NLF.set(pl.name, { t: performance.now(), after: LITE.has(pl.name) }); return full; } }   // whole and ready: nothing else to look at
  const lite = progFor(pl, false);
  if (!progOk(lite)) return null;
  if (!PAR && !LITE.has(pl.name) && !PROGS.has(featOf(pl, true).join(' '))) return lite;   // no background compiling here: show the light frame before asking for the full one (asking blocks)
  if (startFull || PROGS.has(featOf(pl, true).join(' '))) {
    const full = progFor(pl, true);
    if (progOk(full)) { if (!NLF.has(pl.name)) NLF.set(pl.name, { t: performance.now(), after: LITE.has(pl.name) }); return full; }
  }
  return lite;
}
function progOk(pr) {
  if (pr.ok) return true;
  if (PAR && !gl.getProgramParameter(pr.p, PAR.COMPLETION_STATUS_KHR)) return false;
  const t = performance.now(), linked = gl.getProgramParameter(pr.p, gl.LINK_STATUS); say(`program ${linked ? 'ready' : 'refused'}, waited ${(performance.now() - t).toFixed(0)} ms for it`);
  if (!linked) {
    window.__err = gl.getProgramInfoLog(pr.p) + ' ' + gl.getAttachedShaders(pr.p).map(sh => gl.getShaderInfoLog(sh)).join(' ');
    throw new Error(window.__err);
  }
  pr.ok = true; return true;
}
const progsWait = (...prs) => new Promise(res => { const t = () => (prs.every(progOk) ? res() : setTimeout(t, 30)); t(); });
gl.bindVertexArray(gl.createVertexArray());
// uniforms are kept by name and given to each program just before it draws
const U = n => n;
const UV = new Map();
for (const fn of ['uniform1f', 'uniform2f', 'uniform3f', 'uniform4f', 'uniform1i', 'uniform1fv', 'uniform2fv', 'uniform3fv', 'uniform4fv']) {
  const real = gl[fn].bind(gl);
  gl[fn] = (loc, ...a) => (typeof loc === 'string' ? UV.set(loc, [real, a]) : real(loc, ...a));
}
function use(pr) {
  gl.useProgram(pr.p); if (pr !== PQ) window.__lastScene = pr.p;
  const had = pr.had || (pr.had = new Map());
  for (const [n, [fn, a]] of UV) {
    let l = pr.loc.get(n);
    if (l === undefined) { l = gl.getUniformLocation(pr.p, n); pr.loc.set(n, l); }
    if (!l) continue;
    const v = typeof a[0] === 'object' ? a[0] : a, b = had.get(n); let same = !!b && b.length === v.length;
    if (same) for (let i = 0; i < v.length; i++) if (b[i] !== v[i]) { same = false; b[i] = v[i]; }
    if (same) continue; if (!b || b.length !== v.length) had.set(n, Array.from(v));
    fn(l, ...a);
  }
}

// pictures are decoded on another thread and put on the chip in strips (see upStep), so loading the next place is never felt
const UP = { q: [], live: false };   // live: the page has opened; before that everything goes at once
// three at a time, so one is unpacked while the one before goes on the chip, and never more than three lie unpacked in memory (18 MB each)
const LANE = []; let lanes = 3;
function lane(go) { return new Promise((res, no) => { const run = () => go().then(res, no).finally(() => { const n = LANE.shift(); if (n) n(); else lanes++; }); if (lanes) { lanes--; run(); } else LANE.push(run); }); }
// a place's own pictures; early: fetched during the flight before, still packed, so nothing has to come from afar after the landing
const picsOf = p => [...TIMES.map(k => [k, k + '.jpg']), ['depth', 'depth.jpg'], ['mask', 'mask.png', 'mip'], ['axis', 'axis.png', 'nearest'], ['grad', 'skygrad.png', 'linear'], ['night', 'night.png', 'linear'], ...(p.nightPlate ? [['nplate', 'nightplate.jpg']] : [])].map(([k, f, raw]) => [k, `${p.dir}${p.prefix}_${f}`, raw]);
const EARLY = new Map();
function early(i) { if (cache.has(i)) return; const p = PLACES[i]; for (const u of [...picsOf(p).map(j => j[1]), ...(p.sky && !skies.has(p.sky) ? [`sky_${p.sky}.jpg`] : [])]) if (!EARLY.has(u)) EARLY.set(u, HOME.blobOf(u).catch(() => null)); }
async function getPic(url, raw) {
  const o = { premultiplyAlpha: 'none', colorSpaceConversion: raw ? 'none' : 'default' }, el = async () => { const i = new Image(); i.src = url; await i.decode(); return i; };
  let from = EARLY.get(url) || null; EARLY.delete(url); try { from = await from || await HOME.blobOf(url); } catch (e) {} if (!from) from = await el();
  try {
    const img = await createImageBitmap(from, o); let low = null;
    if (raw === 'mip') {   // the mask's small copy, for the skyline
      const w = Math.max(1, img.width >> 5), h = Math.max(1, img.height >> 5), s = await createImageBitmap(from, { ...o, resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' });
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(s, 0, 0); low = { w, h, d: g.getImageData(0, 0, w, h).data }; s.close();
    }
    return { img, low };
  } catch (e) { return { img: from.decode ? from : await el(), low: null }; }
}
const loadTex = (url, raw) => lane(() => bring(url, raw));
function bring(url, raw) {
  const t0 = performance.now();
  return getPic(url, raw).then(({ img, low }) => new Promise(res => { UP.q.push({ img, low, raw, res, y: 0, t: null, at: performance.now(), say: `${url.split('/').pop()} ${img.width}x${img.height}, fetched and decoded in ${(performance.now() - t0).toFixed(0)} ms` }); if (!UP.live || fixed || document.hidden) putUp(); }));
}
// (not while the app moves a screen of its own: a whole picture at once is felt there)
function putUp() { const wait = Math.max(0, (HOME.busyTill || 0) - performance.now()); setTimeout(() => { if ((HOME.busyTill || 0) > performance.now()) putUp(); else upStep(1e9); }, wait); }
function upStep(room) {   // room: how many bytes this frame may carry
  while (UP.q.length && room > 0) {
    const j = UP.q[0], w = j.img.width, h = j.img.height, mip = j.raw !== 'nearest' && j.raw !== 'linear', T2 = gl.TEXTURE_2D;
    gl.activeTexture(gl.TEXTURE15);   // a spare unit; every draw binds its own first
    if (!j.t) {
      j.t = gl.createTexture(); gl.bindTexture(T2, j.t); gl.texStorage2D(T2, mip ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, gl.RGBA8, w, h);
      gl.texParameteri(T2, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : j.raw === 'nearest' ? gl.NEAREST : gl.LINEAR); gl.texParameteri(T2, gl.TEXTURE_MAG_FILTER, j.raw === 'nearest' ? gl.NEAREST : gl.LINEAR);
      gl.texParameteri(T2, gl.TEXTURE_WRAP_S, j.raw === 'sky' ? gl.REPEAT : j.raw ? gl.CLAMP_TO_EDGE : gl.MIRRORED_REPEAT); gl.texParameteri(T2, gl.TEXTURE_WRAP_T, j.raw ? gl.CLAMP_TO_EDGE : gl.MIRRORED_REPEAT);
    } else gl.bindTexture(T2, j.t);
    if (j.y < h) {
      const n = j.img.close ? Math.min(h - j.y, Math.max(32, Math.floor(room / (w * 4)))) : h;   // an old browser's plain picture goes in one piece: every strip of it would be unpacked again
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, j.raw ? gl.NONE : gl.BROWSER_DEFAULT_WEBGL); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, j.y);
      gl.texSubImage2D(T2, 0, 0, j.y, w, n, gl.RGBA, gl.UNSIGNED_BYTE, j.img); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); j.y += n; room -= n * w * 4;
      if (mip || j.y < h) continue;
    } else if (mip) { gl.generateMipmap(T2); room -= w * h; }
    UP.q.shift(); say(`picture ${j.say}, on the chip ${(performance.now() - j.at).toFixed(0)} ms later`); if (j.img.close) j.img.close(); j.res({ t: j.t, w, h, low: j.low });
  }
}
async function loadPlace(p) {
  const out = { ...p }, sky = p.sky ? wantSky(p.sky).catch(() => null) : null;
  const lost = (await Promise.allSettled(picsOf(p).map(([k, u, raw]) => loadTex(u, raw).then(t => { out[k] = t; })))).find(r => r.status === 'rejected'); if (lost) { freePlace(out); throw lost.reason; }
  if (p.trunk) {   // a near trunk whose upper half the depth picture put far away, so the mist lay over it like a pale patch: its left edge (as WOOD in home.js), its width, how far down, how near
    const { t, w, h } = out.depth, [a, b, c, d, wide, to, v] = p.trunk, n = Math.round(wide * w), px = new Uint8Array(n * 16 * 4).fill(v);
    gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    for (let y = 0; y + 16 <= to * h; y += 16) { const k = (y + 8) / h - 0.5, x = Math.round((a + b * k + c * k * k + d * k * k * k) * w); if (x < w) gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, Math.min(n, w - x), 16, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  if (p.solid) {   // a spot inside the rock that the mask took for water: the sun glittered through it like a hole
    const { t, w, h } = out.mask, [x0, y0, x1, y1] = p.solid.map((v, i) => Math.round(v * (i & 1 ? h : w))), px = new Uint8Array((x1 - x0) * (y1 - y0) * 4).map((_, i) => ((i & 3) === 3 ? 255 : 0));
    gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x1 - x0, y1 - y0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
  }
  out.skyline = skylineOf(out.mask);
  if (p.sky) out.skyT = await sky;   // no sky yet: the code clouds stand in
  out.codeClouds = !!p.sky && !out.skyT;   // its own program then carries them
  return out;
}
// cloud layers are shared between places (several places use the same sky), so they are kept by name
const skies = new Map();
function wantSky(n) {
  if (!skies.has(n)) skies.set(n, loadTex(`sky_${n}.jpg`, 'sky').then(t => { skies.set(n, t); return t; }, e => { skies.delete(n); throw e; }));
  return Promise.resolve(skies.get(n));
}
let ovcTex = null, mwTex = null, auTex = null, starTex = null;

// where the sun really is (standard low-precision solar formula, well under a degree)
function sunPos(date, lat, lon) {
  const rad = Math.PI / 180, n = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lam = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad, eps = (23.439 - 0.0000004 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)), dec = Math.asin(Math.sin(eps) * Math.sin(lam));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const H = (gmst * 15 + lon) * rad - ra;
  const la = lat * rad;
  const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H)) / rad;
  return { el: el / rad, az: (az + 360) % 360 };
}

// where the moon is and how much of it is lit (the low-precision formulas suncalc uses; well under a degree)
function moonPos(date, lat, lon) {
  const rad = Math.PI / 180, d = date.getTime() / 86400000 - 0.5 + 2440588 - 2451545, e = rad * 23.4397;
  const ra = (l, b) => Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
  const de = (l, b) => Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  const L = rad * (218.316 + 13.176396 * d), M = rad * (134.963 + 13.064993 * d), F = rad * (93.272 + 13.229350 * d);
  const l = L + rad * 6.289 * Math.sin(M), b = rad * 5.128 * Math.sin(F), dist = 385001 - 20905 * Math.cos(M);
  const m = { ra: ra(l, b), dec: de(l, b) };
  const Ms = rad * (357.5291 + 0.98560028 * d), C = rad * (1.9148 * Math.sin(Ms) + 0.02 * Math.sin(2 * Ms) + 0.0003 * Math.sin(3 * Ms));
  const Ls = Ms + C + rad * 102.9372 + Math.PI, s = { ra: ra(Ls, 0), dec: de(Ls, 0) };
  const H = rad * (280.16 + 360.9856235 * d) + rad * lon - m.ra, phi = rad * lat;
  const el = Math.asin(Math.sin(phi) * Math.sin(m.dec) + Math.cos(phi) * Math.cos(m.dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(m.dec) * Math.cos(phi)) / rad + 180;
  const sdist = 149598000;
  const ph = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(sdist * Math.sin(ph), dist - sdist * Math.cos(ph));   // 0 full, pi new
  const lst = ((280.16 + 360.9856235 * d + lon) % 360 + 360) % 360;            // the sky's turn, degrees
  return { el: el / rad, az: (az + 360) % 360, inc, frac: (1 + Math.cos(inc)) / 2, lst };
}
let saved = null; try { saved = JSON.parse(localStorage.getItem('aven-place') || 'null'); } catch (e) {}
const state = { sessions: 14, week: 3, hourOverride: null, fly: null, pulseStart: -1,
  lat: 56.2, lon: 10.2, wxName: 'Clear', wxLive: null, season: null, clearUntil: 0, at: saved && saved.at != null ? saved.at : 0 };
const cur = { cloud: 0.08, rain: 0, snow: 0, fog: 0, storm: 0, wind: 0.2, clear: 0 };
let orbitTex = null; let fixed = null;
// places load one at a time: the one you are at and the next one. A phone holds two in memory, not thirteen.
const cache = new Map();   // index -> loaded place, or a promise while it is on its way
const LOST = new Map();   // places whose pictures did not come: how often, and when to ask again
function want(i) {
  const l = LOST.get(i); if (!cache.has(i) && l && performance.now() < l.t) return Promise.reject(l.e);
  if (!cache.has(i)) cache.set(i, loadPlace(PLACES[i]).then(pl => { cache.set(i, pl); LOST.delete(i); return pl; }, e => { cache.delete(i); const n = (l ? l.n : 0) + 1; LOST.set(i, { n, e, t: performance.now() + Math.min(60000, 750 * 2 ** n) }); throw e; }));
  return Promise.resolve(cache.get(i));
}
const ready = i => { const v = cache.get(i); return v && !(v instanceof Promise) ? v : null; };
function freePlace(pl) { for (const k of [...TIMES, 'depth', 'mask', 'axis', 'grad', 'night', 'nplate']) if (pl[k]) gl.deleteTexture(pl[k].t); }
function keepOnly(keep) {
  for (const [i, v] of cache) if (!keep.includes(i) && !(v instanceof Promise)) { freePlace(v); cache.delete(i); }
  // a sky no kept place uses is freed too (the overcast layer always stays)
  const used = new Set(keep.filter(i => PLACES[i]).map(i => PLACES[i].sky));
  for (const [n, t] of skies) if (n !== 'overcast' && !used.has(n) && !(t instanceof Promise)) { gl.deleteTexture(t.t); skies.delete(n); }
}
let drawnAt = -1;
const ui = document.getElementById('ui'), far = document.getElementById('far');
let placeShown = PLACES[(state.at || 0) % PLACES.length].name;   // the poster already names where you are

function seasonOf(date, lat) {
  let m = date.getMonth(); if (lat < 0) m = (m + 6) % 12;
  return m < 2 || m === 11 ? 'Winter' : m < 5 ? 'Spring' : m < 8 ? 'Summer' : 'Autumn';
}
function nowDate() {
  if (!fixed) return new Date(HOME.sceneMs());
  const d = new Date();
  if (fixed && fixed.month != null) d.setMonth(fixed.month, 15);
  const h = fixed && fixed.hour != null ? fixed.hour : state.hourOverride;
  if (h != null) { d.setHours(0, 0, 0, 0); d.setTime(d.getTime() + Math.round(h * 3600e3)); }
  return d;
}
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function bind(unit, name, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex.t); gl.uniform1i(U(name), unit); }
function inkFor(el, dark, boost) {   // boost: the picture guard is at full strength and the small lines still need help
  el.style.setProperty('--ink', dark ? '#16223f' : '#f5f7ff');
  el.style.setProperty('--halo2', !boost ? (dark ? '0 0 14px rgba(255,255,255,.32)' : '0 1px 12px rgba(8,16,40,.34)')
    : dark ? '0 0 3px rgba(255,255,255,.6), 0 0 10px rgba(255,255,255,.5)' : '0 0 3px rgba(8,16,40,.55), 0 1px 10px rgba(8,16,40,.5)');
  el.style.setProperty('--ink2', dark ? `rgba(22,34,63,${A2.dark})` : `rgba(245,247,255,${A2.light})`);
  el.style.setProperty('--halo', dark ? '0 0 14px rgba(255,255,255,.32)' : '0 1px 12px rgba(8,16,40,.34)');
  el.style.setProperty('--glass', dark ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.11)');
  el.style.setProperty('--edge', dark ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.24)');
  el.style.setProperty('--on-ink', dark ? '#fff' : '#16223f');
}
// The text guard (3 Dec 2026; coordinator: the headline at least 3:1 against its local background, the small lines at least
// 4.5:1). The ink is chosen by the contrast it would really get, not by the band's average, and the top of the picture is
// then held just far enough for it, never more: under dark ink the shadows behind the text are lifted toward a floor; under
// light ink the highlights are held under a ceiling and the top darkens a little, like a graduated ND filter on a camera.
// The finishing pass draws it (uInkG); the readings below are taken back through it, so the guard never steers the choice.
const GF = 0.62, GC = 0.40;                                         // the floor under dark ink, the ceiling over light ink
const GMAX = { dark: [0.6, 0, 0], light: [0, 0.55, 0.16] };          // at most: lift, hold-down, ND (used only as far as needed)
const A2 = { dark: 0.86, light: 0.95 };                             // the small "14 sessions" line (was .80 and .90)
const INKRGB = { dark: [22, 34, 63], light: [245, 247, 255] };
const spK = x => (x > 0.05 ? x : x < -0.05 ? 0 : (x + 0.05) * (x + 0.05) * 5);   // a ramp with a soft knee, as in the shader
const guardW = t => 1 - sm(txtB - 0.01, txtB + 0.24, t);           // full strength down to the text's last line, then a long fade
function guardL(L, g, w) { L += g[0] * w * spK(GF - L); L -= g[1] * w * spK(L - GC); return L * (1 - g[2] * w * sm(0.12, 0.40, L)); }
function guardInv(Lo, g, w) {
  if ((g[0] + g[1] + g[2]) * w < 1e-4) return Lo;
  let a = 0, b = 1; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (guardL(m, g, w) < Lo) a = m; else b = m; }
  return (a + b) / 2;
}
const LIN = Float32Array.from({ length: 1024 }, (_, i) => { const c = i / 1023; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const lin = c => LIN[Math.max(0, Math.min(1023, Math.round(c * 1023)))];   // sRGB to linear, from a table (this runs some 20 000 times a reading)
function contrastOn(Lb, ink, a) {   // WCAG contrast of the ink (alpha a) over a background of display luma Lb (taken as grey)
  const c = INKRGB[ink], li = 0.2126 * lin(a * c[0] / 255 + (1 - a) * Lb) + 0.7152 * lin(a * c[1] / 255 + (1 - a) * Lb) + 0.0722 * lin(a * c[2] / 255 + (1 - a) * Lb), lb = lin(Lb);
  return (Math.max(li, lb) + 0.05) / (Math.min(li, lb) + 0.05);
}
let txtB = 0.27, txtRows = [], gNow = [0, 0, 0], gGoal = [0, 0, 0], inkDark = null, inkSunEl = 30;
function txtGeo() {   // where the text lines are, as fractions of the picture's height from the top; each with its alpha and target
  const r = canvas.getBoundingClientRect(), H = Math.max(r.height, 1), y = e => { const b = e.getBoundingClientRect(); return [(b.top - r.top) / H, (b.bottom - r.top) / H]; };
  const d = y(document.getElementById('date')), c = y(ui.querySelector('.coach')), f = y(far);
  txtB = f[1];
  const at = (b, u) => b[0] + (b[1] - b[0]) * u;
  txtRows = [[at(d, 0.35), 0.95, 4], [at(d, 0.65), 0.95, 4], [at(c, 0.2), 1, 3], [at(c, 0.5), 1, 3], [at(c, 0.8), 1, 3], [at(f, 0.35), 'A2', 4.5], [at(f, 0.65), 'A2', 4.5]];
}
function p10(a) { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length * 0.1)]; }
function inkPlan(rows, ink) {   // rows: raw lumas per text row; the least strength (0..1) that meets every target, and how well
  const G = GMAX[ink];
  const score = s => Math.min(...rows.map((v, k) => { const [t, a, need] = txtRows[k], w = guardW(t), al = a === 'A2' ? A2[ink] : a;
    return p10(v.map(L => contrastOn(guardL(L, [G[0] * s, G[1] * s, G[2] * s], w), ink, al))) / (need * 1.12); }));   // a margin: the rows stand in for the whole lines
  if (score(0) >= 1) return { s: 0, q: score(0) };
  if (score(1) < 1) return { s: 1, q: score(1) };
  let a = 0, b = 1; for (let i = 0; i < 8; i++) { const m = (a + b) / 2; if (score(m) >= 1) b = m; else a = m; }
  return { s: b, q: score(b) };
}
function applyInk(raw, bot, keep) {   // raw: per text row, the lumas under it with the guard taken back out
  const mean = raw.flat().reduce((x, y) => x + y, 0) / Math.max(1, raw.flat().length);
  const pd = inkPlan(raw, 'dark'), pl = inkPlan(raw, 'light');
  // the day keeps dark ink and the night light ink; in between, the ink that reads better (Omar: "deeper with light text in the
  // evening"). By day (sun over 6 degrees) dark ink stays wherever it can meet the targets: a noon sky darkened under white
  // text changed the day's look (waterfall cliffs, 3 Dec 2026)
  // Omar's rule: "light with dark text by day, deeper with light text in the evening and at night". From a sun under 3 degrees
  // the ink is light on every place (Fable review 3: four dusks kept dark ink and the row flipped place to place), unless light
  // clearly cannot be made to read and dark can; above it dark ink wherever it can pass (a tropic golden hour turned indigo)
  let dark = inkSunEl < 3 ? (pl.q < 0.75 && pd.q >= 1) : mean < 0.40 ? false : !(pd.q < 0.85 && pl.q >= 1);
  if (keep && inkDark !== null && dark !== inkDark && mean >= 0.40 && mean <= 0.64 && Math.max(pd.q, pl.q) < 1.08 * Math.min(pd.q, pl.q)) dark = inkDark;   // no flicker on a near tie
  if (fixed && fixed.inkForce != null) dark = !!fixed.inkForce;   // test frames: the ink before a change, for the tour's crossfade
  inkDark = dark;
  const pp = dark ? pd : pl, G = GMAX[dark ? 'dark' : 'light'];
  gGoal = G.map(v => v * pp.s);
  const boost = pp.s >= 1 && pp.q < 0.82;   // only when clearly short: on a plain sky the glow reads as a sticker's outline (salt flat, 3 Dec)
  HOME.ink(dark, boost, inkSunEl);
  window.__ink = { dark, s: +pp.s.toFixed(2), q: +pp.q.toFixed(2), mean: +mean.toFixed(2), boost, dq: +pd.q.toFixed(2), lq: +pl.q.toFixed(2), ds: +pd.s.toFixed(2), ls: +pl.s.toFixed(2) };   // for tests
}
function readRows(data, W, rowsG) {   // per text row, every 6th pixel across the text (6% to 90% of the width), guard taken out
  return txtRows.map((r, k) => { const w = guardW(r[0]), out = [];
    for (let x = Math.round(W * 0.06); x < W * 0.9; x += 6) { const i = k * W * 4 + x * 4; out.push(guardInv((0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255, rowsG, w)); }
    return out; });
}
const BOT_ROWS = [0.12, 0.05];   // behind the bars, from the bottom
function botMean() { const W = canvas.width, H = canvas.height; let s = 0; for (const y of BOT_ROWS) for (let i = 0; i < 8; i++) { gl.readPixels(Math.round(W * (0.08 + 0.1 * i)), Math.round(H * y), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); s += (0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2]) / 255; } return s / 16; }
const px = new Uint8Array(4);
function updateInk(now, force) {
  if (force) {   // test frames: read a frame drawn without the guard (exact, no history), settle the guard at once; the caller
                 // then draws the frame again with it (fixed.inkLock), without deciding again
    txtGeo(); const W = canvas.width, H = canvas.height, buf = new Uint8Array(W * 4 * txtRows.length);
    for (let k = 0; k < txtRows.length; k++) gl.readPixels(0, Math.min(H - 1, Math.max(0, Math.round(H * (1 - txtRows[k][0])))), W, 1, gl.RGBA, gl.UNSIGNED_BYTE, buf.subarray(k * W * 4, (k + 1) * W * 4));
    applyInk(readRows(buf, W, gNow), botMean(), fixed && fixed.inkKeep);
    const moved = gGoal.some((v, i) => Math.abs(v - gNow[i]) > 0.002); gNow = gGoal.slice(); return moved;
  }
  // live: a tiny copy of the finished picture, read into one buffer, taken by inkTake some frames later; nothing ever waits
  if (HOME.readInk === false || INK.fence || now - INK.at < (HOME.gap() < 10 ? 600 : 1000)) return false; INK.at = now;
  const W = INK.w, H = INK.h;
  if (!INK.fb) {
    gl.activeTexture(gl.TEXTURE15); const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, H);
    INK.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, INK.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    INK.pbo = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, INK.pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, W * H * 4, gl.STREAM_READ);
  }
  txtGeo(); INK.g = gNow.slice(); INK.rows = txtRows.map(r => r[0]); INK.n = 0;
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, INK.fb);
  gl.blitFramebuffer(0, 0, canvas.width, canvas.height, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, INK.fb); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, INK.pbo); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  INK.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
  return false;
}
const INK = { w: 72, h: 96, fb: null, pbo: null, fence: null, at: -1e9, n: 0, g: null, rows: null, buf: new Uint8Array(72 * 96 * 4) };
function inkTake() {   // called at the start of a frame, before anything is drawn: the chip has nothing else to do then
  if (!INK.fence || ++INK.n < 4) return;
  const st = gl.clientWaitSync(INK.fence, 0, 0); if (st === gl.TIMEOUT_EXPIRED && INK.n < 60) return;
  gl.deleteSync(INK.fence); INK.fence = null; if (st === gl.WAIT_FAILED || st === gl.TIMEOUT_EXPIRED || INK.rows.length !== txtRows.length) return;
  const W = INK.w, H = INK.h, d = INK.buf, at = (y, x) => { const i = (Math.min(H - 1, Math.max(0, Math.floor(y * H))) * W + x) * 4; return (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; };
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, INK.pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, d); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  const xs = []; for (let x = Math.ceil(W * 0.06); x < W * 0.9; x++) xs.push(x); let b = 0; for (const y of BOT_ROWS) for (const x of xs) b += at(y, x);
  applyInk(INK.rows.map(y => { const w = guardW(y); return xs.map(x => guardInv(at(1 - y, x), INK.g, w)); }), b / (xs.length * BOT_ROWS.length), true);
}
function guardStep(dt) {   // the guard follows the ink over about the 1.2 s the text takes to change colour (dt in seconds)
  const k = 1 - Math.exp(-dt / 0.16); gNow = gNow.map((v, i) => v + (gGoal[i] - v) * k);
}
const FLIGHT_MS = 3400;
let prevFb = null;
function prevBuffer() {
  const w = canvas.width, h = canvas.height;
  if (prevFb && prevFb.w === w && prevFb.h === h) return prevFb;
  if (prevFb) { gl.deleteTexture(prevFb.t); gl.deleteFramebuffer(prevFb.fb); }
  gl.activeTexture(gl.TEXTURE15);   // a spare unit, so no texture a sampler uses is disturbed
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  prevFb = { t, fb, w, h };
  return prevFb;
}
const SCN = new Map();   // place name -> its scene, two buffers in turn (the water reads the other one)
let gPosOn = HALF; const FBOK = new Set();
const sceneK = () => Math.min(1, (HOME.sceneDpr || SQ[qi]) / Math.max(0.1, canvas.width / HOME.w()));   // the place at 2 pixels a point: the finishing pass brings it up to the screen's own
function sceneBufs(name) {
  const w = Math.max(1, Math.round(canvas.width * sceneK())), h = Math.max(1, Math.round(canvas.height * sceneK()));
  let s = SCN.get(name);
  if (s && s.w === w && s.h === h) return s;
  const free = v => { for (const b of v.b) { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.fb); } if (v.pos) gl.deleteTexture(v.pos); };
  if (s) { free(s); SCN.delete(name); }
  if (SCN.size >= 2) { const [k, v] = SCN.entries().next().value; free(v); SCN.delete(k); }   // two places at most (a melt)
  let pos = null;
  if (gPosOn) {
    gl.activeTexture(gl.TEXTURE14); pos = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, pos); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  const mkB = half => {
    gl.activeTexture(gl.TEXTURE14);   // the unit the scene pass reads it on; every draw binds its own first
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, half ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (pos) { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, pos, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]); }
    const fk = `${half}${!!pos}`, ok = FBOK.has(fk) || gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; if (ok) FBOK.add(fk);   // asked once for each kind: the answer waits for everything the chip still has to do, a tenth of a second on a phone
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok && half) { gl.deleteTexture(t); gl.deleteFramebuffer(fb); return null; }
    return { t, fb, half };
  };
  let a = HALF ? mkB(true) : null, b = a ? mkB(true) : null;
  if (!a || !b) { if (a) { gl.deleteTexture(a.t); gl.deleteFramebuffer(a.fb); } if (pos) { gl.deleteTexture(pos); pos = null; } gPosOn = false; a = mkB(false); b = mkB(false); }
  s = { w, h, b: [a, b], pos, i: 0, n: 0 };
  SCN.set(name, s);
  return s;
}
// one place: its scene pass into its buffer (the water mirroring the buffer drawn before), then the finishing pass to target.
// A place drawn for the first time, or a still test frame, gets its scene drawn twice, so its water mirrors this very frame
// the number's own layer: what bindNumber handed over (where each digit stands), drawn once at the screen's own pixels and
// kept until it changes. One strip per digit; where the outgoing and the incoming number overlap the stronger wins
const NUL = { key: '', w: 0, h: 0, t: null, fb: null, pr: null, r: [0, 0, 1, 1] };
function numLayer() {
  const v = n => { const u = UV.get(n); return u ? (typeof u[1][0] === 'number' ? u[1] : u[1][0]) : null; }, A = v('uNumA'), box = v('uNumBox');
  if (!A || !box) return;
  const css = canvas.width / HOME.w(), W = Math.ceil((canvas.width + 48 * css) / 32) * 32, H = Math.ceil((44 * css + 1.9 * box[1]) / 32) * 32, left = canvas.width - W, top = Math.round(A[3] - 44 * css);
  NUL.r = [left, top, W, H]; gl.uniform4f('uNumR', left, top, W, H);
  const quads = HOME.strips.map(([a, b, x, y, n, al, k]) => [a, b, x - left, y - top, n, al, k]).filter(q => q[1] > q[0] && q[3] < H);
  const key = HOME.numV == null ? '' : [HOME.numV, W, H, box[0], box[1], ...quads.flat().map(q => q.toFixed(2))].join();
  if (key && key === NUL.key && NUL.t) return; NUL.key = key;
  if (!NUL.pr) {
    const p = gl.createProgram();
    gl.attachShader(p, mkS(gl.VERTEX_SHADER, `#version 300 es
uniform vec4 uQ[12], uS[12], uBx; out highp vec3 v; flat out float a;
void main() { vec4 q = uQ[gl_InstanceID]; vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); float x = mix(q.x, q.y, c.x), k = uS[gl_InstanceID].z;
  v = vec3(x / uBx.x, c.y, uS[gl_InstanceID].x); a = uS[gl_InstanceID].y; gl_Position = vec4((q.z + (x - q.x) * k) / uBx.z * 2.0 - 1.0, (q.w + c.y * uBx.y * k) / uBx.w * 2.0 - 1.0, 0.0, 1.0); }`));
    gl.attachShader(p, mkS(gl.FRAGMENT_SHADER, `#version 300 es
precision highp float; uniform highp sampler2DArray uT; in highp vec3 v; flat in float a; out vec4 o; void main() { o = vec4(texture(uT, v).r * a); }`));
    gl.linkProgram(p); NUL.pr = { p, q: gl.getUniformLocation(p, 'uQ'), s: gl.getUniformLocation(p, 'uS'), b: gl.getUniformLocation(p, 'uBx'), t: gl.getUniformLocation(p, 'uT') };
  }
  gl.activeTexture(gl.TEXTURE14);   // the unit the scene pass reads its own last picture on: bound again before every draw (15 holds the stars)
  if (!NUL.t || NUL.w !== W || NUL.h !== H) {
    if (NUL.t) { gl.deleteTexture(NUL.t); gl.deleteFramebuffer(NUL.fb); }
    NUL.t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, NUL.t); gl.texStorage2D(gl.TEXTURE_2D, 8, gl.R8, W, H);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    NUL.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, NUL.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, NUL.t, 0); NUL.w = W; NUL.h = H;
  } else { gl.bindTexture(gl.TEXTURE_2D, NUL.t); gl.bindFramebuffer(gl.FRAMEBUFFER, NUL.fb); }
  gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  if (quads.length) {
    const P = NUL.pr; gl.useProgram(P.p); gl.uniform4fv(P.q, Float32Array.from(quads.flatMap(q => q.slice(0, 4)))); gl.uniform4fv(P.s, Float32Array.from(quads.flatMap(q => [q[4], q[5], q[6], 0]))); gl.uniform4f(P.b, box[0], box[1], W, H); gl.uniform1i(P.t, 6);
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, quads.length); gl.disable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD);
  }
  gl.generateMipmap(gl.TEXTURE_2D);
}
// what is counted in pixels, for a pass that draws fewer of them; the returned function puts it back
const PXU = { uNumBox: [1, 1], uNumA: [0, 0, 1, 1], uNumB: [0, 0, 1, 1], uNumF: [0, 1, 1, 0], uNumFy: [1], uNumW: [1, 1, 1], uNumR: [1, 1, 1, 1], uPst: [0, 1, 1, 1], uPsk: [0, 0, 1, 0], uRip: [1, 1, 0, 0] };
function pxScale(k) {
  const keep = [];
  for (const n in PXU) { const u = UV.get(n), m = PXU[n]; if (!u) continue; keep.push([n, u]); const f = (v, i) => (m[i % m.length] ? v * k : v);
    UV.set(n, [u[0], typeof u[1][0] === 'number' ? u[1].map(f) : [Float32Array.from(u[1][0], f)]]); }
  return () => { for (const [n, u] of keep) UV.set(n, u); };
}
function drawPlace(pl, placeU, target, melt, prevTex) {
  placeU(pl); gl.uniform1i('uZero', 0);
  const s = sceneBufs(pl.name), sk = s.w / canvas.width, skL = Math.log2(sk);
  gl.uniform1f('uDith8', s.b[0].half ? 0 : 1); gl.uniform1f('uSk', sk); gl.uniform1f('uSkL', skL);
  const pr = sceneProg(pl, true), nf = NLF.get(pl.name);
  if (pr === PROGS.get(featOf(pl, false).join(' ')) && featOf(pl, false).join(' ') !== featOf(pl, true).join(' ')) LITE.add(pl.name);   // (by key: making the full program here would queue its compile before this draw)
  gl.uniform1f('uNLFade', fixed || !nf || !nf.after ? 1 : Math.min(1, (performance.now() - nf.t) / 1500));
  HOME.bindNumber(gl, pl);
  const pu = UV.get('uPstT'); let pst = null;   // the earlier numbers' pictures: the glass wants their unit for itself, so they go back after it
  if (pu) { gl.activeTexture(gl.TEXTURE0 + pu[1][0]); pst = gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY); }
  HOME.bindGlass(gl); if (pst) { gl.activeTexture(gl.TEXTURE0 + pu[1][0]); gl.bindTexture(gl.TEXTURE_2D_ARRAY, pst); }
  numLayer();
  gl.uniform1f('uInkS', UV.get('uFrostA') && UV.get('uFrostA')[1][0] > 0 ? 1 : 0);
  gl.uniform4fv(U('uRip'), HOME.rip(canvas.width / HOME.w(), canvas.height));
  const back = pxScale(sk); gl.uniform2f(U('uRes'), s.w, s.h); gl.uniform1f('uNumLo', -skL); bind(6, 'uNumL', NUL); gl.viewport(0, 0, s.w, s.h);
  const again = !fixed && melt === 0 && s.n > 1 && !state.fly && HOME.half();   // its last picture once more, under glass that has moved on
  for (let k = again ? 0 : (s.n === 0 && melt >= 0 || (fixed && !fixed.bench)) ? 2 : 1; k > 0; k--) {
    bind(14, 'uMirT', s.b[s.i]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.b[1 - s.i].fb); gl.invalidateFramebuffer(gl.FRAMEBUFFER, s.pos ? [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1] : [gl.COLOR_ATTACHMENT0]);
    use(pr); gl.drawArrays(gl.TRIANGLES, 0, 3);
    s.i = 1 - s.i; s.n++;
    { gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, s.b[s.i].t); gl.generateMipmap(gl.TEXTURE_2D); }   // for the water's blur
  }
  back(); gl.uniform2f(U('uRes'), canvas.width, canvas.height); gl.uniform1f('uNumLo', 0); gl.viewport(0, 0, canvas.width, canvas.height);
  if (melt < 0) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); return; }
  if (pst) { gl.activeTexture(gl.TEXTURE13); gl.bindTexture(gl.TEXTURE_2D_ARRAY, pst); } gl.uniform1i('uPstT', 13);   // (unit 11 is the city's night photo here)
  bind(6, 'uO', orbitTex); bind(4, 'uScene', s.b[s.i]); bind(9, 'uNumL', NUL); bind(12, 'uPos', { t: s.pos }); gl.uniform1f('uPosOn', s.pos ? 1 : 0); gl.uniform2f('uPs', s.w, s.h);
  gl.uniform1f('uSkyful', pl.skyless ? 0 : 1); gl.uniform1f('uGaps', pl.gaps ? 1 : 0); gl.uniform1f('uDet', HOME.detail == null ? 1 : HOME.detail);
  gl.uniform1f('uMelt', melt); bind(14, 'uPrev', prevTex);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.invalidateFramebuffer(gl.FRAMEBUFFER, target ? [gl.COLOR_ATTACHMENT0] : [gl.COLOR]);
  use(PQ); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
// what stands there until the first live frame: the last picture seen at this place if it is recent, else stills of the place
// in this light. They are the page's own pictures at nine heights of the sun, morning and evening apart (tools/native-app/home-stills.cjs);
// the two nearest lie over each other. A folder of pictures without them: the photo itself, shaded for the hour
const poster = document.getElementById('poster');
const STILLS = [['n', -14], ['1', -8], ['2', -5], ['3', -2.5], ['4', -0.5], ['5', 2], ['6', 5], ['7', 9], ['d', 22]];
const picture = url => new Promise((res, no) => { const i = new Image(); i.onload = () => res(i); i.onerror = no; i.src = url; });
const still = name => HOME.blobOf(name).then(b => { const u = URL.createObjectURL(b); return picture(u).finally(() => URL.revokeObjectURL(u)); });   // (through a blob, so the glass on it can be made from it)
let stands = '';
async function stand() {
  const pl = PLACES[(state.at || 0) % PLACES.length], ms = HOME.sceneMs(), sp = sunPos(new Date(ms), state.lat, state.lon), am = sp.az < 180;
  const id = `${pl.prefix}|${Math.round(ms / 6e5)}`; if (window.__ready || stands === id) return; stands = id;
  let snap = null; try { snap = JSON.parse(localStorage.getItem('aven-snap') || 'null'); } catch (e) {}
  let L = [];
  try {
    if (snap && snap.url && snap.place === pl.name && snap.size === innerWidth + 'x' + innerHeight && Math.abs(ms - snap.at) < 40 * 60000) L = [[await picture(snap.url), 1]];
    else {
      const j = STILLS.findIndex(s => s[1] >= sp.el), b = j < 0 ? STILLS.length - 1 : j, a = Math.max(0, j < 0 ? b : j - 1), t = a === b ? 1 : (sp.el - STILLS[a][1]) / (STILLS[b][1] - STILLS[a][1]);
      const get = i => { const s = STILLS[i][0]; return still(`${pl.prefix}_s_${s > '9' ? s : (am ? 'a' : 'p') + s}.webp`); };
      L = await Promise.all([[a, 1], [b, t]].filter(([i, o]) => i === a ? t < 0.97 || a === b : a !== b && o > 0.03).map(async ([i, o]) => [await get(i), i === b && t >= 0.97 ? 1 : o]));
    }
  } catch (e) {
    const W = poster.clientWidth, H = poster.clientHeight, ia = 1440 / 3120, pw = W / H < ia ? H * ia : W, ph = pw / ia, z = pl.zoom * 1.0125;
    const s = document.createElement('div'); s.style.cssText = `background-image: linear-gradient(rgb(12 24 64 / ${(0.82 * sm(1, -8, sp.el)).toFixed(3)}) 0 0), url(${pl.dir || ''}${pl.prefix}_${sp.el > 4 ? 'day' : am ? 'dawn' : 'dusk'}.jpg); transform-origin: 50% ${(pl.hz - 0.5) * ph + H / 2}px; transform: translate(${pl.pan[0] * z * pw}px, ${pl.pan[1] * z * ph}px) scale(${z})`;
    if (stands === id && !window.__ready) { poster.replaceChildren(s); HOME.stood = { id, L: [] }; } return;
  }
  if (stands !== id || window.__ready) return;
  poster.replaceChildren(...L.map(([i, o]) => { i.style.opacity = o; return i; })); HOME.stood = { id, L };
}
HOME.stand = stand;
function saveSnap() {   // the place on its own, without number or buttons, small, kept for the next visit; then the whole screen again, for when this page itself comes back
  if (!window.__ready || fixed || state.fly || flyPending || !HOME.still && !HOME.bare) return; const still = HOME.still, t = HOME.now();
  try {
    if (!still) HOME.bare(true); frame(t); if (!still) frame(t);   // twice: the water shows the picture before
    const c = document.createElement('canvas'), k = Math.min(1, 720 / canvas.width); c.width = Math.round(canvas.width * k); c.height = Math.round(canvas.height * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, c.width, c.height);
    localStorage.setItem('aven-snap', JSON.stringify({ place: placeShown, at: HOME.sceneMs(), size: innerWidth + 'x' + innerHeight, url: c.toDataURL('image/jpeg', 0.84) }));
  } catch (e) {}
  if (!still) { HOME.bare(false); frame(t); frame(t); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) saveSnap(); });
window.addEventListener('pagehide', saveSnap);
// render scale steps, highest first (capped at 2 the S26 drew at about 57% of its screen and the browser stretched it: soft,
// 'low quality', Omar 3 Dec 2026). The first step is the screen's own pixel ratio, up to 4, so the plates' 1440 pixels meet a
// QHD+ phone's 1440 one to one (at the old cap of 3, a 3.5 screen drew 86% and was stretched); then the usual steps below it
const QTOP = Math.min(window.devicePixelRatio || 1, 4);
const QL = [QTOP, QTOP - 0.02, QTOP - 0.04, ...[2.5, 2, 1.6, 1.3, 1].filter(q => q < QTOP - 0.05)]; const QKEY = `${window.devicePixelRatio}x${screen.width}`;
const KEPT = (() => { try { const s = JSON.parse(localStorage.getItem('aven-q') || 'null'); return s && s.k === QKEY && Date.now() - s.t < 3 * 864e5 ? s : null; } catch (e) { return null; } })();
let qi = KEPT ? Math.max(0, QL.findIndex(q => q <= KEPT.q + 0.01)) : 0, soft = !!qi, good = 0, tries = 0, lowAt = 0;   // what this phone kept up with last time, so its first swipe is even too
function softer(now, by) {   // fewer pixels; remembered with how many times in a row it was needed
  const n = soft ? 0 : 1; soft = true; good = 0; lowAt = now; qi = Math.min(QL.length - 1, qi + by); resize(); try { const s = JSON.parse(localStorage.getItem('aven-q') || 'null'); localStorage.setItem('aven-q', JSON.stringify({ k: QKEY, q: QL[qi], n: (s && s.k === QKEY && s.n || 0) + n, t: Date.now() })); } catch (e) {}
}
function sharper(now) {   // back to full when nothing moves: a heavy moment passes. A phone that needed it three times in a row isn't asked again for three days (see KEPT)
  if (!lowAt) lowAt = now; if (!HOME.quiet() || tries > 1 || KEPT && KEPT.n > 2 || now - lowAt < 45000 * 4 ** tries) return; tries++; qi = 0; soft = false; good = 0; lowAt = now; slow = late = seen = 0; resize();
}
const SQ = [QTOP > 3.2 ? 2.25 : 2, 1.7, 1.45, 1.3, 1.2, 1.1, 1, 1];   // the place's own pixels per point at each step
let wantW = 0, wantH = 0;
function resize() { const r = canvas.getBoundingClientRect(); const q = Math.min(window.devicePixelRatio || 1, qi < 3 ? QTOP : QL[qi]); wantW = Math.max(1, Math.round(r.width * q)); wantH = Math.max(1, Math.round(r.height * q)); if (!window.__tFirst) sized(); }
const sized = () => { if (wantW && (canvas.width !== wantW || canvas.height !== wantH)) { canvas.width = wantW; canvas.height = wantH; } };   // giving it a size wipes it: only right before a frame is drawn, and only when it is another size

let flashT = -99, nextBolt = 0, lastNow = 0; const cloudOff = [0, 0];   // wind share raised 3 Dec 2026: a windy sky drifted 3.6 px/s, the target is 4-6
// the phone's tilt (depth pass, 3 Dec 2026): the picture leans a little with the phone, at most about 1% across and half
// that up and down, eased over 0.3 s; the rest position follows the hand over about 8 s, so any way of holding it is the
// centre. Off with reduced motion (as phones turn off parallax wallpapers). A page that gets no orientation events (a
// browser that asks first, a frame not allowed them) simply stays still
const TILT = { x: 0, y: 0, gx: 0, gy: 0, bx: null, by: null };
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) addEventListener('deviceorientation', e => {
  if (e.gamma == null || e.beta == null) return;
  TILT.gx = e.gamma; TILT.gy = Math.max(-80, Math.min(80, e.beta));
  if (TILT.bx == null) { TILT.bx = TILT.gx; TILT.by = TILT.gy; }
});
function tiltStep(dt) {
  if (TILT.bx == null) return;
  const a = 1 - Math.exp(-dt / 8), b = 1 - Math.exp(-dt / 0.3);
  TILT.bx += (TILT.gx - TILT.bx) * a; TILT.by += (TILT.gy - TILT.by) * a;
  TILT.x += (0.016 * Math.tanh((TILT.gx - TILT.bx) / 25) - TILT.x) * b;   // a 20 degree tilt leans about 1% (0.56% could not be told apart at phone size, Fable 3 Dec 2026)
  TILT.y += (0.005 * Math.tanh((TILT.gy - TILT.by) / 25) - TILT.y) * b;
}
// the rare moments (depth pass, 3 Dec 2026): at most one kind per place, minutes apart, each only in its own light.
// kind, how long it lasts (s), the gap to the next (from, to, s)
const MOM = { birds: [1, 16, 150, 300], ice: [2, 8, 120, 260], ferry: [3, 50, 200, 400], meteor: [4, 1.1, 240, 600] };   // a shooting star every 4-10 min, about what one person sees under a dark sky
let EVP = null, EVU = [0, 0, 0, 0], evNow = null, evNext = 0;
function momentStep(P, now, el, w) {
  EVP = null; EVU = [0, 0, 0, 0];
  if (fixed) {   // test frames: a moment only when asked for, at the age asked for
    if (fixed.ev) { const M = MOM[fixed.ev.k]; EVP = P.prefix; EVU = [M ? M[0] : +fixed.ev.k, fixed.ev.t, fixed.ev.a ?? 0.3, fixed.ev.b ?? 0.5]; }
    return;
  }
  const M = MOM[P.moment];
  if (!M || state.fly) { evNow = null; return; }
  if (evNow && (evNow.P !== P || now - evNow.t0 > M[1] * 1000)) evNow = null;
  if (!evNow) {
    if (!evNext) evNext = now + (20 + 40 * Math.random()) * 1000;   // the first within a minute or so
    if (now < evNext) return;
    evNext = now + (M[2] + (M[3] - M[2]) * Math.random()) * 1000;
    const ok = M[0] === 1 ? el > 2 && w.rain + w.snow + w.storm < 0.1 && w.fog < 0.5   // birds: by day
      : M[0] === 2 ? el > -3                                                       // the ice: while the lagoon mirrors the light
      : M[0] === 3 ? el < 0                                                        // the ferry's lights: from sunset
      : el < -12 && w.cloud < 0.4 && w.rain + w.snow + w.fog < 0.2;                // a shooting star: dark and clear
    if (!ok) return;
    evNow = { P, t0: now, a: Math.random(), b: Math.random() };
  }
  EVP = P.prefix; EVU = [M[0], (now - evNow.t0) / 1000, evNow.a, evNow.b];
}
window.__live = { tilt: TILT, ev: () => ({ EVP, EVU: EVU.slice(), next: evNext - performance.now() }), soon: () => { evNext = performance.now() + 300; }, at: i => { state.at = i; } };   // test only: the live loop's tilt and moments
function frame(now) {
  if (!orbitTex) return;
  sized();
  const T = fixed && fixed.time != null ? fixed.time : now / 1000;
  const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000)); lastNow = now;
  HOME.tick(now);
  const date = nowDate();
  // the sun picks the pictures, the warmth and the light
  const sp = fixed && fixed.sunEl != null ? { el: fixed.sunEl, az: fixed.sunAz ?? 180 } : sunPos(date, state.lat, state.lon);
  const low = sp.az < 180 ? 'dawn' : 'dusk';
  const tDay = sm(1, 9, sp.el);
  // night timing by the sun's elevation (Fable's table): direct sun gone, land and sky into night, true darkness
  const twi = sm(0.5, -3.5, sp.el), nl = sm(-2.5, -9, sp.el), ns = sm(-1, -11, sp.el), deep = sm(-12, -18, sp.el);
  const mp = fixed && fixed.moonEl != null ? { el: fixed.moonEl, az: fixed.moonAz ?? 180, inc: fixed.moonInc ?? 0, lst: fixed.lst ?? 0 }
    : moonPos(date, state.lat, state.lon);
  mp.frac = (1 + Math.cos(mp.inc)) / 2;
  const hourNow = date.getHours() + date.getMinutes() / 60;
  const warm = sm(-6, 1, sp.el) * (1 - sm(3, 16, sp.el));
  const light = sm(-7, 8, sp.el);
  const season = (fixed && fixed.season) || state.season || seasonOf(date, state.lat);
  // weather targets: live > chosen; a finished workout parts the clouds for a while
  const wxName = (fixed && fixed.wx) || state.wxName;
  let base = wxName === 'Live' && state.wxLive ? state.wxLive : (WX[wxName] || WX.Clear);
  if (fixed && fixed.wx2 && fixed.wxMix != null) {   // test frames only: ease between two weathers, as the live app does
    const b2 = WX[fixed.wx2] || WX.Clear, m = fixed.wxMix;
    base = Object.fromEntries(Object.keys(WX.Clear).map(n => [n, (base[n] || 0) + ((b2[n] || 0) - (base[n] || 0)) * m]));
  }
  // weather with logic: no snow on the island or the dunes (decided with Fable, 2 Dec 2026)
  const here = PLACES[(fixed && fixed.place != null ? fixed.place : (state.at || 0)) % PLACES.length];
  if (here.climate === 'tropic' && base.snow > 0.05) base = { ...base, rain: Math.max(base.rain, 0.8 * base.snow / 0.85), snow: 0 };
  if (here.climate === 'desert') {
    if (base.snow > 0.05) base = { ...base, snow: 0, cloud: Math.min(base.cloud, 0.25), wind: Math.max(base.wind, 0.85), fog: 0 };
    if (base.storm > 0.3) base = { ...base, rain: 0, cloud: 0.8, wind: 1.0, storm: 0.6 };
    else if (base.rain > 0.05) base = { ...base, rain: 0, cloud: Math.min(base.cloud, 0.6), fog: 0 };
  }
  const tgt = { ...base, clear: now < state.clearUntil ? 1 : 0 };
  if (fixed && fixed.clear != null) tgt.clear = fixed.clear;
  const k = fixed ? 1 : 1 - Math.exp(-dt / 2.5);
  for (const key in cur) cur[key] += (tgt[key] - cur[key]) * k;
  // lightning comes in random bursts while it storms
  if (cur.storm > 0.3 && T > nextBolt) { flashT = T; nextBolt = T + 3 + Math.random() * 7; }
  let flash = 0; const ft = T - flashT;
  if (ft >= 0 && ft < 0.6) flash = (Math.exp(-ft * 9) + 0.6 * Math.exp(-Math.abs(ft - 0.18) * 30)) * cur.storm;
  if (fixed && fixed.flash != null) flash = fixed.flash;

  let fly = 0;
  if (fixed && fixed.fly != null) fly = fixed.fly;
  else if (state.fly) { fly = Math.min(1, (now - state.fly.start) / FLIGHT_MS); if (fly >= 1) { state.at = state.fly.to; state.fly = null; fly = 0; } }
  const N = PLACES.length;
  const atNow = (fixed && fixed.place != null ? fixed.place : (state.at || 0)) % N;
  const dest = state.fly ? state.fly.to : (atNow + 1) % N;
  want(atNow).catch(() => {}); if (state.fly) want(dest).catch(() => {});   // (the next place is fetched by prep, when nothing moves)
  let A = ready(atNow);
  if (A) drawnAt = atNow; else { A = ready(drawnAt); if (!A) return; }   // still loading: keep showing the last place
  const B = ready(dest) || A;
  const FL = state.fly && B !== A ? HOME.flight(fly) : null, turned = !!FL && FL.x > 0 && SCN.has(A.name);   // turned: from here on the new place is drawn, the old one is the last picture of it
  const shown = turned ? B : A;
  if (!state.fly) keepOnly([atNow, dest, drawnAt]);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.uniform1f(U('uDusk'), sm(150, 210, sp.az));
  if (fixed && fixed.time != null) { cloudOff[0] = T * (0.010 + 0.058 * cur.wind); cloudOff[1] = -T * 0.006; }
  else { const ck = HOME.cloudK(); cloudOff[0] += dt * ck * (0.010 + 0.058 * cur.wind); cloudOff[1] -= dt * ck * 0.006; }
  gl.uniform2f(U('uCloudOff'), cloudOff[0], cloudOff[1]);
  bind(6, 'uO', orbitTex);
  const f = (n, v) => gl.uniform1f(U(n), v);
  // the view from orbit belongs to night flights only: rise, hold, descend (Fable: on the ground you look up at space)
  // uMixS, the sky: day blue until the sun is low, the sunset sky as it reaches the horizon (a sky 2 degrees up went slate, round 2)
  f('uMixS', sm(-2.5, 4.5, sp.el)); f('uFly', 0); f('uTime', T); f('uNight', 0);
  f('uEl', sp.el); f('uTwi', twi); f('uNL', nl); f('uNS', ns); f('uDeep', deep); f('uHour', hourNow);
  if (!fixed) { const g = HOME.guard(), G = GMAX[g[0] ? 'dark' : 'light']; inkDark = g[0]; gGoal = G.map(v => v * g[1]); guardStep(dt); }
  inkSunEl = sp.el; HOME.el(sp.el);
  gl.uniform4f('uInkG', gNow[0], gNow[1], gNow[2], txtB); window.__gDrawn = gNow.map(v => +v.toFixed(3));   // the text guard (see updateInk)
  // moonlight: lit fraction^1.6 times how high it stands; cloud dims what reaches the land
  const Mraw = Math.pow(mp.frac, 1.6) * sm(-2, 12, mp.el);
  f('uM', Mraw * (1 - 0.55 * cur.cloud) * ns);
  f('uMoonAmb', 1 - sm(2, 10, mp.el));
  f('uStars', sm(-4.5, -12, sp.el) * (1 - 0.22 * Mraw));
  // city windows on a clock (Fable): all on 19:00-22:30, 35% by 01:00, 20% at 04:00, 45% at 06:30
  const WC = [[0, 0.5], [1, 0.35], [4, 0.2], [6.5, 0.45], [8, 0.6], [17, 0.85], [19, 1], [22.5, 1], [24, 0.5]];
  let winOn = 1; for (let i = 0; i < WC.length - 1; i++) if (hourNow >= WC[i][0] && hourNow <= WC[i + 1][0]) winOn = WC[i][1] + (WC[i + 1][1] - WC[i][1]) * (hourNow - WC[i][0]) / (WC[i + 1][0] - WC[i][0]);
  f('uWinOn', winOn);
  f('uLampOn', Math.max(sm(1, -1, sp.el), cur.fog * 0.6));
  f('uOAspect', orbitTex.w / orbitTex.h); f('uOHz', ORBIT.hz);
  gl.uniform2f(U('uRes'), canvas.width, canvas.height);
  const still = fixed && fixed.still;
  // the parallax drift (depth pass, 3 Dec 2026): about 1.2% between the nearest and the farthest, in 34 s and 21 s loops
  // across and 27 s up and down, so the depth is seen within a glance (was 140 s, too slow to notice); plus the phone's tilt
  const TW = 2 * Math.PI;
  if (driftT0 < 0 && window.__tFirst) driftT0 = T; const dk = fixed ? 1 : driftT0 < 0 ? 0 : sm(0, 12, T - driftT0);
  let dx = still ? 0 : 0.009 * Math.sin(T * TW / 34) + 0.003 * Math.sin(T * TW / 21 + 2.0);
  let dy = still ? 0 : 0.0035 * Math.sin(T * TW / 27 + 1.0) + 0.001 * Math.sin(T * TW / 17 + 0.4);
  dx *= dk; dy *= dk;
  if (!fixed) { tiltStep(dt); dx += TILT.x; dy += TILT.y; }
  else if (fixed.tilt) { dx += fixed.tilt[0]; dy += fixed.tilt[1]; }
  momentStep(PLACES[atNow], now, sp.el, cur);
  const pulseT = fixed && fixed.pulseT != null ? fixed.pulseT : (state.pulseStart > 0 ? (now - state.pulseStart) / 1000 : -1);
  f('uPulseT', pulseT);
  f('uCloud', cur.cloud); f('uRain', cur.rain); f('uSnow', cur.snow); f('uFog', cur.fog); f('uStorm', cur.storm); f('uWind', cur.wind);
  f('uFlash', flash); f('uClear', cur.clear);
  // the camera looks south: about 0.018 picture-heights per degree up, 110 degrees across the width
  f('uSunEl', Math.max(-0.1, sp.el * 0.018));
  f('uWarm', warm); f('uLight', light);
  f('uCold', season === 'Winter' ? 1 : season === 'Spring' ? 0.25 : 0); f('uAutumn', season === 'Autumn' ? 1 : 0);
  const moonOn = P => { const day = sm(-9, -5, sp.el), my = HOME.moonY(P.hz - (P.hz - 0.335) * Math.tanh(Math.max(mp.el, -3) / 14), P);
    return day > 0.5 ? [HOME.sunX(0.5 + P.lit * Math.max(0.2, Math.abs(sp.az - 180)) / 110, sp.el, P.hz, P), 2 * day - 1] : [HOME.moonX(0.5 + P.lit * Math.abs(mp.az - 180) / 110, my, P), (1 - 2 * day) * sm(-1.5, 5, mp.el) * mp.frac]; };
  const placeU = P => {   // everything that belongs to one place
    f('uMixT', P.dayEl ? sm(...P.dayEl, sp.el) : tDay);   // (under the trees it stays day until the sun is nearly down)
    bind(0, 'uA0', P.dawn); bind(1, 'uA1', P.day); bind(2, 'uAD', P.depth); bind(7, 'uA2', P.dusk);
    bind(3, 'uAM', P.mask); bind(4, 'uAX', P.axis); bind(5, 'uAG', P.grad);
    f('uHz', P.hz); f('uImgAspect', P.day.w / P.day.h);
    f('uBody', P.body); f('uMirror', P.mirror); f('uWave', P.wave); f('uSwell', P.swell); f('uCaustic', P.caustic);
    f('uLights', P.lights); f('uSand', P.sand); f('uHeat', P.heat); f('uRefl', P.refl);
    f('uNFlat', P.nightFlat); f('uNGain', P.nightGain); f('uMoonGain', P.moonGain || 1); f('uNDet', P.nightDet);
    gl.uniform3f(U('uNZen'), ...P.nsky.zen); gl.uniform3f(U('uNHor'), ...P.nsky.hor); gl.uniform2f(U('uAirG'), ...P.nsky.air); f('uGrain', P.grain);
    { // the film grade by the sun's height: day, dusk, blue hour, none at night (the night has its own exposure); per place strength
      const G = [[-12, 0, 0, 0], [-6, 0.50, 0.60, 0.21], [3, 0.88, 0.80, 0.42], [12, 1.12, 0.80, 0.42]];   // about a quarter more contrast and vibrance (Omar: "slightly more saturation and contrast", 3 Dec 2026)
      let g = G[0].slice(1);
      for (let i = 1; i < G.length; i++) if (sp.el > G[i - 1][0]) { const t = Math.min(1, (sp.el - G[i - 1][0]) / (G[i][0] - G[i - 1][0])); g = [1, 2, 3].map(j => G[i - 1][j] + (G[i][j] - G[i - 1][j]) * t); }
      gl.uniform3f(U('uGrade'), g[0] * P.grade, g[1] * P.grade, g[2] * P.grade); f('uPiv', P.piv || 0.45); f('uIce', P.ice || 0); f('uLift', (P.lift || 0) + (P.lowLift || 0) * sm(-2, 1, sp.el) * (1 - sm(5, 12, sp.el))); f('uWisp', P.sky === 'cirrus' ? 1 : 0); f('uAnvil', P.sky === 'anvil' ? 1 : 0);
      { const D = DUSK[DUSK_OF[P.prefix]]; f('uDkOn', D ? 1 : 0); const v3 = (n, a) => gl.uniform3f(U(n), a[0], a[1], a[2]);
        v3('uDkCL', D ? D.cl : [1.05, 0.96, 0.80]); v3('uDkCH', D ? D.ch : [1.0, 0.76, 0.84]); v3('uDkW', D ? D.w : [0.3, 0, 0]); f('uDkP', D ? D.p : 0); f('uDkThin', D && D.thin ? D.thin : 0); if (D) v3('uDkS', D.s);
        if (D) { v3('uDkZ', D.z); v3('uDkM', D.m); v3('uDkH', D.h); v3('uDkB', D.b); v3('uDkT', D.t); } }
    } f('uFalls', P.falls); f('uSteam', P.steam); { const mt = fixed && fixed.mote ? fixed.mote : P.mote; gl.uniform2f(U('uMote'), mt[0], mt[1]); }   // (test frames can switch the motes)
    { const e = P.prefix === EVP ? EVU : [0, 0, 0, 0]; gl.uniform4f(U('uEv'), e[0], e[1], e[2], e[3]); } gl.uniform2f(U('uSpot'), P.spot[0], P.spot[1]);
    const trainOn = hourNow >= 1 && hourNow < 5 ? 0 : 1;   // no trains in the small hours
    f('uStars', starTex ? sm(-4.5, -12, sp.el) * (1 - 0.22 * Mraw) * P.starCap : 0);
    // the Milky Way: dark (sun below about -14), moonless, mostly clear, never at the city
    const Mnow = Mraw * (1 - 0.55 * cur.cloud) * ns;
    f('uMW', mwTex && !P.cityGlow ? (1 - 0.6 * P.dome) * (1 - 0.40 * sm(0, 0.25, Mnow)) * sm(-13, -17, sp.el) * (1 - sm(0.25, 0.40, cur.cloud)) * (1 - cur.fog) * (1 - cur.rain) : 0);
    bind(12, 'uMWT', mwTex || orbitTex); bind(13, 'uAUT', auTex || orbitTex); bind(15, 'uStarG', starTex || orbitTex);
    // the aurora: by a seed of the date and the place (Fable's odds), or by the real Kp index when Live is on
    let tier = 0;
    if (fixed && fixed.aurora != null) tier = fixed.aurora;
    else if (state.wxName === 'Live' && state.kp != null) {
      const k = state.kp;
      tier = P.aur >= 2 ? (k >= 4 ? 2 : k >= 2 ? 1 : 0) : P.aur >= 1 ? (k >= 6 ? 2 : k >= 4 ? 1 : 0) : P.aur > 0 ? (k >= 7 ? 0.5 : 0) : 0;
    } else {
      let ph = 0; for (const ch of P.prefix) ph = ph * 31 + ch.charCodeAt(0);
      const x = Math.sin(Math.floor(date.getTime() / 86400000) * 12.9898 + ph * 0.7823) * 43758.5453, hs = x - Math.floor(x);
      tier = P.aur >= 2 ? (hs < 0.08 ? 2 : hs < 0.40 ? 1 : 0) : P.aur >= 1 ? (hs < 0.02 ? 2 : hs < 0.12 ? 1 : 0) : 0;
    }
    const aurDark = sm(-10, -15, sp.el) * (1 - sm(0.5, 0.85, cur.cloud)) * (1 - cur.fog) * (1 - 0.6 * Mraw);
    const aurK = tier >= 2 ? [1.0, 1.0, 1] : tier >= 1 ? [0.40, 0.55, 0] : tier > 0 ? [0.30, 0.35, 0] : [0, 1, 0];
    // the real sky over the place: its latitude (yours for the city), the sidereal time where you are (the same hour on the
    // local clock), the night's view (above), a 60 degree wide lens
    const night = new Date(date.getTime() - 12 * 3600e3).toISOString().slice(0, 10);
    const view = fixed && fixed.view != null ? fixed.view : nightView(P, mp.lst, hourNow, tier > 0 && P.aur >= 1, fixed ? null : P.prefix + night);
    { const la = (P.lat ?? state.lat) * Math.PI / 180, ls = mp.lst * Math.PI / 180, va = view * Math.PI / 180;
      gl.uniform4f(U('uSkyA'), Math.sin(la), Math.cos(la), Math.sin(ls), Math.cos(ls));
      gl.uniform4f(U('uSkyB'), Math.sin(va), Math.cos(va), 0.5 * (P.day.w / P.day.h) / Math.tan(Math.PI / 6), 0);
      gl.uniform4fv(U('uBS'), BS); gl.uniform4fv(U('uBSC'), BSC); }
    const north = sm(-0.2, 0.6, Math.cos(view * Math.PI / 180));   // the aurora is in the north
    gl.uniform4f(U('uAur'), auTex ? aurK[0] * aurDark * north : 0, aurK[1], aurK[2], P.auLift);
    if (fixed) window.__view = view;
    f('uTrain', P.train * (trainOn ? 1 : 0.5)); f('uSpill', P.spill); f('uForest', P.forest); f('uStreak', P.streak); gl.uniform2f(U('uDrift'), P.lean * Math.tanh(dx * P.par / P.lean), 0.005 * Math.tanh(dy * P.par / 0.005));   // drift + tilt, eased toward at most P.lean across (1.2%; 1.8% where the depth is smooth, 0.6% at the waterfall, whose edge stepped past that, Fable 3 Dec 2026) and 0.5% up
    // the sun and the moon stay on the side the place's pictures are lit from
    const sunX = HOME.sunX(0.5 + P.lit * Math.max(0.2, Math.abs(sp.az - 180)) / 110, sp.el, P.hz, P); f('uSunX', sunX);
    const my = HOME.moonY(P.hz - (P.hz - 0.335) * Math.tanh(Math.max(mp.el, -3) / 14), P), mx = HOME.moonX(0.5 + P.lit * Math.abs(mp.az - 180) / 110, my, P);   // true direction, height eased toward the 32% line
    const R = 0.0118 / P.zoom;
    gl.uniform3f(U('uMoon'), mx, my, R);
    f('uMoonVis', sm(-1.5, 1.5, mp.el) * sm(-0.06, 0.02, mx) * (1 - sm(0.98, 1.06, mx)));
    // the lit limb points toward the sun
    const sx = sunX, sy = P.hz - sp.el * 0.018;
    let lx = (sx - mx) * (P.day.w / P.day.h), ly = -(sy - my); const ll = Math.hypot(lx, ly) || 1;
    gl.uniform3f(U('uMoonPh'), lx / ll, ly / ll, mp.inc);
    gl.uniform3f(U('uPZ'), P.zoom, P.pan[0], P.pan[1]);
    bind(10, 'uNT', P.night); bind(11, 'uNP', P.nplate || P.day); f('uNPOn', P.nplate ? 1 : 0); if (P.nplate && oneOf(P)) bind(13, 'uAUT', P.nplate);
    gl.uniform4f(U('uHas'), P.skyless ? 0 : 1, P.ice ? 1 : 0, P.gaps ? 1 : 0, P.wet ? 1 : 0);
    f('uStarMir', P.starMir); f('uCityGlow', (P.cityGlow + P.dome) * sm(1, -5, sp.el) * (0.55 + 0.45 * cur.cloud));
    f('uTurb', P.turb); f('uLightSet', P.lightSet); f('uBeacon', P.beacon ? 1 : 0); if (P.beacon) gl.uniform2f(U('uBeam'), P.beacon[0], P.beacon[1]);
    const sk = P.skyT || null;
    bind(8, 'uSkyP', sk || orbitTex); f('uSkyOn', sk ? 1 : 0); f('uSkyAsp', sk ? sk.w / sk.h : 1.5);
    bind(9, 'uSkyO', ovcTex || sk || orbitTex); f('uOvcOn', ovcTex ? 1 : 0); f('uOvcAsp', ovcTex ? ovcTex.w / ovcTex.h : 1.5);
    f('uSkyU', cloudOff[0] * 0.17 + (P.skyOff || 0));   // the wind carries the clouds across, about a screen every few minutes
  };
  // a place is drawn once its program is ready; until the first one is, the poster stays, and nothing waits on the compiler
  const okA = progOk(PQ) && !!sceneProg(A, true), okB = progOk(PQ) && !!sceneProg(B, false);
  let drew = true;
  { const at = P => { const w = moonOn(P), a = canvas.width / canvas.height, ia = P.day.w / P.day.h; return [0.5 + (w[0] + P.pan[0] - 0.5) * P.zoom * Math.max(1, ia / a), w[1]]; };   // the sun, or at night the moon: where it stands on the screen, how much it lights
    HOME.bindFlight(gl, FL, FL && at(A), FL && at(B)); }
  if (turned && okB) { const a = SCN.get(A.name); drawPlace(B, placeU, null, 1 - FL.x, a.b[a.i]); }
  else if (okA) drawPlace(A, placeU, null, 0, orbitTex);
  else if (shown === B && okB) drawPlace(B, placeU, null, 0, orbitTex);
  else drew = false;
  if (nextUp.res && drew) { const b = ready(nextUp.i); if (b && progOk(sceneProg(b, false) || PQ)) drawPlace(b, placeU, null, -1, orbitTex); const r = nextUp.res; nextUp.res = null; r(); }   // the next place once, unseen, so its first real frame costs no more than any other
  if (0) progFor(B, true);   // the next place, light then full, compiled in the background once this one is whole
  if (drew && !window.__tFirst) {   // the first whole frame, still under the poster: it is shown when the chip has caught up (see loop)
    window.__tFirst = performance.now() - T0;
    if (fixed) { canvas.classList.add('lit'); window.__ready = true; }
    else { if (B1.pl && progOk(progFor(B1.pl, true))) firstDraw(B1.pl); GATE.s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); GATE.t = performance.now(); gl.flush(); }
  }
  if (drew && !(fixed && (fixed.noInk || fixed.inkLock))) window.__inkMoved = updateInk(now, !!fixed);
  window.__info = { el: +sp.el.toFixed(1), az: +sp.az.toFixed(0), season, wx: wxName, place: shown.name };
  if (placeShown !== shown.name) { placeShown = shown.name; }
}
let last = 0, driftT0 = -1;
const GATE = { s: null, t: 0, n: -1, last: 0 }, B1 = { pl: null };
// a program's first draw is slow on a phone (the driver finishes it there, for the very kind of picture it draws into): once, very small, when nobody can feel it
const WARM = { fb: null, had: new Set() };
function firstDraw(pl) {
  const pr = progFor(pl, true), key = featOf(pl, true).join(' '); if (WARM.had.has(key) || !HALF) return; WARM.had.add(key);
  if (!WARM.fb) {
    gl.activeTexture(gl.TEXTURE14); WARM.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, WARM.fb);
    [gl.RGBA16F, ...(gPosOn ? [gl.RG16F] : [])].forEach((f, i) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, 16, 16); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); });
    if (gPosOn) gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  }
  bind(14, 'uMirT', orbitTex); gl.bindFramebuffer(gl.FRAMEBUFFER, WARM.fb); gl.viewport(0, 0, 16, 16); const pu = UV.get('uPstT'); gl.uniform1i('uPstT', HOME.pastUnit(pl));   // (the earlier numbers' pictures stand where the finishing pass wants them: here the aurora may be there)
  use(pr); gl.drawArrays(gl.TRIANGLES, 0, 3); if (pu) gl.uniform1i('uPstT', pu[1][0]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
}
// where making a program holds everything up, the next place's is made while the page is out of sight; HOME.away() is for an app that has laid a screen of its own over it
const made = pl => { const p = PROGS.get(featOf(pl, true).join(' ')); return !!p && p.ok; };
function away() {
  if (PAR || !window.__ready || GATE.s || state.fly || flyPending || HOME.opening()) return;
  const pl = PLACES[((state.at || 0) + 1) % PLACES.length]; if (made(pl)) return;
  progOk(progFor(pl, true)); firstDraw(pl); gl.flush();
}
let awayT = 0; document.addEventListener('visibilitychange', () => { clearTimeout(awayT); if (document.hidden) awayT = setTimeout(() => { if (document.hidden) away(); }, 900); });   // (not at once: the browser's own farewell movement runs on the same chip)
HOME.away = away;
// the next place, made ready in small steps while nothing moves; each waits until the chip is done with the one before.
// A flight that is asked for sooner waits for the same steps, one right after the other: whatever the chip does for the first
// time holds every picture up, which nobody sees while the place rests and everybody sees in the air
const NEXT = { i: -1, step: 0, at: 0, s: null, w: 0, go: null };
const nextReady = to => NEXT.i === to && NEXT.step > 3 && !NEXT.s;
function prep(now) {
  const to = ((state.at || 0) + 1) % PLACES.length; if (NEXT.i !== to) { NEXT.i = to; NEXT.step = 0; NEXT.at = now + 250; NEXT.t0 = now; }
  if (NEXT.step > 3 && NEXT.w !== canvas.width * 1e4 + canvas.height) { NEXT.step = 3; NEXT.at = now + 700; }
  if (state.fly || nextUp.res || nextReady(to)) return;
  const pl = ready(to), soon = flyPending || HOME.holding(); if (!pl && !HOME.opening()) want(to).catch(() => {});   // (fetching and unpacking happen on other threads: at once, also while things move)
  if (!soon && (HOME.opening() || HOME.moving())) { NEXT.at = Math.max(NEXT.at, now + (HOME.rest() > 1500 ? 200 : 700)); return; }   // (a movement of its own, as after a landing, or one of the person's, who may go on)
  if (NEXT.s) { if (gl.clientWaitSync(NEXT.s, 0, 0) === gl.TIMEOUT_EXPIRED) return; gl.deleteSync(NEXT.s); NEXT.s = null; NEXT.at = now + 120; say(`next place, step ${NEXT.step - 1} of 3 done, the chip took ${(performance.now() - NEXT.st).toFixed(0)} ms`); if (NEXT.step > 3) { say(`next place ready ${((now - NEXT.t0) / 1000).toFixed(1)} s after this one came`); if (NEXT.go) NEXT.go(); NEXT.go = null; return; } }
  if (!soon && now < NEXT.at || UP.q.length || !pl) return;
  const done = () => { NEXT.step++; NEXT.s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); NEXT.st = performance.now(); gl.flush(); };
  if (NEXT.step === 0) { NEXT.step = made(pl) ? 2 : 1; NEXT.at = now + 120; }
  else if (NEXT.step === 1) {
    if (PAR ? progOk(progFor(pl, true)) : made(pl) || flyPending || HOME.rest() > 8000) { progFor(pl, true); done(); }   // (no background making: only once he has left the page alone for a while, see also away)
  } else if (NEXT.step === 2) { progOk(progFor(pl, true)); firstDraw(pl); done(); }
  else { nextUp.i = to; nextUp.res = done; NEXT.w = canvas.width * 1e4 + canvas.height; }   // (drawn with the next frame)
}
function loop(t) {
  if (HOME.asleep(loop)) return; requestAnimationFrame(loop); let now = t;   // (now: on the page's own clock, which stands still while the app covers the home)
  if (fixed) { upStep(1e9); return; }
  if (GATE.s) {   // the first frame is on its way through the chip: the poster stands, nothing has begun to move
    if (gl.clientWaitSync(GATE.s, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - GATE.t < 4000) return;
    gl.deleteSync(GATE.s); GATE.s = null; GATE.n = 0; GATE.t = performance.now(); last = 0;
  } else if (GATE.n >= 0) {   // and the next few come right behind each other: nothing begins to move while the phone still catches its breath
    GATE.n = t - GATE.last < 120 ? GATE.n + 1 : 0; if (GATE.n > 2 || performance.now() - GATE.t > 1500) { GATE.n = -1; canvas.classList.add('lit'); window.__ready = true; last = 0; }
  }
  GATE.last = t;
  if (!HOME.mayDraw()) return; now = Math.min(t - HOME.off(), HOME.now());
  if (window.__ready && now - last < HOME.gap() && (!wantW || canvas.width === wantW && canvas.height === wantH)) return;
  inkTake(); { const soon = flyPending || HOME.holding(); if (UP.q.length && (soon || !HOME.moving())) upStep(soon ? 6e6 : 1.7e5 * Math.min(33, Math.max(8, now - last))); }   // (by the time that has gone, not by the picture: at rest the page draws fewer)
  const gap = now - last, first = !last, t0 = performance.now(); last = now; frame(now); if (window.__ready && !first) sayMove(state.fly ? 'flight' : flyPending ? 'waiting to fly' : HOME.opening() ? 'opening' : HOME.moving() ? 'moving' : 'rest', gap, performance.now() - t0);   // clouds and water always move: up to 60 frames a second
  prep(now); HOME.pace(gap);
  if (HOME.opening() || state.fly || flyPending || !HOME.moving() && (UP.q.length || NEXT.step < 4 && now - NEXT.at < 2500 && !HOME.still)) { easy = now; seen = late = slow = 0; }   // opening, loading and flying say nothing about what the phone keeps up with
  if (gap < 250 && HOME.gap() < 20 && HOME.steady() && now - easy > 1500) {   // first an even 60 a second (see pace in home.js); only a phone that misses that too gets fewer pixels   // (the slow beat of a page nobody touches says nothing about the phone) a phone that cannot keep up gets fewer pixels, not a stutter (gaps over 250 ms are the tab being hidden)
    seen++; if (gap > 24) late++;
    if (seen >= 40) {   // one swipe tells enough: a fifth of its pictures late, or a tenth twice in a row. One hitch alone does not count
      slow = late > 7 ? 2 : late > 3 ? slow + 1 : 0;
      if (slow > 1 && qi < QL.length - 1) { slow = 0; due = due || now; dueBy = Math.max(dueBy, late > 17 ? 2 : 1); }
      else if (!slow && !qi && ++good === 12) { soft = false; try { localStorage.removeItem('aven-q'); } catch (e) {} }
      seen = late = 0;
    }
  }
  if (due && (HOME.calm() || now - due > 12000)) { softer(now, dueBy); due = dueBy = seen = late = slow = 0; }   // new pictures of another size cost a tenth of a second: never in the middle of a movement
  if (qi) sharper(now);
  window.__q = QL[qi];
}
let seen = 0, late = 0, slow = 0, easy = 0, due = 0, dueBy = 0;

// a finished workout flies you to the next place
let flyPending = false; const nextUp = { i: 0, res: null };
async function flyNext(onStart) {
  if (state.fly || flyPending) return false;
  const to = ((state.at || 0) + 1) % PLACES.length;
  flyPending = true; say('flight asked for, to ' + PLACES[to].name);
  try { await want(to); } catch (e) { flyPending = false; return false; }
  await HOME.banks(gl).catch(() => {}); if (!nextReady(to)) await new Promise(r => { NEXT.go = r; });   // (see prep)
  flyPending = false; say('takes off');
  state.fly = { start: HOME.now(), to }; setTimeout(() => early((to + 1) % PLACES.length), 700);
  try { localStorage.setItem('aven-place', JSON.stringify({ at: to })); } catch (e) {}
  if (onStart) onStart();
  return true;
}
Object.assign(HOME, { flyNext, cur, state, PLACES, flying: () => !!state.fly || flyPending, FLIGHT_MS, sunEl: ms => sunPos(new Date(ms), state.lat, state.lon).el, meteorSoon: () => { evNext = performance.now(); } });
window.__set = async o => {
  const N = PLACES.length, a = (o.place ?? state.at ?? 0) % N;
  fixed = { ...o, place: a };   // stop the loop first, so it cannot free the place being loaded
  await progsWait(PQ, progFor(PLACES[a], false), progFor(PLACES[a]), ...(o.fly != null ? [progFor(PLACES[(a + 1) % N], false), progFor(PLACES[(a + 1) % N])] : []));   // test frames: the full programs
  canvas.style.transition = 'none'; canvas.classList.add('lit');   // test frames: no fade-in
  await want(a); await want((a + 1) % N);
  if (!ovcTex) { try { ovcTex = await wantSky('overcast'); } catch (e) {} }
  if (!mwTex) { try { mwTex = await loadTex('sky_mw_eq.jpg', 'linear'); } catch (e) {} }
  if (!starTex) { try { starTex = await loadTex('sky_stars.png', 'nearest'); } catch (e) {} }
  if (!auTex) { try { auTex = await loadTex('sky_aurora.jpg', 'sky'); } catch (e) {} }
  window.__inkMoved = false; gNow = [0, 0, 0]; frame(HOME.now());
  if (window.__inkMoved) { fixed.inkLock = true; frame(HOME.now()); fixed.inkLock = false; }   // the text guard for this frame's ink: draw it again with it
  gl.finish(); return window.__info;
};
window.__free = () => { fixed = null; };
// test only: how long one frame takes (scene pass + finishing pass, GPU included), the clock running as in life.
// Wall: CPU time to a finished frame (gl.finish); gpu: the timer query, where the browser offers one
window.__bench = async (o, n = 90) => {
  await window.__set({ ...o, noInk: true });
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), W = [], G = [], qs = [];
  fixed.bench = true;
  for (let i = 0; i < n; i++) {
    fixed.time = (o.time ?? 60) + i / 60;
    let q = null; if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
    const t0 = performance.now(); frame(t0);
    if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); qs.push(q); }
    gl.finish(); W.push(performance.now() - t0);
  }
  fixed.bench = false;
  for (const q of qs) { for (let k = 0; k < 50 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await new Promise(r => setTimeout(r, 5));
    if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) G.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
  const med = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : null;
  return { px: [canvas.width, canvas.height], wall: med(W.slice(10)), gpu: med(G.slice(10)), timer: !!ext };
};
new ResizeObserver(resize).observe(canvas); resize();
// on a wide screen the phone frame is scaled to the window's height (down to fit a short window, so the date and the tab bar
// are never cut off: a 640 px tall PC pane cut off the date and the headline's first line, 3 Dec 2026; up to 1.5x on a tall
// tablet or monitor instead of a small phone in a sea of navy); the layout inside stays the phone's, only scaled
function fitStage() {
  const k = innerWidth >= 600 ? Math.min(1.5, (innerHeight - 24) / 832, (innerWidth - 24) / 384) : 1;
  document.documentElement.style.setProperty('--fit', k.toFixed(4));
  resize();
}
addEventListener('resize', fitStage); fitStage();
stand();
(async () => {
  { const i = (state.at || 0) % PLACES.length; if (PAR) progFor(PLACES[i], true); else { progFor(PLACES[i]); progFor(PLACES[(i + 1) % PLACES.length]); } }   // the light program for where you are starts compiling first
  try { { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([8, 12, 32, 255])); orbitTex = { t, w: 1, h: 1 }; } await want((state.at || 0) % PLACES.length); } catch (e) { window.__err = 'load ' + e; HOME.plain(); return; }
  wantSky('overcast').then(t => { ovcTex = t; }, () => {});
  loadTex('sky_mw_eq.jpg', 'linear').then(t => { mwTex = t; }, () => {}); loadTex('sky_stars.png', 'nearest').then(t => { starTex = t; }, () => {}); loadTex('sky_aurora.jpg', 'sky').then(t => { auTex = t; }, () => {});   // kept outside the cloud cache, which frees unused skies   // only needed when the sky closes, so it loads after the first place
  // under the poster: the finishing program and this place's whole one (its light one only where the whole one takes too long), and the next place's if it is there in time
  { const i = (state.at || 0) % PLACES.length, a = PLACES[i], b = PLACES[(i + 1) % PLACES.length], t = () => performance.now() - T0;
    if (PAR) {
      const full = progFor(a, true); let lite = null;
      while (!(progOk(PQ) && progOk(full)) && !(lite && progOk(PQ) && progOk(lite) && t() > 2200)) { if (!lite && t() > 900) lite = progFor(a, false); await new Promise(r => setTimeout(r, 16)); }
      const nx = progFor(b, true); while (!progOk(nx) && t() < 1500) await new Promise(r => setTimeout(r, 16)); B1.pl = b;
    } else { await new Promise(r => setTimeout(r, 30)); for (const p of [() => PQ, () => progFor(a), () => progFor(b)]) {
      try { progOk(p()); } catch (e) { if (!ONE) throw e; ONE = false; window.__err = undefined; progOk(p()); }   // (a chip that will not take the shared one gets a program for each place, as before)
      await new Promise(r => setTimeout(r, 0)); } B1.pl = b; } }
  say(`${ONE ? 'one program for all places' : 'a program for each place'}, background making ${PAR ? 'yes' : 'no'}, ${canvas.width}x${canvas.height}, ${(e => (e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'chip unknown'))(gl.getExtension('WEBGL_debug_renderer_info'))}`);
  if (typeof WORK !== 'undefined' && WORK.warm) await WORK.warm();
  UP.live = true;
  requestAnimationFrame(loop);   // __ready is set by the first lit frame
})();
})();
