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
/** True turns every pane's live blur off (tint only), to measure what the blur costs on the phone. */
const NoBlur = createContext(false);

/**
 * Everything glass may blur lives inside this. `background` is drawn as a child on purpose: BlurTargetView's own
 * background is not part of what the glass blurs, so without it the screen edges blur in as see-through and grey the
 * glass (found in the blur test).
 */
export function GlassBackdrop({ background, children, glass, noBlur = false }: { background: ColorValue; children: ReactNode; glass: ReactNode; noBlur?: boolean }) {
  const target = useRef<React.ComponentRef<typeof View>>(null);
  return (
    <Backdrop.Provider value={target}>
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: background }]} />
        {children}
      </BlurTargetView>
      <NoBlur.Provider value={noBlur}>{glass}</NoBlur.Provider>
    </Backdrop.Provider>
  );
}

/**
 * Blur strength in dp, the same scale as CSS blur(Npx). Android's blur takes a "radius" (sigma = 0.57735 × radius + 0.5);
 * expo-blur passes intensity / blurReductionFactor and multiplies by 4. The reduction factor sets the strength.
 * Intensity is 1, not 100: on Android expo-blur also lays a white veil over the blur at 44 % × intensity / 100 (its
 * "default" tint), which turned every pane milky grey (found 3 Dec on the home). At 1 the veil is gone and `tint` is
 * the only colour on the glass; the blur itself is unchanged.
 */
export function Glass({ blur = 24, radius = 28, tint, style, children }: { blur?: number; radius?: number; tint?: ColorValue; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const target = useContext(Backdrop);
  const noBlur = useContext(NoBlur);
  if (!target) throw new Error('Glass must be inside a GlassBackdrop');
  if (noBlur) blur = 0;
  const sigma = blur * PixelRatio.get();
  const androidRadius = Math.max(0.01, (sigma - 0.5) / 0.57735);
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
      {blur > 0 && (
        <BlurView
          blurTarget={target}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={1}
          blurReductionFactor={4 / androidRadius}
          tint="default"
          style={StyleSheet.absoluteFill}
        />
      )}
      {tint != null && <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tint }]} />}
      {children}
    </View>
  );
}
