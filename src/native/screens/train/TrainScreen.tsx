// The Train tab: what to do now, at the top. An open workout first (one tap back into it); else today's planned routine
// with its exercises and Start; then every routine (tap one to see what's in it, Start from there), an empty workout,
// and the last finished workouts. Starting brings the live workout up over everything (WorkoutLayer).
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Routine, Session } from '../../../engine/model';
import { dayKeyAt, diffDays } from '../../../engine/time';
import { exerciseInfo, exerciseName, lastDone, routineFor, routineList, tally } from '../../../engine/training';
import { elapsedMs } from '../../../engine/workout';
import { Press } from '../../ui/Press';
import { beginWorkout, expandWorkout, useNow, useTrain, type TrainData } from './data';
import { C, F, M, NUM, R } from './look';
import { clock, t, tonnage, type Lang } from './words';

const layout = LinearTransition.springify().stiffness(M.calm.stiffness).damping(M.calm.damping);

function when(at: number | undefined, d: TrainData): string {
  if (at === undefined) return t(d.lang, 'never');
  const n = diffDays(d.today, dayKeyAt(at, d.tz));
  return n <= 0 ? t(d.lang, 'todayDone') : n === 1 ? t(d.lang, 'yesterday') : t(d.lang, 'daysAgo', { n });
}
const count = (n: number, lang: Lang) => `${n} ${t(lang, n === 1 ? 'exercise1' : 'exercises')}`;

function Resume({ session, d }: { session: Session; d: TrainData }) {
  const now = useNow(1000);
  const tl = tally(d.records, session.id);
  return (
    <Press label={t(d.lang, 'resume')} onPress={expandWorkout} style={s.resume}>
      <View style={{ flex: 1 }}>
        <Text style={s.resumeKicker}>{t(d.lang, 'resume')}</Text>
        <Text style={s.resumeName} numberOfLines={1}>{session.name}</Text>
        <Text style={[s.resumeMeta, NUM]}>{clock(elapsedMs(session, now))} · {tl.done}/{tl.total} {t(d.lang, 'sets').toLowerCase()}</Text>
      </View>
      <View style={s.resumeGo}><Text style={s.resumeArrow}>↑</Text></View>
    </Press>
  );
}

function RoutineCard({ r, d, open, onToggle, hero }: { r: Routine; d: TrainData; open: boolean; onToggle: () => void; hero?: boolean }) {
  const names = r.items.map((it) => exerciseName(exerciseInfo(it.exerciseId, d.records), d.lang));
  const sets = r.items.reduce((n, it) => n + it.workingSets, 0);
  const showAll = hero || open;
  return (
    <Animated.View layout={layout} style={[s.card, hero && s.hero]}>
      <Press label={r.name} onPress={hero ? () => void beginWorkout(r.id) : onToggle} style={s.cardTop}>
        <View style={{ flex: 1 }}>
          {hero && <Text style={s.kicker}>{t(d.lang, 'today')}</Text>}
          <Text style={[s.cardName, hero && s.heroName]} numberOfLines={2}>{r.name}</Text>
          <Text style={s.cardMeta}>{count(r.items.length, d.lang)} · {sets} {t(d.lang, 'sets').toLowerCase()} · {when(lastDone(d.records, r.id), d)}</Text>
        </View>
        {!hero && <Text style={[s.chev, open && { transform: [{ rotate: '180deg' }] }]}>⌄</Text>}
      </Press>
      {showAll && (
        <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(120)}>
          <View style={s.exList}>
            {names.map((n, i) => (
              <View key={r.items[i].id} style={s.exRow}>
                <Text style={s.exName} numberOfLines={1}>{n}</Text>
                <Text style={[s.exSets, NUM]}>{r.items[i].workingSets} × {r.items[i].repMin === r.items[i].repMax ? r.items[i].repMin : `${r.items[i].repMin}–${r.items[i].repMax}`}</Text>
              </View>
            ))}
          </View>
          <Press label={t(d.lang, 'start')} onPress={() => void beginWorkout(r.id)} style={s.start}>
            <Text style={s.startText}>{t(d.lang, 'start')}</Text>
          </Press>
        </Animated.View>
      )}
    </Animated.View>
  );
}

export function TrainScreen({ bottomInset = 0 }: { bottomInset?: number }) {
  const d = useTrain();
  const insets = useSafeAreaInsets();
  const [openId, setOpenId] = useState<string | null>(null);
  const today = useMemo(() => routineFor(d.records, d.today), [d.records, d.today]);
  const routines = useMemo(() => routineList(d.records).filter((r) => r.id !== today?.id), [d.records, today]);
  const recent = useMemo(() => d.records
    .filter((r): r is Session => r.kind === 'session' && !r.deleted && r.state === 'finished')
    .sort((a, b) => (b.endedAt ?? b.at) - (a.endedAt ?? a.at))
    .slice(0, 6), [d.records]);

  return (
    <ScrollView style={s.room} contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: bottomInset + 96, paddingHorizontal: 16 }}>
      <Text style={s.title}>{t(d.lang, 'train')}</Text>
      {d.open ? (
        <Resume session={d.open} d={d} />
      ) : today ? (
        <RoutineCard r={today} d={d} open hero onToggle={() => {}} />
      ) : (
        <Animated.View layout={layout} style={[s.card, s.restCard]}>
          <Text style={s.kicker}>{t(d.lang, 'today')}</Text>
          <Text style={s.cardName}>{t(d.lang, 'restDay')}</Text>
          <Text style={s.cardMeta}>{t(d.lang, 'restDayBody')}</Text>
        </Animated.View>
      )}

      <Text style={s.section}>{t(d.lang, 'routines')}</Text>
      {routines.length === 0 && !today && <Text style={s.note}>{t(d.lang, 'noRoutines')}</Text>}
      {routines.map((r) => (
        <RoutineCard key={r.id} r={r} d={d} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} />
      ))}
      {!d.open && (
        <Press label={t(d.lang, 'startEmpty')} onPress={() => void beginWorkout()} style={s.empty}>
          <Text style={s.emptyText}>+ {t(d.lang, 'startEmpty')}</Text>
        </Press>
      )}

      <Text style={s.section}>{t(d.lang, 'history')}</Text>
      {recent.length === 0 && <Text style={s.note}>{t(d.lang, 'noHistory')}</Text>}
      {recent.map((x) => {
        const tl = tally(d.records, x.id);
        return (
          <View key={x.id} style={s.hist}>
            <View style={{ flex: 1 }}>
              <Text style={s.histName} numberOfLines={1}>{x.name}</Text>
              <Text style={s.cardMeta}>{when(x.endedAt ?? x.at, d)}</Text>
            </View>
            <Text style={[s.histVal, NUM]}>{tl.done} {t(d.lang, 'sets').toLowerCase()} · {tonnage(tl.volumeKg, d.unit, d.lang)}</Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  room: { flex: 1, backgroundColor: C.bg },
  title: { fontFamily: F.semibold, fontSize: 34, color: C.ink, letterSpacing: -0.8, marginBottom: 16, marginLeft: 4 },
  kicker: { fontFamily: F.medium, fontSize: 12, color: C.go, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 4 },
  section: { fontFamily: F.medium, fontSize: 12, color: C.faint, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 28, marginBottom: 10, marginLeft: 4 },
  note: { fontFamily: F.regular, fontSize: 15, color: C.soft, marginHorizontal: 4, marginBottom: 10, lineHeight: 21 },
  card: { backgroundColor: C.card, borderRadius: R.card, marginBottom: 10, boxShadow: C.shadow, overflow: 'hidden' },
  hero: { paddingBottom: 4 },
  restCard: { padding: 18 },
  cardTop: { flexDirection: 'row', alignItems: 'center', padding: 18, gap: 12 },
  cardName: { fontFamily: F.semibold, fontSize: 18, color: C.ink, letterSpacing: -0.2 },
  heroName: { fontSize: 26, letterSpacing: -0.6 },
  cardMeta: { fontFamily: F.regular, fontSize: 13, color: C.soft, marginTop: 3 },
  chev: { fontSize: 22, color: C.faint, marginTop: -8 },
  exList: { marginHorizontal: 18, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line, paddingTop: 6 },
  exRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 12 },
  exName: { flex: 1, fontFamily: F.medium, fontSize: 15, color: C.ink },
  exSets: { fontFamily: F.regular, fontSize: 14, color: C.soft },
  start: { height: 54, margin: 14, marginTop: 10, borderRadius: R.pill, backgroundColor: C.go, alignItems: 'center', justifyContent: 'center' },
  startText: { fontFamily: F.semibold, fontSize: 17, color: C.goInk },
  empty: { height: 56, borderRadius: R.card, borderWidth: 1.5, borderColor: 'rgba(47,91,255,0.35)', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  emptyText: { fontFamily: F.semibold, fontSize: 16, color: C.go },
  resume: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.bar, borderRadius: R.card, padding: 18, gap: 14 },
  resumeKicker: { fontFamily: F.medium, fontSize: 12, color: C.barSoft, textTransform: 'uppercase', letterSpacing: 0.8 },
  resumeName: { fontFamily: F.semibold, fontSize: 22, color: C.barInk, marginTop: 4, letterSpacing: -0.4 },
  resumeMeta: { fontFamily: F.regular, fontSize: 14, color: C.barSoft, marginTop: 3 },
  resumeGo: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.go, alignItems: 'center', justifyContent: 'center' },
  resumeArrow: { fontFamily: F.semibold, fontSize: 20, color: C.goInk },
  hist: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, gap: 12 },
  histName: { fontFamily: F.medium, fontSize: 15, color: C.ink },
  histVal: { fontFamily: F.regular, fontSize: 14, color: C.soft },
});
