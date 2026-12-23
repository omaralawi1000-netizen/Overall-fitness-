// The floating bar at the bottom (docs/DESIGN.md 7): Home, Train, Food, Health, and the Coach beside it as its own glass
// circle with its name. Tap a tab, or put a finger on the
// bar and slide: the highlight follows the finger, each tab lights up as the highlight passes over it (a tick of the
// phone at each), and on release it springs on at the finger's speed to the tab the flick lands on. A tab changed from
// anywhere else (the home's buttons, the Coach) moves the highlight on the same spring. All on the UI thread.
import { useEffect } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Extrapolation, interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { pictureTouch } from '../home/Places';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nearestSnap, rubberClamp } from '../../motion/physics';
import { springs } from '../../motion/tokens';
import { go, openCoach, TAB_NAMES, TABS, useNav, type Tab } from '../nav';
import { useShownLang } from '../shownLang';
import { haptic } from './haptics';
import { Icon, type IconName } from './Icon';
import { Press } from './Press';
import { SIZE, TYPE, useBarLook } from './theme';

const INSET = 6;
/** The bar ends this far from the screen's right edge; the Coach's circle sits in the gap (DESIGN.md 7: 88). */
const COACH_GAP = 10;

export function TabBar() {
  const look = useBarLook();
  const names = TAB_NAMES[useShownLang()];
  const { tab } = useNav();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const barW = width - SIZE.side * 2 - SIZE.tabBar - COACH_GAP;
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
    // the home's picture holds still while the highlight is dragged (a gesture here may cancel the app's own touch)
    onBegin: () => { 'worklet'; cancelAnimation(x); scheduleOnRN(pictureTouch, 'tabs', true); },
    onActivate: (e) => { 'worklet'; dragging.value = true; start.value = x.value - e.translationX; },
    onUpdate: (e) => { 'worklet'; x.value = rubberClamp(start.value + e.translationX, 0, stops[stops.length - 1], tabW); },
    onDeactivate: (e) => {
      'worklet';
      const to = nearestSnap(x.value, e.velocityX, stops);
      x.value = withSpring(to, { ...springs.calm, velocity: e.velocityX });
      scheduleOnRN(go, TABS[Math.round(to / tabW)]);
    },
    onFinalize: () => { 'worklet'; dragging.value = false; scheduleOnRN(pictureTouch, 'tabs', false); },
  });

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  // over the home: the glass of DESIGN.md 3 on the place's own frost; elsewhere the page's bar glass
  const g = look.home;
  const fill = g ? g.bar : look.bar.fill;
  const edge = g ? `${g.shadow}, ${g.edge}` : `${look.bar.shadow}, ${look.bar.edge}`;
  const on = g ? g.ink : look.ink.ink;
  const off = g ? g.soft : look.ink.soft;
  const H = SIZE.tabBar, IN = H - INSET * 2;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: SIZE.side, right: SIZE.side, bottom: insets.bottom + SIZE.tabGap, flexDirection: 'row', gap: COACH_GAP }}>
      <GestureDetector gesture={pan}>
        <View style={{ width: barW, height: H, borderRadius: H / 2, backgroundColor: fill, boxShadow: edge, paddingHorizontal: INSET, paddingVertical: INSET, flexDirection: 'row' }}>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: INSET, top: INSET, width: tabW, height: IN, borderRadius: IN / 2, backgroundColor: g ? g.on : look.bar.active }, pill]} />
          {TABS.map((t, i) => (
            <Item key={t} tab={t} name={names[t]} i={i} tabW={tabW} x={x} on={on} off={off} />
          ))}
        </View>
      </GestureDetector>
      <Press on="fixed" label="Talk to the Coach" onPress={() => openCoach()}
        style={{ width: H, height: H, borderRadius: H / 2, backgroundColor: fill, boxShadow: edge, alignItems: 'center', justifyContent: 'center', gap: 1 }}>
        <Icon name="coach" color={on} size={22} />
        <Text maxFontSizeMultiplier={1.2} style={[TYPE.tab, { color: on }]}>{names.coach}</Text>
      </Press>
    </View>
  );
}

/** One tab. Its lit icon and name fade in as the highlight comes over it, so a slide lights each tab in turn. */
function Item({ tab, name, i, tabW, x, on, off }: { tab: Tab; name: string; i: number; tabW: number; x: SharedValue<number>; on: string; off: string }) {
  const lit = useAnimatedStyle(() => ({ opacity: interpolate(Math.abs(x.value - i * tabW), [0, tabW], [1, 0], Extrapolation.CLAMP) }));
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(Math.abs(x.value - i * tabW), [0, tabW], [1.06, 1], Extrapolation.CLAMP) }] }));
  const face = (color: string) => (
    <View style={{ alignItems: 'center', gap: 2 }}>
      <Icon name={tab as IconName} color={color} size={22} />
      <Text maxFontSizeMultiplier={1.2} style={[TYPE.tab, { color }]}>{name}</Text>
    </View>
  );
  return (
    <Press on="fixed" label={name} onPress={() => { haptic.select(); go(tab); }} style={{ width: tabW, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={grow}>
        {face(off)}
        <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }, lit]}>{face(on)}</Animated.View>
      </Animated.View>
    </Press>
  );
}
