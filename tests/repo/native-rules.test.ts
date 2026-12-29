// Rules for the phone app's code that a slip would break only on a real phone.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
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

  // Android's text field asks everything around it to let go of the touch, and has no pointerEvents: a swipe or a tap that
  // started on one of Food's rolling numbers did nothing (OnePlus, 25 Dec). The View around it can say no
  it('never asks a text field itself to let touches through', () => {
    const bad = files('src/native').filter((f) => {
      const code = readFileSync(f, 'utf8');
      const names = ['TextInput', ...[...code.matchAll(/const (\w+) = Animated\.createAnimatedComponent\(TextInput\)/g)].map((m) => m[1])];
      return new RegExp(`<(${names.join('|')})\\b[^<]*pointerEvents=`).test(code);
    });
    expect(bad, 'put pointerEvents="none" on the View around it').toEqual([]);
  });

  // a sentence with a place in it came out with a hole: the key card said “”, the backup “train at  came along” (both 27 Dec)
  it('says every sentence that has a place for a word with that word', () => {
    const open = new Set(['src/native/coach/session.ts', 'src/coach/words.ts'].flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/(\w+): (['"`])(?:(?!\2).)*\{\w+\}(?:(?!\2).)*\2/g)].map((m) => m[1])));
    expect(open.has('broughtRemind') && open.has('keyThen')).toBe(true);
    const bad = [...files('src/native'), 'src/app/coach.ts'].flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/\bt\('(\w+)'\)/g)].filter((m) => open.has(m[1])).map((m) => `${f}: ${m[1]}`));
    expect(bad).toEqual([]);
  });

  it('gives a sentence its words inside t(), never afterwards', () => {
    const bad = files('src/native').filter((f) => /\bt\([^()]*\)\.replace\(\s*['"`/]\\?\{/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });

  // Press settles at its first drawing whether it listens for a hold; one that came later would never be heard
  it('gives a button a hold always or never', () => {
    const bad = files('src/native').filter((f) => /onLongPress=\{[^}]*(\bundefined\b|&&)/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });

  // the build copies only some folders of src/ next to the app, and Metro sees only the ones it is told about. A folder
  // missing from one of the lists passes every check here and fails the real build (22 Dec: src/progress and src/health)
  it('has every shared folder it imports in all four lists of them', () => {
    const shared = new Set<string>(), seen = new Set<string>(), todo = files('src/native');
    while (todo.length) {
      const f = todo.pop()!;
      if (seen.has(f)) continue;
      seen.add(f);
      for (const [, from] of readFileSync(f, 'utf8').matchAll(/(?:from|import|require)\s*\(?\s*'(\.[^']+)'/g)) {
        const to = join(dirname(f), from), top = to.split(sep)[1];
        if (to.split(sep)[0] !== 'src' || top === 'native') continue;
        shared.add(top);
        const file = [to, `${to}.ts`, `${to}.tsx`, join(to, 'index.ts')].find((x) => /\.tsx?$/.test(x) && existsSync(x));
        if (file) todo.push(file);
      }
    }
    expect(shared.size).toBeGreaterThan(5);
    const lists = { 'src/native/metro.config.js': (d: string) => `'../${d}'`, 'tools/native-app/build-signed.mjs': (d: string) => `'src/${d}'`, 'tools/native-app/run.bat': (d: string) => `"%REPO%\\src\\${d}"`, '.github/workflows/phone-build.yml': (d: string) => `'src/${d}/**'` };
    for (const [file, as] of Object.entries(lists)) expect([...shared].filter((d) => !readFileSync(file, 'utf8').includes(as(d))), file).toEqual([]);
  });
  // On Android the phone's JavaScript asks Java for each of these: Home took 3.7 seconds (OnePlus, 24 Dec). What stays is
  // said once for a screen, never per record.
  it('never compares text or writes a number through the phone\'s own language rules where records are read', () => {
    const bad = files('src').filter((f) => !f.includes(join('src', 'native', 'node_modules')))
      .flatMap((f) => (/\.localeCompare\(/.test(readFileSync(f, 'utf8')) ? [f] : []));
    expect(bad, 'use byText or byName (src/engine/util.ts)').toEqual([]);
  });
  // the job that runs the tests doesn't install the phone app's packages, so such a test only works on a machine that has them
  it('is never imported by a test: what is worth testing lives in the shared folders', () => {
    const bad = readdirSync('tests', { recursive: true, encoding: 'utf8' }).filter((n) => /\.tsx?$/.test(n))
      .filter((n) => /from '[^']*src\/native\//.test(readFileSync(join('tests', n), 'utf8')));
    expect(bad).toEqual([]);
  });
});
