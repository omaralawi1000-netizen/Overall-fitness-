// The amount dial: a ruler you slide under a fixed mark. It follows the finger, keeps going when flicked and comes to
// rest on a whole step with a spring, landing where iOS would land a flick (projection). Past the ends it
// rubber-bands. The big number above it is written on the UI thread, so it counts with your finger at 120 Hz.
import { useEffect, useRef } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, interpolate, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useSharedValue, withDecay, withSpring } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { rubberClamp, rubberClampSlope } from '../../../motion/physics';
import { springs } from '../../../motion/tokens';
import type { Dial as DialSpec } from '../../../food/day';
import { haptic } from '../../ui/haptics';
import { TYPE } from '../../ui/theme';
import { F, type Ink } from './look';

/** dp between two steps; a major mark every ten. */
const GAP = 11;
const MAJOR = 10;
const AText = Animated.createAnimatedComponent(TextInput);

export function Dial({ dial, value, unitLabel, onChange, ink, accent }: {
  dial: DialSpec; value: number; unitLabel: string; onChange: (v: number) => void; ink: Ink; accent: string;
}) {
  const { width } = useWindowDimensions();
  const maxPos = Math.round((dial.max - dial.min) / dial.step) * GAP;
  const toPos = (v: number) => Math.round((Math.min(dial.max, Math.max(dial.min, v)) - dial.min) / dial.step) * GAP;
  const pos = useSharedValue(toPos(value));
  const start = useSharedValue(0);
  /** true while the dial glides to a value set from outside: it reports nothing on the way */
  const driven = useSharedValue(false);
  /** true from a touch until the dial has come to rest on a step: the finger (or its flick) owns the value */
  const owned = useSharedValue(false);
  const dragged = useSharedValue(false);
  const lastAt = useSharedValue(0);
  const step = dial.step;
  const min = dial.min;
  const decimals = step < 1 ? 1 : 0;
  const unitKey = `${dial.unit}:${dial.portionId ?? ''}`;
  const lastUnit = useRef(unitKey);
  const said = useRef(value);
  /** an amount from outside that sits between steps or past an end (a logged 103 g, 2500 g): shown as it is, so the
   *  number on screen is the number saved, until the finger moves the dial (-1 = none) */
  const offStep = (v: number) => toPos(v) / GAP * step + dial.min !== v;
  const exact = useSharedValue(offStep(value) ? value : -1);

  // a chip or a new unit sets the amount from outside: glide there, don't jump. A value the dial itself reported, or
  // one arriving while the finger owns the dial, is never sent back to it (it would pull against the finger).
  useEffect(() => {
    const sameUnit = unitKey === lastUnit.current;
    if (sameUnit && (value === said.current || owned.value)) return;
    said.current = value;
    lastUnit.current = unitKey;
    driven.value = true;
    exact.value = offStep(value) ? value : -1;
    pos.value = withSpring(toPos(value), springs.calm, (done) => { if (done) driven.value = false; });
  }, [value, unitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const valueAt = (p: number) => {
    'worklet';
    return Math.round((min + Math.round(Math.min(maxPos, Math.max(0, p)) / GAP) * step) * 10) / 10;
  };
  // a soft tick at each step, like a picker wheel; at most one report every 40 ms, so a hard flick doesn't flood React
  const report = (v: number, tick: boolean) => { said.current = v; if (tick) haptic.select(); onChange(v); };
  useAnimatedReaction(
    () => Math.round(Math.min(maxPos, Math.max(0, pos.value)) / GAP),
    (i, prev) => {
      if (driven.value || prev === null || i === prev) return;
      const now = Date.now();
      if (now - lastAt.value < 40) return;
      lastAt.value = now;
      scheduleOnRN(report, Math.round((min + i * step) * 10) / 10, true);
    },
    [maxPos, min, step],
  );
  /** come to rest on the nearest step, then say the final value (the throttle may have skipped it) */
  const settle = (velocity = 0) => {
    'worklet';
    pos.value = withSpring(Math.round(Math.min(maxPos, Math.max(0, pos.value)) / GAP) * GAP, { ...springs.quick, velocity }, (done) => {
      if (!done) return;
      owned.value = false;
      scheduleOnRN(report, valueAt(pos.value), false);
    });
  };

  const pan = usePanGesture({
    activeOffsetX: [-4, 4],
    onBegin: () => { 'worklet'; cancelAnimation(pos); driven.value = false; owned.value = true; dragged.value = false; },
    onActivate: (e) => { 'worklet'; dragged.value = true; exact.value = -1; start.value = pos.value + e.translationX; },
    onUpdate: (e) => {
      'worklet';
      pos.value = rubberClamp(start.value - e.translationX, 0, maxPos, width);
    },
    onDeactivate: (e) => {
      'worklet';
      const raw = start.value - e.translationX;
      // past an end the ruler moves slower than the finger (the rubber band): release at the ruler's own speed
      const v = -e.velocityX * rubberClampSlope(raw, 0, maxPos, width);
      if (raw < 0 || raw > maxPos) { pos.value = withSpring(raw < 0 ? 0 : maxPos, { ...springs.calm, velocity: v }, (done) => { if (done) settle(); }); return; }
      // a flick coasts and slows down like a scrolled list (the same rate as `projection`), then rests on a step
      pos.value = withDecay({ velocity: v, deceleration: 0.998, clamp: [0, maxPos], rubberBandEffect: true, rubberBandFactor: 0.6 }, (done) => { if (done) settle(); });
    },
    onFinalize: () => {
      'worklet';
      // touched mid-glide but not moved: rest on the nearest step instead of between two (an exact amount stays)
      if (!dragged.value) { if (exact.value >= 0) owned.value = false; else settle(); }
    },
  });

  const number = useAnimatedProps(() => {
    if (exact.value >= 0) { const t = String(Math.round(exact.value * 100) / 100); return { text: t, defaultValue: t } as object; }
    const i = Math.round(Math.min(maxPos, Math.max(0, pos.value)) / GAP);
    const v = Math.round((min + i * step) * 10) / 10;
    const t = decimals ? (Number.isInteger(v) ? String(v) : v.toFixed(1)) : String(Math.round(v));
    return { text: t, defaultValue: t } as object;
  });

  // a window of marks a little wider than the screen, slid by the remainder of a major period, so it never ends
  const period = GAP * MAJOR;
  const count = Math.ceil(width / GAP) + MAJOR * 2 + 1;
  // the tall marks stand on round amounts (50, 100, 150 g), also when the dial starts at 5
  const from = Math.round(min / step) * GAP;
  const marks = useAnimatedStyle(() => {
    const p = pos.value + from;
    const r = ((p % period) + period) % period;
    return { transform: [{ translateX: -r }] };
  });
  // the ruler fades a touch at its ends so the rubber band reads as an edge
  const edge = useAnimatedStyle(() => ({ opacity: interpolate(pos.value, [-60, 0, maxPos, maxPos + 60], [0.4, 1, 1, 0.4], 'clamp') }));
  const lead = Math.floor(width / 2 / period + 1) * period; // first mark sits this far left of the centre, on a major

  return (
    <View>
      {/* the number is a text field: untouchable, or it stops the gestures around it (Num in parts.tsx) */}
      <View style={styles.numberRow} pointerEvents="none">
        <AText editable={false} caretHidden underlineColorAndroid="transparent" style={[styles.number, { color: ink.ink }]} animatedProps={number} />
        <Text style={[styles.unit, { color: ink.soft }]}>{unitLabel}</Text>
      </View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.ruler, edge]}>
          <Animated.View style={[styles.marks, { left: width / 2 - lead - 16 }, marks]}>
            {Array.from({ length: count }, (_, i) => (
              <View key={i} style={[styles.mark, { left: i * GAP, height: i % MAJOR === 0 ? 30 : i % (MAJOR / 2) === 0 ? 20 : 12, backgroundColor: i % MAJOR === 0 ? ink.soft : ink.track }]} />
            ))}
          </Animated.View>
          <View pointerEvents="none" style={[styles.needle, { left: width / 2 - 16 - 0.5, backgroundColor: accent }]} />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  numberRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' },
  number: { ...TYPE.number, fontSize: 64, padding: 0, margin: 0, minWidth: 60, textAlign: 'right' },
  unit: { fontFamily: F.regular, fontSize: 20, marginLeft: 8 },
  ruler: { height: 56, marginTop: 6, overflow: 'hidden', marginHorizontal: -16 },
  marks: { position: 'absolute', top: 10, bottom: 0 },
  mark: { position: 'absolute', top: 0, width: 2, borderRadius: 1 },
  needle: { position: 'absolute', top: 2, width: 3, height: 44, borderRadius: 2 },
});
