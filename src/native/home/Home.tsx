// The home as Omar described it on 3 Dec: one scrolling page. The first view is the wallpaper, a short brief of what's
// going on and the next thing to do; scroll and the widgets come up on glass while "that wallpaper blurs and moves back
// a little". Second pass the same day, after "it doesn't look great at all": real glass with live blur and soft
// shadows on every widget, the wallpaper clearly sinking back, Geist type, and motion that runs as one piece with the
// scroll (widgets rise into place as they arrive, the brief recedes with the picture). Two coordinator extras keep
// their switches at the bottom: the brief hands over to a line at the top, and the scroll settles on the calm view or
// the widgets. Not an approved design; the wallpaper is a stand-in. Everything moving is transform and opacity on the
// UI thread, so it holds 120 Hz. Notes: docs/native-app.md.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing, Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { Engine } from '../../engine/engine';
import { springs } from '../../motion/tokens';
import { appEngine } from '../data/db';
import { Glass, GlassBackdrop } from '../ui/Glass';
import { Press } from '../ui/Press';
import { exampleMoments, moment, type Moment } from './brief';
import { DATA, F, INK, WALLPAPERS, type Ink, type Tone } from './look';
import { homeNumbers, type HomeNumbers } from './numbers';
import { Pane } from './Pane';
import { Places, type PlacesHandle } from './Places';

/** False until Places draws outside every blur and faded layer (see the note in Home). */
const PLACES_SAFE = false;
import { Wallpaper } from './Wallpaper';

export function Home({ lab }: { lab: ReactNode }) {
  const [e, setE] = useState<Engine | null>(null);
  const [, bump] = useState(0);
  const [showLab, setShowLab] = useState(false);
  const [said, setSaid] = useState('');
  const [shrink, setShrink] = useState(true);
  const [snap, setSnap] = useState(true);
  // Places is off until it runs without a live blur over it: on Omar's S26 (Vulkan) a WebView drawn inside a blur
  // target or a faded layer crashes the app's render thread on open (3 Dec, 13:19, three crashes). The emulator draws
  // with OpenGL and didn't show it.
  const [places, setPlaces] = useState(false);
  useEffect(() => {
    let off = () => {};
    void appEngine().then((eng) => { setE(eng); off = eng.subscribe(() => bump((x) => x + 1)); });
    return () => off();
  }, []);
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(''), 2600);
    return () => clearTimeout(t);
  }, [said]);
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
        <StatusBar style="dark" />
        <LabBar onBack={() => setShowLab(false)} />
        {lab}
      </View>
    );
  }
  return (
    <Page m={m} d={m.d} said={said} shrink={shrink} snap={snap} places={places} onPlaces={() => setPlaces((x) => !x)}
      onNext={() => { setI((x) => (x + 1) % moments.length); setSaid(''); }}
      onAction={(w) => setSaid(`"${w}" isn't built yet`)}
      onShrink={() => setShrink((x) => !x)} onSnap={() => setSnap((x) => !x)} onLab={() => setShowLab(true)} />
  );
}

function Page({ m, d, said, shrink, snap, places, onPlaces, onNext, onAction, onShrink, onSnap, onLab }: {
  m: Moment; d: HomeNumbers; said: string; shrink: boolean; snap: boolean; places: boolean; onPlaces: () => void;
  onNext: () => void; onAction: (w: string) => void; onShrink: () => void; onSnap: () => void; onLab: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const y = useSharedValue(0);
  const intro = useSharedValue(0);
  useEffect(() => { intro.value = withTiming(1, { duration: 1100, easing: Easing.out(Easing.cubic) }); }, [intro]);
  const onScroll = useAnimatedScrollHandler((ev) => { y.value = ev.contentOffset.y; });
  // Places, the live wallpaper: shown once its picture is lit; its ink decides the text colour while it shows.
  const placesRef = useRef<PlacesHandle>(null);
  const [placesUp, setPlacesUp] = useState(false);
  const [placesFailed, setPlacesFailed] = useState(false);
  const [placesTone, setPlacesTone] = useState<Tone>('light');
  const live = places && !placesFailed;
  const tone = live && placesUp ? placesTone : WALLPAPERS[m.sky].tone;
  const ink = INK[tone];
  const firstView = height - insets.bottom - 196; // the next-thing card sits just below this
  // Where the widgets have fully arrived: the card has scrolled up to just under the line at the top.
  const calmEnd = firstView - (insets.top + 62);
  const briefTop = insets.top + height * 0.13;

  return (
    <View style={{ flex: 1, backgroundColor: WALLPAPERS[m.sky].base }}>
      <StatusBar style={tone === 'light' ? 'dark' : 'light'} />
      <GlassBackdrop background={WALLPAPERS[m.sky].base} glass={
        <>
          <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={1} showsVerticalScrollIndicator={false}
            snapToOffsets={snap ? [0, calmEnd] : undefined} snapToEnd={false} decelerationRate={snap ? 'fast' : 'normal'}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 48 }}>
            {/* The first view. The brief is drawn on the wallpaper; this keeps its space and its tap. */}
            <View style={{ height: firstView }}>
              <Press label="Show another moment of the day" onPress={onNext}
                style={{ position: 'absolute', top: briefTop - 24, left: 0, right: 0, height: height * 0.34 }}>
                <View style={{ flex: 1 }} />
              </Press>
            </View>
            <View style={{ gap: 14 }}>
              <Rise y={y} at={firstView} intro={intro}>
                <FadeSwap k={m.next.title + m.next.detail}>
                  <Pane ink={ink} radius={34} pad={22} inner={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 3 }}>
                        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: DATA.next }} />
                        <Text style={[st.caps, { color: ink.soft }]}>{m.next.label}</Text>
                      </View>
                      <Text style={{ color: ink.ink, fontSize: 23, fontFamily: F.medium, letterSpacing: -0.4 }}>{m.next.title}</Text>
                      <Text style={{ color: ink.soft, fontSize: 15, lineHeight: 20, fontFamily: F.regular }}>{m.next.detail}</Text>
                    </View>
                    <Press label={m.next.action} onPress={() => onAction(m.next.action)} style={[st.action, { backgroundColor: ink.button }]}>
                      <Text style={{ color: ink.buttonInk, fontSize: 15, fontFamily: F.semibold }}>{m.next.action}</Text>
                    </Press>
                  </Pane>
                </FadeSwap>
              </Rise>

              <Rise y={y} at={firstView}>
                <Pane ink={ink}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <Text style={[st.label, { color: ink.soft }]}>Food</Text>
                    <Text style={[st.label, { color: ink.soft }]}>{d.kcalGoal.toLocaleString('en-GB')} kcal a day</Text>
                  </View>
                  <Text style={{ color: ink.ink, marginTop: 6 }}>
                    <Text style={[st.num, { fontSize: 54, letterSpacing: -2 }]}>{d.kcalLeft.toLocaleString('en-GB')}</Text>
                    <Text style={{ fontSize: 17, fontFamily: F.regular, color: ink.soft }}>  kcal left</Text>
                  </Text>
                  <Bar ink={ink} color={DATA.protein} label="Protein" value={d.protein} goal={d.proteinGoal} unit="g" />
                  <Bar ink={ink} color={DATA.water} label="Water" value={d.waterMl / 1000} goal={d.waterGoalMl / 1000} unit="L" digits={2} />
                </Pane>
              </Rise>

              <Rise y={y} at={firstView} style={{ flexDirection: 'row', gap: 14 }}>
                <Pane ink={ink} style={{ flex: 1 }} inner={{ justifyContent: 'space-between', minHeight: 150 }}>
                  <View>
                    <Text style={[st.label, { color: ink.soft }]}>{d.workout ? 'Workout' : d.sport ? 'Sport' : 'Training'}</Text>
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: ink.ink, fontSize: 28, fontFamily: F.medium, letterSpacing: -0.6, marginTop: 6 }}>{d.workout?.name ?? d.sport ?? 'Rest'}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={[st.small, { color: ink.soft, flex: 1 }]}>{d.trainedToday ? 'Done today' : d.workout?.detail.replace(' · ', '\n') ??(d.sport ? 'No gym today' : 'Recovery')}</Text>
                    {!!d.workout && !d.trainedToday && (
                      <Press label="Start the workout" onPress={() => onAction('Start')} style={[st.play, { backgroundColor: ink.button }]}>
                        <View style={[st.triangle, { borderLeftColor: ink.buttonInk }]} />
                      </Press>
                    )}
                  </View>
                </Pane>
                <Pane ink={ink} style={{ flex: 1 }} inner={{ justifyContent: 'space-between', minHeight: 150 }}>
                  <Text style={[st.label, { color: ink.soft }]}>Body</Text>
                  <View>
                    <Text style={{ color: ink.ink }}>
                      <Text style={[st.num, { fontSize: 40, letterSpacing: -1.4 }]}>{d.weightKg != null ? d.weightKg.toLocaleString('en-GB') : '–'}</Text>
                      {d.weightKg != null && <Text style={{ fontSize: 16, fontFamily: F.regular, color: ink.soft }}> kg</Text>}
                    </Text>
                    <Text style={[st.small, { color: ink.soft }]}>{d.weighedToday ? 'Weighed in today' : 'Last weigh-in'}</Text>
                  </View>
                </Pane>
              </Rise>

              {/* Switches for trying the guess, not part of it. */}
              <Rise y={y} at={firstView} style={{ marginTop: 28 }}>
                <Pane ink={ink} inner={{ gap: 16 }}>
                  <Text style={[st.caps, { color: ink.soft }]}>Try it with and without</Text>
                  <Toggle ink={ink} on={shrink} label="The brief hands over to a line at the top" onPress={onShrink} />
                  <Toggle ink={ink} on={snap} label="The scroll settles on the calm view or the widgets" onPress={onSnap} />
                  {PLACES_SAFE && !placesFailed && <Toggle ink={ink} on={places} label="Your Places wallpaper (live) instead of the stand-in" onPress={onPlaces} />}
                  {live && placesUp && (
                    <Press label="Finish a workout: fly to the next place" onPress={() => placesRef.current?.finishWorkout()} style={[st.pill, { alignSelf: 'flex-start', backgroundColor: ink.track }]}>
                      <Text style={{ color: ink.ink, fontSize: 15, fontFamily: F.medium }}>Finish a workout · next place</Text>
                    </Press>
                  )}
                  <Press label="Open the lab: sheet, data check, backups" onPress={onLab} style={[st.pill, { alignSelf: 'flex-start', backgroundColor: ink.track }]}>
                    <Text style={{ color: ink.ink, fontSize: 15, fontFamily: F.medium }}>Lab · sheet, data check, backups</Text>
                  </Press>
                  <Text style={[st.small, { color: ink.soft }]}>
                    {live && placesUp ? 'Places wallpaper, live.' : 'Stand-in wallpaper.'} {d.real ? 'Your numbers from this phone.' : 'Example numbers until you bring in a backup (Lab).'} Tap the brief for another moment of the day.
                  </Text>
                </Pane>
              </Rise>
            </View>
          </Animated.ScrollView>
          <TopLine m={m} ink={ink} y={y} calmEnd={calmEnd} on={shrink} />
          <Toast text={said} ink={ink} bottom={insets.bottom + 18} />
        </>
      }>
        <Wallpaper sky={m.sky} y={y} calmEnd={calmEnd} intro={intro} liveShown={live && placesUp}
          live={live ? <Places ref={placesRef} onReady={() => setPlacesUp(true)} onTone={setPlacesTone} onFail={() => setPlacesFailed(true)} /> : undefined}>
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: briefTop + height * 0.42, backgroundImage: ink.scrim }} />
          <Brief m={m} ink={ink} y={y} calmEnd={calmEnd} top={briefTop} shrink={shrink} />
        </Wallpaper>
      </GlassBackdrop>
    </View>
  );
}

/**
 * The brief, written on the wallpaper. With "hands over" on, it recedes and dissolves as you scroll while its one-line
 * version arrives at the top; with it off it scrolls away like the rest of the page.
 */
function Brief({ m, ink, y, calmEnd, top, shrink }: { m: Moment; ink: Ink; y: SharedValue<number>; calmEnd: number; top: number; shrink: boolean }) {
  const style = useAnimatedStyle(() => {
    if (!shrink) return { opacity: 1, transform: [{ translateY: -y.value }, { scale: 1 }] };
    const p = interpolate(y.value, [0, calmEnd], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: interpolate(p, [0, 0.5], [1, 0], Extrapolation.CLAMP),
      transform: [{ translateY: -p * 90 }, { scale: 1 - p * 0.08 }],
    };
  });
  const k = m.when + m.title + m.body;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top, left: 26, right: 30, transformOrigin: 'left top' }, style]}>
      <FadeSwap k={k} delay={120}>
        <Text style={[st.caps, { color: ink.skySoft, marginBottom: 16 }]}>{m.when}</Text>
      </FadeSwap>
      <FadeSwap k={k} delay={220}>
        <Text style={{ color: ink.sky, fontSize: 38, lineHeight: 44, fontFamily: F.light, letterSpacing: -1.3 }}>{m.title}</Text>
      </FadeSwap>
      <FadeSwap k={k} delay={320}>
        <Text style={{ color: ink.skySoft, fontSize: 18, lineHeight: 26, fontFamily: F.regular, letterSpacing: -0.15, marginTop: 14 }}>{m.body}</Text>
      </FadeSwap>
    </Animated.View>
  );
}

/** The brief's one-line version, on a strip of glass at the top once the widgets are up. */
function TopLine({ m, ink, y, calmEnd, on }: { m: Moment; ink: Ink; y: SharedValue<number>; calmEnd: number; on: boolean }) {
  const insets = useSafeAreaInsets();
  const style = useAnimatedStyle(() => {
    const p = on ? interpolate(y.value, [calmEnd * 0.5, calmEnd * 0.85], [0, 1], Extrapolation.CLAMP) : 0;
    return { opacity: p, transform: [{ translateY: (1 - p) * -8 }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0 }, style]}>
      <Glass blur={30} radius={0} tint={ink.tint} style={{ paddingTop: insets.top + 8, paddingBottom: 14, paddingHorizontal: 26, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: ink.track }}>
        <Text numberOfLines={1} style={{ color: ink.ink, fontSize: 16, fontFamily: F.medium, letterSpacing: -0.2 }}>{m.short}</Text>
      </Glass>
    </Animated.View>
  );
}

/**
 * Each widget rises into place as it scrolls into view: from a little lower, smaller and fainter to where it rests,
 * tied to the scroll itself (not a timed animation), so it moves exactly with the finger. `at` is where the stack
 * starts on the page. With `intro`, it also rises in when the app opens.
 */
function Rise({ y, at, intro, style, children }: { y: SharedValue<number>; at: number; intro?: SharedValue<number>; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { height } = useWindowDimensions();
  const top = useSharedValue(1e5);
  const anim = useAnimatedStyle(() => {
    const p = interpolate(y.value + height - top.value, [0, 200], [0, 1], Extrapolation.CLAMP);
    const o = intro ? interpolate(intro.value, [0.25, 1], [0, 1], Extrapolation.CLAMP) : 1;
    return {
      opacity: p * o,
      transform: [{ translateY: (1 - p) * 44 + (1 - o) * 60 }, { scale: 0.96 + 0.04 * p }],
    };
  });
  return (
    <Animated.View style={[style, anim]} onLayout={(ev) => { top.value = at + ev.nativeEvent.layout.y; }}>
      {children}
    </Animated.View>
  );
}

/** A short note in a pill of glass above the bottom edge, for buttons that aren't built yet. */
function Toast({ text, ink, bottom }: { text: string; ink: Ink; bottom: number }) {
  if (!text) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom, alignItems: 'center' }}>
      <FadeSwap k={text}>
        <Pane ink={ink} radius={22} pad={0} inner={{ paddingHorizontal: 18, paddingVertical: 11 }}>
          <Text style={{ color: ink.ink, fontSize: 14, fontFamily: F.medium }}>{text}</Text>
        </Pane>
      </FadeSwap>
    </View>
  );
}

function Toggle({ ink, on, label, onPress }: { ink: Ink; on: boolean; label: string; onPress: () => void }) {
  const x = useSharedValue(on ? 1 : 0);
  useEffect(() => { x.value = withSpring(on ? 1 : 0, springs.quick); }, [on, x]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 18 }] }));
  const fill = useAnimatedStyle(() => ({ opacity: x.value }));
  return (
    <Press label={`${label}: ${on ? 'on' : 'off'}`} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ width: 46, height: 28, borderRadius: 14, backgroundColor: ink.track, overflow: 'hidden' }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink.button }, fill]} />
        <Animated.View style={[{ position: 'absolute', top: 3, left: 3, width: 22, height: 22, borderRadius: 11, backgroundColor: on ? ink.buttonInk : '#FFFFFF', boxShadow: '0px 1px 3px rgba(0,0,0,0.25)' }, knob]} />
      </View>
      <Text style={{ color: ink.ink, fontSize: 15, lineHeight: 20, fontFamily: F.regular, flex: 1 }}>{label}</Text>
    </Press>
  );
}

function Bar({ ink, color, label, value, goal, unit, digits = 0 }: { ink: Ink; color: string; label: string; value: number; goal: number; unit: string; digits?: number }) {
  const share = goal > 0 ? Math.min(1, value / goal) : 0;
  const f = (v: number) => v.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (
    <View style={{ marginTop: 16, gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
          <Text style={{ color: ink.ink, fontSize: 15, fontFamily: F.medium }}>{label}</Text>
        </View>
        <Text style={{ color: ink.soft, fontSize: 15, fontFamily: F.regular, fontVariant: ['tabular-nums'] }}>{f(value)} / {f(goal)} {unit}</Text>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: ink.track, overflow: 'hidden' }}>
        <View style={{ width: `${share * 100}%`, height: 6, borderRadius: 3, backgroundColor: color }} />
      </View>
    </View>
  );
}

/** New content fades and rises into place on the calm spring when its key changes, after `delay` ms. */
function FadeSwap({ k, delay = 0, children }: { k: string; delay?: number; children: ReactNode }) {
  return <FadeIn key={k} delay={delay}>{children}</FadeIn>;
}
function FadeIn({ delay, children }: { delay: number; children: ReactNode }) {
  const p = useSharedValue(0);
  useEffect(() => { p.value = withDelay(delay, withSpring(1, springs.calm)); }, [p, delay]);
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * 12 }] }));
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
  caps: { fontSize: 12, fontFamily: F.medium, letterSpacing: 1.1, textTransform: 'uppercase' },
  label: { fontSize: 14, fontFamily: F.medium, letterSpacing: -0.1 },
  num: { fontFamily: F.light, fontVariant: ['tabular-nums'] },
  small: { fontSize: 14, lineHeight: 19, fontFamily: F.regular, marginTop: 2 },
  pill: { height: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  action: { height: 50, paddingHorizontal: 22, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  play: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  triangle: { width: 0, height: 0, marginLeft: 4, borderTopWidth: 8, borderBottomWidth: 8, borderLeftWidth: 13, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
});
