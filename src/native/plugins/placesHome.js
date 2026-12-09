// What the home asks of the Places page, added as a text patch when withPlaces copies the page into the app (the
// wallpaper's own folder is never changed). Three things, all inert until the app calls them:
//
// 1. Today's number inside the picture (docs/DESIGN.md 9.2): behind the land, in front of the sky. Drawn in the page's
//    finishing pass at the same line of sight as the picture (iA), so it stays locked to the skyline while the page
//    breathes (2.5 % zoom over about three minutes), drifts (up to 1.8 % across) and flies between places; a cut-out
//    laid over the page in the app slid off the skyline by tens of pixels. Where it shows: the place's sky mask (red
//    channel). In a place without a sky (the beech forest) it stands in front: its trunks would cut it apart.
//    It rises from behind the skyline, sinks back when it leaves and rolls only the digits that change (DESIGN.md 9.4).
//    It stays readable by DESIGN.md 9.6: the picture right around each digit and label word is read with the number
//    hidden, and the ink (solid navy or white) that needs the least veil is chosen; the veil is the place itself toned
//    under the strokes (lifted for navy, deepened for white), only where the ink still misses its aim. The land, the
//    weather's light and the place's colour reach it through the picture it stands in; its ink and veil go on after the
//    film grade, so they stay what the check measured (see INK).
// 2. The frost under the horizon (DESIGN.md 2): the picture melts into a blur that grows towards the bottom, live, from
//    the scene the page has just drawn (its own mip levels), so it never lags or slides like a blurred still would.
// 3. The melt after a workout (DESIGN.md 9.4): the next place opens out of this one in 1.5 s under the same sky and
//    light, instead of the page's own 4.5 s flight with its climb and push (`window.__melt(1500)`).
//
//   await window.__num({ parts: [{ t: '64' }, { u: 'kg' }], label: 'rows · target for 8 reps', px: 168, left: 16, fs: 1 })
//   window.__num(null)          // sinks it behind the skyline, then frees it
//   window.__frost(0.72)        // frost from 72 % of the screen's height down; window.__frost(null) takes it away
//
// Sizes are screen pixels (CSS), as on the phone: the number `px` tall in Geist ExtraLight with tracking -0.06 em, units
// at 17 % of it in Regular, top-aligned; the label 15.5 px Medium (times `fs`, the text size the phone asks for) above it
// with a small chevron. `left` is where the number starts (the label starts 8 px further in, in line with the home's
// text). `x` (0..1 across the picture) centres it instead. Its foot is sunk `sink` of the digits' height behind the
// place's skyline. The page posts { numRect } (the number and label on screen, for the tap) to the app after each change,
// and { numInk } when the ink switches.
'use strict';

const ANCHORS = {
  uniforms: 'uniform sampler2D uScene;',
  fc: 'vec2 fc = gl_FragCoord.xy;',
  post: '  col = weather(col, fc, iA, dA);',
  draw: '  use(PQ); gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.drawArrays(gl.TRIANGLES, 0, 3);',
  mips: 'if (pl.wet) { gl.activeTexture(gl.TEXTURE14);',
  api: 'window.__free = () => { fixed = null; };',
  flyTime: 'fly = Math.min(1, (now - state.fly.start) / FLIGHT_MS);',
  melt: 'const melt = B === A ? 0 : Math.min(1, Math.max(0, (fly - 0.35) / 0.33));',
  uFly: "f('uFly', fly);",
  orbit: 'const orbitAmt = sm(-4, -6.5, sp.el) *',
  ink: '  col += (h12(fc + fract(T) * 97.0) - 0.5) * (3.0 / 255.0);',
};

const UNIFORMS = `uniform sampler2D uNumT;          // places number: top half its text (alpha); bottom half per text pixel the glyph's id
                                   // (r, in steps of 8), the digits' veil (g) and the label's (b)
uniform vec4 uNumR;                // its rect in the picture: x, y, w, h
uniform vec4 uNum;                 // x opacity (0 = off), y 1 = the measuring pass (where the text is), z 1 = no sky
uniform vec4 uNumC;                // its ink, solid
uniform vec4 uNumV;                // its veil: x the digits' strength, y the label's, z 1 = navy ink (the veil lifts) or 0 = white (deepens)
uniform vec3 uMeas;                // the measuring passes: screen pixel = gl_FragCoord * (1 + z) + xy; all 0 on screen
uniform vec3 uFrost;               // frost: where it starts (0 top .. 1 bottom), how much (0 = off), device px per CSS px
vec3 numLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 numSrgb(vec3 l) { return mix(l * 12.92, 1.055 * pow(l, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, l)); }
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
  float numA = 0.0, numKd = 0.0, numKl = 0.0;   // places number: its ink's cover and its veils here, drawn at the end
  if (uNum.x > 0.0) {   // places number: behind the land, at this pixel's own line of sight into the picture
    // with nothing in front (no sky) it is read at the picture point without the depth's line of sight, so the trunks'
    // depth steps don't tear it apart
    vec2 nA = uNum.z > 0.5 ? coverUV(fc, uImgAspect, uHz, gZoom * uPZ.x) - uPZ.yz : iA;
    vec2 nt = (nA - uNumR.xy) / uNumR.zw;
    bool inR = nt.x > 0.0 && nt.y > 0.0 && nt.x < 1.0 && nt.y < 1.0;
    // a place with no sky (the beech forest) has trunks at every depth: they would cut the number and its label
    // apart, so there it stands in front, in the mist
    float open = !inR ? 0.0 : uNum.z > 0.5 ? 1.0 : smoothstep(0.35, 0.85, texture(uAM, iA).r);
    vec4 ax = vec4(0.0), av = vec4(0.0);
    if (inR) {
      ivec2 ts = textureSize(uNumT, 0); int th = ts.y / 2;
      ax = texelFetch(uNumT, clamp(ivec2(nt * vec2(ts.x, th)), ivec2(0), ivec2(ts.x - 1, th - 1)) + ivec2(0, th), 0);   // its glyph
      av = textureLod(uNumT, vec2(nt.x, 0.5 + 0.5 * nt.y), 0.0);   // the veils (g, b)
    }
    if (uNum.y > 0.5) {   // the measuring pass (DESIGN.md 9.6): not how the text looks, but where it is
      vec4 m = vec4(0.0);
      if (inR) m = vec4(step(0.5, open) * 0.6 + 0.39 * textureLod(uNumT, vec2(nt.x, 0.5 * nt.y), 0.0).a, ax.r, av.g, av.b);   // seen; text; glyph; veils
      o = m; return;
    }
    if (inR) {   // kept for the end of the pass (see INK)
      float w = open * uNum.x;
      numKd = uNumV.x * av.g * w; numKl = uNumV.y * av.b * w;
      numA = texture(uNumT, vec2(nt.x, 0.5 * nt.y)).a * uNumC.a * w;
    }
  }
`;

// The number's veil and ink go on last, after the weather and the film grade (only the grain comes after): drawn before
// them, the forest's mist turned white ink a grey of luminance 0.65, and the grade bent the veil away from what the check
// had worked out. So the inks are what DESIGN.md 9.6 says (solid navy and white), and the veil is what the check predicts.
const INK = `  if (numKd + numKl > 0.0) {   // the veil: the place itself toned in linear light, following the letters
    vec3 L = numLin(max(col, 0.0));
    if (uNumV.z > 0.5) { L += max(1.0 - L, 0.0) * 0.9 * numKd; L += max(1.0 - L, 0.0) * 0.9 * numKl; }   // navy: lifted
    else L *= (1.0 - numKd) * (1.0 - numKl);                                                               // white: deepened
    col = numSrgb(L);
  }
  col = mix(col, uNumC.rgb, numA);
`;

// Unit 11 holds the night plate, which only the scene pass reads; it is lent to the number for the finishing pass and
// given back right after, so no other sampler sees the change (WebGL 2 promises 16 units, and all 16 are taken).
// After the frame is drawn, the number is read when it is due (DESIGN.md 9.6), off screen: it never shows.
const DRAW = `  window.__homeTick && window.__homeTick();
  { const F = window.__frostS; gl.uniform3f('uFrost', F ? F.y : 1, F ? F.a : 0, window.devicePixelRatio || 1); }
  if (window.__numS && window.__numS.t && window.__numS.vis > 0.002) {
    const N = window.__numS;
    gl.uniform4f('uNumR', N.r[0], N.r[1] + N.drop, N.r[2], N.r[3]);
    gl.uniform4f('uNum', N.vis, 0, pl.skyless ? 1 : 0, 0);
    gl.uniform4f('uNumC', N.c[0], N.c[1], N.c[2], 1);
    gl.uniform4f('uNumV', N.v[0], N.v[1], N.ink === 'navy' ? 1 : 0, 0);
    gl.activeTexture(gl.TEXTURE11); var numPrev = gl.getParameter(gl.TEXTURE_BINDING_2D);
    gl.bindTexture(gl.TEXTURE_2D, N.t); gl.uniform1i('uNumT', 11);
    use(PQ); gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, numPrev);
  } else {
    gl.uniform4f('uNum', 0, 0, 0, 0);
    use(PQ); gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  { const N = window.__numS;
    if (N && N.t && !target && !melt && !N.leaving && !N.roll && !N.pend && performance.now() >= N.due) numRead(N, !N.ready); }`;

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
let numLast = 0;
gl.uniform3f('uMeas', 0, 0, 0);
// once a frame, before the finishing pass: the number's rise and sink, its veil, its rolling digits, and the frost
window.__homeTick = () => {
  const now = performance.now(), dt = Math.min(1 / 30, numLast ? (now - numLast) / 1000 : 0); numLast = now;
  const F = window.__frostS;
  if (F) { numSpring(F.s, F.to, dt); numSpring(F.on, F.off ? 0 : 1, dt); F.y = F.s.x; F.a = Math.min(1, Math.max(0, F.on.x)); if (F.off && F.on.x === 0) window.__frostS = null; }
  const N = window.__numS;
  if (!N) return;
  if (N.pend) numTake(N);
  numSpring(N.rise, N.leaving || !N.ready ? 0 : 1, dt);   // it rises once its ink is chosen
  N.vis = Math.max(0, Math.min(1, N.rise.x * 1.6)) * N.op;
  // fully down = its whole height lower, behind the land; where nothing stands in front (the forest) the climb would be
  // seen whole, so there it only settles the last few pixels as it fades in, like the line
  N.drop = (1 - N.rise.x) * N.h * (N.skyless ? 0.06 : 1);
  for (let i = 0; i < 2; i++) if (N.v[i] > N.vt[i]) N.v[i] = Math.max(N.vt[i], N.v[i] - N.vr[i] * dt);   // less veil eases away
  if (N.roll) {
    const p = Math.min(1, (now - N.roll.t0) / 380), e = 1 - Math.pow(1 - p, 3);
    numPaint(N, N.roll.from, e);
    if (p >= 1) { N.roll = null; N.due = 0; N.fast = now + 1500; }   // a new value: read at once
  }
  if (N.leaving && N.rise.x === 0) {
    gl.deleteTexture(N.t); window.__numS = null; numPost({ numRect: null });
    if (N.next) { const o = N.next; N.next = null; window.__num(o); }
  }
};

// ---- Readability (DESIGN.md 9.6) ----
// What is read: the picture with the number hidden, and where its strokes are (each digit, unit, decimal point and
// label word its own glyph), one cell per CSS pixel over the text's box, drawn off screen by the page's own finishing
// pass (so the weather and the grade are in it). For each glyph the cells within 3 px of its visible strokes count
// (never the hidden foot, the land or the margin). Within a glyph the worst 5 % decide; the weakest glyph decides for
// the whole. Contrast is WCAG's, in linear light. Each ink gets the least veil that reaches the aims (digits first, then
// the label on top), in steps of 0.02 up to 0.40; the ink that needs none wins, then the least in all, then the better
// raw contrast; one that only reaches the pass ranks below. The held ink stays while it reaches the aims with no more
// than 0.10 more veil than the other. A switch is a cut, its veil at strength at once; less veil eases away over 0.6 s.
const NUM_INK = { navy: [13 / 255, 26 / 255, 44 / 255], white: [1, 1, 1] };
const NUM_AIM = [3.3, 4.8], NUM_PASS = [3.0, 4.5], NUM_CAP = 0.40;
const numLin = v => (v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const NUM_LUT = Float32Array.from({ length: 256 }, (_, i) => numLin(i));
const NUM_INK_Y = { navy: 0.2126 * numLin(13) + 0.7152 * numLin(26) + 0.0722 * numLin(44), white: 1 };
let numFb = null, numPbo = null, numPboN = 0, numTmp = new Float32Array(4096);
// the text's box on screen (CSS px), with room for the drift and the 3 px around the strokes
function numBox(N) {
  const s = N.scr, m = 16, x0 = Math.max(0, Math.floor(s.x - m)), y0 = Math.max(0, Math.floor(s.y - m));
  return { x: x0, y: y0, w: Math.min(Math.floor(innerWidth), Math.ceil(s.x + s.w + m)) - x0, h: Math.min(Math.floor(innerHeight), Math.ceil(s.y + s.h + m)) - y0 };
}
function numFbo(w, h) {
  if (numFb && numFb.w === w && numFb.h === h) return numFb.fb;
  if (!numFb) numFb = { fb: gl.createFramebuffer(), rb: gl.createRenderbuffer() };
  gl.bindRenderbuffer(gl.RENDERBUFFER, numFb.rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, w, h);
  gl.bindFramebuffer(gl.FRAMEBUFFER, numFb.fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, numFb.rb);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  numFb.w = w; numFb.h = h; return numFb.fb;
}
// The off-screen passes over box B: 0 the picture with the number hidden, 1 where the text is, 2 as shown. Each is read
// into out[j] at once (sync), or into the bound pixel buffer, to be taken later without waiting on the GPU.
function numPasses(N, B, modes, out) {
  const k = canvas.width / innerWidth, fb = numFbo(B.w, B.h);
  gl.activeTexture(gl.TEXTURE11); const prev = gl.getParameter(gl.TEXTURE_BINDING_2D);
  gl.bindTexture(gl.TEXTURE_2D, N.t); gl.uniform1i('uNumT', 11);
  gl.uniform3f('uMeas', B.x * k, canvas.height - (B.y + B.h) * k, k - 1);
  gl.uniform4f('uNumR', N.r[0], N.r[1], N.r[2], N.r[3]);   // where it rests: a read during the rise is for the risen number
  gl.uniform4f('uNumC', N.c[0], N.c[1], N.c[2], 1);
  gl.uniform4f('uNumV', N.v[0], N.v[1], N.ink === 'navy' ? 1 : 0, 0);
  modes.forEach((m, j) => {
    gl.uniform4f('uNum', m === 0 ? 0 : 1, m === 1 ? 1 : 0, N.skyless ? 1 : 0, 0);
    use(PQ); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, B.w, B.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (out) gl.readPixels(0, 0, B.w, B.h, gl.RGBA, gl.UNSIGNED_BYTE, out[j]);
    else gl.readPixels(0, 0, B.w, B.h, gl.RGBA, gl.UNSIGNED_BYTE, j * B.w * B.h * 4);
  });
  gl.uniform3f('uMeas', 0, 0, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
  gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, prev);
}
function numRead(N, sync) {
  const B = numBox(N); if (B.w < 8 || B.h < 8) return;
  const sz = B.w * B.h * 4;
  if (sync) {   // the first read, before the number rises: it may wait for the GPU, nothing is moving yet
    const pic = new Uint8Array(sz), msk = new Uint8Array(sz);
    numPasses(N, B, [0, 1], [pic, msk]);
    numApply(N, numChoose(numCells(pic, msk, B.w, B.h), N.free ? null : N.ink));
    return;
  }
  if (!numPbo) numPbo = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, numPbo);
  if (numPboN < 2 * sz) { numPboN = 2 * sz; gl.bufferData(gl.PIXEL_PACK_BUFFER, numPboN, gl.STREAM_READ); }
  numPasses(N, B, [0, 1], null);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  N.pend = { fence: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), B, layN: N.layN }; gl.flush();
}
function numTake(N) {   // a read is on its way: taken only once the GPU has finished it, never waited for
  const P = N.pend, st = gl.clientWaitSync(P.fence, 0, 0);
  if (st === gl.TIMEOUT_EXPIRED) return;
  gl.deleteSync(P.fence); N.pend = null;
  if (st === gl.WAIT_FAILED || P.layN !== N.layN) { N.due = 0; return; }
  const t0 = performance.now(), sz = P.B.w * P.B.h * 4, buf = new Uint8Array(2 * sz);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, numPbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, buf); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  numApply(N, numChoose(numCells(buf.subarray(0, sz), buf.subarray(sz), P.B.w, P.B.h), N.free ? null : N.ink));
  N.read.ms = +(performance.now() - t0).toFixed(1);   // the main thread's share of one read
}
// grows a 0/1 mask by r cells (a square, as the check's MaxFilter)
function numDil(m, w, h, r) {
  const t = new Uint8Array(m.length), o = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) { const b = y * w; for (let x = 0; x < w; x++) if (m[b + x]) { const e = Math.min(w - 1, x + r); for (let i = Math.max(0, x - r); i <= e; i++) t[b + i] = 1; } }
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) if (t[y * w + x]) { const e = Math.min(h - 1, y + r); for (let j = Math.max(0, y - r); j <= e; j++) o[j * w + x] = 1; }
  return o;
}
const numLum = (px, n) => { const Y = new Float32Array(n); for (let i = 0; i < n; i++) { const j = i * 4; Y[i] = 0.2126 * NUM_LUT[px[j]] + 0.7152 * NUM_LUT[px[j + 1]] + 0.0722 * NUM_LUT[px[j + 2]]; } return Y; };
// the cells of each glyph: within 3 px of its visible strokes, not on a stroke, above the land
function numCells(pic, msk, w, h) {
  const n = w * h, Y = numLum(pic, n), cov = new Float32Array(n), op = new Uint8Array(n), vd = new Float32Array(n), vl = new Float32Array(n);
  const sD = new Uint8Array(n), sL = new Uint8Array(n), span = new Map(), ink = [];
  for (let i = 0; i < n; i++) {
    const j = i * 4, R = msk[j], o = R >= 126 ? 1 : 0, c = (R - 153 * o) / 99.45, g = Math.round(msk[j + 1] / 8);
    cov[i] = c; op[i] = o; vd[i] = msk[j + 2] / 255; vl[i] = msk[j + 3] / 255;
    if (o && c > 0.35 && g) {
      (g < 16 ? sD : sL)[i] = 1; if (g < 16 && c > 0.9) ink.push(i);
      const x = i % w, s = span.get(g); if (!s) span.set(g, [x, x]); else { if (x < s[0]) s[0] = x; if (x > s[1]) s[1] = x; }
    }
  }
  const rD = numDil(sD, w, h, 3), rL = numDil(sL, w, h, 3);
  const list = [...span].map(([g, s]) => ({ id: g, grp: g < 16 ? 0 : 1, a: s[0] - 3, b: s[1] + 3, ix: [] }));
  for (let i = 0; i < n; i++) {
    if (cov[i] >= 0.1 || !op[i] || !(rD[i] || rL[i])) continue;
    const x = i % w;
    for (const G of list) if ((G.grp ? rL[i] : rD[i]) && x >= G.a && x <= G.b) G.ix.push(i);
  }
  return { Y, vd, vl, w, ink, cov, seen: [...span.keys()], glyphs: list.filter(G => G.ix.length >= 8).map(G => ({ id: G.id, grp: G.grp, ix: Int32Array.from(G.ix) })) };
}
// one cell's luminance under a veil of strength sn (digits) and sl (label)
const numVy = (C, i, navy, sn, sl) => {
  let y = C.Y[i]; const kd = sn * C.vd[i], kl = sl * C.vl[i];
  if (navy) { y += (1 - y) * 0.9 * kd; y += (1 - y) * 0.9 * kl; } else y *= (1 - kd) * (1 - kl);
  return y;
};
const numCr = (navy, y, inkY) => navy ? (y + 0.05) / ((inkY ?? NUM_INK_Y.navy) + 0.05) : ((inkY ?? 1) + 0.05) / (y + 0.05);
// the k-th smallest of a[0..n) (Hoare's selection; reorders a)
function numKth(a, n, k) {
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const p = a[(lo + hi) >> 1]; let i = lo, j = hi;
    while (i <= j) { while (a[i] < p) i++; while (a[j] > p) j--; if (i <= j) { const t = a[i]; a[i] = a[j]; a[j] = t; i++; j--; } }
    if (k <= j) hi = j; else if (k >= i) lo = i; else return a[k];
  }
  return a[k];
}
// the weakest glyph of a group (0 digits, 1 label) and its contrast; Ya and inkY: as drawn, instead of predicted
function numGrp(C, grp, navy, sn, sl, Ya, inkY) {
  let c = Infinity, at = 0;
  for (const G of C.glyphs) {
    if (G.grp !== grp) continue;
    if (numTmp.length < G.ix.length) numTmp = new Float32Array(G.ix.length * 2);
    let n = 0;   // as drawn, a cell the ink's edge reaches (cover 0.01 to 0.1) would count the ink as background
    for (const i of G.ix) if (!Ya) numTmp[n++] = numVy(C, i, navy, sn, sl); else if (C.cov[i] < 0.01) numTmp[n++] = Ya[i];
    if (n < 8) continue;
    const q = numKth(numTmp, n, navy ? Math.floor(0.05 * (n - 1)) : Math.ceil(0.95 * (n - 1)));
    const r = numCr(navy, q, inkY);
    if (r < c) { c = r; at = G.id; }
  }
  return { c, at };
}
function numFit(C, navy) {
  // the least strength (steps of 0.02) that reaches the aim (2), else the most veil and whether that passes (1) or not (0);
  // more veil never lowers the contrast, so it is found by halving
  const step = (grp, sn) => {
    const c = s => grp ? numGrp(C, 1, navy, sn, s / 50).c : numGrp(C, 0, navy, s / 50, 0).c;
    if (c(0) >= NUM_AIM[grp]) return [0, 2];
    const top = c(20);
    if (top < NUM_AIM[grp]) return [NUM_CAP, top >= NUM_PASS[grp] ? 1 : 0];
    let lo = 0, hi = 20;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c(m) >= NUM_AIM[grp]) hi = m; else lo = m; }
    return [hi / 50, 2];
  };
  // then no short run under the pass (point 7): more veil if more veil clears it, else the run stands and the ink only
  // ranks as passing
  const clear = (grp, sn, sl, set) => {
    if (!numRuns(C, navy, sn, sl, grp).length) return [grp ? sl : sn, true];
    if (numRuns(C, navy, grp ? sn : NUM_CAP, grp ? NUM_CAP : 0, grp).length) return [grp ? sl : sn, false];
    for (let v = Math.round((grp ? sl : sn) * 50) + 1; v <= 20; v++) if (!numRuns(C, navy, grp ? sn : v / 50, grp ? v / 50 : 0, grp).length) return [v / 50, true];
    return [NUM_CAP, true];
  };
  let [sn, ld] = step(0, 0), okD; [sn, okD] = clear(0, sn, 0);
  let [sl, ll] = step(1, sn), okL; [sl, okL] = clear(1, sn, sl);
  const d = numGrp(C, 0, navy, sn, sl), l = numGrp(C, 1, navy, sn, sl);
  const score = Math.min(numGrp(C, 0, navy, 0, 0).c / 3, numGrp(C, 1, navy, 0, 0).c / 4.5);
  return { navy, sn, sl, tot: Math.round((sn + sl) * 50) / 50, lvl: Math.min(ld, ll, okD && okL ? 2 : 1), d, l, score };
}
function numChoose(C, held) {
  const F = [numFit(C, true), numFit(C, false)];
  const key = f => [-f.lvl, f.tot > 0 ? 1 : 0, f.tot, -f.score];
  const cmp = (a, b) => { const x = key(a), y = key(b); for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
  let best = F.slice().sort(cmp)[0];
  const h = held == null ? null : F.find(f => (f.navy ? 'navy' : 'white') === held);
  if (h && h !== best && h.lvl === 2 && best.lvl === 2 && h.tot <= best.tot + 0.10 + 1e-6) best = h;   // no flip for a cloud
  return { best, F, C };
}
function numApply(N, R) {
  const f = R.best, ink = f.navy ? 'navy' : 'white', now = performance.now();
  if (ink !== N.ink) {   // a cut, with its veil at strength at once (a crossfade would pass through grey)
    N.ink = ink; N.c = NUM_INK[ink].slice(); N.v = [f.sn, f.sl]; N.vt = N.v.slice(); N.vr = [0, 0];
    numPost({ numInk: f.navy ? 'dark' : 'light' });
  } else {
    N.vt = [f.sn, f.sl];
    for (let i = 0; i < 2; i++) { if (N.vt[i] >= N.v[i]) N.v[i] = N.vt[i]; else N.vr[i] = (N.v[i] - N.vt[i]) / 0.6; }
  }
  const g = id => (N.gn && N.gn[id]) || '';
  const r = x => +x.toFixed(2);
  N.read = { ink, veil: [f.sn, f.sl], lvl: f.lvl, digits: r(f.d.c), label: r(f.l.c), glyph: g(f.d.at), word: g(f.l.at),
    raw: R.F.map(x => [x.navy ? 'navy' : 'white', r(numGrp(R.C, 0, x.navy, 0, 0).c), r(numGrp(R.C, 1, x.navy, 0, 0).c)]) };
  N.ready = true; N.free = false;
  // once a second while the place is still, four times while it drifts (and just after a change)
  const d = UV.get('uDrift'), dv = d ? d[1] : [0, 0], mv = N.dLast ? Math.abs(dv[0] - N.dLast[0]) + Math.abs(dv[1] - N.dLast[1]) : 0;
  N.dLast = dv.slice(); N.due = now + (mv > 0.0002 || now < (N.fast || 0) ? 250 : 1000);
}
// short runs (DESIGN.md 9.6 point 7): a stretch of a stroke, about a stroke width long, whose own background (the
// median of its tile, so one star does not count) is under
// the pass, which the worst 5 % of a whole glyph can hide
function numRuns(C, navy, sn, sl, grp) {
  const out = [];
  for (const G of C.glyphs) {
    if (grp != null && G.grp !== grp) continue;
    const T = G.grp ? 3 : 8, tiles = new Map();
    for (const i of G.ix) { const key = ((i % C.w) / T | 0) * 65536 + ((i / C.w | 0) / T | 0); let a = tiles.get(key); if (!a) tiles.set(key, a = []); a.push(numVy(C, i, navy, sn, sl)); }
    for (const a of tiles.values()) {
      if (a.length < 2 * T) continue;
      a.sort((p, q) => p - q);
      if (numCr(navy, a[a.length >> 1]) < NUM_PASS[G.grp]) out.push(G.id);
    }
  }
  return out;
}
// Paints the laid-out text into the top half of the texture. \`from\` is the previous text of each part while rolling,
// \`e\` how far the roll is (0..1): only the digits that changed move, inside the digits' own band.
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
  if (L.chev) numChev(g, L, 0, 'rgba(255,255,255,.8)');
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, N.t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv);
}
function numChev(g, L, grow, style) {
  const c = L.chev, s = L.fs * L.k;
  g.letterSpacing = '0px'; g.strokeStyle = style; g.lineWidth = 1.8 * s + 2 * grow; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(c.x + 3.2 * s, c.y + 3.6 * s); g.lineTo(c.x, c.y + 7.2 * s); g.stroke();
}
// The bottom half: each glyph's id where its strokes are (a little grown, so the nearest texel of a stroke has it), and
// the two veils: the strokes grown 9 px and blurred 9 px for the digits, grown 5 px and blurred 4 px for the label.
function numAux(N) {
  const cv = N.cv, W = cv.width, H = cv.height, L = N.lay, k = L.k;
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  if (!N.ac || N.ac.width !== W || N.ac.height !== H) { N.ac = mk(); N.gc = mk(); }
  const a = N.ac.getContext('2d', { willReadFrequently: true }), g = N.gc.getContext('2d');
  const grown = (items, r, chev) => {
    g.clearRect(0, 0, W, H); g.fillStyle = g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineWidth = 2 * r * k;
    for (const it of items) { g.font = it.font; g.letterSpacing = it.ls + 'px'; g.strokeText(it.text, it.x, it.y); g.fillText(it.text, it.x, it.y); }
    if (chev && L.chev) numChev(g, L, r * k, '#fff');
  };
  const veil = (r, s) => { a.clearRect(0, 0, W, H); a.filter = 'blur(' + (s * k) + 'px)'; a.drawImage(N.gc, 0, 0); a.filter = 'none'; return a.getImageData(0, 0, W, H).data; };
  const dig = L.items.filter(it => it.i >= 0), lab = L.items.filter(it => it.i < 0);
  grown(dig, 9, false); const vD = veil(9, 9);
  grown(lab, 5, true); const vL = veil(5, 4);
  // ids: every digit and unit its own glyph (1..14), a decimal point 15, every label word (16..30)
  a.clearRect(0, 0, W, H); a.lineJoin = 'round'; a.lineWidth = 1.5 * k; N.gn = {};
  let idD = 1, idL = 16;
  const put = (text, font, ls, x, y, id) => { a.font = font; a.letterSpacing = ls + 'px'; a.fillStyle = a.strokeStyle = 'rgb(' + id * 8 + ',0,0)'; a.strokeText(text, x, y); a.fillText(text, x, y); N.gn[id] = text; };
  for (const it of dig) {
    if (!it.big) { put(it.text, it.font, 0, it.x, it.y, Math.min(14, idD++)); continue; }
    a.font = it.font; a.letterSpacing = it.ls + 'px'; let x = it.x;
    for (const ch of it.text) {
      const w = a.measureText(ch).width, dot = ch === '.' || ch === ',';
      put(ch, it.font, it.ls, x, it.y, dot ? 15 : Math.min(14, idD++));
      x += w;
    }
  }
  for (const it of lab) {
    a.font = it.font; a.letterSpacing = '0px'; let i = 0;
    for (const word of it.text.split(' ')) {
      const x = it.x + a.measureText(it.text.slice(0, i)).width; i += word.length + 1;
      if (word && word !== '·') put(word, it.font, 0, x, it.y, Math.min(30, idL++));
    }
  }
  const ids = a.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4);
  for (let i = 0; i < out.length; i += 4) { out[i] = ids[i + 3] ? ids[i] : 0; out[i + 1] = vD[i + 3]; out[i + 2] = vL[i + 3]; }
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, N.t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, H, W, H, gl.RGBA, gl.UNSIGNED_BYTE, out);
}
// where each part of the text goes, at digits \`px\` and label scale \`fs\` (canvas pixels, \`k\` per CSS pixel)
function numPlace(o, g, k, pad, px, fs, fN, fU, fL) {
  const uPx = Math.round(px * 0.17);
  const fontN = (px * k) + 'px ' + fN, fontU = (uPx * k) + 'px ' + fU, fontL = (15.5 * fs * k) + 'px ' + fL, lsN = -0.06 * px * k;
  g.font = fontN; g.letterSpacing = lsN + 'px';
  const nA = g.measureText('0123456789').actualBoundingBoxAscent;
  g.font = fontL; g.letterSpacing = '0px';
  const ml = o.label ? g.measureText(o.label) : null, lA = ml ? ml.actualBoundingBoxAscent : 0, lD = ml ? 4 * fs * k : 0;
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
  let chev = null;
  if (ml) {
    const lx = pad + 8 * k;
    items.push({ i: -1, big: false, text: o.label, font: fontL, ls: 0, x: lx, y: pad + lA });
    chev = { x: lx + ml.width + 7 * fs * k, y: pad + lA - 8.4 * fs * k };
  }
  return { items, chev, top, nA, ml, lA, lD, lGap, x };
}
// Lays the text out (fonts loaded), sizes its texture, and places it in the picture. \`cur\`: the number already shown,
// whose changed digits will roll.
function numLayout(o, cur, ok, pl, tx) {
  const k = Math.min(3, window.devicePixelRatio || 2);
  const fN = (ok[0] ? 'AvenNum, ' : '200 ') + 'system-ui, sans-serif', fU = (ok[1] ? 'AvenUnit, ' : '') + 'system-ui, sans-serif', fL = (ok[2] ? 'AvenLabel, ' : '500 ') + 'system-ui, sans-serif';
  const cv = cur ? cur.cv : document.createElement('canvas'), g = cv.getContext('2d');
  const pad = 46 * k;   // room for the veil
  // the digits at \`px\` and the label at \`fs\`, each a size down if it would run past the screen's right margin (16 px)
  const avail = (innerWidth - (o.left ?? 16) - 16) * k;
  let px = o.px ?? 168, fs = o.fs ?? 1, L;
  for (let pass = 0; pass < 3; pass++) {
    L = numPlace(o, g, k, pad, px, fs, fN, fU, fL);
    const wN = L.x - pad, wL = L.chev ? L.chev.x + 6 * fs * k - pad : 0;
    if (wN <= avail + 1 && wL <= avail + 1) break;
    if (wN > avail) px = Math.floor(px * avail / wN * 0.99);
    if (wL > avail) fs = fs * avail / wL * 0.99;
  }
  const { items, chev, top, nA, ml, lA, lD, lGap } = L, right = Math.max(L.x, chev ? chev.x + 6 * fs * k : 0);
  const from = cur ? cur.o.parts.map(p => p.t ?? p.u) : null;
  const rolls = from && from.some((t, i) => t !== (o.parts[i].t ?? o.parts[i].u));
  if (!rolls) { cv.width = Math.ceil(right + pad); cv.height = Math.ceil(top + nA + pad); }
  else { cv.width = Math.max(cv.width, Math.ceil(right + pad)); }   // while rolling, never narrower than the old text
  const N = cur || { t: gl.createTexture(), cv, rise: { x: 0, v: 0 }, c: NUM_INK.white.slice(), ink: null, v: [0, 0], vt: [0, 0], vr: [0, 0], ready: false, layN: 0 };
  N.o = o; N.skyless = !!pl.skyless; N.leaving = false; N.next = null; N.op = o.op ?? 1;
  N.lay = { k, fs, px, items, chev, top, nH: nA };
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, N.t);
  if (N.tw !== cv.width || N.th !== cv.height) {   // the text above, its ids and veils below
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cv.width, cv.height * 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    N.tw = cv.width; N.th = cv.height;
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  numAux(N);
  if (rolls) N.roll = { t0: performance.now(), from };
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
  N.toScr = () => {
    const sx0 = toScrX(N.r[0] + pad * u), sx1 = toScrX(N.r[0] + N.r[2] - pad * u);
    const sy0 = toScrY(N.r[1] + pad * 0.6 * v), sy1 = toScrY(N.r[1] + N.r[3] - pad * v);
    N.scr = { x: sx0, y: sy0, w: sx1 - sx0, h: sy1 - sy0, lab: ml ? (lA + lD + lGap + pad * 0.4) / k : 0 };
  };
  N.toScr(); N.px1 = k * v; N.liftMax = 0.6 * nA / k;   // a CSS pixel up, in the picture; the most it may rise
  N.layN++; N.due = 0; N.fast = performance.now() + 1500; N.pend = null;   // a new layout: read at once
  return N;
}
// A decimal point must show (DESIGN.md 9.6 point 1): sunk with the digits' foot it hid behind the land and "102.5" read
// "1025". So a number with one rises by the least whole CSS pixels that show the point and the 3 px around it above the
// land, and 3 more for the drift, at most 0.6 of the digits' height. Read once, at layout, with the measuring pass.
function numDotShown(N) {
  N.toScr();
  const B = numBox(N), n = B.w * B.h, msk = new Uint8Array(n * 4);
  numPasses(N, B, [1], [msk]);
  const dot = new Uint8Array(n), cov = new Float32Array(n); let seen = 0, all = 0;
  for (let i = 0; i < n; i++) {
    const R = msk[i * 4], o = R >= 126 ? 1 : 0, c = (R - 153 * o) / 99.45; cov[i] = c;
    if (c > 0.35 && Math.round(msk[i * 4 + 1] / 8) === 15) { dot[i] = 1; all++; seen += o; }
  }
  if (!all || seen < all) return false;
  const near = numDil(dot, B.w, B.h, 3); let rn = 0, ro = 0;
  for (let i = 0; i < n; i++) if (near[i] && cov[i] < 0.1) { rn++; if (msk[i * 4] >= 126) ro++; }
  return ro >= 0.98 * rn;
}
function numLift(N) {
  const base = N.r[1]; N.lift = 0;
  if (!Object.values(N.gn).some(t => t === '.' || t === ',')) return;
  const at = l => { N.r[1] = base - l * N.px1; return numDotShown(N); };
  let lo = 0, hi = Math.ceil(N.liftMax);
  if (at(0)) { N.lift = 0; }
  else if (!at(hi)) { N.lift = hi; }
  else { while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at(m)) hi = m; else lo = m; } N.lift = Math.min(Math.ceil(N.liftMax), hi + 3); }
  N.r[1] = base - N.lift * N.px1; N.toScr();
}
window.__num = async o => {   // places number (see the app's plugins/placesHome.js)
  const cur = window.__numS;
  if (!o || !o.parts || !o.parts.length) { if (cur) { cur.leaving = true; cur.next = null; } return null; }
  const same = cur && !cur.leaving && cur.o.label === o.label && cur.o.parts.length === o.parts.length && (cur.o.px ?? 168) === (o.px ?? 168)
    && (cur.o.fs ?? 1) === (o.fs ?? 1)
    && cur.o.parts.every((p, i) => (p.u != null) === (o.parts[i].u != null) && (p.u == null || p.u === o.parts[i].u)) && cur.place === (state.at || 0);
  if (cur && !same) { cur.next = o; cur.leaving = true; return null; }   // the old one sinks first, then this one rises
  const ok = await numFaces();
  const at = (fixed && fixed.place != null ? fixed.place : state.at || 0) % PLACES.length;
  const N = numLayout(o, cur, ok, PLACES[at], ready(at));
  numLift(N);
  N.place = state.at || 0;
  window.__numS = N;
  const s = N.scr;
  numPost({ numRect: { x: s.x, y: s.y, w: s.w, h: s.h }, fonts: ok });
  return { r: N.r, scr: N.scr, fonts: ok };
};
// Test only (the DESIGN.md 9.6 check): after window.__set(...) has drawn a still frame, lays out each number as the home
// would and reads it as the home does. Per number: the ink, its veil, the contrast predicted and as drawn (the ink's own
// luminance taken off its strokes), the weakest glyph and word, the short runs, and both inks' raw contrast.
window.__numCheck = async specs => {
  const ok = await numFaces(), at = (fixed && fixed.place != null ? fixed.place : state.at || 0) % PLACES.length, out = [];
  for (const o of specs) {
    const N = numLayout(o, null, ok, PLACES[at], ready(at));
    numLift(N);
    const B = numBox(N), n = B.w * B.h, sz = n * 4, pic = new Uint8Array(sz), msk = new Uint8Array(sz), act = new Uint8Array(sz);
    numPasses(N, B, [0, 1], [pic, msk]);
    const R = numChoose(numCells(pic, msk, B.w, B.h), null), f = R.best, C = R.C;
    N.ink = f.navy ? 'navy' : 'white'; N.c = NUM_INK[N.ink].slice(); N.v = [f.sn, f.sl];
    numPasses(N, B, [2], [act]);
    const Ya = numLum(act, n), ys = C.ink.map(i => Ya[i]).sort((p, q) => p - q), inkY = ys.length ? ys[ys.length >> 1] : NUM_INK_Y[N.ink];
    const dA = numGrp(C, 0, f.navy, 0, 0, Ya, inkY), lA = numGrp(C, 1, f.navy, 0, 0, Ya, inkY);
    const lab = C.glyphs.filter(G => G.grp === 1).flatMap(G => [...G.ix].map(i => C.Y[i]));
    const mean = lab.reduce((p, q) => p + q, 0) / (lab.length || 1), sd = Math.sqrt(lab.reduce((p, q) => p + (q - mean) * (q - mean), 0) / (lab.length || 1));
    const g = id => N.gn[id] || '', r = x => +x.toFixed(2);
    out.push({ ink: N.ink, veil: [f.sn, f.sl], lvl: f.lvl, digits: r(f.d.c), label: r(f.l.c), glyph: g(f.d.at), word: g(f.l.at),
      lift: N.lift, hidden: Object.keys(N.gn).map(Number).filter(id => !C.seen.includes(id)).map(g), drawn: [r(dA.c), r(lA.c)], drawnAt: [g(dA.at), g(lA.at)], inkY: +inkY.toFixed(4), runs: numRuns(C, f.navy, f.sn, f.sl).map(g), labelSd: +sd.toFixed(4),
      raw: R.F.map(x => [x.navy ? 'navy' : 'white', r(numGrp(C, 0, x.navy, 0, 0).c), r(numGrp(C, 1, x.navy, 0, 0).c), x.sn, x.sl, x.lvl]) });
    gl.deleteTexture(N.t);
  }
  return out;
};
// The page's state lives inside its own closure, so the app reaches it through these. \`__scene\`: which place (by its
// prefix), which hour to draw (null = the real clock) and where on Earth its sun stands (lat, lon; the page's own
// default is Utrecht). \`__step\`: one place on or back (not during a flight); the
// choice is kept for the next start, as the page's own buttons keep it.
window.__scene = o => {
  if (o.place != null) { const i = PLACES.findIndex(p => p.prefix === o.place); if (i >= 0 && !state.fly) state.at = i; }
  if ('hour' in o) state.hourOverride = o.hour;
  if (o.lat != null && o.lon != null) { state.lat = o.lat; state.lon = o.lon; }   // his place on Earth, for the sun
  const N = window.__numS;
  if (N) { N.free = true; N.due = 0; N.fast = performance.now() + 1500; }   // a new scene: read at once, the ink chosen afresh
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
    // the measuring passes draw the text's box at one cell per CSS pixel into a small buffer: each cell is told which
    // screen pixel it stands for; on screen (uMeas all 0) nothing changes
    .replace(ANCHORS.fc, () => 'vec2 fc = gl_FragCoord.xy * (1.0 + uMeas.z) + uMeas.xy;')
    .replace(ANCHORS.post, () => POST + ANCHORS.post)
    .replace(ANCHORS.ink, () => INK + ANCHORS.ink)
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
