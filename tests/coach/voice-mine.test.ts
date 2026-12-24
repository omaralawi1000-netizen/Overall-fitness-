/**
 * The voice test on his own old Aven log: how old it is, and what the voice gets at the start.
 * On the PC that has the files, what the voice would get is written beside the talks, never printed:
 *   A2_OLD_FILES="C:/…/one.json;C:/…/two.json" A2_SHEET="C:/Users/…/.aven-voice-test/sheet.txt" npx vitest run --silent=false tests/coach/voice-mine.test.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { IDBFactory } from 'fake-indexeddb';
import { expect, it } from 'vitest';
import { coachChat, type Kept } from '../../src/coach/chat';
import { dated } from '../../src/coach/look-back';
import { liveTalk } from '../../src/coach/live-talk';
import { Engine } from '../../src/engine/engine';
import { habits } from '../../src/food/recent';
import { asItStood, bringMine, withThen, type Backup } from '../../tools/voice-test/page/mine';
import { madeUpOldAven } from '../engine/fixtures/madeUp';
import { oldData } from '../engine/fixtures/oldBackup';

const TZ = 'Europe/Copenhagen', backup = (text: string): Backup => ({ at: Date.parse(JSON.parse(text).exportedAt), text });
async function opened(files: Backup[], now: number) {
  const e = await Engine.open({ idb: new IDBFactory(), name: 'a2.voice', now: () => now, tz: () => TZ });
  const until = await bringMine(e, files), then = asItStood(e.allRecords(), until, now, TZ);
  const kept: Kept = { get: (_k, or) => or, put: () => {} };
  const chat = coachChat({ engine: () => e, kept, lang: () => 'en', tz: () => TZ, now: () => now, ask: async () => ({ error: 'none', usd: 0, ms: 0 }) });
  const live = liveTalk({ chat, engine: () => e, now: () => now, tz: () => TZ, lang: () => 'en', say: () => {}, know: () => {} });
  const said = withThen(live.start().instructions, then);
  live.stop();
  return { e, until, then, said };
}
const old = madeUpOldAven(oldData), LAST = JSON.parse(old).exportedAt as string, DAY = 86_400_000;

it('an old copy: its last day is said, and how things stood then comes with it', async () => {
  const { until, then, said, e } = await opened([backup(old)], Date.parse(LAST) + 40 * DAY);
  expect(until).toBe(LAST.slice(0, 10));
  expect(said).toMatch(/In it the last workout in the gym is from \w+day 20\d\d-\d\d-\d\d, the last food is from \w+day /u);
  expect(said).toMatch(/the last night of sleep is from \w+day/u);
  expect(said).toContain('0 finished sessions logged');
  // the lifts stand once, as they were
  expect(said.match(/^LIFTS/gmu)).toHaveLength(1);
  expect(said).not.toContain('STEP RECORD');
  expect(then).toMatch(/AS IT STOOD ON [\s\S]*[1-9]\d* finished sessions logged[\s\S]*LIFTS/u);
  expect(then).not.toMatch(/^(?:PLAN|MEMORY|USUAL|TODAY|NOW)/mu);
  expect(e.all('session').length).toBeGreaterThan(10);
});

it('a copy from today needs no word about its age', async () => {
  const { then, said } = await opened([backup(old)], Date.parse(LAST) + 1800_000);
  expect(then).toBe('');
  expect(said).not.toContain('ABOUT THIS LOG');
});

it('a newer file is added to the older one, whatever order they come in', async () => {
  const later = JSON.parse(old), at = Date.parse(LAST) + 3 * DAY;
  later.exportedAt = new Date(at).toISOString();
  later.data.weights = [...later.data.weights, { id: 'new-one', date: later.exportedAt.slice(0, 10), kg: 81.1, at }];
  const a = await opened([backup(JSON.stringify(later)), backup(old)], at + 20 * DAY), b = await opened([backup(old)], at + 20 * DAY);
  // the file is newer, the last thing he ate or lifted in it is not
  expect(a.until).toBe(b.until);
  expect(a.said).toContain(`the last weigh-in is from ${dated(later.exportedAt.slice(0, 10))}`);
  expect(a.e.all('bodyweight').length).toBe(b.e.all('bodyweight').length + 1);
});

it('what his real file got wrong: water typed in litres, and quick entries are not a food he usually eats', async () => {
  const odd = JSON.parse(old), at = Date.parse(LAST);
  const goals = (function find(x: unknown): Record<string, unknown> | undefined {
    if (!x || typeof x !== 'object') return undefined;
    return 'waterMl' in x && 'kcal' in x ? x as Record<string, unknown> : Object.values(x).map(find).find(Boolean);
  })(odd.data.settings ?? odd.data);
  expect(goals).toBeDefined();
  goals!.waterMl = 3;
  const { e } = await opened([backup(JSON.stringify(odd))], at + DAY);
  expect(e.all('settings').at(-1)?.targets?.waterMl).toBe(3000);
  const food = e.all('food')[0], quick = [1, 2, 3].map((i) => ({ ...food, id: `q${i}`, name: 'Quick entry', dataSource: 'quick' as const, at }));
  expect(habits(quick, at).map((h) => h.name)).toEqual([]);
  expect(habits(quick.map((q) => ({ ...q, dataSource: food.dataSource, name: 'Skyr' })), at).map((h) => h.name)).toEqual(['Skyr']);
});

const REAL = (process.env.A2_OLD_FILES ?? '').split(';').filter(Boolean);
it.skipIf(!REAL.length)('his own files', async () => {
  const { said, then, until } = await opened(REAL.map((f) => backup(readFileSync(f, 'utf8'))), Date.now());
  console.log(`up to ${until}; ${said.length} characters for the voice, ${then.length} of them how it stood then`);
  if (process.env.A2_SHEET) writeFileSync(process.env.A2_SHEET, said);
  // GPT-Live takes 16,384 tokens of instructions; a line of figures is about 2.7 characters a token
  expect(said.length).toBeLessThan(42_000);
});
