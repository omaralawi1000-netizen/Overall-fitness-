// Plain: your routines, and one opened: rename, exercises with their sets, reps and rest, order, swap, add, copy, delete
// (docs/week.md, "Routines").
import { copyRoutine, createRoutine, deleteRoutine, editRoutine, minutesOf, weekdaysOf, type RoutineEdit } from '../../../engine/routines';
import type { Routine, RoutineItem } from '../../../engine/model';
import { exerciseInfo, exerciseName, routineList } from '../../../engine/training';
import { parseNum } from '../../../engine/units';
import { goBack, push } from '../../nav';
import { Screen } from '../../ui/Screen';
import { useTrain, type TrainData } from '../train/data';
import { pickExercise } from './Exercises';
import { Button, Note, openForm, openMenu, Rows, save, saveOrSay } from './kit';
import { L, whyText, WEEKDAYS } from './say';

export function RoutinesPage() {
  const d = useTrain(), list = routineList(d.records);
  return (
    <Screen title={L('Routines', 'Programmer')} back>
      <Rows empty={L('No routines yet.', 'Ingen programmer endnu.')} items={list.map((r) => ({ key: r.id, label: r.name, sub: [line(r), weekdaysOf(d.records, r.id).map((w) => WEEKDAYS[w]).join(', ')].filter(Boolean).join(' · '), onPress: () => push(() => <RoutinePage id={r.id} />) }))} />
      <Button label={L('New routine', 'Nyt program')} onPress={() => openForm({
        title: L('New routine', 'Nyt program'), fields: [{ key: 'name', label: L('Name', 'Navn'), kind: 'text' }], button: L('Make it', 'Lav det'),
        save: async (v) => { let id = ''; const no = await save((c) => { const r = createRoutine(c.records, { name: v.name }); if (r.ok) id = r.id; return r; }); if (!no) push(() => <RoutinePage id={id} />); return no; },
      })} />
    </Screen>
  );
}
const line = (r: Routine) => `${r.items.length} ${L(r.items.length === 1 ? 'exercise' : 'exercises', r.items.length === 1 ? 'øvelse' : 'øvelser')} · ${L('about', 'ca.')} ${minutesOf(r)} min`;

const edit = (id: string, ...edits: RoutineEdit[]) => save((c) => editRoutine(c.records, { today: c.today, id, edits }));
const editOrSay = (id: string, ...edits: RoutineEdit[]) => saveOrSay((c) => editRoutine(c.records, { today: c.today, id, edits }));

/** An older routine can lack a number: it stays empty, and one that isn't touched isn't written. */
const known = (n: number | undefined) => String(n ?? '');
function numbers(d: TrainData, r: Routine, it: RoutineItem) {
  const x = exerciseInfo(it.exerciseId, d.records), timed = x.logType === 'duration' || x.logType === 'distance';
  openForm({
    title: exerciseName(x, d.lang),
    fields: [
      { key: 'workingSets', label: L('Working sets', 'Arbejdssæt'), kind: 'number', value: known(it.workingSets) }, { key: 'warmupSets', label: L('Warm-up sets', 'Opvarmningssæt'), kind: 'number', value: known(it.warmupSets) },
      ...(timed ? [{ key: 'sec', label: L('Seconds', 'Sekunder'), kind: 'number' as const, value: known(it.targetDurationSec) }]
        : [{ key: 'repMin', label: L('Reps from', 'Gentagelser fra'), kind: 'number' as const, value: known(it.repMin) }, { key: 'repMax', label: L('Reps to', 'Gentagelser til'), kind: 'number' as const, value: known(it.repMax) }]),
      { key: 'restSec', label: L('Rest, seconds', 'Pause, sekunder'), kind: 'number', value: known(it.restSec) }, { key: 'note', label: L('Note', 'Note'), kind: 'text', value: it.note ?? '' },
    ],
    save: (v) => {
      const to: Record<string, number> = {};
      for (const k of ['workingSets', 'warmupSets', 'repMin', 'repMax', 'restSec', 'sec']) { if (!(k in v) || !v[k].trim()) continue; const n = parseNum(v[k]); if (n === undefined || n < 0) return whyText('badNumber'); to[k === 'sec' ? 'targetDurationSec' : k] = n; }
      if (to.repMin > to.repMax) return whyText('badNumber');
      return edit(r.id, { do: 'set', itemId: it.id, to }, ...(v.note !== (it.note ?? '') ? [{ do: 'note' as const, note: v.note, itemId: it.id }] : []));
    },
  });
}

export function RoutinePage({ id }: { id: string }) {
  const d = useTrain(), r = d.records.find((x): x is Routine => x.id === id && x.kind === 'routine' && !x.deleted);
  if (!r) return <Screen title={L('Routine', 'Program')} back><Note>{L('This routine is gone.', 'Programmet findes ikke mere.')}</Note></Screen>;
  const n = r.items.length, turn = (i: number) => !!r.items[i].supersetGroup && r.items[i].supersetGroup === r.items[i + 1]?.supersetGroup;
  return (
    <Screen title={r.name} back>
      <Note>{line(r)}</Note>
      <Rows empty={L('Nothing in it yet.', 'Der er intet i det endnu.')} items={r.items.map((it, i) => {
        const x = exerciseInfo(it.exerciseId, d.records), name = exerciseName(x, d.lang), reps = [...new Set([it.repMin, it.repMax].filter((x) => x !== undefined))].join('–');
        const what = x.logType === 'duration' || x.logType === 'distance' ? (it.targetDurationSec ? `${it.targetDurationSec} s` : '') : reps;
        return { key: it.id, label: name, sub: [turn(i) ? L('in turn with the next', 'på skift med den næste') : '', it.warmupSets ? `${it.warmupSets} ${L('warm-up', 'opvarmning')}` : '', it.restSec === undefined ? '' : `${L('rest', 'pause')}\u00a0${it.restSec}\u00a0s`, it.note ?? ''].filter(Boolean).join(' · '), value: [known(it.workingSets), what].filter(Boolean).join(' × ') || undefined, onPress: () => openMenu({ title: name, items: [
          { label: L('Sets, reps and rest', 'Sæt, gentagelser og pause'), stays: true, onPress: () => numbers(d, r, it) },
          ...(i > 0 ? [{ label: L('Move up', 'Flyt op'), onPress: () => editOrSay(id, { do: 'move', itemId: it.id, to: i - 1 }) }] : []),
          ...(i < n - 1 ? [{ label: L('Move down', 'Flyt ned'), onPress: () => editOrSay(id, { do: 'move', itemId: it.id, to: i + 1 }) }] : []),
          ...(i < n - 1 ? [{ on: turn(i), label: L('In turn with the next one', 'På skift med den næste'), sub: L('A set of each, then the rest', 'Et sæt af hver, så pausen'), onPress: () => editOrSay(id, { do: 'pair', itemId: it.id, on: !turn(i) }) }] : []),
          { label: L('Swap for another exercise', 'Byt til en anden øvelse'), stays: true, onPress: () => pickExercise(d.records, (ex) => editOrSay(id, { do: 'swap', itemId: it.id, exerciseId: ex })) },
          { label: L('Remove', 'Fjern'), danger: true, onPress: () => editOrSay(id, { do: 'remove', itemId: it.id }) },
        ] }) };
      })} />
      <Button label={L('Add an exercise', 'Tilføj en øvelse')} onPress={() => pickExercise(d.records, (exerciseId) => editOrSay(id, { do: 'add', exerciseId }))} />
      <Rows items={[
        { key: 'name', label: L('Rename', 'Omdøb'), onPress: () => openForm({ title: L('Rename', 'Omdøb'), fields: [{ key: 'name', label: L('Name', 'Navn'), kind: 'text', value: r.name }], save: (v) => (v.name.trim() ? edit(id, { do: 'rename', name: v.name }) : whyText('noName')) }) },
        { key: 'copy', label: L('Make a copy', 'Lav en kopi'), onPress: () => saveOrSay((c) => copyRoutine(c.records, { id })) },
        { key: 'del', label: L('Delete', 'Slet'), sub: L('Your workouts stay.', 'Dine træninger bliver.'), danger: true, onPress: () => void save((c) => deleteRoutine(c.records, { today: c.today, id })).then((no) => { if (!no) goBack(); }) },
      ]} />
    </Screen>
  );
}
