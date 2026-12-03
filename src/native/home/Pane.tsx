// A pane of the home's glass: live blur of the wallpaper behind it (ui/Glass), a light tint, a sheen that catches
// light at the top, a bright top edge and a soft, wide shadow under it, so it reads as a sheet floating above the
// picture rather than a white box on it.
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Glass } from '../ui/Glass';
import type { Ink } from './look';

export function Pane({ ink, radius = 30, blur = 28, pad = 20, style, inner, children }: {
  ink: Ink; radius?: number; blur?: number; pad?: number;
  /** Outside the pane: size and place it. */
  style?: StyleProp<ViewStyle>;
  /** Inside the pane: lay out what it holds. */
  inner?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return (
    // The shadow sits on a wrapper without clipping; Android draws an outer shadow only outside the pane, so it never
    // darkens the glass itself.
    <View style={[{ borderRadius: radius, boxShadow: ink.shadow }, style]}>
      <Glass blur={blur} radius={radius} tint={ink.tint} style={{ flexGrow: 1 }}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundImage: ink.sheen }]} />
        <View style={[{ padding: pad, flexGrow: 1 }, inner]}>{children}</View>
      </Glass>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, boxShadow: ink.edge }]} />
    </View>
  );
}
