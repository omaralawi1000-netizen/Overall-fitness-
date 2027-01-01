// A page of the app: the blurred wallpaper of the hour behind it, a large title that shrinks into a bar at the top as
// you scroll (tied to the scroll itself, so it moves exactly with the finger; no snapping), an optional back arrow, and
// room at the bottom for the tab bar. Every tab and every pushed screen is one of these, so they all move alike.
import { useCallback, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack, useNav } from '../nav';
import { Icon } from './Icon';
import { Press } from './Press';
import { Moved, Reveal } from './scroll';
import { SIZE, TYPE, useLook, type Look } from './theme';

/** The page's background: the blurred wallpaper, still, with a wash so text reads. Opaque, so a pushed page covers. */
export function Backdrop({ look, children }: { look: Look; children?: ReactNode }) {
  const { width, height } = useWindowDimensions();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: look.base }]}>
      <Image source={look.backdrop} resizeMode="cover" style={{ position: 'absolute', left: 0, top: 0, width, height }} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: look.veil }]} />
      {children}
    </View>
  );
}

/** Room under a page's content so its end clears the floating tab bar. */
export function useBottomRoom() {
  const insets = useSafeAreaInsets();
  const { mini } = useNav();
  return insets.bottom + SIZE.tabGap + SIZE.tabBar + 28 + mini;
}

export function Screen({ title, small: brief, oneLine, back, right, children, contentStyle, scrollY }: {
  title: string;
  /** what the bar says once the large title has scrolled away, when that is something else */
  small?: string;
  /** for a title that changes while the page stands (Food's day): one line, drawn smaller when it must, always as high */
  oneLine?: boolean;
  /** a pushed page: a back arrow at the top left (the swipe from the left edge works either way) */
  back?: boolean;
  /** a button at the top right (keep it to one) */
  right?: ReactNode;
  children: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  /** hand in a shared value to read the scroll position from outside */
  scrollY?: SharedValue<number>;
}) {
  const look = useLook();
  const insets = useSafeAreaInsets();
  const own = useSharedValue(0);
  const y = scrollY ?? own;
  const moved = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => { y.value = e.contentOffset.y; moved.value = Date.now(); });
  const room = useBottomRoom();
  const barH = insets.top + SIZE.topBar;
  const { height, fontScale } = useWindowDimensions();
  const page = useRef<Animated.ScrollView>(null);
  const reveal = useCallback((what: RefObject<ComponentRef<typeof View> | null>) => what.current?.measureInWindow((_x, top, _w, h) => {
    // only as far as needed, and never so far that its own top goes under the bar at the top
    const under = Math.min(top + h - (height - room), top - barH - 4);
    if (under > 0) page.current?.scrollTo({ y: y.value + under, animated: true });
  }), [height, room, barH, y]);
  // the large title is gone by the time it has scrolled its own height; the bar's title and fill come in over the last part
  const large = useAnimatedStyle(() => {
    const p = interpolate(y.value, [0, 44], [0, 1], Extrapolation.CLAMP);
    return { opacity: 1 - p, transform: [{ translateY: -p * 6 }, { scale: 1 - p * 0.04 }] };
  });
  const bar = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [24, 52], [0, 1], Extrapolation.CLAMP) }));
  const small = useAnimatedStyle(() => {
    const p = interpolate(y.value, [32, 56], [0, 1], Extrapolation.CLAMP);
    return { opacity: p, transform: [{ translateY: (1 - p) * 6 }] };
  });
  return (
    <View style={{ flex: 1 }}>
      <Backdrop look={look} />
      <Moved.Provider value={moved}>
      <Reveal.Provider value={reveal}>
      <Animated.ScrollView ref={page} onScroll={onScroll} scrollEventThrottle={1} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        contentContainerStyle={[{ paddingTop: barH + 4, paddingBottom: room, paddingHorizontal: SIZE.side, gap: 14 }, contentStyle]}>
        <Animated.View style={[{ transformOrigin: 'left center', marginBottom: 6 }, oneLine && { height: TYPE.largeTitle.lineHeight * fontScale, justifyContent: 'center' }, large]}>
          <Text accessibilityRole="header" {...(oneLine ? { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.5 } : {})} style={[TYPE.largeTitle, { color: look.ink.ink }]}>{title}</Text>
        </Animated.View>
        {children}
      </Animated.ScrollView>
      </Reveal.Provider>
      </Moved.Provider>
      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: barH }}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: look.bar.fill, boxShadow: look.tone === 'light' ? '0px 1px 0px rgba(18,26,46,0.06)' : '0px 1px 0px rgba(255,255,255,0.06)' }, bar]} />
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: SIZE.topBar, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
          <View style={{ width: 56 }}>
            {back && (
              <Press on="fixed" label="Back" onPress={() => goBack()} style={styles.round}>
                <Icon name="back" color={look.ink.ink} size={24} />
              </Press>
            )}
          </View>
          <Animated.Text numberOfLines={1} style={[TYPE.title, { flex: 1, textAlign: 'center', color: look.ink.ink }, small]}>{brief ?? title}</Animated.Text>
          <View style={{ width: 56, alignItems: 'flex-end' }}>{right}</View>
        </View>
      </View>
    </View>
  );
}

/** A group on a page: a tinted fill over the still, blurred backdrop (no live blur needed), a bright top edge, a soft shadow. */
export function Card({ children, style, pad = 20 }: { children: ReactNode; style?: StyleProp<ViewStyle>; pad?: number }) {
  const look = useLook();
  return (
    <View style={[{ borderRadius: SIZE.card, backgroundColor: look.card.fill, boxShadow: `${look.card.shadow}, ${look.card.edge}`, padding: pad }, style]}>
      {children}
    </View>
  );
}

/** A small heading over a group of cards. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  const look = useLook();
  return (
    <View style={{ gap: 10, marginTop: 10 }}>
      <Text style={[TYPE.label, { color: look.ink.soft, marginLeft: 6 }]}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  round: { width: SIZE.touch, height: SIZE.touch, borderRadius: SIZE.touch / 2, alignItems: 'center', justifyContent: 'center' },
});
