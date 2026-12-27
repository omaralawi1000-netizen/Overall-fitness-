// Plain: the week, day by day, and everything that can be changed about it by hand: what a day is (once or every week),
// moving, skipping, one more session, a break, and a starter plan (docs/week.md).
import { useState } from 'react';
import type { ActivityType, PauseReason, Plan } from '../../../engine/model';
import { ACTIVITY_NAMES } from '../../../engine/logActivity';
import { buildStarter, saveStarter, type Access, type Goal, type Starter } from '../../../engine/starter';
import { addDays, weekdayOf } from '../../../engine/time';
import { routineList } from '../../../engine/training';
import { addExtra, didNotTrain, firstWeek, fromThePlan, move, nextInRotation, occurrenceId, pause, pauseOn, resume, setDay, setRotation, setSport, setSportTime, setWeek, skip, weekOf, weekPlan, type Clash, type DayPlan, type PlannedItem, type Scope } from '../../../engine/week';
import { push, toast } from '../../nav';
import { Screen, Section } from '../../ui/Screen';
import { expandWorkout, useTrain, type TrainData } from '../train/data';
import { now, openForm, openMenu, Rows, save, saveOrSay, Stepper, type FieldSpec } from './kit';
import { openPastWorkout, openPractice, sportName } from './Log';
import { RoutinesPage } from './Routines';
import { clockText, dateText, dayText, L, readClock, WEEKDAYS, whyText } from './say';
import { WorkoutPage } from './Workout';

const STATE: Record<DayPlan['state'], string> = {
  now: L('Under way', 'I gang'), planned: L('Planned', 'Planlagt'), done: L('Done', 'Lavet'), other: L('Trained, something else', 'Trænet noget andet'), off: L('Didn’t train', 'Trænede ikke'),
  notLogged: L('Not logged', 'Ikke logget'), rest: L('Rest day', 'Hviledag'), open: L('Any day will do', 'Alle dage kan bruges'), paused: L('Break', 'Pause'), none: L('No plan yet', 'Ingen plan endnu'),
};
const ITEM: Record<PlannedItem['state'], string> = { planned: L('Planned', 'Planlagt'), now: L('Under way', 'I gang'), done: L('Done', 'Lavet'), instead: L('Something else was done', 'Noget andet blev lavet'), notLogged: L('Not logged', 'Ikke logget'), off: L('Didn’t do it', 'Ikke lavet') };
const REASON: [PauseReason, string][] = [['sick', L('Ill', 'Syg')], ['holiday', L('Holiday', 'Ferie')], ['injury', L('Injury', 'Skade')], ['other', L('Other', 'Andet')]];
const nameOf = (i: PlannedItem) => i.routine?.name ?? sportName(i.sport!);
const SCOPE: [Scope, string][] = [['once', L('This day only', 'Kun denne dag')], ['weekly', L('Every week', 'Hver uge')]];
const LIFT_FREE = 'rest';
const SPORTS = (Object.keys(ACTIVITY_NAMES) as ActivityType[]).filter((t) => t !== 'warmup' && t !== 'other');

/** Move it. A day that already has a workout asks what to do with the two of them. */
function openMove(d: TrainData, i: PlannedItem) {
  const go = (to: string, scope: Scope, clash?: Clash) => save((c) => move(c.records, { today: c.today, day: i.day, key: i.key, to, scope, ...(clash ? { clash } : {}) }));
  openForm({
    title: L(`Move ${nameOf(i)}`, `Flyt ${nameOf(i)}`),
    fields: [{ key: 'to', label: L('To', 'Til'), kind: 'day', value: i.day < d.today ? d.today : i.day, today: d.today, min: d.today, max: addDays(d.today, 60) }, { key: 'scope', label: L('How far', 'Hvor længe'), kind: 'choice', options: SCOPE, value: 'once' }],
    button: L('Move', 'Flyt'),
    save: async (v) => {
      const { records, today } = await now(), scope = v.scope as Scope;
      const r = move(records, { today, day: i.day, key: i.key, to: v.to, scope });
      if (r.ok || r.why !== 'taken' || !r.choices?.length) return go(v.to, scope);
      const other = r.by ? nameOf(r.by) : L('the other one', 'den anden');
      const say: Record<Clash, string> = { swap: L(`Swap the two days`, 'Byt de to dage'), both: L('Do both that day', 'Lav begge den dag'), replace: L(`Instead of ${other}`, `I stedet for ${other}`) };
      openMenu({ title: L(`${dayText(v.to, today)} has ${other}`, `${dayText(v.to, today)} har ${other}`), items: r.choices.map((x) => ({ label: say[x], onPress: () => void go(v.to, scope, x).then((no) => { if (no) toast(no); }) })) });
      return null;
    },
  });
}

function openItem(d: TrainData, i: PlannedItem) {
  if (i.state === 'done' && i.by) {
    if (d.records.some((r) => r.id === i.by && r.kind === 'session')) { const by = i.by; push(() => <WorkoutPage id={by} />); return; }
    void openPractice(occurrenceId(i)); return;
  }
  // under way: the workout itself
  if (i.state === 'now' && i.routine) return expandWorkout();
  const ahead = i.day >= d.today;
  openMenu({ title: nameOf(i), note: `${dayText(i.day, d.today)} · ${ITEM[i.state]}`, items: [
    ...(i.day <= d.today ? [{ label: L('Log it', 'Log den'), stays: true, onPress: () => void (i.sport ? openPractice(occurrenceId(i)) : openPastWorkout(i.day, i.routine)) }] : []),
    { label: L('Move', 'Flyt'), stays: true, onPress: () => openMove(d, i) },
    ...(i.sport && ahead ? [{ label: L('Set the time', 'Sæt tiden'), stays: true, onPress: () => openForm({ title: nameOf(i), fields: [{ key: 'time', label: L('Starts at (empty: no time)', 'Starter kl. (tom: ingen tid)'), kind: 'time', value: i.time ?? '' }, { key: 'scope', label: L('How far', 'Hvor længe'), kind: 'choice', options: SCOPE, value: 'once' }],
      save: (v) => { const t = v.time.trim() ? readClock(v.time) : null; return t === undefined ? whyText('badTime') : save((c) => setSportTime(c.records, { today: c.today, day: i.day, key: i.key, time: t && clockText(t), scope: v.scope as Scope })); } }) }] : []),
    { label: ahead ? L('Skip it this time', 'Spring den over denne gang') : L('I didn’t do it', 'Jeg lavede den ikke'), onPress: () => saveOrSay((c) => skip(c.records, { today: c.today, day: i.day, key: i.key })) },
  ] });
}

function openDaySheet(d: TrainData, p: DayPlan) {
  const { day } = p, routines = routineList(d.records), main = p.items.find((i) => i.key === 'main')?.routine;
  const wd = WEEKDAYS[weekdayOf(day)];
  openMenu({ title: dayText(day, d.today), note: STATE[p.state], items: [
    ...(day >= d.today ? [
      { label: L('Choose the workout', 'Vælg træningen'), stays: true, onPress: () => openForm({
        title: dayText(day, d.today),
        fields: [{ key: 'r', label: L('Workout', 'Træning'), kind: 'choice', options: [[LIFT_FREE, L('No lifting', 'Ingen styrke')], ...routines.map((r): [string, string] => [r.id, r.name])], value: main ? main.basedOn ?? main.id : LIFT_FREE },
          { key: 'scope', label: L('How far', 'Hvor længe'), kind: 'choice', options: [['once', L('This day only', 'Kun denne dag')], ['weekly', L(`Every ${wd}`, `Hver ${wd.toLowerCase()}`)]], value: 'once' }],
        save: (v) => save((c) => setDay(c.records, { today: c.today, day, routineId: v.r === LIFT_FREE ? null : v.r, scope: v.scope as Scope })),
      }) },
      { label: L('Add a sport or another workout', 'Tilføj sport eller en træning mere'), stays: true, onPress: () => openForm({
        title: dayText(day, d.today),
        fields: [{ key: 'x', label: L('What', 'Hvad'), kind: 'choice', options: [...SPORTS.map((s): [string, string] => [s, sportName(s)]), ...routines.map((r): [string, string] => [r.id, r.name])], value: 'wrestling' },
          { key: 'time', label: L('Starts at (sport, if you know)', 'Starter kl. (sport, hvis du ved det)'), kind: 'time' },
          { key: 'scope', label: L('How far (sport)', 'Hvor længe (sport)'), kind: 'choice', options: [['once', L('This day only', 'Kun denne dag')], ['weekly', L(`Every ${wd}`, `Hver ${wd.toLowerCase()}`)]], value: 'once' }],
        button: L('Add', 'Tilføj'),
        save: (v) => {
          const t = v.time.trim() ? readClock(v.time) : null, sport = SPORTS.find((s) => s === v.x), time = t ? clockText(t) : undefined;
          if (t === undefined) return whyText('badTime');
          if (v.scope === 'weekly') return sport ? save((c) => setSport(c.records, { today: c.today, weekday: weekdayOf(day), sport, on: true, ...(time ? { time } : {}) })) : L('For a workout every week, use Choose the workout.', 'Brug Vælg træningen til en træning hver uge.');
          return save((c) => addExtra(c.records, { today: c.today, day, ...(sport ? { sport, ...(time ? { time } : {}) } : { routineId: v.x }) }));
        },
      }) },
    ] : []),
    ...(day <= d.today ? [
      { label: L('Log a workout you did', 'Log en træning, du har lavet'), stays: true, onPress: () => void openPastWorkout(day) },
      { label: L('I didn’t train', 'Jeg trænede ikke'), onPress: () => saveOrSay((c) => didNotTrain(c.records, { today: c.today, day })) },
    ] : []),
    ...p.items.filter((i) => i.sport && i.from === 'week' && day >= d.today).map((i) => ({ label: L(`No ${nameOf(i).toLowerCase()} on ${wd}s any more`, `Ikke mere ${nameOf(i).toLowerCase()} om ${wd.toLowerCase()}en`), danger: true, onPress: () => saveOrSay((c) => setSport(c.records, { today: c.today, weekday: weekdayOf(day), sport: i.sport!, on: false })) })),
  ] });
}

export function WeekPage() {
  const d = useTrain();
  const thisWeek = weekOf(d.records, d.today);
  const [from, setFrom] = useState(() => firstWeek(d.records, d.today));
  const days = weekPlan(d.records, from, d.today);
  const plan = d.records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
  const turn = plan?.mode === 'rotation' ? inTurn(d) : [];
  const off = pauseOn(plan?.pauses, d.today) ?? plan?.pauses?.find((x) => x.from > d.today);
  return (
    <Screen title={L('Your week', 'Din uge')} back>
      <Stepper text={from === thisWeek ? L('This week', 'Denne uge') : from === addDays(thisWeek, 7) ? L('Next week', 'Næste uge') : `${dateText(from)} – ${dateText(addDays(from, 6))}`} onBack={() => setFrom(addDays(from, -7))} onNext={() => setFrom(addDays(from, 7))} />
      {fromThePlan(days, d.today).map((p) => (
        <Section key={p.day} title={dayText(p.day, d.today)}>
          <Rows items={[
            ...p.items.map((i) => ({ key: i.key, label: nameOf(i), sub: [i.time, i.from === 'moved' ? L(`moved from ${dateText(i.originDay ?? p.day)}`, `flyttet fra ${dateText(i.originDay ?? p.day)}`) : '', i.onlyToday ? L('changed for this day', 'ændret for denne dag') : ''].filter(Boolean).join(' · ') || undefined, value: ITEM[i.state], onPress: () => openItem(d, i) })),
            { key: 'day', label: p.items.length ? L('Change this day', 'Skift dagen') : STATE[p.state], sub: p.unplanned.length ? L(`${p.unplanned.length} logged that ${p.unplanned.length === 1 ? 'wasn’t' : 'weren’t'} planned`, `${p.unplanned.length} logget, som ikke var planlagt`) : undefined, onPress: () => openDaySheet(d, p) },
          ]} />
        </Section>
      ))}
      <Section title={L('Your plan', 'Din plan')}>
        <Rows items={[
          off ? { key: 'back', label: L('I’m back: end the break', 'Jeg er tilbage: slut pausen'), sub: `${dateText(off.from)} – ${off.to ? dateText(off.to) : L('until you say', 'til du siger til')}`, onPress: () => saveOrSay((c) => resume(c.records, { today: c.today })) }
            : { key: 'break', label: L('Take a break', 'Hold pause'), sub: L('Ill, on holiday or injured', 'Syg, på ferie eller skadet'), onPress: () => openBreak(d) },
          { key: 'routines', label: L('Routines', 'Programmer'), onPress: () => push(() => <RoutinesPage />) },
          { key: 'turn', label: L('Train in turn, on any day', 'Træn på skift, på alle dage'), sub: turn.length ? `${turn.map((r) => r.name).join(', ')} · ${plan!.rotation.perWeek} ${L('a week', 'om ugen')}` : L('No fixed weekdays: next is the one after the last you did', 'Ingen faste dage: den næste er den efter den sidste, du lavede'), onPress: () => openTurn(d, plan) },
          ...(plan?.mode === 'rotation' ? [{ key: 'fixed', label: L('Back to fixed weekdays', 'Tilbage til faste ugedage'), onPress: () => saveOrSay((c) => setWeek(c.records, { today: c.today })) }] : []),
          { key: 'starter', label: L('Make a starter plan', 'Lav en startplan'), sub: L('A few questions, no AI. Your own routines stay.', 'Få spørgsmål, uden AI. Dine egne programmer bliver.'), onPress: () => openStarter() },
        ]} />
      </Section>
    </Screen>
  );
}

/** The routines trained in turn, the next one first. */
function inTurn(d: TrainData) {
  const plan = d.records.find((r): r is Plan => r.kind === 'plan' && !r.deleted), all = routineList(d.records);
  const order = (plan?.rotation.order ?? []).flatMap((id) => all.find((r) => r.id === id) ?? []);
  const at = Math.max(0, order.findIndex((r) => r.id === nextInRotation(d.records)?.id));
  return [...order.slice(at), ...order.slice(0, at)];
}
function openTurn(d: TrainData, plan?: Plan) {
  const all = routineList(d.records), had = inTurn(d), start = had.length ? had : all;
  if (!all.length) return toast(L('Make a routine first.', 'Lav et program først.'));
  const places = Array.from({ length: Math.min(7, Math.max(start.length, all.length)) }, (_, i) => `p${i}`);
  openForm({
    title: L('Train in turn', 'Træn på skift'), note: L('The first is your next workout. After the last one it starts over. Tap a chosen one to leave the place empty.', 'Den første er din næste træning. Efter den sidste begynder den forfra. Tryk på en valgt for at lade pladsen være tom.'),
    fields: [
      ...places.map((key, i): FieldSpec => ({ key, label: i ? L('Then', 'Derefter') : L('Next', 'Næste'), kind: 'choice', optional: true, options: all.map((r) => [r.id, r.name]), value: start[i]?.id ?? '' })),
      { key: 'week', label: L('Workouts a week', 'Træninger om ugen'), kind: 'choice', options: ['1', '2', '3', '4', '5', '6', '7'].map((n) => [n, n]), value: String(plan?.rotation.perWeek ?? 3) },
    ],
    save: (v) => {
      const order = places.map((p) => v[p]).filter(Boolean);
      return order.length ? save((c) => setRotation(c.records, { today: c.today, now: c.now, order, perWeek: Number(v.week) })) : L('Choose at least one.', 'Vælg mindst én.');
    },
  });
}

function openBreak(d: TrainData) {
  openForm({
    title: L('Take a break', 'Hold pause'), note: L('Nothing is planned in it, and nothing is asked about it. Your plan stays as it is.', 'Intet er planlagt i den, og der spørges ikke til den. Din plan bliver, som den er.'),
    fields: [
      { key: 'from', label: L('From', 'Fra'), kind: 'day', value: d.today, today: d.today },
      { key: 'open', label: L('Until', 'Til'), kind: 'choice', options: [['yes', L('I say I’m back', 'Jeg siger til')], ['no', L('This day:', 'Denne dag:')]], value: 'yes' },
      { key: 'to', label: L('Last day of it', 'Sidste dag'), kind: 'day', value: addDays(d.today, 6), today: d.today, min: d.today },
      { key: 'why', label: L('Why', 'Hvorfor'), kind: 'choice', options: REASON, optional: true },
    ],
    save: (v) => save((c) => pause(c.records, { today: c.today, from: v.from, ...(v.open === 'no' ? { to: v.to } : {}), ...(v.why ? { reason: v.why as PauseReason } : {}) })),
  });
}

const GOALS: [Goal, string][] = [['muscle', L('Muscle', 'Muskler')], ['strength', L('Strength', 'Styrke')], ['fatloss', L('Lose fat', 'Tabe fedt')], ['endurance', L('Endurance', 'Udholdenhed')], ['general', L('General', 'Generelt')]];
const ACCESS: [Access, string][] = [['fullGym', L('A full gym', 'Et fuldt center')], ['barbellHome', L('Barbell at home', 'Stang hjemme')], ['homeDumbbells', L('Dumbbells at home', 'Håndvægte hjemme')], ['bodyweight', L('Nothing', 'Ingenting')]];
function openStarter() {
  openForm({
    title: L('A starter plan', 'En startplan'), button: L('Show it', 'Vis den'),
    fields: [
      { key: 'goal', label: L('Goal', 'Mål'), kind: 'choice', options: GOALS, value: 'muscle' }, { key: 'days', label: L('Days a week', 'Dage om ugen'), kind: 'choice', options: ['1', '2', '3', '4', '5', '6'].map((n) => [n, n]), value: '3' },
      { key: 'level', label: L('Lifted before', 'Trænet før'), kind: 'choice', options: [['new', L('New to it', 'Ny')], ['some', L('Some', 'Lidt')], ['experienced', L('A lot', 'Meget')]], value: 'some' },
      { key: 'access', label: L('You have', 'Du har'), kind: 'choice', options: ACCESS, value: 'fullGym' }, { key: 'minutes', label: L('Minutes a workout', 'Minutter pr. træning'), kind: 'choice', options: ['30', '45', '60', '75', '90'].map((n) => [n, n]), value: '60' },
    ],
    save: async (v) => {
      // the sports he already has keep their days: the plan lifts around them
      const { records, today } = await now(), plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
      const sports = Object.entries(plan?.activities ?? {}).flatMap(([wd, xs]) => xs.map((sport) => ({ weekday: Number(wd), sport, ...(plan?.sportTimes?.[Number(wd)]?.[sport] ? { time: plan.sportTimes[Number(wd)][sport] } : {}) })));
      openStarterLook(buildStarter({ goal: v.goal as Goal, days: Number(v.days), experience: v.level as 'new', access: v.access as Access, minutes: Number(v.minutes), sports, from: weekdayOf(today) }));
      return null;
    },
  });
}
function openStarterLook(s: Starter) {
  openMenu({ title: L('Your starter plan', 'Din startplan'), note: L('A place to begin, not a tailored plan. It becomes your week from now on. Undo takes it all back.', 'Et sted at begynde, ikke en skræddersyet plan. Den bliver din uge fra nu. Fortryd tager det hele tilbage.'), items: [
    ...[1, 2, 3, 4, 5, 6, 0].flatMap((wd) => { const r = s.weekly[wd] ?? null, sp = s.sports.filter((x) => x.weekday === wd); return r === null && !sp.length ? [] : [{ label: WEEKDAYS[wd], value: [r === null ? '' : `${s.routines[r].name} · ${s.routines[r].minutes} min`, ...sp.map((x) => sportName(x.sport))].filter(Boolean).join(', ') }]; }),
    { label: L('Use this plan', 'Brug planen'), onPress: () => saveOrSay((c) => saveStarter(c.records, { today: c.today, starter: s })) },
  ] });
}
