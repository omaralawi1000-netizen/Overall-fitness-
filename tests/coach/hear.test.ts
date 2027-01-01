// The Coach's mic (hear.ts) with a pretend phone listening: what stands in the field, what is sent, and what waits.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hearing, likelyWords, spokenIn, WAITS, type HeardNow } from '../../src/coach/hear';
import { newTalk, send } from '../../src/coach/send';
import { startSession } from '../../src/engine/workout';
import { fresh, TZ } from '../engine/helpers';

/** `logs`: which lines the phone or the small helper logs; the others are for the Coach */
function mic(logs: (line: string) => boolean = () => true) {
  const did: string[] = [], field: string[] = [];
  let turn = 0;
  const h = hearing({
    ear: { listen: (n) => { turn = n; did.push('listen'); }, stop: () => did.push('stop'), cancel: () => did.push('cancel') },
    words: (t) => field.push(t), line: (t) => did.push(`sent: ${t}`), ended: (why, words) => did.push(`ended: ${why}${words ? ` (${words})` : ''}`), state: (x) => did.push(x), logs,
  });
  const say = (what: HeardNow['what'], text = '', of = turn) => h.heard({ what, text, turn: of });
  return { h, did, field, say, last: () => did.at(-1), sent: () => did.filter((x) => x.startsWith('sent: ')).map((x) => x.slice(6)), turn: () => turn };
}
const toCoach = () => false;
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('something to log', () => {
  it('stands in the field as it is heard, is sent at the pause, and the phone listens on a moment', () => {
    const m = mic(); m.h.start(); m.say('ready'); m.say('words', '300 g'); m.say('words', '300 g skyr'); m.say('done', '300 g skyr, a banana.');
    expect(m.field).toEqual(['300 g', '300 g skyr', '300 g skyr, a banana.']);
    expect(m.did).toEqual(['starting', 'listen', 'on', 'sent: 300 g skyr, a banana', 'listen']);
    vi.advanceTimersByTime(WAITS.more + 1); expect(m.did.slice(-2)).toEqual(['cancel', 'off']);
  });
  it('a breath in the middle: both halves are logged, none twice', () => {
    for (const [a, b, second] of [['500 g skyr', 'and 200 g blueberries', '200 g blueberries'], ['500 g skyr', 'og så 200 g blåbær', '200 g blåbær'], ['two eggs', '2 slices of rye bread', '2 slices of rye bread'], ['a banana', 'and also a coffee', 'a coffee']]) {
      const m = mic(); m.h.start(); m.say('ready'); m.say('done', a);
      vi.advanceTimersByTime(WAITS.more - 500); m.say('ready'); m.say('words', b.slice(0, 5)); vi.advanceTimersByTime(4000); m.say('done', b);
      expect(m.sent()).toEqual([a, second]);
    }
  });
  it('what he says to somebody else after it stays in the field, and the Coach is not asked', () => {
    const m = mic((x) => /skyr/u.test(x)); m.h.start(); m.say('done', '500 g skyr'); m.say('words', 'yes'); m.say('done', "yes I'm coming");
    expect(m.sent()).toEqual(['500 g skyr']); expect(m.last()).toBe("ended: after (yes I'm coming)");
  });
  it('nothing more, or a phone that gives up in the moment after it, is no news', () => {
    for (const why of ['nothing', 'error 7', 'network']) {
      const m = mic(); m.h.start(); m.say('done', '500 g skyr'); m.say('failed', why);
      expect(m.did.slice(-2)).toEqual(['cancel', 'off']);
    }
    const m = mic(); m.h.start(); m.say('done', '500 g skyr'); m.h.stop(); expect(m.last()).toBe('off'); expect(m.sent()).toHaveLength(1);
  });
  it('listens on after a word that calls for more, and sends it as one line', () => {
    const m = mic(); m.h.start(); m.say('ready'); m.say('done', '300 g rice and');
    expect(m.last()).toBe('listen'); expect(m.sent()).toEqual([]);
    m.say('ready'); m.say('words', '200 g'); expect(m.field.at(-1)).toBe('300 g rice and 200 g');
    m.say('done', '200 g chicken');
    expect(m.sent()).toEqual(['300 g rice and 200 g chicken']);
  });
  it('waits for a thought that is not finished, and leaves the "um" out', () => {
    for (const [a, b, line] of [['300 grams of, um', 'Chicken', '300 grams of chicken'], ['I had rice. Wait.', 'And two eggs.', 'I had rice and two eggs'], ['200 g kylling og øh', 'Ris', '200 g kylling og ris'], ['Rice and', 'I had eggs', 'Rice and I had eggs']]) {
      const m = mic(); m.h.start(); m.say('done', a); expect(m.last()).toBe('listen'); m.say('done', b);
      expect(m.sent()).toEqual([line]);
    }
  });
  it('leaves the words in the field when nothing more comes', () => {
    const m = mic(); m.h.start(); m.say('done', '300 g rice and'); m.say('failed', 'nothing');
    expect(m.last()).toBe('ended: more (300 g rice and)');
    expect(m.field.at(-1)).toBe('300 g rice and');
  });
});

describe('a question for the Coach', () => {
  it('waits a moment for its other half, so a breath never sends half a question', () => {
    const m = mic(toCoach); m.h.start(); m.say('ready'); m.say('done', 'My shoulder hurts a bit today');
    expect(m.sent()).toEqual([]);
    vi.advanceTimersByTime(1000); m.say('words', 'what should'); vi.advanceTimersByTime(3000); m.say('done', 'what should I skip'); vi.advanceTimersByTime(WAITS.half + 1);
    expect(m.sent()).toEqual(['My shoulder hurts a bit today what should I skip']); expect(m.last()).toMatch(/^sent/u);
  });
  it('goes by itself when nothing more comes, or when the phone hears nothing more', () => {
    const a = mic(toCoach); a.h.start(); a.say('done', 'How did I sleep?'); vi.advanceTimersByTime(WAITS.half + 1);
    const b = mic(toCoach); b.h.start(); b.say('done', 'How did I sleep?'); b.say('failed', 'nothing');
    expect([a.sent(), b.sent()]).toEqual([['How did I sleep?'], ['How did I sleep?']]);
    vi.advanceTimersByTime(60_000); expect(a.sent()).toHaveLength(1); expect(b.sent()).toHaveLength(1);
  });
});

describe('a phone that never says it is done', () => {
  it('is asked for what it has, and that is sent', () => {
    const m = mic(); m.h.start(); m.say('ready'); m.say('words', 'two eggs');
    for (let i = 0; i < 40; i++) { vi.advanceTimersByTime(250); m.say('level', '0.6'); } // a loud gym: it never hears a pause
    expect(m.last()).toBe('stop');
    m.say('done', 'two eggs'); expect(m.sent()).toEqual(['two eggs']);
  });
  it('and when it hangs, the words are not lost', () => {
    const run = (words: string) => { const m = mic(); m.h.start(); m.say('ready'); if (words) m.say('words', words); vi.advanceTimersByTime(WAITS.dead + WAITS.last + 1); return m.last(); };
    expect([run('two eggs'), run('two eggs and'), run('')]).toEqual(['sent: two eggs', 'ended: more (two eggs and)', 'ended: failed']);
  });
  it('does not cut him off while new words come', () => {
    const m = mic(); m.h.start(); m.say('ready');
    for (let i = 1; i <= 12; i++) { vi.advanceTimersByTime(5000); m.say('words', `${i} eggs`); }
    expect(m.did).toEqual(['starting', 'listen', 'on']);
  });
});

describe('the second tap', () => {
  it('sends what was heard, whatever it ends on, and stops', () => {
    const m = mic(toCoach); m.h.start(); m.say('ready'); m.say('words', 'two eggs and'); m.h.stop(); expect(m.last()).toBe('stop');
    m.say('done', 'Two eggs and'); expect(m.did.slice(-3)).toEqual(['cancel', 'off', 'sent: Two eggs and']);
  });
  it('does not wait forever for the last words', () => {
    const m = mic(); m.h.start(); m.say('ready'); m.say('words', 'two eggs'); m.h.stop(); vi.advanceTimersByTime(2600);
    expect(m.last()).toBe('sent: two eggs');
    m.say('done', 'two eggs'); expect(m.sent()).toHaveLength(1);
  });
  it('before the phone listens, just stops', () => {
    const m = mic(); m.h.start(); m.h.stop();
    expect(m.did).toEqual(['starting', 'listen', 'cancel', 'off']);
  });
});

it('sends nothing after a cancel, and starts clean the next time', () => {
  const m = mic(); m.h.start(); m.say('ready'); m.say('words', 'two eggs'); m.h.cancel(); m.say('done', 'two eggs');
  vi.advanceTimersByTime(60_000); expect(m.sent()).toEqual([]);
  const old = m.turn(); m.h.start(); m.say('done', 'two eggs', old); expect(m.sent()).toEqual([]); // a late word of the one he stopped
  m.say('done', 'a banana'); expect(m.sent()).toEqual(['a banana']);
});
it('writes numbers the way he would type them', () => {
  for (const [a, b] of [['92.5 * 6', '92.5 x 6'], ['Bench 80 kg * 5', 'Bench 80 kg x 5'], ['I slept 7 1/2 hours', 'I slept 7.5 hours'], ['92 and 1/2 for 6', '92.5 for 6'], ['1 3/4 bananas', '1.75 bananas'], ['90 4 7', '90 for 7'], ['82.5 kg 4 6.', '82.5 kg for 6'],
    ['1/2 avocado', '1/2 avocado'], ['300 g rice, 4 eggs', '300 g rice, 4 eggs'], ['10 1/20 things', '10 1/20 things']]) {
    const m = mic(); m.h.start(); m.say('done', a); expect(m.sent()).toEqual([b]);
  }
});
it('says why it could not hear', () => {
  for (const [text, why] of [['nothing', 'nothing'], ['network', 'network'], ['permission', 'failed'], ['error 5', 'failed']]) {
    const m = mic(); m.h.start(); m.say('failed', text); expect(m.last()).toBe(`ended: ${why}`);
  }
});
it('listens in the language of the app, in his phone\'s own country where there is one', () => {
  expect([spokenIn('en', 'en-GB'), spokenIn('en', 'en-DK'), spokenIn('en'), spokenIn('da', 'en-GB')]).toEqual(['en-GB', 'en-US', 'en-US', 'da-DK']);
});
it('leans towards what he eats and lifts', async () => {
  vi.useRealTimers();
  const f = await fresh();
  const words = () => likelyWords(f.e.allRecords(), f.c.now(), 'en');
  expect(words()).toEqual([]);
  const env = { lang: 'en' as const, ask: async () => ({ usd: 0, ms: 0 }), now: f.c.now(), tz: TZ };
  await send(f.e, newTalk(), '300 g skyr and a banana', env);
  await f.e.commit({ type: 'start', label: 'Start', ops: startSession({ id: 's', now: f.c.now(), day: '2026-11-02', name: 'Push', slots: [{ exerciseId: 'bench-press', restSec: 90, sets: [{ planned: { kg: 80, reps: 5 } }] }] }).ops });
  expect(words().sort()).toEqual(['Banana', 'Barbell Bench Press', 'Skyr']);
});

describe('his whole day told in one go', () => {
  it.each([['ok so today I slept like seven hours', 'then I had skyr for breakfast and a wrap for lunch', 'and dinner was pasta'], ['altså i dag sov jeg syv timer', 'så havde jeg skyr til morgenmad', 'og pasta til aften']])('waits while he thinks, and goes in as one: %s', (...parts) => {
    for (const logs of [() => true, toCoach]) {
      const m = mic(logs); m.h.start(); m.say('ready');
      for (const p of parts) { m.say('done', p); vi.advanceTimersByTime(WAITS.day - 500); expect(m.sent()).toEqual([]); m.say('ready'); m.say('words', 'x'); }
      m.say('done', ''); vi.advanceTimersByTime(WAITS.day + 1); expect(m.sent()).toEqual([parts.join(' ')]);
    }
  });
  it('one thing goes in at once, and a question is no story', () => {
    const m = mic(); m.h.start(); m.say('done', 'yesterday I had 3 eggs'); expect(m.sent()).toEqual(['yesterday I had 3 eggs']);
    const q = mic(toCoach); q.h.start(); q.say('done', 'so today should I eat more at lunch or dinner?'); vi.advanceTimersByTime(WAITS.half + 1); expect(q.sent()).toHaveLength(1);
  });
  it('a story after a line that went in is sent too', () => {
    const m = mic((x) => x.startsWith('500')); m.h.start(); m.say('done', '500 g skyr'); m.say('done', 'then I had a wrap for lunch and pasta for dinner with my brother'); vi.advanceTimersByTime(WAITS.day + 1);
    expect(m.sent()).toHaveLength(2);
  });
});
