// Screens pushed on top of the tabs. Each slides in from the right on the push spring and goes back with a swipe that
// starts anywhere on it, moving right: the page follows the finger exactly, the page under it slides out from a little
// to the left and its shade lifts, and on release a spring carries on at the finger's speed to wherever the flick
// would have landed (iOS's projection), back or out. A touch catches a page mid-flight. Never a snap. All on the UI thread.
//
// A tap answers at once, however much the page has to read first: an empty page (the same backdrop and back arrow) slides
// in, and what is on it comes as soon as it is ready.
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, makeMutable, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { projection } from '../../motion/physics';
import { springs } from '../../motion/tokens';
import { back, pop, useNav, type Pushed } from '../nav';
import { Screen } from './Screen';

/** How far the page underneath sits to the left while one is pushed over it (iOS: about a third). */
const UNDER = 0.3;
/** Content that is ready this soon is simply there, before the page has come in far enough to be seen empty; later it fades up. */
const AT_ONCE_MS = 90, FADE_MS = 160;

/** Where the left edge of the first pushed page is, from the left of the screen: the home draws its own bar and slides away under that
 * page, so the app's bar shows only where the page already lies (ui/TabBar). Far out while there is none. */
export const FAR = 10_000, pageEdge = makeMutable(FAR);

/** The tabs (`base`) with every pushed page over them. */
export function Stack({ base }: { base: ReactNode }) {
  const { stack } = useNav();
  const { width } = useWindowDimensions();
  // each page's offset from the left, so the page under it can follow its slide
  const [offsets, setOffsets] = useState<Record<number, SharedValue<number>>>({});
  // the pages on their way out: the one below already takes the next swipe or back button
  const [going, setGoing] = useState<number[]>([]);
  const top = [...stack].reverse().find((p) => !going.includes(p.id)) ?? stack.at(-1);
  const under = (i: number) => { const above = i + 1 < stack.length ? offsets[stack[i + 1].id] : undefined; return above; };
  // what lies under a page that stays isn't read out by the screen reader
  const covered = (i: number) => stack.some((p, k) => k >= i && !going.includes(p.id));
  return (
    <View style={{ flex: 1 }}>
      <Under covered={covered(0)} x={stack.length ? offsets[stack[0].id] : undefined} width={width}>{base}</Under>
      {stack.map((p, i) => (
        <Page key={p.id} id={p.id} first={i === 0} width={width} top={p === top} going={going.includes(p.id)} onGoing={() => setGoing((g) => [...g.filter((x) => stack.some((q) => q.id === x)), p.id])} onOffset={(x) => setOffsets((o) => (o[p.id] === x ? o : { ...o, [p.id]: x }))}>
          <Under covered={covered(i + 1)} x={under(i)} width={width}><Content page={p} /></Under>
        </Page>
      ))}
    </View>
  );
}

/** What is on a page. Drawn once: another page coming or going, a note or a sheet is no reason to read it all again. */
const Content = memo(function Content({ page }: { page: Pushed }) { return <Soon>{page.render()}</Soon>; });

/** A page with another pushed over it: slides left by a third of the way the top page has come in, under a light shade. */
function Under({ covered, x, width, children }: { covered: boolean; x?: SharedValue<number>; width: number; children: ReactNode }) {
  const move = useAnimatedStyle(() => {
    const p = x ? 1 - Math.min(1, Math.max(0, x.value / width)) : 0;
    return { transform: [{ translateX: -p * width * UNDER }] };
  });
  const shade = useAnimatedStyle(() => {
    const p = x ? 1 - Math.min(1, Math.max(0, x.value / width)) : 0;
    return { opacity: p * 0.18 };
  });
  return (
    <Animated.View importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'} style={[{ flex: 1 }, move]}>
      {children}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, shade]} />
    </Animated.View>
  );
}

/** The empty page first, then the real one under it, which it gives way to. (The empty one fades and not the page itself:
 *  a WebView in a faded layer kills the app's drawing on his S26, ui/Tabs.) */
function Soon({ children }: { children: ReactNode }) {
  const [step, setStep] = useState<'empty' | 'giving way' | 'there'>('empty');
  const since = useRef(0);
  const cover = useSharedValue(1);
  useEffect(() => {
    since.current = Date.now();
    // a frame later, so the slide has been handed over before the page begins to read
    const next = requestAnimationFrame(() => setStep('giving way'));
    return () => cancelAnimationFrame(next);
  }, []);
  useLayoutEffect(() => {
    if (step !== 'giving way') return;
    if (Date.now() - since.current <= AT_ONCE_MS) { setStep('there'); return; }
    cover.value = withTiming(0, { duration: FADE_MS });
    const done = setTimeout(() => setStep('there'), FADE_MS + 60);
    return () => clearTimeout(done);
  }, [step, cover]);
  const fade = useAnimatedStyle(() => ({ opacity: cover.value }));
  return (
    <>
      {step !== 'empty' && children}
      {step !== 'there' && (
        <Animated.View pointerEvents={step === 'empty' ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, fade]}>
          <Screen title="" back>{null}</Screen>
        </Animated.View>
      )}
    </>
  );
}

function Page({ id, first, width, top, going, onGoing, onOffset, children }: { id: number; first: boolean; width: number; top: boolean; /** on its way out: what it no longer covers answers again */ going: boolean; onGoing: () => void; onOffset: (x: SharedValue<number>) => void; children: ReactNode }) {
  const x = useSharedValue(width);
  const start = useSharedValue(0);
  const leaving = useSharedValue(false);
  const dragged = useSharedValue(false);
  useEffect(() => { onOffset(x); x.value = withSpring(0, springs.push); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useAnimatedReaction(() => x.value, (at) => { if (first) pageEdge.value = Math.max(0, at); }, [first]);

  const out = (velocity: number) => {
    'worklet';
    if (!leaving.value) scheduleOnRN(onGoing);
    leaving.value = true;
    x.value = withSpring(width, { ...springs.push, velocity, overshootClamping: true }, (done) => { if (done) scheduleOnRN(pop, id); });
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
      // another page came over this one with the finger still on it: that swipe was not for this one
      if (!e.canceled && land > width / 2) out(e.velocityX);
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
      {/* the finger lands on what stands still: a page still coming in covers only its own part of the screen, and a swipe back
          beside it touched the page below (OnePlus, 24 Dec) */}
      <View collapsable={false} pointerEvents={going ? 'box-none' : 'auto'} style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, { boxShadow: '-8px 0px 28px rgba(0,0,0,0.18)' }, move]}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}
