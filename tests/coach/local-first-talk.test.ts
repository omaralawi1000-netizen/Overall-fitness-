// The first talk with no key or no connection (src/coach/local-first-talk.ts): the phone asks, reads the answers and makes the week.
import { afterEach, expect, it } from 'vitest';
import { cardText, coachChat, type Kept } from '../../src/coach/chat';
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
  expect(which).toMatchObject({ text: expect.stringContaining('on which days'), ask: undefined });
  const week = await p.say('football tuesday 19', 'Monday, Thursday', 'About 45 minutes', 'In a gym', 'Never', 'My knee');
  expect(week).toMatchObject({ offer: expect.stringMatching(/Goblet Squat 2x[\s\S]*Full body A on Mondays, football on Tuesdays at 19:00 and Full body B on Thursdays$/u) });
  expect((week as { offer: string }).offer).not.toMatch(/Back Squat|Lunge/u);
  expect((await p.add()).a?.ask).toBe('remind');
  expect(p.week()).toBe('Full body A football - Full body B - - -');
  expect(await p.say('In the evening, remind me', 'No time', 'Yes, everything', '88 kg')).toMatchObject({ text: expect.stringContaining('your height and age') });
  expect(await p.say('180 cm, 24, male')).toMatchObject({ ask: 'eating' });
  expect(p.settings()).toMatchObject({ name: 'Mikkel', trainAt: '18:00', targets: { kcal: 2350, protein: 175 } });
  expect(await p.say('oats, chicken, no fish', 'I sit most of the day', 'Friendly and patient', 'Yes')).toMatchObject({ ask: 'dates', open: 'health' });
  const end = await p.say('exams in january') as { text: string };
  expect(end.text).toMatch(/Monday Full body A[\s\S]*2350 kcal and 175 g protein a day[\s\S]*18:00[\s\S]*Tap Start on Home/u);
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
  expect(await p.say('Jeg har skiftende vagter', 'Kun når jeg spørger', 'Nej', 'Der sker ikke noget')).toMatchObject({ text: expect.stringContaining('Mad: den lader jeg ligge.') });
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
  expect(await q.nextDay()).toMatchObject({ a: { ask: 'eating' } });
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
  expect(p.week()).toBe('- handball - handball - - handball');
  expect(p.e.all('plan')[0].sportTimes).toEqual({ 2: { handball: '17:30' }, 4: { handball: '17:30' } });
});
