/**
 * What the app saw in their log that they may not (src/progress/patterns.ts), in words: how many days, how much, how sure,
 * what else it can be, and a small test to find out. Brought up once by notice.ts, tested by worked.ts, and known to the
 * Coach when they ask. Never as a cause, and never as a warning (docs/patterns.md).
 */
import type { AnyRecord, Trial } from '../engine/model';
import { diffDays } from '../engine/time';
import { fmtNum } from '../engine/units';
import { loggedName } from '../food/library';
import { askKey, askOf, patterns, type Ask, type Pattern } from '../progress/patterns';
import { readTraining, type Training } from '../progress/read';
import { quietCheckInTopics } from './check-in';
import type { Env, Lang, PlanStep } from './plan-words';

type Beside = NonNullable<Pattern['beside']>;
const FOOD = new Set<Beside['kind']>(['ate', 'carbs', 'pause', 'dayBefore', 'food']);
const hours = (min: number, lang: Lang) => fmtNum(min / 60, lang, 1);
/** Same subject, wherever the line lies this month. */
const about = (a: Ask) => (a.kind === 'food' ? askKey(a) : a.kind);

/** The name of a food by its id, as it was logged last. */
function called(records: AnyRecord[], id: string, lang: Lang): string {
  let last: Extract<AnyRecord, { kind: 'food' }> | undefined;
  for (const r of records) if (r.kind === 'food' && (r.foodRef ?? r.name.trim().toLowerCase()) === id && r.at >= (last?.at ?? 0)) last = r;
  return last ? loggedName(last, lang) : id;
}

/** "after 7 hours of sleep or more" and "after less than 7 hours of sleep": the days on one side. */
function side(records: AnyRecord[], a: Ask, yes: boolean, lang: Lang): string {
  const da = lang === 'da', n = 'line' in a ? fmtNum(a.line, lang, 0) : '';
  switch (a.kind) {
    case 'night': return da ? `efter ${yes ? 'mindst' : 'under'} ${hours(a.line, lang)} timers søvn` : yes ? `after ${hours(a.line, lang)} hours of sleep or more` : `after less than ${hours(a.line, lang)} hours of sleep`;
    case 'ate': return da ? `${yes ? 'med' : 'uden'} mad i de fire timer før` : `${yes ? 'with food' : 'with nothing to eat'} in the four hours before`;
    case 'carbs': return da ? `med ${yes ? 'mindst' : 'under'} ${n} g kulhydrat i de fire timer før` : `with ${yes ? '' : 'less than '}${n} g of carbs${yes ? ' or more' : ''} in the four hours before`;
    case 'pause': return da ? `med ${yes ? 'mindst' : 'under'} ${hours(a.line, lang)} ${a.line === 60 ? 'time' : 'timer'}, siden du sidst spiste` : `with ${yes ? '' : 'less than '}${hours(a.line, lang)} hour${a.line === 60 ? '' : 's'}${yes ? ' or more' : ''} since you last ate`;
    case 'hour': return da ? `hvor du startede ${yes ? `kl. ${n} eller senere` : `før kl. ${n}`}` : `when you started ${yes ? `at ${n}:00 or later` : `before ${n}:00`}`;
    case 'dayBefore': return da ? `efter en dag med ${yes ? 'mindst' : 'under'} ${n} kcal` : `after a day with ${yes ? '' : 'less than '}${n} kcal${yes ? ' or more' : ''}`;
    case 'dayOff': return da ? (yes ? 'uden logget træning dagen før' : 'med træning dagen før') : yes ? 'with no training logged the day before' : 'with training the day before';
    case 'food': { const x = called(records, a.id, lang); return da ? `med ${yes ? x : 'anden mad'} i de fire timer før` : `with ${yes ? x : 'other food'} in the four hours before`; }
  }
}
/** "how long you slept": the thing itself, as something else it can be. */
function thing(records: AnyRecord[], a: Beside, lang: Lang): string {
  const da = lang === 'da';
  switch (a.kind) {
    case 'night': return da ? 'hvor længe du sov' : 'how long you slept';
    case 'ate': return da ? 'om du havde spist før' : 'whether you ate before';
    case 'carbs': return da ? 'hvor meget kulhydrat du fik før' : 'how many carbs you had before';
    case 'pause': return da ? 'hvor længe siden du havde spist' : 'how long ago you ate';
    case 'hour': return da ? 'hvornår på dagen du trænede' : 'what time of day you trained';
    case 'dayBefore': return da ? 'hvor meget du spiste dagen før' : 'how much you ate the day before';
    case 'dayOff': return da ? 'om du havde trænet dagen før' : 'whether you trained the day before';
    case 'food': return da ? `om du fik ${called(records, a.id, lang)} før` : `whether you had ${called(records, a.id, lang)} before`;
    case 'weekend': return da ? 'om det var weekend' : 'whether it was the weekend';
    case 'bigWeek': return da ? 'hvor meget du havde trænet den uge' : 'how much you had trained that week';
  }
}
/** What to do for some weeks to find out: every other workout, so that everything else falls evenly on both. A night can't be ordered like that, and nobody should sleep less for a test. */
function test(records: AnyRecord[], a: Ask, up: boolean, lang: Lang): string {
  const da = lang === 'da', n = 'line' in a ? fmtNum(a.line, lang, 0) : '', every = da ? 'hver anden træning' : 'every other workout';
  switch (a.kind) {
    case 'night': return da ? `${hours(a.line, lang)} timers søvn før dine træninger` : `${hours(a.line, lang)} hours of sleep before your workouts`;
    case 'ate': return da ? `${up ? 'noget at spise' : 'ingen mad i fire timer'} før ${every}` : `${up ? 'something to eat' : 'four hours without food'} before ${every}`;
    case 'carbs': return da ? `${up ? 'mindst' : 'under'} ${n} g kulhydrat før ${every}` : `${up ? '' : 'less than '}${n} g of carbs${up ? ' or more' : ''} before ${every}`;
    case 'pause': return da ? `${up ? 'mindst' : 'under'} ${hours(a.line, lang)} ${a.line === 60 ? 'time' : 'timer'} fra mad til træning ${every.replace(' træning', ' gang')}` : `${up ? '' : 'less than '}${hours(a.line, lang)} hour${a.line === 60 ? '' : 's'}${up ? ' or more' : ''} between food and ${every}`;
    case 'hour': return da ? `${every} ${up ? `kl. ${n} eller senere` : `før kl. ${n}`}` : `${every} ${up ? `at ${n}:00 or later` : `before ${n}:00`}`;
    case 'dayBefore': return da ? `mindst ${n} kcal dagen før ${every}` : `${n} kcal or more the day before ${every}`;
    case 'dayOff': return da ? `en dag uden træning før ${every}` : `a day off before ${every}`;
    case 'food': { const x = called(records, a.id, lang); return da ? `${up ? x : `noget andet end ${x}`} før ${every}` : `${up ? x : `something other than ${x}`} before ${every}`; }
  }
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** "After 7 hours of sleep or more you lift about 4 % more, a rep or two (54 days with it, 52 without)." Always from the better side. */
function seen(records: AnyRecord[], p: Pattern, lang: Lang): string {
  const da = lang === 'da', up = p.percent > 0, size = Math.abs(p.percent), n = fmtNum(Math.round(size), lang, 0), [on, off] = up ? p.days : [p.days[1], p.days[0]];
  const reps = size < 2 || size > 7 ? '' : size < 4 ? (da ? ', cirka én gentagelse' : ', roughly one rep') : da ? ', en gentagelse eller to' : ', a rep or two';
  const a = cap(side(records, p.ask, up, lang));
  return da ? `${a} løfter du omkring ${n} % mere${reps} (${on} dage med, ${off} uden).` : `${a} you lift about ${n} % more${reps} (${on} days with it, ${off} without).`;
}

/** The step behind the button, and what the Coach passes on when they say yes in words. */
const stepTo = (p: Pattern) => `pattern ${p.percent > 0 ? '+' : '-'}${askKey(p.ask)}`;
export function patternIn(to: string): { ask: Ask; up: boolean } | undefined {
  const m = /^\s*pattern\s*([+-])(\S+)\s*$/u.exec(to), ask = m ? askOf(m[2]) : undefined;
  return ask && { ask, up: m![1] === '+' };
}
/** The test in their words, whatever the Coach called it. */
export const testLabel = (records: AnyRecord[], x: { ask: Ask; up: boolean }, lang: Lang) => cap(test(records, x.ask, x.up, lang));

/** Not again what is being tested, or was: the answer is there. */
function open(t: Training, today: string): Pattern[] {
  const quiet = new Set(quietCheckInTopics(t.records)), tests = t.records.flatMap((r): Trial[] => (r.kind === 'coachItem' && !r.deleted && r.trial?.pattern ? [r.trial] : []));
  const over = new Set(tests.filter((x) => !x.outcome || diffDays(today, x.outcome.day) < 300).flatMap((x) => { const a = askOf(x.pattern!); return a ? [about(a)] : []; }));
  return patterns(t).found.filter((p) => !over.has(about(p.ask)) && !(quiet.has('sleep') && p.ask.kind === 'night') && !(quiet.has('food') && FOOD.has(p.ask.kind)));
}

/** The one to bring up: none while another is being tested, or neither could be told apart. */
export function patternNotice(t: Training, env: Env): { id: string; text: string; steps: PlanStep[] } | undefined {
  if (t.records.some((r) => r.kind === 'coachItem' && !r.deleted && r.trial?.pattern && !r.trial.outcome)) return;
  const p = open(t, env.today)[0], { lang } = env, L = (en: string, da: string) => (lang === 'da' ? da : en);
  if (!p) return;
  const beside = p.beside ? ` ${L(`That often went along with ${thing(t.records, p.beside, lang)}, so it can be that too.`, `Det hang tit sammen med, ${thing(t.records, p.beside, lang)}, så det kan også være det.`)}` : '';
  const sure = p.sure === 'likely' ? L('That is hardly chance, but it may not be the reason.', 'Det er næppe tilfældigt, men det er ikke sikkert, det er grunden.') : L('It can still be chance.', 'Det kan stadig være tilfældigt.');
  const what = cap(test(t.records, p.ask, p.percent > 0, lang)), log = p.ask.kind === 'ate' || p.ask.kind === 'dayBefore' ? L('Log all your food meanwhile', 'Log al din mad imens') : FOOD.has(p.ask.kind) ? L('Log what you eat before', 'Log, hvad du spiser før') : '';
  return {
    id: `pattern:${about(p.ask)}`, steps: [{ change: 'try', routine: '', exercise: what, to: stepTo(p), when: '' }],
    text: `${L('I noticed something in your log.', 'Jeg har lagt mærke til noget i din log.')} ${seen(t.records, p, lang)} ${sure}${beside} ${L('Want to test it?', 'Skal vi teste det?')} ${what}. ${log ? `${log}${L(', and I count.', ', så tæller jeg.')}` : L('I count.', 'Jeg tæller.')} ${L('It can take eight weeks, because lifts go up and down by themselves too, but you hear along the way how it looks.', 'Det kan tage otte uger, fordi løft også går op og ned af sig selv, men du hører undervejs, hvordan det ser ud.')}`,
  };
}

const KINDS: Record<Ask['kind'], string> = { night: 'the night before', ate: 'food or no food before training', carbs: 'carbs before training', pause: 'the time between food and training', hour: 'the time of day', dayBefore: 'how much they ate the day before', dayOff: 'training the day before', food: 'a food before training' };
const NEEDS: Record<Ask['kind'], string> = {
  night: 'too few nights before a workout are known', hour: 'too few workouts have a start time', dayOff: 'too few workouts',
  carbs: 'too few workouts have the food before them logged when it was eaten, with its carbs', pause: 'too few workouts have the food before them logged when it was eaten', food: 'too few workouts have the food before them logged when it was eaten',
  ate: 'nothing logged before a workout only counts as nothing eaten on a day marked as whole, and too few are', dayBefore: 'too few of the days before a workout are marked as whole',
};
/** What the Coach knows of it: what stood out, what didn't, and what the log is too thin for. So it answers "does my sleep matter?" from their log and makes nothing up. */
export function patternNote(records: AnyRecord[], env: Env): string {
  const t = readTraining(records, env);
  if (t.workouts.length < 16) return '';
  const { nothing, tooFew } = patterns(t), found = open(t, env.today), list = (ks: Ask['kind'][]) => [...new Set(ks)].map((k) => KINDS[k]).join(', '), clear = new Set(found.map((p) => p.ask.kind));
  return [
    'WHAT GOES WITH HOW THEY LIFT, FROM THEIR OWN LOG (the app compares every lift with itself just before and after; looked at once in four weeks):',
    ...found.map((p) => `- ${seen(records, p, 'en')} ${p.sure === 'likely' ? 'Hardly chance.' : 'It can still be chance.'}${p.beside ? ` It often went along with ${thing(records, p.beside, 'en')}, so it can be that too.` : ''} To find out: ${test(records, p.ask, p.percent > 0, 'en')}. It can take eight weeks, because lifts go up and down by themselves too; the app tells them along the way how it looks. When they say yes: do_in_app try | that test in their words | ${stepTo(p)}`),
    ...(nothing.length ? [`- Looked at, nothing clear: ${list(nothing.map((a) => a.kind).filter((k) => !clear.has(k))) || 'the rest'}. That is not proof that it doesn't matter.`] : []),
    ...(tooFew.some((x) => x.why === 'new') ? [`- Too few workouts to compare yet: ${list(tooFew.flatMap((x) => (x.why === 'new' ? [x.kind] : [])))}.`] : []),
    ...tooFew.flatMap((x) => (x.why === 'new' ? [] : [`- Can't be told, ${KINDS[x.kind]}: ${x.why === 'same' ? 'it is nearly always the same, so there is nothing to compare with' : NEEDS[x.kind]}.`])),
    'Asked whether something affects their training, answer from this and say how sure it is. It shows what goes together, never what causes it. Name no pattern that is not here, and don\'t bring one up out of nowhere.',
  ].join('\n');
}
