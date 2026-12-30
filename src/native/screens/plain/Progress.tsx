// Plain: strength, goals and the weekly review. Every number and every judgement comes from src/progress
// (docs/progress-numbers.md); a number nobody knows is a word here, never a zero.
import { useMemo, useState } from 'react';
import type { MemoryCard } from '../../../engine/model';
import { setWeightStep } from '../../../engine/settings';
import { addDays, dateWords } from '../../../engine/time';
import { exerciseName, type ExerciseInfo } from '../../../engine/training';
import { displayToKg, displayToM, fmtNum, kgToDisplay, mToDisplay, parseDecimal, type DistanceUnit } from '../../../engine/units';
import { addGoal, changeGoal, endGoal, goalCards, goalProblem, goalWeight, newDay, newNumber, goals, removeGoal, withItsDay, type GoalInput, type GoalView } from '../../../progress/goals';
import { liftRecords, liftSessions, liftStatus, nextTarget, strength, type LiftTrend, type RecordKind } from '../../../progress/lifts';
import { muscleSets, readTraining, type Count, type Muscle, type Training } from '../../../progress/read';
import { pickFocus, review, reviewDue, type Outcome } from '../../../progress/review';
import { workoutMonths } from '../../../progress/week';
import { focusLine, muscleName, paceLine, targetLine } from '../../../progress/words';
import { push } from '../../nav';
import { Screen, Section } from '../../ui/Screen';
import { useTrain } from '../train/data';
import { nSets, tonnage } from '../train/words';
import { pickExercise } from './Exercises';
import { Button, Note, now, openForm, openMenu, Rows, save, saveOrSay, Stepper, type RowItem } from './kit';
import { cap, dateBox, dateText, dayText, distanceUnit, farText, L, lang, lengthText, loadText, monthText, readDate, setText, whyText } from './say';
import { WorkoutPage } from './Workout';

/** His training, read once per saved change. */
function useTraining() {
  const d = useTrain();
  return { d, t: useMemo(() => readTraining(d.records, { now: Date.now(), tz: d.tz }), [d]) };
}
const training = (c: { records: Training['records']; now: number; tz: string }) => readTraining(c.records, { now: c.now, tz: c.tz });
const counted = (c: Count, f: (n: number) => string) => (c.value === null ? L('Not known', 'Ukendt') : `${c.trust === 'atLeast' ? L('at least ', 'mindst ') : ''}${f(c.value)}`);
const n0 = (n: number) => fmtNum(n, lang, 0), n1 = (n: number) => fmtNum(n, lang, 1);

// ── every workout ────────────────────────────────────────

const MONTHS_AT_ONCE = 12;
export function WorkoutsPage() {
  const { d, t } = useTraining(), [find, setFind] = useState(''), [shown, setShown] = useState(MONTHS_AT_ONCE);
  const months = useMemo(() => workoutMonths(t, { find, lang }), [t, find]);
  const search = () => openForm({
    title: L('Find a workout', 'Find en træning'), fields: [{ key: 'q', label: L('Its name, or an exercise in it', 'Navnet, eller en øvelse i den'), kind: 'text', value: find }], button: L('Find', 'Find'),
    save: (v) => { setFind(v.q.trim()); setShown(MONTHS_AT_ONCE); return null; },
  });
  return (
    <Screen title={L('All workouts', 'Alle træninger')} back>
      <Rows items={[{ key: 'find', label: L('Find a workout or an exercise', 'Find en træning eller en øvelse'), value: find || undefined, onPress: search },
        ...(find ? [{ key: 'all', label: L('Show all', 'Vis alle'), onPress: () => setFind('') }] : [])]} />
      {months.length === 0 && <Note>{find ? L(`No workout with “${find}”.`, `Ingen træning med “${find}”.`) : L('Your finished workouts show up here.', 'Dine færdige træninger vises her.')}</Note>}
      {months.slice(0, shown).map((m) => (
        <Section key={m.month} title={`${monthText(m.month)} · ${m.workouts.length}`}>
          <Rows items={m.workouts.map((w) => ({
            key: w.id, label: w.name, sub: dayText(w.day, d.today), value: counted(w.ticked, (n) => nSets(n, lang)),
            onPress: () => push(() => <WorkoutPage id={w.id} />),
          }))} />
        </Section>
      ))}
      {months.length > shown && <Button quiet label={L('Show older', 'Vis ældre')} onPress={() => setShown(shown + MONTHS_AT_ONCE)} />}
    </Screen>
  );
}

// ── strength ─────────────────────────────────────────────

const TREND: Record<LiftTrend, string> = {
  none: '', away: L('Not done lately', 'Ikke lavet for nylig'), back: L('Just back', 'Lige tilbage'), early: L('Too early to say', 'For tidligt at sige'),
  up: L('Going up', 'Går op'), steady: L('Steady', 'Stabil'), stuck: L('Stuck', 'Står stille'), down: L('Going down', 'Går ned'),
};
const RECORD: Record<RecordKind, string> = { heaviest: L('Heaviest', 'Tungeste'), e1rm: L('Best estimated max', 'Bedste beregnede max'), reps: L('Most reps', 'Flest gentagelser'), time: L('Longest', 'Længst'), distance: L('Farthest', 'Længst'), leastHelp: L('Least help', 'Mindst hjælp') };

export function StrengthPage() {
  const { d, t } = useTraining(), s = useMemo(() => strength(t), [t]);
  return (
    <Screen title={L('Strength', 'Styrke')} back>
      {s.lifts.length > 0 && <Note>{[[s.up, L('going up', 'går op')], [s.steady, L('steady', 'stabile')], [s.stuck, L('stuck', 'står stille')], [s.down, L('going down', 'går ned')], [s.back, L('just back', 'lige tilbage')], [s.early, L('too early to say', 'for tidligt at sige')]].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(' · ')}{L('\nLooks at the last 8 weeks.', '\nSer på de sidste 8 uger.')}</Note>}
      <Rows empty={L('Your lifts show up here once you have logged a workout.', 'Dine løft kommer her, når du har logget en træning.')} items={s.lifts.map(({ exerciseId, status }) => ({
        key: exerciseId, label: exerciseName(t.info(exerciseId), d.lang), sub: `${status.sessions.length} ${L(status.sessions.length === 1 ? 'workout' : 'workouts', status.sessions.length === 1 ? 'træning' : 'træninger')}`,
        value: `${TREND[status.trend]}${status.changePct !== undefined ? ` ${status.changePct > 0 ? '+' : ''}${n1(status.changePct)} %` : ''}`, onPress: () => push(() => <LiftPage id={exerciseId} />) }))} />
    </Screen>
  );
}
/** The smallest plate or pin they have for this lift. */
const openStep = (x: ExerciseInfo, unit: 'kg' | 'lb') => openForm({
  title: L('Weight jump', 'Vægtspring'), note: L('How much this lift goes up by. Empty: Aven picks it.', 'Så meget går løftet op ad gangen. Tom: Aven vælger.'),
  fields: [{ key: 'v', label: unit, kind: 'number', value: x.stepKg ? fmtNum(kgToDisplay(x.stepKg, unit), lang, 2) : '' }],
  save: (v) => { const n = v.v.trim() ? parseDecimal(v.v) ?? NaN : null; return save((c) => setWeightStep(c.records, { exerciseId: x.id, kg: n === null ? null : displayToKg(n, unit) })); },
});
function LiftPage({ id }: { id: string }) {
  const { d, t } = useTraining(), x = t.info(id), status = liftStatus(t, id), next = nextTarget(t, id), far = distanceUnit(d.records);
  const value = (k: RecordKind, v: number) => (k === 'reps' ? `${v} reps` : k === 'time' ? lengthText(v / 60) : k === 'distance' ? farText(v, far) : loadText(v, d.unit));
  return (
    <Screen title={exerciseName(x, d.lang)} back>
      <Note>{TREND[status.trend] || L('Not done yet', 'Ikke lavet endnu')}</Note>
      <Section title={L('Next time', 'Næste gang')}>
        <Rows items={[{ key: 'n', label: targetLine(next, d.lang), value: next.sets[0] ? setText(x, next.sets[0], d.unit, far) : undefined },
          ...(x.logType === 'duration' || x.logType === 'distance' ? [] : [{ key: 'step', label: L('Weight jump', 'Vægtspring'), value: x.stepKg ? loadText(x.stepKg, d.unit) : L('Aven picks it', 'Aven vælger'), onPress: () => openStep(x, d.unit) }])]} />
      </Section>
      <Section title={L('Your best', 'Dit bedste')}>
        <Rows empty={L('None yet.', 'Intet endnu.')} items={liftRecords(t, id).map((r) => ({ key: r.kind, label: RECORD[r.kind], sub: dateText(r.day), value: value(r.kind, r.value), onPress: () => push(() => <WorkoutPage id={r.workoutId} />) }))} />
      </Section>
      <Section title={L('Every time', 'Alle gange')}>
        <Rows items={liftSessions(t, id).slice(-20).reverse().map((s) => ({ key: s.workoutId, label: dateText(s.day), sub: s.sets.map((y) => setText(x, y, d.unit, far)).join(', ') || undefined, onPress: () => push(() => <WorkoutPage id={s.workoutId} />) }))} />
      </Section>
    </Screen>
  );
}

// ── goals ────────────────────────────────────────────────

function amount(g: GoalView, v: number | undefined, unit: 'kg' | 'lb', far: DistanceUnit): string | undefined {
  if (v === undefined) return undefined;
  return g.unit === 'kg' ? `${loadText(v, unit)}${g.reps && g.kind === 'lift' ? ` × ${g.reps}` : ''}` : g.unit === 'sec' ? lengthText(v / 60) : g.unit === 'm' ? farText(v, far) : g.unit === 'reps' ? `${n0(v)} reps` : g.unit === 'sessions' ? `${n0(v)} ${L('a week', 'om ugen')}` : n1(v);
}
/** How it goes in a line, with the day it was reached, also when the weight has moved away again since. */
const goalLine = (g: GoalView, today: string) => {
  const line = paceLine(g, lang).replace(/\.$/, ''), on = g.reachedOn && dateWords(g.reachedOn, today, lang);
  return !on ? line : g.pace === 'reached' ? `${line} ${on}` : `${line} · ${L('reached', 'nået')} ${on}`;
};
function goalRow(g: GoalView, unit: 'kg' | 'lb', far: DistanceUnit, today: string): RowItem {
  const at = amount(g, g.now, unit, far), target = amount(g, g.target, unit, far), dated = withItsDay(g.text, g.by, today);
  return { key: g.id, label: dated ?? g.text, sub: [target ? `${at ?? L('now unknown', 'nu ukendt')} → ${target}` : '', goalLine(g, today), g.by && !dated ? `${L('by', 'senest')} ${dateWords(g.by, today, lang)}` : ''].filter(Boolean).join(' · '), value: g.percent !== undefined ? `${Math.round(g.percent)} %` : undefined };
}
/** The sheet to make or change a goal of one kind. */
function openGoal(t: Training, unit: 'kg' | 'lb', kind: GoalInput['kind'], card?: MemoryCard, exerciseId = card?.exerciseIds?.[0], start?: number) {
  const x = exerciseId ? t.info(exerciseId) : undefined, g = card?.goal ?? (start !== undefined ? { target: start, reps: undefined, weekly: undefined, by: undefined } : undefined), type = x?.logType, far = distanceUnit(t.records);
  const loaded = kind === 'weight' || type === 'weightReps' || type === 'bodyweightReps' || type === 'assisted', byReps = kind === 'lift' && loaded;
  const shown = g?.target === undefined ? '' : String(Math.round((loaded ? kgToDisplay(g.target, unit) : type === 'duration' ? g.target / 60 : type === 'distance' ? mToDisplay(g.target, far) : g.target) * 100) / 100);
  const label = kind === 'weekly' ? L('Times a week', 'Gange om ugen') : type === 'duration' ? L('Minutes', 'Minutter') : type === 'distance' ? far : type === 'assisted' ? L(`Help, ${unit}`, `Hjælp, ${unit}`) : unit;
  openForm({
    title: card ? L('Change the goal', 'Skift målet') : x ? exerciseName(x, lang) : L('A new goal', 'Et nyt mål'),
    fields: [
      ...(kind === 'words' ? [] : [{ key: 'target', label, kind: 'number' as const, value: shown }]), ...(byReps ? [{ key: 'reps', label: L('Reps', 'Gentagelser'), kind: 'number' as const, value: g?.reps ? String(g.reps) : '' }] : []),
      ...(kind === 'weekly' ? [{ key: 'weekly', label: L('Of what', 'Af hvad'), kind: 'choice' as const, value: g?.weekly ?? 'any', options: [['any', L('Any training', 'Al træning')], ['lifting', L('Lifting', 'Styrke')], ['sport', L('Sport', 'Sport')]] as [string, string][] }] : []),
      { key: 'by', label: L('By when (or empty)', 'Senest (eller tom)'), kind: 'text', hint: '1/3 2027', value: g?.by ? dateBox(g.by) : '' },
      { key: 'text', label: kind === 'words' ? L('The goal', 'Målet') : L('In your own words (or empty)', 'Med dine egne ord (eller tom)'), kind: 'text', value: card?.text ?? '' },
    ],
    save: (v) => {
      const raw = v.target?.trim() ? parseDecimal(v.target) ?? NaN : undefined, reps = v.reps?.trim() ? parseDecimal(v.reps) ?? NaN : undefined, by = v.by.trim() ? readDate(v.by, t.today) : undefined;
      if (v.by.trim() && !by) return L('Write the date like 1/3 2027.', 'Skriv datoen som 1/3 2027.');
      const target = raw === undefined ? undefined : loaded ? displayToKg(raw, unit) : type === 'duration' ? raw * 60 : type === 'distance' ? displayToM(raw, far) : raw;
      const words = kind === 'words' ? '' : kind === 'weight' ? `${L('Weigh', 'Veje')} ${v.target} ${unit}` : kind === 'weekly' ? `${v.target} ${L('times a week', 'gange om ugen')}`
        : `${exerciseName(x!, lang)}${raw !== undefined ? ` ${v.target} ${type === 'duration' ? 'min' : type === 'distance' ? far : unit}` : ''}${reps !== undefined ? ` × ${v.reps}` : ''}`;
      // their own words follow a new number and a new date, unless they rewrote them themselves
      const followed = card && v.text.trim() === card.text ? newDay(newNumber(newNumber(card.text, shown, v.target ?? ''), g?.reps ? `× ${g.reps}` : '', v.reps?.trim() ? `× ${v.reps.trim()}` : ''), g?.by, by, t.today) : v.text.trim();
      const input: GoalInput = { text: followed || words, kind, ...(target !== undefined ? { target } : {}), ...(reps !== undefined ? { reps } : {}), ...(kind === 'lift' ? { exerciseId } : {}), ...(kind === 'weekly' ? { weekly: v.weekly as 'any' } : {}), ...(by ? { by } : {}) };
      const wrong = goalProblem(t, input);
      if (wrong) return whyText(wrong);
      return save((c) => {
        const live = training(c), old = card && live.records.find((r): r is MemoryCard => r.id === card.id && r.kind === 'memory' && !r.deleted);
        if (card && !old) return { ok: false, why: 'missing' };
        return old ? changeGoal(live, old, input, `${L('Changed goal:', 'Skiftede mål:')} ${input.text}`) : addGoal(live, input, `${L('New goal:', 'Nyt mål:')} ${input.text}`);
      });
    },
  });
}
/** There is one goal weight: the goal that is there is changed, and the number from old Aven only fills in the first one. */
export function openGoalWeight(t: Training, unit: 'kg' | 'lb') {
  const was = goalWeight(t);
  openGoal(t, unit, 'weight', was?.card, undefined, was?.kg);
}
export function GoalsPage() {
  const { d, t } = useTraining(), open = goals(t), cards = goalCards(t, { all: true });
  const act = (id: string, f: (live: Training, card: MemoryCard) => ReturnType<typeof removeGoal>) => saveOrSay((c) => { const live = training(c), card = live.records.find((r): r is MemoryCard => r.id === id && r.kind === 'memory' && !r.deleted); return card ? f(live, card) : { ok: false, why: 'missing' }; });
  return (
    <Screen title={L('Goals', 'Mål')} back>
      <Rows empty={L('No goals yet.', 'Ingen mål endnu.')} items={open.map((g) => ({ ...goalRow(g, d.unit, distanceUnit(d.records), d.today), onPress: () => { const card = cards.find((c) => c.id === g.id)!; openMenu({ title: g.text, note: goalLine(g, d.today), items: [
        { label: L('Change it', 'Skift det'), stays: true, onPress: () => openGoal(t, d.unit, g.kind, card) },
        { label: L('It’s done', 'Det er nået'), onPress: () => act(g.id, (l, c) => endGoal(l, c, 'done', `${L('Reached:', 'Nået:')} ${g.text}`)) },
        { label: L('Let it go', 'Drop det'), onPress: () => act(g.id, (l, c) => endGoal(l, c, 'dropped', `${L('Let go:', 'Droppet:')} ${g.text}`)) },
        { label: L('Delete', 'Slet'), danger: true, onPress: () => act(g.id, (_l, c) => removeGoal(c, `${L('Deleted goal:', 'Slettede mål:')} ${g.text}`)) },
      ] }); } }))} />
      <Button label={L('A new goal', 'Et nyt mål')} onPress={() => openMenu({ title: L('A goal for', 'Et mål for'), items: [
        { label: L('A lift', 'Et løft'), stays: true, // an exercise made a moment ago is only in the records as they are now
          onPress: () => pickExercise(d.records, (id) => void now().then((c) => openGoal(training(c), d.unit, 'lift', undefined, id))) },
        { label: L('Body weight', 'Kropsvægt'), stays: true, onPress: () => openGoalWeight(t, d.unit) },
        { label: L('How often you train', 'Hvor tit du træner'), stays: true, onPress: () => openGoal(t, d.unit, 'weekly') },
        { label: L('Something else', 'Noget andet'), stays: true, onPress: () => openGoal(t, d.unit, 'words') },
      ] })} />
    </Screen>
  );
}

// ── the weekly review ────────────────────────────────────

const OUTCOME: Record<Outcome, string> = { yes: L('Yes', 'Ja'), no: L('No', 'Nej'), notLogged: L('Not logged', 'Ikke logget'), running: L('Still going', 'I gang'), unknown: L('Can’t tell', 'Kan ikke ses') };

export function ReviewPage() {
  const { d, t } = useTraining();
  const [from, setFrom] = useState(() => reviewDue(t) ?? t.weekOf(t.today));
  const r = useMemo(() => review(t, from), [t, from]), w = r.week, thisWeek = t.weekOf(t.today), next = addDays(w.from, 7), say = { lang, unit: d.unit };
  // the ones chosen here, by their place; what was kept before stays until he saves
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const id = (i: number) => `${w.from}:${i}`, picks = r.next.filter((_, i) => chosen[id(i)]);
  const usual = (n: number | undefined, f: (n: number) => string) => (n === undefined ? undefined : `${L('usually', 'normalt')} ${f(n)}`);
  const muscles = Object.entries(muscleSets(t, w.workouts).sets).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return (
    <Screen title={L('Weekly review', 'Ugens tilbageblik')} back>
      <Stepper text={from === thisWeek ? L('This week so far', 'Denne uge indtil nu') : `${dateText(w.from)} – ${dateText(w.to)}`} onBack={() => setFrom(addDays(w.from, -7))} onNext={from < thisWeek ? () => setFrom(next) : undefined} />
      <Section title={L('Training', 'Træning')}>
        <Rows items={[
          { key: 'w', label: L('Workouts', 'Træninger'), sub: usual(r.usual?.workouts, n1), value: String(w.workouts.length) },
          { key: 'p', label: L('Sport', 'Sport'), value: String(w.practices.length) },
          // the plan holds workouts and sports, so it is a line of its own
          ...(r.plan ? [{ key: 'pl', label: L('Done from your plan', 'Lavet af din plan'), sub: r.plan.notLogged ? `${r.plan.notLogged} ${L('not logged', 'ikke logget')}` : undefined, value: `${r.plan.done} ${L('of', 'af')} ${r.plan.planned}` }] : []),
          { key: 'm', label: L('Time', 'Tid'), value: counted(w.minutes, lengthText) },
          { key: 's', label: L('Working sets', 'Arbejdssæt'), sub: usual(r.usual?.sets, n0), value: counted(w.sets, n0) },
          { key: 'k', label: L('Lifted', 'Løftet'), sub: usual(r.usual?.kilos, (n) => tonnage(n, d.unit, d.lang)), value: counted(w.kilos, (n) => tonnage(n, d.unit, d.lang)) },
          { key: 'r', label: L('New bests', 'Nye rekorder'), sub: w.records.length ? [...new Set(w.records.map((x) => exerciseName(t.info(x.exerciseId), d.lang)))].join(', ') : undefined, value: String(w.records.length) },
          { key: 'st', label: L('Weeks in a row', 'Uger i træk'), sub: L(`with ${r.streak.target} sessions or more`, `med ${r.streak.target} pas eller flere`), value: String(r.streak.weeks) },
        ]} />
      </Section>
      {muscles.length > 0 && <Section title={L('Working sets by muscle', 'Arbejdssæt pr. muskel')}><Rows items={muscles.map(([m, n]) => ({ key: m, label: cap(muscleName(m as Muscle, lang)), sub: usual(r.usual?.muscles?.[m as Muscle], n1), value: n1(n) }))} /></Section>}
      <Section title={L('Food and weight', 'Mad og vægt')}>
        <Rows items={[
          { key: 'f', label: L('Days with food logged', 'Dage med mad logget'), sub: `${r.food.daysComplete} ${L('marked as everything', 'markeret som alt')}`, value: `${r.food.daysLogged} ${L('of', 'af')} 7` },
          ...(r.food.kcal ? [{ key: 'kcal', label: L('kcal a day', 'kcal om dagen'), sub: r.food.kcal.basis === 'complete' ? L('whole days only', 'kun hele dage') : L('from what is logged', 'ud fra det loggede'), value: n0(r.food.kcal.value) }] : []),
          ...(r.food.protein ? [{ key: 'prot', label: L('Protein a day', 'Protein om dagen'), sub: r.food.proteinGoal ? `${L('Goal', 'Mål')} ${r.food.proteinGoal} g` : undefined, value: `${n0(r.food.protein.value)} g` }] : []),
          { key: 'kg', label: L('Body weight', 'Kropsvægt'), sub: r.weight ? L('trend of the last 4 weeks', 'udvikling over 4 uger') : L('It takes 6 weigh-ins over 2 weeks.', 'Det kræver 6 vejninger over 2 uger.'), value: r.weight ? `${r.weight.kgPerWeek > 0 ? '+' : ''}${loadText(r.weight.kgPerWeek, d.unit)} ${L('a week', 'om ugen')}` : L('Not known', 'Ukendt') },
        ]} />
      </Section>
      {r.goals.length > 0 && <Section title={L('Goals', 'Mål')}><Rows items={r.goals.map((g) => goalRow(g, d.unit, distanceUnit(d.records), d.today))} /></Section>}
      {r.results.length > 0 && <Section title={L('What you picked for this week', 'Det du valgte til denne uge')}><Rows items={r.results.map((x) => ({ key: x.cardId, label: x.text, value: OUTCOME[x.outcome] }))} /></Section>}
      <Section title={L(`For the week of ${dateText(next)}`, `Til ugen fra ${dateText(next)}`)}>
        <Rows empty={L('Nothing stands out.', 'Intet springer i øjnene.')} items={r.next.map((p, i) => ({ key: id(i), label: focusLine(t, p.focus, say), on: !!chosen[id(i)], onPress: () => setChosen((c) => ({ ...c, [id(i)]: !c[id(i)] })) }))} />
        {picks.length > 0 && <Button label={L('Keep these for the week', 'Gem dem til ugen')} onPress={() => saveOrSay((c) => { const live = training(c); return pickFocus(live, next, picks.map((p) => ({ focus: p.focus, text: focusLine(live, p.focus, say) })), L('Picked for the week', 'Valgt til ugen')); })} />}
      </Section>
    </Screen>
  );
}
