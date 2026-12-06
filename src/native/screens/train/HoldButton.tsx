// For the big decisions (finish, throw a workout away): hold, and the button fills from the left under the finger.
// Let go early and the fill springs back; held to the end it commits with a firm buzz. A tap alone never commits.
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { GestureDetector, useLongPressGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { press } from '../../../motion/tokens';
import { haptic } from '../../ui/haptics';
import { F, M, R, useC, useStyles, type Pal } from './look';

export function HoldButton({ text, onDone, ms = 650, tone = 'go', style, label, children }: {
  text: string; onDone: () => void; ms?: number; tone?: 'go' | 'stop' | 'quiet'; style?: StyleProp<ViewStyle>; label: string; children?: ReactNode;
}) {
  const C = useC();
  const s = useStyles(mk, C);
  const p = useSharedValue(0);
  const sq = useSharedValue(1);
  const fired = useSharedValue(false);
  const done = () => { haptic.tap(); onDone(); };
  const start = () => haptic.select();
  const hold = useLongPressGesture({
    minDuration: ms,
    maxDistance: 40,
    onBegin: () => {
      'worklet';
      sq.value = press.scale;
      fired.value = false;
      p.value = withTiming(1, { duration: ms, easing: Easing.linear });
      scheduleOnRN(start);
    },
    onActivate: () => {
      'worklet';
      fired.value = true;
      // full while the screen changes; if nothing changed (the finish was refused) it empties again
      p.value = withSequence(withTiming(1, { duration: 0 }), withDelay(900, withSpring(0, M.quick)));
      scheduleOnRN(done);
    },
    onFinalize: () => {
      'worklet';
      sq.value = withTiming(1, { duration: press.releaseMs });
      // committed: the fill stays full while the screen changes; let go early: it springs back
      if (!fired.value) p.value = withSpring(0, M.quick);
    },
  });
  // quiet: glass at rest (the page's frosted card), and the green arrives only with the hold, filling under the finger
  const base = tone === 'stop' ? C.stopSoft : tone === 'quiet' ? C.card : C.go;
  const fillC = tone === 'stop' ? C.stopFill : tone === 'quiet' ? C.go : C.goDeep;
  const ink = tone === 'go' ? C.goInk : tone === 'stop' ? C.stop : C.ink;
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: p.value }] }));
  const squeeze = useAnimatedStyle(() => ({ transform: [{ scale: sq.value }] }));
  // quiet: the words turn to the green's own dark ink as the fill reaches them, so they stay readable at night (Codex, 6 Dec)
  const words = useAnimatedStyle(() => ({ color: tone === 'quiet' ? interpolateColor(p.value, [0.3, 0.6], [ink, C.goInk]) : ink }));
  return (
    <GestureDetector gesture={hold}>
      <Animated.View accessible accessibilityRole="button" accessibilityLabel={label} style={[s.pill, { backgroundColor: base }, tone === 'quiet' && s.glass, style, squeeze]}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: fillC, transformOrigin: 'left center' }, fill]} />
        <View style={s.inner}>
          {children}
          <Animated.Text style={[s.text, words]}>{text}</Animated.Text>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

const mk = (_: Pal) => StyleSheet.create({
  pill: { height: 44, borderRadius: R.pill, overflow: 'hidden', paddingHorizontal: 18, justifyContent: 'center' },
  inner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  text: { fontFamily: F.semibold, fontSize: 15 },
  glass: { borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.35)' },
});
