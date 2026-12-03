// ROUGH GUESS, NOT A DESIGN. The home as Omar described it on 3 Dec: one scrolling page. The first view is the
// wallpaper, a short brief of what's going on and the next thing to do; scroll and the widgets come up while "that
// wallpaper blurs and moves back a little". Two extras from the coordinator, each with a switch at the bottom of the
// page so he can feel with and without: the brief shrinks into a line at the top, and the scroll settles on either the
// calm view or the widgets. The wallpaper is a stand-in until his own is ready. Tap the brief for another moment of
// the day. Everything moving is transform and opacity on the UI thread, so it holds 120 Hz. Notes: docs/native-app.md.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Engine } from '../../engine/engine';
import { springs } from '../../motion/tokens';
import { appEngine } from '../data/db';
import { Glass, GlassBackdrop } from '../ui/Glass';
import { Press } from '../ui/Press';
import { exampleMoments, moment, type Moment, type Sky } from './brief';
import { homeNumbers, type HomeNumbers } from './numbers';

const SKIES: Record<Sky, { sharp: number; blur: number; base: string }> = {
  morning: { sharp: require('../assets/sky-morning.jpg'), blur: require('../assets/sky-morning-blur.jpg'), base: '#B9B5D3' },
  day: { sharp: require('../assets/sky-day.jpg'), blur: require('../assets/sky-day-blur.jpg'), base: '#9DBBE0' },
  evening: { sharp: require('../assets/sky-evening.jpg'), blur: require('../assets/sky-evening-blur.jpg'), base: '#3E3768' },
};
// Samsung's system font has no light weight for fontWeight 300; Android's light family does.
const LIGHT = Platform.OS === 'android' ? 'sans-serif-light' : undefined;

/** Text over the sky follows the sky; text on the widgets is always dark on light glass. */
const skyInk = (sky: Sky) => (sky === 'evening' ? { ink: '#FFFFFF', soft: 'rgba(255,255,255,0.75)' } : { ink: '#1B2236', soft: 'rgba(27,34,54,0.65)' });
const W = { ink: '#1B2236', soft: 'rgba(27,34,54,0.62)', tint: 'rgba(255,255,255,0.55)', glassTint: 'rgba(255,255,255,0.42)', button: '#1B2236' };

export function Home({ lab }: { lab: ReactNode }) {
  const [e, setE] = useState<Engine | null>(null);
  const [, bump] = useState(0);
  const [showLab, setShowLab] = useState(false);
  const [said, setSaid] = useState('');
  const [shrink, setShrink] = useState(true);
  const [snap, setSnap] = useState(true);
  useEffect(() => {
    let off = () => {};
    void appEngine().then((eng) => { setE(eng); off = eng.subscribe(() => bump((x) => x + 1)); });
    return () => off();
  }, []);
  const d = homeNumbers(e);
  const hour = new Date().getHours();
  const moments = useMemo<Moment[]>(
    () => (d.real ? [moment({ d, hour, when: `Now · ${d.dateLine}` }), ...exampleMoments(d)] : exampleMoments(d)),
    [d.real, d.kcalLeft, d.protein, d.waterMl, d.workout?.name, d.trainedToday, d.weighedToday, hour], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [i, setI] = useState(() => (hour < 11 ? 0 : hour < 17 ? 1 : 2)); // without his data, the example nearest now
  const m = moments[i % moments.length];

  if (showLab) {
    return (
      <View style={{ flex: 1, backgroundColor: '#E6E6E6' }}>
        <LabBar onBack={() => setShowLab(false)} />
        {lab}
      </View>
    );
  }
  return (
    <Page m={m} d={d} said={said} shrink={shrink} snap={snap}
      onNext={() => { setI((x) => (x + 1) % moments.length); setSaid(''); }}
      onAction={(w) => setSaid(`"${w}" isn't built yet. This home is a rough guess.`)}
      onShrink={() => setShrink((x) => !x)} onSnap={() => setSnap((x) => !x)} onLab={() => setShowLab(true)} />
  );
}

function Page({ m, d, said, shrink, snap, onNext, onAction, onShrink, onSnap, onLab }: {
  m: Moment; d: HomeNumbers; said: string; shrink: boolean; snap: boolean;
  onNext: () => void; onAction: (w: string) => void; onShrink: () => void; onSnap: () => void; onLab: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const y = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((ev) => { y.value = ev.contentOffset.y; });
  const c = skyInk(m.sky);
  const firstView = height - insets.bottom - 200; // the next-thing card sits just below this
  // Where the widgets have fully arrived: the card has scrolled up to just under the line at the top.
  const calmEnd = firstView - (insets.top + 64);
  const briefTop = insets.top + height * 0.14;

  return (
    <View style={{ flex: 1, backgroundColor: SKIES[m.sky].base }}>
      <GlassBackdrop background={SKIES[m.sky].base} glass={
        <>
          <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={1} showsVerticalScrollIndicator={false}
            snapToOffsets={snap ? [0, calmEnd] : undefined} snapToEnd={false} decelerationRate={snap ? 'fast' : 'normal'}
            contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 40 }}>
            {/* The first view. The brief is drawn above the page so it can shrink; this keeps its space and its tap. */}
            <View style={{ height: firstView, paddingTop: insets.top + 10, paddingHorizontal: 8 }}>
              <Text style={{ color: c.soft, fontSize: 12 }}>Rough guess · stand-in wallpaper · tap the text</Text>
              <Press label="Show another moment of the day" onPress={onNext}
                style={{ position: 'absolute', top: briefTop - 20, left: 0, right: 0, height: height * 0.36 }}>
                <View style={{ flex: 1 }} />
              </Press>
            </View>
            <View style={{ gap: 12 }}>
              {!!said && <Text style={{ color: c.soft, fontSize: 13, textAlign: 'center' }}>{said}</Text>}
              <FadeSwap k={m.next.title + m.next.detail}>
                <Glass tint={W.glassTint} radius={32} style={{ padding: 22, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={{ color: W.soft, fontSize: 13 }}>{m.next.label}</Text>
                    <Text style={{ color: W.ink, fontSize: 22, fontWeight: '600' }}>{m.next.title}</Text>
                    <Text style={{ color: W.soft, fontSize: 15 }}>{m.next.detail}</Text>
                  </View>
                  <Press label={m.next.action} onPress={() => onAction(m.next.action)} style={st.action}>
                    <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600' }}>{m.next.action}</Text>
                  </Press>
                </Glass>
              </FadeSwap>

              {/* The widgets. The wallpaper is blurred by the time they arrive, so frosted white reads as glass. */}
              <Widget>
                <Text style={st.label}>Food</Text>
                <Text style={{ color: W.ink, fontSize: 44, fontFamily: LIGHT, letterSpacing: -1 }}>{d.kcalLeft.toLocaleString('en-GB')}<Text style={{ fontSize: 17, color: W.soft }}> kcal left of {d.kcalGoal.toLocaleString('en-GB')}</Text></Text>
                <Bar label="Protein" value={d.protein} goal={d.proteinGoal} unit="g" />
                <Bar label="Water" value={d.waterMl / 1000} goal={d.waterGoalMl / 1000} unit="l" />
              </Widget>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Widget style={{ flex: 1 }}>
                  <Text style={st.label}>{d.workout ? 'Workout' : d.sport ? 'Sport' : 'Training'}</Text>
                  <Text style={st.big}>{d.workout?.name ?? d.sport ?? 'Rest day'}</Text>
                  <Text style={st.small}>{d.trainedToday ? 'Done today' : d.workout?.detail ?? (d.sport ? 'No gym today' : 'Recovery')}</Text>
                </Widget>
                <Widget style={{ flex: 1 }}>
                  <Text style={st.label}>Body</Text>
                  <Text style={st.big}>{d.weightKg != null ? `${d.weightKg.toLocaleString('en-GB')} kg` : '–'}</Text>
                  <Text style={st.small}>{d.weighedToday ? 'Weighed in today' : 'Last weigh-in'}</Text>
                </Widget>
              </View>
              <Text style={{ color: W.soft, fontSize: 12, marginTop: 4 }}>{d.real ? 'Your numbers from this phone.' : 'Example numbers until you bring in a backup (Lab, below).'}</Text>

              {/* Switches for trying the guess, not part of it. */}
              <Widget style={{ gap: 14, marginTop: 24 }}>
                <Text style={st.label}>Try it with and without</Text>
                <Toggle on={shrink} label="The brief shrinks into a line at the top" onPress={onShrink} />
                <Toggle on={snap} label="The scroll settles on the calm view or the widgets" onPress={onSnap} />
                <Press label="Open the lab: sheet, data check, backups" onPress={onLab} style={[st.pill, { alignSelf: 'flex-start', backgroundColor: 'rgba(27,34,54,0.08)' }]}>
                  <Text style={{ color: W.ink, fontSize: 15, fontWeight: '600' }}>Lab · sheet, data check, backups</Text>
                </Press>
              </Widget>
            </View>
          </Animated.ScrollView>
          <Brief m={m} y={y} calmEnd={calmEnd} top={briefTop} shrink={shrink} />
        </>
      }>
        <Wallpaper sky={m.sky} y={y} calmEnd={calmEnd} />
      </GlassBackdrop>
    </View>
  );
}

/**
 * The wallpaper sinks back (shrinks a little and drifts up slower than the page) and blurs as the widgets arrive.
 * The blur is a fade to a pre-blurred copy, so nothing is blurred per frame.
 */
function Wallpaper({ sky, y, calmEnd }: { sky: Sky; y: SharedValue<number>; calmEnd: number }) {
  // Sized from the screen, not absoluteFill: inside the blur target an absolute-fill image was drawn at the picture's
  // own size (about four times too big on the S26 Ultra; seen on the phone, 3 Dec).
  const { width, height } = useWindowDimensions();
  const box = { position: 'absolute' as const, left: 0, top: 0, width, height };
  const back = useAnimatedStyle(() => {
    const p = interpolate(y.value, [0, calmEnd], [0, 1], Extrapolation.CLAMP);
    return { transform: [{ translateY: -p * 40 }, { scale: 1.08 - p * 0.06 }] };
  });
  const blur = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, calmEnd * 0.7], [0, 1], Extrapolation.CLAMP) }));
  const dim = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, calmEnd], [0, 0.12], Extrapolation.CLAMP) }));
  return (
    <>
      <Animated.View style={[box, back]}>
        {(Object.keys(SKIES) as Sky[]).map((k) => <SkyLayer key={k} on={k === sky} source={SKIES[k].sharp} box={box} />)}
        <Animated.View style={[box, blur]}>
          {(Object.keys(SKIES) as Sky[]).map((k) => <SkyLayer key={k} on={k === sky} source={SKIES[k].blur} box={box} />)}
        </Animated.View>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[box, { backgroundColor: '#0E1226' }, dim]} />
    </>
  );
}
function SkyLayer({ source, on, box }: { source: number; on: boolean; box: object }) {
  const o = useSharedValue(on ? 1 : 0);
  useEffect(() => { o.value = withTiming(on ? 1 : 0, { duration: 600 }); }, [on, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.Image source={source} resizeMode="cover" style={[box, style]} />;
}

/**
 * The brief floats above the page. With "shrink" on it glides up and shrinks as you scroll, handing over to a one-line
 * version on a strip of glass at the top. With it off it scrolls away like the rest of the page.
 */
function Brief({ m, y, calmEnd, top, shrink }: { m: Moment; y: SharedValue<number>; calmEnd: number; top: number; shrink: boolean }) {
  const insets = useSafeAreaInsets();
  const c = skyInk(m.sky);
  const lineTop = insets.top + 6;
  const big = useAnimatedStyle(() => {
    if (!shrink) return { opacity: 1, transform: [{ translateY: -y.value }, { scale: 1 }] };
    const p = interpolate(y.value, [0, calmEnd], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: interpolate(p, [0, 0.5, 0.78], [1, 1, 0], Extrapolation.CLAMP),
      transform: [{ translateY: -p * (top - lineTop) }, { scale: 1 - p * 0.45 }],
    };
  });
  const line = useAnimatedStyle(() => {
    const p = shrink ? interpolate(y.value, [calmEnd * 0.6, calmEnd * 0.9], [0, 1], Extrapolation.CLAMP) : 0;
    return { opacity: p };
  });
  return (
    <>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top, left: 22, right: 22, transformOrigin: 'left top' }, big]}>
        <FadeSwap k={m.when + m.brief}>
          <Text style={{ color: c.soft, fontSize: 15, marginBottom: 14 }}>{m.when}</Text>
          <Text style={{ color: c.ink, fontSize: 28, lineHeight: 38, fontFamily: LIGHT, letterSpacing: -0.2 }}>{m.brief}</Text>
        </FadeSwap>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0 }, line]}>
        <Glass tint={W.glassTint} radius={0} style={{ paddingTop: insets.top + 6, paddingBottom: 14, paddingHorizontal: 22 }}>
          <Text numberOfLines={1} style={{ color: W.ink, fontSize: 16, fontWeight: '500' }}>{m.short}</Text>
        </Glass>
      </Animated.View>
    </>
  );
}

function Widget({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[{ backgroundColor: W.tint, borderRadius: 28, padding: 20, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.7)' }, style]}>{children}</View>;
}

function Toggle({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  return (
    <Press label={`${label}: ${on ? 'on' : 'off'}`} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: 46, height: 28, borderRadius: 14, padding: 3, backgroundColor: on ? W.button : 'rgba(27,34,54,0.18)', alignItems: on ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' }} />
      </View>
      <Text style={{ color: W.ink, fontSize: 15, flex: 1 }}>{label}</Text>
    </Press>
  );
}

function Bar({ label, value, goal, unit }: { label: string; value: number; goal: number; unit: string }) {
  const share = goal > 0 ? Math.min(1, value / goal) : 0;
  const f = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: 2 });
  return (
    <View style={{ marginTop: 14, gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: W.ink, fontSize: 15 }}>{label}</Text>
        <Text style={{ color: W.soft, fontSize: 15 }}>{f(value)} of {f(goal)} {unit}</Text>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(27,34,54,0.1)', overflow: 'hidden' }}>
        <View style={{ width: `${share * 100}%`, height: 6, borderRadius: 3, backgroundColor: W.ink, opacity: 0.75 }} />
      </View>
    </View>
  );
}

/** New content fades and rises 8 px into place on the calm spring when its key changes. */
function FadeSwap({ k, children }: { k: string; children: ReactNode }) {
  return <FadeIn key={k}>{children}</FadeIn>;
}
function FadeIn({ children }: { children: ReactNode }) {
  const p = useSharedValue(0);
  useEffect(() => { p.value = withSpring(1, springs.calm); }, [p]);
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * 8 }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

function LabBar({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Press label="Back to the home" onPress={onBack} style={[st.pill, { backgroundColor: '#1A1A1A' }]}>
        <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '600' }}>Back</Text>
      </Press>
      <Text style={{ color: '#6B6B6B', fontSize: 13 }}>Lab · placeholder, not a design</Text>
    </View>
  );
}

const st = StyleSheet.create({
  label: { color: W.soft, fontSize: 13 },
  big: { color: W.ink, fontSize: 24, fontWeight: '500', marginTop: 2 },
  small: { color: W.soft, fontSize: 14, marginTop: 2 },
  pill: { height: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  action: { height: 48, paddingHorizontal: 22, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: W.button },
});
