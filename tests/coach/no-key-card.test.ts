import { afterEach, describe, expect, it } from 'vitest';
import { newTalk, send } from '../../src/coach/send';
import { coachChat } from '../../src/coach/chat';
import { asShown, CHAT_WORDS, choicesIn, dotsAtEnds, offerLabel, withDots } from '../../src/coach/words';
import type { Engine } from '../../src/engine/engine';
import type { FoodLog, WorkSet } from '../../src/engine/model';
import type { Op } from '../../src/engine/plan';
import { handover } from '../../src/contracts/live';
import { nextSet, tally } from '../../src/engine/training';
import { startSession } from '../../src/engine/workout';
import { nightOn } from '../../src/health/sleep';
import { nextUp } from '../../src/home/running';
import { bringIn, readBackupFile } from '../../src/engine/backupFile';
import { madeUpOldAven } from '../engine/fixtures/madeUp';
import { oldData } from '../engine/fixtures/oldBackup';
import { fresh, TZ } from '../engine/helpers';

const OLD = madeUpOldAven(oldData);

// The OnePlus, 27 Dec 2026: a workout with a pair of exercises, talked through on a phone without a key
const engines: Engine[] = [];
afterEach(() => engines.splice(0).forEach((e) => e.close()));

const planned = (n: number, p: { kg?: number; reps: number }) => Array.from({ length: n }, () => ({ planned: p }));
/** a workout of these, under way */
const gym = async (slots: Parameters<typeof startSession>[0]['slots'], before?: typeof slots, lang?: 'da') => {
  const p = await phone({ gym: false, ...(lang ? { lang } : {}) });
  if (before) {
    const { ops } = startSession({ id: 'old', now: p.c.now() - 7 * 86_400_000, day: '2026-10-26', name: 'Before', slots: before }), at = p.c.now() - 7 * 86_400_000 + 3_600_000;
    await p.e.commit({ type: 'old', label: 'Before', ops: ops.map((o) => (o.op !== 'create' ? o : o.record.kind === 'set' ? { ...o, record: { ...o.record, done: { ...o.record.planned, at } } } : o.record.kind === 'session' ? { ...o, record: { ...o.record, state: 'finished', endedAt: at } } : o)) as Op[] });
  }
  await p.e.commit({ type: 'start', label: 'Start', ops: startSession({ id: 's', now: p.c.now(), day: '2026-11-02', name: 'Today', slots }).ops });
  return p;
};
/** `used`: the made-up ten weeks of the phone tests are in it, and this morning's skyr, eggs, rice, water and run (OnePlus, 28 Dec: what worked in an empty app didn't there) */
async function phone(o: { gym?: false; seed?: Op[]; lang?: 'en' | 'da'; used?: true } = {}) {
  const { e, c } = await fresh(); engines.push(e);
  if (o.used) {
    c.set(Date.parse('2026-12-28T08:00:00+01:00'));
    const plan = await readBackupFile(e, OLD, { now: c.now(), tz: TZ });
    if (!plan.ok) throw new Error(plan.lines.join(' '));
    expect((await bringIn(e, plan)).status).toBe('saved');
    const morning = newTalk();
    for (const text of ['200 g skyr', '2 eggs', '200 g rice', '500 ml water', 'ran 3 km']) await send(e, morning, text, { now: c.now(), tz: TZ, lang: 'en', noKey: true, ask: async () => ({ error: 'KEY CARD', usd: 0, ms: 0 }) });
    c.tick(3 * 3_600_000);
  }
  await e.commit({ type: 'seed', label: 'Seed', source: 'system', ops: [{ op: 'create', record: { id: 'neck', kind: 'exercise', name: 'Neck bridge', muscles: ['core'], equipment: ['bodyweight'], movement: 'core', logType: 'bodyweightReps', instructions: [] } } as unknown as Op, ...(o.seed ?? [])] });
  if (o.gym !== false) await e.commit({ type: 'start', label: 'Start', ops: startSession({ id: 's', now: c.now(), day: o.used ? '2026-12-28' : '2026-11-02', name: 'Push', slots: [
    { exerciseId: 'bench-press', restSec: 90, supersetGroup: 'A', sets: planned(3, { kg: 80, reps: 8 }) }, { exerciseId: 'overhead-press', restSec: 90, supersetGroup: 'A', sets: planned(3, { kg: 50, reps: 8 }) },
    { exerciseId: 'neck', restSec: 60, sets: planned(2, { reps: 12 }) }] }).ops });
  const talk = newTalk();
  /** what the phone answered; a key card is an error here */
  const say = async (text: string) => {
    const r = await send(e, talk, text, { now: c.now(), tz: TZ, lang: o.lang ?? 'en', noKey: true, ask: async () => ({ error: 'KEY CARD', usd: 0, ms: 0 }) });
    c.tick(60_000);
    expect(r.ok, `${text}: ${r.ok ? '' : r.error}`).toBe(true);
    if (!r.ok) throw new Error(text);
    const { text: said, did, offers } = r.answer.shown;
    return { said: said.split('\n\nDid')[0], did: did.map((d) => d.label), offers: offers.map((x) => x.label) };
  };
  const all = async (...lines: string[]) => { let r = await say(lines[0]); for (const x of lines.slice(1)) r = await say(x); return r; };
  const sets = () => (e.allRecords().filter((r) => r.kind === 'set' && !r.deleted) as WorkSet[]).filter((s) => s.done).sort((a, b) => a.done!.at - b.done!.at)
    .map((s) => { const slot = e.get<'slot'>(s.slotId)!; return `${slot.exerciseId}${s.type === 'warmup' ? ' warm-up' : ''} ${s.done!.kg ?? '-'}x${s.done!.reps}`; });
  const foods = () => (e.allRecords().filter((r) => r.kind === 'food' && !r.deleted) as FoodLog[]).map((f) => `${f.name} ${f.grams}`);
  return { c, e, say, all, sets, foods };
}

describe('sets, in a pair of exercises', () => {
  it('"same again" is the last set done, also when the other of the pair is next', async () => {
    const p = await phone();
    await p.all('80 x 6', 'same again', 'same again');
    expect(p.sets()).toEqual(['bench-press 80x6', 'bench-press 80x6', 'bench-press 80x6']);
    // all three done and another exercise next: it is named and asked, never logged on the wrong one
    const r = await p.say('same again');
    expect(r.said).toBe('Every Barbell Bench Press set is done, next is Overhead Press. Shall I log one more Barbell Bench Press, 80 kg × 6?');
    expect([r.did, r.offers.length, p.sets().length]).toEqual([[], 1, 3]);
    await p.say('yes');
    expect(p.sets().at(-1)).toBe('bench-press 80x6');
    expect(p.sets()).toHaveLength(4);
  });
  it('a warm-up he went past is not asked for any more, wherever the workout goes on (OnePlus, 27 Dec)', async () => {
    const warm = [{ type: 'warmup' as const, planned: { kg: 60, reps: 8 } }], next = (p: { e: Engine }) => { const n = nextSet(p.e.allRecords(), 's'); return n && `${n.slot.exerciseId} ${n.set.type}`; };
    for (const together of [undefined, 'A']) {
      const p = await gym([{ exerciseId: 'deadlift', supersetGroup: together, sets: [...warm, ...planned(2, { kg: 120, reps: 5 })] }, { exerciseId: 'bench-press', supersetGroup: together, sets: planned(1, { kg: 80, reps: 8 }) }]);
      expect(next(p)).toBe('deadlift warmup');
      await p.say('deadlift 120 x 5');
      expect(p.sets()).toEqual(['deadlift 120x5']);
      expect(next(p)).toBe(together ? 'bench-press working' : 'deadlift working');
      const up = nextUp(p.e.allRecords(), p.e.get<'session'>('s')!);
      expect(up && [up.kg, up.set, up.of]).toEqual(together ? [80, 1, 1] : [120, 2, 2]);
      expect(tally(p.e.allRecords(), 's').total).toBe(3);
      await p.all('deadlift 120 x 5', 'bench 80 x 8');
      // all of it is done: the workout is over, not back at the warm-up. The lock screen says the same
      expect(next(p)).toBeNull();
      expect(handover(p.e.allRecords(), p.e.get<'session'>('s')!, 'en').params.sets.filter((s) => !s.done).map((s) => [s.type, s.out])).toEqual([['warmup', true]]);
      // told afterwards after all, it goes on the one that stood open
      await p.say('deadlift warm up 60 for 8');
      expect(p.sets().at(-1)).toBe('deadlift warm-up 60x8');
      expect(p.e.allRecords().filter((r) => r.kind === 'set' && !r.deleted)).toHaveLength(4);
    }
  });
  it('with that set undone the warm-up is asked for again', async () => {
    const p = await gym([{ exerciseId: 'deadlift', sets: [{ type: 'warmup', planned: { kg: 60, reps: 8 } }, ...planned(1, { kg: 120, reps: 5 })] }]);
    await p.say('deadlift 120 x 5');
    expect(nextSet(p.e.allRecords(), 's')).toBeNull();
    await p.say('undo');
    expect(nextSet(p.e.allRecords(), 's')?.set.type).toBe('warmup');
  });
  it('"3x8 80 kg" on Bench leaves Overhead Press next, not what comes after the pair', async () => {
    const p = await phone();
    await p.all('Bench 3x8 80 kg', '50 for 8', '50 for 7');
    expect(p.sets()).toEqual(['bench-press 80x8', 'bench-press 80x8', 'bench-press 80x8', 'overhead-press 50x8', 'overhead-press 50x7']);
  });
  it('a warm-up belongs to the lift just done, never to one that takes no weight', async () => {
    const p = await phone();
    await p.all('80 x 6', 'warm up 60 for 10');
    expect(p.sets()).toEqual(['bench-press 80x6', 'bench-press warm-up 60x10']);
    // and the workout goes on where it was: the other of the pair
    await p.say('50 x 8');
    expect(p.sets().at(-1)).toBe('overhead-press 50x8');
    // only the neck is left: 60 kg is no warm-up for it, so it asks which
    const q = await phone();
    await q.all('Bench 3x8 80 kg', '50 x 8', '50 x 8', '50 x 8');
    const before = q.sets().length, r = await q.say('warm up 60 for 10');
    if (!r.did.length) expect(r.said).toMatch(/^Which exercise was that warm-up for\?/);
    expect(q.sets().filter((x) => x.startsWith('neck'))).toEqual([]);
    expect(q.sets().length - before).toBe(r.did.length);
  });
  it('a weight on an exercise counted in reps alone is asked about', async () => {
    const p = await phone();
    await p.all('Bench 3x8 80 kg', '50 x 8', '50 x 8', '50 x 8');
    const r = await p.say('60 for 10');
    expect([r.did, r.said]).toEqual([[], expect.stringContaining('Neck bridge')]);
    expect(p.sets().some((x) => x.startsWith('neck'))).toBe(false);
  });
  it('a weight far from the last one is a question with a button, never a refusal', async () => {
    const p = await phone(), r = await p.say('Bench 105 x 5');
    expect(r.said).toBe('105 kg is a lot more than your last 80 on Barbell Bench Press. Shall I log 105 kg × 5?');
    expect([r.did, r.offers.length]).toEqual([[], 1]);
    await p.say('yes');
    expect(p.sets()).toEqual(['bench-press 105x5']);
    expect(offerLabel(r.offers[0], 'en', 'log_set')).toBe('Log 105 kg × 5 reps');
  });
  it('the button for more sets names them all', async () => {
    const p = await phone(), r = await p.say('3x8 20 kg');
    expect([r.did, r.offers.length]).toEqual([[], 1]);
    expect(offerLabel(r.offers[0], 'en', 'log_sets')).toBe('Log 3 sets · 20 kg × 8');
  });
});

describe('nothing said about today ends in a key card', () => {
  it('"cancel the workout": gone at once when nothing is ticked, asked when something is, and Undo brings it back', async () => {
    const p = await phone();
    expect((await p.say('cancel the workout')).did).toEqual(['Threw away: Push']);
    expect(p.e.get<'session'>('s')?.state).toBe('discarded');
    await p.say('undo');
    expect(p.e.get<'session'>('s')?.state).toBe('active');
    await p.say('80 x 6');
    const r = await p.say('cancel the workout');
    expect([r.did, r.said]).toEqual([[], '1 set is done in Push. Shall I throw it away with the workout? To keep it, say “finish the workout”.']);
    await p.say('yes');
    expect(p.e.get<'session'>('s')?.state).toBe('discarded');
    expect((await p.say('cancel the workout')).said).toBe('No workout is running.');
  });
  it('"same again" after food or water asks for the same once more', async () => {
    const p = await phone({ gym: false });
    expect((await p.say('same again')).said).toMatch(/^The same as what\?/);
    const r = await p.all('200 g skyr', 'same again');
    expect([r.said, r.did]).toEqual(['Shall I log the same food once more?', []]);
    await p.say('yes');
    expect(p.foods()).toEqual(['Skyr, 0.2 % fedt 200', 'Skyr, 0.2 % fedt 200']);
    expect((await p.all('500 ml water', 'same again')).said).toBe('Shall I log another 500 ml of water?');
  });
  it('in a workout it is about what came last: the water, or the set after it', async () => {
    const p = await phone();
    await p.say('80 x 6');
    const r = await p.all('500 ml water', 'same again');
    expect([r.said, p.sets().length]).toEqual(['Shall I log another 500 ml of water? If you mean the set, say “same set”.', 1]);
    await p.say('same set');
    expect(p.sets()).toEqual(['bench-press 80x6', 'bench-press 80x6']);
    await p.say('same again');
    expect(p.sets()).toHaveLength(3);
  });
  it('said to "Again?" it is a yes', async () => {
    const p = await phone({ gym: false });
    expect((await p.all('200 g skyr', '200 g skyr')).said).toMatch(/Again\?$/);
    await p.say('same again');
    expect(p.foods()).toHaveLength(2);
  });
  it('in Danish too', async () => {
    const p = await phone({ lang: 'da' });
    await p.all('80 x 6', 'samme igen', 'samme igen');
    expect((await p.say('samme igen')).said).toBe('Alle sæt i Bænkpres med stang er taget, næste er Skulderpres med stang. Skal jeg logge et mere i Bænkpres med stang, 80 kg × 6?');
    expect((await p.say('annuller træningen')).said).toMatch(/^3 sæt er taget i Push\./);
  });
});

describe('their own food first', () => {
  /** as it came from old Aven: a name and its numbers, no food behind it */
  const eaten = (i: number, name: string, kcal: number, protein: number, carbs: number, fat = 0.4): Op => ({ op: 'create', record: { id: `f${i}`, kind: 'food', day: `2026-10-${20 + i}`, at: Date.parse(`2026-10-${20 + i}T08:00:00+01:00`), tz: TZ,
    name, grams: 200, portion: { amount: 200, unit: 'g' }, meal: 'breakfast', nutrients: { kcal, protein, carbs, fat }, dataSource: 'user', estimated: false } } as unknown as Op);
  it('"200 g skyr" is the skyr they usually eat, once it is a habit', async () => {
    const p = await phone({ gym: false, seed: [1, 2, 3, 4].map((i) => eaten(i, 'Skyr natural', 126, 22, 8)) });
    const r = await p.say('200 g skyr');
    expect(r.did[0]).toContain('Skyr natural');
    const once = await phone({ gym: false, seed: [eaten(1, 'Skyr natural', 126, 22, 8)] });
    expect((await once.say('200 g skyr')).did[0]).toContain('Skyr, 0.2 % fat');
    // the app's own skyr, logged three times by the Coach before, doesn't stand in the way of the one they eat most
    const both = await phone({ gym: false, seed: [1, 2, 3, 4, 5].map((i) => eaten(i, 'Skyr natural', 126, 22, 8)) });
    for (const x of ['100 g skyr 0.2 %', '110 g skyr 0.2 %', '120 g skyr 0.2 %']) { await both.say(x); both.c.tick(3_600_000); }
    expect((await both.say('200 g skyr')).did[0]).toContain('Skyr natural');
    // another food that only shares the word is never it: twice the calories
    const other = await phone({ gym: false, seed: [1, 2, 3, 4].map((i) => eaten(i, 'Skyr vanilla', 260, 18, 40)) });
    expect((await other.say('200 g skyr')).did[0]).toContain('Skyr, 0.2 % fat');
  });
  it('the same food again within minutes is said, not saved without a word', async () => {
    const p = await phone({ gym: false });
    await p.say('200 g rice and 150 g chicken');
    const r = await p.say('200 g rice');
    expect([r.said, r.did]).toEqual(['You logged that a minute ago. Again?', []]);
    // also when "rice" is their own food from old Aven
    const q = await phone({ gym: false, seed: [1, 2, 3, 4].map((i) => eaten(i, 'Rice, cooked', 260, 5, 56)) });
    await q.say('200 g rice and 150 g chicken');
    expect((await q.say('200 g rice')).did).toEqual([]);
  });
  it('food and water come back in the order they were said', async () => {
    const p = await phone({ gym: false });
    const at = (r: { did: string[] }) => r.did.map((x) => (/water/u.test(x) ? 'water' : 'food'));
    expect(at(await p.say('200 g skyr and 500 ml water'))).toEqual(['food', 'water']);
    expect(at(await p.say('300 ml water and 100 g blueberries'))).toEqual(['water', 'food']);
  });
});

describe('sets, what the phone fills in by itself', () => {
  const lift = (exerciseId: string, sets: ReturnType<typeof planned>) => ({ exerciseId, restSec: 90, sets });
  it('reps alone on a lift without a known weight: the weight is asked for, one set or three', async () => {
    const p = await gym([lift('leg-press', planned(3, { reps: 12 }))]);
    for (const x of ['8 reps', '8', 'leg press 8 reps']) expect((await p.say(x)).said).toBe('What weight was that on Leg Press? Say it with the reps, like “20 kg for 8”.');
    expect((await p.say('12, 12, 10')).said).toBe('What weight was that on Leg Press? Say it with the reps, like “20 kg for 12, 12, 10”.');
    expect(p.sets()).toEqual([]);
    await p.say('65 kg for 12, 12, 10');
    expect(p.sets()).toEqual(['leg-press 65x12', 'leg-press 65x12', 'leg-press 65x10']);
    // known now: from here the reps are enough
    const q = await gym([lift('leg-press', planned(3, { kg: 65, reps: 12 }))]);
    await q.all('8 reps', 'leg press 9 reps');
    expect(q.sets()).toEqual(['leg-press 65x8', 'leg-press 65x9']);
    // stands there at nothing: one set and three are saved the same way
    const r = await gym([lift('leg-press', planned(4, { kg: 0, reps: 12 }))]);
    await r.all('8 reps', '12, 12, 10');
    expect(r.sets().map((x) => x.split(' ')[1])).toEqual(['-x8', '-x12', '-x12', '-x10']);
  });
  it('"12 pull ups" has no belt from last time in it; the belt on today stays on, and a receipt has its plus', async () => {
    const belt = [lift('pull-up', planned(3, { kg: 25, reps: 6 }))], open = [lift('pull-up', planned(3, { reps: 8 }))];
    const p = await gym(open, belt);
    expect((await p.say('12 pull ups')).did.join()).toMatch(/set 1 · 12 reps$/u);
    expect(p.sets().at(-1)).toBe('pull-up -x12');
    const q = await gym(belt);
    expect((await q.say('6 pull ups')).did.join()).toMatch(/\+25 kg × 6 reps$/u);
    expect((await q.say('12 pull ups')).did.join()).toMatch(/ 12 reps$/u);
    expect((await q.say('pull ups 2 sets of 25 kg for 5')).did.join()).toContain('+25 kg × 5');
  });
  it('"same again" straight after the last set of a lift, without a pair: one more is asked about', async () => {
    const p = await gym([lift('deadlift', planned(1, { kg: 117.5, reps: 5 })), lift('leg-press', planned(3, { kg: 65, reps: 12 }))]);
    await p.say('120 x 5');
    const r = await p.say('same again');
    expect([r.said, r.offers.length]).toEqual([expect.stringMatching(/^Every .*Deadlift set is done, next is Leg Press\. Shall I log one more .*Deadlift, 120 kg × 5\?$/u), 1]);
    // the very last set of the workout too
    const q = await gym([lift('deadlift', planned(1, { kg: 117.5, reps: 5 }))]);
    await q.say('120 x 5');
    expect((await q.say('same again')).said).toMatch(/^Every .*Deadlift set is done\. Shall I log one more/u);
  });
});

it('calories read the same in the talk as on Food, and nothing else is touched', () => {
  const plain = (t: string, lang: 'en' | 'da') => asShown(t, lang).replaceAll('\u00a0', ' ');
  expect(plain('Daily targets: 3150 kcal and 150 g protein', 'en')).toBe('Daily targets: 3,150 kcal and 150 g protein');
  expect(plain('about 2,400 kcal, or 2200-2400 kcal', 'en')).toBe('about 2,400 kcal, or 2,200-2,400 kcal');
  expect(plain('2400 kcal', 'da')).toBe('2.400 kcal');
  for (const t of ['850 kcal', '1500 ml water', 'in 2026', '12.5 kg', '5 × 120 kcal']) expect(plain(t, 'en')).toBe(t);
});

describe('said in their own way, on a phone without a key (the OnePlus, 27 Dec)', () => {
  const BENCH = [{ exerciseId: 'bench-press', sets: planned(3, { kg: 80, reps: 8 }) }];
  const PULL = [{ exerciseId: 'pull-up', sets: planned(3, { kg: 20, reps: 6 }) }];
  const SQUAT = [{ exerciseId: 'front-squat', sets: [{}, {}, {}] }];

  it('a set of pull-ups with a belt, whichever way round', async () => {
    for (const x of ['12 pull ups with 25 kg', 'pull ups 12 with 25', '12 pull ups +25 kg', '25 kg x 12 pull ups', 'did 12 pull ups with 25 kilos', '12 weighted pull ups 25 kg', '12 pull ups with the belt, 25 kg']) {
      const p = await gym(PULL, PULL); await p.say(x); expect(p.sets().slice(3), x).toEqual(['pull-up 25x12']);
    }
    for (const x of ['7 pull ups without weight', '7 pull ups no belt', 'bodyweight 7']) { const p = await gym(PULL, PULL); await p.say(x); expect(p.sets().slice(3).map((s) => s.replace(' 0x', ' -x')), x).toEqual(['pull-up -x7']); }
  });
  it('a set, said by the weight, the reps, the side of the bar or the verb', async () => {
    for (const x of ['60 kg 8 reps', '8 front squats at 60', '8 reps with 60 kg', '60/8', 'sixty kilos for eight reps', '20 on each side for 8', 'first set 60 for 8', 'I did 60 for 8', '60 for 8, felt heavy', 'log 60 for 8']) {
      const p = await gym(SQUAT); await p.say(x); expect(p.sets(), x).toEqual(['front-squat 60x8']);
    }
    for (const x of ['60x8x3', '3 sets of 8 at 60', '3 x 8 @ 60', '60 for 8, 60 for 8, 60 for 8']) { const p = await gym(SQUAT); await p.say(x); expect(p.sets(), x).toEqual(Array(3).fill('front-squat 60x8')); }
    for (const x of ['82,5 x 8', '82.5 for 8', '2.5 kg more for 8']) { const p = await gym(BENCH); await p.say(x); expect(p.sets(), x).toEqual(['bench-press 82.5x8']); }
  });
  it('asks for the one thing that is missing, and puts the answer together with the line before', async () => {
    const p = await gym(SQUAT);
    expect((await p.say('8 reps')).said).toBe('What weight was that on Front Squat? Say it with the reps, like “20 kg for 8”.');
    await p.say('60');
    expect((await p.say('front squat')).said).toBe('How many reps was that on Front Squat, and with how much? Say it like “60 kg for 8”.');
    expect((await p.say('60')).said).toBe('How many reps was that on Front Squat, with 60 kg?');
    await p.say('7');
    expect(p.sets()).toEqual(['front-squat 60x8', 'front-squat 60x7']);
  });
  it('with no workout running it offers to save the set as done today', async () => {
    const p = await phone({ gym: false });
    const r = await p.say('12 pull ups with 25 kg');
    expect([r.said, r.did, r.offers.length]).toEqual(['No workout is running. Shall I save Pull-up, +25 kg × 12, as done today?', [], 1]);
    await p.say('yes');
    expect(p.sets()).toEqual(['pull-up 25x12']);
    expect((await p.say('80 for 8')).said).toBe('No workout is running. Which exercise was that? Say its name.');
    expect((await p.say('bench')).offers).toHaveLength(1);
  });
  it('a weight far over the last set is asked about; a plain one is never "which number"', async () => {
    const p = await gym([{ exerciseId: 'bench-press', sets: [{ planned: { kg: 80, reps: 8 } }, { planned: { kg: 92.5, reps: 8 } }, { planned: { kg: 92.5, reps: 8 } }] }]);
    await p.say('80 x 8');
    const far = await p.say('bench 105 x 8');
    expect([far.said, far.did, far.offers.length]).toEqual(['105 kg is a lot more than your last 80 on Barbell Bench Press. Shall I log 105 kg × 8?', [], 1]);
    const plain = await p.say('bench 130 x 8');
    expect(plain.said).toBe('130 kg is a lot more than your last 80 on Barbell Bench Press. Shall I log 130 kg × 8?');
    await p.say('bench 90 x 8');
    expect(p.sets()).toEqual(['bench-press 80x8', 'bench-press 90x8']);
  });
  it('food with a part missing gets a question about that part', async () => {
    const p = await phone({ gym: false });
    expect((await p.say('weighed raw')).said).toBe('Which food was that? Say it with the amount, like “200 g chicken, raw”.');
    expect((await p.say('chicken and rice')).said).toBe('How much of each? Say it with the amounts, like “200 g chicken and 150 g rice”.');
    expect((await p.say('pizza')).said).toMatch(/^Which “pizza” was it\?/u);
    expect((await p.say('ate out')).said).toBe('What was in it? Say each food with how much, like “200 g chicken and 150 g rice”.');
    expect((await p.say('500 kcal')).said).toMatch(/^What food was it\?/u);
    expect(p.foods()).toEqual([]);
    await p.say('200 g chicken weighed raw');
    expect(p.foods()).toEqual(['Kyllingebryst, rå 200']);
    await p.all('skyr', '200');
    expect(p.foods()).toHaveLength(2);
  });
  it('sport, sleep, water, steps and thanks are never the form for a key', async () => {
    const p = await phone({ gym: false });
    expect((await p.say('wrestling')).said).toBe('How long was it? Say it in minutes.');
    expect((await p.say('90')).did).toEqual(['logged wrestling, 90 min']);
    expect((await p.say('water')).said).toMatch(/^How much water\?/u);
    expect((await p.say('500 ml')).did).toEqual(['logged 500 ml water']);
    expect((await p.say('waist 84 cm')).did).toEqual(['logged waist 84 cm']);
    for (const x of ['practice 90 min', 'slept badly', '9000 steps', 'body fat 15', 'I trained chest', 'went to the gym', 'I skipped breakfast', 'same as yesterday', 'thanks', 'yes', 'no', '60', 'plank 60 seconds']) { const r = await p.say(x); expect([r.did, r.said.length > 5], x).toEqual([[], true]); }
  });
  it('in Danish too', async () => {
    for (const x of ['7 kropshævninger med 25 kg', 'kropshævninger 7 med 25 kg', '7 kropshævninger +25 kg']) { const p = await gym(PULL, PULL, 'da'); await p.say(x); expect(p.sets().slice(3), x).toEqual(['pull-up 25x7']); }
    const p = await phone({ gym: false, lang: 'da' });
    for (const x of ['kylling og ris', 'vejet rå', 'jeg har trænet ben', 'brydning', 'træning 90 min', 'jeg sprang morgenmaden over', '80 for 8', 'spiste ude', 'sov dårligt', 'tak']) expect((await p.say(x)).did, x).toEqual([]);
  });
  it('a real question still goes to the Coach, and with a key nothing is asked here', async () => {
    const { e, c } = await fresh(); engines.push(e);
    for (const x of ['Should I bench today?', 'make me a new plan', 'my shoulder hurts', 'why am I so tired']) {
      const r = await send(e, newTalk(), x, { now: c.now(), tz: TZ, lang: 'en', noKey: true, ask: async () => ({ error: 'KEY CARD', usd: 0, ms: 0 }) });
      expect(r.ok ? r.answer.shown.text : r.error, x).toBe('KEY CARD');
    }
    let asked = 0;
    for (const x of ['chicken and rice', 'wrestling', 'bench', 'thanks']) await send(e, newTalk(), x, { now: c.now(), tz: TZ, lang: 'en', ask: async () => { asked++; return { error: 'the Coach', usd: 0, ms: 0 }; } });
    expect(asked).toBe(4);
  });
});

describe('everyday lines, the OnePlus’s last round (27 Dec)', () => {
  /** each from a fresh start: the lines, " > " between them, and what was logged at the end */
  const at15 = async (lines: string, o: Parameters<typeof phone>[0] = { gym: false }) => { const p = await phone(o); p.c.tick(3 * 3_600_000); return { p, r: await p.all(...lines.split(' > ')) }; };
  it.each([
    ['two slices of rye bread with ham > 2 slices', '2 × Rye bread, soft (about 90 g) + 2 × Pork, saddle, smoked (about 20 g)'],
    ['two slices of rye bread with ham > yes', '2 × Rye bread, soft (about 90 g) + 1 × Pork, saddle, smoked (about 10 g)'],
    ['two slices of toast with butter', '2 × Wheat bread, for toasting (about 50 g) + 2 × Butter, salt added (about 14 g)'],
    ['two scrambled eggs on toast', '2 × Eggs (about 110 g) + 1 × Wheat bread, for toasting (about 25 g)'],
    ['smashed avocado on toast > 1', '1 × Wheat bread, for toasting (about 25 g) + 1 × Avocado (about 140 g)'],
    ['small bag of peanuts > 40', '40 g Nut, pea, oilroasted and salted'],
    ['a small bag of crisps > 1', '1 × Potato crisps (about 40 g)'],
    ['a latte and a cinnamon bun', '1 × Latte, whole milk (about 350 ml) + 1 × Cinnamon bun (about 85 g)'],
    ['a small latte', '1 × Latte, whole milk (about 250 ml)'], ['a big latte', 'about 490 ml Latte, whole milk'], ['lasagne > half of it', '0.5 × Lasagne, meat (about 175 g)'],
    ['pasta with tomato sauce > 150 g sauce and 200 g pasta', '150 g Tomato pasta sauce + 200 g Pasta, cooked'],
    ['1 burrito > yes', '1 × Burrito, chicken (about 300 g)'],
    ['1 burrito > 250 g', '250 g Burrito, chicken'],
    ['tuna sandwich > yes', '1 × Tuna & mayo sandwich (about 180 g)'],
    ['chicken with rice and broccoli > 200, 150 and 100', '200 g Chicken breast, cooked + 150 g Rice, white, cooked + 100 g Broccoli'],
    ['two pints of beer', '1,000 ml Beer, lager'],
    ['glass of milk', '1 × Milk, partly skimmed, 1.5 % fat'],
    ['two big glasses of water', '800 ml water'],
    ['two slices of rye bread with unicorn > yes', '2 × Rye bread, soft (about 90 g)'],
  ])('%s', async (lines, logged) => expect((await at15(lines)).r.did.join()).toContain(`logged ${logged}`));
  it.each([
    ['to skiver rugbrød med skinke > 2 skiver', '2 × Rugbrød, soft (ca. 90 g) + 2 × Hamburgerryg, røget (ca. 20 g)'],
    ['en lille pose peanuts > 50', '50 g Peanuts'],
    ['en latte og en kanelsnegl', '1 × Café latte (ca. 350 ml) + 1 × Kanelsnegl (ca. 100 g)'],
    ['1 burrito > ja', '1 × Burrito med kylling (ca. 300 g)'],
    ['to store glas vand', '800 ml vand'],
    ['fik kun 5 timers søvn', 'søvn 5 t'],
  ])('%s', async (lines, logged) => expect((await at15(lines, { gym: false, lang: 'da' })).r.did.join()).toContain(`loggede ${logged}`));
  it('asks about one thing at a time, says what a normal one weighs, and logs nothing by itself', async () => {
    for (const [line, said] of [
      ['two slices of rye bread with ham', 'About how many grams of ham was it? 1 slice is about 10 g.'],
      ['1 burrito', 'The app only has “Burrito, chicken” (185 kcal per 100 g). Shall I log that one?'],
      ['half a pizza', 'Which “pizza” was it?'],
      ['bag of skittles', 'I can’t find “skittles” in the app’s food list, so nothing is logged.'],
      ['pasta with tomato sauce', 'like “200 g pasta and 150 g tomato sauce”.'], // not the jar of sauce alone
    ]) { const { p, r } = await at15(line); expect(r.said, line).toContain(said); expect(p.foods(), line).toEqual([]); }
    // the list is whole, also where a food's own name says "added"
    expect((await at15('a can of coke')).r.said).toMatch(/1\. Soft drink, sugar added · 141 kcal\n2\. Soft drink, artificial sweetener added · 3 kcal$/u);
  });
  it('sleep: said in any everyday way, and a nap is not a night', async () => {
    for (const [line, h] of [['only got 5 hours of sleep', '5 h'], ['had only 4 hours of sleep', '4 h'], ['slept like 4 and a half hours', '4 h 30 min'], ['slept badly > 6:30', '6 h 30 min'], ['slept badly > about 6 and a half', '6 h 30 min'], ['slept 3 hours > yes', '3 h']])
      expect((await at15(line)).r.did, line).toEqual([`logged sleep ${h}`]);
    expect((await at15('took a nap, slept 1 hour')).r.did).toEqual([]);
  });
  it('in a workout the answer goes to the question asked last, and a set is still a set', async () => {
    for (const [lines, food, sets] of [
      ['potatoes > 200', ['Kartoffel, kogt 200'], []], ['potatoes > 8', [], ['bench-press 80x8']], ['I ate lasagne > 350', ['Lasagne 350'], []],
      ['one more at 80 > 7', [], ['bench-press 80x7']], ['one more at 80 > two big glasses of water', [], []],
    ] as const) { const p = await phone(); await p.all(...lines.split(' > ')); expect([p.foods().length, p.sets()], lines).toEqual([food.length, sets]); if (food.length) expect(p.foods()[0], lines).toMatch(/ (?:200|350)$/); }
    const p = await phone(); await p.say('wrestling'); expect((await p.say('90')).did).toEqual(['logged wrestling, 90 min']); expect(p.sets()).toEqual([]);
  });
  it('sets in one line: a row of them, one that failed, and "one more" is the exercise just done', async () => {
    const p = await gym([{ exerciseId: 'bench-press', restSec: 90, sets: planned(4, { kg: 75, reps: 8 }) }, { exerciseId: 'overhead-press', restSec: 90, sets: planned(3, { kg: 40, reps: 8 }) }]);
    await p.say('3 sets of bench at 75 kilos, 8 8 and 7');
    expect(p.sets()).toEqual(['bench-press 75x8', 'bench-press 75x8', 'bench-press 75x7']);
    await p.say('failed at 7 with 85'); expect(p.sets().at(-1)).toBe('bench-press 85x7');
    // the bench is done and the press is next: "one more at 80" is never eighty kilos overhead
    const r = await p.all('one more at 80', '6'); expect([r.said, p.sets().filter((s) => s.startsWith('overhead'))]).toEqual([r.said, []]);
    if (r.offers.length) await p.say('yes'); expect(p.sets().at(-1)).toBe('bench-press 80x6');
  });
  it('"200 g skyr" is the one they log most of all, also after nine of the app’s own', async () => {
    const eaten = (i: number, name: string, kcal: number): Op => ({ op: 'create', record: { id: `m${i}`, kind: 'food', day: '2026-10-20', at: Date.parse('2026-09-01T08:00:00+02:00') + i * 86_400_000, name, grams: 200, portion: { amount: 200, unit: 'g' }, meal: 'breakfast', nutrients: { kcal, protein: 22, carbs: 8, fat: 0.4 }, dataSource: 'user', estimated: false } } as unknown as Op);
    const p = await phone({ gym: false, seed: Array.from({ length: 33 }, (_, i) => eaten(i, 'Skyr natural', 126)) });
    for (let i = 0; i < 9; i++) { await p.say(`${100 + i} g skyr 0.2 %`); p.c.tick(5 * 3_600_000); }
    expect((await p.say('200 g skyr')).did[0]).toContain('Skyr natural');
  });
});

describe('what the OnePlus found last (28 Dec)', () => {
  const usual = (name: string, kcal: number, g: number): Op[] => Array.from({ length: 12 }, (_, i) => ({ op: 'create', record: { id: `${name}${i}`, kind: 'food', day: '2026-10-20', at: Date.parse('2026-09-20T08:00:00+02:00') + i * 86_400_000, name, grams: g, portion: { amount: g, unit: 'g' }, meal: 'breakfast', nutrients: { kcal, protein: 6, carbs: 8, fat: 0.4 }, dataSource: 'user' } as never }));
  const NEW = ['200 g skyr', '2 eggs', 'a banana', 'only got 5 hours of sleep', 'slept 7 hours', 'slept 7 hours and I weigh 82.5 kg', '500 ml water', 'wrestled 90 min', 'I weigh 82.5 kg', 'waist 84 cm', 'bench 80 for 8', 'two slices of rye bread with butter', 'a latte'];
  it.each(['pasta with tomato sauce', 'chicken and rice', 'lasagne', 'pizza', '1 burrito', 'wrestling', 'slept badly', 'water', 'weighed raw', 'practice 90 min', 'bench 80', 'a latte and a cinnamon bun', '500 kcal'])('a full new line beats what is still open: %s', async (open) => {
    for (const gym of [undefined, false] as const) for (const line of NEW) {
      if (line === 'a latte' && open.includes('latte')) continue;
      const [fresh1, after] = [await phone({ gym }), await phone({ gym })];
      for (const p of [fresh1, after]) p.c.tick(3 * 3_600_000);
      const alone = await fresh1.say(line); await after.say(open); const r = await after.say(line);
      expect([line, r.did, r.offers], line).toEqual([line, alone.did, alone.offers]);
      expect(r.did.length + r.offers.length, line).toBeGreaterThan(0);
    }
  });
  it('the same night said twice is there already, and what is new beside it still goes in', async () => {
    const p = await phone({ gym: false });
    await p.say('only got 5 hours of sleep');
    expect(await p.say('only got 5 hours of sleep')).toMatchObject({ said: 'That sleep is already in your log.', did: [] });
    const r = await p.say('slept 5 hours and I weigh 82.5 kg');
    expect([r.said.split('\n')[0], r.did]).toEqual(['That sleep is already in your log.', ['logged 82.5 kg']]);
    expect((await p.say('slept 6 hours')).did).toEqual(['logged sleep 6 h']);
  });
  it('an amount right after a food that went in with a guessed one is that food’s, also in a workout', async () => {
    for (const [lines, food, sets] of [
      ['potatoes > 200', 'Potatoes, boiled 200', []], ['potatoes > 200 > 300', 'Potatoes, boiled 300', []], ['potatoes > 300 g', 'Potatoes, boiled 300', []],
      ['potatoes > 8', 'Potatoes, boiled 250', ['bench-press 80x8']], ['potatoes > 80 x 6', 'Potatoes, boiled 250', ['bench-press 80x6']], ['potatoes > 85', 'Potatoes, boiled 250', []],
    ] as const) { const p = await phone({ seed: usual('Potatoes, boiled', 200, 250) }); await p.all(...lines.split(' > ')); expect([p.foods().at(-1), p.sets(), p.foods().length], lines).toEqual([food, sets, 13]); }
    const p = await phone({ gym: false });
    expect((await p.say('a latte and a snickers')).said).toContain('I counted the latte and the snickers as a usual size. 1 medium is about 350 ml. 1 serving is about 50 g. If it was another size, just say how much, like “250 ml latte”.');
    expect((await p.say('250')).said).toBe('Which one was that? Say it with the name, like “250 ml latte”.');
    expect((await p.say('250 ml')).did).toEqual(['changed Latte, whole milk 350 → 250 ml']);
    const q = await phone({ gym: false });
    await q.say('a latte'); q.c.tick(20 * 60_000);
    expect((await q.say('200 g skyr')).did[0]).toContain('logged 200 g Skyr');
  });
  it('two slices of their own rye bread are two slices, and only the ham is asked about', async () => {
    for (const [lang, line, said, did] of [['en', 'two slices of rye bread with ham', 'About how many grams of ham was it?', 'logged about 90 g Rye bread + 2 × '], ['da', 'to skiver rugbrød med skinke', 'Cirka hvor mange gram skinke var det?', 'loggede ca. 90 g Rugbrød + 2 × ']] as const) {
      const p = await phone({ gym: false, lang, seed: usual(lang === 'da' ? 'Rugbrød' : 'Rye bread', 180, 90) });
      p.c.tick(3 * 3_600_000);
      const r = await p.say(line);
      expect([r.said.startsWith(said), r.offers.length], r.said).toEqual([true, 1]);
      expect((await p.say(lang === 'da' ? '2 skiver' : '2 slices')).did[0]).toContain(did);
    }
  });
  it('a word that only begins like a lift is none', async () => {
    for (const gym of [undefined, false] as const) for (const x of ['no', 'latte']) { const p = await phone({ gym }); expect((await p.say(x)).said, x).not.toMatch(/reps/u); }
  });
});

it('a number is never parted from what it counts', () => {
  for (const [t, is] of [
    ['Barbell Bench Press, 75 kg × 8', 'Barbell Bench Press, 75_kg_×_8'], ['logged 200 g Skyr + 1 × Cinnamon Bun (about 55 g) · 950 kcal, 6 g protein', 'logged 200_g Skyr + 1_×_Cinnamon Bun (about_55_g) · 950_kcal, 6_g protein'],
    ['Pull-ups, +20 kg × 6', 'Pull-ups, +20_kg_×_6'], ['slept 5 h 30 min', 'slept 5_h 30_min'], ['Pull-ups, bodyweight × 8', 'Pull-ups, bodyweight_×_8'], ['by 31 Jan, 2 more tips, 3 meals', 'by 31 Jan, 2_more tips, 3_meals'],
    ['changed Potatoes, boiled 300 → 200 g', 'changed Potatoes, boiled 300_→_200_g'], ['usual size. 1 serving is about 330 ml', 'usual size. 1_serving is about 330_ml'],
  ]) expect(asShown(t, 'en').replaceAll('\u00a0', '_')).toBe(is);
});

it('no line ends on a dot: where the phone breaks it, the break stands for the dot', () => {
  const text = 'Barbell Bench Press, set 1 · 75\u00a0kg\u00a0×\u00a08\u00a0reps · Undo';
  expect(withDots(text, [])).toBe('Barbell Bench Press, set 1\u00a0· 75\u00a0kg\u00a0×\u00a08\u00a0reps\u00a0· Undo');
  const gone = dotsAtEnds(text, [], ['Barbell Bench Press, set 1\u00a0· ', '75\u00a0kg\u00a0×\u00a08\u00a0reps\u00a0· Undo']);
  expect([gone, withDots(text, gone)]).toEqual([[0], 'Barbell Bench Press, set 1\n75\u00a0kg\u00a0×\u00a08\u00a0reps\u00a0· Undo']);
  // looked at again it is settled, and a break inside a part, or on one line, takes nothing away
  expect(dotsAtEnds(text, gone, ['Barbell Bench Press, set 1\n', '75\u00a0kg\u00a0×\u00a08\u00a0reps\u00a0· Undo'])).toEqual([]);
  expect(dotsAtEnds(text, [], ['Barbell Bench ', 'Press, set 1\u00a0· 75\u00a0kg\u00a0×\u00a08\u00a0reps\u00a0· Undo'])).toEqual([]);
  expect(dotsAtEnds('a · b', [], ['a\u00a0· b'])).toEqual([]);
});

describe('short answers and corrections, the whole family (OnePlus, 28 Dec)', () => {
  type Row = [lines: string, does: string];
  /** what the last line did, or else what it offers */
  const last = async (lines: string, o: Parameters<typeof phone>[0]) => { const p = await phone(o), r = await p.all(...lines.split(' > ')); expect(r.said, lines).not.toMatch(/can’t tell what that number is|kan ikke se, hvad tallet er/u); return r.did.length ? r.did.join(' + ') : r.offers.length ? `? ${r.offers.join(' + ')}` : r.said.split('\n')[0]; };
  const both: Row[] = [
    // "another one" is the last thing once more
    ['500 ml water > another one', '? logged 500 ml water'], ['a latte > another one', '? logged 1 × Latte'], ['200 g skyr > another one', '? logged 200 g Skyr'], ['2 eggs > another one', '? logged 1 × Eggs'],
    ['500 ml water > another one > no, 250', 'logged 250 ml water'], ['a banana > another one > yes', 'logged 1 × Banana'],
    // a question about how much
    ['water > 500', 'logged 500 ml water'], ['water > 500 ml', 'logged 500 ml water'], ['water > no, 500', 'logged 500 ml water'], ['water > 2 glasses', 'logged 500 ml water'], ['water > 0.5', 'logged 500 ml water'],
    ['slept badly > 6.5', 'logged sleep 6 h 30 min'], ['slept badly > from 23 to 6', 'logged sleep 7 h'], ['wrestling > 90', 'logged wrestling, 90 min'], ['wrestling > an hour and a half', 'logged wrestling, 90 min'],
    ['pizza > 300 g > 2', 'logged 300 g Pizza, pepperoni'],
    ['pasta with tomato sauce > 200 g of each', 'logged 200 g Pasta, cooked + 200 g Tomato pasta sauce'], ['pasta with tomato sauce > the sauce was 100 g > 200', 'logged 100 g Tomato pasta sauce + 200 g Pasta, cooked'],
    ['pasta with tomato sauce > pasta 200, sauce 100', 'logged 200 g Pasta, cooked + 100 g Tomato pasta sauce'], ['pasta with tomato sauce > no wait, 200 g skyr', 'logged 200 g Skyr'],
    // something that is in the log
    ['slept 6 hours > no, 6.5', 'logged sleep 6 h 30 min'], ['slept 6 hours > 6.5', 'logged sleep 6 h 30 min'], ['slept 7 hours > my sleep was 6.5 hours', 'logged sleep 6 h 30 min'],
    ['ran 5 km > 28 min', 'changed run, 5 km, 28 min'], ['ran 5 km > 28', 'changed run, 5 km, 28 min'], ['ran 5 km > no, 6', 'changed run, 6 km'], ['ran 5 km > 28 min > no, 30', 'changed run, 5 km, 30 min'], ['ran 5 km > 200 g skyr > the run was 28 minutes', 'changed run, 5 km, 28 min'],
    ['500 ml water > no, 250', 'changed water 500 → 250 ml'], ['500 ml water > 250 ml', '? logged 250 ml water'], ['500 ml water > 2 eggs > the water was 300 ml', 'changed water 500 → 300 ml'],
    // seven of what, after grams? (it became seven pots, 735 g)
    ['200 g skyr > no, 7', 'How much skyr'], ['200 g skyr > no, 7 > 150', '200 → 150 g'], ['200 g skyr > no, 7 > the skyr was 150', '200 → 150 g'], ['200 g skyr > no, 7 > 2 eggs', 'logged 2 × Eggs'], ['200 g skyr > 2 eggs > the skyr was 7', 'How much skyr'], ['250 ml milk > no, 2', 'How much milk was it?'],
    ['200 g skyr > no, 250', 'changed Skyr, 0.2 % fat 200 → 250 g'], ['200 g skyr > 250 g', 'changed Skyr, 0.2 % fat 200 → 250 g'], ['200 g skyr > 2 eggs > the skyr was 250', 'changed Skyr, 0.2 % fat 200 → 250 g'], ['2 eggs > no, 3', 'changed Eggs 2 → 3'],
    ['a latte > no, 200', 'changed Latte, whole milk 350 → 200 ml'], ['a latte and a cinnamon bun > 200 of each', 'changed Latte, whole milk 350 → 200 ml + changed Cinnamon bun 85 → 200 g'],
    ['200 g chicken and 200 g rice > no, 150', 'Which one was that? Say it with the name, like “the chicken breast was 150 g”.'], ['200 g chicken and 200 g rice > no, 150 > the rice was 150 g', 'changed Rice, white, cooked 200 → 150 g'],
    ['200 g chicken > the rice was 150 g', 'logged 150 g Rice, white, cooked'], ['200 g chicken > no, 200 g skyr > yes', 'deleted Chicken breast, cooked'],
    // a drink stays in millilitres, however it is put right ("300 ml milk", "no, 7", "250" became 250 g: OnePlus, 28 Dec)
    ['300 ml milk > no, 7', 'like “150 ml”'], ['300 ml milk > no, 7 > 250', 'fat 300 → 250 ml'], ['300 ml milk > no, 7 > no, 250', 'fat 300 → 250 ml'], ['300 ml milk > no, 250', 'fat 300 → 250 ml'], ['300 ml milk > 250', 'fat 300 → 250 ml'], ['300 ml milk > the milk was 250', 'fat 300 → 250 ml'], ['300 ml milk > no, 7 > 2 dl', 'fat 300 → 200 ml'], ['300 ml milk > no, 2 glasses', 'fat 300 → 400 ml'],
    ['300 ml orange juice > no, 7 > 250', 'juice 300 → 250 ml'], ['330 ml beer > no, 7 > 500', '330 → 500 ml'], ['a beer > no, 500', '330 → 500 ml'], ['a cup of coffee > no, 300', '200 → 300 ml'], ['250 ml faxe kondi > no, 330', 'Faxe Kondi 250 → 330 ml'],
    ['a glass of milk', '(about 200 ml)'], ['a glass of milk > no, 250', 'fat 200 → 250 ml'], ['a glass of milk > the milk was 250', 'fat 200 → 250 ml'], ['a glass of milk > no, 2 glasses', 'fat 1 → 2 portions'], ['300 ml milk and 300 ml orange juice > no, 250', 'like “the milk was 250 ml”'], ['a latte and a glass of milk > 250 of each', 'whole milk 350 → 250 ml + changed Milk, partly skimmed, 1.5 % fat 200 → 250 ml'],
    // and in grams when that is what they say
    ['300 g milk > no, 7 > 250', 'fat 300 → 250 g'], ['300 g milk > no, 250', 'fat 300 → 250 g'], ['300 ml milk > no, 250 g', 'fat 300 ml → 250 g'], ['300 ml milk > 250 g', 'fat 300 ml → 250 g'], ['300 ml milk > no, 250 g > no, 200', 'fat 250 → 200 g'], ['a glass of milk > no, 250 g', 'fat 200 ml → 250 g'], ['a latte > no, 200 g', 'whole milk 350 ml → 200 g'], ['300 g milk > no, 250 ml', 'fat 300 g → 250 ml'], ['2 eggs > no, 150 g', 'Eggs 110 → 150 g'], ['300 g tomato soup > no, 250', '300 → 250 g'],
    ['I weigh 82.5 kg > no, 82.1', 'changed weight 82.5 → 82.1 kg'], ['waist 84 cm > no, 83', '83 cm'],
  ];
  it.each(both)('in and out of a workout: %s', async (lines, does) => { for (const gym of [undefined, false] as const) expect(await last(lines, { gym })).toContain(does); });
  /** the same on a phone with foods of its own: those go by their own names, and this morning's rice is there to be put right */
  const own = (lines: string, does: string) => lines === '200 g chicken > the rice was 150 g' ? 'changed Rice, cooked 200 → 150 g'
    : does.replace(/Skyr(?:, 0\.2 % fat)?(?= |$)/u, 'Skyr natural').replace('Rice, white, cooked', 'Rice, cooked').replace('Chicken breast, cooked', 'Chicken breast').replace('1 × Banana', 'about 120 g Banana');
  it('slices are known: "no, 2 slices" after 100 g of rye bread', async () => expect(await last('100 g rye bread > no, 2 slices', { gym: false })).toContain('100 → 90 g'));
  it('said of a food they had twice, long ago: nobody can know which', async () => {
    const p = await phone({ gym: false, used: true }); await p.all('200 g skyr'); p.c.tick(2 * 3_600_000);
    expect(await p.say('the skyr was 250')).toEqual({ said: 'You have that 2 times today. Open Your log and tap the one it was.', did: [], offers: [] });
  });
  it.each(both)('on a phone that has been used: %s', async (lines, does) => { for (const gym of [undefined, false] as const) expect(await last(lines, { gym, used: true })).toContain(own(lines, does)); });
  it.each<Row>([['milk > 250', 'logged 250 ml Milk'], ['3 dl skyr > no, 7 > 250', '300 → 250 ml'], ['coffee > 300', 'logged 300 ml Coffee'], ['330 ml coca cola', 'logged 330 ml Soft drink, sugar added · 135 kcal'], ['330 ml cola > 1', 'logged 330 ml Soft drink, sugar added'], ['330 ml cola > the second one', 'logged 330 ml Soft drink, artificial sweetener added']])('a drink that was only asked about, and skyr said in dl: %s', async (lines, does) => expect(await last(lines, { gym: false })).toContain(does));
  it.each<Row>([
    ['bench 80 for 8 > another one', 'set 2 · 80 kg × 8 reps'], ['80 x 6 > no, 82.5', 'set 1 · 82.5 kg × 6 reps'], ['80 x 6 > no wait, 85 x 6', 'set 1 · 85 kg × 6 reps'], ['80 x 6 > a latte > another one > same set', 'set 2 · 80 kg × 6 reps'],
    // "two more" was a set of two reps, and of the next lift (OnePlus, 28 Dec)
    ['80 x 6 > two more', '? Barbell Bench Press, 2 sets · 80 kg × 6'], ['80 x 6 > two more > yes', 'Barbell Bench Press, 2 sets · 80 kg × 6'], ['80 x 6 > 80 x 6 > 80 x 6 > a couple more', '? Barbell Bench Press, 2 sets · 80 kg × 6'], ['80 x 6 > 3 more sets at 82.5', '? Barbell Bench Press, 3 sets · 82.5 kg × 6'],
    ['80 x 6 > two more sets of bench', '? Barbell Bench Press, 2 sets · 80 kg × 6'], ['80 x 6 > two more sets of overhead press', 'What were the numbers on Overhead Press?'], ['80 x 6 > 2 more reps', '? Barbell Bench Press, 80 kg × 8'], ['80 x 6 > 5 more', '5 more of what?'], ['two more', '2 more of what?'], ['a latte > two more', '2 more of what?'],
    ['80 x 6 > two more eggs', 'logged 2 × Eggs'], ['80 x 6 > one more', 'set 2 · 80 kg × 6 reps'],
    // a number that can be a set is one
    ['slept 6 hours > 7', '80 kg × 7 reps'], ['2 eggs > 3', '80 kg × 3 reps'], ['500 ml water > 8', '80 kg × 8 reps'],
  ])('only in a workout: %s', async (lines, does) => expect(await last(lines, {})).toContain(does));
  it.each<Row>([
    ['500 ml vand > en til', '? loggede 500 ml vand'], ['vand > 500', 'loggede 500 ml vand'], ['sov 6 timer > nej, 6,5', 'loggede søvn 6 t 30 min'], ['løb 5 km > 28 min', 'rettede løb, 5 km, 28 min'],
    ['200 g skyr > nej, 7 > 150', '200 → 150 g'], ['3 dl mælk > nej, 7 > 250', 'Letmælk 300 → 250 ml'], ['et glas mælk > nej, 250', 'Letmælk 200 → 250 ml'],
    ['pasta med tomatsauce > 200 g af hver', 'loggede 200 g Pasta, kogt + 200 g Tomatsauce'], ['pasta med tomatsauce > saucen var 100 g > 200', 'loggede 100 g Tomatsauce + 200 g Pasta, kogt'], ['pasta med tomatsauce > nej vent, 200 g skyr', 'loggede 200 g Skyr'],
    ['200 g skyr > 2 æg > skyren var 250 g', 'rettede Skyr, 0,2 % fedt 200 → 250 g'], ['2 æg > nej, 3', 'rettede Æg 2 → 3'], ['500 ml vand > vandet var 300 ml', 'rettede vand 500 → 300 ml'], ['200 g kylling og 200 g ris > nej, 150', 'Hvilken af dem var det?'],
  ])('in Danish: %s', async (lines, does) => { for (const gym of [undefined, false] as const) expect((await last(lines, { gym, lang: 'da' })).replace('0.2', '0,2')).toContain(does); });
  it('a number nobody can place changes nothing, and is said to be just that', async () => {
    for (const x of ['one', 'had two', '200 g brie > 2']) { const p = await phone({ gym: false }), r = await p.all(...x.split(' > ')); expect([r.said.slice(0, 33), r.did, r.offers], x).toEqual(['I can’t tell what that number is.', [], []]); }
    expect((await (await phone({ gym: false })).all('water', 'no thanks')).said).toBe('Okay, then there’s nothing to log.');
  });
});

describe('an everyday word is never a shop’s product (a cinnamon bun was a protein bar, OnePlus, 28 Dec)', () => {
  it.each([
    ['a cinnamon bun', 'Cinnamon bun (about 85 g) · 281 kcal, 6 g protein'], ['100 g cinnamon bun', '100 g Cinnamon bun'], ['a cinnamon roll', 'Cinnamon roll (kanelsnegl) (about 100 g)'], ['a cookie', '(about 25 g)'], ['a croissant', '(about 60 g)'], ['100 g burger bun', '100 g Burger bun'],
    ['100 g ice cream', '100 g Ice cream, vanilla'], ['100 g crackers', '100 g Cream Crackers'], ['100 g brioche', '100 g Brioche · 345 kcal'], ['100 g carrot cake', '100 g Carrot cake'],
    // and a product by its own name, or its maker's, is that one
    ['a snickers', 'Snickers (about 50 g)'], ['a barebells cinnamon bun', 'Cinnamon Bun (about 55 g) · 198 kcal, 16 g protein'],
  ])('%s', async (line, is) => expect((await (await phone({ gym: false })).say(line)).did.join()).toContain(is));
  it.each([['en kanelbolle', 'Kanelbolle (ca. 85 g)'], ['en kanelsnegl', 'Kanelsnegl (ca. 100 g)'], ['en burgerbolle', 'Burgerbolle (ca. 60 g)']])('%s', async (line, is) => expect((await (await phone({ gym: false, lang: 'da' })).say(line)).did.join()).toContain(is));
  // two of the three colas were called Coca-Cola, and none could be tapped (OnePlus, 29 Dec)
  it.each([['330 ml cola', ['Soft drink, sugar added · 135 kcal', 'Soft drink, artificial sweetener added · 3 kcal']], ['a coke', ['Soft drink, sugar added · 141 kcal', 'Soft drink, artificial sweetener added · 3 kcal']], ['2 cokes', ['Soft drink, sugar added · 281 kcal', 'Soft drink, artificial sweetener added · 7 kcal']],
    ['200 g bread', ['Bread, white · 532 kcal', 'Bread, wholegrain · 500 kcal']], ['200 g plaice', ['Plaice, raw · 180 kcal', 'Plaice, fillet, breaded · 272 kcal', 'Plaice, fillet, battered · 502 kcal']]])('which one: %s has choices that can be told apart', async (line, are) => {
    const { said } = await (await phone({ gym: false })).say(line);
    expect(choicesIn(said)).toEqual({ text: expect.stringMatching(/^Which “.+” was it\? Nothing is logged yet\.$/u), choices: are });
  });
  it.each([['en', 'a pizza'], ['en', '200 g cheese'], ['en', '200 g oatmeal'], ['en', '200 g sausage'], ['da', '33 cl cola'], ['da', '200 g sild']] as const)('every choice of “%s: %s” can be tapped, and is that food', async (lang, line) => {
    const { choices } = choicesIn((await (await phone({ gym: false, lang })).say(line)).said);
    expect(new Set(choices.map((x) => x.split(' · ')[0])).size).toBe(choices.length); expect(choices.length).toBeGreaterThan(1);
    for (const o of [{}, { gym: false }, { gym: false, used: true }] as const) for (const x of choices) {
      const p = await phone({ ...o, lang }); if ((await p.say(line)).did.length) continue; // their own food by that name
      const r = await p.say(x);
      if (r.did.length) expect(r.did.join(), x).toContain(x.split(/ · | \(/u)[0]); else expect(r.said, x).toMatch(/^About how many grams/u);
    }
  });
  it('the chat has them as buttons under the newest message only, with a way out', async () => {
    const { e, c } = await phone({ gym: false }), map = new Map<string, string>();
    const chat = coachChat({ engine: () => e, kept: { get: <T,>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k)!) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } }, ask: async () => ({ error: 'KEY CARD', usd: 0, ms: 0 }), lang: () => 'en', tz: () => TZ, now: c.now, hasKey: () => false });
    const answer = async (text: string) => { c.tick(60_000); chat.mine(text); const r = await chat.answer(text); if (!r.ok) throw new Error(r.error); return r.msg; };
    const which = await answer('330 ml cola'), q = chat.picks(which.id)!;
    expect(q).toEqual({ picks: ['Soft drink, sugar added · 135 kcal', 'Soft drink, artificial sweetener added · 3 kcal'], many: false, start: false, lang: 'en' });
    const done = await answer(q.picks[1]);
    expect(done.a!.did[0].label).toContain('logged 330 ml Soft drink, artificial sweetener added'); expect([chat.picks(which.id), chat.picks(done.id)]).toEqual([undefined, undefined]);
    await answer('200 g bread'); const none = await answer(CHAT_WORDS.en.noneOf);
    expect([none.text, none.a!.did]).toEqual(['Okay, then nothing is logged.', []]);
  });
  it('the only one the app has is a product: its maker stands in the question', async () => {
    const r = await (await phone({ gym: false })).say('cookie dough');
    expect(r.did).toEqual([]); expect(r.said).toMatch(/1\. Cookie Dough \(.+\) · \d+ kcal/u);
  });
});

describe('a food that goes in as his usual size (his own phone, 29 Dec)', () => {
  it.each(['make it two', 'no, two', 'I had two', 'make that 2 bananas', 'nej der var 2'])('a banana, then "%s", then "no, three"', async (text) => {
    const p = await phone({ used: true, gym: false });
    await p.say('log a banana');
    const one = Number(p.foods().at(-1)!.split(' ').at(-1));
    await p.say(text); expect(p.foods().at(-1)).toMatch(new RegExp(` ${one * 2}$`));
    await p.say('no, three'); expect(p.foods().at(-1)).toMatch(new RegExp(` ${one * 3}$`));
  });
  it.each(['double it', 'make it double', 'twice that', 'dobbelt op'])('200 g skyr, then "%s"', async (text) => {
    const p = await phone({ gym: false });
    await p.all('200 g skyr', text); expect(p.foods().at(-1)).toMatch(/ 400$/u);
  });
  it('"undo that, just log a banana" with nothing to undo is still a banana', async () => {
    const p = await phone({ used: true, gym: false }), n = p.foods().length, r = await p.say('undo that just log a banana');
    expect([p.foods().length - n, r.did.length]).toEqual([1, 1]);
  });
  describe('a sleep told by its two times is counted here (OnePlus, 30 Dec: "How many hours was it?" to 7:12 and 10:03)', () => {
    const day = '2026-11-02', at = (t: string, d = day) => Date.parse(`${d}T${t}:00+01:00`);
    const told = async (hour: string, line: string, seen?: [from: number, to: number], lang?: 'da') => {
      const p = await phone({ gym: false, ...(lang ? { lang } : {}) });
      p.c.set(at(hour));
      if (seen) await p.e.commit({ type: 'watch', label: 'Watch', source: 'system', ops: [{ op: 'create', record: { id: 'w1', kind: 'sleep', at: seen[1], tz: TZ, day, start: seen[0], end: seen[1], minutes: Math.round((seen[1] - seen[0]) / 60_000), hcId: 'x', app: 'watch' } }] as never });
      const r = await p.say(line), got = nightOn(p.e.allRecords(), day, { now: p.c.now(), tz: TZ });
      return { ...r, night: got?.state === 'known' ? [got.night.minutes, got.night.napMin ?? 0, got.night.start, got.night.end] : [got?.state, got?.state === 'missing' ? got.napMin : undefined] };
    };
    const whole = [at('23:00', '2026-11-01'), at('06:30')] as [number, number], same = [at('07:12'), at('10:03')] as [number, number];
    it.each(['I slept from 7:12 to 10:03 this morning', 'slept from 7:12 to 10:03', 'this morning I slept from 7.12 to 10.03', 'jeg sov fra 7:12 til 10:03 i morges'])('%s', async (line) => {
      for (const seen of [undefined, same]) expect((await told('11:00', line, seen, line.startsWith('jeg') ? 'da' : undefined)).night, String(seen)).toEqual([171, 0, ...same]);
    });
    it('in the evening "this morning" still says which one it was, and without it the hours are asked about', async () => {
      expect((await told('20:00', 'I slept from 7:12 to 10:03 this morning')).night).toEqual([171, 0, ...same]);
      const r = await told('22:30', 'slept from 7:12 to 10:03');
      expect([r.did, r.offers.length, r.said]).toEqual([[], 1, 'Was that last night? Then I’ll save 2 h 51 min of sleep.']);
    });
    it('after a whole night it goes beside it, and so does a short one alone', async () => {
      const r = await told('11:00', 'I slept from 8 to 9:30 this morning', whole);
      expect([r.did, r.night]).toEqual([['logged nap 1 h 30 min'], [540, 90, ...whole]]);
      expect((await told('11:00', 'I slept from 8:00 to 8:40 this morning')).night).toEqual(['missing', 40]);
    });
    it('a night that ended this morning is that night, with its times', async () => {
      for (const line of ['went to bed at 23 and woke up at 7 this morning', 'slept from 11 to 7']) expect((await told('09:00', line)).night, line).toEqual([480, 0, at('23:00', '2026-11-01'), at('07:00')]);
      expect((await told('18:00', 'I slept from 1 to 5 this morning')).night).toEqual([240, 0, at('01:00'), at('05:00')]);
    });
    it('"3 hours this morning" is the hours, and beside a night that is there it asks which it was', async () => {
      for (const [hour, line, lang] of [['11:00', 'I slept 3 hours this morning', undefined], ['18:00', 'jeg sov 3 timer i morges', 'da']] as const) expect((await told(hour, line, undefined, lang)).night.slice(0, 2), line).toEqual([180, 0]);
      const r = await told('18:00', 'I slept 3 hours this morning', whole);
      expect([r.did, r.offers.length, r.night]).toEqual([[], 1, [450, 0, ...whole]]);
    });
    it('one that isn’t over yet, or was in the afternoon, is no night', async () => {
      for (const [hour, line] of [['09:00', 'I slept from 7:12 to 10:03 this morning'], ['18:00', 'I slept from 13 to 15']]) { const r = await told(hour, line); expect([r.did, r.night], line).toEqual([[], [undefined, undefined]]); }
    });
  });
});
