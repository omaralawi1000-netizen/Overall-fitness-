// The home of docs/DESIGN.md section 9: his place, full screen and live, with one story at a time told by at most three
// slots. The line at the top left says why, the number stands in the place behind its skyline (the Places page draws it,
// plugins/placesHome.js), the pill at the bottom is the one thing to do now. Always there: the date line, You at the top
// right, the bar and the Coach (App.tsx). What shows is decided in code by src/home/story.ts; src/home/present.ts holds
// a story shown once, binds every button to the exact thing it showed, and keeps a pressed pill for 4 s with Undo.
//
// Since 14 Dec it opens on his own data (src/home/real.ts): his plan, his usual meals, today's food, a workout running.
// Start, Done, Skip and Log write through the engine as Train and Food do, with Undo (src/home/write.ts); every other
// button opens Train or Food. Long-press the
// date for the made-up Thursday of tests/home/story.test.ts (feel.ts), moment by moment and pressable, then back to his
// data; long-press You for Danish. The look is not approved.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, PixelRatio, StyleSheet, View, useWindowDimensions, type TextLayoutEvent } from 'react-native';
import Animated, {
  interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { lineChoices } from '../../home/lines';
import type { Lang } from '../../home/story';
import { setShownLang, useShownLang } from '../shownLang';
import { occurrence, Presenter, type Pill, type Shown } from '../../home/present';
import { springs } from '../../motion/tokens';
import { mealDay, realDay, realRunning, todayLine } from '../../home/real';
import { afterPress, homeDock, honest, writeFor, writes } from '../../home/write';
import { sayIfNotSaved } from '../data/db';
import { go, openCoach, openFood, openYou, setDock, toast, useNav } from '../nav';
import { expandWorkout, useTrain } from '../screens/train/data';
import { openPractice } from '../screens/plain/Log';
import { haptic } from '../ui/haptics';
import { Icon } from '../ui/Icon';
import { Press } from '../ui/Press';
import { HOME_GLASS, SIZE, setHomeGlass } from '../ui/theme';
import { apply, dateLine, enter, facts, hourOf, MOMENTS, minutes, WHERE, type Clock, type World } from './feel';
import { F, WALLPAPERS, type Tone } from './look';
import { fingerDown, FLY_WAIT_MS, listenPictureTouch, MELT_MS, Places, usePictureCovered, type NumPart, type NumRect, type PlacesHandle } from './Places';

/** The frames are drawn on a 384 × 832 phone; the frost starts at these heights (DESIGN.md 9, the planned frames). */
const FRAME_H = 832;
const FROST = { pill: { light: 640, dark: 600 }, none: 90 };
/** A workout's flight to the next place: when it began, and whether the page said it melts. */
interface Flight { start: number; melted?: boolean }
/** How long the picture holds still after a touch or a return to the home, while the motion on top settles. */
const HOLD_MS = 600;
/** The ink over the place, and its glow of the opposite colour (DESIGN.md 4). */
const OVER = {
  light: { ink: '#0d1a2c', soft: 'rgba(13,26,44,0.80)', glow: 'rgba(255,255,255,0.55)', glowR: 24, glowY: 0 },
  dark: { ink: '#ffffff', soft: 'rgba(255,255,255,0.86)', glow: 'rgba(3,8,24,0.42)', glowR: 22, glowY: 1 },
} as const;
/** The tint at the foot of the frost, the place's own colour: a cool mist by day, deep blue after dusk. */
const TINT = { light: 'rgba(240,244,248,0.14)', dark: 'rgba(14,18,44,0.46)' } as const;
const WORDS = {
  en: { logged: 'Logged', undo: 'Undo', you: 'You and settings',
    after: { doneSet: 'Set logged · Undo', skipRest: 'Rest skipped · Undo', start: 'Started · Undo', end: 'Ended · Undo' } },
  da: { logged: 'Logget', undo: 'Fortryd', you: 'Dig og indstillinger',
    after: { doneSet: 'Sæt logget · Fortryd', skipRest: 'Pause sprunget over · Fortryd', start: 'Startet · Fortryd', end: 'Afsluttet · Fortryd' } },
} as const;

/** The whole line as one paragraph (its breaks and the sentences a large text size dropped), for the Coach. */
const flat = (line: string) => line.replace(/ \| |\n/g, ' ').replace(/ {2,}/g, ' ').trim();

/** The story's number as the page draws it: digits and units apart ("5 h 50" is [5][h][50]); durations a size down;
 *  its label at the phone's text size, as far as the home's other text goes (1.3). */
function numSpec(n: NonNullable<Shown['num']>) {
  const parts: NumPart[] = n.value.split(/[\s ]+/).filter(Boolean).map((x) => (/^[\d.,:]+$/.test(x) ? { t: x } : { u: x }));
  if (n.unit) parts.push({ u: n.unit });
  const digits = parts.filter((p) => 't' in p).length;
  return { parts, label: n.label, px: digits > 1 ? 150 : 168, left: SIZE.side, fs: Math.min(PixelRatio.getFontScale(), 1.3) };
}

export function Home() {
  const lang = useShownLang();
  // his own data (at -1), or a moment of the sample day
  const data = useTrain();
  const [at, setAt] = useState(-1);
  const real = at < 0;
  const [{ world, clock }, setStateRaw] = useState(() => enter(MOMENTS[0], Date.now()));
  const live = useRef({ world, clock });
  const setState = useCallback((next: { world: World; clock: Clock } | ((s: { world: World; clock: Clock }) => { world: World; clock: Clock })) => {
    live.current = typeof next === 'function' ? next(live.current) : next;
    setStateRaw(live.current);
  }, []);
  const [version, setVersion] = useState(0);
  const presenter = useRef(new Presenter());
  // what Undo puts back: the sample day's world, or on his data the engine action the press wrote
  const undos = useRef(new Map<string, { world?: World; action?: string; kind: Pill['cmd']['kind'] }>());
  const [ms, setMs] = useState(Date.now());
  const [flying, setFlying] = useState(false);

  // the clock: once a second (the rest timer counts, a story's window opens or passes, "shown once" is marked)
  useEffect(() => { const t = setInterval(() => setMs(Date.now()), 1000); return () => clearInterval(t); }, []);
  // back in the app: a new visit (a story shown once before stays away)
  useEffect(() => {
    let was = AppState.currentState;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && was !== 'active') { presenter.current.resume(); setMs(Date.now()); }
      was = s;
    });
    return () => sub.remove();
  }, []);

  // his data changed (a log, a set, a correction): a story held for this visit gives way at once
  useEffect(() => setVersion((v) => v + 1), [data.records]);

  // his day, worked out again only when his data changes or a minute passes; the running workout every second
  const minuteKey = Math.floor(ms / 60000);
  const day = useMemo(() => (real && data.e ? realDay(data.records, ms, data.tz) : null), [real, data, minuteKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo<Shown>(() => {
    if (!real) return presenter.current.show(facts(world, clock, ms), lang, ms, version);
    // until his data has opened there is nothing to tell (never the first-open story over data still loading)
    return data.e && day ? honest(presenter.current.show({ ...day, running: realRunning(data.records, ms) }, lang, ms, version), lang) : { story: 'empty' };
  }, [real, world, clock, ms, lang, version, data, day]);

  // long-press the date: the sample day's next moment; after the last one, back to his data
  const moveTo = useCallback((i: number) => {
    presenter.current = new Presenter();
    undos.current.clear();
    setAt(i);
    if (i >= 0) setState(enter(MOMENTS[i], Date.now()));
    setVersion((v) => v + 1);
    setMs(Date.now());
    setFlying(false);
    flight.current = null; // a landing still on its way finds no flight
  }, []);

  const placesRef = useRef<PlacesHandle>(null);
  const flight = useRef<Flight | null>(null);
  // the place the page shows now, by name
  const placeNow = useRef<string | null>(null);
  const land = useCallback((name: string | null) => {
    if (!flight.current) return;
    flight.current = null;
    setState((s) => ({ ...s, world: { ...s.world, finished: s.world.finished && { ...s.world.finished, newPlace: name ?? undefined } } }));
    setVersion((v) => v + 1);
    setFlying(false);
  }, []);
  // A workout ends: the UI fades out (0.25 s), the place melts to the next one (1.5 s), then the result rises with the new
  // skyline and the line fades in (DESIGN.md 9.4).
  const startFlight = useCallback(() => {
    const f: Flight = { start: Date.now() };
    flight.current = f;
    setFlying(true);
    // the melt names the place it waits for; the next one after that isn't wanted any more. The page waits for that
    // place only as long as is left of the flight's wait (timers can come late, after the app was away)
    setTimeout(() => {
      const p = placesRef.current;
      if (flight.current !== f) { p?.next(false); return; }
      // no picture (it failed and the still one shows): nothing to melt, the result rises at once
      if (!p) { land(placeNow.current); return; }
      p.fly(f.start + 250 + FLY_WAIT_MS);
    }, 250);
    // the page says where it melts to (onMelted) or that it stays (onStay); this is only for a page that says nothing
    setTimeout(() => { if (flight.current === f && !f.melted) land(placeNow.current); }, 30000);
  }, [land]);
  // the next place didn't load in time (or a flight was already on its way): the result rises over the same place
  const onStay = useCallback(() => { if (flight.current) land(placeNow.current); }, [land]);
  // the melt began: the result rises when it is over, even if the name shown doesn't change (the place it melts to was
  // already standing in for one still loading)
  const onMelted = useCallback((to: string) => {
    const f = flight.current;
    if (!f) return;
    f.melted = true;
    // (a moment after its end, so the page has drawn the new place before the number lays itself out on it)
    setTimeout(() => { if (flight.current === f) land(to); }, MELT_MS + 250);
  }, [land]);
  const onPlace = useCallback((name: string) => {
    placeNow.current = name;
  }, []);

  /** a Start waiting for earlier writes to land: a second tap meanwhile does nothing */
  const starting = useRef(false);
  const press = useCallback((p: Pill, logged: boolean, undo?: string) => {
    const now = Date.now();
    // on his data: a set, a rest, today's planned workout or a usual meal is written through the engine as Train and
    // Food write it (one action, one Undo); anything else, or a press his data no longer fits, opens the screen
    if (real) {
      if (logged && undo) { doUndo(undo); return; }
      const open = () => {
        // a planned sport is logged where it stands (its sheet knows the sport and the day), not in Train
        if (p.cmd.kind === 'start' && p.cmd.sessionId.startsWith('activity:')) { void openPractice(p.cmd.sessionId); return; }
        if (p.cmd.kind !== 'logMeal') { go('train'); return; }
        const slot = p.cmd.slot === 'extra' ? 'snack' : p.cmd.slot;
        openFood(slot, mealDay(data.records, now, data.tz, day?.food.usual ?? [], p.cmd.day, slot));
      };
      const e = data.e;
      if (!e || !writes(p.cmd)) { open(); return; }
      const write = (at: number) => {
        // decided from the records as they are now (a set ticked in Train a moment ago is never ticked again)
        const w = writeFor(p.cmd, e.allRecords(), at, data.tz, day?.food.usual ?? []);
        // a second tap on what this home just did: nothing; done elsewhere, or no longer fitting: the screen opens
        if (!w.ok) { if (afterPress.refused(presenter.current.pressed(p.cmd)) === 'open') open(); return; }
        // his data says it can happen (pressed here once, then taken back in Train or Food): free to press again (Codex)
        presenter.current.release(p.cmd);
        const txn = presenter.current.act(p, at);
        if (!txn) return; // a second tap on the same set, rest, start or meal
        const { id, result } = e.run({ ...w.action, source: 'tap' });
        sayIfNotSaved(e, id, result, w.action.label);
        undos.current.set(txn, { action: id, kind: p.cmd.kind });
        haptic.tap();
        setMs(at);
        if (afterPress.undoIn(p.cmd) === 'note') {
          // the workout comes up over the home; its Undo goes with it, in the note above everything
          setTimeout(expandWorkout, 0);
          toast(lang === 'en' ? `Started ${p.title}` : `${p.title} er startet`, () => doUndo(txn), lang === 'en' ? 'Undo' : 'Fortryd', { key: id });
        }
      };
      // Start waits for writes still on their way, as Train's Start does: an Undo bringing a thrown-away workout back
      // isn't in memory until it lands, and two open workouts must never happen (Codex)
      if (p.cmd.kind === 'start') {
        if (starting.current) return;
        starting.current = true;
        void e.settle().then(() => write(Date.now())).finally(() => { starting.current = false; });
        return;
      }
      write(now);
      return;
    }
    if (logged && undo) { doUndo(undo); return; }
    if (p.cmd.kind === 'open') { go('train'); return; }
    const txn = presenter.current.act(p, now);
    if (!txn) return; // this exact meal, set or rest was already done
    const s = live.current;
    undos.current.set(txn, { world: s.world, kind: p.cmd.kind });
    const r = apply(s.world, p.cmd, s.clock, now);
    setState({ ...s, world: r.world });
    if (r.finish) { haptic.success(); startFlight(); } else haptic.tap();
    setVersion((v) => v + 1);
    setMs(now);
  }, [startFlight, real, data, day]); // eslint-disable-line react-hooks/exhaustive-deps
  const doUndo = (txn: string) => {
    const before = undos.current.get(txn);
    if (!before) return;
    undos.current.delete(txn);
    presenter.current.undo(txn);
    if (before.action) {
      const e = data.e;
      // the engine's own Undo of that one action; one it can't take back (changed since) is said, never silent
      if (e) void e.undo(before.action).then((r) => { if (r.status === 'failed' || r.status === 'conflict') toast(lang === 'en' ? "Couldn't undo that." : 'Det kunne ikke fortrydes.'); });
    } else if (before.world) {
      const world = before.world;
      setState((s) => ({ ...s, world }));
    }
    setVersion((v) => v + 1);
    setMs(Date.now());
    haptic.select();
  };

  return (
    <Page shown={shown} undoKind={shown.undo ? undos.current.get(shown.undo)?.kind : undefined} lang={lang} world={world} clock={real ? null : clock} ms={ms} flying={flying} placesRef={placesRef} onPlace={onPlace} onMelted={onMelted} onStay={onStay}
      onPress={press} onUndo={doUndo} onNext={() => moveTo(at + 1 >= MOMENTS.length ? -1 : at + 1)}
      onLang={() => setShownLang(lang === 'en' ? 'da' : 'en')} />
  );
}

function Page({ shown, undoKind, lang, world, clock, ms, flying, placesRef, onPlace, onMelted, onStay, onPress, onUndo, onNext, onLang }: {
  /** clock: the sample day's, or null on his data (the phone's own time and the page's own place) */
  shown: Shown; undoKind?: Pill['cmd']['kind']; lang: Lang; world: World; clock: Clock | null; ms: number; flying: boolean;
  placesRef: React.RefObject<PlacesHandle | null>; onPlace: (name: string) => void; onMelted: (to: string) => void; onStay: () => void;
  onPress: (p: Pill, logged: boolean, undo?: string) => void; onUndo: (txn: string) => void; onNext: () => void; onLang: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const { tab, stack, mini } = useNav();
  const onHome = tab === 'home' && !stack.length;

  const [up, setUp] = useState(false);
  const [failed, setFailed] = useState(false);
  // the picture gave up (the still one shows): a melt it was asked for won't answer, so the result rises now
  useEffect(() => { if (failed) onStay(); }, [failed, onStay]);
  // a page that never lights (no WebGL on this phone) falls back to the still picture, so the ink always has its sky
  // (10 s counted only while the home is in front and the app open: under a tab, the Coach, the open workout or away the
  // page waits on purpose)
  const covered = usePictureCovered();
  const seen = onHome && !covered;
  const unlit = useRef(0);
  useEffect(() => {
    if (up || failed || !seen) return;
    // counted in milliseconds of the app being open (a steady clock, so a phone clock correction can't jump it): from the later of the last tick and the app's return
    let last = performance.now();
    let since: number | null = AppState.currentState === 'active' ? last : null;
    const sub = AppState.addEventListener('change', (st) => { since = st === 'active' ? performance.now() : null; });
    const t = setInterval(() => {
      const now = performance.now();
      if (since != null) unlit.current += now - Math.max(last, since);
      last = now;
      if (unlit.current >= 10000) setFailed(true);
    }, 1000);
    return () => { clearInterval(t); sub.remove(); };
  }, [up, failed, seen]);
  const hourAt = (t: number) => { if (clock) return hourOf(clock, t); const d = new Date(t); return d.getHours() + d.getMinutes() / 60; };
  const hour = hourAt(ms);
  // before the page has measured its own contrast: day glass from 8 to 16, smoked otherwise
  const [pageTone, setPageTone] = useState<Tone | null>(null);
  const tone: Tone = pageTone ?? (hour >= 8 && hour < 16 ? 'light' : 'dark');
  const [numRect, setNumRect] = useState<NumRect | null>(null);

  // the glass and the ink follow the place's light, crossfading over 0.6 s (DESIGN.md 3)
  const g = useSharedValue(tone === 'dark' ? 1 : 0);
  useEffect(() => { g.value = withTiming(tone === 'dark' ? 1 : 0, { duration: reduced ? 0 : 600 }); }, [tone, g, reduced]);
  useEffect(() => { setHomeGlass(onHome ? tone : null); }, [tone, onHome]);
  useEffect(() => () => setHomeGlass(null), []);

  // the page: paused while a tab covers the home; the place and hour of the moment
  // the picture stops while a tab, the Coach or the open workout covers the home (a melt already on its way plays out,
  // so the result names the place the page lands on); coming back, it holds still while what covered it moves away,
  // and starts drawing after, so that motion runs at the screen's full rate (measured 14 Dec: with the picture drawing,
  // only 4 in 10 frames of the home's motion were on time at 120 Hz; with it still, all but a few)
  // (after a melt under a cover, the picture draws a second more, so the page has drawn the new place before it stops)
  const wasFlying = useRef(false);
  useEffect(() => {
    const p = placesRef.current;
    const after = wasFlying.current && !flying;
    wasFlying.current = flying;
    // held first, so no frame starts between the two (never before it is lit; a finger already down keeps its own hold)
    if (seen && up && !fingerDown()) p?.hold(HOLD_MS);
    if (seen || flying) { p?.pause(false); return; }
    if (!after) { p?.pause(true); return; }
    const t = setTimeout(() => p?.pause(true), 1000);
    return () => clearTimeout(t);
  }, [seen, flying, up, placesRef]);
  // on his data the page keeps its own place and the real clock; the sample day sets both
  const minute = clock ? Math.floor(minutes(clock, ms)) : -1;
  useEffect(() => {
    if (up) placesRef.current?.scene(clock ? { place: world.place, hour: hourOf(clock, Date.now()), ...WHERE } : { hour: null, ...WHERE });
  }, [up, clock, world.place, placesRef]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (up && clock) placesRef.current?.scene({ hour: hourOf(clock, Date.now()) }); }, [up, minute]); // eslint-disable-line react-hooks/exhaustive-deps

  // the number: drawn by the page, sinking while the place flies
  const spec = flying || !shown.num ? null : numSpec(shown.num);
  const specKey = JSON.stringify(spec);
  useEffect(() => { if (up) placesRef.current?.num(spec); }, [up, specKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // the frost reaches as high as the pill needs; without a pill it sits lower
  const hasPill = !!shown.pill && !flying;
  // every note the home raises (Undo, a failed save, a workout thrown away) stands above the pill, never on it
  useEffect(() => { setDock('home', homeDock(hasPill)); }, [hasPill]);
  useEffect(() => () => setDock('home', 0), []);
  // a minimised workout's bar sits above the tab bar: the pill rises over it and the frost reaches as much higher
  const frostY = (hasPill ? FROST.pill[tone] : FROST.pill[tone] + FROST.none) / FRAME_H - (hasPill ? mini / height : 0);
  useEffect(() => { if (up) placesRef.current?.frost(frostY); }, [up, frostY, placesRef]);
  const tintTop = useSharedValue(frostY * height);
  useEffect(() => { tintTop.value = withSpring(frostY * height, springs.calm); }, [frostY, height, tintTop]);
  const tintStyle = useAnimatedStyle(() => ({ top: tintTop.value }));
  const tintDark = useAnimatedStyle(() => ({ opacity: g.value }));
  const scrim = useAnimatedStyle(() => ({ opacity: g.value }));

  // everything over the place fades for a flight (0.25 s) and back after it
  const ui = useSharedValue(1);
  useEffect(() => { ui.value = withTiming(flying ? 0 : 1, { duration: flying ? 250 : 380 }); }, [flying, ui]);
  const uiStyle = useAnimatedStyle(() => ({ opacity: ui.value }));

  const ink = useAnimatedStyle(() => ({ color: interpolateColor(g.value, [0, 1], [OVER.light.ink, OVER.dark.ink]) }));
  const soft = useAnimatedStyle(() => ({ color: interpolateColor(g.value, [0, 1], [OVER.light.soft, OVER.dark.soft]) }));
  const o = OVER[tone];
  const glow = { textShadowColor: o.glow, textShadowRadius: o.glowR, textShadowOffset: { width: 0, height: o.glowY } };

  const top = insets.top + 26; // the frames' 66 under a 40 px status bar
  const pillBottom = insets.bottom + SIZE.tabGap + SIZE.tabBar + 16 + mini;
  const date = clock ? dateLine(clock, ms, lang) : todayLine(ms, lang);
  const w = WORDS[lang];

  // while a workout is on, the journey's next place is kept loaded, so finishing it melts there at once
  const inWorkout = !!shown.pill && 'workoutId' in shown.pill.cmd;
  // (and 2 s after: the last set ends the workout 0.25 s before the melt asks for the place, which the page then keeps)
  useEffect(() => {
    if (!up) return;
    if (inWorkout) { placesRef.current?.next(true); return; }
    const t = setTimeout(() => placesRef.current?.next(false), 2000);
    return () => clearTimeout(t);
  }, [up, inWorkout, placesRef]);

  // a finger on the app holds the picture still (at most 10 s, should the lift never come), and it stays still while
  // what the touch set moving settles
  useEffect(() => {
    // (not before the picture is lit: its first frame must not wait on a finger)
    if (!up) return;
    listenPictureTouch((down) => placesRef.current?.hold(down ? 10000 : HOLD_MS));
    return () => listenPictureTouch(null);
  }, [up, placesRef]);
  return (
    <View style={{ flex: 1, backgroundColor: '#0b1020' }}>
      {onHome && <StatusBar style={tone === 'light' ? 'dark' : 'light'} />}
      {failed ? (
        <Image source={WALLPAPERS[tone === 'light' ? 'day' : 'evening'].sharp} resizeMode="cover" style={{ position: 'absolute', left: 0, top: 0, width, height }} />
      ) : (
        <Places ref={placesRef} onReady={() => setUp(true)} onTone={setPageTone} onPlace={onPlace} onMelted={onMelted} onStay={onStay} onFail={() => setFailed(true)}
          onNum={setNumRect} onNumTone={() => {}} />
      )}
      {/* white ink over a bright patch of sky needs help: a soft dark wash behind the top rows, only after dusk */}
      <Animated.View pointerEvents="none" style={[styles.scrim, scrim]} />
      {/* the frost's foot takes the place's own colour */}
      <Animated.View pointerEvents="none" style={[styles.tint, tintStyle, { backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0) 0%, ${TINT.light} 55%)` }]} />
      <Animated.View pointerEvents="none" style={[styles.tint, tintStyle, tintDark, { backgroundImage: `linear-gradient(to bottom, rgba(0,0,0,0) 0%, ${TINT.dark} 55%)` }]} />

      <Animated.View pointerEvents={flying ? 'none' : 'box-none'} style={[StyleSheet.absoluteFill, uiStyle]}>
        {/* the date, then the line */}
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 24, right: 60, top }}>
          <Press label={date} onPress={() => {}} onLongPress={onNext} style={{ alignSelf: 'flex-start', paddingVertical: 4, marginVertical: -4 }}>
            <Animated.Text maxFontSizeMultiplier={1.3} style={[styles.date, soft, glow]}>{date}</Animated.Text>
          </Press>
          <LineSlot text={flying ? undefined : shown.line} ink={ink} glow={glow} reduced={reduced} />
        </View>
        {/* You: a plain glyph, 48 dp to touch */}
        <Press label={w.you} onPress={openYou} onLongPress={onLang} style={{ position: 'absolute', right: 12, top: top - 12, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="you" color={o.ink} size={25} />
        </Press>
        {/* the number is drawn by the page; this is its button (label and value read together) */}
        {shown.num && numRect && !flying && (
          <Press label={shown.num.spoken} onPress={() => go(shown.num!.tab)}
            style={{ position: 'absolute', left: numRect.x, top: numRect.y, width: Math.max(48, numRect.w), height: Math.max(48, numRect.h) }}>
            <View />
          </Press>
        )}
        <PillSlot shown={flying ? undefined : shown} undoKind={undoKind} g={g} bottom={pillBottom} reduced={reduced} words={w}
          onPress={onPress} onUndo={onUndo} />
      </Animated.View>
    </View>
  );
}

// ── The line ───────────────────────────────────────────────
// A story changes: the old line lifts 6 px and fades, the new one rises 8 px into place. A line that stays doesn't move.

type TextGlow = { textShadowColor: string; textShadowRadius: number; textShadowOffset: { width: number; height: number } };

function LineSlot({ text, ink, glow, reduced }: { text?: string; ink: ReturnType<typeof useAnimatedStyle>; glow: TextGlow; reduced: boolean }) {
  const seq = useRef(0);
  const [items, setItems] = useState<{ id: number; text: string; out?: boolean }[]>(() => (text ? [{ id: 0, text }] : []));
  const last = useRef(text);
  useEffect(() => {
    if (text === last.current) return;
    last.current = text;
    setItems((xs) => [...xs.map((x) => ({ ...x, out: true })), ...(text ? [{ id: ++seq.current, text }] : [])]);
  }, [text]);
  const gone = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  return (
    <View style={{ marginTop: 8 }}>
      {items.map((x) => <LineItem key={x.id} id={x.id} text={x.text} out={!!x.out} ink={ink} glow={glow} reduced={reduced} onGone={gone} />)}
    </View>
  );
}

function LineItem({ id, text, out, ink, glow, reduced, onGone }: {
  id: number; text: string; out: boolean; ink: ReturnType<typeof useAnimatedStyle>; glow: TextGlow; reduced: boolean; onGone: (id: number) => void;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    if (!out) p.value = withSpring(1, springs.calm);
    else p.value = withSpring(0, springs.calm, (done) => { if (done) scheduleOnRN(onGone, id); });
  }, [out, p, id, onGone]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: [{ translateY: reduced ? 0 : out ? -(1 - p.value) * 6 : (1 - p.value) * 8 }],
  }));
  // a line that would pass two lines at a large text size lets its sentence flow, then drops its last sentence
  const choices = useMemo(() => lineChoices(text), [text]);
  const [pick, setPick] = useState(0);
  useEffect(() => setPick(0), [choices]);
  const onLayout = (e: TextLayoutEvent) => { if (e.nativeEvent.lines.length > 2 && pick < choices.length - 1) setPick((k) => k + 1); };
  const last = pick >= choices.length - 1;
  const shownText = choices[Math.min(pick, choices.length - 1)];
  return (
    <Animated.View style={[out ? { position: 'absolute', left: 0, right: 0, top: 0 } : null, style]}>
      <Press label={shownText} onPress={() => openCoach(flat(text))} style={{ alignSelf: 'flex-start' }}>
        <Animated.Text maxFontSizeMultiplier={1.3} onTextLayout={onLayout} numberOfLines={last ? 2 : undefined} adjustsFontSizeToFit={last} minimumFontScale={0.75}
          style={[styles.line, ink, glow]}>{shownText}</Animated.Text>
      </Press>
    </Animated.View>
  );
}

// ── The pill ───────────────────────────────────────────────
// Arrives from 12 px lower with a fade and morphs in place when its content changes. After Log it shows "Logged" with
// Undo for 4 s, then slides down behind the bar. A running workout's pill keeps Undo beside its button for those 4 s.

interface PillView { pill: Pill; logged: boolean; undo?: string; undoKind?: Pill['cmd']['kind']; key: string }

function PillSlot({ shown, undoKind, g, bottom, reduced, words, onPress, onUndo }: {
  shown?: Shown; undoKind?: Pill['cmd']['kind']; g: SharedValue<number>; bottom: number; reduced: boolean; words: (typeof WORDS)[Lang];
  onPress: (p: Pill, logged: boolean, undo?: string) => void; onUndo: (txn: string) => void;
}) {
  const now: PillView | null = shown?.pill
    ? { pill: shown.pill, logged: !!shown.logged, undo: shown.undo, undoKind, key: occurrence(shown.pill.cmd) + (shown.logged ? ':logged' : '') }
    : null;
  const [view, setView] = useState<PillView | null>(now);
  const vis = useSharedValue(now ? 1 : 0);
  const down = useSharedValue(0); // 1: leaving down behind the bar
  const wasLogged = useRef(false);
  useEffect(() => {
    if (now) {
      setView(now);
      wasLogged.current = now.logged;
      if (vis.value < 1) { down.value = 0; vis.value = withSpring(1, springs.calm); }
    } else if (vis.value > 0) {
      down.value = wasLogged.current ? 1 : 0;
      vis.value = withSpring(0, springs.calm, (done) => { if (done) scheduleOnRN(setView, null); });
    }
  }, [now?.key, now?.pill.title, now?.pill.detail, now?.undo]); // eslint-disable-line react-hooks/exhaustive-deps
  const box = useAnimatedStyle(() => ({
    opacity: down.value ? Math.min(1, vis.value * 1.4) : vis.value,
    transform: [{ translateY: reduced ? 0 : down.value ? (1 - vis.value) * (SIZE.tabBar + 22) : (1 - vis.value) * 12 }],
  }));
  const dayFill = useAnimatedStyle(() => ({ opacity: 1 - g.value }));
  const nightFill = useAnimatedStyle(() => ({ opacity: g.value }));
  if (!view) return null;
  const L = HOME_GLASS.light, D = HOME_GLASS.dark;
  return (
    <Animated.View style={[{ position: 'absolute', left: SIZE.side, right: SIZE.side, bottom, height: 66, borderRadius: 33, boxShadow: L.lift }, box]}>
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 33, backgroundColor: L.pill, boxShadow: L.edge }, dayFill]} />
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 33, backgroundColor: D.pill, boxShadow: D.edge }, nightFill]} />
      <Morph view={view} g={g} words={words} onPress={onPress} onUndo={onUndo} />
    </Animated.View>
  );
}

/** The pill's content; a new thing to do crossfades in place, the same thing updates in place (the rest timer). */
function Morph({ view, g, words, onPress, onUndo }: {
  view: PillView; g: SharedValue<number>; words: (typeof WORDS)[Lang];
  onPress: (p: Pill, logged: boolean, undo?: string) => void; onUndo: (txn: string) => void;
}) {
  const [items, setItems] = useState<{ id: string; view: PillView; out?: boolean }[]>([{ id: view.key, view }]);
  useEffect(() => {
    setItems((xs) => {
      const cur = xs.find((x) => !x.out);
      if (cur && cur.id === view.key) return xs.map((x) => (x === cur ? { ...x, view } : x));
      return [...xs.filter((x) => x.id !== view.key).map((x) => ({ ...x, out: true })), { id: view.key, view }];
    });
  }, [view]);
  const gone = useCallback((id: string) => setItems((xs) => xs.filter((x) => !(x.out && x.id === id))), []);
  return (
    <>
      {items.map((x) => <PillFace key={x.id + (x.out ? ':out' : '')} id={x.id} view={x.view} out={!!x.out} g={g} words={words} onPress={onPress} onUndo={onUndo} onGone={gone} />)}
    </>
  );
}

function PillFace({ id, view, out, g, words, onPress, onUndo, onGone }: {
  id: string; view: PillView; out: boolean; g: SharedValue<number>; words: (typeof WORDS)[Lang];
  onPress: (p: Pill, logged: boolean, undo?: string) => void; onUndo: (txn: string) => void; onGone: (id: string) => void;
}) {
  const p = useSharedValue(out ? 1 : 0);
  useEffect(() => {
    if (out) p.value = withTiming(0, { duration: 180 }, (done) => { if (done) scheduleOnRN(onGone, id); });
    else p.value = withTiming(1, { duration: 240 });
  }, [out, p, id, onGone]);
  const fade = useAnimatedStyle(() => ({ opacity: p.value }));
  const ink = useAnimatedStyle(() => ({ color: interpolateColor(g.value, [0, 1], [HOME_GLASS.light.ink, HOME_GLASS.dark.ink]) }));
  const soft = useAnimatedStyle(() => ({ color: interpolateColor(g.value, [0, 1], [HOME_GLASS.light.soft, HOME_GLASS.dark.soft]) }));
  const btn = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(g.value, [0, 1], [HOME_GLASS.light.button, HOME_GLASS.dark.button]) }));
  const btnInk = useAnimatedStyle(() => ({ color: interpolateColor(g.value, [0, 1], [HOME_GLASS.light.buttonInk, HOME_GLASS.dark.buttonInk]) }));
  const { pill, logged, undo, undoKind } = view;
  const after = undoKind && undoKind !== 'logMeal' && undoKind !== 'open' ? words.after[undoKind] : words.undo;
  const detail = logged ? words.logged : pill.detail;
  const button = logged ? words.undo : pill.button;
  return (
    <Animated.View pointerEvents={out ? 'none' : 'box-none'} style={[StyleSheet.absoluteFill, { flexDirection: 'row', alignItems: 'center', paddingLeft: 22, paddingRight: 10, gap: 12 }, fade]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Animated.Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2} style={[styles.pillTitle, ink]}>{pill.title}</Animated.Text>
        {/* a set just done: for 4 s the subtitle is its Undo (the timer and the button stay as they are) */}
        {!logged && undo ? (
          <Press label={words.undo} onPress={() => onUndo(undo)} style={{ alignSelf: 'flex-start', paddingVertical: 6, marginVertical: -6 }}>
            <Animated.Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2} style={[styles.pillDetail, soft]}>{after}</Animated.Text>
          </Press>
        ) : (
          // no detail to tell: the title stands alone, never an empty second line
          detail ? <Animated.Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2} style={[styles.pillDetail, soft]}>{detail}</Animated.Text> : null
        )}
      </View>
      <Press label={button} onPress={() => onPress(pill, logged, undo)} style={{ borderRadius: 23 }}>
        <Animated.View style={[{ height: 46, paddingHorizontal: 22, borderRadius: 23, justifyContent: 'center', boxShadow: '0px 4px 14px rgba(0,4,16,0.18)' }, btn]}>
          <Animated.Text maxFontSizeMultiplier={1.2} style={[styles.button, btnInk]}>{button}</Animated.Text>
        </Animated.View>
      </Press>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrim: { position: 'absolute', left: 0, right: 0, top: 0, height: 240, backgroundImage: 'linear-gradient(to bottom, rgba(6,10,30,0.34) 0%, rgba(6,10,30,0.16) 55%, rgba(6,10,30,0) 100%)' },
  tint: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  date: { fontFamily: F.medium, fontSize: 14, letterSpacing: 0.07 },
  line: { fontFamily: F.regular, fontSize: 26, lineHeight: 30.4, letterSpacing: -0.57 },
  pillTitle: { fontFamily: F.medium, fontSize: 17, letterSpacing: -0.2 },
  pillDetail: { fontFamily: F.regular, fontSize: 14, marginTop: 2 },
  button: { fontFamily: F.semibold, fontSize: 15.5, letterSpacing: -0.08 },
});

