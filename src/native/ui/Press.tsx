// Everything tappable goes through Press. The squeeze starts on the UI thread the moment a finger lands (visible on
// the next frame), so a tap never waits for JavaScript. Taps come from gesture-handler, not React Native's Pressable,
// because with ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS on, React Native's Pressable can drop taps on a view that moved
// (docs/research/native-drag-2026-12-03/).
//
// A tap is a finger that comes down and goes up in the same place. Nothing else says so for us: gesture-handler's taps go
// on while a page scrolls under them, so without a limit a scroll that began on a button pressed it (OnePlus, 23 Dec).
import { useState, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GestureDetector, useExclusiveGestures, useLongPressGesture, useTapGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { press } from '../../motion/tokens';
import { useStopsPage } from './scroll';

/** How far a finger may slip and still be a tap (dp), by what the button sits on. */
const SLIP = {
  /** a page that scrolls up and down: Android starts the scroll at 8, so the tap ends exactly there; sideways nothing moves */
  page: { x: 24, y: 8, any: 26 },
  /** a row that scrolls sideways */
  row: { x: 8, y: 8, any: 8 },
  /** a bar, a header, a number pad: nothing scrolls under the finger, so a hurried or sweaty tap still counts */
  fixed: { x: 40, y: 40, any: 40 },
};

export function Press({ onPress, onPressAt, onLongPress, style, children, label, checked, on = 'page' }: {
  /** always or never on one button, not only at times (below) */
  onLongPress?: () => void; style?: StyleProp<ViewStyle>; children: ReactNode; label: string;
  /** a switch, and whether it is on */
  checked?: boolean;
  /** what it sits on; left out, it is as careful as on a scrolling page */
  on?: keyof typeof SLIP;
} & ({ onPress: () => void; onPressAt?: undefined } |
  /** instead, for a button that shows two things: how far across it the finger was (0 left, 1 right) */
  { onPressAt: (share: number) => void; onPress?: undefined })) {
  const scale = useSharedValue(1);
  const stopsPage = useStopsPage();
  // this finger only stopped the page
  const stopping = useSharedValue(false);
  const wide = useSharedValue(0);
  const tap = useTapGesture({
    // A finger may rest on a button while the user decides: no time limit, only the small movement limit.
    maxDuration: 60_000,
    maxDeltaX: SLIP[on].x,
    maxDeltaY: SLIP[on].y,
    maxDistance: SLIP[on].any,
    onBegin: () => {
      'worklet';
      stopping.value = stopsPage();
      if (!stopping.value) scale.value = press.scale;
    },
    onActivate: (e) => {
      'worklet';
      if (stopping.value) return;
      if (onPressAt) scheduleOnRN(onPressAt, wide.value ? e.x / wide.value : 0);
      else if (onPress) scheduleOnRN(onPress);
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
    maxDistance: 8,
    onActivate: () => {
      'worklet';
      if (onLongPress && !stopping.value) scheduleOnRN(onLongPress);
    },
  });
  const both = useExclusiveGestures(hold, tap);
  // Buttons without a hold keep the plain tap. Which of the two is settled once: a detector whose gesture is swapped for another
  // one keeps the old one listening as well (gesture-handler 3.3 with Reanimated), so after a day away and back a tap on
  // Breakfast opened its menu and Add food at once (GitHub's phone, 25 Dec)
  const [holds] = useState(!!onLongPress);
  const gesture = holds ? both : tap;
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View accessible accessibilityRole={checked === undefined ? 'button' : 'switch'} accessibilityState={checked === undefined ? undefined : { checked }} accessibilityLabel={label} onLayout={onPressAt && ((e) => { wide.value = e.nativeEvent.layout.width; })} style={[style, anim]}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}
