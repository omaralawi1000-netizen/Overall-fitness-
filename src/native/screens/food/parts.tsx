// The moving parts the food screens share. Every gesture follows the finger, keeps its speed when you let go and
// settles on a spring (Apple's physics, src/motion); only transform, opacity and colour animate, on the UI thread.
// Omar, 6 Dec: "very stiff, and it snaps into place. I don't like that."
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, interpolate, interpolateColor, useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { projection, rubberBand, rubberBandSlope } from '../../../motion/physics';
import { springs } from '../../../motion/tokens';
import { Press } from '../../ui/Press';
import { F, type Ink } from './look';

// ── Numbers with weight ────────────────────────────────────
const AText = Animated.createAnimatedComponent(TextInput);
function numText(v: number, decimals: number): string {
  'worklet';
  const f = 10 ** decimals;
  const r = Math.round(v * f) / f;
  const [i, d] = Math.abs(r).toFixed(decimals).split('.');
  const grouped = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (r < 0 ? '−' : '') + grouped + (d ? `.${d}` : '');
}
/**
 * A number that rolls to its new value on a spring instead of being replaced (his motion rule: numbers have weight).
 * The text is written on the UI thread, so a count never waits for React. `null` shows a dash: unknown is not zero.
 */
export function Num({ value, style, decimals = 0, prefix = '', suffix = '' }: { value: number | null; style?: StyleProp<TextStyle>; decimals?: number; prefix?: string; suffix?: string }) {
  const v = useSharedValue(value ?? 0);
  useEffect(() => { if (value !== null) v.value = withSpring(value, springs.calm); }, [value, v]);
  const props = useAnimatedProps(() => {
    const t = prefix + numText(v.value, decimals) + suffix;
    return { text: t, defaultValue: t } as object;
  });
  if (value === null) return <Text style={style}>–</Text>;
  // the final text, unseen, gives the number its size in the row (each digit as an 8, the widest, so a number passing
  // through on its way never runs into what's beside it); the rolling text is drawn over it. No touch may reach it: a text
  // field on Android stops every gesture around it the moment it is touched, a day's swipe and a tap on a meal too, and it
  // has no pointerEvents of its own (OnePlus, 25 Dec)
  return (
    <View pointerEvents="none">
      <Text style={[style, { opacity: 0 }]}>{prefix + numText(value, decimals).replace(/\d/g, '8') + suffix}</Text>
      <AText editable={false} caretHidden underlineColorAndroid="transparent" multiline={false}
        style={[style, styles.rolling]} animatedProps={props} />
    </View>
  );
}

// ── A bar whose fill and colour follow the value ───────────
/** Fill grows by transform (scaleX from the left edge); its colour follows how full it is. */
export function Bar({ ratio, colors, track, height = 8 }: { ratio: number | null; colors: { under: string; near: string; over: string }; track: string; height?: number }) {
  const r = useSharedValue(0);
  useEffect(() => { r.value = withSpring(ratio ?? 0, springs.calm); }, [ratio, r]);
  const fill = useAnimatedStyle(() => {
    const k = Math.max(0, Math.min(1, r.value));
    // colour follows the control's value: calm until 85 %, blends warm towards the goal, clear once over
    const color = interpolateColor(r.value, [0, 0.85, 1, 1.03], [colors.under, colors.under, colors.near, colors.over]);
    return { backgroundColor: color, transform: [{ scaleX: Math.max(0.0001, k) }] };
  });
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }}>
      <Animated.View style={[{ ...StyleSheet.absoluteFill, borderRadius: height / 2, transformOrigin: 'left' }, fill]} />
    </View>
  );
}

// ── A row you can swipe away ───────────────────────────────
/**
 * Swipe left to remove: the row follows the finger, a red field opens behind it, and on release it either springs back
 * or leaves at the finger's speed. Pulling the wrong way rubber-bands. Tap opens it.
 */
export function SwipeRow({ onPress, onRemove, children, label, danger }: { onPress: () => void; onRemove: () => void; children: ReactNode; label: string; danger: string }) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  const dragged = useSharedValue(false), gone = useSharedValue(false);
  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-10, 10],
    onBegin: () => { 'worklet'; dragged.value = false; if (!gone.value) cancelAnimation(x); },
    onActivate: (e) => { 'worklet'; if (gone.value) return; dragged.value = true; start.value = x.value - e.translationX; },
    onUpdate: (e) => {
      'worklet';
      if (gone.value) return;
      const raw = start.value + e.translationX;
      x.value = raw > 0 ? rubberBand(raw, width) : raw;
    },
    onDeactivate: (e) => {
      'worklet';
      if (gone.value) return;
      const raw = start.value + e.translationX;
      // pulled the wrong way, the row moved slower than the finger: release at the row's own speed
      const v = raw > 0 ? e.velocityX * rubberBandSlope(raw, width) : e.velocityX;
      const landing = x.value + projection(v);
      if (landing < -width * 0.45) {
        gone.value = true;
        x.value = withSpring(-width * 1.1, { ...springs.calm, velocity: Math.min(v, -800) });
        scheduleOnRN(onRemove);
      } else x.value = withSpring(0, { ...springs.calm, velocity: v });
    },
    // touched on its way back and let go: it goes all the way back
    onFinalize: () => { 'worklet'; if (!dragged.value && !gone.value && x.value !== 0) x.value = withSpring(0, springs.calm); },
  });
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const under = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [-80, -16, 0], [1, 0.4, 0], 'clamp') }));
  const word = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(x.value, [-width * 0.45, -60], [1.08, 0.9], 'clamp') }] }));
  return (
    <View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.under, { backgroundColor: danger }, under]}>
        <Animated.Text style={[styles.underText, word]}>Remove</Animated.Text>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={row}>
          <Press label={label} onPress={onPress}>{children}</Press>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

// ── A chip ─────────────────────────────────────────────────
/** A small choice. Picked fills with ink; the change fades, it doesn't jump. */
export function Chip({ label, on, onPress, ink }: { label: string; on: boolean; onPress: () => void; ink: Ink }) {
  const k = useSharedValue(on ? 1 : 0);
  useEffect(() => { k.value = withSpring(on ? 1 : 0, springs.quick); }, [on, k]);
  const fill = useAnimatedStyle(() => ({ opacity: k.value }));
  // the text's colour moves with the fill, so it reads at every point of the change
  const text = useAnimatedStyle(() => ({ color: interpolateColor(k.value, [0, 1], [ink.ink, ink.buttonInk]) }));
  return (
    <Press label={label} onPress={onPress} style={[styles.chip, { borderColor: ink.track }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink.button, borderRadius: 18 }, fill]} />
      <Animated.Text style={[styles.chipText, text]}>{label}</Animated.Text>
    </Press>
  );
}

/** The one main button of a screen or sheet. */
export function Button({ label, onPress, ink, disabled, style }: { label: string; onPress: () => void; ink: Ink; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Press label={label} onPress={disabled ? () => {} : onPress} style={[styles.button, { backgroundColor: ink.button, opacity: disabled ? 0.4 : 1 }, style]}>
      <Text style={[styles.buttonText, { color: ink.buttonInk }]}>{label}</Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  rolling: { position: 'absolute', left: 0, right: -40, top: 0, bottom: 0, padding: 0, margin: 0, borderWidth: 0 },
  under: { borderRadius: 16, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 20 },
  underText: { color: '#FFFFFF', fontFamily: F.semibold, fontSize: 15 },
  chip: { height: 36, borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, marginRight: 8, marginBottom: 8 },
  chipText: { fontFamily: F.medium, fontSize: 14 },
  button: { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: F.semibold, fontSize: 17 },
});
