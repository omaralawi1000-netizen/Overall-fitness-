import { describe, expect, it } from 'vitest';
import { readSpan, readWhen, type Now } from '../../src/coach/when-words';

// Tuesday 29 December 2026
const at = (clock: string, day = '2026-12-29'): Now => ({ today: day, now: Date.parse(`${day}T${clock}:00+01:00`), tz: 'Europe/Copenhagen', lang: 'en' });
const da = (n: Now): Now => ({ ...n, lang: 'da' });
const W = (r: ReturnType<typeof readWhen> | ReturnType<typeof readSpan>) => ('when' in r ? `${r.when.slice(5)}${'end' in r && r.end ? `-${r.end.slice(5)}` : ''}${r.days ? ` [${r.days.join('')}]` : ''}` : 'either' in r ? r.either.map((x) => x.slice(5)).join(' or ') : r.why);
const NOON = at('12:00');

describe('when something is to happen', () => {
  it.each([
    ['5', '', '12-29T17:00'], ['at 5', '', '12-29T17:00'], ['at 5 tomorrow', '', '12-30T17:00'], ['17:00', 'today', '12-29T17:00'], ['5 pm', 'friday', '01-01T17:00'], ['05:30', 'tomorrow', '12-30T05:30'],
    ['11:00', 'today', 'passed'], ['11 am', '', '12-30T11:00'], ['8', '', '12-29T20:00'], ['8', 'tomorrow', '12-30T08:00 or 12-30T20:00'], ['at 8 in the morning', '', '12-30T08:00'], ['8 in the evening', 'thursday', '12-31T20:00'],
    ['in 20 minutes', '', '12-29T12:20'], ['in half an hour', '', '12-29T12:30'], ['in an hour and a half', '', '12-29T13:30'], ['in 2 hours', '', '12-29T14:00'], ['in 12 hours', '', '12-30T00:00'], ['half past five', '', '12-29T17:30'], ['half six', '', '12-29T18:30'], ['quarter to 7', '', '12-29T18:45'],
    ['tomorrow morning', '', '12-30T09:00'], ['tonight', '', '12-29T19:00'], ['noon', 'tomorrow', '12-30T12:00'], ['midnight', '', '12-30T00:00'], ['12', 'tomorrow', '12-30T12:00'],
    ['9', 'every day', '12-30T09:00 or 12-29T21:00'], ['21:00', 'every day', '12-29T21:00 [1234560]'], ['7 pm', 'every monday', '01-04T19:00 [1]'], ['6 pm', 'mondays and wednesdays', '12-30T18:00 [13]'], ['7 am', 'weekdays', '12-30T07:00 [12345]'],
    ['17:00', '2027-01-05', '01-05T17:00'], ['17:00', 'the 5th', '01-05T17:00'], ['17:00', 'january 5', '01-05T17:00'], ['17:00', '5/1', '01-05T17:00'], ['17:00', 'in 3 days', '01-01T17:00'], ['17:00', 'in a week', '01-05T17:00'],
    ['10:00', 'tuesday', '01-05T10:00'], ['15:00', 'tuesday', '12-29T15:00'], ['', 'tomorrow', 'none'], ['', '', 'none'],
  ])('%s | %s → %s', (time, day, want) => { expect(W(readWhen(time, day, NOON))).toBe(want); });
  it.each([
    ['kl. 5', '', '12-29T17:00'], ['halv seks', '', '12-29T17:30'], ['kl. halv seks', 'i morgen', '12-30T17:30'], ['om 20 minutter', '', '12-29T12:20'], ['om en time', '', '12-29T13:00'], ['om en halv time', '', '12-29T12:30'], ['om halvanden time', '', '12-29T13:30'], ['kvart over fem', '', '12-29T17:15'], ['kvart i syv i aften', '', '12-29T18:45'],
    ['i morgen tidlig', '', '12-30T09:00'], ['kl. 8 i morgen tidlig', '', '12-30T08:00'], ['i aften', '', '12-29T19:00'], ['kl. 8 om aftenen', 'fredag', '01-01T20:00'], ['kl. 20', 'hver mandag', '01-04T20:00 [1]'], ['17.30', 'på torsdag', '12-31T17:30'], ['kl 18', 'den 5. januar', '01-05T18:00'], ['18:00', 'om 3 dage', '01-01T18:00'], ['kl. 7', 'hverdage', '12-30T07:00 or 12-29T19:00'], ['i overmorgen kl 10', '', '12-31T10:00 or 12-31T22:00'], ['klokken otte i aften', '', '12-29T20:00'],
  ])('da: %s | %s → %s', (time, day, want) => { expect(W(readWhen(time, day, da(NOON)))).toBe(want); });
  it('knows the hour it is', () => {
    expect(W(readWhen('at 5', '', at('18:00')))).toBe('12-30T17:00'); expect(W(readWhen('at 8', '', at('06:00')))).toBe('12-29T08:00');
    // the next one that can still come, at any hour, and never one that has passed (Omar's test phone, 30 Dec, at 22:35)
    expect(['06:00', '08:10', '17:00', '18:45', '22:35', '23:59'].map((x) => W(readWhen('at 6:30', '', at(x))))).toEqual(['12-29T06:30', '12-29T18:30', '12-29T18:30', '12-30T06:30', '12-30T06:30', '12-30T06:30']);
    expect(W(readWhen('at 6:30', '', at('00:20', '2026-12-30')))).toBe('12-30T06:30'); expect(W(readWhen('at 6:30', 'today', at('22:35')))).not.toContain(' or ');
    expect(W(readWhen('tonight', '', at('21:10')))).toBe('12-29T22:15'); expect(W(readWhen('at 7', 'tomorrow', at('12:00')))).toBe('12-30T07:00 or 12-30T19:00');
    // past midnight with a day that starts at 4: "tomorrow" is after the night
    expect(W(readWhen('8 am', 'tomorrow', { ...at('00:30', '2026-12-30'), today: '2026-12-29' }))).toBe('12-30T08:00');
  });
  it.each([['7', '', '12-30T07:00'], ['at 7', 'tomorrow', '12-30T07:00'], ['halv syv', '', '12-30T06:30'], ['3', '', '12-29T15:00'], ['3', 'thursday', '12-31T03:00 or 12-31T15:00'], ['10 am', '', '12-30T10:00'], ['6:45', 'every weekday', '12-30T06:45 [12345]'], ['in 20 minutes', '', '12-29T12:20'], ['17:00', '', '12-29T17:00']])('to get up: %s | %s → %s', (time, day, want) => {
    expect(W(readWhen(time, day, NOON, { wake: true }))).toBe(want);
  });
  it('up in the night, he means the next one', () => {
    const four = at('04:07', '2026-12-30');
    expect(W(readWhen('at 6:30', '', four))).toBe('12-30T06:30'); expect(W(readWhen('at 6:30', 'today', four))).toBe('12-30T06:30'); expect(W(readWhen('kl. halv syv', '', da(four)))).toBe('12-30T06:30');
    expect(W(readWhen('at 3', '', at('01:00', '2026-12-30')))).toBe('12-30T03:00'); expect(W(readWhen('at 5', '', at('05:30', '2026-12-30')))).toBe('12-30T17:00');
    // a day that starts at 4, and a time named with its half
    expect(W(readWhen('at 6:30', '', { ...at('02:00', '2026-12-30'), today: '2026-12-29' }))).toBe('12-30T06:30'); expect(W(readWhen('at 6:30 pm', '', four))).toBe('12-30T18:30');
    // by day it is the evening's; for tomorrow it can be either, and is asked
    expect(W(readWhen('at 6:30', '', NOON))).toBe('12-29T18:30'); expect(W(readWhen('at 6:30', 'tomorrow', NOON))).toBe('12-30T06:30 or 12-30T18:30');
    // something in the calendar at 6 is the evening's
    expect(W(readSpan('6 to 7:30', 'today', four))).toBe('12-30T18:00-12-30T19:30');
  });
  it('a nap: "wake me at 5", said in the afternoon', () => { expect(W(readWhen('at 5', '', at('15:30'), { wake: true }))).toBe('12-30T05:00 or 12-29T17:00'); });
  it.each([
    ['18:30 to 20:00', 'friday', '01-01T18:30-01-01T20:00'], ['6 to 7:30', 'friday', '01-01T18:00-01-01T19:30'], ['7 to 8:30 pm', 'friday', '01-01T19:00-01-01T20:30'], ['at 18:30 for 2 hours', 'friday', '01-01T18:30-01-01T20:30'], ['18:30', 'friday', '01-01T18:30'], ['fra 8 til 16', 'fredag', '01-01T08:00-01-01T16:00'], ['22:00 to 2:00', 'friday', '01-01T22:00-01-02T02:00'], ['9-15', 'friday', '01-01T09:00-01-01T15:00'], ['', 'friday', 'none'], ['tomorrow evening', '', 'none'],
  ])('from and to: %s | %s → %s', (time, day, want) => { expect(W(readSpan(time, day, NOON))).toBe(want); });
});
