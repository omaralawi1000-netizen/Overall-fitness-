// The moving parts the food screens share. Every gesture follows the finger, keeps its speed when you let go and
// settles on a spring (Apple's physics, src/motion); only transform, opacity and colour animate, on the UI thread.
// Omar, 6 Dec: "very stiff, and it snaps into place. I don't like that."
import { useEffect, useState, type ReactNode } from 'react';
import { BackHandler, StyleSheet, Text, TextInput, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, interpolate, interpolateColor, useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring, withTiming, Easing,
} from 'react-native-reanimated';
import { GestureDetector, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { projection, rubberBand } from '../../../motion/physics';
import { springs } from '../../../motion/tokens';
import { Press } from '../../ui/Press';
import { F, type FoodLook, type Ink } from './look';

// ── A pane ─────────────────────────────────────────────────
/** The home's glass over the already-blurred wallpaper: tint, a sheen from the top, a bright edge and a soft shadow. */
export function Pane({ ink, style, children, radius = 26, pad = 18 }: { ink: Ink; style?: StyleProp<ViewStyle>; children: ReactNode; radius?: number; pad?: number }) {
  return (
    <View style={[{ borderRadius: radius, boxShadow: ink.shadow }, style]}>
      <View style={{ borderRadius: radius, overflow: 'hidden', backgroundColor: ink.tint }}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundImage: ink.sheen }]} />
        <View style={{ padding: pad }}>{children}</View>
      </View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: ink.edge }]} />
    </View>
  );
}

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
  // the final text, unseen, gives the number its size in the row; the rolling text is drawn over it
  return (
    <View>
      <Text style={[style, { opacity: 0 }]}>{prefix + numText(value, decimals) + suffix}</Text>
      <AText editable={false} caretHidden underlineColorAndroid="transparent" pointerEvents="none" multiline={false}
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

// ── A sheet you can throw away ─────────────────────────────
/**
 * Slides up over the screen. Drag its top part down: it follows the finger, rubber-bands upward, and on release either
 * springs back or leaves at the finger's speed, judged by where the flick would land (iOS projection). The scrim fades
 * with it. Android's back closes it too. `visible` false animates it out, then it unmounts.
 */
export function Sheet({ visible, onClose, onBack, header, children, look, top = 56 }: {
  visible: boolean; onClose: () => void; header: ReactNode; children: ReactNode; look: FoodLook; top?: number;
  /** Android's back: a page back when there is one (defaults to closing) */
  onBack?: () => void;
}) {
  const ink = look.ink;
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const travel = height - insets.top - top;
  const y = useSharedValue(travel);
  const start = useSharedValue(0);
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) { setMounted(true); y.value = withSpring(0, springs.sheet); }
    else if (mounted) y.value = withSpring(travel, springs.sheet, (done) => { if (done) scheduleOnRN(setMounted, false); });
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { (onBack ?? onClose)(); return true; });
    return () => sub.remove();
  }, [visible, onClose, onBack]);

  const pan = usePanGesture({
    activeOffsetY: [-6, 6],
    failOffsetX: [-20, 20],
    onBegin: () => { 'worklet'; cancelAnimation(y); },
    onActivate: (e) => { 'worklet'; start.value = y.value - e.translationY; },
    onUpdate: (e) => {
      'worklet';
      const raw = start.value + e.translationY;
      y.value = raw < 0 ? -rubberBand(-raw, travel) : raw;
    },
    onDeactivate: (e) => {
      'worklet';
      const landing = y.value + projection(e.velocityY);
      if (landing > travel * 0.4 && e.velocityY > -50) {
        y.value = withSpring(travel, { ...springs.sheet, velocity: e.velocityY }, (done) => { if (done) scheduleOnRN(setMounted, false); });
        scheduleOnRN(onClose);
      } else y.value = withSpring(0, { ...springs.sheet, velocity: e.velocityY });
    },
  });
  const tapScrim = useTapGesture({ onActivate: () => { 'worklet'; scheduleOnRN(onClose); } });

  const sheet = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const scrim = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, travel], [1, 0], 'clamp') }));
  if (!mounted) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <GestureDetector gesture={tapScrim}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,10,30,0.32)' }, scrim]} />
      </GestureDetector>
      <Animated.View style={[styles.sheet, { top: insets.top + top, boxShadow: ink.shadow }, sheet]}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: look.sheet, borderTopLeftRadius: 30, borderTopRightRadius: 30 }]} />
        <GestureDetector gesture={pan}>
          <View>
            <View style={[styles.grip, { backgroundColor: ink.track }]} />
            {header}
          </View>
        </GestureDetector>
        <View style={{ flex: 1 }}>{children}</View>
      </Animated.View>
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
  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-10, 10],
    onBegin: () => { 'worklet'; cancelAnimation(x); },
    onActivate: (e) => { 'worklet'; start.value = x.value - e.translationX; },
    onUpdate: (e) => {
      'worklet';
      const raw = start.value + e.translationX;
      x.value = raw > 0 ? rubberBand(raw, width) : raw;
    },
    onDeactivate: (e) => {
      'worklet';
      const landing = x.value + projection(e.velocityX);
      if (landing < -width * 0.45) {
        x.value = withSpring(-width * 1.1, { ...springs.calm, velocity: Math.min(e.velocityX, -800) });
        scheduleOnRN(onRemove);
      } else x.value = withSpring(0, { ...springs.calm, velocity: e.velocityX });
    },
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

// ── Undo ───────────────────────────────────────────────────
/** A note after a change; with `undo`, it can be taken back. */
export interface UndoMsg { label: string; undo?: () => void; key: number }
/** A glass pill that rises from the bottom with what just happened and an Undo, and sinks away after five seconds. */
export function UndoPill({ msg, ink, solid, onDone }: { msg: UndoMsg | null; ink: Ink; solid: string; onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const y = useSharedValue(120);
  useEffect(() => {
    if (!msg) return;
    y.value = 120;
    y.value = withSpring(0, springs.calm);
    const t = setTimeout(() => { y.value = withTiming(120, { duration: 260, easing: Easing.in(Easing.cubic) }); }, 5000);
    const t2 = setTimeout(onDone, 5300);
    return () => { clearTimeout(t); clearTimeout(t2); };
  }, [msg?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }], opacity: interpolate(y.value, [0, 120], [1, 0]) }));
  if (!msg) return null;
  return (
    <Animated.View style={[styles.undo, { bottom: insets.bottom + 96 }, move]} pointerEvents="box-none">
      {/* solid, not see-through: a line of text over the list's text would read as a smudge */}
      <Pane ink={{ ...ink, tint: solid }} radius={22} pad={0}>
        <View style={styles.undoRow}>
          <Text numberOfLines={1} style={[styles.undoText, { color: ink.ink }]}>{msg.label}</Text>
          {msg.undo ? (
            <Press label="Undo" onPress={() => { msg.undo!(); onDone(); }} style={styles.undoBtn}>
              <Text style={[styles.undoBtnText, { color: ink.ink }]}>Undo</Text>
            </Press>
          ) : <View style={{ width: 18, height: 52 }} />}
        </View>
      </Pane>
    </Animated.View>
  );
}

// ── A chip ─────────────────────────────────────────────────
/** A small choice. Picked fills with ink; the change fades, it doesn't jump. */
export function Chip({ label, on, onPress, ink }: { label: string; on: boolean; onPress: () => void; ink: Ink }) {
  const k = useSharedValue(on ? 1 : 0);
  useEffect(() => { k.value = withTiming(on ? 1 : 0, { duration: 180 }); }, [on, k]);
  const fill = useAnimatedStyle(() => ({ opacity: k.value }));
  return (
    <Press label={label} onPress={onPress} style={[styles.chip, { borderColor: ink.track }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink.button, borderRadius: 18 }, fill]} />
      <Text style={[styles.chipText, { color: on ? ink.buttonInk : ink.ink }]}>{label}</Text>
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
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 30, borderTopRightRadius: 30 },
  grip: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginTop: 8, marginBottom: 6 },
  under: { borderRadius: 16, alignItems: 'flex-end', justifyContent: 'center', paddingRight: 20 },
  underText: { color: '#FFFFFF', fontFamily: F.semibold, fontSize: 15 },
  undo: { position: 'absolute', left: 16, right: 16 },
  undoRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 18, minHeight: 52 },
  undoText: { flex: 1, fontFamily: F.regular, fontSize: 15 },
  undoBtn: { paddingHorizontal: 18, height: 52, justifyContent: 'center' },
  undoBtnText: { fontFamily: F.semibold, fontSize: 15 },
  chip: { height: 36, borderRadius: 18, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 1, marginRight: 8, marginBottom: 8 },
  chipText: { fontFamily: F.medium, fontSize: 14 },
  button: { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontFamily: F.semibold, fontSize: 17 },
});
