// What the home asks of the Places page, added as a text patch when withPlaces copies the page into the app (the
// wallpaper's own folder is never changed). Three things, all inert until the app calls them:
//
// 1. Today's number inside the picture (docs/DESIGN.md 9.2): behind the land, in front of the sky. Drawn in the page's
//    finishing pass at the same line of sight as the picture (iA), so it stays locked to the skyline while the page
//    breathes (2.5 % zoom over about three minutes), drifts (up to 1.8 % across) and flies between places; a cut-out
//    laid over the page in the app slid off the skyline by tens of pixels. Where it shows: the place's sky mask (red
//    channel). In a place without a sky (the beech forest) it stands in front: its trunks would cut it apart.
//    It rises from behind the skyline, sinks back when it leaves, rolls only the digits that change (DESIGN.md 9.4), and
//    picks its own ink from the light behind it (dark on a bright sky, white on a dark one), with a soft glow of the
//    opposite colour, all before the weather and the film grade, so those fall on it too.
// 2. The frost under the horizon (DESIGN.md 2): the picture melts into a blur that grows towards the bottom, live, from
//    the scene the page has just drawn (its own mip levels), so it never lags or slides like a blurred still would.
// 3. The melt after a workout (DESIGN.md 9.4): the next place opens out of this one in 1.5 s under the same sky and
//    light, instead of the page's own 4.5 s flight with its climb and push (`window.__melt(1500)`).
//
//   await window.__num({ parts: [{ t: '64' }, { u: 'kg' }], label: 'rows · target for 8 reps', px: 168, left: 16 })
//   window.__num(null)          // sinks it behind the skyline, then frees it
//   window.__frost(0.72)        // frost from 72 % of the screen's height down; window.__frost(null) takes it away
//
// Sizes are screen pixels (CSS), as on the phone: the number `px` tall in Geist ExtraLight with tracking -0.06 em, units
// at 17 % of it in Regular, top-aligned; the label 15.5 px Medium above it with a small chevron. `left` is where the
// number starts (the label starts 8 px further in, in line with the home's text). `x` (0..1 across the picture) centres
// it instead. Its foot is sunk `sink` of the digits' height behind the place's skyline. The page posts { numRect } (the
// number and label on screen, for the tap) to the app after each change.
'use strict';

const ANCHORS = {
  uniforms: 'uniform sampler2D uScene;',
  post: '  col = weather(col, fc, iA, dA);',
  draw: '  use(PQ); gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.drawArrays(gl.TRIANGLES, 0, 3);',
  mips: 'if (pl.wet) { gl.activeTexture(gl.TEXTURE14);',
  api: 'window.__free = () => { fixed = null; };',
  flyTime: 'fly = Math.min(1, (now - state.fly.start) / FLIGHT_MS);',
  melt: 'const melt = B === A ? 0 : Math.min(1, Math.max(0, (fly - 0.35) / 0.33));',
  uFly: "f('uFly', fly);",
  orbit: 'const orbitAmt = sm(-4, -6.5, sp.el) *',
};

const UNIFORMS = `uniform sampler2D uNumT;          // places number: the text, white on clear (alpha), with mip levels for its glow
uniform vec4 uNumR;                // its rect in the picture: x, y, w, h
uniform vec4 uNum;                 // x opacity (0 = off), z 1 = a place with no sky (nothing stands in front)
uniform vec4 uNumC;                // its colour and strength
uniform vec4 uNumG;                // its glow: colour and strength
uniform vec4 uNumL;                // the glow's blur: mip level, tap offset across and down (in the text's 0..1)
uniform vec3 uFrost;               // frost: where it starts (0 top .. 1 bottom), how much (0 = off), device px per CSS px
`;

const POST = `  if (uFrost.y > 0.0) {   // home frost: the scene blurred more and more towards the bottom (its own mip levels)
    float fy = (1.0 - fc.y / uRes.y - uFrost.x) / max(1.0 - uFrost.x, 0.05);
    if (fy > 0.0) {
      float sg = 28.0 * pow(clamp(fy / 0.53, 0.0, 1.0), 2.2) * uFrost.z * uFrost.y;   // blur, in device px
      if (sg > 0.6) {
        float lv = log2(max(sg, 1.0)); vec2 px = vec2(sg * 0.75) / uRes; vec2 q = fc / uRes; vec3 b = vec3(0.0);
        for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) b += textureLod(uScene, q + vec2(float(i), float(j)) * px, lv).rgb;
        col = mix(col, b / 9.0, smoothstep(0.6, 2.0, sg));
      }
    }
  }
  if (uNum.x > 0.0) {   // places number: behind the land, at this pixel's own line of sight into the picture
    // with nothing in front (no sky) it is read at the picture point without the depth's line of sight, so the trunks'
    // depth steps don't tear it apart
    vec2 nA = uNum.z > 0.5 ? coverUV(fc, uImgAspect, uHz, gZoom * uPZ.x) - uPZ.yz : iA;
    vec2 nt = (nA - uNumR.xy) / uNumR.zw;
    if (nt.x > 0.0 && nt.y > 0.0 && nt.x < 1.0 && nt.y < 1.0) {
      // a place with no sky (the beech forest) has trunks at every depth: they would cut the number and its label
      // apart, so there it stands in front, in the mist
      float open = uNum.z > 0.5 ? 1.0 : smoothstep(0.35, 0.85, texture(uAM, iA).r);
      float ga = textureLod(uNumT, nt, uNumL.x).a * 0.28 + (textureLod(uNumT, nt + vec2(uNumL.y, 0.0), uNumL.x).a
        + textureLod(uNumT, nt - vec2(uNumL.y, 0.0), uNumL.x).a + textureLod(uNumT, nt + vec2(0.0, uNumL.z), uNumL.x).a
        + textureLod(uNumT, nt - vec2(0.0, uNumL.z), uNumL.x).a) * 0.18;
      // a near halo too: the wide glow thins out around the small label's strokes, this one keeps them off the picture
      ga = max(ga, textureLod(uNumT, nt, max(uNumL.x - 2.5, 0.0)).a * 0.6);
      col = mix(col, uNumG.rgb, clamp(ga * uNumG.a, 0.0, 1.0) * open * uNum.x);
      col = mix(col, uNumC.rgb, texture(uNumT, nt).a * uNumC.a * open * uNum.x);
    }
  }
`;

// Unit 11 holds the night plate, which only the scene pass reads; it is lent to the number for the finishing pass and
// given back right after, so no other sampler sees the change (WebGL 2 promises 16 units, and all 16 are taken).
const DRAW = `  window.__homeTick && window.__homeTick();
  { const F = window.__frostS; gl.uniform3f('uFrost', F ? F.y : 1, F ? F.a : 0, window.devicePixelRatio || 1); }
  if (window.__numS && window.__numS.t && window.__numS.vis > 0.002) {
    const N = window.__numS;
    gl.uniform4f('uNumR', N.r[0], N.r[1] + N.drop, N.r[2], N.r[3]);
    gl.uniform4f('uNum', N.vis, 0, pl.skyless ? 1 : 0, 0);
    gl.uniform4f('uNumC', N.c[0], N.c[1], N.c[2], N.c[3]);
    gl.uniform4f('uNumG', N.g[0], N.g[1], N.g[2], N.g[3]);
    gl.uniform4f('uNumL', N.gl[0], N.gl[1], N.gl[2], 0);
    gl.activeTexture(gl.TEXTURE11); var numPrev = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, N.t); gl.uniform1i('uNumT', 11);
    use(PQ); gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, numPrev);
  } else {
    gl.uniform4f('uNum', 0, 0, 0, 0);
    use(PQ); gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }`;

// Where each place's land meets its sky across the middle of the photo (median row, 0 top .. 1 bottom), measured from
// its mask (6 Dec 2026). The page's hz is the horizon line (water, the far edge of the ground), not this skyline.
const SKYLINE = { ba: 0.495, bf: 0.45, rb: 0.608, fa: 0.478, ve: 0.454, me: 0.413, gs: 0.412, cl: 0.509, al: 0.456, du: 0.400,
  sf: 0.442, tr: 0.347, ci: 0.500 };   // ci raised from its median 0.537 so only the tower tips touch the number (home frames, 8 Dec)

const API = `const NUM_SKYLINE = ${JSON.stringify(SKYLINE)};
// Geist, copied next to the page by withPlaces (fonts/); the system face if it can't load.
const numFaces = () => window.__numFonts || (window.__numFonts = Promise.all([
  ['AvenNum', 'Geist_200ExtraLight'], ['AvenUnit', 'Geist_400Regular'], ['AvenLabel', 'Geist_500Medium'],
].map(([f, file]) => new FontFace(f, 'url(fonts/' + file + '.ttf)').load().then(ff => { document.fonts.add(ff); return true; }, () => false))));
const numPost = m => { try { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(m)); } catch (e) {} };
// the home's springs (src/motion/tokens.ts): calm, 0.38 s, no overshoot; critically damped, so it can be caught mid-way
const numSpring = (s, to, dt) => { const w = 2 * Math.PI / 0.38; s.v += (w * w * (to - s.x) - 2 * w * s.v) * dt; s.x += s.v * dt; if (Math.abs(to - s.x) < 1e-4 && Math.abs(s.v) < 1e-3) { s.x = to; s.v = 0; } };
const INK_DARK = [13 / 255, 30 / 255, 58 / 255, 0.88], INK_LIGHT = [1, 1, 1, 0.97], INK_DARK_Y = 0.0125;   // navy's luminance
const GLOW_DARK = [1, 1, 1, 0.42], GLOW_LIGHT = [0, 0, 20 / 255, 0.34];
let numLast = 0, numInkAt = 0;
// once a frame, before the finishing pass: the number's rise and sink, its ink, its rolling digits, and the frost
window.__homeTick = () => {
  const now = performance.now(), dt = Math.min(1 / 30, numLast ? (now - numLast) / 1000 : 0); numLast = now;
  const F = window.__frostS;
  if (F) { numSpring(F.s, F.to, dt); numSpring(F.on, F.off ? 0 : 1, dt); F.y = F.s.x; F.a = Math.min(1, Math.max(0, F.on.x)); if (F.off && F.on.x === 0) window.__frostS = null; }
  const N = window.__numS;
  if (!N) return;
  numSpring(N.rise, N.leaving ? 0 : 1, dt);
  N.vis = Math.max(0, Math.min(1, N.rise.x * 1.6)) * N.op;
  // fully down = its whole height lower, behind the land; where nothing stands in front (the forest) the climb would be
  // seen whole, so there it only settles the last few pixels as it fades in, like the line
  N.drop = (1 - N.rise.x) * N.h * (N.skyless ? 0.06 : 1);
  for (let i = 0; i < 4; i++) { N.c[i] += (N.tc[i] - N.c[i]) * Math.min(1, dt / 0.15); N.g[i] += (N.tg[i] - N.g[i]) * Math.min(1, dt / 0.15); }
  if (N.roll) {
    const p = Math.min(1, (now - N.roll.t0) / 380), e = 1 - Math.pow(1 - p, 3);
    numPaint(N, N.roll.from, e);
    if (p >= 1) N.roll = null;
  }
  if (N.leaving && N.rise.x === 0) {
    gl.deleteTexture(N.t); window.__numS = null; numPost({ numRect: null });
    if (N.next) { const o = N.next; N.next = null; window.__num(o); }
    return;
  }
  if (now - numInkAt > 1000 && !N.leaving) { numInkAt = now; numInk(N); }
};
// The ink: read off the screen once a second where the number and its label stand, leaving out the number's own
// strokes (so its ink never decides itself). Each ink is scored by its contrast against the worst part of the picture
// behind it (the brightest 15 % for white, the darkest 15 % for navy), and the better one wins by a margin, so a
// passing cloud doesn't make it flicker (DESIGN.md 9.3). The weaker even the better ink is, the stronger its glow.
const GW = 24, GH = 16, numLin = v => (v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
function numInk(N, first) {
  const c = document.getElementById('c'); if (!c || !N.scr || !window.createImageBitmap) return Promise.resolve();
  const k = c.width / innerWidth, s = N.scr;
  const sx = Math.max(0, s.x * k), sy = Math.max(0, s.y * k), sw = Math.min(c.width - sx, s.w * k), sh = Math.min(c.height - sy, s.h * k);
  if (sw < 4 || sh < 4) return Promise.resolve();
  return createImageBitmap(c, sx, sy, sw, sh, { resizeWidth: GW, resizeHeight: GH, resizeQuality: 'low' }).then(b => {
    const t = document.createElement('canvas'); t.width = GW; t.height = GH;
    const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); b.close();
    const px = g.getImageData(0, 0, GW, GH).data;
    // the text's coverage over the same box (the box is the canvas inside its glow margin: s in __num)
    const pad = N.lay.k * 46, cv = N.cv;
    g.clearRect(0, 0, GW, GH); g.drawImage(cv, pad, pad * 0.6, cv.width - 2 * pad, cv.height - 1.6 * pad, 0, 0, GW, GH);
    const ta = g.getImageData(0, 0, GW, GH).data;
    const ys = []; let L = 0, n = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (ta[i + 3] > 40 && N.vis > 0.05) continue;   // a stroke of the number is there: it says nothing about the picture
      ys.push(0.2126 * numLin(px[i]) + 0.7152 * numLin(px[i + 1]) + 0.0722 * numLin(px[i + 2]));
      L += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255; n++;
    }
    if (n < 20) return;
    ys.sort((x, y) => x - y);
    const q = Math.floor(n * 0.15), lo = ys.slice(0, q + 1).reduce((x, y) => x + y) / (q + 1), hi = ys.slice(n - q - 1).reduce((x, y) => x + y) / (q + 1);
    const cW = 1.05 / (hi + 0.05), cD = (lo + 0.05) / (INK_DARK_Y + 0.05);
    N.light = +(L / n).toFixed(2); N.contrast = [+cW.toFixed(2), +cD.toFixed(2)];
    const dark = N.dark == null ? cD > cW : N.dark ? cD * 1.2 > cW : cD > cW * 1.2;
    const weak = Math.max(0, Math.min(1, (4.5 - (dark ? cD : cW)) / 2.5));
    if (dark !== N.dark || first) {
      N.dark = dark; N.tc = dark ? INK_DARK.slice() : INK_LIGHT.slice(); N.tg = dark ? GLOW_DARK.slice() : GLOW_LIGHT.slice();
      numPost({ numInk: dark ? 'dark' : 'light', light: N.light });
    }
    N.tg[3] = (dark ? GLOW_DARK[3] : GLOW_LIGHT[3]) + 0.24 * weak;
    if (first) { N.c = N.tc.slice(); N.g = N.tg.slice(); }
  }, () => {});
}
// Paints the laid-out text into the texture. \`from\` is the previous text of each part while rolling, \`e\` how far
// the roll is (0..1): only the digits that changed move, inside the digits' own band.
function numPaint(N, from, e) {
  const cv = N.cv, g = cv.getContext('2d'), L = N.lay;
  g.clearRect(0, 0, cv.width, cv.height); g.fillStyle = '#fff';
  for (const it of L.items) {
    g.font = it.font; g.letterSpacing = it.ls + 'px';
    const old = from && it.i >= 0 ? from[it.i] : null;
    if (!old || old === it.text || !it.big) { g.fillText(it.text, it.x, it.y); continue; }
    g.save(); g.beginPath(); g.rect(0, L.top - 6 * L.k, cv.width, L.nH + 12 * L.k); g.clip();
    let x = it.x;
    const a = [...it.text], b = [...old], n = Math.max(a.length, b.length), d = L.nH * 1.1;
    for (let j = 0; j < n; j++) {
      const ca = a[j] ?? '', cb = b[j] ?? '', w = g.measureText(ca || cb).width;
      if (ca === cb) { g.fillText(ca, x, it.y); x += w; continue; }
      if (cb) { g.globalAlpha = 1 - e; g.fillText(cb, x, it.y - e * d); }
      if (ca) { g.globalAlpha = e; g.fillText(ca, x, it.y + (1 - e) * d); }
      g.globalAlpha = 1; x += w;
    }
    g.restore();
  }
  if (L.chev) { const c = L.chev; g.letterSpacing = '0px'; g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.8 * L.k; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(c.x + 3.2 * L.k, c.y + 3.6 * L.k); g.lineTo(c.x, c.y + 7.2 * L.k); g.stroke(); }
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, N.t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.generateMipmap(gl.TEXTURE_2D);
}
window.__num = async o => {   // places number (see the app's plugins/placesHome.js)
  const cur = window.__numS;
  if (!o || !o.parts || !o.parts.length) { if (cur) { cur.leaving = true; cur.next = null; } return null; }
  const same = cur && !cur.leaving && cur.o.label === o.label && cur.o.parts.length === o.parts.length && (cur.o.px ?? 168) === (o.px ?? 168)
    && cur.o.parts.every((p, i) => (p.u != null) === (o.parts[i].u != null) && (p.u == null || p.u === o.parts[i].u)) && cur.place === (state.at || 0);
  if (cur && !same) { cur.next = o; cur.leaving = true; return null; }   // the old one sinks first, then this one rises
  const ok = await numFaces();
  const at = (fixed && fixed.place != null ? fixed.place : state.at || 0) % PLACES.length, pl = PLACES[at], tx = ready(at);
  const k = Math.min(3, window.devicePixelRatio || 2), px = o.px ?? 168, uPx = Math.round(px * 0.17);
  const fN = (ok[0] ? 'AvenNum, ' : '200 ') + 'system-ui, sans-serif', fU = (ok[1] ? 'AvenUnit, ' : '') + 'system-ui, sans-serif', fL = (ok[2] ? 'AvenLabel, ' : '500 ') + 'system-ui, sans-serif';
  const cv = cur ? cur.cv : document.createElement('canvas'), g = cv.getContext('2d');
  const pad = 46 * k;   // room for the glow
  const fontN = (px * k) + 'px ' + fN, fontU = (uPx * k) + 'px ' + fU, fontL = (15.5 * k) + 'px ' + fL, lsN = -0.06 * px * k;
  g.font = fontN; g.letterSpacing = lsN + 'px';
  const nA = g.measureText('0123456789').actualBoundingBoxAscent;
  g.font = fontL; g.letterSpacing = '0px';
  const ml = o.label ? g.measureText(o.label) : null, lA = ml ? ml.actualBoundingBoxAscent : 0, lD = ml ? 4 * k : 0;
  const lGap = ml ? 14 * k : 0, top = pad + (ml ? lA + lD + lGap : 0);   // where the digits' top is
  const items = []; let x = pad;
  o.parts.forEach((p, i) => {
    if (p.t != null) {
      g.font = fontN; g.letterSpacing = lsN + 'px';
      const m = g.measureText(p.t);
      items.push({ i, big: true, text: p.t, font: fontN, ls: lsN, x, y: top + nA });
      x += m.width - lsN + 0.02 * px * k;   // the tracking after the last digit is not a gap
    } else {
      g.font = fontU; g.letterSpacing = '0px';
      const m = g.measureText(p.u);
      items.push({ i, big: false, text: p.u, font: fontU, ls: 0, x, y: top + 0.06 * px * k + m.actualBoundingBoxAscent });
      x += m.width + (i < o.parts.length - 1 ? 0.6 * uPx * k : 0);   // room before the next digits ("5 h 50")
    }
  });
  let chev = null, right = x;
  if (ml) {
    const lx = pad + 8 * k;
    items.push({ i: -1, big: false, text: o.label, font: fontL, ls: 0, x: lx, y: pad + lA });
    chev = { x: lx + ml.width + 7 * k, y: pad + lA - 8.4 * k };
    right = Math.max(right, chev.x + 6 * k);
  }
  const from = cur ? cur.o.parts.map(p => p.t ?? p.u) : null;
  if (!cur || from.every((t, i) => t === (o.parts[i].t ?? o.parts[i].u))) { cv.width = Math.ceil(right + pad); cv.height = Math.ceil(top + nA + pad); }
  else { cv.width = Math.max(cv.width, Math.ceil(right + pad)); }   // while rolling, never narrower than the old text
  const N = cur || { t: gl.createTexture(), cv, rise: { x: 0, v: 0 }, c: [1, 1, 1, 0], g: [0, 0, 0, 0], tc: INK_LIGHT.slice(), tg: GLOW_LIGHT.slice(), dark: null };
  N.o = o; N.place = state.at || 0; N.skyless = !!pl.skyless; N.leaving = false; N.next = null; N.op = o.op ?? 1;
  N.lay = { k, items, chev, top, nH: nA };
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, N.t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (from && from.some((t, i) => t !== (o.parts[i].t ?? o.parts[i].u))) N.roll = { t0: performance.now(), from };
  else { N.roll = null; numPaint(N, null, 1); }
  // canvas pixels to picture coordinates: the photo fills the screen's height at the place's zoom (and the breathing's
  // mean), centred across, zoomed about the horizon (the page's coverUV, and the same run backwards for the screen)
  const ia = tx ? tx.day.w / tx.day.h : 1440 / 3120, sa = innerWidth / innerHeight, Z = (pl.zoom || 1) * 1.0125, H = innerHeight * k * Z;
  const v = 1 / H, u = 1 / (H * ia), pan = pl.pan || [0, 0];
  const toPicX = sx => ((sx / innerWidth - 0.5) * sa / ia) / Z + 0.5 - pan[0];
  const toScrX = p => ((p + pan[0] - 0.5) * Z * ia / sa + 0.5) * innerWidth;
  const hz = pl.hz, toScrY = p => ((p + pan[1] - hz) * Z + hz) * innerHeight;
  const x0 = o.left != null ? toPicX(o.left - pad / k) : (o.x ?? 0.5 - pan[0]) - cv.width / 2 * u;
  const foot = (NUM_SKYLINE[pl.prefix] ?? pl.hz) + (o.sink ?? 0.18) * nA * v;   // sink: the share of the digits behind the land
  N.r = [x0, foot - (top + nA) * v, cv.width * u, cv.height * v];
  N.h = nA * v * 1.05; if (N.drop == null) N.drop = N.h; if (N.vis == null) N.vis = 0;
  N.gl = [Math.log2(Math.max(1, 22 * k)), 16 * k / cv.width, 16 * k / cv.height];
  const sx0 = toScrX(N.r[0] + pad * u), sx1 = toScrX(N.r[0] + N.r[2] - pad * u);
  const sy0 = toScrY(N.r[1] + pad * 0.6 * v), sy1 = toScrY(N.r[1] + N.r[3] - pad * v);
  N.scr = { x: sx0, y: sy0, w: sx1 - sx0, h: sy1 - sy0, lab: ml ? (lA + lD + lGap + pad * 0.4) / k : 0 };
  window.__numS = N;
  if (!cur) await numInk(N, true);
  numPost({ numRect: { x: sx0, y: sy0, w: sx1 - sx0, h: sy1 - sy0 }, fonts: ok });
  return { r: N.r, scr: N.scr, fonts: ok, dark: N.dark, light: N.light };
};
// The page's state lives inside its own closure, so the app reaches it through these. \`__scene\`: which place (by its
// prefix), which hour to draw (null = the real clock) and where on Earth its sun stands (lat, lon; the page's own
// default is Utrecht). \`__step\`: one place on or back (not during a flight); the
// choice is kept for the next start, as the page's own buttons keep it.
window.__scene = o => {
  if (o.place != null) { const i = PLACES.findIndex(p => p.prefix === o.place); if (i >= 0 && !state.fly) state.at = i; }
  if ('hour' in o) state.hourOverride = o.hour;
  if (o.lat != null && o.lon != null) { state.lat = o.lat; state.lon = o.lon; }   // his place on Earth, for the sun
  if (window.__numS) window.__numS.dark = null;   // a new scene: the ink is chosen afresh, not held by the old picture's margin
  return { at: state.at, place: PLACES[state.at || 0].name, prefix: PLACES[state.at || 0].prefix };
};
// \`__melt(ms)\`: a workout ended; the place melts to the next one of the journey in \`ms\` (the next place is loaded
// first, as for the page's own flight). Resolves false when a flight is already on its way or the place won't load.
window.__melt = async ms => {
  if (state.fly || flyPending) return false;
  const to = ((state.at || 0) + 1) % PLACES.length;
  state.sessions++; state.week++; setFar();
  flyPending = true;
  try { await Promise.all([want(to), progsWait(progFor(PLACES[to], false), progFor(PLACES[to]))]); } catch (e) { flyPending = false; return false; }
  flyPending = false;
  state.fly = { start: performance.now(), to, ms };
  state.pulseStart = performance.now() + ms * 0.85;
  state.clearUntil = performance.now() + 45000;   // after a workout the weather breaks for you
  try { localStorage.setItem('aven-journey3', JSON.stringify({ sessions: state.sessions, week: state.week, at: to })); } catch (e) {}
  return true;
};
window.__step = by => {
  if (state.fly) return;
  const n = PLACES.length; state.at = (((state.at || 0) + by) % n + n) % n;
  try { localStorage.setItem('aven-journey3', JSON.stringify({ sessions: state.sessions, week: state.week, at: state.at })); } catch (e) {}
};
// the frost under the horizon: from \`y\` (0 top .. 1 bottom of the screen) down; moves there on the calm spring
window.__frost = y => {
  const F = window.__frostS;
  if (y == null) { if (F) F.off = true; return; }
  if (F) { F.to = y; F.off = false; return; }
  window.__frostS = { s: { x: y, v: 0 }, to: y, on: { x: 0, v: 0 }, off: false, y, a: 0 };
};
`;

function patchPlaces(html) {
  for (const [k, a] of Object.entries(ANCHORS)) {
    const n = html.split(a).length - 1;
    if (n !== 1) throw new Error(`placesHome: anchor "${k}" found ${n} times (the Places page changed)`);
  }
  return html
    .replace(ANCHORS.uniforms, () => UNIFORMS + ANCHORS.uniforms)
    .replace(ANCHORS.post, () => POST + ANCHORS.post)
    .replace(ANCHORS.draw, () => DRAW)
    .replace(ANCHORS.mips, () => 'if (pl.wet || window.__frostS) { gl.activeTexture(gl.TEXTURE14);')
    .replace(ANCHORS.api, () => API + ANCHORS.api)
    // the home's melt (DESIGN.md 9.4): a "flight" given its own length in ms is only the melt, under the same sky and
    // light, with no climb, no push and no orbit; the page's own 4.5 s flight is unchanged
    .replace(ANCHORS.flyTime, () => 'fly = Math.min(1, (now - state.fly.start) / (state.fly.ms || FLIGHT_MS));')
    .replace(ANCHORS.melt, () => 'const meltOnly = !!(state.fly && state.fly.ms); ' +
      'const melt = B === A ? 0 : meltOnly ? fly * fly * (3 - 2 * fly) : Math.min(1, Math.max(0, (fly - 0.35) / 0.33));')
    .replace(ANCHORS.uFly, () => "f('uFly', meltOnly ? 0 : fly);")
    .replace(ANCHORS.orbit, () => 'const orbitAmt = meltOnly ? 0 : sm(-4, -6.5, sp.el) *');
}

module.exports = { patchPlaces };
