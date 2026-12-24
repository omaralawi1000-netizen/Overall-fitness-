import { afterEach, describe, expect, it } from 'vitest';
import { newTalk, send } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import type { Op } from '../../src/engine/plan';
import { apply, check } from '../../src/coach/actions';
import type { ModelReply } from '../../src/coach/coach';
import { editRoutine, resetDay } from '../../src/engine/routines';
import { dayPlan, weekPlan } from '../../src/engine/week';
import { finishSession, startSession } from '../../src/engine/workout';
import { clock, fresh, TZ } from '../engine/helpers';

// Tuesday 22 December 2026. Push A Monday (missed yesterday), Pull Wednesday, Legs Friday; wrestling Tuesday and Thursday.
const MON = '2026-12-21', TODAY = '2026-12-22', WED = '2026-12-23', THU = '2026-12-24', FRI = '2026-12-25', SAT = '2026-12-26';
const engines: Engine[] = [];
afterEach(() => engines.splice(0).forEach((e) => e.close()));

async function week(noKey = false, answer?: ModelReply) {
  const c = clock(Date.parse('2026-12-01T10:00:00+01:00'));
  const { e } = await fresh({ c }); engines.push(e);
  const items = [{ id: 'i1', exerciseId: 'bench-press', warmupSets: 0, workingSets: 3, repMin: 6, repMax: 10, restSec: 120 }];
  await e.commit({ type: 't', label: 't', source: 'system', ops: [
    ...['Push A', 'Push B', 'Pull', 'Legs'].map((name) => ({ op: 'create', record: { id: name, kind: 'routine', name, items } })),
    { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 0: null, 1: 'Push A', 2: null, 3: 'Pull', 4: null, 5: 'Legs', 6: null }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 2: ['wrestling'], 4: ['wrestling'] } } },
  ] as unknown as Op[] });
  c.set(Date.parse(`${TODAY}T10:00:00+01:00`));
  const talk = newTalk();
  let asked = 0;
  const say = async (text: string, lang: 'en' | 'da' = 'en') => {
    const before = asked;
    const r = await send(e, talk, text, { now: c.now(), tz: TZ, lang, noKey, requestId: `r${c.now()}`, ask: async () => { asked++; return { ...(answer ? { reply: answer } : { error: 'the Coach' }), usd: 0, ms: 0 }; } });
    c.tick(60_000);
    const shown = r.ok ? r.answer.shown : { text: '', did: [], offers: [] };
    return { ...shown, coach: asked > before, labels: shown.did.map((d) => d.label) };
  };
  const on = (day: string) => dayPlan(e.allRecords(), day, TODAY).items.map((i) => i.routine?.name ?? i.sport);
  const all = () => weekPlan(e.allRecords(), MON, TODAY, 21).map((d) => d.items.map((i) => i.routine?.id ?? i.sport));
  return { e, c, say, on, all, open: () => e.all('session').filter((s) => s.state === 'active') };
}

describe('start a workout in words', () => {
  it.each([['start pull', 'en', 'Pull'], ['start legs please', 'en', 'Legs'], ['start bendag', 'da', 'Legs'], ['hey coach, start push b', 'en', 'Push B'], ['begynd min pull træning', 'da', 'Pull'], ['sæt mit pull pas i gang nu tak', 'da', 'Pull']] as const)('%s', async (text, lang, name) => {
    const { say, open } = await week();
    const r = await say(text, lang);
    expect(r.did, r.text).toHaveLength(1);
    expect(open()).toMatchObject([{ name }]);
  });

  it('asks which one when the name fits two, or nothing is planned', async () => {
    const { say, open } = await week();
    expect((await say('start push')).text).toMatch(/Which workout: Push A or Push B\?/);
    expect((await say('start')).text).toMatch(/Which workout/);
    expect(open()).toEqual([]);
    expect((await say('start push a')).did).toHaveLength(1);
  });

  it('starts today’s own version of a workout, with its receipt', async () => {
    const { e, c, say, open } = await week();
    c.set(Date.parse(`${WED}T10:00:00+01:00`));
    const r = editRoutine(e.allRecords(), { today: WED, id: 'Pull', only: WED, edits: [{ do: 'add', exerciseId: 'bench-press' }] });
    if (!r.ok) throw new Error(r.why);
    await e.commit({ type: r.type, label: r.label, source: 'tap', ops: r.ops });
    expect((await say('start pull')).did).toHaveLength(1);
    expect(open()).toMatchObject([{ routineId: 'Pull' }]);
  });

  it('starts nothing over an open workout, and undo takes the start back', async () => {
    const { say, open } = await week();
    await say('start pull');
    const r = await say('start legs');
    expect([r.did.length, r.offers.length]).toEqual([0, 0]);
    expect(r.text).toMatch(/Pull is still open/);
    expect((await say('undo')).did).toHaveLength(1);
    expect(open()).toEqual([]);
  });

  it('an old offer starts nothing when the workout or the day is another one', async () => {
    const { e, c, say, open } = await week();
    await say('start pull');
    await e.commit({ type: 'session.finish', label: 'f', source: 'tap', ops: finishSession(open()[0], c.now()) });
    expect((await say('start legs')).offers).toHaveLength(1);
    await e.commit({ type: 'routine.edit', label: 'r', source: 'tap', ops: [{ op: 'update', id: 'Legs', set: { name: 'Arms' } }] });
    expect((await say('yes')).did).toEqual([]);
    expect((await say('start pull')).offers).toHaveLength(1);
    c.tick(86_400_000);
    expect((await say('yes')).did).toEqual([]);
    expect(open()).toEqual([]);
  });

  it.each(['start a diet', 'start wrestling', 'start timer', 'start legs tomorrow', 'when should I start legs?', 'start creatine', 'start over', 'start fra bunden'])('leaves "%s" to the Coach', async (text) => {
    const { say, open } = await week();
    const r = await say(text);
    expect([r.coach, r.did.length, open().length]).toEqual([true, 0, 0]);
  });
});

describe('move a planned day in words', () => {
  it.each([
    ['move pull to thursday', 'en', 'Pull', WED, THU], ['flyt ben til lørdag', 'da', 'Legs', FRI, SAT], ['move legs from friday to saturday', 'en', 'Legs', FRI, SAT],
    ['ryk onsdagens pull til på torsdag', 'da', 'Pull', WED, THU], ['move the push workout i missed yesterday to today', 'en', 'Push A', MON, TODAY],
    ['move the push I missed on Monday to Saturday', 'en', 'Push A', MON, SAT], ['flyt mit missede push pas til i dag', 'da', 'Push A', MON, TODAY],
    ['flyt pull til i dag', 'da', 'Pull', WED, TODAY], ['move push to today', 'en', 'Push A', MON, TODAY], ['flyt brydning fra torsdag til lørdag', 'da', 'wrestling', THU, SAT],
  ] as const)('%s', async (text, lang, what, from, to) => {
    const { say, on, all } = await week();
    const before = all();
    const r = await say(text, lang);
    expect(r.did, r.text).toHaveLength(1);
    expect(on(to)).toContain(what);
    expect(on(from)).not.toContain(what);
    expect((await say('undo')).did).toHaveLength(1);
    expect(all()).toEqual(before);
  });

  it('moves one that another workout was done instead of (OnePlus, 24 Dec)', async () => {
    const { e, c, say, on } = await week();
    c.set(Date.parse(`${WED}T10:00:00+01:00`));
    const s = startSession({ now: c.now(), day: WED, name: 'Push B', routineId: 'Push B', slots: [{ exerciseId: 'bench-press', sets: [{}] }] });
    await e.commit({ type: 's', label: 's', ops: s.ops });
    await e.commit({ type: 'f', label: 'f', ops: finishSession(e.get<'session'>(s.id)!, c.now() + 1) });
    c.tick(60_000);
    const r = await say('move pull to tomorrow');
    expect(r.did, r.text).toHaveLength(1);
    expect([on(WED), on(THU)]).toEqual([[], ['Pull', 'wrestling']]);
  });

  it('moves today’s workout of a rotation too (Codex, PR #199)', async () => {
    const { e, say, on } = await week();
    await e.commit({ type: 't', label: 't', source: 'system', ops: [{ op: 'update', id: 'plan', set: { mode: 'rotation', rotation: { order: ['Pull', 'Legs'], pointer: 0, perWeek: 3 }, activities: {} } }] });
    expect(on(TODAY)).toEqual(['Pull']);
    const r = await say('move pull from today to Thursday');
    expect([r.did.length, r.offers.length, r.coach]).toEqual([1, 0, false]);
    expect([on(TODAY), on(THU)]).toEqual([[], ['Pull']]);
    expect((await say('undo')).did).toHaveLength(1);
    expect(on(TODAY)).toEqual(['Pull']);
  });
  it.each(['by the phone', 'by the Coach'])('a version made for one day goes along and can still be put back, moved %s (Codex, PR #199)', async (by) => {
    const { e, c, say, on } = await week();
    c.set(Date.parse(`${WED}T10:00:00+01:00`));
    const r = editRoutine(e.allRecords(), { today: WED, id: 'Pull', only: WED, edits: [{ do: 'add', exerciseId: 'bench-press' }] });
    if (!r.ok) throw new Error(r.why);
    await e.commit({ type: r.type, label: r.label, source: 'tap', ops: r.ops });
    if (by === 'by the phone') expect((await say('move pull from today to Thursday')).did).toHaveLength(1);
    else {
      const o = { now: c.now(), tz: TZ, lang: 'en' as const }, m = check({ name: 'move_session', from: WED, to: THU }, 'command', { ...o, records: e.allRecords() });
      if (!m.ok) throw new Error(m.reason);
      expect(await apply(e, m, 'm1', o)).toHaveProperty('did');
    }
    expect([on(WED), on(THU)]).toEqual([[], expect.arrayContaining(['Pull'])]);
    const back = resetDay(e.allRecords(), { today: WED, id: e.all('routine').find((x) => x.basedOn === 'Pull')!.id });
    expect(back.ok, JSON.stringify(back)).toBe(true);
  });
  it('an old button never moves the workout that came next in line since', async () => {
    const { e, say } = await week();
    await e.commit({ type: 't', label: 't', source: 'system', ops: [{ op: 'update', id: 'plan', set: { mode: 'rotation', rotation: { order: ['Push A', 'Pull', 'Legs'], pointer: 0, perWeek: 7 }, activities: {}, overrides: [{ date: WED, routineId: 'Legs' }] } }] });
    const r = await say('move today’s workout to tomorrow');
    expect(r.offers[0]?.proposal, r.text).toMatchObject({ name: 'move_planned', clash: 'swap' });
    await e.commit({ type: 't', label: 't', source: 'system', ops: [{ op: 'update', id: 'plan', set: { rotation: { order: ['Push A', 'Pull', 'Legs'], pointer: 1, perWeek: 7 } } }] });
    const was = e.all('plan')[0];
    expect((await say('yes')).did).toEqual([]);
    expect(e.all('plan')[0]).toEqual(was);
  });

  it('asks before two workouts trade days', async () => {
    const { say, on, all } = await week();
    const before = all();
    const r = await say('flyt ben til i morgen', 'da');
    expect(r.did).toEqual([]);
    expect(r.text).toMatch(/Pull ligger allerede .*bytte dag\?/);
    expect(all()).toEqual(before);
    expect((await say('ja', 'da')).did).toHaveLength(1);
    expect([on(WED), on(FRI)]).toEqual([['Legs'], ['Pull']]);
  });

  it('does not turn "to Saturday from Friday" round, or call one workout by another’s day', async () => {
    const { say, all } = await week();
    const before = all();
    expect((await say('move legs to saturday from friday')).coach).toBe(true);
    expect(all()).toEqual(before);
    const r = await say('move legs to wednesday');
    expect(r.text).toMatch(/Pull is already on/);
  });

  it('“this week’s legs” is not the one missed last week', async () => {
    const { c, say, on } = await week();
    c.set(Date.parse('2026-12-28T10:00:00+01:00'));
    await say('move this week’s legs to tuesday');
    expect([on('2026-12-29').includes('Legs'), on('2027-01-01').includes('Legs')]).toEqual([true, false]);
  });

  it('today’s own version goes along and can still be put back', async () => {
    const { e, c, say, on } = await week();
    c.set(Date.parse(`${WED}T10:00:00+01:00`));
    const r = editRoutine(e.allRecords(), { today: WED, id: 'Pull', only: WED, edits: [{ do: 'add', exerciseId: 'bench-press' }] });
    if (!r.ok) throw new Error(r.why);
    await e.commit({ type: r.type, label: r.label, source: 'tap', ops: r.ops });
    expect((await say('move pull to thursday')).did).toHaveLength(1);
    expect(on(THU)).toContain('Pull');
    const copy = e.all('routine').find((x) => x.basedOn === 'Pull')!;
    expect(copy.oneOff).toBe(THU);
    expect(resetDay(e.allRecords(), { today: WED, id: copy.id }).ok).toBe(true);
  });

  it('“no, Saturday” right after goes to the Coach, who moves the one just moved', async () => {
    const { say, on } = await week(false, { say: 'Moved to Saturday.', actions: [{ how: 'do', name: 'move_session', from: THU, to: SAT }] });
    expect((await say('move pull to thursday')).coach).toBe(false);
    const r = await say('no, saturday');
    expect([r.coach, r.did.length]).toEqual([true, 1]);
    expect([on(THU).includes('Pull'), on(SAT).includes('Pull')]).toEqual([false, true]);
  });

  it('puts it beside today’s when today’s is already done', async () => {
    const { e, c, say, on, open } = await week();
    c.set(Date.parse(`${WED}T10:00:00+01:00`));
    await say('start pull');
    await e.commit({ type: 'session.finish', label: 'f', source: 'tap', ops: finishSession(open()[0], c.now()) });
    expect((await say('move legs from friday to today')).did).toHaveLength(1);
    expect(on(WED)).toEqual(['Pull', 'Legs']);
    expect(dayPlan(e.allRecords(), WED, WED).items.map((i) => i.state)).toEqual(['done', 'planned']);
  });

  it('asks which day when two are just as near', async () => {
    const { say, on } = await week();
    const r = await say('move wrestling to wednesday');
    expect([r.did.length, r.offers.length]).toEqual([0, 1]);
    expect(r.text).toMatch(/from Tue 22 Dec to Wed 23 Dec\?/);
    expect(on(TODAY)).toEqual(['wrestling']);
  });

  it('says so when it is already there, or a passed one has no free day', async () => {
    const { say, all } = await week();
    const before = all();
    expect((await say('flyt pull til i morgen', 'da')).text).toMatch(/ligger allerede/);
    expect((await say('move push to tomorrow')).text).toMatch(/Pull is already on .* Pick a free day/);
    expect(all()).toEqual(before);
  });

  it.each(['move it to tomorrow', 'move legs to friday (from monday)', 'move everything to tomorrow', 'move pull to thursday every week', 'move pull to thursday at 17', 'move pull', 'should I move pull to thursday?', 'move pull to thursday and legs to saturday',
    'move legs to yesterday', 'move bench to thursday', 'skip legs today', 'I want to move pull to thursday'])('leaves "%s" to the Coach', async (text) => {
    const { say, all } = await week();
    const before = all();
    expect((await say(text)).coach).toBe(true);
    expect(all()).toEqual(before);
  });

  it('says without a key that nothing is planned then', async () => {
    const { say } = await week(true);
    expect((await say('move my workout to tomorrow')).text).toMatch(/No workout is planned on Tue 22 Dec/);
    expect((await say('move push b to thursday')).text).toMatch(/isn’t planned in the next two weeks/);
  });
});
