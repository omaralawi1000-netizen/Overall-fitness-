// Find an exercise to add, or to swap in. Search in English or Danish (the parser's matcher), or narrow by muscle.
// Swapping lists the exercises that work the same main muscle first.
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { FlatList, ScrollView } from 'react-native-gesture-handler';
import { CATALOG, type CatalogExercise } from '../../../engine/data/exercises';
import type { AnyRecord, CustomExercise } from '../../../engine/model';
import { matchExercises } from '../../../engine/parse/workout';
import { byName } from '../../../engine/util';
import { Press } from '../../ui/Press';
import { F, R, useC, useStyles, type Pal } from './look';
import { TrainSheet } from './TrainSheet';
import { t, type Lang } from './words';
import { Scrolls } from '../../ui/scroll';

const MUSCLES: Record<string, [string, string]> = {
  chest: ['Chest', 'Bryst'], back: ['Back', 'Ryg'], shoulders: ['Shoulders', 'Skuldre'], biceps: ['Biceps', 'Biceps'], triceps: ['Triceps', 'Triceps'],
  forearms: ['Forearms', 'Underarme'], quads: ['Quads', 'Lår'], hamstrings: ['Hamstrings', 'Baglår'], glutes: ['Glutes', 'Baller'], calves: ['Calves', 'Lægge'],
  core: ['Core', 'Mave'], cardio: ['Cardio', 'Kondition'],
};
export const muscleName = (m: string, lang: Lang) => MUSCLES[m]?.[lang === 'da' ? 1 : 0] ?? m;

export function Picker({ mode, current, records, lang, onPick, onClose }: {
  mode: 'add' | 'swap' | null; current?: string; records: AnyRecord[]; lang: Lang; onPick: (id: string) => void; onClose: () => void;
}) {
  const C = useC();
  const s = useStyles(mk, C);
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState<string | null>(null);
  useEffect(() => { if (mode) { setQ(''); setMuscle(null); } }, [mode]);
  const pool = useMemo<CatalogExercise[]>(() => [
    ...records.filter((r): r is CustomExercise => r.kind === 'exercise' && !r.deleted).map((x) => ({ ...x, movement: '', instructions: [] }) as unknown as CatalogExercise),
    ...CATALOG,
  ], [records]);
  const main = useMemo(() => pool.find((x) => x.id === current)?.muscles[0], [pool, current]);
  const list = useMemo(() => {
    const name = (x: CatalogExercise) => (lang === 'da' && x.nameDa ? x.nameDa : x.name);
    let out = q.trim() ? matchExercises(q, pool, 60).map((m) => m.exercise) : byName(pool, name);
    if (muscle) out = out.filter((x) => x.muscles.includes(muscle));
    out = out.filter((x) => x.id !== current);
    if (mode === 'swap' && main && !q.trim() && !muscle) out = [...out.filter((x) => x.muscles[0] === main), ...out.filter((x) => x.muscles[0] !== main)];
    return out;
  }, [q, muscle, pool, lang, current, main, mode]);
  const sameCount = mode === 'swap' && main && !q.trim() && !muscle ? list.filter((x) => x.muscles[0] === main).length : 0;

  const header = (
    <View style={s.head}>
      <Text style={s.title}>{mode === 'swap' ? t(lang, 'swap') : t(lang, 'addExercise')}</Text>
      <TextInput value={q} onChangeText={setQ} placeholder={t(lang, 'search')} placeholderTextColor={C.faint} style={s.search} autoCorrect={false} returnKeyType="search" />
      <Scrolls>{(moves) => <ScrollView {...moves} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled">
        {Object.keys(MUSCLES).map((m) => (
          <Press on="row" key={m} label={muscleName(m, lang)} onPress={() => setMuscle(muscle === m ? null : m)} style={[s.chip, muscle === m && s.chipOn]}>
            <Text style={[s.chipText, muscle === m && { color: C.goInk }]}>{muscleName(m, lang)}</Text>
          </Press>
        ))}
      </ScrollView>}</Scrolls>
    </View>
  );
  return (
    <TrainSheet visible={!!mode} onClose={onClose} dragAll={false} header={header} maxShare={0.92} tall>
      <Scrolls>{(moves) => <FlatList {...moves}
        data={list}
        keyExtractor={(x) => x.id}
        keyboardShouldPersistTaps="handled"
        style={{ height: 520 }}
        initialNumToRender={14}
        ListEmptyComponent={<Text style={s.none}>{t(lang, muscle && q.trim() ? 'noMatchMuscle' : 'noMatch', { q: q.trim(), m: muscle ? muscleName(muscle, lang) : '' })}</Text>}
        renderItem={({ item, index }) => (
          <>
            {sameCount > 0 && (index === 0 || index === sameCount) && (
              <Text style={s.section}>{index === 0 ? t(lang, 'sameMuscles') : t(lang, 'all')}</Text>
            )}
            <Press label={item.name} onPress={() => onPick(item.id)} style={s.item}>
              <Text style={s.itemName}>{lang === 'da' && item.nameDa ? item.nameDa : item.name}</Text>
              <Text style={s.itemSub} numberOfLines={1}>{item.muscles.map((m) => muscleName(m, lang)).join(' · ')}</Text>
            </Press>
          </>
        )}
      />}</Scrolls>
    </TrainSheet>
  );
}

const mk = (C: Pal) => StyleSheet.create({
  head: { paddingHorizontal: 20 },
  title: { fontFamily: F.semibold, fontSize: 20, color: C.ink, marginBottom: 12 },
  search: { height: 48, borderRadius: R.row, backgroundColor: C.well, paddingHorizontal: 16, fontFamily: F.regular, fontSize: 16, color: C.ink },
  chips: { gap: 8, paddingVertical: 12 },
  chip: { height: 36, paddingHorizontal: 14, borderRadius: R.pill, backgroundColor: C.well, justifyContent: 'center' },
  chipOn: { backgroundColor: C.go },
  chipText: { fontFamily: F.medium, fontSize: 14, color: C.ink },
  section: { fontFamily: F.medium, fontSize: 12, color: C.faint, textTransform: 'uppercase', letterSpacing: 0.6, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 4 },
  item: { paddingHorizontal: 20, paddingVertical: 12, minHeight: 56, justifyContent: 'center' },
  none: { fontFamily: F.regular, fontSize: 15, lineHeight: 21, color: C.soft, textAlign: 'center', paddingHorizontal: 30, paddingVertical: 28 },
  itemName: { fontFamily: F.medium, fontSize: 16, color: C.ink },
  itemSub: { fontFamily: F.regular, fontSize: 13, color: C.soft, marginTop: 2 },
});
