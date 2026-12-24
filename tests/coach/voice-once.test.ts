/** The voice test's "say one thing": what is read aloud after a log, and which names the hearing model gets. */
import { expect, it } from 'vitest';
import { names, shortLine } from '../../tools/voice-test/page/once';

it('a log is read as one short line, without calories', () => {
  expect(shortLine(['logged 500 g Skyr + 200 g Blueberries + 30 g Corn flakes, average values · 542 kcal, 59 g protein'])).toBe('Logged, 500 grams of Skyr, 200 grams of Blueberries and 30 grams of Corn flakes.');
  expect(shortLine(['loggede Rye bread with mackerel, 240 g (560 kcal, 29 g protein)', 'loggede 500 ml vand'])).toBe('Logget, Rye bread with mackerel, 240 gram. Logget, 500 milliliter vand.');
  expect(shortLine(['logged 500 g Skyr · 315 kcal · yesterday'])).toBe('Logged, 500 grams of Skyr, yesterday.');
  expect(shortLine(['logged 84.2 kg'])).toBe('Logged, 84.2 kilos.');
  expect(shortLine(['changed Rice 620 → 300 g'])).toBe('Changed Rice 620 to 300 grams.');
  expect(shortLine(['undid: 500 ml water'])).toBe('Undid: 500 milliliters of water.');
});

it('the hearing model gets Danish food names, and nothing it would refuse', () => {
  const known = names([], 0);
  expect(known).toContain('skyr');
  expect(known.length).toBeLessThanOrEqual(90);
  expect(known.join('')).not.toMatch(/[<>\r\n]/u);
});
