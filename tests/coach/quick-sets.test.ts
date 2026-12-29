import { afterEach, describe, expect, it } from 'vitest';
import { newTalk, send } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import type { WorkSet } from '../../src/engine/model';
import { startSession } from '../../src/engine/workout';
import { fresh, TZ } from '../engine/helpers';

const engines: Engine[] = [];
afterEach(() => engines.splice(0).forEach((e) => e.close()));

/** bench 92.5 × 6 planned four times, the first one said and saved; then overhead press */
async function gym(o: { first?: string; rest?: true; lift?: string } = {}) {
  const { e, c } = await fresh(); engines.push(e);
  const start = startSession({ id: 's', now: c.now(), day: '2026-11-02', name: 'Push', slots: [
    { exerciseId: o.lift ?? 'bench-press', restSec: 90, sets: [1, 2, 3, 4].map(() => ({ planned: o.lift ? { reps: 8 } : { kg: 92.5, reps: 6 } })) },
    { exerciseId: 'overhead-press', restSec: 90, sets: [1, 2].map(() => ({ planned: { kg: 50, reps: 8 } })) }] });
  await e.commit({ type: 'start', label: 'Start', ops: start.ops });
  const talk = newTalk();
  let asked = 0;
  const say = async (text: string, lang: 'en' | 'da' = 'en') => {
    asked = 0;
    const r = await send(e, talk, text, { now: c.now(), tz: TZ, lang, ask: async () => { asked++; return { error: 'the Coach', usd: 0, ms: 0 }; } });
    c.tick(60_000);
    return { coach: asked > 0, text: r.ok ? r.answer.shown.text : '', did: r.ok ? r.answer.shown.did : [] };
  };
  const done = () => (e.allRecords().filter((r) => r.kind === 'set') as WorkSet[]).filter((s) => s.done).sort((a, b) => a.order - b.order).map((s) => [s.done!.kg, s.done!.reps]);
  if (o.first !== '') await say(o.first ?? '90 for 7');
  if (o.rest) await e.commit({ type: 'r', label: 'r', source: 'system', ops: [{ op: 'update', id: 's', set: { rest: { startedAt: c.now(), endsAt: c.now() + 60_000, totalSec: 90 } } }] });
  return { e, c, talk, say, done };
}

describe('the short things said between two sets', () => {
  it.each([
    // the set just done again
    ['same again', [90, 7]], ['samme igen', [90, 7]], ['same', [90, 7]], ['and the same again', [90, 7]],
    // its weight, other reps
    ['same weight, 5 reps', [90, 5]], ['same weight for 5', [90, 5]], ['samme vægt, 5 gange', [90, 5]], ['same weight but only 5', [90, 5]],
    // the weight the app shows for the next one
    ['6 reps', [92.5, 6]], ['I got 5', [92.5, 5]], ['got 5', [92.5, 5]], ['only 4', [92.5, 4]], ['jeg fik 5', [92.5, 5]], ['done', [92.5, 6]], ['done, all 6', [92.5, 6]], ['same weight, 5 reps this time', [90, 5]],
    // which number is the weight
    ['92.5 x 6', [92.5, 6]], ['92.5x6', [92.5, 6]], ['6 x 95', [95, 6]], ['95 × 5', [95, 5]], ['95kg x8', [95, 8]], ['95 gange 8', [95, 8]],
    // with the lift named
    ['Bench 95 x 8', [95, 8]], ['bænk 95x8', [95, 8]], ['bench 6 reps', [92.5, 6]], ['95x8 bænk', [95, 8]],
  ])('%s', async (text, set) => {
    const { say, done } = await gym();
    const r = await say(text);
    expect([r.coach, r.did.length], r.text).toEqual([false, 1]);
    expect(done()).toEqual([[90, 7], set]);
  });

  it.each([
    ['I did 3 sets of 92.5 for 6', [[92.5, 6], [92.5, 6], [92.5, 6]]], ['92.5 for 6, 6 and 5', [[92.5, 6], [92.5, 6], [92.5, 5]]], ['3 sæt af 90 kg 6 gange', [[90, 6], [90, 6], [90, 6]]],
    ...['3x8 90 kg', '90 kg 3x8', '90 3x8', '3 x 8 at 90', '3x8 @ 90', '3x8 på 90', 'bench 3x8 90kg'].map((t) => [t, [[90, 8], [90, 8], [90, 8]]] as [string, number[][]]),
    // the weight the app shows
    ['3x6', [[92.5, 6], [92.5, 6], [92.5, 6]]], ['8, 8, 7', [[92.5, 8], [92.5, 8], [92.5, 7]]], ['90 for 8, 8, 7', [[90, 8], [90, 8], [90, 7]]],
  ])('several at once: %s', async (text, sets) => {
    const { say, done } = await gym({ first: '' });
    expect((await say(text)).coach).toBe(false);
    expect(done()).toEqual(sets);
  });

  it('"no, 5 reps" puts the one just saved right', async () => {
    const { say, done } = await gym();
    for (const [text, set] of [['no, 5 reps', [90, 5]], ['nej, 6 reps', [90, 6]], ['actually 92.5 for 6', [92.5, 6]]] as const) {
      expect((await say(text)).coach, text).toBe(false);
      expect(done(), text).toEqual([set]);
    }
    const other = await gym({ first: '90 for 8' });
    expect((await other.say('sorry 7 not 8')).coach).toBe(false);
    expect(other.done()).toEqual([[90, 7]]);
  });

  it('"on that one" is the set he just did, and never the next one', async () => {
    const first = await gym({ first: '' });
    expect((await first.say('I only got 5 on that one')).coach).toBe(false);
    expect(first.done()).toEqual([[92.5, 5]]);
    const saved = await gym();
    expect((await saved.say('I only got 5 on that one')).coach).toBe(false);
    expect(saved.done()).toEqual([[90, 5]]);
  });

  it('a set of another lift of today, a warm-up, and how hard it was', async () => {
    const { e, say, done } = await gym({ first: '' });
    for (const text of ['overhead press 50 x 8', 'warm up 60 for 10', '92.5 for 6 rpe 9', '92.5 x 6 @8.5']) expect((await say(text)).coach, text).toBe(false);
    const sets = (e.allRecords().filter((r) => r.kind === 'set') as WorkSet[]).filter((s) => s.done).sort((a, b) => a.done!.at - b.done!.at);
    expect(sets.map((s) => [s.type, s.done!.kg, s.done!.reps, s.done!.rpe])).toEqual([['working', 50, 8, undefined], ['warmup', 60, 10, undefined], ['working', 92.5, 6, 9], ['working', 92.5, 6, 8.5]]);
    expect(done()).toHaveLength(4);
  });

  it('pull-ups have no weight to say', async () => {
    for (const [text, sets] of [['10 reps', [[undefined, 10]]], ['10', [[undefined, 10]]], ['12 pull ups', [[undefined, 12]]], ['3x10', [[undefined, 10], [undefined, 10], [undefined, 10]]], ['12, 10, 8', [[undefined, 12], [undefined, 10], [undefined, 8]]], ['+20 kg for 5', [[20, 5]]]] as const) {
      const { say, done } = await gym({ first: '', lift: 'pull-up' });
      expect((await say(text)).coach, text).toBe(false);
      expect(done(), text).toEqual(sets);
    }
    const { say, done } = await gym({ first: '10 reps', lift: 'pull-up' });
    await say('no, 9 reps'); await say('same again');
    expect(done()).toEqual([[undefined, 9], [undefined, 9]]);
  });

  it('"last set was 90 for 8" is the set before this rest', async () => {
    const { say, done } = await gym({ rest: true });
    await say('last set was 90 for 8');
    expect(done()).toEqual([[90, 8]]);
  });

  it('leaves to the Coach what it can not know', async () => {
    const resting = await gym({ rest: true });
    // in the rest "done" can be the whole workout
    expect((await resting.say('done')).coach).toBe(true);
    const { say, done, talk } = await gym();
    for (const text of ['same as last week?', '20 x 5', '8 x 8', '3x8 20 kg', '12 push ups', 'same exercise tomorrow', '3 sets of 20 for 6', 'got 60 minutes left', 'that was the same as before']) expect((await say(text)).coach, text).toBe(true);
    talk.convo.push({ role: 'coach', text: 'How many reps do you think you have left?' });
    await say('2');
    expect(done()).toEqual([[90, 7]]);
  });

  it('knows what comes next, and that no rest is running', async () => {
    const { say } = await gym();
    expect(await say('next exercise')).toMatchObject({ coach: false, text: 'Next is Overhead Press: 50 kg × 8.' });
    expect(await say('næste øvelse', 'da')).toMatchObject({ coach: false, text: expect.stringMatching(/^Næste er .*50 kg × 8/) });
    expect(await say('skip rest')).toMatchObject({ coach: false, did: [] });
  });

  it('means nothing without a workout', async () => {
    const { e, c } = await fresh(); engines.push(e);
    for (const text of ['same again', '6 reps', 'done', 'next exercise']) {
      const r = await send(e, newTalk(), text, { now: c.now(), tz: TZ, lang: 'en', ask: async () => ({ error: 'the Coach', usd: 0, ms: 0 }) });
      expect(r.ok, text).toBe(false);
    }
  });
});
