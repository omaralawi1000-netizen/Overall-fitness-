/** What the native home is told (src/home/told.ts), on the days of tests/home/log.ts. */
import { describe, expect, it } from 'vitest';
import { homeOf } from '../../src/home/home';
import { firstOf, toldOf, WIDGETS, type BarsTold, type EmptyTold, type FoodTold, type NightTold, type TrendTold, type WeekTold } from '../../src/home/told';
import { NUMBERS, readDay, type Lang } from '../../src/home/today';
import { nightFromStages } from '../../src/health/sleep';
import { at, DAYS, full, night, rec, settings, TZ, weigh, workout } from './log';

const told = (name: string, lang: Lang = 'en', more: ReturnType<typeof rec>[] = []) => { const d = readDay([...DAYS[name].records, ...more], { ...DAYS[name], tz: TZ, lang }), h = homeOf(d); return { ...toldOf(h, d), home: h }; };
const all = Object.keys(DAYS).flatMap((name) => (['en', 'da'] as const).map((lang) => [name, lang] as const));
const page = (w: { page?: unknown[] }) => (w.page ?? []) as { title?: string; rows?: { name: string; sub?: string; value: string }[]; tiles?: { title: string; value: string; sub: string }[] }[];
/** The night with its stages, as a watch tells it: 22:52 to 06:32 with a quarter of an hour awake. */
const watched = rec('s17', 'sleep', at(17, 6, 32), { source: 'health', start: at(16, 22, 52), end: at(17, 6, 32), ...nightFromStages(([['light', 68], ['deep', 90], ['awake', 15], ['rem', 90], ['light', 197]] as const).map(([stage, min]) => ({ stage, min, at: 0 }))) });

describe('what the native home is told', () => {
  it('is whole on every day it knows, in both languages', () => {
    for (const [name, lang] of all) {
      const t = told(name, lang), text = JSON.stringify(t);
      expect(text.match(/undefined|NaN|Infinity|"-\d|\d:-/)?.[0], name).toBeUndefined();
      expect(t.moments[t.now], name).toBeDefined();
      for (const m of t.moments) expect(m.say.length && m.label !== undefined && (m.line || t.running), `${name} ${m.key}`).toBeTruthy();
      for (const id of WIDGETS) {
        const w = t.widgets[id]; expect(w.title && w.tile, `${name} ${id}`).toBeTruthy();
        expect('none' in w && !!w.none, `${name} ${id}: empty is told as empty, with where to begin`).toBe(!!firstOf(t.home, id));
        for (const p of page(w as { page?: unknown[] })) { expect(p.rows ? p.rows.length : p.tiles?.length, `${name} ${id}`).toBeGreaterThan(0); for (const r of p.rows ?? []) expect(r.name.trim(), `${name} ${id}`).toBeTruthy(); }
      }
      for (const id of ['weight', 'heart'] as const) { const w = t.widgets[id]; if ('points' in w) { expect(w.points.length).toBeGreaterThan(0); for (const [ago] of w.points) expect(ago >= 0 && ago < w.span, `${name} ${id} ${ago} of ${w.span}`).toBe(true); expect(w.dates).toHaveLength(5); } }
      for (const id of ['steps', 'sleep'] as const) { const w = t.widgets[id]; if ('days' in w) { expect(w.days).toHaveLength(7); for (const x of w.days) expect(!!x.words, `${name} ${id}`).toBe(x.n !== null); } }
    }
  });
  it('is the ordinary Thursday', () => {
    const { widgets: w } = told('noon'), food = w.food as FoodTold, steps = w.steps as BarsTold, weight = w.weight as TrendTold;
    expect(w.week).toMatchObject({ tile: '2 of 4', value: 'Pull', short: 'today', sub: '3 sessions in the last 7 days' });
    expect(food).toMatchObject({ value: '1,780', unit: 'kcal left', next: 'Chicken and rice', sub: '620 of 2,400 eaten' });
    expect(food.macros.map((m) => `${m.n} ${m.of}`)).toEqual(['38 of 150 g', '– g', '– g']);
    expect(food.meals.map((m) => `${m.name} ${m.eaten}`)).toEqual(['Skyr and oats true', 'Chicken and rice false', 'Beef and potatoes false']);
    expect([steps.value, steps.unit, steps.unitMore, steps.usual]).toEqual(['7,000', 'so far', 'today', '8,920 a day']);
    expect([weight.value, weight.change, weight.since, weight.first]).toEqual(['81.9', '1.3 kg down', 'in 4 weeks', '83.3']);
    expect(told('noon', 'da').widgets.week).toMatchObject({ tile: '2 af 4', unit: 'i dag', sub: '3 pas de sidste 7 dage' });
  });
  it('says what a tap on the number opens, only where there is a page about it', () => {
    const opens = (name: string, lang: Lang = 'en') => told(name, lang).moments.map((m) => m.page);
    expect(opens('noon')).toEqual(['sleep', 'food', 'lift', 'food', 'sleep']); expect(opens('plan, no food or sleep')[2]).toBe('week'); expect(opens('after practice')).toEqual(['weight', undefined, 'week', undefined, 'week']); expect(opens('nothing at all')).toEqual([undefined, undefined, undefined, undefined, undefined]);
    for (const [name, lang] of all) { const t = told(name, lang); for (const m of t.moments) if (m.page) { const w = m.page === 'lift' ? t.lift! : t.widgets[m.page]; expect(w && !('none' in w) && page(w as { page?: unknown[] }).length, `${name} ${m.key}`).toBeGreaterThan(0); expect(!!m.lead).toBe(m.page === 'food'); if (m.page === 'lift') expect(t.lift!.value).toBe(m.number); } }
  });
  it('says on the food page what the number is there, short enough for one line', () => {
    const lead = (name: string, key: string, lang: Lang = 'en') => { const l = told(name, lang).moments.find((m) => m.key === key)!.lead!; return [l.unit, l.sub]; };
    expect(lead('noon', 'lunch')).toEqual(['g protein left today', '38 of 150 g eaten, 1,780 kcal left']);
    expect(lead('noon', 'dinner', 'da')).toEqual(['g protein tilbage', 'Efter frokost, 38 af 150 g spist']);
    expect(lead('wakes', 'lunch')).toEqual(['g protein left', 'After breakfast']); expect(lead('rest day, no last night', 'morning')).toEqual(['g protein left', 'Nothing logged yet']);
    expect(lead('protein done early', 'dinner', 'da')).toEqual(['kcal tilbage', '1.720 af 2.400 spist']);
  });
  it('shows a lift with its last times and what comes next', () => {
    const next = told('noon').lift!, done = told('just trained').lift!;
    expect([next.title, next.value, next.unit, next.change, next.than, next.aim]).toEqual(['Row', '64.5', 'kg for 8 reps', '2.5 kg', 'more than last time', true]);
    expect(next.tops.map((x) => `${x.n} ${x.day}`)).toEqual(['60 3 Dec', '62 10 Dec', '64.5 Next']);
    expect([done.aim, done.tops.at(-1)!.day, page(done)[0].rows![0]]).toEqual([false, 'Today', { name: 'Heaviest set', sub: 'Today', value: '64.5 kg × 8' }]);
    expect(told('nothing at all').lift).toBeUndefined();
  });
  it('has the night by its stages when the watch told them, and the week of nights when not', () => {
    const night = told('wakes', 'en', [watched]).widgets.sleep as NightTold;
    expect([night.value, night.from, night.until]).toEqual(['7 h 25', '22:52', '06:32']);
    expect(night.kinds).toEqual([['REM', '1 h 30'], ['Light', '4 h 25'], ['Deep', '1 h 30']]);
    expect(night.stages.map(([k]) => k)).toEqual([1, 3, 0, 2, 1]);
    const bars = told('wakes').widgets.sleep as BarsTold;
    expect([bars.value, bars.unit, bars.usual, bars.than, bars.days.at(-1)!.words]).toEqual(['7 h 40', 'last night', '55 min more', 'than usual', '7:40']);
    expect(page(bars)[0].tiles!.map((x) => `${x.title} ${x.value}, ${x.sub}`)).toEqual(['Fell asleep 22:52, usually 23:45', 'Woke up 06:32, usually 06:30']);
  });
  it('never turns what nobody knows into a zero', () => {
    const none = told('nothing at all').widgets; for (const id of WIDGETS) expect((none[id] as EmptyTold).none).toBeTruthy();
    const missed = told('rest day, no last night').widgets.sleep as BarsTold;
    expect([missed.tile, missed.value, missed.unit]).toEqual(['No night', '6 h 45', 'Wed']);
    expect(missed.days.slice(-2).map((x) => x.n)).toEqual([null, null]);
    const later = told('rest day, no last night', 'en', [rec('w1', 'healthDay', at(17, 22), { day: '2026-12-17', steps: 9000 })]).widgets.steps as BarsTold;
    expect([later.value, later.unit, later.days.at(-1)!.n]).toEqual(['9,000', 'yesterday', null]);
    const eaten = told('rest day, no last night').widgets.food as FoodTold;
    expect([eaten.value, eaten.unit, eaten.sub, eaten.macros[0].n]).toEqual(['2,400', 'kcal left', 'Nothing logged yet', '–']);
  });
  it('counts calories over the goal, and without a goal what was eaten', () => {
    const more = [rec('big', 'food', at(17, 11), { name: 'Cake', meal: 'snack', dataSource: 'custom', portion: { amount: 1, unit: 'g' }, grams: 1, estimated: false, nutrients: { kcal: 2000 } })];
    expect(told('noon', 'en', more).widgets.food).toMatchObject({ tile: '220 over', value: '220', unit: 'kcal over' });
    expect(told('no goals').widgets.food).toMatchObject({ value: '620', unit: 'kcal', unitMore: 'so far', much: 0 });
  });
  it('gives a workout under way its own words for the pill', () => {
    expect(told('training').running).toMatchObject({ name: 'Pull', sets: '1 of 4 sets', go: 'Open', rest: 'Rest', paused: 'Paused' });
    expect(told('training', 'da').running).toMatchObject({ go: 'Åbn', rest: 'Pause' });
  });
  it('a pill that asks for his weight or how long a sport was opens the small pop-up for it', () => {
    const asks = Object.keys(DAYS).flatMap((name) => told(name).moments.filter((m) => m.sets).map((m) => [name, m.line, m.go, m.sets]));
    expect(asks).toEqual(expect.arrayContaining([['weighs in by hand', 'Weight', 'Log', 'weight'], ['at practice', 'Wrestling', 'Log', 'sport']])); expect(asks.every((a) => a[2] === 'Log' && a[3] === (a[1] === 'Weight' ? 'weight' : 'sport'))).toBe(true);
    for (const name of new Set(asks.filter((a) => a[3] === 'sport').map((a) => a[0]!))) expect(told(name).small.sport).toMatchObject({ title: 'Wrestling', ok: 'Save' });
  });
  it('one weigh-in is a number, not a line', () => {
    expect(told('plan, no food or sleep').widgets.weight).toMatchObject({ value: '82.0', change: '', since: '', points: [[0, 82]] });
    expect((told('plan, no food or sleep').widgets.weight as TrendTold).weigh).toMatchObject({ was: [82], against: [] });
  });
  it('a new weigh-in stays in the stretch of time the widget showed before it', () => {
    const w = (...more: ReturnType<typeof rec>[]) => { const d = readDay([weigh(-60, 83.3), weigh(-20, 82), weigh(2, 80.8), ...more], { now: at(17, 9), tz: TZ, lang: 'en' }); return toldOf(homeOf(d), d).widgets.weight as TrendTold; }, was = w(), now = w(weigh(17, 81));
    expect([was.change, was.span]).toEqual(['2.5 kg down', 84]); expect([now.change, now.since, now.span]).toEqual(['2.3 kg down', was.since, 84]); expect(now.weigh!.against.at(-1)).toMatchObject({ i: 0, down: `Down %\n${was.since}` });
  });
  it('counts a goal weight he went past as reached, from the side he came from', () => {
    const w = (kgs: number[], ...more: ReturnType<typeof rec>[]) => { const d = readDay([...kgs.map((kg, i) => weigh(17 - (kgs.length - 1 - i) * 3, kg)), ...more], { now: at(17, 9), tz: TZ, lang: 'en' }), t = toldOf(homeOf(d), d).widgets.weight as TrendTold; return { say: t.say, rows: page(t)[0].rows!.filter((r) => r.name !== 'Your pace').map((r) => [r.name, r.sub, r.value].filter(Boolean).join(' ')) }; };
    const old = settings({ body: { goalWeightKg: 79 } }), goal = (start: number, target: number) => rec('goal', 'memory', at(1, 9), { text: `${target} kg`, topic: 'goal', scope: 'standing', validFrom: '2026-12-01', lastSeen: at(1, 9), origin: 'said', goal: { metric: 'weight', target, startDate: '2026-12-01', start } });
    const cut = [83, 81.5, 80, 78.6, 78];
    for (const more of [goal(83, 79), old]) expect(w(cut, more)).toMatchObject({ rows: ['Your goal Reached 79 kg'], say: expect.stringMatching(/reached your goal/) });
    expect(w([83, 82, 81, 80.5, 80], goal(83, 79)).rows).toEqual(['Your goal 79 kg', 'To go 1 kg']);
    expect(w([76, 76.5, 77, 77.5, 78], goal(76, 79)).rows).toEqual(['Your goal 79 kg', 'To go 1 kg']); expect(w([76, 77, 78, 79, 80], goal(76, 79)).rows).toEqual(['Your goal Reached 79 kg']);
    // gone back up again: there is something to go once more
    expect(w([83, 80, 78.8, 80, 81], goal(83, 79)).rows).toEqual(['Your goal 79 kg', 'To go 2 kg']);
  });
  it('says no number twice on the week, and which day it is once', () => {
    const w = told('two a day', 'en', [...workout(17, 7, 'Push', 'r-push', { 'bench-press': [80, 8] }), ...workout(17, 9, 'Legs', undefined, { 'back-squat': [100, 5] })]).widgets.week as WeekTold, whens = w.days.map((x) => x.when);
    expect(whens.filter((x) => /Today/.test(x))).toHaveLength(1); expect(w.days.every((x) => x.day), 'a circle always has its day').toBe(true);
    for (const [name, lang] of all) { const t = told(name, lang).widgets.week; if (!('days' in t)) continue; const n = /^\d+/.exec(t.sub)?.[0]; if (n && / 7 /.test(t.sub)) { const m = /(\S+) (?:done this week|klaret i denne uge)/.exec(t.say ?? ''); if (m) expect(NUMBERS[lang].indexOf(m[1]), `${name} ${lang}`).not.toBe(Number(n)); } }
    const sunday = readDay([...full], { now: at(20, 21, 45), tz: TZ, lang: 'en' }), s = toldOf(homeOf(sunday), sunday).widgets.week as WeekTold; expect(`${s.sub} | ${s.say}`).toBe('2 of 4 done this week | Wrestling tomorrow.');
  });
  it('sets a number from an earlier day paler', () => {
    const old = (name: string, id: 'steps' | 'sleep') => (told(name).widgets[id] as BarsTold).old; expect(old('noon', 'steps')).toBeUndefined(); expect(old('noon', 'sleep')).toBeUndefined();
    const d = readDay([rec('h', 'healthDay', at(2, 13), { day: '2026-12-02', steps: 7332 })], { now: at(17, 9), tz: TZ, lang: 'en' }); expect(toldOf(homeOf(d), d).widgets.steps).toMatchObject({ value: '7,332', old: true });
  });
  it('gives the pop-up he scrolls in what it needs, in his language and only what there is to hold it up against', () => {
    const w = (lang?: Lang) => (told('noon', lang).widgets.weight as TrendTold), { weigh, points, value } = w();
    expect(weigh).toMatchObject({ least: 30, most: 300, mark: '.', against: [{ down: 'Down %\nthis week', same: 'Same as last week' }, { i: 0, up: 'Up %\nin four weeks' }] });
    expect(weigh!.was).toHaveLength(points.length); expect(String(weigh!.was.at(-1))).toBe(value); expect(Math.abs(points[weigh!.against[0].i][0] - 7)).toBeLessThanOrEqual(3);
    expect(w('da').weigh).toMatchObject({ mark: ',', against: [{ down: '% ned\npå en uge' }, { same: 'Samme som for fire uger siden' }] });
  });
  it('a night never says two things: near the usual is one limit everywhere, and longer than usual but the shortest of the week is said as both', () => {
    const w = (min: number, week: number) => { const t = (n: number): [number, number] => { const x = 24 * 60 - 15 + n; return [Math.floor((x % 1440) / 60), x % 60]; };
      const d = readDay([...full.filter((r) => r.kind !== 'sleep' || +r.id.slice(1) < 11), ...[11, 12, 13, 14, 15, 16].map((k) => night(k, [23, 45], t(week))), night(17, [23, 45], t(min))], { now: at(17, 9), tz: TZ, lang: 'en' }), h = homeOf(d); return [h.cards.sleep.s, h.cards.sleep.say[0], h.moments[0].say[0]].join(' | '); };
    for (const min of [386, 390, 406, 420, 424, 426, 440]) { const text = w(min, 405), usual = /Your usual night/.test(text); expect(/normal night|as usual|About as much/i.test(text), text).toBe(usual); }
    expect(w(450, 470)).toContain('More than usual, but your shortest in a week.');
  });
  it('the week’s page lists every one its number counts', () => {
    const many = Array.from({ length: 9 }, (_, i) => workout(17, 5 + i, 'Pull', 'r-pull', { 'barbell-row': [60, 8] }, 9)).flat(), t = told('nothing at all', 'en', many).widgets.week as unknown as { value?: string; page: { title?: string; rows?: unknown[] }[] };
    expect(t.page.find((p) => p.title === 'Done lately')!.rows!.length).toBeGreaterThanOrEqual(9);
  });
  it('the words of a pill that sets the alarm open its wheel', () => {
    const asks = Object.keys(DAYS).flatMap((name) => { const t = told(name); return t.moments.filter((m) => m.asks).map((m) => [m.go, !!t.small.alarm]); });
    expect(asks.length).toBeGreaterThan(0); expect(asks.every(([go, wheel]) => go === 'Set' && wheel)).toBe(true);
  });
  it('no hint takes the place of what a workout just finished says', () => {
    const tip = (h: number, m = 0) => { const d = readDay(DAYS['late, all done'].records, { now: at(17, h, m), tz: TZ, lang: 'en' }), t = toldOf(homeOf(d), d); return t.moments.find((x) => x.key === 'training')!.past?.tip.length; };
    expect([tip(16), tip(17)]).toEqual([0, 1]);
  });
  it('with only old weigh-ins it says so, and never that there is no line yet', () => {
    const w = (...days: number[]) => { const d = readDay(days.map((x, i) => weigh(x, 82 + i * 0.1)), { now: at(17, 9), tz: TZ, lang: 'en' }); return (toldOf(homeOf(d), d).widgets.weight as TrendTold).say!.replace(/\u00a0/g, ' '); }, old = Array.from({ length: 14 }, (_, i) => -20 - i * 2);
    expect(w(...old)).toBe('No weigh-ins in the last four weeks.'); expect(w(...old, 16)).toBe('Too few weigh-ins lately to see your pace.'); expect(w(16)).toContain('Weigh in again');
  });
});
