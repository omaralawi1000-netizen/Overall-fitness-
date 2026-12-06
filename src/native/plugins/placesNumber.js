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
//   window.__num({ text: '72', x: 0.5, y: <centre, default just above the horizon>, h: 0.09, op: 1,
//                  sink: 0.3, color: [1, 1, 1], z: 0.45, font: '600 256px system-ui' })   // or window.__num(null) to hide it
// The answer is the rect used ({ x, y, w, h }) so the app can line other things up with it.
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
window.__num = o => {   // places number (see the app's plugins/placesNumber.js)
  const old = window.__numS;
  if (!o || !o.text) { if (old) gl.deleteTexture(old.t); window.__numS = null; return null; }
  const at = (fixed && fixed.place != null ? fixed.place : state.at || 0) % PLACES.length, pl = PLACES[at], tx = ready(at);
  const font = o.font || '600 256px system-ui, sans-serif', cv = document.createElement('canvas'), g = cv.getContext('2d');
  g.font = font;
  const m = g.measureText(o.text), asc = m.actualBoundingBoxAscent, dsc = m.actualBoundingBoxDescent, pad = 8;
  cv.width = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight) + 2 * pad;
  cv.height = Math.ceil(asc + dsc) + 2 * pad;
  g.font = font; g.fillStyle = '#fff'; g.fillText(o.text, pad + m.actualBoundingBoxLeft, pad + asc);
  const t = old ? old.t : gl.createTexture();
  gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const ia = tx ? tx.day.w / tx.day.h : 1440 / 3120, h = o.h ?? 0.09, w = h * (cv.width / cv.height) / ia;
  const x = o.x ?? 0.5, y = o.y ?? (NUM_SKYLINE[pl.prefix] ?? pl.hz) - (0.5 - (o.sink ?? 0.3)) * h;   // sink: the share of it behind the land
  const r = [x - w / 2, y - h / 2, w, h];
  window.__numS = { t, r, op: o.op ?? 1, z: o.z ?? 0.45, c: o.color || [1, 1, 1] };
  return { x: r[0], y: r[1], w, h };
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
