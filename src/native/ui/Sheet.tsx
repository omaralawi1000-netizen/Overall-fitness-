// A sheet that rests at a few heights. Apple's physics: it follows the finger, rubber-bands past its ends, can be caught
// mid-flight, and on release springs (starting at the finger's speed, no bounce) to the resting point nearest to where
// the flick would have landed. All of it runs on the UI thread.
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { nearestSnap, rubberClamp, rubberClampSlope } from '../../motion/physics';
import { springs } from '../../motion/tokens';

/** `stops` are the sheet's top edge in dp from the top of the screen, smallest (most open) first. */
export function Sheet({ stops, style, children }: { stops: readonly number[]; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const top = stops[0];
  const bottom = stops[stops.length - 1];
  const y = useSharedValue(bottom);
  const start = useSharedValue(0);
  const dragged = useSharedValue(false);

  const settle = (velocity: number) => {
    'worklet';
    const to = nearestSnap(y.value, velocity, stops);
    y.value = withSpring(to, { ...springs.sheet, velocity });
  };

  const pan = usePanGesture({
    onBegin: () => {
      'worklet';
      // A touch catches the sheet wherever it is.
      cancelAnimation(y);
      dragged.value = false;
    },
    onActivate: (e) => {
      'worklet';
      dragged.value = true;
      // The pan only activates after a few dp of movement: start from here so the sheet doesn't jump.
      start.value = y.value - e.translationY;
    },
    onUpdate: (e) => {
      'worklet';
      y.value = rubberClamp(start.value + e.translationY, top, bottom, bottom - top);
    },
    onDeactivate: (e) => {
      'worklet';
      // Past an end the sheet moves slower than the finger (the rubber band), so the spring starts at the sheet's own
      // speed, not the finger's: otherwise it would jump on release (found by Codex, 3 Dec).
      settle(e.velocityY * rubberClampSlope(start.value + e.translationY, top, bottom, bottom - top));
    },
    onFinalize: () => {
      'worklet';
      // Caught mid-flight but never dragged: settle from where it was caught.
      if (!dragged.value) settle(0);
    },
  });

  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, style, move]}>{children}</Animated.View>
    </GestureDetector>
  );
}
