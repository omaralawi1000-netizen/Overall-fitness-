// The floating bar at the bottom (docs/DESIGN.md 7): Home, Train, Food, Health, and the Coach beside it as its own glass
// circle with its name. Tap a tab, or put a finger on the
// bar and slide: the highlight follows the finger, each tab lights up as the highlight passes over it (a tick of the
// phone at each), and on release it springs on at the finger's speed to the tab the flick lands on. A tab changed from
// anywhere else (the home's buttons, the Coach) moves the highlight on the same spring. All on the UI thread.
//
// On the home the page draws the bar itself, in its own live glass and in this very place (home/Places.tsx): there this
// one is only its names, for Android's screen reader, and lets every touch through. Another tab brings it up over the home's; a
// page pushed over the home brings it along, as far as the page has come, because the home's bar slides away with the home and
// two bars' names would lie over each other.
import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, Easing, Extrapolation, interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { usePageDraws } from '../home/Places';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { nearestSnap, rubberClamp } from '../../motion/physics';
import { springs } from '../../motion/tokens';
import { go, openCoach, TAB_NAMES, TABS, useNav, type Tab } from '../nav';
import { useShownLang } from '../shownLang';
import { haptic } from './haptics';
import { Icon, type IconName } from './Icon';
import { Press } from './Press';
import { FAR, pageEdge } from './Stack';
import { SIZE, TYPE, useBarLook } from './theme';

const INSET = 5;
/** Between the bar and the Coach's circle. */
const COACH_GAP = 10;
/** Coming up over the home's own bar, and going away again under it: slowly enough that the one's colour goes over into the other's. */
const SHOW = { duration: 240, easing: Easing.out(Easing.quad) }, HIDE = { duration: 160, easing: Easing.out(Easing.quad) };

export function TabBar() {
  const now = useBarLook();
  const names = TAB_NAMES[useShownLang()];
  const { tab, stack } = useNav();
  const pageDraws = usePageDraws(), away = pageDraws && tab === 'home' && !stack.length;
  // on its way out it keeps the glass it had
  const kept = useRef(now);
  if (!away) kept.current = now;
  const look = away ? kept.current : now;
  const k = useSharedValue(away ? 0 : 1);
  // over a page pushed on the home it is simply there, and the page's edge uncovers it; when the page has gone it is covered already
  const pushed = pageDraws && tab === 'home' && stack.length > 0, was = useRef(pushed);
  useEffect(() => {
    if (pushed) k.value = 1; else if (away && was.current) k.value = 0; else k.value = withTiming(away ? 0 : 1, away ? HIDE : SHOW);
    if (away) pageEdge.value = FAR;   // for the next one, wherever the last page lay
    was.current = pushed;
  }, [away, pushed, k]);
  const from = useAnimatedStyle(() => ({ transform: [{ translateX: pushed ? pageEdge.value : 0 }] })), stays = useAnimatedStyle(() => ({ transform: [{ translateX: pushed ? -pageEdge.value : 0 }] }));
  const drawn = useAnimatedStyle(() => ({ opacity: k.value }));
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const barW = width - SIZE.barSide * 2 - SIZE.tabBar - COACH_GAP;
  const tabW = (barW - INSET * 2) / TABS.length;
  const stops = TABS.map((_, i) => i * tabW);
  const index = TABS.indexOf(tab);
  // where the highlight is, in dp from the bar's first tab
  const x = useSharedValue(index * tabW);
  // where it belongs: a value, not the number this drawing knew, or a quick second tap on a tab sent it back to the one before
  const home = useSharedValue(index * tabW);
  const start = useSharedValue(0);
  const dragging = useSharedValue(false);
  const hovered = useSharedValue(index);

  useEffect(() => {
    home.value = index * tabW;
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
    // a tap that stopped the highlight on its way sends it on: tapping the tab it was going to changes nothing else
    onFinalize: () => { 'worklet'; if (!dragging.value && x.value !== home.value) x.value = withSpring(home.value, springs.calm); dragging.value = false; },
  });

  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  // over the home when its page can't draw: the glass of DESIGN.md 3; elsewhere the page's bar glass
  const g = look.home;
  const fill = g ? g.bar : look.bar.fill;
  const edge = g ? `${g.shadow}, ${g.edge}` : `${look.bar.shadow}, ${look.bar.edge}`;
  const on = g ? g.ink : look.ink.ink;
  const off = g ? g.soft : look.ink.soft;
  const H = SIZE.tabBar, IN = H - INSET * 2;
  return (
    <Animated.View pointerEvents={away ? 'none' : 'box-none'} style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, from]}>
    <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: SIZE.barSide, right: SIZE.barSide, bottom: insets.bottom + SIZE.tabGap, flexDirection: 'row', gap: COACH_GAP }, stays]}>
      <GestureDetector gesture={pan}>
        <View style={{ width: barW, height: H, paddingHorizontal: INSET, paddingVertical: INSET, flexDirection: 'row' }}>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: H / 2, backgroundColor: fill, boxShadow: edge }, drawn]}>
            <Animated.View style={[{ position: 'absolute', left: INSET, top: INSET, width: tabW, height: IN, borderRadius: IN / 2, backgroundColor: g ? g.on : look.bar.active }, pill]} />
          </Animated.View>
          {TABS.map((t, i) => (
            <Item key={t} tab={t} name={names[t]} i={i} tabW={tabW} x={x} on={on} off={off} drawn={drawn} />
          ))}
        </View>
      </GestureDetector>
      <Press on="fixed" label="Talk to the Coach" onPress={() => openCoach()} style={{ width: H, height: H }}>
        <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: H / 2, backgroundColor: fill, boxShadow: edge, alignItems: 'center', justifyContent: 'center', gap: 3 }, drawn]}>
          <Icon name="coach" color={on} size={23} />
          <Text maxFontSizeMultiplier={1.2} style={[TYPE.tab, { color: on }]}>{names.coach}</Text>
        </Animated.View>
      </Press>
    </Animated.View>
    </Animated.View>
  );
}

/** One tab. Its lit icon and name fade in as the highlight comes over it, so a slide lights each tab in turn. */
function Item({ tab, name, i, tabW, x, on, off, drawn }: { tab: Tab; name: string; i: number; tabW: number; x: SharedValue<number>; on: string; off: string; drawn: ReturnType<typeof useAnimatedStyle> }) {
  const lit = useAnimatedStyle(() => ({ opacity: interpolate(Math.abs(x.value - i * tabW), [0, tabW], [1, 0], Extrapolation.CLAMP) }));
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(Math.abs(x.value - i * tabW), [0, tabW], [1.06, 1], Extrapolation.CLAMP) }] }));
  const face = (color: string) => (
    <View style={{ alignItems: 'center', gap: 3 }}>
      <Icon name={tab as IconName} color={color} size={23} />
      <Text maxFontSizeMultiplier={1.2} style={[TYPE.tab, { color }]}>{name}</Text>
    </View>
  );
  return (
    <Press on="fixed" label={name} onPress={() => { haptic.select(); go(tab); }} style={{ width: tabW, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[grow, drawn]}>
        {face(off)}
        <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }, lit]}>{face(on)}</Animated.View>
      </Animated.View>
    </Press>
  );
}
