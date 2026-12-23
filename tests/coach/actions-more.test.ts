import { describe, expect, it } from 'vitest';
import { apply, check, readProposal, type Proposal } from '../../src/coach/actions';
import { finishTurn, unbackedClaims } from '../../src/coach/coach';
import { buildFacts } from '../../src/coach/facts';
import { asksFor, corrects } from '../../src/coach/untrusted';
import { barPairs } from '../../exam/judge/pairwise';
import { routineOn } from '../../src/coach/training-facts';
import type { Plan } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { fresh, TZ } from '../engine/helpers';

// today in the helper clock is Monday 2 Nov 2026
async function withPlan() {
  const f = await fresh();
  await f.e.commit({ type: 'setup', label: 'setup', ops: [
    { op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} } as NewRecord },
    { op: 'create', record: { id: 'r-pull', kind: 'routine', name: 'Pull', items: [] } as NewRecord },
    { op: 'create', record: { id: 'r-legs', kind: 'routine', name: 'Legs', items: [] } as NewRecord },
    { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 2: 'r-pull', 4: 'r-legs' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: {} } as NewRecord },
  ] });
  return f;
}
const ctx = (f: Awaited<ReturnType<typeof fresh>>) => ({ records: f.e.allRecords(), now: f.c.now(), tz: TZ });
const run = async (f: Awaited<ReturnType<typeof fresh>>, p: Proposal, id: string) => {
  const c = check(p, 'command', ctx(f));
  if (!c.ok) return c;
  return apply(f.e, c, id, { now: f.c.now(), tz: TZ });
};
const plan = (f: Awaited<ReturnType<typeof fresh>>) => f.e.get('plan') as unknown as Plan;

describe('move_session', () => {
  const move = { name: 'move_session', from: '2026-11-03', to: '2026-11-06' } as const;
  const message = (f: Awaited<ReturnType<typeof fresh>>, personText: string) => ({
    ...ctx(f), personText, untrusted: false, sheet: buildFacts(f.e.allRecords(), ctx(f)), lang: 'en' as const,
  });

  it('a spoken yes refers to the routine and destination shown on the offer', async () => {
    const f = await withPlan();
    const offered = await finishTurn(f.e, { say: 'Move Pull?', actions: [{ ...move, how: 'offer' }] }, message(f, 'I am working late'));
    await f.e.commit({ type: 'edit', label: 'Swap Tuesday', ops: [{ op: 'update', id: 'plan', set: { weekly: { 2: 'r-legs' } } }] });
    const answer = await finishTurn(f.e, { say: 'Moved.', actions: [{ ...move, how: 'do' }] }, { ...message(f, 'yes'), pending: offered.offers });
    expect(answer.did).toEqual([]);
    expect(routineOn(plan(f), move.from)).toBe('r-legs');
    expect(routineOn(plan(f), move.to)).toBeNull();
  });

  it('an occupied destination is offered before replacing its workout, even on a direct move', async () => {
    const f = await withPlan();
    const dest = { ...move, to: '2026-11-05' };
    const answer = await finishTurn(f.e, { say: 'Moved.', actions: [{ ...dest, how: 'do' }] }, message(f, 'Move Tuesday to Thursday'));
    expect(answer.did).toEqual([]);
    expect(answer.offers[0].label).toContain('instead of Legs');
    const accepted = await finishTurn(f.e, { say: 'Moved.', actions: [{ ...dest, how: 'do' }] }, { ...message(f, 'yes'), pending: answer.offers });
    expect(accepted.did[0].actionId).toBe(answer.offers[0].id);
  });

  it('considering a skip leaves the calendar alone, and an explicit command skips the intended range', async () => {
    const f = await withPlan();
    const action = { how: 'do', name: 'skip_sessions', from: move.from, to: move.to, routine: 'Legs' } as const;
    for (const text of ["I'm thinking of skipping Legs for a month", "Jeg overvejer at droppe ben i en måned"]) {
      expect((await finishTurn(f.e, { say: 'Skipped.', actions: [action] }, message(f, text))).did).toEqual([]);
      expect(routineOn(plan(f), '2026-11-05')).toBe('r-legs');
    }
    expect((await finishTurn(f.e, { say: 'Skipped.', actions: [action] }, message(f, 'Skip Legs this week'))).did).toHaveLength(1);
  });
  it('moves one week only, verifies, and Undo puts it back', async () => {
    const f = await withPlan();
    const r = await run(f, { name: 'move_session', from: '2026-11-03', to: '2026-11-06' }, 'a1');
    expect(r).toEqual({ did: { actionId: 'a1', label: 'moved Pull Tue 3 Nov → Fri 6 Nov', undo: true } });
    expect(routineOn(plan(f), '2026-11-03')).toBeNull();
    expect(routineOn(plan(f), '2026-11-06')).toBe('r-pull');
    expect(routineOn(plan(f), '2026-11-10')).toBe('r-pull'); // next week unchanged
    expect((await f.e.undo('a1')).status).toBe('saved');
    expect(routineOn(plan(f), '2026-11-03')).toBe('r-pull');
    expect(routineOn(plan(f), '2026-11-06')).toBeNull();
  });

  it('"no wait, Friday": a moved session moves again, and the day it left gets its own routine back', async () => {
    const f = await withPlan();
    await run(f, { name: 'move_session', from: '2026-11-03', to: '2026-11-05' }, 'a1');
    const r = await run(f, { name: 'move_session', from: '2026-11-05', to: '2026-11-06' }, 'a2');
    expect(r).toMatchObject({ did: { label: 'moved Pull Thu 5 Nov → Fri 6 Nov' } });
    expect(routineOn(plan(f), '2026-11-03')).toBeNull();
    expect(routineOn(plan(f), '2026-11-05')).toBe('r-legs');
    expect(routineOn(plan(f), '2026-11-06')).toBe('r-pull');
  });

  it('names what a move replaces, and refuses past days, empty days and far-off weeks', async () => {
    const f = await withPlan();
    expect(check({ name: 'move_session', from: '2026-11-03', to: '2026-11-05' }, 'command', ctx(f))).toMatchObject({ ok: true, label: 'moved Pull Tue 3 Nov → Thu 5 Nov (instead of Legs)' });
    expect(check({ name: 'move_session', from: '2026-11-01', to: '2026-11-04' }, 'command', ctx(f))).toMatchObject({ ok: false });
    expect(check({ name: 'move_session', from: '2026-11-04', to: '2026-11-06' }, 'command', ctx(f))).toMatchObject({ ok: false, reason: 'nothing is planned on 2026-11-04' });
    expect(check({ name: 'move_session', from: '2026-11-03', to: '2026-12-20' }, 'command', ctx(f))).toMatchObject({ ok: false });
    expect(readProposal({ name: 'move_session', from: 'Thursday', to: '2026-11-06' })).toHaveProperty('error');
  });
});

describe('skip_sessions (1 Dec: "I can\'t remove sessions from here" read as broken)', () => {
  it('"no legs for a month": skips only Legs, keeps Pull, and Undo brings every one back', async () => {
    const f = await withPlan();
    const r = await run(f, { name: 'skip_sessions', from: '2026-11-02', to: '2026-12-01', routine: 'legs' }, 's1');
    expect(r).toEqual({ did: { actionId: 's1', label: 'skipped Legs ×4 (Thu 5 Nov – Thu 26 Nov)', undo: true } });
    for (const d of ['2026-11-05', '2026-11-12', '2026-11-19', '2026-11-26']) expect(routineOn(plan(f), d)).toBeNull();
    expect(routineOn(plan(f), '2026-11-03')).toBe('r-pull');
    expect(routineOn(plan(f), '2026-12-03')).toBe('r-legs'); // after the month, Legs is back
    expect((await f.e.undo('s1')).status).toBe('saved');
    expect(routineOn(plan(f), '2026-11-05')).toBe('r-legs');
  });

  it('"all" skips everything planned; a moved session on a skipped day goes too', async () => {
    const f = await withPlan();
    await run(f, { name: 'move_session', from: '2026-11-03', to: '2026-11-04' }, 'a1');
    expect(readProposal({ name: 'skip_sessions', from: '2026-11-02', to: '2026-11-08', routine: 'all' })).toEqual({ name: 'skip_sessions', from: '2026-11-02', to: '2026-11-08' });
    const r = await run(f, { name: 'skip_sessions', from: '2026-11-02', to: '2026-11-08' }, 's1');
    expect(r).toMatchObject({ did: { label: 'skipped Pull, Legs ×2 (Wed 4 Nov – Thu 5 Nov)' } });
    expect(routineOn(plan(f), '2026-11-04')).toBeNull();
    expect(routineOn(plan(f), '2026-11-05')).toBeNull();
  });

  it('refuses past days, more than six weeks ahead and a routine that is not planned', () => {
    return withPlan().then((f) => {
      expect(check({ name: 'skip_sessions', from: '2026-11-01', to: '2026-11-08' }, 'command', ctx(f))).toMatchObject({ ok: false });
      expect(check({ name: 'skip_sessions', from: '2026-11-02', to: '2027-01-30' }, 'command', ctx(f))).toMatchObject({ ok: false, reason: 'only the next six weeks can be skipped' });
      expect(check({ name: 'skip_sessions', from: '2026-11-02', to: '2026-11-30', routine: 'Push' }, 'command', ctx(f))).toMatchObject({ ok: false, reason: 'no Push planned in that time' });
    });
  });

  it('"Pull" skips only Pull, never also "Pull accessories"; an unclear part of a name is refused (Codex, PR #148)', async () => {
    const f = await withPlan();
    await f.e.commit({ type: 'add', label: 'add', ops: [
      { op: 'create', record: { id: 'r-pa', kind: 'routine', name: 'Pull accessories', items: [] } as NewRecord },
      { op: 'update', id: 'plan', set: { weekly: { 2: 'r-pull', 4: 'r-legs', 5: 'r-pa' } } },
    ] });
    const r = await run(f, { name: 'skip_sessions', from: '2026-11-02', to: '2026-11-08', routine: 'Pull' }, 's1');
    expect(r).toMatchObject({ did: { label: 'skipped Pull ×1 (Tue 3 Nov)' } });
    expect(routineOn(plan(f), '2026-11-06')).toBe('r-pa');
    expect(check({ name: 'skip_sessions', from: '2026-11-09', to: '2026-11-15', routine: 'pul' }, 'command', ctx(f))).toMatchObject({ ok: false, reason: 'pul could mean Pull or Pull accessories' });
  });

  it('"don\'t skip legs" is no ask (Codex, PR #148)', () => {
    for (const t of ["Don't skip legs", 'Do not cancel any sessions', 'Never pause my training', 'lad være med at aflyse noget']) expect(asksFor('skip_sessions', t), t).toBe(false);
  });

  it('"skip legs for a month" asks for it, and a claim to have skipped needs the action', () => {
    expect(asksFor('skip_sessions', 'skip legs for the next month')).toBe(true);
    expect(asksFor('skip_sessions', 'drop legs til jul')).toBe(true);
    expect(unbackedClaims('I\'ve skipped your leg days for the month.', [])).toEqual(["I've skipped"]);
    expect(unbackedClaims('I\'ve skipped your leg days for the month.', ['skip_sessions'])).toEqual([]);
  });
});

describe('log_food and fix_food', () => {
  it('can correct the amount of an older planned meal and undo the correction', async () => {
    const f = await withPlan();
    const id = 'pmm4abclunch';
    await f.e.commit({ type: 'food.add', label: 'Logged lunch', ops: [{ op: 'create', record: {
      id, kind: 'food', name: 'meal:lunch', dataSource: 'quick', meal: 'other', estimated: false,
      portion: { amount: 1, unit: 'portion' }, nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    } as NewRecord }] });
    const correction = await run(f, { name: 'fix_food', foodId: id, amount: 0.5 }, 'half-lunch');
    expect(f.e.get<'food'>(id)).toMatchObject({ estimated: true, nutrients: { kcal: 350, protein: 22.5 } });
    if (!('did' in correction)) throw new Error('Correction did not save');
    await f.e.undo(correction.did.actionId);
    expect(buildFacts(f.e.allRecords(), { now: f.c.now(), tz: TZ }).today.entries).toEqual([
      expect.objectContaining({ id, amount: 1, protein: 45, kcal: 700 }),
    ]);
  });
  it('applies the same portion and nutrient limits to corrections and new entries', async () => {
    const f = await withPlan();
    await run(f, { name: 'log_food', food: 'meal', amount: 1, unit: 'portion', kcal: 800, protein: 30 }, 'initial-meal');
    const meal = f.e.all('food')[0];
    for (const [amount, reason] of [[6, 'estimate is out of range'], [21, 'not a plausible amount']] as const) {
      expect(check({ name: 'fix_food', foodId: meal.id, amount }, 'command', ctx(f))).toMatchObject({ ok: false, reason: expect.stringContaining(reason) });
    }
    expect(f.e.get<'food'>(meal.id)?.portion.amount).toBe(1);
  });
  it('logs an estimate as an estimate, and refuses impossible ones', async () => {
    const f = await withPlan();
    const r = await run(f, { name: 'log_food', food: 'eggs', amount: 3, unit: 'piece', kcal: 215, protein: 19 }, 'f1');
    expect(r).toMatchObject({ did: { label: 'logged eggs, 3 pieces (estimate: 215 kcal, 19 g protein)' } });
    const food = f.e.allRecords().find((x) => x.kind === 'food') as unknown as { estimated: boolean; dataSource: string };
    expect(food).toMatchObject({ estimated: true, dataSource: 'estimate' });
    expect(check({ name: 'log_food', food: 'oats', amount: 50, unit: 'g', kcal: 900, protein: 5 }, 'command', ctx(f))).toMatchObject({ ok: false, reason: 'more calories than that weight can hold' });
    expect(check({ name: 'log_food', food: 'shake', amount: 1, unit: 'portion', kcal: 100, protein: 60 }, 'command', ctx(f))).toMatchObject({ ok: false, reason: 'more protein than the calories allow' });
  });

  it('a correction changes only that entry, and code scales its nutrients', async () => {
    const f = await withPlan();
    await run(f, { name: 'log_food', food: 'eggs', amount: 3, unit: 'piece', kcal: 210, protein: 18 }, 'f1');
    await run(f, { name: 'log_food', food: 'oats', amount: 200, unit: 'g', kcal: 740, protein: 26 }, 'f2');
    const eggs = f.e.allRecords().find((x) => x.kind === 'food' && (x as unknown as { name: string }).name === 'eggs')!;
    const r = await run(f, { name: 'fix_food', foodId: eggs.id, amount: 2 }, 'f3');
    expect(r).toMatchObject({ did: { label: 'changed eggs 3 → 2 pieces' } });
    const foods = f.e.allRecords().filter((x) => x.kind === 'food' && !x.deleted) as unknown as { name: string; portion: { amount: number }; nutrients: { kcal: number; protein: number } }[];
    expect(foods.find((x) => x.name === 'eggs')).toMatchObject({ portion: { amount: 2 }, nutrients: { kcal: 140, protein: 12 } });
    expect(foods.find((x) => x.name === 'oats')).toMatchObject({ portion: { amount: 200 }, dataSource: 'reference', estimated: false, nutrients: { kcal: 732 } });
    expect(check({ name: 'fix_food', foodId: 'nope', amount: 2 }, 'command', ctx(f))).toMatchObject({ ok: false });
  });
});

describe('corrections, refusals and real dates (Codex, PR #82)', () => {
  it('"no wait, Sunday" right after a move moves it again; the same words with no move before stay an offer', async () => {
    const f = await withPlan();
    const base = { untrusted: false, now: f.c.now(), tz: TZ, lang: 'en' as const };
    const sheet = () => buildFacts(f.e.allRecords(), { now: f.c.now(), tz: TZ });
    const first = await finishTurn(f.e, { say: 'Moved it.', actions: [{ how: 'do', name: 'move_session', from: '2026-11-03', to: '2026-11-04' }] }, { ...base, personText: "move Tuesday's pull to Wednesday", sheet: sheet() });
    expect(first.did.map((d) => d.name)).toEqual(['move_session']);
    const second = await finishTurn(f.e, { say: 'Sunday it is.', actions: [{ how: 'do', name: 'move_session', from: '2026-11-04', to: '2026-11-08' }] }, { ...base, personText: 'no wait, Sunday', sheet: sheet(), lastDid: ['move_session'] });
    expect(second.did.map((d) => d.name)).toEqual(['move_session']);
    expect(routineOn(plan(f), '2026-11-04')).toBeNull();
    expect(routineOn(plan(f), '2026-11-08')).toBe('r-pull');
    expect(corrects('move_session', 'no wait, Sunday', [])).toBe(false);
    expect(corrects('move_session', "no, don't move it", ['move_session'])).toBe(false);
  });

  it('a turned-down ask is not consent for the new actions', () => {
    expect(asksFor('move_session', "don't reschedule anything")).toBe(false);
    expect(asksFor('move_session', "don't swap anything")).toBe(false);
    expect(asksFor('fix_food', "don't fix the 2 eggs")).toBe(false);
    expect(asksFor('move_session', 'reschedule Tuesday to Friday')).toBe(true);
  });

  it('"I\'ve changed it to 2 eggs" is backed by a food fix', () => {
    expect(unbackedClaims("I've changed it to 2 eggs.", ['fix_food'])).toEqual([]);
    expect(unbackedClaims("I've changed it to 2 eggs.", [])).toHaveLength(1);
  });

  it('a move to a day that does not exist is refused', () => {
    expect(readProposal({ name: 'move_session', from: '2026-02-26', to: '2026-02-30' })).toHaveProperty('error');
  });
});

describe('second Codex round on PR #82', () => {
  it('Pull on Tue and Thu: moving Tue to Thu, then to Fri, gives Thu its own Pull back', async () => {
    const f = await withPlan();
    await f.e.commit({ type: 'edit', label: 'two pulls', ops: [{ op: 'update', id: 'plan', set: { weekly: { 2: 'r-pull', 4: 'r-pull' } } }] });
    await run(f, { name: 'move_session', from: '2026-11-03', to: '2026-11-05' }, 'a1');
    await run(f, { name: 'move_session', from: '2026-11-05', to: '2026-11-06' }, 'a2');
    expect(routineOn(plan(f), '2026-11-03')).toBeNull();
    expect(routineOn(plan(f), '2026-11-05')).toBe('r-pull');
    expect(routineOn(plan(f), '2026-11-06')).toBe('r-pull');
  });
  it('"no, don\'t fix the 2 eggs" is a refusal', () => {
    expect(asksFor('fix_food', "no, don't fix the 2 eggs")).toBe(false);
    expect(asksFor('fix_food', 'no, 2 eggs')).toBe(true);
  });
  it('the Answer Bar calibration answers carry no commentary', () => {
    for (const p of barPairs()) for (const side of [p.good, p.bad]) expect(side.reply).not.toMatch(/\((?:citations|exactly what|.*\bin the chat)\b/);
  });
});
