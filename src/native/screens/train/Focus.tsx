// The live workout as one thing at a time: the day's picture fills the screen, the one number that matters now sits on
// it big and thin (the next set's weight and reps, or the rest counting down, the way a lock screen shows the time),
// and one glass pill at the bottom holds the one action (the tick, or −15 / +15 / skip). The pill is the same piece
// throughout: it turns deep green while you rest, a lighter band draining with the clock, and back to glass for the
// next set. Every set at once is one tap away ("All exercises"), in the list. Why: of the workout screens Omar marked
// on 6 Dec he refused every set table and loved one picture, a small frosted pill over a full-screen wallpaper
// (docs/workout.md). Not approved.
import { useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut, interpolateColor, useAnimatedStyle } from 'react-native-reanimated';
import type { ExerciseInfo } from '../../../engine/training';
import type { Session, Slot, WorkSet } from '../../../engine/model';
import type { WeightUnit } from '../../../engine/units';
import { exerciseName } from '../../../engine/training';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';
import { SAME_TAP_MS } from '../../nav';
import { TYPE, useLook } from '../../ui/theme';
import { cellText, type RowView } from './ExerciseCard';
import { F, NUM, R, useC } from './look';
import { useRest } from './RestBar';
import { clock, t, type Lang } from './words';

/** Where the first number ends and the second begins, as a share of the whole width: the line stands in the middle, its
 *  digits big, the units small, so the wider number has more than half of it. */
function split(two: [string, string][]): number {
  const [a, b] = two.map(([v, u]) => v.length * 4 + u.length + 1);
  return 0.5 + (0.5 * (a - b)) / (a + b + 5);
}

export interface FocusCard { slot: Slot; x: ExerciseInfo; rows: RowView[]; /** what it is done in turn with */ turn: string }

export function Focus({ session, cards, nextId, nextShort, done, total, lang, unit, onTick, onEdit, onAll, onAdd, onAdjust, onSkip, onResume }: {
  session: Session; cards: FocusCard[]; nextId: string | undefined; nextShort: string; done: number; total: number; lang: Lang; unit: WeightUnit;
  onTick: (set: WorkSet) => void; onEdit: (set: WorkSet, at: number) => void; onAll: () => void; onAdd: () => void;
  onAdjust: (sec: number) => void; onSkip: () => void; onResume: () => void;
}) {
  const C = useC();
  const look = useLook();
  const { left, paused, resting, over, frac, goBg, pulse } = useRest(session);

  const card = cards.find((c) => c.rows.some((r) => r.set.id === nextId));
  const row = card?.rows.find((r) => r.set.id === nextId);
  const warm = row?.set.type === 'warmup';
  const ofKind = card && row ? card.rows.filter((r) => (r.set.type === 'warmup') === warm) : [];
  const place = row ? t(lang, warm ? 'warmOf' : 'setOf', { a: ofKind.indexOf(row) + 1, b: ofKind.length }) : '';
  const big = card && row ? cellText(card.x.logType, row.values, unit, lang) : null;
  const last = row?.prev ? `${t(lang, 'last')} ${cellText(card!.x.logType, row.prev, unit, lang).map(([v, u]) => `${v} ${u}`).join(card!.x.logType === 'bodyweightReps' ? ', ' : ' × ')}` : '';

  // what the picture says now, and what the pill holds
  const face = paused ? 'paused' : resting ? 'rest' : cards.length === 0 ? 'empty' : !row ? 'done' : 'set';
  const green = resting || over;

  const pill = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(goBg.value, [0, 1], [look.bar.clear, C.goDeep]) }));
  const band = useAnimatedStyle(() => ({ transform: [{ scaleX: frac.value }] }));
  const beat = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const ink = { color: look.ink.ink }, soft = { color: look.ink.soft };
  const onPill = green ? '#FFFFFF' : look.ink.ink;

  // Log, Skip and the rest take turns in one place: the second half of a double tap on Log skipped the rest that had just begun,
  // and on Skip it logged the next set
  const turn = `${face}:${row?.set.id ?? ''}`, turned = useRef({ turn, at: 0 });
  if (turned.current.turn !== turn) turned.current = { turn, at: Date.now() };
  const meant = (f: () => void) => () => { if (Date.now() - turned.current.at >= SAME_TAP_MS) f(); };

  return (
    <View style={s.room}>
      <View style={s.stage}>
        {face === 'rest' || (face === 'set' && over) ? (
          <Animated.View key="clock" entering={FadeIn.duration(240)} exiting={FadeOut.duration(160)} style={s.center}>
            <Text style={[s.kicker, over ? { color: C.goText } : soft]}>{over ? t(lang, 'go') : t(lang, 'rest')}</Text>
            <Animated.Text style={[s.huge, NUM, over ? s.over : ink, over && { color: C.goText }, beat]}>{over ? `+${clock(-left!)}` : clock(left! + 999)}</Animated.Text>
            {/* the reps he got are put right here too, without a way round by the list: the clock can stand for three minutes after a rest */}
            {!!big && !!row && (
              <Press on="fixed" label={`${t(lang, 'editSet')}: ${nextShort}, ${big.map((n) => n.join(' ')).join(' × ')}`} onPress={() => onEdit(row.set, card?.x.logType === 'bodyweightReps' ? 0 : big.length - 1)} style={s.nextTap}>
                <Text style={[s.sub, soft, { marginTop: 0 }]} numberOfLines={1}>→ {nextShort}  ·  {big.map(([v, u]) => `${v} ${u}`).join(' × ')}</Text>
              </Press>
            )}
          </Animated.View>
        ) : face === 'set' && card && row && big ? (
          <Animated.View key={row.set.id} entering={FadeIn.duration(240)} exiting={FadeOut.duration(160)} style={s.center}>
            <Text style={[s.kicker, soft]} numberOfLines={1}>{exerciseName(card.x, lang)}</Text>
            <Press on="fixed" label={t(lang, 'editSet')} onPressAt={(share) => onEdit(row.set, big.length > 1 && share > split(big) ? 1 : 0)} style={s.numTap}>
              <Text style={[s.huge, NUM, ink]} numberOfLines={1} adjustsFontSizeToFit>
                {big.map(([v, u], i) => (
                  <Text key={i}>{i > 0 && <Text style={[s.times, soft]}>{'  ×  '}</Text>}{v}<Text style={[s.unit, soft]}> {u}</Text></Text>
                ))}
              </Text>
            </Press>
            <Text style={[s.sub, soft]} numberOfLines={1}>{[place, last].filter(Boolean).join('  ·  ')}</Text>
            {!!card.turn && <Text style={[s.sub, soft, { marginTop: 2 }]} numberOfLines={1}>{card.turn}</Text>}
          </Animated.View>
        ) : (
          <Animated.View key={face} entering={FadeIn.duration(240)} exiting={FadeOut.duration(160)} style={s.center}>
            <Text style={[s.word, ink]}>{face === 'paused' ? t(lang, 'paused') : face === 'empty' ? t(lang, 'emptyWorkout') : t(lang, 'allDone')}</Text>
            {face === 'done' && <Text style={[s.sub, soft]}>{t(lang, 'finishHint')}</Text>}
          </Animated.View>
        )}
      </View>

      {/* when every set is done the bar itself says it */}
      {total > 0 && face !== 'done' && (
        <Press on="fixed" label={t(lang, 'allEx')} onPress={onAll} style={[s.all, { backgroundColor: look.card.fill }]}>
          <Text style={[s.allText, ink]}>{t(lang, 'allEx')}</Text>
          <Text style={[s.allText, NUM, soft]}>{done}/{total}</Text>
        </Press>
      )}

      <Animated.View style={[s.pill, { boxShadow: `${look.bar.edge}, ${look.bar.shadow}` }, pill]}>
        <Animated.View style={[StyleSheet.absoluteFill, s.band, band]} />
        {face === 'rest' ? (
          <Animated.View key="rest" entering={FadeIn.duration(200)} style={s.pillRow}>
            {[['−15', () => onAdjust(-15)], ['+15', () => onAdjust(15)]].map(([k, f]) => (
              <Press on="fixed" key={k as string} label={k as string} onPress={meant(f as () => void)} style={s.round}><Text style={s.roundText}>{k as string}</Text></Press>
            ))}
            <Press on="fixed" label={t(lang, 'skip')} onPress={meant(onSkip)} style={[s.round, s.wide]}><Text style={s.roundText}>{t(lang, 'skip')}</Text></Press>
          </Animated.View>
        ) : face === 'set' && card && row ? (
          // the whole bar logs it, not only the tick: the words looked like the button and did nothing (OnePlus, 25 Dec)
          <Animated.View key="set" entering={FadeIn.duration(200)}>
            <Press on="fixed" label={t(lang, 'logSet')} onPress={meant(() => onTick(row.set))} style={[s.pillRow, s.wholePill]}>
              <View style={s.dots}>
                {card.rows.filter((r) => r.set.done || !r.set.skipped).map((r) => (
                  <View key={r.set.id} style={[s.dot, r.set.type === 'warmup' && s.dotWarm,
                    r.set.done ? { backgroundColor: green ? '#FFFFFF' : C.go, borderColor: 'transparent' } : r.set.id === row.set.id ? { borderColor: green ? '#FFFFFF' : C.go } : { borderColor: green ? 'rgba(255,255,255,0.45)' : C.faint }]} />
                ))}
              </View>
              <Text style={[s.pillText, { color: onPill }]} numberOfLines={1}>{t(lang, 'logSet')}</Text>
              <View style={[s.tick, { backgroundColor: green ? '#FFFFFF' : C.go }]}>
                <Icon name="check" color={green ? C.goDeep : C.goInk} size={30} />
              </View>
            </Press>
          </Animated.View>
        ) : face === 'paused' ? (
          <Press on="fixed" label={t(lang, 'resumeIt')} onPress={onResume} style={s.pillTap}><Text style={[s.pillText, s.alone, { color: onPill }]}>{t(lang, 'resumeIt')}</Text></Press>
        ) : face === 'empty' ? (
          <Press on="fixed" label={t(lang, 'addExercise')} onPress={onAdd} style={s.pillTap}><Text style={[s.pillText, s.alone, { color: C.goText }]}>+ {t(lang, 'addExercise')}</Text></Press>
        ) : (
          <Press on="fixed" label={t(lang, 'allEx')} onPress={onAll} style={s.pillTap}><Text style={[s.pillText, s.alone, { color: onPill }]}>{t(lang, 'allEx')}</Text></Press>
        )}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  room: { flex: 1, paddingHorizontal: 16 },
  stage: { flex: 1, justifyContent: 'center' },
  center: { alignItems: 'center', paddingHorizontal: 8 },
  kicker: { fontFamily: F.medium, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase' },
  numTap: { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 4 },
  huge: { ...TYPE.number, fontSize: 88, letterSpacing: -3, marginTop: 6, includeFontPadding: false },
  /** past the rest: a little heavier, so the green holds on a bright sky */
  over: { fontFamily: F.light },
  times: { fontFamily: F.light, fontSize: 40, letterSpacing: 0 },
  unit: { fontFamily: F.regular, fontSize: 20, letterSpacing: 0 },
  sub: { fontFamily: F.regular, fontSize: 15, marginTop: 8 },
  // room for a finger around the line, with the line where it always stood
  nextTap: { paddingVertical: 14, paddingHorizontal: 20, marginTop: -6, marginBottom: -14 },
  word: { fontFamily: F.semibold, fontSize: 26, letterSpacing: -0.5, textAlign: 'center' },
  all: { alignSelf: 'center', flexDirection: 'row', gap: 10, height: 40, paddingHorizontal: 18, borderRadius: R.pill, alignItems: 'center', marginBottom: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.35)' },
  allText: { fontFamily: F.medium, fontSize: 14 },
  pill: { height: 84, borderRadius: R.pill, overflow: 'hidden', justifyContent: 'center' },
  band: { backgroundColor: 'rgba(255,255,255,0.16)', transformOrigin: 'left center' },
  pillRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 24, paddingRight: 12, gap: 12 },
  wholePill: { height: 84 },
  pillTap: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pillText: { flex: 1, fontFamily: F.semibold, fontSize: 17, textAlign: 'center' },
  // a word alone on the pill sits in its middle (flex: 1 above stretched it to the top in a column; emulator, 6 Dec)
  alone: { flex: 0 },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 },
  dotWarm: { width: 8, height: 8, borderRadius: 4 },
  tick: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  round: { flex: 1, height: 56, borderRadius: R.pill, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  wide: { flex: 1.4 },
  roundText: { fontFamily: F.semibold, fontSize: 16, color: '#FFFFFF' },
});
