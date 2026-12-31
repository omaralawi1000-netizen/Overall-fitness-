/** What Home says, on the days it has to get right (tests/home/log.ts). */
import { describe, expect, it } from 'vitest';
import { homeDay } from '../../src/home/home';
import { clockAt, type Lang } from '../../src/home/today';
import type { AnyRecord } from '../../src/engine/model';
import { at, DAYS, food, full, night, plan, practice, rec, settings, TZ, underWay, workout } from './log';

const read = (name: string, lang: Lang = 'en') => homeDay(DAYS[name].records, { ...DAYS[name], tz: TZ, lang });
/** The moment that is on, in one line: number, label | sentence | what the pill offers. */
function now(name: string, lang: Lang = 'en'): string {
  const d = read(name, lang), m = d.moments[d.now], p = m.pill;
  return [`${m.key}: ${[m.n, m.u, m.l.replace(/\n/g, ' ')].filter(Boolean).join(' ')}`, m.say[0], d.running ? `${d.running.name}, ${d.running.sets}` : `${p!.t1}, ${p!.t2}${p!.done ? ' ✓' : ''}${p!.right ? ` ${p!.right}` : ''}${p!.b ? ` [${p!.b.text}]` : ''}`].join(' | ');
}

describe('the moment that is on', () => {
  it.each([
    ['wakes', 'morning: 7:40 min slept | You slept 55 min longer than usual. | Skyr and oats, 38 g protein [Log]'],
    ['noon', 'lunch: 112 g protein left today | Have lunch and you’re ready for Pull. | Chicken and rice, 54 g protein [Log]'],
    ['after lunch', 'lunch: 58 g protein left today | Lunch gave you 54 g. Next up is Pull. | Pull, 3 exercises, 52 min [Start]'],
    ['before training', 'training: 64.5 kg row, 8 reps | Aim for 64.5 kg today. Last time was 62. | Pull, 3 exercises, 52 min [Start]'],
    ['training', 'training: 64.5 kg row, 8 reps | Row, set 2 of 3. | Pull, 1 of 4 sets'],
    ['last set', 'training: 64.5 kg row, 8 reps | Row, last set. Curl is next. | Pull, 2 of 4 sets'],
    ['all sets done', 'training: 50 min so far | That was the last set. Finish when you’re ready. | Pull, 4 of 4 sets'],
    ['training paused', 'training: 20 min so far | Paused. Pick it up when you’re ready. | Pull, 1 of 4 sets'],
    ['just trained', 'training: 64.5 kg row, 8 reps | That’s your best yet. Pull took 52 min. | Beef and potatoes, 58 g protein 19:00'],
    ['evening', 'dinner: 58 g protein left today | This dinner gets you to your protein goal. | Beef and potatoes, 58 g protein [Log]'],
    ['late, all done', 'night: 7:10 min until 06:30 | A rest day tomorrow. Time to sleep. | Alarm set for 06:30, Rings in the morning [Change]'],
    ['nothing at all', 'lunch:  | Your Coach would like to get to know you. | Start here, About seven minutes [Talk]'],
    ['only a plan', 'morning: 150 g protein to reach today | Today is Pull. | Pull, 3 exercises [Start]'],
    ['at practice', 'training: 70 min left, about | You’re at wrestling now. Log it after. | Wrestling, Until about 20:00 [Log]'],
    ['after practice', 'night: 1 of 4 done this week | How was wrestling? Pull tomorrow. | Wrestling, 18:30, usually 1 h 30 [Log]'],
    ['rest day, no last night', 'training: 80 kg bench press, 9 reps | A rest day. Push comes tomorrow. | Push, Tomorrow, 2 exercises'],
    ['sick', 'training: 2 days of your break | Get well first. | Back again?, Your plan waits for you [I’m back]'],
    ['no plan', 'training: 64.5 kg row, 8 reps | Nothing planned. Pull would be next. | Pull, 3 exercises, 52 min [Start]'],
    ['pounds', 'training: 142.2 lb row, 8 reps | Aim for 142.2 lb today. Last time was 136.7. | Pull, 3 exercises, 52 min [Start]'],
    ['one of two done', 'training: 1:30 min until wrestling | Wrestling at 18:30. Number three this month. | Wrestling, Usually 1 h 30 18:30'],
    ['sport first, then the workout', 'training: 64.5 kg row, 8 reps | That’s your best yet. Pull took 52 min. | Beef and potatoes, 58 g protein 19:00'],
    ['warm-up first', 'training: 40 kg row, 8 reps | Row, warm-up first. | Pull, 0 of 4 sets'],
    ['protein done early', 'dinner: 680 kcal left for dinner | Your protein is done for today. | Beef and potatoes, 58 g protein [Log]'],
    ['no protein number', 'dinner: 112 g protein left, at most | Canteen lunch has no protein number. | Beef and potatoes, 58 g protein [Log]'],
    ['late alarm', 'night: 9:15 min sleep planned | Tomorrow is free for Pull. Be asleep by 23:45. | Beef and potatoes, 58 g protein [Log]'],
    ['weighs in by hand', 'morning: 82.4 kg weighed on Monday | Today is Pull. | Weight, 82.4 kg on Monday [Log]'],
    ['no goals', 'lunch: 38 g protein so far | Lunch isn’t logged yet. | Chicken and rice, 54 g protein [Log]'],
  ])('%s', (name, said) => expect(now(name)).toBe(said));

  it('never says finish while a set is open that has no weight yet, or is held for time', () => {
    const add = (exerciseId: string, planned: object) => [rec('l9', 'slot', at(17, 15), { sessionId: 'live', exerciseId, order: 9 }), ...[0, 1, 2].map((i) => rec(`l9.${i}`, 'set', at(17, 15), { sessionId: 'live', slotId: 'l9', order: i, type: 'working', planned }))];
    const now = (more: ReturnType<typeof rec>[], lang: 'en' | 'da' = 'en') => { const m = homeDay([...full, ...underWay(4), ...more], { now: at(17, 15, 50), tz: TZ, lang }).moments.find((x) => x.key === 'training')!; return `${m.n} ${m.u} | ${m.say[0]}`; };
    expect(now(add('front-squat', { reps: 8 }))).toBe('8 reps | Front\u00a0squat, set 1 of 3. Pick a weight.'); expect(now(add('front-squat', { reps: 8 }), 'da')).toMatch(/sæt 1 af 3\. Vælg en vægt\.$/);
    expect(now(add('plank', { durationSec: 60 }))).toBe('50 min | Plank, set 1 of 3.'); expect(now([])).toMatch(/Finish when/);
    const empty = homeDay([...full, underWay(0)[0]], { now: at(17, 15, 5), tz: TZ, lang: 'en' }).moments.find((x) => x.key === 'training')!; expect(empty.say[0]).toBe('Add your first exercise.');
  });
  it('in Danish', () => {
    expect(now('wakes', 'da')).toBe('morning: 7:40 min søvn | Du sov 55 min længere end normalt. | Skyr and oats, 38 g protein [Log]');
    expect(now('before training', 'da')).toBe('training: 64,5 kg roning, 8 reps | Gå efter 64,5 kg i dag. Sidst var det 62. | Pull, 3 øvelser, 52 min [Start]');
    expect(now('late, all done', 'da')).toBe('night: 7:10 min til 06:30 | Hviledag i morgen. Tid til at sove. | Alarm sat til 06:30, Ringer i morgen tidlig [Ret]');
  });
});

describe('something eaten in the middle of a workout', () => {
  const day = (records: ReturnType<typeof underWay>, h: number, m: number) => homeDay([...full, ...records], { now: at(17, h, m), tz: TZ, lang: 'en' });
  // the OnePlus, 27 Dec: 200 g skyr logged between two sets, and Home said "Push, Tomorrow, 3 exercises" with no way back to the workout
  it('never hides the workout that runs, whatever was logged and whenever', () => {
    for (const meal of ['breakfast', 'lunch', 'dinner', 'snack']) for (const [h, m] of [[15, 2], [15, 20], [15, 29], [12, 0], [19, 0]]) for (const now of [30, 45, 59]) {
      const d = day([...underWay(2), food(17, h, m, meal, 'Skyr', 20)], 15, now), on = d.moments[d.now];
      expect(`${meal} ${h}:${m} at 15:${now}: ${on.key} ${on.pill} ${d.running?.name}`).toBe(`${meal} ${h}:${m} at 15:${now}: training null Pull`);
      d.moments.reduce((a, x) => { expect(x.at).toBeGreaterThanOrEqual(a); return x.at; }, 0);
    }
  });
  it('the workout just finished is still what the day is about', () => {
    const d = day([...workout(17, 15, 'Pull', 'r-pull', { 'barbell-row': [64.5, 8] }), food(17, 15, 20, 'dinner', 'Skyr', 20)], 16, 0);
    expect(d.moments[d.now].key).toBe('training');
    const later = day([...workout(17, 15, 'Pull', 'r-pull', { 'barbell-row': [64.5, 8] }), food(17, 16, 0, 'dinner', 'Skyr', 20)], 16, 10);
    expect(later.moments[later.now].key).toBe('dinner');
  });
});

describe('every day it knows', () => {
  it.each(Object.keys(DAYS))('%s: five moments in order, each with something to say', (name) => {
    for (const lang of ['en', 'da'] as const) {
      const d = read(name, lang);
      expect(d.moments.map((m) => m.key).sort()).toEqual(['dinner', 'lunch', 'morning', 'night', 'training']);
      expect(d.moments[0].key).toBe('morning');
      expect(d.moments[4].key).toBe('night');
      d.moments.reduce((a, m) => { expect(m.at - a).toBeGreaterThanOrEqual(0.49); return m.at; }, 0);
      for (const m of d.moments) {
        expect(m.say.length).toBeGreaterThan(0);
        // a pill always tells or offers something, except while a workout has its place
        expect(m.pill === null).toBe(!!d.running && m.key === 'training');
        if (m.pill) expect(m.pill.t1 && m.pill.t2).toBeTruthy();
        expect(m.n).toMatch(/^$|^\d[\d.,:]*$/);
      }
      expect(JSON.stringify(d)).not.toMatch(/undefined|NaN|null night|Infinity/);
    }
  });
});

describe('the day it is on', () => {
  it('follows the hour the person’s day starts, like every other screen', () => {
    expect(read('past midnight').date).toBe('Thursday 17 December');
    expect(read('past midnight').moments[3].say[0]).toBe('That’s five days in a row on your protein goal.');
    expect(read('past midnight, days from 00').date).toBe('Friday 18 December');
    expect(read('past midnight, days from 00').moments[3].say[0]).toBe('You hit your protein on Thursday.');
    // the night is still the night, whichever day it counts on
    for (const name of ['past midnight', 'past midnight, days from 00']) expect(now(name)).toMatch(/^night: 6:00 min until 06:30/);
  });
  it('gives the page a midnight to count its hours from', () => expect(read('noon').base).toBe(at(17, 0)));
});

describe('what a button does', () => {
  const press = (name: string) => { const d = read(name); return d.moments[d.now].pill?.b; };
  it('logs the usual meal, starts the routine, opens the right practice', () => {
    expect(press('noon')).toEqual({ act: 'log', slot: 'lunch', refs: ['f16-12-5'], day: '2026-12-17', text: 'Log' });
    expect(press('before training')).toEqual({ act: 'start', routine: 'r-pull', text: 'Start' });
    expect(press('at practice')).toMatchObject({ act: 'sport', id: expect.stringContaining('wrestling') });
    expect(press('past midnight')).toEqual({ act: 'alarm', h: 6, min: 30, text: 'Set' });
  });
});

describe('what stands together has to agree', () => {
  const all = (name: string, lang: Lang = 'en') => { const d = read(name, lang); return { d, of: (k: string) => d.moments.find((m) => m.key === k)! }; };
  it('the night comes just before "be asleep by", never after it', () => {
    for (const name of Object.keys(DAYS)) {
      const n = all(name).of('night'), by = n.say.at(-1)!.match(/Be asleep by (\d\d):(\d\d)/);
      if (by) { const at = Number(by[1]) + Number(by[2]) / 60; expect(at - n.at, name).toBeGreaterThan(0.05); expect(at - n.at, name).toBeLessThan(1); }
    }
  });
  it('a planned meal stands at the time of its own moment', () => {
    for (const name of Object.keys(DAYS)) for (const k of ['lunch', 'dinner']) { const m = all(name).of(k); if (m.pill?.right) expect(m.pill.right, name).toBe(clockAt(m.at)); }
    expect(all('one of two done').of('dinner').pill?.right).toBe('20:30');
  });
  it('the sentence and the sleep widget count the same minutes', () => {
    const { d, of } = all('wakes');
    expect(of('morning').say[0]).toContain('55 min');
    expect(d.cards.sleep.s).toBe('55 min more than usual');
  });
  it('two watches that don’t agree on the night is said as that, never as no sleep (24 Dec)', () => {
    const other = { ...night(17, [2, 0], [7, 0]), id: 'other' }, day = { records: [...DAYS.wakes.records.filter((r) => r.id !== 's17'), night(17, [23, 0], [6, 40]), other], now: at(17, 7, 30), tz: TZ };
    const en = homeDay(day.records, { ...day, lang: 'en' }), da = homeDay(day.records, { ...day, lang: 'da' });
    expect(en.moments[en.now].say[0]).toBe('Two sources don’t agree on last night. Today is Pull.');
    expect(da.moments[da.now].say[0]).toBe('To kilder er ikke enige om natten. I dag er det Pull.');
    expect([en.cards.sleep.v, en.cards.sleep.say]).toEqual(['Not sure', ['Two sources don’t agree on last night: 5 h or 7 h 40.']]);
  });
  it('the clock and what is left until something always add up, also between two minutes', () => {
    const day = DAYS['one of two done'];
    for (const [min, sec, left] of [[45, 0, '1:45'], [45, 1, '1:45'], [45, 59, '1:45'], [46, 0, '1:44']] as const) {
      const d = homeDay(day.records, { ...day, now: at(17, 16, min) + sec * 1000, tz: TZ, lang: 'en' });
      expect(d.moments[d.now].n, `16:${min}:${sec}`).toBe(left);
    }
  });
  describe('a session without its hours is over when it was written down, and the day goes on (OnePlus, 31 Dec)', () => {
    const base = [...full.filter((r) => r.id !== 'plan'), night(17, [22, 52], [6, 32])];
    const did = (h: number, more: object = {}) => ({ ...rec('did', 'activity', at(17, h), { type: 'wrestling', day: '2026-12-17', durationSec: 5400 }), ...more });
    const sports = (types: string[], times: object = {}) => plan({ weekly: { 6: 'r-push' }, activities: { 4: types }, sportTimes: { 4: times } });
    const on = (records: AnyRecord[], h: number, min = 0, lang: Lang = 'en') => { const d = homeDay([...base, ...records], { now: at(17, h, min), tz: TZ, lang }); return { now: d.moments[d.now], training: d.moments.find((m) => m.key === 'training')! }; };
    it('Pull is not hidden by a morning’s wrestling, and lunch has its turn', () => {
      const day = [plan(), did(8)], first = on(day, 8, 10), pull = on(day, 15);
      expect([first.now.key, first.now.say[0], first.now.then]).toEqual(['training', 'That’s wrestling done for today.', ['Pull is still to come today.']]);
      expect(on(day, 8, 10, 'da').now.then).toEqual(['Du mangler stadig Pull i dag.']);
      expect(on(day, 12, 30).now.key).toBe('lunch');
      expect([pull.now.key, pull.now.pill?.b?.act]).toEqual(['training', 'start']);
    });
    it('a second sport keeps its place, with and without a time', () => {
      expect(on([sports(['wrestling', 'judo']), did(8)], 11).training.say[0]).toBe('Judo is on for today.');
      const run = [sports(['wrestling'], { wrestling: '18:30' }), did(8, { type: 'running' })];
      expect(on(run, 8, 10).now.then).toEqual(['Wrestling is at 18:30.']);
      expect(on(run, 18).now.say[0]).toContain('Wrestling at 18:30.');
    });
    it('the only one of the day doesn’t hide the meals', () => {
      const day = [sports(['wrestling']), did(8)];
      expect(on(day, 8, 10).now.then).toBeUndefined();
      expect([on(day, 12, 30).now.key, on(day, 19).now.key]).toEqual(['lunch', 'dinner']);
    });
    it('a workout without its hours neither', () => {
      const legs = rec('legs', 'session', at(17, 8), { day: '2026-12-17', name: 'Legs', state: 'finished', events: [], pausedMs: 0 });
      expect(on([sports(['wrestling'], { wrestling: '18:30' }), legs], 14).training.say[0]).toContain('Wrestling at 18:30.');
    });
    it('one moved here from yesterday was over when it was moved', () => {
      const day = [plan(), did(8, { createdAt: at(16, 21), updatedAt: at(17, 9) })];
      expect([on(day, 9, 10).now.key, on(day, 12, 30).now.key]).toEqual(['training', 'lunch']);
    });
  });
  it('nobody is sent for a walk at bedtime', () => {
    const late = homeDay(DAYS['late, all done'].records, { ...DAYS['late, all done'], tz: TZ, lang: 'en' });
    expect(late.cards.move.say[0]).not.toContain('walk');
  });
  it('says "for it" at night only right after the training it means', () => {
    const say = (r: AnyRecord[], d: number, h: number, m: number, lang: Lang = 'en') => { const x = homeDay(r, { now: at(d, h, m), tz: TZ, lang }); return x.moments[x.now].say; };
    // Friday, Push on Saturday: the short line stands alone when the long one is too wide
    expect(say(full, 18, 23, 30)).toEqual(['Push tomorrow. Sleep now and be fresh for it.', 'Sleep now and be fresh tomorrow.']);
    expect(say(full, 18, 23, 30, 'da')).toEqual(['Push i morgen. Sov nu, så er du frisk.', 'Sov nu, så er du frisk.']);
    const judo = [...full.filter((r) => r.id !== 'plan'), plan({ activities: { 5: ['judo'] }, sportTimes: {} })];
    expect(say(judo, 18, 23, 30)).toEqual(['How was judo? Sleep now and be fresh tomorrow.', 'Sleep now and be fresh tomorrow.']);
    // past midnight neither is said, whichever day the date in the corner still shows
    expect(say(full, 19, 0, 30)).toEqual(['Push tomorrow. Get what sleep you can.', 'Get what sleep you can.']);
    expect(say([settings({ dayStartHour: 0 }), ...full.slice(1)], 19, 0, 30)).toEqual(['Push today. Get what sleep you can.', 'Get what sleep you can.']);
  });
  it('a workout still open in the evening goes to a free day, and only then', () => {
    expect(all('missed Pull and dinner').of('night').say[0]).toBe('A rest day tomorrow. Be asleep by 23:00.');
    const at22 = homeDay(DAYS['missed Pull and dinner'].records, { ...DAYS['missed Pull and dinner'], now: at(17, 22), tz: TZ, lang: 'en' });
    expect(at22.moments[at22.now].say[0]).toBe('Tomorrow is free for Pull. Be asleep by 23:00.');
    expect(all('late, all done').of('night').say[0]).toContain('A rest day tomorrow.');
  });
});

describe('the alarm', () => {
  const night2 = (ms: number, alarm?: number, lang: Lang = 'en') => homeDay(DAYS['late, all done'].records, { now: ms, tz: TZ, lang, ...(alarm ? { alarm } : {}) }).moments[4].pill!;
  it('says plainly whether one is set, before and after midnight', () => {
    for (const ms of [at(17, 23, 20), at(18, 0, 30), at(18, 4, 32)]) {
      expect(night2(ms)).toEqual({ t1: 'Alarm for 06:30?', t2: 'Your usual time', b: { act: 'alarm', h: 6, min: 30, text: 'Set' } });
      expect(night2(ms, at(18, 6, 30))).toEqual({ t1: 'Alarm set for 06:30', t2: 'Rings in the morning', b: { act: 'clock', text: 'Change', quiet: true } });
    }
    expect(night2(at(18, 4, 32), at(18, 6, 30), 'da')).toMatchObject({ t1: 'Alarm sat til 06:30', t2: 'Ringer her til morgen', b: { text: 'Ret' } });
  });
  it('never says none is set when it only can’t be seen', () => {
    const look = (more: object, lang: Lang = 'en') => homeDay(DAYS['late, all done'].records, { now: at(17, 23, 20), tz: TZ, lang, ...more }).moments[4].pill!;
    expect(look({ alarmHidden: true })).toEqual({ t1: 'Is your alarm set?', t2: 'You usually get up at 06:30', b: { act: 'clock', text: 'Look', quiet: true } });
    expect(look({ alarmHidden: true }, 'da')).toMatchObject({ t1: 'Er din alarm sat?', b: { act: 'clock', text: 'Se' } });
    // one for the oven at 23:45 stands in front of the morning's
    expect(look({ alarm: at(17, 23, 45) }).b!.act).toBe('clock');
    // behind Aven's own, but seen before it
    expect(look({ alarm: at(18, 7, 5) })).toMatchObject({ t1: 'Alarm set for 07:05', b: { act: 'clock' } });
    // the next one there is rings the evening after: none for the morning, and that is known
    expect(look({ alarm: at(18, 18) }).b!.act).toBe('alarm');
  });
  it('is not offered before that time has passed: the phone would ring today', () => {
    expect(night2(at(17, 5, 40)).b?.act).not.toBe('alarm');
    expect(night2(at(17, 7)).b?.act).toBe('alarm');
    // and this morning's own alarm is not tomorrow's
    expect(night2(at(17, 5, 40), at(17, 6, 30)).t1).not.toContain('Alarm set');
  });
});

describe('missing is unknown', () => {
  it('a nap never takes the night’s place', () => {
    const nap = { ...night(17, [14, 0], [14, 40]), id: 'nap', at: at(17, 14, 40) } as never;
    const d = homeDay([...full, night(17, [22, 52], [6, 32]), nap], { now: at(17, 15), tz: TZ, lang: 'en' });
    expect(d.moments[0].n).toBe('7:40');
  });
  it('a practice without times or minutes still counts, and no length is made up', () => {
    const d = homeDay([...DAYS['plan, no food or sleep'].records, practice(16, 18, 30)], { now: at(16, 21), tz: TZ, lang: 'en' });
    expect(d.moments.find((m) => m.key === 'training')!.say[0]).toBe('That’s wrestling done for today.');
  });
  it('a food without protein makes the rest "at most"', () => {
    const d = homeDay([...full, food(17, 12, 0, 'lunch', 'Canteen', undefined)], { now: at(17, 18), tz: TZ, lang: 'en' });
    expect(d.moments.find((m) => m.key === 'dinner')!.l).toContain('at most');
  });
});

describe('a workout under way', () => {
  it('has a clock that leaves out its pauses, and the rest that is running', () => {
    expect(read('training').running).toEqual({ id: 'live', name: 'Pull', sets: '1 of 4 sets', from: at(17, 15), restEnds: at(17, 15, 24) });
    const later = homeDay([...full, ...underWay(1, { pausedMs: 5 * 60000 })], { now: at(17, 15, 30), tz: TZ, lang: 'en' });
    expect(later.running!.from).toBe(at(17, 15, 5));
    expect(read('training paused').running).toMatchObject({ stands: 20 * 60000 });
    // after the last set there is nothing to rest for
    const over = homeDay([...full, ...underWay(4, { rest: { startedAt: at(17, 15, 13), endsAt: at(17, 15, 16), totalSec: 180, afterSetId: 'l.3' } })], { now: at(17, 15, 14), tz: TZ, lang: 'en' });
    expect(over.running).toMatchObject({ sets: '4 of 4 sets' });
    expect(over.running!.restEnds).toBeUndefined();
  });
  it('a late dinner logged right after the workout stands at its own time, never in the future (OnePlus, 24 Dec)', () => {
    const before = [...DAYS['before training'].records, ...workout(17, 21, 'Pull', 'r-pull', { 'barbell-row': [64.5, 8] }, 23)], c = { now: at(17, 21, 30), tz: TZ, lang: 'en' as const };
    const after = homeDay([...before, food(17, 21, 30, 'dinner', 'Skyr', 23)], c), when = (k: string) => after.moments.find((m) => m.key === k)!.at;
    expect(when('dinner')).toBeCloseTo(21.5);
    expect(when('training')).toBeCloseTo(21);
    expect(after.moments[after.now].key).toBe('dinner');
    expect(homeDay(before, c).moments[homeDay(before, c).now].key).toBe('training');
  });
  it('whatever has happened is in the past, and the day runs forward', () => {
    for (const [name, x] of Object.entries(DAYS)) for (let h = 10; h < 23.5; h += 0.5) for (const slot of ['lunch', 'dinner']) {
      const now = at(17, Math.floor(h), (h % 1) * 60), d = homeDay([...x.records.filter((r) => r.at <= now), food(17, Math.floor(h), (h % 1) * 60, slot, 'Skyr', 23)], { now, tz: TZ, lang: 'en' });
      if (d.key !== '2026-12-17') continue;
      expect(d.moments.find((m) => m.key === slot)!.at, `${name} ${slot} ${h}`).toBeLessThanOrEqual(h + 1e-6);
      d.moments.forEach((m, i) => expect(m.at, `${name} ${slot} ${h} ${m.key}`).toBeGreaterThanOrEqual(d.moments[i - 1]?.at ?? 0));
    }
  }, 30_000); // two seconds of work, more on a busy computer
  it('left open overnight isn’t what the day is about: no clock, no lunch in the evening, and the pill opens it (OnePlus, 23 Dec)', () => {
    for (const [d, h, m] of [[17, 17, 40], [18, 8, 0], [18, 13, 0], [18, 17, 35], [18, 23, 30]] as const) {
      const now = at(d, h, m), day = homeDay([...full, ...underWay(2)], { now, tz: TZ, lang: 'en' }), without = homeDay(full, { now, tz: TZ, lang: 'en' });
      expect(day.running, `${d} ${h}`).toBeUndefined();
      expect(day.now).toBe(without.now);
      expect(day.moments[day.now].pill).toEqual({ t1: 'Pull', t2: 'Still open, 2 of 4 sets', b: { act: 'workout', text: 'Open' } });
      expect(day.moments.map((x) => ({ ...x, pill: 0 }))).toEqual(without.moments.map((x) => ({ ...x, pill: 0 })));
      expect(day.moments.filter((_, i) => i !== day.now)).toEqual(without.moments.filter((_, i) => i !== without.now));
    }
    expect(homeDay([...full, ...underWay(2)], { now: at(17, 17, 0), tz: TZ, lang: 'en' }).running, 'less than two hours since his last set').toBeDefined();
  });
  it('is told once it is over', () => {
    expect(read('just trained').finished).toEqual({ id: 'w17-15', at: at(17, 15, 52) });
    expect(read('noon').finished).toBeUndefined();
  });
});

describe('somebody new who left the Coach half way', () => {
  const said = (talk: 'questions' | 'week' | 'rest', name = 'no plan') => { const d = homeDay(DAYS[name].records, { ...DAYS[name], tz: TZ, lang: 'en', talk }), m = d.moments[d.now]; return `${m.say[0]} | ${m.pill?.t1} [${m.pill?.b?.text}]`; };
  it('is led back to it, but never past a workout that waits or runs', () => {
    expect(said('questions')).toBe('A few more answers and your first week is here. | Go on where you stopped [Talk]');
    expect(said('week')).toBe('Your first week is ready to look at. | Your first week [Look]');
    expect(said('rest')).toContain('A few questions left [Talk]');
    expect(said('rest', 'before training')).toContain('Pull [Start]');
    expect(said('week', 'training')).toContain('set 2 of 3');
  });

  it('name the lift that is next when two are done in turn, and call a set the last only when none of that lift is left', () => {
    const inTurn = (done: string[]) => { const m = homeDay([...full, ...underWay(0)].map((r) => (r.kind === 'slot' && r.id.startsWith('l') ? { ...r, supersetGroup: 'A' } : r)).concat([1, 2].map((i) => rec(`c${i}`, 'set', at(17, 15), { sessionId: 'live', slotId: 'l1', order: i, type: 'working', planned: { kg: 30, reps: 8 } })))
      .map((r) => (done.includes(r.id) ? { ...r, done: { at: at(17, 15, 20), kg: 30, reps: 8 } } as typeof r : r)), { now: at(17, 15, 30), tz: TZ, lang: 'en' }); return m.moments[m.now].say[0]; };
    expect([inTurn([]), inTurn(['l.0']), inTurn(['l.0', 'l.3', 'l.1', 'c1']), inTurn(['l.0', 'l.3', 'l.1', 'c1', 'l.2'])]).toEqual(['Row, set 1 of 3. Curl is next.', 'Curl, set 1 of 3. Row is next.', 'Row, last set. Curl is next.', 'Curl, set 3 of 3.']);
  });
});
