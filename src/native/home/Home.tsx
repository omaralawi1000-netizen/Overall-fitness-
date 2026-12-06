// The home as Omar described it on 3 Dec: one scrolling page. The first view is the wallpaper, a short brief of what's
// going on and the next thing to do; scroll and the widgets come up on glass while "that wallpaper blurs and moves back
// a little". Second pass the same day, after "it doesn't look great at all": real glass with live blur and soft
// shadows on every widget, the wallpaper clearly sinking back, Geist type, and motion that runs as one piece with the
// scroll (widgets rise into place as they arrive, the brief recedes with the picture). Two coordinator extras keep
// their switches at the bottom: the brief hands over to a line at the top, and the scroll settles on the calm view or
// the widgets. Not an approved design; the wallpaper is a stand-in. Everything moving is transform and opacity on the
// UI thread, so it holds 120 Hz. Notes: docs/native-app.md.
import { useContext, createContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedReaction, useAnimatedRef, useDerivedValue,
  Easing, Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { scheduleOnRN } from 'react-native-worklets';
import type { Engine } from '../../engine/engine';
import { springs } from '../../motion/tokens';
import { appEngine } from '../data/db';
import { openCoach } from '../coach/open';
import { GlassBackdrop } from '../ui/Glass';
import { Press } from '../ui/Press';
import { exampleMoments, moment, type Moment } from './brief';
import { DATA, F, INK, LIVE_ROOM, WALLPAPERS, type Ink, type Tone } from './look';
import { homeNumbers, type HomeNumbers } from './numbers';
import { Frost, RiseShift, type FrostSource } from './frost';
import { Pane } from './Pane';
import { Places, type PlacesHandle } from './Places';
import { HANDOFF, LiveWallpaper, Wallpaper } from './Wallpaper';

export function Home({ lab }: { lab: ReactNode }) {
  const [e, setE] = useState<Engine | null>(null);
  const [, bump] = useState(0);
  const [showLab, setShowLab] = useState(false);
  const [said, setSaid] = useState('');
  const [shrink, setShrink] = useState(true);
  const [snap, setSnap] = useState(true);
  // Places, his live wallpaper. Off by default until it has been seen running on his phone: the first try crashed the
  // app on open there (3 Dec, 13:19; a WebView inside the blur), which the emulator didn't show.
  const [places, setPlaces] = useState(false);
  useEffect(() => {
    let off = () => {};
    let alive = true;
    appEngine().then(
      (eng) => {
        if (!alive) return;
        setE(eng);
        off = eng.subscribe(() => bump((x) => x + 1));
      },
      () => { if (alive) setSaid("Data couldn't open. Close and reopen the app."); },
    );
    return () => { alive = false; off(); };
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
    [d.real, d.foodEntriesToday, d.kcalLogged, d.kcalLeft, d.kcalGoal, d.protein, d.proteinGoal, d.waterMl, d.waterGoalMl, d.workout?.name, d.trainedToday, d.weighedToday, hour], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // With his data it opens on now; without it, on the example nearest now.
  const [i, setI] = useState(() => (d.real ? 0 : hour < 11 ? 0 : hour < 17 ? 1 : 2));
  useEffect(() => { if (d.real) setI(0); }, [d.real]);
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
      onAction={(w) => {
        if (w === 'Coach') { openCoach(); return; }
        setSaid(`"${w}" isn't built yet — tap Coach below to log or adapt`);
      }}
      onCoach={() => openCoach()}
      onShrink={() => setShrink((x) => !x)} onSnap={() => setSnap((x) => !x)} onLab={() => setShowLab(true)} />
  );
}

function Page({ m, d, said, shrink, snap, places, onPlaces, onNext, onAction, onCoach, onShrink, onSnap, onLab }: {
  m: Moment; d: HomeNumbers; said: string; shrink: boolean; snap: boolean; places: boolean; onPlaces: () => void;
  onNext: () => void; onAction: (w: string) => void; onCoach: () => void; onShrink: () => void; onSnap: () => void; onLab: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const y = useSharedValue(0);
  const intro = useSharedValue(0);
  useEffect(() => { intro.value = withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) }); }, [intro]);
  const onScroll = useAnimatedScrollHandler((ev) => { y.value = ev.contentOffset.y; });
  const scroller = useAnimatedRef<Animated.ScrollView>();
  // Places, the live wallpaper: shown once its picture is lit; its ink decides the text colour while it shows.
  const placesRef = useRef<PlacesHandle>(null);
  const [placesUp, setPlacesUp] = useState(false);
  const [placesFailed, setPlacesFailed] = useState(false);
  const [placesTone, setPlacesTone] = useState<Tone>('light');
  const [placesSnap, setPlacesSnap] = useState<string | null>(null);
  const [tryOpen, setTryOpen] = useState(false);
  const [liveGlass, setLiveGlass] = useState(false);
  const content = useRef<ComponentRef<typeof View>>(null);
  const [stamp, setStamp] = useState(0);
  const live = places && !placesFailed;
  // It shows once its picture is lit and a first still of it has come in for the glass to blur.
  const liveShown = live && placesUp && placesSnap != null;
  useEffect(() => { if (!live) { setPlacesUp(false); setPlacesSnap(null); } }, [live]);
  const tone = liveShown ? placesTone : WALLPAPERS[m.sky].tone;
  const ink = INK[tone];
  const firstView = height - insets.bottom - 196; // the next-thing card sits just below this
  // Where the widgets have fully arrived: the card has scrolled up to just under the line at the top.
  const calmEnd = firstView - (insets.top + 62);
  const briefTop = insets.top + height * 0.13;
  // The live page stops drawing while the widgets cover it (it is hidden past the hand-over) and starts again on the
  // way back.
  const [covered, setCovered] = useState(false);
  useAnimatedReaction(() => y.value >= calmEnd * HANDOFF, (now, before) => { if (now !== before) scheduleOnRN(setCovered, now); }, [calmEnd]);
  useEffect(() => { placesRef.current?.pause(covered); }, [covered, placesUp]);
  // Once the card has sunk into the darker room, the status bar's icons turn light.
  const [sunk, setSunk] = useState(false);
  useAnimatedReaction(() => y.value > calmEnd * 0.5, (now, before) => { if (now !== before) scheduleOnRN(setSunk, now); }, [calmEnd]);
  // The switches are for trying things, not part of the home: hold a finger on the brief to show them.
  const openTry = () => { setTryOpen(true); setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 80); };

  // The frost behind every pane: the same wallpaper, blurred, moving with the real one (frost.tsx).
  const frostPicture = <Wallpaper sky={m.sky} y={y} calmEnd={calmEnd} intro={intro} snap={liveShown ? placesSnap : null} frosted />;
  const scrolled: FrostSource | null = liveGlass ? null : { picture: frostPicture, base: WALLPAPERS[m.sky].base, y, content, stamp };
  const fixed: FrostSource | null = liveGlass ? null : { picture: frostPicture, base: WALLPAPERS[m.sky].base, y, content: null, stamp };
  return (
    <View style={{ flex: 1, backgroundColor: WALLPAPERS[m.sky].base }}>
      <StatusBar style={sunk || tone === 'dark' ? 'light' : 'dark'} />
      <GlassBackdrop background={WALLPAPERS[m.sky].base} glass={
        <>
          {live && (
            <LiveWallpaper y={y} calmEnd={calmEnd} shown={liveShown} snap={placesSnap}
              page={<Places ref={placesRef} onReady={() => setPlacesUp(true)} onTone={setPlacesTone} onSnap={setPlacesSnap} onFail={() => setPlacesFailed(true)} />}>
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: briefTop + height * 0.42, backgroundImage: ink.scrim }} />
              <Brief m={m} ink={ink} y={y} calmEnd={calmEnd} top={briefTop} shrink={shrink} />
            </LiveWallpaper>
          )}
          <Animated.ScrollView ref={scroller} onScroll={onScroll} scrollEventThrottle={1} showsVerticalScrollIndicator={false}
            snapToOffsets={snap ? [0, calmEnd] : undefined} snapToEnd={false} decelerationRate={snap ? 'fast' : 'normal'}
            contentContainerStyle={{ paddingBottom: insets.bottom + 48, minHeight: height + calmEnd }}>
            <Frost.Provider value={scrolled}>
            <View ref={content} onLayout={() => setStamp((x) => x + 1)} style={{ paddingHorizontal: 16 }}>
            {/* The first view. The brief is drawn on the wallpaper; this keeps its space and its tap. */}
            <View style={{ height: firstView }}>
              <Press label="Show another moment of the day. Hold to show the switches." onPress={onNext} onLongPress={openTry}
                style={{ position: 'absolute', top: briefTop - 24, left: 0, right: 0, height: height * 0.34 }}>
                <View style={{ flex: 1 }} />
              </Press>
            </View>
            <View style={{ gap: 14 }}>
              <Rise y={y} at={firstView} intro={intro} order={0}>
                <FadeSwap k={m.next.title + m.next.detail}>
                  <Pane ink={ink} radius={34} pad={22} inner={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 3 }}>
                        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: DATA.next }} />
                        <Text style={[st.kicker, { color: ink.soft }]}>{m.next.label}</Text>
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

              {/* when the next thing is already "Ask Coach", a second Coach card right under it says the same twice */}
              {m.next.action !== 'Coach' && <Rise y={y} at={firstView} intro={intro} order={1}>
                <Press label="Open Coach" onPress={onCoach}>
                  <Pane ink={ink} radius={28} pad={18} inner={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={[st.kicker, { color: ink.soft }]}>Living Coach</Text>
                      <Text style={{ color: ink.ink, fontSize: 18, fontFamily: F.medium, letterSpacing: -0.2 }}>Ask, log, or adapt today&apos;s session</Text>
                    </View>
                    <View style={[st.pill, { backgroundColor: ink.button }]}>
                      <Text style={{ color: ink.buttonInk, fontSize: 15, fontFamily: F.semibold }}>Coach</Text>
                    </View>
                  </Pane>
                </Press>
              </Rise>}

              <Rise y={y} at={firstView} intro={intro} order={2}>
                <Pane ink={ink}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <Text style={[st.label, { color: ink.soft }]}>Food</Text>
                    <Text style={[st.label, { color: ink.soft }]}>
                      {d.foodEntriesToday === 0
                        ? 'Nothing logged yet'
                        : d.kcalGoal != null
                          ? `${d.kcalLogged.toLocaleString('en-GB')} of ${d.kcalGoal.toLocaleString('en-GB')} logged`
                          : `${d.kcalLogged.toLocaleString('en-GB')} kcal logged`}
                    </Text>
                  </View>
                  <Text style={{ color: ink.ink, marginTop: 6 }}>
                    {d.foodEntriesToday > 0 && d.kcalLeft != null ? (
                      <>
                        <Text style={[st.num, { fontSize: 54, letterSpacing: -2 }]}>{d.kcalLeft.toLocaleString('en-GB')}</Text>
                        <Text style={{ fontSize: 17, fontFamily: F.regular, color: ink.soft }}>  kcal left</Text>
                      </>
                    ) : d.kcalGoal != null ? (
                      <>
                        <Text style={[st.num, { fontSize: 54, letterSpacing: -2 }]}>{d.kcalGoal.toLocaleString('en-GB')}</Text>
                        <Text style={{ fontSize: 17, fontFamily: F.regular, color: ink.soft }}>  kcal target</Text>
                      </>
                    ) : (
                      <>
                        <Text style={[st.num, { fontSize: 54, letterSpacing: -2 }]}>{d.kcalLogged.toLocaleString('en-GB')}</Text>
                        <Text style={{ fontSize: 17, fontFamily: F.regular, color: ink.soft }}>  kcal logged</Text>
                      </>
                    )}
                  </Text>
                  <Bar ink={ink} color={DATA.protein} label="Protein" value={d.protein} goal={d.proteinGoal} unit="g" />
                  <Bar ink={ink} color={DATA.water} label="Water" value={d.waterMl / 1000} goal={d.waterGoalMl != null ? d.waterGoalMl / 1000 : null} unit="L" digits={2} />
                </Pane>
              </Rise>

              <Rise y={y} at={firstView} intro={intro} order={3} style={{ flexDirection: 'row', gap: 14 }}>
                <Pane ink={ink} style={{ flex: 1 }} inner={{ justifyContent: 'space-between', minHeight: 112 }}>
                  <View>
                    <Text style={[st.label, { color: ink.soft }]}>{d.workout ? 'Workout' : d.sport ? 'Sport' : 'Training'}</Text>
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: ink.ink, fontSize: 28, fontFamily: F.medium, letterSpacing: -0.6, marginTop: 6 }}>{d.workout?.name ?? d.sport ?? 'Rest'}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      {(d.trainedToday ? ['Done today'] : d.workout ? d.workout.detail.split(' · ') : [d.sport ? 'No gym today' : 'Recovery']).map((t) => (
                        <Text key={t} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[st.small, { color: ink.soft }]}>{t}</Text>
                      ))}
                    </View>
                    {!!d.workout && !d.trainedToday && (
                      <Press label="Start the workout" onPress={() => onAction('Start')} style={[st.play, { backgroundColor: ink.button }]}>
                        <View style={[st.triangle, { borderLeftColor: ink.buttonInk }]} />
                      </Press>
                    )}
                  </View>
                </Pane>
                <Pane ink={ink} style={{ flex: 1 }} inner={{ justifyContent: 'space-between', minHeight: 112 }}>
                  {d.weightKg != null ? (
                    <>
                      <Text style={[st.label, { color: ink.soft }]}>Body</Text>
                      <View>
                        <Text style={{ color: ink.ink }}>
                          <Text style={[st.num, { fontSize: 40, letterSpacing: -1.4 }]}>{d.weightKg.toLocaleString('en-GB')}</Text>
                          <Text style={{ fontSize: 16, fontFamily: F.regular, color: ink.soft }}> kg</Text>
                        </Text>
                        <Text style={[st.small, { color: ink.soft }]}>{d.weighedToday ? 'Weighed in today' : 'Last weigh-in'}</Text>
                      </View>
                    </>
                  ) : (
                    <>
                      <View>
                        <Text style={[st.label, { color: ink.soft }]}>Body</Text>
                        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: ink.ink, fontSize: 28, fontFamily: F.medium, letterSpacing: -0.6, marginTop: 6 }}>Weigh in</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[st.small, { color: ink.soft, flex: 1 }]}>None yet</Text>
                        <Press label="Weigh in" onPress={() => onAction('Weigh in')} style={[st.play, { backgroundColor: ink.button }]}>
                          <Text style={{ color: ink.buttonInk, fontSize: 24, lineHeight: 26, fontFamily: F.light }}>+</Text>
                        </Press>
                      </View>
                    </>
                  )}
                </Pane>
              </Rise>

              {/* Switches for trying the guess, not part of it: they show only after a held finger on the brief. */}
              {tryOpen && (
              <FadeSwap k="try">
                <Pane ink={ink} inner={{ gap: 16 }} style={{ marginTop: 14 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={[st.kicker, { color: ink.soft }]}>Try it with and without</Text>
                    <Press label="Hide the switches" onPress={() => setTryOpen(false)} style={[st.pill, { height: 36, paddingHorizontal: 14, backgroundColor: ink.track }]}>
                      <Text style={{ color: ink.ink, fontSize: 14, fontFamily: F.medium }}>Hide</Text>
                    </Press>
                  </View>
                  <Toggle ink={ink} on={shrink} label="The brief fades back as you scroll (off: it scrolls away)" onPress={onShrink} />
                  <Toggle ink={ink} on={snap} label="The scroll settles on the calm view or the widgets" onPress={onSnap} />
                  {!placesFailed && <Toggle ink={ink} on={places} label="Your Places wallpaper (live) instead of the stand-in" onPress={onPlaces} />}
                  <Toggle ink={ink} on={liveGlass} label="Live blur behind the glass (the old, slower glass), to compare" onPress={() => setLiveGlass((x) => !x)} />
                  {liveShown && (
                    <Press label="Finish a workout: fly to the next place" onPress={() => placesRef.current?.finishWorkout()} style={[st.pill, { alignSelf: 'flex-start', backgroundColor: ink.track }]}>
                      <Text style={{ color: ink.ink, fontSize: 15, fontFamily: F.medium }}>Finish a workout · next place</Text>
                    </Press>
                  )}
                  <Press label="Open the lab: sheet, data check, backups" onPress={onLab} style={[st.pill, { alignSelf: 'flex-start', backgroundColor: ink.track }]}>
                    <Text style={{ color: ink.ink, fontSize: 15, fontFamily: F.medium }}>Lab · sheet, data check, backups</Text>
                  </Press>
                  <Text style={[st.small, { color: ink.soft }]}>
                    {liveShown ? 'Places wallpaper, live.' : 'Stand-in wallpaper.'} {d.real ? 'Your numbers from this phone.' : 'Example numbers until you bring in a backup (Lab).'} Tap the brief for another moment of the day; hold it for these switches.
                  </Text>
                </Pane>
              </FadeSwap>
              )}
            </View>
            </View>
            </Frost.Provider>
          </Animated.ScrollView>
          <Frost.Provider value={fixed}>
            <TopFade y={y} calmEnd={calmEnd} fade={liveShown ? LIVE_ROOM : WALLPAPERS[m.sky].base} />
            <Toast text={said} ink={ink} bottom={insets.bottom + 18} />
          </Frost.Provider>
        </>
      }>
        <Wallpaper sky={m.sky} y={y} calmEnd={calmEnd} intro={intro} snap={liveShown ? placesSnap : null}>
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: briefTop + height * 0.42, backgroundImage: ink.scrim }} />
          <Brief m={m} ink={ink} y={y} calmEnd={calmEnd} top={briefTop} shrink={shrink} />
        </Wallpaper>
      </GlassBackdrop>
    </View>
  );
}

/**
 * The brief, written on the wallpaper. With "fades back" on, it recedes and dissolves as you scroll; with it off it
 * scrolls away like the rest of the page. Nothing repeats it at the top once the widgets are up ("the brief is already
 * there", Omar, 3 Dec).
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
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top, left: 38, right: 38, transformOrigin: 'left top' }, style]}>
      <FadeSwap k={k} delay={40}>
        <Text style={[st.kicker, { color: ink.skySoft, marginBottom: 14 }]}>{m.when}</Text>
      </FadeSwap>
      <FadeSwap k={k} delay={100}>
        <Text style={{ color: ink.sky, fontSize: 48, lineHeight: 52, fontFamily: F.light, letterSpacing: -1.8 }}>{m.title}</Text>
      </FadeSwap>
      <FadeSwap k={k} delay={160}>
        <Text style={{ color: ink.skySoft, fontSize: 18, lineHeight: 26, fontFamily: F.regular, letterSpacing: -0.15, marginTop: 14 }}>{m.body}</Text>
      </FadeSwap>
    </Animated.View>
  );
}

/** Widgets going up under the status bar fade into the room there instead of showing sharp half-cut text. */
function TopFade({ y, calmEnd, fade }: { y: SharedValue<number>; calmEnd: number; fade: string }) {
  const insets = useSafeAreaInsets();
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [calmEnd * 0.5, calmEnd * 0.85], [0, 1], Extrapolation.CLAMP) }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 28, backgroundImage: `linear-gradient(to bottom, ${fade} 40%, ${fade}00)` }, shade]} />;
}

/** How far the widget around it has risen into place, 0 to 1 (Rise), so what is inside can draw in with it. */
const Arrived = createContext<SharedValue<number> | null>(null);

/**
 * Each widget rises into place as it scrolls into view: from a little lower, smaller and fainter to where it rests,
 * tied to the scroll itself (not a timed animation), so it moves exactly with the finger. `at` is where the stack
 * starts on the page. With `intro`, it also rises in when the app opens.
 */
function Rise({ y, at, intro, order = 0, style, children }: { y: SharedValue<number>; at: number; intro?: SharedValue<number>; order?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { height } = useWindowDimensions();
  const top = useSharedValue(1e5);
  const p = useDerivedValue(() => interpolate(y.value + height - top.value, [0, 140], [0, 1], Extrapolation.CLAMP));
  // On open they come in one after another (his Control Center clip), each a little after the one above.
  const o = useDerivedValue(() => (intro ? interpolate(intro.value, [0.1 + order * 0.15, 0.7 + order * 0.15], [0, 1], Extrapolation.CLAMP) : 1));
  const arrived = useDerivedValue(() => p.value * o.value);
  const shift = useDerivedValue(() => (1 - p.value) * 24 + (1 - o.value) * 32);
  const anim = useAnimatedStyle(() => ({
    opacity: p.value * o.value,
    transform: [{ translateY: shift.value }, { scale: 0.985 + 0.015 * p.value }],
  }));
  return (
    <Animated.View style={[style, anim]} onLayout={(ev) => { top.value = at + ev.nativeEvent.layout.y; }}>
      <RiseShift.Provider value={shift}><Arrived.Provider value={arrived}>{children}</Arrived.Provider></RiseShift.Provider>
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

function Bar({ ink, color, label, value, goal, unit, digits = 0 }: { ink: Ink; color: string; label: string; value: number; goal: number | null; unit: string; digits?: number }) {
  const share = goal != null && goal > 0 ? Math.min(1, value / goal) : 0;
  // The fill draws in as the widget arrives (his "stats draw in" clip: data arriving calmly), tied to the scroll.
  const arrived = useContext(Arrived);
  const fill = useAnimatedStyle(() => {
    const a = arrived ? interpolate(arrived.value, [0.4, 1], [0, 1], Extrapolation.CLAMP) : 1;
    return { transform: [{ scaleX: 1 - (1 - a) * (1 - a) }] };
  });
  const f = (v: number) => v.toLocaleString('en-GB', { maximumFractionDigits: digits });
  return (
    <View style={{ marginTop: 16, gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
          <Text style={{ color: ink.ink, fontSize: 15, fontFamily: F.medium }}>{label}</Text>
        </View>
        <Text style={{ color: ink.soft, fontSize: 15, fontFamily: F.regular, fontVariant: ['tabular-nums'] }}>
          {goal != null ? `${f(value)} / ${f(goal)} ${unit}` : `${f(value)} ${unit} logged`}
        </Text>
      </View>
      {goal != null && (
        <View style={{ height: 6, borderRadius: 3, backgroundColor: `${color}33`, overflow: 'hidden' }}>
          <Animated.View style={[{ width: `${share * 100}%`, height: 6, borderRadius: 3, backgroundColor: color, transformOrigin: 'left center' }, fill]} />
        </View>
      )}
    </View>
  );
}

/** New content fades and rises into place on the quick spring when its key changes, after `delay` ms. */
function FadeSwap({ k, delay = 0, children }: { k: string; delay?: number; children: ReactNode }) {
  return <FadeIn key={k} delay={delay}>{children}</FadeIn>;
}
function FadeIn({ delay, children }: { delay: number; children: ReactNode }) {
  const p = useSharedValue(0);
  useEffect(() => { p.value = withDelay(delay, withSpring(1, springs.quick)); }, [p, delay]);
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
  kicker: { fontSize: 14, fontFamily: F.medium, letterSpacing: -0.1 },
  label: { fontSize: 14, fontFamily: F.medium, letterSpacing: -0.1 },
  num: { fontFamily: F.light, fontVariant: ['tabular-nums'] },
  small: { fontSize: 14, lineHeight: 19, fontFamily: F.regular, marginTop: 2 },
  pill: { height: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  action: { height: 50, paddingHorizontal: 22, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  play: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  triangle: { width: 0, height: 0, marginLeft: 4, borderTopWidth: 8, borderBottomWidth: 8, borderLeftWidth: 13, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
});
