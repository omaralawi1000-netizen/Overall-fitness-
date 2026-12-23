import { describe, expect, it, vi } from 'vitest';
import { newTalk, send } from '../../src/coach/send';
import { asksFor, exactMeasurement } from '../../src/coach/untrusted';
import { TZ, fresh } from '../engine/helpers';

describe('on-device measurement logging', () => {
  it('saves an explicit bodyweight and water in the local engine with real Undo and no provider', async () => {
    const { e, c } = await fresh();
    const ask = vi.fn(async () => { throw Error('This phone is offline'); });
    const o = { ask, lang: 'en' as const, now: c.now(), tz: TZ };
    const t = newTalk();
    for (const [text, name] of [['Log 78 kg bodyweight.', 'log_weight'], ['Registrer 3 dl vand', 'log_water']]) {
      const r = await send(e, t, text, o);
      expect(r.ok && r.answer).toMatchObject({ model: 'on-device', usd: 0, shown: { did: [{ name, undo: true }] } });
      expect(ask).not.toHaveBeenCalled();
      const last = r.ok && r.answer.shown.did[0];
      if (!last) throw Error('missing receipt');
      if (name === 'log_weight') expect(e.all<'bodyweight'>('bodyweight')[0].kg).toBe(78);
      else {
        expect(e.all<'water'>('water')[0].ml).toBe(300);
        await e.undo(last.actionId);
      }
    }
    expect(e.all('water')).toHaveLength(0);
    expect(e.all('bodyweight')).toHaveLength(1);
  });

  it('accepts explicit measured conversions and leaves ambiguous portions or combined questions to chat', () => {
    expect(exactMeasurement('Could you record my bodyweight as 180 lb?')).toEqual({ name: 'log_weight', kg: 81.65 });
    expect(exactMeasurement('Log 0,5 liter vand')).toEqual({ name: 'log_water', ml: 500 });
    expect(exactMeasurement('Log 2.75 dl water')).toEqual({ name: 'log_water', ml: 275 });
    expect(exactMeasurement('Log 0.1255 l water')).toEqual({ name: 'log_water', ml: 125.5 });
    for (const t of ['Log 8 at 40 for these rows.', 'log 78 kg', 'Should I log 78 kg bodyweight?', 'Do not log 78 kg bodyweight',
      'Log 3 glasses of water', 'Log 78 kg bodyweight and explain my trend', 'Log bodyweight 78',
      'Log 250 ml of water and my lunch', 'log 200 ml milk', 'I drank 500 ml water']) expect(exactMeasurement(t), t).toBeUndefined();
  });

  it('a request to log food cannot authorize an unsolicited water or bodyweight change', async () => {
    const { e, c } = await fresh();
    for (const s of ['log my banana', 'log 200 ml milk', 'log the weight of the stew, 350 g', 'log a bottle of milk', 'log coconut water']) {
      expect(asksFor('log_weight', s), s).toBe(false);
      expect(asksFor('log_water', s), s).toBe(false);
    }
    const ask = async () => ({ usd: 0, ms: 1, reply: { say: 'Logged.', actions: [
      { how: 'do' as const, name: 'log_water' as const, ml: 250 }, { how: 'do' as const, name: 'log_weight' as const, kg: 78 },
    ] } });
    await send(e, newTalk(), 'Log a banana.', { ask, lang: 'en', now: c.now(), tz: TZ });
    expect(e.all('bodyweight')).toHaveLength(0); expect(e.all('water')).toHaveLength(0);
    expect(asksFor('log_water', 'log this bottle, 500 ml')).toBe(true);
    expect(asksFor('log_water', 'log my banana and 250 ml water')).toBe(true);
  });
});
