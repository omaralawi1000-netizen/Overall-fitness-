import { describe, expect, it } from 'vitest';
import { buildFacts, renderFacts, sheetNumbers, withheldNumbers } from '../../src/coach/facts';
import { factsFor } from '../../src/coach/coach';
import type { AnyRecord } from '../../src/engine/model';

const TZ = 'Europe/Copenhagen';
const NOW = Date.parse('2026-11-03T15:00:00+01:00');
const at = (day: string, hh = '12') => Date.parse(`${day}T${hh}:00:00+01:00`);
let n = 0;
const env = (kind: string, day: string, extra: Record<string, unknown>, hh = '12') =>
  ({ id: `${kind}${n++}`, kind, v: 1, at: at(day, hh), tz: TZ, day, source: 'tap', createdAt: 0, updatedAt: 0, rev: 1, stamp: 's', ...extra }) as unknown as AnyRecord;
const settings = (targets: Record<string, number>) => env('settings', '2026-10-01', { language: 'en', dayStartHour: 0, weekStart: 1, units: {}, restDefaultSec: 120, targets });
const food = (day: string, kcal: number, protein?: number) => env('food', day, { name: 'x', meal: 'lunch', dataSource: 'reference', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { kcal, ...(protein !== undefined ? { protein } : {}) } });
const complete = (day: string) => ({ ...env('dayNote', day, { foodComplete: true }), id: `day:${day}` }) as AnyRecord;
const weigh = (day: string, kg: number, hh = '07') => env('bodyweight', day, { kg }, hh);
/** the low-food finding's text, or '' when there is none (it moved from the trust notes to the findings on 22 Nov) */
const low = (s: ReturnType<typeof buildFacts>) => s.findings.find((f) => f.id === 'low-food-log')?.text ?? '';
const r1 = (x: number) => Math.round(x * 10) / 10;
const days = (from: string, count: number) => Array.from({ length: count }, (_, i) => { const d = new Date(Date.parse(`${from}T00:00:00Z`) + i * 86400000); return d.toISOString().slice(0, 10); });

describe('the fact sheet', () => {
  it('reads an explicitly tapped legacy meal as an estimate and keeps an ordinary similarly named food intact', () => {
    const day = '2026-11-03';
    const entry = env('food', day, { name: 'meal:lunch', dataSource: 'quick', meal: 'other', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0 } });
    const old = { ...entry, id: 'pmm4abclunch' };
    const custom = { ...entry, id: 'custom-lunch' };
    const s = buildFacts([old, custom, complete(day)], { now: NOW, tz: TZ });
    expect(s.today.entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: old.id, name: 'Chicken, rice and salad', protein: 45, kcal: 700 }),
      expect.objectContaining({ id: custom.id, name: 'meal:lunch', protein: 0, kcal: 0 }),
    ]));
    expect(s.today.food.find(f => f.id === 'today.protein')).toMatchObject({ value: 45, confidence: 'estimate' });
  });
  it('missing is never zero: no food today means no food fact, not 0', () => {
    const s = buildFacts([settings({ kcal: 2500 })], { now: NOW, tz: TZ });
    expect(s.today.food).toEqual([]);
    expect(s.today.left).toEqual([]);
    expect(s.food28.facts).toEqual([]);
    expect(sheetNumbers(s)).toEqual([2500, 0, 0, 0, 0, 0, 0, 0, 0, 0]); // the target, then counts that really are zero (days logged, sessions)
    expect(s.trust.join(' ')).toContain('Food was logged on 0 of the last 28 days');
  });

  it("today's food is 'logged so far' until the day is marked complete", () => {
    const s = buildFacts([settings({ kcal: 2500, protein: 180 }), food('2026-11-03', 1316, 131)], { now: NOW, tz: TZ });
    expect(s.today.food.find((f) => f.id === 'today.kcal')).toMatchObject({ value: 1316, confidence: 'partial' });
    expect(s.today.left.find((f) => f.id === 'today.kcalLeft')?.value).toBe(1184);
    expect(s.today.left.find((f) => f.id === 'today.proteinLeft')?.value).toBe(49);
    expect(s.trust.join(' ')).toContain('logged so far');
  });

  it('averages use complete days; a plain average of logged days is labelled partial (logged food is not all food)', () => {
    const recs: AnyRecord[] = [settings({ kcal: 2500 })];
    for (const d of days('2026-10-20', 9)) recs.push(food(d, 850));
    const s = buildFacts(recs, { now: NOW, tz: TZ });
    expect(s.food28.facts.find((f) => f.id === 'food28.kcalAvgComplete')).toBeUndefined();
    expect(s.food28.facts.find((f) => f.id === 'food28.kcalAvgLogged')).toMatchObject({ value: 850, confidence: 'partial' });
    expect(s.food28).toMatchObject({ daysLogged: 9, daysComplete: 0 });
    // a very low partial average is flagged for one gentle question, never read as intake and stripped from the prompt
    expect(low(s)).toContain('coverage is partial');
    expect(renderFacts(s)).not.toContain('850');

    for (const d of days('2026-10-20', 3)) recs.push(complete(d));
    const s2 = buildFacts(recs, { now: NOW, tz: TZ });
    expect(s2.food28.facts.find((f) => f.id === 'food28.kcalAvgComplete')).toMatchObject({ value: 850, confidence: 'measured' });
    expect(low(s2)).not.toContain('coverage is partial');
  });

  it('a normal partial average gets no low-intake line; no target means the 1,200 kcal floor', () => {
    const ok: AnyRecord[] = [settings({ kcal: 2500 }), ...days('2026-10-20', 5).map((d) => food(d, 1800))];
    expect(low(buildFacts(ok, { now: NOW, tz: TZ }))).not.toContain('coverage is partial');
    const none: AnyRecord[] = [settings({}), ...days('2026-10-20', 5).map((d) => food(d, 900))];
    expect(low(buildFacts(none, { now: NOW, tz: TZ }))).toContain('coverage is partial');
    expect(renderFacts(buildFacts(none, { now: NOW, tz: TZ }))).not.toContain('900');
    const two: AnyRecord[] = [settings({}), ...days('2026-10-20', 2).map((d) => food(d, 400))];
    expect(low(buildFacts(two, { now: NOW, tz: TZ }))).not.toContain('coverage is partial');
    // one day with calories and two with protein only is one day of evidence, not three (Codex, PR #96)
    const oneKcal: AnyRecord[] = [settings({}), food('2026-10-20', 400), env('food', '2026-10-21', { name: 'x', meal: 'lunch', dataSource: 'reference', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { protein: 30 } }), env('food', '2026-10-22', { name: 'x', meal: 'lunch', dataSource: 'reference', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { protein: 30 } })];
    expect(low(buildFacts(oneKcal, { now: NOW, tz: TZ }))).not.toContain('coverage is partial');
  });

  it('a complete day where some food has no protein value: its protein is partial, kcal still measured (Codex, PR #73)', () => {
    const recs: AnyRecord[] = [settings({ kcal: 2500, protein: 180 }), food('2026-11-03', 800, 60), food('2026-11-03', 700), complete('2026-11-03')];
    for (const d of days('2026-10-20', 3)) recs.push(food(d, 2000, 150), food(d, 400), complete(d));
    const s = buildFacts(recs, { now: NOW, tz: TZ });
    expect(s.today.food.find((f) => f.id === 'today.kcal')).toMatchObject({ value: 1500, confidence: 'measured' });
    expect(s.today.food.find((f) => f.id === 'today.protein')).toMatchObject({ value: 60, confidence: 'partial', note: 'some foods today have no protein value' });
    expect(s.food28.facts.find((f) => f.id === 'food28.kcalAvgComplete')).toBeDefined();
    expect(s.food28.facts.find((f) => f.id === 'food28.proteinAvgComplete')).toBeUndefined();
  });

  it('estimated food keeps its label: a complete day of estimates is an estimate, not a measurement (Codex, PR #73)', () => {
    const guess = (day: string, kcal: number) => ({ ...(food(day, kcal) as object), estimated: true }) as AnyRecord;
    const recs: AnyRecord[] = [settings({ kcal: 2500 }), guess('2026-11-03', 800), complete('2026-11-03')];
    for (const d of days('2026-10-20', 3)) recs.push(food(d, 2000), complete(d));
    recs.push(guess('2026-10-20', 300));
    const s = buildFacts(recs, { now: NOW, tz: TZ });
    expect(s.today.food.find((f) => f.id === 'today.kcal')).toMatchObject({ value: 800, confidence: 'estimate', note: 'includes estimated foods' });
    expect(s.today.left.find((f) => f.id === 'today.kcalLeft')).toMatchObject({ value: 1700, confidence: 'estimate' });
    expect(s.food28.facts.find((f) => f.id === 'food28.kcalAvgComplete')).toMatchObject({ value: 2100, confidence: 'estimate', note: 'average of 3 complete days, 1 with estimated foods' });
    expect(renderFacts(s)).toContain('today.kcal: 800 kcal (estimate)');
  });

  it('counts the days the protein target was hit (the protein-250 answer)', () => {
    const recs: AnyRecord[] = [settings({ protein: 215 })];
    days('2026-10-06', 28).forEach((d, i) => recs.push(food(d, 2500, i < 13 ? 220 : 180)));
    const s = buildFacts(recs, { now: NOW, tz: TZ });
    expect(s.food28.facts.find((f) => f.id === 'food28.proteinTargetDays')).toMatchObject({ value: 13, unit: 'of 28 logged days' });
  });

  it('a weight trend needs 6 weigh-ins over 14 days, and odd weigh-ins are flagged and left out', () => {
    const few = buildFacts([weigh('2026-11-01', 86), weigh('2026-11-02', 85.8)], { now: NOW, tz: TZ });
    expect(few.weight.trend).toBeUndefined();
    expect(few.trust.join(' ')).toContain('No weight trend yet');

    const recs: AnyRecord[] = days('2026-10-14', 20).map((d, i) => weigh(d, 88 - i * 0.1));
    recs.push(weigh('2026-11-03', 86.0, '07'), weigh('2026-11-03', 88.4, '08'));
    const s = buildFacts(recs, { now: NOW, tz: TZ });
    expect(s.weight.trend).toMatchObject({ value: -0.7, unit: 'kg/week' });
    expect(s.weight.latest?.value).toBe(86);
    expect(s.weight.odd).toEqual([expect.objectContaining({ kg: 88.4, day: '2026-11-03' })]);
    expect(s.trust.join(' ')).toContain('88.4 kg on 2026-11-03');
  });

  it('selects the latest plausible same-day measurement among outliers, independent of input order', () => {
    const day = '2026-11-03';
    const history = [weigh('2026-11-01', 80), weigh('2026-11-02', 80)];
    const readings = [weigh(day, 80.4, '09'), weigh(day, 130, '08'), weigh(day, 80, '07'), weigh(day, 81, '22')];
    const s = buildFacts([...readings, ...history], { now: NOW, tz: TZ });
    expect(s.weight.latest?.value).toBe(80.4);
    expect(s.today.weighIn?.value).toBe(80.4);
    expect(s.weight.odd.map(w => w.kg)).toEqual([130]);
    const edge = buildFacts([...history, weigh(day, 83, '07'), weigh(day, 84, '08')], { now: NOW, tz: TZ });
    expect(edge.weight.latest?.value).toBe(83);
    expect(edge.weight.odd.map(w => w.kg)).toEqual([84]);
  });

  it('dates the latest weigh-in by its actual moment across a date-line change and keeps today separate', () => {
    // At 16Z Tokyo is already Nov 3. Two hours later in Honolulu it is still Nov 2.
    const early = env('bodyweight', '2026-11-03', { kg: 80.4, at: Date.parse('2026-11-02T16:00Z'), tz: 'Asia/Tokyo' });
    const later = env('bodyweight', '2026-11-02', { kg: 80.6, at: Date.parse('2026-11-02T18:00Z'), tz: 'Pacific/Honolulu' });
    const s = buildFacts([early, later], { now: NOW, tz: TZ });
    expect(s.weight.latest).toMatchObject({ value: 80.6, note: 'weighed 2026-11-02 at 08:00 (Pacific/Honolulu)' });
    expect(s.weight.latestDay).toBe('2026-11-02');
    expect(s.today.weighIn?.value).toBe(80.4);
  });

  it('a single typo weigh-in far from recent weight is odd, never the latest weight or the trend (Codex, PR #73)', () => {
    const recs: AnyRecord[] = [...days('2026-10-13', 20).map((d) => weigh(d, 80)), weigh('2026-11-02', 180)];
    const s = buildFacts(recs, { now: NOW, tz: TZ });
    expect(s.weight.latest?.value).toBe(80);
    expect(s.weight.trend?.value).toBe(0);
    expect(s.weight.odd).toEqual([expect.objectContaining({ kg: 180 })]);
    // two typos on one day: the closer one is no more plausible than the other (Codex, PR #73)
    const two = buildFacts([...days('2026-10-13', 20).map((d) => weigh(d, 80)), weigh('2026-11-02', 180, '07'), weigh('2026-11-02', 182, '08')], { now: NOW, tz: TZ });
    expect(two.weight.latest?.value).toBe(80);
    expect(two.weight.odd.map((w) => w.kg)).toEqual([180, 182]);
    // a real 2 kg drop after a hard week is kept
    expect(buildFacts([...days('2026-10-13', 20).map((d) => weigh(d, 80)), weigh('2026-11-02', 78)], { now: NOW, tz: TZ }).weight.latest?.value).toBe(78);
  });

  it('withholds an impossible maintenance estimate and targets below the existing intake floor', () => {
    const sheet = (gainPerDay: number) => buildFacts(days('2026-10-10', 19).flatMap((d, i) =>
      [food(d, 1700), complete(d), weigh(d, 72 + gainPerDay * i)]), { now: NOW, tz: TZ });
    const implausible = sheet(0.3);
    expect(implausible.weight.trend?.value).toBeCloseTo(2.1);
    expect(implausible.food28.facts.some((f) => /maintenanceKcal|kcalFor/.test(f.id))).toBe(false);
    expect(implausible.trust.join(' ')).toContain('do not support a maintenance estimate');
    const flat = sheet(0);
    expect(flat.food28.facts.find((f) => f.id === 'food28.maintenanceKcal')?.value).toBe(1700);
    expect(flat.food28.facts.filter((f) => f.id.includes('kcalFor')).map((f) => f.id)).toEqual(['food28.kcalForGain250g']);
  });

  it('two weigh-ins far apart with no history: neither is trusted', () => {
    const s = buildFacts([weigh('2026-11-03', 86.0, '07'), weigh('2026-11-03', 88.4, '08')], { now: NOW, tz: TZ });
    expect(s.weight.latest).toBeUndefined();
    expect(s.weight.odd).toHaveLength(2);
  });

  it('ended memory is never current (the healed shoulder)', () => {
    const mem = (text: string, until?: string) => env('memory', '2026-10-01', { text, topic: 'health', scope: until ? 'oneOff' : 'standing', validFrom: '2026-10-01', lastSeen: 0, origin: 'said', ...(until ? { validUntil: until } : {}) });
    const s = buildFacts([mem('left shoulder sore', '2026-10-20'), mem('takes sets to failure')], { now: NOW, tz: TZ });
    expect(s.memory.map((m) => m.text)).toEqual(['takes sets to failure']);
    expect(s.ended).toEqual([expect.objectContaining({ text: 'left shoulder sore', endedOn: '2026-10-20' })]);
    const text = renderFacts(s);
    expect(text).toMatch(/ENDED \(past, not current\):\n- memory\d+ left shoulder sore \(ended 2026-10-20\)/);
    // every card shows its id, so a "forget that" can name the card (Codex, PR #73)
    expect(text).toContain(`- ${s.memory[0].id} [health] takes sets to failure`);
  });

  it('a weight goal already reached says so (the stale "cutting" goal)', () => {
    const goal = env('memory', '2026-09-01', { text: 'cut to 83 kg', topic: 'goal', scope: 'standing', validFrom: '2026-09-01', lastSeen: 0, origin: 'said', goal: { metric: 'weight', target: 83, by: '2027-02-28', startDate: '2026-09-01', start: 88 } });
    const recs: AnyRecord[] = [goal, ...days('2026-10-10', 20).map((d) => weigh(d, 82.8))];
    expect(buildFacts(recs, { now: NOW, tz: TZ }).goals[0].status).toBe('reached');
  });

  it('an ended or not-yet-started goal is not a current goal (Codex, PR #73)', () => {
    const g = (validFrom: string, validUntil?: string) => env('memory', '2026-09-01', { text: 'cut to 83 kg', topic: 'goal', scope: 'standing', validFrom, lastSeen: 0, origin: 'said', ...(validUntil ? { validUntil } : {}), goal: { metric: 'weight', target: 83, by: '2027-02-28', startDate: '2026-09-01', start: 88 } });
    expect(buildFacts([g('2026-09-01', '2026-10-01')], { now: NOW, tz: TZ }).goals).toEqual([]);
    expect(buildFacts([g('2026-12-01')], { now: NOW, tz: TZ }).goals).toEqual([]);
    expect(buildFacts([g('2026-09-01', '2026-11-03')], { now: NOW, tz: TZ }).goals).toHaveLength(1);
  });

  it('a cut with no start weight takes its direction from the weigh-ins near its start, so going past the target is reached (Codex, PR #73)', () => {
    const goal = env('memory', '2026-10-06', { text: 'cut to 83 kg', topic: 'goal', scope: 'standing', validFrom: '2026-10-06', lastSeen: 0, origin: 'said', goal: { metric: 'weight', target: 83, by: '2027-02-28', startDate: '2026-10-06' } });
    const recs: AnyRecord[] = [goal, ...days('2026-10-06', 28).map((d, i) => weigh(d, r1(84.5 - i * 0.07)))];
    expect(buildFacts(recs, { now: NOW, tz: TZ }).goals[0].status).toBe('reached');
    // no start weight and no weigh-in near the start date: the direction is unknown, so it can't be judged
    expect(buildFacts([goal, weigh('2026-11-02', 82.6)], { now: NOW, tz: TZ }).goals[0].status).toBe('cantJudge');
  });

  it('goal pace comes from the trend and the date, never guessed', () => {
    const goal = env('memory', '2026-09-01', { text: 'cut to 83 kg', topic: 'goal', scope: 'standing', validFrom: '2026-09-01', lastSeen: 0, origin: 'said', goal: { metric: 'weight', target: 83, by: '2027-02-28', startDate: '2026-09-01', start: 88 } });
    const recs: AnyRecord[] = [goal, ...days('2026-10-14', 21).map((d, i) => weigh(d, 88 - i * 0.1))];
    const g = buildFacts(recs, { now: NOW, tz: TZ }).goals[0];
    expect(g.status).toBe('ahead');
    expect(g.neededKgPerWeek).toBeLessThan(0);
    expect(buildFacts([goal], { now: NOW, tz: TZ }).goals[0].status).toBe('cantJudge');
    // a deadline that passed unreached is missed, with no made-up pace (Codex, PR #73)
    const late = env('memory', '2026-09-01', { text: 'cut to 75 kg', topic: 'goal', scope: 'standing', validFrom: '2026-09-01', lastSeen: 0, origin: 'said', goal: { metric: 'weight', target: 75, by: '2026-10-31', startDate: '2026-09-01', start: 84 } });
    const missed = buildFacts([late, ...days('2026-10-14', 21).map((d) => weigh(d, 80))], { now: NOW, tz: TZ }).goals[0];
    expect(missed).toMatchObject({ status: 'missed' });
    expect(missed.neededKgPerWeek).toBeUndefined();
  });

  it('judges a dated weight goal only from observations in its own time window', () => {
    const goal = env('memory', '2026-10-10', {
      text: 'Reach 80 kg by November', topic: 'goal', scope: 'standing', validFrom: '2026-10-10', lastSeen: 0,
      origin: 'said', goal: { metric: 'weight', target: 80, by: '2026-11-01', startDate: '2026-10-10', start: 85 },
    });
    const status = (...observations: AnyRecord[]) => buildFacts([goal, ...observations], { now: NOW, tz: TZ }).goals[0].status;
    expect(status(weigh('2026-10-14', 82))).toBe('cantJudge');
    expect(status(weigh('2026-10-09', 79), weigh('2026-11-02', 79))).toBe('cantJudge');
    expect(status(weigh('2026-11-01', 82), weigh('2026-11-02', 79))).toBe('missed');
    expect(status(weigh('2026-10-30', 79), weigh('2026-11-02', 82))).toBe('reached');
    expect(status(weigh('2026-11-01', 80))).toBe('reached');
  });

  it('a workout counts on the day it was done, and a discarded one not at all (Codex, PR #73)', () => {
    const session = (day: string, state: string, startedAt?: number) => env('session', day, { name: 'Push', state, ...(startedAt !== undefined ? { startedAt } : {}) });
    const s = buildFacts([session('2026-10-20', 'finished', at('2026-11-03', '09')), session('2026-11-03', 'discarded', at('2026-11-03', '10'))], { now: NOW, tz: TZ });
    expect(s.training.sessions7).toBe(1);
    expect(s.today.sessions).toEqual([{ name: 'Push', state: 'finished' }]);
  });

  it('render lists every number with its id, in the person\'s language', () => {
    const recs = [{ ...settings({ kcal: 3000 }), language: 'da' } as AnyRecord, food('2026-11-03', 1316)];
    const text = renderFacts(buildFacts(recs, { now: NOW, tz: TZ }));
    expect(text).toContain('- target.kcal: 3.000 kcal');
    expect(text).toContain('- today.kcal: 1.316 kcal (partial): logged so far');
  });
});

describe('the food-log question rides only on food answers (1 Dec: "Is that everything you eat?" after "skip legs for a month")', () => {
  const sheet = () => {
    const recs: AnyRecord[] = [settings({ kcal: 2500 })];
    for (const d of days('2026-10-20', 9)) recs.push(food(d, 850));
    return buildFacts(recs, { now: NOW, tz: TZ });
  };
  const person = (text: string) => [{ role: 'person' as const, text }];
  it('kept for food, eating, weight, energy and results, in both languages', () => {
    for (const t of ['Had pasta with chicken for dinner', 'had 2 eggs', 'log a protein shake', 'should I eat more?', 'why is my weight flat', 'I feel tired all the time', 'I am not seeing any results', 'hvad skal jeg spise før kamp?'])
      expect(low(factsFor(sheet(), person(t))), t).toContain('coverage is partial');
  });
  it('keeps logging gaps out of unsolicited notices while retaining other findings', () => {
    const s = sheet();
    const finding = s.findings[0];
    s.findings.push({ ...finding, id: 'sessions-dropping' }, { ...finding, id: 'week-load' });
    expect(factsFor(s, [{ role: 'person', text: '', notice: 'morning' }]).findings.map((f) => f.id)).toEqual(['week-load']);
  });
  it('left out on anything else; the figure is still withheld from the whole sheet', () => {
    const s = sheet();
    for (const t of ["I'm thinking of skipping legs for a month to focus on upper body", 'make me a training plan', 'kan jeg flytte torsdag?', 'add a leg day next week', 'I had knee pain during squats'])
      expect(low(factsFor(s, person(t))), t).toBe('');
    expect(withheldNumbers(s)).toEqual([850]);
  });
});

describe('two records of one practice', () => {
  const act = (id: string, hh: string, min: number, type: string, extra: Record<string, unknown> = {}) => ({ ...env('activity', '2026-11-03', { type, startAt: at('2026-11-03', hh), durationSec: min * 60, hcId: id, ...extra }, hh), id }) as unknown as AnyRecord;
  const facts = (rs: AnyRecord[]) => buildFacts([settings({}), ...rs], { now: NOW, tz: TZ });
  it('the watch’s two walks at the same time are one walk for the Coach too', () => {
    expect(facts([act('a', '10', 31, 'walk'), act('b', '10', 24, 'walk')]).training.activities7).toEqual({ walk: 1 });
    expect(facts([act('a', '10', 31, 'walk'), act('b', '12', 24, 'walk')]).training.activities7).toEqual({ walk: 2 });
  });
  it('and so is a wrestling practice he wrote that the watch saw without a name', () => {
    const f = facts([act('a', '10', 90, 'other'), act('b', '10', 80, 'wrestling', { hcId: undefined }), act('c', '10', 12, 'walk')]);
    expect(f.training.activities7).toEqual({ wrestling: 1 });
    expect(f.training.recordedActivities).toMatchObject([{ name: 'wrestling', minutes: 90 }]);
    expect(facts([act('a', '10', 90, 'other', { notSame: ['b'] }), act('b', '10', 80, 'wrestling', { hcId: undefined })]).training.activities7).toMatchObject({ wrestling: 1, other: 1 });
  });
});
