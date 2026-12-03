// Small pieces the Coach screen is made of: its icons, the rise every new message comes in with, and the waiting dots.
// Everything that moves is opacity and transform on the UI thread (motion/tokens springs), so it holds 120 Hz.
import { useEffect, type ReactNode } from 'react';
import { Image, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { springs } from '../../motion/tokens';

// tools/native-app/coach-icons.mjs draws them (24 dp, black on clear); the colour comes from tintColor
const ICONS = {
  check: require('../assets/icons/check.png'),
  thumb: require('../assets/icons/thumb.png'),
  send: require('../assets/icons/send.png'),
  close: require('../assets/icons/close.png'),
  dots: require('../assets/icons/dots.png'),
} as const;

export function Icon({ name, color, size = 22, flip }: { name: keyof typeof ICONS; color: ColorValue; size?: number; flip?: boolean }) {
  return <Image source={ICONS[name]} style={{ width: size, height: size, tintColor: color, transform: flip ? [{ rotate: '180deg' }] : undefined }} />;
}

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
