// A sheet inside the workout (the number pad, the exercise menu, the exercise picker). It rises on the sheet spring,
// follows the finger when dragged, rubber-bands upward, and on release goes where the flick would land: closed if
// that's past 45 % of its height, else back up, starting at the finger's speed. A tap on the dimmed room closes it.
// It is frosted glass: inside it, the day's blurred picture stays fixed to the screen while the sheet moves (the same
// picture the page's frosted cards sit on, so it lines up with what is behind), under the tone's tint. A drawn
// picture, not a live blur: the wallpaper is still, so it looks the same and costs nothing per frame.
// The app's shared sheet (ui/, assembler) can replace this once it lands; it is kept self-contained for that.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Image, Keyboard, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring } from 'react-native-reanimated';
import { GestureDetector, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { projection, rubberClamp, rubberClampSlope } from '../../../motion/physics';
import { NEAR, Rises } from '../../ui/scroll';
import { useLook } from '../../ui/theme';
import { M, R, useC, useStyles, type Pal } from './look';

export function TrainSheet({ visible, onClose, children, header, dragAll = true, maxShare = 0.9, tall }: {
  visible: boolean; onClose: () => void; children: ReactNode; header?: ReactNode; dragAll?: boolean; maxShare?: number;
  /** fills the height with its field at the top: it stays put and the keyboard covers its lower part. Any other rides above it */
  tall?: boolean;
}) {
  const C = useC();
  const s = useStyles(mk, C);
  const look = useLook();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const h = useSharedValue(0);
  const y = useSharedValue(screenH);
  const start = useSharedValue(0);
  const shown = useSharedValue(false);
  // 0 with the keyboard down, minus its height with it up; the sheet's own room for the phone's bottom edge isn't needed then
  const kb = useReanimatedKeyboardAnimation();
  const lift = useDerivedValue(() => (tall ? 0 : Math.min(0, kb.height.value + kb.progress.value * insets.bottom)));

  useEffect(() => {
    if (visible) {
      setMounted(true);
      // opened again: rise from where it is (the first opening rises once it has been measured)
      if (h.value) { shown.value = true; y.value = withSpring(0, M.sheet); }
      return;
    }
    if (!mounted) return;
    // the picker's search field had the keyboard up: it goes with the sheet, or it stays over the workout (OnePlus, 13 Dec)
    Keyboard.dismiss();
    shown.value = false;
    y.value = withSpring(h.value + 40, M.sheet, (fin) => { if (fin) scheduleOnRN(setMounted, false); });
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const close = () => closeRef.current();
  const dragged = useSharedValue(false);
  const settle = (v: number) => {
    'worklet';
    // closed by its own button with the finger still on it: it goes, and comes off the screen
    if (!shown.value) { y.value = withSpring(h.value + 40, { ...M.sheet, velocity: v }, (fin) => { if (fin) scheduleOnRN(setMounted, false); }); return; }
    const end = y.value + projection(v);
    if (end > h.value * 0.45) { y.value = withSpring(h.value + 40, { ...M.sheet, velocity: v }); scheduleOnRN(close); }
    else y.value = withSpring(0, { ...M.sheet, velocity: v });
  };
  const pan = usePanGesture({
    activeOffsetY: [-8, 8],
    failOffsetX: [-24, 24],
    onBegin: () => { 'worklet'; dragged.value = false; if (shown.value) cancelAnimation(y); },
    onActivate: (e) => { 'worklet'; dragged.value = true; start.value = y.value - e.translationY; },
    onUpdate: (e) => { 'worklet'; y.value = rubberClamp(start.value + e.translationY, 0, h.value + 40, h.value); },
    onDeactivate: (e) => { 'worklet'; settle(e.velocityY * rubberClampSlope(start.value + e.translationY, 0, h.value + 40, h.value)); },
    // caught on its way up and never dragged: it goes on up instead of standing half open
    onFinalize: () => { 'worklet'; if (!dragged.value && shown.value && y.value !== 0) y.value = withSpring(0, M.sheet); },
  });
  // a finger that came down before the sheet was up was meant for what is coming up under it: it closes nothing
  const up = useSharedValue(false);
  const tap = useTapGesture({
    enabled: visible,   // going away it lets every finger through, and the library must be told so itself (WorkoutLayer's pill)
    onBegin: () => { 'worklet'; up.value = y.value < NEAR; },
    onActivate: () => { 'worklet'; if (up.value) scheduleOnRN(close); },
  });

  const room = useAnimatedStyle(() => ({ opacity: h.value ? Math.max(0, 1 - y.value / (h.value + 40)) : 0 }));
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value + lift.value }] }));
  // the picture stays where it is on the screen: the sheet's top is at screenH - h + y, so the picture moves the other way
  const still = useAnimatedStyle(() => ({ transform: [{ translateY: -(screenH - h.value + y.value + lift.value) }] }));
  if (!mounted) return null;
  const top = <View style={s.top}><View style={s.grab} />{header}</View>;
  const body = (
    // on its way out it takes what still lands on it and does nothing with it: a double tap on its Log was one more tap on
    // whatever lay under it
    <Animated.View pointerEvents={visible ? 'auto' : 'box-only'}
      style={[s.sheet, { maxHeight: screenH * maxShare, paddingBottom: insets.bottom + 12 }, move]}
      onLayout={(e) => {
        const hh = e.nativeEvent.layout.height;
        const first = h.value === 0;
        h.value = hh;
        if (first && visible && !shown.value) { shown.value = true; y.value = hh + 40; y.value = withSpring(0, M.sheet); }
      }}
    >
      <View style={[StyleSheet.absoluteFill, s.glass]} pointerEvents="none">
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: screenW, height: screenH, backgroundColor: look.base }, still]}>
          <Image source={look.backdrop} resizeMode="cover" style={{ width: screenW, height: screenH }} />
        </Animated.View>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: C.sheet }]} />
      </View>
      {/* a sheet that scrolls inside drags by its top strip only */}
      {dragAll ? top : <GestureDetector gesture={pan}>{top}</GestureDetector>}
      <Rises.Provider value={y}>{children}</Rises.Provider>
    </Animated.View>
  );
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={visible ? 'auto' : 'box-none'}>
      <GestureDetector gesture={tap}><Animated.View pointerEvents={visible ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, { backgroundColor: C.scrim }, room]} /></GestureDetector>
      <View style={s.bottom} pointerEvents="box-none">
        {dragAll ? <GestureDetector gesture={pan}>{body}</GestureDetector> : body}
      </View>
    </View>
  );
}

const mk = (C: Pal) => StyleSheet.create({
  bottom: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: R.sheet, borderTopRightRadius: R.sheet, paddingTop: 8, boxShadow: C.sheetShadow },
  glass: { borderTopLeftRadius: R.sheet, borderTopRightRadius: R.sheet, overflow: 'hidden', borderTopWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.28)' },
  top: { paddingBottom: 6 },
  grab: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: C.grab, marginBottom: 6 },
});
