// The floating bar at the bottom: Home, Train, Food, You, and the Coach beside it. Tap a tab, or put a finger on the
// bar and slide: the highlight follows the finger, each tab lights up as the highlight passes over it (a tick of the
// phone at each), and on release it springs on at the finger's speed to the tab the flick lands on. A tab changed from
// anywhere else (the home's buttons, the Coach) moves the highlight on the same spring. All on the UI thread.
import { useEffect } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Extrapolation, interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nearestSnap, rubberClamp } from '../../motion/physics';
import { springs } from '../../motion/tokens';
import { go, openCoach, TABS, useNav, type Tab } from '../nav';
import { haptic } from './haptics';
import { Icon, type IconName } from './Icon';
import { Press } from './Press';
import { SIZE, TYPE, useLook } from './theme';

const NAMES: Record<Tab, string> = { home: 'Home', train: 'Train', food: 'Food', you: 'You' };
const INSET = 5;

export function TabBar() {
  const look = useLook();
  const { tab } = useNav();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const barW = width - SIZE.side * 2 - SIZE.tabBar - 10;
  const tabW = (barW - INSET * 2) / TABS.length;
  const stops = TABS.map((_, i) => i * tabW);
  const index = TABS.indexOf(tab);
  // where the highlight is, in dp from the bar's first tab
  const x = useSharedValue(index * tabW);
  const start = useSharedValue(0);
  const dragging = useSharedValue(false);
  const hovered = useSharedValue(index);

  useEffect(() => {
    if (!dragging.value) x.value = withSpring(index * tabW, springs.calm);
  }, [index, tabW]); // eslint-disable-line react-hooks/exhaustive-deps

  // a tick each time the sliding highlight passes into another tab
  useAnimatedReaction(() => (dragging.value ? Math.round(x.value / tabW) : -1), (now, before) => {
    if (now >= 0 && before != null && before >= 0 && now !== before) { hovered.value = now; scheduleOnRN(haptic.select); }
  }, [tabW]);

  const pan = usePanGesture({
    activeOffsetX: [-8, 8],
    failOffsetY: [-24, 24],
    onBegin: () => { 'worklet'; cancelAnimation(x); },
    onActivate: (e) => { 'worklet'; dragging.value = true; start.value = x.value - e.translationX; },
    onUpdate: (e) => { 'worklet'; x.value = rubberClamp(start.value + e.translationX, 0, stops[stops.length - 1], tabW); },
    onDeactivate: (e) => {
      'worklet';
      const to = nearestSnap(x.value, e.velocityX, stops);
      x.value = withSpring(to, { ...springs.calm, velocity: e.velocityX });
      scheduleOnRN(go, TABS[Math.round(to / tabW)]);
    },
    onFinalize: () => { 'worklet'; dragging.value = false; },
  });

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: SIZE.side, right: SIZE.side, bottom: insets.bottom + SIZE.tabGap, flexDirection: 'row', gap: 10 }}>
      <GestureDetector gesture={pan}>
        <View style={{ width: barW, height: SIZE.tabBar, borderRadius: SIZE.tabBar / 2, backgroundColor: look.bar.fill, boxShadow: `${look.bar.shadow}, ${look.bar.edge}`, padding: INSET, flexDirection: 'row' }}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: INSET, top: INSET, width: tabW, height: SIZE.tabBar - INSET * 2, borderRadius: (SIZE.tabBar - INSET * 2) / 2, backgroundColor: look.bar.active }, pill]} />
          {TABS.map((t, i) => (
            <Item key={t} tab={t} i={i} tabW={tabW} x={x} on={look.ink.ink} off={look.ink.soft} />
          ))}
        </View>
      </GestureDetector>
      <Press label="Ask the Coach" onPress={openCoach}
        style={{ width: SIZE.tabBar, height: SIZE.tabBar, borderRadius: SIZE.tabBar / 2, backgroundColor: look.ink.button, boxShadow: look.bar.shadow, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="coach" color={look.ink.buttonInk} size={26} />
      </Press>
    </View>
  );
}

/** One tab. Its lit icon and name fade in as the highlight comes over it, so a slide lights each tab in turn. */
function Item({ tab, i, tabW, x, on, off }: { tab: Tab; i: number; tabW: number; x: SharedValue<number>; on: string; off: string }) {
  const lit = useAnimatedStyle(() => ({ opacity: interpolate(Math.abs(x.value - i * tabW), [0, tabW], [1, 0], Extrapolation.CLAMP) }));
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(Math.abs(x.value - i * tabW), [0, tabW], [1.06, 1], Extrapolation.CLAMP) }] }));
  const face = (color: string) => (
    <View style={{ alignItems: 'center', gap: 2 }}>
      <Icon name={tab as IconName} color={color} size={23} />
      <Text style={[TYPE.tab, { color }]}>{NAMES[tab]}</Text>
    </View>
  );
  return (
    <Press label={NAMES[tab]} onPress={() => { haptic.select(); go(tab); }} style={{ width: tabW, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={grow}>
        {face(off)}
        <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }, lit]}>{face(on)}</Animated.View>
      </Animated.View>
    </Press>
  );
}
