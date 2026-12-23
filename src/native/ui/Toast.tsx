// The short note above the tab bar after something changed ("Logged 200 g skyr"), with Undo when there is one. It rises
// in on the quick spring, stays four seconds (eight with Undo, so there is time to reach it), and sinks away; a new note
// replaces it in place. Swipe it down to let it go early.
import { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { springs } from '../../motion/tokens';
import { dropToast, useNav } from '../nav';
import { Press } from './Press';
import { SIZE, TYPE, useBarLook } from './theme';

export function Toast() {
  const { note, tab, stack, dock, mini, foot } = useNav();
  if (!note) return null;
  // above the tab's own bar when it has one and nothing is pushed over it (nav.setDock); on the home the open workout is in
  // that bar, not on top of it
  const lift = stack.length ? 0 : (dock[tab] ?? 0);
  return <Note key={note.id} id={note.id} text={note.text} undo={note.undo} action={note.action ?? 'Undo'} stays={!!note.sticky && !!note.undo}
    above={foot ? foot + 10 : SIZE.tabGap + SIZE.tabBar + 12 + (lift ? lift + 10 : 0) + (tab === 'home' && lift ? 0 : mini)} />;
}

function Note({ id, text, undo, action, stays, above }: { id: number; text: string; undo?: () => void; action: string; stays: boolean; above: number }) {
  const look = useBarLook();
  const insets = useSafeAreaInsets();
  const p = useSharedValue(0);
  const drag = useSharedValue(0);
  const gone = () => dropToast(id);
  const leave = () => {
    'worklet';
    p.value = withTiming(0, { duration: 200, easing: Easing.in(Easing.quad) }, (done) => { if (done) scheduleOnRN(gone); });
  };
  useEffect(() => {
    p.value = withSpring(1, springs.quick);
    // a save that failed, with Try again, stays until tapped or swiped away: it may have shown behind the Coach (Codex, 13 Dec)
    if (stays) return;
    const t = setTimeout(leave, undo ? 8000 : 4000);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pan = usePanGesture({
    activeOffsetY: 6,
    onUpdate: (e) => { 'worklet'; drag.value = Math.max(0, e.translationY); },
    onDeactivate: (e) => { 'worklet'; if (drag.value > 24 || e.velocityY > 400) leave(); drag.value = withSpring(0, { ...springs.quick, velocity: e.velocityY }); },
  });
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * 18 + drag.value }, { scale: 0.96 + 0.04 * p.value }] }));
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: SIZE.side, right: SIZE.side, bottom: insets.bottom + above, alignItems: 'center' }}>
      <GestureDetector gesture={pan}>
        <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: SIZE.touch, paddingLeft: 20, paddingRight: undo ? 6 : 20, borderRadius: SIZE.touch / 2, backgroundColor: look.bar.fill, boxShadow: `${look.bar.shadow}, ${look.bar.edge}` }, style]}>
          <Text numberOfLines={2} style={[TYPE.label, { color: look.ink.ink, flexShrink: 1, paddingVertical: 12 }]}>{text}</Text>
          {undo && (
            <Press on="fixed" label={action} onPress={() => { undo(); leave(); }} style={{ height: 38, paddingHorizontal: 16, borderRadius: 19, backgroundColor: look.ink.button, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={[TYPE.label, { color: look.ink.buttonInk }]}>{action}</Text>
            </Press>
          )}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}
