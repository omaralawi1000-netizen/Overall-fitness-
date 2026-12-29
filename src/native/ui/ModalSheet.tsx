// The sheet that comes up from the bottom over the app (nav.openSheet). It rises on the sheet spring, sizes itself to
// what it holds (at most most of the screen), and goes down by a drag on its grip or its header: it follows the finger,
// rubber-bands when pulled up past its top, and on release springs on at the finger's speed to wherever the flick would
// land, open or gone. The shade behind it is tied to where it is, so it lifts with the finger. A tap on the shade, the
// close button or Android's back close it the same way. It rides above the keyboard; a `tall` sheet fills the height
// at once and stays put, so the keyboard covers its lower part. It takes the keyboard with it when it goes. All on the UI thread.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, interpolate, Extrapolation, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { projection, rubberClamp, rubberClampSlope } from '../../motion/physics';
import { springs } from '../../motion/tokens';
import { back, dropSheet, useNav, type SheetEntry } from '../nav';
import { haptic } from './haptics';
import { Icon } from './Icon';
import { Press } from './Press';
import { NEAR, Rises } from './scroll';
import { SIZE, TYPE, useLook } from './theme';

/** How far over the phone's bottom edge the Coach's sheets stand: with their rounder corners this just covers the message field
 *  behind them (its lower edge is at 10), which stuck out under them as a grey line. */
export const UNDER_SHEET = 8;

interface Ctl { y: SharedValue<number>; h: SharedValue<number>; closing: SharedValue<boolean>; close: (velocity?: number) => void }
const SheetCtl = createContext<Ctl | null>(null);

/**
 * A tap on the shade closes what is over it, but not when the finger came down before that was up: it was meant for what
 * was coming up there, and closed it (OnePlus, 25 Dec). `up` is asked as the finger lands.
 */
export function useShadeTap(up: () => boolean, close: () => void) {
  const early = useRef(false);
  return { onPressIn: () => { early.current = !up(); }, onPress: () => { if (early.current) early.current = false; else close(); } };
}

/** The open sheet. One that opens another in its place goes down while the new one comes up, instead of blinking away. */
export function SheetHost() {
  const { sheet } = useNav();
  const [before, setBefore] = useState<SheetEntry[]>([]);
  const last = useRef(sheet);
  if (last.current !== sheet) {
    const was = last.current;
    last.current = sheet;
    if (was && sheet) setBefore((b) => [...b, was]);
  }
  const gone = (id: number) => { dropSheet(id); setBefore((b) => (b.some((s) => s.id === id) ? b.filter((s) => s.id !== id) : b)); };
  return <>{[...before, ...(sheet ? [sheet] : [])].map((s) => <Host key={s.id} id={s.id} render={s.render} tall={!!s.tall} replaced={s !== sheet} onGone={gone} />)}</>;
}

function Host({ id, render, tall, replaced, onGone }: { id: number; render: (close: () => void) => ReactNode; tall: boolean; replaced: boolean; onGone: (id: number) => void }) {
  const look = useLook();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  // y: how far down from resting open (0 = open, h = gone below the screen)
  const h = useSharedValue(height);
  const y = useSharedValue(height);
  const opened = useSharedValue(false);
  const closing = useSharedValue(false);
  const [going, setGoing] = useState(false);
  const kb = useReanimatedKeyboardAnimation();
  // its keyboard goes down with it; it stood alone for half a second after Add food had gone. When another sheet takes its
  // place, that one may just have asked for the keyboard
  const swapped = useRef(replaced);
  swapped.current = replaced;
  const leave = () => { setGoing(true); if (!swapped.current) Keyboard.dismiss(); };

  const ctl = useMemo<Ctl>(() => ({
    y, h, closing,
    close: (velocity = 0) => {
      'worklet';
      if (closing.value) return;
      closing.value = true;
      scheduleOnRN(leave);
      y.value = withSpring(h.value + 40, { ...springs.sheet, velocity, overshootClamping: true }, (done) => { if (done) scheduleOnRN(onGone, id); });
    },
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const mine = () => ctl.close(0);
    back.closeSheet = mine;
    return () => { if (back.closeSheet === mine) back.closeSheet = null; };
  }, [ctl]);
  useEffect(() => { if (replaced) ctl.close(0); }, [replaced, ctl]);

  const shade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, Math.max(1, h.value)], [1, 0], Extrapolation.CLAMP) }));
  // keyboard height is negative while it is open; the room for the phone's bottom edge isn't needed then
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value + (tall ? 0 : Math.min(0, kb.height.value + kb.progress.value * insets.bottom)) }] }));
  const close = () => ctl.close(0);
  const shadeTap = useShadeTap(() => y.value < NEAR, close);
  return (
    <SheetCtl.Provider value={ctl}>
      <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <Animated.View pointerEvents={replaced ? 'none' : 'auto'} style={[StyleSheet.absoluteFill, { backgroundColor: look.scrim }, shade]}>
          <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} {...shadeTap} />
        </Animated.View>
        {/* going down it takes what still lands on it and does nothing with it: a second tap on Log is not a second food */}
        <Animated.View pointerEvents={going ? 'box-only' : 'auto'}
          onLayout={(e) => {
            h.value = e.nativeEvent.layout.height;
            // the first layout opens it: from just below its own height, so it never jumps
            if (!opened.value) { opened.value = true; y.value = h.value; y.value = withSpring(0, springs.sheet); }
          }}
          style={[{ position: 'absolute', left: 8, right: 8, bottom: 8 + insets.bottom, maxHeight: height - insets.top - 24,
            ...(tall ? { top: insets.top + 16 } : null),
            borderRadius: SIZE.sheet, backgroundColor: look.sheet, boxShadow: '0px -6px 40px rgba(0,0,0,0.22)', overflow: 'hidden' }, move]}>
          <Grip />
          <Rises.Provider value={y}>{render(close)}</Rises.Provider>
        </Animated.View>
      </View>
    </SheetCtl.Provider>
  );
}

/** The drag that moves the sheet. Each place that can be grabbed (the grip, a header) makes its own. */
function useSheetPan() {
  const ctl = useContext(SheetCtl);
  if (!ctl) throw new Error('Inside a sheet only');
  const { y, h, closing, close } = ctl;
  const start = useSharedValue(0);
  const dragged = useSharedValue(false);
  return usePanGesture({
    activeOffsetY: [-8, 8],
    failOffsetX: [-20, 20],
    // a touch catches it while it opens. Closing it goes on, whatever touches it: caught there it would come back up and never
    // close again (`close` answers once)
    onBegin: () => { 'worklet'; dragged.value = false; if (!closing.value) cancelAnimation(y); },
    onActivate: (e) => { 'worklet'; if (closing.value) return; dragged.value = true; start.value = y.value - e.translationY; },
    onUpdate: (e) => { 'worklet'; if (!dragged.value || closing.value) return; y.value = rubberClamp(start.value + e.translationY, 0, h.value * 2, h.value); },
    onDeactivate: (e) => {
      'worklet';
      if (!dragged.value || closing.value) return;
      const v = e.velocityY * rubberClampSlope(start.value + e.translationY, 0, h.value * 2, h.value);
      if (y.value + projection(v) > h.value * 0.45) close(v);
      else { y.value = withSpring(0, { ...springs.sheet, velocity: v }); scheduleOnRN(haptic.select); }
    },
    onFinalize: () => { 'worklet'; if (!dragged.value && !closing.value && y.value !== 0) y.value = withSpring(0, springs.sheet); },
  });
}

function Grip() {
  const look = useLook();
  const pan = useSheetPan();
  return (
    <GestureDetector gesture={pan}>
      <View style={{ height: 22, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 38, height: 5, borderRadius: 3, backgroundColor: look.ink.track }} />
      </View>
    </GestureDetector>
  );
}

/** The top of a sheet: its title and a close button. Dragging it moves the sheet, like the grip. */
/** `left` sits before the title (a back arrow for a sheet with pages), `right` before the close button. */
export function SheetHeader({ title, onClose, left, right }: { title: string; onClose: () => void; left?: ReactNode; right?: ReactNode }) {
  const look = useLook();
  const pan = useSheetPan();
  return (
    <GestureDetector gesture={pan}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 8, minHeight: SIZE.touch, gap: 12 }}>
        {left}
        <Text accessibilityRole="header" style={[TYPE.heading, { flex: 1, color: look.ink.ink }]}>{title}</Text>
        {right}
        <Press on="fixed" label="Close" onPress={onClose} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: look.ink.track, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="plus" color={look.ink.ink} size={20} turn={45} />
        </Press>
      </View>
    </GestureDetector>
  );
}
