// The first talk with no key or no connection (src/coach/local-first-talk.ts): the phone asks, reads the answers and makes the week.
import { afterEach, expect, it } from 'vitest';
import { cardText, coachChat, type Kept } from '../../src/coach/chat';
import { localCoachReply, newTalk } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import { addDays } from '../../src/engine/time';
import { weekPlan } from '../../src/engine/week';
import { clock, fresh, TZ } from '../engine/helpers';

const TODAY = '2026-12-17', open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });

async function friend(lang: 'en' | 'da', cause?: 'offline' | '500') {
  const c = clock(Date.parse(`${TODAY}T18:00:00+01:00`)), { e } = await fresh({ c }), map = new Map<string, string>(); open.push(e);
  const kept: Kept = { get: <T,>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k)!) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } };
  const chat = coachChat({ engine: () => e, kept, ask: async () => ({ error: 'no', ...(cause ? { cause } : {}), usd: 0, ms: 0 }), lang: () => lang, tz: () => TZ, now: c.now, hasKey: () => !!cause });
  const hello = await chat.checkInOnOpen();
  expect(hello?.a?.ask).toBe('goal');
  return {
    e, chat,
    /** their messages one after the other; the last answer */
    say: async (...texts: string[]) => {
      for (const t of texts) {
        c.set(c.now() + 20_000);
        if (!cause) expect([t, chat.canAnswerLocally(t)]).toEqual([t, true]);
        chat.mine(t); const r = await chat.answer(t); if (!r.ok) return r.error;
      }
      const m = chat.msgs.at(-1)!; return { text: cardText(m), ask: m.a?.ask, offer: m.a?.offer?.label ?? '', open: m.a?.open };
    },
    add: async () => { await chat.apply([...chat.msgs].reverse().find((m) => m.a?.offer)!.id); return chat.msgs.at(-1)!; },
    nextDay: async () => { c.set(c.now() + 86_400_000); return chat.checkInOnOpen(); },
    week: () => weekPlan(e.allRecords(), addDays(TODAY, 4), addDays(TODAY, 4), 7).map((d) => d.items.map((i) => i.routine?.name ?? i.sport).join('+') || '-').join(' '),
    notes: () => e.all('memory').map((m) => m.text), settings: () => e.all('settings')[0],
  };
}

it('all of it without a key: the week from their answers, food, reminder, and a summary of what they led to', async () => {
  const p = await friend('en');
  const which = await p.say('Lose fat', 'Mikkel', 'I play a sport');
  expect(which).toMatchObject({ text: expect.stringContaining('on which days'), ask: 'now' });
  const week = await p.say('football tuesday 19', 'Monday, Thursday', 'About 45 minutes', 'In a gym', 'Never', 'My knee');
  expect(week).toMatchObject({ offer: expect.stringMatching(/Goblet Squat 2x[\s\S]*Full body A on Mondays, football on Tuesdays at 19:00 and Full body B on Thursdays$/u) });
  expect((week as { offer: string }).offer).not.toMatch(/Back Squat|Lunge/u);
  expect((await p.add()).a?.ask).toBe('remind');
  expect(p.week()).toBe('Full body A football - Full body B - - -');
  expect(await p.say('In the evening, remind me', 'No time', 'Yes, everything', '88 kg')).toMatchObject({ text: expect.stringContaining('your height and age') });
  expect(await p.say('180 cm, 24, male')).toMatchObject({ ask: 'life' });
  expect(p.settings()).toMatchObject({ name: 'Mikkel', trainAt: '18:00', targets: { kcal: 2350, protein: 175 } });
  expect(await p.say('I sit most of the day', 'Friendly and patient')).toMatchObject({ ask: 'dates' });
  const end = await p.say('exams in january') as { text: string };
  expect(end.text).toMatch(/Monday Full body A[\s\S]*2350 kcal and 175 g protein a day[\s\S]*18:00[\s\S]*Tap Start on Home/u);
  // nothing on the first day hangs on these two: each on a day of its own, and then no more
  expect((await p.nextDay())?.a?.ask).toBe('eating');
  await p.say('oats, chicken, no fish');
  expect((await p.nextDay())?.a?.ask).toBe('watch');
  expect(await p.say('Yes')).toMatchObject({ ask: undefined, open: 'health' });
  expect((await p.nextDay())?.a?.ask).toBeUndefined();
  // what the phone can't use itself is there for the Coach
  expect(p.notes()).toEqual(expect.arrayContaining(['Hurts, or can’t stand: My knee', 'Eats, and doesn’t eat: oats, chicken, no fish', 'Coming up: exams in january']));
});
it('in Danish, at home with nothing: no pull-ups, no food, and quiet when they want it quiet', async () => {
  const p = await friend('da');
  const week = await p.say('Bare have det bedre', 'jeg hedder Birgitte', 'Jeg går ture', 'Spring den over', 'Cirka en halv time', 'Hjemme uden noget', 'Aldrig', 'Nej, intet') as { text: string; offer: string };
  expect(week.text).toContain('Dagene er mit gæt');
  expect(week.offer).not.toMatch(/Pull-up|Chin-up|roning|Elastik/u);
  await p.add();
  expect(await p.say('Ingen påmindelse', 'Jeg er aldrig stoppet', 'Nej, slet ikke')).toMatchObject({ ask: 'life' });
  expect(await p.say('Jeg har skiftende vagter', 'Kun når jeg spørger', 'Der sker ikke noget')).toMatchObject({ text: expect.stringContaining('Mad: den lader jeg ligge.') });
  expect(p.settings()).toMatchObject({ name: 'Birgitte', coachFirst: 'off' });
});
it('the connection is gone: the same talk goes on; "just start" asks only where, and the rest comes one a day', async () => {
  const p = await friend('en', 'offline');
  expect(await p.say('Build muscle', 'Jonas', 'Just start, ask me the rest another day')).toMatchObject({ ask: 'place' });
  expect(await p.say('In a gym')).toMatchObject({ text: expect.stringContaining('The days are my guess'), offer: expect.stringContaining('Bench Press') });
  await p.add();
  expect((await p.nextDay())?.a?.ask).toBe('level');
  expect(await p.say('One to three years')).toMatchObject({ ask: undefined });
  expect((await p.nextDay())?.a?.ask).toBe('hurt');
});
it('a week left lying comes back with its button; a program of their own is never replaced by ours', async () => {
  const p = await friend('en');
  await p.say('Get stronger', 'Ida', 'Nothing right now', 'Friday', 'About an hour', 'At home with weights', 'Never', 'No, nothing');
  // the button still stands there
  expect(await p.nextDay()).toBeNull();
  p.chat.reset();
  expect(await p.nextDay()).toMatchObject({ text: expect.stringContaining('isn’t in yet'), a: { offer: { label: expect.stringContaining('on Fridays') } } });
  const q = await friend('en');
  expect(await q.say('Get stronger', 'Emil', 'I follow a program')).toMatchObject({ ask: 'remind', offer: '' });
  expect(await q.say('No reminder', 'I never stopped', 'Only protein')).toMatchObject({ text: expect.stringContaining('What do you weigh?') });
  await q.say('82 kg');
  expect(q.settings()?.targets).toEqual({ protein: 150 });
  expect(await q.nextDay()).toMatchObject({ a: { ask: 'life' } });
});
it('any other failure of the Coach is still a failure, and what is no answer stays for the Coach', async () => {
  expect(await (await friend('en', '500')).say('Lose fat')).toBe('no');
  const p = await friend('en');
  await p.say('Lose fat');
  expect(p.chat.canAnswerLocally('what is a superset?')).toBe(false);
});
it('the match on Sunday is in the week too, at no made-up time', async () => {
  const p = await friend('da');
  await p.say('Blive bedre til min sport', 'Amalie', 'Håndbold tirsdag og torsdag 17.30 og kamp om søndagen');
  expect(p.chat.msgs.at(-1)?.a?.did.map((d) => d.label).join()).toContain('Håndbold om tirsdagen og torsdagen kl. 17:30 og om søndagen');
  expect(p.week()).toBe('- handball - handball - - handball');
  expect(p.e.all('plan')[0].sportTimes).toEqual({ 2: { handball: '17:30' }, 4: { handball: '17:30' } });
});

it('food eaten and an undo in the middle are done, and the question stands there again', async () => {
  const p = await friend('en');
  await p.say('Lose fat');
  expect(await p.say('I had 2 eggs')).toMatchObject({ ask: 'name', text: expect.stringMatching(/What should I call you\?$/u) });
  expect(p.e.all('food')).toHaveLength(1);
  expect(await p.say('undo')).toMatchObject({ ask: 'name' });
  expect(p.e.all('food').filter((f) => !f.deleted)).toHaveLength(0);
  expect(p.settings()?.name).toBeUndefined();
  expect(await p.say('Mikkel')).toMatchObject({ ask: 'now' });
});
it('days that change: a number is enough, and after one more try the phone picks two', async () => {
  for (const [days, n] of [[['three times a week'], 3], [['every day'], 3], [['any day but friday'], 3], [['weekends'], 2], [['it varies, I work shifts', 'I want to see'], 2]] as const) {
    const p = await friend('en');
    await p.say('Build muscle', 'Ida', 'Nothing right now', ...days, 'About an hour', 'In a gym', 'Never', 'No, nothing'); await p.add();
    expect([days, p.week().split(' ').length && weekPlan(p.e.allRecords(), addDays(TODAY, 4), addDays(TODAY, 4), 7).filter((d) => d.items.some((i) => i.routine)).length]).toEqual([days, n]);
  }
});
it('"no" with something after it is an answer: no program, no squats, no counting but protein', async () => {
  const p = await friend('en');
  expect(await p.say('Get stronger', 'Bo', 'I lift weights but I don’t follow a program')).toMatchObject({ ask: 'days' });
  const week = await p.say('Monday, Thursday', 'About an hour', 'In a gym', 'One to three years', 'no squats') as { offer: string };
  expect(week.offer).toContain('on Mondays'); expect(week.offer).not.toContain('Back Squat');
  expect(p.notes()).toContain('Hurts, or can’t stand: no squats');
  await p.add();
  expect(await p.say('No reminder', 'No time', 'No, just protein')).toMatchObject({ ask: 'body', text: expect.stringContaining('What do you weigh?') });
  await p.say('67');
  expect(p.settings()?.targets).toEqual({ protein: 120 });
});
it('a weight without kg, before the height, is the weight and never an age', async () => {
  const p = await friend('en');
  await p.say('Get stronger', 'Bo', 'I follow a program', 'No reminder', 'No time', 'Yes, everything', '82, 181 cm, 24, male');
  expect(p.settings()?.body).toMatchObject({ heightCm: 181, birthYear: 2002, sex: 'male' });
});
it('every sport they name goes in the week, and its days are not taken for lifting', async () => {
  for (const [said, week] of [
    ['I run Tuesday, Thursday and a long run on Sunday', '- run - run - - run'], ['Wrestling monday and wednesday 18.30', 'wrestling - wrestling - - - -'],
    ['Jeg svømmer om fredagen', '- - - - swim - -'], ['Jeg cykler tirsdag, styrke onsdag', '- cycle - - - - -'],
  ] as const) { const p = await friend('en'); await p.say('Get fitter', 'Bo', said); expect([said, p.week()]).toEqual([said, week]); }
  const p = await friend('en');
  expect(await p.say('Get fitter', 'Bo', 'Nothing right now', 'football tuesdays')).toMatchObject({ ask: 'days', text: expect.stringContaining('in your week now') });
  expect(await p.say('monday')).toMatchObject({ ask: 'long' });
});
it('somebody who lifts on days they named is not asked for them again, and a day taken back is out', async () => {
  const p = await friend('en');
  expect(await p.say('Build muscle', 'Ali', 'I lift weights, monday wednesday friday')).toMatchObject({ ask: 'long', text: expect.stringContaining('on Mondays, Wednesdays and Fridays') });
  expect(await p.say('About an hour', 'in a gym. actually not wednesday, I have class then', 'about 2 years', 'No, nothing')).toMatchObject({ offer: expect.stringMatching(/on Mondays and [^;]* on Fridays$/u) });
});
it('a long answer never stops the talk: the name comes first in it, and the rest is kept', async () => {
  const p = await friend('da');
  await p.say('Blive stærkere');
  expect(await p.say('Sofie, men du kan bare sige Sofie. Jeg er 31 og har kun mandag og fredag morgen, før børnene vågner.')).toMatchObject({ ask: 'now', text: expect.stringContaining('Hej Sofie.') });
  expect(p.notes().join(' ')).toContain('før børnene vågner');
  const week = await p.say('Ingenting lige nu', 'mandag og fredag', 'Cirka en time', 'I et center', 'Et års tid, måske lidt mere. Jeg lavede dødløft, men det fik jeg ondt i lænden af.', 'Nej, intet') as { offer: string };
  expect(week.offer).toMatch(/Hele kroppen A[\s\S]*om mandagen/u); expect(week.offer).not.toMatch(/ Dødløft|Squat med stang/u);
  await p.add();
  expect(await p.say('Det skifter, så jeg tror ikke jeg vil have en påmindelse')).toMatchObject({ ask: 'before' });
  await p.say('Ingen tid', 'Ja, det hele'); await p.say('Jeg vejer 67 kilo og er 170 høj, jeg er 31, kvinde');
  expect(p.settings()?.body).toMatchObject({ heightCm: 170, birthYear: 1995, sex: 'female' });
});
it('"not sure" is nobody’s name, and a sentence that is no name gets the question once more', async () => {
  const p = await friend('en');
  await p.say('Lose fat');
  expect(await p.say('I would rather tell you that some other time')).toMatchObject({ ask: 'name' });
  expect(await p.say('not sure')).toMatchObject({ ask: 'now' });
  expect(p.settings()?.name).toBeUndefined();
});
it('weights at home are no bar to hang from, and a "no" on a later day gets a plain answer', async () => {
  const p = await friend('en');
  const week = await p.say('Build muscle', 'Bo', 'Nothing right now', 'Monday, Thursday', 'About an hour', 'At home with weights', 'Never', 'No, nothing') as { offer: string };
  expect(week.offer).not.toMatch(/Pull-up|Chin-up/u);
  const q = await friend('en');
  await q.say('Build muscle', 'Jo', 'Just start, ask me the rest another day', 'In a gym'); await q.add(); await q.nextDay(); await q.say('Never');
  expect((await q.nextDay())?.a?.ask).toBe('hurt');
  expect(await q.say('No, nothing')).toMatchObject({ text: 'Good to know, thanks.' });
});
it('a weigh-in or a practice told in the middle is logged, never taken as their goal', async () => {
  const p = await friend('en');
  expect(await p.say('I weigh 81.9 kg')).toMatchObject({ ask: 'goal', text: 'What are you after?' });
  expect(p.e.all('bodyweight').map((w) => w.kg)).toEqual([81.9]);
  expect(p.chat.msgs.at(-1)?.a?.did.map((d) => d.label).join()).toContain('81.9');
  expect(p.notes()).toEqual([]);
  expect(await p.say('Lose fat', 'I ran 5 km today')).toMatchObject({ ask: 'name' });
  expect(p.e.all('activity')).toHaveLength(1);
  // the next day the question is not repeated under everything they log
  await p.nextDay(); await p.say('Bo', 'Just start, ask me the rest another day', 'In a gym'); await p.add();
  expect((await p.nextDay())?.a?.ask).toBe('level');
  expect(await p.say('60 g oats')).toMatchObject({ ask: undefined, text: expect.not.stringContaining('?') });
  expect(await p.say('Never')).toMatchObject({ text: expect.stringContaining('few sets') });
});
it('with the Coach there, their weight is its answer to work with, not only a weigh-in', async () => {
  const c = clock(Date.parse(`${TODAY}T18:00:00+01:00`)), { e } = await fresh({ c }); open.push(e);
  const reply = (topic: 'body' | 'count', text: string) => localCoachReply(e, { ...newTalk(), met: { asked: ['goal', topic], open: topic, day: TODAY } }, text, c.now(), 'en', { today: TODAY, tz: TZ });
  expect(reply('body', 'I weigh 82 kg')).toBeUndefined();
  expect(reply('count', '60 g oats')).toMatchObject({ ask: 'count', say: expect.stringContaining('keep track') });
});
