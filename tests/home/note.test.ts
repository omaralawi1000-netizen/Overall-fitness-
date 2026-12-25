/** The line over the native home's bar that says what was just done (src/home/note.ts), on the days of tests/home/log.ts. */
import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { homeOf } from '../../src/home/home';
import type { Press } from '../../src/home/moments';
import { noteOf } from '../../src/home/note';
import { readDay, type Lang } from '../../src/home/today';
import { toldOf } from '../../src/home/told';
import { DAYS, settings, TZ, weigh } from './log';

const say = (records: AnyRecord[], now: number, p: Press, lang: Lang = 'en') => {
  const d = readDay(records, { now, tz: TZ, lang });
  const n = noteOf(p, d, toldOf(homeOf(d), d).widgets);
  return n && [n.title, n.sub, n.about];
};
const { noon } = DAYS, now = noon.now, before = noon.records.filter((r) => r.id !== 'b17'), light = [...before, weigh(17, 81.4)];

describe('the line that says what was done', () => {
  it('says his weight in his own unit, and what the week made of it', () => {
    expect(say(light, now, { act: 'weigh', value: 81.4 })).toEqual(['81.4 kg logged', 'Down 0.9 this week', 'weight']);
    expect(say(light, now, { act: 'weigh', value: 81.4 }, 'da')).toEqual(['81,4 kg logget', '0,9 ned på en uge', 'weight']);
    expect(say(DAYS.pounds.records, DAYS.pounds.now, { act: 'weigh', value: 180.8 })![0]).toBe('180.8 lb logged');
  });
  it('says nothing more about a first weigh-in, and nothing at all about one that is not there', () => {
    expect(say([settings(), weigh(17, 82)], now, { act: 'weigh', value: 82 })).toEqual(['82.0 kg logged', '', 'weight']);
    expect(say(before, now, { act: 'weigh', value: 82 })).toBeUndefined();
  });
  it('says how long he slept, and which night', () => {
    expect(say(noon.records, now, { act: 'night', day: '2026-12-17', minutes: 425 })).toEqual(['7 h 05 asleep', 'Last night', 'sleep']);
    expect(say(noon.records, now, { act: 'night', day: '2026-12-15', minutes: 480 }, 'da')).toEqual(['8 t søvn', 'Natten til 15. dec.', 'sleep']);
  });
  it('says what he trained and for how long, whichever way it was picked', () => {
    const did = (id: string, day = '2026-12-17', lang: Lang = 'en') => say(noon.records, now, { act: 'did', id, day, minutes: 90 }, lang);
    expect(did('r:r-pull')).toEqual(['Pull logged', '1 h 30', 'week']); expect(did('r:r-pull', '2026-12-15')).toEqual(['Pull logged', '1 h 30, 15 Dec', 'week']);
    expect(did('s:wrestling')).toEqual(['Wrestling logged', '1 h 30', 'week']); expect(did('p:activity:2026-12-17:wrestling', '2026-12-17', 'da')).toEqual(['Brydning logget', '1 t 30', 'week']);
    expect(did('r:gone')).toBeUndefined();
  });
  it('is not for what the home says in another way', () => { expect(say(noon.records, now, { act: 'coach' })).toBeUndefined(); });
});
