/** The week and the widgets behind a swipe up, on the days of tests/home/log.ts. */
import { describe, expect, it } from 'vitest';
import { CARDS } from '../../src/home/cards';
import { homeDay } from '../../src/home/home';
import type { Lang } from '../../src/home/today';
import type { AnyRecord } from '../../src/engine/model';
import { DAYS, rec, at, TZ, weigh, workout } from './log';

const read = (name: string, lang: Lang = 'en', hours = 0) => homeDay(DAYS[name].records, { ...DAYS[name], now: DAYS[name].now + hours * 3600e3, tz: TZ, lang });
const rows = (name: string) => read(name).week.rows.map((r) => `${r.day} ${r.name} ${r.state}`);

describe('your week', () => {
  it('is the last one done, today and what comes', () => {
    expect(rows('noon')).toEqual(['Wed Wrestling done', 'Today Pull now', 'Sat Push next', 'Mon Wrestling next', 'Wed Wrestling next']);
    expect(read('noon').week.rows.map((r) => r.fig)).toEqual(['wrestle', 'pull', 'push', 'wrestle', 'wrestle']);
    expect(read('noon').week.say[0]).toBe('Pull today. Push on Saturday.');
    expect(rows('evening')[1]).toBe('Today Pull done');
  });
  it('shows a rest day, a break, and two sessions on one day', () => {
    expect(rows('rest day, no last night')[1]).toBe('Today Rest day now');
    expect(rows('sick').at(-1)).toBe('Today A break now');
    expect(rows('two a day').slice(1, 3)).toEqual(['Today Pull now', '18:30 Wrestling next']);
  });
  it('keeps what comes in sight on a day with much in it', () => {
    const day = DAYS['evening'], more = [7, 9, 11, 13].flatMap((h) => workout(17, h, `Quick ${h}`, undefined, { 'barbell-curl': [20, 10] }, 12));
    const all = homeDay([...day.records, ...more], { ...day, tz: TZ, lang: 'en' }).week.rows.map((r) => `${r.name} ${r.state}`);
    expect(all).toHaveLength(5); expect(all.at(-1)).toBe('Push next'); expect(all[3]).toBe('Pull done');
  });
  it('learns how long a workout takes only from real ones', () => {
    const short = [13, 14, 15, 16].flatMap((d, i) => workout(d, 10, 'Pull', 'r-pull', { 'barbell-row': [60, 10] }, [2, 4, 11, 3][i])), n = DAYS.noon;
    expect(homeDay([...n.records, ...short.filter((r) => !r.id.startsWith('w15'))], { ...n, tz: TZ, lang: 'en' }).week.rows.find((r) => r.name === 'Pull' && r.state === 'now')?.long).toBe(read('noon').week.rows.find((r) => r.name === 'Pull')?.long);
  });
  it('never announces what already began', () => {
    expect(['at practice', 'after practice', 'sick'].map((n) => read(n).week.say[0])).toEqual(['Wrestling since 18:30. Pull tomorrow.', 'Wrestling was at 18:30. Pull tomorrow.', 'Your plan waits until you’re back.']);
    expect([0, 2].map((h) => read('missed Pull and dinner', 'en', h).week.say[0])).toEqual(['Pull today. Push on Saturday.', 'Pull is still open. Push on Saturday.']);
  });
  it('without a plan is what was done, and says what to do when there is nothing', () => {
    expect(rows('no plan')).toHaveLength(5);
    expect(read('nothing at all').week).toMatchObject({ rows: [], none: 'Pick a program and your week shows here' });
  });
});

describe('the widgets', () => {
  const face = (name: string, k: (typeof CARDS)[number], lang?: Lang) => { const c = read(name, lang).cards[k]; return `${c.v}, ${c.s}`; };
  it('show a number and a line about it', () => {
    expect(face('noon', 'sleep')).toBe('7 h 40, 55 min more than usual');
    expect(face('noon', 'weight')).toBe('81.9 kg, Down 0.4 a week');
    expect(face('noon', 'food')).toBe('1,780 left, of 2,400 today');
    expect(face('noon', 'move')).toBe('7,000, Goal 8,000');
    expect(face('noon', 'heart')).toBe('Fitness 47, Up 1 since 8 Nov');
    expect(face('noon', 'food', 'da')).toBe('1.780 igen, af 2.400 i dag');
  });
  it('say what is missing, not that there is nothing', () => {
    const d = DAYS.noon, clean: AnyRecord[] = d.records.filter((r) => r.kind !== 'bodyweight' && r.kind !== 'healthDay'), say = (more: typeof clean) => homeDay([...clean, ...more], { ...d, tz: TZ, lang: 'en' }).cards;
    expect(say([9, 10, 11, 12, 13, 15, 16].map((x) => weigh(x, 82))).weight.say[0]).toBe('Two weeks of weigh-ins and you’ll see your pace.');
    expect(say([...Array.from({ length: 20 }, (_, i) => weigh(-20 - i, 82)), weigh(15, 82), weigh(16, 82)]).weight.say[0]).toBe('Too few weigh-ins lately to see your pace.');
    expect(say([rec('h2', 'healthDay', at(2, 22), { day: '2026-12-02', steps: 7332 })]).move.say[0]).toBe('No steps from your watch since 2 Dec.'); expect(say([]).move.say[0]).toBe('Steps from your watch show up here.');
  });
  it('say so when a number isn’t there, and leave a gap for it', () => {
    expect(face('rest day, no last night', 'sleep')).toBe('No night, Usually 6 h 45');
    expect(face('nothing at all', 'food')).toBe('Nothing yet, logged today');
    expect(read('noon').cards.food.d[1]).toBeNull();
    for (const k of CARDS) expect(read('nothing at all').cards[k].d.every((v) => v === null)).toBe(true);
  });
  it('that have nothing to read yet lead to where the first one is put in, the others open', () => {
    const none = read('nothing at all'), go = (k: (typeof CARDS)[number]) => none.cards[k].go;
    expect(none.week.go).toEqual({ act: 'open', tab: 'train' });
    expect(CARDS.map(go)).toEqual([{ act: 'open', tab: 'health' }, { act: 'weigh' }, { act: 'open', tab: 'food' }, { act: 'open', tab: 'health' }, { act: 'open', tab: 'health' }]);
    const noon = read('noon');
    expect([noon.week.go, ...CARDS.map((k) => noon.cards[k].go)].filter(Boolean)).toEqual([]);
    expect(read('rest day, no last night').cards.sleep.go).toBeUndefined();
  });
  it('are whole on every day it knows', () => {
    for (const name of Object.keys(DAYS)) for (const lang of ['en', 'da'] as const) for (const k of CARDS) {
      const c = read(name, lang).cards[k];
      expect(c.t && c.v && c.s && c.say[0], `${name} ${k}`).toBeTruthy();
      expect(c.rows.length).toBeLessThanOrEqual(3);
      if (c.fig === 'bars') expect([c.d.length, c.top.length, c.foot.length]).toEqual([7, 7, 7]);
      else expect([c.x!.length, c.top.length, c.foot.length]).toEqual([c.d.length, 1, 2]);
    }
  });
});
