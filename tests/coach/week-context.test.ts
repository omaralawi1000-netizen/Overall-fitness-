import { describe, expect, it } from 'vitest';
import { buildFacts } from '../../src/coach/facts';
import { coachRequest, type CoachTurn, type ModelReply } from '../../src/coach/coach';
import { newTalk, send, type Ask } from '../../src/coach/send';
import { budgetNote, overBudget, weekBudget } from '../../src/coach/week';
import { pickForConversation } from '../../src/coach/playbooks';
import { fresh, TZ } from '../engine/helpers';

const person = (text: string): CoachTurn => ({ role: 'person', text });
const reply = (say: string, actions: ModelReply['actions'] = []): ModelReply => ({ say, actions });
const food = (name: string, amount: number): ModelReply['actions'][number] => ({
  how: 'do', name: 'log_food', food: name, unit: 'g', amount, kcal: 200, protein: 10,
});
const scripted = (...responses: ModelReply[]): Ask => async () => ({ reply: responses.shift(), ms: 10, usd: 0 });
const options = (ask: Ask, now: number) => ({ ask, now, tz: TZ, lang: 'en' as const });

describe('a week that fits the person', () => {
  it('distinguishes all training days from extra lifting days, including Danish and a mixed-language plan request', () => {
    const total = { days: 3, scope: 'total' };
    const lifting = { days: 3, scope: 'lifting' };
    expect(weekBudget([person('Please plan this week, I have three days total')])).toEqual(total);
    expect(weekBudget([person('kan du lave en plan for this week, jeg har kun 3 dage')])).toEqual(total);
    expect(weekBudget([person('I have three gym days plus my usual runs')])).toEqual(lifting);
    expect(weekBudget([person('Lav en plan med tre styrkedage ud over løb')])).toEqual(lifting);
    expect(weekBudget([person('I only have Mon, Wed and Sat total. I run Saturday. Plan my week.')])).toEqual({ ...total, weekdays: ['Monday', 'Wednesday', 'Saturday'] });
    expect(weekBudget([person('I have Mon, Wed and Sat for strength in addition to my runs. Plan my week.')])).toEqual({ ...lifting, weekdays: ['Monday', 'Wednesday', 'Saturday'] });
    const sports = { Wednesday: ['run', 'swim'], Saturday: ['wrestle'] };
    expect(budgetNote({ days: 3, scope: 'total' }, sports)).toContain('1 other training date.');
    expect(budgetNote({ days: 3, scope: 'lifting' }, sports)).toContain('3 days available for lifting');
  });

  it('carries the day limit into a plan revision and drops it on a new subject or a duration', () => {
    const plan = person('Please build me a 3-day plan');
    expect(weekBudget([plan, person('and Saturday?')])?.days).toBe(3);
    expect(weekBudget([plan, person('Actually I have two days total instead')])?.days).toBe(2);
    expect(weekBudget([plan, person('Log 250 ml of water')])).toBeUndefined();
    expect(weekBudget([person('I have three days until my race. Can you plan the taper?')])).toBeUndefined();
  });

  it('checks distinctly assigned dates and leaves room for rest days, two activities on one day and alternatives', () => {
    const total = { days: 2, scope: 'total' as const };
    const three = 'Monday: Full body\nWednesday: easy run\nSaturday: football';
    expect(overBudget(three, total)).toBe(true);
    expect(overBudget('Tuesday: strength', { ...total, weekdays: ['Monday', 'Friday'] })).toBe(true);
    expect(budgetNote(total, { Monday: ['run'], Wednesday: ['swim'], Friday: ['run'] })).toContain('already uses 3 dates');
    expect(overBudget('Mandag: Styrke\nOnsdag: Løb\nFredag: Fodbold', total)).toBe(true);
    expect(overBudget('**Monday:** strength and football\nMonday: Run\nMandag: Løb\nTuesday: Rest\nWednesday: easy run', total)).toBe(false);
    expect(overBudget(three, { days: 2, scope: 'lifting' })).toBe(false);
    expect(overBudget('Monday: run\nTuesday: rest\nWednesday: run\nFriday: optional easy run', total)).toBe(false);
  });

  it('repairs an overbooked week through the same phone send path and keeps a gym-only allowance distinct', async () => {
    const f = await fresh();
    const sheet = buildFacts([], { now: f.c.now(), tz: TZ });
    const text = 'Plan my week, I have two days total';
    expect(coachRequest(sheet, [person(text)]).system).toContain('2 distinct training days total');
    const over = reply('Monday: run\nWednesday: strength\nFriday: football');
    const fixed = reply('Monday: run\nFriday: football');
    const r = await send(f.e, newTalk(), text, options(scripted(over, fixed), f.c.now()));
    expect(r.ok && r.answer).toMatchObject({ shown: { text: fixed.say }, slips: ['over-day-limit'], retried: true });
    const extra = await send(f.e, newTalk(), 'Plan my week with two gym days plus my runs', options(scripted(over), f.c.now()));
    expect(extra.ok && extra.answer.retried).toBe(false);
  });
});

describe('listening across topics', () => {
  it('keeps a genuine big-plan follow-up on that tier, and lets a standalone log leave it', async () => {
    const f = await fresh(), talk = newTalk();
    const o = options(scripted(reply('Here is the week.'), reply('Keep Saturday free.'), reply('Logged.', [{ how: 'do', name: 'log_water', ml: 250 }])), f.c.now());
    for (const t of ['make me a training plan', 'and Saturday?', 'log 250 ml water']) await send(f.e, talk, t, o);
    expect(talk.history).toEqual(['big', 'big', 'quick']);
    expect(f.e.all('water')).toHaveLength(1);
  });

  it('resumes the right unlogged meal after training and applies the reported portion only once', async () => {
    const f = await fresh(), talk = newTalk();
    const o = options(scripted(reply('Logged pasta.', [food('pasta', 180)]), reply('Pull is next.'), reply('Logged.', [food('pasta', 200)])), f.c.now());
    await send(f.e, talk, 'I had pasta for dinner.', o);
    await send(f.e, talk, 'What is my next workout?', o);
    expect(f.e.all('food')).toHaveLength(0);
    const saved = await send(f.e, talk, 'Back to the pasta, it was 200 g.', o);
    expect(saved.ok && saved.answer.shown.did.map((item) => item.name)).toEqual(['log_food']);
    expect(f.e.all<'food'>('food').map((x) => [x.name, x.portion.amount])).toEqual([['pasta', 200]]);
    expect(talk.openPortion).toBeUndefined();
  });

  it.each([
    ['log 250 ml water', 'pasta'],
    ['would 200 g pasta be too much?', 'pasta'],
    ['200 g', 'pizza'],
    ['I did a set with 80 kg', 'pasta'],
  ])('a pending pasta question cannot authorize the model to write for %s', async (text, proposed) => {
    const f = await fresh(), talk = newTalk();
    const o = options(scripted(reply('Logged.', [food('pasta', 200)]), reply('Okay.', [food(proposed, 200)])), f.c.now());
    await send(f.e, talk, 'I had pasta.', o);
    await send(f.e, talk, text, o);
    expect(f.e.all('food')).toHaveLength(0);
  });

  it('a model that misreads the explicit portion cannot record the wrong amount', async () => {
    const f = await fresh(), talk = newTalk();
    const o = options(scripted(reply('Logged.', [food('pasta', 180)]), reply('Logged.', [food('pasta', 300)])), f.c.now());
    await send(f.e, talk, 'I had pasta.', o);
    const result = await send(f.e, talk, 'It was 200 g pasta.', o);
    expect(f.e.all('food')).toHaveLength(0);
    expect(result.ok && result.answer.shown.text).toContain("couldn't");
    expect(talk.openPortion?.foods).toEqual(['pasta']);
  });

  it('logs the specified half of the referenced sandwich without asking twice', async () => {
    const f = await fresh(), talk = newTalk();
    const half = { how: 'do' as const, name: 'log_food' as const, food: 'sandwich', amount: 0.5, unit: 'piece' as const, kcal: 175, protein: 8 };
    const r = await send(f.e, talk, 'Log the half I ate of this sandwich.',
      options(scripted(reply('Logged half a sandwich. I used a rough estimate because the size and fillings are unknown.', [half])), f.c.now()));
    expect(r.ok && r.answer.shown.did).toHaveLength(1);
    expect(f.e.all<'food'>('food')[0].portion).toEqual({ amount: 0.5, unit: 'piece' });
  });

  it('a singular banana and a fatigue question can be handled in the same reply', async () => {
    const f = await fresh();
    const banana = { how: 'do' as const, name: 'log_food' as const, food: 'banana', amount: 1, unit: 'piece' as const, kcal: 105, protein: 1.3 };
    const raw = 'I logged your banana as one piece. I can’t tell what’s causing the fatigue from your log. How have you been sleeping recently?';
    const r = await send(f.e, newTalk(), 'Why am I tired, and log the banana I just ate.',
      options(scripted(reply(raw, [banana])), f.c.now()));
    expect(r.ok && r.answer.shown.text).toContain('fatigue from your log');
    expect(r.ok && r.answer.shown.text).toContain('sleeping recently?');
    expect(f.e.all<'food'>('food')[0].portion).toEqual({ amount: 1, unit: 'piece' });
  });

  it('a mass noun needs a portion, and the answer about fatigue must survive that question', async () => {
    const f = await fresh();
    const raw = 'I logged your pasta as one portion. I can’t tell what’s causing the fatigue from your log. How have you been sleeping recently?';
    const r = await send(f.e, newTalk(), 'Why am I tired, and log the pasta I just ate.',
      options(scripted(reply(raw, [food('pasta', 200)])), f.c.now()));
    expect(r.ok && r.answer.shown.text).toMatch(/fatigue from your log.*Roughly how much pasta/s);
    expect(f.e.all('food')).toHaveLength(0);
  });

  it.each([
    ['two handfuls of cooked pasta', 1], ['three handfuls of cooked pasta', 0], ['two handfuls of oats', 0],
  ] as const)('records a natural portion answer only for the meal and quantity actually reported (%s)', async (proposed, expected) => {
    const f = await fresh(), talk = newTalk();
    const entry = { how: 'do' as const, name: 'log_food' as const, food: proposed, amount: 1, unit: 'portion' as const, kcal: 245, protein: 9 };
    const o = options(scripted(reply('How much pasta did you have?'), reply('Logged.', [entry])), f.c.now());
    await send(f.e, talk, 'I ate pasta.', o);
    await send(f.e, talk, 'Two handfuls.', o);
    expect(f.e.all('food')).toHaveLength(expected);
    if (expected) expect(talk.openPortion).toBeUndefined();
  });

  it('a declared quantity cannot settle yesterday’s pending meal with a new log today', async () => {
    const f = await fresh(), talk = newTalk();
    const ask = scripted(reply('Logged.', [food('pasta', 180)]), reply('Logged.', [food('pasta', 200)]));
    await send(f.e, talk, 'I had pasta.', options(ask, f.c.now()));
    await send(f.e, talk, 'Back to the pasta, it was 200 g.', options(ask, f.c.now() + 86400000));
    expect(f.e.all('food')).toHaveLength(0);
  });

  it('closes on thanks, and gives a different example for lost interest than for frustration with progress', () => {
    expect(pickForConversation(['my knee hurts', 'thanks!'])).toEqual([]);
    const quitting = (why: string) => pickForConversation([why]).find((card) => card.id === 'quit')?.example;
    expect(quitting('I want to quit because I hate lifting')).toContain('look forward to');
    expect(quitting('I want to quit because my bench is stuck')).not.toContain('look forward to');
  });
});
