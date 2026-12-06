// One exercise in the live workout: its name (tap for everything about it: swap, move, rest, remove), what you did
// last time, today's aim, and its sets. Each set row: the set number (tap: warm-up or working, delete), last time's
// same set, the numbers (tap: the pad), and the tick. A ticked row takes the blue; a new best turns it gold with a chip
// that springs in; beating last time shows what you gained.
import { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition, interpolateColor, useAnimatedStyle, useSharedValue, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';
import type { LogType, SetDone, WorkSet } from '../../../engine/model';
import { fmtNum, kgToDisplay, type WeightUnit } from '../../../engine/units';
import { Press } from '../../ui/Press';
import { Check } from './Check';
import { F, M, NUM, R, useC, useStyles, type Pal } from './look';
import { Rolling } from './Rolling';
import { t, w, type Lang } from './words';

export interface RowView {
  set: WorkSet;
  /** what the row shows: logged numbers, else the plan or last time (shown fainter) */
  values: Omit<SetDone, 'at'>;
  prev?: Omit<SetDone, 'at'>;
  current: boolean;
  best: boolean;
  gain: string | null;
  label: string;
}

const springTransition = LinearTransition.springify().stiffness(M.calm.stiffness).damping(M.calm.damping).mass(M.calm.mass);

function cellText(lt: LogType, v: Omit<SetDone, 'at'>, unit: WeightUnit, lang: Lang): [string, string][] {
  if (lt === 'duration') return [[v.durationSec === undefined ? '–' : String(v.durationSec), t(lang, 'sec')]];
  if (lt === 'distance') return [[v.distanceM === undefined ? '–' : fmtNum(v.distanceM / 1000, lang, 2), 'km'], [v.durationSec === undefined ? '–' : String(v.durationSec), t(lang, 'sec')]];
  const reps: [string, string] = [v.reps === undefined ? '–' : String(v.reps), t(lang, 'reps')];
  // bodyweight: the reps, and the added weight only when there is some (the pad adds it)
  if (lt === 'bodyweightReps') return v.kg ? [reps, [`+${w(v.kg, unit, lang)}`, unit]] : [reps];
  return [[w(v.kg, unit, lang), unit], reps];
}
function prevText(lt: LogType, p: Omit<SetDone, 'at'> | undefined, unit: WeightUnit, lang: Lang): string {
  if (!p) return '–';
  if (lt === 'duration') return `${p.durationSec ?? '–'} s`;
  if (lt === 'distance') return `${fmtNum((p.distanceM ?? 0) / 1000, lang, 2)} km`;
  if (lt === 'bodyweightReps' && !p.kg) return `${p.reps ?? '–'}`;
  return `${fmtNum(kgToDisplay(p.kg ?? 0, unit), lang, 2)} × ${p.reps ?? '–'}`;
}

const SetRow = memo(function SetRow({ r, lt, unit, lang, onTick, onEdit, onMenu }: {
  r: RowView; lt: LogType; unit: WeightUnit; lang: Lang; onTick: (s: WorkSet) => void; onEdit: (s: WorkSet) => void; onMenu: (s: WorkSet) => void;
}) {
  const C = useC();
  const s = useStyles(mk, C);
  const done = !!r.set.done;
  const st = useSharedValue(done ? (r.best ? 2 : 1) : 0);
  const cur = useSharedValue(r.current ? 1 : 0);
  useEffect(() => { st.value = withTiming(done ? (r.best ? 2 : 1) : 0, { duration: 220 }); }, [done, r.best, st]);
  useEffect(() => { cur.value = withSpring(r.current ? 1 : 0, M.calm); }, [r.current, cur]);
  const bg = useAnimatedStyle(() => ({
    backgroundColor: st.value > 0.001
      ? interpolateColor(st.value, [0, 1, 2], ['rgba(0,0,0,0)', C.goSoft, C.bestSoft])
      : interpolateColor(cur.value, [0, 1], ['rgba(0,0,0,0)', C.well]),
  }));
  const cells = cellText(lt, r.values, unit, lang);
  const ink = done ? C.ink : r.set.planned || r.current ? C.ink : C.soft;
  return (
    <Animated.View layout={springTransition} entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={[s.row, bg]}>
      <Press label={`${t(lang, 'set')} ${r.label}`} onPress={() => onMenu(r.set)} style={s.num}>
        <Text style={[s.numText, r.set.type === 'warmup' && { color: C.best }]}>{r.label}</Text>
      </Press>
      <Text style={[s.prev, NUM]} numberOfLines={1}>{prevText(lt, r.prev, unit, lang)}</Text>
      <Press label={cells.map((c) => c.join(' ')).join(', ')} onPress={() => onEdit(r.set)} style={s.cells}>
        {cells.map(([v, u], i) => (
          <View key={i} style={[s.cell, !done && s.cellOpen]}>
            <Rolling text={v} style={{ ...s.cellText, color: ink, opacity: done || r.set.planned ? 1 : 0.55 }} />
            <Text style={s.cellUnit}>{u}</Text>
          </View>
        ))}
      </Press>
      <Check done={done} current={r.current} best={r.best} onPress={() => onTick(r.set)} label={done ? (lang === 'da' ? 'Fortryd sæt' : 'Untick set') : (lang === 'da' ? 'Gem sæt' : 'Log set')} />
      {(r.best || r.gain) && done && (
        <Animated.View entering={r.best ? ZoomIn.springify().stiffness(M.reward.stiffness).damping(M.reward.damping) : FadeIn.duration(200)} style={[s.chip, r.best ? s.chipBest : s.chipGain]}>
          <Text style={[s.chipText, { color: r.best ? C.bestInkSoft : C.goText }]}>{r.best ? `★ ${t(lang, 'newBest')}` : r.gain}</Text>
        </Animated.View>
      )}
    </Animated.View>
  );
});

export const ExerciseCard = memo(function ExerciseCard({ name, sub, aim, rows, lt, unit, lang, onName, onTick, onEdit, onMenu, onAddSet }: {
  name: string; sub: string; aim: string | null; rows: RowView[]; lt: LogType; unit: WeightUnit; lang: Lang;
  onName: () => void; onTick: (s: WorkSet) => void; onEdit: (s: WorkSet) => void; onMenu: (s: WorkSet) => void; onAddSet: () => void;
}) {
  const C = useC();
  const s = useStyles(mk, C);
  const doneN = rows.filter((r) => r.set.done).length;
  const all = rows.length > 0 && doneN === rows.length;
  return (
    <Animated.View layout={springTransition} entering={FadeIn.duration(220)} exiting={FadeOut.duration(160)} style={s.card}>
      <Press label={name} onPress={onName} style={s.head}>
        <View style={{ flex: 1 }}>
          <Text style={[s.name, all && { color: C.soft }]} numberOfLines={2}>{name}</Text>
          {!!sub && <Text style={s.sub} numberOfLines={1}>{sub}</Text>}
        </View>
        <View style={[s.count, all && { backgroundColor: C.go }]}>
          <Text style={[s.countText, NUM, all && { color: C.goInk }]}>{doneN}/{rows.length}</Text>
        </View>
      </Press>
      {!!aim && <Text style={s.aim}>{aim}</Text>}
      <View style={s.cols}>
        <Text style={[s.colLabel, { width: 40 }]}>{t(lang, 'set')}</Text>
        <Text style={[s.colLabel, { flex: 1 }]}>{t(lang, 'last')}</Text>
      </View>
      {rows.map((r) => <SetRow key={r.set.id} r={r} lt={lt} unit={unit} lang={lang} onTick={onTick} onEdit={onEdit} onMenu={onMenu} />)}
      <Press label={t(lang, 'addSet')} onPress={onAddSet} style={s.add}>
        <Text style={s.addText}>+ {t(lang, 'addSet')}</Text>
      </Press>
    </Animated.View>
  );
});

const mk = (C: Pal) => StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: R.card, paddingTop: 6, paddingBottom: 6, paddingHorizontal: 8, boxShadow: C.shadow, borderWidth: 1, borderColor: C.cardEdge },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingTop: 10, paddingBottom: 4, gap: 12 },
  name: { fontFamily: F.semibold, fontSize: 19, color: C.ink, letterSpacing: -0.2 },
  sub: { fontFamily: F.regular, fontSize: 13, color: C.soft, marginTop: 2 },
  count: { minWidth: 44, height: 28, paddingHorizontal: 10, borderRadius: R.pill, backgroundColor: C.well, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: F.semibold, fontSize: 13, color: C.soft },
  aim: { fontFamily: F.medium, fontSize: 13, color: C.goText, paddingHorizontal: 10, marginTop: 2 },
  cols: { flexDirection: 'row', paddingHorizontal: 4, marginTop: 10, marginBottom: 2 },
  colLabel: { fontFamily: F.medium, fontSize: 11, color: C.faint, textTransform: 'uppercase', letterSpacing: 0.6, textAlign: 'left', paddingLeft: 10 },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: R.row, minHeight: 56, paddingLeft: 4, flexWrap: 'wrap' },
  num: { width: 40, height: 48, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: F.semibold, fontSize: 15, color: C.soft },
  prev: { flex: 1, fontFamily: F.regular, fontSize: 13, color: C.faint },
  cells: { flexDirection: 'row', gap: 6 },
  cell: { minWidth: 66, height: 44, paddingHorizontal: 8, borderRadius: R.cell, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  cellOpen: { backgroundColor: C.well },
  cellText: { fontFamily: F.semibold, fontSize: 18, color: C.ink },
  cellUnit: { fontFamily: F.regular, fontSize: 11, color: C.soft },
  chip: { position: 'absolute', right: 58, top: -2, paddingHorizontal: 8, height: 20, borderRadius: R.pill, justifyContent: 'center' },
  chipBest: { backgroundColor: C.bestCard },
  chipGain: { backgroundColor: C.goSoft },
  chipText: { fontFamily: F.semibold, fontSize: 11 },
  add: { alignSelf: 'flex-start', height: 44, paddingHorizontal: 12, justifyContent: 'center', marginTop: 2 },
  addText: { fontFamily: F.semibold, fontSize: 14, color: C.goText },
});

