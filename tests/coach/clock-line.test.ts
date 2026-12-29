// A clock in what he ate, drank or did, read on the phone without a key (src/coach/clock-line.ts; the OnePlus, 29 Dec 2026).
import { afterEach, expect, it } from 'vitest';
import { coachChat, type Kept } from '../../src/coach/chat';
import type { Engine } from '../../src/engine/engine';
import type { Activity, FoodLog, Water } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { startSession } from '../../src/engine/workout';
import { clock, fresh, TZ } from '../engine/helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
// Tuesday 22 December 2026, 18:10
const on = (day: string, time: string) => Date.parse(`${day}T${time}:00+01:00`);
async function talk(o: { lang?: 'en' | 'da'; time?: string; gym?: true } = {}) {
  const c = clock(on('2026-12-01', '10:00')), { e } = await fresh({ c }), lang = o.lang ?? 'en', map = new Map<string, string>();
  open.push(e);
  await e.commit({ type: 't', label: 't', ops: [{ op: 'create', record: { id: 'settings', kind: 'settings', language: lang, dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} } as unknown as NewRecord }] });
  c.set(on('2026-12-22', o.time ?? '18:10'));
  if (o.gym) await e.commit({ type: 'start', label: 'Start', ops: startSession({ id: 's', now: c.now(), day: '2026-12-22', name: 'Push', slots: [{ exerciseId: 'bench-press', restSec: 90, sets: Array.from({ length: 3 }, () => ({ planned: { kg: 80, reps: 8 } })) }] }).ops });
  const kept: Kept = { get: (k, x) => (map.has(k) ? JSON.parse(map.get(k)!) : x), put: (k, v) => { map.set(k, JSON.stringify(v)); return true; } };
  const chat = coachChat({ engine: () => e, hasKey: () => false, kept, lang: () => lang, tz: () => TZ, now: () => c.now(), ask: async () => ({ error: 'KEY CARD', usd: 0, ms: 0 }) });
  const say = async (text: string) => {
    if (!chat.canAnswerLocally(text)) return { text: 'KEY CARD', did: [] as string[] };
    chat.mine(text); const r = await chat.answer(text); c.set(c.now() + 1000);
    return r.ok ? { text: r.msg.text, did: (r.msg.a?.did ?? []).map((d) => d.label) } : { text: r.error, did: [] };
  };
  const live = <T>(kind: string) => e.allRecords().filter((r) => r.kind === kind && !r.deleted) as unknown as T[];
  return { e, say, foods: () => live<FoodLog>('food'), waters: () => live<Water>('water'), sports: () => live<Activity>('activity') };
}
const FOOD = '1 × Banana (about 120 g) · 112 kcal, 1 g protein', SKYR = '200 g Skyr, 0.2 % fat · 140 kcal, 22 g protein';

it.each([
  ['Ate a banana at 14:30', '14:30'], ['a banana at 2', '14:00'], ['had a banana at 8 in the morning', '08:00'], ['ate a banana around half past two', '14:30'], ['had a banana 14:30', '14:30'], ['had a banana at 2pm', '14:00'],
])('%s', async (text, time) => {
  const t = await talk(); expect((await t.say(text)).did).toEqual([`logged ${FOOD} · ${time}`]);
  expect(t.foods().map((f) => [f.day, f.at])).toEqual([['2026-12-22', on('2026-12-22', time)]]);
});
it('the meal is the one of that time', async () => {
  const t = await talk(); await t.say('ate two eggs at 8'); await t.say('ate 200 g chicken for lunch at 12:30');
  expect(t.foods().map((f) => f.meal)).toEqual(['breakfast', 'lunch']);
});
it('water and another day', async () => {
  const t = await talk(); expect((await t.say('500 ml water at 10:15')).did).toEqual(['logged 500 ml water · 10:15']); expect(t.waters()[0].at).toBe(on('2026-12-22', '10:15'));
  expect((await t.say('had a banana at 2pm yesterday')).did).toEqual([`logged ${FOOD} · Mon 21 Dec · 14:00`]); expect([t.foods()[0].day, t.foods()[0].at]).toEqual(['2026-12-21', on('2026-12-21', '14:00')]);
});
it('late last night, said in the morning, is yesterday; a time still to come logs nothing', async () => {
  const early = await talk({ time: '08:00' }); expect((await early.say('had a banana at 22:30')).did).toEqual([`logged ${FOOD} · Mon 21 Dec · 22:30`]);
  const t = await talk(); expect(await t.say('had a banana at 21')).toEqual({ text: 'It isn’t 21:00 yet, so nothing is logged. Tell me when you’ve had it.', did: [] });
  expect(await t.say('football from 19 to 20')).toEqual({ text: 'It isn’t 20:00 yet, so nothing is logged. Tell me when it’s done.', did: [] }); expect([t.foods(), t.sports()]).toEqual([[], []]);
});
it.each([
  ['went for a walk from 7.15 to 8', 'logged walk, 45 min · 07:15', '07:15', 45], ['walked from 7 to 8', 'logged walk, 60 min · 07:00', '07:00', 60], ['walk 7:15-8:00', 'logged walk, 45 min · 07:15', '07:15', 45],
  ['ran 5 km from 7 to 7:30', 'logged run, 5 km, 30 min · 07:00', '07:00', 30], ['wrestling from 16 to 17:30', 'logged wrestling, 90 min · 16:00', '16:00', 90], ['cycled between 3 and 4', 'logged cycling, 60 min · 15:00', '15:00', 60],
  ['swam from 6.30 to 7.15 this morning', 'logged swim, 45 min · 06:30', '06:30', 45],
])('%s', async (text, label, start, min) => {
  const t = await talk(); expect((await t.say(text)).did).toEqual([label]); expect(t.sports().map((a) => [a.startAt, a.durationSec])).toEqual([[on('2026-12-22', start), min * 60]]);
});
it('football yesterday from 19 to 20', async () => { const t = await talk(); expect((await t.say('football 19 to 20 yesterday')).did).toEqual(['logged Football, 60 min · Mon 21 Dec · 19:00']); });
it.each([
  ['jeg spiste en banan kl. 14.30', 'loggede 1 × Banan (ca. 120 g) · 112 kcal, 1 g protein · 14:30'], ['spiste en banan halv tre', 'loggede 1 × Banan (ca. 120 g) · 112 kcal, 1 g protein · 14:30'],
  ['gik en tur fra 7.15 til 8', 'loggede gåtur, 45 min · 07:15'], ['brydning fra 16 til 17.30', 'loggede brydning, 90 min · 16:00'],
])('%s', async (text, label) => { const t = await talk({ lang: 'da' }); expect((await t.say(text)).did).toEqual([label]); });
it('two things with a time each, also when one has to be asked about', async () => {
  const t = await talk(); expect((await t.say('had a banana at 14:30 and 200 g skyr at 16')).did).toEqual([`logged ${FOOD} · 14:30`, `logged ${SKYR} · 16:00`]);
  const u = await talk(), r = await u.say('a banana at 14:30 and coffee at 15'); expect(r.did).toEqual([`logged ${FOOD} · 14:30`]); expect(r.text).toContain('how many grams of coffee was it'); expect(r.text).not.toContain('Nothing is logged');
  expect((await u.say('200')).did).toEqual(['logged 200 ml Coffee, beverage · 2 kcal, 0 g protein · 15:00']);
});
it('the answer to "which one?" keeps the time', async () => { const t = await talk(); await t.say('had a cola at 15'); await t.say('the first one'); expect(t.foods()[0].at).toBe(on('2026-12-22', '15:00')); });
it('"no, at 15" puts the time right, and Undo puts it back', async () => {
  const t = await talk(); await t.say('ate a banana at 14:30'); expect((await t.say('no, at 15')).did).toEqual(['changed Banana → 15:00']); expect(t.foods()[0].at).toBe(on('2026-12-22', '15:00'));
  await t.say('undo that'); expect(t.foods()[0].at).toBe(on('2026-12-22', '14:30'));
  expect((await t.say('went for a walk')).did).toEqual(['logged walk']); expect((await t.say('from 7.15 to 8')).did).toEqual(['changed walk, 45 min → 07:15']);
  await t.say('ate a banana'); expect(await t.say('at 21')).toEqual({ text: 'It isn’t 21:00 yet, so the time stays as it was.', did: [] });
});
it('what is no clock stays what it was: a set, a score, a time run in, a night', async () => {
  const t = await talk({ gym: true }); expect((await t.say('80 for 8')).did.length).toBe(1); expect((await t.say('had a banana at 14:30')).did).toEqual([`logged ${FOOD} · 14:30`]);
  expect((await t.say('80 at 8')).did.join()).not.toContain('08:00'); expect(t.foods()).toHaveLength(1);
  const u = await talk(); for (const x of ['football 3-2', 'ran 5 km 22:30']) expect((await u.say(x)).did.join()).not.toMatch(/· \d\d:\d\d/u); expect((await u.say('slept from 23 to 7')).did).toEqual(['logged sleep 8 h']);
});
it('"my usual breakfast" is not yesterday’s when the breakfasts differ (the OnePlus: 273 g potatoes)', async () => {
  const t = await talk(); await t.say('had 2 eggs for breakfast on sunday'); await t.say('had 273 g potatoes for breakfast yesterday'); expect(t.foods().map((f) => f.day)).toEqual(['2026-12-20', '2026-12-21']);
  const r = await t.say('log my usual breakfast'); expect(r.did).toEqual([]); expect(r.text).toContain('I can’t find one breakfast you mostly have');
  const u = await talk({ time: '18:20' }); await u.say('had 200 g skyr for breakfast yesterday'); expect((await u.say('log my usual breakfast')).did).toHaveLength(1);
});
