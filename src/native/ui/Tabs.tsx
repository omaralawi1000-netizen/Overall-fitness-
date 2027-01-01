// The four tabs, each kept alive once opened (a tab comes back where you left it: its scroll, what you typed). The tab
// coming in rises from 98.5 % and fades up on the calm spring while the one going out fades quickly, so a change reads
// as one movement and can be caught: a tab changed again mid-way just turns round from where it is.
//
// The home is never faded: its live wallpaper is a WebView, and on his S26 a WebView drawn into a faded layer kills the
// app's drawing (3 Dec, docs/native-app.md). So the home always lies underneath; other tabs fade in over it and out off
// it, and while it is covered it is moved off the screen (moved, never faded or hidden), so nothing draws it.
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { springs } from '../../motion/tokens';
import { TABS, useNav, type Tab } from '../nav';

/** How long the tab going out takes to fade; the home is moved away only after the tab over it has fully come in. */
const OUT_MS = 140;
const COVERED_MS = 420;

export function Tabs({ screens }: { screens: Record<Tab, () => ReactNode> }) {
  const { tab } = useNav();
  const [seen, setSeen] = useState<Tab[]>([tab]);
  useEffect(() => { setSeen((s) => (s.includes(tab) ? s : [...s, tab])); }, [tab]);
  return (
    <>
      {TABS.filter((t) => seen.includes(t)).map((t) => (t === 'home'
        ? <Home key={t} on={t === tab}>{screens[t]()}</Home>
        : <Layer key={t} on={t === tab}>{screens[t]()}</Layer>))}
    </>
  );
}

function Layer({ on, children }: { on: boolean; children: ReactNode }) {
  const p = useSharedValue(on ? 1 : 0), { width } = useWindowDimensions();
  useEffect(() => {
    p.value = on ? withSpring(1, springs.calm) : withTiming(0, { duration: OUT_MS, easing: Easing.out(Easing.quad) });
  }, [on, p]);
  // faded out it is moved off the screen too, like the home: what can't be seen is nothing a finger or the screen reader finds
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateX: p.value === 0 ? width * 2 : 0 }, { scale: 0.985 + 0.015 * p.value }] }));
  return (
    <Animated.View pointerEvents={on ? 'auto' : 'none'} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, { zIndex: on ? 2 : 1 }, style]}>
      {children}
    </Animated.View>
  );
}

function Home({ on, children }: { on: boolean; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const away = useSharedValue(on ? 0 : 1);
  useEffect(() => {
    away.value = on ? 0 : withDelay(COVERED_MS, withTiming(1, { duration: 0 }));
  }, [on, away]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: away.value * width * 2 }] }));
  return (
    <Animated.View pointerEvents={on ? 'auto' : 'none'} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, { zIndex: 0 }, style]}>
      {children}
    </Animated.View>
  );
}
