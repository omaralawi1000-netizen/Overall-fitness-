// Plain: a workout that is over, opened: every exercise with its sets, each one open to fix, add or take away, and the
// name, day, time and length of the workout itself (docs/engine/LOGGING.md).
import { addExerciseTo, addSetTo, correctExercise, deleteWorkout, fixSet, fixWorkout, markNotDone, removeExerciseFrom, removeSet, type SetInput } from '../../../engine/logWorkout';
import type { Session, Slot, WorkSet } from '../../../engine/model';
import { wallClock } from '../../../engine/time';
import { exerciseInfo, exerciseName, tally, type ExerciseInfo } from '../../../engine/training';
import { displayToM, kgToDisplay, mToDisplay, parseNum, type DistanceUnit, type WeightUnit } from '../../../engine/units';
import { sessionDay, setsOf, trainedSec } from '../../../engine/workout';
import { goBack } from '../../nav';
import { Screen, Section } from '../../ui/Screen';
import { useTrain } from '../train/data';
import { nSets, tonnage } from '../train/words';
import { pickExercise } from './Exercises';
import { Button, Note, openForm, openMenu, Rows, save, saveOrSay, type FieldSpec } from './kit';
import { clockText, dayText, distanceUnit, L, lengthText, readClock, setText, whyText } from './say';

const num = (s: string) => (s.trim() ? parseNum(s) ?? NaN : null);
const str = (n: number | undefined) => (n === undefined ? '' : String(Math.round(n * 100) / 100));

/** The boxes a set of this exercise has, filled with what it says now. */
function setFields(x: ExerciseInfo, unit: WeightUnit, far: DistanceUnit, set?: WorkSet): FieldSpec[] {
  const d = set?.done, kg: FieldSpec = { key: 'kg', label: x.logType === 'assisted' ? L(`Help, ${unit}`, `Hjælp, ${unit}`) : x.logType === 'bodyweightReps' ? L(`Extra weight, ${unit}`, `Ekstra vægt, ${unit}`) : unit, kind: 'number', value: d?.kg === undefined ? '' : str(kgToDisplay(d.kg, unit)) };
  return [
    ...(x.logType === 'duration' || x.logType === 'distance' ? [
      { key: 'min', label: L('Minutes', 'Minutter'), kind: 'number', value: d?.durationSec === undefined ? '' : str(d.durationSec / 60) } as FieldSpec,
      ...(x.logType === 'distance' ? [{ key: 'far', label: far, kind: 'number', value: d?.distanceM === undefined ? '' : str(mToDisplay(d.distanceM, far)) } as FieldSpec] : []),
    ] : [kg, { key: 'reps', label: L('Reps', 'Gentagelser'), kind: 'number', value: str(d?.reps) } as FieldSpec]),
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

export function WorkoutPage({ id }: { id: string }) {
  const d = useTrain();
  const s = d.records.find((r): r is Session => r.id === id && r.kind === 'session' && !r.deleted);
  if (!s) return <Screen title={L('Workout', 'Træning')} back><Note>{d.e ? L('This workout is gone.', 'Træningen findes ikke mere.') : L('Opening your data…', 'Åbner dine data…')}</Note></Screen>;
  const far = distanceUnit(d.records), over = s.state !== 'active' && s.state !== 'paused', tl = tally(d.records, id), sec = trainedSec(s), day = sessionDay(s, d.dayStart);

  const editSet = (x: ExerciseInfo, slot: Slot, set?: WorkSet) => {
    const fields = setFields(x, d.unit, far, set);
    openForm({
      title: exerciseName(x, d.lang), fields, button: set ? L('Save', 'Gem') : L('Add the set', 'Tilføj sættet'),
      save: (v) => save((c) => (set ? fixSet(c, set.id, read(v, fields, d.unit, far)) : addSetTo(c, slot.id, read(v, fields, d.unit, far)))),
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
      more: [{ label: L('Delete the workout', 'Slet træningen'), danger: true, onPress: async () => { const no = await save((c) => deleteWorkout(c, id)); if (!no) goBack(); return no; } }],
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
            <Rows items={[
              ...sets.map((set, i) => ({ key: set.id, label: set.type === 'warmup' ? L('Warm-up', 'Opvarmning') : `${L('Set', 'Sæt')} ${sets.slice(0, i + 1).filter((y) => y.type !== 'warmup').length}`,
                value: set.skipped ? L('Skipped', 'Sprunget over') : setText(x, set.done, d.unit, far), onPress: over ? () => editSet(x, slot, set) : undefined })),
              ...(over ? [{ key: 'more', label: L('Add a set, or change the exercise', 'Tilføj et sæt, eller skift øvelsen'), onPress: () => openMenu({ title: exerciseName(x, d.lang), items: [
                { label: L('Add a set', 'Tilføj et sæt'), stays: true, onPress: () => editSet(x, slot) },
                { label: L('It was another exercise', 'Det var en anden øvelse'), stays: true, onPress: () => pickExercise(d.records, (ex) => saveOrSay((c) => correctExercise(c, slot.id, ex))) },
                { label: L('Remove the exercise', 'Fjern øvelsen'), danger: true, onPress: () => saveOrSay((c) => removeExerciseFrom(c, slot.id)) },
              ] }) }] : []),
            ]} />
          </Section>
        );
      })}
      {over && <Button quiet label={L('Add an exercise', 'Tilføj en øvelse')} onPress={() => pickExercise(d.records, (exerciseId) => saveOrSay((c) => addExerciseTo(c, id, { exerciseId, sets: [] })))} />}
      {!over && <Note>{L('Finish the workout to fix it here.', 'Afslut træningen for at rette den her.')}</Note>}
    </Screen>
  );
}
