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
].join('\n');

describe('places home patch', () => {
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
    expect(out).toContain('const NUM_AIM = [3.3, 4.8], NUM_PASS = [3.0, 4.5], NUM_CAP = 0.40;');
    expect(out).toContain("navy: [13 / 255, 26 / 255, 44 / 255], white: [1, 1, 1]");
    expect(out).toContain("gl.uniform4f('uNumC', N.c[0], N.c[1], N.c[2], 1);");
    expect(out).not.toContain('uNumG');
    expect(out).toContain('window.__numCheck = async specs =>');
    // its ink and veil go on after the weather and the grade, which would turn white ink grey
    expect(out.indexOf('col = mix(col, uNumC.rgb, numA);')).toBeGreaterThan(out.indexOf('col = weather('));
  });

  it("gives the home a 1.5 s melt and leaves the page's own flight as it was", () => {
    const out = patchPlaces(STUB);
    expect(out).toContain('window.__melt = async ms =>');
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
