// A widget's page in longer stretches (src/home/far.ts): only what is known, today left out of what a day is on average.
import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';
import { farOf } from '../../src/home/far';
import { homeOf } from '../../src/home/home';
import { readDay } from '../../src/home/today';
import { toldOf, type BarsTold, type WidgetKey } from '../../src/home/told';
import { at, rec, TZ, weigh } from './log';
import { years } from './years';

const NOW = at(17, 15);
const far = (id: WidgetKey, records: AnyRecord[], lang: 'en' | 'da' = 'en') => { const d = readDay(records, { now: NOW, tz: TZ, lang }); return farOf(id, toldOf(homeOf(d), d).widgets[id], d); };
const steps = (of: Record<number, number>) => Object.entries(of).map(([ago, n]) => rec(`h${ago}`, 'healthDay', at(17 - Number(ago), 13), { day: addDays('2026-12-17', -Number(ago)), steps: n }));
const same = (from: number, to: number, n: number) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, n]));
const names = (f: ReturnType<typeof far>) => f?.spans.map((x) => x.name);

describe('the longer stretches of a widget page', () => {
  it('has only its own when nothing older is known than the widget shows, and nothing at all to say of a single reading', () => {
    expect(names(far('steps', steps(same(0, 6, 8000))))).toEqual(['Week']);
    expect(names(far('weight', [weigh(17, 80), weigh(7, 81)]))).toEqual(['Month']);
    expect(far('weight', [weigh(17, 80)])).toBeUndefined();
    for (const id of ['steps', 'sleep', 'weight', 'heart', 'food', 'week'] as WidgetKey[]) expect(far(id, [])).toBeUndefined();
  });

  it('gives a stretch only for as far back as something is known', () => {
    expect(names(far('steps', steps(same(0, 12, 8000))))).toEqual(['Week', 'Month']);
    expect(names(far('steps', steps(same(0, 45, 8000))))).toEqual(['Week', 'Month', 'Year']);
    expect(names(far('weight', [weigh(17, 80), weigh(7, 81), weigh(1, 81.5), weigh(-183, 84)]))).toEqual(['Month', 'Year']);
  });

  it('leaves today out of a day on average, since it is not over', () => {
    const month = far('steps', steps({ ...same(1, 29, 9000), 0: 200 }))!.spans[1];
    expect(month).toMatchObject({ value: '9,000', unit: 'a day', mid: '29 days', sub: 'counted' });
  });

  it('compares a month with the one before, and says so when nothing changed', () => {
    expect(far('steps', steps({ ...same(1, 29, 9000), ...same(30, 59, 8000) }))!.spans[1]).toMatchObject({ mid: '1,000 more', sub: 'than the 30 days before' });
    expect(far('steps', steps(same(1, 59, 8000)))!.spans[1]).toMatchObject({ mid: 'The same', sub: 'as the 30 days before' });
  });

  it('has twelve months, this one last; one nobody knows anything of stays empty', () => {
    const m = far('steps', steps(same(1, 45, 8000)))!.months!;
    expect(m.map((x) => x[3])).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
    expect(m.map((x) => x[2])).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8000, 8000]);
    expect(m.at(-1)!.slice(0, 2)).toEqual([16, -14]);
  });

  it('keeps what stands at the graph of the widget itself, so nothing changes when the page opens', () => {
    const d = readDay(years(), { now: NOW, tz: TZ, lang: 'en' }), w = toldOf(homeOf(d), d).widgets;
    if (!('days' in w.steps) || !('dates' in w.weight)) throw new Error('no data');
    expect(far('steps', years())!.spans[0].week).toEqual(w.steps.days.map((x) => [x.day, x.words]));
    expect(far('weight', years())!.spans[0]).toMatchObject({ days: w.weight.span, dates: w.weight.dates, first: w.weight.first });
  });

  it('says what one day is when he points at it: its number, which day, and the average or how far from now', () => {
    const s = far('steps', steps({ ...same(1, 7, 9000), 0: 200, 3: 11500 }))!, said = Object.fromEntries(s.said.map((x) => [x[0], x.slice(1)]));
    expect(said[3]).toEqual(['11,500', 'Monday']); expect(said[1]).toEqual(['9,000', 'Yesterday']); expect(said[0]).toEqual(['200', 'Today']); expect(s.one).toBe('steps');
    expect(s.spans[0].usual).toBe('9,357 on average'); // the seven days before today, as on the widget
    const w = far('weight', [weigh(17, 80), weigh(16, 80.02), weigh(7, 81.2), weigh(-30, 79)], 'da')!;
    expect(w.said.map((x) => x.slice(1))).toEqual([['79,0', '31. okt.', '1 kg mindre end nu'], ['81,2', '7. dec.', '1,2 kg mere end nu'], ['80,0', 'I går', 'det samme som nu'], ['80,0', 'I dag', 'den nyeste']]);
  });

  it('says a month in the year: its whole name and what a day in it was', () => {
    const m = far('steps', steps({ ...same(1, 16, 9000), ...same(17, 40, 8000) }))!.months!;
    expect(m.at(-1)!.slice(3)).toEqual(['Dec', '9,000', 'December']); expect(m.at(-2)!.slice(3)).toEqual(['Nov', '8,000', 'November']); expect(m[0].slice(3)).toEqual(['Jan', '', 'January']);
  });

  it('goes on from the newest week there is when nothing new has come for a while', () => {
    const f = far('steps', steps({ ...same(12, 30, 9000), 14: 11000 }))!, t = (() => { const d = readDay(steps({ ...same(12, 30, 9000), 14: 11000 }), { now: NOW, tz: TZ, lang: 'en' }); return toldOf(homeOf(d), d).widgets.steps; })() as BarsTold;
    expect([t.back, f.back, t.value, t.unit]).toEqual([12, 12, '9,000', '5 Dec']); expect(t.days.map((x) => x.words)).toEqual(['9,000', '9,000', '9,000', '9,000', '11,000', '9,000', '9,000']); expect(t.days.at(-1)!.day).toBe('Sat');
    expect(f.spans[0].week!.map((x) => x[0])).toEqual(t.days.map((x) => x.day)); expect(JSON.stringify(t.page)).not.toMatch(/last 7 days|Days over/);
    for (let ago = 12; ago < 19; ago++) expect(f.said.map((x) => x[0])).toContain(ago);
  });

  it('names the best month only when its bar is the tallest', () => {
    const say = (of: Record<number, number>) => far('steps', steps(of))!.spans.at(-1)!.say!.replace(/\u00a0/g, ' ');
    expect(say({ ...same(1, 60, 8000), ...same(61, 75, 9500) })).toMatch(/^Most in Oct: /); expect(say({ ...same(20, 60, 8000), ...same(61, 75, 9500), ...same(1, 3, 20000) })).toMatch(/^Most on Monday: 20,000/);
  });

  it('knows which nights he can still put in, as the small pop-up says them', () => {
    const all = years(), gone = all.filter((r) => !(r.kind === 'sleep' && ['2026-12-15', '2026-12-12'].includes(new Date((r as { end?: number }).end ?? 0).toISOString().slice(0, 10)))), open = far('sleep', gone)!.open!, days = open.map((x) => x[1].slice(6));
    expect(days).toEqual(expect.arrayContaining(['2026-12-15', '2026-12-12'])); for (const [ago, what, sub] of open) { expect(what).toBe(`night:${addDays('2026-12-17', -ago)}`); expect(sub).toMatch(/^(Night before|Last night)/); }
    expect(far('sleep', gone)!.said.map((x) => x[0])).not.toContain(2);
  });

  it('draws its first stretch with the same points as the widget, so pointing at a day changes nothing else', () => {
    const d = readDay(years(), { now: NOW, tz: TZ, lang: 'en' }), w = toldOf(homeOf(d), d).widgets;
    for (const id of ['weight', 'heart'] as const) { const t = w[id], f = far(id, years())!; if (!('points' in t)) throw new Error('no data'); expect(f.points.filter(([ago]) => ago < f.spans[0].days)).toEqual(t.points); }
  });

  it('speaks both languages, and never says a number nobody measured', () => {
    expect(names(far('sleep', years(), 'da'))).toEqual(['Uge', 'Måned', 'År']);
    for (const id of ['steps', 'sleep', 'weight', 'heart'] as WidgetKey[]) for (const lang of ['en', 'da'] as const) expect(JSON.stringify(far(id, years(), lang))).not.toMatch(/NaN|undefined|Infinity|null/);
  });
});
