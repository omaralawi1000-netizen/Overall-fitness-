// Live frosted glass: a real blur of whatever is inside the screen's GlassBackdrop, drawn by the phone's graphics chip
// (Android's RenderEffect through expo-blur). Measured on the S26 Ultra on 2-3 Dec: no frame cost at 120 Hz, even at
// strength 40 (docs/research/native-vs-web-2026-12-02.md).
//
// Only the mechanism is decided here. Tint, edge, corner radius and shadow are a look and wait for DESIGN.md.
import { createContext, useContext, useRef, type ReactNode, type RefObject } from 'react';
import { PixelRatio, StyleSheet, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';

type Target = RefObject<React.ComponentRef<typeof View> | null>;
const Backdrop = createContext<Target | null>(null);

/**
 * Everything glass may blur lives inside this. `background` is drawn as a child on purpose: BlurTargetView's own
 * background is not part of what the glass blurs, so without it the screen edges blur in as see-through and grey the
 * glass (found in the blur test).
 */
export function GlassBackdrop({ background, children, glass }: { background: ColorValue; children: ReactNode; glass: ReactNode }) {
  const target = useRef<React.ComponentRef<typeof View>>(null);
  return (
    <Backdrop.Provider value={target}>
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: background }]} />
        {children}
      </BlurTargetView>
      {glass}
    </Backdrop.Provider>
  );
}

/**
 * Blur strength in dp, the same scale as CSS blur(Npx). Android's blur takes a "radius" (sigma = 0.57735 × radius + 0.5);
 * expo-blur passes intensity / blurReductionFactor and multiplies by 4. Intensity stays 100 and the reduction factor
 * sets the strength, as in the blur test.
 */
export function Glass({ blur = 24, radius = 28, tint, style, children }: { blur?: number; radius?: number; tint?: ColorValue; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const target = useContext(Backdrop);
  if (!target) throw new Error('Glass must be inside a GlassBackdrop');
  const sigma = blur * PixelRatio.get();
  const androidRadius = Math.max(0.01, (sigma - 0.5) / 0.57735);
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
      {blur > 0 && (
        <BlurView
          blurTarget={target}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={100}
          blurReductionFactor={400 / androidRadius}
          tint="default"
          style={StyleSheet.absoluteFill}
        />
      )}
      {tint != null && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} />}
      {children}
    </View>
  );
}
