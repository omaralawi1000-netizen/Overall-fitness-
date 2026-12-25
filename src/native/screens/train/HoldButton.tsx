// For the big decisions (finish, throw a workout away): hold, and the button fills from the left under the finger.
// Let go early and the fill springs back; held to the end it commits with a firm buzz. A tap alone never commits: it says
// to hold (`onTap`), so the button never just seems dead.
import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { GestureDetector, useLongPressGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { press } from '../../../motion/tokens';
import { haptic } from '../../ui/haptics';
import { useStopsPage } from '../../ui/scroll';
import { F, M, R, useC, useStyles, type Pal } from './look';

export function HoldButton({ text, onDone, onTap, ms = 650, tone = 'go', style, label, children }: {
  text: string; onDone: () => void; onTap?: () => void; ms?: number; tone?: 'go' | 'stop' | 'quiet'; style?: StyleProp<ViewStyle>; label: string; children?: ReactNode;
}) {
  const C = useC();
  const s = useStyles(mk, C);
  const p = useSharedValue(0);
  const sq = useSharedValue(1);
  const fired = useSharedValue(false);
  const down = useSharedValue({ x: 0, y: 0 });
  // this finger only stopped the page: nothing fills, nothing happens
  const stopping = useSharedValue(false);
  const stopsPage = useStopsPage();
  const done = () => { haptic.tap(); onDone(); };
  const start = () => haptic.select();
  const hold = useLongPressGesture({
    minDuration: ms,
    // throwing a workout away sits on a page that scrolls: a slow scroll that began on it must not count as holding it
    maxDistance: tone === 'stop' ? 8 : 40,
    onBegin: (e) => {
      'worklet';
      down.value = { x: e.absoluteX, y: e.absoluteY };
      stopping.value = stopsPage();
      if (stopping.value) return;
      sq.value = press.scale;
      fired.value = false;
      p.value = withTiming(1, { duration: ms, easing: Easing.linear });
      scheduleOnRN(start);
    },
    onActivate: () => {
      'worklet';
      if (stopping.value) return;
      fired.value = true;
      // full while the screen changes; if nothing changed (the finish was refused) it empties again
      p.value = withSequence(withTiming(1, { duration: 0 }), withDelay(900, withSpring(0, M.quick)));
      scheduleOnRN(done);
    },
    onFinalize: (e) => {
      'worklet';
      if (stopping.value) return;
      sq.value = withTiming(1, { duration: press.releaseMs });
      // committed: the fill stays full while the screen changes; let go early: it springs back
      if (fired.value) return;
      p.value = withSpring(0, M.quick);
      // a finger that moved was dragging the sheet or the page, not tapping
      if (onTap && Math.hypot(e.absoluteX - down.value.x, e.absoluteY - down.value.y) < 6) scheduleOnRN(onTap);
    },
  });
  // quiet: glass at rest (the page's frosted card), and the green arrives only with the hold, filling under the finger
  const base = tone === 'stop' ? C.stopSoft : tone === 'quiet' ? C.card : C.go;
  const fillC = tone === 'stop' ? C.stopFill : tone === 'quiet' ? C.go : C.goDeep;
  const ink = tone === 'go' ? C.goInk : tone === 'stop' ? C.stop : C.ink;
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: p.value }] }));
  const squeeze = useAnimatedStyle(() => ({ transform: [{ scale: sq.value }] }));
  // quiet: a second copy of the words in the green's own dark ink rides inside the fill, so each letter turns dark the
  // moment the green reaches it and stays readable at night (Codex, 6 Dec)
  const [w, setW] = useState(0);
  const clip = useAnimatedStyle(() => ({ width: p.value * w }));
  return (
    <GestureDetector gesture={hold}>
      <Animated.View accessible accessibilityRole="button" accessibilityLabel={label}
        style={[s.pill, { backgroundColor: base }, tone === 'quiet' && s.glass, style, squeeze]}>
        {/* measures the inside of the pill (within its hairline edge), where the words sit */}
        <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={(e) => setW(e.nativeEvent.layout.width)} />
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: fillC, transformOrigin: 'left center' }, fill]} />
        <View style={s.inner}>
          {children}
          <Text style={[s.text, { color: ink }]}>{text}</Text>
        </View>
        {tone === 'quiet' && w > 0 && (
          <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[s.clip, clip]}>
            <View style={[s.inner, { width: w, height: '100%', paddingHorizontal: 18 }]}>
              {children}
              <Text style={[s.text, { color: C.goInk }]}>{text}</Text>
            </View>
          </Animated.View>
        )}
      </Animated.View>
    </GestureDetector>
  );
}

const mk = (_: Pal) => StyleSheet.create({
  pill: { height: 44, borderRadius: R.pill, overflow: 'hidden', paddingHorizontal: 18, justifyContent: 'center' },
  inner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  text: { fontFamily: F.semibold, fontSize: 15 },
  clip: { position: 'absolute', left: 0, top: 0, bottom: 0, overflow: 'hidden' },
  glass: { borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.35)' },
});
