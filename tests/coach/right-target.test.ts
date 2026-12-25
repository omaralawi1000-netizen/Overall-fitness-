/** Codex read the Coach's hands on 24 Dec: nine places where an ordinary "undo", "no, 89" or tap changed the wrong thing or the wrong number. Each one as it was played. */
import { afterEach, describe, expect, it } from 'vitest';
import { CHAT_KEYS, coachChat, type Kept, type Msg } from '../../src/coach/chat';
import type { ModelReply } from '../../src/coach/coach';
import { buildFacts } from '../../src/coach/facts';
import type { Engine } from '../../src/engine/engine';
import type { FoodLog, WorkSet } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { startSession } from '../../src/engine/workout';
import { itemFoods } from '../../src/food/items';
import { changeFood } from '../../src/food/log';
import { fresh, TZ } from '../engine/helpers';

type Act = ModelReply['actions'][number];
const TODAY = '2026-11-02'; // a Monday, 10:00
const engines: Engine[] = [];
afterEach(() => engines.splice(0).forEach((e) => e.close()));
const as = (r: object) => r as unknown as NewRecord;

async function phone(records: object[] = [], lang: 'en' | 'da' = 'en') {
  const { e, c } = await fresh(); engines.push(e);
  if (records.length) await e.commit({ type: 'seed', label: 'seed', source: 'system', ops: records.map((r) => ({ op: 'create' as const, record: as(r) })) });
  const map = new Map<string, string>(), next: ModelReply[] = [];
  const kept: Kept = { get: (k, d) => (map.has(k) ? JSON.parse(map.get(k)!) : d), put: (k, v) => { map.set(k, JSON.stringify(v)); return true; } };
  const chat = coachChat({ engine: () => e, kept, lang: () => lang, tz: () => TZ, now: c.now, hasKey: () => true,
    ask: async () => { const reply = next.shift(); return reply ? { reply, usd: 0, ms: 0 } : { error: 'the Coach was asked', usd: 0, ms: 0 }; } });
  /** what he says; `actions` when the Coach itself has to answer */
  const say = async (text: string, ...actions: Act[]) => {
    if (actions.length) next.push({ say: 'Okay.', actions });
    chat.mine(text);
    const r = await chat.answer(text);
    c.tick(60_000);
    if (!r.ok) throw Error(r.error);
    return r.msg;
  };
  return { e, c, chat, say, kept, foods: () => e.all('food') as FoodLog[] };
}

describe('undo and old buttons', () => {
  it('"undo that" after his own tap on Undo asks about the one before it, and takes nothing', async () => {
    const { chat, say, foods, e } = await phone();
    await say('200 g skyr');
    const water = await say('500 ml water');
    expect(await chat.undo(water.id, water.a!.did[0].actionId)).toBe(true);
    const r = await say('undo that');
    expect([r.a!.did.length, foods().length]).toEqual([0, 1]);
    expect(r.text).toMatch(/water.*is undone already.*Undo “.*kyr.*too\?/);
    // and a yes still does it
    await say('yes');
    expect(foods()).toEqual([]);
    expect(e.all('water')).toEqual([]);
  });

  it('an old Delete button leaves an entry he has changed since', async () => {
    const { e, chat, say, foods } = await phone();
    await say('200 g skyr');
    const id = foods()[0].id;
    const offer = await say('maybe that should go', { how: 'offer', name: 'delete_entry', entryId: id });
    expect(offer.a!.offer?.label).toMatch(/deleted/);
    await e.commit({ type: 'food.change', label: 'Changed skyr', source: 'tap', ops: [{ op: 'update', id, set: { grams: 250 } }] });
    expect(await chat.applyDetailed(offer.id)).toEqual({ ok: false, reason: 'the food entry changed' });
    expect(e.all('food')).toHaveLength(1);
  });

  it('"no, 89" after a tapped button means what the button did, not the water logged in between', async () => {
    const { e, chat, say } = await phone([{ id: 'bw', kind: 'bodyweight', kg: 80, day: '2026-11-01' }]);
    const asked = await say('I weigh 90 kg');
    expect(asked.a!.offer).toBeTruthy();
    await say('I drank 500 ml water');
    expect(await chat.applyDetailed(asked.id)).toEqual({ ok: true });
    await say('no, 89');
    expect(e.all('water').map((w) => w.ml)).toEqual([500]);
    expect(e.all('bodyweight').filter((w) => w.day === TODAY).map((w) => w.kg)).toEqual([89]);
  });
});

describe('sets go where he said', () => {
  const gym = async () => {
    const p = await phone();
    await p.e.commit({ type: 'workout.start', label: 'Started Push', ops: startSession({ now: p.c.now(), day: TODAY, name: 'Push', slots: [
      { exerciseId: 'bench-press', sets: [{ type: 'warmup' }, {}, {}] }, { exerciseId: 'barbell-row', sets: [{}, {}] }] }).ops });
    const of = (exerciseId: string) => { const slots = p.e.all('slot').filter((x) => x.exerciseId === exerciseId).map((x) => x.id); return (p.e.all('set') as WorkSet[]).filter((x) => slots.includes(x.slotId) && x.done).map((x) => [x.type, x.done!.kg, x.done!.reps]); };
    const set = (exercise: string, kg: number, reps: number): Act => ({ how: 'do', name: 'log_sets', exercise, sets: 1, reps, kg, day: TODAY });
    return { ...p, of, set };
  };
  it('two sets in one message stay on the exercise he was on, also when it had one left', async () => {
    const { say, of, set } = await gym();
    await say('bench 80 for 8'); // the phone does that one itself
    await say('80 for 8, then 7'); // and this one (quick-sets.ts)
    expect(of('bench-press')).toEqual([['working', 80, 8], ['working', 80, 8], ['working', 80, 7]]);
    expect(of('barbell-row')).toEqual([]);
    // said with its name, the next one without still goes there
    await say('rows 60 for 10 and then 60 for 9', set('row', 60, 10), set('', 60, 9));
    expect(of('barbell-row')).toEqual([['working', 60, 10], ['working', 60, 9]]);
  });
  it('a corrected warm-up is a warm-up, never the working set', async () => {
    const { say, of, set } = await gym();
    await say('warmed up on bench, 50 for 10', set('bench warm-up', 50, 10));
    await say('bench 80 for 8'); // the phone does that one itself
    await say('no, the warm-up was 40 for 10', set('bench warm-up correction', 40, 10));
    expect(of('bench-press')).toEqual([['warmup', 40, 10], ['working', 80, 8]]);
  });
});

describe('numbers', () => {
  const bread = { id: 'own-bread', kind: 'item', type: 'food', name: 'Mors brød', basis: 'g', per100: { kcal: 250, protein: 10 }, portions: [{ id: 'p', label: '2 slices, 80 g', amount: 80 }] };
  const loaf = (over: object = {}) => ({ id: 'b', kind: 'food', day: TODAY, at: 0, tz: TZ, meal: 'lunch', name: 'Mors brød', foodRef: 'own-bread', estimated: false, dataSource: 'custom', portion: { amount: 1, unit: 'portion', label: '2 slices, 80 g' }, grams: 80, nutrients: { kcal: 200, protein: 8 }, ...over });
  it.each([['no, 3', 120], ['no, 3 slices', 120], ['nej, 4 stk', 160], ['no, 2 portions', 160], ['no, 120 g', 120]] as const)('a portion of two slices, "%s": %i g', async (text, grams) => {
    const { e, say, foods } = await phone([bread]);
    await say('two slices of bread', { how: 'do', name: 'log_food', food: 'Mors brød', amount: 1, unit: 'portion', kcal: 200, protein: 8 });
    const id = foods()[0].id, { id: _id, kind: _k, ...set } = loaf();
    await e.commit({ type: 'seed', label: 'seed', source: 'system', ops: [{ op: 'update', id, set }] });
    await say(text);
    expect(foods()[0].grams).toBe(grams);
    expect(foods()[0].nutrients.kcal).toBe(grams * 2.5);
  });

  it('an old entry keeps its own numbers when the food changed since; an unchanged food is worked out exactly', async () => {
    const { e } = await phone([{ ...bread, per100: { kcal: 200, protein: 10 } }]);
    const foods = itemFoods(e.allRecords()), old = loaf({ portion: { amount: 100, unit: 'g' }, grams: 100, nutrients: { kcal: 100, protein: 5 } }) as unknown as FoodLog;
    const of = (rec: FoodLog, amount: number) => { const r = changeFood(rec, { qty: { amount, unit: 'g' } }, { foods }); return 'error' in r ? r : (r.action.ops![0] as unknown as { set: { nutrients: object } }).set.nutrients; };
    expect(of(old, 150)).toEqual({ kcal: 150, protein: 7.5 });
    expect(of({ ...old, grams: 1, portion: { amount: 1, unit: 'g' }, nutrients: { kcal: 2, protein: 0.1 } }, 100)).toEqual({ kcal: 200, protein: 10 });
  });

  it('1 g heard and 100 g meant is 100 g of skyr, not a hundred times a rounded calorie', async () => {
    const { say, foods, c } = await phone();
    await say('100 g skyr'); c.tick(3_600_000);
    const right = foods()[0].nutrients.kcal;
    await say('1 g skyr');
    const one = foods().find((f) => f.grams === 1)!;
    await say('that should be 100 grams', { how: 'do', name: 'fix_food', foodId: one.id, amount: 100 });
    expect(foods().map((f) => f.nutrients.kcal)).toEqual([right, right]);
  });

  it('a day marked complete with nothing on it counts as nothing eaten', async () => {
    const day = (d: string, kcal?: number) => [...(kcal ? [loaf({ id: `f${d}`, day: d, nutrients: { kcal, protein: 100 } })] : []), { id: `n${d}`, kind: 'dayNote', day: d, foodComplete: true }];
    const { e, c } = await phone([...day('2026-10-29', 2000), ...day('2026-10-30', 2000), ...day('2026-10-31'), ...day('2026-11-01', 2000)]);
    const s = buildFacts(e.allRecords(), { now: c.now(), tz: TZ });
    expect(s.food28.facts.find((f) => f.id === 'food28.kcalAvgComplete')?.value).toBe(1500);
  });
});

describe('after midnight', () => {
  it('"no, that was yesterday" asks which day, like logging does', async () => {
    const { e, c, say } = await phone([{ id: 'settings', kind: 'settings', language: 'en', dayStartHour: 4, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {} }]);
    c.tick(15 * 3600_000); // Tuesday 01:00
    await say('500 ml water');
    expect(e.all('water')[0].day).toBe(TODAY);
    const r = await say('no, that was yesterday');
    expect(r.text).toBe('Right now it is on Monday. Which day was it?');
    expect(e.all('water')[0].day).toBe(TODAY);
  });
});

describe('a backup brought in while the Coach is open', () => {
  it('the talk goes on with what came back, and the next message writes nothing over', async () => {
    const { chat, say, kept } = await phone();
    const old: Msg[] = [{ id: 'm1', role: 'me', text: 'my shoulder hurts', at: 1 }, { id: 'm2', role: 'co', text: 'Which movement?', at: 2 }];
    kept.put(CHAT_KEYS.msgs, old);
    chat.reread();
    expect(chat.msgs.map((m) => m.text)).toEqual(['my shoulder hurts', 'Which movement?']);
    await say('200 g skyr');
    expect(kept.get<Msg[]>(CHAT_KEYS.msgs, []).map((m) => m.text).slice(0, 3)).toEqual(['my shoulder hurts', 'Which movement?', '200 g skyr']);
  });
});
