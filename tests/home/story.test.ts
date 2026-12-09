import { describe, expect, it } from 'vitest';
import { home, type Facts, type Home, type Lang } from '../../src/home/story';

// Times are minutes from a Monday 00:00. Thursday = day 3.
const T = (d: number, h: number, m = 0) => d * 1440 + h * 60 + m;
const THU = 3;
const FRI = 4;

const breakfast = { slot: 'breakfast' as const, at: 6 * 60 + 45, timesIn14Days: 12,
  meal: { name: { en: 'Skyr bowl', da: 'Skyrskål' }, portion: { en: '1 bowl', da: '1 skål' }, protein: 38 } };
const lunch = { slot: 'lunch' as const, at: 12 * 60, timesIn14Days: 9,
  meal: { name: { en: 'Chicken wrap', da: 'Kyllingewrap' }, portion: { en: '1 wrap', da: '1 wrap' }, protein: 42 } };
const dinner = { slot: 'dinner' as const, at: 19 * 60 + 30, confirmed: true, timesIn14Days: 3,
  meal: { name: { en: 'Chicken and rice', da: 'Kylling og ris' }, portion: { en: '350 g', da: '350 g' }, protein: 45 } };
const skyr = { name: { en: 'Skyr', da: 'Skyr' }, portion: { en: '1 cup', da: '1 bæger' }, protein: 33 };

const pull = (d: number, extra: Partial<Facts['sessions'][number]> = {}) => ({
  id: `pull-${d}`, name: { en: 'Pull', da: 'Pull' }, at: T(d, 15, 20), minutes: 55, exercises: 5,
  key: { lift: { en: 'Rows', da: 'Roning' }, kg: 64, reps: 8, why: { en: 'You had reps left | on rows last week.', da: 'Du havde reps tilbage | på roning i sidste uge.' } },
  ...extra,
});

/** A normal Thursday: work 07:00-14:30, Pull 15:20, bed 23:30, alarm 06:30, work again Friday at 07:00. */
function thursday(now: number, over: Partial<Facts> = {}): Facts {
  return {
    now, dataDays: 40,
    fixed: [
      { start: T(THU, 7), end: T(THU, 14, 30), label: { en: 'Work', da: 'Arbejde' }, busy: true },
      { start: T(FRI, 7), end: T(FRI, 14, 30), label: { en: 'Work', da: 'Arbejde' }, busy: true },
    ],
    sessions: [pull(THU), { ...pull(FRI + 1), id: 'legs', name: { en: 'Legs', da: 'Ben' }, at: T(FRI + 1, 11) }],
    food: { proteinGoal: 160, proteinLogged: 0, usual: [breakfast, lunch, dinner], extras: [skyr], logged: [], skipped: [], unknown: [] },
    sleep: { lastWake: T(THU, 6, 20), bedtime: T(THU, 23, 30), lastNightMin: 7 * 60 + 25, usualMin: 7 * 60 + 20, nights: 30, alarm: { at: T(FRI, 6, 30), inMin: T(FRI, 6, 30) - now } },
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
    expect(h.pill).toMatchObject({ title: 'Skyr bowl', button: 'Log', detail: '1 bowl · 38 g protein' });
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
    expect(flat(h.line)).toBe('You had reps left on rows last week.');
    expect(h.num).toMatchObject({ value: '64', unit: 'kg', label: 'rows · target for 8 reps', tab: 'train' });
    expect(h.pill).toMatchObject({ title: 'Pull', detail: '5 exercises · 55 min', button: 'Start' });
  });

  it('15:20 start window: same story, Start is the action', () => {
    const h = both(thursday(T(THU, 15, 20), { food: { ...thursday(0).food, proteinLogged: 75, logged: ['breakfast', 'lunch'] } }));
    expect(h.story).toBe('start');
    expect(h.pill?.cmd).toEqual({ kind: 'start', sessionId: 'pull-3' });
  });

  it('15:46 running, resting: rest time, next set, Skip (never an ambiguous Done)', () => {
    const h = both(thursday(T(THU, 15, 46), { running: { id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, phase: 'rest', restLeftS: 72, restAfterSetId: 'rows-2', idleMin: 1, elapsedMin: 26,
      next: { setId: 'rows-3', lift: { en: 'Rows', da: 'Roning' }, kg: 64, reps: 8, set: 3, of: 4 } } }));
    expect(h.story).toBe('running');
    expect(h.line).toBeUndefined();
    expect(h.num).toBeUndefined();
    expect(h.pill).toMatchObject({ title: 'Rest 1:12', detail: 'Next: Rows · 64 kg × 8', button: 'Skip', cmd: { kind: 'skipRest', workoutId: 'pull-3', afterSetId: 'rows-2' } });
  });

  it('15:48 running, working: the set and Done', () => {
    const h = both(thursday(T(THU, 15, 48), { running: { id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, phase: 'work', idleMin: 1, elapsedMin: 28,
      next: { setId: 'rows-3', lift: { en: 'Rows', da: 'Roning' }, kg: 64, reps: 8, set: 3, of: 4 } } }));
    expect(h.pill).toMatchObject({ title: 'Rows · 64 kg × 8', detail: 'Set 3 of 4', button: 'Done' });
    expect(h.pill?.cmd).toEqual({ kind: 'doneSet', workoutId: 'pull-3', setId: 'rows-3', set: 3, lift: 'Rows', kg: 64, reps: 8 });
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
    expect(h.pill?.title).toBe('Chicken and rice');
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
    f.sleep = { ...f.sleep, alarm: undefined };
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
    const h = both(thursday(T(THU, 13, 10), { food: { ...thursday(0).food, proteinLogged: 35, logged: ['breakfast'], skipped: ['lunch'] } }));
    expect(h.story).not.toBe('mealMissed');
  });

  it('the session start window beats a meal prompt', () => {
    const h = both(thursday(T(THU, 15, 10), { food: { ...thursday(0).food, proteinLogged: 35, logged: ['breakfast'] } }));
    expect(h.story).toBe('start');
  });

  it('workout left open 45+ min: paused, Open (no Done on a stale set)', () => {
    const h = both(thursday(T(THU, 16, 50), { running: { id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, phase: 'work', idleMin: 50, elapsedMin: 90,
      next: { setId: 'rows-3', lift: { en: 'Rows', da: 'Roning' }, kg: 64, reps: 8, set: 3, of: 4 } } }));
    expect(h.pill).toMatchObject({ title: 'Pull is paused', detail: 'Last set 50 min ago', button: 'Open', cmd: { kind: 'open', workoutId: 'pull-3' } });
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

  it('behind: the number is what is left now, the pill only when it is due or closes the gap', () => {
    const f = thursday(T(THU, 19, 0), { sessions: [pull(THU, { done: true })],
      food: { ...thursday(0).food, proteinLogged: 83, logged: ['breakfast', 'lunch'] } });
    const h = both(f);
    expect(h.story).toBe('behind');
    expect(flat(h.line)).toBe('Dinner and a skyr get you there.');
    expect(h.num).toMatchObject({ value: '77', unit: 'g', label: 'protein left · goal 160 g' });
    expect(h.pill?.title).toBe('Chicken and rice');
    // Nothing closes it: said once, with dinner to log, then the evening goes on.
    const far: Facts = { ...f, food: { ...f.food, proteinLogged: 40 } };
    const once = both(far);
    expect(flat(once.line)).toBe("Dinner alone won't close it today.");
    expect(once).toMatchObject({ num: { value: '120' }, seenKey: `behind:${THU}` });
    expect(once.pill?.title).toBe('Chicken and rice');
    expect(both({ ...far, seen: { [`behind:${THU}`]: 'v1' }, visit: 'v2' }).story).toBe('mealNow');
    // After dinner: a skyr closes 27 g; nothing closes 60 g.
    const after: Facts = { ...f, now: T(THU, 21, 0), food: { ...f.food, proteinLogged: 133, logged: ['breakfast', 'lunch', 'dinner'] } };
    expect(both(after)).toMatchObject({ line: 'A skyr gets you there.', pill: { title: 'Skyr', detail: '1 cup · 33 g protein' } });
    const none = both({ ...after, food: { ...after.food, proteinLogged: 100 } });
    expect(none.line).toBeUndefined();
    expect(none.num?.value).toBe('60');
    expect(none.pill).toBeUndefined();
  });

  it('a gap of exactly 5 g counts as behind', () => {
    const f = thursday(T(THU, 19, 0), { sessions: [pull(THU, { done: true })], food: { ...thursday(0).food, proteinLogged: 110, logged: ['breakfast', 'lunch'] } });
    expect(both(f).story).toBe('behind');
  });

  it('a meal eaten with an unknown amount settles it, but no gap or total is claimed', () => {
    const f = thursday(T(THU, 19, 0), { sessions: [pull(THU, { done: true })], food: { ...thursday(0).food, proteinLogged: 40, logged: ['breakfast'], unknown: ['lunch'] } });
    const h = both(f);
    expect(h.story).toBe('mealNow');
    expect(h.line).toBeUndefined();
    expect(h.num).toBeUndefined();
    const bed = both({ ...f, now: T(THU, 22, 40), food: { ...f.food, logged: ['breakfast', 'dinner'], proteinLogged: 85 } });
    expect(bed).toMatchObject({ story: 'bedtime', line: 'Bed by 23:30. Work at 07:00.' });
    expect(bed.num).toBeUndefined();
  });

  it('meal pills say what Log saves, and the title opens the sheet for something else', () => {
    const h = both(thursday(T(THU, 12, 5), { food: { ...thursday(0).food, proteinLogged: 35, logged: ['breakfast'] } }));
    expect(h.pill).toMatchObject({ titleOpens: 'mealSheet', cmd: { kind: 'logMeal', slot: 'lunch', meal: 'Chicken wrap', portion: '1 wrap', protein: 42 } });
  });

  it('short night with a plan change: only the change, sleep number with the usual', () => {
    const f = thursday(T(THU, 6, 40), {
      sessions: [pull(THU, { change: { en: 'Pull is one set shorter today.', da: 'Pull er et sæt kortere i dag.' } })],
      sleep: { ...thursday(0).sleep, lastNightMin: 5 * 60 + 10 },
    });
    const h = both(f);
    expect(h.line).toBe('Pull is one set shorter today.');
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
    expect(both(f)).toMatchObject({ story: 'missed', line: 'No Pull logged yet.' });
    const late = both({ ...f, now: T(THU, 21, 10), food: { ...f.food, logged: ['breakfast', 'lunch', 'dinner'], proteinLogged: 165 } });
    expect(late).toMatchObject({ story: 'missed', line: 'No Pull logged today.', seenKey: 'missed:pull-3' });
    expect(both({ ...f, now: T(THU, 21, 10), seen: { 'missed:pull-3': 'v1' }, visit: 'v2', food: { ...f.food, logged: ['breakfast', 'lunch', 'dinner'], proteinLogged: 165 } }).story).not.toBe('missed');
    expect(late.pill).toBeUndefined();
  });

  it('first open ever', () => {
    const h = both(thursday(T(THU, 9, 0), { dataDays: 0 }));
    expect(h).toMatchObject({ story: 'first', line: 'Tell the Coach what you | ate or trained today.' });
  });

  it('a lunch seen only twice is not "usual": no one-tap guess', () => {
    const f = thursday(T(THU, 12, 5), { food: { ...thursday(0).food, usual: [breakfast, { ...lunch, timesIn14Days: 2 }, dinner], proteinLogged: 35, logged: ['breakfast'] } });
    expect(both(f).pill?.title).not.toBe('Chicken wrap');
  });

  it('a missed morning lift never hides evening wrestling', () => {
    const wrestling = { id: 'wr', name: { en: 'Wrestling', da: 'Brydning' }, at: T(THU, 18), minutes: 90 };
    const f = thursday(T(THU, 17, 45), { sessions: [{ ...pull(THU), at: T(THU, 7, 30), id: 'am' }, wrestling],
      food: { ...thursday(0).food, proteinLogged: 80, logged: ['breakfast', 'lunch'] } });
    const h = both(f);
    expect(h).toMatchObject({ story: 'start', pill: { title: 'Wrestling', detail: '90 min', cmd: { kind: 'start', sessionId: 'wr' } } });
    expect(h.num).toBeUndefined(); // no key lift, no number
  });

  it('wrestling running: a practice pill with time and End, never a pause guess', () => {
    const h = both(thursday(T(THU, 18, 40), { running: { id: 'wr', name: { en: 'Wrestling', da: 'Brydning' }, phase: 'practice', idleMin: 40, elapsedMin: 40 } }));
    expect(h.pill).toMatchObject({ title: 'Wrestling', detail: 'In progress · 40 min', button: 'End', cmd: { kind: 'end', workoutId: 'wr' } });
  });

  it('a workout left running yields to the night', () => {
    const h = both(thursday(T(THU, 23, 45), { running: { id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, phase: 'work', idleMin: 400, elapsedMin: 500,
      next: { setId: 'rows-3', lift: { en: 'Rows', da: 'Roning' }, kg: 64, reps: 8, set: 3, of: 4 } } }));
    expect(h.story).toBe('asleep');
  });

  it('a 62.5 kg set shows 62.5 and Done records 62.5', () => {
    const h = both(thursday(T(THU, 15, 48), { running: { id: 'p', name: { en: 'Pull', da: 'Pull' }, phase: 'work', idleMin: 1, elapsedMin: 20,
      next: { setId: 'rows-3', lift: { en: 'Rows', da: 'Roning' }, kg: 62.5, reps: 8, set: 1, of: 4 } } }));
    expect(h.pill?.title).toBe('Rows · 62.5 kg × 8');
    expect(plain(home(thursday(T(THU, 15, 48), { running: { id: 'p', name: { en: 'Pull', da: 'Pull' }, phase: 'work', idleMin: 1, elapsedMin: 20,
      next: { setId: 'rows-3', lift: { en: 'Rows', da: 'Roning' }, kg: 62.5, reps: 8, set: 1, of: 4 } } }), 'da')).pill?.title).toBe('Roning · 62,5 kg × 8');
    expect(h.pill?.cmd).toMatchObject({ kg: 62.5 });
  });

  it('a workout result with nothing to say does not take the home', () => {
    const f = thursday(T(THU, 16, 25), { sessions: [pull(THU, { done: true })], finished: { id: 'x', name: { en: 'Pull', da: 'Pull' }, endedAt: T(THU, 16, 20) },
      food: { ...thursday(0).food, proteinLogged: 80, logged: ['breakfast', 'lunch'] } });
    expect(both(f).story).not.toBe('trained');
  });

  it('one Coach notice a day, even if a second one is ready', () => {
    const f = thursday(T(FRI, 16, 0), { fixed: [], sessions: [], food: { ...thursday(0).food, usual: [] },
      sleep: { bedtime: T(FRI, 23, 30) },
      notice: { id: 'n2', line: { en: "Squat hasn't moved in 3 weeks.", da: 'Squat har stået stille i 3 uger.' } } });
    expect(both(f)).toMatchObject({ story: 'notice', seenKey: `notice@${FRI}:n2` });
    expect(both({ ...f, seen: { [`notice@${FRI}:n1`]: 'v0' } }).story).not.toBe('notice');
  });

  it('quiet: the next fixed point today before anything else, and no "Rest day." after training', () => {
    const cls = { start: T(FRI, 13), end: T(FRI, 15), label: { en: 'Class', da: 'Undervisning' }, busy: true };
    const f = thursday(T(FRI, 11, 0), { fixed: [cls], sessions: [{ ...pull(FRI + 1), id: 'legs', name: { en: 'Legs', da: 'Ben' }, at: T(FRI + 1, 11) }],
      sleep: { bedtime: T(FRI, 23, 30) }, food: { ...thursday(0).food, usual: [] } });
    expect(both(f)).toMatchObject({ story: 'quiet', line: 'Class at 13:00.' });
    const trained = both(thursday(T(THU, 17, 30), { fixed: [], sessions: [pull(THU, { done: true }), { ...pull(FRI + 1), id: 'legs', name: { en: 'Legs', da: 'Ben' }, at: T(FRI + 1, 11) }],
      food: { ...thursday(0).food, usual: [] } }));
    expect(trained).toMatchObject({ story: 'quiet', line: 'Legs on Saturday at 11:00.' });
  });

  it('after bedtime: a fixed point days away names its day; nothing saved says so', () => {
    const f = thursday(T(FRI, 0, 40), { fixed: [{ start: T(FRI + 3, 7), label: { en: 'Work', da: 'Arbejde' }, busy: true }], sessions: [] });
    expect(both(f).line).toBe('Work on Monday at 07:00.');
    expect(both({ ...f, fixed: [] }).line).toBe('No plans saved for Friday.');
  });

  it('two sessions due at once: the on-time one wins over the overdue one, and over an older result', () => {
    const wrestling = { id: 'wr', name: { en: 'Wrestling', da: 'Brydning' }, at: T(THU, 17), minutes: 90 };
    const f = thursday(T(THU, 17, 0), { sessions: [pull(THU), wrestling], food: { ...thursday(0).food, proteinLogged: 80, logged: ['breakfast', 'lunch'] } });
    expect(both(f).pill?.cmd).toEqual({ kind: 'start', sessionId: 'wr' });
    const after = both({ ...f, sessions: [pull(THU, { done: true }), wrestling],
      finished: { id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, endedAt: T(THU, 16, 20), key: { lift: { en: 'Rows', da: 'Roning' }, kg: 66, reps: 8, targetKg: 64 } } });
    expect(after.story).toBe('start');
  });

  it('a goal with nothing logged is never "behind": not knowing is not zero', () => {
    const f = thursday(T(THU, 19, 0), { sessions: [pull(THU, { done: true })], food: { ...thursday(0).food, usual: [], proteinLogged: 0 } });
    expect(both(f).story).not.toBe('behind');
  });

  it('wrestling still running at bedtime keeps End', () => {
    const h = both(thursday(T(THU, 23, 40), { running: { id: 'wr', name: { en: 'Wrestling', da: 'Brydning' }, phase: 'practice', idleMin: 100, elapsedMin: 100 } }));
    expect(h.pill?.button).toBe('End');
  });

  it('no plan at all is not a "Rest day"', () => {
    const f = thursday(T(FRI, 9, 30), { fixed: [], sessions: [], sleep: { lastWake: T(FRI, 9, 0), bedtime: T(FRI, 23, 30) }, food: { ...thursday(0).food, usual: [] } });
    expect(both(f)).toMatchObject({ story: 'quiet', line: 'Anything planned today?' });
  });

  it("a lift left open doesn't hide a session that is due now", () => {
    const wrestling = { id: 'wr', name: { en: 'Wrestling', da: 'Brydning' }, at: T(THU, 18), minutes: 90 };
    const h = both(thursday(T(THU, 17, 55), { sessions: [pull(THU, { done: true }), wrestling],
      running: { id: 'pull-3', name: { en: 'Pull', da: 'Pull' }, phase: 'work', idleMin: 120, elapsedMin: 150, next: { setId: 'rows-3', lift: { en: 'Rows', da: 'Roning' }, kg: 64, reps: 8, set: 3, of: 4 } } }));
    expect(h.pill?.cmd).toEqual({ kind: 'start', sessionId: 'wr' });
  });

  it('one hour reads "1 hour"', () => {
    const f = thursday(T(THU, 12, 0), { sessions: [{ ...pull(THU), at: T(THU, 13, 0) }], fixed: [], food: { ...thursday(0).food, proteinLogged: 38, logged: ['breakfast'] } });
    expect(flat(both(f).line)).toBe('Pull is in 1 hour. Good time for lunch.');
  });

  it('start windows cross midnight', () => {
    const late = { id: 'late', name: { en: 'Late lift', da: 'Sent løft' }, at: T(FRI, 0, 15), minutes: 45 };
    const f = thursday(T(THU, 23, 50), { sessions: [pull(THU, { done: true }), late], sleep: { ...thursday(0).sleep, bedtime: T(FRI, 2) } });
    expect(both(f).pill?.cmd).toEqual({ kind: 'start', sessionId: 'late' });
  });

  it('a second notice in the same visit does not slip through', () => {
    const f = thursday(T(FRI, 16, 0), { fixed: [], sessions: [], food: { ...thursday(0).food, usual: [] }, sleep: { bedtime: T(FRI, 23, 30) },
      seen: { [`notice@${FRI}:n1`]: 'v1' }, visit: 'v1',
      notice: { id: 'n2', line: { en: 'Bench is up 5 kg this month.', da: 'Bænk er 5 kg op denne måned.' } } });
    expect(both(f).story).not.toBe('notice');
    expect(both({ ...f, seen: { [`notice@${FRI}:n2`]: 'v1' } }).story).toBe('notice'); // the one he is looking at stays
  });

  it('bedtime names the day of a commitment that is not tomorrow', () => {
    const f = thursday(T(FRI, 22, 40), { fixed: [{ start: T(FRI + 3, 7), label: { en: 'Work', da: 'Arbejde' }, busy: true }], sessions: [],
      sleep: { lastWake: T(FRI, 8), bedtime: T(FRI, 23, 30) }, food: { ...thursday(0).food, usual: [] } });
    expect(both(f).line).toBe('Bed by 23:30. Work on Monday at 07:00.');
  });

  it('the morning lasts across midnight for an early shift', () => {
    const f = thursday(T(FRI, 0, 10), { fixed: [{ start: T(FRI, 1), label: { en: 'Work', da: 'Arbejde' }, busy: true }], sessions: [],
      sleep: { lastWake: T(THU, 23), bedtime: T(THU, 21), lastNightMin: 5 * 60, usualMin: 7 * 60 + 20, nights: 30 }, food: { ...thursday(0).food, usual: [] } });
    const h = both(f);
    expect(h).toMatchObject({ story: 'morning', line: 'Work in 50 min.', num: { value: '5 h 00' } });
  });
  it('a meal just after midnight is due from 23:30 and saved to its own day', () => {
    const snack = { slot: 'snack' as const, at: 15, confirmed: true, timesIn14Days: 5,
      meal: { name: { en: 'Skyr', da: 'Skyr' }, portion: { en: '1 cup', da: '1 bæger' }, protein: 33 } };
    const f = thursday(T(THU, 23, 50), { fixed: [], sessions: [], food: { ...thursday(0).food, usual: [snack] },
      sleep: { lastWake: T(THU, 9), bedtime: T(FRI, 2) } });
    const h = both(f);
    expect(h.story).toBe('mealNow');
    expect(h.pill?.cmd).toMatchObject({ kind: 'logMeal', day: FRI, slot: 'snack' });
    expect(both({ ...f, food: { ...f.food, tomorrowSettled: ['snack'] } }).pill).toBeUndefined();
  });
  it('a missed late dinner gives way to a meal whose window opens before midnight', () => {
    const snack = { slot: 'snack' as const, at: 15, confirmed: true, timesIn14Days: 5,
      meal: { name: { en: 'Skyr', da: 'Skyr' }, portion: { en: '1 cup', da: '1 bæger' }, protein: 33 } };
    const late = { ...dinner, at: 23 * 60 };
    const f = thursday(T(THU, 23, 50), { fixed: [], sessions: [], food: { ...thursday(0).food, usual: [late, snack] },
      sleep: { lastWake: T(THU, 9), bedtime: T(FRI, 2) } });
    const h = both(f);
    expect(h.story).toBe('mealNow');
    expect(h.pill?.cmd).toMatchObject({ kind: 'logMeal', day: FRI, slot: 'snack' });
  });
  it("after an early-shift wake, last night's bedtime no longer stops meal prompts", () => {
    const early = { ...breakfast, at: 15, confirmed: true };
    const f = thursday(T(FRI, 0, 10), { fixed: [], sessions: [], food: { ...thursday(0).food, usual: [early] },
      sleep: { lastWake: T(THU, 23), bedtime: T(THU, 21) } });
    const h = both(f);
    expect(h.pill?.cmd).toMatchObject({ kind: 'logMeal', day: FRI, slot: 'breakfast' });
  });
  it('a lift just after midnight gets its before-training story the evening before', () => {
    const late = { ...pull(FRI), id: 'late', at: T(FRI, 0, 15) };
    const f = thursday(T(THU, 23, 0), { fixed: [], sessions: [late], food: { ...thursday(0).food, usual: [] },
      sleep: { lastWake: T(THU, 9), bedtime: T(FRI, 2) } });
    const h = both(f);
    expect(h.story).toBe('before');
    expect(h.pill?.cmd).toMatchObject({ kind: 'start', sessionId: 'late' });
  });
});
