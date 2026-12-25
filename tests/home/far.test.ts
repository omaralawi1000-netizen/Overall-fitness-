// A widget's page in longer stretches (src/home/far.ts): only what is known, today left out of what a day is on average.
import { describe, expect, it } from 'vitest';
import type { AnyRecord } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';
import { farOf } from '../../src/home/far';
import { homeOf } from '../../src/home/home';
import { readDay } from '../../src/home/today';
import { toldOf, type WidgetKey } from '../../src/home/told';
import { at, rec, TZ, weigh } from './log';
import { years } from './years';

const NOW = at(17, 15);
const far = (id: WidgetKey, records: AnyRecord[], lang: 'en' | 'da' = 'en') => { const d = readDay(records, { now: NOW, tz: TZ, lang }); return farOf(id, toldOf(homeOf(d), d).widgets[id], d); };
const steps = (of: Record<number, number>) => Object.entries(of).map(([ago, n]) => rec(`h${ago}`, 'healthDay', at(17 - Number(ago), 13), { day: addDays('2026-12-17', -Number(ago)), steps: n }));
const same = (from: number, to: number, n: number) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, n]));
const names = (f: ReturnType<typeof far>) => f?.spans.map((x) => x.name);

describe('the longer stretches of a widget page', () => {
  it('has none when nothing older is known than the widget shows', () => {
    expect(far('steps', steps(same(0, 6, 8000)))).toBeUndefined();
    expect(far('weight', [weigh(17, 80), weigh(7, 81)])).toBeUndefined();
    for (const id of ['steps', 'sleep', 'weight', 'heart', 'food', 'week'] as WidgetKey[]) expect(far(id, [])).toBeUndefined();
  });

  it('gives a stretch only for as far back as something is known', () => {
    expect(names(far('steps', steps(same(0, 12, 8000))))).toEqual(['Week', 'Month']);
    expect(names(far('steps', steps(same(0, 45, 8000))))).toEqual(['Week', 'Month', 'Year']);
    expect(names(far('weight', [weigh(17, 80), weigh(7, 81), weigh(-183, 84)]))).toEqual(['Month', 'Year']);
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

  it('speaks both languages, and never says a number nobody measured', () => {
    expect(names(far('sleep', years(), 'da'))).toEqual(['Uge', 'Måned', 'År']);
    for (const id of ['steps', 'sleep', 'weight', 'heart'] as WidgetKey[]) for (const lang of ['en', 'da'] as const) expect(JSON.stringify(far(id, years(), lang))).not.toMatch(/NaN|undefined|Infinity|null/);
  });
});
