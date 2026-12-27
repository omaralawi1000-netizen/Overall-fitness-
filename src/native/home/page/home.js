// The home on top of the place: one number that stands in the scene, one line, one pill, the bar.
// Drag sideways and the day moves: the light changes, this moment's number sets behind the land and the next one rises.
// It knows no rules and no records. The app (src/native/home) sends the day as plain data (HomeDay in src/home/home.ts) through
// window.AVEN, and gets back what was pressed (post).
const HOME = (() => {
  const $ = id => document.getElementById(id), stage = $('stage'), canvas = $('c');
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const post = m => { const app = window.ReactNativeWebView; if (app) app.postMessage(JSON.stringify(m)); };
  // the page's own clock: it stands still while the app has something over the home, so nothing jumps when it goes on
  let off = 0, stopped = -1, covered = false, heldTill = 0, once = false;
  const now = () => window.__vt ?? (stopped < 0 ? performance.now() : stopped) - off;
  const halt = on => { const t = performance.now(); if (on) { if (stopped < 0) stopped = t; } else if (stopped >= 0) { off += t - stopped; stopped = -1; } };
  function mayDraw() {   // is this frame drawn?
    if (stopped >= 0 && !covered && performance.now() >= heldTill) halt(false);
    if (stopped < 0) return true; if (!once) return false; once = false; return true;
  }
  // a picture beside the page: inside the app that is a file on the phone, which fetch() won't read
  const blobOf = url => new Promise((res, no) => { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'blob'; x.onload = () => (x.response && x.response.size ? res(x.response) : no(new Error(url))); x.onerror = () => no(new Error(url)); x.send(); });
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t;
  const sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  // ---------- springs: every moving thing is one, so it can be caught and turned round at any moment ----------
  // one that doesn't bounce aims a hair past its end and stops as it gets there: it arrives, instead of creeping over the last bit of a pixel
  const springs = [], HAIR = 0.0018;
  function spring(v, resp = 0.38, damp = 1) {
    const s = { v, t: v, vel: 0, resp, damp, still: true,
      to(t, r) { if (r) s.resp = r; s.t = t; s.still = false; return s; },
      at(x) { s.v = s.t = x; s.vel = 0; s.still = true; return s; },
      step(dt) {
        if (s.still) return;
        const w = 2 * Math.PI / s.resp, n = Math.max(1, Math.ceil(dt / 0.004)), h = dt / n;
        for (let i = 0; i < n; i++) {
          const over = s.damp < 1 ? 0 : Math.sign(s.t - s.v) * HAIR;
          s.vel += (-w * w * (s.v - s.t - over) - 2 * s.damp * w * s.vel) * h; if (s.cap) s.vel = clamp(s.vel, -s.cap, s.cap); s.v += s.vel * h;
          if (over && (s.t - s.v) * over <= 0 && Math.abs(s.vel) < 4 * w * HAIR) { s.at(s.t); return; }
        }
        if (Math.abs(s.v - s.t) < 4e-4 && Math.abs(s.vel) < 4e-3) { s.v = s.t; s.vel = 0; s.still = true; }
      } };
    springs.push(s); return s;
  }

  // ---------- the day ----------
  // Every word, number and button in it is ready to show, and it comes again whenever something changed. Until the first
  // one is here the place stands in the light of this hour, with nothing on it.
  const WORDS = {
    en: { h: 'h', now: 'now', ahead: s => `in ${s}`, ago: s => `${s} ago`, tabs: ['Home', 'Train', 'Food', 'Health'], open: 'Open', rest: 'Rest', paused: 'Paused', close: 'Close', swap: 'Swap', back: 'Back to now', you: 'You and settings', coach: 'Talk to the Coach',
      up: 'Swipe\u00a0up for your\u00a0week, sleep\u00a0and\u00a0weight.', slide: 'Slide it sideways to change what it shows.', hold: (a, b) => `Hold ${a} or ${b} to change what it shows.`,
      dots: { morning: 'Morning', lunch: 'Lunch', training: 'Training', dinner: 'Dinner', night: 'Night' } },
    da: { h: 't', now: 'nu', ahead: s => `om ${s}`, ago: s => `for ${s} siden`, tabs: ['Hjem', 'Træning', 'Mad', 'Sundhed'], open: 'Åbn', rest: 'Pause', paused: 'På pause', close: 'Luk', swap: 'Skift', back: 'Tilbage til nu', you: 'Dig og indstillinger', coach: 'Tal med Coach',
      up: 'Stryg\u00a0op og se din\u00a0uge, søvn\u00a0og\u00a0vægt.', slide: 'Træk den til siden for at vise noget andet.', hold: (a, b) => `Hold på ${a} eller ${b} for at vise noget andet.`,
      dots: { morning: 'Morgen', lunch: 'Frokost', training: 'Træning', dinner: 'Aftensmad', night: 'Nat' } },
  };
  const wall = () => window.__realMs || Date.now();
  let D = { lang: 'en', key: '', date: '', base: new Date(wall() - 5 * 3600e3).setHours(0, 0, 0, 0), now: 0, week: { t: '', say: [''], rows: [], none: '' }, cards: {},
    moments: Object.keys(WORDS.en.dots).map((key, i) => ({ key, at: [7, 12, 15, 19, 23][i], n: '', u: '', l: '', say: [''], pill: { t1: '', t2: '' } })) };
  // base: midnight of the day; real: hours since then; H: the hour each moment stands at. The moment that is now keeps the real time
  let base = D.base, real = 12, nowI = 0; const H = [7, 12, 15, 19, 23];
  const readClock = () => { real = (wall() - base) / 3600e3; H[nowI] = real; };
  D.now = nowI = H.reduce((a, h, i) => (Math.abs(h - (wall() - base) / 3600e3) < Math.abs(H[a] - (wall() - base) / 3600e3) ? i : a), 0); readClock();
  const say = k => WORDS[D.lang][k], M = i => D.moments[i], esc = s => String(s).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), two = v => String(v).padStart(2, '0');
  const st = { tip: false, past: -1, carry: 0 };
  const hm = h => { const m = Math.round(h * 60); return `${two(Math.floor(m / 60) % 24)}:${two(m % 60)}`; };
  const len = h => { const m = Math.max(5, Math.round(h * (h < 1 ? 12 : 4)) * (h < 1 ? 5 : 15)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} ${say('h')}${m % 60 ? ' ' + m % 60 : ''}`; };
  const CK = '<div class="ck"><svg viewBox="0 0 24 24"><path d="M5 12.800l4.600 4.600L19.200 7.400"/></svg></div>';
  // of a sentence there are longer and shorter ones: the first that fits in two lines. Two sentences get a line each when they can
  const fits = new Map(), fitE = $('fit');
  const tie = s => s.replace(/(\d) (?=(?:h|t|min|g|kg|lb|kcal|km|reps?|hours?|timer?|minut(?:es?|ter)|days?|dage?|sets?|sæt|exercises|øvelser|steps|skridt|of|af)\b)/g, '$1\u00a0').replace(/\b(h|t|kl\.|set|sæt|warm-up|opvarmning|of|af) (?=\d)/g, '$1\u00a0').replace(/\b([Ii]) (?=(?:dag|morgen|går|aften|nat)\b)/g, '$1\u00a0');   // what belongs together stays on one line
  function fit(list) {
    if (!list.length) return ''; list = list.map(tie); const k = list.join('|'); let s = fits.get(k); if (s !== undefined) return s;
    const lines = x => { fitE.textContent = x; return Math.round(fitE.offsetHeight / parseFloat(getComputedStyle(fitE).lineHeight)); };
    s = list.find(x => lines(x) < 3) || list[list.length - 1]; const apart = s.replace(/([.?!]) (?=\S)/, '$1\n'); if (apart !== s && lines(s) === 2 && lines(apart) === 2) s = apart;
    if (fontsOk) { if (fits.size > 60) fits.clear(); fits.set(k, s); } return s;
  }
  // the open workout has the pill: its name, its clock (or what is left of the rest) and its sets. All of it opens the workout
  const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600); return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`; };
  const resting = r => !!r.restEnds && r.restEnds > wall(), runClock = r => (resting(r) ? clock(r.restEnds - wall() + 999) : clock(wall() - r.from));
  const runPill = r => ({ t1: esc(r.name), t2: (r.stands != null ? say('paused') : `${resting(r) ? say('rest') + ' ' : ''}<span id="clk">${runClock(r)}</span>`) + (r.sets ? `, ${esc(r.sets)}` : ''), b: { act: 'workout', text: say('open'), quiet: true }, r: '', w: 103 });
  function pillOf(i) {
    const p = M(i).pill; if (!p) return i === nowI && D.running ? runPill(D.running) : { t1: '', t2: '', b: null, r: '', w: 22 };
    return { t1: esc(p.t1), t2: esc(p.t2), b: p.b || null, r: p.b ? '' : p.done ? CK : p.right ? `<div class="r">${esc(p.right)}</div>` : '', w: p.b ? 103 : p.done ? 52 : p.right ? 74 : 22 };
  }
  // one moment, one story: a line that says why, a number, a pill with the one thing to do
  const story = i => { const m = M(i), p = m.past; return { n: m.n, u: esc(m.u), l: esc(m.l), say: esc(fit(p && st.tip && i === nowI ? p.tip : p && PS.say && st.past === i ? p.say : m.say)), pill: pillOf(i) }; };
  // the same number on earlier days, nearest first, up to three: it stands in the water when he asks for it. Today's number never changes then
  const PN = 3, older = i => (M(i).past && !HOME_.simple ? M(i).past.list : []);

  // ---------- where things are (CSS pixels) ----------
  // the two trunks of the beech forest that stand nearer than the number, traced in the photo: x = a + bt + ct2 + dt3, t = height in the picture - 0.5
  const WOOD = [[0.2510, 0.0415, -1.0820, 2.5651], [0.7544, -0.0341, 0.3738, -1.5651]];
  // base: the line the number stands on; low: where the sky ends, so how far a number goes before it is gone
  // front: the land would hide it, so it stands in front, on this line; soft: how gently its foot ends; mir: the water mirrors it; behind: from here down the land covers it again
  // wood: it stands among trees, in the middle: the right edge of the trunk on its left and the left edge of the one on its right, both nearer than it is
  const LAND = { sf: { base: 0.459, low: 0.507, peak: 0.406 }, ci: { base: 0.517, low: 0.60 }, al: { base: 0.486, low: 0.56, peak: 0.424 }, ba: { base: 0.506, low: 0.54 },
    tr: { base: 0.531, up: 0.034, ink: 'lt', front: 1, soft: 0.004, mir: 0.72 }, cl: { base: 0.508, low: 0.512 }, me: { base: 0.46, low: 0.56, peak: 0.394 }, rb: { base: 0.590, low: 0.60 },
    du: { base: 0.435, low: 0.50, peak: 0.42 }, ve: { base: 0.466, low: 0.53, peak: 0.440 }, fa: { base: 0.507, ink: 'lt', front: 1, soft: 0.004, behind: 0.470 }, gs: { base: 0.4955, front: 1, soft: 0.005, puff: 0.010 }, bf: { base: 0.645, front: 1, soft: 0.002, ink: 'lt', wood: WOOD } };
  // how far the land reaches up over the number's line, where a point can stand: every 20 of a picture 412 wide, from 60 on. Measured on the finished pictures
  const RIDGE = { sf: [27, 33, 37, 40, 40, 35, 25, 18, 8, 0, 9, 25, 40], ci: [0, 0, 0, 0, 0, 0, 23, 23, 0, 0, 0, 12, 24], al: [1, 0, 10, 7, 0, 19, 30, 38, 31, 26, 9, 13, 7], ba: [0, 7, 7, 2, 5, 7, 7, 9, 10, 10, 10, 10, 10],
    cl: [60, 60, 57, 54, 26, 0, 0, 0, 22, 7, 10, 10, 10], me: [44, 47, 47, 43, 35, 31, 29, 28, 25, 22, 24, 25, 30], rb: [17, 5, 5, 5, 5, 5, 6, 7, 6, 6, 6, 6, 6], du: [0, 0, 0, 0, 4, 13, 22, 31, 41, 49, 56, 57, 47], ve: [0, 0, 0, 0, 0, 4, 10, 15, 23, 30, 37, 40, 40],
    fa: [0, 0, 0, 0, 0, 0, 1, 12, 22, 30, 33, 35, 37], bf: Array(13).fill(4) };
  // the path of the earlier numbers, from the last one at your feet away to the left: middle of the number, its foot, its height, as parts of the screen
  const lane = (hz, f, xs, h = 0.46) => (xs || [0.68, 0.40, 0.175]).map((x, k) => { const z = 1 + 0.75 * k; return [x, hz + (f - hz) / z, h * (f - hz) / z * (1 + 0.07 * k)]; });
  const FEET = { sf: lane(0.505, 0.80), ci: lane(0.605, 0.845), al: lane(0.60, 0.845), ba: lane(0.50, 0.84), tr: lane(0.53, 0.83), cl: lane(0.51, 0.84, [0.25, 0.52, 0.74], 0.40),
    me: lane(0.58, 0.845), rb: lane(0.60, 0.845), du: [[0.66, 0.83, 0.140], [0.41, 0.69, 0.090], [0.18, 0.60, 0.066]], ve: lane(0.545, 0.84), fa: [[0.64, 0.80, 0.135], [0.39, 0.705, 0.086], [0.18, 0.655, 0.066]], gs: lane(0.55, 0.835), bf: [[0.68, 0.845, 0.100], [0.40, 0.790, 0.078], [0.175, 0.745, 0.062]] };
  const DRY = { ba: 0.16, du: 0.05, ve: 0.05, gs: 0.22, bf: 0.10 }, SHADE = { ba: 0.6, du: 0.85, ve: 0.85, gs: 0.6, bf: 0.6 };
  const DARKG = { du: 99, bf: 99, ve: 99, fa: 99, ci: 99, al: 99, me: 99, cl: 99, ba: 6 };   // the ground above the pill is dark as long as the sun stands lower than this
  // the colour of the words, known for every place and every height of the sun: measured on the finished pictures, so nothing is read back while it runs and it is right before you get there.
  // from which height they are dark; the veil behind white words at -5.5 to 1.2 degrees; behind dark ones at 3 to 30; from where white ones also need a soft shadow
  const INKL = [-5.5, -4, -2.5, -1.2, 0, 1.2], INKD = [3.2, 4.5, 6, 8, 10.5, 14, 20, 30], INK = {
    sf: [3, [0, 0, .35, .64, .82, .97], [1, 1, 1, 1, 1, 1, 1, 1], 9], ci: [3, [0, .04, .66, .96, 1, 1], [0, 0, 0, 0, 0, 0, 0, 0], 9], al: [3, [0, 0, .55, .85, 1, 1], [0, 0, 0, 0, 0, 1, 1, 1], 1.8],
    ba: [3, [0, .81, 1, 1, 1, 1], [0, 0, 0, 1, 1, 1, 1, 1], 1.8], tr: [3, [0, 0, .41, .69, .82, .94], [1, 1, 1, 1, 1, 1, 1, 1], 9], cl: [3, [0, .54, .9, 1, 1, 1], [0, 0, 0, 0, 0, 1, 1, 1], .6],
    me: [3, [0, 0, .41, .75, .98, 1], [0, 0, 0, 0, 0, 1, 1, 1], 1.8], rb: [3, [.55, .99, 1, 1, 1, 1], [0, 0, 0, 1, 1, 1, 1, 1], -.6], du: [3, [0, .19, .6, .82, .98, 1], [0, 0, 0, 0, 1, 1, 1, 1], 9],
    ve: [1.8, [0, 0, .44, .88, 1, 1], [0, 0, 0, 0, 0, 0, 1, 1], .6], fa: [.6, [0, .67, .94, 1, 1, 1], [0, 0, 0, 0, 0, 0, 1, 1], -.6], gs: [3, [0, .21, .63, .84, .96, 1], [1, 1, 1, 1, 1, 1, 1, 1], 9], bf: [1.2, [0, .3, .5, .6, .6, .6], [1, 1, 1, 1, 1, 1, 1, 1], -1.8] };
  const along = (xs, ys, x) => { let i = 0; while (i < xs.length - 2 && x > xs[i + 1]) i++; return mix(ys[i], ys[i + 1], clamp((x - xs[i]) / (xs[i + 1] - xs[i]))); };
  const elAt = h => HOME_.sunEl(base + h * 3600e3);
  // LIGHT OR DARK, for the whole screen at once: words and glass always change together. How bright a place is was measured on its own stills
  // (kit/light.py, run once when a place is added), before noon and after, at the sun's heights in LITEL: [the whole picture with the ground
  // behind the glass, that ground's brightest twentieth, its darkest, then the sky's colour]. Light over 0.45, dark under it; what is there already stays until 0.02 past that
  const LITEL = [-14, -8, -5, -2.5, -0.5, 2, 5, 9, 22], LIT = {"al":[[[0.091,0.257,0.127,0.113,0.161,0.392],[0.093,0.241,0.12,0.109,0.163,0.437],[0.21,0.438,0.105,0.244,0.356,0.824],[0.316,0.511,0.103,0.352,0.465,0.806],[0.38,0.624,0.126,0.469,0.568,0.845],[0.453,0.718,0.135,0.616,0.704,0.868],[0.515,0.761,0.148,0.693,0.784,0.876],[0.535,0.801,0.157,0.664,0.785,0.921],[0.505,0.779,0.147,0.594,0.736,0.922]],[[0.091,0.257,0.127,0.113,0.161,0.392],[0.093,0.242,0.12,0.109,0.163,0.437],[0.21,0.438,0.105,0.244,0.356,0.824],[0.312,0.502,0.101,0.35,0.463,0.804],[0.358,0.599,0.116,0.457,0.558,0.833],[0.426,0.697,0.12,0.603,0.692,0.855],[0.5,0.751,0.139,0.688,0.778,0.868],[0.535,0.801,0.157,0.664,0.785,0.921],[0.505,0.779,0.147,0.594,0.736,0.922]]],"ba":[[[0.088,0.339,0.116,0.116,0.162,0.342],[0.089,0.337,0.116,0.137,0.185,0.395],[0.234,0.474,0.148,0.398,0.457,0.787],[0.401,0.58,0.17,0.58,0.603,0.798],[0.468,0.624,0.161,0.656,0.69,0.839],[0.498,0.649,0.154,0.66,0.737,0.85],[0.569,0.746,0.203,0.665,0.781,0.889],[0.581,0.842,0.273,0.642,0.784,0.941],[0.592,0.835,0.273,0.575,0.737,0.943]],[[0.088,0.339,0.116,0.116,0.162,0.342],[0.089,0.337,0.116,0.137,0.185,0.395],[0.234,0.474,0.148,0.398,0.457,0.787],[0.401,0.55,0.162,0.58,0.602,0.797],[0.388,0.451,0.112,0.654,0.687,0.832],[0.387,0.446,0.106,0.657,0.732,0.843],[0.525,0.643,0.166,0.663,0.779,0.885],[0.581,0.842,0.273,0.642,0.784,0.941],[0.592,0.835,0.273,0.575,0.737,0.943]]],"bf":[[[0.194,0.279,0.11,0.202,0.248,0.366],[0.178,0.27,0.11,0.186,0.236,0.367],[0.248,0.387,0.117,0.325,0.344,0.458],[0.304,0.49,0.12,0.547,0.462,0.551],[0.354,0.624,0.103,0.693,0.629,0.627],[0.383,0.619,0.098,0.79,0.715,0.616],[0.366,0.552,0.097,0.757,0.678,0.573],[0.361,0.557,0.098,0.61,0.681,0.734],[0.357,0.562,0.097,0.581,0.672,0.752]],[[0.194,0.279,0.11,0.202,0.248,0.366],[0.178,0.27,0.11,0.186,0.236,0.367],[0.248,0.387,0.117,0.325,0.344,0.458],[0.285,0.457,0.117,0.506,0.433,0.536],[0.304,0.534,0.094,0.593,0.557,0.6],[0.383,0.619,0.098,0.789,0.714,0.615],[0.366,0.552,0.097,0.757,0.678,0.573],[0.361,0.557,0.098,0.61,0.681,0.734],[0.357,0.562,0.097,0.581,0.672,0.752]]],"ci":[[[0.092,0.334,0.114,0.188,0.174,0.368],[0.096,0.374,0.109,0.204,0.181,0.422],[0.225,0.677,0.154,0.429,0.393,0.796],[0.354,0.646,0.18,0.511,0.494,0.702],[0.412,0.758,0.219,0.596,0.59,0.729],[0.49,0.826,0.248,0.644,0.7,0.806],[0.539,0.882,0.279,0.673,0.779,0.877],[0.56,0.881,0.29,0.644,0.792,0.961],[0.584,0.85,0.27,0.586,0.75,0.968]],[[0.092,0.334,0.114,0.188,0.174,0.368],[0.096,0.374,0.109,0.204,0.181,0.422],[0.225,0.681,0.154,0.429,0.393,0.796],[0.354,0.643,0.176,0.511,0.493,0.701],[0.412,0.755,0.177,0.594,0.588,0.728],[0.49,0.815,0.172,0.642,0.698,0.805],[0.539,0.881,0.246,0.672,0.778,0.876],[0.561,0.881,0.29,0.644,0.792,0.961],[0.584,0.85,0.27,0.586,0.75,0.968]]],"cl":[[[0.093,0.231,0.102,0.109,0.191,0.373],[0.102,0.242,0.102,0.127,0.213,0.42],[0.241,0.401,0.096,0.368,0.454,0.787],[0.323,0.456,0.101,0.562,0.525,0.744],[0.381,0.601,0.102,0.662,0.614,0.773],[0.435,0.667,0.151,0.713,0.717,0.804],[0.474,0.726,0.179,0.741,0.791,0.847],[0.474,0.706,0.188,0.689,0.794,0.92],[0.444,0.657,0.188,0.604,0.744,0.925]],[[0.093,0.231,0.102,0.109,0.191,0.373],[0.102,0.241,0.102,0.127,0.213,0.42],[0.241,0.394,0.096,0.368,0.454,0.787],[0.315,0.435,0.097,0.562,0.524,0.743],[0.34,0.501,0.079,0.66,0.611,0.769],[0.386,0.562,0.117,0.712,0.713,0.798],[0.447,0.679,0.154,0.74,0.789,0.844],[0.474,0.706,0.189,0.689,0.794,0.92],[0.444,0.657,0.188,0.604,0.744,0.925]]],"du":[[[0.087,0.244,0.127,0.139,0.177,0.4],[0.092,0.221,0.121,0.138,0.177,0.441],[0.198,0.203,0.131,0.285,0.348,0.744],[0.268,0.279,0.161,0.355,0.42,0.72],[0.378,0.72,0.239,0.508,0.539,0.774],[0.421,0.808,0.225,0.639,0.686,0.84],[0.421,0.796,0.133,0.686,0.732,0.822],[0.401,0.781,0.081,0.618,0.703,0.833],[0.391,0.788,0.081,0.547,0.663,0.839]],[[0.087,0.244,0.127,0.139,0.177,0.4],[0.092,0.221,0.121,0.138,0.177,0.441],[0.198,0.203,0.131,0.285,0.348,0.744],[0.235,0.214,0.139,0.344,0.411,0.713],[0.26,0.311,0.126,0.435,0.482,0.73],[0.293,0.346,0.111,0.562,0.618,0.781],[0.351,0.547,0.094,0.649,0.696,0.788],[0.401,0.781,0.081,0.618,0.703,0.833],[0.391,0.788,0.081,0.547,0.663,0.839]]],"fa":[[[0.099,0.297,0.101,0.122,0.198,0.363],[0.102,0.31,0.102,0.136,0.216,0.404],[0.245,0.493,0.096,0.355,0.434,0.732],[0.314,0.567,0.1,0.538,0.504,0.697],[0.364,0.741,0.088,0.66,0.613,0.749],[0.405,0.802,0.082,0.746,0.725,0.773],[0.456,0.814,0.079,0.796,0.789,0.78],[0.498,0.825,0.076,0.735,0.799,0.869],[0.473,0.824,0.077,0.63,0.742,0.875]],[[0.099,0.297,0.101,0.122,0.198,0.363],[0.102,0.309,0.102,0.136,0.216,0.404],[0.245,0.488,0.096,0.354,0.434,0.732],[0.304,0.535,0.096,0.534,0.501,0.694],[0.313,0.612,0.064,0.641,0.593,0.732],[0.35,0.692,0.056,0.724,0.702,0.753],[0.424,0.769,0.068,0.784,0.776,0.769],[0.498,0.825,0.077,0.735,0.799,0.869],[0.473,0.824,0.077,0.63,0.742,0.875]]],"gs":[[[0.099,0.513,0.098,0.129,0.212,0.389],[0.102,0.521,0.098,0.132,0.224,0.43],[0.225,0.518,0.091,0.311,0.426,0.779],[0.31,0.57,0.096,0.443,0.477,0.777],[0.365,0.778,0.079,0.527,0.552,0.813],[0.444,0.819,0.072,0.554,0.655,0.849],[0.5,0.874,0.07,0.565,0.717,0.873],[0.533,0.937,0.067,0.554,0.727,0.917],[0.573,0.94,0.067,0.524,0.705,0.928]],[[0.099,0.513,0.098,0.129,0.212,0.389],[0.102,0.521,0.098,0.132,0.224,0.43],[0.223,0.517,0.091,0.311,0.426,0.779],[0.31,0.542,0.092,0.441,0.474,0.772],[0.365,0.661,0.062,0.517,0.536,0.791],[0.444,0.706,0.053,0.544,0.636,0.822],[0.5,0.825,0.062,0.563,0.708,0.86],[0.533,0.937,0.067,0.554,0.727,0.917],[0.573,0.94,0.067,0.524,0.705,0.928]]],"me":[[[0.093,0.347,0.106,0.117,0.189,0.359],[0.102,0.338,0.107,0.108,0.193,0.389],[0.221,0.37,0.129,0.217,0.349,0.706],[0.306,0.421,0.147,0.34,0.405,0.713],[0.367,0.497,0.169,0.452,0.491,0.771],[0.45,0.606,0.185,0.59,0.636,0.816],[0.522,0.681,0.221,0.669,0.728,0.837],[0.54,0.718,0.267,0.615,0.736,0.901],[0.51,0.693,0.258,0.544,0.696,0.906]],[[0.093,0.347,0.106,0.117,0.189,0.359],[0.102,0.338,0.107,0.108,0.193,0.389],[0.221,0.37,0.129,0.217,0.349,0.706],[0.302,0.412,0.147,0.336,0.401,0.705],[0.336,0.468,0.141,0.432,0.47,0.729],[0.413,0.591,0.149,0.567,0.612,0.768],[0.502,0.669,0.2,0.659,0.715,0.811],[0.54,0.718,0.267,0.615,0.736,0.901],[0.51,0.693,0.258,0.544,0.696,0.906]]],"rb":[[[0.101,0.298,0.169,0.132,0.181,0.364],[0.101,0.385,0.152,0.132,0.19,0.413],[0.279,0.8,0.245,0.418,0.493,0.854],[0.456,0.815,0.309,0.629,0.638,0.836],[0.517,0.911,0.352,0.716,0.724,0.862],[0.568,0.877,0.368,0.719,0.766,0.857],[0.579,0.943,0.369,0.723,0.816,0.902],[0.579,0.899,0.361,0.679,0.81,0.97],[0.549,0.858,0.34,0.589,0.749,0.97]],[[0.101,0.298,0.169,0.132,0.181,0.364],[0.101,0.385,0.152,0.132,0.19,0.413],[0.279,0.8,0.245,0.418,0.493,0.854],[0.454,0.815,0.294,0.629,0.638,0.836],[0.517,0.91,0.299,0.716,0.724,0.862],[0.568,0.877,0.305,0.719,0.766,0.857],[0.579,0.94,0.338,0.722,0.816,0.903],[0.579,0.898,0.361,0.679,0.81,0.97],[0.549,0.858,0.34,0.589,0.749,0.97]]],"sf":[[[0.087,0.299,0.12,0.13,0.18,0.421],[0.092,0.322,0.113,0.13,0.184,0.466],[0.188,0.68,0.178,0.299,0.372,0.818],[0.269,0.73,0.248,0.39,0.442,0.799],[0.317,0.801,0.304,0.469,0.516,0.809],[0.384,0.872,0.37,0.515,0.611,0.796],[0.439,0.948,0.414,0.548,0.678,0.801],[0.491,0.919,0.459,0.533,0.694,0.872],[0.551,0.838,0.493,0.503,0.679,0.909]],[[0.087,0.299,0.12,0.13,0.18,0.421],[0.092,0.322,0.113,0.13,0.184,0.466],[0.188,0.68,0.178,0.3,0.372,0.818],[0.269,0.729,0.241,0.388,0.439,0.795],[0.314,0.801,0.263,0.455,0.501,0.787],[0.384,0.872,0.315,0.498,0.594,0.77],[0.439,0.948,0.385,0.539,0.669,0.788],[0.491,0.919,0.459,0.533,0.694,0.872],[0.551,0.838,0.493,0.503,0.679,0.909]]],"tr":[[[0.093,0.316,0.211,0.11,0.173,0.372],[0.094,0.304,0.19,0.102,0.17,0.402],[0.209,0.49,0.209,0.274,0.312,0.723],[0.291,0.558,0.241,0.468,0.359,0.683],[0.335,0.69,0.291,0.527,0.421,0.694],[0.401,0.728,0.308,0.448,0.51,0.711],[0.454,0.768,0.359,0.41,0.596,0.757],[0.502,0.863,0.425,0.446,0.644,0.833],[0.556,0.847,0.421,0.472,0.649,0.85]],[[0.093,0.316,0.211,0.11,0.173,0.372],[0.094,0.304,0.189,0.102,0.17,0.402],[0.209,0.491,0.205,0.274,0.312,0.723],[0.291,0.541,0.219,0.466,0.357,0.68],[0.335,0.579,0.195,0.516,0.407,0.676],[0.401,0.611,0.194,0.434,0.494,0.689],[0.454,0.717,0.298,0.403,0.586,0.744],[0.502,0.863,0.426,0.446,0.644,0.833],[0.556,0.847,0.421,0.472,0.649,0.85]]],"ve":[[[0.093,0.416,0.15,0.126,0.206,0.386],[0.102,0.414,0.138,0.122,0.215,0.424],[0.221,0.419,0.143,0.263,0.394,0.769],[0.304,0.43,0.141,0.407,0.45,0.768],[0.316,0.438,0.113,0.527,0.551,0.836],[0.377,0.456,0.148,0.672,0.722,0.893],[0.457,0.607,0.206,0.782,0.808,0.859],[0.506,0.763,0.18,0.723,0.813,0.929],[0.482,0.766,0.156,0.61,0.745,0.929]],[[0.093,0.416,0.15,0.126,0.206,0.386],[0.102,0.414,0.138,0.122,0.215,0.424],[0.221,0.419,0.142,0.263,0.394,0.769],[0.29,0.394,0.134,0.405,0.447,0.763],[0.251,0.27,0.08,0.517,0.539,0.807],[0.314,0.29,0.107,0.663,0.711,0.863],[0.421,0.489,0.188,0.779,0.802,0.844],[0.506,0.763,0.18,0.723,0.813,0.929],[0.482,0.766,0.156,0.61,0.745,0.929]]]};
  const litOf = (el, am) => { const T = LIT[skyK][am ? 0 : 1], x = clamp(el, -14, 22); return [0, 1, 2, 3, 4, 5].map(j => along(LITEL, T.map(r => r[j]), x)); };
  const isLight = (el, am, was) => litOf(el, am)[0] > 0.45 - (was === true ? 0.02 : was === false ? -0.02 : 0), morning = h => h < 12.2;
  const darkAt = h => isLight(elAt(h), morning(h));   // are the words dark, and the glass light?
  // how strong: the dark glass holds back until the brightest that is behind it can carry white words, the light glass lifts the darkest until it carries dark ones, and the rest with it
  // in the dark glass lies a little light of the sky above it, always equally strong, only its colour follows the place: without it brown ground made mud at night and soot at sunset
  const glassFor = () => { const [, hi, lo, ...sky] = litOf(elev, morning(hourNow())), l = 0.2126 * sky[0] + 0.7152 * sky[1] + 0.0722 * sky[2], q = Math.min(2, 0.9 / (Math.max(...sky) / l - 1));
    return [Math.min(0.5, 0.25 / hi), lo, Math.min(1, 0.23 / Math.max(hi - lo, 0.05)), ...sky.map(c => 0.07 * Math.max(0, mix(1, c / l, q))), sm(0.84, 0.94, hi)]; };
  const L = { W: 384, H: 832 }, IA = 1440 / 3120;
  const edges = { top: 0, bottom: 0 };   // what the phone's own bars take
  function layout() {
    L.W = stage.clientWidth; L.H = stage.clientHeight; const sb = edges.bottom, stp = edges.top; stage.style.setProperty('--top', `${stp}px`); fits.clear();
    L.bar = 60; L.barY = L.H - 14 - 60 - sb; L.pillY = L.barY - 12 - 64; L.gap = 10;
    L.head = stp + 20 + 35 + 56;
    L.cap = Math.min(0.262 * L.H, scrY(0.449) - L.head - 14, L.W * 0.62);
    L.span = Math.min(L.W * 0.74, 320);
    $('dots').style.top = (L.pillY - 31) + 'px';
    $('pill').style.width = (L.W - 28) + 'px'; $('pill').style.transform = `translate3d(14px,${L.pillY}px,0)`;
    const tw = (L.W - 28 - 70 - 10) / 4; [...$('tabs').children].forEach((b, i) => { b.style.left = (5 + i * tw) + 'px'; b.style.width = tw + 'px'; }); L.tw = tw;
    wLayout(); texDirty = true;
  }

  // ---------- the number's pictures: one layer per moment, drawn once ----------
  let gl = null, tex = null, texDirty = true, texD = 1, texW = 0, texH = 0, fontsOk = false;
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  const meta = [], lay = [0, 1, 2, 3, 4]; let spare = 5;   // per layer: glyphs (x, w), width, text; which layer each moment has, and the free one
  // the narrower the longer. The faces hold digits only: the h of hours, a point and a comma are drawn beside them
  function face(t) { const n = t.replace(/\D/g, '').length; return t.includes(':') || n > 3 || (n > 2 && n < t.length) ? 'TallC' : n > 2 ? 'TallB' : 'TallA'; }
  function dot(c, ch, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, 7); if (ch === ',') { c.moveTo(x + r, y); c.quadraticCurveTo(x + r * 1.05, y + r * 1.5, x - r * 0.35, y + r * 2.1); c.lineTo(x - r * 0.7, y + r * 1.7); c.quadraticCurveTo(x + r * 0.1, y + r * 1.2, x, y); } c.fill(); }
  const tiny = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function inkOf(G) {   // how much of each digit there is in every column, a point wide
    const w = Math.ceil(L.W), h = 24; tiny.canvas.width = w; tiny.canvas.height = h; tiny.drawImage(cv, 0, 0, texW, texH, 0, 0, w, h); const d = tiny.getImageData(0, 0, w, h).data;
    return G.map(g => { const x = Math.max(0, Math.floor(g.x)), c = []; for (let i = x; i < Math.min(w, g.x + g.w); i++) { let v = 0; for (let j = 0; j < h; j++) v += d[(j * w + i) * 4]; c.push(v); } return { x, c, all: c.reduce((a, v) => a + v, 1) }; });
  }
  let numV = 0;   // counts up whenever a number's picture changes, so its layer in the scene is only made again when it has to be
  const labW = i => { const m = M(i); cx.setTransform(1, 0, 0, 1, 0, 0); cx.font = '500 14px Geist'; return Math.max(...m.l.split('\n').map(s => cx.measureText(s).width)); };
  function drawNum(layer, text, i) { numV++;
    const D = texD, room = L.W - 24 - 13 - 12 - labW(i), size = L.cap / 0.788, f = `${size * D}px ${face(text)}`, G = [];
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#000'; cx.fillRect(0, 0, texW, texH);
    cx.font = f; cx.fillStyle = '#fff'; cx.textBaseline = 'alphabetic';
    const k = Math.min(1, room / wide(cx, text, L.cap, size, D)); cx.setTransform(k, 0, 0, 1, 0, 0);   // a long number stands a little narrower, so what it is still fits beside it
    let x = 0; const ls = size * 0.012;
    for (const ch of text) {
      if (ch === ':') {   // hours and minutes: a small raised h between them, so it can't be read as a clock
        const hs = Math.min(27, L.cap * 0.14), gap = L.cap * 0.045; cx.font = `500 ${hs * D}px Geist`; const w = cx.measureText(say('h')).width / D + gap * 3.9;
        cx.fillText(say('h'), (x + gap * 0.1) * D,   // close to the hours it belongs to
          (L.cap * 0.08 + hs * 0.78) * D); G.push({ ch, x, w, il: x + gap * 0.1, ir: x + w - gap * 2 }); x += w; cx.font = f; continue;
      }
      if (ch === '.' || ch === ',') { const r = L.cap * 0.05, w = r * 2.9; dot(cx, ch, (x + r * 1.15) * D, (L.cap * 1.02 - r) * D, r * D);   // a little off the ground; where the land stands higher it goes up with it (`pointUp`), or 64.5 reads as 645
        G.push({ ch, x, w, il: x + r * 0.15, ir: x + r * 2.15 }); x += w; continue; }
      const mt = cx.measureText(ch), w = mt.width / D;
      cx.fillText(ch, x * D, L.cap * 1.08 * D);
      G.push({ ch, x, w: w + ls, il: x - mt.actualBoundingBoxLeft / D, ir: x + mt.actualBoundingBoxRight / D }); x += w + ls;
    }
    for (let k = 0; k < G.length - 1; k++) G[k].cut = (G[k].ir + G[k + 1].il) / 2;
    for (const g of G) for (const n of ['x', 'w', 'cut']) if (g[n] != null) g[n] *= k;
    meta[layer] = { text, G, w: Math.max(0, x - ls) * k, ink: inkOf(G), tall: 24 * 255 * 0.86 };
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, texW, texH, 1, gl.RED, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
  }
  function wide(c, text, cap, size, D) { let w = 0; const f = c.font; for (const ch of text) { if (ch === ':') { c.font = `500 ${Math.min(27, cap * 0.14) * D}px Geist`; w += c.measureText(say('h')).width / D + cap * 0.1755; c.font = f; } else w += ch === '.' || ch === ',' ? cap * 0.145 : c.measureText(ch).width / D + size * 0.012; } return Math.max(1, w); }
  function makeTex() {
    texD = Math.min(window.devicePixelRatio || 1, 4); const w = Math.ceil(L.W * texD), h = Math.ceil(L.cap * 1.16 * texD);
    if (tex) gl.deleteTexture(tex);
    texW = cv.width = w; texH = cv.height = h;
    tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.R8, w, h, 6);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (chg.i >= 0) endChange();
    for (let i = 0; i < 5; i++) drawNum(lay[i], M(i).n, i);
    texDirty = false;
  }
  // the earlier numbers' pictures, small, three for each moment, drawn one a frame once the opening is over and again when they change
  let pTex = null, pOk = false, pMip = false, pc = null; const PW = 1.86, PH = 1.2, pMeta = [], pHas = [];
  const pWant = j => { const o = older((j / PN) | 0)[j % PN]; return o ? o.n + (o.n.includes(':') ? say('h') : '') : ''; };
  function pastPic(all) {
    if (!gl || !fontsOk) return;
    if (!pTex) {
      const cap = Math.round(150 * Math.min(window.devicePixelRatio || 1, 3)); pc = document.createElement('canvas'); pc.cap = cap; pc.width = Math.ceil(cap * PW); pc.height = Math.ceil(cap * PH); pc.cx = pc.getContext('2d', { willReadFrequently: true });
      pTex = gl.createTexture(); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D_ARRAY, pTex);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(pc.width)) + 1, gl.R8, pc.width, pc.height, 5 * PN);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    const next = () => { for (let j = 0; j < 5 * PN; j++) if ((pHas[j] || '') !== pWant(j)) return j; return -1; };
    let j = next(); if (j < 0 && !pMip) { pOk = true; return; }
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D_ARRAY, pTex); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    const c = pc.cx, cap = pc.cap;
    do {
      if (j < 0) { gl.generateMipmap(gl.TEXTURE_2D_ARRAY); pMip = false; pOk = true; break; }
      const t = older((j / PN) | 0)[j % PN]?.n || '', size = cap / 0.788, f = `${size}px ${face(t)}`, hs = cap * 0.27, g = cap * 0.05; let x = 0;
      const step = ch => { if (ch === ':') { c.font = `500 ${hs}px Geist`; const w = c.measureText(say('h')).width + g * 2.2; c.font = f; return w; } return ch === '.' || ch === ',' ? cap * 0.13 : c.measureText(ch).width + size * 0.012; };
      c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#000'; c.fillRect(0, 0, pc.width, pc.height); c.fillStyle = '#fff'; c.textBaseline = 'alphabetic'; c.font = f;
      const k = Math.min(1, cap * (PW - 0.30) / Math.max(1, [...t].reduce((a, ch) => a + step(ch), 0))); c.setTransform(k, 0, 0, 1, 0.22 * cap, 0);
      for (const ch of t) {
        const w = step(ch);
        if (ch === ':') { c.font = `500 ${hs}px Geist`; c.fillText(say('h'), x + g * 0.3, cap * 0.10 + hs * 0.78); c.font = f; }
        else if (ch === '.' || ch === ',') dot(c, ch, x + cap * 0.055, cap * 1.055, cap * 0.045);   // (the font's own point is gone at this size)
        else c.fillText(ch, x, cap * 1.10);
        x += w;
      }
      pMeta[j] = x * k / cap - 0.015; pHas[j] = pWant(j); pMip = true;
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, j, pc.width, pc.height, 1, gl.RED, gl.UNSIGNED_BYTE, pc); j = next();
    } while (all);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.BROWSER_DEFAULT_WEBGL);
  }
  if (document.fonts) Promise.all(['TallA', 'TallB', 'TallC'].map(f => document.fonts.load(`100px ${f}`, '0123456789:')).concat(document.fonts.load('500 27px Geist', 'ht'))).then(() => { fontsOk = true; texDirty = true; fits.clear(); }, () => { fontsOk = true; });
  else fontsOk = true;

  // ---------- the light's own clock: even steps of what you see, not of time. Slow while the sun is low, quick through the night and the flat of the day ----------
  const LM = { k: null, m: new Float64Array(625) }, LM0 = -20;   // five-minute steps from 04:00 the day before
  function lightMap() {
    if (!HOME_.sunEl) return false; const k = `${base},${HOME_.state.lat},${HOME_.state.lon}`; if (LM.k === k) return true;
    const keep = LM.k && LM.b + unwarp(lite.v) * 3600e3; LM.k = k; LM.b = base;
    for (let i = 0; i < 624; i++) { const e = HOME_.sunEl(base + (LM0 + (i + 0.5) / 12) * 3600e3); LM.m[i + 1] = LM.m[i] + (0.16 + 1.25 * Math.exp(-Math.pow((e + 1) / 5.5, 2)) + 1.1 * Math.exp(-Math.pow((e + 7) / 2.2, 2)) + 0.22 * sm(-2, 6, e)) / 12; }
    lite.at(warp(keep ? (keep - base) / 3600e3 : day.on ? day.from : real)); return true;
  }
  const warp = h => { const x = clamp((h - LM0) * 12, 0, 623.9999), i = x | 0; return mix(LM.m[i], LM.m[i + 1], x - i); };
  function unwarp(l) { const m = LM.m; let a = 0, b = 624; while (b - a > 1) { const c = (a + b) >> 1; if (m[c] <= l) a = c; else b = c; } return LM0 + (a + clamp((l - m[a]) / (m[a + 1] - m[a]))) / 12; }
  const lite = spring(0, 0.42);   // where the light is on that clock: it glides after the finger, it never jumps
  let bare = false; const hourNow = () => (bare ? real : LM.k ? unwarp(lite.v) : day.on ? day.from : real);
  // between two moments the ink has to change once: the light gets there halfway, where the words change hands
  const BI = { k: '', v: [0.5, 0.5, 0.5, 0.5] };
  function bias(i) {
    const k = [LM.k, skyK, nowI, H[nowI].toFixed(2)].join(); if (BI.k !== k) { BI.k = k;
      for (let j = 0; j < 4; j++) { const a = warp(H[j]), b = warp(H[j + 1]), d = darkAt(H[j]); let lo = 0, hi = 1;
        if (d === darkAt(H[j + 1])) { BI.v[j] = 0.5; continue; }
        for (let n = 0; n < 12; n++) { const c = (lo + hi) / 2; if (darkAt(unwarp(mix(a, b, c))) === d) lo = c; else hi = c; } BI.v[j] = clamp(lo, 0.15, 0.85); } }
    return BI.v[i];
  }
  function lightAt(p) {   // the light a place on the day's track asks for
    if (hop) return mix(warp(H[hop.c]), warp(H[hop.i]), clamp((p - hop.c) * hop.dir));
    const i = clamp(Math.floor(p), 0, 3), t = p - i, a = warp(H[i]), b = warp(H[i + 1]); return mix(a, b, t < 0 || t > 1 ? (t < 0 ? t * 0.6 : 1 + (t - 1) * 0.6) : t / ((1 / bias(i) - 2) * (1 - t) + 1));
  }

  // ---------- the opening: the light runs from this morning, or from when you last looked, to now ----------
  const day = { on: false, u: 0, dur: 3400, from: 5, to: 5, first: true, rush: false };
  const dayEase = u => { const x = u * u * (3 - 2 * u); return mix(x, 1 - Math.pow(1 - u, 2.4), 0.55 + 0.45 * u); };   // a soft start, a long soft landing
  function dayRun(from, dur) { day.from = from; day.to = real; day.u = 0; day.dur = dur; day.on = true; if (lightMap()) lite.at(warp(from)); }
  function dayEnd() {   // a touch is never made to wait: the light hurries on to now at the speed it has, and what you did counts
    day.on = false; day.rush = true; lite.still = false; if (!day.first) return;
    day.first = false; if (hide.t) hide.to(0, 0.7); if (!words.t) talk(0.40); after(1500, () => HOME_.meteorSoon && HOME_.meteorSoon());
  }
  const talk = r => { words.to(1, r); glassIn.to(1); if (window.__ready === undefined) lag = 1; };   // (on the still: in the ink of the light that stands there)
  const dayStart = () => (real < 11 ? real - 9 : 5);
  function begin() {   // the first day is here. Before that, as the page starts: the light the still stands in is the one the day will start from
    let seen = null; if (window.__vt == null) try { seen = JSON.parse(localStorage.getItem('aven-seen')); } catch (_) {}
    const h = seen && (D.key ? seen.d === D.key : seen.t >= base + 5 * 3600e3) ? (seen.t - base) / 3600e3 : null; pos.at(nowI); target = cur = nowI; day.to = real; LM.k = null;
    if (RM || (window.__vt != null && !window.__intro) || (h !== null && real - h <= 0.4)) { day.first = day.on = false; return; }
    day.on = true; day.first = h === null; day.from = h ?? dayStart(); if (h !== null) day.dur = clamp(900 + 130 * (real - h), 1000, 2000);
  }
  const saw = () => { if (window.__vt == null) try { localStorage.setItem('aven-seen', JSON.stringify({ d: D.key, t: base + real * 3600e3 })); } catch (_) {} };

  // ---------- rings on the water ----------
  const rings = [], ripA = new Float32Array(24);
  function ring(x, y, a) { if (RM) a *= 0.35; if (rings.length >= 6) rings.shift(); rings.push({ x, y, a, t: now() }); }
  function rip(s, H) {
    const t = now(); ripA.fill(0); while (rings.length && t - rings[0].t > 4200) rings.shift();
    rings.forEach((r, i) => { const g = Math.max(0, (t - r.t) / 1000); ripA[i * 4] = r.x * s; ripA[i * 4 + 1] = H - r.y * s; ripA[i * 4 + 2] = g; ripA[i * 4 + 3] = r.a * sm(0, 0.10, g) * Math.exp(-0.95 * g) * (1 - sm(3, 4.2, g)); });
    return ripA;
  }

  // ---------- state that moves ----------
  const pos = spring(nowI, 0.55), hide = spring(1, 0.9), glassIn = spring(0, 0.55), barIn = spring(0, 0.42), words = spring(0, 0.6);   // (the bar is there before the words when the day opens)
  const press = [spring(0, 0.2), spring(0, 0.2), spring(0, 0.2)], touch = spring(0, 0.28), numP = spring(0, 0.26), bump = spring(0, 0.34, 0.55), loosed = spring(0, 0.42);   // loosed: held long enough, the number comes off its line at once, also when the next place still needs a moment
  const pillA = spring(1, 0.26), shift = spring(0, 0.30), caught = spring(1, 0.24);   // the pill's own presence; what a number has to make up sideways when it turns round; a number caught halfway, on its way out
  const pull = spring(0, 0.34);   // the past, drawn out of the water by the finger
  const PS = { say: false, i: 0, up: [0, 0, 0, 0, 0], a: new Float32Array(20), b: new Float32Array(20), out: 0, lab: '' };
  const due = []; const after = (ms, f) => { const d = [now() + ms, f]; due.push(d); return d; }, stop = d => { const i = due.indexOf(d); if (i >= 0) due.splice(i, 1); };
  const rise = (r, k) => { const x = clamp((r - 0.06 - k * 0.25) / 0.44); return x * x * (3 - 2 * x); };
  function openPast(i) { PS.i = i; st.tip = false; tipT = -1; store('aven-tip', '1'); st.past = i; lastAct = now(); refresh(); pastPic(true); }
  function shutPast(r) { pull.to(0, r || 0.34); if (st.past >= 0) { st.past = -1; PS.say = false; refresh(); } }
  let spotK = '', spotV = [];
  function spots(pre) {   // the same three spots of ground in every place; a wide number moves its neighbours along the path instead of standing in them
    const F = FEET[pre] || FEET.sf, list = older(PS.i), key = [pre, PS.i, L.W, L.H, pOk, ...list.map(o => o.n)].join(); if (key === spotK) return spotV; spotK = key;
    const wide = list.some(o => o.n.includes(':') || o.n.length > 3), side = F[1][0] > F[0][0] ? 1 : -1; let e = 0;
    const put = (sh, tight) => F.map((f, k) => {
      const j = PS.i * PN + k, h = f[2] * L.H * (wide ? 0.80 : 1), w = (pMeta[j] || 1) * h, g = L.W * 0.05 * tight / (1 + 0.78 * k); let x = (f[0] - side * sh * (1 - k / 5)) * L.W;
      if (!k) x = clamp(x + (wide && side < 0 ? L.W * 0.10 : 0), 20 + w / 2, L.W - 24 - w / 2); else x = side < 0 ? Math.min(x, e - g - w / 2) : Math.max(x, e + g + w / 2);
      e = x + side * w / 2; return { j, h, w, x, y: scrY(f[1]), hid: k >= list.length || x - w / 2 < 12 || x + w / 2 > L.W - 12 };
    });
    spotV = put(0, 1); for (const [sh, tight] of [[0.04, 0.7], [0.08, 0.4]]) if (spotV.some(v => v.hid)) spotV = put(sh, tight);   // all three fit, or they stand a little closer
    return spotV;
  }
  function pastFeet(pl) {   // where each one stands, and how far it is out
    const s = canvas.width / L.W, pre = (pl && pl.prefix) || landK, F = spots(pre), r = pull.v, gv = 1 + Math.max(0, r - 1) * 0.7; let n = 0;   // pulled further than out, they give a little
    if (!pTex || !pOk) { PS.b.fill(0); return 0; }
    for (let k = 0; k < PN; k++) {
      const f = F[k], up = rise(r, k), al = (RM ? up : sm(0, 0.12, up)) * (f.hid ? 0 : 1);
      PS.a.set([f.j, (f.x - f.w * gv / 2) * s, f.y * s, f.h * gv * s], k * 4); PS.b.set([RM ? 1 : up, al, f.w * gv * s, k * 0.055], k * 4); n = Math.max(n, up);
    }
    for (let k = PN; k < 5; k++) { PS.a.copyWithin(k * 4, (PN - 1) * 4, PN * 4); PS.b.fill(0, k * 4, k * 4 + 4); }
    return n;
  }
  let tipT = 0;
  const chg = { i: -1, k: spring(0, 0.62) };   // this moment's number changing, digit by digit
  let P = null, target = nowI, dragging = false, lastAct = 0, said = 0, started = false, landK = 'sf', skyK = 'sf', skyD = false, thumb = [0, 0], elev = 20, rest = false, inkWas = null, layWas = null, curWas = -1;

  // ---------- the day as a track ----------
  // a swipe runs along the moments one by one. A jump further than that (a dot, the date, back to now) doesn't leaf through the ones in between:
  // the track gets the far moment as its next stop until it is there
  let hop = null; const K1 = 0.64, K2 = 0.45;   // how far along a number is down behind the land: in a swipe, in a jump
  const who = k => (!hop ? k : k === hop.c ? hop.c : k === hop.c + hop.dir ? hop.i : -1), slotOf = i => (!hop ? i : i === hop.c ? hop.c : i === hop.i ? hop.c + hop.dir : 99);
  const pres = i => clamp(1 - Math.abs(slotOf(i) - pos.v));
  const hopF = () => (hop ? clamp((pos.v - hop.c) * hop.dir) : 1);
  function leave(c, i, x, xv, off) {   // number c, this far down and going at this speed, gives way to moment i
    const dir = Math.sign(i - c); hop = { c, i, dir, l: -1, lo: 0 };
    pos.v = c + dir * x * K2; pos.vel = dir * xv * K2; pos.to(c + dir, Math.abs(i - c) > 1 ? 0.72 : 0.55); shift.at(off + (pos.v - c) * L.W * 0.06); shift.to(0);
  }
  function go(i, r = 0.55, vel) {
    i = clamp(i, 0, 4); if (vel != null) pos.vel = vel; target = i; const w = L.W * 0.06;
    if (hop) {
      const e = hop.c + hop.dir, f = hopF();
      if (i === hop.c || i === hop.i) pos.to(i === hop.c ? hop.c : e, r);
      else if (f < 0.5) leave(hop.c, i, f / K2, pos.vel * hop.dir / K2, (hop.c - pos.v) * w + shift.v);   // the one it was going to isn't up yet: another comes instead
      else leave(hop.i, i, (1 - f) / K2, -pos.vel * hop.dir / K2, (e - pos.v) * w + shift.v);   // it is: it turns round
      return;
    }
    const c = Math.round(clamp(pos.v, 0, 4)), d = pos.v - c, o = c + Math.sign(d), x = (1 - Math.abs(d)) / K1, lo = (o - pos.v) * w;
    if (Math.abs(i - pos.v) < 1.3 || Math.abs(i - c) < 2) { pos.to(i, r); return; }
    leave(c, i, Math.abs(d) / K1, pos.vel * Math.sign(d) / K1, (c - pos.v) * w + shift.v);
    if (Math.abs(d) > 0.02 && x < 1 && o >= 0 && o <= 4 && o !== i) { hop.l = o; hop.lo = lo; caught.at(x); caught.to(1); }
  }
  function settle() {   // there: the track is the day again
    if (!hop || dragging) return; const e = hop.c + hop.dir; if (pos.still && pos.t === e) { const i = hop.i; hop = null; pos.at(i); } else if (pos.still && pos.t === hop.c) hop = null;
  }

  // where a number starts: at the words' own edge. Among trees it stands in the middle with what it is beside it, a little behind a trunk where that hides
  // little of a digit: the end of a 7's bar, never the side of a 0
  const LEFT = [24, 1];
  function startOf(m, i, pre) {   // [left, size]
    const t = LAND[pre].wood; if (!t || !m || !m.G.length) return LEFT; const key = `${pre}|${L.W}|${L.H}|${M(i).u}|${M(i).l}`; if (m.at === key) return m.x0;
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.font = '500 27px Geist'; const side = 13 + Math.max(labW(i), cx.measureText(M(i).u).width), P = HOME_.PLACES.find(p => p.prefix === pre);
    const edge = c => [0, 0.5, 1].map(k => { const y = picY(((scrY(LAND[pre].base) - k * L.cap) / L.H - 0.5) / Math.max(1, (L.W / L.H) / IA) + 0.5, P) - 0.5; return seenX(c[0] + y * (c[1] + y * (c[2] + y * c[3])), P) * L.W; });
    const l = Math.max(...edge(t[0])), r = Math.min(...edge(t[1])) - 1, a = m.G[0].il, b = m.G[m.G.length - 1].ir;
    if (b - a > r - l) { const k = Math.max(0.86, (r - l + 2) / (b - a)); m.at = key; return m.x0 = [(l + r - (a + b) * k) / 2, k]; }   // wider than the gap: a little smaller, so both ends show
    const mid = (L.W - m.w - side) / 2, hi = L.W - 12 - side - m.w; let best = -9, x0 = mid;
    for (let x = Math.min(hi, Math.max(12, mid - 24)); x <= Math.max(12, Math.min(hi, mid + 24)); x++) {
      const gone = Math.max(...m.ink.map(g => g.c.reduce((a, v, k) => a + (x + g.x + k < l || x + g.x + k > r ? v : 0), 0) / g.all));
      const cut = e => Math.max(0, ...m.ink.map(g => g.c[Math.round(e - x - g.x)] || 0)) / m.tall, runs = cut(l) + cut(r), v = (runs > 0.02 && runs < 0.16 && gone < 0.08 ? 0.10 - Math.abs(gone - 0.045) : -gone) - 0.3 * runs - 0.0012 * Math.abs(x - mid);   // runs: how much of the stroke the trunk's edge runs along; the end of a bar behind it is wanted
      if (v > best) { best = v; x0 = x; }
    }
    m.at = key; return m.x0 = [Math.round(x0), 1];
  }
  function numAt(i, j) {   // a number that is changing goes from its old start to its new one, and in the air from this place's to the next one's
    const a = meta[lay[i]], b = chg.i === i && meta[spare], in_ = pre => { const x = startOf(a, i, pre)[j]; return b ? mix(x, startOf(b, i, pre)[j], sm(0.2, 0.8, chg.k.v)) : x; }, f = HOME_.state && HOME_.state.fly;
    if (!f) return in_(landK); const P = HOME_.PLACES, q = clamp((now() - f.start) / HOME_.FLIGHT_MS); return mix(in_(P[HOME_.state.at || 0].prefix), in_(P[f.to].prefix), RM ? +(q >= 0.5) : sm(0.2, 0.8, q));
  }
  const numX = i => numAt(i, 0), numK = i => numAt(i, 1);
  function endChange() { if (chg.k.t === 1) [lay[chg.i], spare] = [spare, lay[chg.i]]; chg.i = -1; chg.k.at(0); }
  function renumber(i) {   // the digits that differ set behind the land, their replacements rise; asked back midway, they turn round
    if (!gl || !meta[lay[i]]) return; const want = M(i).n;
    if (chg.i === i) {
      if (meta[lay[i]].text === want) { chg.k.to(0); return; }
      if (meta[spare].text === want) { chg.k.to(1); return; }
    }
    if (chg.i >= 0) endChange();
    if (meta[lay[i]].text === want) return;
    if (!meta[spare] || meta[spare].text !== want) drawNum(spare, want, i);
    chg.i = i; chg.k.at(0); chg.k.to(1, 0.62);
  }
  function fresh() {   // a number that changed: the one he sees turns digit by digit, one out of sight is simply drawn again
    if (!gl || texDirty || !tex) return; const has = i => (chg.i === i && chg.k.t === 1 ? meta[spare] : meta[lay[i]]);
    const i = lay.findIndex((_, i) => has(i) && has(i).text !== M(i).n); if (i < 0) return;
    if (pres(i) > 0.02 && hide.v < 0.9) { if (chg.i < 0 || chg.i === i) renumber(i); } else if (chg.i !== i) drawNum(lay[i], M(i).n, i);
  }
  let plainW = 0; const numW = i => { const m = meta[lay[i]]; return !m ? plainW || 200 : chg.i === i && meta[spare] ? mix(m.w, meta[spare].w, sm(0.2, 0.8, chg.k.v)) : m.w; };

  // ---------- words: every text is one element, and the old words are gone before the new ones come, whatever changed them ----------
  const voice = id => ({ e: $(id), key: null, i: -1, a: 0, side: 1, wait: 0 });
  const V = { say: voice('say'), unit: voice('unit'), tx: voice('pillT'), r: voice('pillR'), date: voice('date') };
  function speak(v, key, html, i, may, dt, wait = 0) {   // v.a: how far in it is
    if (v.key !== key) {
      if (v.key !== null && v.key !== '' && v.a > 0) { if (v.a >= 1) v.side = -1; v.a = Math.max(0, v.a - dt / 0.11); if (v.a > 0) return; }
      v.moved = v.i !== i; v.e.getAnimations({ subtree: true }).forEach(a => a.effect.target !== v.e && a.cancel()); v.e.innerHTML = html(); v.key = key; v.i = i; v.a = 0; v.side = 1; v.wait = wait; v.new = true; return;
    }
    if (!may) { if (v.a > 0 && v.shy) v.a = Math.max(0, v.a - dt / 0.11); return; }
    if (v.wait > 0) { v.wait -= dt; return; }
    if (v.a < 1) v.a = Math.min(1, v.a + dt / 0.26);
  }
  const seenA = v => (v.side > 0 ? 1 - (1 - v.a) * (1 - v.a) : v.a), offY = v => (RM ? 0 : v.side > 0 ? 6 * Math.pow(1 - v.a, 3) : -4 * (1 - v.a));   // they settle in from just below, and lift away
  function wordsIn(e, html) {   // word by word, for what the Coach says
    e.innerHTML = html.replace(/[^ \n]+/g, w => `<span style="display:inline-block;opacity:0" data-w>${w}</span>`);
    [...e.querySelectorAll('[data-w]')].forEach((w, i) => w.animate([{ opacity: 0, filter: 'blur(5px)', transform: 'translateY(5px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 420, delay: i * 32, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' }));
  }
  let ver = 0, slowly = true, lag = 0; const told = { k: [], s: [] };   // slowly: the next sentence comes word by word
  const unitH = s => `<b>${s.u}</b><span>${s.l}</span>`, refresh = () => { ver++; };
  const tell = i => { const k = `${ver},${nowI},${Math.floor(real * 60)}`; if (told.k[i] !== k) { told.k[i] = k; told.s[i] = story(i); } return told.s[i]; };
  let cur = nowI;   // the moment the words are about
  // the one button in the pill: it stays the same button while what it does changes
  const B = { e: $('go'), on: spring(0, 0.28), go: null, text: '', q: 0, lab: 1, tick: 0, lock: 0 }; { const c = B.e.children; B.bg = c[0]; B.bgq = c[1]; B.b = c[2]; B.ck = c[3]; B.pa = c[3].firstChild; }
  const cache = new WeakMap();
  function css(e, k, v) { let c = cache.get(e); if (!c) cache.set(e, c = {}); if (c[k] !== v) { c[k] = v; e.style[k] = v; } }
  const f1 = v => Math.round(v * 100) / 100, pixel = v => { const d = window.devicePixelRatio || 1; return Math.round(v * d) / d; };
  // the glass turns from night to day as a line of light that crosses it, from the side the new moment comes from; what stands on it takes its colour as the line goes by, so nothing is ever grey on grey
  const GL = { d: null, g: spring(0, 0.34), k: spring(0.8, 0.6), w: spring(0.3, 0.6), m: spring(0.4, 0.6), b: spring(0, 0.6), s: [0, 1, 2].map(() => spring(0.05, 0.6)), o: 1, band: 44 };
  const edge = () => (GL.o > 0 ? mix(L.W + GL.band, -GL.band, GL.g.v) : mix(-GL.band, L.W + GL.band, GL.g.v));
  const dayAt = x => (GL.o ? (x - edge()) * GL.o > 0 : GL.g.v > 0.5);
  const tint = (e, d, bo) => { const k = (d ? 'dk' : 'lt') + (bo ? ' bo' : ''); let c = cache.get(e); if (!c) cache.set(e, c = {}); if (c.tint !== k) { c.tint = k; e.classList.toggle('dk', !!d); e.classList.toggle('lt', !d); e.classList.toggle('bo', !!bo); } };
  const tintV = (v, d) => { if (v.a <= 0 || v.side > 0) tint(v.e, d); };   // what is on its way out keeps its colour
  const boostAt = (d, el) => !d && el >= INK[skyK][3];
  const setv = (e, k, v) => { let c = cache.get(e); if (!c) cache.set(e, c = {}); if (c[k] !== v) { c[k] = v; e.style.setProperty(k, v); } };

  // ---------- one frame ----------
  const N = { A: null, B: null };   // what the scene pass draws
  let lastT = 0, lastT0 = 0, shown = false, turn = false, lightV = 0, lastH = null; const dateIn = spring(0, 0.3);
  const aim = (s, t, r) => { if (s.t !== t) s.to(t, r); };
  const span2 = () => (hop ? Math.min(hop.c, hop.c + hop.dir) : 0), at = () => who(clamp(Math.round(pos.v), span2(), hop ? span2() + 1 : 4));   // the moment that stands nearest
  const inkPlace = () => { const S = HOME_.state; if (!S) return 'sf'; const f = S.fly, q = f ? (now() - f.start) / HOME_.FLIGHT_MS : 1; return HOME_.PLACES[((f && q > FLY.half ? f.to : S.at) || 0) % HOME_.PLACES.length].prefix; };
  const ripe = d => isLight(elev, morning(hourNow()), d) === d;   // is the light far enough for words in this colour?
  function tick(t) {
    for (let d; (d = due.find(d => t >= d[0]));) { stop(d); d[1](); }
    const dt = clamp((t - lastT) / 1000, 0, 0.05); lastT = t;
    readClock(); { const r = !!D.running && resting(D.running); if (r !== rest) { rest = r; refresh(); } }
    skyK = inkPlace(); lightMap();
    const ready = window.__ready !== undefined;
    if (!said && D.key && fontsOk && LM.k && (ready || HOME_.stood)) { said = t || 1; dateIn.to(1); barIn.to(1); if (!day.first) talk(day.on ? 0.6 : 0.45); }
    if (said && !ready && !words.t && t - said > 2500) talk(0.45);   // the day opens with its light; a phone that takes long for that says what counts first
    if (!started && said && ready) { started = true; post({ type: 'ready' }); if (!day.first) after(window.__vt != null ? 0 : 60, () => hide.to(0, day.on ? 0.95 : 0.75)); after(4000, saw); }
    if (day.on && started) {
      const v0 = lite.v; day.u = Math.min(1, day.u + (t - lastT0) / day.dur); lite.at(mix(warp(day.from), warp(day.to), dayEase(day.u))); lite.vel = dt > 0 ? (lite.v - v0) / dt : 0;
      // your number is up within the first second and the day's light runs on behind it; the words follow once the light has come round to where it is now: they are about now
      if (day.first && hide.t) hide.to(0, 1.0);
      if (day.first && !words.t && day.u > 0.50) { talk(0.45); slowly = window.__vt == null; }
      if (day.u >= 1) { day.on = false; lite.vel = 0; if (day.first) { day.first = false; after(1500, () => HOME_.meteorSoon && HOME_.meteorSoon()); } }
    }
    lastT0 = t;
    { const f = HOME_.state && HOME_.state.fly; if (!f) FLY.rush = FLY.rv = 0; else if (FLY.rush) { FLY.rv = Math.min(1, (FLY.rv || 0) + dt / 0.25); f.start -= 1000 * dt * FLY.rv; } }
    if (st.carry === 1 && HOME_.state && HOME_.state.fly) st.carry = 2; if (st.carry === 2 && !HOME_.flying() && hide.v < 0.004) st.carry = 0;
    { const f = HOME_.state && HOME_.state.fly, q = f ? (t - f.start) / HOME_.FLIGHT_MS : 0;   // set down: felt, and on water a ring goes out from under it
      if (f && q < 0.5) FLY.down = false; else if (f && q > 0.93 && FLY.down === false) { FLY.down = true; buzz(10); const p = HOME_.PLACES[f.to]; if (!RM && !DRY[p.prefix]) ring(numX(at()) + numW(at()) * numK(at()) / 2, scrY(p.hz) + 0.035 * L.H, 1.5); }
      if (!bank && shown && !day.on && gl && t - lastAct > 1500) banks(gl).catch(() => {}); }
    if (!dragging && target !== nowI && t - lastAct > 20000) go(nowI, 0.8);
    fresh();
    for (const s of springs) if (s !== lite && !(s === pos && dragging) && !(s === pull && P && P.pull) && !(s === wid && P && P.wid) && !(s === pgY && P && P.pg) && !(s === slide && P && P.sw)) s.step(dt);
    settle(); if (turn && pos.still && !hop) turn = false;
    if (!day.on && LM.k) {
      const g = turn ? warp(real) : lightAt(pos.v);
      if (lite.still && Math.abs(g - lite.v) < 0.01) lite.v = lite.t = g;
      else { lite.t = g; lite.still = false; lite.resp = dragging ? 0.16 : hop || day.rush ? 0.5 : 0.42; lite.cap = dragging || day.rush ? 10 : hop ? 8 : 6; lite.step(dt); }
      if (lite.still) day.rush = false;
    }
    { const h = hourNow(); if (dt > 0 && lastH !== null) lightV = (h - lastH) / dt; lastH = h; }
    if (HOME_.sunEl) { elev = elAt(hourNow()); skyD = lite.still && shown && !day.on ? darkAt(H[cur]) : isLight(elev, morning(hourNow()), shown ? skyD : undefined); }
    if (dragging) { if (Math.abs(pos.v - slotOf(cur)) > 0.54) cur = at(); } else cur = target;   // under the finger the words belong to the nearest moment, and hold on a little past halfway; let go, and they belong to the one it is on its way to
    if (!day.on && st.past < 0) pastPic();
    // said once, ever, in the place of the sentence, when he has looked for a while: after that he knows
    if (tipT === 0) tipT = window.__vt != null || store('aven-tip') ? -1 : 1;
    if (tipT > 0 && W3.used && !wOpen() && !day.on && started && !P && st.past < 0 && older(nowI).length && !D.running && !st.carry && !HOME_.flying() && target === nowI && words.v > 0.99) {
      if (tipT === 1) tipT = Math.max(t, lastAct) + 6000; else if (lastAct > tipT - 6000) tipT = 1;
      else if (t > tipT) { tipT = -1; st.tip = true; refresh(); after(7000, () => { st.tip = false; refresh(); }); store('aven-tip', '1'); }
    }
    { const sy = st.past >= 0 && pull.v > (PS.say ? 0.18 : 0.30); if (sy !== PS.say) { PS.say = sy; refresh(); } }
    if (st.past >= 0 && !(P && P.pull) && t - lastAct > 20000) shutPast(0.5);
    if (chg.i >= 0 && (chg.k.still || Math.abs(slotOf(chg.i) - pos.v) >= 0.5)) endChange();
    if (LM.k) {   // the glass turns when the light is there for it
      const d = darkAt(H[cur]);
      if (GL.d === null || Math.max(glassIn.v, barIn.v) < 0.02) { GL.d = day.on ? isLight(elev, morning(hourNow())) : d; GL.i = cur; GL.g.at(GL.d ? 1 : 0); const q = glassFor(); GL.k.at(q[0]); GL.w.at(q[1]); GL.m.at(q[2]); GL.b.at(q[6]); GL.s.forEach((s, j) => s.at(q[3 + j])); }   // (while the day opens: the glass of the light it starts in)
      else if (d !== GL.d && ripe(d)) { if (GL.g.still) GL.o = RM ? 0 : (d ? 1 : -1) * (hop ? hop.dir : Math.sign(cur - GL.i) || 1); GL.d = d; GL.i = cur; GL.g.to(d ? 1 : 0); }
      { const q = glassFor(), near = (s, v) => { if (Math.abs(s.t - v) > 2e-3) s.to(v); }; near(GL.k, q[0]); near(GL.w, q[1]); near(GL.m, q[2]); near(GL.b, q[6]); GL.s.forEach((s, j) => near(s, q[3 + j])); }   // (in steps too small to see: the light never stands still, and a glass that followed it exactly kept the page awake for ever)
      wTick(t); paint(t, dt); if (!shown) { shown = true; $('ui').classList.add('on'); }
      if (skyD !== inkWas) { inkWas = skyD; post({ type: 'ink', dark: skyD }); }
      const l = layer(); if (l !== layWas) { layWas = l; post({ type: 'layer', layer: l }); }
      if (cur !== curWas) { curWas = cur; post({ type: 'at', i: cur }); }
      if (land && started && !day.on && !P && words.v > 0.99 && !HOME_.flying() && !st.carry) { store('aven-flown', land); land = null; carryOn(); }
    }
  }
  const scrY = y => ((y - 0.5) * Math.max(1, (L.W / L.H) / IA) + 0.5) * L.H;   // picture height to screen height (a stubby screen crops the picture's top and bottom)
  function geom(pl) {   // on the way to the next place the number is lifted off the line it stood on, carried, and set down on the next one
    const f = HOME_.state && HOME_.state.fly, o = stand(pl), off = RM ? 0 : loosed.v; if (!f) { const up = Math.round(10 * off * (window.devicePixelRatio || 1)) / (window.devicePixelRatio || 1); return up ? { ...o, base: o.base - up, low: o.low - up } : o; }
    const q = clamp((now() - f.start) / HOME_.FLIGHT_MS), a = stand(HOME_.PLACES[HOME_.state.at || 0]), b = stand(HOME_.PLACES[f.to]), d = window.devicePixelRatio || 1;
    const go = HOME_.PLACES[HOME_.state.at || 0].skyless ? sm(0.04, 0.29, q) : HOME_.PLACES[f.to].skyless ? sm(0.50, 0.88, q) : sm(0.2, 0.8, q);   // among the trees it stands low on the ground: up from there before the next horizon can cut it, down again only when the wood is there
    const y = RM ? (q < 0.5 ? a.base : b.base) : Math.round((mix(a.base, b.base, go) - 10 * (1 - (1 - sm(0, 0.14, q)) * (1 - off) - sm(0.70, 0.94, q))) * d) / d; if (q > 0.2 && loosed.t) loosed.at(0);
    return { ...o, base: y, low: o.low - o.base + y, g: { ...o.g, up: mix(a.g.up || 0, b.g.up || 0, sm(0.2, 0.8, q)) } };
  }
  function pointUp(x, lifted) {   // a point stands on the land, not behind it. x: its middle on the screen; lifted: how far the whole number already stands above its line
    const z = L.H * Math.max(1, (L.W / L.H) / IA) / 892, at = clamp(((x - L.W / 2) / z + 146) / 20, 0, 12), k = Math.min(11, Math.floor(at)), f = HOME_.state && HOME_.state.fly;
    const up = pre => { const r = RIDGE[pre]; return r ? Math.max(0, Math.max(r[k], r[k + 1], r[Math.round(at)]) * z + 3 - L.cap * 0.06 - lifted) : 0; };
    if (!f) return up(landK); const P = HOME_.PLACES; return mix(up(P[HOME_.state.at || 0].prefix), up(P[f.to].prefix), sm(0.2, 0.8, clamp((now() - f.start) / HOME_.FLIGHT_MS)));
  }
  // ---------- the flight: clouds close under the number, you fly over a sea of them, the next place comes up out of it ----------
  // the clouds' colours by the height of the sun: lit tops, shade, the air at the horizon, the glow of the sun or the moon, its strength
  const PAL = [[-12, [0.36, 0.47, 0.72], [0.055, 0.09, 0.23], [0.11, 0.17, 0.36], [0.5, 0.6, 0.9], 0.18], [-7, [0.46, 0.46, 0.70], [0.10, 0.14, 0.34], [0.24, 0.27, 0.50], [0.7, 0.5, 0.6], 0.25], [-3, [0.76, 0.56, 0.68], [0.24, 0.27, 0.52], [0.52, 0.45, 0.64], [1, 0.52, 0.38], 0.55],
    [1.5, [0.98, 0.80, 0.70], [0.44, 0.43, 0.68], [0.74, 0.62, 0.74], [1, 0.66, 0.36], 0.75], [7, [1, 0.93, 0.84], [0.48, 0.56, 0.80], [0.74, 0.78, 0.90], [1, 0.82, 0.58], 0.45], [16, [0.99, 0.985, 0.965], [0.50, 0.65, 0.88], [0.70, 0.82, 0.96], [1, 0.95, 0.85], 0.12]];
  const pal = e => { let i = 0; while (i < PAL.length - 2 && e > PAL[i + 1][0]) i++; const a = PAL[i], b = PAL[i + 1], t = sm(a[0], b[0], clamp(e, a[0], b[0])); return [1, 2, 3, 4, 5].map(k => (k < 5 ? a[k].map((v, j) => mix(v, b[k][j], t)) : mix(a[k], b[k], t))); };
  const HC = 0.56, HS = 0.27, DZ = 0.42, ROWS = 22, rowA = new Float32Array(ROWS * 4), rowB = new Float32Array(ROWS * 4), rnd = n => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
  const FLY = { x: 0, near: 0, gone: 0, half: 0.5, z0: 1, set: false }; let bank = null, bankT = null;   // the clouds themselves: four long strips, cut out of the places' own skies
  function banks(g) {   // unpacked on another thread, handed over one strip a frame
    return bank || (bank = blobOf('banks.jpg').then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })).then(async i => {
      const T = g.TEXTURE_2D_ARRAY, t = g.createTexture(), on = () => { g.activeTexture(g.TEXTURE5); g.bindTexture(T, t); }; on(); g.texStorage3D(T, 10, g.RG8, 2048, 384, 4);
      g.texParameteri(T, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.texParameteri(T, g.TEXTURE_MAG_FILTER, g.LINEAR); g.texParameteri(T, g.TEXTURE_WRAP_S, g.REPEAT); g.texParameteri(T, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      for (let k = 0; k < 4; k++) {
        on(); g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.pixelStorei(g.UNPACK_SKIP_ROWS, 384 * k);
        g.texSubImage3D(T, 0, 0, 0, k, 2048, 384, 1, g.RG, g.UNSIGNED_BYTE, i); g.pixelStorei(g.UNPACK_SKIP_ROWS, 0); g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.BROWSER_DEFAULT_WEBGL);
        if (!HOME_.flying()) await new Promise(r => after(20, r));
      }
      on(); g.generateMipmap(T); bankT = t; i.close();
    }).catch(e => { bank = null; throw e; }));
  }
  function flight(q) {   // everything about the flight at time q (0 to 1)
    const S = HOME_.state, a = HOME_.PLACES[S.at || 0].skyless, b = HOME_.PLACES[S.fly.to].skyless;   // among the trees there is no sky: the wood itself dissolves into the next sky, or out of the last one
    const x = a ? sm(0.28, 0.50, q) : b ? sm(0.44, 0.68, q) : sm(0.38, 0.58, q), gone = x > 0 ? 1 - (b ? sm(0.60, 0.84, q) : sm(0.50, 0.73, q)) : sm(0.24, 0.38, q);   // the next land stands up out of the haze while the clouds still lie at its feet
    FLY.half = a ? 0.39 : b ? 0.56 : 0.5;
    if (RM || !bankT) return { q, x, gone };   // reduced motion: the land dissolves, the sky changes, the next land comes; nothing moves
    const e = q * q * q * (q * (q * 6 - 15) + 10), w = mix(e, q, 0.25), Yo = 0.74 * sm(0.54, 0.93, q);   // it gathers way and comes to rest
    return { q, ph: 6.5 * w, w, x, gone, tow: sm(0.20, 0.42, q) * (1 - sm(0.60, 0.80, q)), zo: Yo < 0.001 ? 99 : HC / Yo,
      air: 0.85 * sm(0.14, 0.36, q) * (1 - sm(0.60, 0.82, q)) };
  }
  function bindFlight(g, f, a, b) {   // a, b: where the sun or the moon stands in the two places
    const H = canvas.height, S = HOME_.state;
    if (!f) { if (FLY.set !== 0) { FLY.set = 0; FLY.x = FLY.near = FLY.gone = 0; g.uniform2f('uCam', 1, 0); g.uniform1i('uFlN', 0); g.uniform4f('uTw', 0, 0, 1, 0); g.uniform4f('uFlP', 0, 1, 0, 0.5); g.uniform4f('uVe', 0, 0, 0, 0); g.uniform4f('uSn', 0, 0, 0, 0); g.uniform1i('uBk', 5); } return; }
    FLY.set = 1; FLY.x = f.x; const A = HOME_.PLACES[S.at || 0], B = HOME_.PLACES[S.fly.to], foot = geom(B).base / L.H, hA = scrY(A.hz) / L.H, hB = scrY(B.hz) / L.H;
    FLY.gone = f.gone; if (f.ph === undefined) { FLY.near = 0; g.uniform4f('uFlP', foot, 1, f.gone, hA); g.uniform4f('uVe', f.gone, 0, 0, 0); return; }
    const zA = 1 + 0.10 * f.w; if (!f.x) FLY.z0 = zA;
    g.uniform2f('uCam', f.x ? 1 - 0.05 * (1 - f.w) : zA, f.x ? -0.06 * (1 - f.w) : 0.10 * f.w); g.uniform4f('uFlP', foot, zA / FLY.z0, f.gone, hA);
    const sea = foot + 0.05, hz = f.q < 0.5 ? mix(hA, sea, sm(0.08, 0.36, f.q)) : mix(sea, hB, sm(0.62, 0.92, f.q));   // the sea of clouds lies just under the number
    const c = clamp(f.q / 0.30), front = mix(1.08, hz + 0.05, 0.55 * c + 0.45 * sm(0, 1, c)), zc = HC / Math.max(0.045, front - hz);   // how far the clouds have come: from the bottom edge up to the horizon
    let n = 0; const u = f.ph / DZ, k0 = Math.floor(u), fr = u - k0;
    for (let i = 0; i < ROWS; i++) {
      const z = (i + 0.62 - fr) * DZ; if (z < 0.5) continue;
      const up = (1 - sm(zc * 0.76, zc * 1.12, z)) * (1 - sm(f.zo - 1.2, f.zo + 1.2, z)), al = up * sm(0.5, 0.85, z) * (1 - sm(7.4, 9, z)); if (al < 0.004) continue;
      const k = k0 + i, S0 = HS / z * (0.4 + 0.6 * up), w = 5.3333 * HS / z, far = sm(0.5, 8, z);
      rowA.set([hz + HC / z, S0, Math.floor(rnd(k + 3.1) * 4), rnd(k)], n * 4); rowB.set([(rnd(k + 7.7) < 0.5 ? -1 : 1) / w, Math.log2(2048 / (w * H)) + 0.9 * (1 - sm(0.6, 1.3, z)), al, 0.86 * far * (2 - far)], n * 4); n++;
    }
    g.uniform1i('uFlN', n); g.uniform4fv('uRa', rowA); g.uniform4fv('uRb', rowB); FLY.near = sm(0.12, 0.30, f.q) * (1 - sm(0.78, 0.94, f.q));
    g.uniform4f('uTw', sm(0, 0.5, f.tow), foot + 0.117 + (1 - f.tow) * 0.16, 1 / (1 + 0.02 * f.ph), Math.log2(2048 / (1.38667 * H)));
    g.uniform4f('uVe', f.gone, f.air, 0, 0);
    const C = pal(elev), over = clamp((Math.abs(a[0] - b[0]) - 0.12) / 0.2); g.uniform4f('uSn', mix(a[0], b[0], f.x), C[4] * mix(a[1], b[1], f.x) * (1 - over * 4 * f.x * (1 - f.x)), f.ph * 0.3, 0);
    ['uCl', 'uCs', 'uCh', 'uCg'].forEach((m, j) => g.uniform3f(m, ...C[j])); g.activeTexture(g.TEXTURE5); g.bindTexture(g.TEXTURE_2D_ARRAY, bankT);
  }
  function stand(pl) { if (HOME_.simple) { const b = L.head + 20 + L.cap; return { base: b, low: b, D: L.cap * 1.03, g: LAND.sf }; }   // no land to stand on: under the words
    const g = LAND[(pl && pl.prefix) || landK] || LAND.sf, b = Math.min(scrY(g.base), g.peak ? scrY(g.peak) + 0.19 * L.cap : 1e4), l = g.front ? b : scrY(g.low); return { base: b, low: l, D: l - b + L.cap * 1.03, g }; }
  let unitOn = false;   // the opening is over: from here on the number always says what it is
  let hideUp = false;   // the number is on its way back up
  const digitP = (x, k, n) => { const s = n > 1 ? 0.30 : 0; return clamp(x * (1 + s) - s * k / Math.max(1, n - 1)); };
  function paint(t, dt) {
    const p = pos.v, lo = span2(), hi = hop ? lo + 1 : 4, K = hop ? K2 : K1, w6 = RM ? 0 : L.W * 0.06;
    const i0 = clamp(Math.floor(p), lo, hi - 1), i1 = i0 + 1, q = p - i0, near = at();
    const fly = HOME_.state && HOME_.state.fly, fq = fly ? (t - fly.start) / HOME_.FLIGHT_MS : 0;
    const G = carry(geom()), top = G.base - L.cap * numK(near), po = pull.v, dim = fly && RM ? 1 - sm(0.28, 0.46, fq) * (1 - sm(0.54, 0.72, fq)) : 1, inA = words.v;
    const side = v => { const k = slotOf(v.i); if (k !== 99) v.x = RM ? 0 : clamp(k - p, -1, 1) * 16; return v.x || 0; };   // sideways with the finger

    // the sentence, in the colour of the moment it is about. It waits for the light; held between two moments it takes the colour that reads there
    const S = tell(cur), wantD = darkAt(H[cur]), fit = ripe(wantD) && !(hop && cur === hop.i && hopF() < 0.5); lag = fit ? 0 : words.t && !(day.on && started) ? lag + dt : lag;   // (words that stood there before the day's light began to run keep standing, and change with it)
    const sd = !fit && lag > 0.35 ? skyD : wantD, may = words.t > 0 && (fit || lag > 0.35), text = W3.say || S.say, sv = V.say;
    if (hide.v > 0.99) hideUp = !hide.t; else if (hide.v < 0.0002) hideUp = false;
    if (words.t || sv.key !== null) {
      const k = `${cur}|${sd ? 1 : 0}|${text}`;
      if (slowly && may && sv.key === k && sv.a === 0) { slowly = false; wordsIn(sv.e, text); sv.a = 1; } else speak(sv, k, () => text, cur, may, dt);
      if (sv.new) { sv.new = false; sv.d = sd; } tint(sv.e, sv.d, boostAt(sv.d, elev));
    }
    css(sv.e, 'opacity', f1(seenA(sv) * inA)); css(sv.e, 'transform', `translate3d(${f1(side(sv))}px,${f1((1 - inA) * 8 + (sv.moved ? 0 : offY(sv)))}px,0)`);

    // the unit stands with its number: it goes when the number goes
    const U = V.unit, us = tell(near), uk = `${near}|${us.u}|${us.l}`, deep = i => Math.abs(slotOf(i) - p) / K;
    const up = i => dim * (1 - sm(0.05, 0.45, hide.v)) * (1 - sm(0.14, 0.62, deep(i)));
    if (U.i !== near && (U.i < 0 || up(U.i) < 0.06)) { U.key = uk; U.i = near; U.a = U.side = 1; U.e.innerHTML = unitH(us); } else speak(U, uk, () => unitH(us), near, true, dt);
    { const li = FLY.gone < 0.94 && !(skyK === 'fa' && numW(U.i) < 0.36 * L.W || skyD && HOME_.cur && HOME_.cur.fog > 0.4) ? (LAND[skyK] || {}).ink || 0 : 0, d = skyD, bo = boostAt(d, elev), k = `${li}${d}${bo}`; tint(U.e, d, bo);
      if (U.ink !== k) { U.ink = k; const white = li === 'lt' || !d;   // white where dark land comes in behind it: a cliff, a mountain, trunks
        setv(U.e, '--labInk', white ? '#fff' : '#0f1b38'); setv(U.e, '--labInk2', white ? 'rgba(255,255,255,.95)' : 'rgba(15,27,56,.76)');
        setv(U.e, '--labHalo', d && li === 'lt' ? '0 0 9px rgba(10,22,52,.45), 0 1px 3px rgba(10,22,52,.45)' : 'var(--halo)'); } }
    const ds = slotOf(U.i) === 99 ? 1 : slotOf(U.i) - p;
    if (words.v > 0.99) unitOn = true;
    css(U.e, 'opacity', f1(seenA(U) * up(U.i) * (unitOn ? 1 : words.v) * (1 - sm(0, 0.3, pgY.v))));
    css(U.e, 'transform', `translate3d(${pixel(numX(U.i) + numW(U.i) * numK(U.i) + 13 + ds * w6 + shift.v)}px,${pixel(top - 1 - (G.g.up || 0) * L.H + (RM ? 0 : G.D * 0.20 * clamp(deep(U.i)) + Math.max(0, hide.v - 0.02) * 41) + (U.moved ? 0 : offY(U)))}px,0)`);

    // the pill: its glass stays, what it says changes. The time (or the tick) at its right and the button never share the place
    aim(pillA, (P && P.pull ? po > 0.04 : pull.t > 0.5 || po > 0.16) ? 0 : 1, po > 0.2 && pull.t ? 0.10 : 0.28);
    const pv = words.v * sm(0.5, 1, glassIn.v) * pillA.v * (1 - sm(0.045, 0.14, wid.v)), pl = S.pill, tx = V.tx, vr = V.r, xB = L.W - 14 - 7 - 84;
    if (B.tick && t - B.tick > 800) B.tick = 0;
    if (words.t) {
      speak(tx, `${cur}|${pl.t1}|${pl.t2.replace(/<.*>/, '')}`, () => `<div class="t1">${pl.t1}</div><div class="t2">${pl.t2}</div>`, cur, may, dt, 0.03);
      if (tx.new) { tx.new = false; tx.e.style.width = (L.W - 28 - 22 - pl.w) + 'px'; }
      speak(vr, pl.r && `${cur}|${pl.r}`, () => pl.r, cur, may && B.on.v < 0.06, dt, 0.05);
    }
    tintV(tx, dayAt(14 + 22 + 70)); tintV(vr, dayAt(L.W - 14 - 36));
    css(tx.e, 'opacity', f1(seenA(tx) * pv)); css(tx.e, 'transform', `translate3d(${f1(side(tx) * 0.6)}px,${f1(tx.moved ? 0 : offY(tx))}px,0)`);
    css(vr.e, 'opacity', f1(seenA(vr) * pv)); css(vr.e, 'transform', `translate3d(${f1(side(vr) * 0.6)}px,${f1(vr.moved ? 0 : offY(vr))}px,0)`);
    { const b = pl.b, put = b => { B.go = b; B.text = b.text; B.b.textContent = b.text; B.w = Math.min(1, 74 / Math.max(1, B.b.offsetWidth)); }, on = B.tick || (b && may && tx.i === cur && (B.on.t || tx.a > 0.15) && (vr.a < 0.06 || vr.key === ''));
      if (on) { if (!B.tick && !B.on.t && B.on.v < 0.03) { put(b); B.q = b.quiet ? 1 : 0; B.lab = 1; B.ckA = 0; } aim(B.on, 1, 0.30); } else aim(B.on, 0, 0.16);
      if (B.tick) B.lab = Math.max(0, B.lab - dt / 0.07);
      else if (b && B.on.t) { if (B.go !== b && B.text === b.text) B.go = b; if (B.text !== b.text) { B.lab = Math.max(0, B.lab - dt / 0.08); if (!B.lab) put(b); } else if (B.lab < 1 && !(B.ckA > 0.3)) B.lab = Math.min(1, B.lab + dt / 0.14); B.q += clamp((b.quiet ? 1 : 0) - B.q, -dt / 0.16, dt / 0.16); }
      B.ckA = clamp((B.ckA || 0) + (B.tick ? dt / 0.03 : -dt / 0.11));
      const v = B.on.v, bo = sm(0, 0.42, v) * pv; if (B.on.t || v < 0.02) tint(B.e, dayAt(xB + 42));
      css(B.e, 'opacity', f1(bo)); css(B.e, 'visibility', bo > 0.01 ? 'visible' : 'hidden'); css(B.e, 'transform', RM ? '' : `scale(${f1(mix(0.80, 1, v))})`); css(B.e, 'pointerEvents', bo > 0.8 && B.on.t ? 'auto' : 'none');
      css(B.bg, 'opacity', f1(1 - B.q)); css(B.bgq, 'opacity', f1(B.q)); css(B.b, 'opacity', f1(B.lab)); css(B.b, 'transform', B.w < 1 ? `scale(${f1(B.w)})` : ''); css(B.b, 'color', B.q > 0.5 ? 'var(--ink)' : 'var(--btnInk)'); css(B.ck, 'opacity', f1(B.ckA));
      css(B.pa, 'strokeDashoffset', f1(B.tick ? 1 - (RM ? 1 : sm(40, 300, t - B.tick)) : 0)); }

    // the clock in the corner: the date while it is now, the hour while the light is somewhere else
    const off = Math.abs(p - slotOf(nowI)) > 0.04, run = day.on && started && day.u < 0.935, w = V.date; let txt;
    if (run || off) { const h = hourNow(), dh = h - real; txt = run ? `<b>${hm(h + 24)}</b>` : `<b>${hm(h)}</b>&ensp;${Math.abs(dh) < 0.08 ? say('now') : say(dh > 0 ? 'ahead' : 'ago')(len(Math.abs(dh)))}`; }
    const today = `<b>${esc(D.date)}</b>`; if (said) speak(w, txt ? 'h' : today, () => txt || today, 0, true, dt);
    if (txt && w.key === 'h' && w.txt !== txt) { w.txt = txt; w.e.innerHTML = txt; } else if (w.key !== 'h') w.txt = '';
    tint(w.e, skyD, boostAt(skyD, elev)); tint($('you'), skyD, boostAt(skyD, elev));
    css(w.e, 'opacity', f1(seenA(w) * dateIn.v)); css($('you'), 'opacity', f1(inA));
    [...$('dots').children].forEach((b, i) => { const c = pres(i), d = b.firstChild; css(d, 'clipPath', `inset(0 ${f1(6 - 6 * c)}px round 3px)`); css(d, 'opacity', f1(mix(i <= nowI ? 0.72 : 0.50, 1, c))); });
    tint($('dots'), skyD); setv($('dots'), '--dot', skyD && (elev < (DARKG[skyK] || -99) || HOME_.cur && Math.max(HOME_.cur.rain, HOME_.cur.storm) > 0.4) ? '#fff' : 'var(--ink)');
    { const o = words.v * (1 - FLY.near) * (1 - sm(0, 0.08, po)) * (1 - sm(0.02, 0.10, wid.v)); css($('dots'), 'opacity', f1(o)); css($('dots'), 'visibility', wid.v > 0.10 ? 'hidden' : 'inherit'); css($('dots'), 'transform', wid.v > 0.10 ? 'none' : `translate3d(0,${f1(-Math.max(wid.v, 0) * WL.T)}px,0)`); }
    if (D.running && (cur === nowI)) { const c = $('clk'), v = runClock(D.running); if (c && c.textContent !== v) c.textContent = v; }

    // the glass: the bar, the Coach's button, the pill, and the lens over Home
    const full = L.W - 28 - 70, pr = press.map(s => s.v), gi = clamp(glassIn.v, 0, 1.2), bi = clamp(Math.max(glassIn.v, barIn.v), 0, 1.2), bx = 14, by = L.barY, ax = L.W - 14 - 60;
    const sw = RM ? 0 : bump.v * 5;
    glass.r = [[bx + full / 2, by + 30, full / 2 + pr[0] * 1.5, 30 + pr[0] * 1.5], [ax + 30, by + 30, 30 + pr[1] * 2.5, 30 + pr[1] * 2.5],
      [L.W / 2, (glassTop() + WL.B) / 2, (L.W - 28) / 2 + pr[2] * 2 + sw, (WL.B - glassTop()) / 2 + pr[2] * 2 + sw * 0.8],
      [bx + 5 + L.tw / 2, by + 30, L.tw / 2 - 2, 25]];
    glass.rad = [30 + pr[0] * 1.5, 30 + pr[1] * 2.5, Math.min(32, (WL.B - wTop()) / 2) + pr[2] * 2 + sw * 0.8, 25];
    glass.a = [bi, bi, gi * pillA.v, 0.35 * sm(0.6, 1, bi)];
    glass.w = pr;
    const ta = sm(0.5, 1, bi);
    [...$('tabs').children].forEach((b, i) => tint(b, dayAt(bx + 5 + (i + 0.5) * L.tw))); tint($('coachB'), dayAt(L.W - 44));
    css($('tabs'), 'transform', `translate3d(${bx}px,${by}px,0)`); css($('tabs'), 'opacity', f1(ta)); css($('tabs'), 'visibility', ta > 0.02 ? 'visible' : 'hidden');
    css($('coachB'), 'transform', `translate3d(${f1(ax)}px,${by}px,0) scale(${f1(1 + pr[1] * 0.05)})`); css($('coachB'), 'opacity', f1(ta)); css($('coachB'), 'visibility', ta > 0.02 ? 'visible' : 'hidden');

    wPaint();

    // the earlier numbers' dates: each says when, and where each one breaks the surface it sends a ring
    { const F = spots(landK), vis = po > 0.003, e = $('past'); css(e, 'visibility', vis ? 'visible' : 'hidden');
      if (vis) { const h = older(PS.i), wet = !DRY[landK], gs = skyD && skyK === 'gs'; setv(e, '--pastInk', gs ? '#0f1b38' : '#fff'); setv(e, '--pastHalo', gs ? 'none' : '0 0 10px rgba(10,22,52,.55), 0 1px 3px rgba(10,22,52,.5)');
        for (let k = 0; k < PN; k++) {
          const f = F[k], up = f.hid ? 0 : rise(po, k), c = e.children[k], tx = h[k]?.when || '';
          if (c.dataset.t !== tx) { c.dataset.t = tx; c.textContent = tx; }
          css(c, 'opacity', f1(sm(0.62, 1, up))); css(c, 'transform', `translate3d(${f1(Math.min(f.x - f.w / 2 + 1, L.W - 14 - (c.offsetWidth || 0)))}px,${f1(f.y - f.h - 21 + (1 - sm(0.62, 1, up)) * 6)}px,0)`);
          if (up > 0.02 && !PS.up[k] && t - PS.out > 60) { PS.up[k] = 1; PS.out = t; if (wet && k < 3 && !RM) ring(f.x, f.y, [1.1, 0.8, 0.6][k]); }
          else if (up <= 0.001) PS.up[k] = 0;
        } } }

    // the numbers
    const slot = (layer, i, k0, x, extra, rise, x0) => {   // x: 0 standing, 1 gone behind the land; rise: its first digits are the first up
      const m = meta[layer], hv = hide.v, n = m ? m.G.length : 0; if (!n) return null;   // a moment without a number has no open sky for it either
      const x1 = numX(i); return { m, layer, k: numK(i), at: x1, al: RM ? dim * (1 - sm(0, 0.65, x)) * (1 - sm(0, 0.8, hv)) * (extra ? 1 - sm(0, 0.6, extra(0, true)) : 1) : 1, x: (x0 != null ? x0 : (k0 - p) * w6 + shift.v) + x1,
        d: m.G.map((_, k) => { const c = extra ? extra(k) : 0; return c > 2 ? 9 : RM ? 0 : Math.max(digitP(x, rise ? n - 1 - k : k, n), digitP(hv, hideUp ? n - 1 - k : k, n), c); }) };
    };
    const ck = chg.i >= 0 ? slotOf(chg.i) : 99;
    if (Math.abs(p - ck) < 0.5) {
      const o = meta[lay[chg.i]], nw = meta[spare], x = Math.abs(p - ck) / K, k0 = chg.k.v, same = k => o.G.length === nw.G.length && o.G[k] && nw.G[k] && o.G[k].ch === nw.G[k].ch;
      N.A = slot(lay[chg.i], chg.i, ck, x, (k, all) => (all ? k0 * 1.2 : same(k) ? 9 : digitP(k0 / 0.58, k, o.G.length)));
      N.B = slot(spare, chg.i, ck, x, (k, all) => (all ? (1 - k0) * 1.2 : same(k) ? 0 : 1 - digitP((k0 - 0.40) / 0.60, k, nw.G.length)));
    } else {
      const a = who(i0), b = who(i1), out = clamp(q / K), inn = clamp((1 - q) / K);
      N.A = q < 0 ? slot(lay[a], a, i0, -q * 1.2) : out < 1 ? slot(lay[a], a, i0, out) : null;
      N.B = q > 1 ? slot(lay[b], b, i1, (q - 1) * 1.2) : inn < 1 ? slot(lay[b], b, i1, inn, null, true) : null;
      if (hop && hop.l >= 0) { if (caught.v > 0.995 || hopF() > 0.54) hop.l = -1; else N[hop.dir > 0 ? 'B' : 'A'] = slot(lay[hop.l], hop.l, 0, caught.v, null, false, RM ? 0 : hop.lo); }
    }
  }
  // the glass comes up under the number: where the number stands lower than that, it is carried up on the glass's edge, and set down again on the land
  const carry = G => { if (bare || wid.v < 0.003) return G; const y = Math.min(G.base, wTop() - 13); return y === G.base ? G : { ...G, base: y, low: G.g.front ? y : G.low }; };
  const glass = { r: [], rad: [], a: [0, 0, 0, 0], w: [0, 0, 0] };

  // ---------- handing it to the wallpaper's shaders ----------
  const STRIPS = [];   // one for each digit: from where to where in its picture, its left and top on the screen, the picture, how strong, how big
  function bindNumber(g, pl) {
    gl = g; landK = curPlace(); if (texDirty && fontsOk && L.cap > 20) makeTex();
    const s = canvas.width / L.W, G0 = geom(pl), G = carry(G0); STRIPS.length = 0;
    gl.activeTexture(gl.TEXTURE6); if (tex) gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.uniform1i('uNumT', 6);
    gl.uniform2f('uNumBox', texW / texD * s, texH / texD * s);
    for (const [n, v] of [['A', N.A], ['B', N.B]]) {
      const al = v && tex && !bare ? v.al : 0, y = G.base - L.cap * 1.08 * (v ? v.k : 1) + numP.v * 3.5; gl.uniform4f('uNum' + n, v ? v.layer : 0, al, v ? v.x * s : 0, y * s); if (al < 0.002) continue;
      v.m.G.forEach((g, k) => { const a = k ? v.m.G[k - 1].cut : 0, b = Math.min(g.cut || g.x + g.w + 20, L.W), up = g.ch === '.' || g.ch === ',' ? pointUp(v.at + (g.x + g.w / 2) * v.k, G0.base - G.base) : 0;
        STRIPS.push([a * s, b * s, (v.x + a * v.k) * s, (y + v.d[k] * G.D - up) * s, v.layer, al, v.k]); });
    }
    { const g = G.g || LAND.sf, fl = HOME_.state && HOME_.state.fly, n = bare ? (PS.b.fill(0), 0) : pastFeet(pl), nt0 = sm(0, -7, elev), pre = (pl && pl.prefix) || landK, dry = DRY[pre] || 0;
      gl.uniform4f('uNumF', g.front ? 1 : 0, G.base * s, (g.soft ? mix(Math.min(0.012, g.soft), g.soft, 1 - FLY.gone) : 0) * L.H * s, (g.mir || 0) * (1 - 0.9 * sm(0, 0.6, pull.v))); gl.uniform1f('uNumFy', g.behind ? scrY(g.behind) * s : 1e6);
      gl.uniform4fv('uTrk', (g.wood || WOOD).flat()); { const on = 1 - sm(0, 0.04 * L.H, scrY(g.base) - G.base); gl.uniform1f('uPuff', (g.puff || 0) * on * L.H * s); gl.uniform2f('uLeaf', on, on * (1 - 0.8 * sm(0, 0.6, pull.v))); }
      const u = HOME_.pastUnit(pl); if (pTex) { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D_ARRAY, pTex); } gl.uniform1i('uPstT', u);
      gl.uniform4fv('uPst', PS.a); gl.uniform4fv('uPsk', PS.b); gl.uniform4f('uPsq', nt0, dry ? 0 : 0.80, dry, n); gl.uniform4f('uPsb', PW, PH, pc ? pc.cap : 450, SHADE[pre] || 0); gl.uniform1f('uPsi', pre === 'gs' ? 0.8 * sm(3, 8, elev) : 0); }
    gl.uniform3f('uNumW', N.A ? N.A.m.w * N.A.k * s : 1, N.B ? N.B.m.w * N.B.k * s : 1, (((pl && pl.prefix) || landK) === 'sf' ? mix(L.pillY - 78, 0.50 * L.H, sm(0, 0.6, pull.v)) : G.g.mir ? -1 : 0) * s);   // only the salt flat has open sky in its water; elsewhere just scraps of the number would show
    const gold = sm(-3, 1, elev) * (1 - sm(4, 9, elev)), nt = sm(0, -7, elev);
    const ink = [1, 1, 1].map((v, j) => mix(mix(v, [1, 0.955, 0.89][j], gold), [0.90, 0.93, 1.0][j], nt));
    gl.uniform3f('uNumInk', ...ink); gl.uniform4f('uNumK', 0.96, 0.10, 0.85, 0.10 * nt); gl.uniform2f('uPol', 0.85 * sm(1, 8, elev), gold); gl.uniform1f('uNumE', mix(0.10 + 0.16 * gold, 0.62, nt));
  }
  // the sun and the moon keep clear of the number and the words beside it: height and hour are real, they only step aside
  const beside = (y, x) => { const g = geom(); return mix(0.955, x, sm(g.base - L.cap + 66, g.base - L.cap + 92, scrY(y))); };
  const PZ = { zoom: 1, pan: [0, 0], hz: 0.5 }, seenX = (x, P) => 0.5 + (x + P.pan[0] - 0.5) * P.zoom, seenY = (y, P) => P.hz + (y + P.pan[1] - P.hz) * P.zoom, picX = (x, P) => (x - 0.5) / P.zoom + 0.5 - P.pan[0], picY = (y, P) => (y - P.hz) / P.zoom + P.hz - P.pan[1];   // two places are framed closer or to the side: from the picture to the screen and back
  const moonY = (y, P = PZ) => picY(Math.max(seenY(y, P), ((geom().base - L.cap + 92) / L.H - 0.5) / Math.max(1, (L.W / L.H) / IA) + 0.5), P);   // never on the words: just under them is as high as the moon gets
  const moonX = (x, y, P = PZ) => picX(Math.max(seenX(x, P), beside(seenY(y, P), 0.885)), P);
  const sunX = (x, el, hz, P = PZ) => mix(x, x < 0.499 ? picX(Math.min(seenX(x, P), 0.02), P) : picX(Math.max(seenX(x, P), beside(seenY(hz - el * 0.018, P), 0.84)), P), sm(1.5, 5, el));
  const curPlace = () => { const S = HOME_.state; if (!S) return 'sf'; const at = S.fly && FLY.x > 0 ? S.fly.to : S.at; return HOME_.PLACES[(at || 0) % HOME_.PLACES.length].prefix; };
  function bindGlass(g) {
    const s = canvas.width / L.W, r = glass.r; if (!r.length) return;
    if (tex) { gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); } gl.uniform1i('uNumT', 11);   // the finishing pass has its own use for unit 6
    gl.uniform4fv('uGl', Float32Array.from(r.flat(), v => v * s)); gl.uniform4f('uGr', ...glass.rad.map(v => v * s)); gl.uniform4f('uGa', ...(bare ? [0, 0, 0, 0] : glass.a));
    gl.uniform4f('uGw', ...glass.w, GL.o); const lx = mix(0.35, 0.75, sm(-5, 0, elev)); gl.uniform4f('uGx', clamp(GL.g.v), s, lx, -1);
    gl.uniform3f('uTch', thumb[0] * s, thumb[1] * s, touch.v); gl.uniform1f('uFrostA', 0); bindWidgets(gl, s);
  }
  // ---------- doing things ----------
  const buzz = ms => { if (window.ReactNativeWebView) post({ type: 'haptic', ms }); else try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };
  const sent = () => { bump.vel = 22; bump.still = false; ring(L.W - 72, L.pillY + 30, 1.5); };   // what you did runs out over the water from the button
  const TICKS = { log: 12, resume: 12, alarm: 12 };   // done with this one tap: a tick is drawn where the word was. The others open something
  function pressed(b) {   // what a button does is the app's to know: it gets it back as it came, and sends the day again
    if (TICKS[b.act]) { B.tick = now(); sent(); } else if (b.act === 'start') sent();
    buzz(b.act === 'start' ? 14 : TICKS[b.act] || 8); post({ type: 'press', press: b, at: M(cur).key });
  }
  async function takeOff() { loosed.to(1); numP.to(0, 0.3); const ok = await HOME_.flyNext(); if (!ok) loosed.to(0); return ok; }
  function carryOn() {   // what you lifted goes with you: clouds close under the number, and the next place comes up around it
    if (HOME_.flying() || st.carry || HOME_.simple) return; st.carry = 1; if (wOpen()) wGo(false); buzz(20);
    after(700, async () => { if (!await takeOff()) st.carry = 2; });
  }
  function openTab(n) {
    if (n) { post({ type: 'tab', tab: ['home', 'train', 'food', 'health'][n] }); return; }
    if (pageOn()) return shutPage(); if (wOpen()) return wGo(false); if (st.past >= 0) return shutPast(); if (target !== nowI) return go(nowI, 0.6);
    if (!HOME_.flying() && !st.carry && !day.on) wGo(true);
  }

  const TABS = ['<path d="M4 10.700 12 4l8 6.700V19a1.200 1.200 0 0 1-1.200 1.200H14.500v-5.400h-5v5.400H5.200A1.200 1.200 0 0 1 4 19z"/>', '<path d="M3 10v4M6.300 7.200v9.600M17.700 7.200v9.600M21 10v4M6.300 12h11.400"/>',
    '<path d="M3.800 11.500h16.400a8.200 8.200 0 0 1-16.400 0zM8.300 8c0-1.600 1.500-1.600 1.500-3.200M12.600 8c0-1.600 1.500-1.600 1.500-3.200M8 20.300h8"/>', '<path d="M12 20S4 15.300 4 9.700A4.300 4.300 0 0 1 12 7.400a4.300 4.300 0 0 1 8 2.300C20 15.300 12 20 12 20z"/>'];
  $('tabs').innerHTML = TABS.map((p, i) => `<button class="tab${i ? '' : ' on'}" data-tab="${i}"><svg viewBox="0 0 24 24">${p}</svg><span></span></button>`).join('');
  $('tabs').style.width = '1px';
  $('dots').innerHTML = H.map((_, i) => `<button data-dot="${i}"><i></i></button>`).join('');
  function names() {   // the page's own few words, in the person's language
    [...$('tabs').children].forEach((b, i) => { b.lastChild.textContent = say('tabs')[i]; }); [...$('dots').children].forEach((b, i) => b.setAttribute('aria-label', say('dots')[M(i).key]));
    for (const [id, k] of [['date', 'back'], ['you', 'you'], ['wx', 'close'], ['coachB', 'coach']]) $(id).setAttribute('aria-label', say(k)); $('wsw').textContent = say('swap'); document.documentElement.lang = D.lang;
  }
  names();

  // ---------- the widgets ----------
  // Swipe up and the pill's glass stretches with the finger, then lets go into three: your week, and two you choose. Tap one and its glass grows into its page. Hold one to swap it.
  // wid: how far up they are (0 the pill, 1 all the way, straight from the finger). gapH, gapV: how far the glass has parted. pgY: the page growing out of a widget: every edge goes its own way there on this one value, so it is one move and never two
  // springs, finger numbers and buzzes follow docs/MOTION.md: a tap never swings past its end, a flick may a little
  const wid = spring(0, 0.46), gapH = spring(0, 0.34, RM ? 1 : 0.82), gapV = spring(0, 0.34, RM ? 1 : 0.82), pgY = spring(0, 0.46);
  const lift = spring(0, 0.30), pre = spring(0, 0.34), slide = spring(0, 0.38), wpr = [0, 1, 2].map(() => spring(0, 0.2)), glint = spring(0, 0.50), shine = spring(0, 0.50);
  const W3 = { on: false, page: -1, edit: 0, apart: false, say: '', tip: 0, tipAt: 0, used: true, pre: 0, toEdit: 0, next: -1 }, WL = {};
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (_) {} return null; };
  const wOpen = () => wid.t > 0.5, pageOn = () => W3.page >= 0 && pgY.t > 0.5;

  function wLayout() {   // three glass tiles between the number's line and the bar, whatever the screen
    const gap = 12, B = L.pillY + 64, tall = L.H >= 760, hw = tall ? 132 : 116, sq = (L.W - 28 - gap) / 2, hs = clamp(B - 0.462 * L.H - hw - gap, 118, sq);
    Object.assign(WL, { gap, B, hw, sq, hs, cz: tall ? 48 : 44, all: hw + gap + hs, T: hw + gap + hs - 64, high: Math.max(L.head + 26, 0.15 * L.H) });
    WL.rh = clamp((B - WL.high - 340) / 3, 42, 56); WL.week = Math.min(94, (B - WL.high - 78) / 5);
  }
  const pageTop = i => (i === 0 ? WL.B - 62 - 5 * WL.week - 16 : WL.high);
  // where each one is just now. e: how much it swells
  const wTop = () => L.pillY - (RM ? (wid.v < 0.5 ? 0 : 1) : wid.v) * WL.T;
  function slotR(i, e = 0) { const y = wTop(), y2 = y + WL.hw + WL.gap, r = i === 0 ? [14, y, L.W - 28, WL.hw] : [i === 1 ? 14 : 14 + WL.sq + WL.gap, y2, WL.sq, WL.B - y2]; return [r[0] - e, r[1] - e, r[2] + 2 * e, r[3] + 2 * e]; }
  const grown = () => (RM ? (pgY.v < 0.5 ? 0 : 1) : pgY.v);
  function layR(i) {   // where its words are laid out: the tile, or that far on its way to the page
    const a = slotR(i); if (W3.page !== i) return a; const g = grown(), c = Math.min(g, 1), l = mix(a[0], 14, c), r = mix(a[0] + a[2], L.W - 14, c), y = mix(a[1], pageTop(i), g), b = mix(a[1] + a[3], WL.B, c);
    return [l, y, r - l, b - y];
  }
  // held: it sinks under the finger, rises a little while he waits, and at .45 s it is up: larger, higher, its shadow on the others, which step back
  const held = i => (W3.edit === i ? lift.v : W3.pre === i ? 0.30 * pre.v : 0), heldAny = () => (W3.edit ? lift.v : W3.pre ? 0.30 * pre.v : 0), lean = i => (RM || W3.edit !== i ? 0 : 11 * Math.sin(Math.PI * clamp(Math.abs(slide.v) / WL.sq)) * Math.sign(slide.v));   // it leans the way it is pulled, and is back in place when the next one is
  const sheet = () => (W3.page >= 0 ? W3.page : W3.edit || (W3.pre && pre.v > 0.002 ? W3.pre : -1));
  function nowR(i) { const r = layR(i), e = swell(i), up = RM ? 0 : 5 * held(i), k = lean(i); return [r[0] - e + k, r[1] - e - up, r[2] + 2 * e, r[3] + 2 * e]; }   // its glass
  function moved(e, i) {   // the words go with the glass: as large, as high
    const r = layR(i), g = swell(i), k = 1 + 2 * g / r[2], up = RM ? 0 : 5 * held(i), x = lean(i); if (k === 1 && !up && !x) { css(e, 'transform', 'none'); return; }
    css(e, 'transformOrigin', `${f1(r[0] + r[2] / 2)}px ${f1(r[1] + r[3] / 2)}px`); css(e, 'transform', `translate3d(${f1(x)}px,${f1(-up)}px,0) scale(${f3(k)})`);
  }
  const swell = i => { if (RM) return 0; const h = held(i); return 6.5 * h - 2.4 * wpr[i].v * clamp(1 - 3 * h) - (h || W3.page === i ? 0 : 3.5 * heldAny() + (W3.page >= 0 ? 7 * sm(0, 0.5, pgY.v) : 0)); };

  // ---------- what they show ----------
  const ORDER = ['sleep', 'weight', 'food', 'move', 'heart'];
  const pick = (() => { let p = null; try { p = JSON.parse(store('aven-widgets')); } catch (_) {} return p && p.length === 2 && p[0] !== p[1] && p.every(k => ORDER.includes(k)) ? p : ['sleep', 'weight']; })();
  const choices = i => ORDER.filter(k => k !== pick[2 - i]), turnTo = (i, d) => { const c = choices(i); return c[(c.indexOf(pick[i - 1]) + d + c.length) % c.length]; };   // never the one the other tile shows

  // ---------- their words and drawings ----------
  const uiE = $('ui'), firstLay = $('tabs'), el = (p, c, h = '', tag = 'div') => { const e = document.createElement(tag); e.className = c; e.innerHTML = h; p.appendChild(e); return e; };
  const f3 = v => Math.round(v * 1000) / 1000, put = (e, x, y, a, s = 1, tail = '') => { css(e, 'opacity', f1(clamp(a))); css(e, 'visibility', a > 0.005 ? 'inherit' : 'hidden'); if (a > 0.005) css(e, 'transform', `translate3d(${f1(x)}px,${f1(y)}px,0)${s === 1 ? '' : ` scale(${f3(s)})`}${tail}`); };
  const attr = (e, k, v) => { let c = cache.get(e); if (!c) cache.set(e, c = {}); if (c['@' + k] !== v) { c['@' + k] = v; e.setAttribute(k, v); } };
  const root = c => { const e = document.createElement('div'); e.className = 'wc ' + c; e.setAttribute('aria-hidden', 'true'); uiE.insertBefore(e, firstLay); return e; };
  const FN = 'xmlns="http://www.w3.org/2000/svg"';
  const Wk = (() => { const e = root('week'); return { e, t: el(e, 'wt'), n: el(e, 'ws'), k: null, d: [0, 1, 2, 3, 4].map(() => { const o = el(e, 'day'); return { o, c: el(o, 'c'), d: el(o, 'd'), a: el(o, 'n1'), b: el(o, 'n2'), r: el(o, 'n3') }; }) }; })();
  const wideAs = (e, room) => { const w = e.offsetWidth; return w > room ? Math.max(0.8, room / w) : 1; };   // words a little too long for their tile stand a little smaller
  function fillWeek() {
    const w = D.week; if (Wk.k === w) return; Wk.k = w; Wk.t.textContent = w.t; Wk.n.textContent = w.rows.length ? '' : w.none; Wk.sn = wideAs(Wk.n, L.W - 28 - 36);
    Wk.d.forEach((d, i) => { const r = w.rows[i]; css(d.o, 'display', r ? '' : 'none'); if (!r) return;
      d.o.className = `day ${r.state}`; if (d.fig !== r.fig) { d.fig = r.fig; d.c.innerHTML = `<svg viewBox="0 0 24 24">${FIGS[r.fig] || FIGS.full}</svg>`; }
      d.d.textContent = r.day; d.a.textContent = r.name; d.b.textContent = r.sub; d.r.innerHTML = r.state === 'done' ? CK : esc(r.right);
      const room = L.W - 28 - 22 - WL.cz - 15 - 22 - (d.r.offsetWidth ? d.r.offsetWidth + 12 : 0); d.sa = wideAs(d.a, room); d.sb = wideAs(d.b, room); });
  }
  const cards = {}, Wd = (() => { const e = root('wdots'), d = el(e, 'wd', '<i></i>'.repeat(ORDER.length - 1) + '<b></b>'); return { e, d, b: d.lastChild }; })();   // which of them it shows
  function card(k) {
    const D1 = D.cards[k], form = [D1.fig, D1.d.length && D1.fig === 'bars', D1.rows.length].join(); if (cards[k] && cards[k].form === form) return cards[k]; if (cards[k]) cards[k].e.remove();
    const e = root(k), bars = D1.fig === 'bars', c = cards[k] = { e, form, key: k, bars, t: el(e, 'wt') };
    c.f = el(e, '', `<svg class="wf" ${FN} width="${Math.ceil(L.W)}" height="10"><path class="a"/><path class="b"/><path class="li" pathLength="1"/><circle r="0"/></svg>`).firstChild; [c.a, c.b, c.li, c.o] = c.f.children;
    c.l = bars ? D1.d.map((_, i) => el(e, 'wl' + (i === D1.d.length - 1 ? ' on' : ''))) : [0, 1].map(() => el(e, 'ws'));
    c.n = (bars ? D1.d : [0]).map((_, i, a) => el(e, 'wn' + (i && i === a.length - 1 ? ' on' : '')));
    c.v = el(e, 'wv'); c.s = el(e, 'ws'); c.r = D1.rows.map(() => ({ h: el(e, 'wh'), a: el(e, 'wr'), b: el(e, 'wq') })); return c;
  }
  function fillCard(c) {
    const D1 = D.cards[c.key]; if (c.D === D1) return; c.D = D1; c.t.textContent = D1.t; c.v.textContent = D1.v; c.s.textContent = D1.s; c.kv = wideAs(c.v, WL.sq - 36); c.ks = wideAs(c.s, WL.sq - 36);
    const has = D1.d.filter(v => v != null); c.lo = Math.min(...has); c.hi = Math.max(...has);
    if (!c.bars) { const n = has.length, span = Math.max(c.hi - c.lo, 0.012 * c.hi, 1e-6), lo = (c.lo + c.hi - span) / 2; c.x = D1.d.map((_, i) => (n > 1 ? (D1.x ? D1.x[i] : i / (n - 1)) : 1)); c.y = trend(c.x, D1.d).map(v => (v - lo) / span); }   // (a weight that stands still is a calm line, not a mountain of 200 g)
    c.l.forEach((e, i) => { e.textContent = (c.bars || has.length ? D1.foot[i] : '') || ''; }); c.n.forEach((e, i) => { e.textContent = (c.bars || has.length > 1 ? D1.top[i] : '') || ''; });
    D1.rows.forEach((r, i) => { c.r[i].a.textContent = r[0]; c.r[i].b.textContent = r[1]; });
  }
  const pillPath = (x, y, w, h) => { const r = Math.min(w / 2, h / 2), q = f1(x), z = f1(x + w), R = f1(r), t = f1(y + r), b = f1(y + h - r); return `M${q} ${t}A${R} ${R} 0 0 1 ${z} ${t}V${b}A${R} ${R} 0 0 1 ${q} ${b}Z`; };
  function curve(p) { let s = `M${f1(p[0][0])} ${f1(p[0][1])}`; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)]; s += `C${f1(b[0] + (c[0] - a[0]) / 6)} ${f1(b[1] + (c[1] - a[1]) / 6)} ${f1(c[0] - (d[0] - b[0]) / 6)} ${f1(c[1] - (d[1] - b[1]) / 6)} ${f1(c[0])} ${f1(c[1])}`; } return s; }
  const out3 = x => 1 - Math.pow(1 - clamp(x), 3);
  // where the weight is going: a straight fit around each reading, over about four days when he weighs in daily, and through every one of them when there are only a few. It ends on the trend too: one odd morning never bends it away from what the words say
  function trend(xs, ys) {
    const wide = clamp(0.065 + 0.015 * (ys.length - 5), 0.065, 0.14);
    return xs.map(x => { let w = 0, wx = 0, wy = 0, xx = 0, xy = 0; const near = q => Math.exp(-0.5 * ((q - x) / wide) ** 2); xs.forEach((q, j) => { const k = near(q); w += k; wx += k * (q - x); wy += k * ys[j]; }); wx /= w; wy /= w; xs.forEach((q, j) => { const k = near(q), d = q - x - wx; xx += k * d * d; xy += k * d * (ys[j] - wy); }); return wy - (xx > 1e-9 ? xy / xx * wx : 0); });
  }
  // one tile. R: its glass; gx, gy: how far it has grown into its page; r: how far the swipe has brought it; dx: slid sideways; al: how much of it
  function drawCard(c, R, gx, gy, r, dx, al, ta = 1) {
    if (al < 0.004) { css(c.e, 'visibility', 'hidden'); return; } css(c.e, 'visibility', 'visible'); fillCard(c); const D = c.D, [x, y, w, h] = R, g = clamp(gy), pad = mix(18, 22, clamp(gx)), X = x + pad + dx, iw = w - 2 * pad, bot = y + h;
    tint(c.e, dayAt(clamp(x + w / 2, 0, L.W)));
    const nm = al * sm(88, 112, h); put(c.t, X, y + mix(15, 20, g), al * ta * sm(42, 66, h));   // its name as soon as it fits, then the value, then the drawing between them
    const bars = c.bars, Hc = WL.B - WL.high - 200 - 3 * WL.rh, yp = WL.high + 66 + Hc, yb = mix(bot - (bars ? 85 : 78), yp, g), ch0 = yb - y - mix(bars ? 44 : 50, bars ? 84 : 92, g), ch = Math.max(0, ch0), fit = sm(1, 15, ch0);
    if (bars) {
      const n = D.d.length, bw = mix(Math.min(14, iw / 9), Math.min(30, iw / 11), clamp(gx)), at = i => pad + dx + bw / 2 + i * (iw - bw) / (n - 1); let a = '', b = '';
      D.d.forEach((v, i) => {   // a day nobody has a number for is a small dot on the line, never a bar of nothing
        const k = out3((r - 0.70 - 0.014 * i) / 0.20), hb = v == null ? 0 : Math.max(bw * clamp(k * 3), v / (c.hi * 1.03 || 1) * ch * k), p = k <= 0.01 ? '' : v == null ? pillPath(at(i) - 2 * k, -2 - 2 * k, 4 * k, 4 * k) : pillPath(at(i) - bw / 2, -hb, bw, hb); if (i === n - 1 && v != null) b = p; else a += p;
        const ak = al * fit; put(c.l[i], x + at(i) - 10, yb + mix(5, 9, g), ak); put(c.n[i], x + at(i) - 20, yb - hb - 19, al * sm(0.70 + 0.03 * i, 0.86 + 0.02 * i, g)); });
      attr(c.a, 'd', a); attr(c.b, 'd', b);
    } else {
      const n = D.d.length, P2 = c.y.map((v, i) => [pad + dx + 1 + c.x[i] * (iw - 7), -v * ch - 4]), k = sm(0.72, 0.99, r), e = P2[n - 1] || [0, 0];
      attr(c.li, 'd', n > 1 ? curve(P2) : ''); attr(c.li, 'stroke-dasharray', `${f3(k)} 2`); css(c.li, 'opacity', k > 0.004 ? 1 : 0); attr(c.o, 'cx', f1(e[0])); attr(c.o, 'cy', f1(e[1])); attr(c.o, 'r', n ? f1(mix(4.4, 6, g) * sm(0.88, 1, r)) : 0);
      const la = al * sm(0.70, 0.95, g); put(c.l[0], X, yb + 9, la); put(c.l[1], x + w - pad + dx, yb + 9, la, 1, ' translateX(-100%)'); put(c.n[0], X, yb + (P2[0] || e)[1] - 24, la, 1, ' translateX(-8px)');
    }
    put(c.f, x, yb, al * fit);
    put(c.v, X, mix(bot - 60, yp + 38, g), nm, mix(c.kv, 1.5, g)); put(c.s, X, mix(bot - 33, yp + 82, g), nm, mix(c.ks, 1, g));
    const ys = mix(bot - 33, yp + 82, g) + 18;
    c.r.forEach((q, i) => { const yy = WL.B - 12 - (3 - i) * WL.rh, a = al * sm(-8, 20, yy - ys) * sm(0.40, 0.70, g), m = (WL.rh - 20) / 2; css(q.h, 'width', f1(iw) + 'px'); put(q.h, X, yy, a * 0.13); put(q.a, X, yy + m, a); put(q.b, x + w - pad + dx, yy + m, a, 1, ' translateX(-100%)'); });
  }
  function drawWeek(R, gx, gy, r, al) {
    if (al < 0.004) { css(Wk.e, 'visibility', 'hidden'); return; } css(Wk.e, 'visibility', 'visible'); fillWeek(); const [x, y, w] = R, g = clamp(gy), cz = WL.cz, top = WL.hw === 132 ? 47 : 41, step = (w - 36 - cz) / 4; tint(Wk.e, dayAt(L.W / 2));
    put(Wk.t, x + mix(18, 22, g), y + mix(WL.hw === 132 ? 15 : 13, 20, g), al * sm(0.12, 0.30, r));
    if (!D.week.rows.length) put(Wk.n, x + mix(18, 22, g), y + mix(top + cz / 2 - 9, 62, g), al * sm(0.26, 0.42, r), Wk.sn);
    D.week.rows.forEach((_, i) => { const d = Wk.d[i];   // the row swings down into the list like a fan, the first one is its hinge
      const gi = RM ? g : clamp(gy - 0.30 * i / 4 * 4 * g * (1 - g), 0, 1.06), th = gi * Math.PI / 2, k = out3((r - 0.13 - 0.035 * i) / 0.24), s = mix(0.55, 1, k) * cz / 48, off = (1 - s * 48 / cz) * cz / 2, cx = x + mix(18, 22, g) + i * step * Math.max(0, Math.cos(th)), cy = y + mix(top, 62 + (WL.week - cz) / 2, g) + i * WL.week * Math.sin(th);
      put(d.c, cx + off, cy + off, al * clamp(k * 1.4), s); put(d.d, cx + cz / 2 - 30, cy + cz + 6, al * sm(0.26 + 0.03 * i, 0.42 + 0.03 * i, r) * (1 - sm(0, 0.22, g)));
      const a = al * sm(0.70, 0.95, gi) * sm(0.32, 0.62, g), tx = cx + cz + 15; put(d.a, tx + (1 - a) * 8, cy + cz / 2 - 21, a, d.sa); put(d.b, tx + (1 - a) * 8, cy + cz / 2 + 2, a, d.sb); put(d.r, x + w - 22, cy + cz / 2 - 10, a, 1, ' translateX(-100%)');
    });
  }

  // ---------- opening, closing, swapping ----------
  const wSaid = () => { if (W3.say !== wSay()) { W3.say = wSay(); refresh(); } };
  const wSay = () => (W3.toEdit ? say('slide') : pageOn() ? esc(fit(W3.page === 0 ? D.week.say : D.cards[pick[W3.page - 1]].say)) : W3.edit && lift.t && !W3.done ? say('slide') : W3.hold && wOpen() ? say('hold')(...pick.map(k => esc(D.cards[k].t))) : W3.tip === 2 ? say('up') : '');
  function wUse() { W3.used = true; if (W3.tip === 2) { W3.tip = 0; } store('aven-wid', '1'); }
  function wTeach() {   // once, the first time they are up: that you can change them
    if (W3.taught || window.__vt != null || store('aven-swap')) return; W3.taught = true;
    after(1300, () => { if (!wOpen() || pageOn() || W3.edit) { W3.taught = false; return; } W3.hold = true; wSaid(); after(6000, () => { if (W3.hold && wOpen()) store('aven-swap', '1'); else W3.taught = false; W3.hold = false; wSaid(); }); });
  }
  const fling = (s, to, v, close = 0.40) => {   // go there: calmly after a tap, at the finger's own speed after a flick, and never so fast that it shoots far past. Thrown home it lands with a small dip, no hard stop
    const u = s === slide ? WL.sq : 1, k = Math.abs(v || 0) / u > 1.2 && !RM; const home = k && !to && s !== slide; s.to(to, home ? 0.36 : k ? 0.40 : close); s.damp = home ? 0.78 : k ? 0.82 : 1; if (v != null) s.vel = Math.sign(v) * Math.min(Math.abs(v), (v > 0) === (to > s.v) ? 1.2 * u + 14 * Math.abs(to - s.v) : 9 * u);
  }, give = (x, size) => (1 - 1 / (x * 0.55 / size + 1)) * size;   // pulled past its end: it gives, stiffer and stiffer
  function wGo(open, v) {   // the glass goes up or comes back down, at the speed the finger gave it
    if (open) { wUse(); wTeach(); if (st.past >= 0) shutPast(); fillWeek(); } else { endEdit(); if (pageOn()) shutPage(); }
    W3.toEdit = 0; W3.next = -1; fling(wid, open ? 1 : 0, v, open ? 0.46 : 0.40); wSaid();
  }
  function openPage(i, v) { const go = (i ? D.cards[pick[i - 1]] : D.week).go; if (go) { pressed(go); return; } endEdit();   // nothing in it yet: straight to where it begins
    W3.toEdit = 0; W3.next = -1; W3.page = i; fling(pgY, 1, v, 0.46); hide.to(1, 0.55); wSaid(); }
  function shutPage(v) { fling(pgY, 0, v); hide.to(0, 0.62); wSaid(); }
  const openNext = i => { W3.next = i; if (pgY.t) shutPage(); pgY.resp = 0.12; };   // another one tapped while a page is still on its way home: that one hurries, and the new one opens
  function startEdit(i, held) { if (!lift.t) { const h = W3.edit === i ? lift.v : W3.pre === i ? 0.30 * pre.v : 0; lift.at(h); lift.vel = 0.30 * (W3.pre === i ? pre.vel : 0); } W3.done = false; W3.edit = i; W3.toEdit = 0; W3.hold = false; W3.taught = true; store('aven-swap', '1'); lift.to(1, 0.36); lift.damp = 0.72; slide.at(0); W3.idle = now(); if (held) buzz(16); wSaid(); }
  function endEdit() { if (!lift.t) return; if (Math.abs(slide.t) > 1) keepSlide(); lift.to(0, 0.34); lift.damp = 1; W3.pre = 0; wSaid(); }
  function keepSlide() { const i = W3.edit, d = -Math.sign(slide.t); pick[i - 1] = turnTo(i, d); store('aven-widgets', JSON.stringify(pick)); slide.v -= slide.t; slide.t = 0; slide.still = slide.v === 0 && slide.vel === 0; }   // the one that came in is now the tile's own
  const landed = () => { W3.done = true; lift.to(0.40, 0.46); lift.damp = 1; shine.v = 0.8; shine.to(0, 0.6); buzz(5); wSaid(); };   // it is put down half-way as the new one comes in, and the others wake up: you see that it is kept
  function flip(d, v) { if (Math.abs(slide.t) > 1) keepSlide(); fling(slide, -d * WL.sq, v, 0.38); landed(); W3.idle = now(); }
  const wReset = () => { wid.at(0); gapH.at(0); gapV.at(0); pgY.at(0); lift.at(0); pre.at(0); slide.at(0); shine.at(0); W3.page = -1; W3.edit = W3.pre = W3.toEdit = 0; W3.next = -1; W3.apart = false; W3.tip = 0; wSaid(); };

  // while they move, the place behind is drawn every other time: as often as at rest on a fast screen, and the phone has the rest of its time for the glass
  let odd = false; const half = () => { const m = wid.v > 0.003 && (!wid.still || !pgY.still || !gapH.still || !gapV.still || !lift.still || !slide.still || (P && (P.wid || P.pg || P.sw))) || pgY.v > 0.003 && !pgY.still; return m ? (odd = !odd) : (odd = false); };
  function wTick(t) {
    const r = wid.v;
    // the glass lets go when it is far enough up, and runs together again on the way down. You feel it part: from here it stays open if you let go
    if (W3.apart ? r < 0.54 : r > 0.64) { W3.apart = !W3.apart; buzz(5); gapH.to(W3.apart ? 1 : 0, W3.apart ? 0.34 : 0.20); if (W3.apart) { glint.v = Math.max(glint.v, 0.9); glint.to(0, 0.7); } else gapV.to(0, 0.20); }
    if (W3.apart && !gapV.t && gapH.v > 0.30) gapV.to(1, 0.34);
    if (W3.page >= 0 && !pgY.t && (pgY.still || (W3.next >= 0 && pgY.v < 0.006))) { W3.page = -1; const n = W3.next; if (n >= 0) { W3.next = -1; pgY.at(0); if (wOpen()) openPage(n); } }
    if (W3.toEdit && !pgY.t && pgY.v < 0.08) startEdit(W3.toEdit);   // "Swap" on its page: home again first, then it is his to change
    if (W3.edit) { if (slide.still && Math.abs(slide.t) > 1) keepSlide(); if (lift.t && !P && t - W3.idle > (W3.done && slide.still ? 1100 : 7000)) endEdit(); if (!lift.t && lift.v < 0.01 && lift.still) W3.edit = 0; }
    // it is easy to forget that something is down there: until the first swipe the glass gives a small tug upward, and says so once
    if (W3.tip === 0 && !W3.asked && started) { W3.asked = true; W3.used = window.__vt != null || !!store('aven-wid'); W3.tip = W3.used ? 0 : 1; W3.tipAt = 0; }
    if (W3.tip && !W3.used && !day.on && words.v > 0.99 && !P && st.past < 0 && !D.running && !st.carry && !HOME_.flying() && r < 0.01) {
      if (!W3.tipAt) W3.tipAt = Math.max(t, lastAct) + 2200; else if (lastAct > W3.tipAt - 2200 && W3.tip === 1) W3.tipAt = 0;
      else if (t > W3.tipAt) { W3.n = (W3.n || 0) + 1; if (!RM) { wid.vel = 1.9; wid.still = false; wid.damp = 0.62; } if (W3.n === 1) { W3.tip = 2; after(6500, () => { if (W3.tip === 2) { W3.tip = 1; wSaid(); } }); wSaid(); } W3.tipAt = W3.n < 3 ? t + 5200 : 1e15; }
    }
    if (W3.page > 0 && pageOn() || W3.say) wSaid();
  }
  function wPaint() {
    if (!D.key) return;
    const dry = wid.v <= 0.004 && W3.dryK !== D.week && words.v > 0.99 && HOME_.quiet();   // once, while nothing moves: the widgets are laid out unseen, so the first swipe has nothing left to build
    if (dry && (W3.dry = (W3.dry || 0) + 1) > 2) { W3.dry = 0; W3.dryK = D.week; }
    const r = dry ? 1 : wid.v, vis = r > 0.004, a0 = RM ? sm(0.5, 1, r) : 1, rr = RM ? (r < 0.5 ? 0 : 1) : r, pi = W3.page, gy = pi < 0 ? 0 : grown(), gx = Math.min(gy, 1), others = () => 1 - (pi < 0 ? 0 : sm(0, 0.18, pgY.v)), hs = sheet(), dim = 1 - 0.62 * clamp(heldAny()), dip = RM && pi >= 0 ? Math.abs(2 * pgY.v - 1) : 1;
    const al = i => (vis ? a0 * (pi === i ? dip : pi >= 0 ? others(i) : 1) * (hs !== i ? dim : 1) : 0);
    moved(Wk.e, 0); drawWeek(layR(0), pi === 0 ? gx : 0, pi === 0 ? gy : 0, rr, al(0));
    const shownNow = {};
    for (const i of [1, 2]) {
      const R = layR(i), k = pick[i - 1], sw = W3.edit === i ? slide.v : 0, c = card(k), a = al(i), q = Math.min(1, Math.abs(sw) / WL.sq); shownNow[k] = 1;
      moved(c.e, i); drawCard(c, R, pi === i ? gx : 0, pi === i ? gy : 0, rr, sw, a * (1 - sm(0.20, 0.74, q)), 1 - sm(0.03, 0.24, q));   // (its name keeps clear of the dots)
      let c2 = null; if (q > 0.002) { const k2 = turnTo(i, -Math.sign(sw)); c2 = card(k2); shownNow[k2] = 1; moved(c2.e, i); drawCard(c2, R, 0, 0, RM ? 1 : 0.56 + 0.44 * sm(0.05, 0.95, q), sw - Math.sign(sw) * WL.sq, a * sm(0.16, 0.66, q), sm(0.80, 0.99, q)); }
      const soft = q > 0.002 ? `linear-gradient(90deg, transparent ${f1(R[0] - 2)}px, #000 ${f1(R[0] + 20)}px, #000 ${f1(R[0] + R[2] - 20)}px, transparent ${f1(R[0] + R[2] + 2)}px)` : 'none'; css(c.e, 'maskImage', soft); if (c2) css(c2.e, 'maskImage', soft);   // they melt away at the glass's edge, never cut off
      if (W3.edit === i) {   // one bright dot runs along with the slide
        const n = choices(i).length, at = choices(i).indexOf(k) - sw / WL.sq, m = (at + n) % n, end = m > n - 1 ? m - (n - 1) : 0; moved(Wd.e, i); tint(Wd.e, dayAt(R[0] + R[2] - 30)); css(Wd.e, 'visibility', 'visible');
        put(Wd.d, R[0] + R[2] - 18 - 41, R[1] + 22.5, clamp(lift.v * 2.2) * a0); css(Wd.b, 'transform', `translate3d(${f1((end ? (n - 1) * (1 - end) : m) * 10)}px,0,0)`);
      }
    }
    for (const e of [Wk.e, ...[1, 2].map(i => card(pick[i - 1]).e)]) css(e, 'opacity', dry ? '0.004' : '');
    if (!W3.edit) css(Wd.e, 'visibility', 'hidden'); for (const k in cards) if (!shownNow[k]) css(cards[k].e, 'visibility', 'hidden');
    { const e = $('wx'), a = pi < 0 ? 0 : sm(0.62, 0.95, pgY.v) * a0, R = pi < 0 ? null : nowR(pi); css(e, 'visibility', a > 0.01 ? 'visible' : 'hidden'); css(e, 'opacity', f1(a)); css(e, 'pointerEvents', a > 0.5 ? 'auto' : 'none'); if (R) { css(e, 'transform', `translate3d(${f1(R[0] + R[2] - 54)}px,${f1(R[1] + 8)}px,0)`); tint(e, dayAt(L.W - 40)); }
      const q = $('wsw'), b = pi > 0 ? a : 0; css(q, 'visibility', b > 0.01 ? 'visible' : 'hidden'); css(q, 'opacity', f1(b)); css(q, 'pointerEvents', b > 0.5 ? 'auto' : 'none'); if (R && pi > 0) { css(q, 'transform', `translate3d(${f1(R[0] + R[2] - 54 - 68)}px,${f1(R[1] + 6)}px,0)`); tint(q, dayAt(L.W - 90)); } }
  }
  const room = () => sm(0.30, 0.62, (WL.B - wTop() - WL.hw - WL.gap) / WL.hs);
  const glassTop = () => wTop();
  // for the shader: where the glass parts, how far, how much each one swells and glows, the page growing out of one, and the soft edge under the bar. Only there: between and behind the widgets the place stays sharp, the glass does the blurring (his rule for every screen, 23 Dec 2026)
  function bindWidgets(g, s) {
    const y = wTop(), r = wid.v, pi = W3.page, hs = sheet(), R = hs < 0 ? [0, 0, 0, 0] : nowR(hs), h = clamp(heldAny()), off = bare || r < 0.003, soft = off ? 0 : (RM ? sm(0.3, 1, r) : sm(0.02, 0.80, r));
    g.uniform4f('uWc', (y + WL.hw + WL.gap / 2) * s, (14 + WL.sq + WL.gap / 2) * s, off ? 0 : RM ? (r < 0.5 ? 0 : 1) : Math.max(0, gapH.v) * room(), off ? 0 : RM ? (r < 0.5 ? 0 : 1) : Math.max(0, gapV.v) * room());
    g.uniform2f('uWp', (pi < 0 ? 1 : RM ? 1 - grown() : 1 - sm(0.02, 0.32, pgY.v)) * (1 - 0.42 * h), Math.max(h, pi < 0 || RM ? 0 : sm(0, 0.12, pgY.v) * (1 - sm(0.55, 1, pgY.v)))); const own = i => swell(i) - (hs === i ? 16 * h + (pi === i ? 10 * sm(0, 0.1, pgY.v) : 0) : 0); g.uniform4f('uWk', own(0) * s, own(1) * s, own(2) * s, 30 * s);   // (its own place under the sheet hides beneath it)
    const lt = i => wpr[i].v * 0.9 + held(i) * 0.7 + (W3.edit === i ? shine.v * 0.9 : 0) + glint.v * 0.55;
    g.uniform4f('uWl', lt(0), lt(1), lt(2), off || hs < 0 ? 0 : hs + 1); g.uniform4f('uWx', (R[0] + R[2] / 2) * s, (R[1] + R[3] / 2) * s, R[2] / 2 * s, R[3] / 2 * s); g.uniform4f('uWy', mix(30, 34, clamp(pgY.v)) * s, L.barY * s, (L.H - L.barY) * s, soft * 0.82);
    g.uniform3f('uWz', mix(26, 34, pi < 0 ? 0 : sm(0, 0.9, pgY.v)), clamp(GL.k.v), clamp(GL.w.v)); g.uniform2f('uWm', clamp(GL.m.v), clamp(GL.b.v)); g.uniform3f('uGlassSky', ...GL.s.map(s => clamp(s.v)));
  }
  const wHit = (x, y) => { if (wid.v < 0.55) return -1; if (W3.page >= 0 && pgY.v > 0.3) { const R = nowR(W3.page); return x > R[0] - 2 && x < R[0] + R[2] + 2 && y > R[1] - 2 && y < R[1] + R[3] + 6 ? 3 : -1; } for (const i of [0, 1, 2]) { const R = slotR(i); if (x > R[0] - 6 && x < R[0] + R[2] + 6 && y > R[1] - 6 && y < R[1] + R[3] + 6) return i; } return -1; };

  // ---------- the finger ----------
  let killClick = false, holdT = null;
  const local = e => { const r = stage.getBoundingClientRect(), k = r.width / L.W; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
  const loose = p => { const o = p < 0 ? -p : p > 4 ? p - 4 : 0; return o ? (p < 0 ? 0 : 4) + Math.sign(p) * (o / Math.max(0.05, 0.42 - 1.6 * o)) : p; };
  const onNum = (x, y) => { const G = geom(); return y > G.base - L.cap - 6 && y < G.base + 4 && x < numX(at()) + numW(at()) + 70; };   // a tap on the number does what pulling does
  const inR = (x, y, g) => g && Math.abs(x - g[0]) < g[2] + 2 && Math.abs(y - g[1]) < g[3] + 2;
  stage.addEventListener('pointerdown', e => {
    if (!D.key) return;
    if (!started) { const [x, y] = local(e), k = inR(x, y, glass.r[1]) ? 1 : inR(x, y, glass.r[0]) ? 0 : inR(x, y, glass.r[2]) ? 2 : -1; killClick = false; if (k >= 0) press[k].to(1, 0.16); if (said && !words.t) talk(0.40); return; }   // the place isn't live yet: nothing to move, but what is pressed counts
    if (HOME_.state && HOME_.state.fly) FLY.rush = 1;
    if (P) { if (!e.isPrimary || e.pointerId === P.id) return; up({ pointerId: P.id }); } const [x, y] = local(e), g = glass.r; lastAct = now(); if (day.on) dayEnd();
    const on = inR(x, y, g[1]) ? 1 : inR(x, y, g[0]) ? 0 : inR(x, y, g[2]) && pillA.v > 0.5 ? 2 : -1;
    P = { id: e.pointerId, x, y, x0: x, p0: pos.v, on, hist: [[now(), x]], btn: e.target.closest('button') };
    killClick = false; const w = P.w = wHit(x, y), wv = wid.v > 0.03;
    if (w >= 0 && w < 3 && !P.btn) wpr[w].to(1, 0.16);
    if (!wid.still && wv && on !== 0 && on !== 1) { wid.t = wid.v; wid.vel = 0; P.held2 = true; }   // caught on the way
    if (!pgY.still && pgY.v > 0.03 && W3.page >= 0 && on !== 0 && on !== 1) { P.dir = pgY.t; pgY.t = pgY.v; pgY.vel = 0; P.held3 = true; }
    if (on < 0 && !P.btn && !wv && onNum(x, y) && older(at()).length) numP.to(1, 0.12);
    if (on >= 0) { thumb = [x, y]; touch.to(1, 0.16); if (on !== 2 || !wv) press[on].to(1, 0.16); }
    else if (!P.btn) { ring(x, y, 1); P.rx = x; P.ry = y; P.rt = now(); }
    P.r0 = pull.v; if (on < 0 && !pull.still && st.past >= 0) { pull.t = pull.v; pull.vel = 0; }   // hold them
    if (on !== 0 && on !== 1 && w < 0 && !P.held2 && !P.held3 && !P.btn && pos.vel && Math.abs(pos.v - pos.t) > 0.03) { P.drag = dragging = true; killClick = true; P.x0 = x; P.p0 = loose(pos.v); pos.vel = 0; }   // catch it mid-flight
    if ((w === 1 || w === 2) && !P.btn && wOpen() && W3.page < 0 && !P.held2) { if (W3.edit === w && lift.t) { lift.to(1, 0.30); W3.idle = now(); P.s0 = slide.v; if (!slide.still) { slide.t = slide.v; slide.vel = 0; slide.still = false; P.held4 = true; } } else { W3.pre = w; pre.at(0); const me = P; after(170, () => { if (P === me && !P.far && !P.wid && W3.pre === w) pre.to(1, 0.44); }); holdT = after(450, () => { if (P && !P.wid && W3.page < 0) { killClick = true; P.held = true; P.x = P.lx || P.x; startEdit(w, true); } }); } }
    if (on < 0 && !P.btn && !P.drag && st.past < 0 && !wv && !wid.t) P.hold = now(), holdT = after(520, () => { if (P && !P.drag && !HOME_.flying()) { killClick = true; P.held = true; buzz(16); takeOff(); } });
  });
  addEventListener('pointermove', e => {
    if (!P || e.pointerId !== P.id) return; const [x, y] = local(e), dx = x - P.x; lastAct = now();
    if (P.on >= 0) thumb = [x, y];
    else if (P.rt && Math.hypot(x - P.rx, (y - P.ry) * 1.6) > 44 && now() - P.rt > 85) { ring(x, y, 0.55); P.rx = x; P.ry = y; P.rt = now(); }   // a finger drawn through the water leaves a wake
    const dy = y - P.y, free = !P.drag && !P.pull && !P.wid && !P.pg && !P.sw && !HOME_.flying() && !day.on && !st.carry; P.lx = x;
    if (free && P.w > 0 && P.w < 3 && W3.edit === P.w && lift.t && Math.abs(dx) > (P.held4 ? 0 : 5) && Math.abs(dx) >= Math.abs(dy)) { P.sw = true; P.x0 = x; P.s0 = slide.v; P.hist = [[now(), x]]; killClick = true; try { stage.setPointerCapture(P.id); } catch (_) {} }
    else if (free && !P.held && Math.abs(dy) > 7 && Math.abs(dy) > Math.abs(dx) * 1.05) {
      const go = W3.page >= 0 && pgY.v > 0.03 ? 'pg' : (dy < 0 ? pull.v < 0.01 && st.past < 0 && words.v > 0.3 : wid.v > 0.03) ? 'wid' : '';
      if (go) {
        P[go] = true; P.y0 = y; P.r0 = Math.min(go === 'pg' ? pgY.v : wid.v, 1); killClick = true; stop(holdT); P.hy = [[now(), y]]; try { stage.setPointerCapture(P.id); } catch (_) {}
        for (const s of wpr) s.to(0, 0.34); pre.to(0, 0.34); if (P.on >= 0) press[P.on].to(0); touch.to(0); numP.to(0, 0.3); if (go === 'wid') { fillWeek(); endEdit(); if (W3.tip === 2) { W3.tip = 1; wSaid(); } }
      }
    }
    if (P.wid || P.pg) {   // the glass's upper edge stays under the finger
      const s = P.wid ? wid : pgY, T = P.wid ? WL.T : slotR(W3.page)[1] - pageTop(W3.page); let r = P.r0 + (P.y0 - y) / T; P.raw = r;
      const past = r > 1 ? r - 1 : r < 0 ? -r : 0, size = (r > 1 ? (P.wid ? 96 : 34) : 22) / T;   // the most it can give: the number stays clear of the header, the pill of the bar
      if (past) r = r > 1 ? 1 + give(past, size) : -give(past, size); P.soft = past ? 0.55 / Math.pow(past * 0.55 / size + 1, 2) : 1;   // its own speed out there, not the finger's
      s.v = s.t = r; s.vel = 0; s.still = false;
      P.hy.push([now(), y]); while (P.hy.length > 2 && P.hy[P.hy.length - 1][0] - P.hy[0][0] > 90) P.hy.shift(); return;
    }
    if (P.sw) {
      const w = WL.sq + 0; let v = P.s0 + x - P.x0; if (Math.abs(v) > w) { const d = -Math.sign(v); slide.t = v > 0 ? w : -w; slide.v = v; keepSlide(); P.s0 -= v > 0 ? w : -w; v = slide.v; W3.done = true; buzz(5); }
      slide.v = v; slide.t = v; slide.vel = 0; slide.still = false; W3.idle = now(); P.hist.push([now(), x]); while (P.hist.length > 2 && P.hist[P.hist.length - 1][0] - P.hist[0][0] > 90) P.hist.shift(); return;
    }
    if (P.w >= 0 || P.held2 || P.held3) { if (Math.hypot(dx, dy) > 10) { stop(holdT); P.far = true; pre.to(0, 0.34); if (P.w >= 0 && P.w < 3) wpr[P.w].to(0, 0.34); } return; }   // sideways on the widgets does nothing
    if (!P.drag && !P.pull && !P.held && P.on !== 0 && P.on !== 1 && !HOME_.flying() && !day.on && !st.carry && Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * 1.1 && (dy > 0 || pull.v > 0.01) && wid.v < 0.03 && older(st.past < 0 ? at() : st.past).length) {
      P.pull = true; P.y0 = y; P.r0 = pull.v; killClick = true; stop(holdT); P.hy = [[now(), y]]; try { stage.setPointerCapture(P.id); } catch (_) {}
      if (P.on >= 0) { press[P.on].to(0); touch.to(0); }
      if (st.past < 0) openPast(at());
    }
    if (P.pull) {
      let r = Math.max(0, P.r0 + (y - P.y0) / 104); if (r > 1) r = 1 + 0.10 * (1 - Math.exp(1 - r)); const was = pull.v; pull.v = pull.t = r; pull.vel = 0; pull.still = false; if (r >= 0.995 && was < 0.995) buzz(12);
      P.hy.push([now(), y]); while (P.hy.length > 2 && P.hy[P.hy.length - 1][0] - P.hy[0][0] > 90) P.hy.shift(); return;
    }
    if (!P.drag && !P.held && P.on !== 0 && P.on !== 1 && Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(y - P.y) * 0.9) {
      numP.to(0, 0.3); P.drag = dragging = true; P.x0 = x; P.p0 = loose(pos.v); killClick = true; stop(holdT); try { stage.setPointerCapture(P.id); } catch (_) {}
      if (P.on >= 0) { press[P.on].to(0); touch.to(0); }
      if (st.past >= 0) shutPast();
      if (chg.i >= 0) chg.k.to(chg.k.t, 0.3);
    } else if (!P.drag && Math.hypot(dx, y - P.y) > 10) { stop(holdT); P.hold = 0; }
    if (P.drag) {
      let p = P.p0 - (x - P.x0) / L.span;
      if (hop) { const e = hop.c + hop.dir, f = (p - hop.c) * hop.dir, d = hop.i - e; if (f >= 1) { P.p0 += d; p += d; pos.v += d; hop = null; } else if (f <= 0) hop = null; }   // a jump caught on the way: past its end the day goes on from there
      const over = p < 0 ? p : p > 4 ? p - 4 : 0;
      if (over) p = (over < 0 ? 0 : 4) + Math.sign(over) * (Math.abs(over) * 0.42) / (1 + Math.abs(over) * 1.6);   // the ends of the day give a little, then hold (loose undoes it, for a catch out there)
      const was = Math.round(pos.v); pos.v = p; pos.t = p; pos.still = true; if (Math.round(p) !== was) buzz(5);
      P.hist.push([now(), x]); while (P.hist.length > 2 && P.hist[P.hist.length - 1][0] - P.hist[0][0] > 90) P.hist.shift();
    }
  });
  const up = e => {
    if (!P) for (const s of press) if (s.t) s.to(0, 0.34);
    if (!P || e.pointerId !== P.id) return; stop(holdT); lastAct = now();
    for (const s of press) s.to(0, 0.34); touch.to(0, 0.4); numP.to(0, 0.32);
    if (P.on === 0 && P.btn && e.type === 'pointerup') { const q = document.elementFromPoint(e.clientX, e.clientY), b = q && q.closest('[data-tab]'); if (b && b !== P.btn) openTab(+b.dataset.tab); }   // slid along the bar: where the finger lifts is where you go
    for (const s of wpr) s.to(0, 0.34); if (pre.t) pre.to(0, 0.34);
    if (P.wid || P.pg) {
      const a = P.hy[0], b = P.hy[P.hy.length - 1], T = P.wid ? WL.T : slotR(W3.page)[1] - pageTop(W3.page), v = now() - b[0] > 70 ? 0 : (a[1] - b[1]) / Math.max(1, b[0] - a[0]) * 1000 / T, r = P.wid ? wid.v : pgY.v, u = v * (P.soft || 1);   // how far a second
      const open = Math.abs(v) * T > 450 ? v > 0 : r + u * 0.5 > 0.5;   // a clear flick goes its own way; otherwise the end nearest to where it is heading, not to where the finger is
      if (P.wid) wGo(open, u); else if (open) fling(pgY, 1, u, 0.46); else shutPage(u);
    } else if (P.sw) {
      const h = P.hist, a = h[0], b = h[h.length - 1], v = now() - b[0] > 70 ? 0 : (b[1] - a[1]) / Math.max(1, b[0] - a[0]) * 1000, e = slide.v + v * 0.5;
      if (Math.abs(v) > 450 ? v * slide.v > 0 : Math.abs(e) > WL.sq * 0.5 && Math.sign(e) === Math.sign(slide.v || e)) { fling(slide, Math.sign(e) * WL.sq, v, 0.38); landed(); } else fling(slide, 0, v, 0.38); W3.idle = now();
    } else if (P.held3 || P.held2) {   // caught, and let go again without a move: it goes on to the nearer side
      if (P.held3) {   // a tap on the page itself lets it go on, a tap beside it sends it home, a tap on a tile means that tile
        const tap = !P.far && !P.btn, own = P.w === 3 || P.w === W3.page; if (tap && P.w >= 0 && P.w < 3 && !P.dir) { if (own) openPage(P.w); else openNext(P.w); }
        else if (tap ? own && P.dir : pgY.v > 0.5) fling(pgY, 1, null, 0.46); else shutPage(); } if (P.held2) wGo(wid.v > 0.5);
    } else if (!P.drag && (P.w >= 0 || (P.on < 0 && wOpen())) && !P.btn && e.type === 'pointerup') {
      killClick = true; if (P.held) W3.idle = now(); else if (!P.far) {
        if (P.w === 3) { /* nothing on a page does anything yet */ } else if (P.w < 0) { if (pageOn()) shutPage(); else if (lift.t) endEdit(); else if (!P.drag) wGo(false); }
        else if (lift.t) { if (P.w === W3.edit) flip(1); else endEdit(); } else if (W3.page < 0) openPage(P.w); else if (!pageOn()) openNext(P.w);
      }
    } else if (P.pull) {
      const a = P.hy[0], b = P.hy[P.hy.length - 1], v = now() - b[0] > 70 ? 0 : (b[1] - a[1]) / Math.max(1, b[0] - a[0]) * 1000 / 104;   // whole pulls per second
      if (pull.v + v * 0.14 > 0.62) { pull.to(1, 0.50); pull.vel = clamp(v, 0, 6); if (pull.v < 0.995) after(260, () => buzz(12)); } else { shutPast(0.34); pull.vel = clamp(v, -6, 0); }
    } else if (P.drag) { dragging = false; const h = P.hist, a = h[0], b = h[h.length - 1], dt = Math.max(1, b[0] - a[0]), v = now() - b[0] > 70 ? 0 : -(b[1] - a[1]) / dt * 1000 / L.span;   // moments per second
      const a0 = Math.floor(pos.v), to = clamp(Math.round(pos.v + v * 0.16), a0, a0 + 1), most = 2 * Math.PI / 0.52 * (Math.abs(to - pos.v) * 1.3 + 0.1); go(hop ? who(to) : to, 0.52, clamp(v, -most, most));   // to the moment on either side of it; it keeps the finger's speed, up to what lands softly
    } else if (P.on === 2 && !P.btn && !P.held && !wOpen() && e.type === 'pointerup' && tell(cur).pill.b?.act === 'workout') { killClick = true; pressed(tell(cur).pill.b);   // the open workout: all of its pill opens it
    } else if (!P.btn && !P.held && P.on < 0) { if (st.past >= 0) shutPast(0.42); else if (onNum(P.x, P.y) && older(at()).length && !HOME_.flying() && !st.carry) { openPast(at()); pull.to(1, 1.35); pull.vel = Math.max(pull.vel, 1.1); buzz(8); after(1000, () => { if (st.past >= 0) buzz(12); }); } }
    P = null;
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  stage.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });   // the page moves things itself. Without this Chrome counts every flick as its own scroll and swallows all taps for a second after it
  stage.addEventListener('contextmenu', e => e.preventDefault());
  stage.addEventListener('click', e => {
    const b = e.target.closest('button'); if (killClick) { killClick = false; e.preventDefault(); return; } if (!b || !started && (b.dataset.dot || b.id === 'date')) return; if (b === B.e && (now() < B.lock || B.tick || !B.on.t)) return; lastAct = now(); if (st.past >= 0) shutPast();
    if (b === B.e) { B.lock = now() + 600; pressed(B.go); } else if (b.dataset.tab) openTab(+b.dataset.tab); else if (b.dataset.dot) go(+b.dataset.dot, 0.6);
    else if (b.id === 'date') go(nowI, 0.6); else if (b.id === 'coachB' || b.id === 'you') post({ type: b.id === 'you' ? 'you' : 'coach' }); else if (b.id === 'wx') shutPage(); else if (b.id === 'wsw') { W3.toEdit = W3.page; shutPage(); }
  });
  const layer = () => (st.past >= 0 ? 'past' : pageOn() ? 'page' : W3.edit && lift.t ? 'edit' : wOpen() ? 'widgets' : null);   // what stands open: Android's Back closes that first
  function back() { const l = layer(); lastAct = now(); if (l === 'past') shutPast(); else if (l === 'page') shutPage(); else if (l === 'edit') endEdit(); else if (l) wGo(false); }
  new ResizeObserver(layout).observe(stage); layout();

  // ---------- the app ----------
  function standAtNow() {
    hop = null; st.past = -1; PS.say = false; st.carry = 0; pull.at(0); pos.at(nowI); target = cur = nowI; if (LM.k) lite.at(warp(real));
    for (const v of Object.values(V)) { v.key = null; v.a = 0; v.i = -1; } GL.d = null; refresh(); texDirty = true;
  }
  let land = null;   // a workout that is done and hasn't carried him on yet
  // what he did can change the order of the day (a late dinner comes after the workout). He stays with the moment he was at, not with its
  // place in the row: everything that goes by that place moves along, and nothing on the screen stirs
  function reorder(keys) {
    const to = keys.map(k => D.moments.findIndex(m => m.key === k)); if (to.includes(-1) || to.every((j, i) => j === i)) return;
    const was = [...lay]; to.forEach((j, i) => { lay[j] = was[i]; }); if (chg.i >= 0) chg.i = to[chg.i];
    for (const v of [V.say, V.unit, V.tx, V.r]) if (v.i >= 0) { if (v.key && v.key.startsWith(`${v.i}|`)) v.key = to[v.i] + v.key.slice(1); v.i = to[v.i]; }
    target = to[target]; cur = to[cur]; GL.i = to[GL.i] ?? GL.i; PS.i = to[PS.i] ?? PS.i; if (st.past >= 0) st.past = to[st.past];
    hop = null; if (dragging) { P = null; dragging = false; stop(holdT); } pos.at(target);
  }
  function take(next) {   // the day, as it is from here on
    const first = !D.key, fresh = D.key !== next.key, keys = D.moments.map(m => m.key), was = keys[nowI], there = target === nowI && !dragging, undo = () => M(target).pill?.b?.act === 'undo', took = undo(), speaks = D.lang !== next.lang;
    D = next; base = D.base; nowI = D.now; D.moments.forEach((m, i) => { H[i] = m.at; }); if (!first && !fresh) reorder(keys); const moved = was !== D.moments[nowI].key;
    readClock(); fits.clear(); spotK = BI.k = ''; refresh(); if (speaks || first) names(); if (speaks) texDirty = true;
    if (st.past >= 0 && !older(st.past).length) shutPast();
    // (the day goes on to its next moment, but not away from an Undo, nor from what he just took back: it waits until he has left it alone for a while)
    if (first) { begin(); texDirty = true; if (HOME_.stand) HOME_.stand(); } else if (fresh || (covered && target !== nowI)) standAtNow(); else if (moved && there && !took && !undo()) { turn = true; go(nowI, 0.8); }
    const f = D.finished; if (f && store('aven-flown') !== f.id) { if (wall() - f.at < 45 * 60e3) land = f.id; else store('aven-flown', f.id); }
  }
  // out of sight: another screen of the app over it (the app says so), or the whole app away. The clock stands still, nothing is drawn, and it opens calm
  const why = { app: false, page: document.hidden }; let left = 0;
  const makeRoom = ms => { HOME_.busyTill = performance.now() + ms; };   // the app moves a screen now: a place that is still being fetched waits that long
  function away(k, on) {
    if (k === 'app') makeRoom(700); why[k] = on; const c = why.app || why.page; if (c === covered) return; covered = c;
    if (c) {
      if (P) { P = null; dragging = false; stop(holdT); for (const s of press) s.at(0); touch.at(0); numP.at(0); }
      if (wid.v || W3.page >= 0) { if (W3.page >= 0) hide.at(0); wReset(); } if (st.past >= 0) { shutPast(); pull.at(0); } if (hop || target !== nowI) standAtNow();
      readClock(); if (started) saw(); left = D.key && started ? base + real * 3600e3 : 0; halt(true); return;
    }
    once = true; heldTill = performance.now(); readClock(); HOME_.wake();
    if (!left || day.first || day.on || RM || HOME_.flying()) return; const h = (left - base) / 3600e3; left = 0;
    if (real - h > 0.4 && Math.round(pos.v) === nowI) dayRun(Math.max(h, real - 24), clamp(900 + 130 * (real - h), 1000, 3000));   // the light catches up with the hours he was away
  }
  document.addEventListener('visibilitychange', () => away('page', document.hidden));
  window.AVEN = {
    day: d => take(typeof d === 'string' ? JSON.parse(d) : d),
    insets(e) { if (e.top === edges.top && e.bottom === edges.bottom) return; edges.top = e.top; edges.bottom = e.bottom; layout(); },
    pause: on => away('app', on),
    hold(ms) { makeRoom(Math.min(ms, 700)); heldTill = performance.now() + ms; halt(true); once = true; HOME_.wake(); },   // one picture, then still: the app is moving a screen away and needs the phone for that
    back, home: () => openTab(0),
  };

  // ---------- until the place is live ----------
  // Making the moving picture takes the phone a moment. Until then a still of the place in this very light stands there (stand
  // in places.js), and the words, the pill and the bar are on it at once, on glass made of that still. Then the live picture
  // comes up over all of it, its own glass in the same places, and the number rises.
  const make = (c, over) => { const e = document.createElement('div'); e.className = c; stage.insertBefore(e, over); return e; };
  const box = (e, x, y, w, h, r, a) => { css(e, 'opacity', f1(a)); css(e, 'visibility', a > 0.01 ? 'visible' : 'hidden'); css(e, 'transform', `translate3d(${f1(x)}px,${f1(y)}px,0)`); css(e, 'width', `${f1(w)}px`); css(e, 'height', `${f1(h)}px`); css(e, 'borderRadius', `${f1(r)}px`); };
  const paper = (w, h) => { const e = document.createElement('canvas'); e.width = w; e.height = h; const g = e.getContext('2d'); g.imageSmoothingQuality = 'high'; return g; };
  function frost(L_, light) {   // the still as the glass shows it: very small, so soft, with the same glass as index.html
    const w = 30, h = Math.round(w * L.H / L.W), g = paper(w, h), q = glassFor();
    for (const [i, a] of L_) { const k = Math.max(w / i.naturalWidth, h / i.naturalHeight), x = i.naturalWidth * k, y = i.naturalHeight * k; g.globalAlpha = a; g.drawImage(i, (w - x) / 2, (h - y) / 2, x, y); }
    const p = g.getImageData(0, 0, w, h), d = p.data;
    for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      let t = (l / 255 - q[1]) * q[2] / 0.23; t = t < 0 ? t * 0.35 : t > 1 ? 1 + (t - 1) * 0.3 : t; const l2 = mix(0.75 + 0.23 * t, 0.74 + 0.18 * t * Math.abs(t), q[6]), sl = 0.2126 * q[3] + 0.7152 * q[4] + 0.0722 * q[5], dc = [0, 1, 2].map(j => (d[i + j] - l) / 255 * 0.62 + (q[3 + j] / sl - 1) * 0.36 * Math.max(l2 - l / 255, 0.42 * q[6])), kc = Math.min(1, Math.max(0, 1 - l2) / Math.max(1e-4, ...dc));
      for (let j = 0; j < 3; j++) d[i + j] = 255 * (light ? clamp(l2 + dc[j] * kc) : clamp(mix(l, d[i + j], 1.3) / 255) * q[0] + q[3 + j]); }
    g.putImageData(p, 0, 0); return g.canvas;
  }
  function wait() {
    const over = $('c'), panes = [0, 1, 2].map(() => { const e = make('pane', over), g = paper(120, 2); e.append(g.canvas, document.createElement('i')); return { e, g }; }); let was = '', lit = 0;
    const draw = () => {
      if (window.__ready && !lit) lit = performance.now();
      if (HOME_.simple || lit && performance.now() - lit > 900) { for (const p of panes) p.e.remove(); if (!HOME_.simple) $('poster').replaceChildren(); return; }
      if (HOME_.asleep(draw)) return; requestAnimationFrame(draw); if (!lit) { if (!mayDraw()) return; if (now() - lastT > 5) tick(now()); }
      if (!glass.r.length) return; const S = HOME_.stood, k = S && !lit ? `${S.id}|${GL.d}|${L.W}|${L.H}` : was;
      if (k !== was) { was = k; const f = S.L.length ? frost(S.L, GL.d) : null, h = Math.round(120 * L.H / L.W);
        for (const { g } of panes) { g.canvas.height = h; css(g.canvas, 'width', `${L.W}px`); css(g.canvas, 'height', `${L.H}px`); g.imageSmoothingQuality = 'high'; if (f) g.drawImage(f, 0, 0, 120, h); } }
      panes.forEach(({ e, g }, i) => { const r = glass.r[i], x = r[0] - r[2], y = r[1] - r[3]; tint(e, GL.d); box(e, x, y, 2 * r[2], 2 * r[3], glass.rad[i], clamp(glass.a[i])); css(g.canvas, 'transform', `translate3d(${f1(-x)}px,${f1(-y)}px,0)`); });
      if (!lit) { const a = strong() * sm(0, 0.6, words.v) * V.say.a; setv($('poster'), '--veil', V.say.d ? `rgba(255,255,255,${f1(0.12 * a)})` : `rgba(8,18,48,${f1(0.42 * a)})`); }
    };
    requestAnimationFrame(draw);
  }

  // ---------- without the place ----------
  // no WebGL on this phone, or the pictures didn't come: the day says and does the same on a plain sky in the colour of the hour
  function plain() {
    if (HOME_.simple) return; HOME_.simple = true; window.__ready = true; stage.classList.add('plain'); HOME_.flyNext = async () => false;
    const ui = $('ui'), sky = $('poster'), num = make('pnum ink', ui), panes = [0, 1, 2, 3, 4, 5].map(() => make('pane', ui)), rgb = c => `rgb(${c.map(v => Math.round(v * 255))})`; sky.replaceChildren();
    const draw = () => {
      if (HOME_.asleep(draw)) return; requestAnimationFrame(draw); if (!mayDraw()) return; tick(now()); if (!D.key || !glass.r.length) return;
      const c = pal(elev), i = at(), n = M(i).n, G = carry(geom()), out = clamp(Math.abs(slotOf(i) - pos.v) / 0.5); css(sky, 'backgroundImage', `linear-gradient(${rgb(c[1])}, ${rgb(c[2])})`); tint(stage, skyD);
      const k = `${n}|${L.cap}`; if (num.dataset.k !== k) { num.dataset.k = k; num.innerHTML = esc(n).replace(':', `<small>${say('h')}</small>`); num.style.fontFamily = face(n); num.style.fontSize = `${L.cap / 0.788}px`; plainW = Math.max(1, num.offsetWidth); }
      /* its foot, 0.842 of its size down the line */ css(num, 'opacity', f1((1 - out) * (1 - clamp(hide.v)))); css(num, 'transform', `translate3d(24px,${f1(G.base - L.cap / 0.788 * 0.842 + (out + hide.v) * 40)}px,0)`);
      const up = wid.v > 0.004, pi = W3.page; for (const j of [0, 1]) { const r = glass.r[j]; box(panes[j], r[0] - r[2], r[1] - r[3], 2 * r[2], 2 * r[3], glass.rad[j], glass.a[j]); }
      { const r = glass.r[2]; box(panes[2], r[0] - r[2], r[1] - r[3], 2 * r[2], 2 * r[3], glass.rad[2], up ? 0 : glass.a[2]); }
      for (const j of [0, 1, 2]) { const r = nowR(j); box(panes[3 + j], r[0], r[1], r[2], Math.max(0, r[3]), 30, up ? (pi < 0 || pi === j ? sm(0, j ? 0.6 : 0.2, wid.v) : 1 - sm(0.02, 0.32, pgY.v)) : 0); }
    };
    requestAnimationFrame(draw);
  }

  // ---------- frame pace: every refresh of the screen while something moves; 60 a second at rest, 30 once nobody has touched it for a while ----------
  // a phone that misses too many refreshes gets a steady 60 for some seconds, then another try: one slow moment never decides for good
  const PC = { beat: 16.7, raw: [], last: 0, late: 0, n: 0, slow: 0, wait: 20000, act: 0, by: 0, good: 0, key: `${devicePixelRatio}x${screen.width}` };
  try { const k = JSON.parse(store('aven-pace') || 'null'); if (k && k.k === PC.key && Date.now() - k.t < 3 * 864e5) { PC.slow = now() + 20000; PC.wait = 60000; } } catch (_) {}   // it needed that last time: begin with it, so the first swipe is even too
  function beat(t) {
    if (HOME_.asleep(beat)) return; requestAnimationFrame(beat); const g = t - PC.last; PC.last = t; if (g < 3 || g > 40) return;
    PC.raw.push(g); if (PC.raw.length > 23) { PC.beat = PC.raw.sort((a, b) => a - b)[4]; PC.raw = []; }
  }
  requestAnimationFrame(beat);
  const sliding = () => dragging || !!P || day.on || springs.some(s => !s.still) || !!(HOME_.state && HOME_.state.fly);
  const busy = () => dragging || (P && (P.pull || P.wid || P.pg || P.sw)) || day.on || rings.length > 0 || springs.some(s => !s.still) || (HOME_.state && HOME_.state.fly);
  function pace(g) {
    const t = now(); if (sliding()) PC.by = t; if (!busy()) { PC.on = false; return; } PC.act = t; if (!PC.on) { PC.on = true; return; } if (HOME_.opening() || t < PC.slow || PC.beat > 12 || g > 200) return;
    PC.n++; if (g > 1.5 * PC.beat) PC.late++;
    if (PC.n >= 24) { if (PC.late > 0.35 * PC.n) { PC.slow = t + PC.wait; PC.wait = Math.min(PC.wait * 3, 600000); PC.good = 0; store('aven-pace', JSON.stringify({ k: PC.key, t: Date.now() })); } else if (PC.late < 0.15 * PC.n && ++PC.good === 8) { PC.wait = 20000; store('aven-pace', ''); } PC.n = PC.late = 0; }
  }
  const strong = () => (V.say.d ? Math.max(along(INKD, INK[skyK][2], elev), HOME_.cur ? sm(0.3, 0.8, Math.max(HOME_.cur.rain, HOME_.cur.storm)) : 0) : elev < -5.5 ? INK[skyK][1][0] * sm(-7.5, -5.5, elev) : along(INKL, INK[skyK][1], elev));
  const HOME_ = { now, tick, blobOf, bare: v => { bare = v; }, bindNumber, bindGlass, banks, flight, bindFlight, ink: () => {}, moonX, moonY, sunX, sceneMs: () => base + hourNow() * 3600e3,
    still: RM, el: () => {}, opening: () => day.on && day.first, cloudK: () => (RM ? 1 : 1 + 46 * clamp(lightV / 5, -1, 1)), rip, w: () => L.W,
    readInk: false, guard: () => [!!V.say.d, bare ? 0 : strong() * sm(0, 0.6, words.v)], get numV() { return numV; }, strips: STRIPS,
    gap: () => (busy() || P ? (now() < PC.slow ? 15 : 5) : HOME_.rest() > 20000 ? 30 : 15), pace,
    holding: () => !!P && P.hold > 0 && now() - P.hold > 150 && !(P.drag || P.pull || P.wid || P.pg || P.sw),   // a finger that rests on the place: it may be about to fly
    half, moving: busy, steady: () => !busy() || now() < PC.slow || PC.beat > 12, rest: () => now() - Math.max(lastAct, PC.act), quiet: () => !busy() && !P && HOME_.rest() > 700, calm: () => !sliding() && now() - PC.by > 200,   // (calm: nothing but the water moves)
   
    test: { wid, gapH, gapV, pgY, lift, pre, slide, W3, WL, pick, wGo, openPage, shutPage, startEdit, endEdit, flip, wReset, slotR, nowR, FLY, pal, get bank() { return bankT; }, reopen() { day.first = true; hide.at(1); words.at(0); glassIn.at(0); GL.d = null; readClock(); dayRun(dayStart(), 3400); }, day, ring, lite, GL, V, B, warp, unwarp, get hop() { return hop; }, get cur() { return cur; }, sceneHour: hourNow, nums: () => lay.map(k => meta[k] && meta[k].text), st, pos, hide, pull, PS, FEET, LAND, INK, DRY, openPast, shutPast, go, pressed, openTab, springs, glass, L, N, meta, refresh, hourAt: hourNow,
      take, get D() { return D; }, carryOn } };
  let sleeps = [];   // what draws, asleep while the home is covered
  Object.assign(HOME_, { off: () => off, mayDraw, plain, asleep: again => { if (!covered) return false; sleeps.push(again); return true; }, wake: () => { if (covered) return; const w = sleeps; sleeps = []; w.forEach(f => requestAnimationFrame(f)); }, post });
  begin(); wait();
  setTimeout(() => post({ type: 'hello' }), 0);   // the app answers with the edges and the day
  return HOME_;
})();
