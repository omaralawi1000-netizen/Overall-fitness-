// What the app saw in their own log that they may not (src/coach/patterns.ts, docs/patterns.md): said once with how sure it
// is and a small test, tested for eight weeks, and looked at again. Made-up people, so what is really there is known.
import { describe, expect, it } from 'vitest';
import { planDesk, planSteps } from '../../src/coach/change-plan';
import { leftAlone, notices, pickNotice } from '../../src/coach/notice';
import { patternIn, patternNote } from '../../src/coach/patterns';
import type { PlanStep } from '../../src/coach/plan-words';
import { openTrials, trialNote, trials, verdicts } from '../../src/coach/worked';
import type { AnyRecord } from '../../src/engine/model';
import { addDays } from '../../src/engine/time';
import { after } from '../../src/engine/week';
import { askKey, askOf } from '../../src/progress/patterns';
import { readTraining } from '../../src/progress/read';
import { END, live, TZ, type Person } from '../progress/people';

const env = (lang: 'en' | 'da' = 'en', today = END) => ({ today, now: Date.parse(`${today}T21:00:00+01:00`), tz: TZ, lang });
const said = (rs: AnyRecord[], lang: 'en' | 'da' = 'en') => notices(rs, env(lang), (s) => 'ops' in planSteps(rs, s, env(lang))).find((n) => n.id.startsWith('pattern:'));
const full = (x: Partial<AnyRecord>, day: string) => ({ v: 1, at: env('en', day).now, tz: TZ, source: 'coach', createdAt: 0, updatedAt: 0, rev: 1, ...x }) as AnyRecord;
const tap = (rs: AnyRecord[], steps: PlanStep[], day = END) => { const made = planSteps(rs, steps, env('en', day)); if ('why' in made) throw new Error(JSON.stringify(made)); return { label: made.label, records: after(rs, made, day).map((r) => full(r, day)) }; };

const sleeper = live({ seed: 3, real: { sleep: 3 }, nights: 0.9 }, END);

describe('a pattern in their own log', () => {
  it('is said with the days behind it, how sure it is, and a small test behind a button', () => {
    const n = said(sleeper)!;
    expect(n.id).toBe('pattern:night');
    expect(n.text).toMatch(/^I noticed something in your log\. After 7 hours of sleep or more you lift about \d % more, .* \(\d+ days with it, \d+ without\)\. That is hardly chance, but it may not be the reason\. Want to test it\? 7 hours of sleep before your workouts\. I count\. It can take eight weeks, because lifts go up and down by themselves too, but you hear along the way how it looks\.$/u);
    expect(said(sleeper, 'da')!.text).toMatch(/^Jeg har lagt mærke til noget i din log\. Efter mindst 7 timers søvn løfter du omkring \d % mere/u);
    expect(tap(sleeper, n.steps!).label).toBe('Trying: 7 hours of sleep before your workouts');
  });

  it('is not said to somebody without one', () => {
    for (const seed of [1, 2, 5]) expect(said(live({ seed }, END))).toBeUndefined();
  });

  it('is left alone when they asked not to hear about sleep, while one is tested, and once the answer is there', () => {
    expect(said([...sleeper, full({ id: 'q', kind: 'coachItem', stage: 'accepted', text: '', quietTopic: 'sleep' } as Partial<AnyRecord>, END)])).toBeUndefined();
    const testing = tap(sleeper, said(sleeper)!.steps!).records;
    expect(openTrials(testing)[0].trial).toMatchObject({ pattern: 'night:420', way: 'gain', look: addDays(END, 56), change: 'try' });
    expect(said(testing)).toBeUndefined();
    const over = testing.map((r) => (r.kind === 'coachItem' && r.trial ? { ...r, trial: { ...r.trial, outcome: { how: 'not' as const, text: '', day: END } } } : r));
    expect(said(over)).toBeUndefined();
  });

  it('stands in what the Coach knows, with what is not clear and what nobody can tell, and the words to start the test', () => {
    const note = patternNote(sleeper, env());
    expect(note).toMatch(/After 7 hours of sleep or more you lift about .*\| pattern \+night:420/u);
    expect(note).toContain('Looked at, nothing clear:');
    expect(note).toContain('never what causes it');
    // a yes in words: the model passes on what stands there, and the app writes the test itself
    const desk = planDesk(sleeper, env());
    expect(desk.run({ change: 'try', thing: 'sleep more', to: 'pattern +night:420', when: 'in 8 weeks', told: 'yes' })).toMatch(/READY: Trying: 7 hours of sleep before your workouts/u);
    // and what is really missing, not just "too few days"
    expect(patternNote(live({ seed: 3, mornings: 0, whole: 0 }, END), env())).toMatch(/Can't be told, the time of day: it is nearly always the same.*\n(?:.*\n)*?.*how much they ate the day before: too few of the days before a workout are marked as whole/u);
    // nothing about it for somebody who has only just begun
    expect(patternNote(live({ seed: 3, days: 21 }, END), env())).toBe('');
  });

  it('reads only its own words back', () => {
    for (const key of ['night:390', 'carbs:40', 'ate', 'dayOff', 'food:own%3A1%20x']) expect(askKey(askOf(key)!)).toBe(key);
    for (const bad of ['stronger bench press', 'pattern night:420', 'pattern +mood:3', 'pattern +night:', 'pattern +food:']) expect(patternIn(bad)).toBeUndefined();
  });
});

describe('the test of it', () => {
  const from = addDays(END, -56);
  /** they tapped it eight weeks ago and had oats before every other workout since */
  const tested = (p: Partial<Person>) => tap(live({ seed: 11, days: 200, trying: from, ...p }, END), [{ change: 'try', routine: '', exercise: 'Oats', to: 'pattern +food:oats', when: '' }], from).records;
  const verdict = (rs: AnyRecord[], lang: 'en' | 'da' = 'en') => verdicts(readTraining(rs, env(lang)), env(lang))[0];

  it('says it holds when it does', () => {
    const v = verdict(tested({ real: { oats: 5 } }));
    expect(v.text).toMatch(/^8 weeks ago we agreed to try this: Oats before every other workout\. The lifts were about \d % better on the \d+ days with it than on the \d+ without\. So it holds for you: keep it whenever it fits\.$/u);
    expect(v.set.outcome?.how).toBe('worked');
  });
  it('says it was most likely chance when nothing is left of it', () => {
    const v = verdict(tested({ seed: 12, real: { oats: -2 } }));
    expect(v.text).toMatch(/So it was most likely chance, and you can forget about it\.$/u);
    expect(verdict(tested({ seed: 12, real: { oats: -2 } }), 'da').text).toMatch(/Så det var nok tilfældigt/u);
  });
  it('waits, and tells the Coach how it stands so far', () => {
    const rs = tap(live({ seed: 11, days: 200, trying: addDays(END, -14) }, END), [{ change: 'try', routine: '', exercise: 'Oats', to: 'pattern +food:oats', when: '' }], addDays(END, -14)).records;
    expect(verdict(rs)).toBeUndefined();
    expect(trialNote(rs, env())).toMatch(/too few to compare\. too early to say/u);
  });
  /** as it stood so many days in: nothing logged after that day */
  const at = (days: number, p: Partial<Person>) => { const today = addDays(from, days); return { rs: tested(p).filter((r) => (r.day ?? '') <= today), e: (lang: 'en' | 'da' = 'en') => env(lang, today) }; };
  const word = (days: number, p: Partial<Person>, lang: 'en' | 'da' = 'en') => { const { rs, e } = at(days, p); return notices(rs, e(lang), () => true).find((n) => n.id.startsWith('halfway:')); };
  it('gives a first word along the way, which is never an answer', () => {
    expect(word(20, { real: { oats: 2 } })).toBeUndefined();
    const w = word(38, { real: { oats: 2 } })!;
    expect(w.text).toMatch(/^A first look at the test \(Oats before every other workout\)\. So far .* too early/u);
    expect(w.trial).toBeUndefined();
    expect(word(38, { real: { oats: 2 } }, 'da')!.text).toMatch(/^Et første kig på testen .*for tidligt/u);
    // once is enough, and it needs no answer
    const kept = pickNotice([w], { told: {}, cold: {} }, addDays(from, 38)).kept;
    expect(pickNotice([w], leftAlone(kept, addDays(from, 39)), addDays(from, 40)).notice).toBeUndefined();
    expect(leftAlone(kept, addDays(from, 39)).cold).toEqual({});
  });
  it('says so when too little is logged to see anything by six weeks', () => {
    const { rs, e } = at(43, {}), thin = rs.filter((r) => !(r.kind === 'food' && (r.day ?? '') > addDays(from, 3)));
    expect(notices(thin, e(), () => true).find((n) => n.id.startsWith('halfway:'))!.text).toContain('too few to see anything');
  });
  it('is over after six weeks when it is very clear', () => {
    const { rs, e } = at(43, { real: { oats: 7 } });
    expect(verdicts(readTraining(rs, e()), e())[0].text).toMatch(/^6 weeks ago .* So it holds for you/u);
    expect(word(43, { real: { oats: 7 } })).toBeUndefined();
  });
  it('is not ended by something else they try for a lift', () => {
    const both = tap(tested({}), [{ change: 'try', routine: '', exercise: 'creatine', to: 'stronger bench press', when: '' }]).records;
    expect(trials(both).filter((x) => !x.trial.outcome)).toHaveLength(2);
  });
});
