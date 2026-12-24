import { describe, expect, it } from 'vitest';
import { buildFacts, renderFacts, sheetNumbers } from '../../src/coach/facts';
import type { AnyRecord } from '../../src/engine/model';

const TZ = 'Europe/Copenhagen';
const NOW = Date.parse('2026-11-03T15:00:00+01:00'); // a Tuesday
const at = (day: string, hh = '12') => Date.parse(`${day}T${hh}:00:00+01:00`);
let n = 0;
const env = (kind: string, day: string, extra: Record<string, unknown>) =>
  ({ id: `${kind}${n++}`, kind, v: 1, at: at(day), tz: TZ, day, source: 'tap', createdAt: 0, updatedAt: 0, rev: 1, stamp: 's', ...extra }) as unknown as AnyRecord;

/** a finished session with one working set per [exercise, kg, reps] */
function session(day: string, sets: [string, number, number][], state = 'finished'): AnyRecord[] {
  const s = env('session', day, { name: 'Pull', state, startedAt: at(day, '17'), events: [], pausedMs: 0 });
  return [s, ...sets.flatMap(([ex, kg, reps], i) => {
    const slot = env('slot', day, { sessionId: s.id, exerciseId: ex, order: i });
    return [slot, env('set', day, { sessionId: s.id, slotId: slot.id, order: 0, type: 'working', done: { kg, reps, at: at(day, '17') } })];
  })];
}

const plan = (extra: Record<string, unknown>) => [
  ...['Push', 'Pull'].map((name) => ({ ...env('routine', '2026-10-01', { name, items: [] }), id: name.toLowerCase() })),
  { ...env('plan', '2026-10-01', { mode: 'weekly', weekly: { 3: 'pull', 5: 'push' }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 2: ['wrestling'] }, ...extra }), id: 'plan' },
] as AnyRecord[];

describe('the plan on the sheet', () => {
  const sheet = (records: AnyRecord[]) => renderFacts(buildFacts(records, { now: NOW, tz: TZ }));
  it('a break: nothing planned in it, and it is not a gap', () => {
    const s = sheet(plan({ pauses: [{ id: 'z', from: '2026-11-02', to: '2026-11-05', reason: 'sick' }] }));
    expect(s).toContain('on a break from the plan (sick): 2026-11-02 to 2026-11-05');
    expect(s).not.toContain('Wednesday 2026-11-04: Pull');
    expect(s).toContain('Friday 2026-11-06: Push');
  });
  it('wrestling moved to Wednesday this week, and a second workout on Friday', () => {
    const s = sheet(plan({ sportOff: [{ date: '2026-11-03', type: 'wrestling' }], extras: [{ id: 'x', date: '2026-11-04', activity: 'wrestling', originDate: '2026-11-03' }, { id: 'y', date: '2026-11-06', routineId: 'pull' }] }));
    expect(s).toMatch(/PLAN: today nothing\n- tomorrow, Wednesday 2026-11-04: .*wrestling/);
    expect(s).toContain('Friday 2026-11-06: Push; Pull');
    expect(sheet(plan({}))).toMatch(/PLAN: today wrestling\n/);
  });
  it('a flexible rotation moves on by itself', () => {
    const p = plan({ mode: 'rotation', rotation: { order: ['push', 'pull'], pointer: 0, perWeek: 3 } });
    expect(sheet(p)).toContain('next is Push');
    const [s] = session('2026-11-02', []);
    expect(sheet([...p, { ...s, routineId: 'push', endedAt: at('2026-11-02', '18') } as AnyRecord])).toContain('next is Pull');
    // the one just done today is never "next"
    const [t] = session('2026-11-03', []);
    expect(sheet([...p, { ...t, startedAt: at('2026-11-03', '13'), routineId: 'push', endedAt: at('2026-11-03', '14') } as AnyRecord])).toContain('next is Pull');
  });
  it('a rotation with a workout set on a date, and one made for a day alone', () => {
    const p = plan({ mode: 'rotation', rotation: { order: ['push', 'pull'], pointer: 0, perWeek: 3 }, overrides: [{ date: '2026-11-04', routineId: 'pull' }] });
    expect(sheet(p)).toContain('Wednesday 2026-11-04: Pull');
    const one = { ...env('routine', '2026-11-01', { name: 'Short one', items: [], oneOff: '2026-11-05' }), id: 'one' } as AnyRecord;
    expect(sheet([...plan({}), one])).toContain('Thursday 2026-11-05: Short one');
    expect(sheet([one])).toContain('Thursday 2026-11-05: Short one');
  });
  it('wrestling in a break loads nothing', () => {
    const f = buildFacts(plan({ pauses: [{ id: 'z', from: '2026-11-03', to: '2026-11-03' }] }), { now: NOW, tz: TZ });
    expect(f.training.plan.sportOn).toEqual({ '2026-11-03': [] });
    expect(renderFacts(f)).toContain('PLAN: today nothing');
  });
  it('a workout put on a day whose own is off is there', () => {
    expect(sheet(plan({ overrides: [{ date: '2026-11-04', routineId: 'push', originDate: '2026-11-06' }], cleared: ['2026-11-04', '2026-11-06'] }))).toContain('Wednesday 2026-11-04: Push');
  });
});

describe('the plan day by day', () => {
  it('names the sport of each day with when they usually do it, so no wrestling day is called free', () => {
    const practice = (day: string, h: string) => env('activity', day, { type: 'wrestling', startAt: Date.parse(`${day}T${h}:00+01:00`), durationSec: 5400 });
    const s = renderFacts(buildFacts([...plan({}), practice('2026-10-27', '19:00'), practice('2026-10-29', '19:00'), practice('2026-10-31', '19:10')], { now: NOW, tz: TZ }));
    expect(s).toContain('PLAN: today wrestling, usually 19:00, about 90 min');
    expect(s).toMatch(/- tomorrow, Wednesday 2026-11-04: /);
    // a time set in the plan stands over the habit
    expect(renderFacts(buildFacts([...plan({ sportTimes: { 2: { wrestling: '18:30' } } }), practice('2026-10-27', '19:00'), practice('2026-10-29', '19:00'), practice('2026-10-31', '19:10')], { now: NOW, tz: TZ }))).toContain('PLAN: today wrestling, 18:30, about 90 min');
  });
});

describe('training facts', () => {
  it('remembers performed sets from an unfinished workout without counting it as finished', () => {
    const sheet = buildFacts(session('2026-11-02', [['bench-press', 73.5, 9]], 'abandoned'), { now: NOW, tz: TZ });
    expect(renderFacts(sheet)).toMatch(/unfinished workout.*73.5 kg 9 reps/);
    expect(sheet.training.recordedSessions).toEqual([]);
    expect(sheet.training.lifts).toEqual([]);
  });

  it('shows assistance as assistance and keeps it out of loaded-weight prescriptions', () => {
    const rs = [...session('2026-10-20', [['assisted-pull-up', 40, 8]]), ...session('2026-10-27', [['assisted-pull-up', 30, 8]])];
    const s = buildFacts(rs, { now: NOW, tz: TZ });
    expect(s.training.lifts).toEqual([]);
    expect(renderFacts(s)).toMatch(/8 reps with 40 kg assistance.*8 reps with 30 kg assistance/);
    const loaded = buildFacts([...session('2026-10-20', [['bench-press', 40, 8]]), ...session('2026-10-27', [['bench-press', 30, 8]])], { now: NOW, tz: TZ });
    expect(loaded.training.lifts[0].status).toBe('down');
    expect(loaded.training.assistedLifts).toEqual([]);
  });

  it('a stuck lift is counted by code: same best set N sessions in a row, while another lift goes up', () => {
    const rs = [
      ...session('2026-10-13', [['barbell-row', 70, 8], ['bench-press', 80, 6]]),
      ...session('2026-10-20', [['barbell-row', 70, 8], ['bench-press', 82.5, 6]]),
      ...session('2026-10-27', [['barbell-row', 70, 8], ['bench-press', 85, 5]]),
      ...session('2026-11-02', [['barbell-row', 70, 8], ['bench-press', 85, 6]]),
      ...session('2026-11-01', [['barbell-row', 100, 8]], 'discarded'),
    ];
    const s = buildFacts(rs, { now: NOW, tz: TZ });
    const row = s.training.lifts.find((l) => /row/i.test(l.exercise))!;
    expect(row).toMatchObject({ status: 'flat', sameInARow: 4 });
    expect(row.best.map((b) => b.kg)).toEqual([70, 70, 70, 70]);
    expect(s.training.lifts.find((l) => /bench/i.test(l.exercise))!.status).toBe('up');
    expect(s.training.weeks).toEqual([1, 1, 1, 1]);
    expect(renderFacts(s)).toMatch(/row[^\n]*70×8[^\n]*flat; same best set 4 sessions in a row/i);
    expect(sheetNumbers(s)).toContain(4);
    // the weight the next workout opens with stands beside every lift: without it "what do I bench today?" got 95 while Home said 96 (24 Dec)
    expect(renderFacts(s)).toMatch(/row[^\n]*next 72\.5 kg × 6 \(stuck, so a step heavier for fewer reps\)/i); expect(renderFacts(s)).toMatch(/bench[^\n]*next 85 kg × 7(?: |\n|$)/i);
    expect(renderFacts(buildFacts(rs, { now: NOW + 40 * 86_400_000, tz: TZ }))).toMatch(/lighter, back after a break/);
  });

  it("today's plan and the next week come from the weekly plan, overrides and cleared days", () => {
    const rs = [
      env('routine', '2026-10-01', { name: 'Full body A', items: [] }),
      env('routine', '2026-10-01', { name: 'Full body B', items: [] }),
    ];
    const [a, b] = rs;
    rs.push(env('plan', '2026-10-01', { mode: 'weekly', weekly: { 2: a.id, 4: b.id }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [{ date: '2026-11-08', routineId: a.id }], cleared: ['2026-11-05'], activities: { 1: ['wrestling'], 3: ['wrestling'] } }));
    const s = buildFacts(rs, { now: NOW, tz: TZ });
    expect(s.training.plan.today).toBe('Full body A');
    expect(s.training.plan.next).toEqual([{ day: '2026-11-08 (Sunday)', routine: 'Full body A' }, { day: '2026-11-10 (Tuesday)', routine: 'Full body A' }]);
    expect(s.training.plan.sportDays).toEqual({ Monday: ['wrestling'], Wednesday: ['wrestling'] });
    expect(renderFacts(s)).toMatch(/PLAN: today Full body A/);
    // the rest of next week too (gate o05: on a Tuesday, "exam week next week" showed only its first days)
    expect(renderFacts(s)).toMatch(/- later, to the end of next week: Wednesday 2026-11-11 wrestling, Thursday 2026-11-12 Full body B/);
    // from a Sunday the next 7 days already end next week, so nothing is added
    expect(renderFacts(buildFacts(rs, { now: Date.parse('2026-11-08T15:00:00+01:00'), tz: TZ }))).not.toContain('later, to the end');
  });

  it('keeps logged, skipped and pending sets separate in each open workout, including out-of-order work', () => {
    const [active, slot, saved] = session('2026-11-03', [['barbell-row', 70, 8]], 'active');
    const workout = { ...active, startedAt: NOW - 3600000 };
    const plan = { kg: 55, reps: 12 };
    const pending = env('set', '2026-11-03', { sessionId: active.id, slotId: slot.id, order: 0, type: 'warmup', planned: plan });
    const logged = { ...saved, order: 1, planned: plan, done: { at: NOW - 60000, kg: 64, reps: 7, rir: 2 } } as AnyRecord;
    const skipped = { ...pending, id: 'skipped', order: 2, skipped: true } as AnyRecord;
    const paused = env('session', '2026-11-02', { name: 'Unfinished legs', startedAt: at('2026-11-02'), state: 'paused' });
    const fact = (rs: AnyRecord[]) => buildFacts(rs, { now: NOW, tz: TZ });
    const before = renderFacts(fact([workout, slot, pending, skipped, paused]));
    const after = fact([logged, skipped, slot, workout, paused, pending]);
    const text = renderFacts(after);
    expect(before).not.toContain('64 kg');
    expect(text).toContain('OPEN WORKOUT: Pull, started 2026-11-03, recorded state active');
    expect(text).toContain('OPEN WORKOUT: Unfinished legs, started 2026-11-02, recorded state paused');
    // the set they are on and the one after it, by the app's own order (24 Dec: overhead press was named after the first bench set)
    expect(before).toContain('- they are on warm-up 1 of Barbell Row: a set they tell you now is that one, and what comes next is the end of the workout');
    // numbered as the workout screen numbers them: warm-ups among warm-ups, working sets 1, 2, 3 (Codex, 13 Dec)
    expect(text).toMatch(/Barbell Row.*#1 warmup pending \(55 kg, 12 reps\); #1 working logged \(64 kg, 7 reps, 2 RIR\); #2 warmup skipped/i);
    expect(sheetNumbers(after)).toEqual(expect.arrayContaining([64, 55, 7, 12, 2]));
  });

  it('labels recorded training by date and leaves empty windows unknown', () => {
    const empty = renderFacts(buildFacts([], { now: NOW, tz: TZ }));
    expect(empty).toContain('A blank date means training is unknown');
    expect(empty).not.toContain('sessions missed');
    const saved = buildFacts(session('2026-11-02', [['bench-press', 80, 8]]), { now: NOW, tz: TZ });
    expect(saved.training.lifts[0]).toMatchObject({ status: 'baseline', best: [{ kg: 80, reps: 8 }] });
    expect(saved.training.recordedSessions).toEqual([{ day: '2026-11-02', name: 'Pull' }]);
    expect(renderFacts(saved)).toContain('2026-11-02 Pull');
  });

  it('returns all actually performed sets of the requested lift from its last session, including warm-ups and repeat sets', () => {
    const [s, lift, first] = session('2026-10-19', [['bench-press', 82.5, 6]]);
    const set = (id: string, order: number, kg: number, reps: number) =>
      ({ ...first, id, order, done: { kg, reps, at: at('2026-10-19', '17') } } as AnyRecord);
    const logs = [s, lift, { ...set('warmup', 0, 40, 4), type: 'warmup' } as AnyRecord, set('last', 3, 82.5, 5),
      set('first', 1, 82.5, 6), set('middle', 2, 82.5, 6),
      { ...set('undone', 4, 90, 8), done: undefined, planned: { kg: 90, reps: 8 } } as AnyRecord,
      ...session('2026-11-02', [['barbell-row', 70, 8]])];
    const sheet = buildFacts(logs, { now: NOW, tz: TZ });
    const details = /LAST LOGGED SETS: Barbell Bench Press on 2026-10-19, 4 performed in workout order: warm-up 40 kg 4 reps \/ 82.5 kg 6 reps \/ 82.5 kg 6 reps \/ 82.5 kg 5 reps/;
    expect(renderFacts(sheet, 'What were my last bench sets?')).toMatch(details);
    expect(renderFacts(sheet, 'Hvad løftede jeg sidst i bænkpres?')).toMatch(details);
    expect(renderFacts(sheet, 'How did my last workout go?')).toContain('LAST LOGGED SETS: Barbell Row');
    expect(renderFacts(sheet, 'How much protein in eggs?')).not.toContain('LAST LOGGED SETS');
  });

  it('two sessions on one day keep the order they happened in, whatever the record order (Codex, PR #81)', () => {
    const am = env('session', '2026-11-02', { name: 'AM', state: 'finished', startedAt: at('2026-11-02', '08'), events: [], pausedMs: 0 });
    const pm = env('session', '2026-11-02', { name: 'PM', state: 'finished', startedAt: at('2026-11-02', '18'), events: [], pausedMs: 0 });
    const sets = (s: AnyRecord, kg: number) => { const slot = env('slot', '2026-11-02', { sessionId: s.id, exerciseId: 'bench-press', order: 0 }); return [slot, env('set', '2026-11-02', { sessionId: s.id, slotId: slot.id, order: 0, type: 'working', done: { kg, reps: 8, at: at('2026-11-02', '19') } })]; };
    const rs = [am, ...sets(am, 80), pm, ...sets(pm, 90)];
    for (const order of [rs, [...rs].reverse()]) expect(buildFacts(order, { now: NOW, tz: TZ }).training.lifts[0].status).toBe('up');
  });

  it('a steady best set can hide rep gains across the remaining working sets', () => {
    const dates = ['2026-10-12', '2026-10-17', '2026-10-22', '2026-10-27', '2026-11-02'];
    const series = (improve: boolean) => dates.flatMap((day, i) => {
      const [s, slot, top] = session(day, [['bench-press', 80, 8]]);
      return [s, slot, top, env('set', day, { sessionId: s.id, slotId: slot.id, order: 1, type: 'working', done: { kg: 60, reps: improve ? 6 + i : 6, at: at(day, '17') } })];
    });
    const up = buildFacts(series(true), { now: NOW, tz: TZ });
    expect(up.training.lifts[0]).toMatchObject({ status: 'up', sameInARow: 5, otherSetGain: { kg: 60, fromReps: 6, toReps: 10 } });
    expect(renderFacts(up)).toContain('another working set improved at 60 kg from 6 to 10 reps');
    expect(up.findings.map((f) => f.id)).not.toContain('stalled-lifts');
    const flat = buildFacts(series(false), { now: NOW, tz: TZ });
    expect(flat.findings.map((f) => f.id)).toContain('stalled-lifts');
  });

  it('exposes dated sport duration and intensity and dates a stale step count', () => {
    const d = '2026-11-02';
    const measured = env('healthDay', d, { steps: 5231 });
    const run = (durationSec: number, intensity: number) => env('activity', d, { type: 'run', durationSec, intensity });
    for (const [activity, expected] of [[run(1200, 1), '20 min, recorded intensity easy'], [run(5400, 2), '90 min, recorded intensity hard']] as const) {
      const snap = buildFacts([activity, measured], { now: NOW, tz: TZ });
      const text = renderFacts(snap);
      expect(text).toContain(`2026-11-02 run ${expected}`);
      expect(text).toContain('5231 as logged on 2026-11-02; wear time unknown');
      expect(snap.training.latestSteps?.day).not.toBe(snap.now.day);
    }
    const zero = buildFacts([env('healthDay', '2026-11-03', { steps: 0 })], { now: NOW, tz: TZ });
    expect(zero.training.latestSteps).toEqual({ day: '2026-11-03', steps: 0 });
    expect(buildFacts([], { now: NOW, tz: TZ }).training.latestSteps).toBeUndefined();
  });

  it('deduplicates overlapping watch/manual sleep, includes a separate nap, and withholds conflicting durations', () => {
    const day = '2026-11-03';
    const start = at(day, '01'), end = at(day, '07');
    const watch = env('healthDay', day, { sleepStart: start, sleepEnd: end, sleepMin: 360 });
    const manual = (from: number, to: number, minutes?: number) => env('sleep', day, { start: from, end: to, minutes });
    const sheet = (...entries: AnyRecord[]) => buildFacts(entries, { now: NOW, tz: TZ });
    expect(sheet(watch, manual(start, end)).training.latestSleep?.hours).toBe(6);
    const nap = sheet(watch, manual(end + 3600000, end + 2 * 3600000));
    expect(nap.training.latestSleep?.hours).toBe(7);
    expect(renderFacts(nap)).toContain('2026-11-03 total 7 h');
    expect(renderFacts(nap)).toContain('01:00–07:00 (6 h) + 08:00–09:00 (1 h)');
    expect(renderFacts(nap)).not.toContain('latest night');
    expect(sheet(env('healthDay', day, { sleepMin: 405 })).training.latestSleep?.hours).toBe(6.8);
    const conflict = sheet(watch, manual(start, end, 300));
    expect(conflict.training.latestSleep).toBeUndefined();
    expect(renderFacts(conflict)).toContain('Conflicting overlapping sleep records on 2026-11-03');
  });

  it('shows conflicting night totals and dated recovery readings without assigning a readiness score', () => {
    const day = '2026-11-02';
    const snap = buildFacts([
      env('healthDay', day, { sleepMin: 60, hrv: 43, restHr: 57 }),
      env('sleep', day, { start: at(day, '08') - 7.5 * 3600000, end: at(day, '08') }),
    ], { now: NOW, tz: TZ });
    expect(snap.training.latestSleep).toBeUndefined();
    const text = renderFacts(snap, 'What was my resting heart rate, HRV and sleep?');
    expect(text).toContain('57 bpm on 2026-11-02');
    expect(text).toContain('43 ms on 2026-11-02');
    expect(text).toContain('timed periods record 7.5 h, daily summary reports 1 h');
    expect(renderFacts(snap, 'What is my protein target?')).not.toContain('57 bpm');
  });

  it('compares dated averages for adjacent weeks and preserves unknown coverage', () => {
    const week = (from: string, count: number, hours: number) => Array.from({ length: count }, (_, i) => {
      const day = new Date(Date.parse(from + 'T12:00:00Z') + i * 86400000).toISOString().slice(0, 10);
      return env('sleep', day, { start: at(day, '07') - hours * 3600000, end: at(day, '07') });
    });
    const current = week('2026-10-28', 7, 7.5), prior = week('2026-10-21', 7, 6);
    const full = buildFacts([...current, ...prior], { now: NOW, tz: TZ });
    expect(full.training.sleepComparison).toMatchObject({ priorDays: 7, priorAvgHours: 6, changeHours: 1.5 });
    expect(renderFacts(full, 'Has my sleep improved?')).toMatch(/2026-10-21 to 2026-10-27, 7\/7 days logged, average 6 h.*2026-10-28 to 2026-11-03, 7\/7 days logged, average 7.5 h/);
    const partial = buildFacts([...current, ...prior.slice(0, 3)], { now: NOW, tz: TZ });
    expect(renderFacts(partial)).toContain('3/7 days logged');
    const sparse = buildFacts([...current, ...prior.slice(0, 1)], { now: NOW, tz: TZ });
    expect(sparse.training.sleepComparison).toBeUndefined();
  });

  it('sleep: an old night with a nap in it keeps its whole total, as on the Health page (Codex\'s list, 22)', () => {
    const day = '2026-11-03', end = at(day, '07'), night = (sleepMin: number) => env('healthDay', day, { sleepStart: end - 7 * 36e5, sleepEnd: end, sleepMin });
    const got = (sleepMin: number) => buildFacts([night(sleepMin)], { now: NOW, tz: TZ }).training;
    // 7.5 hours over the day, the times of only the 7-hour sleep: which part of it was the nap isn't known, so no times
    expect(got(450).latestSleep).toEqual({ day, hours: 7.5, source: 'health day total' });
    expect(got(450).conflictingSleepDays).toEqual([]);
    expect(got(400).latestSleep).toMatchObject({ hours: 6.7, episodes: [{ time: '00:00–07:00' }] });
    // rounded up by old Aven to just over its own times
    expect(got(420.5).latestSleep).toMatchObject({ hours: 7, episodes: [{ time: '00:00–07:00' }] });
  });

  it('sleep: what they wrote down is the night, whatever the watch says, with its times when they fit', () => {
    const watch = (hours: number) => env('sleep', '2026-11-03', { start: at('2026-11-03', '07') - hours * 36e5, end: at('2026-11-03', '07') });
    const said = env('healthDay', '2026-11-03', { sleepMin: 300, sleepSaid: true });
    const facts = (...rs: AnyRecord[]) => buildFacts(rs, { now: NOW, tz: TZ }).training;
    for (const hours of [7, 5.25]) {
      expect(facts(said, watch(hours))).toMatchObject({ latestSleep: { day: '2026-11-03', hours: 5, source: 'told by the person' }, conflictingSleepDays: [] });
      expect(facts(said, watch(hours)).sleepDiscrepancies).toBeUndefined();
    }
  });

  it('sleep: a nap adds to that day, never counts as another short night (Codex, PR #81)', () => {
    const rec = (endDay: string, endHour: string, hours: number) => env('sleep', endDay, { start: at(endDay, endHour) - hours * 36e5, end: at(endDay, endHour) });
    const rs = ['2026-10-31', '2026-11-01', '2026-11-02'].flatMap((d) => [rec(d, '07', 8), rec(d, '15', 1)]);
    expect(buildFacts(rs, { now: NOW, tz: TZ }).training.sleep).toEqual({ nights: 3, avgHours: 9, under6: 0, under6Of: 3, last: { day: '2026-11-02', hours: 9 } });
  });

  it('sleep: average and short nights over the last week, and nothing from fewer than 3 nights', () => {
    const night = (endDay: string, hours: number) => env('sleep', endDay, { start: at(endDay, '07') - hours * 36e5, end: at(endDay, '07') });
    const s = buildFacts([night('2026-10-30', 7.5), night('2026-10-31', 5.5), night('2026-11-01', 5), night('2026-11-02', 8), night('2026-11-03', 5.8), night('2026-10-20', 4)], { now: NOW, tz: TZ });
    expect(s.training.sleep).toEqual({ nights: 5, avgHours: 6.4, under6: 3, under6Of: 5, last: { day: '2026-11-03', hours: 5.8 } });
    expect(buildFacts([night('2026-11-02', 8), night('2026-11-03', 5)], { now: NOW, tz: TZ }).training.sleep).toBeUndefined();
  });
});

describe('maintenance', () => {
  it('is estimated from complete days and the weight trend, labelled as an estimate, with targets for a pace', () => {
    const rs: AnyRecord[] = [env('settings', '2026-10-01', { language: 'da', dayStartHour: 0, weekStart: 1, units: {}, restDefaultSec: 120, targets: { kcal: 3000 } })];
    for (let i = 1; i <= 28; i++) {
      const d = new Date(Date.parse('2026-11-03T00:00:00Z') - i * 864e5).toISOString().slice(0, 10);
      rs.push(env('food', d, { name: 'x', meal: 'lunch', dataSource: 'reference', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { kcal: 2740 } }));
      rs.push({ ...env('dayNote', d, { foodComplete: true }), id: `day:${d}` } as AnyRecord);
      if (i % 2 === 0) rs.push(env('bodyweight', d, { kg: 74.7 }));
    }
    const s = buildFacts(rs, { now: NOW, tz: TZ });
    const f = (id: string) => s.food28.facts.find((x) => x.id === id);
    expect(f('food28.maintenanceKcal')).toMatchObject({ value: 2740, confidence: 'estimate' });
    expect(f('food28.kcalForGain250g')!.value).toBe(3020); // 2,740 + 0.25 × 7,700 / 7, to the nearest 10
    expect(buildFacts(rs.filter((r) => r.kind !== 'bodyweight'), { now: NOW, tz: TZ }).trust.join(' ')).toMatch(/No maintenance estimate yet/);
  });

  it('counts only complete days that have calories, never every day marked complete (Codex, PR #81)', () => {
    const build = (withKcal: number) => {
      const rs: AnyRecord[] = [env('settings', '2026-10-01', { language: 'da', dayStartHour: 0, weekStart: 1, units: {}, restDefaultSec: 120, targets: { kcal: 3000 } })];
      for (let i = 1; i <= 28; i++) {
        const d = new Date(Date.parse('2026-11-03T00:00:00Z') - i * 864e5).toISOString().slice(0, 10);
        rs.push(env('food', d, { name: 'x', meal: 'lunch', dataSource: 'reference', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: i <= withKcal ? { kcal: 2740, protein: 150 } : { protein: 150 } }));
        rs.push({ ...env('dayNote', d, { foodComplete: true }), id: `day:${d}` } as AnyRecord);
        if (i % 2 === 0) rs.push(env('bodyweight', d, { kg: 74.7 }));
      }
      return buildFacts(rs, { now: NOW, tz: TZ });
    };
    const few = build(3);
    expect(few.food28.facts.find((x) => x.id === 'food28.kcalAvgComplete')?.note).toMatch(/average of 3 complete days/);
    expect(few.food28.facts.find((x) => x.id === 'food28.maintenanceKcal')).toBeUndefined();
    expect(few.trust.join(' ')).toMatch(/No maintenance estimate yet/);
    // 8 days with calories, 7 of them inside the weigh-ins' weeks (the newest is after the last weigh-in)
    expect(build(8).food28.facts.find((x) => x.id === 'food28.maintenanceKcal')?.note).toMatch(/^from 7 complete days and the weight trend over the same weeks/);
  });

  it('never mixes intake from one fortnight with weight change from another (Codex, PR #81)', () => {
    const rs: AnyRecord[] = [env('settings', '2026-10-01', { language: 'da', dayStartHour: 0, weekStart: 1, units: {}, restDefaultSec: 120, targets: { kcal: 3000 } })];
    for (const d of ['2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11', '2026-10-12']) {
      rs.push(env('food', d, { name: 'x', meal: 'lunch', dataSource: 'reference', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { kcal: 1800 } }));
      rs.push({ ...env('dayNote', d, { foodComplete: true }), id: `day:${d}` } as AnyRecord);
    }
    for (const d of ['2026-10-14', '2026-10-17', '2026-10-20', '2026-10-23', '2026-10-26', '2026-10-29']) rs.push(env('bodyweight', d, { kg: 74.7 }));
    const s = buildFacts(rs, { now: NOW, tz: TZ });
    expect(s.food28.facts.find((x) => x.id === 'food28.maintenanceKcal')).toBeUndefined();
    expect(s.food28.facts.find((x) => x.id.startsWith('food28.kcalFor'))).toBeUndefined();
    expect(s.trust.join(' ')).toMatch(/No maintenance estimate yet: .* in the same weeks/);
  });

  it('the lift a workout starts with is on the sheet, however many small ones are done more often (his own log, 24 Dec)', () => {
    const small = Array.from({ length: 16 }, (_, i): [string, number, number] => [`small-${i}`, 20, 12]);
    const rs = ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-01'].flatMap((d, i) => session(d, i < 2 ? [['bench', 80 + i, 6], ...small] : small));
    const lifts = buildFacts(rs, { now: NOW, tz: TZ }).training.lifts.map((l) => l.exercise);
    expect(lifts).toHaveLength(14);
    expect(lifts).toContain('bench');
    // still told by how often, so it stands last
    expect(lifts.at(-1)).toBe('bench');
  });
});
