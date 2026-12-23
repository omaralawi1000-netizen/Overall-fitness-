// Plain: choose an exercise (search in Danish or English), or make one of your own when it isn't there.
import { useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { CATALOG, type CatalogExercise } from '../../../engine/data/exercises';
import type { AnyRecord, CustomExercise, Equipment, LogType } from '../../../engine/model';
import { createExercise, MUSCLES } from '../../../engine/own-exercises';
import { matchExercises } from '../../../engine/parse/workout';
import { exerciseName, type ExerciseInfo } from '../../../engine/training';
import { MUSCLE_WORDS } from '../../../engine/routines';
import { openSheet } from '../../nav';
import { SheetHeader } from '../../ui/ModalSheet';
import { Press } from '../../ui/Press';
import { TYPE, useLook } from '../../ui/theme';
import { Button, openForm, save } from './kit';
import { cap, L, lang } from './say';
import { Scrolls } from '../../ui/scroll';

const muscle = (m: string) => { const w = MUSCLE_WORDS[m]; return cap(w ? L(w.en, w.da) : m); };
const KINDS: [LogType, string][] = [['weightReps', L('Weight and reps', 'Vægt og reps')], ['bodyweightReps', L('Bodyweight reps', 'Kropsvægt, reps')], ['assisted', L('With help', 'Med hjælp')], ['duration', L('Time', 'Tid')], ['distance', L('Distance', 'Distance')]];
const GEAR: [Equipment, string][] = [['barbell', L('Barbell', 'Stang')], ['dumbbell', L('Dumbbell', 'Håndvægt')], ['machine', L('Machine', 'Maskine')], ['cable', L('Cable', 'Kabel')], ['bodyweight', L('Bodyweight', 'Kropsvægt')], ['other', L('Other', 'Andet')]];

export function pickExercise(records: AnyRecord[], onPick: (id: string) => void) {
  openSheet((close) => <Pick records={records} close={close} onPick={onPick} />, { tall: true });
}
function Pick({ records, close, onPick }: { records: AnyRecord[]; close: () => void; onPick: (id: string) => void }) {
  const { ink } = useLook();
  const [q, setQ] = useState('');
  const pool = useMemo<CatalogExercise[]>(() => [
    ...records.filter((r): r is CustomExercise => r.kind === 'exercise' && !r.deleted).map((x) => ({ ...x, movement: '', instructions: [] }) as unknown as CatalogExercise),
    ...CATALOG,
  ], [records]);
  const named = (x: CatalogExercise) => exerciseName(x as unknown as ExerciseInfo, lang);
  const list = useMemo(() => (q.trim() ? matchExercises(q, pool, 40).map((m) => m.exercise) : [...pool].sort((a, b) => named(a).localeCompare(named(b)))), [q, pool]);
  const make = () => openForm({
    title: L('Your own exercise', 'Din egen øvelse'),
    fields: [
      { key: 'name', label: L('Name', 'Navn'), kind: 'text', value: q.trim() },
      { key: 'muscle', label: L('Main muscle', 'Primær muskel'), kind: 'choice', options: MUSCLES.map((m) => [m, muscle(m)]) },
      { key: 'gear', label: L('Done with', 'Laves med'), kind: 'choice', options: GEAR, optional: true },
      { key: 'kind', label: L('How a set is counted', 'Sådan tælles et sæt'), kind: 'choice', options: KINDS, value: 'weightReps' },
    ],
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
        ListFooterComponent={<View style={{ padding: 20 }}><Button quiet label={L('Make your own', 'Lav din egen')} onPress={make} /></View>}
        renderItem={({ item }) => (
          <Press label={named(item)} onPress={() => { close(); onPick(item.id); }} style={[styles.item, { borderBottomColor: ink.track }]}>
            <Text style={[TYPE.body, { color: ink.ink }]}>{named(item)}</Text>
            <Text style={[TYPE.small, { color: ink.soft }]}>{item.muscles.map(muscle).join(' · ')}</Text>
          </Press>
        )} />}</Scrolls>
    </View>
  );
}
const styles = StyleSheet.create({ item: { paddingHorizontal: 20, paddingVertical: 12, minHeight: 56, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth } });
