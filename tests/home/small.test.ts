/** The small pop-ups of the native home (src/home/small.ts), on the days of tests/home/log.ts. */
import { describe, expect, it } from 'vitest';
import { homeOf } from '../../src/home/home';
import { pressOf, smallOf } from '../../src/home/small';
import { readDay, type Lang } from '../../src/home/today';
import type { AnyRecord } from '../../src/engine/model';
import { logPractice } from '../../src/engine/logActivity';
import { at, DAYS, TZ } from './log';

const on = (records: AnyRecord[], now: number, more: { alarm?: number; asked?: number; lang?: Lang } = {}) => { const d = readDay(records, { now, tz: TZ, lang: 'en', ...more }), home = homeOf(d); return { home, d, ...smallOf(d, home) }; };
const day = (name: string, lang: Lang = 'en') => on(DAYS[name].records, DAYS[name].now, { alarm: DAYS[name].alarm, lang });

describe('the small pop-ups on Home', () => {
  it('are whole on every day it knows, in both languages', () => {
    for (const name of Object.keys(DAYS)) for (const lang of ['en', 'da'] as const) {
      const { alarm, night, did } = day(name, lang);
      for (const s of [alarm, night, did]) {
        if (!s) continue; expect(JSON.stringify(s).match(/undefined|NaN|"-|null/)?.[0], name).toBeUndefined();
        for (const w of s.wheels) { expect(w.rows[w.at], `${name} ${w.name}`).toBeTruthy(); expect(w.rows.every(Boolean)).toBe(true); }
        if (s.chips) expect(s.chips[s.pick!], name).toBeDefined();
        if (s.sums) expect(s.sums).toHaveLength(s.wheels.length === 1 ? s.wheels[0].rows.length : 96);
      }
    }
  });

  it('promise exactly the sleep the big number says once that alarm is set', () => {
    const { records } = DAYS.evening;
    for (const now of [at(17, 19), at(17, 23, 50), at(18, 1, 10)]) {
      const s = on(records, now).alarm!, w = s.wheels[0], big = (m: { n: string }) => m.n.replace(':', ' h ');
      expect(s.sums![w.at][0], `${now}`).toBe(big(on(records, now).home.moments.at(-1)!));
      w.rows.forEach((row, i) => {
        const [h, m] = row.split(':').map(Number), rings = at(18, h, m); expect(w.least + i * w.step).toBe(24 * 60 + h * 60 + m); expect(rings > now && rings - now < 86_400_000, row).toBe(true);
        for (const more of [{ asked: rings }, { alarm: rings }]) if (h < 13 && h > 3 && i % 3 === 0) expect(big(on(records, now, more).home.moments.at(-1)!), `${row} ${Object.keys(more)}`).toBe(s.sums![i][0]);
      });
    }
  });
  it('say from when he sleeps, or that he has to sleep now', () => {
    const { records } = DAYS.evening, sum = (now: number, lang: Lang = 'en') => { const s = on(records, now, { lang }).alarm!; return s.sums![s.wheels[0].at].join(''); };
    expect([sum(at(17, 19)), sum(at(17, 19), 'da')]).toEqual(['7 h 30 of sleep from 23:00', '7 t 30 søvn fra kl. 23:00']); expect(sum(at(18, 1, 10))).toBe('5 h 20 of sleep if you sleep now');
    expect(on(records, at(17, 19)).alarm).toMatchObject({ title: 'Alarm', sub: 'Friday morning', what: 'alarm' });
  });
  it('leave the alarm alone when the phone has one, when it is being set, and when nobody knows his nights', () => {
    const { records } = DAYS.evening;
    expect(on(records, at(17, 22), { alarm: at(18, 6, 30) }).alarm).toBeUndefined(); expect(on(records, at(17, 22), { asked: at(18, 6, 30) }).alarm).toBeUndefined();
    expect(day('nothing at all, late').alarm).toBeUndefined(); expect(day('plan, no food or sleep').alarm).toBeUndefined();
    const late = DAYS['late, all done']; expect(on(late.records, late.now, { asked: at(18, 6, 30) }).home.moments.at(-1)!.pill).toEqual({ t1: 'Alarm for 06:30', t2: 'Setting it now' });
  });

  it('ask for the newest night nobody measured, and never for one before the first', () => {
    const s = day('rest day, no last night').night!;
    expect(s).toMatchObject({ what: 'night:2026-12-18', sub: 'Last night' }); expect(s.wheels.map((w) => w.rows[w.at])).toEqual(['23:45', '06:30']);
    expect([s.sums![27], s.sums![0], s.sums![95]]).toEqual([['6 h 45', ' asleep'], ['', ''], ['', '']]);
    expect(day('noon').night).toBeUndefined(); expect(day('nothing at all').night, 'without a watch the first one can be typed').toMatchObject({ what: 'night:2026-12-17', sub: 'Last night' });
    const gap = DAYS.noon.records.filter((r) => r.id !== 's15'); expect([on(gap, at(17, 12)).night!.sub, on(gap, at(17, 12), { lang: 'da' }).night!.sub]).toEqual(['Night before Tuesday 15 Dec', 'Natten til tirsdag 15. dec.']);
    const young = DAYS.noon.records.filter((r) => r.kind !== 'sleep' || ['s16', 's17'].includes(r.id)); expect(on(young, at(17, 12)).night).toBeUndefined();
  });

  it('offer what he does most, today’s own first, and as long as it usually takes', () => {
    const s = day('noon').did!;
    expect(s.chips!.map((c) => c.name)).toEqual(['Pull', 'Push', 'Wrestling']); expect([s.pick, s.wheels[0].rows[s.wheels[0].at], s.wheels[0].rows[s.chips![2].at], s.sub]).toEqual([0, '50 min', '1 h 30', 'Today']);
    expect(day('nothing at all').did).toBeUndefined(); expect(day('no routines').did).toBeUndefined();
  });
  it('log a practice that stands in his plan as that one', () => {
    const { records, now } = DAYS['at practice'], s = on(records, now).did!, c = s.chips!.find((x) => x.name === 'Wrestling')!;
    expect(c.id.startsWith('p:activity:2026-12-16:wrestling')).toBe(true); expect(s.chips![s.pick!].name).toBe('Wrestling');
    expect(logPractice({ records, now, tz: TZ }, c.id.slice(2), { minutes: 90 }).ok).toBe(true);
  });

  it('ask only how long the sport on the pill was, on what it usually takes', () => {
    const { records, now } = DAYS['at practice'], s = on(records, now).sport!, w = s.wheels[0], did = pressOf(`${s.what}:${w.least + w.at * w.step}`)!;
    expect([s.title, s.sub, s.chips, w.rows[w.at]]).toEqual(['Wrestling', 'Today, 18:30', undefined, '1 h 30']); expect(did).toMatchObject({ act: 'did', id: expect.stringMatching(/^p:activity:2026-12-16:wrestling/), day: '2026-12-16', minutes: 90 });
    expect(logPractice({ records, now, tz: TZ }, (did as { id: string }).id.slice(2), { minutes: 90 }).ok).toBe(true); expect(day('noon').sport).toBeUndefined();
  });
  it('say what helps him answer: his usual night and the ones beside it, when he last did it, how far the week is', () => {
    const gap = DAYS.noon.records.filter((r) => r.id !== 's15');
    expect(on(gap, at(17, 12)).night!.lines).toEqual([['Usually', '23:45 to 06:30'], ['The night before', '23:45 to 06:30'], ['The night after', '23:45 to 06:30']]);
    expect(on(gap, at(17, 12), { lang: 'da' }).night!.lines!.map((x) => x[0])).toEqual(['Normalt', 'Natten før', 'Natten efter']);
    expect(day('nothing at all').night!.lines).toEqual([]);
    const { records, now } = DAYS['at practice']; expect(on(records, now).sport!.lines).toEqual([['Last time', 'Monday, 1 h 30'], ['This week', '1 of 4 done']]);
    const did = day('noon').did!; expect(did.lines).toEqual([['This week', expect.stringMatching(/^\d of 4 done$/)]]); expect(new Set(did.chips!.map((c) => c.lines.length)).size).toBe(1);
    expect(on(DAYS.evening.records, at(17, 19)).alarm!.lines!.map((x) => x[0])).toEqual(['Usually up', 'Last night']);
  });
  it('come back as what he chose', () => {
    expect(pressOf('alarm:1830')).toEqual({ act: 'alarm', h: 6, min: 30 }); expect(pressOf('night:2026-12-16:1410:405')).toEqual({ act: 'night', day: '2026-12-16', minutes: 435, from: { asleep: 1410, up: 405 } });
    expect(pressOf('did:2026-12-17:60:p:activity:2026-12-17:wrestling')).toEqual({ act: 'did', id: 'p:activity:2026-12-17:wrestling', day: '2026-12-17', minutes: 60 }); expect(pressOf('weigh:81.6')).toBeUndefined();
  });
});
