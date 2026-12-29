// A pane of the home's glass: frost behind it, a white (by night, ink-blue) tint, a sheen that catches light at the top,
// a rim lit along its top edge and a soft, wide shadow under it, so it reads as a sheet floating above the picture
// rather than a box on it.
// The frost is painted (frost.tsx) where the home provides it, and a live blur (ui/Glass) otherwise.
import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Glass } from '../ui/Glass';
import { useFrost, useRiseShift } from './frost';
import { SIZE, type Ink } from './look';

export function Pane({ ink, radius = SIZE.radius, blur = 34, pad = SIZE.pad, style, inner, children }: {
  ink: Ink; radius?: number; blur?: number; pad?: number;
  /** Outside the pane: size and place it. */
  style?: StyleProp<ViewStyle>;
  /** Inside the pane: lay out what it holds. */
  inner?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const frost = useFrost();
  const body = (
    <>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundImage: ink.sheen }]} />
      <View style={[{ padding: pad, flexGrow: 1 }, inner]}>{children}</View>
    </>
  );
  return (
    // The shadow sits on a wrapper without clipping; Android draws an outer shadow only outside the pane, so it never
    // darkens the glass itself.
    <View style={[{ borderRadius: radius, boxShadow: ink.shadow }, style]}>
      {frost ? (
        <Painted radius={radius} tint={ink.tint} frost={ink.frost}>{body}</Painted>
      ) : (
        <Glass blur={blur} radius={radius} tint={ink.tint} style={{ flexGrow: 1 }}>{body}</Glass>
      )}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: ink.edge }]} />
    </View>
  );
}

/** The pane clipped round, with the blurred wallpaper behind it placed where the real one is on the screen. */
function Painted({ radius, tint, frost: boost, children }: { radius: number; tint: string; frost: string; children: ReactNode }) {
  const frost = useFrost()!;
  const shift = useRiseShift();
  const { width, height } = useWindowDimensions();
  const self = useRef<ComponentRef<typeof View>>(null);
  const at = useSharedValue({ x: 0, y: 0 });
  const place = () => {
    const v = self.current;
    if (!v) return;
    const content = frost.content?.current;
    if (content) v.measureLayout(content, (x, y) => { at.value = { x, y }; });
    else v.measureInWindow((x, y) => { at.value = { x, y }; });
  };
  useEffect(place, [frost.stamp]); // measured again whenever the page is laid out again
  const content = frost.content != null;
  const y = frost.y;
  const behind = useAnimatedStyle(() => ({
    transform: [
      { translateX: -at.value.x },
      { translateY: -(content ? at.value.y - y.value + (shift ? shift.value : 0) : at.value.y) },
    ],
  }));
  return (
    <View ref={self} onLayout={place} style={{ borderRadius: radius, overflow: 'hidden', flexGrow: 1 }}>
      {/* The colour boost is on a layer the pane's own size, holding only the picture, so text and marks keep their
          colours and it costs one small pass. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { filter: boost }]}>
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width, height, backgroundColor: frost.base }, behind]}>
          {frost.picture}
        </Animated.View>
      </View>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} />
      {children}
    </View>
  );
}
