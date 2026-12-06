// The amount dial: a ruler you slide under a fixed mark. It follows the finger, keeps going when flicked and comes to
// rest on a whole step with a spring, landing where iOS would land a flick (projection). Past the ends it
// rubber-bands. The big number above it is written on the UI thread, so it counts with your finger at 120 Hz.
import { useEffect, useRef } from 'react';
import { StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, interpolate, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { projection, rubberBand } from '../../../motion/physics';
import { springs } from '../../../motion/tokens';
import type { Dial as DialSpec } from '../../../food/day';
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
  const step = dial.step;
  const min = dial.min;
  const decimals = step < 1 ? 1 : 0;
  // the last value this dial reported, so its own report doesn't spring it back mid-drag
  const said = useRef(value);
  const unitKey = `${dial.unit}:${dial.portionId ?? ''}`;
  const lastUnit = useRef(unitKey);

  // a chip or a new unit sets the amount from outside: glide there, don't jump
  useEffect(() => {
    if (value === said.current && unitKey === lastUnit.current) return;
    said.current = value;
    lastUnit.current = unitKey;
    driven.value = true;
    pos.value = withSpring(toPos(value), springs.calm, (done) => { if (done) driven.value = false; });
  }, [value, unitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const report = (v: number) => { said.current = v; onChange(v); };
  useAnimatedReaction(
    () => Math.round(Math.min(maxPos, Math.max(0, pos.value)) / GAP),
    (i, prev) => { if (!driven.value && prev !== null && i !== prev) scheduleOnRN(report, Math.round((min + i * step) * 10) / 10); },
    [maxPos, min, step],
  );

  const pan = usePanGesture({
    activeOffsetX: [-4, 4],
    onBegin: () => { 'worklet'; cancelAnimation(pos); driven.value = false; },
    onActivate: (e) => { 'worklet'; start.value = pos.value + e.translationX; },
    onUpdate: (e) => {
      'worklet';
      const raw = start.value - e.translationX;
      pos.value = raw < 0 ? -rubberBand(-raw, width) : raw > maxPos ? maxPos + rubberBand(raw - maxPos, width) : raw;
    },
    onDeactivate: (e) => {
      'worklet';
      const v = -e.velocityX;
      const land = Math.min(maxPos, Math.max(0, pos.value + projection(v)));
      pos.value = withSpring(Math.round(land / GAP) * GAP, { ...springs.calm, velocity: v });
    },
  });

  const number = useAnimatedProps(() => {
    const i = Math.round(Math.min(maxPos, Math.max(0, pos.value)) / GAP);
    const v = Math.round((min + i * step) * 10) / 10;
    const t = decimals ? (Number.isInteger(v) ? String(v) : v.toFixed(1)) : String(Math.round(v));
    return { text: t, defaultValue: t } as object;
  });

  // a window of marks a little wider than the screen, slid by the remainder of a major period, so it never ends
  const period = GAP * MAJOR;
  const count = Math.ceil(width / GAP) + MAJOR * 2 + 1;
  const marks = useAnimatedStyle(() => {
    const p = pos.value;
    const r = ((p % period) + period) % period;
    return { transform: [{ translateX: -r }] };
  });
  // the ruler fades a touch at its ends so the rubber band reads as an edge
  const edge = useAnimatedStyle(() => ({ opacity: interpolate(pos.value, [-60, 0, maxPos, maxPos + 60], [0.4, 1, 1, 0.4], 'clamp') }));
  const lead = Math.floor(width / 2 / period + 1) * period; // first mark sits this far left of the centre, on a major

  return (
    <View>
      <View style={styles.numberRow}>
        <AText editable={false} caretHidden underlineColorAndroid="transparent" pointerEvents="none" style={[styles.number, { color: ink.ink }]} animatedProps={number} />
        <Text style={[styles.unit, { color: ink.soft }]}>{unitLabel}</Text>
      </View>
      <GestureDetector gesture={pan}>
        <Animated.View style={[styles.ruler, edge]}>
          <Animated.View style={[styles.marks, { left: width / 2 - lead - 16 }, marks]}>
            {Array.from({ length: count }, (_, i) => (
              <View key={i} style={[styles.mark, { left: i * GAP, height: i % MAJOR === 0 ? 30 : i % (MAJOR / 2) === 0 ? 20 : 12, backgroundColor: i % MAJOR === 0 ? ink.soft : ink.track }]} />
            ))}
          </Animated.View>
          <View pointerEvents="none" style={[styles.needle, { left: width / 2 - 16 - 1.5, backgroundColor: accent }]} />
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  numberRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' },
  number: { fontFamily: F.light, fontSize: 64, padding: 0, margin: 0, fontVariant: ['tabular-nums'], minWidth: 60, textAlign: 'right' },
  unit: { fontFamily: F.regular, fontSize: 20, marginLeft: 8 },
  ruler: { height: 56, marginTop: 6, overflow: 'hidden', marginHorizontal: -16 },
  marks: { position: 'absolute', top: 10, bottom: 0 },
  mark: { position: 'absolute', top: 0, width: 2, borderRadius: 1 },
  needle: { position: 'absolute', top: 2, width: 3, height: 44, borderRadius: 2 },
});
