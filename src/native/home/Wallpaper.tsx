// The wallpaper and the brief written on it. Both live inside the screen's blur target, so every glass pane that
// slides over them blurs them for real.
//
// As the widgets come up, the wallpaper sinks back: it shrinks into a card with round corners, drifts up a little,
// darkens and blurs, over a darker, blurred copy of itself. Omar, 3 Dec: "scroll up and that wallpaper blurs and moves
// back a little". Everything moving is transform and opacity (the blur is a fade to a pre-blurred copy), so it costs
// nothing per frame and holds 120 Hz.
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { Glass, GlassBackdrop } from '../ui/Glass';
import type { Sky } from './brief';
import { PUSH, WALLPAPERS } from './look';

const SKIES = Object.keys(WALLPAPERS) as Sky[];

export function Wallpaper({ sky, y, calmEnd, intro, live, liveShown, children }: {
  sky: Sky; y: SharedValue<number>; calmEnd: number; intro: SharedValue<number>;
  /** A live wallpaper (Places) drawn over the stand-in once `liveShown`; it sinks back and blurs the same way. */
  live?: ReactNode; liveShown?: boolean;
  /** Drawn on the picture (the brief), so it sinks back with it. */
  children?: ReactNode;
}) {
  // Sized from the screen, not absoluteFill: inside the blur target an absolute-fill image was drawn at the picture's
  // own size (about four times too big on the S26 Ultra; seen on the phone, 3 Dec).
  const { width, height } = useWindowDimensions();
  const box = { position: 'absolute' as const, left: 0, top: 0, width, height };

  const card = useAnimatedStyle(() => {
    const p = interpolate(y.value, [0, calmEnd], [0, 1], Extrapolation.CLAMP);
    // On open the picture settles from slightly close up; scrolling then pushes it back.
    const s = (1 + (PUSH.scale - 1) * p) * (1 + 0.07 * (1 - intro.value));
    // The corners round off as it leaves the screen's edges (borderRadius is on Reanimated's fast path, like transform).
    return { opacity: intro.value, borderRadius: PUSH.radius * Math.min(1, p * 2.5), transform: [{ translateY: PUSH.lift * p }, { scale: s }] };
  });
  const blur = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, calmEnd * 0.75], [0, 1], Extrapolation.CLAMP) }));
  const dim = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, calmEnd], [0, PUSH.dim], Extrapolation.CLAMP) }));
  const shown = useSharedValue(0);
  useEffect(() => { shown.value = withTiming(liveShown ? 1 : 0, { duration: 900 }); }, [liveShown, shown]);
  const liveIn = useAnimatedStyle(() => ({ opacity: shown.value }));
  const room = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, calmEnd], [0, 0.4], Extrapolation.CLAMP) }));

  return (
    <>
      {/* The room behind the card: the blurred picture, larger, darkening as the card sinks into it. */}
      <Animated.View style={[box, { transform: [{ scale: 1.25 }] }]}>
        {SKIES.map((k) => <SkyLayer key={k} on={k === sky} source={WALLPAPERS[k].blur} box={box} />)}
      </Animated.View>
      <Animated.View pointerEvents="none" style={[box, { backgroundColor: WALLPAPERS[sky].base }, room]} />

      {/* The card the picture becomes as it sinks back. */}
      <Animated.View style={[box, { overflow: 'hidden' }, card]}>
        {SKIES.map((k) => <SkyLayer key={k} on={k === sky} source={WALLPAPERS[k].sharp} box={box} />)}
        <Animated.View style={[box, blur]}>
          {SKIES.map((k) => <SkyLayer key={k} on={k === sky} source={WALLPAPERS[k].blur} box={box} />)}
        </Animated.View>
        {live != null && (
          // A live picture has no blurred copy, so a full-size pane of glass over it fades in instead: one live blur.
          <Animated.View pointerEvents="none" style={[box, liveIn]}>
            <GlassBackdrop background={WALLPAPERS[sky].base} glass={
              <Animated.View pointerEvents="none" style={[box, blur]}><Glass blur={22} radius={0} style={box} /></Animated.View>
            }>
              {live}
            </GlassBackdrop>
          </Animated.View>
        )}
        {children}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: WALLPAPERS[sky].base }, dim]} />
      </Animated.View>
    </>
  );
}

/** One picture, cross-fading when the moment of the day changes. */
function SkyLayer({ source, on, box }: { source: number; on: boolean; box: object }) {
  const o = useSharedValue(on ? 1 : 0);
  useEffect(() => { o.value = withTiming(on ? 1 : 0, { duration: 700 }); }, [on, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.Image source={source} resizeMode="cover" style={[box, style]} />;
}
