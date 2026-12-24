import { describe, expect, it } from 'vitest';
import { newTalk, send } from '../../src/coach/send';
import { addDays } from '../../src/engine/time';
import type { NewRecord } from '../../src/engine/plan';
import { appOf, at, person, TZ } from '../../exam/brains/made-up';

const MON = '2026-12-14', WED = '2026-12-16';
const sets = (n: number, ticked: number): NewRecord[] => [
  { id: 'w', kind: 'session', day: WED, at: at(WED, '16:00'), name: 'Push', state: 'active', events: [], pausedMs: 0, startedAt: at(WED, '16:00') },
  { id: 'wx', kind: 'slot', day: WED, at: at(WED, '16:00'), sessionId: 'w', exerciseId: 'bench-press', order: 0 },
  ...Array.from({ length: n }, (_, j) => ({ id: `wx${j}`, kind: 'set', day: WED, at: at(WED, '16:00'), sessionId: 'w', slotId: 'wx', order: j, type: 'working', ...(j < ticked ? { done: { kg: 97.5, reps: 6, at: at(WED, `16:${10 + j * 4}`) } } : {}) })),
] as unknown as NewRecord[];
let n = 0;
const app = async (extra: NewRecord[] = [], day = WED, lang: 'en' | 'da' = 'en') => {
  const now = at(day, '16:50'), { e } = await appOf({ name: `local${n++}`, lang, records: [...person(lang, MON), ...extra], now: () => now, phone: true, key: '' });
  const said: string[] = [];
  return { e, said, tell: async (text: string, talk = newTalk()) => { const r = await send(e, talk, text, { ask: async () => { said.push(text); return { reply: { say: 'ASKED THE AI', actions: [] }, usd: 0, ms: 0 }; }, now, tz: TZ, lang }); if (!r.ok) throw new Error(r.error); return r.answer.shown; } };
};

describe('done on the phone, without the AI', () => {
  it('"thats it im done" finishes the open workout, with what is new in it and one Undo', async () => {
    for (const text of ['thats it im done', "That's it, I'm done", "ok i'm finished", 'finish my workout', 'I’m done training']) {
      const a = await app(sets(3, 2)), r = await a.tell(text);
      expect(a.said, text).toEqual([]);
      expect(r.text).toMatch(/^Good work, 2 of 3 sets done\. New best: Barbell Bench Press 97\.5 kg\./);
      expect(r.did).toHaveLength(1);
      expect(a.e.get<'session'>('w')?.state).toBe('finished');
      await a.e.undo(r.did[0].actionId);
      expect(a.e.get<'session'>('w')?.state).toBe('active');
    }
    const da = await app(sets(2, 2), WED, 'da');
    expect((await da.tell('så er jeg færdig')).text).toMatch(/^Godt gået, alle sæt er taget\. Ny rekord: /);
  });
  it('asks the Coach when nothing is ticked, no workout is open, or more is said', async () => {
    const empty = await app(sets(3, 0));
    await empty.tell("i'm done"); expect(empty.said).toHaveLength(1);
    const none = await app();
    await none.tell("i'm done"); expect(none.said).toHaveLength(1);
    const more = await app(sets(3, 2));
    for (const text of ["i'm done with bench, what now", 'done', 'i think im done but my shoulder hurts', 'am I done?', "that's it"]) await more.tell(text);
    expect(more.e.get<'session'>('w')?.state).toBe('active');
  });
  it('logs the usual breakfast and yesterday\'s again, at once', async () => {
    for (const text of ['usual breakfast', 'had my usual breakfast', 'my usual breakfast please', 'the usual for breakfast']) {
      const a = await app(), r = await a.tell(text);
      expect(a.said, text).toEqual([]);
      expect(r.did[0].label).toContain('Skyr med müsli');
      expect(a.e.all('food').filter((f) => f.day === WED).map((f) => f.name)).toEqual(['Skyr med müsli']);
    }
    // tapped on Home already, and now said too: asked, and a yes logs it
    const twice = await app(), talk = newTalk();
    await twice.tell('usual breakfast', talk);
    const again = await twice.tell('my usual breakfast', talk);
    expect([again.did.length, again.offers.length, again.text]).toEqual([0, 1, expect.stringContaining('in your day already. Did you have it twice?')]);
    const da = await app([], WED, 'da');
    expect((await da.tell('min sædvanlige morgenmad')).did[0].label).toContain('Skyr med müsli');
    // Monday's log is empty, so there is no dinner of yesterday to copy on a Tuesday: the Coach says so
    const a = await app([], addDays(MON, 1));
    await a.tell('same dinner as yesterday'); expect(a.said).toHaveLength(1);
  });
  it('closes the day and says what it came to', async () => {
    const a = await app([{ id: 'x', kind: 'food', day: WED, at: at(WED, '12:00'), name: 'Pasta', meal: 'lunch', dataSource: 'custom', portion: { amount: 400, unit: 'g' }, grams: 400, estimated: false, nutrients: { kcal: 640, protein: 22 } } as unknown as NewRecord]);
    const r = await a.tell("that's all I ate today");
    expect(r.text).toMatch(/^That makes 640 kcal, 22 g protein today\./);
    expect(a.said).toEqual([]);
    // nothing logged yet: it may be last night he means, just after midnight
    const empty = await app(); await empty.tell("that's all I ate today"); expect(empty.said).toHaveLength(1);
    const q = await app();
    await q.tell('is that all I ate today?'); expect(q.said).toHaveLength(1);
  });
});
