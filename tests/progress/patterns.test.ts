// Patterns in the log (src/progress/patterns.ts, docs/patterns.md): how often it is right and wrong on made-up people, and
// that what isn't logged stays unknown. Count more people: PEOPLE=200 npx vitest run tests/progress/patterns.test.ts
import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { AnyRecord, FoodLog, Sleep } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';
import { momentOn } from '../../src/engine/when';
import { lookAt, lookDay, patterns, since, type Ask } from '../../src/progress/patterns';
import { readTraining } from '../../src/progress/read';
import { END, live, TZ, type Person } from './people';

const PEOPLE = Number(process.env.PEOPLE ?? 0);
const read = (rs: AnyRecord[], day = END) => readTraining(rs, { now: Date.parse(`${day}T21:00:00+01:00`), tz: TZ });

/** A year of looking, once in four weeks, for each of so many people: how many heard of the right thing, and how many of a wrong one. */
function year(p: Omit<Person, 'seed'>, right: Ask['kind'][], few: number) {
  let wrong = 0, hit = 0;
  const people = PEOPLE || few;
  for (let seed = 1; seed <= people; seed++) {
    const t = read(live({ ...p, seed }, END)), first = Array.from({ length: 13 }, (_, k) => lookAt(t, addDays(lookDay(END), -28 * k)).found[0]).filter(Boolean);
    if (first.some((f) => right.includes(f.ask.kind))) hit++;
    if (first.some((f) => !right.includes(f.ask.kind))) wrong++;
  }
  if (PEOPLE) appendFileSync('/tmp/patterns-count.txt', `${JSON.stringify(p)} of ${people}: right ${hit}, wrong ${wrong}\n`);
  return { wrong: wrong / people, hit: hit / people };
}

describe.concurrent('how often it is right', () => {
  it('hardly ever sees something in a year where nothing is', () => expect(year({}, [], 30).wrong).toBeLessThan(0.1), 600_000);
  it('nor when form and habits both swing by the week', () => expect(year({ swings: 3, habits: true }, [], 60).wrong).toBeLessThan(0.1), 600_000);
  it('finds sleep that matters', () => { const r = year({ real: { sleep: 2 } }, ['night'], 15); expect(r.hit).toBeGreaterThan(0.7); expect(r.wrong).toBeLessThan(0.15); }, 600_000);
  it('finds food before training that matters', () => { const r = year({ real: { carbs: 3 }, meals: 0.9 }, ['carbs', 'food'], 15); expect(r.hit).toBeGreaterThan(0.8); expect(r.wrong).toBeLessThan(0.15); }, 600_000);
});

const sleeper = live({ seed: 3, real: { sleep: 3 }, nights: 0.9 }, END);

describe('what it looks at', () => {
  it('says the same thing for four weeks, whatever is logged in between', () => {
    const look = lookDay(END), later = addDays(look, 27);
    expect([lookDay(look), lookDay(later), lookDay(addDays(look, 28))]).toEqual([look, look, addDays(look, 28)]);
    const upTo = (day: string) => sleeper.filter((r) => (r.day ?? '') <= day);
    expect(patterns(read(upTo(addDays(look, 1)), addDays(look, 1))).found).toEqual(patterns(read(upTo(addDays(look, 3)), addDays(look, 3))).found);
  });

  it('names what else was there on the same days, and makes one pattern of the two', () => {
    // oats after a long night, skyr after a short one: nobody can tell which of them it is
    const long = new Map(sleeper.flatMap((r) => (r.kind === 'sleep' ? [[r.day, (r as Sleep).minutes! >= 420] as const] : [])));
    const both = sleeper.map((r) => (r.kind === 'food' && r.meal === 'snack' ? { ...r, name: long.get(r.day) ? 'Oats' : 'Skyr' } : r));
    const { found } = patterns(read(both));
    expect(found).toHaveLength(1);
    expect(found[0].beside).toBeDefined();
  });

  it('never brings up that less sleep would be better', () => {
    for (let seed = 1; seed <= 5; seed++) expect(patterns(read(live({ seed, real: { sleep: -4 }, nights: 0.9 }, END))).found.filter((f) => f.ask.kind === 'night')).toEqual([]);
  });

  it('asks about the time of day also when they mostly train at the same one', () => {
    const t = read(live({ seed: 2, mornings: 0.2, morning: 5 }, END));
    expect(patterns(t).found.map((f) => f.ask.kind)).toContain('hour');
    expect(patterns(read(live({ seed: 2, mornings: 0 }, END))).tooFew).toContainEqual({ kind: 'hour', why: 'same' });
  });

  it('sees a good day in the later sets of somebody who repeats the same top set', () => {
    const r = year({ real: { sleep: 2 }, sets: 'steady' }, ['night'], 10);
    expect(r.hit).toBeGreaterThanOrEqual(0.7);
  }, 600_000);

  it('has nothing to say about somebody who just began', () => {
    const p = patterns(read(live({ seed: 3, days: 40, real: { sleep: 5 } }, END)));
    expect(p.found).toEqual([]);
    expect(p.tooFew).toContainEqual({ kind: 'night', why: 'new' });
    expect(patterns(read([])).found).toEqual([]);
  });
});

describe('what is not logged is unknown', () => {
  const people = live({ seed: 4, days: 120, meals: 1, whole: 1 }, END), t0 = addDays(END, -100);
  const days = (rs: AnyRecord[], ask: Ask) => since(read(rs), ask, true, t0).days;
  const snacks = (f: (r: FoodLog) => AnyRecord | null) => people.flatMap((r) => { const x = r.kind === 'food' && r.meal === 'snack' ? f(r) : r; return x ? [x] : []; });

  it('no food in the log is "ate nothing" only on a day they said is whole', () => {
    const [ate, not] = days(people, { kind: 'ate' });
    expect(ate).toBeGreaterThan(10);
    expect(not).toBeGreaterThan(0);
    expect(days(people.filter((r) => r.kind !== 'dayNote'), { kind: 'ate' })[1]).toBe(0);
  });
  it('a snack written down later, without its time, says nothing about that workout', () => {
    // put on the day afterwards, it stands at three o'clock sharp
    const later = snacks((r) => ({ ...r, at: momentOn(r.day!, { h: 15, min: 0 }, TZ), createdAt: r.at + 24 * 3600_000 }));
    expect(days(later, { kind: 'carbs', line: 40 })).toEqual([0, 0]);
  });
  it('a day told in one go in the evening has no time for its food, and a time they did say counts', () => {
    const told = (at?: number) => people.map((r) => { if (r.kind !== 'food') return r; const eve = momentOn(r.day!, { h: 21, min: 40 }, TZ); return { ...r, at: at ? momentOn(r.day!, { h: at, min: 0 }, TZ) : eve, createdAt: eve }; });
    expect(days(told(), { kind: 'carbs', line: 40 })).toEqual([0, 0]);
    // everything at eleven: that is before every workout from eleven to three
    expect(days(told(11), { kind: 'ate' })[0]).toBeGreaterThan(0);
  });
  it('keeps its answer until something it looked at changes', () => {
    const p = patterns(read(sleeper)), today = { ...sleeper.find((r) => r.kind === 'food')!, id: 'now', day: END };
    expect(patterns(read([...sleeper, today]))).toBe(p);
    expect(patterns(read(sleeper.slice(0, -400)))).not.toBe(p);
    expect(patterns(read(sleeper))).toEqual(p);
  });
  it('old food goes by the same: a day written down in one go, or on another day, has no time', () => {
    const old = (f: (r: AnyRecord) => number) => people.map((r) => (r.kind === 'food' ? { ...r, source: 'import' as const, at: f(r), createdAt: f(r) } : r));
    expect(days(old((r) => momentOn(r.day!, { h: 21, min: 40 }, TZ)), { kind: 'carbs', line: 40 })).toEqual([0, 0]);
    expect(days(old((r) => r.at + 24 * 3600_000), { kind: 'ate' })).toEqual([0, 0]);
    expect(days(old((r) => r.at), { kind: 'carbs', line: 40 })).toEqual(days(people, { kind: 'carbs', line: 40 }));
  });
  it('a meal that is sure is enough for "ate" and for that food, and never for how much', () => {
    // something else that day, put there afterwards
    const extra = people.flatMap((r) => (r.kind === 'food' && r.meal === 'snack' ? [r, { ...r, id: `${r.id}x`, name: 'Apple', at: momentOn(r.day!, { h: 15, min: 0 }, TZ), createdAt: r.at + 48 * 3600_000 }] : [r]));
    expect(days(extra, { kind: 'ate' })[0]).toBe(days(people, { kind: 'ate' })[0]);
    // had oats: sure. Didn't: not when something else has no time
    const oats: Ask = { kind: 'food', id: 'oats' }, was = days(people, oats), now = days(extra, oats);
    expect(was[0]).toBeGreaterThan(5);
    expect(now[0]).toBeGreaterThan(0);
    expect(now[1]).toBeLessThan(was[1] / 4);
    expect(days(extra, { kind: 'carbs', line: 40 })).toEqual([0, 0]);
  });
  it('a food without its carbs says nothing about carbs', () => {
    expect(days(snacks((r) => ({ ...r, nutrients: { kcal: 300 } })), { kind: 'carbs', line: 40 })).toEqual([0, 0]);
  });
  it('a night nobody measured is no short night', () => {
    const n = days(people, { kind: 'night', line: 420 }), known = people.filter((r) => r.kind === 'sleep').length;
    expect(n[0] + n[1]).toBeLessThan(known);
    expect(days(people.filter((r) => r.kind !== 'sleep'), { kind: 'night', line: 420 })).toEqual([0, 0]);
  });
});
