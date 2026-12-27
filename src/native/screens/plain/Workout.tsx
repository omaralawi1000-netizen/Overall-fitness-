// Plain: a workout that is over, opened: every exercise with its sets, each one open to fix, add or take away, and the
// name, day, time and length of the workout itself (docs/engine/LOGGING.md).
import { useRef } from 'react';
import { addExerciseTo, addSetTo, correctExercise, deleteWorkout, fixSet, fixWorkout, markNotDone, removeExerciseFrom, removeSet, type SetInput } from '../../../engine/logWorkout';
import { noteExercise } from '../../../engine/liveWorkout';
import type { Routine, Session, SetDone, Slot, WorkSet } from '../../../engine/model';
import { editRoutine, routineFromWorkout, workoutChanges, type WorkoutChange } from '../../../engine/routines';
import { wallClock } from '../../../engine/time';
import { countable, exerciseInfo, exerciseName, lastTime, tally, type ExerciseInfo } from '../../../engine/training';
import { displayToM, kgToDisplay, mToDisplay, parseDecimal, type DistanceUnit, type WeightUnit } from '../../../engine/units';
import { sessionDay, setsOf, trainedSec } from '../../../engine/workout';
import { leaveScreen } from '../../nav';
import { Screen, Section } from '../../ui/Screen';
import { useTrain } from '../train/data';
import { nSets, tonnage } from '../train/words';
import { pickExercise } from './Exercises';
import { Button, Note, openForm, openMenu, Rows, save, saveOrSay, type FieldSpec } from './kit';
import { clockText, dayText, distanceUnit, L, lengthText, readClock, setText, whyText } from './say';

const num = (s: string) => (s.trim() ? parseDecimal(s) ?? NaN : null);
const str = (n: number | undefined, dp = 2) => (n === undefined ? '' : String(Math.round(n * 10 ** dp) / 10 ** dp));

/** The boxes a set of this exercise has, filled with what it says now. */
function setFields(x: ExerciseInfo, unit: WeightUnit, far: DistanceUnit, set?: WorkSet, /** a new one begins with these */ like?: SetDone): FieldSpec[] {
  const d = set ? set.done : like, kg: FieldSpec = { key: 'kg', label: x.logType === 'assisted' ? L(`Help, ${unit}`, `Hjælp, ${unit}`) : x.logType === 'bodyweightReps' ? L(`Extra weight, ${unit}`, `Ekstra vægt, ${unit}`) : unit, kind: 'number', value: d?.kg === undefined ? '' : str(kgToDisplay(d.kg, unit)) };
  return [
    ...(x.logType === 'duration' || x.logType === 'distance' ? [
      { key: 'min', label: L('Minutes', 'Minutter'), kind: 'number', value: d?.durationSec === undefined ? '' : str(d.durationSec / 60) } as FieldSpec,
      ...(x.logType === 'distance' ? [{ key: 'far', label: far, kind: 'number', beside: true, value: d?.distanceM === undefined ? '' : str(mToDisplay(d.distanceM, far), 3) } as FieldSpec] : []),
    ] : [kg, { key: 'reps', label: L('Reps', 'Gentagelser'), kind: 'number', beside: true, value: str(d?.reps) } as FieldSpec]),
    { key: 'type', label: L('Kind', 'Slags'), kind: 'choice', value: set?.type ?? 'working', options: [['working', L('Working set', 'Arbejdssæt')], ['warmup', L('Warm-up', 'Opvarmning')]] },
  ];
}
/** Only the boxes he touched, so a number that was kept exactly (62.505 kg) isn't rounded by opening it. */
function read(v: Record<string, string>, fields: FieldSpec[], unit: WeightUnit, far: DistanceUnit): SetInput {
  const first = Object.fromEntries(fields.map((f) => [f.key, f.value ?? ''])), did = (k: string) => k in v && v[k] !== first[k];
  const min = num(v.min ?? ''), long = num(v.far ?? '');
  return {
    ...(did('kg') ? { kg: num(v.kg), unit } : {}), ...(did('reps') ? { reps: num(v.reps) } : {}),
    ...(did('min') ? { durationSec: min === null ? null : Math.round(min * 60) } : {}), ...(did('far') ? { distanceM: long === null ? null : Math.round(displayToM(long, far)) } : {}),
    type: v.type as SetInput['type'],
  };
}

/** One way the workout differed from its routine, in words. */
function changeText(c: WorkoutChange, name: (id: string) => string): string {
  const x = c.exerciseId ? name(c.exerciseId) : '';
  switch (c.what) {
    case 'swapped': return L(`${x} instead of ${name(c.instead!)}`, `${x} i stedet for ${name(c.instead!)}`);
    case 'added': return L(`${x} added`, `${x} tilføjet`);
    case 'left out': return L(`${x} left out`, `${x} udeladt`);
    case 'sets': return L(`${x}: ${c.now} sets, not ${c.was}`, `${x}: ${c.now} sæt, ikke ${c.was}`);
    case 'warm-ups': return L(`${x}: ${c.now} warm-up sets, not ${c.was}`, `${x}: ${c.now} opvarmningssæt, ikke ${c.was}`);
    case 'rest': return L(`${x}: rest ${c.now} s, not ${c.was}`, `${x}: pause ${c.now} s, ikke ${c.was}`);
    case 'note': return c.note ? L(`${x}: the note “${c.note}”`, `${x}: noten “${c.note}”`) : L(`${x}: no note`, `${x}: ingen note`);
    case 'pair': { const y = name(c.with!); return c.now ? L(`${x} and ${y} in turn`, `${x} og ${y} på skift`) : L(`${x} and ${y} one after the other`, `${x} og ${y} hver for sig`); }
    case 'order': return L('The order of the exercises', 'Rækkefølgen af øvelserne');
  }
}

export function WorkoutPage({ id }: { id: string }) {
  const live = useTrain(), shown = useRef(live), deleting = useRef(false);
  // deleted from here: it stays as it was while the page slides away
  if (!deleting.current || live.records.some((r) => r.id === id && !r.deleted)) shown.current = live;
  const d = shown.current;
  const s = d.records.find((r): r is Session => r.id === id && r.kind === 'session' && !r.deleted);
  if (!s) return <Screen title={L('Workout', 'Træning')} back><Note>{d.e ? L('This workout is gone.', 'Træningen findes ikke mere.') : L('Opening your data…', 'Åbner dine data…')}</Note></Screen>;
  const far = distanceUnit(d.records), over = s.state !== 'active' && s.state !== 'paused', tl = tally(d.records, id), sec = trainedSec(s), day = sessionDay(s, d.dayStart);

  // what this workout changed can be kept in its routine; one done freely can become a routine
  const routine = d.records.find((r): r is Routine => r.kind === 'routine' && r.id === s.routineId && !r.deleted);
  const changes = (over && workoutChanges(d.records, id)?.changes) || [];
  const keep = () => {
    const kept = (some: WorkoutChange[]) => () => saveOrSay((c) => editRoutine(c.records, { today: c.today, id: routine!.id, edits: some.flatMap((x) => x.edits) }));
    openMenu({ title: L(`Keep in ${routine!.name}`, `Gem i ${routine!.name}`), note: L('What this workout did differently. Tap one to have it that way next time.', 'Det, træningen gjorde anderledes. Tryk på en for at have den sådan næste gang.'), items: [
      ...changes.map((x) => ({ label: changeText(x, (e) => exerciseName(exerciseInfo(e, d.records), d.lang)), onPress: kept([x]) })),
      ...(changes.length > 1 ? [{ label: L('Keep all of it', 'Gem det hele'), onPress: kept(changes) }] : []),
    ] });
  };
  const asRoutine = () => openForm({ title: L('Save as a routine', 'Gem som program'), fields: [{ key: 'name', label: L('Name', 'Navn'), kind: 'text', value: s.name }],
    save: (v) => (v.name.trim() ? save((c) => routineFromWorkout(c.records, { sessionId: id, name: v.name })) : whyText('noName')) });

  const editSet = (x: ExerciseInfo, slot: Slot, set?: WorkSet) => {
    // a new one starts from the last set of it: here, or the last time it was done
    const own = setsOf(d.records, id).find((g) => g.slot.id === slot.id)?.sets.filter(countable).at(-1)?.done;
    const fields = setFields(x, d.unit, far, set, set ? undefined : own ?? lastTime(d.records, x.id, id).at(-1)), empty = set ? fields : setFields(x, d.unit, far);
    openForm({
      title: exerciseName(x, d.lang), fields, button: set ? L('Save', 'Gem') : L('Add the set', 'Tilføj sættet'),
      save: (v) => save((c) => (set ? fixSet(c, set.id, read(v, fields, d.unit, far)) : addSetTo(c, slot.id, read(v, empty, d.unit, far)))),
      more: set ? [
        ...(set.done ? [{ label: L('It wasn’t done', 'Det blev ikke lavet'), onPress: () => save((c) => markNotDone(c, set.id)) }] : []),
        { label: L('Remove the set', 'Fjern sættet'), danger: true, onPress: () => save((c) => removeSet(c, set.id)) },
      ] : undefined,
    });
  };
  const editWorkout = () => {
    const time = s.startedAt === undefined ? '' : clockText(wallClock(s.startedAt, s.tz)), minutes = sec ? String(Math.round(sec / 60)) : '';
    openForm({
      title: L('Fix the workout', 'Ret træningen'),
      fields: [
        { key: 'name', label: L('Name', 'Navn'), kind: 'text', value: s.name }, { key: 'day', label: L('Day', 'Dag'), kind: 'day', value: day, today: d.today, max: d.today },
        { key: 'time', label: L('Started at', 'Startede kl.'), kind: 'time', value: time }, { key: 'minutes', label: L('Minutes', 'Minutter'), kind: 'number', value: minutes },
        { key: 'note', label: L('Note', 'Note'), kind: 'text', value: s.note ?? '' },
      ],
      save: (v) => {
        const start = v.time.trim() ? readClock(v.time) : null;
        if (start === undefined) return whyText('badTime');
        const when = { ...(v.day !== day ? { day: v.day } : {}), ...(v.time !== time ? { start } : {}) };
        return save((c) => fixWorkout(c, id, { ...(v.name !== s.name ? { name: v.name } : {}), ...(v.note !== (s.note ?? '') ? { note: v.note.trim() || null } : {}),
          ...(Object.keys(when).length ? { when } : {}), ...(v.minutes !== minutes ? { minutes: num(v.minutes) } : {}) }));
      },
      more: [{ label: L('Delete the workout', 'Slet træningen'), danger: true, onPress: async () => { deleting.current = true; const no = await save((c) => deleteWorkout(c, id)); deleting.current = !no; if (!no) leaveScreen(); return no; } }],
    });
  };
  return (
    <Screen title={s.name} back>
      <Rows items={[{ key: 'when', label: dayText(day, d.today), sub: [s.startedAt !== undefined ? clockText(wallClock(s.startedAt, s.tz)) : '', sec ? lengthText(sec / 60) : L('length not known', 'længde ukendt'), s.note ?? ''].filter(Boolean).join(' · '),
        value: over ? L('Fix', 'Ret') : undefined, onPress: over ? editWorkout : undefined }]} />
      <Note>{[tl.total ? nSets(tl.done, d.lang) : L('No sets written yet', 'Ingen sæt skrevet endnu'), tl.volumeKg ? tonnage(tl.volumeKg, d.unit, d.lang) : '', over ? '' : L('still open', 'stadig i gang')].filter(Boolean).join(' · ')}</Note>
      {setsOf(d.records, id).map(({ slot, sets }) => {
        const x = exerciseInfo(slot.exerciseId, d.records);
        return (
          <Section key={slot.id} title={exerciseName(x, d.lang)}>
            {slot.note ? <Note>{slot.note}</Note> : null}
            <Rows items={[
              ...sets.map((set, i) => ({ key: set.id, label: set.type === 'warmup' ? L('Warm-up', 'Opvarmning') : `${L('Set', 'Sæt')} ${sets.slice(0, i + 1).filter((y) => y.type !== 'warmup').length}`,
                value: set.skipped ? L('Skipped', 'Sprunget over') : setText(x, set.done, d.unit, far), onPress: over ? () => editSet(x, slot, set) : undefined })),
              ...(over ? [{ key: 'more', label: L('Add a set, or change the exercise', 'Tilføj et sæt, eller skift øvelsen'), onPress: () => openMenu({ title: exerciseName(x, d.lang), items: [
                { label: L('Add a set', 'Tilføj et sæt'), stays: true, onPress: () => editSet(x, slot) },
                { label: slot.note ? L('Change the note', 'Ret noten') : L('Write a note', 'Skriv en note'), stays: true, onPress: () => openForm({ title: exerciseName(x, d.lang), fields: [{ key: 'note', label: L('Note', 'Note'), kind: 'text', value: slot.note ?? '' }], save: (v) => (v.note.trim() === (slot.note ?? '') ? null : save((c) => noteExercise(c, slot.id, v.note))) }) },
                { label: L('It was another exercise', 'Det var en anden øvelse'), stays: true, onPress: () => pickExercise(d.records, (ex) => saveOrSay((c) => correctExercise(c, slot.id, ex))) },
                { label: L('Remove the exercise', 'Fjern øvelsen'), danger: true, onPress: () => saveOrSay((c) => removeExerciseFrom(c, slot.id)) },
              ] }) }] : []),
            ]} />
          </Section>
        );
      })}
      {over && <Button quiet label={L('Add an exercise', 'Tilføj en øvelse')} onPress={() => pickExercise(d.records, (exerciseId) => saveOrSay((c) => addExerciseTo(c, id, { exerciseId, sets: [] })))} />}
      {over && routine && changes.length > 0 && <Button quiet label={L(`Keep the changes in ${routine.name}`, `Gem ændringerne i ${routine.name}`)} onPress={keep} />}
      {over && !routine && tl.total > 0 && <Button quiet label={L('Save as a routine', 'Gem som program')} onPress={asRoutine} />}
      {!over && <Note>{L('Finish the workout to fix it here.', 'Afslut træningen for at rette den her.')}</Note>}
    </Screen>
  );
}
