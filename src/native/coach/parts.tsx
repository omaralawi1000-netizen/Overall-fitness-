// Small pieces the Coach screen is made of: its icons (ui/Icon), the rise every new message comes in with, and the waiting dots.
// Everything that moves is opacity and transform on the UI thread (motion/tokens springs), so it holds 120 Hz.
import { useEffect, type ReactNode } from 'react';
import { View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { springs } from '../../motion/tokens';

import { Icon, type IconName } from '../ui/Icon';
export { Icon };

/** Comes in from a little below, fading up; `delay` lines an answer's paragraphs up one after another. */
export function Rise({ children, delay = 0, on = true, style }: { children: ReactNode; delay?: number; on?: boolean; style?: StyleProp<ViewStyle> }) {
  const p = useSharedValue(on ? 0 : 1);
  useEffect(() => {
    if (on) p.value = withDelay(delay, withSpring(1, springs.calm));
  }, [on, delay, p]);
  const anim = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value * 1.4), transform: [{ translateY: (1 - p.value) * 10 }] }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

/** Three dots breathing one after another: an answer is on its way. */
export function Dots({ color }: { color: ColorValue }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6, height: 22, alignItems: 'center' }}>
      {[0, 1, 2].map((i) => <Dot key={i} i={i} color={color} />)}
    </View>
  );
}
function Dot({ i, color }: { i: number; color: ColorValue }) {
  const o = useSharedValue(0.25);
  useEffect(() => {
    const ease = Easing.inOut(Easing.sin);
    o.value = withDelay(i * 160, withRepeat(withSequence(withTiming(1, { duration: 480, easing: ease }), withTiming(0.25, { duration: 480, easing: ease })), -1));
  }, [i, o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: 0.8 + o.value * 0.2 }] }));
  return <Animated.View style={[{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }, anim]} />;
}

/** One button that is two things (speak or send): the icons change places instead of blinking. */
export function TwoIcons({ a, b, showB, color, size }: { a: IconName; b: IconName; showB: boolean; color: string; size: number }) {
  const p = useSharedValue(showB ? 1 : 0);
  useEffect(() => { p.value = withTiming(showB ? 1 : 0, { duration: 140, easing: Easing.out(Easing.cubic) }); }, [showB, p]);
  const first = useAnimatedStyle(() => ({ opacity: 1 - p.value, transform: [{ scale: 1 - p.value * 0.3 }] }));
  const second = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ scale: 0.7 + p.value * 0.3 }] }));
  return (
    <View style={{ width: size, height: size }}>
      <Animated.View style={[{ position: 'absolute' }, first]}><Icon name={a} color={color} size={size} /></Animated.View>
      <Animated.View style={[{ position: 'absolute' }, second]}><Icon name={b} color={color} size={size} /></Animated.View>
    </View>
  );
}
/** A ring around the button that grows with his voice, so he sees that he is heard. At its widest it just fits the field. */
export function VoiceRing({ level, color }: { level: SharedValue<number>; color: string }) {
  const anim = useAnimatedStyle(() => ({ opacity: 0.16 + level.value * 0.2, transform: [{ scale: 1.05 + level.value * 0.22 }] }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: 999, backgroundColor: color }, anim]} />;
}
