import { afterEach, describe, expect, it } from 'vitest';
import { newTalk, send } from '../../src/coach/send';
import { check, apply, readProposal } from '../../src/coach/actions';
import { localSetReply } from '../../src/coach/set-log';
import { shownMs, startSession } from '../../src/engine/workout';
import { fresh, TZ } from '../engine/helpers';
import type { Engine } from '../../src/engine/engine';

const engines: Engine[] = [];
afterEach(() => engines.splice(0).forEach(e => e.close()));
async function setup() {
  const { e, c } = await fresh(); engines.push(e);
  const start = startSession({ id: 's', now: c.now(), day: '2026-11-02', name: 'Push', slots: [{
    exerciseId: 'bench-press', restSec: 90, sets: [1, 2, 3].map(() => ({ planned: { kg: 80, reps: 8 } })),
  }] });
  await e.commit({ type: 'start', label: 'Start', ops: start.ops });
  const talk = newTalk();
  const options = { now: c.now(), tz: TZ, lang: 'en' as const, ask: async () => { throw Error('Should work offline'); } };
  const msg = async (text: string, lang: 'en' | 'da' = 'en', requestId?: string) => {
    const result = await send(e, talk, text, { ...options, lang, requestId });
    if (!result.ok) throw Error(result.error);
    return result.answer.shown;
  };
  return { e, c, talk, msg, options, one: 's.x0.s0', two: 's.x0.s1' };
}

describe('hands-free logging', () => {
  it('uses the set bound by the open workout and reads back the original kg, reps and time after undoing a correction', async () => {
    const { e, c, talk, msg, two } = await setup();
    talk.windowSet = { id: two, rev: e.get(two)!.rev };
    const first = await msg('eighty kilos for eight', 'en', 'spoken');
    expect(first.did[0]?.label).toMatch(/set 2 · 80 kg × 8 reps/);
    const original = e.get<'set'>(two)!.done;
    expect(original).toMatchObject({ kg: 80, reps: 8, at: c.now() });
    const corrected = await msg('Ret: otte gentagelser med 82,5 kilo', 'da');
    expect(corrected.did).toHaveLength(1);
    expect(e.get<'set'>(two)!.done).toEqual({ ...original, kg: 82.5 });
    const undone = await msg('fortryd', 'da');
    expect(undone.did).toHaveLength(1);
    expect(e.get<'set'>(two)!.done).toEqual(original);
    expect((await e.undo(first.did[0].actionId)).status).toBe('saved');
    expect(e.get<'set'>(two)!.done).toBeUndefined();
  });

  it('told to the Coach hours later, the workout\'s clock goes on from where it stood', async () => {
    const { e, c, options, msg, two } = await setup();
    await msg('80 for 8');
    c.tick(150 * 60_000); options.now = c.now();
    expect((await msg('80 for 7')).did).toHaveLength(1);
    expect(e.get<'set'>(two)!.done).toMatchObject({ reps: 7, at: c.now() });
    expect(shownMs(e.allRecords(), e.get<'session'>('s')!, c.now() + 60_000)).toBe(60_000);
  });

  it('plain numbers are the next set of the exercise he is on, one after the other (23 Dec)', async () => {
    const { e, msg, one, two } = await setup();
    expect((await msg('80 for 8')).did[0]?.label).toContain('set 1');
    expect((await msg('80 kg 7 reps')).did[0]?.label).toContain('set 2');
    expect([e.get<'set'>(one)!.done?.reps, e.get<'set'>(two)!.done?.reps]).toEqual([8, 7]);
  });

  it('locates an explicitly named ordinal, skips already completed rows, and rejects ambiguity and refusals', async () => {
    const { e, msg, one, two } = await setup();
    // what isn't one short, clear thing is the AI's to read (one-thing.ts): either way nothing is logged here
    for (const phrase of ["Don't log this set: 80 kg 8 reps", 'Log set 2: 8 at 80 kg?', 'Log set 2: 8 at 80 no 85', 'Log set 2: 8 at 80 and book a lunch']) {
      await msg(phrase).catch((x: Error) => expect(x.message, phrase).toBe('Should work offline'));
      expect(e.all('set').filter((s) => s.done), phrase).toEqual([]);
    }
    const result = await msg('Bench Press set two: 8 reps at 80 kg');
    expect(result.did[0]?.label).toContain('set 2');
    expect(e.get<'set'>(one)!.done).toBeUndefined();
    // it stands already: the phone overwrites nothing, the AI works out what he means
    await expect(msg('Bench Press set 2: 8 reps at 85 kg')).rejects.toThrow('Should work offline');
    expect(e.get<'set'>(two)!.done).toMatchObject({ kg: 80, reps: 8 });
  });

  it('names sets the way the workout screen numbers them: a warm-up first does not shift "set 1" (Codex, 13 Dec)', async () => {
    const { e, c } = await fresh(); engines.push(e);
    const start = startSession({ id: 's', now: c.now(), day: '2026-11-02', name: 'Push', slots: [{
      exerciseId: 'bench-press', restSec: 90, sets: [{ type: 'warmup', planned: { kg: 40, reps: 10 } }, { planned: { kg: 80, reps: 8 } }, { planned: { kg: 80, reps: 8 } }],
    }] });
    await e.commit({ type: 'start', label: 'Start', ops: start.ops });
    const options = { now: c.now(), tz: TZ, lang: 'en' as const, ask: async () => { throw Error('Should work offline'); } };
    const result = await send(e, newTalk(), 'Bench press set 1: 8 at 80', options);
    if (!result.ok) throw Error(result.error);
    expect(result.answer.shown.did[0]?.label).toContain('set 1');
    expect(e.get<'set'>('s.x0.s0')!.done).toBeUndefined(); // the warm-up stays as it was
    expect(e.get<'set'>('s.x0.s1')!.done).toMatchObject({ kg: 80, reps: 8 }); // the screen's set 1
  });

  it('keeps schedule, nutrition and other corrections on their own Coach routes, even just after a saved set', async () => {
    const { e, msg, talk, options, one } = await setup();
    talk.windowSet = { id: one, rev: e.get(one)!.rev };
    await msg('80 kg 8 reps');
    for (const text of ['Correction: my shift changed. 18:30 is my regular workout time now.', 'Correction: I drank 500 ml.',
      'Correction: I slept 7 hours.', 'Set protein to 175 g.', 'Set calories to 2600.', 'Set my fat target to 70']) {
      expect(localSetReply(e.allRecords(), talk, text, options.now, false), text).toBeUndefined();
      let called = false;
      const result = await send(e, talk, text, { ...options, ask: async () => { called = true; return { usd: 0, ms: 1, reply: { say: 'Okay.', actions: [] } }; } });
      expect(result.ok, text).toBe(true);
      expect(called, text).toBe(true);
    }
    expect((await msg('Correct Bench Press set one: 82.5 kg 8 reps')).did).toHaveLength(1);
  });

  it('stores the spoken pounds, preserves the weight on a reps-only correction, and rejects model-supplied set writes', async () => {
    const { e, talk, msg, one, options } = await setup();
    talk.windowSet = { id: one, rev: e.get(one)!.rev };
    expect((await msg('180 pounds for 5')).did).toHaveLength(1);
    expect(e.get<'set'>(one)!.done).toMatchObject({ kg: 81.65, reps: 5, entered: { value: 180, unit: 'lb' } });
    expect((await msg('Correction: 6 reps')).did).toHaveLength(1);
    expect(e.get<'set'>(one)!.done).toMatchObject({ kg: 81.65, reps: 6, entered: { value: 180, unit: 'lb' } });
    const invented = { name: 'log_set' as const, sessionId: 's', setId: 's.x0.s1', setRev: 1, kg: 80, reps: 8 };
    expect(readProposal(invented)).toHaveProperty('error');
    const r = await send(e, talk, 'What is the next exercise?', { ...options, ask: async () => ({ usd: 0, ms: 1, reply: {
      say: 'Set saved.', actions: [{ how: 'do', ...invented }],
    } }) });
    expect(r.ok && r.answer.shown.did).toEqual([]);
    expect(e.get<'set'>(invented.setId)!.done).toBeUndefined();
    expect(localSetReply(e.allRecords(), talk, 'undo', options.now, false)?.actions).toEqual([]);
  });

  it('keeps the original set when another tab completes or corrects it before commit', async () => {
    const { e, talk, msg, one, two, options, c } = await setup();
    talk.windowSet = { id: one, rev: e.get(one)!.rev };
    const proposed = localSetReply(e.allRecords(), talk, '80 kg 8 reps', c.now(), false)!.actions[0];
    const held = check(proposed, 'command', { records: e.allRecords(), ...options });
    if (!held.ok) throw Error(held.reason);
    const performed = { at: c.now(), kg: 85, reps: 6, rir: 2 };
    await e.commit({ type: 'set.tick', label: 'Existing set', ops: [{ op: 'update', id: one, set: { done: performed } }] });
    expect(await apply(e, held, 'late', options)).toHaveProperty('failed');
    expect(e.get<'set'>(one)!.done).toEqual(performed);
    expect(e.get<'set'>(two)!.done).toBeUndefined();
    expect((await msg('Correct Bench Press set 1: 80 kg 7 reps')).did).toHaveLength(1);
    expect(e.get<'set'>(one)!.done).toEqual({ ...performed, kg: 80, reps: 7 });
    await e.commit({ type: 'set.tick', label: 'Edited outside chat', ops: [{ op: 'update', id: one, set: { done: performed } }] });
    expect((await msg('Correct Bench Press set 1: 80 kg 6 reps')).did).toEqual([]);
    expect((await msg('undo')).did).toEqual([]);
    expect(e.get<'set'>(one)!.done).toEqual(performed);
  });
});
