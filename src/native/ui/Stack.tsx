// Screens pushed on top of the tabs. Each slides in from the right on the push spring and goes back with a swipe that
// starts anywhere on it, moving right: the page follows the finger exactly, the page under it slides out from a little
// to the left and its shade lifts, and on release a spring carries on at the finger's speed to wherever the flick
// would have landed (iOS's projection), back or out. A touch catches a page mid-flight. Never a snap. All on the UI thread.
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { projection } from '../../motion/physics';
import { springs } from '../../motion/tokens';
import { back, pop, useNav } from '../nav';

/** How far the page underneath sits to the left while one is pushed over it (iOS: about a third). */
const UNDER = 0.3;

/** The tabs (`base`) with every pushed page over them. */
export function Stack({ base }: { base: ReactNode }) {
  const { stack } = useNav();
  const { width } = useWindowDimensions();
  // each page's offset from the left, so the page under it can follow its slide
  const [offsets, setOffsets] = useState<Record<number, SharedValue<number>>>({});
  const top = stack.at(-1);
  const under = (i: number) => { const above = i + 1 < stack.length ? offsets[stack[i + 1].id] : undefined; return above; };
  return (
    <View style={{ flex: 1 }}>
      <Under x={stack.length ? offsets[stack[0].id] : undefined} width={width}>{base}</Under>
      {stack.map((p, i) => (
        <Page key={p.id} width={width} top={p === top} onOffset={(x) => setOffsets((o) => (o[p.id] === x ? o : { ...o, [p.id]: x }))}>
          <Under x={under(i)} width={width}>{p.render()}</Under>
        </Page>
      ))}
    </View>
  );
}

/** A page with another pushed over it: slides left by a third of the way the top page has come in, under a light shade. */
function Under({ x, width, children }: { x?: SharedValue<number>; width: number; children: ReactNode }) {
  const move = useAnimatedStyle(() => {
    const p = x ? 1 - Math.min(1, Math.max(0, x.value / width)) : 0;
    return { transform: [{ translateX: -p * width * UNDER }] };
  });
  const shade = useAnimatedStyle(() => {
    const p = x ? 1 - Math.min(1, Math.max(0, x.value / width)) : 0;
    return { opacity: p * 0.18 };
  });
  return (
    <Animated.View style={[{ flex: 1 }, move]}>
      {children}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, shade]} />
    </Animated.View>
  );
}

function Page({ width, top, onOffset, children }: { width: number; top: boolean; onOffset: (x: SharedValue<number>) => void; children: ReactNode }) {
  const x = useSharedValue(width);
  const start = useSharedValue(0);
  const leaving = useSharedValue(false);
  const dragged = useSharedValue(false);
  useEffect(() => { onOffset(x); x.value = withSpring(0, springs.push); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const out = (velocity: number) => {
    'worklet';
    leaving.value = true;
    x.value = withSpring(width, { ...springs.push, velocity, overshootClamping: true }, (done) => { if (done) scheduleOnRN(pop); });
  };
  // the back button and Android's back slide the page out the same way
  useEffect(() => {
    if (!top) return;
    const mine = () => { out(0); };
    back.popTop = mine;
    return () => { if (back.popTop === mine) back.popTop = null; };
  }, [top]); // eslint-disable-line react-hooks/exhaustive-deps

  const pan = usePanGesture({
    enabled: top,
    // only a move to the right takes the page; a vertical move stays the page's own scroll
    activeOffsetX: 12,
    failOffsetY: [-14, 14],
    onBegin: () => { 'worklet'; dragged.value = false; if (!leaving.value) cancelAnimation(x); },
    onActivate: (e) => { 'worklet'; dragged.value = true; start.value = x.value - e.translationX; },
    onUpdate: (e) => { 'worklet'; if (!leaving.value) x.value = Math.max(0, start.value + e.translationX); },
    onDeactivate: (e) => {
      'worklet';
      if (leaving.value) return;
      const land = x.value + projection(e.velocityX);
      if (land > width / 2) out(e.velocityX);
      else x.value = withSpring(0, { ...springs.push, velocity: e.velocityX });
    },
    onFinalize: () => {
      'worklet';
      // touched mid-flight but never dragged: carry on to rest
      if (!dragged.value && !leaving.value && x.value > 0) x.value = withSpring(0, springs.push);
    },
  });
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[StyleSheet.absoluteFill, { boxShadow: '-8px 0px 28px rgba(0,0,0,0.18)' }, move]}>{children}</Animated.View>
    </GestureDetector>
  );
}
