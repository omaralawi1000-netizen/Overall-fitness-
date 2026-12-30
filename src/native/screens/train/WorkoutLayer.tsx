// The live workout, drawn over the whole app while a workout is open. It is one sheet: pulled down by its top it
// follows the finger and, let go, springs (at the finger's speed, no bounce) to where the flick would land: full screen,
// or folded away into a pill above the tab bar with the name, clock and rest. Tap or pull the pill up to come back: the
// sheet comes up out of it, under the finger. On the home the page draws that pill itself, in its own glass and in the
// very same place.
//
// Inside, two views of the same workout: Focus (the default: the next set or the rest, big on the day's picture, with
// one glass pill) and the list (each exercise as a card of sets, ExerciseCard, with the rest bar at the bottom); then
// the number pad, the exercise and set menus, and the picker for adding or swapping. Finish is held (a tap never ends a workout); the
// summary then rises in the same sheet. Rules: docs/workout.md.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Image, StyleSheet, Text, TextInput, View, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';
import Animated, { cancelAnimation, Extrapolation, FadeIn, FadeOut, interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import { pictureCover, pictureTop, pictureTouch, usePageDraws } from '../../home/Places';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AnyRecord, Session, Slot, WorkSet } from '../../../engine/model';
import {
  addExercise, adjustRest, changeSet, discardWorkout, doneSet, dropSet, isBest, logNumbers, moreSets, moveExercise, pauseWorkout, removeExercise, renameWorkout, restTime,
  resumeWorkout, setKind, skipRest, swapExercise, undoneSet,
} from '../../../engine/liveWorkout';
import { finishWorkout } from '../../../engine/logWorkout';
import {
  blockOf, bestsOf, countable, exerciseInfo, exerciseName, gainOnLast, nextSet, performances, pastOf, performancesByExercise, restNow, shownSets, suggest, summarize, tally,
  type ExerciseInfo, type Summary as Sum,
} from '../../../engine/training';
import { fmtNum, kgToDisplay } from '../../../engine/units';
import { elapsedMs, restLeftMs, runs, screenOnUntil, setsOf, shownMs } from '../../../engine/workout';
import { nearestSnap, rubberClamp, rubberClampSlope } from '../../../motion/physics';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';
import { INK, WALLPAPERS } from '../../home/look';
import { Backdrop } from '../../ui/Screen';
import { DATA, SIZE, useBarLook, useLook, type Ink } from '../../ui/theme';
import { provide, SAME_TAP_MS, setCover, setFoot, setMini, toast, useNav } from '../../nav';
import { bringInSets, setsWaiting } from '../../data/liveWorkout';
import { act, atTap, beginWorkout, onLayer, useNow, useTrain } from './data';
import { ExerciseCard, type RowView } from './ExerciseCard';
import { haptic } from '../../ui/haptics';
import { coachOpen } from '../../coach/open';
import { useScreenOn } from '../../ui/keepAwake';
import { HoldButton } from './HoldButton';
import { Focus } from './Focus';
import { F, M, NUM, R, useC, useStyles, type Pal } from './look';
import { Menu } from './Menu';
import { Pad, type PadTarget, type Values } from './Pad';
import { Picker, muscleName } from './Picker';
import { OVER_MS, RestBar } from './RestBar';
import { Summary } from './Summary';
import { hung, nextLine, clock, t, w, type Lang } from './words';
import { Scrolls } from '../../ui/scroll';

const MINI = 64;
/** Folded away it is a pill, in the size and place of the one on the Home. */
const PILL_SIDE = 14, PILL_GAP = 12;

/** A callback that keeps one identity across renders but always runs the latest code, so the set rows (memoised by
 *  value) don't redraw on every change elsewhere in the workout. */
function useStable<A extends unknown[]>(f: (...a: A) => void): (...a: A) => void {
  const r = useRef(f);
  r.current = f;
  return useCallback((...a: A) => r.current(...a), []);
}

/** Name · clock, ticking on its own so the rest of the sheet doesn't redraw every second. */
function Clock({ session, records, style }: { session: Session; records: AnyRecord[]; style: StyleProp<TextStyle> }) {
  const now = useNow(1000);
  return <Text style={[style, NUM]}>{clock(shownMs(records, session, now))}</Text>;
}
/** The rest on the small bar, in the bar's ink; "Go" in the green that reads on the bar's own tone (light or dark glass). */
function MiniRest({ session, lang, ink }: { session: Session; lang: Lang; ink: Ink }) {
  const C = useC();
  const s = useStyles(mk, C);
  const go = DATA.train.on[ink === INK.light ? 'light' : 'dark'];
  const now = useNow(250);
  const left = restLeftMs(session.rest, now);
  if (session.state === 'paused') return <Text style={[s.miniRest, { color: ink.soft }]}>{t(lang, 'paused')}</Text>;
  if (left === null || left <= -OVER_MS) return null;
  return <Text style={[s.miniRest, NUM, { color: left <= 0 ? go : ink.ink }]}>{left > 0 ? `${t(lang, 'rest')} ${clock(left + 999)}` : t(lang, 'go')}</Text>;
}

/** The exercise whose set was ticked last (where the rest came from). */
function lastDoneSlot(groups: { slot: Slot; sets: WorkSet[] }[]): string | undefined {
  let at = -1, id: string | undefined;
  for (const g of groups) for (const x of g.sets) if (x.done && x.done.at > at) { at = x.done.at; id = g.slot.id; }
  return id;
}

/** Why today asks for these numbers, in one line. Your own body with nothing hung on it is always one more rep: nothing to say. */
function aimText(x: ExerciseInfo, { kind, cutShort, from }: ReturnType<typeof suggest>, first: { repMin?: number; repMax?: number; kg?: number } | undefined, prevKg: number | undefined, lang: Lang, unit: 'kg' | 'lb'): string | null {
  if (x.logType !== 'weightReps' && !((x.logType === 'bodyweightReps' || x.logType === 'assisted') && first?.kg)) return null;
  if (cutShort) return t(lang, 'sugCutShort');
  if (kind === 'first') return t(lang, 'firstTime', { a: first?.repMin ?? 8, b: first?.repMax ?? 12 });
  if ((kind === 'add-weight' || kind === 'less-help') && first?.kg !== undefined && from?.kg !== undefined) {
    const kg = (v: number) => `${fmtNum(kgToDisplay(v, unit), lang, 2)} ${unit}`, was = from.kg === prevKg ? t(lang, 'sugLast') : t(lang, 'sugAt', { x: kg(from.kg) });
    return t(lang, kind === 'add-weight' ? 'sugAddWeight' : 'sugLessHelp', { x: kg(Math.abs(first.kg - from.kg)), b: from.reps, was });
  }
  if (kind === 'add-reps') return t(lang, 'sugAddReps');
  if (kind === 'hold') return t(lang, 'sugHold');
  if (kind === 'usual') return t(lang, 'sugUsual');
  if (kind === 'push') return t(lang, 'sugPush');
  if (kind === 'back') return t(lang, 'sugBack');
  if (kind === 'stalled') return t(lang, 'sugStalled');
  return null;
}

export function WorkoutLayer() {
  const look = useLook();
  // small, the sheet is the tab bar's glass (the home's glass on the home), so it sits with the bar instead of on it
  const bar = useBarLook();
  const C = useC();
  const s = useStyles(mk, C);
  const d = useTrain();
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const lang = d.lang, unit = d.unit;
  const [finished, setFinished] = useState<{ id: string; name: string; sum: Sum } | null>(null);
  // nothing left to rest for: no countdown and no buzz after the last set
  const session = useMemo(() => { const s = d.open; return s?.rest && !restNow(d.records, s) ? { ...s, rest: undefined } : s; }, [d.open, d.records]);
  const visible = !!session || !!finished;
  // while a workout is open its small bar rests on the tab bar on every tab: pages keep clear of it (nav.setMini)
  useEffect(() => { setMini(session ? MINI + PILL_GAP : 0); return () => setMini(0); }, [!!session]); // eslint-disable-line react-hooks/exhaustive-deps

  useScreenOn(session ? screenOnUntil(d.records, session) : null);

  // ── the sheet's position ───────────────────────────
  // Small, the sheet rests on the floating tab bar (its whole height from the screen's bottom edge).
  const bottomInset = insets.bottom + SIZE.tabGap + SIZE.tabBar;
  const small = H - MINI - PILL_GAP - bottomInset;
  const gone = H + 24;
  const y = useSharedValue(gone);
  /** 0: Focus on the sharp picture, 1: the list (or the summary) on the blurred one */
  const listK = useSharedValue(0);
  const start = useSharedValue(0);
  /** where the sheet rests or is on its way to */
  const aim = useSharedValue(gone), dragged = useSharedValue(false);
  const [expanded, setExpanded] = useState(false);
  // open full, the workout covers the home: its picture underneath stops
  useEffect(() => { pictureCover('workout', expanded); return () => pictureCover('workout', false); }, [expanded]);
  // the clock and the battery are in the ink of what lies under them: the workout's until its edge has passed them
  const under = insets.top / 2, onTop = useCallback((on: boolean) => pictureTop('workout', on), []);
  useAnimatedReaction(() => y.value <= under, (now, was) => { if (now !== was) scheduleOnRN(onTop, now); }, [under]);
  useEffect(() => () => onTop(false), [onTop]);
  const smallRef = useRef(small);
  smallRef.current = small;
  // no velocity given: a spring already running keeps its own speed
  const to = useCallback((target: 'full' | 'small' | 'gone', velocity?: number) => {
    const v = target === 'full' ? 0 : target === 'small' ? smallRef.current : gone;
    aim.value = v;
    y.value = withSpring(v, velocity === undefined ? M.layer : { ...M.layer, velocity });
    setExpanded(target === 'full');
  }, [y, aim, gone]);
  // a workout already open when the app starts is offered as the small bar, never opened or ended for you
  // (a workout just started asks to come up before the sheet has mounted; that wish is kept until it has)
  const shownOnce = useRef(false);
  const wantFull = useRef(false);
  useEffect(() => {
    if (visible && !shownOnce.current) { shownOnce.current = true; to(wantFull.current ? 'full' : 'small'); wantFull.current = false; }
    if (!visible) { shownOnce.current = false; to('gone'); }
  }, [visible, to]);
  // the home and the Coach start a workout through the app's navigation
  useEffect(() => provide({ startWorkout: (id) => { void beginWorkout(id); } }), []);
  useEffect(() => onLayer(() => { if (shownOnce.current) to('full'); else wantFull.current = true; }), [to]);

  const landed = (end: number) => setExpanded(end === 0);
  const grip: Parameters<typeof usePanGesture>[0] = {
    activeOffsetY: [-6, 6],
    failOffsetX: [-30, 30],
    // a moving sheet is caught where it is, the moment the finger lands
    onBegin: () => { 'worklet'; dragged.value = false; cancelAnimation(y); scheduleOnRN(pictureTouch, true); },
    // (the home's picture holds still while the sheet is dragged over it)
    // caught and never dragged: it goes on to where it was going, never left standing halfway
    onFinalize: () => { 'worklet'; scheduleOnRN(pictureTouch, false); if (!dragged.value && y.value !== aim.value) y.value = withSpring(aim.value, M.layer); },
    onActivate: (e) => { 'worklet'; dragged.value = true; start.value = y.value - e.translationY; },
    onUpdate: (e) => { 'worklet'; y.value = rubberClamp(start.value + e.translationY, 0, small, H); },
    onDeactivate: (e) => {
      'worklet';
      const end = nearestSnap(y.value, e.velocityY, [0, small]);
      // past an edge the sheet moved slower than the finger (the rubber band): it starts at its own speed, not the finger's
      const v = e.velocityY * rubberClampSlope(start.value + e.translationY, 0, small, H);
      aim.value = end;
      y.value = withSpring(end, { ...M.layer, velocity: v });
      scheduleOnRN(landed, end);
    },
  };
  // Small, the sheet must stop at the tab bar's top edge. Its clipping frame rises by the tab bar's height as the sheet
  // comes down (and the sheet moves the same amount the other way), so the cut-off line travels with transforms only.
  const lift = (v: number) => { 'worklet'; return bottomInset * interpolate(v, [0, small], [0, 1], Extrapolation.CLAMP); };
  const frame = useAnimatedStyle(() => ({ transform: [{ translateY: -lift(y.value) }] }));
  const { tab, stack } = useNav();
  const inPill = usePageDraws() && tab === 'home' && !stack.length;
  // the sheet's header and the pill are pulled the same way. Where the page draws the pill, this one takes no finger at all:
  // the gesture library hands a drag its touches even when what lies in it lets them through (pointerEvents), so a swipe up
  // for the widgets that began on the running workout opened the workout (OnePlus, 30 Dec)
  const pillGrip = Object.assign({}, grip, { enabled: !inPill && !expanded });   // (the worklets compiler can't read a spread in a gesture's settings)
  const pan = usePanGesture(grip), pillPan = usePanGesture(pillGrip);
  const pill = useSharedValue(inPill ? 1 : 0);
  useEffect(() => { pill.value = withTiming(inPill ? 1 : 0, { duration: inPill ? 160 : 110 }); }, [inPill, pill]);
  /** 1 when it is folded away, 0 from a good quarter of the way up; the summary leaves whole */
  const done = !!finished;
  const folded = (v: number) => { 'worklet'; return interpolate(v, [small * 0.72, small], [0, 1], Extrapolation.CLAMP); };
  const sheet = useAnimatedStyle(() => ({
    opacity: done ? 1 : 1 - folded(y.value),
    transform: [{ translateY: y.value + lift(y.value) }],
    borderRadius: interpolate(y.value, [0, 60], [0, R.sheet], Extrapolation.CLAMP),
  }), [done, small]);
  // the pill comes as the sheet goes, on one value, and moves with it; on the home the page draws its own
  const miniOnly = useAnimatedStyle(() => ({ opacity: (1 - pill.value) * folded(y.value), transform: [{ translateY: y.value - small }] }), [small]);
  const room = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, small], [1, 0], Extrapolation.CLAMP) }));
  // the header's glass: clear over the picture in Focus, there in the list
  const topGlass = useAnimatedStyle(() => ({ opacity: listK.value }));

  // ── sheets inside ───────────────────────────────────
  const [pad, setPad] = useState<{ target: PadTarget; set: WorkSet; slot: Slot } | null>(null);
  const padCloseRef = useRef<(() => void) | null>(null);
  const [picker, setPicker] = useState<{ mode: 'add' | 'swap'; slot?: Slot } | null>(null);
  const picked = useRef<typeof picker>(null);
  const [exMenu, setExMenu] = useState<Slot | null>(null);
  const [setMenu, setSetMenu] = useState<{ set: WorkSet; label: string } | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [bests, setBests] = useState<Set<string>>(new Set());
  useEffect(() => { if (!session) setBests(new Set()); }, [session?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // finished on the lock screen with one of these open: it goes with its workout, and never comes up over the next one
  useEffect(() => { setPad(null); setPicker(null); setExMenu(null); setSetMenu(null); setNaming(null); }, [session?.id]);

  // one thing at a time on the day's sharp picture (Focus), or every set in a list on the blurred one; the picture,
  // the header's glass and the two views cross-fade on one value
  const [mode, setMode] = useState<'focus' | 'list'>('focus');
  const [headH, setHeadH] = useState(0);
  useEffect(() => setMode('focus'), [session?.id]);
  // full, a note stands above this sheet's own buttons, whatever tab lies under it: Focus's pill (16 + 84) and "All exercises"
  // over it (12 + 40), or the list's rest bar (12 + 76)
  useEffect(() => { setFoot(!expanded ? 0 : mode === 'focus' && !finished ? 152 : 88); return () => setFoot(0); }, [expanded, mode, finished]);
  // its own sheets have their buttons where the note stands (nav.setCover)
  const sheetUp = !!pad || !!picker || !!exMenu || !!setMenu || naming !== null;
  useEffect(() => { setCover(sheetUp); return () => setCover(false); }, [sheetUp]);
  useEffect(() => { listK.value = withTiming(mode === 'list' || finished ? 1 : 0, { duration: 280 }); }, [mode, finished, listK]);
  const sharp = useAnimatedStyle(() => ({ opacity: 1 - listK.value }));
  // the day's picture goes only in the last stretch before the sheet is small, so the body never turns see-through over
  // the page below while it is still tall; the summary keeps it all the way off the screen
  const picture = useAnimatedStyle(() => ({ opacity: done ? 1 : interpolate(y.value, [small * 0.85, small], [1, 0], Extrapolation.CLAMP) }), [done, small]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!visible || coachOpen()) return false; // the Coach lies over it and closes first
      if (pad) { if (padCloseRef.current) padCloseRef.current(); else setPad(null); return true; }
      if (picker) { setPicker(null); return true; }
      if (exMenu) { setExMenu(null); return true; }
      if (setMenu) { setSetMenu(null); return true; }
      if (naming !== null) { setNaming(null); return true; }
      if (finished) { closeSummary(); return true; }
      if (expanded && mode === 'list') { setMode('focus'); return true; }
      if (expanded) { to('small'); return true; }
      return false;
    });
    return () => sub.remove();
  });

  // ── what's on screen ────────────────────────────────
  const view = useMemo(() => {
    if (!session) return null;
    const groups = setsOf(d.records, session.id);
    const next = nextSet(d.records, session.id);
    const history = performancesByExercise(d.records, groups.map((g) => g.slot.exerciseId), session.id);
    const together = runs(groups.map((g) => ({ slot: g.slot, supersetGroup: g.slot.supersetGroup })));
    const cards = groups.map((g) => {
      const x = exerciseInfo(g.slot.exerciseId, d.records);
      const past = pastOf(history.get(g.slot.exerciseId) ?? [], blockOf(d.records, g.slot));
      const prevSets = past[0]?.sets.filter(countable).map((s) => s.done!) ?? [];
      const rows: RowView[] = shownSets(g.sets, prevSets).map(({ set, number, prev, values }) => {
        const warm = number === null;
        const label = warm ? t(lang, 'warm') : String(number);
        const g2 = set.done && !warm ? gainOnLast(x.logType, set.done, prev) : null;
        const gain = !g2 ? null : g2.kg ? `${g2.kg > 0 ? '+' : '−'}${fmtNum(kgToDisplay(Math.abs(g2.kg), unit), lang, 2)} ${unit}` : g2.reps ? `+${g2.reps} ${t(lang, 'reps')}` : g2.durationSec ? `+${g2.durationSec} s` : `+${g2.distanceM} m`;
        return { set, values, prev, current: next?.set.id === set.id, best: bests.has(set.id), gain, label };
      });
      const firstWork = g.sets.find((s) => s.type === 'working' && !s.done);
      const sug = suggest(x, past, { min: firstWork?.planned?.repMin ?? 8, max: firstWork?.planned?.repMax ?? 12 }, session.startedAt);
      const aim = g.sets.some((s) => s.done) ? null : aimText(x, sug, firstWork?.planned, prevSets[0]?.kg, lang, unit);
      const sub = prevSets.length ? `${t(lang, 'lastTime')}: ${prevSets.map((p) => (p.kg && x.logType === 'bodyweightReps' ? hung(p, unit, lang, true) : p.kg ? `${w(p.kg, unit, lang)}×${p.reps ?? '–'}` : `${p.reps ?? p.durationSec ?? '–'}`)).join('  ')}` : x.muscles.slice(0, 3).map((m) => muscleName(m, lang)).join(' · ');
      // what it is done in turn with, so the set that comes next makes sense
      const mates = (together.find((run) => run.some((k) => k.slot.id === g.slot.id)) ?? []).filter((k) => k.slot.id !== g.slot.id && k.slot.exerciseId !== g.slot.exerciseId).map((k) => exerciseName(exerciseInfo(k.slot.exerciseId, d.records), lang));
      const turn = mates.length ? t(lang, 'inTurn', { x: mates.join(lang === 'da' ? ' og ' : ' and ') }) : '';
      return { slot: g.slot, x, rows, aim, sub, turn, sets: g.sets, prevSets };
    });
    const tl = tally(d.records, session.id);
    let nextText: string | null = null, nextShort = '', nextSub = '';
    if (next) {
      const card = cards.find((c) => c.slot.id === next.slot.id)!;
      const row = card.rows.find((r) => r.set.id === next.set.id)!;
      const line = nextLine(card.x, row.set, row.label, row.values, unit, lang);
      nextText = `${line.name} · ${line.set}`;
      nextShort = card.slot.id === lastDoneSlot(groups) ? line.set : line.name;
      nextSub = line.numbers;
    }
    return { cards, tl, next, nextText, nextShort, nextSub };
  }, [d.records, session, lang, unit, bests]);

  // keep the next set in view: when it moves to another exercise, glide that card up
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const cardY = useRef(new Map<string, number>());
  const lastNextSlot = useRef<string | undefined>(undefined);
  useEffect(() => {
    const id = view?.next?.slot.id;
    if (id && lastNextSlot.current && id !== lastNextSlot.current && expanded) {
      const yy = cardY.current.get(id);
      if (yy !== undefined) setTimeout(() => scroll.current?.scrollTo({ y: Math.max(0, yy - 12), animated: true }), 420);
    }
    lastNextSlot.current = id;
  }, [view?.next?.slot.id, expanded]);

  // opening the list, the next set's exercise is the one in view
  useEffect(() => {
    if (mode !== 'list') return;
    const id = view?.next?.slot.id;
    const t0 = setTimeout(() => { const yy = id ? cardY.current.get(id) : undefined; if (yy) scroll.current?.scrollTo({ y: Math.max(0, yy - 12), animated: false }); }, 60);
    return () => clearTimeout(t0);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── actions ─────────────────────────────────────────
  const name = (x: ExerciseInfo) => exerciseName(x, lang);
  const cardOf = (setId: string) => view?.cards.find((c) => c.sets.some((s) => s.id === setId));

  const notBest = (id: string) => setBests((b) => { const n = new Set(b); n.delete(id); return n; });
  const logSet = (set: WorkSet, typed?: Values) => {
    // from the pad: a set logged on the lock screen while it was open takes the pad's numbers
    const r = typed ? logNumbers(atTap(), set.id, typed) : doneSet(atTap(), set.id);
    if (!r.ok) { if (r.why === 'empty') openPad(set); return; } // nothing to log yet: ask for the numbers
    haptic.tap();
    if ('best' in r && r.best) { setBests((b) => new Set(b).add(set.id)); setTimeout(haptic.success, 180); }
    act(r);
  };
  // a hurried double tap on a row's tick logged the set and took it back again
  const ticked = useRef({ id: '', at: 0 });
  const tick = (set: WorkSet) => {
    const again = ticked.current.id === set.id && Date.now() - ticked.current.at < SAME_TAP_MS;
    ticked.current = { id: set.id, at: Date.now() };
    if (again) return;
    if (!set.done) { logSet(set); return; }
    notBest(set.id);
    act(undoneSet(atTap(), set.id));
  };
  const onTick = useStable(tick);
  const onMenu = useStable((set: WorkSet) => setSetMenu({ set, label: cardOf(set.id)?.rows.find((r) => r.set.id === set.id)?.label ?? '' }));
  const onEdit = useStable((set: WorkSet, at: number) => openPad(set, at));
  const openPad = (set: WorkSet, at = 0) => {
    const c = cardOf(set.id);
    if (!c) return;
    const row = c.rows.find((r) => r.set.id === set.id)!;
    const prev = row.prev ? `${t(lang, 'last')} ${row.prev.kg && c.x.logType === 'bodyweightReps' ? hung(row.prev, unit, lang) : `${row.prev.kg ? `${w(row.prev.kg, unit, lang)} ${unit} × ` : ''}${row.prev.reps ?? row.prev.durationSec ?? ''}`}` : '';
    setPad({ set, slot: c.slot, target: { title: name(c.x), sub: [set.type === 'warmup' ? t(lang, 'warmup') : `${t(lang, 'set')} ${row.label}`, prev].filter(Boolean).join(' · '), logType: c.x.logType, values: row.values, done: !!set.done, at } });
  };
  // logged with Done in the notification while its pad stood open: "Log set" was still there on a set that was done (OnePlus, 29 Dec)
  const padDone = !!pad && !!cardOf(pad.set.id)?.sets.find((x) => x.id === pad.set.id)?.done;
  useEffect(() => { setPad((p) => (p && p.target.done !== padDone ? { ...p, target: { ...p.target, done: padDone } } : p)); }, [padDone]);
  const save = (setId: string, v: Values) => {
    act(changeSet(atTap(), setId, v));
    // the star goes with the numbers as they are now
    if (isBest(atTap(), setId)) setBests((b) => new Set(b).add(setId)); else notBest(setId);
  };
  const padClose = (v: Values | null) => {
    const p = pad;
    setPad(null);
    if (p && v) save(p.set.id, v);
  };
  const padSave = (v: Values) => {
    const p = pad;
    setPad(null);
    if (p) save(p.set.id, v);
  };
  const padLog = (v: Values) => { const p = pad; setPad(null); if (p) logSet(p.set, v); };

  const discard = () => { if (session) act(discardWorkout(atTap(), session.id), t(lang, 'thrownAway')); };
  const finish = () => {
    if (!session || !view) return;
    if (view.tl.done > 0) { finishNow(session); return; }
    if (!setsWaiting(session.id)) { discard(); return; }
    // one was logged on the lock screen and isn't in yet: it comes in first, and is never thrown away as "nothing logged"
    void bringInSets(session.id).then((all) => (all ? finishNow(session) : toast(t(lang, 'notSaved'))), () => toast(t(lang, 'notSaved')));
  };
  const finishNow = (session: Session) => {
    // the summary shows at once; if the save fails the workout comes back (the engine takes the change back) and so must
    // the sheet, with a note, instead of a summary of a workout that isn't saved
    // only this workout's summary goes: a late failure never clears the summary of one finished after it
    const sid = session.id;
    // left open and forgotten, it ends at its last ticked set (logWorkout.ts)
    if (!act(finishWorkout(atTap(), sid), undefined, () => { setFinished((f) => (f?.id === sid ? null : f)); toast(t(lang, 'notSaved')); })) return;
    const records = d.e?.allRecords() ?? d.records;
    const over = records.find((r) => r.id === sid) as Session;
    setFinished({ id: sid, name: session.name, sum: summarize(records, sid, elapsedMs(over, Date.now())) });
    to('full');
  };
  const closeSummary = () => {
    aim.value = gone;
    y.value = withSpring(gone, M.layer, (fin) => { if (fin) scheduleOnRN(setFinished, null); });
  };

  const exCard = exMenu ? view?.cards.find((c) => c.slot.id === exMenu.id) : undefined;
  const exBests = useMemo(() => (exMenu ? bestsOf(performances(d.records, exMenu.exerciseId, session?.id).flatMap((p) => p.sets.filter(countable).map((s) => s.done!))) : null), [exMenu, d.records, session?.id]);

  if (!visible) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: C.scrim }, room]} pointerEvents="none" />
      <Animated.View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, frame]} pointerEvents="box-none">
      <Animated.View pointerEvents={inPill && !expanded ? 'none' : 'auto'} importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
        style={[s.sheet, { height: H, backgroundColor: bar.bar.fill, boxShadow: `${bar.bar.edge}, ${bar.bar.shadow}` }, sheet]}>
        <Animated.View style={[StyleSheet.absoluteFill, picture]} pointerEvents="none">
        <Backdrop look={look} />
        {/* the sharp picture sits a header higher than on the home, so its sun is under the status bar and never behind
            a button, and the mountains still reach the bottom */}
        {/* the fade is on a view, never on the Image itself (an animated Image froze the app on the OnePlus, 13 Dec: docs/native-app.md) */}
        <Animated.View style={[{ position: 'absolute', left: 0, top: -headH, width: W, height: H + headH }, sharp]}>
          <Image source={WALLPAPERS[look.sky].sharp} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
        </Animated.View>
        </Animated.View>
        {finished ? (
          <Animated.View entering={FadeIn.duration(260)} style={{ flex: 1 }}>
            <Summary name={finished.name} sum={finished.sum} nameOf={(id) => name(exerciseInfo(id, d.records))} lang={lang} unit={unit} onClose={closeSummary} />
          </Animated.View>
        ) : session && view ? (
          // finishing cross-fades into the summary instead of cutting
          <Animated.View style={{ flex: 1 }} exiting={FadeOut.duration(220)}>
            <GestureDetector gesture={pan}>
              <View style={[s.top, { paddingTop: insets.top }]} onLayout={(e) => setHeadH(e.nativeEvent.layout.height)}>
                <Animated.View style={[StyleSheet.absoluteFill, s.topGlass, topGlass]} pointerEvents="none" />
                <View pointerEvents={expanded ? 'auto' : 'none'}>
                  <View style={s.grab} />
                  <View style={s.headRow}>
                    <Press on="fixed" label={t(lang, 'minimise')} onPress={() => to('small')} style={s.iconBtn}><Icon name="back" color={C.ink} size={24} turn={270} /></Press>
                    {/* only the words rename: the empty place beside them, and the pause button's own while paused, do nothing */}
                    <View style={s.nameBox}>
                      <Press on="fixed" label={session.name} onPress={() => setNaming(session.name)} style={s.nameTap}>
                        <Text style={s.title} numberOfLines={1}>{session.name}</Text>
                        <Text style={[s.meta, NUM]} numberOfLines={1}>
                          <Clock session={session} records={d.records} style={s.meta} />{' · '}{view.tl.done}/{view.tl.total} {t(lang, 'sets').toLowerCase()}
                        </Text>
                      </Press>
                    </View>
                    {session.state !== 'active' ? <View style={s.iconBtn} /> : (
                      <Press on="fixed" label={t(lang, 'pause')} onPress={() => act(pauseWorkout(atTap(), session.id))} style={s.iconBtn}><View style={s.pause}><View style={s.pauseBar} /><View style={s.pauseBar} /></View></Press>
                    )}
                    <HoldButton text={t(lang, 'finish')} label={t(lang, 'holdFinish')} tone="quiet" onDone={finish} onTap={() => toast(t(lang, 'finishHint'))} />
                  </View>
                  <Animated.View style={[s.track, topGlass]}><Animated.View style={[s.trackFill, { transform: [{ scaleX: view.tl.total ? view.tl.done / view.tl.total : 0 }] }]} /></Animated.View>
                </View>
              </View>
            </GestureDetector>
            <View style={{ flex: 1 }}>
              {mode === 'focus' ? (
                <Animated.View key="focus" entering={FadeIn.duration(280)} exiting={FadeOut.duration(200)} style={{ flex: 1, paddingBottom: insets.bottom + 16 }}>
                  <Focus
                    session={session} cards={view.cards} nextId={view.next?.set.id} nextShort={view.nextShort} done={view.tl.done} total={view.tl.total} lang={lang} unit={unit}
                    onTick={onTick} onEdit={onEdit} onAll={() => setMode('list')} onAdd={() => setPicker({ mode: 'add' })}
                    onAdjust={(sec) => act(adjustRest(atTap(), session.id, sec))}
                    onSkip={() => act(skipRest(atTap(), session.id))}
                    onResume={() => act(resumeWorkout(atTap(), session.id))}
                  />
                </Animated.View>
              ) : (
                <Animated.View key="list" entering={FadeIn.duration(280)} exiting={FadeOut.duration(200)} style={{ flex: 1 }}>
                  <Scrolls>{(moves) => <ScrollView {...moves} ref={scroll} contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 140 }]} keyboardShouldPersistTaps="handled">
                    {view.cards.length === 0 && (
                      <Text style={s.empty}>{t(lang, 'emptyWorkout')}</Text>
                    )}
                    {view.cards.map((c) => (
                      <View key={c.slot.id} onLayout={(e) => cardY.current.set(c.slot.id, e.nativeEvent.layout.y)}>
                        <ExerciseCard
                          name={name(c.x)} turn={c.turn} sub={c.sub} aim={c.aim} rows={c.rows} lt={c.x.logType} unit={unit} lang={lang}
                          onName={() => setExMenu(c.slot)} onTick={onTick} onEdit={onEdit} onMenu={onMenu}
                          onAddSet={() => act(moreSets(atTap(), c.slot.id))}
                        />
                      </View>
                    ))}
                    <Press label={t(lang, 'addExercise')} onPress={() => setPicker({ mode: 'add' })} style={s.addEx}>
                      <Text style={s.addExText}>+ {t(lang, 'addExercise')}</Text>
                    </Press>
                    <HoldButton text={t(lang, 'discard')} label={t(lang, 'discard')} tone="stop" ms={900} style={s.discard}
                      onDone={discard} onTap={() => toast(t(lang, 'discardHint'))} />
                  </ScrollView>}</Scrolls>
                  {(view.tl.total > 0 || !!session.rest || session.state === 'paused') && <View style={[s.barWrap, { bottom: insets.bottom + 12 }]}>
                    <RestBar
                      session={session} next={view.nextText} none={t(lang, view.cards.length ? 'allDone' : 'emptyWorkout')} nextShort={view.nextShort} nextSub={view.nextSub} lang={lang}
                      onAdjust={(sec) => act(adjustRest(atTap(), session.id, sec))}
                      onSkip={() => act(skipRest(atTap(), session.id))}
                      onResume={() => act(resumeWorkout(atTap(), session.id))}
                      onNext={() => setMode('focus')}
                    />
                  </View>}
                </Animated.View>
              )}
            </View>

            <Pad target={pad?.target ?? null} lang={lang} unit={unit} onClose={padClose} onSave={padSave} onLog={padLog} closeRef={padCloseRef} />
            <Picker
              mode={picker?.mode ?? null} current={picker?.slot?.exerciseId} records={d.records} lang={lang} onClose={() => setPicker(null)}
              onPick={(id) => {
                const p = picker;
                // one tap is one exercise, also while the list slides away
                if (!p || picked.current === p) return;
                picked.current = p;
                setPicker(null);
                if (p.mode === 'swap' && p.slot) act(swapExercise(atTap(), p.slot.id, id), t(lang, 'swapped', { x: name(exerciseInfo(id, d.records)) }));
                else {
                  act(addExercise(atTap(), session.id, id));
                  setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 350);
                }
              }}
            />
            <Menu
              open={!!exMenu && !!exCard} title={exCard ? name(exCard.x) : ''} onClose={() => setExMenu(null)}
              sub={exBests && exBests.kg ? `${lang === 'da' ? 'Tungeste' : 'Heaviest'} ${w(exBests.kg, unit, lang)} ${unit} · e1RM ${w(Math.round(exBests.e1rm * 2) / 2, unit, lang)} ${unit}` : exCard?.sub}
              choices={exCard ? [
                { label: t(lang, 'swap'), onPress: () => { setExMenu(null); setPicker({ mode: 'swap', slot: exCard.slot }); } },
                { label: t(lang, 'moveUp'), off: view.cards[0]?.slot.id === exCard.slot.id, onPress: () => { setExMenu(null); act(moveExercise(atTap(), exCard.slot.id, -1)); } },
                { label: t(lang, 'moveDown'), off: view.cards.at(-1)?.slot.id === exCard.slot.id, onPress: () => { setExMenu(null); act(moveExercise(atTap(), exCard.slot.id, 1)); } },
                { label: t(lang, 'remove'), tone: 'stop', onPress: () => { setExMenu(null); act(removeExercise(atTap(), exCard.slot.id), t(lang, 'removed', { x: name(exCard.x) })); } },
              ] : []}
            >
              {exCard && (
                <View style={s.restRow}>
                  <Text style={s.restLabel}>{t(lang, 'restTime')}</Text>
                  <Press on="fixed" label="−15" onPress={() => act(restTime(atTap(), exCard.slot.id, -15))} style={s.restBtn}><Text style={s.restBtnText}>−</Text></Press>
                  <Text style={[s.restVal, NUM]}>{clock((exCard.slot.restSec ?? d.restDefaultSec) * 1000)}</Text>
                  <Press on="fixed" label="+15" onPress={() => act(restTime(atTap(), exCard.slot.id, 15))} style={s.restBtn}><Text style={s.restBtnText}>+</Text></Press>
                </View>
              )}
            </Menu>
            <Menu
              open={!!setMenu} title={setMenu ? (setMenu.set.type === 'warmup' ? t(lang, 'warmup') : `${t(lang, 'set')} ${setMenu.label}`) : ''} onClose={() => setSetMenu(null)}
              choices={setMenu ? [
                setMenu.set.type === 'warmup'
                  ? { label: t(lang, 'makeWork'), onPress: () => { setSetMenu(null); act(setKind(atTap(), setMenu.set.id, 'working')); } }
                  : { label: t(lang, 'makeWarm'), onPress: () => { setSetMenu(null); act(setKind(atTap(), setMenu.set.id, 'warmup')); } },
                { label: t(lang, 'deleteSet'), tone: 'stop', onPress: () => { setSetMenu(null); act(dropSet(atTap(), setMenu.set.id), t(lang, 'deleted')); } },
              ] : []}
            />
            <Menu open={naming !== null} title={lang === 'da' ? 'Navn' : 'Name'} onClose={() => setNaming(null)}
              choices={[{ label: t(lang, 'save'), onPress: () => { const n = naming ?? ''; setNaming(null); act(renameWorkout(atTap(), session.id, n)); } }]}>
              <TextInput value={naming ?? ''} onChangeText={setNaming} style={s.nameInput} autoFocus selectTextOnFocus returnKeyType="done"
                onSubmitEditing={() => { const n = naming ?? ''; setNaming(null); act(renameWorkout(atTap(), session.id, n)); }} />
            </Menu>
          </Animated.View>
        ) : null}
      </Animated.View>
      </Animated.View>
      {session && !finished && (
        <GestureDetector gesture={pillPan}>
          <Animated.View pointerEvents={inPill || expanded ? 'none' : 'auto'} importantForAccessibility={inPill || expanded ? 'no-hide-descendants' : 'auto'}
            style={[s.mini, { top: small, backgroundColor: bar.bar.fill, boxShadow: `${bar.bar.edge}, ${bar.bar.shadow}` }, miniOnly]}>
            <Press on="fixed" label={t(lang, 'open')} onPress={() => to('full')} style={s.miniTap}>
              <View style={[s.miniDot, session.state === 'paused' && { backgroundColor: bar.ink.soft }]} />
              <View style={{ flex: 1 }}>
                <Text style={[s.miniName, { color: bar.ink.ink }]} numberOfLines={1}>{session.name}</Text>
                <Clock session={session} records={d.records} style={[s.miniClock, { color: bar.ink.soft }]} />
              </View>
              <MiniRest session={session} lang={lang} ink={bar.ink} />
            </Press>
          </Animated.View>
        </GestureDetector>
      )}
    </View>
  );
}

const mk = (C: Pal) => StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden' },
  top: {},
  topGlass: { backgroundColor: C.bgTop, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  mini: { position: 'absolute', left: PILL_SIDE, right: PILL_SIDE, height: MINI, borderRadius: MINI / 2 },
  miniTap: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 22, gap: 12 },
  miniDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.go },
  miniName: { fontFamily: F.semibold, fontSize: 15 },
  miniClock: { fontFamily: F.regular, fontSize: 13 },
  miniRest: { fontFamily: F.semibold, fontSize: 15 },
  grab: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: C.grab, marginTop: 8 },
  headRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 6, paddingRight: 16, paddingTop: 8, paddingBottom: 12, gap: 6 },
  nameBox: { flex: 1, alignItems: 'flex-start' },
  nameTap: { maxWidth: '100%' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pause: { flexDirection: 'row', gap: 4 },
  pauseBar: { width: 4, height: 14, borderRadius: 1.5, backgroundColor: C.ink },
  title: { fontFamily: F.semibold, fontSize: 20, color: C.ink, letterSpacing: -0.3 },
  meta: { fontFamily: F.regular, fontSize: 13, color: C.soft, marginTop: 1 },
  track: { height: 3, backgroundColor: C.line, overflow: 'hidden' },
  trackFill: { height: 3, backgroundColor: C.go, transformOrigin: 'left center' },
  list: { padding: 12, gap: 12 },
  empty: { fontFamily: F.medium, fontSize: 17, color: C.soft, textAlign: 'center', marginTop: 40, marginBottom: 8 },
  addEx: { height: 56, borderRadius: R.card, borderWidth: 1.5, borderColor: C.goEdge, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  addExText: { fontFamily: F.semibold, fontSize: 16, color: C.goText },
  discard: { marginTop: 18, alignSelf: 'center' },
  barWrap: { position: 'absolute', left: 12, right: 12, gap: 8 },
  restRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, gap: 10 },
  restLabel: { flex: 1, fontFamily: F.medium, fontSize: 16, color: C.ink },
  restBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.well, alignItems: 'center', justifyContent: 'center' },
  restBtnText: { fontFamily: F.medium, fontSize: 22, color: C.ink },
  restVal: { fontFamily: F.semibold, fontSize: 18, color: C.ink, minWidth: 56, textAlign: 'center' },
  nameInput: { marginTop: 12, height: 52, borderRadius: R.row, backgroundColor: C.well, paddingHorizontal: 16, fontFamily: F.medium, fontSize: 18, color: C.ink },
});
