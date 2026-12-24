// "Did it work?" (src/coach/worked.ts, docs/coach/IN-APP.md): a change the Coach made for a reason is looked at again
// weeks later, from the log, in a sentence with figures. Played as whole weeks: what it says depends on all of them.
import { afterEach, describe, expect, it } from 'vitest';
import { apply, check } from '../../src/coach/actions';
import { planDesk, planStamp, planSteps } from '../../src/coach/change-plan';
import { coachChat, type Kept } from '../../src/coach/chat';
import { notices } from '../../src/coach/notice';
import type { PlanStep } from '../../src/coach/plan-words';
import { openTrials, trialNote, trials } from '../../src/coach/worked';
import type { Engine } from '../../src/engine/engine';
import type { AnyRecord } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { weekdayOf } from '../../src/engine/time';
import { after } from '../../src/engine/week';
import { clock, fresh } from '../engine/helpers';
import { at, Log, plus, TZ } from '../progress/log';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
type SetOf = (id: string, week: number) => [number, number] | null;
const item = (exerciseId: string, workingSets = 3) => ({ id: `i-${exerciseId}`, exerciseId, warmupSets: 0, workingSets, repMin: 6, repMax: 10, restSec: 120 });
const START = '2026-10-05', DAY = '2026-11-16', THREE = '2026-12-08';
const flat: SetOf = (id) => (id === 'dip' ? [0, 10] : id === 'lateral-raise' ? [8, 10] : [60, 8]);

/** Push on Monday, Pull on Wednesday, Legs on Friday, lived week by week from 5 October. */
function life(lang: 'en' | 'da' = 'en') {
  const log = new Log(START);
  log.settings({ language: lang, targets: { kcal: 2400, protein: 160 } });
  for (const [name, items] of Object.entries({ Push: ['bench-press', 'lateral-raise', 'dip'], Pull: ['barbell-row', 'barbell-curl'], Legs: ['back-squat', 'romanian-deadlift'] })) log.put({ id: name, kind: 'routine', name, items: items.map((x) => item(x)) });
  log.put({ id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 0: null, 1: 'Push', 2: null, 3: 'Pull', 4: null, 5: 'Legs', 6: null }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: {} });
  const env = (day: string) => ({ today: day, now: at(day, '18:00'), tz: TZ, lang }), can = (day: string) => (s: PlanStep[]) => 'ops' in planSteps(log.records, s, env(day));
  const steps = (day: string, ...xs: Partial<Record<string, string>>[]) => { const desk = planDesk(log.records, env(day)); return { says: xs.map((x) => desk.run({ told: 'yes', ...x })), steps: desk.steps() }; };
  return {
    log, env, steps,
    live(from: string, to: string, sets: SetOf = flat, o: { skip?: (day: string, id: string) => boolean; min?: number } = {}) {
      let n = 0;
      for (let d = from; d < to; d = plus(d, 1)) {
        const id = (log.records.find((r) => r.id === 'plan') as { weekly?: Record<number, string | null> }).weekly![weekdayOf(d)], r = log.records.find((x) => x.id === id);
        if (r?.kind === 'routine' && !o.skip?.(d, r.id)) {
          log.today = d;
          log.workout(d, Object.fromEntries(r.items.flatMap((i) => { const s = sets(i.exerciseId, n); return s ? [[i.exerciseId, [s, s, s]]] : []; })), { name: r.name, routineId: r.id, min: o.min });
        }
        if (weekdayOf(d) === 0) n++;
      }
    },
    change(day: string, ...xs: Partial<Record<string, string>>[]) {
      const { says, steps: s } = steps(day, ...xs), made = planSteps(log.records, s, env(day));
      if ('why' in made) throw new Error(says.join(' | '));
      const env_ = { v: 1, at: at(day), tz: TZ, source: 'coach', createdAt: at(day), updatedAt: at(day), rev: 1 };
      log.records = after(log.records, made, day).map((r) => ({ ...env_, ...r }) as AnyRecord);
      return says;
    },
    list: (day: string) => notices(log.records, env(day), can(day)),
    said(day: string) { return this.list(day).filter((n) => n.id.startsWith('worked:')).map((n) => n.text); },
    note: (day: string) => trialNote(log.records, env(day)),
  };
}
const st = (change: string, exercise: string, to = '', why = '', o: Record<string, string> = {}) => ({ change, routine: '', exercise, to, when: 'every time', why, ...o });
const SWAP = st('swap', 'bench press', 'incline dumbbell press', 'stronger: stood at 60 kg for a month');
const LEGS = st('move', '', 'tuesday', 'done: too tired on fridays', { routine: 'Legs', when: 'every week' });

describe('three weeks later, from the log', () => {
  const swapped = (sets: SetOf, lang: 'en' | 'da' = 'en') => { const p = life(lang); p.live(START, DAY); p.change(DAY, SWAP); p.live(DAY, '2026-12-15', sets); return p; };

  it('a swap that worked stays, one that stands still is asked about, one never done can go back', () => {
    const up = swapped((id, n) => (id.startsWith('incline') ? [24, 7 + n] : flat(id, n)));
    expect(up.said('2026-11-30')).toEqual([]);
    expect(up.said(THREE)).toEqual(['3 weeks ago we swapped Barbell Bench Press for Incline Dumbbell Press. It went from 24 kg × 7 to 24 kg × 10 in 4 workouts. That worked, so it stays.']);
    expect(swapped(flat).said(THREE)).toEqual(['3 weeks ago we swapped Barbell Bench Press for Incline Dumbbell Press. After 4 workouts it still stands at 60 kg × 8. That didn\'t do it. Should we try something else?']);
    const never = swapped((id, n) => (id.startsWith('incline') ? null : flat(id, n))), n = never.list(THREE).find((x) => x.id.startsWith('worked:'))!;
    expect(n.text).toBe("3 weeks ago we swapped Barbell Bench Press for Incline Dumbbell Press. You haven't done it since. Do you want Barbell Bench Press back?");
    expect(n.steps).toEqual([expect.objectContaining({ change: 'swap', exercise: 'incline-db-press', to: 'bench-press' })]);
  });
  it('in Danish, in the order Danish has', () => {
    expect(swapped((id, n) => (id.startsWith('incline') ? [24, 7 + n] : flat(id, n)), 'da').said(THREE)).toEqual(['For 3 uger siden skiftede vi Bænkpres med stang ud med Skrå håndvægtspres. Det er gået fra 24 kg × 7 til 24 kg × 10 på 4 træninger. Det virkede, så det bliver.']);
    expect(swapped(flat, 'da').said(THREE)[0]).toContain('Efter 4 træninger står det stadig på 60 kg × 8. Så det virkede ikke. Skal vi prøve noget andet?');
  });
  it('new numbers count from the best before them, an exercise put in from its own first time', () => {
    const p = life(); p.live(START, DAY); p.change(DAY, st('numbers', 'bench press', '4x4-6', 'stronger: stuck')); p.live(DAY, '2026-12-15', (id, n) => (id === 'bench-press' ? [62.5 + n * 2.5, 6] : flat(id, n)));
    expect(p.said(THREE)).toEqual(['3 weeks ago we changed Barbell Bench Press. It went from 60 kg × 8 to 70 kg × 6 in 4 workouts. That worked, so it stays.']);
    const q = life(); q.live(START, DAY); q.change(DAY, st('add', 'cable fly', '', 'stronger: more for the chest', { routine: 'Push' })); q.live(DAY, '2026-12-15', (id, n) => (id === 'chest-fly-cable' ? [15, 8 + n] : flat(id, n)));
    expect(q.said(THREE)[0]).toMatch(/^3 weeks ago we put Cable Fly in Push\. It went from 15 kg × 8 to 15 kg × 11/u);
  });
  it('a workout on another day: done more often than before, or not', () => {
    const p = life(); p.live(START, DAY, flat, { skip: (d, id) => id === 'Legs' && d > '2026-10-20' }); p.change(DAY, LEGS); p.live(DAY, '2026-12-15');
    expect(p.said(THREE)).toEqual(['3 weeks ago we moved Legs to Tuesdays. Done 3 of 3, and 0 of 3 before that. That worked, so it stays.']);
    const q = life(); q.live(START, DAY); q.change(DAY, LEGS); q.live(DAY, '2026-12-15', flat, { skip: (d, id) => id === 'Legs' && d > '2026-11-20' });
    expect(q.said(THREE)[0]).toContain('Done 1 of 3, and 3 of 3 before that. That didn\'t do it.');
  });
  it('a whole new week, and a whole new program', () => {
    const p = life(); p.live(START, DAY); p.change(DAY, { change: 'week', to: 'monday: Push, thursday: Pull, saturday: Legs', when: 'every week', why: 'done: fridays never work' }); p.live(DAY, '2026-12-15', flat, { skip: (d) => d === '2026-11-28' });
    expect(p.said(THREE)).toEqual(['3 weeks ago we changed your week. Done 8 of 9, and 9 of 9 before that. That worked, so it stays.']);
    const q = life(); q.change(DAY, { change: 'new', routine: 'Full A', to: 'bench press 3x5-8; back squat 3x5-8; barbell row 3x5-8', why: 'stronger: less is more now' }, { change: 'week', to: 'monday: Full A, thursday: Full A', when: 'every week', why: 'stronger: less is more now' }); q.live(DAY, '2026-12-15', (_id, n) => [60, 6 + n]);
    expect(q.said(THREE)).toEqual(['3 weeks ago we changed your week. 3 of 3 lifts have gone up since. That worked, so it stays.']);
  });
  it('a shorter workout is timed', () => {
    const p = life(); p.live(START, DAY, flat, { min: 80 }); p.change(DAY, st('remove', 'lateral raise', '', 'shorter: push takes too long')); p.live(DAY, '2026-12-15', flat, { min: 62 });
    expect(p.said('2026-12-01')).toEqual(['2 weeks ago we took Lateral Raise out of Push. The workout takes about 62 minutes, and it was 80. That worked, so it stays.']);
  });
  it('a sore shoulder is asked about, after two weeks: the log can\'t know', () => {
    const p = life(); p.live(START, DAY); p.change(DAY, st('swap', 'dips', 'cable fly', 'feel: left shoulder hurts in dips'), st('swap', 'lateral raise', 'cable lateral raise', 'feel: left shoulder hurts in dips'));
    expect(openTrials(p.log.records)).toHaveLength(1); // one reason, one question
    p.live(DAY, '2026-12-15');
    expect(p.said('2026-11-29')).toEqual([]);
    expect(p.said('2026-12-01')).toEqual(['2 weeks ago we swapped Dip for Cable Fly. The reason was “left shoulder hurts in dips”. How is that now?']);
  });
  it('new calories are read off the scale, and eating otherwise is not the same as not working', () => {
    const eaten = (p: ReturnType<typeof life>, kcal: number) => { for (let i = 0; i < 22; i++) p.log.put({ kind: 'food', day: plus(DAY, i), at: at(plus(DAY, i)), name: 'All of it', meal: 'dinner', dataSource: 'quick', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { kcal, protein: 150 } }); };
    const diet = (perDay: number) => { const p = life(); for (let i = 0; i < 37; i++) p.log.weigh(plus('2026-10-10', i), 82); p.change(DAY, { change: 'food_targets', thing: 'lose', to: '181 cm, 19 years, male', when: '' }); for (let i = 0; i < 23; i++) p.log.weigh(plus(DAY, i), 82 + i * perDay); return p; };
    const p = diet(-0.05);
    expect(p.said('2026-11-25')).toEqual([]);
    expect(p.said(THREE)).toEqual(['3 weeks ago we set your calories to 2,300. The weight goes down 0.3 kg a week. That worked, so it stays.']);
    const q = diet(0.01);
    expect(q.said(THREE)[0]).toContain("That didn't do it.");
    eaten(q, 2900);
    expect(q.said(THREE)).toEqual(["3 weeks ago we set your calories to 2,300. The weight goes up 0.1 kg a week. You logged about 2,900 kcal a day, and it should be 2,300. So we don't know yet if it works. Another go, or drop it?"]);
  });
  it('while the weight goes down, the big lifts tell whether muscle goes too', () => {
    const diet = (sets: SetOf, lang: 'en' | 'da' = 'en') => {
      const p = life(lang); p.live(START, DAY); for (let i = 0; i < 37; i++) p.log.weigh(plus('2026-10-10', i), 82);
      p.change(DAY, { change: 'food_targets', thing: 'lose', to: '181 cm, 19 years, male', when: '' }); p.live(DAY, THREE, sets); for (let i = 0; i < 23; i++) p.log.weigh(plus(DAY, i), 82 - i * 0.09);
      return p;
    };
    const held = diet(flat), fell = diet((id, n) => (['bench-press', 'back-squat', 'romanian-deadlift', 'barbell-row'].includes(id) ? [60, 6 - Math.min(n, 2)] : flat(id, n)));
    expect(held.said(THREE)).toEqual(['3 weeks ago we set your calories to 2,300. The weight goes down 0.6 kg a week. Your big lifts have held. That worked, so it stays.']);
    expect(held.list(THREE).some((n) => n.id.startsWith('muscle:'))).toBe(false);
    expect(fell.said(THREE)[0]).toMatch(/The weight goes down 0\.6 kg a week\. But your big lifts have gone down with it, and that can be muscle going too\. Should we go a little slower\?$/u);
    const n = fell.list(THREE).find((x) => x.id.startsWith('muscle:'))!;
    expect(n.text).toMatch(/^You're losing 0\.6 kg a week, and .* have gone down with it\. That can be muscle going too\. Want to go through what to change\?$/u);
    expect(fell.note(THREE)).toMatch(/BIG LIFTS WHILE THE WEIGHT GOES DOWN 0\.6 kg a week: .*down \d+(?:\.\d)? %.*early sign that muscle goes too/u);
    // one of them alone is a bad patch, not muscle
    const one = diet((id, n) => (id === 'bench-press' ? [60, 6 - Math.min(n, 2)] : flat(id, n)));
    expect(one.said(THREE)).toEqual(['3 weeks ago we set your calories to 2,300. The weight goes down 0.6 kg a week. That worked, so it stays.']);
    expect(one.list(THREE).some((x) => x.id.startsWith('muscle:'))).toBe(false);
  });
  it('a break counts for nothing', () => {
    const p = life(); p.live(START, DAY); p.change(DAY, SWAP); p.live(DAY, '2026-11-24'); p.change('2026-11-24', { change: 'break', to: '2026-11-24 to 2026-12-07', when: '' });
    expect(p.said(THREE)).toEqual([]);
    p.live(THREE, '2026-12-23', (id, n) => (id.startsWith('incline') ? [60, 9 + n] : flat(id, n)));
    expect(p.said('2026-12-22')[0]).toMatch(/^5 weeks ago .* That worked/u);
  });
});

describe('what is kept to look back at', () => {
  const kept = (...xs: Partial<Record<string, string>>[]) => { const p = life(); p.live(START, DAY); const says = p.change(DAY, ...xs); return { p, says, n: openTrials(p.log.records).length }; };

  it('only what lasts and has a reason, and the Coach says it will look', () => {
    expect(kept(SWAP)).toMatchObject({ n: 1, says: [expect.stringContaining('The app looks in 3 weeks if it worked')] });
    expect(kept({ ...SWAP, when: 'today' }).n).toBe(0);
    expect(kept({ ...LEGS, to: 'saturday', when: 'friday' }).n).toBe(0);
    for (const why of ['', 'they asked for it', 'du bad om det', 'stronger:']) expect(kept({ ...SWAP, why })).toMatchObject({ n: 0, says: [expect.not.stringContaining('The app looks')] });
    // a reason without the word for what it should do still says enough
    expect(openTrials(kept({ ...LEGS, why: 'fridays are football now' }).p.log.records)[0]).toMatchObject({ text: 'fridays are football now', trial: { aim: 'done', to: 2 } });
  });
  it('changed again, it is settled and never asked about', () => {
    const { p } = kept(SWAP); p.live(DAY, '2026-12-01');
    p.change('2026-12-01', { ...st('swap', 'incline dumbbell press', 'bench press') });
    expect(p.said(THREE)).toEqual([]);
    expect(trials(p.log.records).map((x) => x.trial.outcome?.how)).toEqual(['dropped']);
    const q = kept(LEGS).p; q.live(DAY, '2026-11-25'); q.change('2026-11-25', { ...LEGS, to: 'saturday', why: '' }); q.live('2026-11-25', '2026-12-15');
    expect(q.said(THREE)).toEqual([]);
  });
  it('more rest on a lift that is being tried leaves the trial alone, and a sore shoulder is still asked about', () => {
    const { p } = kept({ ...SWAP, why: 'feel: left shoulder hurts' }); p.live(DAY, '2026-11-18');
    p.change('2026-11-18', st('numbers', 'incline dumbbell press', 'rest 180'));
    p.change('2026-11-18', st('numbers', 'incline dumbbell press', '4x6-8', 'stronger: more work for it')); p.live('2026-11-18', THREE);
    expect(openTrials(p.log.records).map((x) => x.trial.aim)).toEqual(['feel', 'stronger']);
    expect(p.said(THREE)[0]).toContain('How is that now?');
  });
  it('other calories by hand since: that one is over', () => {
    const p = life(); p.change(DAY, { change: 'food_targets', thing: 'lose', to: '82 kg, 181 cm, 19 years, male', when: '' });
    for (let i = 0; i < 23; i++) p.log.weigh(plus(DAY, i), 82 - i * 0.05);
    expect(p.said(THREE)).toHaveLength(1);
    p.log.records = p.log.records.map((r) => (r.kind === 'settings' ? { ...r, targets: { ...r.targets, kcal: 2700 } } : r));
    expect(p.said(THREE)).toEqual([]);
  });
  it('taken out by hand: not a word', () => {
    const { p } = kept(SWAP); p.live(DAY, '2026-12-15');
    p.log.records = p.log.records.map((r) => (r.id === 'Push' && r.kind === 'routine' ? { ...r, items: r.items.filter((i) => !i.exerciseId.startsWith('incline')) } : r));
    expect(p.said(THREE)).toEqual([]);
    expect(p.note(THREE)).toBe('');
  });
  it('a lift that is being tried is not called stuck in the meantime', () => {
    const p = life(); p.live(START, '2026-11-24');
    const stuck = () => p.list('2026-11-24').some((n) => n.id.startsWith('stuck:bench-press'));
    expect(stuck()).toBe(true);
    p.change('2026-11-24', st('numbers', 'bench press', '4x4-6', 'stronger: stuck'));
    expect(stuck()).toBe(false);
  });
  it('something agreed on that changes nothing in the app: looked at on the day they said, or asked', () => {
    const p = life(); p.live(START, DAY);
    expect(p.change(DAY, { change: 'try', thing: 'in bed by 23', to: 'feel', when: 'in two weeks' })[0]).toContain('The app looks at it on 2026-11-30 and asks them how it went.');
    expect(p.said('2026-11-29')).toEqual([]);
    expect(p.said('2026-11-30')).toEqual(['2 weeks ago we agreed to try this: in bed by 23. How did that go?']);
    expect(p.note('2026-11-30')).toContain('since 2026-11-16, in bed by 23');
    expect(p.change('2026-11-30', { change: 'tried', thing: 'bed', to: "didn't: phone in bed" })[0]).toContain("in bed by 23: didn't work");
    expect(p.said('2026-12-01')).toEqual([]);
    expect(p.note('2026-12-01')).toContain("it doesn't do it: their words: phone in bed");
    expect(p.steps('2026-12-01', { change: 'tried', thing: 'bed', to: 'worked' }).says[0]).toContain('nothing is being tried');
    expect(p.steps(DAY, { change: 'try', thing: 'a third set', to: 'stronger blorp' }).says[0]).toContain('to needs the exercise that should go up');
  });
  it('protein and sleep are counted against what they aimed at', () => {
    const p = life(); p.live(START, DAY);
    p.change(DAY, { change: 'try', thing: 'a shake after training', to: 'protein 160', when: '' }, { change: 'try', thing: 'phone in the kitchen', to: 'sleep 8 h', when: '' });
    for (let i = 0; i < 15; i++) {
      const day = plus(DAY, i);
      p.log.put({ kind: 'food', day, at: at(day), name: 'All of it', meal: 'dinner', dataSource: 'quick', portion: { amount: 1, unit: 'portion' }, estimated: false, nutrients: { kcal: 2400, protein: 166 } });
      if (i) p.log.put({ kind: 'sleep', day, at: at(day, '07:00'), start: at(day, '07:00') - 8 * 3_600_000, end: at(day, '07:00'), minutes: 432 });
    }
    expect(p.said('2026-11-30')).toEqual([
      '2 weeks ago we agreed to try this: a shake after training. Protein has been about 166 g a day, for 160 g. That worked, so it stays.',
      "2 weeks ago we agreed to try this: phone in the kitchen. The nights are 7 h 12 min on average. That didn't do it. Should we try something else?",
    ]);
  });
});

describe('in the app', () => {
  /** the same life, in a real store */
  async function stored(p: ReturnType<typeof life>, day: string) {
    const c = clock(at(START)), { e } = await fresh({ c });
    open.push(e);
    expect(await e.commit({ type: 'import', label: 'import', ops: p.log.records.map(({ v: _v, createdAt: _c, updatedAt: _u, rev: _r, source: _s, stamp: _t, ...r }) => ({ op: 'create' as const, record: r as unknown as NewRecord })) })).toMatchObject({ status: 'saved' });
    c.set(at(day, '18:00'));
    const map = new Map<string, string>(), kept: Kept = { get: <T,>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k)!) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); return true; } };
    const chat = () => coachChat({ engine: () => e, hasKey: () => true, kept, lang: () => 'en', tz: () => TZ, now: c.now, ask: async () => ({ cause: 'none', usd: 0, ms: 0 }) });
    return { e, c, chat, items: () => (e.get<'routine'>('Push')!).items.map((i) => i.exerciseId) };
  }
  it('said once, and what came of it is kept', async () => {
    const p = life(); p.live(START, DAY); p.change(DAY, SWAP); p.live(DAY, THREE, (id, n) => (id.startsWith('incline') ? [24, 7 + n] : flat(id, n)));
    const s = await stored(p, THREE), m = await s.chat().checkInOnOpen();
    expect(m!.text).toContain('That worked, so it stays.');
    await s.e.reload();
    expect(trials(s.e.allRecords())[0].trial.outcome).toMatchObject({ how: 'worked', day: THREE, text: expect.stringContaining('24 kg × 7 to 24 kg × 10') });
    expect(trialNote(s.e.allRecords(), p.env(THREE))).toContain('WHAT CAME OF EARLIER ONES');
    s.c.set(at('2026-12-09', '18:00'));
    expect((await s.chat().checkInOnOpen())?.a?.first ?? '').not.toMatch(/^worked/u);
  });
  it('the button under it puts the old exercise back', async () => {
    const p = life(); p.live(START, DAY); p.change(DAY, SWAP); p.live(DAY, THREE, (id, n) => (id.startsWith('incline') ? null : flat(id, n)));
    const s = await stored(p, THREE), c = s.chat(), m = await c.checkInOnOpen();
    expect(m!.text).toContain('Do you want Barbell Bench Press back?');
    c.mine('yes'); const r = await c.answer('yes');
    expect(r.ok && r.msg.a!.did.length).toBe(1);
    expect(s.items()).toEqual(['bench-press', 'lateral-raise', 'dip']);
  });
  it('one Undo takes the change and what was kept of it, also after it was looked at', async () => {
    const p = life(); p.live(START, DAY);
    const s = await stored(p, DAY), o = { now: s.c.now(), tz: TZ, lang: 'en' as const }, steps = p.steps(DAY, SWAP).steps, made = planSteps(s.e.allRecords(), steps, p.env(DAY)), c = check({ name: 'change_plan', steps, stamp: 'ops' in made ? planStamp(s.e.allRecords(), made.ops) : '' }, 'command', { records: s.e.allRecords(), ...o });
    if (!c.ok) throw new Error(c.reason);
    const did = await apply(s.e, c, 'a1', o);
    expect('did' in did).toBe(true);
    expect(openTrials(s.e.allRecords())).toHaveLength(1);
    const [x] = openTrials(s.e.allRecords());
    await s.e.commit({ type: 'coach.trial', label: 'l', source: 'system', ops: [{ op: 'update', id: x.id, set: { trial: { ...x.trial, asked: THREE } } }] });
    expect(await s.e.undo('a1')).toMatchObject({ status: 'saved' });
    expect(s.items()[0]).toBe('bench-press');
    expect(trials(s.e.allRecords())).toEqual([]);
  });
  it('a note they want forgotten is out of the reason too', async () => {
    const p = life(); p.live(START, DAY); p.log.put({ id: 'm1', kind: 'memory', topic: 'health', text: 'Left shoulder hurts in dips', scope: 'standing', validFrom: DAY, lastSeen: at(DAY) });
    p.change(DAY, st('swap', 'dips', 'cable fly', 'feel: left shoulder hurts in dips'), SWAP);
    const s = await stored(p, DAY), o = { now: s.c.now(), tz: TZ, lang: 'en' as const }, c = check({ name: 'forget', memoryId: 'm1' }, 'command', { records: s.e.allRecords(), ...o });
    if (!c.ok) throw new Error(c.reason);
    expect('did' in await apply(s.e, c, 'f1', o)).toBe(true);
    expect(trials(s.e.allRecords()).map((x) => x.text).sort()).toEqual(['', 'stood at 60 kg for a month']);
    expect(trialNote(s.e.allRecords(), p.env(DAY))).not.toContain('shoulder');
  });
  it('other calories, said in the talk, are looked at too; a small step or another target is not', async () => {
    const p = life(), s = await stored(p, DAY), set = async (key: 'kcal' | 'protein', value: number) => {
      const o = { now: s.c.now(), tz: TZ, lang: 'en' as const }, c = check({ name: 'set_target', key, value }, 'command', { records: s.e.allRecords(), ...o });
      if (!c.ok) throw new Error(c.reason);
      expect('did' in await apply(s.e, c, `t${key}${value}`, o)).toBe(true);
      return openTrials(s.e.allRecords()).map((x) => [x.trial.way, x.trial.to]);
    };
    expect(await set('protein', 180)).toEqual([]);
    expect(await set('kcal', 2450)).toEqual([]);
    expect(await set('kcal', 2100)).toEqual([['lose', 2100]]);
    expect(await set('kcal', 2800)).toEqual([['gain', 2800]]);
  });
});
