import { describe, expect, it } from 'vitest';
import { apply, check } from '../../src/coach/actions';
import { newTalk, send, type Ask } from '../../src/coach/send';
import { shortWorkoutMinutes } from '../../src/coach/short-workout';
import { setsOf, startSession } from '../../src/engine/workout';
import { fresh, TZ } from '../engine/helpers';

async function setup() {
  const f = await fresh();
  const { id, ops } = startSession({ id: 'my-session', name: 'Pull', now: f.c.now(), day: '2026-11-02',
    slots: ['bench-press', 'barbell-row', 'hammer-curl'].map((exerciseId) => ({
      exerciseId, restSec: 120, sets: Array.from({ length: 4 }, () => ({ planned: { kg: 40, reps: 8 } })),
    })) });
  await f.e.commit({ type: 'start', label: 'Pull', ops });
  const completed = id + '.x2.s3';
  const log = (setId: string) => f.e.commit({ type: 'set.tick', label: 'logged', ops: [
    { op: 'update', id: setId, set: { done: { kg: 40, reps: 9, at: f.c.now() } } },
  ] });
  await log(completed);
  const talk = newTalk();
  const opts = () => ({ now: f.c.now(), tz: TZ, lang: 'en' as const });
  const message = (text: string, ask: Ask = async () => { throw new Error('an offline message called the provider'); }) =>
    send(f.e, talk, text, { ...opts(), ask });
  return { ...f, id, completed, talk, log, opts, message };
}

describe('asking for a shorter live workout in chat', () => {
  it('previews named pending work offline, applies once, and Undo preserves a later logged set', async () => {
    const f = await setup();
    const first = await f.message('I have 15 minutes left.');
    if (!first.ok) throw new Error(first.error);
    expect(first.answer.model).toBe('on-device');
    const preview = first.answer.shown.offers[0];
    expect(preview.label).toMatch(/4 × Barbell Bench Press|4 × Bench Press|4 × Bench press/i);
    expect(preview.workoutScope?.trimIds).not.toContain(f.completed);
    expect(f.e.all('set').some((s) => s.trimmed)).toBe(false);
    const yes = await f.message('yes');
    if (!yes.ok) throw new Error(yes.error);
    expect(yes.answer.shown.did[0].actionId).toBe(preview.id);
    expect(f.e.actions().filter((a) => a.type === 'coach.shorten_workout')).toHaveLength(1);
    const late = preview.workoutScope!.trimIds[0];
    await f.log(late);
    expect(setsOf(f.e.allRecords(), f.id).flatMap((slot) => slot.sets).some((s) => s.id === late)).toBe(true);
    expect((await f.e.undo(preview.id)).status).toBe('saved');
    expect(f.e.all('set').some((s) => s.trimmed)).toBe(false);
    expect(f.e.get<'set'>(f.completed)?.done?.reps).toBe(9);
    expect(f.e.get<'set'>(late)?.done?.reps).toBe(9);
    f.e.close();
  });

  it.each([5, 20])('rechecks the original deadline after %i minutes before shortening', async elapsed => {
    const f = await setup();
    await f.message('I have 15 minutes left');
    const offer = f.talk.pending[0];
    f.c.tick(elapsed * 60_000);
    const checked = check(offer.proposal, 'command', { records: f.e.allRecords(), ...f.opts() });
    if (!checked.ok) throw new Error(checked.reason);
    expect(await apply(f.e, checked, offer.id, f.opts(), offer)).toHaveProperty('failed');
    const yes = await f.message('yes');
    expect(yes.ok && yes.answer.shown.did).toEqual([]);
    if (elapsed >= 15) expect(yes.ok && yes.answer.shown.text).toContain('has passed');
    expect(f.e.all('set').some(s => s.trimmed)).toBe(false);
    f.e.close();
  });

  it('rejects a stale preview after an independent set is done, then accepts a fresh one', async () => {
    const f = await setup();
    await f.message('15 minutes left');
    const previous = f.talk.pending[0];
    const changed = previous.workoutScope!.trimIds.at(-1)!;
    await f.log(changed);
    const c = check(previous.proposal, 'command', { records: f.e.allRecords(), ...f.opts() });
    if (!c.ok) throw new Error(c.reason);
    expect(await apply(f.e, c, previous.id, f.opts(), previous)).toHaveProperty('failed');
    expect(f.e.all('set').some((s) => s.trimmed)).toBe(false);
    const refreshed = await f.message('Jeg har 15 minutter tilbage');
    expect(refreshed.ok && refreshed.answer.shown.text).toContain('Vil du bruge den korte afslutning?');
    expect(f.talk.pending[0].workoutScope?.trimIds).not.toContain(changed);
    f.e.close();
  });

  it('keeps a requested AI edit as a preview and handles free-form messages through the provider', async () => {
    const f = await setup();
    const r = await f.message('Will the rest of this workout fit in twelve minutes with my usual rests?', async (_model, req) => {
      expect(req.system).toContain('session id my-session');
      return { reply: { say: 'Here is a shorter finish for your session.', actions: [{ how: 'do', name: 'shorten_workout', sessionId: f.id, minutes: 12 }] }, usd: 0, ms: 1 };
    });
    expect(r.ok && r.answer.shown.did).toEqual([]);
    expect(r.ok && r.answer.shown.offers).toHaveLength(1);
    expect(f.e.all('set').some((s) => s.trimmed)).toBe(false);
    expect(shortWorkoutMinutes('Jeg har 15 minutter tilbage')).toBe(15);
    for (const text of ['I have 15 minutes before my match', 'I have 15 minutes left and I feel faint', 'I have 0 minutes left']) expect(shortWorkoutMinutes(text)).toBeUndefined();
    f.e.close();
  });

  it('offers no change when all sets fit or no full set fits before the current rest ends', async () => {
    const f = await setup();
    const ample = await f.message('I have 120 minutes left');
    expect(ample.ok && ample.answer.shown.text).toContain('already fit');
    expect(f.talk.pending).toEqual([]);
    await f.e.commit({ type: 'rest', label: 'Rest', ops: [{ op: 'update', id: f.id, set: {
      rest: { startedAt: f.c.now(), endsAt: f.c.now() + 180_000, totalSec: 180 },
    } }] });
    const short = await f.message('I have 1 minute left');
    expect(short.ok && short.answer.shown.text).toContain('no full sets');
    expect(f.talk.pending).toEqual([]);
    expect(f.e.all('set').some((s) => s.trimmed)).toBe(false);
    f.e.close();
  });
});
