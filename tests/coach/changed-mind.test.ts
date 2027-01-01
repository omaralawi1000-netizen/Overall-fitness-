// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { halves } from '../../src/coach/changed-mind';
import { turnLanguage } from '../../src/coach/language';
import { unfinished } from '../../src/coach/quick-log';
import { newTalk, send } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import { startSession } from '../../src/engine/workout';
import { fresh, TZ } from '../engine/helpers';

/**
 * He changes his mind in the middle of a line (OnePlus, 29 Dec). The phone read each half against the food logged just before, so a
 * talk always starts with something logged here: in an empty one every line was right. In a workout and out of one, with a key and without.
 */
const engines: Engine[] = [];
afterEach(() => { while (engines.length) engines.pop()!.close(); });
type Where = { gym?: true; key?: true };
async function talkOf(lang: 'en' | 'da', o: Where = {}) {
  const { e, c } = await fresh(); engines.push(e);
  c.set(Date.parse('2026-11-03T12:30:00+01:00'));
  if (o.gym) await e.commit({ type: 'start', label: 'Start', ops: startSession({ id: 's', now: c.now(), day: '2026-11-03', name: 'Push', slots: [{ exerciseId: 'bench-press', restSec: 90, sets: Array.from({ length: 3 }, () => ({ planned: { kg: 80, reps: 8 } })) }] }).ops });
  const talk = newTalk(); let asked = 0;
  const say = async (text: string, key = !!o.key) => {
    const r = await send(e, talk, text, { now: c.now(), tz: TZ, lang, noKey: !key, ask: async () => { asked++; return { error: 'the Coach', usd: 0, ms: 0 }; } });
    c.tick(60_000);
    return r.ok ? r.answer.shown.text : '';
  };
  const log = () => e.allRecords().filter((r) => !r.deleted).flatMap((r) => (r.kind === 'food' ? [`${r.name.split(/[ ,]/u)[0].toLowerCase()} ${Math.round(r.grams ?? r.ml ?? 0)}${r.meal === 'dinner' ? ' d' : ''}${r.day !== '2026-11-03' ? ' yday' : ''}`] : r.kind === 'water' ? [`water ${r.ml}`] : r.kind === 'healthDay' ? [`slept ${r.sleepMin}`] : r.kind === 'bodyweight' ? [`kg ${r.kg}`] : r.kind === 'activity' ? [`${r.type} ${(r.durationSec ?? 0) / 60}`] : r.kind === 'set' && r.done ? [`set ${r.done.kg}x${r.done.reps}`] : [])).join(' + ') || '-';
  /** the food in the log is of this brand */
  const brand = async (name: string) => { const f = e.all('food')[0]; await e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: [{ op: 'update', id: f.id, set: { brand: name } }] }); };
  return { say, log, brand, asked: () => asked };
}
const PRIOR = '200 g skyr', P = 'skyr 200';
/** language, what is in the log afterwards beside the skyr, the lines */
const ONE: ['en' | 'da', string, ...string[]][] = [
  ['en', 'æble 150', 'a banana, no wait, an apple', 'log a banana and an apple, no wait, just the apple', 'a banana no wait an apple', 'I had a banana, or actually an apple', 'a banana, two eggs and an apple, no just the apple'],
  ['en', 'kyllingebryst 250', '200 g chicken. actually 250', '200 g chicken, no 250', '200 g chicken, make that 250', '200 g chicken wait no it was 250 g'],
  ['en', 'kyllingebryst 200 d', 'I had 200 g chicken for lunch, no wait, dinner'],
  ['en', 'æg 165', 'two eggs, make that three', 'two eggs, sorry, three'],
  ['en', 'banan 120', 'a banana and two eggs, actually no eggs', 'a banana, sorry it\'s late', 'an apple, no wait, an orange, no wait, a banana'],
  ['en', 'water 300', '500 ml water, no wait, 300', '500 ml water and a banana, scratch that, just 300 ml water'],
  ['en', 'jordnøddesmør 20', 'I forgot the peanut butter, about 20 g', 'forgot the peanut butter, 20 g', 'oh and I forgot to log the peanut butter, it was 20 g'],
  ['en', 'banan 120 yday', 'I forgot to log a banana yesterday'],
  ['en', 'slept 390', 'slept 7 hours, no, 6.5'],
  ['en', 'kg 83.5', 'I weigh 82.5, no wait, 83.5'],
  ['en', 'wrestling 60', 'wrestled 90 minutes, actually 60'],
  ['en', '', 'log a banana, no wait, don\'t', 'I had a banana, actually no I didn\'t', 'had chicken and rice, actually pasta', 'two eggs and a banana, make that three', 'a coffee, but no wait, with milk', 'delete the skyr, no wait, keep it'],
  ['da', 'æble 150', 'en banan, nej vent, et æble', 'log en banan og et æble, nej vent, kun æblet'],
  ['da', 'kyllingebryst 250', '200 g kylling, nej 250', '200 g kylling. faktisk 250'],
  ['da', 'æg 165', 'to æg, nej tre'],
  ['da', 'jordnøddesmør 20', 'jeg glemte peanutbutteren, ca. 20 g'],
  ['da', '', 'jeg fik en banan, nej det gjorde jeg ikke'],
];

describe('a change of mind in the middle of a line', () => {
  const lines = ONE.flatMap(([lang, log, ...said]) => said.map((s) => [s, lang, log] as const));
  it.each(lines)('%s', async (s, lang, log) => {
    for (const o of [{}, { gym: true }] as Where[]) {
      const p = await talkOf(lang, o); await p.say(PRIOR);
      expect(await p.say(s)).not.toBe('');
      expect(p.log(), `${o.gym ? 'in' : 'out of'} a workout`).toBe([P, log].filter(Boolean).join(' + '));
    }
  });
  it.each(lines)('with a key the AI reads it: %s', async (s, lang) => {
    for (const o of [{ key: true }, { key: true, gym: true }] as Where[]) {
      const p = await talkOf(lang, o); await p.say(PRIOR, false);
      const was = p.asked(); await p.say(s);
      expect(p.asked()).toBeGreaterThan(was); expect(p.log()).toBe(P);
    }
  });
  it('is no change of mind', () => {
    for (const t of ['no, 250 ml', 'no wait, a banana', 'actually a banana', 'coffee no sugar', 'yesterday’s breakfast but no oats', 'you know what, undo that, just log a banana', 'a banana actually', 'log it, but log one more rep']) expect(halves(t), t).toBeUndefined();
  });
});

describe('“undo that” to “Again?”', () => {
  it.each([['undo that, just log a banana', 'banan 120'], ['undo that', 'banan 120'], ['scrap that, log an apple', 'banan 120 + æble 150'], ['no wait only one', 'banan 120'], ['make it two', 'banan 240'], ['yes', 'banan 120 + banan 120']])('%s', async (s, log) => {
    const p = await talkOf('en'); await p.say('a banana'); expect(await p.say('a banana')).toContain('Again?');
    expect(await p.say(s)).not.toContain('Again?'); expect(p.log()).toBe(log);
  });
  it('with a key', async () => {
    const p = await talkOf('en', { key: true }); await p.say('a banana'); await p.say('a banana');
    await p.say('undo that, just log an apple'); expect(p.asked()).toBe(1); expect(p.log()).toBe('banan 120');
  });
});

describe('the odd answers', () => {
  it('“the last one” is the newest entry, never a food called ONE', async () => {
    for (const s of ['scrap the last one', 'delete the last one', 'forget the last one', 'scrap the last thing']) for (const key of [false, true]) {
      const p = await talkOf('en'); await p.say('500 ml cola zero'); await p.brand('ONE'); const one = p.log(); expect(one).not.toBe('-');
      await p.say('200 g skyr'); await p.say(s, key); expect(p.log(), s).toBe(one);
    }
  });
  it('a count to a question about which or how much', async () => {
    const which = await talkOf('en'); await which.say('had a protein shake'); expect(await which.say('make it two')).toMatch(/^Which/u); await which.say('2'); expect(which.log()).toBe('proteinshake 686');
    const much = await talkOf('en'); await much.say('had some pasta'); await much.say('no wait only one'); expect(much.log()).toBe('pasta 200');
  });
  it('“skip the butter” takes it out of what is asked', async () => {
    const p = await talkOf('en'); await p.say('200 g skyr and butter'); await p.say('skip the butter'); expect(p.log()).toBe('skyr 200');
  });
  it('nothing eaten is nothing to log', async () => {
    expect(await (await talkOf('da')).say('jeg har ikke spist noget endnu')).toContain('ikke noget at logge');
    expect(await (await talkOf('en')).say('I haven’t eaten anything yet')).toContain('nothing to log');
  });
  it('“glem det sidste” with nothing logged says so', async () => { expect(await (await talkOf('da')).say('glem det sidste')).toContain('ikke noget at fortryde'); });
  it('“det var kun et” is a whole line for the microphone', () => { expect(unfinished('det var kun et')).toBe(false); expect(unfinished('jeg spiste en')).toBe(true); });
  it('an English line after a Danish one is answered in English, and the other way round', () => {
    const da = [{ role: 'person' as const, text: 'jeg spiste 200 g skyr' }], en = [{ role: 'person' as const, text: 'I had 200 g skyr' }];
    for (const t of ['two eggs, make that three', 'then another one', 'scrap the last one', 'just two eggs', 'one more']) expect(turnLanguage(t, 'da', da), t).toBe('en');
    for (const t of ['glem det sidste', 'to æg, nej tre', 'en banan', 'kun et', 'også et æble']) expect(turnLanguage(t, 'en', en), t).toBe('da');
    expect(turnLanguage('80 x 8', 'en', da)).toBe('da');
  });
});
