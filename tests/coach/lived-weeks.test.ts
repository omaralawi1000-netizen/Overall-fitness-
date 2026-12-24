import { describe, expect, it } from 'vitest';
import { finishTurn, type ModelReply } from '../../src/coach/coach';
import { buildFacts } from '../../src/coach/facts';
import { asksFoodFigures } from '../../src/coach/food-lookup';
import { newTalk, send, type Asked } from '../../src/coach/send';
import { appOf, at, person, TZ } from '../../exam/brains/made-up';

// What twelve lived weeks with the real Coach showed (24 Dec 2026), each as the smallest thing that goes wrong without its fix.
const MON = '2026-12-14';
const life = async (name: string) => {
  let now = at('2026-12-15', '12:00');
  const { e } = await appOf({ name: `lived.${name}`, lang: 'en', records: person('en', MON), now: () => now, phone: true, key: '' }), talk = newTalk();
  const seen: { system: string; turns: { role: string; text: string }[] }[] = [];
  const say = async (day: string, time: string, text: string, reply: ModelReply | ((tools: NonNullable<Parameters<Parameters<typeof send>[3]['ask']>[3]>) => ModelReply)) => {
    now = at(day, time);
    const r = await send(e, talk, text, { ask: async (_m, req, _e, tools): Promise<Asked> => { seen.push(req as never); return { reply: typeof reply === 'function' ? reply(tools!) : reply, usd: 0, ms: 0 }; }, now, tz: TZ, lang: 'en' });
    if (!r.ok) throw new Error(r.error);
    return r.answer.shown;
  };
  return { e, say, seen };
};

describe('the talk goes on for days', () => {
  it('each message carries its day and time, and an older one is said to be older', async () => {
    const f = await life('days');
    await f.say('2026-12-15', '12:00', 'I have a fever, only had juice today', { say: 'Rest.', actions: [] });
    await f.say('2026-12-15', '12:05', 'ok', { say: 'Good.', actions: [] });
    expect(f.seen[1].system).not.toContain('THE TALK runs over several days');
    await f.say('2026-12-17', '23:50', 'what about tonight', { say: 'Sleep.', actions: [] });
    expect(f.seen[2].system).toContain('THE TALK runs over several days');
    expect(f.seen[2].turns.filter((t) => t.role === 'user').map((t) => t.text)).toEqual(['[Tuesday 2026-12-15, 12:00] I have a fever, only had juice today', '[Tuesday 2026-12-15, 12:05] ok', '[Thursday 2026-12-17, 23:50] what about tonight']);
  });
});

describe('one stumble never costs the answer', () => {
  it('a tool that throws tells the Coach so, and the answer still comes', async () => {
    const f = await life('stumble');
    let heard = '', asked = 0;
    const r = await f.say('2026-12-15', '12:00', 'am I losing progress', (tools) => { heard = tools.plan!.run('do_in_app', { get change(): string { if (asked++) return 'finish'; throw new Error('boom'); } }); return { say: 'No, you are not.', actions: [] }; });
    expect(heard).toMatch(/^NOT POSSIBLE/);
    expect(r.text).toBe('No, you are not.');
  });
});

describe('a practice without its length', () => {
  it('takes their usual one and says so', async () => {
    const f = await life('usual');
    const r = await f.say('2026-12-15', '21:00', 'went anyway, got thrown around all night at wrestling', { say: 'Those nights teach you the most.', actions: [{ how: 'do', name: 'log_activity', type: 'wrestling' }] });
    expect(r.did[0].label).toBe('logged wrestling, 90 min (your usual)');
    // a sport they never did has no usual
    const run = await f.say('2026-12-16', '18:00', 'went for a run', { say: 'Nice.', actions: [{ how: 'do', name: 'log_activity', type: 'run' }] });
    expect(run.did[0].label).not.toContain('usual');
  });
});

describe('words around a change', () => {
  it('a note nobody asked for never takes the answer with it', async () => {
    const f = await life('note'), now = at(MON, '10:00'), ctx = { personText: 'how do I get my data out', untrusted: false, now, tz: TZ, lang: 'en' as const };
    const r = await finishTurn(f.e, { say: "I can't export it from here yet. I've noted that you want it.", actions: [{ how: 'do', name: 'remember', text: 'Wants to export data', topic: 'other', replacesId: 'gone' }] } as unknown as ModelReply, { ...ctx, sheet: buildFacts(f.e.allRecords(), { now, tz: TZ }) });
    expect(r.text).toBe("I can't export it from here yet.");
  });
  it('"my watch says 700 calories, can I eat more" is no question about a food', () => {
    expect(asksFoodFigures('played padel for 2 hours, my watch says 700 calories, can I eat more')).toBe(false);
    expect(asksFoodFigures('jeg har forbrændt 700 kalorier, må jeg spise mere')).toBe(false);
    expect(asksFoodFigures('how much protein is in a skyr')).toBe(true);
  });
});
