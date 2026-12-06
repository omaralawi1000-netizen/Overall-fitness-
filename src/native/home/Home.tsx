// The home as Omar described it on 3 Dec: one scrolling page. The first view is his wallpaper, a short brief of what's
// going on and the next thing to do; scroll and the widgets rise into place on frosted glass while the wallpaper
// "blurs and moves back a little". Redesigned on 6 Dec from his "just do it the way you think would be beautiful":
// white frost with a lit rim and a deep soft shadow, one radius and padding for every widget, one big thin number per
// widget, colour only in the data (look.ts), and the data drawing itself in as its widget arrives (widgets.tsx): digits
// roll, levels fill, the water rises and sloshes, the weight line draws. Room is kept at the bottom for the app's tab
// bar. Everything moving is transform and opacity on the UI thread (the water and the line are Skia). Not approved
// until he says so. Notes: docs/native-app.md.
import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, scrollTo, useAnimatedReaction, useAnimatedRef, useDerivedValue,
  Easing, Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { scheduleOnRN } from 'react-native-worklets';
import type { Engine } from '../../engine/engine';
import { appleSpring } from '../../motion/physics';
import { springs } from '../../motion/tokens';
import { appEngine } from '../data/db';
import { GlassBackdrop } from '../ui/Glass';
import { Press } from '../ui/Press';
import { exampleMoments, moment, type Moment } from './brief';
import { DATA, F, INK, LIVE_TOP, SIZE, WALLPAPERS, type Ink, type Part, type Tone } from './look';
import { homeNumbers, type HomeNumbers } from './numbers';
import { Arrived, Frost, RiseShift, type FrostSource } from './frost';
import { Chip, Header, Level, PlayGlyph, PlusGlyph, Roll, Trend, WaterFill, WeekStrip, fmt, waterLevel } from './widgets';
import { Pane } from './Pane';
import { Places, type PlacesHandle } from './Places';
import { HANDOFF, LiveWallpaper, Wallpaper } from './Wallpaper';

/** The glide when the scroll stops halfway: Apple's no-bounce spring, a little calmer than the default. */
const SETTLE = appleSpring(0.5, 0);
/** Room kept at the bottom for the app's tab bar (62 tall, 10 above the phone's own bottom edge) and a gap above it. */
export const TAB_ROOM = 86;
/** The next-thing card's height (two lines of detail fit), so the first view always ends at the same place. */
const NEXT_H = 96;
/** The square-ish widgets in the row of two. */
const TILE_H = 156;
/** Which part of the day the next thing belongs to, for its colour. */
const NEXT_PART: Record<string, Part> = { 'Log food': 'food', Start: 'train', 'Weigh in': 'body', 'Add water': 'water' };
const litres = (ml: number) => (ml / 1000).toLocaleString('en-GB', { maximumFractionDigits: 2 });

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
    () => (d.real ? [moment({ d, hour, when: d.dateLine }), ...exampleMoments(d)] : exampleMoments(d)),
    [d.real, d.kcalLeft, d.protein, d.waterMl, d.workout?.name, d.trainedToday, d.weighedToday, hour], // eslint-disable-line react-hooks/exhaustive-deps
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
      onAction={(w) => setSaid(`"${w}" isn't built yet`)}
      onShrink={() => setShrink((x) => !x)} onSnap={() => setSnap((x) => !x)} onLab={() => setShowLab(true)} />
  );
}

function Page({ m, d, said, shrink, snap, places, onPlaces, onNext, onAction, onShrink, onSnap, onLab }: {
  m: Moment; d: HomeNumbers; said: string; shrink: boolean; snap: boolean; places: boolean; onPlaces: () => void;
  onNext: () => void; onAction: (w: string) => void; onShrink: () => void; onSnap: () => void; onLab: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const y = useSharedValue(0);
  const intro = useSharedValue(0);
  useEffect(() => { intro.value = withTiming(1, { duration: 650, easing: Easing.out(Easing.cubic) }); }, [intro]);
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
  // The next-thing card sits just below this, right above the room for the tab bar.
  const firstView = height - insets.bottom - TAB_ROOM - NEXT_H;
  // Where the widgets have fully arrived: the card has scrolled up to a little under the clock.
  const calmEnd = firstView - (insets.top + 40);
  const tileW = (width - SIZE.side * 2 - SIZE.gap) / 2;
  const trendW = width - SIZE.side * 2 - SIZE.pad * 2 - 150;
  const nextPart = NEXT_PART[m.next.action] ?? 'food';
  const waterShare = d.waterGoalMl > 0 ? d.waterMl / d.waterGoalMl : 0;
  // Text in the water widget turns white where the water stands above it (its bottom edge, from the widget's top).
  const wet = (bottom: number) => TILE_H * (1 - waterLevel(waterShare)) < bottom - 10;
  // The scroll is the phone's own: it follows the finger and keeps its speed when let go. Only when it comes to rest
  // between the calm view and the widgets does it glide on, on a soft spring, the way it was heading. Before 6 Dec it
  // was forced onto two stops with fast deceleration, which Omar called "very stiff, and it snaps into place".
  const glide = useSharedValue(0);
  const gliding = useSharedValue(false);
  const heading = useSharedValue(1);
  const settle = (from: number) => {
    'worklet';
    if (!snap || from <= 2 || from >= calmEnd - 2) return;
    const to = heading.value > 0 ? (from > calmEnd * 0.2 ? calmEnd : 0) : (from < calmEnd * 0.8 ? 0 : calmEnd);
    gliding.value = true;
    glide.value = from;
    glide.value = withSpring(to, SETTLE, (done) => { if (done) gliding.value = false; });
  };
  useAnimatedReaction(() => glide.value, (v) => { if (gliding.value) scrollTo(scroller, 0, v, false); });
  const onScroll = useAnimatedScrollHandler({
    onScroll: (ev) => {
      const dy = ev.contentOffset.y - y.value;
      if (!gliding.value && Math.abs(dy) > 0.5) heading.value = dy > 0 ? 1 : -1;
      y.value = ev.contentOffset.y;
    },
    onBeginDrag: () => { cancelAnimation(glide); gliding.value = false; },
    onEndDrag: (ev) => { if (Math.abs(ev.velocity?.y ?? 0) < 0.05) settle(ev.contentOffset.y); },
    onMomentumEnd: (ev) => { if (!gliding.value) settle(ev.contentOffset.y); },
  }, [snap, calmEnd]);
  const briefTop = insets.top + height * 0.13;
  // The live page stops drawing while the widgets cover it (it is hidden past the hand-over) and starts again on the
  // way back.
  const [covered, setCovered] = useState(false);
  useAnimatedReaction(() => y.value >= calmEnd * HANDOFF, (now, before) => { if (now !== before) scheduleOnRN(setCovered, now); }, [calmEnd]);
  useEffect(() => { placesRef.current?.pause(covered); }, [covered, placesUp]);
  // The water moves only once the widgets are coming up.
  const [awake, setAwake] = useState(false);
  useAnimatedReaction(() => y.value >= calmEnd * 0.1, (now, before) => { if (now !== before) scheduleOnRN(setAwake, now); }, [calmEnd]);
  // The switches are for trying things, not part of the home: hold a finger on the brief to show them.
  const openTry = () => { setTryOpen(true); setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 80); };

  // The frost behind every pane: the same wallpaper, blurred, moving with the real one (frost.tsx).
  const frostPicture = <Wallpaper sky={m.sky} y={y} calmEnd={calmEnd} intro={intro} snap={liveShown ? placesSnap : null} frosted />;
  const scrolled: FrostSource | null = liveGlass ? null : { picture: frostPicture, base: WALLPAPERS[m.sky].base, y, content, stamp };
  const fixed: FrostSource | null = liveGlass ? null : { picture: frostPicture, base: WALLPAPERS[m.sky].base, y, content: null, stamp };
  return (
    <View style={{ flex: 1, backgroundColor: WALLPAPERS[m.sky].base }}>
      <StatusBar style={tone === 'dark' ? 'light' : 'dark'} />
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
            contentContainerStyle={{ paddingBottom: insets.bottom + TAB_ROOM + 24, minHeight: height + calmEnd }}>
            <Frost.Provider value={scrolled}>
            <View ref={content} onLayout={() => setStamp((x) => x + 1)} style={{ paddingHorizontal: SIZE.side }}>
            {/* The first view. The brief is drawn on the wallpaper; this keeps its space and its tap. */}
            <View style={{ height: firstView }}>
              <Press label="Show another moment of the day. Hold to show the switches." onPress={onNext} onLongPress={openTry}
                style={{ position: 'absolute', top: briefTop - 24, left: 0, right: 0, height: height * 0.34 }}>
                <View style={{ flex: 1 }} />
              </Press>
            </View>
            <View style={{ gap: SIZE.gap }}>
              {/* The next thing to do: the one strong button on the page. */}
              <Rise y={y} at={firstView} intro={intro} order={0}>
                <FadeSwap k={m.next.title + m.next.detail}>
                  <Pane ink={ink} pad={16} inner={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: NEXT_H }}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: DATA[nextPart].fill }} />
                        <Text numberOfLines={1} style={{ color: ink.ink, fontSize: 19, fontFamily: F.medium, letterSpacing: -0.3, flexShrink: 1 }}>{m.next.title}</Text>
                      </View>
                      <Text numberOfLines={2} style={{ color: ink.soft, fontSize: 14, lineHeight: 19, fontFamily: F.regular, paddingLeft: 15 }}>{m.next.detail}</Text>
                    </View>
                    <Press label={m.next.action} onPress={() => onAction(m.next.action)} style={[st.action, { backgroundColor: ink.button }]}>
                      <Text style={{ color: ink.buttonInk, fontSize: 15, fontFamily: F.semibold, letterSpacing: -0.1 }}>{m.next.action}</Text>
                    </Press>
                  </Pane>
                </FadeSwap>
              </Rise>

              {/* Food: one big thin number, and two levels under it. */}
              <Rise y={y} at={firstView} intro={intro} order={1}>
                <Pane ink={ink}>
                  <Header tone={tone} part="food" label="Food"
                    action={<Chip ink={ink} label="Log food" onPress={() => onAction('Log food')}><PlusGlyph color={ink.ink} /></Chip>} />
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 4 }}>
                    <Roll text={fmt(Math.abs(d.kcalLeft))} size={56} color={ink.ink} />
                    <Text style={[st.unit, { color: ink.soft, marginBottom: 9 }]}>{d.kcalLeft < 0 ? 'kcal over' : 'kcal left'}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 18, marginTop: 12 }}>
                    <Level ink={ink} part="protein" label="Protein" value={d.protein} goal={d.proteinGoal} unit=" g" />
                    <Level ink={ink} part="food" label="Eaten" value={Math.max(0, d.kcalGoal - d.kcalLeft)} goal={d.kcalGoal} unit="" />
                  </View>
                </Pane>
              </Rise>

              <Rise y={y} at={firstView} intro={intro} order={2} style={{ flexDirection: 'row', gap: SIZE.gap }}>
                {/* Training: today's workout (or rest) and the week under it. */}
                <Pane ink={ink} style={{ width: tileW }} inner={{ height: TILE_H, justifyContent: 'space-between' }}>
                  <View>
                    <Header tone={tone} part="train" label="Training"
                      action={d.workout && !d.trainedToday ? <Chip ink={ink} label="Start the workout" onPress={() => onAction('Start')}><PlayGlyph color={ink.ink} /></Chip> : undefined} />
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: ink.ink, fontSize: 30, lineHeight: 34, fontFamily: F.light, letterSpacing: -0.8, marginTop: 2 }}>{d.workout?.name ?? d.sport ?? 'Rest'}</Text>
                    <Text numberOfLines={1} style={[st.small, { color: ink.soft }]}>{d.trainedToday ? 'Done today' : d.workout ? d.workout.detail : d.sport ? 'No gym today' : 'Recovery day'}</Text>
                  </View>
                  <WeekStrip ink={ink} tone={tone} week={d.week} />
                </Pane>
                {/* Water: the widget is a glass of water, filled to the day's share. */}
                <Pane ink={ink} style={{ width: tileW }} inner={{ height: TILE_H }}>
                  <WaterFill share={waterShare} w={tileW} h={TILE_H} radius={SIZE.radius} y={y} live={awake} />
                  <Header tone={tone} part="water" label="Water" color={wet(50) ? '#FFFFFF' : undefined}
                    action={<Chip ink={ink} label="Add a glass of water" onPress={() => onAction('Add water')}><PlusGlyph color={ink.ink} /></Chip>} />
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 2 }}>
                    <Roll text={litres(d.waterMl)} size={40} color={wet(96) ? '#FFFFFF' : ink.ink} />
                    <Text style={[st.unit, { color: wet(96) ? 'rgba(255,255,255,0.85)' : ink.soft, marginBottom: 6, marginLeft: 5 }]}>L</Text>
                  </View>
                  <Text style={[st.small, { color: wet(116) ? 'rgba(255,255,255,0.85)' : ink.soft }]}>of {litres(d.waterGoalMl)} L</Text>
                </Pane>
              </Rise>

              {/* Body: his weight, and its trend as one line. */}
              <Rise y={y} at={firstView} intro={intro} order={3}>
                <Pane ink={ink}>
                  <Header tone={tone} part="body" label="Body"
                    action={<Chip ink={ink} label="Weigh in" onPress={() => onAction('Weigh in')}><PlusGlyph color={ink.ink} /></Chip>} />
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 2 }}>
                    <View>
                      {d.weightKg != null ? (
                        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
                          <Roll text={fmt(d.weightKg, 1)} size={44} color={ink.ink} />
                          <Text style={[st.unit, { color: ink.soft, marginBottom: 7 }]}>kg</Text>
                        </View>
                      ) : (
                        <Text style={{ color: ink.ink, fontSize: 30, fontFamily: F.light, letterSpacing: -0.8 }}>Weigh in</Text>
                      )}
                      <Text style={[st.small, { color: ink.soft }]}>{d.weightKg == null ? 'Before breakfast is best' : d.weighedToday ? 'Weighed in today' : 'Last weigh-in'}</Text>
                    </View>
                    <Trend ink={ink} tone={tone} weights={d.weights} w={trendW} h={58} />
                  </View>
                </Pane>
              </Rise>

              {/* Switches for trying the guess, not part of it: they show only after a held finger on the brief. */}
              {tryOpen && (
              <FadeSwap k="try">
                <Pane ink={ink} inner={{ gap: 16 }} style={{ marginTop: SIZE.gap }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={[st.kicker, { color: ink.soft }]}>Try it with and without</Text>
                    <Press label="Hide the switches" onPress={() => setTryOpen(false)} style={[st.pill, { height: 36, paddingHorizontal: 14, backgroundColor: ink.track }]}>
                      <Text style={{ color: ink.ink, fontSize: 14, fontFamily: F.medium }}>Hide</Text>
                    </Press>
                  </View>
                  <Toggle ink={ink} on={shrink} label="The brief fades back as you scroll (off: it scrolls away)" onPress={onShrink} />
                  <Toggle ink={ink} on={snap} label="A scroll that stops halfway glides on to the calm view or the widgets" onPress={onSnap} />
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
            <TopFade y={y} calmEnd={calmEnd} fade={liveShown ? LIVE_TOP[placesTone] : WALLPAPERS[m.sky].top} />
            <Toast text={said} ink={ink} bottom={insets.bottom + TAB_ROOM} />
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
        <Text style={{ color: ink.sky, fontSize: 50, lineHeight: 54, fontFamily: F.light, letterSpacing: -2 }}>{m.title}</Text>
      </FadeSwap>
      <FadeSwap k={k} delay={160}>
        <Text style={{ color: ink.skySoft, fontSize: 17.5, lineHeight: 25, fontFamily: F.regular, letterSpacing: -0.15, marginTop: 14 }}>{m.body}</Text>
      </FadeSwap>
    </Animated.View>
  );
}

/** Widgets going up under the status bar fade into the room there instead of showing sharp half-cut text. */
function TopFade({ y, calmEnd, fade }: { y: SharedValue<number>; calmEnd: number; fade: string }) {
  const insets = useSafeAreaInsets();
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [calmEnd * 0.5, calmEnd * 0.85], [0, 1], Extrapolation.CLAMP) }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 28, backgroundImage: `linear-gradient(to bottom, ${fade}E6, ${fade}00)` }, shade]} />;
}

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
  const o = useDerivedValue(() => (intro ? interpolate(intro.value, [0.1 + order * 0.1, 0.6 + order * 0.1], [0, 1], Extrapolation.CLAMP) : 1));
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
  unit: { fontSize: 15, fontFamily: F.regular, marginLeft: 8 },
  small: { fontSize: 13.5, lineHeight: 18, fontFamily: F.regular, marginTop: 2 },
  pill: { height: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  action: { height: 46, paddingHorizontal: 20, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
});
