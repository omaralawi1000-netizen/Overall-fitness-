// Everything tappable goes through Press. The squeeze starts on the UI thread the moment a finger lands (visible on
// the next frame), so a tap never waits for JavaScript. Taps come from gesture-handler, not React Native's Pressable,
// because with ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS on, React Native's Pressable can drop taps on a view that moved
// (docs/research/native-drag-2026-12-03/).
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { GestureDetector, useExclusiveGestures, useLongPressGesture, useTapGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { press } from '../../motion/tokens';

export function Press({ onPress, onLongPress, style, children, label }: {
  onPress: () => void; onLongPress?: () => void; style?: StyleProp<ViewStyle>; children: ReactNode; label: string;
}) {
  const scale = useSharedValue(1);
  const tap = useTapGesture({
    // A finger may rest on a button while the user decides: no time limit, only a small movement limit.
    maxDuration: 60_000,
    onBegin: () => {
      'worklet';
      scale.value = press.scale;
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(onPress);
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
      if (onLongPress) scheduleOnRN(onLongPress);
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
