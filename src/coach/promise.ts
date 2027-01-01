/**
 * What they promise themselves for a week ("I'll log every day", "all three workouts"): kept as the weekly review keeps
 * what is picked there (src/progress/review.ts), so the app counts it by itself and the Coach can say how it went.
 */
import type { AnyRecord, WeekFocus } from '../engine/model';
import { addDays, diffDays } from '../engine/time';
import { foodByDay } from '../food/totals';
import { planned } from '../progress/planned';
import { MUSCLES, readTraining, weekEnd, type Training } from '../progress/read';
import { didItHappen, foodWeek, pickFocus, weekResults } from '../progress/review';
import { focusLine, muscleName } from '../progress/words';
import { type Env, findExercise, type Tried } from './plan-words';

export const nextWeek = (s: { exercise: string; to: string; when: string }) => /(?<!\p{L})(?:next|coming|næste|kommende)(?!\p{L})/iu.test(`${s.exercise} ${s.to} ${s.when}`);

/** One promise from words: what (thing), how much (to), and this week or the next (when). */
export function promiseStep(records: AnyRecord[], thing: string, to: string, when: string, env: Env): Tried {
  const da = env.lang === 'da', t = readTraining(records, { now: env.now, tz: env.tz }), said = `${thing} ${to}`.toLowerCase(), this_ = t.weekOf(t.today);
  // `when` is a day in the week it is for (in-app.ts `frozen`): a button tapped the week after means the week it was made for
  if (when && when < this_) return { why: 'that week is over' };
  const from = when > weekEnd(this_) ? addDays(this_, 7) : this_, n = /\d+/u.exec(to) ?? /\d+/u.exec(thing), told = n ? Number(n[0]) : undefined;
  const say = { lang: env.lang, unit: 'kg' as const }, muscle = MUSCLES.find((m) => said.includes(m.replace(/s$/u, '')) || said.includes(muscleName(m, 'da').toLowerCase()));
  const kept = weekResults(t, from).filter((r) => r.outcome !== 'yes' || from !== this_);
  const f = ((): Omit<WeekFocus, 'week'> | string => {
    if (/protein/u.test(said)) { const g = told ?? foodWeek(t, from).proteinGoal; return g ? { kind: 'protein', target: g } : 'to needs the grams a day: they have no protein target'; }
    if (/(?<!\p{L})(?:log|track|food|eat|meal|calor|kcal|mad|spis|måltid)/u.test(said)) {
      // said on a Wednesday, "every day" is the days that are left and the ones before that have food on them
      const left = from === this_ ? diffDays(weekEnd(from), t.today) + 1 : 7, had = [...foodByDay(t.records, t.dayStart).keys()].filter((d) => d >= from && d < t.today).length;
      return { kind: 'logFood', target: Math.min(told && told <= 7 ? told : 7, left + had) };
    }
    if (/(?:finish|all|every|gør|alle|lav).*(?:sets?|sæt)\b/u.test(said) && !muscle) return { kind: 'finishSets', target: 90 };
    if (/session|workout|train|gym|practice|pas\b|træn/u.test(said)) { const all = told ?? planned(t, from)?.planned; return all ? { kind: 'sessions', target: all } : 'to needs how many: nothing is planned that week'; }
    if (muscle && told) return { kind: 'muscle', muscle, target: told };
    const beat = /(?<!\p{L})(?:beat|best|record|pr|improve|heavier|stronger|slå|rekord|bedste|tungere|stærkere)(?!\p{L})/giu, x = beat.test(said) ? findExercise(records, thing.replace(beat, ' ').replace(/(?<!\p{L})(?:my|min|mit|in|i)(?!\p{L})/giu, ' ')) : { why: '' };
    return 'id' in x ? { kind: 'beat', exerciseId: x.id, target: 1 } : 'a promise the app can count is: log food (days), sessions, protein (g), finish my sets, sets for a muscle, or beat an exercise. Anything else goes in remember as a promise';
  })();
  if (typeof f === 'string') return { why: f };
  const focus: WeekFocus = { ...f, week: from }, text = focusLine(t, focus, say), same = kept.some((k) => k.text === text);
  if (same) return { why: 'they promised exactly that already' };
  const others = kept.filter((k) => k.focus.kind !== f.kind || k.focus.exerciseId !== f.exerciseId || k.focus.muscle !== f.muscle).map((k) => ({ focus: k.focus, text: k.text }));
  const label = `${da ? 'Lovede' : 'Promised'}${from === this_ ? '' : da ? ' for næste uge' : ' for next week'}: ${text}`;
  return { ops: pickFocus(t, from, [...others, { focus, text }], label).ops!, label, says: ` It counts by itself until ${weekEnd(from)}.${from === this_ ? ` So far: ${stands(t, focus)}.` : ''}` };
}

/** How a promise stands, in figures the app counted. */
export function stands(t: Training, f: WeekFocus): string {
  const r = didItHappen(t, f), n = r.now === undefined ? '' : f.kind === 'finishSets' ? `${r.now} % of the sets` : `${r.now} of ${f.target}`;
  return [{ yes: 'done', no: 'not reached', notLogged: 'nothing logged for it', running: 'still running', unknown: "the log can't tell" }[r.outcome], n].filter(Boolean).join(', ');
}
