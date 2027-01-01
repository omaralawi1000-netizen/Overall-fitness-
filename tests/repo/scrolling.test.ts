import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// A finger that stops a gliding page must not press the button it lands on (src/native/ui/Press.tsx, OnePlus 23 Dec).
// Press only knows the page glides when the page says so: `<Scrolls>{(moves) => <ScrollView {...moves}>`, or ui/Screen.
it('every scrolling page and list in the phone app tells its buttons when it moves', () => {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'src/native'], { encoding: 'utf8' }).split('\n').filter((f) => f.endsWith('.tsx') && existsSync(f));
  const silent = files.filter((f) => f !== 'src/native/ui/Screen.tsx').flatMap((f) =>
    [...readFileSync(f, 'utf8').matchAll(/<(?:\w+\.)?\w*(?:ScrollView|FlatList|SectionList)(?=[\s>])(?! \{\.\.\.moves\})/g)].map((m) => `${f}: ${m[0]}`));
  expect(silent).toEqual([]);
});
