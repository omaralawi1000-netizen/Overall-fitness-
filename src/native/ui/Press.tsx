// Everything tappable goes through Press. The squeeze starts on the UI thread the moment a finger lands (visible on
// the next frame), so a tap never waits for JavaScript. Taps come from gesture-handler, not React Native's Pressable,
// because with ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS on, React Native's Pressable can drop taps on a view that moved
// (docs/research/native-drag-2026-12-03/).
//
// A tap is a finger that comes down and goes up in the same place. Nothing else says so for us: gesture-handler's taps go
// on while a page scrolls under them, so without a limit a scroll that began on a button pressed it (OnePlus, 23 Dec).
import { useContext, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GestureDetector, useExclusiveGestures, useLongPressGesture, useTapGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { press } from '../../motion/tokens';
import { Moved } from './scroll';

/** How far a finger may slip and still be a tap (dp), by what the button sits on. */
const SLIP = {
  /** a page that scrolls up and down: Android starts the scroll at 8, so the tap ends exactly there; sideways nothing moves */
  page: { maxDeltaY: 8, maxDeltaX: 24 },
  /** a row that scrolls sideways */
  row: { maxDistance: 8 },
  /** a bar, a header, a number pad: nothing scrolls under the finger, so a hurried or sweaty tap still counts */
  fixed: { maxDistance: 40 },
};
/** A page that moved this short a time ago (ms) is still gliding. */
const GLIDING = 80;

export function Press({ onPress, onLongPress, style, children, label, on = 'page' }: {
  onPress: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>; children: ReactNode; label: string;
  /** what it sits on; left out, it is as careful as on a scrolling page */
  on?: keyof typeof SLIP;
}) {
  const scale = useSharedValue(1);
  const moved = useContext(Moved);
  // this finger only stopped the page
  const stopping = useSharedValue(false);
  const tap = useTapGesture({
    // A finger may rest on a button while the user decides: no time limit, only the small movement limit.
    maxDuration: 60_000,
    ...SLIP[on],
    onBegin: () => {
      'worklet';
      stopping.value = !!moved && Date.now() - moved.value < GLIDING;
      if (!stopping.value) scale.value = press.scale;
    },
    onActivate: () => {
      'worklet';
      if (!stopping.value) scheduleOnRN(onPress);
    },
    onFinalize: () => {
      'worklet';
      scale.value = withTiming(1, { duration: press.releaseMs, easing: Easing.out(Easing.cubic) });
    },
  });
  // A held finger (half a second) does something else where a button has one; the tap then never fires.
  const hold = useLongPressGesture({
    enabled: !!onLongPress,
    minDuration: 500,
    onActivate: () => {
      'worklet';
      if (onLongPress && !stopping.value) scheduleOnRN(onLongPress);
    },
  });
  const both = useExclusiveGestures(hold, tap);
  const gesture = onLongPress ? both : tap; // buttons without a hold keep the plain tap
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View accessible accessibilityRole="button" accessibilityLabel={label} style={[style, anim]}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}
