// The Train tab: what to do now, at the top. An open workout first (one tap back into it); else today's planned routine
// with its exercises and Start; then every routine (tap one to see what's in it, Start from there), an empty workout,
// and the last finished workouts. Starting brings the live workout up over everything (WorkoutLayer). It is a page of
// the app (ui/Screen: the wallpaper of the hour, the large title that shrinks as you scroll), so it moves like the others.
import { useContext, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import type { Routine, Session } from '../../../engine/model';
import { dayKeyAt, diffDays } from '../../../engine/time';
import { exerciseInfo, exerciseName, lastDone, routineFor, routineList, tally } from '../../../engine/training';
import { plannedPractices } from '../../../engine/logActivity';
import { sessionDay, shownMs } from '../../../engine/workout';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';
import { Card, Screen, Section } from '../../ui/Screen';
import { Reveal } from '../../ui/scroll';
import { SIZE, TYPE, useLook, type Look } from '../../ui/theme';
import { push } from '../../nav';
import { Rows } from '../plain/kit';
import { openPastWorkout, sportName } from '../plain/Log';
import { L } from '../plain/say';
import { WeekPage } from '../plain/Week';
import { WorkoutsPage } from '../plain/Progress';
import { WorkoutPage } from '../plain/Workout';
import { RoutinesPage } from '../plain/Routines';
import { beginWorkout, expandWorkout, useNow, useTrain, type TrainData } from './data';
import { F, M, NUM, useC, useStyles, type Pal } from './look';
import { clock, nSets, t, tonnage, type Lang } from './words';

const layout = LinearTransition.springify().stiffness(M.calm.stiffness).damping(M.calm.damping);

function when(at: number | undefined, d: TrainData, day?: string): string {
  if (at === undefined) return t(d.lang, 'never');
  const n = diffDays(d.today, day ?? dayKeyAt(at, d.tz, d.dayStart));
  return n <= 0 ? t(d.lang, 'todayDone') : n === 1 ? t(d.lang, 'yesterday') : t(d.lang, 'daysAgo', { n });
}
/** A finished workout's day as Home counts it: the day it started, in its own time zone, after the day-start hour. */
const lastWhen = (x: Session | undefined, d: TrainData) => when(x ? x.startedAt ?? x.endedAt ?? x.at : undefined, d, x && sessionDay(x, d.dayStart));
const count = (n: number, lang: Lang) => `${n} ${t(lang, n === 1 ? 'exercise1' : 'exercises')}`;

function Resume({ session, d }: { session: Session; d: TrainData }) {
  const C = useC();
  const s = useStyles(mk, C);
  const now = useNow(1000);
  const tl = useMemo(() => tally(d.records, session.id), [d.records, session.id]);
  return (
    <Press label={t(d.lang, 'resume')} onPress={expandWorkout} style={s.resume}>
      <View style={{ flex: 1 }}>
        <Text style={s.resumeKicker}>{t(d.lang, 'resume')}</Text>
        <Text style={s.resumeName} numberOfLines={1}>{session.name}</Text>
        <Text style={[s.resumeMeta, NUM]}>{clock(shownMs(d.records, session, now))} · {tl.done}/{tl.total} {t(d.lang, 'sets').toLowerCase()}</Text>
      </View>
      <View style={s.resumeGo}><Icon name="back" color={C.goInk} size={22} turn={90} /></View>
    </Press>
  );
}

function RoutineCard({ r, d, look, open, onToggle, hero }: { r: Routine; d: TrainData; look: Look; open: boolean; onToggle: () => void; hero?: boolean }) {
  const C = useC();
  const s = useStyles(mk, C);
  const names = r.items.map((it) => exerciseName(exerciseInfo(it.exerciseId, d.records), d.lang));
  // every set to do, the warm-ups too: the same number the workout counts
  const sets = r.items.reduce((n, it) => n + it.warmupSets + it.workingSets, 0);
  const ink = { color: look.ink.ink }, soft = { color: look.ink.soft };
  // unfolded low on the page, its Start would be under the bar at the bottom
  const card = useRef<ComponentRef<typeof View>>(null), reveal = useContext(Reveal);
  useEffect(() => { if (open && !hero) reveal?.(card); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- as it unfolds, not when the page's room changes
  return (
    <Animated.View ref={card} layout={layout}>
      <Card pad={0}>
        <Press label={r.name} onPress={hero ? () => void beginWorkout(r.id) : onToggle} style={s.cardTop}>
          <View style={{ flex: 1 }}>
            {hero && <Text style={[s.kicker, { color: C.goText }]}>{t(d.lang, 'today')}</Text>}
            <Text style={[hero ? s.heroName : s.cardName, ink]} numberOfLines={2}>{r.name}</Text>
            <Text style={[s.cardMeta, soft]}>{count(r.items.length, d.lang)} · {nSets(sets, d.lang)} · {lastWhen(lastDone(d.records, r.id), d)}</Text>
          </View>
          {!hero && <Icon name="back" color={look.ink.soft} size={20} turn={open ? 90 : 270} />}
        </Press>
        {(hero || open) && (
          <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(120)}>
            <View style={[s.exList, { borderTopColor: look.ink.track }]}>
              {r.items.map((it, i) => (
                <View key={it.id} style={s.exRow}>
                  <Text style={[s.exName, ink]} numberOfLines={1}>{names[i]}</Text>
                  <Text style={[s.exSets, NUM, soft]}>{it.warmupSets ? `${it.warmupSets} ${L('warm-up', 'opvarmning')} + ` : ''}{it.workingSets} × {it.repMin === it.repMax ? it.repMin : `${it.repMin}–${it.repMax}`}</Text>
                </View>
              ))}
            </View>
            <Press label={t(d.lang, 'start')} onPress={() => void beginWorkout(r.id)} style={s.start}>
              <Text style={s.startText}>{t(d.lang, 'start')}</Text>
            </Press>
          </Animated.View>
        )}
      </Card>
    </Animated.View>
  );
}

export function TrainScreen() {
  const d = useTrain();
  const look = useLook();
  const C = useC();
  const s = useStyles(mk, C);
  const [openId, setOpenId] = useState<string | null>(null);
  const recent = useMemo(() => d.records
    .filter((r): r is Session => r.kind === 'session' && !r.deleted && r.state === 'finished')
    .sort((a, b) => (b.endedAt ?? b.at) - (a.endedAt ?? a.at))
    .slice(0, 6)
    .map((session) => ({ session, totals: tally(d.records, session.id) })), [d.records]);
  // a workout finished today takes the top: today's routine is then just one of the list
  const latest = recent[0]?.session;
  // the day it started, as Home counts it (one past midnight is yesterday's on both)
  const doneToday = latest && sessionDay(latest, d.dayStart) === d.today ? recent[0] : null;
  const planned = useMemo(() => routineFor(d.records, d.today), [d.records, d.today]);
  const today = doneToday ? null : planned;
  // a day with only a sport on it is no rest day: the home and Your week say the sport too
  const sports = useMemo(() => plannedPractices(d.records, d.today), [d.records, d.today]);
  const left = sports.filter((p) => !p.loggedId), names = (l: typeof sports) => l.map((p) => sportName(p.type)).join(', ');
  const routines = useMemo(() => routineList(d.records).filter((r) => r.id !== today?.id), [d.records, today]);
  const ink = { color: look.ink.ink }, soft = { color: look.ink.soft };

  return (
    <Screen title={t(d.lang, 'train')}>
      {d.open ? (
        <Resume session={d.open} d={d} />
      ) : doneToday ? (
        <Card>
          <Text style={[s.kicker, { color: C.goText }]}>{t(d.lang, 'today')}</Text>
          <Text style={[s.cardName, ink]}>{t(d.lang, 'doneToday', { x: doneToday.session.name })}</Text>
          <Text style={[s.cardMeta, soft]}>{nSets(doneToday.totals.done, d.lang)} · {tonnage(doneToday.totals.volumeKg, d.unit, d.lang)}. {left.length ? t(d.lang, 'sportLeft', { x: names(left) }) : t(d.lang, 'doneTodayBody')}</Text>
        </Card>
      ) : today ? (
        <RoutineCard r={today} d={d} look={look} open hero onToggle={() => {}} />
      ) : (
        <Card>
          <Text style={[s.kicker, { color: C.goText }]}>{t(d.lang, 'today')}</Text>
          <Text style={[s.cardName, ink]}>{sports.length
            ? t(d.lang, left.length ? 'sportToday' : 'sportDone', { x: names(left.length ? left : sports) })
            : t(d.lang, 'restDay')}</Text>
          <Text style={[s.cardMeta, soft]}>{t(d.lang, sports.length ? 'sportTodayBody' : 'restDayBody')}</Text>
        </Card>
      )}

      <Rows items={[
        { key: 'week', label: L('Your week', 'Din uge'), sub: L('Move, skip, add, or take a break', 'Flyt, spring over, tilføj eller hold pause'), onPress: () => push(() => <WeekPage />) },
        { key: 'edit', label: L('Change your routines', 'Ret dine programmer'), onPress: () => push(() => <RoutinesPage />) },
      ]} />

      <Section title={t(d.lang, 'routines')}>
        {routines.length === 0 && !today && <Text style={[s.note, soft]}>{t(d.lang, 'noRoutines')}</Text>}
        {routines.map((r) => (
          <RoutineCard key={r.id} r={r} d={d} look={look} open={openId === r.id} onToggle={() => setOpenId(openId === r.id ? null : r.id)} />
        ))}
        {!d.open && (
          <Press label={t(d.lang, 'startEmpty')} onPress={() => void beginWorkout()} style={s.empty}>
            <Text style={s.emptyText}>+ {t(d.lang, 'startEmpty')}</Text>
          </Press>
        )}
      </Section>

      <Section title={t(d.lang, 'history')}>
        {recent.length === 0 ? <Text style={[s.note, soft]}>{t(d.lang, 'noHistory')}</Text> : (
          <Card pad={0}>
            {recent.map(({ session: x, totals: tl }, i) => {
              return (
                <Press key={x.id} label={x.name} onPress={() => push(() => <WorkoutPage id={x.id} />)} style={[s.hist, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: look.ink.track }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.histName, ink]} numberOfLines={1}>{x.name}</Text>
                    <Text style={[s.cardMeta, soft]}>{when(x.endedAt ?? x.at, d, sessionDay(x, d.dayStart))}</Text>
                  </View>
                  <Text style={[s.histVal, NUM, soft]}>{nSets(tl.done, d.lang)} · {tonnage(tl.volumeKg, d.unit, d.lang)}</Text>
                </Press>
              );
            })}
          </Card>
        )}
        <Rows items={[...(recent.length ? [{ key: 'all', label: L('All workouts', 'Alle træninger'), onPress: () => push(() => <WorkoutsPage />) }] : []), { key: 'past', label: L('Log a workout you did', 'Log en træning, du har lavet'), onPress: () => void openPastWorkout(d.today) }]} />
      </Section>
    </Screen>
  );
}

const mk = (C: Pal) => StyleSheet.create({
  kicker: { fontFamily: F.medium, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 4 },
  note: { ...TYPE.body, marginHorizontal: 6 },
  cardTop: { flexDirection: 'row', alignItems: 'center', padding: 20, gap: 12 },
  cardName: { fontFamily: F.semibold, fontSize: 18, letterSpacing: -0.2 },
  heroName: { fontFamily: F.semibold, fontSize: 28, letterSpacing: -0.7 },
  cardMeta: { ...TYPE.small, marginTop: 3 },
  exList: { marginHorizontal: 20, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  exRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 12 },
  exName: { flex: 1, fontFamily: F.medium, fontSize: 15 },
  exSets: { fontFamily: F.regular, fontSize: 14 },
  start: { height: 56, margin: 14, marginTop: 10, borderRadius: SIZE.pill, backgroundColor: C.go, alignItems: 'center', justifyContent: 'center' },
  startText: { fontFamily: F.semibold, fontSize: 17, color: C.goInk },
  empty: { height: 56, borderRadius: SIZE.card, borderWidth: 1.5, borderColor: C.goEdge, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontFamily: F.semibold, fontSize: 16, color: C.goText },
  resume: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.bar, borderRadius: SIZE.card, padding: 20, gap: 14, boxShadow: C.barShadow },
  resumeKicker: { fontFamily: F.medium, fontSize: 12, color: C.barSoft, textTransform: 'uppercase', letterSpacing: 0.8 },
  resumeName: { fontFamily: F.semibold, fontSize: 22, color: C.barInk, marginTop: 4, letterSpacing: -0.4 },
  resumeMeta: { fontFamily: F.regular, fontSize: 14, color: C.barSoft, marginTop: 3 },
  resumeGo: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.go, alignItems: 'center', justifyContent: 'center' },
  hist: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 20, gap: 12 },
  histName: { fontFamily: F.medium, fontSize: 15 },
  histVal: { fontFamily: F.regular, fontSize: 14 },
});
