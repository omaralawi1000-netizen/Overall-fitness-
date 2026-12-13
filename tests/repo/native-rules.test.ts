// Rules for the phone app's code that a slip would break only on a real phone.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (n === 'node_modules' || n === 'android' || n === 'ios') return [];
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

describe('the phone app', () => {
  it('never animates an Image itself (with the synchronous-props setting on, it froze the app: OnePlus, 13 Dec)', () => {
    const bad = files('src/native').filter((f) => /Animated\.Image\b|createAnimatedComponent\(\s*Image\b/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});
