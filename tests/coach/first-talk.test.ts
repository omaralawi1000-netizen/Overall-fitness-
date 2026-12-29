// Someone new (src/coach/first-talk.ts, docs/coach/IN-APP.md "The first talk"): hello, what the Coach still wants to know,
// and the first calorie and protein targets.
import { afterEach, describe, expect, it } from 'vitest';
import { planDesk, planSteps } from '../../src/coach/change-plan';
import { quietCheckInTopics } from '../../src/coach/check-in';
import { coachChat, type Kept } from '../../src/coach/chat';
import { FIRST_TALK_SCHEMA, REPLY_SCHEMA, type ModelReply } from '../../src/coach/coach';
import { forWeek, QUESTIONS, TOPICS } from '../../src/coach/first-questions';
import { firstTalkNote, metAfter, nextQuestion, type Met } from '../../src/coach/first-talk';
import { localCoachReply, newTalk, type Ask, type Talk } from '../../src/coach/send';
import { CHAT_WORDS } from '../../src/coach/words';
import { notices } from '../../src/coach/notice';
import type { Engine } from '../../src/engine/engine';
import type { Bodyweight, Settings } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { addDays } from '../../src/engine/time';
import { clock, fresh, TZ } from '../engine/helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
const TODAY = '2026-12-17', at = (day: string, time = '18:00') => Date.parse(`${day}T${time}:00+01:00`);
async function friend() {
  const c = clock(at(TODAY)), { e } = await fresh({ c }), all = () => e.allRecords(), env = (lang: 'en' | 'da' = 'en') => ({ today: TODAY, now: c.now(), tz: TZ, lang });
  open.push(e);
  const say = (tool: 'plan' | 'app', change: string, thing: string, to = '', when = '', lang: 'en' | 'da' = 'en') => {
    const desk = planDesk(all(), env(lang)), says = desk.run(tool === 'plan' ? { change, routine: thing, exercise: '', to, when, told: 'yes' } : { change, thing, to, when, told: 'yes' });
    return { says, save: async () => { const made = planSteps(all(), desk.steps(), env(lang)); if ('why' in made) throw new Error(made.why); const r = await e.commit({ type: 'coach.change_plan', label: made.label, ops: made.ops }); return { label: made.label, id: r.action!.id }; } };
  };
  return { e, c, all, env, say, brings: (lang: 'en' | 'da' = 'en') => notices(all(), env(lang), (s) => 'ops' in planSteps(all(), s, env(lang))).map((n) => n.text), settings: () => e.get<'settings'>('settings') as Settings };
}

describe('the first talk', () => {
  it('says hello in an empty app, and nothing else', async () => {
    const p = await friend();
    expect(p.brings()).toHaveLength(1);
    expect(p.brings()[0]).toMatch(/^Hi, I’m your coach\..*What are you after\?$/u);
    expect(p.brings('da')[0]).toMatch(/^Hej, jeg er din coach\..*Hvad vil du gerne opnå\?$/u);
  });
  it('every question has both languages, the same number of answers, and none the phone would log by itself', async () => {
    const p = await friend();
    for (const t of TOPICS) {
      const q = QUESTIONS[t];
      expect(q.picks?.en.length).toBe(q.picks?.da.length);
      for (const lang of ['en', 'da'] as const) for (const x of [...(q.picks?.[lang] ?? []), CHAT_WORDS[lang].skipIt, CHAT_WORDS[lang].justStart]) expect([x, localCoachReply(p.e, { ...newTalk(), convo: [{ role: 'coach', text: q.ask[lang] }] }, x, p.c.now(), lang, { today: TODAY, tz: TZ })]).toEqual([x, undefined]);
    }
  });
  it('what it still wants to know shrinks as they tell it, over as many days as it takes', async () => {
    const p = await friend(), note = (met?: Met) => firstTalkNote(p.all(), met, TODAY);
    expect(note()).toMatch(/ask-goal[\s\S]*ask-days[\s\S]*make the week[\s\S]*ask-body[\s\S]*ask-done/u);
    await p.say('app', 'goal', 'get fit').save();
    expect(note()).not.toContain('- ask-goal');
    await p.say('plan', 'also', '', 'football', 'every tuesday').save();
    expect(note()).not.toContain('- ask-now');
    await p.say('plan', 'new', 'Full body', 'goblet squat 3x8-12, push-up 3x8-12, lat pulldown 3x8-12').save();
    await p.say('plan', 'week', '', 'monday Full body, thursday Full body').save();
    expect(note()).not.toMatch(/make the week|- ask-days/u);
    expect(note()).toContain('- ask-body');
    await p.say('app', 'food_targets', 'keep', '82 kg, 181 cm, 22 years, male').save();
    expect(note()).not.toContain('- ask-body');
    expect(note({ asked: [], done: true })).toBe('');
    expect(note()).not.toMatch(/- ask-(?:eating|watch)/u);
  });
  it('a question passed over is settled, a jump past the week leaves the week open', () => {
    const met = metAfter([], undefined, { ask: 'days', wrote: false }, TODAY)!;
    expect(met.asked).toEqual(['goal', 'name', 'now', 'days']);
    expect(nextQuestion([], met, 'da')).toEqual({ topic: 'long', text: 'Hvor lang tid må en træning tage?' });
    expect(metAfter([], met, { ask: 'life', wrote: false }, TODAY)!.asked).not.toContain('place');
    // the week was written: nothing more to ask for it, and until it is in nothing else in fixed words either
    const wrote = metAfter([], met, { wrote: true }, TODAY)!;
    expect(wrote.asked).toEqual(TOPICS.filter(forWeek));
    expect(nextQuestion([], wrote, 'en')).toBeUndefined();
  });
  it('after "just start" one question a day at most, and none once it was summed up', async () => {
    const p = await friend(), later = metAfter([], { asked: ['goal'] }, { ask: 'later', wrote: false }, TODAY)!;
    await p.say('plan', 'new', 'Full body', 'goblet squat 3x8-12').save();
    await p.say('plan', 'week', '', 'monday Full body').save();
    expect(firstTalkNote(p.all(), later, TODAY)).toBe('');
    expect(firstTalkNote(p.all(), later, addDays(TODAY, 1))).toMatch(/^STILL TO LEARN[\s\S]*ask-name/u);
    expect(notices(p.all(), p.env(), () => true, [], later).find((n) => n.ask)).toMatchObject({ id: 'start:name', text: 'One more thing I’d like to know. What should I call you?' });
    expect(notices(p.all(), p.env(), () => true, [], { ...later, done: true }).find((n) => n.ask)).toBeUndefined();
  });
  it('what to do with an answer stands there when the answer comes, a follow-up and a later day included', async () => {
    const p = await friend(), asked: Met = { asked: ['goal', 'name', 'now'], open: 'now' };
    expect(firstTalkNote(p.all(), asked, TODAY)).toMatch(/was ask-now[\s\S]*paste it here/u);
    expect(firstTalkNote(p.all(), metAfter([], asked, { wrote: false }, TODAY), TODAY)).toMatch(/was ask-now[\s\S]*never one of yours/u);
    expect(firstTalkNote(p.all(), { asked: TOPICS, later: true, day: TODAY, open: 'watch' }, TODAY)).toMatch(/was ask-watch[\s\S]*open health/u);
  });
  it('summed up: what waits for a day of its own still comes, what was passed over never does, and no food means no food', async () => {
    const p = await friend(), met = metAfter([], { asked: ['goal', 'name'] }, { ask: 'done', wrote: false }, TODAY)!;
    expect(met).toMatchObject({ later: true });
    expect(firstTalkNote(p.all(), met, addDays(TODAY, 1))).toMatch(/ask-eating/u);
    await p.say('app', 'quiet', 'food', 'yes').save();
    expect(firstTalkNote(p.all(), met, addDays(TODAY, 1))).toMatch(/ask-watch/u);
    expect(firstTalkNote(p.all(), undefined, TODAY)).not.toMatch(/- ask-(?:count|body)/u);
  });
  it('a week made in a hurry leaves how long they have lifted and what hurts to ask, a normal one nothing', () => {
    const left = (met: Met) => TOPICS.filter((t) => forWeek(t) && !met.asked.includes(t));
    expect(left(metAfter([], { asked: ['goal'] }, { ask: 'later', wrote: true }, TODAY)!)).toEqual(['level', 'hurt']);
    expect(left(metAfter([], { asked: ['goal'] }, { ask: 'remind', wrote: true }, TODAY)!)).toEqual([]);
  });
  it('workouts without fixed days are a plan too: it doesn’t say every day that the week isn’t made', async () => {
    const p = await friend();
    await p.say('plan', 'new', 'Home', 'push-up 2x8-12').save();
    expect(notices(p.all(), p.env(), () => true, [], { asked: [...TOPICS] }).map((n) => n.id)).not.toContain('start:week');
  });
  it('goes on by itself: hello, answers to tap, the week behind its button, the next question', async () => {
    const p = await friend(), map = new Map<string, string>(), kept: Kept = { get: <T,>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k)!) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); } };
    let next: Ask = async () => ({ error: 'x', usd: 0, ms: 0 }), schema: unknown;
    const chat = coachChat({ engine: () => p.e, kept, ask: (m, req, ...x) => { schema = req.schema; return next(m, req, ...x); }, lang: () => 'en', tz: () => TZ, now: p.c.now, hasKey: () => true });
    const answer = async (text: string, reply: ModelReply, use: [string, Record<string, string>][] = []) => {
      next = async (_m, _r, _e, turn) => { for (const [tool, input] of use) expect(turn!.plan!.run(tool, input)).toContain('READY'); return { reply, usd: 0, ms: 0 }; };
      p.c.set(p.c.now() + 20_000); chat.mine(text); const r = await chat.answer(text); if (!r.ok) throw new Error(r.cause ?? r.error); return r.msg;
    };
    const hello = (await chat.checkInOnOpen())!;
    expect(chat.picks(hello.id)).toMatchObject({ topic: 'goal', many: true, start: true });
    const days = await answer('Get stronger', { say: 'Then the big lifts come first. Which days can you train?', actions: [], ask: 'days' });
    expect(schema).toBe(FIRST_TALK_SCHEMA);
    expect(chat.picks(hello.id)).toBeUndefined();
    expect(chat.picks(days.id)?.picks[0]).toBe('Monday');
    const full = { routine: 'Full body', exercise: '', when: '', why: '', told: 'no' };
    const week = await answer('Monday, Thursday', { say: 'Two full bodies, Monday and Thursday. Should it go in?', actions: [] }, [['change_plan', { ...full, change: 'new', to: 'goblet squat 3x8-12, push-up 3x8-12' }], ['change_plan', { ...full, change: 'week', routine: '', to: 'monday Full body, thursday Full body' }]]);
    expect(week.a?.offer).toBeDefined();
    expect(await chat.apply(week.id)).toBe(true);
    const on = chat.msgs.at(-1)!;
    expect(on.text).toBe('Your week is set. Now the things that make it yours. What time do you usually train? I can have the phone remind you.');
    expect(chat.picks(on.id)?.topic).toBe('remind');
    // a new conversation doesn't start over
    chat.reset();
    expect(kept.get<Talk>('a2:coach.talk', newTalk()).met?.asked).toContain('remind');
    const done = await answer('No reminder', { say: 'That is it. First workout on Monday.', actions: [], ask: 'done' });
    expect(chat.picks(done.id)).toBeUndefined();
    await answer('ok', { say: 'See you Monday.', actions: [] });
    expect(schema).toBe(REPLY_SCHEMA);
  });
  it('a button that came with a question leaves the question standing; the last button ends on what it all became', async () => {
    const p = await friend(), map = new Map<string, unknown>(); let next: Ask;
    const kept: Kept = { get: <T,>(k: string, d: T) => (map.has(k) ? JSON.parse(map.get(k) as string) as T : d), put: (k, v) => { map.set(k, JSON.stringify(v)); return true; } };
    const chat = coachChat({ engine: () => p.e, kept, ask: (...x) => next(...x), lang: () => 'en', tz: () => TZ, now: p.c.now });
    const answer = async (text: string, reply: ModelReply, input: Record<string, string>) => {
      next = async (_m, _r, _e, turn) => { expect(turn!.plan!.run('change_plan', { routine: '', exercise: '', to: '', when: '', why: '', told: 'no', ...input })).toContain('READY'); return { reply, usd: 0, ms: 0 }; };
      p.c.set(p.c.now() + 20_000); chat.mine(text); const r = await chat.answer(text); if (!r.ok) throw new Error(r.cause ?? r.error); return r.msg;
    };
    await p.say('plan', 'new', 'Full body', 'goblet squat 3x8-12, push-up 3x8-12').save();
    await p.say('plan', 'week', '', 'monday Full body, thursday Full body').save();
    await chat.checkInOnOpen();
    const more = await answer('Get stronger', { say: 'I can give you a third day. Is anything coming up in the next weeks?', actions: [], ask: 'dates' }, { change: 'week', to: 'monday Full body, thursday Full body, saturday Full body' });
    expect(more.a?.offer).toBeDefined();
    expect(await chat.apply(more.id)).toBe(true);
    expect(chat.msgs.at(-1)!.id).toBe(more.id);
    expect(chat.picks(more.id)?.topic).toBe('dates');
    const pause = await answer('exams the first two weeks of january', { say: 'Then nothing is planned from 1 to 14 January. Should it go in?', actions: [] }, { change: 'break', when: '2027-01-01', to: '2027-01-14' });
    expect(await chat.apply(pause.id)).toBe(true);
    expect(chat.msgs.at(-1)).toMatchObject({ a: { ask: 'done' }, text: expect.stringMatching(/That was the last question[\s\S]*Monday: Full body[\s\S]*It’s under Train when you’re ready/u) });
  });
  it('a program of theirs goes in as they paste it, and a match day beside the practices', async () => {
    const p = await friend();
    for (const [name, to] of [['Push', 'bench press 4x6, overhead press 3x8, lateral raise 3x15'], ['Pull', 'barbell row 4x8, lat pulldown 3x10, curl 3x12'], ['Legs', 'squat 4x6, romanian deadlift 3x8, leg curl 3x12']]) await p.say('plan', 'new', name, to).save();
    expect(p.say('plan', 'week', '', 'monday Push, wednesday Pull, friday Legs').says).toMatch(/READY/u);
    expect(p.all().flatMap((r) => (r.kind === 'routine' ? [r.items.map((i) => `${i.workingSets}x${i.repMin}`).join(' ')] : []))).toEqual(['4x6 3x8 3x15', '4x8 3x10 3x12', '4x6 3x8 3x12']);
    await p.say('plan', 'also', '', 'handball', 'every tuesday and thursday 17:30').save();
    expect(p.say('plan', 'also', '', 'handball', 'every sunday').says).toMatch(/READY[\s\S]*Sun \d\d-\d\d handball/u);
  });
  it('a subject they don’t want is left alone, with Undo', async () => {
    const p = await friend(), r = p.say('app', 'quiet', 'food');
    expect(r.says).toContain('READY');
    const { id } = await r.save();
    expect(quietCheckInTopics(p.all())).toEqual(['food']);
    await p.e.undo(id);
    expect(quietCheckInTopics(p.all())).toEqual([]);
  });
  it('is over for someone who trains already', async () => {
    const p = await friend();
    await p.e.commit({ type: 'x', label: 'x', ops: [0, 1, 2].map((i) => ({ op: 'create' as const, record: { id: `a${i}`, kind: 'activity', type: 'run', day: addDays(TODAY, -i), at: at(addDays(TODAY, -i)), tz: TZ, durationSec: 1800 } as NewRecord })) });
    expect(firstTalkNote(p.all(), undefined, TODAY)).toBe('');
  });
});

describe('how much to eat', () => {
  it('only protein: their weight is enough, and the calories stay as they are', async () => {
    const p = await friend();
    expect(p.say('app', 'food_targets', 'gain, only protein').says).toContain('it needs their weight');
    const r = p.say('app', 'food_targets', 'gain, only protein', '79 kg');
    expect(r.says).toContain('READY: Daily target: 140 g protein.');
    await r.save();
    expect(p.settings().targets.protein).toBe(140);
    expect(p.settings().targets.kcal).toBeUndefined();
  });
  it('asks for what is missing, then sets both, with their body and weight saved in the same Undo', async () => {
    const p = await friend();
    expect(p.say('app', 'food_targets', 'lose', '82 kg').says).toContain('it needs their height, age: ask for those in one question');
    const r = p.say('app', 'food_targets', 'lose', '82 kg, 181 cm, 22 years, male');
    // at rest 10 × 82 + 6.25 × 181 − 5 × 22 + 5 = 1846; nothing planned: × 1.4 = 2585; to lose, 17 % less
    expect(r.says).toContain('READY: Daily targets: 2150 kcal and 165 g protein. An estimate from their body and 0 training days a week: about 2600 kcal holds their weight, less to lose fat.');
    const { id } = await r.save();
    expect(p.settings()).toMatchObject({ targets: { kcal: 2150, protein: 165 }, body: { heightCm: 181, birthYear: 2004, sex: 'male' } });
    expect(p.all().filter((x): x is Bodyweight => x.kind === 'bodyweight' && !x.deleted).map((x) => x.kg)).toEqual([82]);
    expect(p.say('app', 'food_targets', 'lose').says).toContain('already, and that fits');
    // a new weight they said is kept, also where the targets stay
    expect(p.say('app', 'food_targets', 'lose', '83 kg').says).toContain('READY: Weigh-in: 83 kg. Their target of 2150 kcal and 165 g protein still fits');
    expect((await p.e.undo(id)).status).toBe('saved');
    expect(p.all().filter((x) => !x.deleted && x.kind === 'bodyweight')).toEqual([]);
  });
  it('reads it as people write it, in both languages', async () => {
    const p = await friend();
    const kcal = (aim: string, to: string) => /(\d+) kcal and (\d+) g/u.exec(p.say('app', 'food_targets', aim, to).says)?.slice(1).join(' ');
    expect(kcal('gain', 'I weigh 70 kilos, 1.80 m, 19 year old guy')).toBe(kcal('bulk', '70 kg 180cm, 19 yo male'));
    expect(kcal('tabe mig', 'kvinde, 34 år, 168 cm, 74,5 kg')).toBe(kcal('lose', 'woman, born 1992, 168 cm, 74.5 kg'));
    expect(kcal('keep', '180 lbs, 181 cm, 22 years, male')).toBe('2600 145');
    expect(p.say('app', 'food_targets', 'tabe mig', '82 kg, 181 cm, 22 år, mand', '', 'da').says).toContain('Dagens mål: 2150 kcal og 165 g protein');
  });
  it('goes by their own log once it can tell', async () => {
    const p = await friend(), ops = [];
    for (let i = 27; i >= 1; i--) {
      const day = addDays(TODAY, -i);
      ops.push({ op: 'create' as const, record: { id: `f${i}`, kind: 'food', day, at: at(day), tz: TZ, meal: 'dinner', name: 'Food', dataSource: 'custom', portion: { amount: 1000, unit: 'g' }, grams: 1000, estimated: false, nutrients: { kcal: 3100, protein: 140 } } as unknown as NewRecord },
        { op: 'create' as const, record: { id: `n${i}`, kind: 'dayNote', day, at: at(day), tz: TZ, foodComplete: true } as unknown as NewRecord });
      if (i % 2) ops.push({ op: 'create' as const, record: { id: `w${i}`, kind: 'bodyweight', day, at: at(day, '08:00'), tz: TZ, kg: 80 } as unknown as NewRecord });
    }
    await p.e.commit({ type: 'x', label: 'x', ops });
    expect(p.say('app', 'food_targets', 'gain').says).toMatch(/Daily targets: 3400 kcal and 145 g protein\. From their own log: about 3100 kcal holds their weight, more to gain/u);
  });
});
