// The home as Omar described it on 3 Dec: one scrolling page. The first view is his wallpaper, a short brief of what's
// going on and the next thing to do; scroll and the widgets rise into place on frosted glass while the wallpaper
// "blurs and moves back a little". Redesigned on 6 Dec from his "just do it the way you think would be beautiful":
// white frost with a lit rim and a deep soft shadow, one radius and padding for every widget, one big thin number per
// widget, colour only in the data (look.ts), and the data drawing itself in as its widget arrives (widgets.tsx): digits
// roll, levels fill, the water rises and sloshes, the weight line draws. Room is kept at the bottom for the app's tab
// bar. Everything moving is transform and opacity on the UI thread (the water and the line are Skia). Not approved
// until he says so. Notes: docs/native-app.md.
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, scrollTo, useAnimatedReaction, useAnimatedRef, useDerivedValue,
  Easing, Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import type { Engine } from '../../engine/engine';
import type { NewRecord } from '../../engine/plan';
import { dayKeyAt, deviceTz } from '../../engine/time';
import { newId } from '../../engine/util';
import { appleSpring } from '../../motion/physics';
import { springs } from '../../motion/tokens';
import { appEngine, sayIfNotSaved } from '../data/db';
import { go, openCoach, openFood, startWorkout, toast, weighIn } from '../nav';
import { expandWorkout } from '../screens/train/data';
import { useBottomRoom } from '../ui/Screen';
import { setHomeGlass } from '../ui/theme';
import { GlassBackdrop } from '../ui/Glass';
import { Press } from '../ui/Press';
import { exampleMoments, moment, type Moment } from './brief';
import { DATA, F, INK, LIVE_TOP, SIZE, WALLPAPERS, type Ink, type Part, type Tone } from './look';
import { HEALTH_GOALS, homeNumbers, type HomeNumbers } from './numbers';
import { Arrived, Frost, RiseShift, type FrostSource } from './frost';
import { Chip, Header, Level, PlayGlyph, PlusGlyph, Roll, Trend, WaterFill, WeekStrip, fmt, waterLevel } from './widgets';
import { Pane } from './Pane';
import { NO_WATCH, Stat, Today, clock, kcalHeadline, trainingLine, weightLine } from './Today';
import { Places, type PlacesHandle } from './Places';
import { HANDOFF, LiveWallpaper, Wallpaper } from './Wallpaper';

/** The glide when the scroll stops halfway: Apple's no-bounce spring, a little calmer than the default. */
const SETTLE = appleSpring(0.5, 0);
/** The next-thing card's height (two lines of detail fit), so the first view always ends at the same place. */
const NEXT_H = 96;
/** The square-ish widgets in the row of two. */
const TILE_H = 156;
/** Which part of the day the next thing belongs to, for its colour. */
const NEXT_PART: Record<string, Part> = { 'Log food': 'food', Start: 'train', Resume: 'train', 'Weigh in': 'body', 'Add water': 'water' };
/** A glass of water: logs 250 ml at once (the record the Coach writes too), with Undo in the note. */
const GLASS_ML = 250;
function addWater() {
  void appEngine().then((e) => {
    // the same day the home counts (src/home/numbers.ts): before his day-start hour it is still yesterday
    const day = dayKeyAt(Date.now(), deviceTz(), e.all('settings')[0]?.dayStartHour ?? 0);
    const { id, result } = e.run({ type: 'water', label: `Water ${GLASS_ML} ml`, source: 'tap',
      ops: [{ op: 'create', record: { id: newId('w'), kind: 'water', day, ml: GLASS_ML } as NewRecord }] });
    toast(`Added a glass of water, ${GLASS_ML} ml`, () => { void e.undo(id); }, 'Undo', { key: id });
    sayIfNotSaved(e, id, result, 'a glass of water');
  });
}
/** What the home's buttons do: each opens the part that does the job (nav.ts); water is logged right here. Nothing
 * on the home is a button that only says it isn't built yet (review, 6 Dec): the Health numbers are just numbers until
 * the Health section exists. */
function act(what: string, d: HomeNumbers) {
  if (what === 'Log food') openFood();
  else if (what === 'Start') startWorkout(d.workout?.id);
  else if (what === 'Resume') expandWorkout(); // the open workout comes up; never a start, which could open a new one while a finish is saving (Codex, 13 Dec)
  else if (what === 'Weigh in') weighIn();
  else if (what === 'Train') go('train');
  else if (what === 'Add water') addWater();
  else if (what === 'Coach') openCoach();
}
const litres = (ml: number) => (ml / 1000).toLocaleString('en-GB', { maximumFractionDigits: 2 });

export function Home({ lab }: { lab: ReactNode }) {
  const [e, setE] = useState<Engine | null>(null);
  const [tick, bump] = useState(0);
  const [showLab, setShowLab] = useState(false);
  const [shrink, setShrink] = useState(true);
  const [snap, setSnap] = useState(true);
  // Two amounts of information to flip between on his phone: one clean card for today (the default since the design
  // review of 6 Dec: closest to his marks on other apps' homes, a full picture with one small frosted piece and little
  // text), or the four widgets behind the switch.
  const [clean, setClean] = useState(true);
  // Places, his live wallpaper, on from the start (6 Dec, his "Where's the places?"). It was held back after its first
  // try crashed the app on his phone (3 Dec, 13:19; a WebView inside the blur); since the fix it has run there without
  // a crash. Without the page in the build, or if it fails, the stand-in shows.
  const [places, setPlaces] = useState(true);
  useEffect(() => {
    let off = () => {};
    let alive = true;
    appEngine().then(
      (eng) => { if (!alive) return; setE(eng); off = eng.subscribe(() => bump((x) => x + 1)); },
      () => { if (alive) toast("Your data couldn't open. Close and reopen the app."); },
    );
    return () => { alive = false; off(); };
  }, []);
  const d = homeNumbers(e);
  const hour = new Date().getHours();
  const moments = useMemo<Moment[]>(
    () => (d.real ? [moment({ d, hour, when: d.dateLine }), ...exampleMoments(d)] : exampleMoments(d)),
    // again on every change to his data (tick), so Start never holds an old routine and no number goes stale
    [e, tick, hour, d.dateLine], // eslint-disable-line react-hooks/exhaustive-deps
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
    <Page m={m} d={m.d} shrink={shrink} snap={snap} clean={clean} onClean={() => setClean((x) => !x)} places={places} onPlaces={() => setPlaces((x) => !x)}
      onNext={() => setI((x) => (x + 1) % moments.length)}
      onShrink={() => setShrink((x) => !x)} onSnap={() => setSnap((x) => !x)} onLab={() => setShowLab(true)} />
  );
}

function Page({ m, d, shrink, snap, clean, onClean, places, onPlaces, onNext, onShrink, onSnap, onLab }: {
  m: Moment; d: HomeNumbers; shrink: boolean; snap: boolean; clean: boolean; onClean: () => void; places: boolean; onPlaces: () => void;
  onNext: () => void; onShrink: () => void; onSnap: () => void; onLab: () => void;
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
  // The glass follows what is behind it, not the sky under the brief: over his barley field at dusk the white glass
  // went a muddy beige on his phone (6 Dec), and on the PC, over all 13 places by day, dusk, dawn and night, glass over
  // dark ground read best smoked and glass over light ground white. The page reports how bright the ground behind the
  // widgets is; the glass changes only once it is clearly on the other side, so it never flickers between the two.
  // Smoked only over truly dark ground (night): over the half-lit dawn and dusk places, white glass kept text at 7.7 to 1
  // or better and smoked glass fell under 4 (contrast check, 6 Dec, docs/native-app.md).
  const [placesGlass, setPlacesGlass] = useState<Tone>('light');
  const onGround = useCallback((l: number) => setPlacesGlass((g) => (l < 0.34 ? 'dark' : l > 0.40 ? 'light' : g)), []);
  const [placesSnap, setPlacesSnap] = useState<string | null>(null);
  const [place, setPlace] = useState<string | null>(null);
  const [veil, setVeil] = useState<string | null>(null);
  const [tryOpen, setTryOpen] = useState(false);
  const [liveGlass, setLiveGlass] = useState(false);
  const content = useRef<ComponentRef<typeof View>>(null);
  const [stamp, setStamp] = useState(0);
  const live = places && !placesFailed;
  // It shows once its picture is lit and a first still of it has come in for the glass to blur.
  const liveShown = live && placesUp && placesSnap != null;
  useEffect(() => { if (!live) { setPlacesUp(false); setPlacesSnap(null); setPlace(null); setVeil(null); } }, [live]);
  // `sky` is for what is written on the wallpaper (the brief, the status bar); `tone` and `ink` are the glass's.
  const sky = liveShown ? placesTone : WALLPAPERS[m.sky].tone;
  const skyInk = INK[sky];
  const tone = liveShown ? placesGlass : sky;
  const ink = INK[tone];
  // the tab bar and the note over the home take the same glass (ui/theme.ts)
  useEffect(() => { setHomeGlass(tone); }, [tone]);
  useEffect(() => () => setHomeGlass(null), []);
  // The next-thing card sits just below this, right above the room the app keeps for its tab bar.
  const room = useBottomRoom();
  const firstView = height - room - NEXT_H;
  // Where the widgets have fully arrived: the card has scrolled up to a little under the clock.
  const calmEnd = firstView - (insets.top + 40);
  const tileW = (width - SIZE.side * 2 - SIZE.gap) / 2;
  const trendW = width - SIZE.side * 2 - SIZE.pad * 2 - 150;
  const nextPart = NEXT_PART[m.next.action] ?? 'food';
  const waterShare = d.waterGoalMl ? d.waterMl / d.waterGoalMl : 0;
  const kcal = kcalHeadline(d);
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
  // A sideways swipe on the calm view moves to his next or previous place (6 Dec, his "it's only one place"); a still of
  // the place being left covers the change and fades once the new one is drawn.
  const stepNow = useRef<(by: 1 | -1) => void>(() => {});
  stepNow.current = (by) => {
    if (!liveShown || veil) return;
    setVeil(placesSnap);
    placesRef.current?.step(by);
  };
  const step = useCallback((by: 1 | -1) => stepNow.current(by), []);
  const swipe = usePanGesture({
    activeOffsetX: [-18, 18],
    failOffsetY: [-12, 12],
    onDeactivate: (ev) => {
      'worklet';
      if (ev.translationX < -40 || ev.velocityX < -500) scheduleOnRN(step, 1);
      else if (ev.translationX > 40 || ev.velocityX > 500) scheduleOnRN(step, -1);
    },
  });
  // The switches are for trying things, not part of the home: hold a finger on the brief to show them.
  const openTry = () => { setTryOpen(true); setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 80); };

  // The frost behind every pane: the same wallpaper, blurred, moving with the real one (frost.tsx).
  const frostPicture = <Wallpaper sky={m.sky} y={y} calmEnd={calmEnd} intro={intro} snap={liveShown ? placesSnap : null} frosted />;
  const scrolled: FrostSource | null = liveGlass ? null : { picture: frostPicture, base: WALLPAPERS[m.sky].base, y, content, stamp };
  return (
    <View style={{ flex: 1, backgroundColor: WALLPAPERS[m.sky].base }}>
      <StatusBar style={sky === 'dark' ? 'light' : 'dark'} />
      <GlassBackdrop background={WALLPAPERS[m.sky].base} glass={
        <>
          {live && (
            <LiveWallpaper y={y} calmEnd={calmEnd} shown={liveShown} snap={placesSnap} veil={veil} place={place} onVeilGone={() => setVeil(null)}
              page={<Places ref={placesRef} onReady={() => setPlacesUp(true)} onTone={setPlacesTone} onGround={onGround} onSnap={setPlacesSnap} onPlace={setPlace} onFail={() => setPlacesFailed(true)} />}>
              <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: briefTop + height * 0.42, backgroundImage: skyInk.scrim }} />
              <Brief m={m} place={liveShown ? place : null} ink={skyInk} y={y} calmEnd={calmEnd} top={briefTop} shrink={shrink} />
            </LiveWallpaper>
          )}
          <Animated.ScrollView ref={scroller} onScroll={onScroll} scrollEventThrottle={1} showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: room, minHeight: height + calmEnd }}>
            <Frost.Provider value={scrolled}>
            <View ref={content} onLayout={() => setStamp((x) => x + 1)} style={{ paddingHorizontal: SIZE.side }}>
            {/* The first view. The brief is drawn on the wallpaper; this keeps its space, its tap and the swipe between
                places. */}
            <GestureDetector gesture={swipe}>
            <View style={{ height: firstView }}>
              <Press label="Show another moment of the day. Hold to show the switches." onPress={onNext} onLongPress={openTry}
                style={{ position: 'absolute', top: briefTop - 24, left: 0, right: 0, height: height * 0.34 }}>
                <View style={{ flex: 1 }} />
              </Press>
            </View>
            </GestureDetector>
            <View style={{ gap: SIZE.gap }}>
              {/* The next thing to do: the one strong button on the page. */}
              <Rise y={y} at={firstView} intro={intro} order={0} fixed>
                <FadeSwap k={m.next.title + m.next.detail}>
                  <Pane ink={ink} pad={16} inner={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: NEXT_H }}>
                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: DATA[nextPart].fill }} />
                        <Text numberOfLines={1} style={{ color: ink.ink, fontSize: 19, fontFamily: F.medium, letterSpacing: -0.3, flexShrink: 1 }}>{m.next.title}</Text>
                      </View>
                      <Text numberOfLines={2} style={{ color: ink.soft, fontSize: 14, lineHeight: 19, fontFamily: F.regular, paddingLeft: 15 }}>{m.next.detail}</Text>
                    </View>
                    <Press label={m.next.action} onPress={() => act(m.next.action, d)} style={[st.action, { backgroundColor: ink.button }]}>
                      <Text style={{ color: ink.buttonInk, fontSize: 15, fontFamily: F.semibold, letterSpacing: -0.1 }}>{m.next.action}</Text>
                    </Press>
                  </Pane>
                </FadeSwap>
              </Rise>

              {clean ? (
              <Rise y={y} at={firstView} intro={intro} order={1}>
                <Today ink={ink} tone={tone} d={d} width={width} onAct={(what) => act(what, d)} />
              </Rise>
              ) : (<>
              {/* Food: one big thin number, and two levels under it. */}
              <Rise y={y} at={firstView} intro={intro} order={1}>
                <Pane ink={ink}>
                  <Header tone={tone} part="food" label="Food"
                    action={<Chip ink={ink} label="Log food" onPress={() => act('Log food', d)}><PlusGlyph color={ink.ink} /></Chip>} />
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 4 }}>
                    <Roll text={fmt(kcal.n)} size={56} color={ink.ink} />
                    <Text style={[st.unit, { color: ink.soft, marginBottom: 6 }]}>{kcal.unit}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 18, marginTop: 12 }}>
                    <Level ink={ink} part="protein" label="Protein" value={d.protein} goal={d.proteinGoal} unit=" g" />
                    <Level ink={ink} part="food" label="Eaten" value={d.kcalLogged} goal={d.kcalGoal} unit="" />
                  </View>
                </Pane>
              </Rise>

              <Rise y={y} at={firstView} intro={intro} order={2} style={{ flexDirection: 'row', gap: SIZE.gap }}>
                {/* Training: today's workout (or rest) and the week under it. */}
                <Pane ink={ink} style={{ width: tileW }} inner={{ height: TILE_H, justifyContent: 'space-between' }}>
                  {/* Reaches up into the padding by as much as the header does, so the button's touch stays inside it. */}
                  <View style={{ marginTop: -8, paddingTop: 8 }}>
                    <Header tone={tone} part="train" label="Training"
                      action={d.trainingNow ? <Chip ink={ink} label="Resume the workout" onPress={() => act('Resume', d)}><PlayGlyph color={ink.ink} /></Chip>
                        : d.workout && !d.trainedToday ? <Chip ink={ink} label="Start the workout" onPress={() => act('Start', d)}><PlayGlyph color={ink.ink} /></Chip> : undefined} />
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: ink.ink, fontSize: 30, lineHeight: 34, fontFamily: F.light, letterSpacing: -0.8, marginTop: 2 }}>{d.trainingNow ?? d.workout?.name ?? d.sport ?? (d.trainedToday ? 'Training' : 'Rest')}</Text>
                    <Text numberOfLines={1} style={[st.small, { color: ink.soft }]}>{trainingLine(d)}</Text>
                  </View>
                  <WeekStrip ink={ink} tone={tone} week={d.week} />
                </Pane>
                {/* Water: the widget is a glass of water, filled to the day's share. */}
                <Pane ink={ink} style={{ width: tileW }} inner={{ height: TILE_H }}>
                  <WaterFill share={waterShare} w={tileW} h={TILE_H} radius={SIZE.radius} y={y} live={awake} />
                  <Header tone={tone} part="water" label="Water" color={wet(50) ? '#FFFFFF' : undefined}
                    action={<Chip ink={ink} label="Add a glass of water" onPress={() => act('Add water', d)}><PlusGlyph color={ink.ink} /></Chip>} />
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 2 }}>
                    <Roll text={litres(d.waterMl)} size={40} color={wet(96) ? '#FFFFFF' : ink.ink} />
                    <Text style={[st.unit, { color: wet(96) ? 'rgba(255,255,255,0.85)' : ink.soft, marginBottom: 3, marginLeft: 5 }]}>L</Text>
                  </View>
                  <Text style={[st.small, { color: wet(116) ? 'rgba(255,255,255,0.85)' : ink.soft }]}>{d.waterGoalMl ? `of ${litres(d.waterGoalMl)} L` : 'drunk today'}</Text>
                </Pane>
              </Rise>

              {/* Body: his weight, and its trend as one line. */}
              <Rise y={y} at={firstView} intro={intro} order={3}>
                <Pane ink={ink}>
                  <Header tone={tone} part="body" label="Body"
                    action={<Chip ink={ink} label="Weigh in" onPress={() => act('Weigh in', d)}><PlusGlyph color={ink.ink} /></Chip>} />
                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 2 }}>
                    <View>
                      {d.weightKg != null ? (
                        <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
                          <Roll text={fmt(d.weightKg, 1)} size={44} color={ink.ink} />
                          <Text style={[st.unit, { color: ink.soft, marginBottom: 4 }]}>kg</Text>
                        </View>
                      ) : (
                        <Text style={{ color: ink.ink, fontSize: 30, fontFamily: F.light, letterSpacing: -0.8 }}>Weigh in</Text>
                      )}
                      <Text style={[st.small, { color: ink.soft }]}>{weightLine(d)}</Text>
                    </View>
                    <Trend ink={ink} tone={tone} weights={d.weights} w={trendW} h={58} />
                  </View>
                </Pane>
              </Rise>

              {/* Health: what his watch says, sleep, steps and resting heart. */}
              <Rise y={y} at={firstView} intro={intro} order={4}>
                <Pane ink={ink}>
                  <Header tone={tone} part="health" label="Health" />
                  {d.health.sleepMin == null && d.health.steps == null && d.health.restHr == null ? (
                    <Text style={[st.small, { color: ink.soft, marginTop: 4 }]}>{NO_WATCH}</Text>
                  ) : (
                    <View style={{ flexDirection: 'row', gap: 16, marginTop: 4 }}>
                      <Stat ink={ink} tone={tone} part="health" plain label="Sleep" value={d.health.sleepMin != null ? clock(d.health.sleepMin) : '–'} unit="h"
                        sub="last night" share={d.health.sleepMin != null ? d.health.sleepMin / HEALTH_GOALS.sleepMin : undefined} />
                      <Stat ink={ink} tone={tone} part="health" plain label="Steps" value={d.health.steps != null ? fmt(d.health.steps) : '–'}
                        sub={`of ${fmt(HEALTH_GOALS.steps)}`} share={d.health.steps != null ? d.health.steps / HEALTH_GOALS.steps : undefined} />
                      <Stat ink={ink} tone={tone} part="health" plain label="Heart" value={d.health.restHr != null ? String(d.health.restHr) : '–'} unit="bpm"
                        sub="resting" grow={0.8} />
                    </View>
                  )}
                </Pane>
              </Rise>
              </>)}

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
                  <Toggle ink={ink} on={clean} label="Clean home: one card for today instead of four widgets" onPress={onClean} />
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
          <TopFade y={y} calmEnd={calmEnd} fade={liveShown ? LIVE_TOP[placesTone] : WALLPAPERS[m.sky].top} />
        </>
      }>
        <Wallpaper sky={m.sky} y={y} calmEnd={calmEnd} intro={intro} snap={liveShown ? placesSnap : null}>
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: briefTop + height * 0.42, backgroundImage: skyInk.scrim }} />
          <Brief m={m} place={liveShown ? place : null} ink={skyInk} y={y} calmEnd={calmEnd} top={briefTop} shrink={shrink} />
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
function Brief({ m, place, ink, y, calmEnd, top, shrink }: {
  m: Moment; place: string | null; ink: Ink; y: SharedValue<number>; calmEnd: number; top: number; shrink: boolean;
}) {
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
      {/* When, and where: the place's name changes on its own when he swipes to another place. */}
      <View style={{ flexDirection: 'row', marginBottom: 14 }}>
        <FadeSwap k={k} delay={40}>
          <Text style={[st.kicker, { color: ink.skySoft }]}>{m.when}</Text>
        </FadeSwap>
        {place != null && (
          <FadeSwap k={place}>
            <Text style={[st.kicker, { color: ink.skySoft }]}> · {place}</Text>
          </FadeSwap>
        )}
      </View>
      <FadeSwap k={k} delay={100}>
        <Text style={{ color: ink.sky, fontSize: 50, lineHeight: 54, fontFamily: F.light, letterSpacing: -2 }}>{m.title}</Text>
      </FadeSwap>
      <FadeSwap k={k} delay={160}>
        <Text style={{ color: ink.skySoft, fontSize: 17.5, lineHeight: 25, fontFamily: F.regular, letterSpacing: -0.15, marginTop: 14 }}>{m.body}</Text>
      </FadeSwap>
    </Animated.View>
  );
}

/** Widgets going up under the status bar fade into the sky there instead of showing half-cut text behind the clock: all
 * but solid behind the clock itself, then easing out below it (at 28 tall and 90 % at the top, text still showed
 * behind the clock on the emulator, 6 Dec). */
function TopFade({ y, calmEnd, fade }: { y: SharedValue<number>; calmEnd: number; fade: string }) {
  const insets = useSafeAreaInsets();
  const h = insets.top + 56;
  const clockEnd = Math.round((insets.top / h) * 100);
  const shade = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [calmEnd * 0.5, calmEnd * 0.85], [0, 1], Extrapolation.CLAMP) }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, height: h, backgroundImage: `linear-gradient(to bottom, ${fade}FA 0%, ${fade}F0 ${clockEnd}%, ${fade}00 100%)` }, shade]} />;
}

/**
 * Each widget rises into place as it scrolls into view: from a little lower, smaller and fainter to where it rests,
 * tied to the scroll itself (not a timed animation), so it moves exactly with the finger. It starts where it comes out
 * from behind the tab bar (the room the app keeps at the bottom), so nothing shows under the bar in the calm view (the
 * food widget's number did, on his phone, 6 Dec). `at` is where the stack starts on the page; `fixed` is for the
 * next-thing card, which is already in the calm view. With `intro`, it also rises in when the app opens.
 */
function Rise({ y, at, intro, order = 0, fixed = false, style, children }: {
  y: SharedValue<number>; at: number; intro?: SharedValue<number>; order?: number; fixed?: boolean; style?: StyleProp<ViewStyle>; children: ReactNode;
}) {
  const { height } = useWindowDimensions();
  const room = useBottomRoom();
  const top = useSharedValue(1e5);
  const p = useDerivedValue(() => (fixed ? 1 : interpolate(y.value + height - room - top.value, [0, 120], [0, 1], Extrapolation.CLAMP)));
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
