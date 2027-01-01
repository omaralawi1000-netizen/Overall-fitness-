// The one tap that logs a set. Empty it's a ring (blue on the set you're on); ticked, the blue fills out from the
// centre and the check draws itself, short stroke then long, on the UI thread. A new best fills gold. Tapping a ticked
// set unticks it (the brief: ticking is one tap, never a swipe or a hold).
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { Press } from '../../ui/Press';
import { M, useC, useStyles, type Pal } from './look';

const SIZE = 38;
const STROKE = 2.6;

/** `ready`: the row has the numbers to log, so a tap will tick it (else the tap opens the pad and nothing is drawn). */
export function Check({ done, ready, current, best, onPress, label }: { done: boolean; ready: boolean; current: boolean; best: boolean; onPress: () => void; label: string }) {
  const C = useC();
  const s = useStyles(mk, C);
  const fill = useSharedValue(done ? 1 : 0);
  const a = useSharedValue(done ? 1 : 0);
  const b = useSharedValue(done ? 1 : 0);
  const gold = useSharedValue(best ? 1 : 0);
  // the tick starts on the press itself, before the set is saved, so it never waits on anything; the saved state then
  // only corrects it (an Undo, or a save that didn't happen). Every press is compared with it once more, because a press
  // that changes nothing (the lock screen's Done had just ticked this set) leaves `done` as it was.
  const shown = useRef(done);
  const [presses, setPresses] = useState(0);
  const animate = (on: boolean) => {
    shown.current = on;
    if (on) {
      fill.value = withSpring(1, M.tick);
      a.value = withDelay(60, withTiming(1, { duration: 90 }));
      b.value = withDelay(140, withTiming(1, { duration: 140 }));
    } else {
      b.value = withTiming(0, { duration: 80 });
      a.value = withTiming(0, { duration: 80 });
      fill.value = withSpring(0, M.quick);
    }
  };
  useEffect(() => { if (done !== shown.current) animate(done); }, [done, presses]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { gold.value = withTiming(best ? 1 : 0, { duration: 260 }); }, [best, gold]);

  const disc = useAnimatedStyle(() => ({ opacity: Math.min(1, fill.value * 2), transform: [{ scale: interpolate(fill.value, [0, 1], [0.35, 1]) }] }));
  const goldDisc = useAnimatedStyle(() => ({ opacity: gold.value * Math.min(1, fill.value * 2) }));
  const legA = useAnimatedStyle(() => ({ transform: [{ rotate: '45deg' }, { scaleX: a.value }] }));
  const legB = useAnimatedStyle(() => ({ transform: [{ rotate: '-45deg' }, { scaleX: b.value }] }));
  return (
    // drawn from the same `done` as the set this press is about, so the circle and the data always go the same way
    <Press onPress={() => { if ((done || ready) && shown.current === done) animate(!done); onPress(); setPresses((n) => n + 1); }} label={label} style={s.hit}>
      <View style={[s.ring, { borderColor: current ? C.go : C.line, borderWidth: current ? 2 : 1.5 }]}>
        <Animated.View style={[s.disc, { backgroundColor: C.go }, disc]} />
        <Animated.View style={[s.disc, { backgroundColor: C.best }, goldDisc]} />
        <View style={s.mark}>
          <Animated.View style={[s.leg, { left: 4.2, top: 9.6 - STROKE / 2, width: 5.6 }, legA]} />
          <Animated.View style={[s.leg, { left: 8.2, top: 13.6 - STROKE / 2, width: 10.8 }, legB]} />
        </View>
      </View>
    </Press>
  );
}

const mk = (C: Pal) => StyleSheet.create({
  hit: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  ring: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  disc: { position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2 },
  mark: { width: 20, height: 20 },
  leg: { position: 'absolute', height: STROKE, borderRadius: STROKE, backgroundColor: C.goInk, transformOrigin: 'left center' },
});
