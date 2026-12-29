// The short note above the tab bar after something changed ("Logged 200 g skyr"), with Undo when there is one. It rises
// in on the quick spring, stays four seconds (ten with Undo, so there is time to reach it), and sinks away; a new note
// replaces it in place. Swipe it down to let it go early. A sheet that opens after it (Change a food, the number pad) has
// its own buttons there, so the note sinks away: a plain one is over, one with Undo comes back when the sheet has closed.
// Its time doesn't run while he isn't looking (the phone put down, another app): back within ten minutes it stands its whole time.
import { useEffect, useRef, useState } from 'react';
import { AppState, Text } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { note as stands, springs } from '../../motion/tokens';
import { useCoachOpen } from '../coach/open';
import { dropToast, useNav } from '../nav';
import { Press } from './Press';
import { SIZE, TYPE, useBarLook } from './theme';

const AWAY_MS = 10 * 60_000;

export function Toast() {
  const { note, tab, stack, sheet, dock, mini, foot, cover } = useNav();
  if (!note) return null;
  // above the tab's own bar when it has one and nothing is pushed over it (nav.setDock); on the home the open workout is in
  // that bar, not on top of it
  const lift = stack.length ? 0 : (dock[tab] ?? 0);
  return <Note key={note.id} id={note.id} text={note.text} undo={note.undo} action={note.action ?? 'Undo'} ms={note.ms ?? (!note.undo ? stands.plainMs : note.sticky ? null : stands.buttonMs)} waits={!!note.sticky} under={!note.sticky && note.id < Math.max(sheet?.id ?? 0, cover)}
    above={foot ? foot + 10 : SIZE.tabGap + SIZE.tabBar + 12 + (lift ? lift + 10 : 0) + (tab === 'home' && lift ? 0 : mini)} />;
}

function Note({ id, text, undo, action, ms, waits, under, above }: { id: number; text: string; undo?: () => void; action: string; ms: number | null; waits: boolean; under: boolean; above: number }) {
  const look = useBarLook();
  const insets = useSafeAreaInsets();
  const p = useSharedValue(0);
  const drag = useSharedValue(0);
  const gone = () => dropToast(id);
  const leave = () => {
    'worklet';
    p.value = withTiming(0, { duration: 200, easing: Easing.out(Easing.quad) }, (done) => { if (done) scheduleOnRN(gone); });
  };
  useEffect(() => {
    if (!under) p.value = withSpring(1, springs.quick);
    else if (undo) p.value = withTiming(0, { duration: 200, easing: Easing.out(Easing.quad) });
    else leave();
  }, [under]); // eslint-disable-line react-hooks/exhaustive-deps
  // the Coach covers it: a save that failed waits, and its time starts when he can see it (Codex, 13 Dec)
  const hidden = useCoachOpen() !== false && waits;
  const [away, setAway] = useState(AppState.currentState === 'background'), left = useRef(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (a) => {
      if (a === 'background') { left.current = Date.now(); setAway(true); }
      else if (a === 'active') { setAway(false); if (ms !== null && left.current && Date.now() - left.current > AWAY_MS) leave(); }
    });
    return () => sub.remove();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (ms === null || hidden || under || away) return;
    const t = setTimeout(leave, ms);
    return () => clearTimeout(t);
  }, [hidden, under, away]); // eslint-disable-line react-hooks/exhaustive-deps
  const pan = usePanGesture({
    activeOffsetY: 6,
    onUpdate: (e) => { 'worklet'; drag.value = Math.max(0, e.translationY); },
    onDeactivate: (e) => {
      'worklet';
      // thrown away it goes on down the way it was thrown; let go early it comes back up
      if (drag.value > 24 || e.velocityY > 400) { leave(); drag.value = withSpring(drag.value + 40, { ...springs.calm, velocity: e.velocityY }); }
      else drag.value = withSpring(0, { ...springs.quick, velocity: e.velocityY });
    },
  });
  // the keyboard stands over the place where the note rests: "Logged…, Undo" lay behind Add food's until it went down (OnePlus, 27 Dec)
  const kb = useReanimatedKeyboardAnimation();
  const rest = insets.bottom + above;
  const lifted = useAnimatedStyle(() => ({ transform: [{ translateY: Math.min(0, kb.height.value + (rest - 12) * kb.progress.value) }] }));
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * 18 + drag.value }, { scale: 0.96 + 0.04 * p.value }] }));
  return (
    <Animated.View pointerEvents={under ? 'none' : 'box-none'} importantForAccessibility={under ? 'no-hide-descendants' : 'auto'} style={[{ position: 'absolute', left: SIZE.side, right: SIZE.side, bottom: rest, alignItems: 'center' }, lifted]}>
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
    </Animated.View>
  );
}
