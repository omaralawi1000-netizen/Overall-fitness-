// One rough test screen, React Native side. Its twins are the Compose app (../app/) and the web page
// (../web/index.html): same layout in dp, same colours, same springs, same blur strength. Only the
// technology differs. A tech test with a neutral look of my own, not a design proposal.
//
// Libraries: expo-blur (real Android blur: BlurTargetView + BlurView, Android's RenderEffect underneath),
// Reanimated 4 (springs and the frame loop on the UI thread), Gesture Handler 3 (the sheet drag),
// Skia (the drifting blobs, the ring and the burst, drawn on the UI thread).

import { useEffect, useRef, useState } from 'react';
import { PixelRatio, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { BlurTargetView, BlurView } from 'expo-blur';
import Animated, {
  Easing,
  cancelAnimation,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
// Pressable from gesture-handler, not react-native: with Reanimated's fast prop path on, react-native's Pressable can drop taps on a moved view.
import { GestureDetector, GestureHandlerRootView, Pressable, usePanGesture } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Canvas, Circle, Group, Path, RadialGradient, Skia, vec } from '@shopify/react-native-skia';

// Shared with the Compose app and web/index.html. Change all three together.
const Bg = '#E9EBEF';
const Ink = '#15171C';
const ink = (a: number) => `rgba(21,23,28,${a})`;
const Accent = '#2D6BFF';
const CardColors = ['#3D7BFF', '#20B07A', '#FFFFFF', '#FF5C8A', '#FFC233', '#FFFFFF', '#8B5CF6', '#14B8D4'];
const SETS = 5;
const SCROLL_DP_PER_S = 60;
const BlurSteps = [0, 12, 24, 40]; // blur strength in dp, = CSS blur(Npx)
const MAX_HZ = 120;

// Compose's spring(dampingRatio, stiffness) with mass 1, in Reanimated's terms.
// Marked as a worklet because the sheet's release (on the UI thread) calls it too.
const spring = (ratio: number, stiffness: number) => {
  'worklet';
  return {
    stiffness,
    damping: 2 * ratio * Math.sqrt(stiffness),
    mass: 1,
  };
};

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <BlurTest />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function BlurTest() {
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [blurDp, setBlurDp] = useState(24);
  const [moving, setMoving] = useState(true);
  const target = useRef<React.ComponentRef<typeof View>>(null);

  // One frame loop on the UI thread: the clock for the blobs and the auto-scroll.
  const time = useSharedValue(0);
  const movingSv = useSharedValue(true);
  const touching = useSharedValue(false);
  const flinging = useSharedValue(false);
  const resumeAt = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const autoY = useSharedValue(-1); // -1: auto-scroll must pick up from the current position
  const listRef = useAnimatedRef<Animated.FlatList<number>>();

  useEffect(() => {
    movingSv.value = moving;
  }, [moving]);

  useFrameCallback((f) => {
    const dt = (f.timeSincePreviousFrame ?? 0) / 1000;
    if (!movingSv.value) return;
    time.value += dt;
    if (!touching.value && !flinging.value && time.value > resumeAt.value) {
      if (autoY.value < 0) autoY.value = scrollY.value;
      autoY.value += SCROLL_DP_PER_S * dt;
      scrollTo(listRef, 0, autoY.value, false);
    } else {
      autoY.value = -1;
    }
  });

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
    onBeginDrag: () => {
      touching.value = true;
    },
    onEndDrag: () => {
      touching.value = false;
      resumeAt.value = time.value + 1.5;
    },
    onMomentumBegin: () => {
      flinging.value = true;
    },
    onMomentumEnd: () => {
      flinging.value = false;
      resumeAt.value = time.value + 1.5;
    },
  });

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ w: width, h: height });
  };

  const pillTop = insets.top + 8;
  const pillH = 56;
  const expandedTop = pillTop + pillH + 12;

  return (
    <View style={{ flex: 1, backgroundColor: Bg }} onLayout={onLayout}>
      {/* Everything behind the glass. The glass panels blur this live. */}
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
        {/* The page colour must be a child: BlurTargetView's own background is not part of what the glass
            blurs, and the empty gaps would blur in as see-through, greying the glass near the screen edges. */}
        <View style={[StyleSheet.absoluteFill, { backgroundColor: Bg }]} />
        {size && <Blobs time={time} w={size.w} h={size.h} />}
        <Animated.FlatList
          ref={listRef}
          data={DATA}
          keyExtractor={(i) => String(i)}
          renderItem={({ item }) => <TestCard i={item} />}
          getItemLayout={(_, index) => ({ length: 108, offset: expandedTop + 108 * index, index })}
          ListHeaderComponent={<View style={{ height: expandedTop }} />}
          ListFooterComponent={<View style={{ height: 308 }} />}
          onScroll={onScroll}
          scrollEventThrottle={1}
          showsVerticalScrollIndicator={false}
          style={StyleSheet.absoluteFill}
        />
      </BlurTargetView>

      {size && (
        <>
          <Glass target={target} blurDp={blurDp} style={{ position: 'absolute', left: 12, top: pillTop, width: size.w - 24, height: pillH }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20 }}>
              <Text style={{ color: Ink, fontSize: 15, fontWeight: '700' }}>RN · Expo</Text>
              <View style={{ flex: 1 }} />
              <Meter />
            </View>
          </Glass>
          <Sheet
            target={target}
            blurDp={blurDp}
            w={size.w}
            expandedTop={expandedTop}
            collapsedTop={size.h - insets.bottom - 12 - 300}
            height={size.h - insets.bottom - 12 - expandedTop}
          >
            <SheetContent blurDp={blurDp} setBlur={setBlurDp} moving={moving} setMoving={setMoving} />
          </Sheet>
        </>
      )}
    </View>
  );
}

const DATA = Array.from({ length: 100_000 }, (_, i) => i);

function TestCard({ i }: { i: number }) {
  const c = CardColors[i % CardColors.length];
  const light = c === '#FFFFFF';
  const fg = light ? Ink : '#FFFFFF';
  const fgSoft = light ? ink(0.8) : 'rgba(255,255,255,0.8)';
  return (
    <View style={{ height: 108, paddingHorizontal: 16, paddingBottom: 12 }}>
      <View style={{ flex: 1, borderRadius: 24, backgroundColor: c, paddingHorizontal: 20, paddingVertical: 14 }}>
        <Text style={{ color: fgSoft, fontSize: 14, fontWeight: '500' }}>Card {(i % 30) + 1}</Text>
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <Text style={{ color: fg, fontSize: 28, fontWeight: '600' }}>
            {60 + ((i * 7) % 60)} kg × {5 + (i % 6)}
          </Text>
          <Text style={{ color: fgSoft, fontSize: 12 }}>Sharp text under glass</Text>
        </View>
      </View>
    </View>
  );
}

// Three soft colour blobs drifting on slow loops, drawn by Skia every frame.
function Blobs({ time, w, h }: { time: SharedValue<number>; w: number; h: number }) {
  const R = 220;
  const c1 = useDerivedValue(() => vec(w * (0.3 + 0.25 * Math.sin(time.value * 0.5)), h * (0.3 + 0.15 * Math.cos(time.value * 0.4))));
  const c2 = useDerivedValue(() => vec(w * (0.7 + 0.2 * Math.cos(time.value * 0.35)), h * (0.55 + 0.2 * Math.sin(time.value * 0.45))));
  const c3 = useDerivedValue(() => vec(w * (0.45 + 0.3 * Math.sin(time.value * 0.27 + 2)), h * (0.8 + 0.12 * Math.cos(time.value * 0.52))));
  const blob = (c: SharedValue<ReturnType<typeof vec>>, hex: string) => (
    <Circle c={c} r={R}>
      <RadialGradient c={c} r={R} colors={[`${hex}D9`, `${hex}00`]} />
    </Circle>
  );
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      {blob(c1, '#5B8CFF')}
      {blob(c2, '#FF6FA0')}
      {blob(c3, '#3CD3A0')}
    </Canvas>
  );
}

// Frosted glass: a live blur of what is behind it, a white tint, a hairline edge and a soft shadow.
function Glass({
  target,
  blurDp,
  style,
  children,
}: {
  target: React.RefObject<React.ComponentRef<typeof View> | null>;
  blurDp: number;
  style: object;
  children: React.ReactNode;
}) {
  // Android's blur takes a "radius" and turns it into sigma = 0.57735 * radius + 0.5; CSS blur(N) is sigma = N.
  // expo-blur hands BlurView intensity / blurReductionFactor, and BlurView multiplies that by 4 before
  // Android's blur. Intensity stays at 100 because it also sets the white tint (0.44 at 100, close to the
  // 0.45 the other two use), and the reduction factor sets the strength.
  const sigma = blurDp * PixelRatio.get();
  const radius = Math.max(0.01, (sigma - 0.5) / 0.57735);
  return (
    <View style={[style, { borderRadius: 32, boxShadow: '0px 16px 40px rgba(0,0,0,0.18)' }]}>
      {blurDp > 0 ? (
        <BlurView
          blurTarget={target}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={100}
          blurReductionFactor={400 / radius}
          tint="default"
          style={[StyleSheet.absoluteFill, { borderRadius: 32, overflow: 'hidden' }]}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, { borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.45)' }]} />
      )}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 32, borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)' }]} />
      {children}
    </View>
  );
}

// The draggable glass sheet. A touch catches it mid-flight; release settles with the finger's speed.
function Sheet({
  target,
  blurDp,
  w,
  expandedTop,
  collapsedTop,
  height,
  children,
}: {
  target: React.RefObject<React.ComponentRef<typeof View> | null>;
  blurDp: number;
  w: number;
  expandedTop: number;
  collapsedTop: number;
  height: number;
  children: React.ReactNode;
}) {
  const y = useSharedValue(collapsedTop);
  const animating = useSharedValue(false);
  const start = useSharedValue(0);
  const offset = useSharedValue(0);
  const dragging = useSharedValue(false);
  const wasMoving = useSharedValue(false);

  const settle = (v: number) => {
    'worklet';
    const projected = y.value + v * 0.12;
    const to = Math.abs(projected - expandedTop) < Math.abs(projected - collapsedTop) ? expandedTop : collapsedTop;
    animating.value = true;
    y.value = withSpring(to, { ...spring(0.85, 380), velocity: v }, (done) => {
      if (done) animating.value = false;
    });
  };

  const pan = usePanGesture({
    onBegin: () => {
      'worklet';
      wasMoving.value = animating.value;
      cancelAnimation(y);
      animating.value = false;
      dragging.value = false;
    },
    onActivate: (e) => {
      'worklet';
      dragging.value = true;
      start.value = y.value;
      offset.value = e.translationY;
    },
    onUpdate: (e) => {
      'worklet';
      const next = start.value + e.translationY - offset.value;
      y.value = Math.min(Math.max(next, expandedTop - 24), collapsedTop + 60);
    },
    onDeactivate: (e) => {
      'worklet';
      settle(e.velocityY);
    },
    onFinalize: () => {
      'worklet';
      if (!dragging.value && wasMoving.value) settle(0);
    },
  });

  const moveStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[{ position: 'absolute', left: 12, top: 0, width: w - 24, height }, moveStyle]}>
        <Glass target={target} blurDp={blurDp} style={{ flex: 1 }}>
          {children}
        </Glass>
      </Animated.View>
    </GestureDetector>
  );
}

// Frames per second and slow frames (over 1.5x the 120 Hz budget) in the last 5 seconds, from the UI thread.
function Meter() {
  const [text, setText] = useState('…');
  const win = useSharedValue<number[]>([]);
  const sinceShown = useSharedValue(0);
  useFrameCallback((f) => {
    const dt = f.timeSincePreviousFrame;
    if (dt == null) return;
    const a = win.value;
    a.push(dt);
    let sum = 0;
    for (const d of a) sum += d;
    while (sum > 5000 && a.length > 1) sum -= a.shift()!;
    sinceShown.value += dt;
    if (sinceShown.value > 500) {
      sinceShown.value = 0;
      const fps = (a.length * 1000) / sum;
      let slow = 0;
      for (const d of a) if (d > (1000 / MAX_HZ) * 1.5) slow++;
      scheduleOnRN(setText, `${Math.round(fps)} fps · ${slow} slow / 5 s`);
    }
  });
  return <Text style={{ color: Ink, fontSize: 14, fontWeight: '500' }}>{text}</Text>;
}

const ringPath = (() => {
  return Skia.PathBuilder.Make().addArc({ x: 10, y: 10, width: 108, height: 108 }, -90, 359.99).build();
})();

function SheetContent({
  blurDp,
  setBlur,
  moving,
  setMoving,
}: {
  blurDp: number;
  setBlur: (v: number) => void;
  moving: boolean;
  setMoving: (v: boolean) => void;
}) {
  const [sets, setSets] = useState(0);
  const [prev, setPrev] = useState(0);
  const progress = useSharedValue(0);
  const stroke = useSharedValue(12);
  const roll = useSharedValue(1);
  const press = useSharedValue(1);
  const burst = useSharedValue(1);

  const tick = () => {
    const next = (sets % SETS) + 1;
    setPrev(sets);
    setSets(next);
    roll.value = 0;
    roll.value = withSpring(1, spring(0.8, 400));
    progress.value = withSpring(next / SETS, spring(0.6, 300));
    stroke.value = 20;
    stroke.value = withSpring(12, spring(0.5, 300));
    burst.value = 0;
    burst.value = withTiming(1, { duration: 700, easing: Easing.linear });
  };

  const ringOpacity = useDerivedValue(() => (progress.value > 0.001 ? 1 : 0));
  const ringEnd = useDerivedValue(() => Math.max(0, progress.value));
  const prevStyle = useAnimatedStyle(() => ({
    opacity: Math.min(Math.max(1 - roll.value, 0), 1),
    transform: [{ translateY: -roll.value * 48 }],
  }));
  const nextStyle = useAnimatedStyle(() => ({
    opacity: Math.min(Math.max(roll.value, 0), 1),
    transform: [{ translateY: (1 - roll.value) * 48 }],
  }));
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }));

  const BURST = 300; // canvas size; the dots fly out up to 114 dp from the button's centre
  const dots = useDerivedValue(() => {
    const p = burst.value;
    const path = Skia.PathBuilder.Make();
    if (p >= 1) return path.build();
    const ease = 1 - Math.pow(1 - p, 3);
    const d = 24 + 90 * ease;
    const r = 5 * (1 - p * 0.5);
    for (let k = 0; k < 14; k++) {
      const a = (k * 2 * Math.PI) / 14 + 0.3;
      path.addCircle(BURST / 2 + Math.cos(a) * d, BURST / 2 + Math.sin(a) * d, r);
    }
    return path.build();
  });
  const dotsOpacity = useDerivedValue(() => Math.max(0, 1 - burst.value));

  return (
    <View style={{ flex: 1, paddingHorizontal: 20 }}>
      <View style={{ alignItems: 'center', paddingTop: 10, paddingBottom: 14 }}>
        <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: ink(0.25) }} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 128, height: 128, alignItems: 'center', justifyContent: 'center' }}>
          <Canvas style={StyleSheet.absoluteFill}>
            <Circle cx={64} cy={64} r={54} style="stroke" strokeWidth={12} color={ink(0.1)} />
            <Group opacity={ringOpacity}>
              <Path path={ringPath} style="stroke" strokeWidth={stroke} strokeCap="round" color={Accent} start={0} end={ringEnd} />
            </Group>
          </Canvas>
          <View style={{ width: 80, height: 48, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
            <Animated.Text style={[styles.big, prevStyle]}>{prev}</Animated.Text>
            <Animated.Text style={[styles.big, nextStyle]}>{sets}</Animated.Text>
          </View>
        </View>
        <View style={{ width: 16 }} />
        <View>
          <Text style={{ color: ink(0.7), fontSize: 14 }}>Sets done</Text>
          <View style={{ height: 8 }} />
          <View style={{ width: 150, height: 64, alignItems: 'center', justifyContent: 'center' }}>
            <Canvas
              pointerEvents="none"
              style={{ position: 'absolute', width: BURST, height: BURST, left: 75 - BURST / 2, top: 32 - BURST / 2 }}
            >
              <Group opacity={dotsOpacity}>
                <Path path={dots} color={Accent} />
              </Group>
            </Canvas>
            <Pressable
              onPressIn={() => {
                press.value = withSpring(0.92, spring(1, 1500));
              }}
              onPressOut={() => {
                press.value = withSpring(1, spring(0.45, 600));
              }}
              onPress={tick}
            >
              <Animated.View
                style={[
                  { width: 150, height: 64, borderRadius: 32, backgroundColor: Accent, alignItems: 'center', justifyContent: 'center' },
                  pressStyle,
                ]}
              >
                <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '600' }}>Tick set</Text>
              </Animated.View>
            </Pressable>
          </View>
        </View>
      </View>
      <View style={{ height: 18 }} />
      <ChipRow label="Blur" options={BlurSteps.map((b) => (b === 0 ? 'Off' : String(b)))} selected={BlurSteps.indexOf(blurDp)} onPick={(i) => setBlur(BlurSteps[i])} />
      <View style={{ height: 10 }} />
      <ChipRow label="Moving" options={['On', 'Off']} selected={moving ? 0 : 1} onPick={(i) => setMoving(i === 0)} />
      <View style={{ height: 14 }} />
      <Text style={{ color: ink(0.6), fontSize: 13 }}>Drag this panel. Tap Tick set. Scroll the cards.</Text>
    </View>
  );
}

function ChipRow({ label, options, selected, onPick }: { label: string; options: string[]; selected: number; onPick: (i: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Text style={{ width: 64, color: ink(0.7), fontSize: 14 }}>{label}</Text>
      {options.map((o, i) => {
        const on = i === selected;
        return (
          <Pressable
            key={o}
            onPress={() => onPick(i)}
            style={{
              marginRight: 8,
              height: 36,
              borderRadius: 18,
              paddingHorizontal: 14,
              justifyContent: 'center',
              backgroundColor: on ? Ink : 'rgba(255,255,255,0.6)',
            }}
          >
            <Text style={{ color: on ? '#FFFFFF' : Ink, fontSize: 14, fontWeight: '500' }}>{o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  big: { position: 'absolute', color: Ink, fontSize: 40, fontWeight: '700' },
});
