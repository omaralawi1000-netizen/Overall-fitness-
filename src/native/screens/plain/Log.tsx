// Plain: a day as it was logged (food, sleep, sport, weigh-ins, water, body measurements and workouts), with everything on it open to
// fix or take away, and a button for each thing that can be logged by hand, today or on a day before
// (docs/engine/LOGGING.md).
import { useMemo, useState } from 'react';
import { dayLog, BODY_PARTS, fixMeasurement, fixWater, fixWeight, glasses, logMeasurements, logSleep, logWater, logWeight, onTheScales, practicesOf, removeEntry, samePractice, settingsIn, tellApart, type BodyPart } from '../../../engine/log';
import { ACTIVITY_NAMES, fixActivity, logActivity, logPractice, plannedPractices, type ActivityDetails } from '../../../engine/logActivity';
import { draftWorkout, logWorkout } from '../../../engine/logWorkout';
import { kindOf } from '../../../engine/parse/sport';
import type { Activity, ActivityType, AnyRecord, Bodyweight, HealthDay, Measurement, Routine, Water } from '../../../engine/model';
import { addDays, deviceTz, wallClock } from '../../../engine/time';
import { routineList, tally } from '../../../engine/training';
import { cmToDisplay, fmtNum, kgToDisplay, parseDecimal, parseNum } from '../../../engine/units';
import type { When } from '../../../engine/when';
import { trainedSec } from '../../../engine/workout';
import { amountLabel, dayView } from '../../../food/day';
import { loggedName } from '../../../food/library';
import { defaultMeal } from '../../../food/log';
import { nightOn, type LastNight, type Night } from '../../../health/sleep';
import { push } from '../../nav';
import { Screen, Section } from '../../ui/Screen';
import { openAddFood, openLoggedFood } from '../food/AddFood';
import { useTrain } from '../train/data';
import { nSets, tonnage } from '../train/words';
import { Button, Note, now, openForm, openMenu, Rows, save, saveOrSay, Stepper, type FieldSpec, type Say } from './kit';
import { cap, clockText, dayText, L, lang, lengthText, readClock, whyText } from './say';
import { WorkoutPage } from './Workout';

/** A number box: empty is "not said" (undefined), or "take it off" (null) in a fix. Words are NaN, which every check refuses. */
const num = (s: string) => (s.trim() ? parseNum(s) ?? NaN : undefined);
/** "0,125" km is 125 m, never 125 km */
const far = (s: string) => (s.trim() ? parseDecimal(s) ?? NaN : undefined);
const orOff = (s: string) => num(s) ?? null;
const clockAt = (ms: number | undefined, tz: string) => (ms === undefined ? '' : clockText(wallClock(ms, tz)));

/**
 * The day and, when it was said, the time. "Today" is asked at the save: a sheet opened before the day began again and
 * saved after it still means the day it shows (GPT, 22 Dec). A time that can't be read is said, never dropped.
 */
const whenOf = (v: Record<string, string>, c: { today: string }): When => {
  const start = v.time?.trim() ? readClock(v.time) : undefined;
  return { ...(v.day !== c.today || start ? { day: v.day } : {}), ...(start ? { start } : {}) };
};
const timeWrong = (v: Record<string, string>) => !!v.time?.trim() && !readClock(v.time);
const dayField = (day: string, today: string): FieldSpec => ({ key: 'day', label: L('Day', 'Dag'), kind: 'day', value: day, today, max: today });
const timeField = (label: string, value = ''): FieldSpec => ({ key: 'time', label, kind: 'time', value });
const badTime = () => whyText('badTime');

// ── weight, water, measurements ──────────────────────────

/** Weigh in: from the home's weight number, You or a day. */
export async function openWeight(day?: string, had?: Bodyweight) {
  const { today, records } = await now(), unit = settingsIn(records)?.units.weight ?? 'kg';
  // the number as it was written; one that isn't touched is never sent back rounded
  const was = had ? String(had.entered?.unit === unit ? had.entered.value : Math.round(kgToDisplay(had.kg, unit) * 10) / 10) : '';
  openForm({
    title: L('Weight', 'Vægt'),
    fields: [{ key: 'v', label: unit, kind: 'number', value: was }, dayField(had?.day ?? day ?? today, today)],
    save: (v) => save((c) => (had
      ? fixWeight(c, had.id, { ...(v.v !== was ? { value: num(v.v) ?? NaN, unit } : {}), ...(v.day !== had.day ? { when: { day: v.day } } : {}) })
      : logWeight(c, { value: num(v.v) ?? NaN, unit, when: whenOf(v, c) }))),
    more: had ? [remove(had.id)] : undefined,
  });
}
/** Today's weight, scrolled to on Home (in his own unit): saved at once; the note with Undo comes when the pop-up is back in its widget. */
export const weighed = (value: number, note?: Say) => saveOrSay((c) => onTheScales(c, { value }), 600, note, `weight ${value}`);
/** A night nobody measured, from the page about his sleep on Home: in minutes, on the day he got up, and between which hours. (Home itself waits with the note until the pop-up is back where it came from.) */
export const sleptFor = (day: string, minutes: number, from: { asleep: number; up: number }, note?: Say) => saveOrSay((c) => logSleep(c, { minutes, day, from }), 0, note, `night ${day} ${minutes} ${from.asleep}`);
/** Something he did without the app, from the page about his week on Home (src/home/small.ts): "r:" a routine, whose sets he can write afterwards, "p:" a practice that stands in his plan, "s:" another sport. */
export const didIt = (what: string, day: string, minutes: number, note?: Say) => saveOrSay((c) => {
  const id = what.slice(2), when = day === c.today ? {} : { when: { day } };
  if (what.startsWith('p:')) return logPractice(c, id, { minutes });
  if (what.startsWith('s:')) return logActivity(c, { type: id as ActivityType, minutes, ...when });
  return logWorkout(c, { routineId: id, minutes, ...when, exercises: draftWorkout(c.records, { routineId: id, day }).exercises.map((x) => ({ exerciseId: x.exerciseId, sets: [] })) });
}, 0, note, `did ${what} ${day} ${minutes}`);
const remove = (id: string) => ({ label: L('Remove', 'Fjern'), danger: true, onPress: () => save((c) => removeEntry(c, id)) });

async function openWater(day: string, today: string, had?: Water) {
  const usual = had ? had.ml : glasses((await now()).records)[0];
  openForm({
    title: L('Water', 'Vand'), fields: [{ key: 'v', label: 'ml', kind: 'number', value: String(usual) }, dayField(day, today)],
    save: (v) => save((c) => (had ? fixWater(c, had.id, { ...(v.v !== String(had.ml) ? { ml: num(v.v) ?? NaN } : {}), ...(v.day !== had.day ? { when: { day: v.day } } : {}) }) : logWater(c, { ml: num(v.v) ?? NaN, when: whenOf(v, c) }))),
    more: had ? [remove(had.id)] : undefined,
  });
}
/** A night in hours and minutes, on the day they got up: from a day, or from Sleep and recovery. */
export function openSleep(day: string, today: string, had?: HealthDay, /** what the watch says of this day's sleep */ seen?: LastNight) {
  const was = had?.sleepMin ?? (seen?.state === 'known' ? seen.night.minutes - (seen.night.napMin ?? 0) : undefined), one = !!had || !!seen;
  openForm({
    title: L('Sleep', 'Søvn'), note: !had && seen ? L('Measured, not written by you. What you write here counts instead.', 'Målt, ikke skrevet af dig. Det, du skriver her, tæller i stedet.') : L('How long you slept, on the day you got up.', 'Hvor længe du sov, på den dag du stod op.'),
    fields: [{ key: 'h', label: L('Hours', 'Timer'), kind: 'number', value: was === undefined ? '' : String(Math.floor(was / 60)) }, { key: 'm', label: L('Minutes', 'Minutter'), kind: 'number', beside: true, value: was === undefined ? '' : String(was % 60) },
      // a night is one number on its day: another day is another night
      ...(one ? [] : [dayField(day, today)])],
    save: (v) => {
      const minutes = (num(v.h) ?? 0) * 60 + (num(v.m) ?? 0);
      // looked at and left as it was measured: the watch's own night stays, with its times and stages
      return !had && seen && minutes === was ? null : save((c) => logSleep(c, { minutes, day: one ? day : v.day }));
    },
    more: had ? [{ label: L('Remove', 'Fjern'), danger: true, onPress: () => save((c) => logSleep(c, { minutes: null, day: had.day })) }] : undefined,
  });
}
const PARTS = Object.keys(BODY_PARTS) as BodyPart[];
async function openMeasure(day: string, today: string, had?: Measurement) {
  const { records } = await now(), unit = settingsIn(records)?.units.length ?? 'cm';
  const was = had ? String(had.entered?.unit === unit ? had.entered.value : Math.round(cmToDisplay(had.cm, unit) * 10) / 10) : '';
  openForm({
    title: had ? BODY_PARTS[had.part][lang] : L('Measurements', 'Mål'), note: had ? undefined : L('Fill in the ones you measured.', 'Udfyld dem, du har målt.'),
    fields: [...(had ? [{ key: 'v', label: unit, kind: 'number', value: was } as FieldSpec]
      : PARTS.map((p): FieldSpec => ({ key: p, label: `${BODY_PARTS[p][lang]}, ${unit}`, kind: 'number' }))), dayField(day, today)],
    save: (v) => save((c) => {
      if (had) return fixMeasurement(c, had.id, { ...(v.v !== was ? { value: num(v.v) ?? NaN, unit } : {}), ...(v.day !== had.day ? { when: { day: v.day } } : {}) });
      return logMeasurements(c, { values: Object.fromEntries(PARTS.flatMap((p) => { const n = num(v[p]); return n === undefined ? [] : [[p, n]]; })), unit, when: whenOf(v, c) });
    }),
    more: had ? [remove(had.id)] : undefined,
  });
}

// ── sport ────────────────────────────────────────────────

const SPORTS = (Object.keys(ACTIVITY_NAMES) as ActivityType[]).filter((t) => t !== 'warmup');
export const sportName = (t: ActivityType) => ACTIVITY_NAMES[t][lang];
const EFFORT: [string, string][] = [['1', L('Easy', 'Let')], ['2', L('Hard', 'Hårdt')], ['3', L('All out', 'Alt')]];

const details = (a?: Partial<Pick<Activity, 'durationSec' | 'distanceM' | 'rounds' | 'intensity' | 'note'>>, km = true): FieldSpec[] => [
  { key: 'minutes', label: L('Minutes', 'Minutter'), kind: 'number', value: a?.durationSec ? String(Math.round(a.durationSec / 60)) : '' },
  { key: 'distance', label: km ? 'km' : 'mi', kind: 'number', value: a?.distanceM ? String(Math.round(a.distanceM / (km ? 1 : 1.609344)) / 1000) : '' },
  { key: 'rounds', label: L('Rounds', 'Runder'), kind: 'number', value: a?.rounds ? String(a.rounds) : '' },
  { key: 'intensity', label: L('How hard', 'Hvor hårdt'), kind: 'choice', options: EFFORT, optional: true, value: a?.intensity ? String(a.intensity) : '' },
  { key: 'note', label: L('Note', 'Note'), kind: 'text', value: a?.note ?? '' },
];
const said = (v: Record<string, string>): ActivityDetails => ({
  ...(num(v.minutes) === undefined ? {} : { minutes: num(v.minutes) }), ...(far(v.distance) === undefined ? {} : { distance: { value: far(v.distance)! } }),
  ...(num(v.rounds) === undefined ? {} : { rounds: num(v.rounds) }), ...(v.intensity ? { intensity: Number(v.intensity) as 1 | 2 | 3 } : {}), ...(v.note.trim() ? { note: v.note } : {}),
});

export async function openSport(day: string, had?: Activity) {
  const { today, records } = await now(), km = settingsIn(records)?.units.distance !== 'mi';
  const was = had && { type: had.type as string, day: had.day ?? day, time: clockAt(had.startAt, had.tz), name: had.name ?? '' };
  const fields: FieldSpec[] = [
    { key: 'type', label: L('Sport', 'Sport'), kind: 'choice', options: SPORTS.map((t) => [t, sportName(t)]), value: had ? kindOf(had) : 'wrestling' },
    { key: 'name', label: L('What it was (for Activity)', 'Hvad det var (for Aktivitet)'), kind: 'text', value: had?.name ?? '' },
    ...details(had, km), dayField(was?.day ?? day, today), timeField(L('Started at (if you know)', 'Startede kl. (hvis du ved det)'), was?.time),
  ];
  openForm({
    title: had ? L('Fix', 'Ret') : L('Sport', 'Sport'), fields,
    save: (v) => {
      if (timeWrong(v)) return badTime();
      if (!had || !was) return save((c) => logActivity(c, { type: v.type as ActivityType, ...(v.name.trim() ? { name: v.name } : {}), ...said(v), when: whenOf(v, c) }));
      // only what was changed is sent, so a watch's own exact numbers stay as measured
      const first = Object.fromEntries(fields.map((f) => [f.key, f.value ?? ''])), did = (k: string) => v[k] !== first[k];
      return save((c) => fixActivity(c, had.id, {
        ...(did('type') ? { type: v.type as ActivityType } : {}), ...(did('name') ? { name: v.name.trim() || null } : {}),
        ...(did('minutes') ? { minutes: orOff(v.minutes) } : {}), ...(did('distance') ? { distance: v.distance.trim() ? { value: far(v.distance)! } : null } : {}),
        ...(did('rounds') ? { rounds: orOff(v.rounds) } : {}), ...(did('intensity') ? { intensity: v.intensity ? Number(v.intensity) as 1 | 2 | 3 : null } : {}), ...(did('note') ? { note: v.note.trim() || null } : {}),
        ...(did('day') || did('time') ? { when: { ...(did('day') ? { day: v.day } : {}), ...(did('time') ? { start: v.time.trim() ? readClock(v.time)! : null } : {}) } } : {}),
      }));
    },
    more: had ? [...twin(records, had), remove(had.id)] : undefined,
  });
}
/** The watch's record and the typed one count as one practice; when they were two, one tap says so. */
function twin(records: AnyRecord[], a: Activity) {
  const other = samePractice(records, a);
  return other ? [{ label: L('Not the same practice as the other one', 'Ikke samme træning som den anden'), onPress: () => save((c) => tellApart(c, a.id, other.id)) }] : [];
}

/** A planned practice (from the home's card or its day): the sport and the day are known, so one tap on Save is enough. */
export async function openPractice(id: string) {
  const { records } = await now(), day = id.split(':')[1], p = plannedPractices(records, day).find((x) => x.id === id);
  if (!p) return openDay(day);
  if (p.loggedId) { const a = records.find((r): r is Activity => r.id === p.loggedId && r.kind === 'activity'); return a ? openSport(day, a) : openDay(day); }
  const last = p.last?.durationSec ? L(`Last time: ${lengthText(p.last.durationSec / 60)}.`, `Sidst: ${lengthText(p.last.durationSec / 60)}.`) : '';
  openForm({
    title: sportName(p.type), note: [L('Leave a box empty if you don’t know.', 'Lad et felt stå tomt, hvis du ikke ved det.'), last].filter(Boolean).join(' '),
    fields: [...details(undefined, settingsIn(records)?.units.distance !== 'mi'), timeField(L('Started at (if you know)', 'Startede kl. (hvis du ved det)'))], button: L('I did it', 'Den er lavet'),
    save: (v) => {
      const start = v.time.trim() ? readClock(v.time) : undefined;
      return v.time.trim() && !start ? badTime() : save((c) => logPractice(c, id, { ...said(v), ...(start ? { start } : {}) }));
    },
  });
}

// ── a workout from before ────────────────────────────────

export async function openPastWorkout(day: string, planned?: Routine) {
  const { today, records } = await now(), all = routineList(records);
  // a day's own changed copy of a routine isn't in the list, but it is what was planned
  const routines = planned && !all.some((r) => r.id === planned.id) ? [planned, ...all] : all;
  openForm({
    title: L('A workout you did', 'En træning, du har lavet'),
    note: L('Save it, then open it to write or fix its sets.', 'Gem den, og åbn den for at skrive eller rette sæt.'),
    fields: [
      { key: 'routine', label: L('Routine', 'Program'), kind: 'choice', options: routines.map((r) => [r.id, r.name]), optional: true, value: planned?.id ?? '' },
      { key: 'name', label: L('Or a name', 'Eller et navn'), kind: 'text' },
      dayField(day, today), timeField(L('Started at (if you know)', 'Startede kl. (hvis du ved det)')),
      { key: 'minutes', label: L('Minutes', 'Minutter'), kind: 'number' },
      { key: 'sets', label: L('Sets', 'Sæt'), kind: 'choice', value: 'none', options: [['none', L('I’ll write them', 'Jeg skriver dem')], ['last', L('Same as last time', 'Som sidst')]] },
    ],
    save: async (v) => {
      if (timeWrong(v)) return badTime();
      let id = '';
      const no = await save((c) => {
        const draft = v.routine ? draftWorkout(c.records, { routineId: v.routine, day: v.day }) : { exercises: [] };
        const r = logWorkout(c, { ...(v.routine ? { routineId: v.routine } : {}), ...(v.name.trim() ? { name: v.name } : {}), when: whenOf(v, c), ...(num(v.minutes) === undefined ? {} : { minutes: num(v.minutes) }),
          exercises: draft.exercises.map((x) => ({ exerciseId: x.exerciseId, sets: v.sets === 'last' ? x.last?.sets ?? [] : [] })) });
        if (r.ok) id = r.id;
        return r;
      });
      if (!no) push(() => <WorkoutPage id={id} />);
      return no;
    },
  });
}

// ── the day ──────────────────────────────────────────────

const MEALS_DA: Record<string, string> = { breakfast: 'Morgenmad', lunch: 'Frokost', dinner: 'Aftensmad', snack: 'Snacks' };
const mealLabel = (m: { meal: string; name: string }) => L(m.name, MEALS_DA[m.meal] ?? m.name);
/** A night nobody measured asleep and awake in is only the time in bed. */
export const slept = (n: Night) => `${n.fromTimes === 'night' ? L('at most ', 'højst ') : ''}${lengthText(n.minutes)}`;
/** One day's sleep in a row, in the same words on Health, Sleep and recovery and in Your log: whatever sleep there is, is said. */
export function sleepSaid(n: LastNight): { value: string; sub?: string } {
  const nap = (m?: number) => (m ? L(`with a nap of ${lengthText(m)}`, `med en lur på ${lengthText(m)}`) : ''), line = (...xs: string[]) => xs.filter(Boolean).join(' · ') || undefined;
  switch (n.state) {
    case 'known': { const x = n.night; return { value: slept(x), sub: line(x.start !== undefined && x.end !== undefined && !x.napsInside ? L(`${clockAt(x.start, x.tz)} to ${clockAt(x.end, x.tz)}`, `${clockAt(x.start, x.tz)} til ${clockAt(x.end, x.tz)}`) : '', x.awakeMin ? `${L('awake', 'vågen')} ${lengthText(x.awakeMin)}` : '', nap(x.napMin), x.own ? L('as you wrote it', 'som du skrev det') : '') }; }
    case 'partial': return { value: lengthText(n.recordedMin), sub: line(L('The watch may have missed some of it', 'Uret kan have misset noget af den'), nap(n.napMin)) };
    case 'conflict': return { value: n.minutes.map(lengthText).join(' / '), sub: L('Two sources don’t agree.', 'To kilder er ikke enige.') };
    default: return n.napMin ? { value: lengthText(n.napMin), sub: n.state === 'notYet' ? L('A nap. Last night isn’t here yet', 'En lur. Natten er ikke kommet endnu') : L('A nap, no night measured', 'En lur, ingen nat målt') }
      : { value: n.state === 'notYet' ? L('Not here yet', 'Ikke kommet endnu') : L('Not measured', 'Ikke målt') };
  }
}

export const openDay = (day?: string) => { push(() => <DayPage first={day} />); };

export function DayPage({ first }: { first?: string }) {
  const d = useTrain();
  const [day, setDay] = useState(first ?? d.today);
  const log = dayLog(d.records, day), twins = new Set(practicesOf(log.activities).filter((g) => g.length > 1).flat().map((a) => a.id)), units = settingsIn(d.records)?.units;
  const night = useMemo(() => (log.slept ? undefined : nightOn(d.records, day, { now: Date.now(), tz: deviceTz() })), [d.records, day, !log.slept]);
  const eaten = useMemo(() => dayView(d.records, day), [d.records, day]), foods = eaten.meals.flatMap((m) => m.rows.map((r) => ({ ...r, meal: m })));
  const open = plannedPractices(d.records, day).filter((p) => !p.loggedId);
  const water = log.water.reduce((s, w) => s + w.ml, 0);
  const anything = log.workouts.length + log.activities.length + log.weighIns.length + log.water.length + log.measurements.length + (log.slept || night ? 1 : 0) + foods.length;
  return (
    <Screen title={L('Your log', 'Din log')} small={dayText(day, d.today)} back>
      <Stepper text={dayText(day, d.today)} onBack={() => setDay(addDays(day, -1))} onNext={day < d.today ? () => setDay(addDays(day, 1)) : undefined} />
      {day <= d.today && <Button label={L('Log something', 'Log noget')} onPress={() => openMenu({ title: dayText(day, d.today), items: [
        { label: L('Weight', 'Vægt'), stays: true, onPress: () => void openWeight(day) },
        { label: L('Food', 'Mad'), stays: true, onPress: () => openAddFood({ meal: defaultMeal(Date.now(), deviceTz(), settingsIn(d.records)?.dayStartHour), day: day === d.today ? undefined : day }) },
        { label: L('Water', 'Vand'), stays: true, onPress: () => openWater(day, d.today) },
        { label: L('Sport', 'Sport'), stays: true, onPress: () => void openSport(day) },
        { label: L('Sleep', 'Søvn'), stays: true, onPress: () => openSleep(day, d.today, log.slept, night) },
        { label: L('A workout you did', 'En træning, du har lavet'), stays: true, onPress: () => void openPastWorkout(day) },
        { label: L('Body measurements', 'Kropsmål'), stays: true, onPress: () => void openMeasure(day, d.today) },
      ] })} />}
      {open.length > 0 && (
        <Section title={L('Planned, not logged yet', 'Planlagt, ikke logget endnu')}>
          <Rows items={open.map((p) => ({ key: p.id, label: sportName(p.type), value: L('Log', 'Log'), onPress: () => void openPractice(p.id) }))} />
        </Section>
      )}
      {!anything && <Note>{L('Nothing is logged on this day. That doesn’t mean nothing happened.', 'Der er intet logget den dag. Det betyder ikke, at der ikke skete noget.')}</Note>}
      {log.workouts.length > 0 && (
        <Section title={L('Workouts', 'Træninger')}>
          <Rows items={log.workouts.map((s) => { const t = tally(d.records, s.id), sec = trainedSec(s); return {
            key: s.id, label: s.name, sub: s.state === 'finished' ? [t.total ? nSets(t.done, d.lang) : L('sets not written', 'sæt ikke skrevet'), t.volumeKg ? tonnage(t.volumeKg, d.unit, d.lang) : '', sec ? lengthText(sec / 60) : ''].filter(Boolean).join(' · ') : L('Still open', 'Stadig i gang'),
            onPress: () => push(() => <WorkoutPage id={s.id} />) }; })} />
        </Section>
      )}
      {log.activities.length > 0 && (
        <Section title={L('Sport', 'Sport')}>
          <Rows items={log.activities.map((a) => ({ key: a.id, label: a.type === 'other' && a.name ? a.name : sportName(a.type),
            sub: [twins.has(a.id) ? L('Counted as one with the other', 'Tæller som én med den anden') : '', a.startAt !== undefined ? clockAt(a.startAt, a.tz) : '', a.intensity ? EFFORT[a.intensity - 1][1] : '', a.note ?? ''].filter(Boolean).join(' · ') || undefined,
            value: [a.distanceM ? `${fmtNum(units?.distance === 'mi' ? a.distanceM / 1609.344 : a.distanceM / 1000, lang, 1)} ${units?.distance ?? 'km'}` : '', a.durationSec ? lengthText(a.durationSec / 60) : ''].filter(Boolean).join(', ') || undefined,
            onPress: () => void openSport(day, a) }))} />
        </Section>
      )}
      {foods.length > 0 && (
        <Section title={L('Food', 'Mad')}>
          <Rows items={foods.map((f) => ({ key: f.id, label: loggedName(f.rec, lang), sub: `${mealLabel(f.meal)} · ${amountLabel(f.rec, lang)}`, value: f.kcal === null ? undefined : `${fmtNum(f.kcal, lang, 0)} kcal`, onPress: () => openLoggedFood(f.rec, day, d.records) }))} />
          {foods.length > 1 && eaten.kcal.value !== null && <Note>{L(`${eaten.kcal.trust === 'atLeast' ? 'At least ' : ''}${fmtNum(eaten.kcal.value, lang, 0)} kcal logged`, `${eaten.kcal.trust === 'atLeast' ? 'Mindst ' : ''}${fmtNum(eaten.kcal.value, lang, 0)} kcal logget`)}</Note>}
        </Section>
      )}
      {(log.slept || night || log.weighIns.length + log.water.length + log.measurements.length > 0) && (
        <Section title={L('Body', 'Krop')}>
          <Rows items={[
            ...log.weighIns.map((w) => ({ key: w.id, label: L('Weight', 'Vægt'), sub: log.weighIns.length > 1 && !w.dateOnly ? clockAt(w.at, w.tz) : undefined, value: `${fmtNum(kgToDisplay(w.kg, d.unit), lang)} ${d.unit}`, onPress: () => void openWeight(day, w) })),
            ...log.water.map((w) => ({ key: w.id, label: L('Water', 'Vand'), value: `${fmtNum(w.ml, lang)} ml`, onPress: () => openWater(day, d.today, w) })),
            ...(log.slept ? [{ key: 'slept', label: L('Sleep', 'Søvn'), value: lengthText(log.slept.sleepMin!), onPress: () => openSleep(day, d.today, log.slept) }]
              : night ? [{ key: 'night', label: L('Sleep', 'Søvn'), ...sleepSaid(night), onPress: () => openSleep(day, d.today, undefined, night) }] : []),
            ...log.measurements.map((m) => ({ key: m.id, label: cap(BODY_PARTS[m.part][lang]), value: `${fmtNum(cmToDisplay(m.cm, units?.length ?? 'cm'), lang)} ${units?.length ?? 'cm'}`, onPress: () => void openMeasure(day, d.today, m) })),
          ]} />
          {log.water.length > 1 && <Note>{L(`${fmtNum(water, lang)} ml of water logged`, `${fmtNum(water, lang)} ml vand logget`)}</Note>}
        </Section>
      )}
    </Screen>
  );
}
