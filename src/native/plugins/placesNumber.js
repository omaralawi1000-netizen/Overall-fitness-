// Lets the Places page draw one short text (today's number) inside the picture: behind the land, in front of the sky.
// Applied as a text patch when withPlaces copies the page into the app; the wallpaper's own folder is never changed.
// Inert until the app calls window.__num(...) in the page: with no number set, the finishing pass skips the block.
//
// Why inside the page and not a cut-out on top in the app: the page moves its picture every frame (a 2.5 % breathing
// zoom over about three minutes, a drift of up to 1.8 % across, the march through the depth map that shifts near
// things more than far ones, the flight between places). A still cut-out laid over it in the app slides off the skyline
// by tens of pixels; drawn in the finishing pass at the same line of sight as the picture (iA), it can't.
//
// Where it shows: the place's own sky mask (red channel, the same one the page draws its sky from). Places without a
// sky (the beech forest) use the depth map instead: the text stands at depth z, and anything nearer covers it.
// It is drawn before the weather, the motes, the mist, the night floor and the film grade, so those fall on it too.
//
// The page API (all in picture coordinates: 0..1 across and down the photo, where the place's horizon is P.hz):
//   await window.__num({ text: '98', unit: 'g', label: 'protein left today', px: 124, sink: 0.25, color: [1, 1, 1],
//                        op: 1, z: 0.45, x: 0.5 })   // or window.__num(null) to hide it
// Sizes are in the page's CSS pixels as on screen (number px, unit px * 0.2, label 15, Geist ExtraLight / Regular /
// Medium). It stands centred on the number, its foot sunk `sink` of its height behind the place's skyline.
// The answer is the rect used in picture coordinates ({ x, y, w, h }) and which fonts loaded.
'use strict';

const ANCHORS = {
  uniforms: 'uniform sampler2D uScene;',
  post: '  col = weather(col, fc, iA, dA);',
  draw: '  use(PQ); gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.drawArrays(gl.TRIANGLES, 0, 3);',
  api: 'window.__free = () => { fixed = null; };',
};

const UNIFORMS = `uniform sampler2D uNumT;          // places number: the text, white on clear (alpha)
uniform vec4 uNumR;                // its rect in the picture: x, y, w, h
uniform vec4 uNum;                 // x opacity (0 = off), y its depth (places without a sky), z 1 = no sky (use depth)
uniform vec3 uNumC;                // its colour, before the weather and the film grade
`;

const POST = `  if (uNum.x > 0.0) {   // places number: behind the land, at this pixel's own line of sight into the picture
    vec2 nt = (iA - uNumR.xy) / uNumR.zw;
    if (nt.x > 0.0 && nt.y > 0.0 && nt.x < 1.0 && nt.y < 1.0) {
      float na = texture(uNumT, nt).a;
      float open = uNum.z > 0.5 ? 1.0 - smoothstep(uNum.y - 0.015, uNum.y + 0.015, dA)
                                : smoothstep(0.35, 0.85, texture(uAM, iA).r);
      col = mix(col, uNumC, na * open * uNum.x);
    }
  }
`;

// Unit 11 holds the night plate, which only the scene pass reads; it is lent to the number for the finishing pass
// and given back right after, so no other sampler sees the change (WebGL 2 promises 16 units, and all 16 are taken).
const DRAW = `  if (window.__numS) {
    const N = window.__numS;
    gl.uniform4f('uNumR', N.r[0], N.r[1], N.r[2], N.r[3]);
    gl.uniform4f('uNum', N.op, pl.skyless ? N.z : 0, pl.skyless ? 1 : 0, 0);
    gl.uniform3f('uNumC', N.c[0], N.c[1], N.c[2]);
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
  sf: 0.442, tr: 0.347, ci: 0.537 };

const API = `const NUM_SKYLINE = ${JSON.stringify(SKYLINE)};
// Geist, copied next to the page by withPlaces (fonts/); the system face if it can't load.
const numFaces = () => window.__numFonts || (window.__numFonts = Promise.all([
  ['AvenNum', 'Geist_200ExtraLight'], ['AvenUnit', 'Geist_400Regular'], ['AvenLabel', 'Geist_500Medium'],
].map(([f, file]) => new FontFace(f, 'url(fonts/' + file + '.ttf)').load().then(ff => { document.fonts.add(ff); return true; }, () => false))));
window.__num = async o => {   // places number (see the app's plugins/placesNumber.js)
  if (!o || !o.text) { if (window.__numS) gl.deleteTexture(window.__numS.t); window.__numS = null; return null; }
  const ok = await numFaces();
  const at = (fixed && fixed.place != null ? fixed.place : state.at || 0) % PLACES.length, pl = PLACES[at], tx = ready(at);
  const k = Math.min(3, window.devicePixelRatio || 2), px = o.px ?? 124;
  const fN = (ok[0] ? 'AvenNum, ' : '200 ') + 'system-ui, sans-serif', fU = (ok[1] ? 'AvenUnit, ' : '') + 'system-ui, sans-serif', fL = (ok[2] ? 'AvenLabel, ' : '500 ') + 'system-ui, sans-serif';
  const cv = document.createElement('canvas'), g = cv.getContext('2d');
  const font = (size, f) => { g.font = (size * k) + 'px ' + f; };
  font(px, fN); const mn = g.measureText(o.text);
  const nL = mn.actualBoundingBoxLeft, nW = nL + mn.actualBoundingBoxRight, nA = mn.actualBoundingBoxAscent, nD = Math.max(0, mn.actualBoundingBoxDescent);
  const uPx = o.unitPx ?? Math.round(px * 0.2);
  font(uPx, fU); const mu = o.unit ? g.measureText(o.unit) : null;
  const uW = mu ? mu.actualBoundingBoxLeft + mu.actualBoundingBoxRight : 0, uA = mu ? mu.actualBoundingBoxAscent : 0, uGap = mu ? 0.04 * px * k : 0;
  font(15, fL); const ml = o.label ? g.measureText(o.label) : null;
  const lW = ml ? ml.actualBoundingBoxLeft + ml.actualBoundingBoxRight : 0, lA = ml ? ml.actualBoundingBoxAscent : 0, lD = ml ? Math.max(0, ml.actualBoundingBoxDescent) : 0;
  const lGap = ml ? 0.1 * px * k : 0, pad = 6 * k;
  const half = Math.max(nW / 2 + uGap + uW, lW / 2) + pad;
  const top = pad + (ml ? lA + lD + lGap : 0);   // where the number's top is in the canvas
  cv.width = Math.ceil(half * 2); cv.height = Math.ceil(top + nA + nD + pad);
  const cx = cv.width / 2;
  g.fillStyle = '#fff';
  font(px, fN); g.fillText(o.text, cx - nW / 2 + nL, top + nA);
  if (mu) { font(uPx, fU); g.fillText(o.unit, cx + nW / 2 + uGap + mu.actualBoundingBoxLeft, top + uA + 0.06 * px * k); }
  if (ml) { font(15, fL); g.fillText(o.label, cx - lW / 2 + ml.actualBoundingBoxLeft, pad + lA); }
  const t = window.__numS ? window.__numS.t : gl.createTexture();
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // canvas pixels to picture coordinates: the photo fills the screen's height at the place's zoom (and the breathing's mean)
  const ia = tx ? tx.day.w / tx.day.h : 1440 / 3120, Z = (pl.zoom || 1) * 1.0125, H = innerHeight * k * Z;
  const v = 1 / H, u = 1 / (H * ia), pan = pl.pan || [0, 0];
  const x = o.x ?? 0.5 - pan[0];
  const foot = (NUM_SKYLINE[pl.prefix] ?? pl.hz) + (o.sink ?? 0.25) * nA * v;   // sink: the share of the number behind the land
  const r = [x - cx * u, foot - (top + nA) * v, cv.width * u, cv.height * v];
  window.__numS = { t, r, op: o.op ?? 1, z: o.z ?? 0.45, c: o.color || [1, 1, 1] };
  return { x: r[0], y: r[1], w: r[2], h: r[3], fonts: ok };
};
`;

function patchPlaces(html) {
  for (const [k, a] of Object.entries(ANCHORS)) {
    const n = html.split(a).length - 1;
    if (n !== 1) throw new Error(`placesNumber: anchor "${k}" found ${n} times (the Places page changed)`);
  }
  return html
    .replace(ANCHORS.uniforms, () => UNIFORMS + ANCHORS.uniforms)
    .replace(ANCHORS.post, () => POST + ANCHORS.post)
    .replace(ANCHORS.draw, () => DRAW)
    .replace(ANCHORS.api, () => API + ANCHORS.api);
}

module.exports = { patchPlaces };
