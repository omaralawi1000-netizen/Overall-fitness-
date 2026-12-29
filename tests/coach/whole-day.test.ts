// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { readReply } from '../../src/coach/coach';
import { newTalk, send } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import { fresh, TZ } from '../engine/helpers';

/** The whole day told in one go (Omar, 29 Dec). `ai` is what the AI makes of it, as it writes it; what the app does with that is what is tried here. */
const engines: Engine[] = [];
afterEach(() => { while (engines.length) engines.pop()!.close(); });
type Raw = Record<string, unknown>;
const D = '2026-11-03', Y = '2026-11-02';
const food = (name: string, amount: number, kcal: number, protein: number, meal: string, unit = 'g', day = D): Raw => ({ name: 'log_food', food: name, amount, unit, kcal, protein, day, meal });
const sets = (exercise: string, n: number, reps: number, kg: number): Raw => ({ name: 'log_sets', exercise, sets: n, reps, kg, day: D });
const own = (name: string, amount: number, what = '', day = D): Raw => ({ name, amount, what, day });
async function phone(at = `${D}T21:30:00+01:00`, lang: 'en' | 'da' = 'en') {
  const { e, c } = await fresh(); engines.push(e); c.set(Date.parse(at));
  const talk = newTalk(); let n = 0;
  const say = async (text: string, ai?: Raw[], words = "That's the day in.") => {
    c.tick(60_000); let asked = false;
    const r = await send(e, talk, text, { requestId: `t${n++}`, now: c.now(), tz: TZ, lang, quick: async () => ({ text: 'NO', usd: 0, ms: 0 }), ask: async () => {
      asked = true; const read = readReply({ say: words, actions: (ai ?? []).map((a) => ({ how: 'do', ...a })), show: 'none', sources: [] });
      if ('error' in read) throw Error(read.error); return { reply: read.reply, usd: 0, ms: 0 }; } } as never);
    if (!r.ok) throw Error(r.error);
    return { ...r.answer.shown, asked };
  };
  const clock = (t: number) => new Date(t + 3_600_000).toISOString().slice(11, 16);
  const log = () => e.allRecords().flatMap((r) => (r.deleted ? [] : r.kind === 'food' ? [`${r.meal} ${r.name.split(',')[0]} ${r.portion.amount} ${r.at > c.now() - 3_600_000 ? '' : clock(r.at)}`.trim()] : r.kind === 'water' ? [`water ${r.ml}`]
    : r.kind === 'activity' ? [`${r.type} ${(r.durationSec ?? 0) / 60} ${r.startAt ? clock(r.startAt) : ''}`.trim()] : r.kind === 'set' && r.done ? [`${r.done.kg}x${r.done.reps}`] : r.kind === 'healthDay' && r.sleepMin ? [`sleep ${r.sleepMin}`] : []));
  return { e, say, log };
}
const DAY = 'ok so today I slept like seven hours, had skyr and oats for breakfast, then a chicken wrap for lunch around one, trained push, bench 80 for three sets of eight, then wrestling for an hour and a half, dinner was pasta with beef, a big plate, and I think I drank like two liters of water';
const ALL = [own('log_sleep', 420), food('Skyr', 250, 158, 27, 'breakfast'), food('Havregryn', 60, 222, 8, 'breakfast'), food('Chicken wrap', 250, 520, 32, 'lunch'), sets('bench press', 3, 8, 80), own('log_activity', 90, 'wrestling'), food('Pasta with beef', 500, 800, 42, 'dinner'), own('log_water', 2000)];

describe('everything lands where it belongs', () => {
  it('the night, three meals, sets, sport and water, with the time he says', async () => {
    const p = await phone(), r = await p.say(DAY, ALL);
    expect(r.did).toHaveLength(8);
    expect(p.log().sort()).toEqual(['sleep 420', 'breakfast Skyr 250', 'breakfast Havregryn 60', 'lunch Chicken wrap 250 13:00', '80x8', '80x8', '80x8', 'wrestling 90', 'dinner Pasta with beef 500', 'water 2000'].sort());
  });
  it.each(['undo that', 'take all of it back', 'undo everything', 'fortryd det hele', 'slet det hele'])('goes back in one go: %s', async (text) => {
    const p = await phone(); await p.say(DAY, ALL); await p.say(text); expect(p.log()).toEqual([]);
  });
  it('porridge is not dry oats', async () => {
    const p = await phone(undefined, 'da'); await p.say('i dag spiste jeg havregrød til morgenmad, rugbrød til frokost og kylling til aften', [food('Havregrød', 300, 250, 9, 'breakfast'), food('Rugbrød', 100, 210, 6, 'lunch'), food('Kylling', 150, 248, 46, 'dinner')]);
    const oats = p.e.allRecords().find((r) => r.kind === 'food' && r.name === 'Havregrød'); expect(oats?.kind === 'food' && oats.nutrients.kcal).toBe(250);
  });
});

describe('what was in already', () => {
  it('stays one breakfast, and "two liters" is the whole day', async () => {
    const p = await phone(); await p.say('250 g skyr and 60 g oats for breakfast'); await p.say('500 ml water');
    const r = await p.say(DAY, ALL);
    expect(p.log().filter((x) => /breakfast|water/u.test(x)).sort()).toEqual(['breakfast Havregryn 60', 'breakfast Skyr 250', 'water 1500', 'water 500']);
    expect(r.text).toContain('Already in your log: Skyr, Oats. 500 ml water was already there.');
  });
  it('another amount puts it right, and another banana is another one', async () => {
    const p = await phone(); await p.say('200 g skyr for breakfast'); await p.say('3 eggs for breakfast'); await p.say('a banana as a snack');
    await p.say('so today I had 300 grams of skyr and eggs for breakfast, then another banana at three, lunch was a wrap around one, then I wrestled at six and had a kebab at eight', [food('Skyr', 300, 190, 33, 'breakfast'), food('Eggs', 2, 150, 13, 'breakfast', 'piece'), food('Banana', 1, 105, 1, 'snack', 'piece'), food('Chicken wrap', 250, 520, 32, 'lunch'), own('log_activity', 90, 'wrestling'), food('Kebab', 350, 750, 35, 'dinner')]);
    const log = p.log().join(' | ');
    expect(log).toContain('breakfast Skyr 300'); expect(log).not.toContain('Skyr 200'); expect(log.match(/breakfast/gu)).toHaveLength(2);
    expect(log.match(/[Bb]anan/gu)).toHaveLength(2); expect(log).toContain('wrestling 90 18:00'); expect(log).toContain('dinner Kebab 350 20:00');
  });
  it('all of it was: nothing changes, and it says so', async () => {
    const p = await phone(); await p.say('200 g skyr for breakfast'); await p.say('wrestling 90 min'); await p.say('2 l water'); const was = p.log();
    const r = await p.say('so today was skyr for breakfast, wrestling and like two liters of water, that was it really', [food('Skyr', 200, 126, 22, 'breakfast'), own('log_activity', 90, 'wrestling'), own('log_water', 2000)]);
    expect(p.log()).toEqual(was); expect(r.did).toEqual([]); expect(r.text).toContain('Already in your log');
  });
  it('yesterday is another day', async () => {
    const p = await phone(); await p.say('3 eggs for breakfast');
    await p.say('yesterday I forgot to log, I had eggs in the morning, a burger for lunch and ran five k in thirty minutes', [food('Eggs', 2, 150, 13, 'breakfast', 'piece', Y), food('Burger', 250, 600, 30, 'lunch', 'g', Y), own('log_activity', 30, 'running 5 km', Y)]);
    expect(p.log().filter((x) => x.startsWith('breakfast'))).toHaveLength(2);
  });
  it('two foods for one meal are no whole day: the same food again is logged', async () => {
    const p = await phone(); await p.say('a banana as a snack'); await p.say('I just had a banana and some nuts', [food('Banana', 1, 105, 1, 'snack', 'piece'), food('Nuts', 30, 180, 6, 'snack')]);
    expect(p.log()).toHaveLength(3);
  });
});

describe('the times he says', () => {
  const at = async (text: string, ai: Raw[], lang: 'en' | 'da' = 'en') => { const p = await phone(undefined, lang); await p.say(text, ai); const s = p.e.all('session')[0]; const hm = (t?: number) => (t ? new Date(t + 3_600_000).toISOString().slice(11, 16) : '-'); return { log: p.log(), gym: s && `${hm(s.startedAt)} ${hm(s.endedAt)}` }; };
  it('the workout begins and ends when he says, and chicken for dinner is not the lunch at noon', async () => {
    const x = await at("at school around twelve I had rye bread with chicken, no wait it was tuna. then I trained push at five, bench eighty kilos three sets of eight, was done around quarter past six. dinner was my mom's chicken and rice", [food('Rye bread with tuna', 2, 400, 20, 'lunch', 'piece'), sets('bench press', 3, 8, 80), food('Chicken', 200, 330, 60, 'dinner')]);
    expect(x.gym).toBe('17:00 18:15'); expect(x.log).toContain('lunch Rye bread with tuna 2 12:00'); expect(x.log).toContain('dinner Chicken 200');
  });
  it('from six to half past seven, in both languages', async () => {
    expect((await at('today was oats for breakfast, a wrap for lunch, wrestling from six to seven thirty shoulder was fine', [food('Oats', 60, 220, 8, 'breakfast'), food('Wrap', 250, 500, 30, 'lunch'), own('log_activity', 90, 'wrestling')])).log).toContain('wrestling 90 18:00');
    const da = await at('i dag havde jeg skyr til morgenmad, så trænede jeg pull fra fire til fem cirka, roning tres kilo tre gange ti, og en durum ved halv otte til aftensmad', [food('Skyr', 200, 126, 22, 'breakfast'), sets('barbell row', 3, 10, 60), food('Durum', 1, 700, 35, 'dinner', 'piece')], 'da');
    expect(da.gym).toBe('16:00 17:00'); expect(da.log).toContain('dinner Durum 1 19:30');
  });
  it('what is only planned for tomorrow gives no time', async () => {
    const x = await at('today eggs for breakfast, pasta for lunch, bench eighty three sets of eight, tomorrow I do oats for breakfast and pull at five', [food('Eggs', 3, 220, 19, 'breakfast', 'piece'), food('Pasta', 300, 450, 15, 'lunch'), sets('bench press', 3, 8, 80)]);
    expect(x.gym).toBe('- -'); expect(x.log).toContain('breakfast Eggs 3');
  });
});
