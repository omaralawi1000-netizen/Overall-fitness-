// The Coach brings one thing up by itself when they open the talk (src/coach/notice.ts, docs/coach/IN-APP.md "Speaking
// first"): what it picks, that a button does what the words say, and that it never becomes a nag.
import { afterEach, describe, expect, it } from 'vitest';
import { planDesk, planSteps } from '../../src/coach/change-plan';
import { coachChat, type Kept } from '../../src/coach/chat';
import { notices } from '../../src/coach/notice';
import type { Engine } from '../../src/engine/engine';
import type { Routine } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { addDays, weekdayOf } from '../../src/engine/time';
import { startRoutine } from '../../src/engine/training';
import { dayPlan } from '../../src/engine/week';
import { setsOf, tickSet } from '../../src/engine/workout';
import { clock, fresh, TZ } from '../engine/helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
// Thursday 17 December 2026, 18:00
const TODAY = '2026-12-17';
const at = (day: string, time = '12:00') => Date.parse(`${day}T${time}:00+01:00`);
const rec = (record: Record<string, unknown>) => ({ op: 'create' as const, record: { tz: TZ, ...record } as unknown as NewRecord });
const lift = (exerciseId: string, workingSets = 3) => ({ id: `i-${exerciseId}`, exerciseId, warmupSets: 0, workingSets, repMin: 6, repMax: 10, restSec: 120 });
const PUSH = [lift('bench-press'), lift('lateral-raise')], PULL = [lift('barbell-row'), lift('barbell-curl')], LEGS = [lift('back-squat', 4), lift('romanian-deadlift', 4), lift('standing-calf-raise')];
type Week = { days: Record<number, string>; sports?: Record<number, string[]> };

/** Push on Monday, Pull on Wednesday and Legs on Friday since October, with wrestling where the test wants it. */
async function person(o: { week?: Week; routines?: Record<string, ReturnType<typeof lift>[]>; more?: ReturnType<typeof rec>[]; lang?: 'en' | 'da' } = {}) {
  const c = clock(at('2026-10-01')), { e } = await fresh({ c }), lang = o.lang ?? 'en';
  open.push(e);
  const routines = o.routines ?? { Push: PUSH, Pull: PULL, Legs: LEGS }, week = o.week ?? { days: { 1: 'Push', 3: 'Pull', 5: 'Legs' } };
  await e.commit({ type: 'setup', label: 'setup', ops: [
    rec({ id: 'settings', kind: 'settings', language: lang, dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { kcal: 2400, protein: 160 } }),
    ...Object.entries(routines).map(([name, items]) => rec({ id: name, kind: 'routine', name, items })),
    rec({ id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 0: null, 1: null, 2: null, 3: null, 4: null, 5: null, 6: null, ...week.days }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: week.sports ?? {} }),
    ...(o.more ?? []),
  ] });
  const all = () => e.allRecords();
  const start = async (name: string, day: string) => {
    c.set(at(day, '17:00'));
    const { id, ops } = startRoutine({ routine: e.get<'routine'>(name) as Routine, records: all(), now: c.now(), day });
    await e.commit({ type: 'session.start', label: 's', ops });
    return id;
  };
  const tick = async (id: string, done: { kg: number; reps: number }, n = 99) => {
    for (const set of setsOf(all(), id).flatMap((g) => g.sets).slice(0, n)) { c.set(c.now() + 120_000); await e.commit({ type: 'set.tick', label: 't', ops: tickSet({ session: e.get<'session'>(id)!, set, done, now: c.now() }) }); }
  };
  const run = async (change: string, thing = '', to = '', when = '') => {
    const day = new Date(c.now()).toISOString().slice(0, 10), env = { today: day, now: c.now(), tz: TZ, lang: 'en' as const }, desk = planDesk(all(), env), says = desk.run({ change, thing, to, when, told: 'yes' });
    expect(says).toMatch(/^READY/u);
    const made = planSteps(all(), desk.steps(), env);
    if ('why' in made) throw new Error(made.why);
    await e.commit({ type: 'coach.change_plan', label: made.label, ops: made.ops });
  };
  const did = async (name: string, day: string, kg = 60, reps = 8) => { const id = await start(name, day); await tick(id, { kg, reps }); await run('finish'); };
  /** everything planned from `from` up to `to`, done on its day */
  const live = async (from: string, to: string, skip: string[] = [], kg = (n: number) => 40 + n * 2.5) => { let n = 0; for (let d = from; d < to; d = addDays(d, 1)) { const r = week.days[weekdayOf(d)]; if (r && !skip.includes(d)) await did(r, d, kg(Math.floor(n++ / Object.keys(week.days).length))); } c.set(at(TODAY, '18:00')); };
  const env = () => ({ today: TODAY, now: c.now(), tz: TZ, lang });
  const list = () => notices(all(), env(), (s) => 'ops' in planSteps(all(), s, env()));
  return { e, c, all, start, tick, run, did, live, env, list, kinds: () => list().map((n) => n.id.split(':')[0]), one: (kind: string) => list().find((n) => n.id.startsWith(kind)) };
}
type P = Awaited<ReturnType<typeof person>>;

describe('what it brings up', () => {
  it('a workout that slipped: moved to the next free day with one tap', async () => {
    const p = await person();
    await p.live('2026-11-23', TODAY, ['2026-12-16']);
    const n = p.list()[0];
    expect(n).toMatchObject({ id: 'missed:2026-12-16:main', text: 'Nothing is logged for Pull yesterday. Should I move it to today?' });
    const made = planSteps(p.all(), n.steps!, p.env());
    if ('why' in made) throw new Error(made.why);
    await p.e.commit({ type: 'coach.change_plan', label: made.label, ops: made.ops });
    expect(dayPlan(p.all(), TODAY, TODAY).items.map((i) => i.routine?.name)).toEqual(['Pull']);
    expect(p.kinds()).not.toContain('missed');
  });
  it('a workout they said they missed is not asked about again, another one still is', async () => {
    const p = await person();
    await p.live('2026-11-23', TODAY, ['2026-12-16']);
    const kinds = (day: string, text: string) => notices(p.all(), p.env(), () => true, [{ day, text }]).map((n) => n.id.split(':')[0]);
    expect(kinds('2026-12-16', 'didnt make it to pull, exam stuff')).not.toContain('missed');
    expect(kinds('2026-12-17', 'I skipped pull yesterday')).not.toContain('missed');
    expect(kinds('2026-12-16', 'cant get to the gym tonight')).not.toContain('missed');
    expect(kinds('2026-12-16', 'pull today, what weight?')).toContain('missed');
    expect(kinds('2026-12-14', 'missed pull')).toContain('missed'); // that was last week's
  });
  it('someone new is not asked about the day their week was made, nor what it leaves out', async () => {
    const p = await person({ routines: { 'Full body': [lift('leg-press'), lift('bench-press'), lift('lat-pulldown')] }, week: { days: { 3: 'Full body', 6: 'Full body' } } });
    const plan = p.e.get('plan')!; p.c.set(at(TODAY, '18:00'));
    const list = (made: string) => notices(p.all().map((r) => (r.id === plan.id ? { ...r, createdAt: at(made, '18:30') } : r)), p.env(), () => true).map((n) => n.id.split(':')[0]);
    expect(list('2026-12-16')).not.toContain('missed'); expect(list('2026-12-14')).toContain('missed');
    expect(list('2026-12-14')).not.toContain('gap');
  });
  it('late in the evening it is tomorrow, and not today any more', async () => {
    const p = await person({ week: { days: { 1: 'Push', 3: 'Pull', 6: 'Legs' } } });
    await p.live('2026-11-23', TODAY, ['2026-12-16']);
    p.c.set(at(TODAY, '21:30'));
    expect(p.one('missed')!.text).toBe('Nothing is logged for Pull yesterday. Should I move it to tomorrow?');
  });
  it('a workout left open: finished when something was done, thrown away when nothing was', async () => {
    const p = await person();
    await p.live('2026-12-07', '2026-12-16');
    const id = await p.start('Pull', '2026-12-16');
    p.c.set(at(TODAY, '18:00'));
    expect(p.list()[0]).toMatchObject({ text: 'Pull from yesterday is still open, and nothing in it is ticked. Should I throw it away?', steps: [{ change: 'discard' }] });
    p.c.set(at('2026-12-16', '17:05'));
    await p.tick(id, { kg: 60, reps: 8 }, 4);
    expect(p.list()).toEqual([]); // in the middle of it: silence
    p.c.set(at(TODAY, '18:00'));
    expect(p.list()[0]).toMatchObject({ text: 'Pull from yesterday is still open, with 4 of 6 sets done. Should I finish it?', steps: [{ change: 'finish' }] });
  });
  it('a goal reached comes first', async () => {
    const p = await person({ more: [rec({ id: 'w1', kind: 'bodyweight', day: '2026-11-01', at: at('2026-11-01', '08:00'), kg: 84 })] });
    p.c.set(at('2026-11-02')); await p.run('goal', 'weight', '80 kg');
    await p.live('2026-11-23', TODAY, ['2026-12-16']);
    await p.e.commit({ type: 'weight', label: 'w', ops: ['2026-12-12', '2026-12-14', '2026-12-16'].map((day, i) => rec({ id: `w${day}`, kind: 'bodyweight', day, at: at(day, '08:00'), kg: 79.8 - i / 10 })) });
    expect(p.list()[0].id).toMatch(/^reached/u);
    expect(p.list()[0].text).toBe('You did it: 80 kg. That was the goal. What do we go for next?');
  });
  it('back after a while: glad, no reproach, what is next', async () => {
    const p = await person();
    await p.live('2026-11-02', '2026-11-21');
    expect(p.list()[0].text).toBe('Good to see you. There is no training in your log for 27 days. Legs is tomorrow. The weights start a bit lower, and they come back fast. Are you in, or should the week look different for now?');
    expect(p.kinds()).not.toContain('missed');
    // on the scale yesterday: they were never gone
    await p.e.commit({ type: 'weight', label: 'w', ops: [rec({ id: 'wy', kind: 'bodyweight', day: '2026-12-17', at: at('2026-12-17', '08:00'), kg: 81 })] });
    expect(p.list()[0].text).toMatch(/^There is no training in your log for 27 days\./u);
  });
  it('a practice nobody wrote down', async () => {
    const p = await person({ week: { days: { 1: 'Push', 5: 'Pull' }, sports: { 3: ['wrestling'] } } });
    await p.live('2026-11-23', TODAY);
    expect(p.one('sport')!.text).toBe('How was wrestling yesterday? It isn\'t logged yet.');
  });
  it('legs the day before wrestling move to a free day, for good', async () => {
    const p = await person({ week: { days: { 1: 'Legs', 4: 'Push', 6: 'Pull' }, sports: { 2: ['wrestling'] } } });
    await p.live('2026-11-23', TODAY);
    expect(p.one('legs')).toMatchObject({ text: 'Legs is on Mondays, the day before wrestling. Sundays are free, so your legs would be fresh for both. Should I move it there for good?' });
  });
  it('a workout that lands on another day three times running', async () => {
    const p = await person();
    await p.live('2026-11-23', '2026-11-30');
    for (const d of ['2026-12-01', '2026-12-08', '2026-12-15']) { await p.did('Push', d); if (d < '2026-12-15') { await p.did('Pull', addDays(d, 1)); await p.did('Legs', addDays(d, 3)); } }
    await p.did('Pull', '2026-12-16'); p.c.set(at(TODAY, '18:00'));
    expect(p.one('habit')).toMatchObject({ text: 'Push has landed on a Tuesday three times in a row. Should I make that its day?', steps: [{ change: 'move', routine: 'Push', to: 'tuesday' }] });
  });
  it('one muscle the week forgets gets an exercise where it belongs', async () => {
    const p = await person({ routines: { Push: PUSH, Pull: PULL, Legs: LEGS.slice(0, 2) } });
    await p.live('2026-11-23', TODAY);
    const n = p.one('gap')!;
    expect(n.text).toMatch(/^Your week has nothing for calves\. Should I add .+ to Legs\?$/u);
    expect('ops' in planSteps(p.all(), n.steps!, p.env())).toBe(true);
  });
  it('protein that stays low, with something they eat anyway', async () => {
    const foods = Array.from({ length: 6 }, (_, i) => addDays(TODAY, -1 - i)).flatMap((day) => [
      rec({ id: `a${day}`, kind: 'food', day, at: at(day), meal: 'lunch', name: 'Pasta', dataSource: 'custom', portion: { amount: 700, unit: 'g' }, grams: 700, estimated: false, nutrients: { kcal: 1700, protein: 55 } }),
      rec({ id: `b${day}`, kind: 'food', day, at: at(day, '20:00'), meal: 'snack', name: 'Skyr', dataSource: 'custom', portion: { amount: 300, unit: 'g' }, grams: 300, estimated: false, nutrients: { kcal: 190, protein: 33 } }),
      rec({ id: `c${day}`, kind: 'dayNote', day, at: at(day), foodComplete: true })]);
    const p = await person({ more: foods });
    await p.live('2026-11-23', TODAY);
    expect(p.one('protein')!.text).toBe('Your protein has been about 88 g a day lately, and you aim for 160. One more 300 g Skyr a day is 33 g of it.');
  });
  it('an old injury is asked about once it is a month old, and only that kind of note', async () => {
    const p = await person({ more: [rec({ id: 'm1', kind: 'memory', topic: 'health', text: 'Left shoulder hurts on dips.', validFrom: '2026-11-01', lastSeen: at('2026-11-10') }), rec({ id: 'm2', kind: 'memory', topic: 'health', text: 'Lactose intolerant', validFrom: '2026-11-01', lastSeen: at('2026-11-10') })] });
    await p.live('2026-11-23', TODAY);
    expect(p.list().filter((n) => n.id.startsWith('hurt')).map((n) => n.text)).toEqual(['A while ago you told me: “Left shoulder hurts on dips”. How is that now?']);
  });
  it('says the same in Danish', async () => {
    const p = await person({ lang: 'da' });
    await p.live('2026-11-23', TODAY, ['2026-12-16']);
    expect(p.list()[0].text).toBe('Der er ikke logget noget for Pull i går. Skal jeg flytte det til i dag?');
  });
});

describe('in the talk', () => {
  const talkOf = (p: P, key = false) => {
    const map = new Map<string, string>(), asked: string[] = [];
    const kept: Kept = { get: <T,>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k)!) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); return true; } };
    const chat = () => coachChat({ engine: () => p.e, hasKey: () => key, kept, lang: () => 'en', tz: () => TZ, now: p.c.now, ask: async (_m, req) => { asked.push(JSON.stringify(req)); return { cause: 'none', usd: 0, ms: 0 }; } });
    return { chat, asked };
  };
  it('speaks once a day, and "yes" does it, on the phone', async () => {
    const p = await person();
    await p.live('2026-11-23', TODAY, ['2026-12-16']);
    const t = talkOf(p), c = t.chat(), m = await c.checkInOnOpen();
    expect(m).toMatchObject({ role: 'co', text: 'Nothing is logged for Pull yesterday. Should I move it to today?' });
    expect(m!.a!.offer!.label).toBe('Pull moves to today');
    expect(await t.chat().checkInOnOpen()).toBeNull();
    c.mine('yes'); const r = await c.answer('yes');
    expect(r.ok && r.msg.a!.did.length).toBe(1);
    expect(dayPlan(p.all(), TODAY, TODAY).items.map((i) => i.routine?.name)).toEqual(['Pull']);
    expect(t.asked).toEqual([]);
  });
  it('an unanswered one goes away, and twice unanswered keeps that kind quiet', async () => {
    const p = await person();
    await p.live('2026-11-23', '2026-12-15');
    const t = talkOf(p, true), seen: string[] = [];
    for (let i = 0; i < 14; i++) { const c = t.chat(); p.c.set(at(addDays(TODAY, i), '18:00')); seen.push((await c.checkInOnOpen())?.a?.first?.split(':')[0] ?? '-'); expect(c.visibleMsgs().length).toBeLessThanOrEqual(1); }
    expect(seen.filter((x) => x === 'missed').length).toBe(2);
    expect(seen.filter((x) => x === '-').length).toBeGreaterThan(5);
  });
  it('without a key it asks nothing the phone can\'t take an answer to', async () => {
    const p = await person({ week: { days: { 1: 'Push', 5: 'Pull' }, sports: { 3: ['wrestling'] } } });
    await p.live('2026-11-23', TODAY);
    expect(await talkOf(p).chat().checkInOnOpen()).toBeNull();
    expect((await talkOf(p, true).chat().checkInOnOpen())!.text).toBe("How was wrestling yesterday? It isn't logged yet.");
  });
  it('stays out of a talk that is going on, and off when they say so', async () => {
    const p = await person();
    await p.live('2026-11-23', TODAY, ['2026-12-16']);
    const t = talkOf(p), c = t.chat();
    c.mine('250 ml water'); await c.answer('250 ml water');
    expect(await c.checkInOnOpen()).toBeNull();
    await p.run('setting', 'coachFirst', 'off');
    p.c.set(at(TODAY, '21:00'));
    expect(await c.checkInOnOpen()).toBeNull();
    await p.run('setting', 'coachFirst', 'on');
    expect(await c.checkInOnOpen()).not.toBeNull();
  });
});
