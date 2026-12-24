// Someone new (src/coach/first-talk.ts, docs/coach/IN-APP.md "The first talk"): hello, what the Coach still wants to know,
// and the first calorie and protein targets.
import { afterEach, describe, expect, it } from 'vitest';
import { planDesk, planSteps } from '../../src/coach/change-plan';
import { firstTalkNote } from '../../src/coach/first-talk';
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
    expect(p.brings()).toEqual(['Hi, I’m your coach. What are you training for, and what does your week look like now? One sentence is enough, and if you follow a program, send me a photo of it.']);
    expect(p.brings('da')[0]).toMatch(/^Hej, jeg er din coach\./u);
  });
  it('what it still wants to know shrinks as they tell it, over as many days as it takes', async () => {
    const p = await friend();
    expect(firstTalkNote(p.all())).toMatch(/what they are after[\s\S]*which days they can train[\s\S]*food_targets[\s\S]*make their first week/u);
    await p.say('app', 'goal', 'get fit').save();
    expect(firstTalkNote(p.all())).not.toContain('what they are after (save');
    expect(p.brings()[0]).toBe('Your first week isn’t made yet. Which days can you train, and is it in a gym or at home?');
    await p.say('plan', 'also', '', 'football', 'every tuesday').save();
    expect(firstTalkNote(p.all())).toContain('(saved: football)');
    await p.say('plan', 'new', 'Full body', 'goblet squat 3x8-12, push-up 3x8-12, lat pulldown 3x8-12').save();
    await p.say('plan', 'week', '', 'monday Full body, thursday Full body').save();
    expect(firstTalkNote(p.all())).not.toContain('make their first week');
    expect(firstTalkNote(p.all())).toContain('food_targets');
    await p.say('app', 'food_targets', 'keep', '82 kg, 181 cm, 22 years, male').save();
    expect(firstTalkNote(p.all())).toBe('');
  });
  it('is over for someone who trains already', async () => {
    const p = await friend();
    await p.e.commit({ type: 'x', label: 'x', ops: [0, 1, 2].map((i) => ({ op: 'create' as const, record: { id: `a${i}`, kind: 'activity', type: 'run', day: addDays(TODAY, -i), at: at(addDays(TODAY, -i)), tz: TZ, durationSec: 1800 } as NewRecord })) });
    expect(firstTalkNote(p.all())).toBe('');
  });
});

describe('how much to eat', () => {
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
    expect(p.say('app', 'food_targets', 'lose', '83 kg').says).toContain('READY: Weigh-in: 83 kg. Their targets of 2150 kcal and 165 g protein still fit');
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
