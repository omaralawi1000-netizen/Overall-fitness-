// The bar at the bottom of the workout. Between sets it says what's next; a tick turns it into the rest: the blue fills
// the bar and drains with the clock (the end time is stored, so a locked phone or a restart comes back to the right
// second), the last three seconds each land with a pulse, and at zero the whole bar turns blue: go. Then it
// counts how far over you are until the next tick. Paused, it offers Resume. One bar throughout, its content changing.
import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolateColor, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import type { Session } from '../../../engine/model';
import { restLeftMs } from '../../../engine/workout';
import { Press } from '../../ui/Press';
import { useNow } from './data';
import { haptic } from '../../ui/haptics';
import * as core from '../../modules/aven-core';
import { F, M, NUM, R, useC, useStyles, type Pal } from './look';
import { clock, t, type Lang } from './words';

/** How long the bar keeps counting past the end of a rest; after that it goes back to saying what's next. */
export const OVER_MS = 3 * 60_000;

/** The rest's clock, shared by the bar and the focus view: the time left, the fill draining on the UI thread to the
 *  stored end time, the deep green while resting or just over, and a pulse on each of the last three seconds and
 *  at zero. What is felt comes from the phone's own part, the same with Aven open or not: two short at ten seconds, three at
 *  zero (modules/aven-core, Almost.kt and Ring.kt). */
export function useRest(session: Session) {
  const now = useNow(200);
  const rest = session.rest;
  const left = restLeftMs(rest, now);
  const paused = session.state === 'paused';
  const resting = !!rest && left !== null && left > 0;
  const over = !!rest && left !== null && left <= 0 && left > -OVER_MS;

  // the fill: a fraction of the bar, draining on the UI thread to the stored end time
  const frac = useSharedValue(0);
  const goBg = useSharedValue(0);
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!rest || paused) { cancelAnimation(frac); frac.value = withTiming(rest && paused && rest.totalSec > 0 ? Math.max(0, (rest.pausedLeftMs ?? 0) / (rest.totalSec * 1000)) : 0, { duration: 200 }); return; }
    const ms = Math.max(0, rest.endsAt - Date.now());
    const f = rest.totalSec > 0 ? Math.min(1, ms / (rest.totalSec * 1000)) : 0;
    frac.value = withSequence(withTiming(f, { duration: 160 }), withTiming(0, { duration: ms, easing: Easing.linear }));
  }, [rest?.endsAt, rest?.totalSec, rest?.pausedLeftMs, paused]); // eslint-disable-line react-hooks/exhaustive-deps
  // resting or just over, the bar is the deep green; the time left is a lighter band on it that drains to the left
  useEffect(() => { goBg.value = withTiming(resting || over ? 1 : 0, { duration: 260 }); }, [resting, over, goBg]);

  // the last three seconds, and zero
  const sec = left === null ? null : Math.ceil(left / 1000);
  const lastSec = useRef<number | null>(null);
  useEffect(() => {
    if (sec === null || paused) { lastSec.current = sec; return; }
    if (sec !== lastSec.current) {
      if (sec <= 3 && sec >= 1 && lastSec.current !== null && lastSec.current > sec) { pulse.value = withSequence(withTiming(1.08, { duration: 90 }), withSpring(1, M.quick)); }
      // seen happening, not found over on coming back to Aven: the phone itself said it then
      if (sec <= 0 && sec > -2 && lastSec.current !== null && lastSec.current > 0) { if (!core.available) haptic.success(); pulse.value = withSequence(withTiming(1.12, { duration: 110 }), withSpring(1, M.calm)); }
      lastSec.current = sec;
    }
  }, [sec, paused, pulse]);

  return { rest, left, paused, resting, over, frac, goBg, pulse };
}

export function RestBar({ session, next, none, nextShort, nextSub, lang, onAdjust, onSkip, onResume, onNext }: {
  session: Session; next: string | null; /** what stands there instead: every set done, or none yet */ none: string; nextShort: string; nextSub: string; lang: Lang;
  onAdjust: (sec: number) => void; onSkip: () => void; onResume: () => void; onNext: () => void;
}) {
  const C = useC();
  const s = useStyles(mk, C);
  const { left, paused, resting, over, frac, goBg, pulse } = useRest(session);

  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: frac.value }] }));
  const bar = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(goBg.value, [0, 1], [C.bar, C.goDeep]) }));
  const big = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  if (paused) {
    return (
      <Animated.View style={[s.bar, bar]}>
        <View style={s.textCol}>
          <Text style={s.kicker}>{t(lang, 'paused')}</Text>
          <Text style={s.line} numberOfLines={1}>{next ?? none}</Text>
        </View>
        <Press on="fixed" label={t(lang, 'resumeIt')} onPress={onResume} style={s.solid}><Text style={s.solidText}>{t(lang, 'resumeIt')}</Text></Press>
      </Animated.View>
    );
  }
  return (
    <Animated.View style={[s.bar, bar]}>
      <Animated.View style={[StyleSheet.absoluteFill, s.fill, fill]} />
      {resting || over ? (
        <>
          <Press on="fixed" label={`${over ? t(lang, 'go') : t(lang, 'rest')}, ${next ?? none}`} onPress={onNext} style={s.clockCol}>
            <Text style={s.kicker} numberOfLines={1}>{over ? t(lang, 'go') : t(lang, 'rest')}{next ? `  →  ${nextShort}` : ''}</Text>
            <Animated.View style={[s.clockRow, big]}>
              <Text style={[s.clock, NUM]}>{over ? `+${clock(-left!)}` : clock(left! + 999)}</Text>
              {!!next && <Text style={[s.nextSub, s.clockSub]} numberOfLines={1}>{nextSub}</Text>}
            </Animated.View>
          </Press>
          {resting ? (
            <View style={s.btns}>
              <Press on="fixed" label="−15" onPress={() => onAdjust(-15)} style={s.round}><Text style={s.roundText}>−15</Text></Press>
              <Press on="fixed" label="+15" onPress={() => onAdjust(15)} style={s.round}><Text style={s.roundText}>+15</Text></Press>
              <Press on="fixed" label={t(lang, 'skip')} onPress={onSkip} style={s.round}><Text style={s.roundText}>›</Text></Press>
            </View>
          ) : (
            <Press on="fixed" label={t(lang, 'skip')} onPress={onSkip} style={s.round}><Text style={s.roundText}>✕</Text></Press>
          )}
        </>
      ) : (
        <Press on="fixed" label={next ?? none} onPress={onNext} style={s.nextTap}>
          <Text style={s.kicker}>{next ? t(lang, 'next') : t(lang, 'done')}</Text>
          <Text style={s.line} numberOfLines={1}>{next ?? none}</Text>
          <Text style={s.nextSub} numberOfLines={1}>{next ? nextSub : t(lang, 'finishHint')}</Text>
        </Press>
      )}
    </Animated.View>
  );
}

const mk = (C: Pal) => StyleSheet.create({
  bar: { height: 76, borderRadius: R.card, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12, boxShadow: C.barShadow, borderWidth: C.tone === 'dark' ? StyleSheet.hairlineWidth : 0, borderColor: 'rgba(255,255,255,0.14)' },
  fill: { backgroundColor: 'rgba(255,255,255,0.16)', transformOrigin: 'left center' },
  textCol: { flex: 1 },
  nextTap: { flex: 1, height: '100%', justifyContent: 'center' },
  kicker: { fontFamily: F.medium, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', color: C.barSoft },
  line: { fontFamily: F.semibold, fontSize: 16, color: C.barInk, marginTop: 1 },
  clockCol: { flex: 1, height: '100%', justifyContent: 'center' },
  clockRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, transformOrigin: 'left center' },
  clockSub: { flexShrink: 1, fontSize: 13 },
  clock: { fontFamily: F.semibold, fontSize: 30, color: C.barInk, letterSpacing: -0.5 },
  nextSub: { fontFamily: F.regular, fontSize: 12, color: C.barSoft, marginTop: 1 },
  btns: { flexDirection: 'row', gap: 6 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.barButton, alignItems: 'center', justifyContent: 'center' },
  roundText: { fontFamily: F.semibold, fontSize: 13, color: C.barInk },
  solid: { height: 44, paddingHorizontal: 18, borderRadius: R.pill, backgroundColor: C.go, justifyContent: 'center' },
  solidText: { fontFamily: F.semibold, fontSize: 15, color: C.goInk },
});
