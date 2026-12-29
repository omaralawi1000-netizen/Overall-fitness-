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

describe('how a set felt, between two sets', () => {
  // four sets of bench, two done at 97.5 kg × 6 at 16:10 and 16:14; it is 16:16
  const gym = async (text: string, o: { planned?: Record<string, number>; ticked?: number; n?: number; at?: string; lang?: 'en' | 'da' } = {}) => {
    const now = at(WED, o.at ?? '16:16'), lang = o.lang ?? 'en';
    const { e } = await appOf({ name: `feel${n++}`, lang, records: [...person(lang, MON), ...sets(o.n ?? 4, o.ticked ?? 2).map((r) => (r.kind === 'set' ? { ...r, planned: o.planned ?? { kg: 97.5, reps: 6 } } : r) as NewRecord)], now: () => now, phone: true, key: '' });
    let asked = 0;
    const r = await send(e, newTalk(), text, { ask: async () => { asked++; return { reply: { say: 'ASKED THE AI', actions: [] }, usd: 0, ms: 0 }; }, now, tz: TZ, lang });
    if (!r.ok) throw new Error(r.error);
    return { e, text: r.answer.shown.text, did: r.answer.shown.did, asked, left: () => e.all('set').filter((s) => s.sessionId === 'w' && !s.done).map((s) => s.planned?.kg) };
  };
  it('writes the set down and says what to take next, with no talk of the plan', async () => {
    const a = await gym('97.5 for 6, felt heavy');
    expect(a.asked).toBe(0);
    expect(a.text).toMatch(/^That's how a good set feels\. Stay at 97\.5 kg\./);
    expect(a.did.map((d) => d.proposal.name)).toEqual(['log_set']);
    expect(a.left()).toEqual([97.5]);
    expect((await gym('97.5 for 5 but that was hard')).text).toMatch(/^One short is nothing\. Stay at 97\.5 kg\./);
    expect((await gym('97,5 kilo 6 gange, det var tungt', { lang: 'da' })).text).toMatch(/^Sådan føles et godt sæt\. Bliv på 97,5 kg\./);
  });
  it('too heavy or too light changes the sets left, with one Undo', async () => {
    const a = await gym('that was way too heavy');
    expect([a.asked, a.did.length]).toEqual([0, 1]);
    expect(a.text).toMatch(/^Then drop to 85 kg and get all the reps\./);
    expect(a.did[0].label).toContain('85 kg for the 2 sets left');
    expect(a.left()).toEqual([85, 85]);
    await a.e.undo(a.did[0].actionId);
    expect(a.left()).toEqual([97.5, 97.5]);
    // three short of the six: the weight that gives six
    const short = await gym('97.5 for 3, too heavy');
    expect(short.text).toMatch(/^Then drop to 90 kg/);
    expect([short.did.map((d) => d.proposal.name), short.left()]).toEqual([['log_set', 'change_plan'], [90]]);
    expect((await gym('97.5 kilos felt easy')).left()).toEqual([100, 100]);
    expect((await gym('alt for let', { lang: 'da' })).text).toMatch(/^Så tag 107,5 kg i det næste\./);
  });
  it('a half rep at the end is not counted', async () => {
    for (const [text, lang] of [['bench 97.5 for seven, the last one was a half', 'en'], ['97,5 kilo 7 gange, den sidste var en halv', 'da']] as const) {
      const a = await gym(text, { lang });
      expect([a.asked, a.did[0]?.label], text).toEqual([0, expect.stringContaining(lang === 'da' ? '6 gentagelser' : '6 reps')]);
      expect(a.text).toMatch(lang === 'da' ? /^6 rene\. Den halve tæller ikke/ : /^6 clean ones\. The half doesn't count/);
    }
    // more than one short thing: with a key the AI reads it (one-thing.ts)
    const told = await gym('97.5 for 7 but the last rep was only half');
    expect([told.asked, told.did]).toEqual([1, []]);
  });
  it('asks the Coach when it can not know which set, or it is about something else', async () => {
    for (const [text, o] of [['that was way too heavy', { at: '16:50' }], ['80 kilos felt easy', {}], ['today felt so heavy', {}], ['lunch was too heavy', {}], ['is that too heavy?', {}]] as [string, object][]) {
      const a = await gym(text, o);
      expect(a.asked, text).toBe(1);
      expect(a.left(), text).toEqual([97.5, 97.5]);
    }
    // its last set: nothing left to change
    expect((await gym('that was hard', { n: 2 })).text).toMatch(/^That was its last set\./);
  });
  it('a reminder to train, set and taken off, at once', async () => {
    for (const [text, at] of [['remind me to train at 19:15', '19:15'], ['can you remind me at 7 pm to work out?', '19:00'], ['Mind mig om at træne kl. 19', '19:00'], ['mind mig om at træne klokken 17.30', '17:30'], ['remind me to go to the gym', undefined]] as const) {
      const a = await app(), r = await a.tell(text), got = a.e.all('settings')[0].trainAt;
      expect(a.said, text).toEqual([]);
      if (at) expect(got, text).toBe(at); else expect(got).toMatch(/^1\d:[0-5]\d$/);
      expect(r.text).toMatch(/^(?:Only on days with something planned\. The first one|Kun de dage, du har noget planlagt\. Den første): (?:today|tomorrow|\p{L}+day|i dag), \p{Lu}/u); expect(r.did[0].label).toMatch(new RegExp(`: ${got}$`, 'u'));
      await a.tell("don't remind me any more"); expect(a.said).toEqual([]); expect(a.e.all('settings')[0].trainAt).toBeUndefined();
    }
    // which five o'clock, only today, or something else than training: the Coach reads those
    const a = await app();
    for (const text of ['remind me to train at 5', 'remind me to train today at 17:30', 'remind me to buy skyr at 17:00', 'remind me after wrestling']) await a.tell(text);
    expect(a.said).toHaveLength(4);
    expect(a.e.all('settings')[0].trainAt).toBeUndefined();
  });
});
