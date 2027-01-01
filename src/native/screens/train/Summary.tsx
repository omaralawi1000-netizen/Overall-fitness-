// The end of a workout: one true headline (a record first, else the biggest of this routine, else more than last time,
// else the how-many-th this month), the time, sets and kilos counting up into place one after another, the new bests
// springing in gold, and each exercise's best set.
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Summary as S } from '../../../engine/training';
import { fmtNum, kgToDisplay, type WeightUnit } from '../../../engine/units';
import { Press } from '../../ui/Press';
import { haptic } from '../../ui/haptics';
import { TYPE } from '../../ui/theme';
import { F, M, NUM, pop, R, useC, useStyles, type Pal } from './look';
import { clock, nSets, t, tonnage, w, type Lang } from './words';
import { Scrolls } from '../../ui/scroll';

/** A number that counts up with an ease-out, after `delay`. It steps about 16 times a second, not every frame, so the
 *  JavaScript side stays free for the springs running at the same moment (the counting reads the same either way). */
function useCount(to: number, delay: number, ms = 900): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    const t0 = Date.now() + delay;
    const id = setInterval(() => {
      const p = Math.min(1, Math.max(0, (Date.now() - t0) / ms));
      setV(to * (1 - Math.pow(1 - p, 3)));
      if (p >= 1) clearInterval(id);
    }, 60);
    return () => clearInterval(id);
  }, [to, delay, ms]);
  return v;
}

type Rec = S['records'][number];
/** The extra weight on a lift with your own body: ", +10 kg", or nothing. */
const extra = (kg: number | undefined, unit: WeightUnit, lang: Lang) => (kg ? `, +${w(kg, unit, lang)} ${unit}` : '');

/** An exercise's best set in its own measure: a run's distance and time, a hold's seconds, a lift's weight and reps. */
function bestText({ best: b, logType }: S['exercises'][number], unit: WeightUnit, lang: Lang): string {
  if (!b) return '';
  if (b.distanceM !== undefined) return [b.distanceM < 1000 ? `${Math.round(b.distanceM)} m` : `${fmtNum(b.distanceM / 1000, lang, 2)} km`, b.durationSec !== undefined ? `${b.durationSec} s` : ''].filter(Boolean).join(' · ');
  if (b.reps && logType === 'bodyweightReps') return `${b.reps} ${t(lang, 'reps')}${extra(b.kg, unit, lang)}`;
  if (b.kg && b.reps) return `${w(b.kg, unit, lang)} ${unit} × ${b.reps}`;
  if (b.reps) return `${b.reps} ${t(lang, 'reps')}`;
  return b.durationSec !== undefined ? `${b.durationSec} s` : '';
}

export function Summary({ name, sum, nameOf, lang, unit, onClose }: {
  name: string; sum: S; nameOf: (id: string) => string; lang: Lang; unit: WeightUnit; onClose: () => void;
}) {
  const C = useC();
  const s = useStyles(mk, C);
  const insets = useSafeAreaInsets();
  const time = useCount(sum.durationMs, 250);
  const sets = useCount(sum.sets, 400);
  const kg = useCount(sum.volumeKg, 550);
  useEffect(() => { if (sum.records.length) { const id = setTimeout(haptic.success, 900); return () => clearTimeout(id); } }, [sum.records.length]);

  const h = sum.headline;
  /** a lift with your own body: its kilos are extra weight */
  const own = (r: Rec) => sum.exercises.some((x) => x.exerciseId === r.exerciseId && x.logType === 'bodyweightReps');
  // inside a Danish sentence the exercise is a common noun: "Stærkeste bænkpres med stang nogensinde"
  const named = h.exerciseId ? nameOf(h.exerciseId) : '';
  const ex = lang === 'da' && named ? named.charAt(0).toLowerCase() + named.slice(1) : named;
  // a record gets a short headline; the sentence naming it goes under it, smaller, so the exercise name can't take over
  const recordLine = h.key === 'record'
    ? t(lang, h.kind === 'kg' ? 'recordKg' : h.kind === 'e1rm' ? 'recordE1rm' : h.kind === 'reps' ? (sum.records[0].atWeight ? 'recordAt' : 'recordReps') : 'recordLong', { x: ex, w: sum.records[0].kg ? `${own(sum.records[0]) ? '+' : ''}${w(sum.records[0].kg, unit, lang)} ${unit}` : '' })
    : null;
  const headline = h.key === 'record' ? (sum.records.length > 1 ? t(lang, 'bestHeadN', { n: sum.records.length }) : t(lang, 'bestHead1'))
    : h.key === 'biggest' ? t(lang, 'biggest', { x: name })
    : h.key === 'more' ? t(lang, 'more', { n: tonnage(h.moreKg ?? 0, unit, lang), x: name })
    : h.first ? t(lang, 'nthFirst') : h.n === 1 ? t(lang, 'nth1') : t(lang, 'nth', { n: h.n ?? 1 });
  /** a record in its own measure, and the one it beat: "85 kg", "+12.5 kg", "12 reps, +10 kg", "60 kg × 12" */
  const recText = (r: Rec, v: number, kg: number | undefined) => {
    // an estimate: whole kilos, unless that hides what was gained ("114 kg, was 114 kg", OnePlus, 27 Dec)
    if (r.kind === 'e1rm') { const as = (x: number) => kgToDisplay(x, unit), whole = Math.round(as(r.value)) !== Math.round(as(r.previous)); return `${fmtNum(as(v), lang, whole ? 0 : 1)} ${unit}`; }
    if (r.kind === 'kg') return own(r) && !v ? t(lang, 'noExtra') : `${own(r) ? '+' : ''}${w(v, unit, lang)} ${unit}`;
    if (r.kind === 'reps') return kg && !own(r) ? `${w(kg, unit, lang)} ${unit} × ${v}` : `${v} ${t(lang, 'reps')}${extra(kg, unit, lang)}`;
    if (r.kind === 'duration') return `${v} s`;
    return `${fmtNum(v / 1000, lang, 2)} km`;
  };

  return (
    <View style={[s.room, { paddingTop: insets.top + 24 }]}>
      <Scrolls>{(moves) => <ScrollView {...moves} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 120 }}>
        <Animated.Text entering={FadeIn.duration(300)} style={s.kicker}>{name}</Animated.Text>
        <Animated.Text entering={FadeInDown.springify().stiffness(M.calm.stiffness).damping(M.calm.damping).delay(80)} style={s.headline}>{headline}</Animated.Text>
        {!!recordLine && <Animated.Text entering={FadeIn.delay(160).duration(260)} style={s.subline}>{recordLine}</Animated.Text>}
        <View style={s.stats}>
          {[[t(lang, 'time'), clock(time)], [t(lang, 'sets'), String(Math.round(sets))], [t(lang, 'lifted'), tonnage(kg, unit, lang)]].map(([k, v], i) => (
            <Animated.View key={k} entering={FadeInDown.delay(200 + i * 120).springify().stiffness(M.calm.stiffness).damping(M.calm.damping)} style={s.stat}>
              <Text style={s.statKey}>{k}</Text>
              {/* the number thin and big, its unit small beside it */}
              <Text style={s.statVal} numberOfLines={1} adjustsFontSizeToFit>{v.split(' ')[0]}{v.includes(' ') && <Text style={s.statUnit}> {v.split(' ').slice(1).join(' ')}</Text>}</Text>
            </Animated.View>
          ))}
        </View>
        {sum.vsLast && (
          <Animated.Text entering={FadeIn.delay(900)} style={s.vs}>
            {lang === 'da' ? 'Sidst' : 'Last time'}: {nSets(sum.vsLast.sets, lang)} · {tonnage(sum.vsLast.volumeKg, unit, lang)}
          </Animated.Text>
        )}
        {sum.records.length > 0 && (
          <>
            <Text style={s.section}>{t(lang, sum.records.length === 1 ? 'best' : 'bests')}</Text>
            {sum.records.map((r, i) => (
              <Animated.View key={`${r.exerciseId}${r.kind}`} entering={pop(700 + i * 140)} style={s.best}>
                <View style={s.bestTop}>
                  <Text style={s.bestStar}>★</Text>
                  <Text style={s.bestName} numberOfLines={1}>{nameOf(r.exerciseId)}</Text>
                </View>
                <Text style={[s.bestVal, NUM]} numberOfLines={1} adjustsFontSizeToFit>{r.kind === 'e1rm' ? '≈ ' : ''}{recText(r, r.value, r.kg)}</Text>
                <Text style={s.bestWas}>{r.kind === 'e1rm' ? `${t(lang, 'est1rm')} · ` : ''}{t(lang, 'was', { x: recText(r, r.previous, r.previousKg) })}</Text>
              </Animated.View>
            ))}
          </>
        )}
        <Text style={s.section}>{lang === 'da' ? 'Øvelser' : 'Exercises'}</Text>
        {sum.exercises.map((x, i) => (
          <Animated.View key={`${x.exerciseId}${i}`} entering={FadeInDown.delay(500 + i * 60).duration(260)} style={s.ex}>
            <Text style={s.exName} numberOfLines={1}>{nameOf(x.exerciseId)}</Text>
            <Text style={[s.exVal, NUM]}>
              {[nSets(x.sets, lang), bestText(x, unit, lang)].filter(Boolean).join('  ·  ')}
            </Text>
          </Animated.View>
        ))}
      </ScrollView>}</Scrolls>
      <View style={[s.foot, { paddingBottom: insets.bottom + 16 }]}>
        <Press on="fixed" label={t(lang, 'close')} onPress={onClose} style={s.close}><Text style={s.closeText}>{t(lang, 'close')}</Text></Press>
      </View>
    </View>
  );
}

const mk = (C: Pal) => StyleSheet.create({
  room: { flex: 1, backgroundColor: C.bg },
  kicker: { fontFamily: F.medium, fontSize: 14, color: C.soft, textTransform: 'uppercase', letterSpacing: 0.8 },
  headline: { fontFamily: F.semibold, fontSize: 34, lineHeight: 40, color: C.ink, letterSpacing: -0.8, marginTop: 8 },
  subline: { fontFamily: F.regular, fontSize: 17, lineHeight: 23, color: C.soft, marginTop: 6 },
  stats: { flexDirection: 'row', gap: 10, marginTop: 24 },
  stat: { flex: 1, backgroundColor: C.card, borderRadius: R.card, paddingVertical: 16, paddingHorizontal: 14, boxShadow: C.shadow },
  statKey: { fontFamily: F.medium, fontSize: 12, color: C.soft },
  statVal: { ...TYPE.number, fontSize: 40, color: C.ink, marginTop: 4, letterSpacing: -1 },
  statUnit: { fontFamily: F.regular, fontSize: 15, color: C.soft, letterSpacing: 0 },
  vs: { fontFamily: F.regular, fontSize: 13, color: C.soft, marginTop: 12 },
  section: { fontFamily: F.medium, fontSize: 12, color: C.faint, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 28, marginBottom: 10 },
  best: { backgroundColor: C.bestCard, borderRadius: R.card, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 18, marginBottom: 10 },
  bestTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bestStar: { fontSize: 18, color: C.best },
  bestName: { flex: 1, fontFamily: F.semibold, fontSize: 16, color: C.bestInk },
  // the record itself is the big thin number, the way the app shows a number that matters
  bestVal: { ...TYPE.number, fontSize: 52, lineHeight: 60, color: C.bestInk, letterSpacing: -1.5, marginTop: 6 },
  bestWas: { fontFamily: F.regular, fontSize: 13, color: C.bestInkSoft, marginTop: 2 },
  ex: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, gap: 12 },
  exName: { flex: 1, fontFamily: F.medium, fontSize: 15, color: C.ink },
  exVal: { fontFamily: F.regular, fontSize: 14, color: C.soft },
  foot: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, backgroundColor: C.bg },
  close: { height: 56, borderRadius: R.pill, backgroundColor: C.go, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontFamily: F.semibold, fontSize: 17, color: C.goInk },
});
