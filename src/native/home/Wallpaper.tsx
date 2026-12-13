// The wallpaper and the brief written on it. Both live inside the screen's blur target, so every glass pane that
// slides over them blurs them for real.
//
// As the widgets come up, the wallpaper moves back: it rests a little zoomed in and zooms out to fill the screen,
// darkening a touch and blurring part way. Omar, 3 Dec: "scroll up and that wallpaper blurs and moves back a little",
// then in the evening: "the wallpaper should always be a little zoomed in so when I scroll up it zooms a little out".
// Everything moving is transform and opacity (the blur is a fade to a pre-blurred copy), so it costs little per frame.
//
// With his live Places wallpaper, the picture here is a recent still of it (`snap`), and the live page itself is drawn
// above, outside the blur target (LiveWallpaper below): on his S26 a WebView drawn into a blur or a faded layer crashes
// the app (3 Dec). The glass blurs the still, which matches what is on screen to within a couple of seconds.
import { useEffect, useState, type ReactNode } from 'react';
import { Image, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { Sky } from './brief';
import { LIVE_ROOM, PUSH, WALLPAPERS } from './look';

const SKIES = Object.keys(WALLPAPERS) as Sky[];

/** How far into the push-back (0 to 1) the live page hands over to its blurred still. */
export const HANDOFF = 0.3;
/** The blur given to a still of the live page (it is about 540 px wide). */
const SNAP_BLUR = 12;
/** How much of that blur the live picture takes on behind the widgets: part way, so the field and sky keep their shape
 * (fully blurred it became one flat navy-grey on his phone, 3 Dec, and the glass read as grey boxes). */
const LIVE_BLUR = 0.5;

/** The blur of a still of the live page behind the glass (25 turned it into a flat grey slab on his phone, 3 Dec). */
const FROST_SNAP_BLUR = 16;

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
    // Live, the picture holds still until the page has handed over, then makes the whole move in what is left.
    const q = live ? interpolate(p, [HANDOFF, 1], [0, 1], Extrapolation.CLAMP) : p;
    // It rests a little zoomed in and zooms out as you scroll up; on open it settles from slightly closer still.
    const s = (PUSH.zoom + (1 - PUSH.zoom) * q) * (1 + 0.04 * (1 - intro.value));
    return { opacity: intro.value, transform: [{ scale: s }] };
  });
  const blur = useAnimatedStyle(() => ({
    opacity: live
      ? interpolate(y.value, [0, calmEnd * HANDOFF], [0, LIVE_BLUR], Extrapolation.CLAMP)
      : interpolate(y.value, [0, calmEnd * 0.75], [0, PUSH.blur], Extrapolation.CLAMP),
  }));
  const dim = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, calmEnd], [0, PUSH.dim], Extrapolation.CLAMP) }));

  return (
    <>
      <Animated.View style={[box, card]}>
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
          </>
        )}
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: live ? LIVE_ROOM : WALLPAPERS[sky].base }, dim]} />
      </Animated.View>
      {/* The brief and its shade stay put: only the picture zooms. */}
      {!frosted && children}
    </>
  );
}

/**
 * The live page itself, drawn above the blur target and below the glass, with the brief again on top of it. It shows
 * only in the calm view: while the push-back starts it fades into its own blurred still, then steps aside for the card
 * underneath, which is that same still. Nothing above the page is faded, clipped round or blurred, which is what
 * crashed on his phone; it only ever moves in and out of the screen.
 */
export function LiveWallpaper({ y, calmEnd, shown, snap, page, veil, place, onVeilGone, children }: {
  y: SharedValue<number>; calmEnd: number; shown: boolean; snap: string | null; page: ReactNode;
  /** While moving to another place: a still of the place being left, laid over the page, which fades away once the new
   * place is on screen (`place` changes), so the change is a soft cross-fade instead of a cut. The page itself is never
   * faded (that is what crashed). */
  veil?: string | null; place?: string | null; onVeilGone?: () => void;
  children?: ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const box = { position: 'absolute' as const, left: 0, top: 0, width, height };
  // The page itself rests zoomed in like the picture under it (Places.tsx scales its stage by PUSH.zoom).
  const on = useSharedValue(shown ? 1 : 0);
  useEffect(() => { on.value = shown ? 1 : 0; }, [shown, on]);
  const out = useAnimatedStyle(() => ({
    transform: [{ translateX: on.value === 1 && y.value < calmEnd * HANDOFF ? 0 : width * 2 }],
  }));
  const blurIn = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, calmEnd * HANDOFF], [0, LIVE_BLUR], Extrapolation.CLAMP) }));
  return (
    <Animated.View pointerEvents="none" style={[box, out]}>
      {page}
      {veil != null && <Veil key={veil.slice(-48)} uri={veil} place={place ?? null} box={box} onGone={onVeilGone} />}
      {snap != null && (
        <Animated.View style={[box, blurIn, { transform: [{ scale: PUSH.zoom }] }]}><SnapLayer uri={snap} blur={SNAP_BLUR} box={box} /></Animated.View>
      )}
      {children}
    </Animated.View>
  );
}

// Pictures are never animated themselves: the fade is on a view around a plain Image. With Reanimated's
// ANDROID_SYNCHRONOUSLY_UPDATE_UI_PROPS on, an animated Image's props are written on the main thread, Fresco answers with an
// image event, Reanimated takes that event inside its own write and waits on itself: the app froze and Android closed it
// (two ANRs on the OnePlus, 13 Dec, stacks: performNonLayoutOperations > ReactImageManager > onEventDispatch).
// The Image fills its view by percentage, never absoluteFill, which draws a bundled picture at its own size (3 Dec).
const FILL = { width: '100%', height: '100%' } as const;
function Veil({ uri, place, box, onGone }: { uri: string; place: string | null; box: object; onGone?: () => void }) {
  const [from] = useState(place);
  const o = useSharedValue(1);
  const done = () => onGone?.();
  useEffect(() => {
    // Lift once the new place is drawn, or after a few seconds whatever happens (a place still loading, a failed step).
    const lift = () => { o.value = withTiming(0, { duration: 450 }, (ok) => { 'worklet'; if (ok) scheduleOnRN(done); }); };
    if (place !== from) { lift(); return; }
    const t = setTimeout(lift, 6000);
    return () => clearTimeout(t);
  }, [place]); // eslint-disable-line react-hooks/exhaustive-deps
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[box, { transform: [{ scale: PUSH.zoom }] }, style]}><Image source={{ uri }} resizeMode="cover" fadeDuration={0} style={FILL} /></Animated.View>;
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
  return mounted ? <Animated.View style={[box, style]}><Image source={source} resizeMode="cover" style={FILL} /></Animated.View> : null;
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
    <Animated.View style={[box, style]}>
      <Image source={{ uri }} blurRadius={blur} resizeMode="cover" fadeDuration={0} style={FILL}
        onLoad={() => { o.value = withTiming(1, { duration: 600 }); }} />
    </Animated.View>
  );
}
