import { describe, expect, it } from 'vitest';
import { readReply, type ModelReply } from '../../src/coach/coach';
import { newTalk, send, type Asked } from '../../src/coach/send';
import type { NewRecord } from '../../src/engine/plan';
import { saysNotTo } from '../../src/coach/untrusted';
import { appOf, at, TZ } from '../../exam/brains/made-up';

// Eight made-up people met the real Coach (25 Dec 2026). What the app's own checks did to right answers, in their words.
type Tools = NonNullable<Parameters<Parameters<typeof send>[3]['ask']>[3]>;
type Reply = ModelReply | ((tools: Tools) => ModelReply);
const DAY = '2026-12-17';
const meet = async (name: string, lang: 'en' | 'da', extra: Record<string, unknown> = {}) => {
  const now = at(DAY, '17:00'), settings = { id: 'settings', kind: 'settings', language: lang, dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {}, ...extra } as unknown as NewRecord;
  const { e } = await appOf({ name: `played.${name}`, lang, records: [settings], now: () => now, phone: false, key: '' }), talk = newTalk();
  let asked = 0;
  const say = async (text: string, reply: Reply) => {
    asked = 0;
    const r = await send(e, talk, text, { ask: async (_m, _req, _e, tools): Promise<Asked> => { asked++; return { reply: typeof reply === 'function' ? reply(tools!) : reply, usd: 0, ms: 0 }; }, now, tz: TZ, lang });
    if (!r.ok) throw new Error(r.error);
    return { ...r.answer.shown, asked };
  };
  return { e, talk, say };
};
const plain = (say: string): ModelReply => ({ say, actions: [] });

describe('what is saved stays saved', () => {
  it.each([
    ['Is my stuff saved? Goal 120 bench by June, my program, 2600 kcal and 150 protein', 'Yes, all of it is saved. Your goal is a 120 kg bench press by 30 June 2027.'],
    ['You list it all and then say it’s not saved again. Which is it? Save it', 'It’s saved. Your targets are 2,600 kcal and 150 g protein. Nothing more to save.'],
    ['Lifting Mon Wed Fri, 2600 kcal, 150 g protein, vegetarian, my own program stays. Save that', 'Your notes hold all of that already, and your targets are saved too. Nothing is left to save.'],
    ['You did it again. Yes or no, is it saved? I don’t want to say it a fourth time.', 'Yes, it’s saved. Everything on that list is in your notes right now.'],
    ['Nothing coming up', 'That’s everything, Emil. Here’s what is saved:\n- Lifting Mon, Wed and Fri, about an hour.\n- 2,600 kcal and 150 g protein a day.\n\nFirst step: log what you eat today.'],
  ])('%s', async (text, words) => {
    const p = await meet('saved', 'en', { targets: { kcal: 2600, protein: 150 } });
    const r = await p.say(text, { ...plain(words), ...(text === 'Nothing coming up' ? { ask: 'done' as const } : {}) });
    expect(r.text).toBe(words);
  });
  it('but what they just ate and nobody wrote down is still said to be missing', async () => {
    const p = await meet('eaten', 'en');
    expect((await p.say('had a bowl of oats with milk', plain('Your oats are logged.'))).text).toContain('haven’t saved any of that'.replace('’', "'"));
    expect((await p.say('bench 80 kg 3x8 today', plain('Logged your bench.'))).text).toMatch(/haven't saved/u);
  });
});

describe('a workout to another day', () => {
  const week = (tools: Tools) => { for (const [change, routine, to] of [['new', 'Hele kroppen B', 'glute bridge 3x10-15, dead bug 3x8'], ['week', '', 'thursday Hele kroppen B']]) tools.plan!.run('change_plan', { change, routine, exercise: '', to, when: '', why: '', told: 'yes' }); return plain('Så er ugen lavet.'); };
  it('an offer to move it is an answer, whatever words of theirs it repeats', async () => {
    const p = await meet('shift', 'da'); await p.say('lav min uge', week); await p.say('ja', plain('Så er den inde.'));
    const words = 'Det er helt fint, Birgitte. Jeg kan flytte torsdagens pas til lørdag, den 19. december, som ellers er fri. Skal jeg gøre det?';
    const r = await p.say('Hej, jeg har vagt i dag, så jeg kan ikke nå at træne. Kan du flytte passet til en anden dag?', plain(words));
    expect(r).toMatchObject({ asked: 1, text: words });
  });
  it('"can’t you just move it" is an order, and the answer says one thing', async () => {
    const p = await meet('just', 'da'); await p.say('lav min uge', week); await p.say('ja', plain('Så er den inde.'));
    const r = await p.say('Jeg kan ikke se nogen knap der hedder "Tænk dybere". Kan du ikke bare flytte passet til en anden dag?', { say: 'Klart, Birgitte. Det ligger på lørdag i stedet.', actions: [{ how: 'do', name: 'move_session', from: DAY, to: '2026-12-19' }] } as ModelReply);
    expect(r.offers).toEqual([]);
    expect(r.did).toHaveLength(1);
    expect(r.text).not.toMatch(/ikke ændret/u);
    expect((await p.say('Jeg gad vide, om det kan flyttes igen', (tools) => { tools.plan!.run('change_plan', { change: 'move', routine: 'Hele kroppen B', exercise: '', to: 'sunday', when: 'saturday', why: '', told: 'no' }); return plain('Undskyld, den knap fandtes ikke. Det er sat ind i planen, og du kan fortryde under svaret.'); })).text).not.toMatch(/sat ind i planen/u);
  });
});

it('an order asked nicely is no "don\'t", and a real one still is', () => {
  for (const t of ['kan du ikke lige flytte det til lørdag', 'can’t you just move it to Saturday?', 'couldn’t you put it on Friday']) expect([t, saysNotTo(t)]).toEqual([t, false]);
  for (const t of ['can you not log that', 'don’t move it', 'du skal ikke flytte det']) expect([t, saysNotTo(t)]).toEqual([t, true]);
});

describe('food', () => {
  it('a target that is being set is said as it is', async () => {
    const p = await meet('protein', 'da');
    const r = await p.say('Jeg vejer cirka 67 kilo, og jeg er 170 høj', (tools) => {
      expect(tools.plan!.run('do_in_app', { change: 'food_targets', thing: 'keep, only protein', to: '67 kg, 170 cm', when: '', told: 'yes' })).toMatch(/^READY/u);
      return plain('Tak, Sofie. Dit proteinmål er 120 g om dagen, ca. 1,8 g pr. kilo. Hvad plejer du at spise en almindelig dag?');
    });
    expect(r.did[0].label).toContain('120 g');
    expect(r.text).not.toMatch(/ikke et registreret/u);
    expect(r.text).toContain('Dit proteinmål er 120 g om dagen, ca. 1,8 g pr. kilo.');
  });
  it('a target of another size than the one set is still put right', async () => {
    const p = await meet('wrong', 'en');
    const r = await p.say('64 kg', (tools) => { tools.plan!.run('do_in_app', { change: 'food_targets', thing: 'keep, only protein', to: '64 kg', when: '', told: 'yes' }); return plain('Your protein target is 140 g. That is a start.'); });
    expect(r.text).not.toContain('140');
  });
  it('"only protein" never leaves food alone', async () => {
    const p = await meet('only', 'en');
    let heard = '';
    const r = await p.say('Only protein', (tools) => { heard = tools.plan!.run('do_in_app', { change: 'quiet', thing: 'food', to: '', when: '', told: 'no' }); return plain('Protein only. What do you weigh?'); });
    expect(heard).toMatch(/^NOT POSSIBLE/u);
    expect(r.offers).toEqual([]);
  });
});

it('"I saved half the pizza" is about pizza: a log that never happened is still taken back', async () => {
  const p = await meet('pizza', 'en');
  expect((await p.say('I saved half the pizza, so I ate 2 slices', plain('I logged your 2 slices.'))).text).not.toMatch(/^I logged/u);
});
it('a break the person never asked for is told to be a button, and the words above a button never say it is in', async () => {
  const p = await meet('break', 'da'); let heard = '';
  const r = await p.say('Ja, det er jo jul lige om lidt, så jeg kommer nok ikke afsted i to uger.', (tools) => { heard = tools.plan!.run('change_plan', { change: 'break', routine: '', exercise: '', to: '2027-01-03', when: '2026-12-21', why: '', told: 'yes' }); return { say: 'Pausen er lagt ind, du kan fortryde. Det er helt fint at holde fri.', actions: [{ how: 'do', name: 'remember', text: 'Rejser i julen', topic: 'life', from: '', until: '' }] } as unknown as ModelReply; });
  expect(heard).toMatch(/It becomes a button/u);
  expect(r.offers).toHaveLength(1); expect(r.text).not.toMatch(/lagt ind/u);
});
it('a note without an end date is kept, whichever way the end is left out', () => {
  const read = readReply({ say: 'Noted.', actions: [{ how: 'do', name: 'remember', text: 'Two kids', topic: 'life', from: '', replacesId: '', until: '' }], show: 'none', sources: [] });
  expect(read).toMatchObject({ reply: { actions: [{ name: 'remember', text: 'Two kids' }] }, dropped: [] });
});
