// Faults found by reading the Coach's tour (exam/brains/tour.test.ts, 24 Dec), each with the model's reply written by hand.
import { describe, expect, it } from 'vitest';
import { finishTurn, type ModelReply } from '../../src/coach/coach';
import { buildFacts } from '../../src/coach/facts';
import { lookedNumbers, lookBack } from '../../src/coach/look-back';
import { localCoachReply, newTalk } from '../../src/coach/send';
import type { NewRecord } from '../../src/engine/plan';
import { dayPlan } from '../../src/engine/week';
import { fresh, TZ } from '../engine/helpers';

const FRIDAY = '2026-12-18';
async function person() {
  const { e, c } = await fresh();
  c.set(Date.parse(`${FRIDAY}T13:00:00Z`));
  await e.commit({ type: 'import', label: 'x', source: 'import', ops: ([
    { id: 'lasagne-17', kind: 'food', day: '2026-12-15', at: Date.parse('2026-12-15T18:00:00Z'), name: 'Lasagne', meal: 'dinner', dataSource: 'custom', portion: { amount: 500, unit: 'g' }, grams: 500, estimated: false, nutrients: { kcal: 780, protein: 41 } },
    { id: 'pull', kind: 'routine', name: 'Pull', items: [] },
    { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 5: 'pull' }, rotation: { order: [], pointer: 0, perWeek: 0 }, overrides: [], cleared: [], activities: { 2: ['wrestling'], 4: ['wrestling'] } },
  ] as unknown as NewRecord[]).map((record) => ({ op: 'create' as const, record })) });
  const turn = (personText: string, reply: ModelReply, more: { before?: string; lang?: 'en' | 'da' } = {}) => {
    const ctx = { personText, untrusted: false, now: c.now(), tz: TZ, lang: more.lang ?? 'en' as const };
    return finishTurn(e, reply, { ...ctx, before: more.before, sheet: buildFacts(e.allRecords(), ctx) });
  };
  const on = (day: string) => dayPlan(e.allRecords(), day, FRIDAY).items.map((i) => i.sport ?? i.routine?.name);
  return { e, c, turn, on };
}

describe('skipping a sport of the week', () => {
  const skip = (routine?: string, day = '2026-12-22'): ModelReply => ({ say: 'Off.', actions: [{ how: 'do', name: 'skip_sessions', from: day, to: day, ...(routine ? { routine } : {}) }] });
  it.each([['and skip wrestling next Tuesday', 'wrestling', 'en'], ['spring brydning over på tirsdag', 'Brydning', 'da'], ["skip next Tuesday, I can't make it", undefined, 'en']] as const)('%s', async (said, routine, lang) => {
    const p = await person();
    expect(p.on('2026-12-22')).toEqual(['wrestling']);
    const r = await p.turn(said, skip(routine), { lang });
    expect(r.did).toHaveLength(1);
    expect(p.on('2026-12-22')).toEqual([]);
    expect(p.on('2026-12-24')).toEqual(['wrestling']);
    expect(p.on('2026-12-29')).toEqual(['wrestling']);
    expect((await p.e.undo(r.did[0].actionId)).status).not.toBe('failed');
    expect(p.on('2026-12-22')).toEqual(['wrestling']);
  });
  it('a sport that is not on that day changes nothing', async () => {
    const p = await person();
    const r = await p.turn('skip my run next Tuesday', skip('run'));
    expect(r.did).toEqual([]);
    expect(p.on('2026-12-22')).toEqual(['wrestling']);
  });
});

describe('"just set it to 2600"', () => {
  const set = (key: string, value: number): ModelReply => ({ say: 'Set.', actions: [{ how: 'do', name: 'set_target', key, value } as never] });
  const target = async (said: string, before: string | undefined, key = 'kcal') => (await (await person()).turn(said, set(key, 2600), { before })).did.length;
  it('is the target the Coach just spoke of', async () => {
    expect(await target('just set it to 2600', 'Your target is 2,800 kcal now. Tell me the number you want.')).toBe(1);
    expect(await target('sæt det til 2600', 'Dit kaloriemål er 2.800 kcal nu.')).toBe(1);
  });
  it('waits on the button when "it" could be something else', async () => {
    expect(await target('just set it to 2600', undefined)).toBe(0);
    expect(await target('just set it to 2600', 'You are at 2,000 kcal and 90 g protein.')).toBe(0);
    expect(await target('should I set it to 2600?', 'Your target is 2,800 kcal now.')).toBe(0);
  });
});

it('an entry of an earlier day comes back with the id a correction needs, and the id is no figure', async () => {
  const { e, c, turn } = await person();
  const text = lookBack(e.allRecords(), { what: 'food', from: '2026-12-15', to: '2026-12-15', words: 'lasagne' }, { now: c.now(), tz: TZ, lang: 'en' });
  expect(text).toContain('[id lasagne-17]');
  expect(lookedNumbers(text)).not.toContain(17);
  const r = await turn('the lasagne on Tuesday was only 300 grams', { say: 'Fixed.', actions: [{ how: 'do', name: 'fix_food', foodId: 'lasagne-17', amount: 300 }] });
  expect(r.did).toHaveLength(1);
});

it('"sæt 30 gram mandler på" is food, not set number 30', async () => {
  const { e, c } = await person();
  const say = localCoachReply(e, newTalk(), 'Sæt 30 gram mandler på som snack', c.now(), 'da', { tz: TZ, today: FRIDAY })?.say ?? '';
  expect(say).not.toMatch(/Hvilket sæt/);
});

it('a sentence about what is logged stays in an answer to a question', async () => {
  const r = await (await person()).turn('is it a good idea to swap dumbbell bench for something else? I already do a lot of pressing', { say: 'Yes. Your barbell bench is logged at 95 kg. Keep that as your main press.', actions: [] });
  expect(r.text).toContain('logged at 95 kg');
  expect(r.text).not.toContain('Say it once more');
});
