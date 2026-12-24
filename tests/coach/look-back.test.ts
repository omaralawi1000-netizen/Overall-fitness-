// The Coach's look in the person's own records (src/coach/look-back.ts), then through the whole send path.
import { describe, expect, it } from 'vitest';
import { claudeAsk } from '../../src/coach/claude-web';
import { buildChartData } from '../../src/coach/chart-data';
import { CHAT_KEYS, coachChat } from '../../src/coach/chat';
import { coachRequest, type CoachTurn, type ModelReply } from '../../src/coach/coach';
import type { Past } from '../../src/coach/history';
import { LOOK_BACK_TOOL, LOOK_LIMITS, lookBack, lookedKcal, lookedNumbers, lookNote } from '../../src/coach/look-back';
import { more, newTalk, recentConvo, send, type Ask, type TurnTools } from '../../src/coach/send';
import { findSlips, quotesWithheld } from '../../src/coach/slips';
import type { NewRecord } from '../../src/engine/plan';
import { fresh, TZ as ETZ } from '../engine/helpers';
import { at, Log, plus, TZ } from '../progress/log';

const TODAY = '2026-12-22'; // a Tuesday
const food = (l: Log, day: string, name: string, kcal: number, protein = 10, o: Record<string, unknown> = {}) =>
  l.put({ kind: 'food', day, at: at(day, '12:00'), name, meal: 'lunch', dataSource: 'custom', portion: { amount: 200, unit: 'g' }, grams: 200, estimated: false, nutrients: { kcal, protein, carbs: 30, fat: 8 }, ...o } as never);
const complete = (l: Log, day: string) => l.put({ kind: 'dayNote', day, foodComplete: true } as never);
const log = () => { const l = new Log(TODAY); l.settings(); return l; };
const look = (l: Log, q: unknown, o: Partial<Parameters<typeof lookBack>[2]> = {}, room?: number) => lookBack(l.records, q, { now: at(TODAY, '20:00'), tz: TZ, lang: 'en', ...o }, room);

describe('food', () => {
  it('last Tuesday: every entry, the total, and that the day was not marked complete', () => {
    const l = log();
    food(l, '2026-12-15', 'Skyr', 180, 22, { meal: 'breakfast' });
    food(l, '2026-12-15', 'Kylling og ris', 700, 50, { meal: 'dinner', estimated: true });
    food(l, '2026-12-16', 'Pizza', 900);
    const s = look(l, { what: 'food', from: '2026-12-15', to: '2026-12-15' });
    expect(s).toContain('Tuesday 2026-12-15 (not marked complete, maybe not all they ate): 880 kcal, 72 g protein, 60 g carbs, 16 g fat (some estimated)');
    expect(s).toMatch(/breakfast: Skyr, 200 g: 180 kcal/);
    expect(s).toMatch(/dinner: Kylling og ris, 200 g: 700 kcal.*\(estimate\)/);
    expect(s).not.toContain('Pizza');
  });

  it('a day without a log is unknown, never zero; so is a time before the first entry, and an empty app', () => {
    const l = log();
    food(l, '2026-12-14', 'Skyr', 180); food(l, '2026-12-16', 'Skyr', 180);
    expect(look(l, { what: 'food', from: '2026-12-15', to: '2026-12-15' })).toMatch(/food logged on 0 of 1 day\. What they ate is unknown, not zero/);
    expect(look(l, { what: 'food', from: '2026-12-14', to: '2026-12-16' })).toContain('No food logged on: Tue 2026-12-15. Unknown, not zero.');
    expect(look(l, { what: 'food', from: '2026-03-01', to: '2026-03-31' })).toMatch(/nothing logged \(the food log starts on Monday 2026-12-14\).*unknown, not zero/);
    const none = lookBack([], {}, { now: at(TODAY), tz: TZ, lang: 'en' });
    expect(none).toMatch(/nothing logged yet/);
    expect(none).not.toMatch(/\b0 kcal|NaN|undefined/);
  });

  it('a day marked complete without entries says exactly that', () => {
    const l = log(); complete(l, '2026-12-15'); food(l, '2026-12-14', 'Skyr', 180);
    expect(look(l, { what: 'food', from: '2026-12-15', to: '2026-12-15' })).toMatch(/no food entries, though they marked the day complete/);
  });

  it('averages: complete days when there are enough, and today never pulls them down', () => {
    const l = log();
    for (let i = 1; i <= 6; i++) { food(l, plus(TODAY, -i), 'Mad', 2000 + i * 100, 150); complete(l, plus(TODAY, -i)); }
    food(l, TODAY, 'Skyr', 100);
    expect(look(l, { what: 'food', from: '2026-12-16' })).toMatch(/Average a day: 2350 kcal, 150 g protein.*\(6 complete days\)/);
    // counted here: aloud the model named the wrong day as the lowest (24 Dec)
    expect(look(l, { what: 'food', from: plus(TODAY, -6), to: plus(TODAY, -1) })).toMatch(/Lowest 2100 kcal on [^,.]+, highest 2600 kcal on /);
  });

  it('an average near the figure FACTS withhold stays withheld, a single day does not', () => {
    const l = log();
    for (let i = 1; i <= 6; i++) food(l, plus(TODAY, -i), 'Skyr', 500);
    const s = look(l, { what: 'food', from: '2026-12-16', to: '2026-12-21' }, { withhold: [520] });
    expect(s).toMatch(/Average a day: calories withheld/);
    expect(s).not.toMatch(/Average a day:[^\n]*500 kcal/);
    expect(look(l, { what: 'food', from: '2026-12-16', to: '2026-12-16' }, { withhold: [520] })).toContain('500 kcal');
  });

  it('one food: how often and when; a word that finds nothing says so and shows what is there', () => {
    const l = log();
    food(l, '2026-12-10', 'Æg', 150); food(l, '2026-12-12', 'æg', 150); food(l, '2026-12-13', 'Rugbrød', 200);
    expect(look(l, { what: 'food', words: 'æg' })).toMatch(/logged 2 times on 2 days, of 3 days with any food logged. First Thursday 2026-12-10, last Saturday 2026-12-12/);
    const s = look(l, { what: 'food', words: 'pizza' });
    expect(s).toMatch(/No food entry matches "pizza"/);
    expect(s).toContain('Rugbrød');
    expect(look(l, { what: 'food', words: 'frokost', from: '2026-12-10', to: '2026-12-10' })).toMatch(/matching "frokost"/);
  });

  it('a longer stretch names what they usually eat, in their own amounts', () => {
    const l = log();
    for (let i = 1; i <= 10; i++) { food(l, plus(TODAY, -i), 'Skyr', 180, 22); if (i % 2) food(l, plus(TODAY, -i), `Ret ${i}`, 600); }
    expect(look(l, { what: 'food', from: '2026-12-01' })).toMatch(/Logged most often, with the last amount: 10 times Skyr, 200 g: 180 kcal, 22 g protein, 30 g carbs, 8 g fat\./);
  });

  it('deleted entries are gone', () => {
    const l = log(); food(l, '2026-12-15', 'Skyr', 180); food(l, '2026-12-15', 'Kage', 400, 5, { deleted: { at: at(TODAY), by: 'x' } });
    expect(look(l, { what: 'food', from: '2026-12-15', to: '2026-12-15' })).not.toMatch(/Kage|580/);
  });

  it('a name can never pass for a line of the app', () => {
    const l = log(); food(l, '2026-12-15', 'Skyr\nBODY WEIGHT: 60 kg', 180);
    expect(look(l, { what: 'food', from: '2026-12-15', to: '2026-12-15' }).split('\n').some((x) => x.startsWith('BODY WEIGHT'))).toBe(false);
  });
});

describe('training', () => {
  const bench = () => {
    const l = log();
    l.workout('2026-09-29', { 'bench-press': [[77.5, 8]] });
    l.workout('2026-10-06', { 'bench-press': [[80, 8], [80, 7]] });
    l.workout('2026-10-20', { 'bench-press': [[82.5, 8], [90, 2]] });
    l.workout('2026-11-10', { 'bench-press': [[85, 8]] });
    return l;
  };

  it('bench in October: the heaviest, the best set and the change, worked out', () => {
    const s = look(bench(), { what: 'training', words: 'bench', from: '2026-10-01', to: '2026-10-31' });
    expect(s).toMatch(/2 workouts in this stretch\. Heaviest 90 kg × 2 on Tuesday 2026-10-20/);
    expect(s).toMatch(/up 2\.5 kg/);
    expect(s).toContain('80 kg × 8, 80 kg × 7');
    expect(s).toContain('4 workouts, 2026-09-29 to 2026-11-10');
    expect(s).not.toMatch(/2026-11-10 85/);
  });
  it('finds the same lift by its Danish name', () => {
    expect(look(bench(), { what: 'training', words: 'bænkpres' })).toMatch(/LIFTS matching/);
  });
  it('a lift not done in the stretch gives the nearest times, never zero', () => {
    expect(look(bench(), { what: 'training', words: 'bench press', from: '2026-10-07', to: '2026-10-19' })).toMatch(/not logged in this stretch\. Last time before it: Tuesday 2026-10-06 80 kg × 8\. Next time after it: Tuesday 2026-10-20/);
  });
  it('two bench variants: both come back, named', () => {
    const l = bench(); l.workout('2026-10-22', { 'incline-bench-press': [[60, 10]] });
    const s = look(l, { what: 'training', words: 'bench', from: '2026-10-01', to: '2026-10-31' });
    expect(s).toContain('90 kg × 2'); expect(s).toContain('60 kg × 10');
  });
  it('a lift they never logged says so and lists the ones they have', () => {
    const s = look(bench(), { what: 'training', words: 'deadlift' });
    expect(s).toMatch(/Nothing here matches "deadlift".*The lifts they have logged: .*Bench Press/);
  });
  it('sport by its Danish name; no workout is unknown, not missed', () => {
    const l = bench(); l.practice('2026-10-14', { durationSec: 5400, rounds: 6 });
    expect(look(l, { what: 'training', words: 'brydning' })).toMatch(/Wednesday 2026-10-14: Wrestling: 90 min, 6 rounds/);
    expect(look(l, { what: 'training', from: '2026-10-15', to: '2026-10-15' })).toMatch(/nothing logged. Whether they trained is unknown, not missed/);
  });
  it('sets nobody wrote down are not guessed', () => {
    const l = log(); l.workout('2026-12-01', { 'bench-press': 'blank' });
    expect(look(l, { what: 'training' })).toMatch(/sets not written down: Barbell Bench Press/);
  });
});

describe('how much was lifted, and how long on the mat', () => {
  // four weeks from Monday 23 November; the week before is only half in the stretch asked for
  const weeks = (units?: object) => {
    const l = new Log(TODAY); l.settings(units ? { units } : {});
    l.workout('2026-11-19', { 'bench-press': [[80, 10]] });
    ['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14'].forEach((mon, i) => {
      l.workout(mon, { 'bench-press': [[80, 5], [80, 5]], 'back-squat': [[100, 5 + i]] });
      l.practice(plus(mon, 1), { durationSec: 5400 }); if (i !== 2) l.practice(plus(mon, 3), { durationSec: 3600 });
    });
    l.workout('2026-12-21', { 'pull-up': [{ reps: 8 }] });
    return l;
  };
  it('in all, by week and on average, with the half week named', () => {
    const s = look(weeks(), { what: 'training', from: '2026-11-19', to: '' });
    expect(s).toContain('In all 6600 kg lifted (weight times reps, warm-ups too), and 1 set with no weight to count.');
    expect(s).toContain('Lifted, on average 1450 kg a week over the 4 whole weeks here that have any.');
    expect(s).toContain('Sport and cardio in all: Wrestling 540 min (7 times).');
    expect(s).toContain('Sport and cardio, on average 135 min a week over the 4 whole weeks');
    expect(s).toMatch(/Week from Monday 2026-11-16 \(only Thursday 2026-11-19 to Sunday 2026-11-22\): 1 workout, 800 kg lifted/);
    expect(s).toContain('Week from Monday 2026-12-07: 1 workout, 1500 kg lifted, sport or cardio: Wrestling 90 min');
    expect(s).toContain('Week from Monday 2026-12-21 (this week so far): 1 workout\n');
    expect(s).toMatch(/Day by day:\nThursday 2026-11-19/);
  });
  it('one sport: its own minutes; a muscle: no kilos, since they would count the whole workout; one lift: what was lifted in it', () => {
    expect(look(weeks(), { what: 'training', from: '2026-12-14', to: '', words: 'brydning' })).toContain('Wrestling 150 min (2 times)');
    expect(look(weeks(), { what: 'training', from: '2026-12-01', to: '', words: 'chest' })).not.toMatch(/kg lifted/);
    expect(look(weeks(), { what: 'training', from: '2026-12-01', to: '', words: 'bench press' })).toContain('4 working sets, 1600 kg lifted in them in all.');
  });
  it('in pounds for who counts in pounds', () => {
    expect(look(weeks({ weight: 'lb', distance: 'mi', length: 'in' }), { what: 'training', from: '2026-12-07', to: '2026-12-13' })).toContain('In all 3307 lb lifted');
  });
  it('the charts of both: week by week, the sport they name, and nothing drawn from one week', () => {
    const l = weeks(), o = { now: at(TODAY, '20:00'), tz: TZ };
    expect(buildChartData('volume-weeks', l.records, o)).toMatchObject({ title: 'Lifted per week', unit: 'kg', subtitle: 'average 1,320 kg in the weeks that are over', points: [{ label: '16/11', value: 800 }, { value: 1300 }, { value: 1400 }, { value: 1500 }, { value: 1600 }, { label: '21/12', value: 0, detail: '–' }] });
    expect(buildChartData('sport-weeks', l.records, { ...o, lang: 'da' })).toMatchObject({ title: 'Brydning pr. uge', unit: 'min', points: [{ value: 150 }, { value: 150 }, { value: 90 }, { value: 150 }, { value: 0 }] });
    l.practice('2026-12-08', { type: 'run', durationSec: 1800 }); l.practice('2026-12-15', { type: 'run', durationSec: 2400 });
    expect(buildChartData('sport-weeks', l.records, { ...o, question: 'how much did I run?' })?.points.map((p) => p.value)).toEqual([30, 40, 0]);
    const one = log(); one.workout('2026-12-15', { 'bench-press': [[80, 5]] });
    expect(buildChartData('volume-weeks', one.records, o)).toBeNull();
  });
});

describe('body, health, plan and talks', () => {
  it('weight over a stretch, and the nearest weigh-in when there is none', () => {
    const l = log(); l.weigh('2026-10-01', 82); l.weigh('2026-10-15', 82.6); l.weigh('2026-11-20', 83.4);
    expect(look(l, { what: 'body', from: '2026-10-01', to: '2026-11-30' })).toMatch(/First 82 kg.*last 83\.4 kg.*change \+1\.4 kg/);
    expect(look(l, { what: 'body', from: '2026-11-01', to: '2026-11-10' })).toMatch(/weight then is unknown\. Nearest: last before: 82\.6 kg on Thursday 2026-10-15; next after: 83\.4 kg/);
  });
  it('an odd weigh-in and half a night are named, not called missing', () => {
    const l = log();
    for (let i = 0; i < 10; i++) l.weigh(plus('2026-12-01', i), 82);
    l.weigh('2026-12-12', 28);
    expect(look(l, { what: 'body', from: '2026-12-12', to: '2026-12-12' })).toMatch(/only a weigh-in left out as odd \(28 kg on 2026-12-12\), so the weight then is unknown/);
  });
  it('a night known only by its times is at most that long: not in the average, never the longest', () => {
    const l = log();
    const night = (day: string, h: number, minutes?: number) => l.put({ kind: 'sleep', day, at: at(day, '08:00'), start: at(day, '08:00') - h * 3600_000, end: at(day, '08:00'), source: 'watch', ...(minutes ? { minutes } : {}) } as never);
    night('2026-12-10', 8, 420); night('2026-12-11', 8, 450); night('2026-12-12', 9, 480); night('2026-12-13', 10);
    const s = look(l, { what: 'health', from: '2026-12-10', to: '2026-12-13' });
    expect(s).toMatch(/Average: sleep 7 h 30 min \(3 measured nights\)/);
    expect(s).toMatch(/longest 8 h 00 min/);
    expect(s).toMatch(/2026-12-13: slept at most 10 h/);
  });
  it('a night from years back is found when asked for', () => {
    const l = log();
    l.put({ kind: 'sleep', day: '2022-01-10', at: at('2022-01-10', '07:00'), start: at('2022-01-09', '23:00'), end: at('2022-01-10', '07:00'), minutes: 450 } as never);
    expect(look(l, { what: 'health', from: '2022-01-10', to: '2022-01-10' })).toMatch(/slept 7 h 30 min/);
  });
  it('nights and steps, the unknown nights named as unknown', () => {
    const l = log();
    l.put({ kind: 'sleep', day: '2026-12-15', at: at('2026-12-15', '06:30'), start: at('2026-12-14', '23:00'), end: at('2026-12-15', '06:30'), minutes: 430 } as never);
    l.put({ kind: 'healthDay', day: '2026-12-15', at: at('2026-12-15'), steps: 9120, restHr: 52 } as never);
    const s = look(l, { what: 'health', from: '2026-12-14', to: '2026-12-16' });
    expect(s).toMatch(/1 night known of 2.*The rest are unknown/);
    expect(s).toMatch(/slept 7 h 10 min, 23:00 to 06:30; 9120 steps; resting heart rate 52/);
  });

  const said: Past[] = [
    { id: 'a', role: 'me', text: 'should I take creatine?', at: at('2026-11-03') }, { id: 'b', role: 'co', text: 'Yes, 3 to 5 g a day, any time.', at: at('2026-11-03') + 5000 },
    { id: 'c', role: 'me', text: 'my knee hurts when I squat', at: at('2026-11-04') }, { id: 'd', role: 'co', text: 'Swap to box squats this week.', at: at('2026-11-04') + 5000 },
  ];
  it('what was said about creatine: the question and its answer, dated, as what was said then', () => {
    const s = look(log(), { what: 'talks', words: 'what did you say about creatine' }, { talks: () => said });
    expect(s).toMatch(/not facts about now/);
    expect(s).toContain('Tuesday 2026-11-03, you said: "Yes, 3 to 5 g a day, any time."');
    expect(s).not.toContain('knee');
  });
  it('nothing said: it says so and never guesses', () => {
    expect(look(log(), { what: 'talks', words: 'ashwagandha' }, { talks: () => said })).toMatch(/nothing found \(the talks go back to Tuesday 2026-11-03\)\. Say you don't have it/);
  });
  it('a note they asked to have forgotten does not come back through an old talk', () => {
    const l = log();
    l.put({ kind: 'memory', text: 'Knee hurts when squatting', topic: 'health', scope: 'standing', validFrom: '2026-11-04', lastSeen: at('2026-11-04'), origin: 'said', deleted: { at: at(TODAY), by: 'x' } } as never);
    expect(look(l, { what: 'talks', words: 'knee' }, { talks: () => said })).not.toMatch(/knee hurts/);
    // nor through the longer answer behind one
    const longer: Past[] = [{ id: 'x', role: 'co', text: 'Warm up well.', more: 'Your knee hurts when squatting, so start light.', at: at('2026-11-05') }];
    expect(look(l, { what: 'talks', words: 'knee' }, { talks: () => longer })).toMatch(/nothing found/);
  });
});

describe('whatever the model asks', () => {
  it('dates turned round, one end only, a day that never was, a day to come, and rubbish all get an answer', () => {
    const l = log(); food(l, '2026-12-15', 'Skyr', 180);
    expect(look(l, { what: 'food', from: '2026-12-16', to: '2026-12-14' })).toContain('Skyr');
    expect(look(l, { what: 'food', from: '2026-12-15' })).toContain('Skyr');
    expect(look(l, { what: 'food', to: '2026-12-15' })).toContain('Skyr');
    expect(look(l, { from: '2026-02-31' })).toMatch(/not a day/);
    expect(look(l, { from: '2027-01-02', to: '2027-01-02' })).toMatch(/hasn't come yet/);
    for (const q of [null, 'x', 5, [], { what: 'food' }, { what: 'nonsense' }, { words: '  ' }, { words: '???' }]) expect(look(l, q)).toContain('Skyr');
  });
  it('always fits, says when it is a summary, and never loses the headline', () => {
    const l = log();
    for (let i = 0; i < 400; i++) { const d = plus(TODAY, -i); food(l, d, `Mad nummer ${i}`, 700); food(l, d, 'Kylling', 600); if (i % 3 === 0) l.workout(d, { 'bench-press': [[80, 8], [80, 8]], squat: [[100, 5]] }); l.weigh(d, 82); }
    for (const q of [{ from: '2025-12-01' }, { what: 'food' }, { what: 'training' }, { what: 'food', words: 'kylling' }, { what: 'training', words: 'bench' }]) {
      const s = look(l, q);
      expect(s.length).toBeLessThanOrEqual(LOOK_LIMITS.chars + 20);
      expect(s).toMatch(/A summary/);
    }
    expect(look(l, { what: 'food' })).toMatch(/food logged on 400 of 400 days/);
    expect(look(l, {}, {}, 1200).length).toBeLessThanOrEqual(1230);
  });
  it('gives the weekdays, so last Tuesday is never worked out', () => {
    expect(lookNote(TODAY)).toMatch(/Today is Tuesday 2026-12-22\..*Monday 2026-12-21.*Tuesday 2026-12-15.*Tuesday 2026-12-08/);
  });
  it('today is in FACTS already: a look at it says so, an older day does not', () => {
    const l = log(); food(l, TODAY, 'Skyr', 180); food(l, '2026-12-15', 'Skyr', 180);
    expect(look(l, { what: 'food', from: TODAY, to: TODAY })).toMatch(/^Today's food.*in FACTS too, each with its id[\s\S]*Skyr/);
    expect(look(l, { what: 'food', from: '2026-12-15', to: TODAY })).not.toMatch(/FACTS too/);
  });
  it('a refusal and the words it was asked with are no figures either', () => {
    const l = log(); food(l, '2026-12-15', 'Skyr', 180);
    expect(lookedKcal(look(l, { what: 'food', words: '860 kcal' }))).not.toContain(860);
    const no = look(l, { what: 'food', from: '913 kcal' });
    expect([...lookedNumbers(no), ...lookedKcal(no)]).toEqual([]);
  });
  it('dates and clock times are no figures', () => {
    expect(lookedNumbers('Tuesday 2026-12-15: 880 kcal, 23:00 to 06:30, 82.5 kg')).toEqual([880, 82.5]);
    // nor are the words it was asked with, and calories burned are no food
    const l = log(); food(l, '2026-12-15', 'Æble', 60);
    expect(lookedNumbers(look(l, { what: 'food', words: '137" 137' }))).not.toContain(137);
    expect(lookedKcal('880 kcal, 72 g protein; 860 kcal burned moving')).toEqual([880]);
  });
  it('the tool has no optional fields: with the reply\'s schema they made a grammar Claude refuses (22 Dec 2026)', () => {
    const s = LOOK_BACK_TOOL.input_schema as { properties: Record<string, { type: string }>; required: string[] };
    expect(s.required).toEqual(Object.keys(s.properties));
    expect(Object.values(s.properties).every((x) => x.type === 'string')).toBe(true);
  });
});

// ── through the send path ────────────────────────────────

const say = (s: string, actions: ModelReply['actions'] = []): ModelReply => ({ say: s, actions });
async function person() {
  const f = await fresh(); // Monday 2 November 2026
  const rec = (record: Record<string, unknown>) => ({ op: 'create' as const, record: record as unknown as NewRecord });
  await f.e.commit({ type: 'setup', label: 'setup', ops: [
    rec({ id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { protein: 160, kcal: 2800 } }),
    rec({ id: 'f1', kind: 'food', day: '2026-08-11', name: 'Lasagne', meal: 'dinner', dataSource: 'custom', portion: { amount: 400, unit: 'g' }, grams: 400, estimated: false, nutrients: { kcal: 1847, protein: 93 } }),
    rec({ id: 'f2', kind: 'food', day: '2026-08-12', name: 'Skyr', meal: 'dinner', dataSource: 'custom', portion: { amount: 400, unit: 'g' }, grams: 400, estimated: false, nutrients: { kcal: 1597, protein: 81 } }),
  ] });
  return f;
}
/** a model that looks things up first, then answers */
function looking(queries: unknown[][], replies: ModelReply[]) {
  const calls: { turns: { role: string; text: string }[]; tools?: TurnTools; found: string[] }[] = [];
  const ask: Ask = async (_m, req, _e, tools) => {
    const found = (queries.shift() ?? []).map((q) => tools!.look!.run(q));
    calls.push({ turns: req.turns, tools, found });
    return { reply: replies.shift()!, usd: 0.001, ms: 10 };
  };
  return { ask, calls };
}
const AUG = { what: 'food', from: '2026-08-11', to: '2026-08-11' };

describe('in an answer', () => {
  it('the Coach looks and uses the figure: no retry, nothing cut, kept with the answer', async () => {
    const f = await person(), m = looking([[AUG]], [say('You had lasagne for dinner: 1847 kcal and 93 g protein. That is all you logged that day.')]);
    const talk = newTalk();
    const r = await send(f.e, talk, 'what did I eat on 11 August?', { ask: m.ask, now: f.c.now(), tz: ETZ, lang: 'en' });
    if (!r.ok) throw new Error(r.error);
    expect(r.answer).toMatchObject({ retried: false, slips: [] });
    expect(r.answer.shown.text).toContain('1847 kcal');
    expect(r.answer.looked).toContain('Lasagne');
    expect(talk.convo[0].text).toBe('what did I eat on 11 August?');
    expect(talk.convo[0].looked).toContain('1847 kcal');
  });

  it('a figure it made up is asked again, and that time it may look', async () => {
    const f = await person(), m = looking([[], [AUG]], [say('You logged 2130 kcal that day.'), say('You logged 1847 kcal that day.')]), talk = newTalk();
    const r = await send(f.e, talk, 'how much did I eat on 11 August?', { ask: m.ask, now: f.c.now(), tz: ETZ, lang: 'en' });
    if (!r.ok) throw new Error(r.error);
    expect(r.answer).toMatchObject({ retried: true, fellBack: false });
    expect(r.answer.shown.text).toContain('1847 kcal');
    expect(talk.convo[0].looked).toContain('Lasagne');
  });

  it('rounding it and naming the difference between two days is fine; a made-up figure is still caught', () => {
    const ctx = { personText: 'which day did I eat more?', sheetNumbers: [2800], looked: { numbers: [1847, 1597, 93], kcal: [1847, 1597] } };
    const ids = (t: string) => findSlips(t, ctx).map((s) => s.id);
    expect(ids('You ate about 1,850 kcal on Tuesday.')).toEqual([]);
    expect(ids('Tuesday was 1847 kcal against 1597 kcal, so 250 kcal more.')).toEqual([]);
    expect(ids('You logged 2130 kcal on Tuesday.').length).toBe(1);
    expect(ids('You ate 1847 kcal and 93 g protein. You weighed 1754 kg.').length).toBe(1);
    expect(ids('You logged 97 g protein on Tuesday.').length).toBe(1);
  });

  it('a withheld average stays withheld, the calories of a day they asked about do not', () => {
    expect(quotesWithheld('You logged 540 kcal that Tuesday.', [520], [540])).toBe(false);
    expect(quotesWithheld('You average 520 kcal a day.', [520], [540])).toBe(true);
    expect(quotesWithheld('Du spiser 540 kcal om dagen.', [520], [540])).toBe(true);
  });

  it('the retry, the next question and More still have what was read; two questions later it is a line', async () => {
    const f = await person(), m = looking([[AUG], [], [], [], []], [say('You logged 4321 kcal that day.'), say('You logged 1847 kcal that day.'), say('Mostly the lasagne, 1847 kcal of it.'), say('That one meal gave 93 g protein.'), say('Sounds good.'), say('Rest well.')]);
    const talk = newTalk(), o = { ask: m.ask, now: f.c.now(), tz: ETZ, lang: 'en' as const };
    const r = await send(f.e, talk, 'how much did I eat on 11 August?', o);
    if (!r.ok) throw new Error(r.error);
    expect(r.answer.retried).toBe(true);
    expect(r.answer.shown.text).toContain('1847');
    expect(m.calls[1].turns.at(-1)!.text).toContain('1847 kcal');
    const next = await send(f.e, talk, 'what made it so high?', o);
    if (!next.ok) throw new Error(next.error);
    expect(next.answer.retried).toBe(false);
    expect(m.calls[2].turns.map((t) => t.text).join('\n')).toContain('Lasagne');
    const x = await more(talk, next.answer, o);
    expect(x.reply?.say).toContain('93 g');
    await send(f.e, talk, 'ok thanks for that', o);
    await send(f.e, talk, 'I feel weird today lol', o);
    expect(talk.convo.map((t) => t.looked ?? '').join('')).not.toContain('Lasagne');
  });

  it('is offered on every message without a search key, never to a guest', async () => {
    const f = await person(), m = looking([], [say('Sleep first.'), say('Hi! Start with two days a week.')]);
    await send(f.e, newTalk(), 'why am I so tired this week?', { ask: m.ask, now: f.c.now(), tz: ETZ, lang: 'en' });
    expect(m.calls[0].tools?.look?.note).toContain('Today is Monday 2026-11-02');
    expect(m.calls[0].tools?.search).toBeUndefined();
    await send(f.e, newTalk(), "I'm borrowing my brother's phone. What should I train?", { ask: m.ask, now: f.c.now(), tz: ETZ, lang: 'en' });
    expect(m.calls.at(-1)!.tools?.look).toBeUndefined();
  });

  it('looks at most so many times a message, and the same look twice adds nothing', async () => {
    const f = await person();
    let left: boolean[] = [], again = '';
    const ask: Ask = async (_m, _r, _e, tools) => {
      const l = tools!.look!;
      left = Array.from({ length: LOOK_LIMITS.looks + 1 }, (_, i) => { const x = l.left(); l.run({ ...AUG, to: `2026-08-1${i + 2}` }); return x; });
      again = l.run({ ...AUG, to: '2026-08-12' });
      return { reply: say('You had lasagne.'), usd: 0, ms: 1 };
    };
    await send(f.e, newTalk(), 'what did I eat in August?', { ask, now: f.c.now(), tz: ETZ, lang: 'en' });
    expect(again).toMatch(/already looked/);
    expect(left).toEqual([...Array(LOOK_LIMITS.looks).fill(true), false]);
  });
  it('a second look at today, or the same look again, ends the looking; today and then an older day does not', async () => {
    const run = async (...inputs: Record<string, string>[]) => {
      const f = await person(); let left = true;
      const ask: Ask = async (_m, r, _e, tools) => {
        const today = /Today is \w+ (\S+)\./.exec(tools!.look!.note)![1];
        for (const i of inputs) tools!.look!.run({ what: 'food', words: '', ...i, from: i.from ?? today, to: i.to ?? today });
        left = tools!.look!.left();
        return { reply: say('Okay.'), usd: 0, ms: r ? 1 : 0 };
      };
      await send(f.e, newTalk(), 'actually add 250 ml more, I had a second glass', { ask, now: f.c.now(), tz: ETZ, lang: 'en' });
      return left;
    };
    expect(await run({ words: 'water' })).toBe(true);
    expect(await run({ words: 'water' }, {})).toBe(false);
    expect(await run(AUG, AUG)).toBe(false);
    expect(await run({}, AUG)).toBe(true);
    expect(await run({}, { what: 'health' })).toBe(true);
  });

  it('the long talk keeps its turns: a look has its own bound', () => {
    const turns: CoachTurn[] = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'coach' : 'person', text: 'x'.repeat(1000), ...(i % 2 ? {} : { looked: 'y'.repeat(9000) }) }));
    const kept = recentConvo(turns);
    expect(kept).toHaveLength(12);
    expect(kept.filter((t) => (t.looked?.length ?? 0) > 200)).toHaveLength(1);
  });

  it('the prompt carries it as theirs, after their words', async () => {
    const f = await person(), m = looking([[AUG]], [say('You had lasagne.')]), talk = newTalk();
    const r = await send(f.e, talk, 'what did I eat on 11 August?', { ask: m.ask, now: f.c.now(), tz: ETZ, lang: 'en' });
    if (!r.ok) throw new Error(r.error);
    expect(coachRequest(r.answer.sheet, talk.convo).turns[0].text).toMatch(/^\[\w+ [\d-]+, \d\d:\d\d\] what did I eat on 11 August\?\n\n\(What you looked up[^\n]*\nFOOD/);
  });

  it('the chat gives its own old messages, without the question itself, and keeps what was read for a thumbs-down', async () => {
    const f = await person(), map = new Map<string, unknown>();
    map.set(CHAT_KEYS.msgs, [{ id: 'm1', role: 'me', text: 'should I take creatine?', at: f.c.now() - 86400_000 }, { id: 'm2', role: 'co', text: 'Yes, 5 g a day.', at: f.c.now() - 86400_000 + 1000 }, { id: 'm3', role: 'me', text: 'private creatine thing', at: f.c.now() - 5000, transient: true }]);
    const m = looking([[{ what: 'talks', words: 'creatine' }]], [say('I told you 5 g a day.')]);
    const chat = coachChat({ engine: () => f.e, kept: { get: (k, d) => (map.has(k) ? structuredClone(map.get(k)) as typeof d : d), put: (k, v) => { map.set(k, structuredClone(v)); } }, ask: m.ask, lang: () => 'en', tz: () => ETZ, now: f.c.now });
    chat.mine('what did you say about creatine?');
    const r = await chat.answer('what did you say about creatine?');
    if (!r.ok) throw new Error(r.error);
    expect(m.calls[0].found[0]).toContain('you said: "Yes, 5 g a day."');
    expect(m.calls[0].found[0]).not.toMatch(/what did you say|private/);
    expect(chat.msgs.at(-1)!.a?.lk).toContain('5 g a day');
  });
});

describe('the calls to Claude', () => {
  const json = (blocks: object[], stop = 'end_turn') => new Response(JSON.stringify({ stop_reason: stop, content: blocks, usage: { input_tokens: 10, output_tokens: 5 } }), { status: 200, headers: { 'content-type': 'application/json' } });
  const use = (name: string, input: object, id = 't1') => ({ type: 'tool_use', id, name, input });
  const answer = { type: 'text', text: JSON.stringify(say('Done.')) };
  const run = async (replies: Response[], turn: (n: { looks: unknown[]; searches: string[] }) => TurnTools) => {
    const bodies: { tools?: { name: string }[]; tool_choice?: object; messages: { role: string; content: unknown }[]; system: { text: string }[] }[] = [], n = { looks: [] as unknown[], searches: [] as string[] };
    const ask = claudeAsk(() => 'k', { lang: () => 'en', fetchFn: async (_u, init) => { bodies.push(JSON.parse(String(init!.body))); return replies.shift()!; } });
    const f = await person();
    const { buildFacts } = await import('../../src/coach/facts');
    const r = await ask('claude-sonnet-5-5', coachRequest(buildFacts(f.e.allRecords(), { now: f.c.now(), tz: ETZ }), [{ role: 'person', text: 'hi' }]), 'medium', turn(n));
    return { r, bodies, n };
  };
  const lookTool = (n: { looks: unknown[] }, max = 4): TurnTools['look'] => ({ tool: { name: 'look_back', description: 'd', input_schema: { type: 'object' } }, note: 'LOOK NOTE', run: (q) => { n.looks.push(q); return `found ${n.looks.length}`; }, left: () => n.looks.length < max });

  it('two looks at once, then one more: all inside his turn, then the answer', async () => {
    const { r, bodies, n } = await run([json([use('look_back', { a: 1 }), use('look_back', { a: 2 }, 't2')], 'tool_use'), json([use('look_back', { a: 3 })], 'tool_use'), json([answer])], (x) => ({ look: lookTool(x) }));
    expect(r.reply?.say).toBe('Done.');
    expect(n.looks).toEqual([{ a: 1 }, { a: 2 }, { a: 3 }]);
    expect(bodies[0].tools!.map((t) => t.name)).toEqual(['look_back']);
    expect(bodies[0].system.at(-1)!.text).toContain('LOOK NOTE');
    expect(bodies[2].messages).toHaveLength(1);
    const text = JSON.stringify(bodies[2].messages[0].content);
    for (const x of ['found 1', 'found 2', 'found 3']) expect(text).toContain(x);
  });
  it('a look and then a web search in one turn: both tools, the search as a tool round', async () => {
    const { r, bodies, n } = await run([json([use('look_back', {})], 'tool_use'), json([use('search', { query: 'creatine dose' })], 'tool_use'), json([answer])],
      (x) => ({ look: lookTool(x), search: { note: 'S', run: async (q) => { x.searches.push(q); return 'page'; }, left: () => x.searches.length < 2 } }));
    expect(r.reply?.say).toBe('Done.');
    expect(n.searches).toEqual(['creatine dose']);
    expect(bodies[0].tools!.map((t) => t.name)).toEqual(['look_back', 'search']);
    expect(bodies[2].messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
  });
  it('never loops: out of looks, the next call may only answer', async () => {
    const { bodies } = await run([json([use('look_back', {})], 'tool_use'), json([answer])], (x) => ({ look: lookTool(x, 1) }));
    expect(bodies[0].tool_choice).toBeUndefined();
    expect(bodies[1].tool_choice).toEqual({ type: 'none' });
    // the same change called again, or one the app doesn't know: the round after it may only answer (24 Dec, five rounds for one "yeah")
    const plan = (says: string): TurnTools['plan'] => ({ tools: [{ name: 'change_plan', description: 'd', input_schema: { type: 'object' } }], note: 'P', run: () => says, left: () => true });
    const again = await run([json([use('change_plan', { change: 'x' })], 'tool_use'), json([answer])], () => ({ plan: plan('NOTHING NEW: you prepared exactly that already.') }));
    expect(again.bodies[1].tool_choice).toEqual({ type: 'none' });
    const ready = await run([json([use('change_plan', { change: 'swap' })], 'tool_use'), json([answer])], () => ({ plan: plan('READY: Push: a → b.') }));
    expect(ready.bodies[1].tool_choice).toBeUndefined();
    expect(JSON.stringify(ready.bodies[1].messages)).toContain('done and counts');
    const spent = await run([json([use('search', { query: 'x' })], 'tool_use'), json([answer])], (x) => ({ look: lookTool(x), search: { note: 'S', run: async () => 'page', left: () => false } }));
    expect(spent.bodies[1].tool_choice).toEqual({ type: 'none' });
    const long = await run(Array.from({ length: 6 }, () => json([use('look_back', {})], 'tool_use')), (x) => ({ look: lookTool(x, 99) }));
    expect(long.bodies).toHaveLength(5);
    expect(long.bodies[4].tool_choice).toEqual({ type: 'none' });
    expect(long.r.error).toBeTruthy();
  });
  it('for the live voice: one round of looks and then the answer, none for words that only tell something', async () => {
    const one = await run([json([use('look_back', {}), use('look_back', { what: 'talks' }, 't2')], 'tool_use'), json([answer])], (x) => ({ quick: 'one', look: lookTool(x) }));
    expect(one.n.looks).toHaveLength(2);
    expect(one.bodies.map((b) => b.tool_choice)).toEqual([undefined, { type: 'none' }]);
    const none = await run([json([answer])], (x) => ({ quick: 'none', look: lookTool(x) }));
    expect(none.bodies.map((b) => b.tool_choice)).toEqual([{ type: 'none' }]);
    // stand-ins first and then the change: a change to the plan keeps its steps
    const plan = await run([json([use('change_plan', { change: 'swap' })], 'tool_use'), json([answer])], () => ({ quick: 'one', plan: { tools: [{ name: 'change_plan', description: 'd', input_schema: { type: 'object' } }], note: 'P', run: () => 'Which one? a or b', left: () => true } }));
    expect(plan.bodies[1].tool_choice).toBeUndefined();
  });
});

describe('what GPT found in its second read (22 Dec)', () => {
  it('weeks over more than one month carry the months too', () => {
    const l = log(); for (let d = '2026-10-01'; d <= '2026-11-30'; d = plus(d, 1)) food(l, d, 'Mad', d < '2026-11-01' ? 2000 : 2400, d < '2026-11-01' ? 140 : 160);
    const s = look(l, { what: 'food', from: '2026-10-01', to: '2026-11-30' });
    expect(s).toMatch(/Week from[\s\S]*By month:\nOctober 2026: .*140 g protein[\s\S]*November 2026: .*160 g protein/);
  });
  const session = (l: Log, id: string, day: string, name: string, state = 'finished') => {
    l.put({ id, kind: 'session', day, at: at(day), name, state, events: [], pausedMs: 0, startedAt: at(day), ...(state === 'finished' ? { endedAt: at(day) + 3600_000 } : {}) } as never);
    l.put({ id: `${id}x`, kind: 'slot', day, at: at(day), sessionId: id, exerciseId: 'bench-press', order: 0 } as never);
    l.put({ id: `${id}s`, kind: 'set', day, at: at(day), sessionId: id, slotId: `${id}x`, order: 0, type: 'working', done: { kg: 80, reps: 5, at: at(day) } } as never);
  };
  it('a look for one routine never says the other days have nothing', () => {
    const l = log(); session(l, 'a', '2026-12-14', 'Push'); session(l, 'b', '2026-12-15', 'Pull');
    const s = look(l, { what: 'training', from: '2026-12-14', to: '2026-12-15', words: 'Push' });
    expect(s).toMatch(/Only what matches is counted here/);
    expect(s).not.toMatch(/nothing is logged/);
  });
  it('a workout never finished is named, not counted, and not "nothing logged"', () => {
    const l = log(); session(l, 'a', '2026-12-21', 'Push', 'active');
    expect(look(l, { what: 'training', from: '2026-12-21', to: '2026-12-21' })).toMatch(/nothing finished[\s\S]*Not finished, so not counted: Push on Monday 2026-12-21, 1 set logged/);
    session(l, 'b', '2026-12-14', 'Pull');
    expect(look(l, { what: 'training', from: '2026-12-14', to: '2026-12-21' })).toMatch(/1 workout and[\s\S]*Not finished, so not counted: Push/);
  });
  it('a plan asked about up to a day is the weeks before that day, not the year 2000', () => {
    expect(look(log(), { what: 'plan', to: '2026-09-30' })).toMatch(/PLAN, \w+ 2026-08-20 to \w+ 2026-09-30\./);
  });
  it('the first night of the log is the real first one, whatever stretch is asked for', () => {
    const l = log();
    for (const day of ['2026-05-10', '2026-06-10']) l.put({ kind: 'sleep', day, at: at(day, '07:00'), start: at(plus(day, -1), '23:00'), end: at(day, '07:00'), minutes: 460, source: 'watch' } as never);
    expect(look(l, { what: 'health', from: '2026-06-01', to: '2026-06-30' })).not.toMatch(/starts on/);
  });
  it('two brands of the same food are two foods', () => {
    const l = log();
    for (let i = 1; i <= 7; i++) food(l, plus(TODAY, -i), 'Skyr', i === 1 ? 300 : 180, 10, { brand: i === 1 ? 'B' : 'A' });
    const often = /Logged most often.*/.exec(look(l, { what: 'food', from: '2026-12-10' }))![0];
    expect(often).toMatch(/6 times Skyr.*180 kcal/);
    expect(often).not.toMatch(/300 kcal/);
  });
  it('a short forgotten note, and what it said before, stay forgotten', () => {
    const l = log();
    l.put({ kind: 'memory', text: 'I am bi', was: [{ text: 'I am on it', at: at('2026-11-01') }], topic: 'about', scope: 'standing', validFrom: '2026-11-04', lastSeen: at('2026-11-04'), origin: 'said', deleted: { at: at(TODAY), by: 'x' } } as never);
    const talks = () => [{ id: '1', role: 'me' as const, text: 'By the way, I am bi.', at: at('2026-11-04') }, { id: '2', role: 'me' as const, text: 'And I am on it!', at: at('2026-11-04') }, { id: '3', role: 'me' as const, text: 'What about legs?', at: at('2026-12-04') }];
    const s = look(l, { what: 'talks' }, { talks });
    expect(s).toContain('What about legs?');
    expect(s).not.toMatch(/am bi|on it/);
  });
  it('"you averaged" is an average too, and a heart rate never backs a weight', () => {
    expect(quotesWithheld('You averaged 860 kcal.', [860], [860])).toBe(true);
    const slips = (say: string, numbers: number[]) => findSlips(say, { personText: 'how am I doing?', sheetNumbers: [], looked: { numbers, kcal: [] } }).map((x) => x.id);
    expect(slips('You weigh 110 kg against 80 bpm, so you lost 30 kg.', [110, 80])).toContain('invented-number');
  });
});
