// The first talk with no key or no connection (src/coach/local-first-talk.ts): the phone asks, reads the answers and makes the week.
import { afterEach, expect, it } from 'vitest';
import { cardText, coachChat, type ChatOptions, type Kept } from '../../src/coach/chat';
import { dayKind } from '../../src/coach/first-heard';
import { leftOff, type Met } from '../../src/coach/first-talk';
import { localCoachReply, newTalk } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import type { NewRecord } from '../../src/engine/plan';
import { addDays } from '../../src/engine/time';
import { backupText, exportBackup } from '../../src/engine/backup';
import { bringIn, readBackupFile } from '../../src/engine/backupFile';
import { exerciseInfo } from '../../src/engine/training';
import { eachSet } from '../../src/engine/routines';
import { firstWeek, fromThePlan, weekPlan } from '../../src/engine/week';
import { homeDay } from '../../src/home/home';
import { clock, fresh, TZ } from '../engine/helpers';

const TODAY = '2026-12-17', open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });

async function friend(lang: 'en' | 'da', cause?: 'offline' | '500', notify?: ChatOptions['notify'], from = Date.parse(`${TODAY}T18:00:00+01:00`)) {
  const c = clock(from), { e } = await fresh({ c }), map = new Map<string, string>(); open.push(e);
  const kept: Kept = { get: <T,>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k)!) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } };
  const chat = coachChat({ engine: () => e, kept, ask: async () => ({ error: 'no', ...(cause ? { cause } : {}), usd: 0, ms: 0 }), lang: () => lang, tz: () => TZ, now: c.now, hasKey: () => !!cause, ...(notify ? { notify } : {}) });
  const hello = await chat.checkInOnOpen();
  expect(hello?.a?.ask).toBe('goal');
  return {
    e, chat, met: () => JSON.parse(map.get('a2:coach.talk')!).met as Met,
    /** their messages one after the other; the last answer */
    say: async (...texts: string[]) => {
      for (const t of texts) {
        c.set(c.now() + 20_000);
        if (!cause) expect([t, chat.canAnswerLocally(t)]).toEqual([t, true]);
        chat.mine(t); const r = await chat.answer(t); if (!r.ok) return r.error;
      }
      const m = chat.msgs.at(-1)!; return { text: cardText(m), full: m.text, card: m.a?.talk, ask: m.a?.ask, offer: m.a?.offer?.label ?? '', open: m.a?.open };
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
  expect(week).toMatchObject({ offer: expect.stringMatching(/Goblet Squat 2x[\s\S]*Full body B on Mondays, football on Tuesdays at 19:00 and Full body A on Thursdays$/u) });
  expect((week as { offer: string }).offer).not.toMatch(/Back Squat|Lunge/u);
  expect((await p.add()).a?.ask).toBe('remind');
  expect(p.week()).toBe('Full body B football - Full body A - - -');
  // what their days are like comes before the food, because it counts in it (OnePlus, 27 Dec: asked after, and nothing came of it)
  expect(await p.say('In the evening, remind me', 'No time', 'Yes, everything', 'I sit most of the day')).toMatchObject({ ask: 'body', text: expect.stringMatching(/^Then the workouts are most of what moves you, and your food has to fit that\. .*“82 kg, 181 cm, 22 years, male”/u) });
  expect(await p.say('88 kg')).toMatchObject({ text: expect.stringContaining('your height and age') });
  expect(await p.say('180 cm, 24, male')).toMatchObject({ ask: 'coached' });
  expect(p.settings()).toMatchObject({ name: 'Mikkel', trainAt: '18:00', targets: { kcal: 2200, protein: 175 } });
  expect(await p.say('Friendly and patient')).toMatchObject({ ask: 'dates' });
  const end = await p.say('exams in january') as { full: string };
  expect(end.full).toMatch(/That was the last question, Mikkel\.[\s\S]*Monday: Full body B[\s\S]*2200 kcal and 175 g protein a day[\s\S]*18:00[\s\S]*Coming up: Exams in january[\s\S]*First up: Full body A, today/u);
  // nothing on the first day hangs on these two: each on a day of its own, and then no more
  expect((await p.nextDay())?.a?.ask).toBe('eating');
  await p.say('oats, chicken, no fish');
  expect((await p.nextDay())?.a?.ask).toBe('watch');
  expect(await p.say('Yes')).toMatchObject({ ask: undefined, open: 'health' });
  expect((await p.nextDay())?.a?.ask).toBeUndefined();
  // what the phone can't use itself is there for the Coach
  expect(p.notes()).toEqual(expect.arrayContaining(['Pain, or exercises to leave out: My knee', 'What I eat: oats, chicken, no fish', 'Coming up: exams in january']));
});
it('in Danish, at home with nothing: no pull-ups, no food, and quiet when they want it quiet', async () => {
  const p = await friend('da');
  const week = await p.say('Bare have det bedre', 'jeg hedder Birgitte', 'Jeg går ture', 'Spring den over', 'Cirka en halv time', 'Hjemme uden noget', 'Aldrig', 'Nej, intet') as { full: string; offer: string };
  expect(week.full).toContain('Dagene er mit gæt');
  expect(week.offer).not.toMatch(/Pull-up|Chin-up|roning|Elastik/u);
  await p.add();
  expect(await p.say('Ingen påmindelse', 'Jeg er aldrig stoppet', 'Nej, slet ikke')).toMatchObject({ ask: 'life' });
  expect(await p.say('Jeg har skiftende vagter', 'Kun når jeg spørger', 'Der sker ikke noget')).toMatchObject({ full: expect.stringContaining('Mad: Den lader jeg ligge') });
  expect(p.settings()).toMatchObject({ name: 'Birgitte', coachFirst: 'off' });
});
it('the connection is gone: the same talk goes on; "just start" asks only where, and the rest comes one a day', async () => {
  const p = await friend('en', 'offline');
  expect(await p.say('Build muscle', 'Jonas', 'Just start, the rest later')).toMatchObject({ ask: 'place' });
  expect(await p.say('In a gym')).toMatchObject({ full: expect.stringContaining('The days are my guess'), offer: expect.stringContaining('Bench Press') });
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
  expect(await q.say('No reminder', 'I never stopped', 'Only protein', 'skip')).toMatchObject({ text: expect.stringContaining('What do you weigh?') });
  await q.say('82 kg');
  expect(q.settings()?.targets).toEqual({ protein: 150 });
  expect(await q.nextDay()).toMatchObject({ a: { ask: 'coached' } });
});
it('any other failure of the Coach is still a failure, and what is no answer stays for the Coach', async () => {
  expect(await (await friend('en', '500')).say('Lose fat')).toBe('no');
  const p = await friend('en');
  await p.say('Lose fat');
  // nobody there to answer it: said plainly, and the question stands there again
  for (const q of ['what is a superset?', 'what is a superset']) expect(await p.say(q)).toMatchObject({ ask: 'name', text: expect.stringMatching(/once I’m connected\. What should I call you\?$/u) });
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
  for (const [days, n] of [[['three times a week'], 3], [['to gange on ugen'], 2], [['every day'], 3], [['any day but friday'], 3], [['weekends'], 2], [['it varies, I work shifts', 'I want to see'], 2]] as const) {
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
  expect(p.notes()).toContain('Pain, or exercises to leave out: no squats');
  await p.add();
  expect(await p.say('No reminder', 'No time', 'No, just protein', 'I am on my feet all day')).toMatchObject({ ask: 'body', text: expect.stringContaining('What do you weigh?') });
  await p.say('67');
  expect(p.settings()?.targets).toEqual({ protein: 120 });
});
it('a weight without kg, before the height, is the weight and never an age', async () => {
  const p = await friend('en');
  await p.say('Get stronger', 'Bo', 'I follow a program', 'No reminder', 'No time', 'Yes, everything', 'skip', '82, 181 cm, 24, male');
  expect(p.settings()?.body).toMatchObject({ heightCm: 181, birthYear: 2002, sex: 'male' });
});
it('every sport they name goes in the week, and its days are not taken for lifting', async () => {
  for (const [said, week] of [
    ['I run Tuesday, Thursday and a long run on Sunday', '- run - run - - run'], ['Wrestling monday and wednesday 18.30', 'wrestling - wrestling - - - -'],
    ['Jeg svømmer om fredagen', '- - - - swim - -'], ['Jeg cykler tirsdag, styrke onsdag', '- cycle - - - - -'],
  ] as const) { const p = await friend('en'); await p.say('Get fitter', 'Bo', said); expect([said, p.week()]).toEqual([said, week]); }
  const p = await friend('en');
  expect(await p.say('Get fitter', 'Bo', 'Nothing right now', 'football tuesdays')).toMatchObject({ ask: 'days', text: expect.stringContaining('Football is in your week.') });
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
  await p.say('Ingen tid', 'Ja, det hele', 'spring over'); await p.say('Jeg vejer 67 kilo og er 170 høj, jeg er 31, kvinde');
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
  await q.say('Build muscle', 'Jo', 'Just start, the rest later', 'In a gym'); await q.add(); await q.nextDay(); await q.say('Never');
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
  await p.nextDay(); await p.say('Bo', 'Just start, the rest later', 'In a gym'); await p.add();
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

// ── what the first real try on a phone showed (25 Dec) ──
it('sport, pain and hours told at any question are heard; a clock time is no length', async () => {
  const p = await friend('en');
  expect(await p.say('Get stronger', 'just call me jonas', 'Nothing right now', 'Tuesday, Friday', 'wrestling is monday and wednesday 18.30 to 20, otherwise an hour')).toMatchObject({ ask: 'place', text: 'Wrestling is in your week. Then each workout fits in 60 minutes. Where will you train?' });
  expect(p.settings()?.name).toBe('Jonas');
  const week = await p.say('In a gym', 'One to three years', 'My shoulder is sore and my knee is not great');
  expect((week as { offer: string }).offer).not.toMatch(/Barbell Bench Press|Overhead Press|Shoulder Press|Back Squat|Lunge/u);
  const card = (week as { card: { week: { day: string; items: { name: string; more?: string }[] }[]; why: string[] } }).card;
  expect(card.week.map((d) => `${d.day} ${d.items.map((i) => i.name).join()}`)).toEqual(['Monday Wrestling', 'Tuesday Full body B', 'Wednesday Wrestling', 'Friday Full body A']);
  expect(card.why[0]).toMatch(/^For your shoulder and your knee: .* instead of .*bench press/u);
  // only the sport, and the question of the length still stands
  const q = await friend('da');
  expect(await q.say('Tabe fedt', 'Sofie', 'Ingenting lige nu', 'mandag, fredag', 'Jeg har brydning onsdag kl. 18.30')).toMatchObject({ ask: 'long', text: expect.stringMatching(/^Brydning står i din uge\. Hvor lang tid/u) });
  expect(q.e.all('plan')[0].sportTimes).toEqual({ 3: { wrestling: '18:30' } });
});
it('"I play a sport" is followed by which and when, and a sport without a name in the app keeps its days free', async () => {
  const p = await friend('da');
  expect(await p.say('Komme i form', 'Bo', 'Jeg spiller fodbold')).toMatchObject({ ask: 'now', text: expect.stringContaining('Hvilke dage') });
  expect(p.chat.picks(p.chat.msgs.at(-1)!.id)).toMatchObject({ picks: expect.arrayContaining(['Mandag', 'Søndag']), many: true });
  expect(await p.say('Tirsdag, Torsdag')).toMatchObject({ ask: 'days', text: expect.stringContaining('Fodbold står i din uge.') });
  const q = await friend('en');
  expect(await q.say('Get fitter', 'Bo', 'I lift weights, I play a sport')).toMatchObject({ ask: 'now', text: expect.stringContaining('Which sport') });
  expect(await q.say('floorball monday and wednesday 20:00')).toMatchObject({ ask: 'days', text: expect.stringContaining('Monday and Wednesday stay free') });
  const week = await q.say('two', '45', 'gym', 'Never', 'nope'); expect((week as { offer: string }).offer).not.toMatch(/on Mondays|on Wednesdays/u);
});
it('a sport they stopped with is not planned around, one they play now is', async () => {
  const says = async (lang: 'en' | 'da', text: string) => JSON.stringify(await (await friend(lang)).say(text));
  expect(await says('en', 'I want to lose 10 kg, I stopped playing football because of my knee')).not.toMatch(/Football counts/u);
  expect(await says('da', 'Jeg vil tabe 5 kilo, jeg holdt op med fodbold sidste år')).not.toMatch(/Fodbold tæller/u);
  expect(await says('en', 'I want to lose 10 kg, I play football')).toMatch(/Football counts/u);
  expect(await says('en', 'I want to lose 10 kg, I quit football and play badminton now')).toMatch(/Badminton counts/u);
});
it('a long answer becomes a short goal, what hurts in it counts, and a weight told is not asked again', async () => {
  const p = await friend('en');
  await p.say('I’m 90 kg and want to lose 10 kg before summer, I stopped playing football two years ago because of my knee and now I mostly sit at a desk all day');
  expect(p.notes()[0]).toBe('Lose 10 kg before summer');
  const week = await p.say('Mikkel, but everyone calls me Mik', 'Nothing right now', 'Monday, Thursday', '45', 'I train at puregym', 'Never', 'No, nothing');
  expect(p.settings()?.name).toBe('Mik'); expect((week as { offer: string }).offer).not.toMatch(/Back Squat|Lunge/u);
  await p.add();
  expect(await p.say('skip', 'skip', 'Yes, everything', 'skip')).toMatchObject({ ask: 'body', text: expect.stringMatching(/^Your weight I have\. How tall/u) });
  expect(await p.say('185 cm, 30, man')).toMatchObject({ ask: 'coached' });
  expect(p.settings()?.targets?.kcal).toBeGreaterThan(1500);
});
it('a sport is nobody’s name, a small name gets its capital, and the talk never hangs on one question', async () => {
  const p = await friend('en');
  expect(await p.say('Lose fat', 'Wrestling Monday')).toMatchObject({ ask: 'name', text: expect.stringContaining('And your name?') });
  expect(await p.say('that is none of your business I think')).toMatchObject({ ask: 'days' });
  expect(p.settings()?.name).toBeUndefined();
  for (const [said, name] of [['my name is mary jane', 'Mary Jane'], ['hedder Bo', 'Bo'], ['AJ', 'AJ'], ['i’m called McKay', 'McKay'], ['Sofie, og jeg er 31', 'Sofie']] as const) { const q = await friend('en'); await q.say('Lose fat', said); expect(q.settings()?.name).toBe(name); }
});
it('the end shows what it all became, and nothing says "→" or repeats what they just said', async () => {
  const p = await friend('en');
  await p.say('Get stronger', 'Jonas', 'Wrestling monday 18.30', 'Tuesday, Friday', 'an hour', 'In a gym', 'Never', 'My shoulder'); await p.add();
  const end = await p.say('17:30', 'No time', 'Yes, everything', 'I study', '82 kg, 181, 22, male', 'Straight, no wrapping', 'Nothing coming up');
  expect(end).toMatchObject({ ask: 'done', card: { week: expect.any(Array), end: expect.stringContaining('First up: Full body') } });
  expect((end as { card: { rows: { k: string; v: string }[] } }).card.rows).toEqual([
    { k: 'Goal', v: 'Get stronger' }, { k: 'Food', v: expect.stringContaining('kcal') }, { k: 'I look after', v: 'Your shoulder' }, { k: 'Reminder', v: '17:30 on the days you train' }, { k: 'How I talk', v: 'Straight, no wrapping' }]);
  const seen = p.chat.msgs.flatMap((m) => m.a?.did ?? []).filter((d) => !d.quiet).map((d) => d.label);
  expect(seen.join(' | ')).not.toMatch(/→|remembered|–/u);
  expect(seen).toContain('Reminder to train: 17:30');
});
it('a phone that may not send notifications: the time is kept, Android asks once and before the answer, and nothing promises a reminder', async () => {
  const A = ['Get stronger', 'Jonas', 'Wrestling monday and wednesday 18.30', 'Monday, Tuesday, Wednesday, Friday, Saturday', 'an hour', 'In a gym', 'One to three years', 'No, nothing'];
  for (const yes of [false, true]) {
    let may = false, asked = 0;
    const p = await friend('en', undefined, { may: async () => may, ask: async () => { asked++; may = yes; return may; } });
    await p.say(...A); await p.add();
    expect(asked).toBe(0);
    const at = await p.say('18:00') as { text: string };
    expect([asked, p.settings().trainAt]).toEqual([1, '18:00']);
    expect(at.text).toMatch(yes ? /^The phone reminds you at 18:00/ : /^18:00 it is, on the days you train\. But your phone doesn’t let Aven send notifications yet/);
    expect(p.chat.msgs.at(-1)!.a!.did[0].label).toBe(yes ? 'Reminder to train: 18:00' : 'Reminder to train: 18:00, once notifications are on');
    // five days given: "a small week" would be about somebody else
    expect(await p.say('No time')).toMatchObject({ text: expect.stringMatching(/^5 workouts a week is a lot when time is short\./) });
    const end = await p.say('No', 'I’m on my feet all day', 'Friendly and patient', 'yes, I have a match on 16 January') as { card: { rows: { k: string; v: string }[] } };
    expect(end.card.rows).toEqual(expect.arrayContaining([{ k: 'Reminder', v: yes ? '18:00 on the days you train' : '18:00, once you let Aven send notifications' }, { k: 'Coming up', v: 'A match on 16 January' }]));
    expect(asked).toBe(1);
    // asked for again later: Android's question once more, and a button to the phone's settings when it stays a no
    expect(await p.say('remind me to train at 17')).toMatchObject({ open: yes ? undefined : 'phone', text: expect.stringMatching(yes ? /^Only on days/ : /can come until you turn them on/) });
    await p.say('no more reminders'); expect(p.settings().trainAt).toBeUndefined();
  }
});
it('what they do all day counts in the food, whichever comes first, and a year or a "not" is no answer', async () => {
  const kcal = async (day: string) => { const p = await friend('en'); await p.say('Get stronger', 'Bo', 'Nothing right now', 'Monday, Thursday', 'an hour', 'In a gym', 'Never', 'No, nothing'); await p.add(); await p.say('skip', 'skip', 'Yes, everything', day, '82 kg, 181 cm, 22 years, male'); return p.settings().targets!.kcal!; };
  const [sits, skips, stands] = [await kcal('I sit most of the day'), await kcal('skip'), await kcal('On my feet all day')];
  expect([sits < skips, skips < stands]).toEqual([true, true]);
  for (const [said, is] of [['I study', 'sits'], ['Jeg står op hele dagen', 'stands'], ['I don’t sit much', undefined], ['desk in the morning, on my feet after', undefined], ['I work shifts', undefined], ['Jeg sidder det meste af dagen', 'sits']] as const) expect([said, dayKind(said)]).toEqual([said, is]);
});
it('a sport told with its hour but not its days is asked for its days once, and the hour is kept', async () => {
  const p = await friend('en');
  expect(await p.say('Get stronger', 'Jonas', 'I play a sport', 'Wrestling is 18.30 to 20, otherwise an hour')).toMatchObject({ text: 'Wrestling, good. On which days? “Tuesday and Thursday” is enough.' });
  await p.say('monday and wednesday');
  expect(p.e.all('plan')[0]).toBeTruthy();
  expect(p.chat.msgs.flatMap((m) => m.a?.did ?? []).map((d) => d.label).join()).toMatch(/Wrestling on Mondays and Wednesdays at 18:30/);
  const q = await friend('en');
  expect(await q.say('Get stronger', 'Jonas', 'I play a sport', 'football, it varies')).toMatchObject({ text: expect.stringMatching(/^Good to know\. No fixed days/) });
});
it('"just start" is still the first talk while a question their week needs stands open', async () => {
  const p = await friend('en');
  await p.say('Build muscle', 'Mik', 'Just start, the rest later');
  expect(p.chat.msgs.at(-1)!.text).toMatch(/Where will you train\?$/);
  expect(p.chat.meeting).toBe(true);
  // and with the week waiting for its button
  await p.say('In a gym');
  expect(p.chat.msgs.at(-1)!.a?.talk?.week).toBeTruthy();
  expect(p.chat.meeting).toBe(true);
});
it('"nothing" stands alone among answers of which several can be right: a tap sends it', async () => {
  const p = await friend('da'), picks = () => p.chat.picks(p.chat.msgs.at(-1)!.id);
  await p.say('Tabe fedt', 'Bo');
  expect(picks()).toMatchObject({ topic: 'now', many: true, none: 'Ingenting lige nu' });
  await p.say('Jeg dyrker en sport', 'tennis');
  expect(picks()?.none).toBeUndefined();
});
it('"just start" ends on what comes first, in the language they write', async () => {
  const p = await friend('da');
  await p.say('Få mere muskel', 'Sofie', 'bare gå i gang', 'I et center');
  expect((await p.add()).text).toMatch(/^Så er du i gang\. Først: Hele kroppen/u);
  // "to" is two in Danish
  const q = await friend('da');
  expect(await q.say('Tabe fedt', 'Bo', 'Ingenting lige nu', 'to gange om ugen')).toMatchObject({ text: 'Hvor lang tid må en træning tage?' });
});
it('somebody who comes back brings their data in first: the hello makes room, and stands there again when it fails', async () => {
  const p = await friend('en'), hello = p.chat.msgs[0].text;
  p.chat.returning()(false);
  expect(p.chat.msgs.map((m) => m.text)).toEqual([hello]);
  const came = p.chat.returning(); expect(p.chat.msgs).toEqual([]);
  await p.e.commit({ type: 'setup', label: 'setup', ops: [{ op: 'create', record: { id: 'f1', kind: 'food', day: TODAY, at: Date.parse(`${TODAY}T12:00:00+01:00`), tz: TZ, meal: 'lunch', name: 'Oats', dataSource: 'custom', portion: { amount: 60, unit: 'g' }, grams: 60, estimated: false, nutrients: { kcal: 220, protein: 8 } } as unknown as NewRecord }] });
  came(true);
  expect(p.chat.msgs.map((m) => m.text)).toEqual(['Welcome back. I have your 1 day of food, so we go on where you left off.']);
  expect(p.chat.meeting).toBe(false);
});
it('left half way, Home knows where: before the week, with the week waiting, with a few questions left, and not for ever', async () => {
  const p = await friend('en'), at = (days = 0) => leftOff(p.e.allRecords(), p.met(), addDays(TODAY, days));
  expect(at()).toBeUndefined();
  await p.say('Get stronger'); expect([at(), at(6), at(7)]).toEqual(['questions', 'questions', undefined]);
  await p.say('Jonas', 'Nothing right now', 'Tuesday, Friday', 'an hour', 'In a gym', 'Never', 'No, nothing'); expect(at()).toBe('week');
  await p.add(); expect([at(), at(3)]).toEqual(['rest', undefined]);
  await p.say('skip', 'skip', 'No', 'skip', 'skip', 'skip'); expect(at()).toBeUndefined();
});
it('Danish written in an English app stays Danish: the week, the button and what comes after it', async () => {
  const p = await friend('en');
  const week = await p.say('tabe fedt og sove bedre', 'sofie, og jeg er 31', 'jeg spiller badminton', 'Mandag, Torsdag', 'to gange om ugen', 'Cirka en halv time', 'Hjemme med vægte', 'Aldrig', 'Min ryg');
  expect(week).toMatchObject({ card: { week: [{ day: 'Mandag' }, { day: 'Tirsdag' }, { day: 'Torsdag' }, { day: 'Fredag' }] } });
  const next = await p.add(); expect(next.text).toMatch(/^Så er din uge på plads/u); expect(p.chat.picks(next.id)).toMatchObject({ lang: 'da' });
});
it('"30 min max" is not Danish, "I don\'t know" is no goal, and "yes" to what they weigh gets asked again', async () => {
  const p = await friend('en');
  expect(await p.say('i dont know really')).toMatchObject({ ask: 'name', text: expect.stringContaining('a bit of everything') });
  expect(await p.say('Tea', 'I dont train', 'monday', '30 min max')).toMatchObject({ ask: 'place', text: expect.stringContaining('Where will you train?') });
  await p.say('outside', 'no', 'nah'); await p.add();
  expect(await p.say('no', 'never stopped', 'yes', 'student', 'yes')).toMatchObject({ ask: 'body', text: expect.stringContaining('What are they?') });
  expect(await p.say('70 kg 168 cm 28 female')).toMatchObject({ ask: 'coached' });
  expect(p.settings().targets?.kcal).toBeGreaterThan(1500);
  // a match is trained towards; a break is for being away
  expect(((await p.say('like a friend', 'a marathon on 11 october')) as { full: string }).full).not.toContain('break');
  expect(p.notes().join(' ')).not.toMatch(/dont know|dont train|never stopped/u);
});
it('running and swimming are said as things you do', async () => {
  const p = await friend('en');
  expect(await p.say('get fit', 'Lea', 'I run monday and wednesday, swim sunday')).toMatchObject({ text: expect.stringContaining('Running and swimming are in your week.') });
});
// ── the second try on the OnePlus (27 Dec) ──
it('the hours of a sport that stands in the week are kept, read back, and until when is there for the Coach', async () => {
  const p = await friend('en');
  await p.say('Get stronger', 'Jonas', 'wrestling tuesday and thursday', 'Monday, Friday');
  expect(await p.say('Wrestling is 18.30 to 20, otherwise an hour')).toMatchObject({ ask: 'place', text: 'Wrestling is 18:30 to 20:00, and I plan around that. Then each workout fits in 60 minutes. Where will you train?' });
  expect(p.e.all('plan')[0].sportTimes).toEqual({ 2: { wrestling: '18:30' }, 4: { wrestling: '18:30' } });
  expect(p.notes()).toContain('Wrestling, hours: 18:30–20:00');
  // said again, or alone: nothing to change, and the question of the length still stands
  const q = await friend('da');
  await q.say('Tabe fedt', 'Sofie', 'brydning tirsdag kl. 18.30', 'mandag');
  expect(await q.say('Brydning er 18.30 til 20')).toMatchObject({ ask: 'long', text: 'Brydning er 18:30 til 20:00, og det planlægger jeg uden om. Hvor lang tid må en træning tage?' });
  expect(q.notes()).toContain('Brydning, tid: 18:30–20:00');
  // one that isn't in the week gets no hours out of nowhere
  const r = await friend('en');
  await r.say('Get stronger', 'Jo', 'Nothing right now', 'Monday');
  expect(await r.say('football is 18.30 to 20, otherwise an hour')).toMatchObject({ text: 'Then each workout fits in 60 minutes. Where will you train?' });
});
it('"which other days" leaves out the days a sport has; asked which days the sport is, all seven stand there', async () => {
  const p = await friend('en'), picks = () => p.chat.picks(p.chat.msgs.at(-1)!.id)!;
  await p.say('Get stronger', 'Jonas', 'I play a sport', 'wrestling');
  expect(picks().picks).toHaveLength(7);
  await p.say('Tuesday, Thursday at 18:30');
  expect(picks()).toMatchObject({ topic: 'days', many: true, picks: ['Monday', 'Wednesday', 'Friday', 'Saturday', 'Sunday'] });
  const q = await friend('da');
  await q.say('Tabe fedt', 'Bo', 'fodbold hver dag');
  const x = q.chat.picks(q.chat.msgs.at(-1)!.id)!;
  if (x.topic === 'days') expect(x.picks.length).toBeGreaterThan(0);
});
it('the hello is short, and the first answer is about what they are after', async () => {
  const p = await friend('en');
  expect(p.chat.msgs[0].text).toBe('Hi, I’m your coach. A few questions first, so the plan fits you. What are you after?');
  for (const [said, back] of [
    ['Lose fat', 'Losing fat is mostly the food.'], ['Build muscle, Get stronger', 'That takes hard sets'], ['stronger, bigger, leaner', 'The food takes the fat off'],
    ['I want to lift more weight', 'Then we build on the big lifts'], ['Get better at my sport', 'around your sport'], ['Just feel better', 'a week you can keep'], ['get strong, I don’t want to lose weight', 'Good. That decides'],
  ]) expect(await (await friend('en')).say(said)).toMatchObject({ ask: 'name', text: expect.stringContaining(back) });
  expect(await (await friend('da')).say('Tabe fedt, Blive stærkere')).toMatchObject({ text: expect.stringContaining('Maden tager fedtet') });
});

it('a sport told beside the goal is heard, on no days yet too (OnePlus, 27 Dec)', async () => {
  expect(await (await friend('en')).say('I want to build muscle, I also wrestle')).toMatchObject({ ask: 'name', text: expect.stringContaining('That takes hard sets and enough food. Wrestling counts as training too, so the workouts go around it.') });
  expect(await (await friend('en')).say('Get better at wrestling')).not.toMatchObject({ text: expect.stringContaining('counts as training') });
});
it('a match told beside something else is not asked about again, and stands on the last page once', async () => {
  const p = await friend('en');
  await p.say('Build muscle, I also wrestle', 'Jonas', 'Wrestling monday and wednesday 18.30', 'Tuesday, Friday', 'an hour', 'In a gym', 'One to three years', 'My left shoulder, and I have a match on 16 January'); await p.add();
  const end = await p.say('17:30', 'No time', 'Yes, everything', 'I study', '82 kg, 181, 22, male', 'Friendly and patient') as { ask: string; card: { rows: { k: string; v: string }[] } };
  expect(end.ask).toBe('done');
  const row = (k: string) => end.card.rows.filter((r) => r.k === k).map((r) => r.v);
  expect([row('Goal'), row('Coming up'), row('I look after')]).toEqual([['Build muscle'], ['A match on 16 January'], ['Your shoulder']]);
  expect(p.chat.msgs.filter((m) => m.a?.ask === 'dates')).toEqual([]);
});
it('the last page offers today’s workout only while Home does', async () => {
  // a Sunday evening with Sunday in the week: at 23:25 Home no longer says Start, and the page doesn’t either
  for (const [h, says] of [[18, /today/u], [23, /tomorrow|Monday/u]] as const) {
    const p = await friend('en', undefined, undefined, Date.parse(`2026-12-20T${h}:10:00+01:00`));
    await p.say('Get stronger', 'Jonas', 'Nothing right now', 'Sunday, Monday, Thursday', 'an hour', 'In a gym', 'Never', 'No, nothing'); await p.add();
    const end = await p.say('17:30', 'No time', 'No', 'I study', 'Friendly and patient', 'Nothing coming up') as { card: { end: string } };
    expect(end.card.end, String(h)).toMatch(says); if (h === 23) expect(end.card.end).not.toMatch(/today|Tap Start/u);
  }
});

it('the first talk late on a Sunday evening, with a match on 16 January: its last page, Home, "Your week", the plank and a backup all agree', async () => {
  for (const [lang, hm] of [['en', '21:20'], ['en', '22:40'], ['da', '21:20']] as const) {
    const now = Date.parse(`2026-12-20T${hm}:00+01:00`), da = lang === 'da', p = await friend(lang, undefined, undefined, now), where = `${lang} ${hm}`;
    const all = () => p.e.allRecords();
    await p.say(...(da ? ['Bygge muskler', 'Jonas', 'Ingenting lige nu', 'Søndag, mandag, torsdag', 'en time', 'I et center', 'Aldrig', 'Nej, intet'] : ['Build muscle', 'Jonas', 'Nothing right now', 'Sunday, Monday, Thursday', 'an hour', 'In a gym', 'Never', 'No, nothing']));
    await p.add();
    const end = await p.say(...(da ? ['17:30', 'Ingen tid', 'Nej', 'Jeg studerer', 'Venlig og tålmodig', 'jeg har en kamp 16. januar'] : ['17:30', 'No time', 'No', 'I study', 'Friendly and patient', 'I have a match on 16 January'])) as { card: { end: string; rows: { k: string; v: string }[] } };
    // the match stands on the last page, once, and is known after it
    expect(end.card.rows.filter((r) => /16\.? januar/iu.test(r.v)).map((r) => r.v), where).toEqual([da ? expect.stringMatching(/kamp/iu) : 'A match on 16 January']);
    // the workout the page names is the one Home names, on the same day
    const home = homeDay(all(), { now: now + 5 * 60_000, tz: TZ, lang }), named = all().flatMap((r) => (r.kind === 'routine' && !r.deleted ? [r.name] : [])).filter((n) => end.card.end.includes(n)), today = /today|i dag/iu.test(end.card.end);
    expect(named, `${where}: ${end.card.end}`).toHaveLength(1);
    expect(home.moments.find((m) => m.key === (today ? 'training' : 'night'))!.pill?.t1, where).toBe(named[0]);
    // Start is only promised where Home stands
    expect(/Start/u.test(end.card.end), `${where}: ${end.card.end}`).toBe(home.moments[home.now].pill?.b?.act === 'start');
    // "Your week" has no empty days on top
    const from = firstWeek(all(), '2026-12-20'), days = fromThePlan(weekPlan(all(), from, '2026-12-20', 7), '2026-12-20');
    expect(days[0].items.length, where).toBeGreaterThan(0);
    // what is held for time says seconds, never the 1 rep behind it
    const items = all().flatMap((r) => (r.kind === 'routine' && !r.deleted ? r.items : []));
    for (const it of items) { const kind = exerciseInfo(it.exerciseId, all()).logType; if (kind === 'duration') expect(eachSet(it, kind), it.exerciseId).toMatch(/^(\d+\u00a0s)?$/u); }
    // and on another phone the backup says the reminder's time
    const { e } = await fresh({ c: clock(now + 86_400_000) }); open.push(e);
    const plan = await readBackupFile(e, backupText(await exportBackup(p.e, new Date(now))), { now: now + 86_400_000, tz: TZ });
    if (!plan.ok) throw new Error(plan.lines.join(' '));
    expect(plan.lines.join('\n'), where).toMatch(/Your settings: .*reminder to train 17:30/u);
    expect((await bringIn(e, plan)).status).toBe('saved');
    expect(e.all('settings')[0].trainAt).toBe('17:30');
  }
});
