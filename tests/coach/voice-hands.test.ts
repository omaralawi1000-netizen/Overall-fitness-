import { IDBFactory } from 'fake-indexeddb';
import { expect, it } from 'vitest';
import type { ModelReply } from '../../src/coach/coach';
import { Engine } from '../../src/engine/engine';
import { hands } from '../../tools/voice-test/page/hands';
import { person } from '../../tools/voice-test/page/person';

const TZ = 'Europe/Copenhagen', NOW = Date.parse('2026-12-24T14:00:00+01:00');
async function talk(now = NOW, replies?: ModelReply[]) {
  const e = await Engine.open({ idb: new IDBFactory(), name: 'a2.voice', now: () => now, tz: () => TZ });
  await e.commit({ type: 'import', label: 'made-up person', source: 'import', ops: person(now, TZ).map((record) => ({ op: 'create' as const, record })) });
  let usd = 0;
  const ask = replies && (async () => ({ reply: replies.shift(), usd: 0.01, ms: 1 }));
  return { e, h: hands(e, { now: () => now, tz: TZ, changed: () => {}, ...(ask ? { ask } : {}), spent: (x) => { usd += x; } }), spent: () => usd };
}
const skyr = { food: 'Skyr', amount: 500, unit: 'g', kcal: 315, protein: 55 };

it('writes down spoken food with the day\'s sums, and takes it back', async () => {
  const { h } = await talk();
  const before = await h.run('today', {});
  const r = await h.run('log_food', { foods: [skyr, { food: 'Cornflakes', amount: 30, unit: 'g', kcal: 113, protein: 2 }], meal: 'clock', day: '' });
  expect(r.match(/SAVED: /gu)).toHaveLength(2);
  expect(r).toMatch(/Today now: .*protein/u);
  const id = /\[id (\S+)\]/u.exec(r)![1];
  expect(await h.run('fix_entry', { id, change: 'amount', amount: 400 })).toContain('500');
  for (let i = 0; i < 3; i++) expect(await h.run('undo_last', {})).toContain('UNDONE');
  expect(await h.run('undo_last', {})).toBe('NOTHING TO UNDO');
  expect(await h.run('today', {})).toBe(before);
});

it('runs a workout: what is next, sets, finish', async () => {
  const { h } = await talk();
  expect(await h.run('workout', { step: 'now', routine: '' })).toContain('Planned today: Push');
  expect(await h.run('workout', { step: 'start', routine: '' })).toMatch(/STARTED[\s\S]*Bench Press, set 1 of 3, aim 9\d/u);
  expect(await h.run('log_sets', { exercise: '', sets: 1, reps: 6, kg: 95, day: '' })).toMatch(/SAVED[\s\S]*set 2 of 3/u);
  expect(await h.run('workout', { step: 'finish', routine: '' })).toContain('95 kg x 6');
  expect(h.changes().map((c) => c.label)).toEqual(['started Push', expect.stringContaining('Bench Press'), 'finished Push']);
});

it('moves a day when told, waits for a yes when it only suggests, and hears a tap on the screen', async () => {
  const { h, e } = await talk();
  const move = { change: 'move', routine: 'Push', exercise: '', to: '2026-12-25 both', when: '2026-12-24', told: 'yes' };
  expect(await h.run('change_plan', move)).toMatch(/^SAVED/u);
  await h.undo(h.changes()[0].id);
  const swap = { change: 'swap', routine: 'Push', exercise: 'incline dumbbell press', to: '', when: 'every time', told: 'no' };
  const offered = await h.run('change_plan', swap);
  expect(offered).toMatch(/^NOT SAVED YET/u);
  expect(offered).toContain('they undid');
  const items = () => JSON.stringify(e.get('r-push'));
  const was = items();
  await h.accept(h.changes().find((c) => c.state === 'offer')!.id);
  expect(items()).not.toBe(was);
  expect(await h.run('today', {})).toContain('they tapped yes');
});

it('looks back and logs the rest', async () => {
  const { h } = await talk();
  expect(await h.run('look_back', { what: 'health', from: '2026-12-17', to: '2026-12-24', words: '' })).toMatch(/5 h 18/u);
  expect(await h.run('log_other', { what: 'water', amount: 500, sport: '', day: '' })).toContain('SAVED');
  expect(await h.run('log_other', { what: 'weight', amount: 82.4, sport: '', day: '' })).toContain('SAVED');
  expect(await h.run('log_other', { what: 'sport', amount: 90, sport: 'wrestling', day: '2026-12-23' })).toContain('SAVED');
  expect(await h.run('set_target', { what: 'kcal', value: 2240 })).toMatch(/SAVED[\s\S]*2,240/u);
  expect(await h.run('log_food', { foods: [], meal: 'clock', day: '' })).toContain('NOT SAVED');
});

it('has today planned and eaten at any hour, and nothing in the future', async () => {
  for (const iso of ['2026-12-24T00:10:00+01:00', '2026-12-24T05:30:00+01:00', '2027-03-28T23:50:00+02:00']) {
    const now = Date.parse(iso), { e, h } = await talk(now);
    expect(e.allRecords().every((r) => !('at' in r) || (r.at ?? 0) <= now)).toBe(true);
    expect(await h.run('workout', { step: 'now', routine: '' })).toContain('Push');
    expect(h.prompt('tools')).toContain('Skyr');
  }
});

it('hands a hard question to our own Coach: its idea waits for a yes, by tap or in words', async () => {
  const less = (how: 'offer'): ModelReply => ({ say: 'Eat 200 kcal less for three weeks. Want that?', actions: [{ how, name: 'set_target', key: 'kcal', value: 2450 }] });
  const { e, h, spent } = await talk(NOW, [less('offer'), less('offer')]);
  const kcal = () => e.get<'settings'>('settings')!.targets.kcal, was = kcal();
  expect(await h.run('ask_coach', { question: 'How do I lose a bit without losing strength?' })).toMatch(/200 kcal less[\s\S]*NOT SAVED YET/u);
  expect(kcal()).toBe(was);
  await h.accept(h.changes()[0].id);
  expect([kcal(), h.changes()[0].state]).toEqual([2450, 'done']);
  await h.undo(h.changes()[0].id);
  expect(kcal()).toBe(was);
  expect(await h.run('ask_coach', { question: 'What would you do then?' })).toContain('NOT SAVED YET');
  expect(await h.run('do_idea', { idea: '' })).toMatch(/^SAVED: /u);
  expect(await h.run('do_idea', { idea: '' })).toContain('NOTHING IS WAITING');
  expect(kcal()).toBe(2450);
  expect(h.changes().map((c) => c.state)).toEqual(['undone', 'done']);
  expect(spent()).toBeCloseTo(0.02);
  expect(await (await talk()).h.run('ask_coach', { question: 'Why?' })).toContain('NOT POSSIBLE');
});
