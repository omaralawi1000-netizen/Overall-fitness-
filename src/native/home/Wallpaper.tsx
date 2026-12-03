// The wallpaper and the brief written on it. Both live inside the screen's blur target, so every glass pane that
// slides over them blurs them for real.
//
// As the widgets come up, the wallpaper sinks back: it shrinks into a card with round corners, drifts up a little,
// darkens a touch and blurs part way, over a darker, blurred copy of itself. Omar, 3 Dec: "scroll up and that wallpaper
// blurs and moves back a little". Everything moving is transform and opacity (the blur is a fade to a pre-blurred
// copy), so it costs nothing per frame and holds 120 Hz.
//
// With his live Places wallpaper, the picture here is a recent still of it (`snap`), and the live page itself is drawn
// above, outside the blur target (LiveWallpaper below): on his S26 a WebView drawn into a blur or a faded layer crashes
// the app (3 Dec). The glass blurs the still, which matches what is on screen to within a couple of seconds.
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Sky } from './brief';
import { LIVE_ROOM, PUSH, WALLPAPERS } from './look';

const SKIES = Object.keys(WALLPAPERS) as Sky[];

/** How far into the push-back (0 to 1) the live page hands over to its blurred still. */
export const HANDOFF = 0.3;
/** The blur given to a still of the live page (it is about 540 px wide). */
const SNAP_BLUR = 12;

/** The blur of a still of the live page behind the glass: Android's image blur stops at 25. */
const FROST_SNAP_BLUR = 25;

export function Wallpaper({ sky, y, calmEnd, intro, snap, frosted = false, children }: {
  sky: Sky; y: SharedValue<number>; calmEnd: number; intro: SharedValue<number>;
  /** The copy behind the glass (frost.tsx): the same picture and motion, blurred throughout. */
  frosted?: boolean;
  /** A still of the live wallpaper (a data URI), used instead of the stand-in pictures while it shows. */
  snap?: string | null;
  /** Drawn on the picture (the brief), so it sinks back with it. */
  children?: ReactNode;
}) {
  // Sized from the screen, not absoluteFill: inside the blur target an absolute-fill image was drawn at the picture's
  // own size (about four times too big on the S26 Ultra; seen on the phone, 3 Dec).
  const { width, height } = useWindowDimensions();
  const box = { position: 'absolute' as const, left: 0, top: 0, width, height };
  const live = !!snap;

  const card = useAnimatedStyle(() => {
    const p = interpolate(y.value, [0, calmEnd], [0, 1], Extrapolation.CLAMP);
    // Live, the card holds still until the page has handed over, then makes the whole move in what is left.
    const q = live ? interpolate(p, [HANDOFF, 1], [0, 1], Extrapolation.CLAMP) : p;
    // On open the picture settles from slightly close up; scrolling then pushes it back.
    const s = (1 + (PUSH.scale - 1) * q) * (1 + 0.07 * (1 - intro.value));
    // The corners round off as it leaves the screen's edges (borderRadius is on Reanimated's fast path, like transform).
    return { opacity: intro.value, borderRadius: PUSH.radius * Math.min(1, q * 2.5), transform: [{ translateY: PUSH.lift * q }, { scale: s }] };
  });
  const blur = useAnimatedStyle(() => ({
    opacity: live
      ? interpolate(y.value, [0, calmEnd * HANDOFF], [0, 1], Extrapolation.CLAMP)
      : interpolate(y.value, [0, calmEnd * 0.75], [0, PUSH.blur], Extrapolation.CLAMP),
  }));
  const dim = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, calmEnd], [0, PUSH.dim], Extrapolation.CLAMP) }));
  const room = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, calmEnd], [0, PUSH.room], Extrapolation.CLAMP) }));

  return (
    <>
      {/* The room behind the card: the blurred picture, larger, darkening as the card sinks into it. */}
      <Animated.View style={[box, { transform: [{ scale: 1.25 }] }]}>
        {SKIES.map((k) => <SkyLayer key={k} on={!live && k === sky} source={WALLPAPERS[k].blur} box={box} />)}
        {live && <SnapLayer uri={snap} blur={SNAP_BLUR} box={box} />}
      </Animated.View>
      <Animated.View pointerEvents="none" style={[box, { backgroundColor: live ? LIVE_ROOM : WALLPAPERS[sky].base }, room]} />

      {/* The card the picture becomes as it sinks back. */}
      <Animated.View style={[box, { overflow: 'hidden' }, card]}>
        {frosted ? (
          <>
            {SKIES.map((k) => <SkyLayer key={k} on={!live && k === sky} source={WALLPAPERS[k].blur} box={box} />)}
            {live && <SnapLayer uri={snap} blur={FROST_SNAP_BLUR} box={box} />}
          </>
        ) : (
          <>
            {SKIES.map((k) => <SkyLayer key={k} on={!live && k === sky} source={WALLPAPERS[k].sharp} box={box} />)}
            {live && <SnapLayer uri={snap} box={box} />}
            <Animated.View style={[box, blur]}>
              {SKIES.map((k) => <SkyLayer key={k} on={!live && k === sky} source={WALLPAPERS[k].blur} box={box} />)}
              {live && <SnapLayer uri={snap} blur={SNAP_BLUR} box={box} />}
            </Animated.View>
            {children}
          </>
        )}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: live ? LIVE_ROOM : WALLPAPERS[sky].base }, dim]} />
      </Animated.View>
    </>
  );
}

/**
 * The live page itself, drawn above the blur target and below the glass, with the brief again on top of it. It shows
 * only in the calm view: while the push-back starts it fades into its own blurred still, then steps aside for the card
 * underneath, which is that same still. Nothing above the page is faded, clipped round or blurred, which is what
 * crashed on his phone; it only ever moves in and out of the screen.
 */
export function LiveWallpaper({ y, calmEnd, shown, snap, page, children }: {
  y: SharedValue<number>; calmEnd: number; shown: boolean; snap: string | null; page: ReactNode; children?: ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const box = { position: 'absolute' as const, left: 0, top: 0, width, height };
  const on = useSharedValue(shown ? 1 : 0);
  useEffect(() => { on.value = shown ? 1 : 0; }, [shown, on]);
  const out = useAnimatedStyle(() => ({
    transform: [{ translateX: on.value === 1 && y.value < calmEnd * HANDOFF ? 0 : width * 2 }],
  }));
  const blurIn = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, calmEnd * HANDOFF], [0, 1], Extrapolation.CLAMP) }));
  return (
    <Animated.View pointerEvents="none" style={[box, out]}>
      {page}
      {snap != null && (
        <Animated.View style={[box, blurIn]}><SnapLayer uri={snap} blur={SNAP_BLUR} box={box} /></Animated.View>
      )}
      {children}
    </Animated.View>
  );
}

/** One picture, cross-fading when the moment of the day changes. */
// A picture that has faded out is taken off the screen, so the blur target only ever draws the one in use (each
// full-screen picture is drawn again by every pane's blur, every frame).
function SkyLayer({ source, on, box }: { source: number; on: boolean; box: object }) {
  const [mounted, setMounted] = useState(on);
  const o = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    if (on) setMounted(true);
    o.value = withTiming(on ? 1 : 0, { duration: 700 }, (done) => { 'worklet'; if (done && !on) scheduleOnRN(setMounted, false); });
  }, [on, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return mounted ? <Animated.Image source={source} resizeMode="cover" style={[box, style]} /> : null;
}

/** A still of the live page; each new one fades in over the last, so a refresh is never seen as a jump. */
function SnapLayer({ uri, blur, box }: { uri: string | null | undefined; blur?: number; box: object }) {
  const [shots, setShots] = useState<string[]>(uri ? [uri] : []);
  useEffect(() => { if (uri) setShots((s) => (s[s.length - 1] === uri ? s : [...s.slice(-1), uri])); }, [uri]);
  return <>{shots.map((u) => <SnapImage key={u.slice(-48)} uri={u} blur={blur} box={box} />)}</>;
}
function SnapImage({ uri, blur, box }: { uri: string; blur?: number; box: object }) {
  const o = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.Image source={{ uri }} blurRadius={blur} resizeMode="cover" fadeDuration={0} style={[box, style]}
      onLoad={() => { o.value = withTiming(1, { duration: 600 }); }} />
  );
}
