/** "Last night" is one night everywhere: the one Health means, also when the watch cut it short and in the hours before five. */
import { describe, expect, it } from 'vitest';
import { buildFacts, renderFacts } from '../../src/coach/facts';
import { factsOf } from '../../src/coach/day/facts';
import { dayKeyAt } from '../../src/engine/time';
import { sleepNow } from '../../src/health/sleep';
import { farOf, type FarTold } from '../../src/home/far';
import { homeOf } from '../../src/home/home';
import { missedNights, smallOf } from '../../src/home/small';
import { readDay } from '../../src/home/today';
import { toldOf, type BarsTold } from '../../src/home/told';
import { at, night, rec, settings, TZ } from './log';

const weeks = Array.from({ length: 16 }, (_, i) => night(i + 1, [23, 45], [6, 57])), short = night(17, [2, 40], [5, 50]), piece = night(18, [1, 0], [3, 30]);
const read = (records: object[], h: number, m: number, dayStart = 4, lang: 'en' | 'da' = 'en') => {
  const rs = [settings({ dayStartHour: dayStart }), ...records] as never, now = at(18, h, m), d = readDay(rs, { now, tz: TZ, lang }), home = homeOf(d), told = toldOf(home, d);
  return { rs, now, d, home, card: home.cards.sleep, sleep: told.widgets.sleep as BarsTold, far: farOf('sleep', told.widgets.sleep, d) as FarTold, health: sleepNow(rs, { today: dayKeyAt(now, TZ, dayStart), now, tz: TZ }).lastNight };
};

describe('a night the watch cut short', () => {
  it.each([[4, 27], [5, 30], [9, 0], [22, 0]])('at %i:%i is last night on both Homes, as on Health', (h, m) => {
    const x = read([...weeks, short, piece], h, m);
    expect(x.health).toEqual({ state: 'partial', recordedMin: 150 });
    expect(x.d.sleep.lastNight).toEqual(x.health);
    expect([x.card.v, x.card.s, x.card.say[0]]).toEqual(['2 h 30', 'at least, last night', 'Your watch got 2 h 30 of last night. There may be more.']);
    expect(x.sleep).toMatchObject({ value: '2 h 30', unit: 'last night', usual: 'Maybe more', than: 'than the watch got', tile: '2 h 30' });
    expect(x.sleep.old).toBeUndefined();
    // the newest bar is the number above it, and the night before stands one back; the whole night can still be put in
    expect(x.sleep.days.slice(-2)).toEqual([{ n: 190, day: 'Thu', words: '3:10' }, { n: 150, day: 'Today', words: '2:30' }]);
    expect([x.card.d?.slice(-2), x.card.top?.slice(-2)]).toEqual([[190, 150], ['3:10', '2:30']]);
    expect(x.far.points.at(-1)).toEqual([0, 150]);
    expect(x.far.said.slice(-2)).toEqual([[1, '3 h 10', 'Night to yesterday'], [0, '2 h 30', 'Last night', 'maybe more than the watch got']]);
    expect(smallOf(x.d, x.home).night).toMatchObject({ what: 'night:2026-12-18', sub: 'Last night' });
    expect(smallOf(x.d, x.home).alarm?.lines?.map(([a]) => a) ?? []).not.toContain('Last night');
  });
  it.each([[4, 27], [22, 0]])('at %i:%i stands first among the nights in the water', (h, m) => {
    const { list, say } = read([...weeks, short, piece], h, m).home.moments[4].past!;
    expect(list).toEqual([{ n: '2:30', when: 'Last night' }, { n: '3:10', when: 'Yesterday' }, { n: '7:12', when: 'Wednesday' }]);
    expect(say).toEqual(['Your watch got 2 h 30 of last night. There may be more.']);
  });
  it('and a whole one says so there', () => expect(read([...weeks, short, night(18, [23, 0], [7, 0])], 22, 0).home.moments[4].past).toMatchObject({ list: [{ n: '8:00', when: 'Last night' }, { n: '3:10' }, { n: '7:12' }], say: ['Last night you got 8 h, your longest in a week.'] }));
  it('in Danish', () => expect(read([...weeks, short, piece], 4, 27, 4, 'da').sleep).toMatchObject({ value: '2 t 30', unit: 'i nat', usual: 'Måske mere', than: 'end uret fik' }));
  it('is said to the Coach as maybe longer, for Home and in the talk', () => {
    const { d, rs, now } = read([...weeks, short, piece], 4, 27), f = factsOf(d);
    expect(f.list.find((x) => x.name === 'slept')).toBeUndefined();
    expect(f.list.find((x) => x.name === 'slept_before')?.value).toBe('3:10');
    expect(renderFacts(buildFacts(rs, { now, tz: TZ }))).toMatch(/LATEST LOGGED SLEEP DAY: 2026-12-18 total 2.5 h .*may have missed some of this night/);
    const whole = [settings(), ...weeks, short] as never;
    expect(renderFacts(buildFacts(whole, { now: at(17, 9), tz: TZ }))).not.toMatch(/may have missed/);
  });
  it('leaves the morning before to its own night', () => expect(read([...weeks, short, piece], 4, 27).home.moments[0]).toMatchObject({ key: 'morning', n: '3:10' }));
});

describe('the hours before five', () => {
  it('up at 03:45 with the night in: that one, not the one before', () => {
    const x = read([...weeks, short, night(18, [21, 0], [3, 35])], 3, 45);
    expect(x.health.state).toBe('known');
    expect([x.card.v, x.sleep.value, x.sleep.unit, x.sleep.days.at(-1)]).toEqual(['6 h 35', '6 h 35', 'last night', { n: 395, day: 'Today', words: '6:35' }]);
    // measured from that night's own midnight, not a day off
    expect(x.card.say[0]).toBe('You were up 3 h 20 earlier than usual.');
    expect(x.home.moments[0].n).toBe('3:10');
  });
  it('nothing in yet: the older night goes by its own day, and nobody is asked for a night that may still be going on', () => {
    for (const x of [read([...weeks, short], 4, 27), read([...weeks, short], 0, 30, 0)]) {
      expect(x.health.state).toBe('notYet');
      expect(x.sleep).toMatchObject({ value: '3 h 10', unit: 'yesterday', old: true });
      expect(x.card.say[0]).toBe('This night isn’t in from your watch yet.');
      expect(missedNights(x.d)).toEqual([]);
    }
  });
  it('before the day starts it is still the day before', () => {
    const x = read([...weeks, short], 0, 30);
    expect(x.sleep).toMatchObject({ value: '3 h 10', unit: 'last night' });
  });
});

it('only a nap, and never a night: it says the nap', () => {
  const nap = rec('n', 'sleep', at(18, 14), { source: 'health', start: at(18, 13), end: at(18, 14), minutes: 60, nap: true });
  expect(read([nap], 20, 0).sleep).toMatchObject({ value: '1 h', unit: 'a nap' });
});
