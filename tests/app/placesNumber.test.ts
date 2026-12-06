import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

// The places-number patch (src/native/plugins/placesNumber.js): it must fit the Places page exactly once at each spot,
// and refuse (so the build copies the page as it is) when the page has changed under it.
const { patchPlaces } = createRequire(import.meta.url)('../../src/native/plugins/placesNumber.js') as {
  patchPlaces: (html: string) => string;
};
const PAGE = 'C:/Users/Omara/Documents/Projects/Aven/Development/home-wallpaper/home/places/aven_home_places.html';
const STUB = [
  'uniform sampler2D uScene;',
  '  col = weather(col, fc, iA, dA);',
  '  use(PQ); gl.bindFramebuffer(gl.FRAMEBUFFER, target); gl.drawArrays(gl.TRIANGLES, 0, 3);',
  'window.__free = () => { fixed = null; };',
].join('\n');

describe('places number patch', () => {
  it('adds the uniforms, the finishing-pass block, the draw and the page API', () => {
    const out = patchPlaces(STUB);
    expect(out).toContain('uniform sampler2D uNumT;');
    expect(out.indexOf('if (uNum.x > 0.0)')).toBeLessThan(out.indexOf('col = weather('));
    expect(out).toContain('window.__num = async o =>');
    expect(out).toContain('gl.bindTexture(gl.TEXTURE_2D, numPrev);');
    expect(out).toContain('"al":0.456');
  });

  it('refuses a page it does not fit', () => {
    expect(() => patchPlaces(STUB.replace('uniform sampler2D uScene;', ''))).toThrow(/uniforms/);
    expect(() => patchPlaces(`${STUB}\n${STUB}`)).toThrow(/2 times/);
  });

  it.skipIf(!existsSync(PAGE))('fits the real Places page (on the PC that has it)', () => {
    expect(patchPlaces(readFileSync(PAGE, 'utf8'))).toContain('window.__num = async o =>');
  });
});
