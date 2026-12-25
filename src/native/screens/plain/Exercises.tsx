// Plain: choose an exercise (search in Danish or English), make one of your own when it isn't there, and change or delete those.
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { CATALOG, type CatalogExercise } from '../../../engine/data/exercises';
import type { AnyRecord, CustomExercise, Equipment, LogType } from '../../../engine/model';
import { createExercise, deleteExercise, editExercise, MUSCLES, routinesWith } from '../../../engine/own-exercises';
import { matchExercises } from '../../../engine/parse/workout';
import { exerciseName, type ExerciseInfo } from '../../../engine/training';
import { MUSCLE_WORDS } from '../../../engine/routines';
import { byName } from '../../../engine/util';
import { openSheet } from '../../nav';
import { SheetHeader } from '../../ui/ModalSheet';
import { Press } from '../../ui/Press';
import { TYPE, useLook } from '../../ui/theme';
import { Button, Note, openForm, save, type FieldSpec } from './kit';
import { cap, L, lang } from './say';
import { Scrolls } from '../../ui/scroll';

const muscle = (m: string) => { const w = MUSCLE_WORDS[m]; return cap(w ? L(w.en, w.da) : m); };
const KINDS: [LogType, string][] = [['weightReps', L('Weight and reps', 'Vægt og reps')], ['bodyweightReps', L('Bodyweight reps', 'Kropsvægt, reps')], ['assisted', L('With help', 'Med hjælp')], ['duration', L('Time', 'Tid')], ['distance', L('Distance', 'Distance')]];
const GEAR: [Equipment, string][] = [['barbell', L('Barbell', 'Stang')], ['dumbbell', L('Dumbbell', 'Håndvægt')], ['machine', L('Machine', 'Maskine')], ['cable', L('Cable', 'Kabel')], ['bodyweight', L('Bodyweight', 'Kropsvægt')], ['other', L('Other', 'Andet')]];

const fields = (x: { name: string; muscles?: string[]; equipment?: Equipment[]; logType?: LogType }): FieldSpec[] => [
  { key: 'name', label: L('Name', 'Navn'), kind: 'text', value: x.name },
  { key: 'muscle', label: L('Main muscle', 'Primær muskel'), kind: 'choice', options: MUSCLES.map((m) => [m, muscle(m)]), value: x.muscles?.[0] },
  { key: 'gear', label: L('Done with', 'Laves med'), kind: 'choice', options: GEAR, optional: true, value: x.equipment?.[0] },
  { key: 'kind', label: L('How a set is counted', 'Sådan tælles et sæt'), kind: 'choice', options: KINDS, value: x.logType ?? 'weightReps' },
];
/** Change or delete one of their own. What the form shows one of (a second muscle, more gear) keeps the rest. */
function editOwn(x: CustomExercise, records: AnyRecord[]) {
  const used = routinesWith(records, x.id).map((r) => r.name).join(', ');
  const swap = <T extends string>(was: T[], first: string) => (first === (was[0] ?? '') ? undefined : first ? [first as T, ...was.slice(1).filter((w) => w !== first)] : []);
  openForm({
    title: x.name, fields: fields(x),
    ...(used ? { note: L(`Used in ${used}. Deleting it takes it out of there; sets you did stay.`, `Bruges i ${used}. Sletter du den, ryger den ud af dem; dine sæt bliver.`) } : {}),
    save: (v) => {
      const muscles = swap(x.muscles, v.muscle), equipment = swap(x.equipment, v.gear);
      return save((c) => {
        const r = editExercise(c.records, { id: x.id, set: { ...(v.name.trim() !== x.name ? { name: v.name } : {}), logType: v.kind as LogType, ...(muscles ? { muscles } : {}), ...(equipment ? { equipment } : {}) } });
        return !r.ok && r.why === 'nothing' ? { ok: false, why: 'same' } : r;
      });
    },
    more: [{ label: L('Delete the exercise', 'Slet øvelsen'), danger: true, onPress: () => save((c) => deleteExercise(c.records, { id: x.id })) }],
  });
}

export function pickExercise(records: AnyRecord[], onPick: (id: string) => void) {
  openSheet((close) => <Pick records={records} close={close} onPick={onPick} />, { tall: true });
}
function Pick({ records, close, onPick }: { records: AnyRecord[]; close: () => void; onPick: (id: string) => void }) {
  const { ink } = useLook();
  const [q, setQ] = useState('');
  const own = useMemo(() => new Map(records.flatMap((r) => (r.kind === 'exercise' && !r.deleted ? [[r.id, r] as const] : []))), [records]);
  const pool = useMemo<CatalogExercise[]>(() => [
    ...[...own.values()].map((x) => ({ ...x, movement: '', instructions: [] }) as unknown as CatalogExercise),
    ...CATALOG,
  ], [own]);
  const named = (x: CatalogExercise) => exerciseName(x as unknown as ExerciseInfo, lang);
  const list = useMemo(() => (q.trim() ? matchExercises(q, pool, 40).map((m) => m.exercise) : byName(pool, named)), [q, pool]);
  const make = () => openForm({
    title: L('Your own exercise', 'Din egen øvelse'),
    fields: fields({ name: q.trim() }),
    save: async (v) => {
      if (!v.muscle) return L('Choose a muscle.', 'Vælg en muskel.');
      let id = '';
      const no = await save((c) => { const r = createExercise(c.records, { name: v.name, muscles: [v.muscle], equipment: v.gear ? [v.gear as Equipment] : [], logType: v.kind as LogType }); if (r.ok) id = r.id; return r; });
      if (!no) onPick(id);
      return no;
    },
  });
  return (
    <View style={{ flex: 1 }}>
      <SheetHeader title={L('Choose an exercise', 'Vælg en øvelse')} onClose={close} />
      <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}>
        <TextInput accessibilityLabel={L('Search', 'Søg')} value={q} onChangeText={setQ} placeholder={L('Search', 'Søg')} placeholderTextColor={ink.soft} autoCorrect={false}
          style={[TYPE.body, { minHeight: 52, borderRadius: 16, paddingHorizontal: 16, color: ink.ink, backgroundColor: ink.track }]} />
      </View>
      <Scrolls>{(moves) => <FlatList {...moves} data={list} keyExtractor={(x) => x.id} keyboardShouldPersistTaps="handled" initialNumToRender={14} contentContainerStyle={{ paddingBottom: 40 }}
        ListEmptyComponent={<View style={{ paddingHorizontal: 20, paddingTop: 20 }}><Note>{L(`No exercise called “${q.trim()}”. Try a shorter word, or make your own.`, `Ingen øvelse hedder “${q.trim()}”. Prøv et kortere ord, eller lav din egen.`)}</Note></View>}
        ListFooterComponent={<View style={{ padding: 20 }}><Button quiet label={L('Make your own', 'Lav din egen')} onPress={make} /></View>}
        renderItem={({ item }) => {
          const mine = own.get(item.id), edit = L('Edit', 'Ret');
          return (
            <View style={[styles.row, { borderBottomColor: ink.track }]}>
              <Press label={named(item)} onPress={() => { close(); onPick(item.id); }} style={styles.item}>
                <Text style={[TYPE.body, { color: ink.ink }]}>{named(item)}</Text>
                <Text style={[TYPE.small, { color: ink.soft }]}>{item.muscles.map(muscle).join(' · ')}</Text>
              </Press>
              {mine ? <Press label={`${edit} ${named(item)}`} onPress={() => editOwn(mine, records)} style={styles.edit}><Text style={[TYPE.label, { color: ink.soft }]}>{edit}</Text></Press> : null}
            </View>
          );
        }} />}</Scrolls>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  item: { flex: 1, paddingHorizontal: 20, paddingVertical: 12, minHeight: 56, justifyContent: 'center' },
  edit: { minWidth: 64, paddingRight: 20, alignItems: 'flex-end', justifyContent: 'center' },
});
