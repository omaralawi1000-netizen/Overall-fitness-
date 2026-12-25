// The Coach's mic (hear.ts) with a pretend phone listening: what stands in the field, what is sent, and what waits.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hearing, likelyWords, spokenIn, type HeardNow } from '../../src/coach/hear';
import { newTalk, send } from '../../src/coach/send';
import { startSession } from '../../src/engine/workout';
import { fresh, TZ } from '../engine/helpers';

function mic() {
  const did: string[] = [], field: string[] = [];
  const h = hearing({
    ear: { listen: () => did.push('listen'), stop: () => did.push('stop'), cancel: () => did.push('cancel') },
    words: (t) => field.push(t), line: (t) => did.push(`sent: ${t}`), ended: (why) => did.push(`ended: ${why}`), state: (x) => did.push(x), patience: 2500,
  });
  const say = (what: HeardNow['what'], text = '') => h.heard({ what, text });
  return { h, did, field, say, last: () => did.at(-1) };
}

describe('one thing said', () => {
  it('stands in the field as it is heard, and is sent at the pause', () => {
    const m = mic(); m.h.start(); m.say('ready'); m.say('words', '300 g'); m.say('words', '300 g skyr'); m.say('done', '300 g skyr, a banana.');
    expect(m.field).toEqual(['300 g', '300 g skyr', '300 g skyr, a banana.']);
    expect(m.did).toEqual(['starting', 'listen', 'on', 'cancel', 'off', 'sent: 300 g skyr, a banana']);
  });
  it('listens on after a word that calls for more, and sends it as one line', () => {
    const m = mic(); m.h.start(); m.say('ready'); m.say('done', '300 g rice and');
    expect(m.last()).toBe('listen');
    m.say('ready'); m.say('words', '200 g'); expect(m.field.at(-1)).toBe('300 g rice and 200 g');
    m.say('done', '200 g chicken');
    expect(m.last()).toBe('sent: 300 g rice and 200 g chicken');
  });
  it('waits for a thought that is not finished, and leaves the "um" out', () => {
    for (const [a, b, line] of [['300 grams of, um', 'Chicken', '300 grams of chicken'], ['I had rice. Wait.', 'And two eggs.', 'I had rice and two eggs'], ['200 g kylling og øh', 'Ris', '200 g kylling og ris'], ['Rice and', 'I had eggs', 'Rice and I had eggs']]) {
      const m = mic(); m.h.start(); m.say('done', a); expect(m.last()).toBe('listen'); m.say('done', b);
      expect(m.last()).toBe(`sent: ${line}`);
    }
  });
  it('leaves the words in the field when nothing more comes', () => {
    const m = mic(); m.h.start(); m.say('done', '300 g rice and'); m.say('failed', 'nothing');
    expect(m.last()).toBe('ended: more');
    expect(m.field.at(-1)).toBe('300 g rice and');
  });
});

describe('the second tap', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('sends what was heard, whatever it ends on', () => {
    const m = mic(); m.h.start(); m.say('ready'); m.say('words', 'two eggs and'); m.h.stop(); expect(m.last()).toBe('stop');
    m.say('done', 'Two eggs and'); expect(m.last()).toBe('sent: Two eggs and');
  });
  it('does not wait forever for the last words', () => {
    const m = mic(); m.h.start(); m.say('ready'); m.say('words', 'two eggs'); m.h.stop(); vi.advanceTimersByTime(2600);
    expect(m.last()).toBe('sent: two eggs');
    m.say('done', 'two eggs'); expect(m.did.filter((x) => x.startsWith('sent'))).toHaveLength(1);
  });
  it('before the phone listens, just stops', () => {
    const m = mic(); m.h.start(); m.h.stop();
    expect(m.did).toEqual(['starting', 'listen', 'cancel', 'off']);
  });
});

it('sends nothing after a cancel, and starts clean the next time', () => {
  const m = mic(); m.h.start(); m.say('ready'); m.say('words', 'two eggs'); m.h.cancel(); m.say('done', 'two eggs');
  expect(m.did.some((x) => x.startsWith('sent'))).toBe(false);
  m.h.start(); m.say('done', 'a banana'); expect(m.last()).toBe('sent: a banana');
});
it('writes numbers the way he would type them', () => {
  for (const [a, b] of [['92.5 * 6', '92.5 x 6'], ['Bench 80 kg * 5', 'Bench 80 kg x 5'], ['I slept 7 1/2 hours', 'I slept 7.5 hours'], ['92 and 1/2 for 6', '92.5 for 6'], ['1 3/4 bananas', '1.75 bananas'], ['90 4 7', '90 for 7'], ['82.5 kg 4 6.', '82.5 kg for 6'],
    ['1/2 avocado', '1/2 avocado'], ['300 g rice, 4 eggs', '300 g rice, 4 eggs'], ['10 1/20 things', '10 1/20 things']]) {
    const m = mic(); m.h.start(); m.say('done', a); expect(m.last()).toBe(`sent: ${b}`);
  }
});
it('says why it could not hear', () => {
  for (const [text, why] of [['nothing', 'nothing'], ['network', 'network'], ['permission', 'permission'], ['error 5', 'failed']]) {
    const m = mic(); m.h.start(); m.say('failed', text); expect(m.last()).toBe(`ended: ${why}`);
  }
});
it('listens in the language of the app, in his phone\'s own country where there is one', () => {
  expect([spokenIn('en', 'en-GB'), spokenIn('en', 'en-DK'), spokenIn('en'), spokenIn('da', 'en-GB')]).toEqual(['en-GB', 'en-US', 'en-US', 'da-DK']);
});
it('leans towards what he eats and lifts', async () => {
  const f = await fresh();
  const words = () => likelyWords(f.e.allRecords(), f.c.now(), 'en');
  expect(words()).toEqual([]);
  const env = { lang: 'en' as const, ask: async () => ({ usd: 0, ms: 0 }), now: f.c.now(), tz: TZ };
  await send(f.e, newTalk(), '300 g skyr and a banana', env);
  await f.e.commit({ type: 'start', label: 'Start', ops: startSession({ id: 's', now: f.c.now(), day: '2026-11-02', name: 'Push', slots: [{ exerciseId: 'bench-press', restSec: 90, sets: [{ planned: { kg: 80, reps: 5 } }] }] }).ops });
  expect(words().sort()).toEqual(['Banana', 'Barbell Bench Press', 'Skyr']);
});
