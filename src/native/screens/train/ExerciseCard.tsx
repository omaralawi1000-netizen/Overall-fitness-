// One exercise in the live workout: its name (tap for everything about it: swap, move, rest, remove), what you did
// last time, today's aim, and its sets. Each set row: the set number (tap: warm-up or working, delete), last time's
// same set, the numbers (tap: the pad), and the tick. A ticked row takes the blue; a new best turns it gold with a chip
// that springs in; beating last time shows what you gained.
import { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition, interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { LogType, SetDone, WorkSet } from '../../../engine/model';
import { fmtNum, kgToDisplay, type WeightUnit } from '../../../engine/units';
import { Press } from '../../ui/Press';
import { Check } from './Check';
import { F, M, NUM, pop, R, useC, useStyles, type Pal } from './look';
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

/** Whether these numbers are enough to log a set of this kind (else a tick opens the pad to ask for them). */
export function canLog(lt: LogType, v: Omit<SetDone, 'at'>): boolean {
  return lt === 'weightReps' || lt === 'assisted' ? v.kg !== undefined && v.reps !== undefined
    : lt === 'bodyweightReps' ? v.reps !== undefined : lt === 'duration' ? v.durationSec !== undefined : v.distanceM !== undefined;
}

const MEASURES = ['kg', 'reps', 'durationSec', 'distanceM'];
/** Only the numbers this kind of exercise logs (a plank's planned reps never reach its saved set), blanks left out, so a
 *  cleared number is gone from what is saved (never a key holding undefined, which some stores keep). */
export function onlyFor<T extends object>(lt: LogType, v: T): T {
  const keep = lt === 'duration' ? ['durationSec'] : lt === 'distance' ? ['distanceM', 'durationSec'] : ['kg', 'reps'];
  return Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== undefined && (!MEASURES.includes(k) || keep.includes(k)))) as T;
}

export function cellText(lt: LogType, v: Omit<SetDone, 'at'>, unit: WeightUnit, lang: Lang): [string, string][] {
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

/** Rows compare by what they show; the callbacks keep one identity (WorkoutLayer's useStable), so they are skipped. */
const key = (r: RowView) => JSON.stringify([r.set.id, r.set.type, r.set.done, r.set.planned, r.values, r.prev, r.current, r.best, r.gain, r.label]);
function sameRow(a: { r: RowView; lt: LogType; unit: WeightUnit; lang: Lang }, b: { r: RowView; lt: LogType; unit: WeightUnit; lang: Lang }) {
  return a.lt === b.lt && a.unit === b.unit && a.lang === b.lang && (a.r === b.r || key(a.r) === key(b.r));
}

const SetRow = memo(function SetRow({ r, lt, unit, lang, onTick, onEdit, onMenu }: {
  r: RowView; lt: LogType; unit: WeightUnit; lang: Lang; onTick: (s: WorkSet) => void; onEdit: (s: WorkSet) => void; onMenu: (s: WorkSet) => void;
}) {
  const C = useC();
  const s = useStyles(mk, C);
  const done = !!r.set.done;
  // one value for the row's colour: 0 nothing, 1 the set you're on, 2 done, 3 a new best. It starts from the well's own
  // colour at no strength, so a fade never passes through a grey, and unticking the current set lands on its colour.
  const tone = done ? (r.best ? 3 : 2) : r.current ? 1 : 0;
  const st = useSharedValue(tone);
  useEffect(() => { st.value = withTiming(tone, { duration: 220 }); }, [tone, st]);
  const bg = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(st.value, [0, 1, 2, 3], [C.wellClear, C.well, C.goSoft, C.bestSoft]) }));
  const cells = cellText(lt, r.values, unit, lang);
  const ink = done ? C.ink : r.set.planned || r.current ? C.ink : C.soft;
  return (
    <Animated.View layout={springTransition} entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={[s.row, bg]}>
      <Press label={`${t(lang, 'set')} ${r.label}`} onPress={() => onMenu(r.set)} style={s.num}>
        <Text style={[s.numText, r.set.type === 'warmup' && { color: C.soft }]}>{r.label}</Text>
      </Press>
      {/* once done, what beat last time takes the "last" column: it is the answer to it */}
      {(r.best || r.gain) && done ? (
        <View style={s.prevSlot}>
          <Animated.View entering={r.best ? pop() : FadeIn.duration(200)} style={[s.chip, r.best ? s.chipBest : s.chipGain]}>
            <Text style={[s.chipText, { color: r.best ? C.bestInkSoft : C.goText }]} numberOfLines={1}>{r.best ? `★ ${t(lang, 'newBest')}` : r.gain}</Text>
          </Animated.View>
        </View>
      ) : (
        <Text style={[s.prev, NUM]} numberOfLines={1}>{prevText(lt, r.prev, unit, lang)}</Text>
      )}
      <Press label={cells.map((c) => c.join(' ')).join(', ')} onPress={() => onEdit(r.set)} style={s.cells}>
        {cells.map(([v, u], i) => (
          <View key={i} style={[s.cell, !done && s.cellOpen]}>
            <Rolling text={v} style={{ ...s.cellText, color: ink, opacity: done || r.set.planned ? 1 : 0.55 }} />
            <Text style={s.cellUnit}>{u}</Text>
          </View>
        ))}
      </Press>
      <Check done={done} ready={canLog(lt, r.values)} current={r.current} best={r.best} onPress={() => onTick(r.set)} label={t(lang, done ? 'untick' : 'logSet')} />
    </Animated.View>
  );
}, sameRow);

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
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: R.row, minHeight: 56, paddingLeft: 4, marginVertical: 2 },
  num: { width: 40, height: 48, alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: F.semibold, fontSize: 15, color: C.soft },
  prev: { flex: 1, fontFamily: F.regular, fontSize: 13, color: C.faint },
  cells: { flexDirection: 'row', gap: 6 },
  cell: { minWidth: 66, height: 44, paddingHorizontal: 8, borderRadius: R.cell, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  cellOpen: { backgroundColor: C.well },
  cellText: { fontFamily: F.semibold, fontSize: 18, color: C.ink },
  cellUnit: { fontFamily: F.regular, fontSize: 11, color: C.soft },
  prevSlot: { flex: 1, alignItems: 'flex-start' },
  chip: { paddingHorizontal: 8, height: 22, borderRadius: R.pill, justifyContent: 'center', maxWidth: '96%' },
  chipBest: { backgroundColor: C.bestCard },
  chipGain: { backgroundColor: C.goSoft },
  chipText: { fontFamily: F.semibold, fontSize: 11 },
  add: { alignSelf: 'flex-start', height: 44, paddingHorizontal: 12, justifyContent: 'center', marginTop: 2 },
  addText: { fontFamily: F.semibold, fontSize: 14, color: C.goText },
});

