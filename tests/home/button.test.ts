/** The one button on the new home (src/home/button.ts): there when one thing is theirs to do now, and still while they look. */
import { describe, expect, it } from 'vitest';
import { buttonNow, holdButton, withButton, type Stood } from '../../src/home/button';
import { homeOf } from '../../src/home/home';
import { readDay, type Lang } from '../../src/home/today';
import type { AnyRecord } from '../../src/engine/model';
import { at, DAYS, food, full, night, plan, pull, push, settings, TZ, weigh, workout } from './log';

const read = (records: AnyRecord[], now: number, lang: Lang = 'en', alarm?: number) => readDay(records, { now, tz: TZ, lang, alarm });
const words = (p: ReturnType<typeof buttonNow>) => (p ? `${p.t1} ${p.b && 'text' in p.b ? p.b.text : p.done ? '(done)' : ''}`.trim() : '');
const named = (name: string, lang: Lang = 'en') => { const x = DAYS[name], d = read(x.records, x.now, lang, x.alarm); return words(buttonNow(homeOf(d), d)); };
/** A whole day by the quarter: the hour each button comes, and what it is. */
const through = (records: AnyRecord[], day: number) => {
  const out: string[] = []; let last = '';
  for (let q = 5 * 4; q < 27 * 4; q++) { const d = read(records, at(day, 0) + q * 900000), w = words(buttonNow(homeOf(d), d)); if (w !== last) out.push(`${Math.floor(q / 4)}:${String((q % 4) * 15).padStart(2, '0')} ${w || '-'}`); last = w; }
  return out;
};

describe('the button', () => {
  it('is what is theirs to do at this hour, and nothing between', () => {
    expect(through([...full, night(17, [23, 0], [6, 30])], 17)).toEqual(['6:00 Skyr and oats Log', '9:30 -', '11:30 Chicken and rice Log', '14:15 Pull Start', '18:15 Beef and potatoes Log', '21:30 Alarm for 06:30? Set']);
    // a rest day asks for no training, and a wrestling evening leaves them alone while they wrestle
    expect(through(full, 18)).toEqual(['6:00 Skyr and oats Log', '9:30 -', '11:30 Chicken and rice Log', '14:15 -', '18:15 Beef and potatoes Log', '21:30 Alarm for 06:30? Set']);
    expect(through(full, 21)).toEqual(['6:00 Skyr and oats Log', '9:30 -', '11:30 Chicken and rice Log', '14:15 -', '20:00 Wrestling Log', '23:00 Alarm for 06:30? Set']);
  });
  it('uses common hours for somebody new, and never asks for food from somebody who has gone weeks without logging any', () => {
    expect(through([settings(), pull, push, plan()], 17)).toEqual(['7:00 Breakfast Log', '8:30 -', '10:00 Pull Start', '11:30 Lunch Log', '13:00 Pull Start', '18:00 Dinner Log', '19:30 Pull Start', '21:30 -']);
    expect(through(full.filter((r) => r.kind !== 'food' && r.kind !== 'sleep'), 17)).toEqual(['12:00 Pull Start', '21:30 -']);
  });
  it('is right on the days the home has to get right', () => {
    expect(Object.fromEntries(['wakes', 'before training', 'training', 'just trained', 'evening', 'late, all done', 'at practice', 'after practice', 'nothing at all', 'sick', 'no plan', 'late alarm'].map((n) => [n, named(n)]))).toEqual({
      wakes: 'Skyr and oats Log', 'before training': 'Pull Start', training: '', 'just trained': '', evening: 'Beef and potatoes Log', 'late, all done': '', 'at practice': '', 'after practice': 'Wrestling Log',
      'nothing at all': 'Start here Talk', sick: 'Back again? I’m back', 'no plan': '', 'late alarm': 'Beef and potatoes Log' });
    expect(named('before training', 'da')).toBe('Pull Start'); expect(named('missed Pull and dinner', 'da')).toBe('Beef and potatoes Log');
  });
  it('asks for the scale by their own rhythm on it, and not twice', () => {
    const daily = [16, 15, 14, 13, 12].map((d) => weigh(d, 82)), weekly = [15, 8, 1].map((d) => weigh(d, 82)), eaten = food(17, 7, 0, 'breakfast', 'Skyr and oats', 38);
    const w = (more: AnyRecord[], h: number) => { const d = read([...full, eaten, ...more], at(17, h)); return words(buttonNow(homeOf(d), d)); };
    expect(w(daily, 8)).toMatch(/Log$/); expect(w(daily, 12)).toBe('Chicken and rice Log'); expect(w([...daily, weigh(17, 82)], 8)).toBe(''); expect(w(weekly, 8)).toBe('');
  });
  it('gives way to a workout with a time only when that is about to start', () => {
    const r = [...full.filter((x) => x.id !== 'plan'), plan({ weekly: { 6: 'r-push' }, extras: [{ id: 'x1', date: '2026-12-17', routineId: 'r-pull', time: '12:30' }] })];
    const w = (h: number, m: number) => { const d = read(r, at(17, h, m)); return words(buttonNow(homeOf(d), d)); };
    expect([w(11, 0), w(11, 40), w(12, 10), w(13, 50), w(14, 10)]).toEqual(['', 'Chicken and rice Log', 'Pull Start', 'Pull Start', '']);
  });
});

describe('the words over it', () => {
  const shown = (records: AnyRecord[], h: number, m: number, lang: Lang = 'en') => { const d = read(records, at(17, h, m), lang), x = holdButton(withButton(homeOf(d), d), d, undefined, { fresh: true, may: false }).day.moments; return x[homeOf(d).now]; };
  const line = (...a: Parameters<typeof shown>) => { const m = shown(...a); return `${m.say[0]} ${words(m.pill)}`; };
  it('say the same as the button about what comes next', () => {
    const fresh = [settings(), pull, push, plan()];
    expect([line(fresh, 11, 21), line(fresh, 11, 40), line(fresh, 13, 10), line(fresh, 17, 40)]).toEqual(['Today is Pull. Pull Start', 'Have lunch and you’re ready for Pull. Lunch Log', 'Today is Pull. Pull Start', 'There’s still time for Pull. Pull Start']);
    expect(line(fresh, 11, 21, 'da')).toBe('I dag er det Pull. Pull Start');
    // lunch is still due when the hour of the training has come
    expect(line(full, 14, 0)).toBe('Have lunch and you’re ready for Pull. Chicken and rice Log');
    const evening = [...full.filter((x) => x.id !== 'plan'), plan({ weekly: { 6: 'r-push' }, extras: [{ id: 'x1', date: '2026-12-17', routineId: 'r-pull', time: '19:30' }] })];
    expect([line(evening, 18, 20), line(evening, 18, 20, 'da')]).toEqual(['Have dinner and you’re ready for Pull at 19:30. Beef and potatoes Log', 'Spis aftensmad, så er du klar til Pull kl. 19:30. Beef and potatoes Log']);
  });
  // sports of this Thursday, each at a time or '', and Pull with one, without one or not there
  const its = (sports: Record<string, string>, lift?: string) => [...full.filter((r) => r.id !== 'plan'), plan({ weekly: { 6: 'r-push' }, activities: { 4: Object.keys(sports) }, sportTimes: { 4: Object.fromEntries(Object.entries(sports).filter(([, t]) => t)) },
    extras: lift === undefined ? [] : [{ id: 'x1', date: '2026-12-17', routineId: 'r-pull', ...(lift ? { time: lift } : {}) }] })];
  const in_ = [food(17, 7, 0, 'breakfast', 'Skyr and oats', 38), food(17, 12, 0, 'lunch', 'Chicken and rice', 54)], dined = food(17, 18, 45, 'dinner', 'Beef and potatoes', 45);
  it('name a sport without a time over its own Log, and dinner over dinner’s (OnePlus, 31 Dec)', () => {
    const one = [...its({ judo: '' }), ...in_];
    expect([line(one, 12, 30), line(one, 17, 8), line(one, 17, 40), line(one, 18, 30), line([...one, dined], 19, 0)]).toEqual(['Lunch gave you 54 g. Next up is judo. Judo Log', 'Judo is on for today. Judo Log', 'Judo is on for today. Judo Log',
      'This dinner gets you to your protein goal. Beef and potatoes Log', 'That’s dinner. There’s still time for judo. Judo Log']);
    const fresh = [settings(), pull, push, its({ wrestling: '' }).find((r) => r.id === 'plan')!];
    expect([line(fresh, 18, 5), line(fresh, 19, 40), line(fresh, 18, 5, 'da')]).toEqual(['Have dinner and you’re ready for wrestling. Dinner Log', 'There’s still time for wrestling. Wrestling Log', 'Spis aftensmad, så er du klar til brydning. Aftensmad Log']);
  });
  it('and the button pick the same one of two', () => {
    const two = its({ wrestling: '18:30', judo: '' });
    expect([line(two, 16, 0), line(two, 17, 20), line(two, 19, 0), line(two, 20, 15), line(two, 20, 40)]).toEqual(['Judo is on for today. Judo Log', 'Wrestling at 18:30. Number three this month. ', 'You’re at wrestling now. Log it after. ', 'How was wrestling? Wrestling Log', 'How was wrestling? Wrestling Log']);
    const lift = its({ wrestling: '18:30' }, '');
    expect([line(lift, 16, 0), line(lift, 19, 0), line(its({ wrestling: '' }, '17:00'), 16, 0)]).toEqual(['Aim for 64.5 kg today. Last time was 62. Pull Start', 'You’re at wrestling now. Log it after. ', 'Aim for 64.5 kg today. Last time was 62. Pull Start']);
    const morning = its({ wrestling: '10:00' }); expect([line(morning, 9, 0), line(morning, 12, 30)]).toEqual(['Have breakfast and you’re ready for wrestling at 10:00. Skyr and oats Log', 'How was wrestling? Wrestling Log']);
  });
  it('ask in the evening only what the button answers', () => {
    const late = its({ wrestling: '18:30' });
    expect([line(late, 22, 0), line(late, 23, 0)]).toEqual(['How was wrestling? Be asleep by 23:00. Wrestling Log', 'Be asleep by 23:00. Alarm for 06:30? Set']);
  });
  it('and the button never speak of two things, at any quarter of any of these days', () => {
    const days = [its({ judo: '' }), its({ wrestling: '18:30' }), its({ wrestling: '10:00' }), its({ wrestling: '', judo: '' }), its({ wrestling: '18:30', judo: '' }), its({ wrestling: '' }, ''), its({ wrestling: '18:30' }, ''), its({ wrestling: '' }, '17:00'), full, [...its({ judo: '' }).filter((r) => r.kind !== 'food')]];
    const wrong: string[] = [], NAMES = [['Wrestling', /wrestling/i], ['Judo', /judo/i], ['Pull', /pull/i]] as const;
    for (const [i, base] of days.entries()) for (const eaten of [[], [...in_, dined]]) for (let q = 9 * 4; q < 26 * 4; q++) {
      const now = at(17, 0) + q * 900000, d = read([...base, ...eaten.filter((r) => r.at <= now)], now), x = holdButton(withButton(homeOf(d), d), d, undefined, { fresh: true, may: false }).day, m = x.moments[x.now];
      if (m.key === 'morning') continue;
      const said = [m.say[0], ...(m.then ?? [])].join(' '), b = words(m.pill), told = NAMES.filter(([, re]) => re.test(said)).map(([n]) => n), its_ = NAMES.find(([n]) => b.startsWith(n))?.[0], where = `${i} ${Math.floor(q / 4)}:${(q % 4) * 15} ${said} [${b}]`;
      // its button under words about something else
      if (its_ && !told.includes(its_) && !/^(Aim for|First time)/.test(said)) wrong.push(where);
      // asked about, or on for today, and no way to log it
      if (told.length && /How was|is on for today|still time for/.test(said) && !told.some((n) => n === its_)) wrong.push(where);
      // a meal under words about a training only
      if (told.length && !its_ && / Log$/.test(b) && !/^Have /.test(said)) wrong.push(where);
    }
    expect(wrong).toEqual([]);
  });
  it('are the Coach’s own where it wrote them', () => {
    const d = read([settings(), pull, push, plan()], at(17, 11, 21)), h = withButton(homeOf(d), d), own = { ...h, moments: h.moments.map((m, i) => (i === h.now ? { ...m, say: ['Legs can wait.'], coach: true as const } : m)) };
    expect(holdButton(own, d, undefined, { fresh: true, may: false }).day.moments[h.now].say).toEqual(['Legs can wait.']);
  });
});

describe('while they look', () => {
  const look = (records: AnyRecord[], h: number, m: number, was: Stood | undefined, o = { fresh: false, may: false }) => { const d = read(records, at(17, h, m)), x = holdButton(withButton(homeOf(d), d), d, was, o); return { ...x, pill: x.day.moments[x.day.now].pill }; };
  const open = { fresh: true, may: false }, eaten = food(17, 12, 0, 'lunch', 'Chicken and rice', 54);
  it('neither comes nor goes by the clock, and is another one when they come back', () => {
    const none = look(full, 11, 10, undefined, open); expect(none.pill).toBeNull();
    expect(look(full, 11, 40, none.stood).pill).toBeNull(); expect(words(look(full, 11, 40, none.stood, open).pill)).toBe('Chicken and rice Log');
    const lunch = look(full, 14, 0, undefined, open); expect(words(look(full, 14, 20, lunch.stood).pill)).toBe('Chicken and rice Log'); expect(words(look(full, 14, 20, lunch.stood, open).pill)).toBe('Pull Start');
  });
  it('keeps its words with it when the day goes on under it', () => {
    const judo = [...full.filter((r) => r.id !== 'plan'), plan({ weekly: { 6: 'r-push' }, activities: { 4: ['judo'] }, sportTimes: {} })], s = look(judo, 17, 20, undefined, open).stood, x = look(judo, 18, 30, s);
    expect(words(x.pill)).toBe('Judo Log'); expect(x.day.moments[x.day.now].say).toEqual(['There’s still time for judo.']);
  });
  it('leaves a tick after their own tap, and is back on Undo', () => {
    const s = look(full, 12, 0, undefined, open).stood;
    expect(look([...full, eaten], 12, 5, s).pill).toMatchObject({ t1: 'Chicken and rice', done: true }); expect(words(look(full, 12, 6, s).pill)).toBe('Chicken and rice Log');
  });
  it('gives way to a workout that starts, and to another day', () => {
    const s = look(full, 14, 30, undefined, open).stood; expect(words(s.pill)).toBe('Pull Start');
    const done = [...full, ...workout(17, 15, 'Pull', 'r-pull', { 'barbell-row': [64.5, 8] })];
    const after = look(done, 16, 10, s).pill; expect(after === null || after.done || !after.b || 'quiet' in after.b).toBe(true);
    const d = read(full, at(18, 12)); expect(words(holdButton(withButton(homeOf(d), d), d, s, { fresh: false, may: false }).stood.pill)).toBe('Chicken and rice Log');
  });
});
