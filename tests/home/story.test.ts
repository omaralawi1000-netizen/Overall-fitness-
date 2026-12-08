import { describe, expect, it } from 'vitest';
import { home, type Facts, type Home, type Lang } from '../../src/home/story';

// Times are minutes from a Monday 00:00. Thursday = day 3.
const T = (d: number, h: number, m = 0) => d * 1440 + h * 60 + m;
const THU = 3;
const FRI = 4;

const breakfast = { slot: 'breakfast' as const, at: 6 * 60 + 45, timesIn14Days: 12,
  meal: { name: { en: 'Skyr bowl', da: 'Skyrskål' }, portion: { en: '1 bowl', da: '1 skål' }, protein: 35 } };
const lunch = { slot: 'lunch' as const, at: 12 * 60, timesIn14Days: 9,
  meal: { name: { en: 'Chicken wrap', da: 'Kyllingewrap' }, portion: { en: '2 wraps', da: '2 wraps' }, protein: 40 } };
const dinner = { slot: 'dinner' as const, at: 19 * 60 + 30, confirmed: true, timesIn14Days: 3,
  meal: { name: { en: 'Rice and beef', da: 'Ris og oksekød' }, portion: { en: '1 plate', da: '1 tallerken' }, protein: 45 } };
const skyr = { name: { en: 'Skyr', da: 'Skyr' }, portion: { en: '1 cup', da: '1 bæger' }, protein: 33 };

const pull = (d: number, extra: Partial<Facts['sessions'][number]> = {}) => ({
  id: `pull-${d}`, name: { en: 'Pull', da: 'Pull' }, at: T(d, 15, 20), minutes: 55, exercises: 5,
  key: { lift: { en: 'Rows', da: 'Roning' }, kg: 64, reps: 8, why: { en: 'Rows had reps to spare | last week.', da: 'Roning havde reps til overs | i sidste uge.' } },
  ...extra,
});

/** A normal Thursday: work 07:00-14:30, Pull 15:20, bed 23:30, alarm 06:30, work again Friday at 07:00. */
function thursday(now: number, over: Partial<Facts> = {}): Facts {
  return {
    now, dataDays: 40,
    fixed: [
      { start: T(THU, 7), end: T(THU, 14, 30), label: { en: 'Work', da: 'Arbejde' } },
      { start: T(FRI, 7), end: T(FRI, 14, 30), label: { en: 'Work', da: 'Arbejde' } },
    ],
    sessions: [pull(THU), { ...pull(FRI + 1), id: 'legs', name: { en: 'Legs', da: 'Ben' }, at: T(FRI + 1, 11) }],
    food: { proteinGoal: 160, proteinLogged: 0, usual: [breakfast, lunch, dinner], extras: [skyr], logged: [], answered: [] },
    sleep: { lastWake: T(THU, 6, 20), bedtime: T(THU, 23, 30), lastNightMin: 7 * 60 + 25, usualMin: 7 * 60 + 20, nights: 30, alarmAt: T(FRI, 6, 30) },
    seen: {}, visit: 'v1',
    ...over,
  };
}

/** Display lines: a sentence or a " | " break starts a new line. */
const display = (line?: string) => (line ? line.split(/ \| |(?<=[.?!])(?<!kl\.) (?=\S)/) : []);

function check(h: Home) {
  const ls = display(h.line);
  expect(ls.length, `too many lines: ${h.line}`).toBeLessThanOrEqual(2);
  for (const x of ls) expect(x.length, `line too long: ${x}`).toBeLessThanOrEqual(44);
  if (h.num) expect(h.num.label.length, `label too long: ${h.num.label}`).toBeLessThanOrEqual(36);
  if (h.pill) expect(h.pill.title.length).toBeLessThanOrEqual(28);
  // At least one useful slot (rule: the home is never empty while the day has something).
  if (h.story !== 'empty') expect(Boolean(h.line || h.num || h.pill)).toBe(true);
  return h;
}
/** The app keeps numbers and units together with no-break spaces; tests compare plain text. */
const plain = (h: Home): Home => JSON.parse(JSON.stringify(h).replace(/\u00a0/g, ' '));
const both = (f: Facts) => { check(home(f, 'da')); return plain(check(home(f, 'en' as Lang))); };
const flat = (s?: string) => s?.replace(/ \| /g, ' ');

describe('a normal Thursday, replayed', () => {
  it('06:40 morning: work and training times, breakfast pill', () => {
    const h = both(thursday(T(THU, 6, 40)));
    expect(h.story).toBe('morning');
    expect(h.line).toBe('Work in 20 min. Pull at 15:20.');
    expect(h.num).toBeUndefined(); // slept as usual: no sleep number
    expect(h.pill).toMatchObject({ title: 'Skyr bowl', button: 'Log', detail: '1 bowl · 35 g protein' });
  });

  it('12:05 lunch window: lunch pill with why now', () => {
    const h = both(thursday(T(THU, 12, 5), { food: { ...thursday(0).food, proteinLogged: 35, logged: ['breakfast'] } }));
    expect(h.story).toBe('mealNow');
    expect(flat(h.line)).toBe('Pull is in 3 hours. Good time for lunch.');
    expect(h.pill?.title).toBe('Chicken wrap');
  });

  it('13:30 at work: nothing about training yet (busy guard)', () => {
    const h = both(thursday(T(THU, 13, 30), { food: { ...thursday(0).food, proteinLogged: 75, logged: ['breakfast', 'lunch'] } }));
    expect(h.story).not.toBe('before');
  });

  it('14:40 after work: the target and Start', () => {
    const h = both(thursday(T(THU, 14, 40), { food: { ...thursday(0).food, proteinLogged: 75, logged: ['breakfast', 'lunch'] } }));
    expect(h.story).toBe('before');
    expect(flat(h.line)).toBe('Rows had reps to spare last week.');
    expect(h.num).toMatchObject({ value: '64', unit: 'kg', label: 'rows · target for 8 reps', tab: 'train' });
    expect(h.pill).toMatchObject({ title: 'Pull', detail: '5 exercises · 55 min', button: 'Start' });
  });

  it('15:20 start window: same story, Start is the action', () => {
    const h = both(thursday(T(THU, 15, 20), { food: { ...thursday(0).food, proteinLogged: 75, logged: ['breakfast', 'lunch'] } }));
    expect(h.story).toBe('start');
    expect(h.pill?.action).toBe('start');
  });

  it('15:46 running, resting: rest time, next set, Skip (never an ambiguous Done)', () => {
    const h = both(thursday(T(THU, 15, 46), { running: { id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, phase: 'rest', restLeftS: 72, lastActivity: T(THU, 15, 45),
      next: { lift: { en: 'Rows', da: 'Roning' }, kg: 64, reps: 8, set: 3, of: 4 } } }));
    expect(h.story).toBe('running');
    expect(h.line).toBeUndefined();
    expect(h.num).toBeUndefined();
    expect(h.pill).toMatchObject({ title: 'Rest 1:12', detail: 'Next: Rows · 64 kg × 8', button: 'Skip', action: 'skip' });
  });

  it('15:48 running, working: the set and Done', () => {
    const h = both(thursday(T(THU, 15, 48), { running: { id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, phase: 'work', lastActivity: T(THU, 15, 47),
      next: { lift: { en: 'Rows', da: 'Roning' }, kg: 64, reps: 8, set: 3, of: 4 } } }));
    expect(h.pill).toMatchObject({ title: 'Rows · 64 kg × 8', detail: 'Set 3 of 4', button: 'Done' });
    expect(h.pill?.writes).toContain('logs set 3');
  });

  const afterPull = (now: number, seen: Record<string, string> = {}, visit = 'v1') => thursday(now, {
    sessions: [pull(THU, { done: true })], seen, visit,
    finished: { id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, endedAt: T(THU, 16, 20), newPlace: 'City Bay',
      key: { lift: { en: 'Rows', da: 'Roning' }, kg: 66, reps: 8, targetKg: 64 } },
    food: { ...thursday(0).food, proteinLogged: 75, logged: ['breakfast', 'lunch'] },
  });

  it('16:25 just trained: where it took him and how the key lift went', () => {
    const h = both(afterPull(T(THU, 16, 25)));
    expect(h.story).toBe('trained');
    expect(h.line).toBe('You made it to City Bay.');
    expect(h.num).toMatchObject({ value: '66', unit: 'kg', label: 'rows · 8 reps, target 64 kg' });
    expect(h.seenKey).toBe('result:pull-3');
  });

  it('the result shows once: a later visit does not repeat it', () => {
    const h = both(afterPull(T(THU, 16, 40), { 'result:pull-3': 'v1' }, 'v2'));
    expect(h.story).not.toBe('trained');
  });

  it('19:40 on track: dinner closes the goal, no number', () => {
    const h = both(thursday(T(THU, 19, 40), { sessions: [pull(THU, { done: true })],
      food: { ...thursday(0).food, proteinLogged: 120, logged: ['breakfast', 'lunch'] } }));
    expect(h.story).toBe('mealNow');
    expect(flat(h.line)).toBe('This dinner gets you to your protein goal.');
    expect(h.num).toBeUndefined();
    expect(h.pill?.title).toBe('Rice and beef');
  });

  const evening = (now: number, seen: Record<string, string> = {}, visit = 'v1') => thursday(now, {
    sessions: [pull(THU, { done: true })], seen, visit,
    food: { ...thursday(0).food, proteinLogged: 165, logged: ['breakfast', 'lunch', 'dinner'] },
  });

  it('22:40 the day closes: bed, why, and the day total once', () => {
    const h = both(evening(T(THU, 22, 40)));
    expect(h.story).toBe('closed');
    expect(h.line).toBe('Bed by 23:30. Work at 07:00.');
    expect(h.num).toMatchObject({ value: '165', unit: 'g', label: 'protein today · goal 160 g' });
    expect(h.pill).toBeUndefined();
  });

  it('22:50 on a second visit: the total is not repeated, the line stays', () => {
    const h = both(evening(T(THU, 22, 50), { [`close:${THU}`]: 'v1' }, 'v2'));
    expect(h).toMatchObject({ story: 'bedtime', line: 'Bed by 23:30. Work at 07:00.' });
    expect(h.num).toBeUndefined();
  });

  it('the same visit keeps what it showed (no flicker while he looks)', () => {
    const h = both(evening(T(THU, 22, 45), { [`close:${THU}`]: 'v1' }, 'v1'));
    expect(h.story).toBe('closed');
  });

  it('00:40 still up: tomorrow’s first thing and time to the alarm', () => {
    const h = both(evening(T(FRI, 0, 40)));
    expect(h.story).toBe('asleep');
    expect(h.line).toBe('Work at 07:00.');
    expect(h.num).toMatchObject({ value: '5 h 50', label: 'until your alarm · 06:30', tab: 'health' });
    expect(plain(home(evening(T(FRI, 0, 40)), 'da')).num?.value).toBe('5 t 50');
  });

  it('after midnight with no alarm set: still one useful thing', () => {
    const f = evening(T(FRI, 0, 40));
    f.sleep = { ...f.sleep, alarmAt: undefined };
    const h = both(f);
    expect(h.line).toBe('Work at 07:00.');
    expect(h.num).toBeUndefined();
  });
});

describe('when the day goes differently', () => {
  it('lunch never logged: asks, never counts it as zero', () => {
    const h = both(thursday(T(THU, 13, 10), { food: { ...thursday(0).food, proteinLogged: 35, logged: ['breakfast'] } }));
    expect(h.story).toBe('mealMissed');
    expect(h.line).toBe('Did you eat lunch? Pull is at 15:20.');
    expect(h.num).toBeUndefined();
    expect(h.pill?.title).toBe('Chicken wrap');
  });

  it('answered "skipped": the question is gone', () => {
    const h = both(thursday(T(THU, 13, 10), { food: { ...thursday(0).food, proteinLogged: 35, logged: ['breakfast'], answered: ['lunch'] } }));
    expect(h.story).not.toBe('mealMissed');
  });

  it('the session start window beats a meal prompt', () => {
    const h = both(thursday(T(THU, 15, 10), { food: { ...thursday(0).food, proteinLogged: 35, logged: ['breakfast'] } }));
    expect(h.story).toBe('start');
  });

  it('workout left open 45+ min: paused, Open (no Done on a stale set)', () => {
    const h = both(thursday(T(THU, 16, 50), { running: { id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, phase: 'work', lastActivity: T(THU, 16, 0),
      next: { lift: { en: 'Rows', da: 'Roning' }, kg: 64, reps: 8, set: 3, of: 4 } } }));
    expect(h.pill).toMatchObject({ title: 'Pull is paused', detail: 'Last set 50 min ago', button: 'Open', action: 'open' });
  });

  it('dinner never logged: asks, then lets it go at bedtime with no "left" number', () => {
    const f = thursday(T(THU, 21, 0), { sessions: [pull(THU, { done: true })], food: { ...thursday(0).food, proteinLogged: 75, logged: ['breakfast', 'lunch'] } });
    const h = both(f);
    expect(h.story).toBe('mealMissed');
    expect(h.line).toBe('Did you eat dinner?');
    expect(h.num).toBeUndefined();
    const bed = both({ ...f, now: T(THU, 22, 40) });
    expect(bed).toMatchObject({ story: 'bedtime', line: 'Bed by 23:30. Work at 07:00.' });
    expect(bed.num).toBeUndefined(); // no total for a day with a gap in it
    const late = both({ ...f, now: T(THU, 23, 40) });
    expect(late.story).toBe('asleep');
    expect(late.pill).toBeUndefined();
  });

  it('behind: the number is what is left, the pill only when a portion closes the gap', () => {
    const f = thursday(T(THU, 19, 0), { sessions: [pull(THU, { done: true })],
      food: { ...thursday(0).food, proteinLogged: 83, logged: ['breakfast', 'lunch'] } });
    const h = both(f);
    expect(h.story).toBe('behind');
    expect(flat(h.line)).toBe('Dinner and a skyr get you there.');
    expect(h.num).toMatchObject({ value: '77', unit: 'g', label: 'protein left · goal 160 g' });
    expect(h.pill?.title).toBe('Rice and beef');
    const far = both({ ...f, food: { ...f.food, proteinLogged: 40 } });
    expect(flat(far.line)).toBe('Dinner still leaves you 75 g short.');
    expect(far.num?.value).toBe('120');
    const fNone: Facts = { ...f, now: T(THU, 21, 0), food: { ...f.food, proteinLogged: 100, logged: ['breakfast', 'lunch', 'dinner'] } };
    const none = both(fNone);
    expect(none.line).toBe('Today ends 60 g short.');
    expect(none.pill).toBeUndefined();
    const close = both({ ...fNone, food: { ...fNone.food, proteinLogged: 127 } });
    expect(close.line).toBe('A skyr gets you there.');
    expect(close.pill).toMatchObject({ title: 'Skyr', detail: '1 cup · 33 g protein' });

  });

  it('short night with a plan change: only the change, sleep number with the usual', () => {
    const f = thursday(T(THU, 6, 40), {
      sessions: [pull(THU, { change: { en: 'Pull drops its last set today.', da: 'Pull dropper sidste sæt i dag.' } })],
      sleep: { ...thursday(0).sleep, lastNightMin: 5 * 60 + 10 },
    });
    const h = both(f);
    expect(h.line).toBe('Pull drops its last set today.');
    expect(h.num).toMatchObject({ value: '5 h 10', label: 'sleep last night · usual 7 h 20', tab: 'health' });
  });

  it('rest day, nothing planned: says so and points at the next session', () => {
    const f = thursday(T(FRI, 10, 0), { fixed: [], sessions: [{ ...pull(FRI + 1), id: 'legs', name: { en: 'Legs', da: 'Ben' }, at: T(FRI + 1, 11) }],
      sleep: { ...thursday(0).sleep, lastWake: T(FRI, 9, 0), bedtime: T(FRI, 23, 30) },
      food: { ...thursday(0).food, usual: [], proteinLogged: 0 } });
    const h = both(f);
    expect(h.story).toBe('morning');
    expect(h.line).toBe('Rest day.');
    const later = both({ ...f, now: T(FRI, 13, 0) });
    expect(later).toMatchObject({ story: 'quiet', line: 'Rest day. Legs tomorrow at 11:00.' });
  });

  it('nothing known at all: asks once, then leaves the place alone', () => {
    const f = thursday(T(FRI, 13, 0), { fixed: [], sessions: [], food: { ...thursday(0).food, usual: [] },
      sleep: { bedtime: T(FRI, 23, 30) } });
    const h = both(f);
    expect(h).toMatchObject({ story: 'quiet', line: 'Anything planned today?', seenKey: `ask:${FRI}` });
    expect(home({ ...f, seen: { [`ask:${FRI}`]: 'v1' }, visit: 'v2' }).story).toBe('empty');
  });

  it('missed session: still open before 21:00, let go after', () => {
    const f = thursday(T(THU, 18, 0), { food: { ...thursday(0).food, proteinLogged: 120, logged: ['breakfast', 'lunch'] } });
    expect(both(f)).toMatchObject({ story: 'missed', line: 'Pull is still open today.' });
    const late = both({ ...f, now: T(THU, 21, 10), food: { ...f.food, logged: ['breakfast', 'lunch', 'dinner'], proteinLogged: 165 } });
    expect(late).toMatchObject({ story: 'missed', line: "Pull didn't happen today." });
    expect(late.pill).toBeUndefined();
  });

  it('first open ever', () => {
    const h = both(thursday(T(THU, 9, 0), { dataDays: 0 }));
    expect(h).toMatchObject({ story: 'first', line: 'What did you eat | or train today?' });
  });

  it('a lunch seen only twice is not "usual": no one-tap guess', () => {
    const f = thursday(T(THU, 12, 5), { food: { ...thursday(0).food, usual: [breakfast, { ...lunch, timesIn14Days: 2 }, dinner], proteinLogged: 35, logged: ['breakfast'] } });
    expect(both(f).pill?.title).not.toBe('Chicken wrap');
  });
});
