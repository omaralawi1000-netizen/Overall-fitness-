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
//    hidden, and one solid ink for both is chosen (navy digits under a deeper navy label, or white; a split only when
//    neither passes); a glyph whose ink still misses its aim gets its own veil, the place itself toned under its strokes
//    (lifted for navy, deepened for white). The page keeps its stars, moon and moving lights clear of the text, and the
//    number lifts where the land would hide too much of a glyph. The land, the weather's light and the place's colour
//    reach it through the picture it stands in; its ink and veil go on after the film grade, so they stay what the check
//    measured (see INK).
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
  // the page's small lights, kept clear of the number (DESIGN.md 9.6 point 5)
  keep: 'vec3 starCol(float bv) {',
  stars: '    vec3 st = realStars(p, sd, mlim, fP) * gStarK * skyK * airK;',
  meteor: 'float sky = meteorAt((iA - A) * px, t, sd) * smoothstep(0.3, 0.7, m.r);',
  train: '  float gh = length((p - hp) * asp), gt = length((p - tp) * asp);',
  trainHead: '* (0.12 + 0.9 * dusk)',
  trainTail: '0.6 * (0.1 + 0.9 * dusk);',
  lampF: 'lampF * (0.5 + 0.5 * dusk)',
  lampR: 'lampR * (0.35 + 0.65 * dusk)',
  moonX: 'const mx = 0.5 + P.lit * Math.abs(mp.az - 180) / 110;',
  moonR: '    const R = 0.0118 / P.zoom;',
  motes: '  return col + lc * a * uMote.y * band * lit;',
  out: '  o = vec4(col, 1.0);\n#endif',
  gaps: '  if (gap < 250) {',
  wantNext: '  want(atNow).catch(() => {}); want(dest).catch(() => {});',
  keepNext: '  if (!state.fly) keepOnly([atNow, dest, drawnAt]);',
  upload: '      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);',
  mwStart: "  loadTex('sky_mw_eq.jpg', 'linear').then(t => { mwTex = t; }, () => {}); ",
  mwSet: "  if (!mwTex) { try { mwTex = await loadTex('sky_mw_eq.jpg', 'linear'); } catch (e) {} }",
  mwShow: "f('uMW', mwTex && !P.cityGlow ? (",
  sunEl: '  inkSunEl = sp.el;',
  drew: '  if (drew && !window.__tFirst) {',
  moment: '  EVP = P.prefix; EVU = [M[0], (now - evNow.t0) / 1000, evNow.a, evNow.b];',
  vars: 'let orbitTex = null; let fixed = null;',
};

const UNIFORMS = `uniform sampler2D uNumT;          // places number, three bands: its text (alpha); per text pixel the glyph's id (r, in
                                   // steps of 8); the veils at a texel per CSS px, each glyph's own strength in them (16 bits:
                                   // g and a the digits', b and r the label's)
uniform vec4 uNumR;                // its rect in the picture: x, y, w, h
uniform vec4 uNum;                 // x opacity (0 = off), y the measuring passes (1 where the text is, 2 the veils), z 1 = no sky
uniform vec4 uNumB;                // the bands: x the text's share of the height, y and z the veils' share across and up
uniform vec2 uNumM;                // the text's size in CSS px
uniform vec4 uNumC;                // the digits' ink, solid
uniform vec4 uNumL;                // the label's ink, solid
uniform vec4 uNumV;                // x 1 = the digits' ink is dark (their veil lifts the place) or 0 = white (deepens), y the label's
uniform vec4 uNumK;                // the page's small lights keep out of this rect (picture x0, y0, x1, y1)
uniform vec2 uNumKa;               // x 1 = they do, y how far they fade back in (picture heights)
uniform vec4 uNumMist;             // the place's own mist or horizon haze (DESIGN.md 9.6 point 6): its colour (linear), strength
uniform vec3 uNumMY;               // device px from the top: the mist's full band (top, foot) and its ease (unused by the haze)
uniform vec2 uNumMH;               // x 1 = haze (it fades out along the far land, ending at depth y), 0 = mist
uniform float uNumDA;              // 1 in the measuring pass of the picture: its alpha carries the depth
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
  float numA = 0.0, numKd = 0.0, numKl = 0.0, numL = 0.0;   // places number: its ink's cover, its veils and its label's ink here, drawn at the end
  if (uNum.x > 0.0) {   // places number: behind the land, at this pixel's own line of sight into the picture
    // with nothing in front (no sky) it is read at the picture point without the depth's line of sight, so the trunks'
    // depth steps don't tear it apart
    vec2 nA = uNum.z > 0.5 ? coverUV(fc, uImgAspect, uHz, gZoom * uPZ.x) - uPZ.yz : iA;
    vec2 nt = (nA - uNumR.xy) / uNumR.zw;
    bool inR = nt.x > 0.0 && nt.y > 0.0 && nt.x < 1.0 && nt.y < 1.0;
    // a place with no sky (the beech forest) has trunks at every depth: they would cut the number and its label
    // apart, so there it stands in front, in the mist
    float sky0 = smoothstep(0.35, 0.85, texture(uAM, iA).r);   // the picture's own sky here
    float open = !inR ? 0.0 : uNum.z > 0.5 ? 1.0 : sky0;
    // a place with a cliff in the number's room: only near land hides it (the cliff's depth is about 0.16, the grass and
    // the sea below it 0.3 and up)
    if (inR && uNum.w > 0.5) open = uNum.w > 1.5 ? 1.0 : max(open, 1.0 - smoothstep(0.22, 0.30, textureLod(uAD, iA, 1.0).r));
    // (uNum.w 2: land rises through the number's room and can't be told apart from what is in front: it stands in front of all)
    // in front of the land, a glyph's veil goes on the sky only (on land it reads as dirt; the land gets the haze)
    float vs = uNum.w > 1.5 ? smoothstep(0.5, 0.7, sky0) : 1.0;
    vec4 ax = vec4(0.0), av = vec4(0.0); float tx = 0.0;
    if (inR) {
      ivec2 ts = textureSize(uNumT, 0); int th = int(uNumB.x * float(ts.y) + 0.5);
      ax = texelFetch(uNumT, clamp(ivec2(nt * vec2(ts.x, th)), ivec2(0), ivec2(ts.x - 1, th - 1)) + ivec2(0, th), 0);   // its glyph
      av = textureLod(uNumT, vec2(nt.x * uNumB.y, 2.0 * uNumB.x + nt.y * uNumB.z), 0.0);
      av = vec4(0.0, av.g + av.a / 256.0, av.b + av.r / 256.0, 0.0);   // the veils, 16 bits each: the digits' (g), the label's (b)
      tx = textureLod(uNumT, vec2(nt.x, uNumB.x * nt.y), 0.0).a;
    }
    if (uNum.y > 0.5) {   // the measuring passes (DESIGN.md 9.6): not how the text looks, but where it is
      vec4 m = vec4(0.0);
      if (inR) m = uNum.y > 1.5 ? vec4(av.g * vs, av.b * vs, step(0.5, open), 0.0)   // the veils as drawn
        : vec4(step(0.5, open) * 0.6 + 0.39 * tx, ax.r + step(sky0, 0.5) * 2.0 / 255.0, fract(nt * uNumM / 64.0));   // seen; text; glyph (+2 on land); where on the text (CSS px, modulo 64)
      o = m; return;
    }
    if (inR) {   // kept for the end of the pass (see INK)
      float w = open * uNum.x;
      numKd = av.g * w * vs; numKl = av.b * w * vs; numA = tx * w;
      numL = step(15.5, ax.r * 31.875);   // a label word or the chevron (ids 16..31) takes the label's ink
    }
  }
`;

// The number's veil and ink go on last, after the weather and the film grade (only the grain comes after): drawn before
// them, the forest's mist turned white ink a grey of luminance 0.65, and the grade bent the veil away from what the check
// had worked out. So the inks are what DESIGN.md 9.6 says (solid navy and white), and the veil is what the check predicts.
const INK = `  if (uNumMist.w > 0.0 && uNum.x > 0.0) {   // the place's own mist (thick behind the text, easing out above and below) or
    // its horizon haze: on the land only, every land mass up to its own top, its edge the land's own soft mask edge (the
    // same edge where a glyph's veil over sky begins, so the two meet and nothing lies on the sky; 9.6 point 6), fading out
    // along the far land by depth
    float mm;
    if (uNumMH.x > 0.5) {
      mm = (1.0 - smoothstep(0.5, 0.7, smoothstep(0.35, 0.85, texture(uAM, iA).r))) * (1.0 - smoothstep(uNumMH.y, uNumMH.y + 0.08, dA));
    } else {
      float my = uRes.y - fc.y;
      mm = smoothstep(uNumMY.x - uNumMY.z, uNumMY.x, my) * (1.0 - smoothstep(uNumMY.y, uNumMY.y + uNumMY.z, my));
    }
    col = numSrgb(mix(numLin(max(col, 0.0)), uNumMist.rgb, uNumMist.w * mm * uNum.x));
  }
  if (numKd + numKl > 0.0) {   // the veil: the place itself toned in linear light, following the letters
    vec3 L = numLin(max(col, 0.0));
    // a dark ink lifts the place (screen toward white, 90 %), white deepens it (multiply); one ink: the larger veil
    if (uNumV.x == uNumV.y) { float k = max(numKd, numKl); L = uNumV.x > 0.5 ? L + max(1.0 - L, 0.0) * 0.9 * k : L * (1.0 - k); }
    else {   // a split: the digits' veil, then the label's
      L = uNumV.x > 0.5 ? L + max(1.0 - L, 0.0) * 0.9 * numKd : L * (1.0 - numKd);
      L = uNumV.y > 0.5 ? L + max(1.0 - L, 0.0) * 0.9 * numKl : L * (1.0 - numKl);
    }
    col = numSrgb(L);
  }
  col = mix(col, mix(uNumC.rgb, uNumL.rgb, numL), numA);
`;

// The page's small lights keep clear of the number (DESIGN.md 9.6 point 5): 0 inside its box grown by the margin, fading
// back in over uNumKa.y.
const KEEP = `float numKeep(vec2 p) {
  if (uNumKa.x <= 0.0) return 1.0;
  vec2 d = max(uNumK.xy - p, p - uNumK.zw);
  return 1.0 - uNumKa.x * (1.0 - smoothstep(0.0, uNumKa.y, max(d.x * uImgAspect, d.y)));
}
`;

// Unit 11 holds the night plate, which only the scene pass reads; it is lent to the number for the finishing pass and
// given back right after, so no other sampler sees the change (WebGL 2 promises 16 units, and all 16 are taken).
// After the frame is drawn, the number is read when it is due (DESIGN.md 9.6), off screen: it never shows.
const DRAW = `  window.__homeTick && window.__homeTick();
  { const F = window.__frostS; gl.uniform3f('uFrost', F ? F.y : 1, F ? F.a : 0, window.devicePixelRatio || 1); }
  if (window.__numS && window.__numS.t && window.__numS.vis > 0.002) {
    const N = window.__numS;
    gl.uniform4f('uNumR', N.r[0], N.r[1] + N.drop, N.r[2], N.r[3]);
    gl.uniform4f('uNum', N.vis, 0, pl.skyless ? 1 : 0, N.front || 0);
    numMistEase(N); numInkU(N);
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
// Each place's one placement (DESIGN.md 9.6 point 6), decided on the PC over every value the stories can show (each glyph
// layout and the longest value of each story, EN and DA), 360 and 412 dp wide, the whole drift, text size 1.0 and 1.3:
// [0, lift]: behind the land, the foot sunk 0.18 of the digits' height and the whole number lifted \`lift\` dp, the same
// for every value; [2, 0]: in front of the land, the foot where the sink would put it, lifted the full 0.30; [1, 0]:
// split (Faroe), in front of the cliff and behind the near land below it, as the depth map tells them apart; [3, 0]: in
// its mist (the beech: no sky, trunks from light to dark), in front, the place's own mist thick behind the text. Redone when a photo or mask changes
// (docs/native-app.md has the run).
// Run 9 Dec (8 values, 2 widths, 2 text sizes; the cap is 29 dp for the 150 dp numbers): behind only where every value
// clears within it; the Danish comma's tail is what most often needs more. The beech forest has no sky: in its mist.
// The sunset volcano needs 26 at noon and 27 at some night frames (the land's edge moves by a pixel with the light): 27.
// In front (0025582): always the full 0.30 of the digits' height, the same in every in-front place and for every value,
// so its feet stand 0.12 of its height above the skyline (a lift search over all hours put nearly every place there).
const PLACE = { ba: [2, 0], bf: [3, 0], rb: [2, 0], fa: [2, 0], ve: [2, 0], me: [2, 0], gs: [2, 0], cl: [2, 0], al: [2, 0],
  du: [2, 0], sf: [0, 27], tr: [2, 0], ci: [0, 6] };

const API = `const NUM_SKYLINE = ${JSON.stringify(SKYLINE)}, NUM_PLACE = ${JSON.stringify(PLACE)};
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
  // (never backwards: the home's hold winds the page's clock back when it lets go)
  const now = performance.now(), dt = Math.max(0, Math.min(1 / 30, numLast ? (now - numLast) / 1000 : 0)); numLast = now;
  const F = window.__frostS;
  if (F) { numSpring(F.s, F.to, dt); numSpring(F.on, F.off ? 0 : 1, dt); F.y = F.s.x; F.a = Math.min(1, Math.max(0, F.on.x)); if (F.off && F.on.x === 0) window.__frostS = null; }
  const N = window.__numS;
  if (!N) return;
  if (N.pend) numTake(N);
  numSpring(N.rise, N.leaving || !N.ready ? 0 : 1, dt);   // it rises once its ink is chosen
  N.vis = Math.max(0, Math.min(1, N.rise.x * 1.6)) * N.op;
  // fully down = its whole height lower, behind the land; where nothing stands in front (the forest) the climb would be
  // seen whole, so there it only settles the last few pixels as it fades in, like the line
  N.drop = (1 - N.rise.x) * N.h * (N.skyless || N.front ? 0.06 : 1);
  let eased = false;   // less veil eases away
  for (let i = 0; i < 32; i++) if (N.sv[i] > N.st[i]) { N.sv[i] = Math.max(N.st[i], N.sv[i] - N.sr[i] * dt); eased = true; }
  if (eased) numVeilTex(N);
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
// (never the hidden foot, the land or the margin; further while the place drifts, point 5). Within a glyph the worst 5 %
// decide. Contrast is WCAG's, in linear light. Inks are solid: the digits navy or white, the label a deeper navy or white.
// Each glyph gets its own veil, the least that reaches its aim (point 4); one ink for both first, a split only when no
// single ink passes (point 3).
const NUM_INK = { navy: [13 / 255, 26 / 255, 44 / 255], deep: [2 / 255, 5 / 255, 11 / 255], white: [1, 1, 1] };
const NUM_MIST_MAX = 0.45, NUM_MIST_EASE = 160, NUM_HAZE_MAX = [0.30, 0.40];   // the mist; the haze at most
// paling (under navy) and deepening (under white); how far they ease (dp)
const NUM_AIM = [3.3, 4.8], NUM_PASS = [3.0, 4.5], NUM_CAP = 0.40, NUM_CAP_SMOOTH = 0.06, NUM_CAP_MID = 0.12, NUM_SMOOTH = 1.35;
// the four ways to ink it, digits and label: one ink first, a split only as the fallback
const NUM_OPT = [['navy', 'deep'], ['white', 'white'], ['navy', 'white'], ['white', 'deep']];
const numLin = v => (v /= 255) <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const NUM_LUT = Float32Array.from({ length: 256 }, (_, i) => numLin(i));
const numY = c => 0.2126 * numLin(c[0] * 255) + 0.7152 * numLin(c[1] * 255) + 0.0722 * numLin(c[2] * 255);
const NUM_Y = { navy: numY(NUM_INK.navy), deep: numY(NUM_INK.deep), white: 1 };
const numInkY = (grp, dd, ld) => grp ? (ld ? NUM_Y.deep : 1) : (dd ? NUM_Y.navy : 1);
let numFb = null, numPbo = null, numPboN = 0, numTmp = new Float32Array(4096);
// the text's box on screen (CSS px), with room for the drift and the rings around the strokes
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
// its inks and where its texture's three bands are
function numInkU(N) {
  const o = NUM_OPT[N.opt || 0], c = NUM_INK[o[0]], l = NUM_INK[o[1]], k = N.lay.k;
  gl.uniform4f('uNumC', c[0], c[1], c[2], 1); gl.uniform4f('uNumL', l[0], l[1], l[2], 1);
  gl.uniform4f('uNumV', o[0] === 'white' ? 0 : 1, o[1] === 'white' ? 0 : 1, 0, 0);
  gl.uniform4f('uNumB', N.th / N.tt, 1 / k, N.th / k / N.tt, 0);
  gl.uniform2f('uNumM', N.tw / k, N.th / k);
  const M = N.fogC || null, d = canvas.width / innerWidth, Y = N.fogY || [0, 0, 0];
  gl.uniform4f('uNumMist', M ? M[0] : 0, M ? M[1] : 0, M ? M[2] : 0, M ? N.mk || 0 : 0);
  gl.uniform3f('uNumMY', Y[0] * d, Y[1] * d, Y[2] * d);
  gl.uniform2f('uNumMH', N.mistOn ? 0 : 1, N.fogD || 0);
}
// the mist's or haze's strength moves to the last read's over 1 s, never in steps
function numMistEase(N) {
  const t = performance.now(), dt = Math.min(0.1, (t - (N.mkAt || t)) / 1000); N.mkAt = t;
  if (N.mkT == null) return;
  const e = N.mkT - (N.mk || 0), st = Math.max(N.mkS || 0, 0.02) * dt;
  N.mk = Math.abs(e) <= st ? N.mkT : (N.mk || 0) + Math.sign(e) * st;
}
// The off-screen passes over box B: 0 the picture with the number hidden, 1 where the text is, 2 as shown, 3 the veils as
// drawn. Each is read into out[j] at once (sync), or into the bound pixel buffer, to be taken later without waiting.
function numPasses(N, B, modes, out) {
  const k = canvas.width / innerWidth, fb = numFbo(B.w, B.h);
  gl.activeTexture(gl.TEXTURE11); const prev = gl.getParameter(gl.TEXTURE_BINDING_2D);
  gl.bindTexture(gl.TEXTURE_2D, N.t); gl.uniform1i('uNumT', 11);
  gl.uniform3f('uMeas', B.x * k, canvas.height - (B.y + B.h) * k, k - 1);
  gl.uniform4f('uNumR', N.r[0], N.r[1], N.r[2], N.r[3]);   // where it rests: a read during the rise is for the risen number
  numInkU(N);
  modes.forEach((m, j) => {
    gl.uniform4f('uNum', m === 0 ? 0 : 1, m === 1 ? 1 : m === 3 ? 2 : 0, N.skyless ? 1 : 0, N.front || 0); gl.uniform1f('uNumDA', m === 0 ? 1 : 0);
    use(PQ); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, B.w, B.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (out) gl.readPixels(0, 0, B.w, B.h, gl.RGBA, gl.UNSIGNED_BYTE, out[j]);
    else gl.readPixels(0, 0, B.w, B.h, gl.RGBA, gl.UNSIGNED_BYTE, j * B.w * B.h * 4);
  });
  gl.uniform3f('uMeas', 0, 0, 0); gl.uniform1f('uNumDA', 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
  gl.activeTexture(gl.TEXTURE11); gl.bindTexture(gl.TEXTURE_2D, prev);
}
function numRead(N, sync) {
  const B = numBox(N); if (B.w < 8 || B.h < 8) return;
  const sz = B.w * B.h * 4;
  if (sync) {   // the first read, before the number rises: it may wait for the GPU, nothing is moving yet
    const pic = new Uint8Array(sz), msk = new Uint8Array(sz), now = performance.now();
    numPasses(N, B, [0, 1], [pic, msk]);
    const C = numCells(pic, msk, B, N, N.ring || 3);
    numApply(N, numChoose(C, N, now), C, now);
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
  const C = numCells(buf.subarray(0, sz), buf.subarray(sz), P.B, N, N.ring || 3);
  numApply(N, numChoose(C, N, t0), C, t0);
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
// The cells of each glyph (within r px of its visible strokes, not on a stroke, above the land), and under every one of
// them each glyph's veil shape there, read where the measuring pass says the cell is on the text (as the GPU samples it).
function numCells(pic, msk, B, N, r) {
  const w = B.w, h = B.h, n = w * h, Y = numLum(pic, n), cov = new Float32Array(n), op = new Uint8Array(n);
  const strokes = new Map(), ink = [], inkL = [], cu = new Float32Array(n), cw = new Float32Array(n);
  // where on the text a cell is (CSS px): the pass gives it modulo 64, the layout near enough to unwrap it (rows are read
  // bottom up)
  const pc = N.padC / N.lay.k, ax = pc - N.scr.x + B.x + 0.5, ay = 0.6 * pc - N.scr.y + B.y + h - 0.5;
  for (let i = 0; i < n; i++) {
    const j = i * 4, R = msk[j], o = R >= 126 ? 1 : 0, c = (R - 153 * o) / 99.45, g0 = Math.round(msk[j + 1] / 8), g = g0 === 31 ? N.lastW : g0, x = i % w, y = (i / w) | 0;   // the chevron is read with the last word
    cov[i] = c; op[i] = o;
    let p = ax + x, d = msk[j + 2] / 255 * 64 - p; cu[i] = p + d - 64 * Math.round(d / 64);
    p = ay - y; d = msk[j + 3] / 255 * 64 - p; cw[i] = p + d - 64 * Math.round(d / 64);
    if (o && c > 0.35 && g) {
      if (c > 0.99) (g < 16 ? ink : inkL).push(i);   // pure ink, for the check
      let s = strokes.get(g); if (!s) strokes.set(g, s = { id: g, grp: g < 16 ? 0 : 1, ix: [], x0: x, x1: x, y0: y, y1: y });
      s.ix.push(i); if (x < s.x0) s.x0 = x; if (x > s.x1) s.x1 = x; if (y < s.y0) s.y0 = y; if (y > s.y1) s.y1 = y;
    }
  }
  // each glyph's ring: its own visible strokes grown by r, off the strokes, above the land
  const list = [...strokes.values()].sort((p, q) => p.grp - q.grp || p.id - q.id);
  for (const S of list) {
    const X0 = Math.max(0, S.x0 - r), Y0 = Math.max(0, S.y0 - r), lw = Math.min(w - 1, S.x1 + r) - X0 + 1, lh = Math.min(h - 1, S.y1 + r) - Y0 + 1;
    const m = new Uint8Array(lw * lh); for (const i of S.ix) m[((i / w | 0) - Y0) * lw + i % w - X0] = 1;
    const d = numDil(m, lw, lh, r); S.ix = [];
    for (let q = 0; q < d.length; q++) if (d[q]) { const i = (Y0 + (q / lw | 0)) * w + X0 + q % lw; if (op[i] && cov[i] < 0.1) S.ix.push(i); }
  }
  const glyphs = list.filter(G => G.ix.length >= 8);
  let mist = null;
  if (N.mistOn && list.length) {   // rows are bottom up: the label's top is the highest stroke row, the digits' foot the lowest
    const top = Math.max(...list.filter(S => S.grp).map(S => S.y1), -1), foot = Math.min(...list.filter(S => !S.grp).map(S => S.y0), h);
    if (top >= 0 && foot < h) mist = numMistGround(pic, Y, w, foot, top, B);
  }
  const at = new Int32Array(n).fill(-1), U = [];
  for (const G of glyphs) { G.jx = Int32Array.from(G.ix, i => at[i] < 0 ? (at[i] = U.push(i) - 1) : at[i]); }
  const M = Object.entries(N.gm).map(([id, m]) => [+id, m]), off = new Int32Array(U.length + 1), mh = [], mv = [];
  for (let j = 0; j < U.length; j++) {
    const X = cu[U[j]] - 0.5, Z = cw[U[j]] - 0.5;
    for (const [gid, m] of M) {
      const fx = X - m.x, fy = Z - m.y;
      if (fx < 0 || fy < 0 || fx >= m.w - 1 || fy >= m.h - 1) continue;
      const x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0, p = y0 * m.w + x0, A = m.a;
      const v = (A[p] * (1 - tx) + A[p + 1] * tx) * (1 - ty) + (A[p + m.w] * (1 - tx) + A[p + m.w + 1] * tx) * ty;
      if (v > 0.002) { mh.push(gid); mv.push(v); }
    }
    off[j + 1] = mh.length;
  }
  const C = { Y, cov, w, U: Int32Array.from(U), off, mh: Uint8Array.from(mh), mv: Float32Array.from(mv), glyphs, ink, inkL, seen: [...strokes.keys()], mist,
    vland: N.front === 2, land: null, haze: null, bare: !!N.o.bare };
  if (N.front === 2) {   // in front: which cells are land (glyph veils stay off them) and the haze's ground
    const land = new Uint8Array(n); for (let i = 0; i < n; i++) land[i] = msk[i * 4 + 1] % 8 >= 1 ? 1 : 0;
    C.land = land; C.haze = numHazeGround(pic, Y, land, w, h, B, glyphs, list);
  }
  for (const G of glyphs) { G.smooth = G.grp === 1 && numSmooth(C, G); G.mid = G.grp === 1 && numMid(C, G); delete G.ix; }
  return C;
}
// The ground of the horizon haze (point 6), for a number in front: the deepest far land under the text (the haze is full
// to there and fades out over 0.08 of depth beyond, along the land's own shape); the sky 30-70 dp above the highest land
// under the digits, its median colour made quieter (half toward its grey; numHazeCol then moves it away from the ink);
// and how much of the haze each cell gets: all of it on land (to the depth above), none on the sky.
function numHazeGround(pic, Y, land, w, h, B, glyphs, list) {
  const dg = list.filter(S => !S.grp); if (!dg.length) return null;
  const x0 = Math.min(...dg.map(S => S.x0)), x1 = Math.max(...dg.map(S => S.x1));
  let top = -1;
  for (let row = h - 1; row >= 0 && top < 0; row--) for (let x = x0; x <= x1; x++) if (land[row * w + x]) { top = row; break; }
  if (top < 0) return null;
  let dF = 0;
  for (const S of list) for (let row = Math.max(0, S.y0 - 3); row <= Math.min(h - 1, S.y1 + 3); row++) for (let x = Math.max(0, S.x0 - 3); x <= Math.min(w - 1, S.x1 + 3); x++) { const i = row * w + x; if (land[i]) dF = Math.max(dF, pic[i * 4 + 3] / 255); }
  const pick = [[], [], []];
  for (let row = Math.min(h - 1, top + 30); row <= Math.min(h - 1, top + 70); row++) for (let x = 0; x < w; x++) { const i = row * w + x; if (!land[i]) for (let c = 0; c < 3; c++) pick[c].push(NUM_LUT[pic[i * 4 + c]]); }
  if (!pick[0].length) for (let x = 0; x < w; x++) { const i = (h - 1) * w + x; for (let c = 0; c < 3; c++) pick[c].push(NUM_LUT[pic[i * 4 + c]]); }
  let c = pick.map(a => { a.sort((p, q) => p - q); return a[a.length >> 1]; });
  const g = numLy(c); c = c.map(v => 0.5 * v + 0.5 * g);
  const sm = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  const m = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) if (land[i]) m[i] = 1 - sm(dF, dF + 0.08, pic[i * 4 + 3] / 255);
  return { c, dF, m };
}
// The ground the beech's mist is made of (point 6): between the label's top and the digits' foot (box rows), the mean
// linear colour of the ground near its 90th luminance percentile (for navy ink) and near its 10th (white ink), and how
// much of the mist each cell gets (full in the band, easing out over 160 dp above and below, as the shader draws it).
function numMistGround(pic, Y, w, foot, top, B) {
  const n = (top - foot + 1) * w, t = new Float32Array(n);
  for (let k = 0, i = foot * w; k < n; k++, i++) t[k] = Y[i];
  const at = q => numKth(t, n, Math.floor(q * (n - 1)));
  const band = (lo, hi) => { const c = [0, 0, 0]; let m = 0; for (let i = foot * w; i < (top + 1) * w; i++) if (Y[i] >= lo && Y[i] <= hi) { const j = i * 4; c[0] += NUM_LUT[pic[j]]; c[1] += NUM_LUT[pic[j + 1]]; c[2] += NUM_LUT[pic[j + 2]]; m++; } return c.map(v => v / Math.max(1, m)); };
  const hi = band(at(0.88), at(0.92)), lo = band(at(0.08), at(0.12)), h = B.h;
  const scr = row => B.y + (h - 1 - row) + 0.5, y0 = scr(top) - 0.5, y1 = scr(foot) + 0.5, E = NUM_MIST_EASE;
  const sm = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  const m = new Float32Array(h);
  for (let row = 0; row < h; row++) { const y = scr(row); m[row] = sm(y0 - E, y0, y) * (1 - sm(y1, y1 + E, y)); }
  return { hi, lo, y: [y0, y1], m, w };
}
// A label word's ground is mid-tone when its median luminance is 0.12 to 0.30: there neither ink has room (point 4)
function numMid(C, G, Y = C.Y) {
  const a = Float32Array.from(G.jx, j => Y[C.U[j]]), md = numKth(a, a.length, a.length >> 1);
  return md >= 0.12 && md <= 0.30;
}
// A label word is over smooth sky when, after a flat gradient fitted across its own background is taken away, the 95th
// and 5th percentiles of what is left (luminance + 0.05) are within 1.35 of each other (point 1)
function numSmooth(C, G) {
  const n = G.jx.length, x0 = C.U[G.jx[0]] % C.w, y0 = (C.U[G.jx[0]] / C.w) | 0;
  let sx = 0, sy = 0, sz = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0;
  for (const j of G.jx) { const i = C.U[j], x = i % C.w - x0, y = ((i / C.w) | 0) - y0, z = C.Y[i]; sx += x; sy += y; sz += z; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; }
  const det = (a, b, c, d, e, f, g, h, k) => a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
  const D = det(n, sx, sy, sx, sxx, sxy, sy, sxy, syy);
  let a = sz / n, bx = 0, by = 0;
  if (Math.abs(D) > 1e-9) { a = det(sz, sx, sy, sxz, sxx, sxy, syz, sxy, syy) / D; bx = det(n, sz, sy, sx, sxz, sxy, sy, syz, syy) / D; by = det(n, sx, sz, sx, sxx, sxz, sy, sxy, syz) / D; }
  if (numTmp.length < n) numTmp = new Float32Array(n * 2);
  const mean = sz / n; let t = 0;
  for (const j of G.jx) { const i = C.U[j]; numTmp[t++] = C.Y[i] - (a + bx * (i % C.w - x0) + by * (((i / C.w) | 0) - y0)) + mean; }
  const lo = numKth(numTmp, n, Math.floor(0.05 * (n - 1))), hi = numKth(numTmp, n, Math.ceil(0.95 * (n - 1)));
  return (hi + 0.05) / (Math.max(lo, 0) + 0.05) <= NUM_SMOOTH;
}
// one ring cell's luminance under the glyphs' veils S (by id): within each group the larger veil, never the sum; one ink
// for both, the larger of the two; a split, the digits' veil first, then the label's (as INK draws it)
function numVy(C, j, S, dd, ld) {
  let kd = 0, kl = 0;
  for (let t = C.off[j]; t < C.off[j + 1]; t++) { const h = C.mh[t], v = S[h] * C.mv[t]; if (h < 16) { if (v > kd) kd = v; } else if (v > kl) kl = v; }
  if (C.vland && C.land[C.U[j]]) { kd = 0; kl = 0; }   // in front: no glyph veil on land
  let y = C.Y[C.U[j]];
  if (dd === ld) { const k = Math.max(kd, kl); return dd ? y + (1 - y) * 0.9 * k : y * (1 - k); }
  y = dd ? y + (1 - y) * 0.9 * kd : y * (1 - kd);
  return ld ? y + (1 - y) * 0.9 * kl : y * (1 - kl);
}
const numCr = (dark, y, inkY) => dark ? (y + 0.05) / (inkY + 0.05) : (inkY + 0.05) / (y + 0.05);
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
// one glyph's contrast: predicted under the veils S, or (Ya, inkY) as drawn
function numGc(C, G, S, dd, ld, Ya, inkY) {
  const dark = G.grp ? ld : dd;
  if (numTmp.length < G.jx.length) numTmp = new Float32Array(G.jx.length * 2);
  let n = 0;   // as drawn, a cell the ink's edge reaches (cover 0.01 to 0.1) would count the ink as background; the
  // prediction leaves out the same cells, or a dark patch near the 5 % line passes predicted and fails as drawn
  for (const j of G.jx) if (C.cov[C.U[j]] < 0.01) numTmp[n++] = Ya ? Ya[C.U[j]] : numVy(C, j, S, dd, ld);
  if (n < 8) return Infinity;
  const q = numKth(numTmp, n, dark ? Math.floor(0.05 * (n - 1)) : Math.ceil(0.95 * (n - 1)));
  return numCr(dark, q, inkY ?? numInkY(G.grp, dd, ld));
}
// One way to ink it: each glyph, digits first, then the label, takes the least veil (steps of 0.02) that reaches its aim;
// if its cap allows only the pass, the least that passes; else its cap, and it fails. The cap is 0.40, and 0.06 under a
// label word over smooth sky (0.12 where that sky is mid-tone), for its own veil and any neighbour's spill. Neighbours'
// veils change a glyph's ground (in a split they fight), so it goes round until nothing moves; then every glyph is
// scored on the final picture. cap0: other caps by glyph id (the beech's mist: none but a mid-tone label word's).
function numFit(C, oi, cap0) {
  const o = NUM_OPT[oi], dd = o[0] !== 'white', ld = o[1] !== 'white', S = new Float32Array(32), cap = cap0 ? cap0.slice() : new Float32Array(32).fill(NUM_CAP);
  for (const W of C.glyphs) if (W.smooth) {
    const mx = new Float32Array(32), cs = W.mid ? NUM_CAP_MID : NUM_CAP_SMOOTH;
    for (const j of W.jx) for (let t = C.off[j]; t < C.off[j + 1]; t++) if (C.mv[t] > mx[C.mh[t]]) mx[C.mh[t]] = C.mv[t];
    for (let h = 1; h < 32; h++) if (mx[h] > 0.01) cap[h] = Math.min(cap[h], cs / mx[h]);
    cap[W.id] = Math.min(cap[W.id], cs);
  }
  const c = G => numGc(C, G, S, dd, ld);
  for (let it = 0; it < 4; it++) {
    let moved = false;
    for (const G of C.glyphs) {
      const aim = NUM_AIM[G.grp], s0 = S[G.id], c0 = c(G);
      if (c0 >= aim) continue;
      const lo0 = Math.round(s0 * 50), top = Math.floor(cap[G.id] * 50 + 1e-6);
      if (top <= lo0) continue;
      const cAt = m => { S[G.id] = m / 50; const v = c(G); S[G.id] = s0; return v; };
      const least = lim => {
        if (c0 >= lim) return lo0;
        if (cAt(top) < lim) return -1;
        let lo = lo0, hi = top;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cAt(m) >= lim) hi = m; else lo = m; }
        return hi;
      };
      let m = least(aim); if (m < 0) m = least(NUM_PASS[G.grp] * 1.01); if (m < 0) m = top;   // 1 % over the pass: the drawn frame rounds
      if (m > lo0) { S[G.id] = m / 50; moved = true; }
    }
    if (!moved) break;
  }
  const f = { oi, S, split: oi >= 2, lvl: 2, worst: Infinity, d: { c: Infinity, at: 0 }, l: { c: Infinity, at: 0 }, dSum: 0, lSum: 0, vMax: 0, score: Infinity, per: {} };
  for (const G of C.glyphs) {
    const v = c(G), g = G.grp ? f.l : f.d;
    f.per[G.id] = v; f.lvl = Math.min(f.lvl, v >= NUM_AIM[G.grp] ? 2 : v >= NUM_PASS[G.grp] ? 1 : 0); f.worst = Math.min(f.worst, v / NUM_PASS[G.grp]);
    if (v < g.c) { g.c = v; g.at = G.id; }
    if (G.grp) f.lSum += S[G.id]; else f.dSum += S[G.id];
    f.vMax = Math.max(f.vMax, S[G.id]);
  }
  const Z = new Float32Array(32);
  for (const G of C.glyphs) f.score = Math.min(f.score, numGc(C, G, Z, dd, ld) / NUM_PASS[G.grp]);
  return f;
}
// In its mist (point 6): one ink, no glyph veils; the least mist in steps of 0.02 (at most 0.45) that brings every glyph
// to its aim, else the least that passes, else the most, and it fails. Scored as drawn (the cells the ink's edge doesn't
// reach).
const numLy = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
function numMistFit(C, oi) {
  const o = NUM_OPT[oi], dd = o[0] !== 'white', ld = o[1] !== 'white', M = C.mist, c = dd ? M.hi : M.lo, Ym = numLy(c);
  const at = k => C.glyphs.map(G => {
    const dark = G.grp ? ld : dd; let n = 0;
    if (numTmp.length < G.jx.length) numTmp = new Float32Array(G.jx.length * 2);
    for (const j of G.jx) { const i = C.U[j]; if (C.cov[i] < 0.01) { const y = C.Y[i]; numTmp[n++] = y + (Ym - y) * k * M.m[(i / C.w) | 0]; } }
    return n < 8 ? Infinity : numCr(dark, numKth(numTmp, n, dark ? Math.floor(0.05 * (n - 1)) : Math.ceil(0.95 * (n - 1))), numInkY(G.grp, dd, ld));
  });
  const top = Math.floor(NUM_MIST_MAX * 50 + 1e-6), reach = (v, lim) => C.glyphs.every((G, q) => v[q] >= lim[G.grp]);
  let m = -1, v;
  for (const lim of [NUM_AIM, NUM_PASS.map(x => x * 1.01)]) { for (let s = 0; s <= top; s++) { v = at(s / 50); if (reach(v, lim)) { m = s; break; } } if (m >= 0) break; }
  if (m < 0) {   // the mist at its most and still short: a label word on mid-tone ground may take its 0.12 veil, nothing else
    const k = top / 50, Y = C.Y.slice(), cap0 = new Float32Array(32);
    for (let i = 0; i < Y.length; i++) Y[i] += (Ym - Y[i]) * k * M.m[(i / C.w) | 0];
    const Cm = { ...C, Y, glyphs: C.glyphs.map(G => ({ ...G, smooth: false, mid: false })) };
    for (const G of Cm.glyphs) if (G.grp && numMid(Cm, G)) cap0[G.id] = NUM_CAP_MID;
    if (cap0.some(x => x)) {
      const g = numFit(Cm, oi, cap0);
      Object.assign(g, { hz: k, vMax: Math.max(g.vMax, k), mist: { c, k } }); g.dSum = 0;
      return g;
    }
    m = top;
  }
  v = at(m / 50);
  const k = m / 50, v0 = at(0), f = { oi, S: new Float32Array(32), split: false, lvl: 2, worst: Infinity, d: { c: Infinity, at: 0 }, l: { c: Infinity, at: 0 },
    dSum: 0, lSum: 0, hz: k, vMax: k, score: Infinity, per: {}, mist: { c, k } };
  C.glyphs.forEach((G, q) => {
    const x = v[q], g = G.grp ? f.l : f.d;
    f.per[G.id] = x; f.lvl = Math.min(f.lvl, x >= NUM_AIM[G.grp] ? 2 : x >= NUM_PASS[G.grp] ? 1 : 0); f.worst = Math.min(f.worst, x / NUM_PASS[G.grp]);
    if (x < g.c) { g.c = x; g.at = G.id; }
    f.score = Math.min(f.score, v0[q] / NUM_PASS[G.grp]);
  });
  return f;
}
// In front (point 6): the haze's colour moves away from the ink (a quarter toward white under navy, toward black under
// white: by night it deepens a lit rock instead of greying dark land); the picture under the haze k; and the fit with
// it: no haze if the ink (and veils over sky) reach the aims; else the least haze that does, else the least that passes,
// else its cap (0.30 paling under navy, 0.40 deepening under white), and it fails. The ink needing less haze wins (point
// 3); a split takes it only where every glyph over the hazed land has the same ink, and the haze moves away from that.
const numHazeCol = (C, dark) => dark ? C.haze.c.map(v => v + (1 - v) * 0.25) : C.haze.c.map(v => v * 0.75);
function numHazeInk(C, oi) {   // the ink over the hazed land (true = dark), or null: none there, or both inks
  const o = NUM_OPT[oi], inks = new Set();
  for (const G of C.glyphs) for (const j of G.jx) { const i = C.U[j]; if (C.land[i] && C.haze.m[i] > 0.01 && C.cov[i] < 0.01) { inks.add(o[G.grp] !== 'white'); break; } }
  return inks.size === 1 ? [...inks][0] : null;
}
function numHazeC(C, k, c) {
  if (!k || !C.haze) return C;
  const H = C.haze, Ym = numLy(c), Y = C.Y.slice();
  for (let i = 0; i < Y.length; i++) if (H.m[i] > 0) Y[i] += (Ym - Y[i]) * k * H.m[i];
  return { ...C, Y };
}
function numHazeFit(C, oi) {
  const dark = C.haze ? numHazeInk(C, oi) : null;
  if (dark == null) return numFit(C, oi);
  const memo = new Map(), top = Math.floor(NUM_HAZE_MAX[dark ? 0 : 1] * 50 + 1e-6), c = numHazeCol(C, dark);
  const fit = s => {
    if (memo.has(s)) return memo.get(s);
    const f = numFit(numHazeC(C, s / 50, c), oi); f.haze = s ? { c, k: s / 50 } : null;
    f.vMax = Math.max(f.vMax, s / 50); f.hz = s / 50; memo.set(s, f); return f;
  };
  if (fit(0).lvl === 2) return fit(0);
  // the pass with 1 % over it, as the veils take it (the drawn frame rounds)
  const at = (f, lv) => lv === 2 ? f.lvl === 2 : f.lvl >= 1 && C.glyphs.every(G => f.per[G.id] >= NUM_PASS[G.grp] * 1.01);
  const least = lv => { if (!at(fit(top), lv)) return null; let lo = 0, hi = top; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at(fit(m), lv)) hi = m; else lo = m; } return at(fit(0), lv) ? fit(0) : fit(hi); };
  return least(2) || least(1) || fit(top);
}
// Point 3: one ink that passes both first, a split only when neither does. Within a tier no veil first, then the least
// (digits, then label), then the aim over the pass. The held inks stay while they reach the aims with no more veil than
// the other needs + 0.10; a better choice must hold 2 s before it replaces a passing one; a failing one goes at once.
function numChoose(C, N, now) {
  if (C.bare) { const f = numFit(C, 0, new Float32Array(32)); f.all = [f]; return f; }   // a spec's bare: navy, no veil, no haze or mist (to show the untreated picture)
  const fit = C.mist ? numMistFit : C.haze ? numHazeFit : numFit, F = [fit(C, 0), fit(C, 1)];
  if (!C.mist && !F.some(f => f.lvl)) F.push(fit(C, 2), fit(C, 3));   // numHazeFit: a split's haze only under one ink
  const r = x => Math.round(x * 50);
  const key = f => f.lvl ? [f.split ? 1 : 0, f.vMax > 0 ? 1 : 0, r(f.hz || 0), r(f.dSum), r(f.lSum), f.lvl === 2 ? 0 : 1, -f.score] : [2, -f.worst, 0, 0, 0, 0, 0];
  const cmp = (a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
  F.sort(cmp);
  const best = F[0]; best.all = F;
  if (N && N.opt != null && !N.free) {
    const h = F.find(f => f.oi === N.opt) || fit(C, N.opt);
    if (h === best) { N.cand = null; return h; }
    if (h.lvl) {
      if (h.lvl === 2 && (!h.split || best.split) && h.vMax <= best.vMax + 0.10 + 1e-6) { N.cand = null; return h; }
      if (N.cand !== best.oi) { N.cand = best.oi; N.candT = now; }
      if (now - N.candT < 2000) return h;
    }
  }
  if (N) N.cand = null;
  return best;
}
function numApply(N, f, C, now) {
  const cut = f.oi !== N.opt;
  N.st.set(f.S);
  const fog = f.mist || f.haze;
  if (fog) {
    N.fogC = fog.c; N.fogY = f.mist ? [C.mist.y[0], C.mist.y[1], NUM_MIST_EASE] : [0, 0, 0]; N.fogD = f.haze ? C.haze.dF : 0;
    if (cut || N.mk == null) { N.mk = fog.k; N.mkS = 0; } else N.mkS = Math.abs(fog.k - N.mk);
    N.mkT = fog.k;
  } else if (N.mkT) { N.mkS = N.mk || 0; N.mkT = 0; }
  for (let i = 0; i < 32; i++) {   // more veil at once; less eases away over 0.6 s; an ink switch is a cut, its veil at strength
    if (cut || N.st[i] >= N.sv[i]) { N.sv[i] = N.st[i]; N.sr[i] = 0; } else N.sr[i] = (N.sv[i] - N.st[i]) / 0.6;
  }
  if (cut) { N.opt = f.oi; numPost({ numInk: NUM_OPT[f.oi][0] === 'white' ? 'light' : 'dark' }); }
  numVeilTex(N);
  const g = id => (N.gn && N.gn[id]) || '', r = x => +x.toFixed(2);
  const veil = {}; for (const G of C.glyphs) if (f.S[G.id]) veil[g(G.id)] = r(f.S[G.id]);
  N.read = { ink: NUM_OPT[f.oi], veil, mist: f.mist ? r(f.mist.k) : 0, haze: f.haze ? r(f.haze.k) : 0, lvl: f.lvl, digits: r(f.d.c), label: r(f.l.c), glyph: g(f.d.at), word: g(f.l.at),
    smooth: C.glyphs.filter(G => G.smooth).map(G => g(G.id)), ring: N.ring || 3 };
  N.ready = true; N.free = false;
  // once a second while the place is still, four times while it drifts (and just after a change); while it drifts the
  // next read takes in the ground the strokes sweep over in 0.25 s (point 5)
  const d = UV.get('uDrift'), dv = d ? d[1] : [0, 0];
  const mv = N.dLast ? Math.hypot((dv[0] - N.dLast[0]) * N.pw, (dv[1] - N.dLast[1]) * N.ph) : 0, dt = Math.max(250, now - (N.tLast || 0));
  N.dLast = dv.slice(); N.tLast = now;
  N.ring = 3 + Math.min(6, Math.ceil(mv * 250 / dt - 0.05));
  N.due = now + (mv > 0.05 || now < (N.fast || 0) ? 250 : 1000);
}
// short runs (point 8): a stretch of a stroke, about a stroke width long, whose own background (the median of its tile,
// so one star does not count) is under the pass, which the worst 5 % of a whole glyph can hide
function numRuns(C0, f) {
  const C = f.haze ? numHazeC(C0, f.haze.k, f.haze.c) : C0, o = NUM_OPT[f.oi], dd = o[0] !== 'white', ld = o[1] !== 'white', out = [];
  for (const G of C.glyphs) {
    const T = G.grp ? 3 : 8, tiles = new Map(), dark = G.grp ? ld : dd, inkY = numInkY(G.grp, dd, ld);
    for (const j of G.jx) { const i = C.U[j], key = ((i % C.w) / T | 0) * 65536 + ((i / C.w | 0) / T | 0); let a = tiles.get(key); if (!a) tiles.set(key, a = []); a.push(f.mist ? C.Y[i] + (numLy(f.mist.c) - C.Y[i]) * f.mist.k * C.mist.m[(i / C.w) | 0] : numVy(C, j, f.S, dd, ld)); }
    for (const a of tiles.values()) {
      if (a.length < 2 * T) continue;
      a.sort((p, q) => p - q);
      if (numCr(dark, a[a.length >> 1], inkY) < NUM_PASS[G.grp]) out.push(G.id);
    }
  }
  return out;
}
// the veils as shown: each glyph's shape at its own strength, the larger where they overlap, into the third band in 16
// bits (g and a the digits', b and r the label's): at 8 bits a 0.04 veil came out 2 % weaker than the check predicted
function numVeilTex(N) {
  const W = N.wc, H = N.hc, n = W * H, b = N.vb && N.vb.length === n * 4 ? N.vb : (N.vb = new Uint8Array(n * 4));
  const V = N.vf && N.vf.length === 2 * n ? N.vf : (N.vf = new Float32Array(2 * n));
  V.fill(0);
  for (const [id, M] of Object.entries(N.gm)) {
    const s = N.sv[id]; if (!(s > 0.001)) continue;
    const o = M.grp ? n : 0, f = s * 255, A = M.a;
    for (let y = Math.max(0, -M.y); y < M.h && y + M.y < H; y++) {
      const row = o + (y + M.y) * W + M.x;
      for (let x = Math.max(0, -M.x); x < M.w && x + M.x < W; x++) { const v = A[y * M.w + x] * f; if (v > V[row + x]) V[row + x] = v; }
    }
  }
  for (let i = 0; i < n; i++) {
    const d = V[i], l = V[n + i], dh = Math.floor(d), lh = Math.floor(l), j = i * 4;
    b[j] = Math.min(255, Math.round((l - lh) * 256)); b[j + 1] = dh; b[j + 2] = lh; b[j + 3] = Math.min(255, Math.round((d - dh) * 256));
  }
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, N.t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 2 * N.th, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b);
}
// Point 6, from a measuring pass: how much of each glyph's full height the land hides (a row is hidden when less than half
// of its strokes there show), whether a glyph's identifying stroke shows (the bottom turn of 2, 3, 5, 6, 8, 9 and 0, the
// tail of g) and whether a decimal point shows whole. mg: the land raised by mg CSS px.
const NUM_TURN = '2356890', NUM_LIFT_MAX = 0.30;
function numLandOf(N, msk, B, mg) {
  const w = B.w, h = B.h, n = w * h, sh = new Uint8Array(n), sd = new Uint8Array(n), md = Math.max(mg, 2);
  for (let x = 0; x < w; x++) {   // shown: open, and with no land within mg cells under it (rows are read bottom up); the
    let last = -1e9;              // point's: 2 cells clear at least
    for (let y = 0; y < h; y++) { const i = y * w + x; if (msk[i * 4] < 126) last = y; sh[i] = y - last > mg ? 1 : 0; sd[i] = y - last > md ? 1 : 0; }
  }
  const G = new Map();
  for (let i = 0; i < n; i++) {
    const R = msk[i * 4], o = R >= 126 ? 1 : 0, c = (R - 153 * o) / 99.45, g = Math.round(msk[i * 4 + 1] / 8);
    if (c <= 0.35 || !g) continue;
    let e = G.get(g); if (!e) G.set(g, e = { rows: new Map() });
    const y = h - 1 - ((i / w) | 0), rw = e.rows.get(y) || [0, 0];   // y from the top
    rw[0]++; rw[1] += g === 15 ? sd[i] : sh[i]; e.rows.set(y, rw);
  }
  const R = { share: 0, hid: [], turn: [], dot: false };
  for (const [g, e] of G) {
    const t = N.gn[g] || '', ys = [...e.rows.keys()], top = Math.min(...ys), H = Math.max(...ys) - top + 1;
    let hid = 0; for (const [, rw] of e.rows) if (rw[1] < 0.5 * rw[0]) hid++;
    const s = hid / H; R.share = Math.max(R.share, s); if (s > 0.2) R.hid.push(t);
    const band = (a, b) => { let c = 0, v = 0; for (const [y, rw] of e.rows) if (y >= top + a * H && y <= top + b * H) { c += rw[0]; v += rw[1]; } return c ? v / c : 1; };
    if ((NUM_TURN.includes(t) && band(0.70, 0.80) < 0.7) || (t.includes('g') && band(0.80, 1) < 0.7)) R.turn.push(t);
    if (g === 15 && hid) R.dot = true;   // a decimal point: not one row of it hidden, and 2 dp clear
  }
  R.ok = !R.hid.length && !R.turn.length && !R.dot;
  return R;
}
// the same at the drift's middle and its four ends (the picture leans pl.lean across and 0.005 up and down)
function numLand(N, pl, mg) {
  N.toScr();
  const B = numBox(N), msk = new Uint8Array(B.w * B.h * 4), lean = pl.lean ?? 0.012, d0 = UV.get('uDrift'), keep = d0 ? d0[1].slice() : [0, 0];
  const R = { ok: true, share: 0, hid: [], turn: [], dot: false };
  for (const [x, y] of [[0, 0], [-lean, -0.005], [lean, -0.005], [-lean, 0.005], [lean, 0.005]]) {
    gl.uniform2f('uDrift', x, y);
    numPasses(N, B, [1], [msk]);
    const r = numLandOf(N, msk, B, mg);
    R.share = Math.max(R.share, r.share); R.dot = R.dot || r.dot;
    for (const t of r.hid) if (!R.hid.includes(t)) R.hid.push(t);
    for (const t of r.turn) if (!R.turn.includes(t)) R.turn.push(t);
    if (!r.ok) R.ok = false;
  }
  gl.uniform2f('uDrift', keep[0], keep[1]);
  return R;
}
// The place's one lift (point 6): the whole number up \`liftP\` dp, the same for every value. report (the check): the land
// rules where it stands, and a failed placement if they don't hold or the lift is over 0.30 of these digits' height.
function numLift(N, pl, mg, report) {
  N.lift = N.front === 2 ? Math.floor(NUM_LIFT_MAX * N.lay.nH / N.lay.k) : N.liftP || 0;   // in front: always the full 0.30
  N.r[1] -= N.lift * N.px1; N.toScr();
  if (!report) return;
  N.land = numLand(N, pl, mg || 0);
  N.placeFail = !N.land.ok || N.lift > Math.floor(NUM_LIFT_MAX * N.lay.nH / N.lay.k);
}
// Point 5: the page's own small lights stay clear of the text's box. Called as the page sets a place's moon: stars and
// moving lights none within 12 dp of the box (and 2 dp for a star's own size), fading back over 3 dp; the moon moved along
// its own height to the side with more free sky, 12 dp clear (24 dp of the chevron), and kept there for the place and hour.
function numMoon(mx, my, R, P, hr) {
  const N = window.__numKeepN || window.__numS;
  if (!N || !N.kr || PLACES[(N.place || 0) % PLACES.length].prefix !== P.prefix) {   // P: the loaded place, not PLACES' own entry
    gl.uniform2f('uNumKa', 0, 1); return mx; }
  const r = N.r, kr = N.kr, dw = N.lay.k * N.pu, dh = N.lay.k * N.pv;   // one dp across and up, in the picture
  const x0 = r[0] + kr[0] * N.pu, x1 = r[0] + kr[2] * N.pu, y0 = r[1] + kr[1] * N.pv, y1 = r[1] + kr[3] * N.pv;
  gl.uniform4f('uNumK', x0 - 14 * dw, y0 - 14 * dh, x1 + 14 * dw, y1 + 14 * dh); gl.uniform2f('uNumKa', 1, 3 * dh);
  const rw = R / (P.day.w / P.day.h), L = x0 - 12 * dw - rw, Rt = x1 + 24 * dw + rw, key = P.prefix + '|' + Math.floor(hr);
  N.moon = N.moon || {};
  if (N.moon[key] == null && mx > L && mx < Rt && my + R > y0 - 12 * dh && my - R < y1 + 12 * dh)
    N.moon[key] = N.pvis[1] - x1 > x0 - N.pvis[0] ? 1 : -1;
  const side = N.moon[key];
  return side > 0 ? Math.max(mx, Rt) : side < 0 ? Math.min(mx, L) : mx;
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
// The second band: each glyph's id where its strokes are (a little grown, so the nearest texel of a stroke has it): every
// digit and unit its own (1..14), a decimal point 15, every label word 16..30, the chevron 31 (it takes the label's ink).
// And each glyph's veil shape (point 4) at one texel per CSS px, for the third band: its strokes grown 9 dp and blurred
// sigma 9 for a digit, grown 5 and sigma 4 for a label word (the chevron goes with the last word).
function numAux(N) {
  const cv = N.cv, W = cv.width, H = cv.height, L = N.lay, k = L.k;
  if (!N.ac || N.ac.width !== W || N.ac.height !== H) { N.ac = document.createElement('canvas'); N.ac.width = W; N.ac.height = H; }
  const a = N.ac.getContext('2d', { willReadFrequently: true });
  a.clearRect(0, 0, W, H); a.lineJoin = 'round'; a.lineWidth = 1.5 * k;
  const gl0 = []; let idD = 1, idL = 16;
  const put = (text, font, ls, x, y, id, grp) => { a.font = font; a.letterSpacing = ls + 'px'; a.fillStyle = a.strokeStyle = 'rgb(' + id * 8 + ',0,0)'; a.strokeText(text, x, y); a.fillText(text, x, y); gl0.push({ id, grp, text, font, ls, x, y }); };
  for (const it of L.items.filter(it => it.i >= 0)) {
    if (!it.big) { put(it.text, it.font, 0, it.x, it.y, Math.min(14, idD++), 0); continue; }
    a.font = it.font; a.letterSpacing = it.ls + 'px'; let x = it.x;
    for (const ch of it.text) {
      const w = a.measureText(ch).width, dot = ch === '.' || ch === ',';
      put(ch, it.font, it.ls, x, it.y, dot ? 15 : Math.min(14, idD++), 0);
      x += w;
    }
  }
  for (const it of L.items.filter(it => it.i < 0)) {
    a.font = it.font; a.letterSpacing = '0px'; let i = 0;
    for (const word of it.text.split(' ')) {
      const x = it.x + a.measureText(it.text.slice(0, i)).width; i += word.length + 1;
      if (word === '·' && idL > 16) { a.fillStyle = a.strokeStyle = 'rgb(' + Math.min(30, idL - 1) * 8 + ',0,0)'; a.strokeText(word, x, it.y); a.fillText(word, x, it.y); }   // no word of its own, but the label's ink (it was drawn in the digits' in a split)
      else if (word) put(word, it.font, 0, x, it.y, Math.min(30, idL++), 1);
    }
  }
  if (L.chev) { numChev(a, L, 0.75 * k, 'rgb(248,0,0)'); const w = gl0.filter(g => g.grp).pop(); if (w) w.chev = true; }
  // a glyph's id only where the canvas drew it solid: its anti-aliased edge and where two glyphs overlap mix the ids (the
  // comma's 120 read as the first label word's 128, so the comma's veil was capped as if it lay under the label); those
  // pixels take the id of a solid neighbour
  const ids = a.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4), ok = new Set(gl0.map(g => g.id * 8)).add(248);
  for (let i = 0; i < out.length; i += 4) out[i] = ids[i + 3] > 191 && ok.has(ids[i]) ? ids[i] : 0;
  for (let it = 0; it < 3; it++) {
    const was = out.slice();
    for (let i = 0; i < W * H; i++) {
      if (!ids[i * 4 + 3] || was[i * 4]) continue;
      const x = i % W, n = (x > 0 && was[i * 4 - 4]) || (x < W - 1 && was[i * 4 + 4]) || (i >= W && was[(i - W) * 4]) || (i < W * H - W && was[(i + W) * 4]);
      if (n) out[i * 4] = n;
    }
  }
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, N.t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, H, W, H, gl.RGBA, gl.UNSIGNED_BYTE, out);
  N.gn = {}; for (const g of gl0) N.gn[g.id] = g.text;
  if (L.chev) N.gn[31] = "›";   // the chevron: read with the last word, but the land rule names it
  N.lastW = Math.max(0, ...gl0.filter(g => g.grp).map(g => g.id));
  // the veil shapes, each in its own small box on the text (CSS px)
  const s = N.mc || (N.mc = document.createElement('canvas')), t = N.mt || (N.mt = document.createElement('canvas'));
  N.gm = {};
  for (const g of gl0) {
    const r = g.grp ? 5 : 9, sig = g.grp ? 4 : 9, e = r + 3 * sig + 2;
    let sg = s.getContext('2d'); sg.setTransform(1, 0, 0, 1, 0, 0); sg.font = g.font; sg.letterSpacing = g.ls + 'px';
    const m = sg.measureText(g.text);
    let x0 = (g.x - m.actualBoundingBoxLeft) / k - e, x1 = (g.x + m.actualBoundingBoxRight) / k + e;
    let y0 = (g.y - m.actualBoundingBoxAscent) / k - e, y1 = (g.y + m.actualBoundingBoxDescent) / k + e;
    if (g.chev) { const c = L.chev, cs = L.fs * k; x1 = Math.max(x1, (c.x + 3.2 * cs) / k + e); y0 = Math.min(y0, c.y / k - e); y1 = Math.max(y1, (c.y + 7.2 * cs) / k + e); }
    x0 = Math.floor(x0); y0 = Math.floor(y0);
    const w = Math.ceil(x1) - x0, h = Math.ceil(y1) - y0;
    s.width = t.width = w; s.height = t.height = h;
    sg = s.getContext('2d'); sg.setTransform(1 / k, 0, 0, 1 / k, -x0, -y0);
    sg.font = g.font; sg.letterSpacing = g.ls + 'px'; sg.fillStyle = sg.strokeStyle = '#fff'; sg.lineJoin = 'round'; sg.lineWidth = 2 * r * k;
    sg.strokeText(g.text, g.x, g.y); sg.fillText(g.text, g.x, g.y);
    if (g.chev) numChev(sg, L, r * k, '#fff');
    const tg = t.getContext('2d', { willReadFrequently: true });
    tg.clearRect(0, 0, w, h); tg.filter = 'blur(' + sig + 'px)'; tg.drawImage(s, 0, 0); tg.filter = 'none';
    const d = tg.getImageData(0, 0, w, h).data, A = new Float32Array(w * h);
    for (let i = 0; i < A.length; i++) A[i] = d[i * 4 + 3] / 255;
    N.gm[g.id] = { x: x0, y: y0, w, h, a: A, grp: g.grp };
  }
  if (N.sv) numVeilTex(N);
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
  // the digits at \`px\` and the label at \`fs\`, each a size down if it would run past
  // the screen's right margin (16 px)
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
  const N = cur || { t: gl.createTexture(), cv, rise: { x: 0, v: 0 }, opt: null, sv: new Float32Array(32), st: new Float32Array(32), sr: new Float32Array(32), ready: false, layN: 0 };
  N.o = o; N.skyless = !!pl.skyless; { const P = o.at || NUM_PLACE[pl.prefix] || [0, 0]; N.mistOn = P[0] === 3; N.front = pl.skyless || N.mistOn ? 0 : P[0]; N.liftP = P[1]; }
  N.leaving = false; N.next = null; N.op = o.op ?? 1;   // (o.at: a placement tried by the placement search)
  N.lay = { k, fs, px, items, chev, top, nH: nA }; N.padC = pad; N.sink = o.sink ?? 0.18;
  // three bands: the text; its glyphs' ids; the veils at one texel per CSS px
  const wc = Math.ceil(cv.width / k), hc = Math.ceil(cv.height / k) + 1;
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, N.t);
  if (N.tw !== cv.width || N.th !== cv.height) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cv.width, cv.height * 2 + hc, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    N.tw = cv.width; N.th = cv.height; N.tt = cv.height * 2 + hc; N.wc = wc; N.hc = hc;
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
  const foot = (NUM_SKYLINE[pl.prefix] ?? pl.hz) + N.sink * nA * v;   // sink: the share of the digits behind the land
  N.r = [x0, foot - (top + nA) * v, cv.width * u, cv.height * v];
  N.h = nA * v * 1.05; if (N.drop == null) N.drop = N.h; if (N.vis == null) N.vis = 0;
  N.toScr = () => {
    const sx0 = toScrX(N.r[0] + pad * u), sx1 = toScrX(N.r[0] + N.r[2] - pad * u);
    const sy0 = toScrY(N.r[1] + pad * 0.6 * v), sy1 = toScrY(N.r[1] + N.r[3] - pad * v);
    N.scr = { x: sx0, y: sy0, w: sx1 - sx0, h: sy1 - sy0, lab: ml ? (lA + lD + lGap + pad * 0.4) / k : 0 };
  };
  N.toScr(); N.px1 = k * v;   // a CSS pixel up, in the picture
  // for the lights (point 5): the text's box on the canvas (label top to the digits' foot, chevron included), the picture's
  // size of a canvas pixel, and the part of the picture on screen; for the drift: the picture's size in CSS px
  N.kr = [pad, pad, right, top + nA]; N.pu = u; N.pv = v; N.pvis = [toPicX(0), toPicX(innerWidth)];
  N.pw = innerHeight * Z * ia; N.ph = innerHeight * Z;
  N.layN++; N.due = 0; N.fast = performance.now() + 1500; N.pend = null;   // a new layout: read at once
  return N;
}
// the place the number stands in: during a melt, the one it melts to (the page moves there only at the melt's last frame)
const numAt = () => (state.fly ? state.fly.to : state.at || 0);
window.__num = async o => {   // places number (see the app's plugins/placesHome.js)
  const cur = window.__numS;
  if (!o || !o.parts || !o.parts.length) { if (cur) { cur.leaving = true; cur.next = null; } return null; }
  const same = cur && !cur.leaving && cur.o.label === o.label && cur.o.parts.length === o.parts.length && (cur.o.px ?? 168) === (o.px ?? 168)
    && (cur.o.fs ?? 1) === (o.fs ?? 1)
    && cur.o.parts.every((p, i) => (p.u != null) === (o.parts[i].u != null) && (p.u == null || p.u === o.parts[i].u)) && cur.place === numAt();
  if (cur && !same) { cur.next = o; cur.leaving = true; return null; }   // the old one sinks first, then this one rises
  const ok = await numFaces();
  const at = (fixed && fixed.place != null ? fixed.place : numAt()) % PLACES.length;
  const N = numLayout(o, cur, ok, PLACES[at], ready(at));
  numLift(N, PLACES[at]);
  N.place = at;
  window.__numS = N;
  const s = N.scr;
  numPost({ numRect: { x: s.x, y: s.y, w: s.w, h: s.h }, fonts: ok });
  return { r: N.r, scr: N.scr, fonts: ok };
};
// Test only (the DESIGN.md 9.6 check): after window.__set(...) has drawn a still frame, lays out each number as the home
// would (its lift, the lights kept clear) and reads it as the home does, then measures the frame as drawn. Per number:
// the inks, each glyph's veil, the contrast predicted and as drawn (the ink's own luminance taken off its strokes), the
// veil drawn under a smooth word, the land rules at the drift's ends, the short runs, and every way to ink it.
// spec.margin: the land raised that many CSS px.
window.__numCheck = async specs => {
  const ok = await numFaces(), at = (fixed && fixed.place != null ? fixed.place : state.at || 0) % PLACES.length, pl = PLACES[at], out = [];
  for (const o of specs) {
    const N = numLayout(o, null, ok, pl, ready(at)); N.place = at;
    numLift(N, pl, o.margin, true);
    window.__numKeepN = N; gNow = [0, 0, 0]; frame(performance.now()); gl.finish();   // the frame drawn with its lights kept clear
    const B = numBox(N), n = B.w * B.h, sz = n * 4, pic = new Uint8Array(sz), msk = new Uint8Array(sz), act = new Uint8Array(sz), vei = new Uint8Array(sz);
    numPasses(N, B, [0, 1], [pic, msk]);
    const C = numCells(pic, msk, B, N, 3), f = numChoose(C, null, 0), op = NUM_OPT[f.oi], dd = op[0] !== 'white', ld = op[1] !== 'white';
    numApply(N, f, C, performance.now());
    numPasses(N, B, [2, 3], [act, vei]);
    const Ya = numLum(act, n), med = a => { a = a.map(i => Ya[i]).sort((p, q) => p - q); return a[a.length >> 1]; };
    const inkY = [C.ink.length >= 12 ? med(C.ink) : numInkY(0, dd, ld), C.inkL.length >= 12 ? med(C.inkL) : numInkY(1, dd, ld)];
    const g = id => N.gn[id] || '', r = x => +(+x).toFixed(3), glyphs = {};
    let under = [], smoothV = 0;
    for (const G of C.glyphs) {
      const pred = f.per[G.id], drawn = numGc(C, G, null, dd, ld, Ya, inkY[G.grp]);
      if (drawn < NUM_PASS[G.grp]) under.push(g(G.id));
      let vmx = 0; if (G.smooth) for (const j of G.jx) { const i = C.U[j] * 4; vmx = Math.max(vmx, vei[i], vei[i + 1]); }
      if (G.smooth) smoothV = Math.max(smoothV, vmx / 255 - (G.mid ? NUM_CAP_MID - NUM_CAP_SMOOTH : 0));   // over a mid-tone sky, 0.12 reads as 0.06
      glyphs[G.id] = [g(G.id), r(f.S[G.id]), r(pred), r(drawn), G.smooth ? 1 : 0, G.grp];
    }
    const land = N.land;
    let landV = 0; if (C.land) for (let i = 0; i < n; i++) if (C.land[i]) landV = Math.max(landV, vei[i * 4], vei[i * 4 + 1]);
    out.push({ ink: op, lvl: f.lvl, vmax: r(f.mist ? 0 : Math.max(...f.S)), mist: f.mist ? r(f.mist.k) : 0, haze: f.haze ? r(f.haze.k) : 0, landV: r(landV / 255), under, smoothV: r(smoothV), glyphs: Object.values(glyphs),
      land: { share: r(land.share), hid: land.hid, turn: land.turn, dot: land.dot, fail: !!N.placeFail, front: N.front }, lift: N.lift, px: N.lay.px,
      hidden: Object.keys(N.gn).map(Number).filter(id => !C.seen.includes(id)).map(g), inkY: inkY.map(r), runs: numRuns(C, f).map(g),
      fits: f.all.map(x => [x.oi, x.lvl, r(x.dSum), r(x.lSum), r(x.vMax), r(x.worst)]) });
    gl.deleteTexture(N.t);
  }
  window.__numKeepN = null;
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
// \`__melt(ms, wait)\`: a workout ended; the place melts to the next one of the journey in \`ms\` (the next place is loaded
// first, as for the page's own flight, for at most \`wait\` ms). Resolves false when a flight is already on its way or the
// place won't load in time, else the name of the place it melts to. While it waits, the place it waits for is kept
// (\`__avenMeltTo\`, read by the frame).
window.__melt = async (ms, wait) => {
  if (state.fly || flyPending) return false;
  const to = ((state.at || 0) + 1) % PLACES.length;
  state.sessions++; state.week++; setFar();
  flyPending = true; window.__avenMeltTo = to;
  // the deadline on the wall clock: the page's own clock stops while the phone sleeps (and while the home holds it)
  const end = Date.now() + (wait || 1e9), late = new Promise((_, no) => setTimeout(no, wait || 1e9));
  let ok = true;
  try { await Promise.race([Promise.all([want(to), progsWait(progFor(PLACES[to], false), progFor(PLACES[to]))]), late]); } catch (e) { ok = false; }
  // a shader compile that held the page past the deadline counts as late too: the home has landed without it by then
  flyPending = false; window.__avenMeltTo = null;
  if (!ok || Date.now() > end) return false;
  if (window.__avenBusy) window.__avenBusy(ms * 0.85 + 6000);   // the melt and the pulse after it, at the screen's full rate
  state.fly = { start: performance.now(), to, ms };
  state.pulseStart = performance.now() + ms * 0.85;
  state.clearUntil = performance.now() + 45000;   // after a workout the weather breaks for you
  try { localStorage.setItem('aven-journey3', JSON.stringify({ sessions: state.sessions, week: state.week, at: to })); } catch (e) {}
  return PLACES[to].name;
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
  // the patch's own text has '·' and '›' in it: the page is read as UTF-8 wherever it is opened (a desktop browser
  // read it as Windows-1252, and the label's middle dot stopped matching)
  return (/<meta charset/i.test(html) ? html : '<meta charset="utf-8">\n' + html)
    .replace(ANCHORS.uniforms, () => UNIFORMS + ANCHORS.uniforms)
    // the measuring passes draw the text's box at one cell per CSS pixel into a small buffer: each cell is told which
    // screen pixel it stands for; on screen (uMeas all 0) nothing changes
    .replace(ANCHORS.fc, () => 'vec2 fc = gl_FragCoord.xy * (1.0 + uMeas.z) + uMeas.xy;')
    .replace(ANCHORS.post, () => POST + ANCHORS.post)
    .replace(ANCHORS.ink, () => INK + ANCHORS.ink)
    .replace(ANCHORS.out, () => '  o = vec4(col, uNumDA > 0.5 ? dA : 1.0);\n#endif')
    .replace(ANCHORS.keep, () => KEEP + ANCHORS.keep)
    // no star in the number's box, and no shooting star, train lamp or mote crossing it
    .replace(ANCHORS.stars, () => ANCHORS.stars + '\n    st *= numKeep(p);')
    .replace(ANCHORS.meteor, () => ANCHORS.meteor.replace(';', ' * numKeep(iA);'))
    .replace(ANCHORS.train, () => ANCHORS.train + '\n  float kH = numKeep(hp), kT = numKeep(tp);')
    .replace(ANCHORS.trainHead, () => ANCHORS.trainHead + ' * kH')
    .replace(ANCHORS.trainTail, () => ANCHORS.trainTail.replace(';', ' * kT;'))
    .replace(ANCHORS.lampF, () => ANCHORS.lampF + ' * kH')
    .replace(ANCHORS.lampR, () => ANCHORS.lampR + ' * kT')
    .replace(ANCHORS.motes, () => ANCHORS.motes.replace(';', ' * numKeep(iA);'))   // nor a seed or a speck of dust
    // the moon moves along its own height to the side with more free sky
    .replace(ANCHORS.moonX, () => ANCHORS.moonX.replace('const', 'let'))
    .replace(ANCHORS.moonR, () => ANCHORS.moonR + '\n    mx = numMoon(mx, my, R, P, hourNow);')
    .replace(ANCHORS.draw, () => DRAW)
    .replace(ANCHORS.mips, () => 'if (pl.wet || window.__frostS) { gl.activeTexture(gl.TEXTURE14);')
    .replace(ANCHORS.api, () => API + ANCHORS.api)
    // the home's melt (DESIGN.md 9.4): a "flight" given its own length in ms is only the melt, under the same sky and
    // light, with no climb, no push and no orbit; the page's own 4.5 s flight is unchanged
    .replace(ANCHORS.flyTime, () => 'fly = Math.min(1, (now - state.fly.start) / (state.fly.ms || FLIGHT_MS));')
    .replace(ANCHORS.melt, () => 'const meltOnly = !!(state.fly && state.fly.ms); ' +
      'const melt = B === A ? 0 : meltOnly ? fly * fly * (3 - 2 * fly) : Math.min(1, Math.max(0, (fly - 0.35) / 0.33));')
    .replace(ANCHORS.uFly, () => "f('uFly', meltOnly ? 0 : fly);")
    .replace(ANCHORS.orbit, () => 'const orbitAmt = meltOnly ? 0 : sm(-4, -6.5, sp.el) *')
    // the home draws the picture at a low steady rate while nothing on it changes (Places.tsx): those longer gaps are
    // chosen, not a phone falling behind, so they never lower the picture's sharpness
    .replace(ANCHORS.gaps, () => '  if (gap < 250 && !window.__avenSlow) {')
    // memory (14 Dec): the next place of the journey is loaded only while a workout is on (the home sets __avenNext),
    // since only finishing one flies there (__melt still loads it first if it is not ready); otherwise it is freed, but
    // never while a flight waits for its place (flyPending; the home's melt names it in __avenMeltTo) or in a test frame
    .replace(ANCHORS.wantNext, () => '  want(atNow).catch(() => {}); if (state.fly || window.__avenNext) want(dest).catch(() => {});')
    .replace(ANCHORS.keepNext, () => '  if (!state.fly) keepOnly(window.__avenNext || fixed || flyPending ? [atNow, dest, drawnAt, window.__avenMeltTo] : [atNow, drawnAt, window.__avenMeltTo]);')
    // each place's depth is read in one channel only (.r): kept as one channel, a quarter of the memory
    .replace(ANCHORS.upload, () => "      if (/_depth\\.jpg$/.test(url)) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);\n      else"
      + ANCHORS.upload.replace(/^ +/, ' '))
    // the Milky Way (its 4096 px picture) shows only in deep night (sun below -13): loaded from -10, freed above -6
    // (test frames load it themselves, in __set)
    .replace(ANCHORS.mwStart, () => '')
    .replace(ANCHORS.sunEl, () => ANCHORS.sunEl + '\n  if (!fixed && sp.el < -10 && !mwTex && !mwLoading && !mwFailed) mwLoad().catch(() => { mwFailed = true; });'
      + '\n  else if (!fixed && sp.el > -6 && mwTex && !mwLoading) { gl.deleteTexture(mwTex.t); mwTex = null; }')
    // one load at a time, shared by the frame and the test frames (__set); a picture that fails isn't asked for again
    .replace(ANCHORS.mwSet, () => '  if (!mwTex) { try { await mwLoad(); } catch (e) {} } mwAt = -1e9;')
    // loaded late (the app opened at night, or the hour jumped), the band fades in over 1.5 s instead of appearing at once
    // (the start is never later than now: the home's hold can wind the page's clock back)
    .replace(ANCHORS.mwShow, () => "f('uMW', mwTex && !P.cityGlow ? Math.min(1, (performance.now() - (mwAt = Math.min(mwAt, performance.now()))) / 1500) * (")
    // a count of the frames really drawn (the home's hold lets a cleared canvas draw once, Places.tsx)
    .replace(ANCHORS.drew, () => '  if (drew) window.__avenDrawn = (window.__avenDrawn || 0) + 1;\n' + ANCHORS.drew)
    // a rare moment (birds, the ice, the ferry, a shooting star) moves fast: drawn at the screen's full rate while it lasts
    .replace(ANCHORS.moment, () => ANCHORS.moment + ' if (window.__avenBusy) window.__avenBusy(250);')
    .replace(ANCHORS.vars, () => ANCHORS.vars + " let mwLoading = null, mwFailed = false, mwAt = -1e9; const mwLoad = () => mwLoading || (mwLoading = loadTex('sky_mw_eq.jpg', 'linear')"
      + '.then(t => { mwLoading = null; if (mwTex) gl.deleteTexture(t.t); else { mwTex = t; mwAt = performance.now(); } return mwTex; }, e => { mwLoading = null; throw e; }));');
}

module.exports = { patchPlaces };
