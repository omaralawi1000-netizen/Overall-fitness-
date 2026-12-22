// The live workout, drawn over the whole app while a workout is open. It is one sheet: pulled down by its top it
// follows the finger and, let go, springs (at the finger's speed, no bounce) to where the flick would land: full screen,
// or small, where its own top becomes the bar above the tab bar with the name, clock and rest. Tap or pull that bar up
// to come back. Nothing is swapped in or out on the way: the same sheet moves, its header and bar cross-fade with it.
//
// Inside, two views of the same workout: Focus (the default: the next set or the rest, big on the day's picture, with
// one glass pill) and the list (each exercise as a card of sets, ExerciseCard, with the rest bar at the bottom); then
// the number pad, the exercise and set menus, and the picker for adding or swapping. Finish is held (a tap never ends a workout); the
// summary then rises in the same sheet. Rules: docs/workout.md.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Image, StyleSheet, Text, TextInput, View, useWindowDimensions, type StyleProp, type TextStyle } from 'react-native';
import Animated, { cancelAnimation, Extrapolation, FadeIn, FadeOut, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { GestureDetector, ScrollView, usePanGesture } from 'react-native-gesture-handler';
import { pictureCover, pictureTouch } from '../../home/Places';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { LogType, Session, SetDone, Slot, WorkSet } from '../../../engine/model';
import {
  addExercise, bestsOf, countable, exerciseInfo, exerciseName, gainOnLast, moveExercise, newBest, nextSet, performances, performancesByExercise, priorFor, removeExercise,
  rename, setRest, setType, suggest, summarize, swapExercise, tally, valuesFor, deleteSet, type ExerciseInfo, type Summary as Sum,
} from '../../../engine/training';
import { fmtNum, kgToDisplay } from '../../../engine/units';
import { addSet, adjustRest, discardSession, elapsedMs, finishSession, pauseSession, restLeftMs, resumeSession, setsOf, skipRest, tickSet, untickSet } from '../../../engine/workout';
import { nearestSnap, rubberClamp, rubberClampSlope } from '../../../motion/physics';
import { Icon } from '../../ui/Icon';
import { Press } from '../../ui/Press';
import { INK, WALLPAPERS } from '../../home/look';
import { Backdrop } from '../../ui/Screen';
import { DATA, SIZE, useBarLook, useLook, type Ink } from '../../ui/theme';
import { provide, setMini, toast } from '../../nav';
import { act, beginWorkout, onLayer, useNow, useTrain } from './data';
import { canLog, ExerciseCard, onlyFor, type RowView } from './ExerciseCard';
import { haptic } from '../../ui/haptics';
import { HoldButton } from './HoldButton';
import { Focus } from './Focus';
import { F, M, NUM, R, useC, useStyles, type Pal } from './look';
import { Menu } from './Menu';
import { Pad, type PadTarget, type Values } from './Pad';
import { Picker, muscleName } from './Picker';
import { OVER_MS, RestBar } from './RestBar';
import { Summary } from './Summary';
import { clock, t, w, type Lang } from './words';

const MINI = 64;

/** A callback that keeps one identity across renders but always runs the latest code, so the set rows (memoised by
 *  value) don't redraw on every change elsewhere in the workout. */
function useStable<A extends unknown[]>(f: (...a: A) => void): (...a: A) => void {
  const r = useRef(f);
  r.current = f;
  return useCallback((...a: A) => r.current(...a), []);
}

/** Name · clock, ticking on its own so the rest of the sheet doesn't redraw every second. */
function Clock({ session, style }: { session: Session; style: StyleProp<TextStyle> }) {
  const now = useNow(1000);
  return <Text style={[style, NUM]}>{clock(elapsedMs(session, now))}</Text>;
}
/** The rest on the small bar, in the bar's ink; "Go" in the green that reads on the bar's own tone (light or dark glass). */
function MiniRest({ session, lang, ink }: { session: Session; lang: Lang; ink: Ink }) {
  const C = useC();
  const s = useStyles(mk, C);
  const go = DATA.train.on[ink === INK.light ? 'light' : 'dark'];
  const now = useNow(250);
  const left = restLeftMs(session.rest, now);
  if (left === null || left <= -OVER_MS) return null;
  return <Text style={[s.miniRest, NUM, { color: left <= 0 ? go : ink.ink }]}>{left > 0 ? `${t(lang, 'rest')} ${clock(left + 999)}` : t(lang, 'go')}</Text>;
}

/** The exercise whose set was ticked last (where the rest came from). */
function lastDoneSlot(groups: { slot: Slot; sets: WorkSet[] }[]): string | undefined {
  let at = -1, id: string | undefined;
  for (const g of groups) for (const x of g.sets) if (x.done && x.done.at > at) { at = x.done.at; id = g.slot.id; }
  return id;
}

function aimText(x: ExerciseInfo, kind: ReturnType<typeof suggest>['kind'], first: { repMin?: number; repMax?: number; kg?: number } | undefined, prevKg: number | undefined, lang: Lang, unit: 'kg' | 'lb'): string | null {
  if (x.logType !== 'weightReps') return null;
  if (kind === 'first') return t(lang, 'firstTime', { a: first?.repMin ?? 8, b: first?.repMax ?? 12 });
  if (kind === 'add-weight' && first?.kg !== undefined && prevKg !== undefined) return t(lang, 'sugAddWeight', { x: `${fmtNum(kgToDisplay(first.kg - prevKg, unit), lang, 2)} ${unit}`, b: first.repMax ?? 12 });
  if (kind === 'add-reps') return t(lang, 'sugAddReps');
  if (kind === 'hold') return t(lang, 'sugHold');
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
  const session = d.open;
  const visible = !!session || !!finished;
  // while a workout is open its small bar rests on the tab bar on every tab: pages keep clear of it (nav.setMini)
  useEffect(() => { setMini(session ? MINI : 0); return () => setMini(0); }, [!!session]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── the sheet's position ───────────────────────────
  // Small, the sheet rests on the floating tab bar (its whole height from the screen's bottom edge).
  const bottomInset = insets.bottom + SIZE.tabGap + SIZE.tabBar;
  const small = H - MINI - bottomInset;
  const gone = H + 24;
  const y = useSharedValue(gone);
  /** 0: Focus on the sharp picture, 1: the list (or the summary) on the blurred one */
  const listK = useSharedValue(0);
  const start = useSharedValue(0);
  const [expanded, setExpanded] = useState(false);
  // open full, the workout covers the home: its picture underneath stops
  useEffect(() => { pictureCover('workout', expanded); return () => pictureCover('workout', false); }, [expanded]);
  const smallRef = useRef(small);
  smallRef.current = small;
  // no velocity given: a spring already running keeps its own speed
  const to = useCallback((target: 'full' | 'small' | 'gone', velocity?: number) => {
    const v = target === 'full' ? 0 : target === 'small' ? smallRef.current : gone;
    y.value = withSpring(v, velocity === undefined ? M.layer : { ...M.layer, velocity });
    setExpanded(target === 'full');
  }, [y, gone]);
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
  const pan = usePanGesture({
    activeOffsetY: [-6, 6],
    failOffsetX: [-30, 30],
    // a moving sheet is caught where it is, the moment the finger lands
    onBegin: () => { 'worklet'; cancelAnimation(y); scheduleOnRN(pictureTouch, 'workout', true); },
    // (the home's picture holds still while the sheet is dragged over it)
    onFinalize: () => { 'worklet'; scheduleOnRN(pictureTouch, 'workout', false); },
    onActivate: (e) => { 'worklet'; start.value = y.value - e.translationY; },
    onUpdate: (e) => { 'worklet'; y.value = rubberClamp(start.value + e.translationY, 0, small, H); },
    onDeactivate: (e) => {
      'worklet';
      const end = nearestSnap(y.value, e.velocityY, [0, small]);
      // past an edge the sheet moved slower than the finger (the rubber band): it starts at its own speed, not the finger's
      const v = e.velocityY * rubberClampSlope(start.value + e.translationY, 0, small, H);
      y.value = withSpring(end, { ...M.layer, velocity: v });
      scheduleOnRN(landed, end);
    },
  });
  // Small, the sheet must stop at the tab bar's top edge. Its clipping frame rises by the tab bar's height as the sheet
  // comes down (and the sheet moves the same amount the other way), so the cut-off line travels with transforms only.
  const lift = (v: number) => { 'worklet'; return bottomInset * interpolate(v, [0, small], [0, 1], Extrapolation.CLAMP); };
  const frame = useAnimatedStyle(() => ({ transform: [{ translateY: -lift(y.value) }] }));
  const sheet = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value + lift(y.value) }],
    borderRadius: interpolate(y.value, [0, 60], [0, R.sheet], Extrapolation.CLAMP),
  }));
  // the workout and the small bar cross-fade on one value over the middle of the way, so the sheet is never empty and
  // the workout is already there while the sheet is still moving up
  const k = (v: number) => { 'worklet'; return interpolate(v, [small * 0.25, small * 0.75], [0, 1], Extrapolation.CLAMP); };
  const fullOnly = useAnimatedStyle(() => ({ opacity: 1 - k(y.value) }));
  const miniOnly = useAnimatedStyle(() => ({ opacity: k(y.value) }));
  const room = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, small], [1, 0], Extrapolation.CLAMP) }));
  // the header's glass: clear over the picture in Focus, there in the list; small, the sheet's own glass is the bar
  const topGlass = useAnimatedStyle(() => ({ opacity: listK.value * (1 - k(y.value)) }));

  // ── sheets inside ───────────────────────────────────
  const [pad, setPad] = useState<{ target: PadTarget; set: WorkSet; slot: Slot } | null>(null);
  const padCloseRef = useRef<(() => void) | null>(null);
  const [picker, setPicker] = useState<{ mode: 'add' | 'swap'; slot?: Slot } | null>(null);
  const [exMenu, setExMenu] = useState<Slot | null>(null);
  const [setMenu, setSetMenu] = useState<{ set: WorkSet; label: string } | null>(null);
  const [naming, setNaming] = useState<string | null>(null);
  const [bests, setBests] = useState<Set<string>>(new Set());
  useEffect(() => { if (!session) setBests(new Set()); }, [session?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // one thing at a time on the day's sharp picture (Focus), or every set in a list on the blurred one; the picture,
  // the header's glass and the two views cross-fade on one value
  const [mode, setMode] = useState<'focus' | 'list'>('focus');
  const [headH, setHeadH] = useState(0);
  useEffect(() => setMode('focus'), [session?.id]);
  useEffect(() => { listK.value = withTiming(mode === 'list' || finished ? 1 : 0, { duration: 280 }); }, [mode, finished, listK]);
  const sharp = useAnimatedStyle(() => ({ opacity: 1 - listK.value }));
  // the day's picture goes only in the last stretch before the sheet is small, so the body never turns see-through over
  // the page below while it is still tall; the summary keeps it all the way off the screen
  const done = !!finished;
  const picture = useAnimatedStyle(() => ({ opacity: done ? 1 : interpolate(y.value, [small * 0.85, small], [1, 0], Extrapolation.CLAMP) }), [done, small]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!visible) return false;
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
    const cards = groups.map((g) => {
      const x = exerciseInfo(g.slot.exerciseId, d.records);
      const past = history.get(g.slot.exerciseId) ?? [];
      const prevSets = past[0]?.sets.filter(countable).map((s) => s.done!) ?? [];
      let wi = 0;
      let here: Omit<SetDone, 'at'> | undefined; // the last working set done in this exercise today
      const rows: RowView[] = g.sets.map((set) => {
        const warm = set.type === 'warmup';
        const prev = warm ? undefined : prevSets[Math.min(wi, prevSets.length - 1)];
        const label = warm ? t(lang, 'warm') : String(++wi);
        // what to show for a set not done yet: its plan, else last time, else what you just did in the set before
        const values = set.done ?? valuesFor(set, warm ? undefined : prev ?? here);
        if (set.done && !warm) here = set.done;
        const g2 = set.done && !warm ? gainOnLast(x.logType, set.done, prev) : null;
        const gain = !g2 ? null : g2.kg ? `${g2.kg > 0 ? '+' : '−'}${fmtNum(kgToDisplay(Math.abs(g2.kg), unit), lang, 2)} ${unit}` : g2.reps ? `+${g2.reps} ${t(lang, 'reps')}` : g2.durationSec ? `+${g2.durationSec} s` : `+${g2.distanceM} m`;
        return { set, values, prev, current: next?.set.id === set.id, best: bests.has(set.id), gain, label };
      });
      const firstWork = g.sets.find((s) => s.type === 'working' && !s.done);
      const sug = suggest(x, past, { min: firstWork?.planned?.repMin ?? 8, max: firstWork?.planned?.repMax ?? 12 }, session.startedAt);
      const aim = g.sets.some((s) => s.done) ? null : aimText(x, sug.kind, firstWork?.planned, prevSets[0]?.kg, lang, unit);
      const sub = prevSets.length ? `${t(lang, 'lastTime')}: ${prevSets.map((p) => (p.kg ? `${w(p.kg, unit, lang)}×${p.reps ?? '–'}` : `${p.reps ?? p.durationSec ?? '–'}`)).join('  ')}` : x.muscles.slice(0, 3).map((m) => muscleName(m, lang)).join(' · ');
      return { slot: g.slot, x, rows, aim, sub, sets: g.sets, prevSets };
    });
    const tl = tally(d.records, session.id);
    let nextText: string | null = null, nextShort = '', nextSub = '';
    if (next) {
      const card = cards.find((c) => c.slot.id === next.slot.id)!;
      const row = card.rows.find((r) => r.set.id === next.set.id)!;
      nextText = `${exerciseName(card.x, lang)} · ${row.set.type === 'warmup' ? t(lang, 'warmup') : `${t(lang, 'set')} ${row.label}`}`;
      nextShort = card.slot.id === lastDoneSlot(groups) ? (row.set.type === 'warmup' ? t(lang, 'warmup') : `${t(lang, 'set')} ${row.label}`) : exerciseName(card.x, lang);
      const v = row.values;
      nextSub = card.x.logType === 'duration' ? `${v.durationSec ?? '–'} s`
        : card.x.logType === 'distance' ? `${v.distanceM !== undefined ? `${fmtNum(v.distanceM / 1000, lang, 2)} km` : '–'}`
        : v.kg !== undefined ? `${w(v.kg, unit, lang)} ${unit} × ${v.reps ?? '–'}` : `${v.reps ?? '–'} ${t(lang, 'reps')}`;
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

  const logSet = (set: WorkSet, typed: Values = {}) => {
    if (!session || !view) return;
    const c = cardOf(set.id);
    if (!c) return;
    const row = c.rows.find((r) => r.set.id === set.id)!;
    const values = onlyFor(c.x.logType, { ...row.values, ...typed });
    if (!canLog(c.x.logType, values)) { openPad(set); return; } // nothing to log yet: ask for the numbers
    const now = Date.now();
    const s0: Session = session.state === 'paused' ? { ...session, state: 'active' } : session;
    const isBest = set.type === 'working' && !!newBest(c.x.logType, values, priorFor(d.records, session, c.slot, set));
    const ops = [
      ...(session.state === 'paused' ? resumeSession(session, now) : []),
      ...tickSet({ session: s0, set, done: values, now, restSec: c.slot.restSec ?? d.restDefaultSec }),
    ];
    haptic.tap();
    if (isBest) { setBests((b) => new Set(b).add(set.id)); setTimeout(haptic.success, 180); }
    act('set.tick', `Ticked set ${row.label} of ${c.x.name}: ${values.reps ?? '–'} × ${values.kg ?? 0} kg`, ops);
  };
  const tick = (set: WorkSet) => {
    if (!session) return;
    if (set.done) {
      const c = cardOf(set.id);
      setBests((b) => { const n = new Set(b); n.delete(set.id); return n; });
      act('set.untick', `Unticked a set of ${c?.x.name ?? 'an exercise'}`, untickSet(session, set));
      return;
    }
    logSet(set);
  };
  const onTick = useStable(tick);
  const onMenu = useStable((set: WorkSet) => setSetMenu({ set, label: cardOf(set.id)?.rows.find((r) => r.set.id === set.id)?.label ?? '' }));
  const onEdit = useStable((set: WorkSet) => openPad(set));
  const openPad = (set: WorkSet) => {
    const c = cardOf(set.id);
    if (!c) return;
    const row = c.rows.find((r) => r.set.id === set.id)!;
    const prev = row.prev ? `${t(lang, 'last')} ${row.prev.kg ? `${w(row.prev.kg, unit, lang)} ${unit} × ` : ''}${row.prev.reps ?? row.prev.durationSec ?? ''}` : '';
    setPad({ set, slot: c.slot, target: { title: name(c.x), sub: [set.type === 'warmup' ? t(lang, 'warmup') : `${t(lang, 'set')} ${row.label}`, prev].filter(Boolean).join(' · '), logType: c.x.logType, values: row.values, done: !!set.done } });
  };
  /** What the pad gives back, ready to save: added weight cleared on a bodyweight move is none (0), so last time's
   *  weight never comes back in its place. */
  const fromPad = (lt: LogType, v: Values): Values => (lt === 'bodyweightReps' && 'kg' in v && v.kg === undefined ? { ...v, kg: 0 } : v);
  const padClose = (raw: Values | null) => {
    const p = pad;
    setPad(null);
    if (!p || !raw) return;
    const v = fromPad(p.target.logType, raw);
    const fresh = d.records.find((r) => r.id === p.set.id) as WorkSet | undefined;
    if (!fresh) return;
    if (fresh.done) editDone(fresh, p.target.logType, v);
    else act('set.plan', 'Changed the numbers for a set', [{ op: 'update', id: fresh.id, set: { planned: onlyFor(p.target.logType, { ...fresh.planned, ...v }) } }]);
  };
  /** A logged set's new numbers. A cleared field is gone, not kept; if what is left can't be logged (no reps), the set is
   *  not done any more and the numbers wait on it as its plan. */
  const editDone = (set: WorkSet, lt: LogType, v: Values) => {
    if (!session || !set.done) return;
    const done = onlyFor(lt, { ...set.done, ...v });
    if (canLog(lt, done)) { act('set.edit', 'Changed a logged set', [{ op: 'update', id: set.id, set: { done } }]); return; }
    const { at: _at, rpe: _rpe, rir: _rir, entered: _en, ...plan } = done;
    setBests((b) => { const n = new Set(b); n.delete(set.id); return n; });
    act('set.untick', 'Cleared a logged set', [...untickSet(session, set), { op: 'update', id: set.id, set: { planned: onlyFor(lt, { ...set.planned, ...plan, ...v }) } }]);
  };
  const padSave = (v: Values) => {
    const p = pad;
    setPad(null);
    const fresh = p && (d.records.find((r) => r.id === p.set.id) as WorkSet | undefined);
    if (p && fresh?.done) editDone(fresh, p.target.logType, fromPad(p.target.logType, v));
  };
  const padLog = (v: Values) => { const p = pad; setPad(null); if (p) logSet(p.set, fromPad(p.target.logType, v)); };

  const finish = () => {
    if (!session || !view) return;
    const now = Date.now();
    if (view.tl.done === 0) { act('session.discard', `Threw away ${session.name}`, discardSession(session, now), t(lang, 'thrownAway')); return; }
    const ms = elapsedMs(session, now);
    // the summary shows at once; if the save fails the workout comes back (the engine takes the change back) and so must
    // the sheet, with a note, instead of a summary of a workout that isn't saved
    // only this workout's summary goes: a late failure never clears the summary of one finished after it
    const sid = session.id;
    act('session.finish', `Finished ${session.name}`, finishSession(session, now), undefined, () => { setFinished((f) => (f?.id === sid ? null : f)); toast(t(lang, 'notSaved')); });
    const records = d.e?.allRecords() ?? d.records;
    setFinished({ id: sid, name: session.name, sum: summarize(records, session.id, ms) });
    setExpanded(true);
    y.value = withSpring(0, M.layer);
  };
  const closeSummary = () => {
    y.value = withSpring(gone, M.layer, (fin) => { if (fin) scheduleOnRN(setFinished, null); });
  };

  const exCard = exMenu ? view?.cards.find((c) => c.slot.id === exMenu.id) : undefined;
  const exBests = useMemo(() => (exMenu ? bestsOf(performances(d.records, exMenu.exerciseId, session?.id).flatMap((p) => p.sets.filter(countable).map((s) => s.done!))) : null), [exMenu, d.records, session?.id]);

  if (!visible) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: C.scrim }, room]} pointerEvents="none" />
      <Animated.View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, frame]} pointerEvents="box-none">
      <Animated.View style={[s.sheet, { height: H, backgroundColor: bar.bar.fill, boxShadow: `${bar.bar.edge}, ${bar.bar.shadow}` }, sheet]}>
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
                {/* small: this strip is the bar above the tab bar */}
                <Animated.View style={[s.mini, miniOnly]} pointerEvents={expanded ? 'none' : 'auto'}>
                  <Press label={t(lang, 'open')} onPress={() => to('full')} style={s.miniTap}>
                    <View style={s.miniDot} />
                    <View style={{ flex: 1 }}>
                      <Text style={[s.miniName, { color: bar.ink.ink }]} numberOfLines={1}>{session.name}</Text>
                      <Clock session={session} style={[s.miniClock, { color: bar.ink.soft }]} />
                    </View>
                    <MiniRest session={session} lang={lang} ink={bar.ink} />
                  </Press>
                </Animated.View>
                <Animated.View style={fullOnly} pointerEvents={expanded ? 'auto' : 'none'}>
                  <View style={s.grab} />
                  <View style={s.headRow}>
                    <Press label={t(lang, 'minimise')} onPress={() => to('small')} style={s.iconBtn}><Icon name="back" color={C.ink} size={24} turn={270} /></Press>
                    <Press label={session.name} onPress={() => setNaming(session.name)} style={{ flex: 1 }}>
                      <Text style={s.title} numberOfLines={1}>{session.name}</Text>
                      <Text style={[s.meta, NUM]} numberOfLines={1}>
                        <Clock session={session} style={s.meta} />{' · '}{view.tl.done}/{view.tl.total} {t(lang, 'sets').toLowerCase()}
                      </Text>
                    </Press>
                    {session.state === 'active' && (
                      <Press label={t(lang, 'pause')} onPress={() => act('session.pause', `Paused ${session.name}`, pauseSession(session, Date.now()))} style={s.iconBtn}><View style={s.pause}><View style={s.pauseBar} /><View style={s.pauseBar} /></View></Press>
                    )}
                    <HoldButton text={t(lang, 'finish')} label={t(lang, 'holdFinish')} tone="quiet" onDone={finish} />
                  </View>
                  <Animated.View style={[s.track, topGlass]}><Animated.View style={[s.trackFill, { transform: [{ scaleX: view.tl.total ? view.tl.done / view.tl.total : 0 }] }]} /></Animated.View>
                </Animated.View>
              </View>
            </GestureDetector>
            <Animated.View style={[{ flex: 1 }, fullOnly]}>
              {mode === 'focus' ? (
                <Animated.View key="focus" entering={FadeIn.duration(280)} exiting={FadeOut.duration(200)} style={{ flex: 1, paddingBottom: insets.bottom + 16 }}>
                  <Focus
                    session={session} cards={view.cards} nextId={view.next?.set.id} nextShort={view.nextShort} done={view.tl.done} total={view.tl.total} lang={lang} unit={unit}
                    onTick={onTick} onEdit={onEdit} onAll={() => setMode('list')} onAdd={() => setPicker({ mode: 'add' })}
                    onAdjust={(sec) => act('rest.adjust', `Rest ${sec > 0 ? '+' : ''}${sec} s`, adjustRest(session, sec, Date.now()))}
                    onSkip={() => act('rest.skip', 'Skipped the rest', skipRest(session))}
                    onResume={() => act('session.resume', `Resumed ${session.name}`, resumeSession(session, Date.now()))}
                  />
                </Animated.View>
              ) : (
                <Animated.View key="list" entering={FadeIn.duration(280)} exiting={FadeOut.duration(200)} style={{ flex: 1 }}>
                  <ScrollView ref={scroll} contentContainerStyle={[s.list, { paddingBottom: insets.bottom + 140 }]} keyboardShouldPersistTaps="handled">
                    {view.cards.length === 0 && (
                      <Text style={s.empty}>{t(lang, 'emptyWorkout')}</Text>
                    )}
                    {view.cards.map((c) => (
                      <View key={c.slot.id} onLayout={(e) => cardY.current.set(c.slot.id, e.nativeEvent.layout.y)}>
                        <ExerciseCard
                          name={name(c.x)} sub={c.sub} aim={c.aim} rows={c.rows} lt={c.x.logType} unit={unit} lang={lang}
                          onName={() => setExMenu(c.slot)} onTick={onTick} onEdit={onEdit} onMenu={onMenu}
                          onAddSet={() => {
                            const lastSet = c.sets.filter((x) => x.type === 'working').at(-1);
                            act('set.add', `Added a set to ${c.x.name}`, addSet({ slot: c.slot, sets: c.sets, planned: lastSet?.done ? { kg: lastSet.done.kg, reps: lastSet.done.reps } : lastSet?.planned }));
                          }}
                        />
                      </View>
                    ))}
                    <Press label={t(lang, 'addExercise')} onPress={() => setPicker({ mode: 'add' })} style={s.addEx}>
                      <Text style={s.addExText}>+ {t(lang, 'addExercise')}</Text>
                    </Press>
                    <HoldButton text={t(lang, 'discard')} label={t(lang, 'discard')} tone="stop" ms={900} style={s.discard}
                      onDone={() => act('session.discard', `Threw away ${session.name}`, discardSession(session, Date.now()), t(lang, 'thrownAway'))} />
                  </ScrollView>
                  {(view.tl.total > 0 || !!session.rest || session.state === 'paused') && <View style={[s.barWrap, { bottom: insets.bottom + 12 }]}>
                    <RestBar
                      session={session} next={view.nextText} nextShort={view.nextShort} nextSub={view.nextSub} lang={lang}
                      onAdjust={(sec) => act('rest.adjust', `Rest ${sec > 0 ? '+' : ''}${sec} s`, adjustRest(session, sec, Date.now()))}
                      onSkip={() => act('rest.skip', 'Skipped the rest', skipRest(session))}
                      onResume={() => act('session.resume', `Resumed ${session.name}`, resumeSession(session, Date.now()))}
                      onNext={() => setMode('focus')}
                    />
                  </View>}
                </Animated.View>
              )}
            </Animated.View>

            <Pad target={pad?.target ?? null} lang={lang} unit={unit} onClose={padClose} onSave={padSave} onLog={padLog} closeRef={padCloseRef} />
            <Picker
              mode={picker?.mode ?? null} current={picker?.slot?.exerciseId} records={d.records} lang={lang} onClose={() => setPicker(null)}
              onPick={(id) => {
                const p = picker;
                setPicker(null);
                const x = exerciseInfo(id, d.records);
                if (p?.mode === 'swap' && p.slot) act('exercise.swap', `Swapped to ${x.name}`, swapExercise({ session, records: d.records, slot: p.slot, exerciseId: id }), t(lang, 'swapped', { x: name(x) }));
                else {
                  act('exercise.add', `Added ${x.name}`, addExercise({ session, records: d.records, exerciseId: id, restSec: d.restDefaultSec }));
                  setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 350);
                }
              }}
            />
            <Menu
              open={!!exMenu && !!exCard} title={exCard ? name(exCard.x) : ''} onClose={() => setExMenu(null)}
              sub={exBests && exBests.kg ? `${lang === 'da' ? 'Tungeste' : 'Heaviest'} ${w(exBests.kg, unit, lang)} ${unit} · e1RM ${w(Math.round(exBests.e1rm * 2) / 2, unit, lang)} ${unit}` : exCard?.sub}
              choices={exCard ? [
                { label: t(lang, 'swap'), onPress: () => { setExMenu(null); setPicker({ mode: 'swap', slot: exCard.slot }); } },
                { label: t(lang, 'moveUp'), off: view.cards[0]?.slot.id === exCard.slot.id, onPress: () => { setExMenu(null); act('exercise.move', `Moved ${exCard.x.name} up`, moveExercise({ session, records: d.records, slot: exCard.slot, by: -1 })); } },
                { label: t(lang, 'moveDown'), off: view.cards.at(-1)?.slot.id === exCard.slot.id, onPress: () => { setExMenu(null); act('exercise.move', `Moved ${exCard.x.name} down`, moveExercise({ session, records: d.records, slot: exCard.slot, by: 1 })); } },
                { label: t(lang, 'remove'), tone: 'stop', onPress: () => { setExMenu(null); act('exercise.remove', `Removed ${exCard.x.name}`, removeExercise({ session, records: d.records, slot: exCard.slot }), t(lang, 'removed', { x: name(exCard.x) })); } },
              ] : []}
            >
              {exCard && (
                <View style={s.restRow}>
                  <Text style={s.restLabel}>{t(lang, 'restTime')}</Text>
                  <Press label="−15" onPress={() => act('slot.rest', 'Rest time', setRest(exCard.slot, Math.max(0, (exCard.slot.restSec ?? d.restDefaultSec) - 15)))} style={s.restBtn}><Text style={s.restBtnText}>−</Text></Press>
                  <Text style={[s.restVal, NUM]}>{clock((exCard.slot.restSec ?? d.restDefaultSec) * 1000)}</Text>
                  <Press label="+15" onPress={() => act('slot.rest', 'Rest time', setRest(exCard.slot, (exCard.slot.restSec ?? d.restDefaultSec) + 15))} style={s.restBtn}><Text style={s.restBtnText}>+</Text></Press>
                </View>
              )}
            </Menu>
            <Menu
              open={!!setMenu} title={setMenu ? (setMenu.set.type === 'warmup' ? t(lang, 'warmup') : `${t(lang, 'set')} ${setMenu.label}`) : ''} onClose={() => setSetMenu(null)}
              choices={setMenu ? [
                setMenu.set.type === 'warmup'
                  ? { label: t(lang, 'makeWork'), onPress: () => { setSetMenu(null); act('set.type', 'Made it a working set', setType(setMenu.set, 'working')); } }
                  : { label: t(lang, 'makeWarm'), onPress: () => { setSetMenu(null); act('set.type', 'Made it a warm-up', setType(setMenu.set, 'warmup')); } },
                { label: t(lang, 'deleteSet'), tone: 'stop', onPress: () => { setSetMenu(null); act('set.delete', 'Deleted a set', deleteSet(session, setMenu.set), t(lang, 'deleted')); } },
              ] : []}
            />
            <Menu open={naming !== null} title={lang === 'da' ? 'Navn' : 'Name'} onClose={() => setNaming(null)}
              choices={[{ label: t(lang, 'save'), onPress: () => { const n = naming ?? ''; setNaming(null); act('session.rename', 'Renamed the workout', rename(session, n)); } }]}>
              <TextInput value={naming ?? ''} onChangeText={setNaming} style={s.nameInput} autoFocus selectTextOnFocus returnKeyType="done"
                onSubmitEditing={() => { const n = naming ?? ''; setNaming(null); act('session.rename', 'Renamed the workout', rename(session, n)); }} />
            </Menu>
          </Animated.View>
        ) : null}
      </Animated.View>
      </Animated.View>
    </View>
  );
}

const mk = (C: Pal) => StyleSheet.create({
  sheet: { position: 'absolute', left: 0, right: 0, top: 0, overflow: 'hidden' },
  top: {},
  topGlass: { backgroundColor: C.bgTop, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line },
  mini: { position: 'absolute', left: 0, right: 0, top: 0, height: MINI },
  miniTap: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, gap: 12 },
  miniDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.go },
  miniName: { fontFamily: F.semibold, fontSize: 15 },
  miniClock: { fontFamily: F.regular, fontSize: 13 },
  miniRest: { fontFamily: F.semibold, fontSize: 15 },
  grab: { alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: C.grab, marginTop: 8 },
  headRow: { flexDirection: 'row', alignItems: 'center', paddingLeft: 6, paddingRight: 16, paddingTop: 8, paddingBottom: 12, gap: 6 },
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
