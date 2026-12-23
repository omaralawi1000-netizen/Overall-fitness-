import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

// The home patch for the Places page (src/native/plugins/placesHome.js): it must fit the page exactly once at each spot,
// and refuse (so the build copies the page as it is) when the page has changed under it.
const { patchPlaces } = createRequire(import.meta.url)('../../src/native/plugins/placesHome.js') as {
  patchPlaces: (html: string) => string;
};
const PAGE = 'C:/Users/Omara/Documents/Projects/Aven/Development/home-wallpaper/home/places/aven_home_places.html';
const STUB = [
  'uniform sampler2D uScene;',
  '  vec2 fc = gl_FragCoord.xy;',
  '  col = weather(col, fc, iA, dA);',
  '  use(PQ); gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.drawArrays(gl.TRIANGLES, 0, 3);',
  '    if (pl.wet) { gl.activeTexture(gl.TEXTURE14); gl.generateMipmap(gl.TEXTURE_2D); }',
  'window.__free = () => { fixed = null; };',
  '  else if (state.fly) { fly = Math.min(1, (now - state.fly.start) / FLIGHT_MS); if (fly >= 1) { state.fly = null; } }',
  '  const melt = B === A ? 0 : Math.min(1, Math.max(0, (fly - 0.35) / 0.33));',
  '  const orbitAmt = sm(-4, -6.5, sp.el) * sm(0, 0.29, fly);',
  "  f('uFly', fly); f('uTime', T);",
  '  col += (h12(fc + fract(T) * 97.0) - 0.5) * (3.0 / 255.0);',
  // the page's small lights, which keep clear of the number
  'vec3 starCol(float bv) {',
  '    vec3 st = realStars(p, sd, mlim, fP) * gStarK * skyK * airK;',
  '  float sky = meteorAt((iA - A) * px, t, sd) * smoothstep(0.3, 0.7, m.r);',
  '  float gh = length((p - hp) * asp), gt = length((p - tp) * asp);',
  '  glow = vec3(1.0) * gh * (0.12 + 0.9 * dusk) + vec3(1.0) * gt * 0.6 * (0.1 + 0.9 * dusk);',
  '  c = mix(c, vec3(1.0), lampF * (0.5 + 0.5 * dusk)); c = mix(c, vec3(0.8), lampR * (0.35 + 0.65 * dusk));',
  '    const mx = 0.5 + P.lit * Math.abs(mp.az - 180) / 110;',
  '    const R = 0.0118 / P.zoom;',
  '  return col + lc * a * uMote.y * band * lit;',
  '  o = vec4(col, 1.0);',
  '#endif',
  // the frame rate, the next place, the uploads and the Milky Way (memory and heat, 14 Dec)
  '  if (gap < 250) {',
  '  want(atNow).catch(() => {}); want(dest).catch(() => {});',
  '  if (!state.fly) keepOnly([atNow, dest, drawnAt]);',
  '      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);',
  "  loadTex('sky_mw_eq.jpg', 'linear').then(t => { mwTex = t; }, () => {}); loadTex('sky_stars.png', 'nearest');",
  '  inkSunEl = sp.el;',
  'let orbitTex = null; let fixed = null;',
  "  if (!mwTex) { try { mwTex = await loadTex('sky_mw_eq.jpg', 'linear'); } catch (e) {} }",
  '  EVP = P.prefix; EVU = [M[0], (now - evNow.t0) / 1000, evNow.a, evNow.b];',
  '  if (drew && !window.__tFirst) {',
  "    f('uMW', mwTex && !P.cityGlow ? (1 - 0.6 * P.dome) : 0);",
].join('\n');

describe('places home patch', () => {
  it('keeps the sharpness at a chosen low rate, the next place only during a workout, depth in one channel, the Milky Way by night', () => {
    const out = patchPlaces(STUB);
    expect(out).toContain('if (gap < 250 && !window.__avenSlow) {');
    expect(out).toContain('if (state.fly || window.__avenNext) want(dest)');
    expect(out).toContain('keepOnly(window.__avenNext || fixed || flyPending ? [atNow, dest, drawnAt, window.__avenMeltTo] : [atNow, drawnAt, window.__avenMeltTo]);');
    expect(out).toContain('gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, img);');
    expect(out).toContain("else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);");
    expect(out).not.toContain("loadTex('sky_mw_eq.jpg', 'linear').then(t => { mwTex = t; }, () => {}); loadTex('sky_stars");
    expect(out).toContain('if (!fixed && sp.el < -10 && !mwTex && !mwLoading && !mwFailed)');
    expect(out).toContain('let mwLoading = null, mwFailed = false, mwAt = -1e9; const mwLoad = () =>');
    expect(out).toContain('if (!mwTex) { try { await mwLoad(); } catch (e) {} } mwAt = -1e9;');
    expect(out).toContain("f('uMW', mwTex && !P.cityGlow ? Math.min(1, (performance.now() - (mwAt = Math.min(mwAt, performance.now()))) / 1500) * (");
    expect(out).toContain('evNow.a, evNow.b]; if (window.__avenBusy) window.__avenBusy(250);');
  });

  it('adds the number, the frost and their page API', () => {
    const out = patchPlaces(STUB);
    expect(out).toContain('uniform sampler2D uNumT;');
    expect(out).toContain('uniform vec3 uFrost;');
    // both are drawn before the weather, so it falls on them
    expect(out.indexOf('if (uNum.x > 0.0)')).toBeLessThan(out.indexOf('col = weather('));
    expect(out.indexOf('if (uFrost.y > 0.0)')).toBeLessThan(out.indexOf('col = weather('));
    expect(out).toContain('window.__num = async o =>');
    expect(out).toContain('window.__frost = y =>');
    // the borrowed texture unit is given back, and the scene keeps its blur levels while the frost shows
    expect(out).toContain('gl.bindTexture(gl.TEXTURE_2D, numPrev);');
    expect(out).toContain('if (pl.wet || window.__frostS)');
    expect(out).toContain('"al":0.456');
  });

  it('keeps the number readable by DESIGN.md 9.6: measured off screen, solid inks, a veil instead of a glow', () => {
    const out = patchPlaces(STUB);
    // the measuring passes map each small cell to its screen pixel; on screen (uMeas 0) fc is the pixel itself
    expect(out).toContain('vec2 fc = gl_FragCoord.xy * (1.0 + uMeas.z) + uMeas.xy;');
    expect(out).toContain('const NUM_AIM = [3.3, 4.8], NUM_PASS = [3.0, 4.5], NUM_CAP = 0.40, NUM_CAP_SMOOTH = 0.06, NUM_CAP_MID = 0.12, NUM_SMOOTH = 1.35;');
    // the label's dark ink is a deeper navy; one ink for both first, a split only as the fallback
    expect(out).toContain('navy: [13 / 255, 26 / 255, 44 / 255], deep: [2 / 255, 5 / 255, 11 / 255], white: [1, 1, 1]');
    expect(out).toContain("const NUM_OPT = [['navy', 'deep'], ['white', 'white'], ['navy', 'white'], ['white', 'deep']];");
    expect(out).toContain("gl.uniform4f('uNumC', c[0], c[1], c[2], 1); gl.uniform4f('uNumL', l[0], l[1], l[2], 1);");
    expect(out).not.toContain('uNumG');
    expect(out).toContain('window.__numCheck = async specs =>');
    // its inks and veils go on after the weather and the grade, which would turn white ink grey
    expect(out.indexOf('col = mix(col, mix(uNumC.rgb, uNumL.rgb, numL), numA);')).toBeGreaterThan(out.indexOf('col = weather('));
    // the number never changes size; each place has one placement for every value (behind with one lift, in front, or
    // Faroe's split by depth), from the PC's table
    expect(out).toMatch(/NUM_PLACE = \{("[a-z]{2}":\[[0-3],\d+\],?){13}\}/);
    expect(out).not.toContain('NUM_PX');
    expect(out).toContain('1.0 - smoothstep(0.22, 0.30, textureLod(uAD, iA, 1.0).r)');
    expect(out).toContain('NUM_LIFT_MAX = 0.30');
    // the page reads as UTF-8 (its label's middle dot), and a word's veil stops at the middle of the gap
    expect(out.startsWith('<meta charset="utf-8">')).toBe(true);
    expect(out).toContain('function numMistFit(C, oi)');   // the beech in its mist (9.6.6)
    expect(out).toContain('function numHazeFit(C, oi)');   // in front: the place's own horizon haze (9.6.6)
    expect(out).toContain('if (C.vland && C.land[C.U[j]]) { kd = 0; kl = 0; }');   // glyph veils only over sky
    expect(out).toContain('o = vec4(col, uNumDA > 0.5 ? dA : 1.0);');   // the depth, for the haze's far edge
    expect(out).toContain('ids[i + 3] > 191 && ok.has(ids[i])');   // a glyph's id only where it is drawn solid
  });

  it("keeps the page's stars, moon and moving lights clear of the number (9.6 point 5)", () => {
    const out = patchPlaces(STUB);
    // declared before use: the uniforms, then numKeep, then the stars that call it
    expect(out.indexOf('uniform vec4 uNumK;')).toBeLessThan(out.indexOf('float numKeep(vec2 p)'));
    expect(out.indexOf('float numKeep(vec2 p)')).toBeLessThan(out.indexOf('st *= numKeep(p);'));
    expect(out).toContain('smoothstep(0.3, 0.7, m.r) * numKeep(iA);');
    expect(out).toContain('float kH = numKeep(hp), kT = numKeep(tp);');
    expect(out).toContain('gh * (0.12 + 0.9 * dusk) * kH');
    expect(out).toContain('0.6 * (0.1 + 0.9 * dusk) * kT;');
    expect(out).toContain('lampF * (0.5 + 0.5 * dusk) * kH');
    expect(out).toContain('lampR * (0.35 + 0.65 * dusk) * kT');
    expect(out).toContain('band * lit * numKeep(iA);');
    // the moon moves along its own height, after its place and radius are known
    expect(out).toContain('let mx = 0.5 + P.lit');
    expect(out.indexOf('const R = 0.0118 / P.zoom;')).toBeLessThan(out.indexOf('mx = numMoon(mx, my, R, P, hourNow);'));
  });

  it("gives the home a 1.5 s melt and leaves the page's own flight as it was", () => {
    const out = patchPlaces(STUB);
    expect(out).toContain('window.__melt = async (ms, wait) =>');
    expect(out).toContain('(state.fly.ms || FLIGHT_MS)');
    // a melt is only the melt: no climb (uFly), no orbit; a flight without ms keeps the page's own timing
    expect(out).toContain("f('uFly', meltOnly ? 0 : fly);");
    expect(out).toContain('const orbitAmt = meltOnly ? 0 :');
    expect(out).toContain('meltOnly ? fly * fly * (3 - 2 * fly) : Math.min(1, Math.max(0, (fly - 0.35) / 0.33))');
  });

  it('refuses a page it does not fit', () => {
    expect(() => patchPlaces(STUB.replace('uniform sampler2D uScene;', ''))).toThrow(/uniforms/);
    expect(() => patchPlaces(`${STUB}\n${STUB}`)).toThrow(/2 times/);
  });

  it.skipIf(!existsSync(PAGE))('fits the real Places page (on the PC that has it)', () => {
    expect(patchPlaces(readFileSync(PAGE, 'utf8'))).toContain('window.__frost = y =>');
  });
});
