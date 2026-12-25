/**
 * Short plain lines for the things that need saying: what to work on, how a goal is going, the best thing about a
 * workout. English and Danish. They say what is known: a session nobody logged is "not logged", never "missed".
 */
import { exerciseName, type ExerciseInfo, type Suggestion } from '../engine/training';
import type { SetDone, WeekFocus } from '../engine/model';
import { fmtClock } from '../engine/time';
import { fmtNum, kgToDisplay, mToDisplay, type DistanceUnit } from '../engine/units';
import type { GoalView } from './goals';
import type { RecordBroken, Standout } from './lifts';
import type { Muscle, Training } from './read';

export type Lang = 'en' | 'da';
export interface Say { lang: Lang; unit: 'kg' | 'lb' }

const MUSCLE: Record<Muscle, [en: string, da: string]> = {
  chest: ['chest', 'bryst'], back: ['back', 'ryg'], shoulders: ['shoulders', 'skuldre'], biceps: ['biceps', 'biceps'], triceps: ['triceps', 'triceps'], forearms: ['forearms', 'underarme'],
  quads: ['quads', 'forlår'], hamstrings: ['hamstrings', 'baglår'], glutes: ['glutes', 'baller'], calves: ['calves', 'lægge'], core: ['core', 'mave'],
};
export const muscleName = (m: Muscle, lang: Lang) => MUSCLE[m][lang === 'da' ? 1 : 0];

const num = (n: number, s: Say) => fmtNum(n, s.lang);
const load = (kg: number, s: Say) => `${fmtNum(kgToDisplay(kg, s.unit), s.lang, 2)} ${s.unit}`;
/** A set as it is known: "80 kg × 6", "12 reps", "6 reps, +20 kg", "0:45". A number nobody wrote is left out, never shown as 0. */
export function setWords(x: Pick<ExerciseInfo, 'logType'>, d: Omit<SetDone, 'at'> | undefined, s: Say & { far: DistanceUnit }): string {
  const da = s.lang === 'da';
  if (!d) return da ? 'Ikke lavet' : 'Not done';
  const kg = d.kg === undefined ? undefined : x.logType === 'assisted' ? `${load(d.kg, s)} ${da ? 'hjælp' : 'help'}` : x.logType === 'bodyweightReps' ? (d.kg ? `+${load(d.kg, s)}` : undefined) : load(d.kg, s);
  if (x.logType === 'bodyweightReps' && kg && d.reps !== undefined) return `${d.reps} reps, ${kg}`;
  const reps = d.reps === undefined ? undefined : kg ? `× ${d.reps}` : `${d.reps} reps`;
  const rest = [d.durationSec === undefined ? undefined : fmtClock(d.durationSec), d.distanceM === undefined ? undefined : `${fmtNum(mToDisplay(d.distanceM, s.far), s.lang, 2)} ${s.far}`].filter(Boolean).join(', ');
  return [[kg, reps].filter(Boolean).join(' '), rest].filter(Boolean).join(', ') || (da ? 'Lavet, tal kendes ikke' : 'Done, numbers not known');
}
const lift = (t: Training, id: string, s: Say) => exerciseName(t.info(id), s.lang);

/** One thing to work on, as a line to pick and to keep ("Beat your best set in Bench press"). */
export function focusLine(t: Training, f: WeekFocus, s: Say): string {
  const da = s.lang === 'da', n = num(f.target, s);
  switch (f.kind) {
    case 'sessions': return da ? `Få alle ${n} planlagte pas med` : `Get all ${n} planned sessions in`;
    case 'finishSets': return da ? 'Lav de sæt, du har planlagt' : 'Finish the sets you planned';
    case 'beat': return da ? `Slå dit bedste sæt i ${lift(t, f.exerciseId!, s)}` : `Beat your best set in ${lift(t, f.exerciseId!, s)}`;
    case 'muscle': return da ? `Mindst ${n} sæt for ${muscleName(f.muscle as Muscle, 'da')}` : `At least ${n} sets for ${muscleName(f.muscle as Muscle, 'en')}`;
    case 'protein': return da ? `${n} g protein om dagen` : `${n} g of protein a day`;
    case 'logFood': return da ? `Log al maden ${n} dage` : `Log everything you eat on ${n} days`;
    case 'keep': return f.target === 1 ? (da ? 'Bliv ved: ét pas' : 'Keep going: one session') : da ? `Bliv ved: ${n} pas` : `Keep going: ${n} sessions`;
  }
}

const EN_WHY = {
  noNumber: 'No number on it yet.', noStart: 'Where it started isn’t known.', noWeighIn: 'No weigh-in yet.', fewWeighIns: 'It takes 6 weigh-ins over 2 weeks to see a trend.', newGoal: 'Too new to say.',
  neverDone: 'Not logged yet.', fewSessions: 'It takes 4 sessions over 2 weeks to see a trend.', break: 'Back after a break, so it starts over.', highReps: 'It takes a set of 12 reps or fewer to estimate it.', notMoving: 'Not moving right now.', daysGone: 'Not enough days left this week.', paused: 'On a break, so this week doesn’t count.',
} as const;
const DA_WHY: Record<keyof typeof EN_WHY, string> = {
  noNumber: 'Der er intet tal på endnu.', noStart: 'Udgangspunktet kendes ikke.', noWeighIn: 'Ingen vejning endnu.', fewWeighIns: 'Det kræver 6 vejninger over 2 uger at se en retning.', newGoal: 'For nyt til at sige noget.',
  neverDone: 'Ikke logget endnu.', fewSessions: 'Det kræver 4 pas over 2 uger at se en retning.', break: 'Tilbage efter en pause, så den starter forfra.', highReps: 'Det kræver et sæt på højst 12 gentagelser at regne det ud.', notMoving: 'Står stille lige nu.', daysGone: 'Der er ikke dage nok tilbage i ugen.', paused: 'Du holder pause, så ugen tæller ikke med.',
};
const PACE: Record<GoalView['pace'], [string, string]> = {
  done: ['Done.', 'Nået.'], dropped: ['Let go.', 'Droppet.'], reached: ['Reached.', 'Nået.'], ready: ['You should have it. Go and try.', 'Du burde have den. Prøv.'],
  onPace: ['On pace.', 'På vej.'], ahead: ['Ahead of plan.', 'Foran planen.'], behind: ['Behind plan.', 'Bagud.'], stuck: ['Stuck for now.', 'Står i stampe lige nu.'], down: ['Going down lately.', 'Gået ned på det sidste.'],
  early: ['Too early to say.', 'For tidligt at sige.'], noDate: ['On the way.', 'På vej.'], datePassed: ['The date has passed.', 'Datoen er passeret.'], cantJudge: ['Can’t say yet.', 'Kan ikke siges endnu.'],
};
/** How a goal is going, in one short line: the reason when it can't be judged, else the pace. */
export const paceLine = (g: GoalView, lang: Lang) => (g.why ? (lang === 'da' ? DA_WHY : EN_WHY)[g.why] : PACE[g.pace][lang === 'da' ? 1 : 0]);

const TARGET: Record<Suggestion['kind'], [string, string]> = {
  first: ['First time: find a weight that fits', 'Første gang: find en vægt, der passer'],
  'add-weight': ['You reached the top of the range, so the weight goes up', 'Du nåede toppen, så vægten går op'],
  'less-help': ['You reached the top of the range, so the help goes down', 'Du nåede toppen, så hjælpen går ned'],
  'add-reps': ['Same as last time, one more rep', 'Som sidst, én gentagelse mere'],
  usual: ['Last time was a little below your usual. One more rep than your usual', 'Sidst var lidt under dit normale. Én gentagelse mere end normalt'],
  hold: ['Same weight until the reps are back up', 'Samme vægt, til gentagelserne er oppe igen'],
  stalled: ['It has stood still for three workouts. One more rep today', 'Den har stået stille i tre pas. Én gentagelse mere i dag'],
  back: ['Stuck under your rep range. A little lighter today, more reps', 'Står stille under dit gentagelsesmål. Lidt lettere i dag, flere gentagelser'],
  push: ['It has stood still for three workouts. A little heavier today, fewer reps', 'Den har stået stille i tre pas. Lidt tungere i dag, færre gentagelser'],
  again: ['Last time was lighter, so back to the weight from before', 'Sidst var lettere, så tilbage til vægten fra før'],
  ease: ['It has been a while, so start easier', 'Det er et stykke tid siden, så start lettere'],
};
/** Why the next workout asks for what it asks for, in one short line. */
export const targetLine = (x: Suggestion, lang: Lang) => (x.cutShort ? (lang === 'da' ? 'Sidst blev afbrudt, så det her følger gangen før' : 'Last time was cut short, so this follows the time before') : TARGET[x.kind][lang === 'da' ? 1 : 0]);

/** What a record was, in the set's own numbers: "82.5 kg", "+12.5 kg", "12 reps, +10 kg", "60 kg × 12". An estimate is told by the set it is from. */
export function bestText(t: Training, r: RecordBroken, s: Say, which: 'value' | 'previous' = 'value'): string {
  const v = r[which], own = t.info(r.exerciseId).logType === 'bodyweightReps', kg = which === 'value' ? r.kg : r.previousKg;
  if (r.kind === 'kg') return own && !v ? (s.lang === 'da' ? 'uden ekstra vægt' : 'no extra weight') : `${own ? '+' : ''}${load(v, s)}`;
  if (r.kind === 'duration') return fmtClock(v);
  if (r.kind === 'distance') return `${fmtNum(v / 1000, s.lang, 2)} km`;
  const reps = r.kind === 'e1rm' ? r.reps : v;
  return kg && !own ? `${load(kg, s)} × ${reps}` : `${num(reps ?? 0, s)} reps${kg ? `, +${load(kg, s)}` : ''}`;
}
/** The best thing about a workout ("New best in Bench press: 85 kg"). */
export function standoutLine(t: Training, x: Standout, s: Say): string {
  const da = s.lang === 'da';
  if (x.kind === 'back') return da ? `Første loggede pas i ${num(x.days, s)} dage` : `First logged session in ${num(x.days, s)} days`;
  if (x.kind === 'moreKilos') return da ? `${load(x.kilos, s)} mere end sidst` : `${load(x.kilos, s)} more than last time`;
  if (x.kind === 'moreReps') return da ? `${num(x.reps, s)} ${x.reps === 1 ? 'gentagelse' : 'gentagelser'} mere i ${lift(t, x.exerciseId, s)}` : `${num(x.reps, s)} more ${x.reps === 1 ? 'rep' : 'reps'} in ${lift(t, x.exerciseId, s)}`;
  const { kind, exerciseId } = x.record, name = lift(t, exerciseId, s);
  const what = bestText(t, x.record, s);
  // an estimate isn't something that was lifted, so it isn't given as a number that was
  if (kind === 'e1rm') return da ? `Dit stærkeste sæt i ${name}` : `Your strongest set in ${name}`;
  return da ? `Ny rekord i ${name}: ${what}` : `New best in ${name}: ${what}`;
}
