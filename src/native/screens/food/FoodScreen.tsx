// The Food tab: one day's food. The week across the top, the day's number with its bar and macros, the four meals,
// and "Add food" by the thumb. Swipe the day sideways to go to another day, or the week's row to go a week back or on:
// it follows the finger and the next one slides in on a spring. Swipe a food away to remove it, tap it to change it; every change has Undo.
//
// The rule (Omar, 2 Dec): what's logged isn't all you ate. A day with nothing logged shows "nothing logged", never
// 0 kcal, and a total is "so far" until you mark the day complete.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Keyboard, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition, cancelAnimation, interpolate, useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { GestureDetector, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import type { FoodLog } from '../../../engine/model';
import { addDays } from '../../../engine/time';
import { copyFoods, dayTitle, dayView, figureText, markComplete, settingsOf, todayKey, weekStrip, type DayView, type MealView } from '../../../food/day';
import { saveMeal } from '../../../food/items';
import { defaultMeal, removeFoods } from '../../../food/log';
import { FOOD_CREDITS } from '../../../food/library';
import { flicked, rubberBand, rubberBandSlope } from '../../../motion/physics';
import { springs } from '../../../motion/tokens';
import { Press } from '../../ui/Press';
import { provide, setCover, setDock, useNav, showsFoodDay } from '../../nav';
import { haptic } from '../../ui/haptics';
import { Card, Screen } from '../../ui/Screen';
import { SIZE, TYPE } from '../../ui/theme';
import { openAddFood, openLoggedFood, said, type Page } from './AddFood';
import { lastError, run, tz, useFoodData } from './data';
import { Bar, Button, Num, SwipeRow } from './parts';
import { F, useFoodLook, type FoodLook } from './look';

export function FoodScreen() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const look = useFoodLook();
  const ink = look.ink;
  const { engine, records, refresh } = useFoodData();
  // "today" is the same day logging uses (todayKey: the clock, the time zone and the day start in settings), worked out
  // on every draw. The tab never stores it: until you pick another day it simply shows today, so it can't open on a
  // day the settings have since moved (the day start arrives with the records, after the first frame).
  const today = todayKey(Date.now(), tz(), records), dayStart = settingsOf(records)?.dayStartHour;
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  useEffect(() => { showsFoodDay(day); return () => showsFoodDay(null); }, [day]);
  // the swap below runs from the UI thread's reaction, so it reads the current day and today through refs
  const now = useRef({ day, today });
  now.current = { day, today };
  const setDay = useCallback((d: string) => setPicked(d >= now.current.today ? null : d), []);
  // when the day start passes with the tab open, or the app comes back: read the records again and draw
  const latest = useRef({ today, engine });
  latest.current = { today, engine };
  useEffect(() => {
    const check = () => {
      const { engine: e, today: t } = latest.current;
      if (e && todayKey(Date.now(), tz(), e.allRecords().filter((r) => !r.deleted)) !== t) refresh();
    };
    const timer = setInterval(check, 30_000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') refresh(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [refresh]);
  const view = useMemo(() => dayView(records, day), [records, day]);
  const strip = useMemo(() => weekStrip(records, day, today), [records, day, today]);

  // ── adding: the home and the Coach ask for it by name (nav.openFood) ──
  const onUndoable = said;
  // on today, no day is passed: the sheet logs at the moment of logging, even if the day start passed a second ago
  const add = useCallback((meal?: string, first: Page = { kind: 'search' }) => openAddFood({ meal: meal ?? defaultMeal(Date.now(), tz(), dayStart), day: day === today ? undefined : day, first }), [day, today, dayStart]);
  useEffect(() => provide({ openFood: (meal, d) => openAddFood({ meal: meal ?? defaultMeal(Date.now(), tz(), dayStart), day: d }) }), [dayStart]);
  // the add bar by the thumb: the app's note rises above it instead of covering it
  useEffect(() => { setDock('food', 56); return () => setDock('food', 0); }, []);
  const edit = (rec: FoodLog) => openLoggedFood(rec, day, records);

  // ── changing day: the page follows the finger, carries on at its speed, and the next day comes in at that speed ──
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  /** the day is changing: +1 to a later day (the page leaves to the left), -1 to an earlier one, 0 not changing */
  const leaving = useSharedValue(0);
  /** the speed the old page left at, handed to the new one */
  const vel = useSharedValue(0);
  const pending = useRef(0);
  /** a new day has just been put at the side: a finger already down takes it from there */
  const fresh = useSharedValue(false);
  /** The day it is going to, from the tap or swipe until that day is drawn: `off` once the old one is off-screen. A quick next
   *  one counts from there, however long the new day takes to draw. A page thrown by a finger says it only from `off` on. */
  const heading = useRef<{ to: string; dir: number; off?: true } | null>(null);
  const leave = (dir: number, velocity: number) => {
    'worklet';
    leaving.value = dir;
    fresh.value = false;
    vel.value = velocity;
    // aims past the edge, so the swap happens while it is still moving (no wait for a spring to settle)
    x.value = withSpring(-dir * width * 1.25, { ...springs.push, velocity });
  };
  // once the old day is fully off-screen, switch; the new one comes in from the other side
  const comeIn = (dir: number) => { fresh.value = true; x.value = dir * width; x.value = withSpring(0, { ...springs.push, velocity: vel.value * 0.6 }); };
  function swap(dir: number) {
    const { day: from, today: end } = now.current, on = heading.current, next = on?.off ? addDays(on.to, dir) : on?.to ?? addDays(from, dir), to = next > end ? end : next;
    setDay(to);
    // there and back before the first was drawn: the same day comes in again, nothing new will be drawn
    if (to === from) { heading.current = null; pending.current = 0; comeIn(dir); return; }
    heading.current = { to, dir, off: true };
    pending.current = dir;
  }
  useAnimatedReaction(() => leaving.value !== 0 && Math.abs(x.value) >= width, (off, was) => {
    if (!off || was) return;
    const dir = leaving.value;
    leaving.value = 0;
    scheduleOnRN(swap, dir);
  });
  const go = useCallback((to: string) => {
    if (to > today || to === now.current.day) return;
    const dir = to > now.current.day ? 1 : -1, on = heading.current;
    // between two days, or on its way there already: it only lands further on
    if (on?.off) { on.to = to; setDay(to); return; }
    if (on?.dir === dir) { on.to = to; return; }
    heading.current = { to, dir };
    leave(dir, 0);
  }, [today]); // eslint-disable-line react-hooks/exhaustive-deps
  const coming = useCallback(() => heading.current?.to ?? null, []);
  useLayoutEffect(() => {
    if (heading.current?.off && heading.current.to === day) heading.current = null;
    // the old day is off-screen, so nothing flashes: the new one starts off the other side and keeps the speed
    if (!pending.current) return;
    haptic.select();
    comeIn(pending.current);
    pending.current = 0;
  }, [day]); // eslint-disable-line react-hooks/exhaustive-deps
  const atToday = day >= today;
  /** the way the page was going when a finger caught it on its way out, or 0 */
  const caught = useSharedValue(0);
  /** and the day it was going to, when it was tapped or a week away (a swiped page goes one day and names none) */
  const held = useRef<typeof heading.current>(null);
  const caughtNow = () => { held.current = heading.current?.off ? null : heading.current; if (held.current) heading.current = null; };
  const goOn = () => { if (!heading.current) heading.current = held.current; held.current = null; };
  const further = (dir: number) => {
    const on = heading.current, next = held.current?.to ?? addDays(on?.off ? on.to : now.current.day, dir);
    heading.current = { to: addDays(next, dir), dir };
    held.current = null;
  };
  const swipe = usePanGesture({
    activeOffsetX: [-14, 14],
    failOffsetY: [-12, 12],
    // a touch catches the page wherever it is, even on its way out
    onBegin: () => { 'worklet'; cancelAnimation(x); caught.value = leaving.value; if (leaving.value !== 0) { leaving.value = 0; scheduleOnRN(caughtNow); } },
    onActivate: (e) => { 'worklet'; fresh.value = false; start.value = x.value - e.translationX; },
    onUpdate: (e) => {
      'worklet';
      if (fresh.value) { fresh.value = false; cancelAnimation(x); start.value = x.value - e.translationX; }
      const t = start.value + e.translationX;
      // no days after today: that way it rubber-bands
      x.value = t < 0 && atToday ? -rubberBand(-t, width) : t;
    },
    onDeactivate: (e) => {
      'worklet';
      const t = start.value + e.translationX;
      const v = t < 0 && atToday ? e.velocityX * rubberBandSlope(-t, width) : e.velocityX;
      // caught on its way out: swiped on is one day more, swiped back is no change, let go is where it was heading
      const way = -flicked(e.translationX, v, width), out = caught.value;
      const dir = !out || way === out ? way : way ? 0 : -flicked(x.value, 0, width);
      caught.value = 0;
      if (way && way === out) scheduleOnRN(further, way);
      else if (dir && dir === out) scheduleOnRN(goOn);
      if (dir === -1 || (dir === 1 && !atToday)) leave(dir, v);
      else x.value = withSpring(0, { ...springs.calm, velocity: v });
    },
    // a finger that never moved ends here and nowhere else (onDeactivate is only for a touch that became a swipe): the page it
    // stopped on its way out goes on to where it was heading (OnePlus, 25 Dec: it came back to today, 9 of 9)
    onFinalize: () => {
      'worklet';
      const out = caught.value;
      caught.value = 0;
      if (leaving.value !== 0) return;
      if (out) { scheduleOnRN(goOn); leave(out, 0); }
      else if (Math.abs(x.value) > 0.5 && (fresh.value || Math.abs(x.value) < width)) x.value = withSpring(0, springs.calm);
    },
  });
  const page = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
    opacity: interpolate(Math.abs(x.value), [0, width], [1, 0.4]),
  }));

  // ── menus on a meal ──
  const [menu, setMenu] = useState<MealView | null>(null);
  // it belongs to this page: another tab, a page or a sheet over it, and it is gone when he comes back
  const { mini, tab, stack, sheet } = useNav();
  const inFront = tab === 'food' && !stack.length && !sheet;
  useEffect(() => { if (!inFront) setMenu(null); }, [inFront]);

  const complete = view.status === 'complete';
  const kcal = view.kcal;
  const ratio = kcal.value !== null && kcal.goal ? kcal.value / kcal.goal : null;

  // above the small live-workout bar too, while a workout is open (nav.setMini)
  const dockBottom = insets.bottom + SIZE.tabGap + SIZE.tabBar + 10 + mini;
  return (
    <View style={{ flex: 1 }}>
      <Screen oneLine title={dayTitle(day, today)} contentStyle={{ paddingBottom: dockBottom + 56 + 24 }}
        right={day !== today ? (
          <Press label="Back to today" onPress={() => go(today)} style={[styles.todayBtn, { backgroundColor: ink.track }]}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.todayText, { color: ink.ink }]}>Today</Text>
          </Press>
        ) : undefined}>
        <Strip strip={strip} day={day} today={today} look={look} onPick={go} coming={coming} />

        {/* the finger lands on what stands still: a page on its way out isn't there to be touched (ui/Stack too) */}
        <GestureDetector gesture={swipe}>
          <View collapsable={false}>
          <Animated.View style={[page, { gap: 14 }]}>
            <Card>
              <View style={styles.bigRow}>
                {kcal.trust === 'atLeast' && <Text style={[styles.atLeast, { color: ink.soft }]}>≥</Text>}
                <Num value={kcal.value} style={[styles.big, { color: ink.ink }]} />
                <Text style={[styles.bigUnit, { color: ink.soft }]}>kcal</Text>
              </View>
              <Text style={[styles.line, { color: ink.soft }]}>{view.line}</Text>
              <View style={{ marginTop: 14 }}>
                <Bar ratio={ratio} colors={look.meter} track={ink.track} height={10} />
              </View>
              {kcal.goal ? (
                <View style={styles.underBar}>
                  <Text style={[styles.leftText, { color: ink.ink }]}>{leftText(view)}</Text>
                  <Text style={[styles.goalText, { color: ink.soft }]}>Goal {figureText({ value: kcal.goal, trust: 'whole' })}</Text>
                </View>
              ) : null}
              <View style={styles.macros}>
                {view.macros.map((m) => (
                  <View key={m.key} style={styles.macro}>
                    <View style={styles.macroHead}>
                      <Num value={m.figure.value} prefix={m.figure.gap ? '≥ ' : ''} suffix=" g" style={[styles.macroNum, { color: ink.ink }]} />
                    </View>
                    <Bar ratio={m.figure.value !== null && m.figure.goal ? m.figure.value / m.figure.goal : null}
                      colors={{ under: look.macro[m.key], near: look.macro[m.key], over: look.macro[m.key] }} track={ink.track} height={5} />
                    <Text style={[styles.macroLabel, { color: ink.soft }]}>{m.label}{m.figure.goal ? ` · ${m.figure.goal} g` : ''}</Text>
                  </View>
                ))}
              </View>
              {/* an empty day stays unknown until you say you ate nothing: then it counts as a real zero */}
              {day <= today && (
                <Press label={complete ? 'Day complete, tap to reopen' : 'Mark the day complete'} style={[styles.complete, { borderColor: ink.track, backgroundColor: complete ? look.meter.under : 'transparent' }]}
                  onPress={() => run(engine, markComplete(records, day, !complete, { at: Date.now(), tz: tz() }), onUndoable)}>
                  <Text style={[styles.completeText, { color: complete ? '#FFFFFF' : ink.ink }]}>{complete ? 'Day complete ✓' : view.status === 'empty' ? 'I ate nothing this day' : "That's everything I ate"}</Text>
                </Press>
              )}
            </Card>

            {view.meals.map((m) => (
              <MealCard key={m.meal} m={m} look={look} onAdd={() => add(m.meal)} onEdit={edit} onMenu={() => setMenu(m)}
                onRemove={(rec) => run(engine, removeFoods([rec]), onUndoable)} />
            ))}
          </Animated.View>
          </View>
        </GestureDetector>

        <Text style={[styles.credit, { color: ink.soft }]}>Food data: {FOOD_CREDITS.map((c) => c.split(',')[0]).join(' · ')}</Text>
      </Screen>

      {/* by the thumb, just above the tab bar: add food, or scan */}
      <View style={[styles.dock, { bottom: dockBottom, backgroundColor: look.bar.fill, boxShadow: `${look.bar.shadow}, ${look.bar.edge}` }]}>
        <Press on="fixed" label="Add food" onPress={() => add()} style={styles.dockMain}>
          <Text style={[styles.dockText, { color: ink.ink }]}>+  Add food</Text>
        </Press>
        <View style={[styles.dockRule, { backgroundColor: ink.track }]} />
        <Press on="fixed" label="Scan a barcode" onPress={() => add(undefined, { kind: 'scan' })} style={styles.dockScan}>
          <Text style={[styles.dockText, { color: ink.ink }]}>Scan</Text>
        </Press>
      </View>

      {menu && (
        <MealMenu m={menu} look={look} today={day === today} onClose={() => setMenu(null)}
          onSave={(name) => {
            const ok = run(engine, saveMeal(name, menu.rows.map((r) => r.rec)), onUndoable);
            return ok ? undefined : lastError;
          }}
          onCopyToday={() => run(engine, copyFoods(menu.rows.map((r) => r.rec), { day: today }, { at: Date.now(), tz: tz() }), onUndoable)}
          onClear={() => run(engine, removeFoods(menu.rows.map((r) => r.rec)), onUndoable)} />
      )}
    </View>
  );
}

/** What's left of the goal, said honestly: while the day is open it's "up to" (food may be missing). */
function leftText(v: DayView): string {
  const k = v.kcal;
  if (!k.goal) return '';
  if (k.value === null) return 'Nothing counted yet';
  const left = Math.round(k.goal - k.value);
  const fmt = (n: number) => figureText({ value: Math.abs(n), trust: 'whole' });
  if (left < 0) return `${fmt(left)} over`;
  return `${k.trust === 'whole' ? '' : 'Up to '}${fmt(left)} left`;
}

// ── The week ───────────────────────────────────────────────
/** A tap goes to a day, a swipe to the same weekday a week earlier or later (never past today). */
function Strip({ strip, day, today, look, onPick, coming }: { strip: ReturnType<typeof weekStrip>; day: string; today: string; look: FoodLook; onPick: (d: string) => void; /** the day on its way in, until it is drawn */ coming: () => string | null }) {
  const ink = look.ink;
  const [w, setW] = useState(0);
  const i = Math.max(0, strip.findIndex((d) => d.day === day));
  const at = useSharedValue(i);
  // within a week the pill slides to the day; a new week fades its days in under a pill already in place
  const week = strip[0]?.day;
  const lastWeek = useRef(week);
  useEffect(() => {
    if (week !== lastWeek.current) { lastWeek.current = week; at.value = i; return; }
    at.value = withSpring(i, springs.calm);
  }, [i, week, at]);
  const col = w / 7;
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: at.value * col }] }));

  // the row follows the finger, leaves with the page under it, and the new week comes in from the other side
  const { width } = useWindowDimensions();
  const x = useSharedValue(0), start = useSharedValue(0), vel = useSharedValue(0);
  /** -1 or +1 from the let go until that week is here */
  const turning = useSharedValue(0);
  /** a finger that came down in between: it catches the new week when that comes in under it, and let go before that it counts as one week more */
  const early = useSharedValue(false);
  const last = strip.some((d) => d.isToday || d.future);
  // the day as it is when the swipe arrives: a quick second one can come before the row has been drawn for the new week
  const shown = useRef(day);
  shown.current = day;
  const turn = (dir: number) => {
    haptic.select();
    const to = addDays(coming() ?? shown.current, dir * 7);
    onPick(to > today ? today : to);
  };
  // the row is out and nothing is coming: a finger caught the page on its way, so the day stayed. The row comes back. Is the
  // new week only slow to draw, it waits for it
  const settle = () => { if (!coming()) { turning.value = 0; x.value = withSpring(0, springs.calm); } };
  useLayoutEffect(() => {
    const dir = turning.value;
    if (!dir) return;
    turning.value = 0;
    x.value = dir * width;
    x.value = withSpring(0, { ...springs.push, velocity: vel.value * 0.6 });
  }, [week]); // eslint-disable-line react-hooks/exhaustive-deps
  const swipe = usePanGesture({
    activeOffsetX: [-14, 14],
    failOffsetY: [-12, 12],
    onActivate: (e) => { 'worklet'; early.value = turning.value !== 0; if (early.value) return; cancelAnimation(x); start.value = x.value - e.translationX; },
    onUpdate: (e) => {
      'worklet';
      if (turning.value) return;
      if (early.value) { early.value = false; cancelAnimation(x); start.value = x.value - e.translationX; }
      const t = start.value + e.translationX;
      x.value = t < 0 && last ? -rubberBand(-t, width) : t;
    },
    onDeactivate: (e) => {
      'worklet';
      const way = -flicked(e.translationX, e.velocityX, width);
      if (turning.value) {
        if (way === turning.value) scheduleOnRN(turn, way);
        return;
      }
      early.value = false;
      const dir = way === 1 && last ? 0 : way;
      if (!dir) { x.value = withSpring(0, { ...springs.calm, velocity: e.velocityX }); return; }
      turning.value = dir;
      vel.value = e.velocityX;
      x.value = withSpring(-dir * width * 1.25, { ...springs.push, velocity: e.velocityX }, (done) => {
        'worklet';
        if (done && turning.value) scheduleOnRN(settle);
      });
      scheduleOnRN(turn, dir);
    },
    onFinalize: () => { 'worklet'; if (!turning.value && Math.abs(x.value) > 0.5) x.value = withSpring(0, springs.calm); },
  });
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    // the finger lands on what stands still, not on the row: a quick second swipe comes while the row is off the screen, and
    // there it would touch nothing at all (OnePlus, 24 Dec: lost up to 0.3 s after the first)
    <GestureDetector gesture={swipe}>
    <View collapsable={false}>
    <Animated.View style={[styles.strip, slide]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && <Animated.View style={[styles.pill, { width: col, backgroundColor: look.card.fill, boxShadow: `${look.card.shadow}, ${look.card.edge}` }, pill]} />}
      {strip.map((d) => (
        <Press key={d.day} label={d.day} onPress={() => onPick(d.day)} style={[styles.stripDay, { opacity: d.future ? 0.35 : 1 }]}>
          <Text style={[styles.stripLetter, { color: ink.soft }]}>{d.letter}</Text>
          <Text style={[styles.stripDate, { color: ink.ink }]}>{d.date}</Text>
          <View collapsable={false} style={[styles.mark, d.status === 'complete' ? { backgroundColor: look.meter.under } : d.status === 'partial' ? { backgroundColor: ink.soft } : null]} />
        </Press>
      ))}
    </Animated.View>
    </View>
    </GestureDetector>
  );
}

// ── A meal ─────────────────────────────────────────────────
function MealCard({ m, look, onAdd, onEdit, onRemove, onMenu }: { m: MealView; look: FoodLook; onAdd: () => void; onEdit: (r: FoodLog) => void; onRemove: (r: FoodLog) => void; onMenu: () => void }) {
  const ink = look.ink;
  return (
    <Animated.View layout={LinearTransition.springify().stiffness(springs.calm.stiffness).damping(springs.calm.damping)}>
      <Card pad={0}>
        <Press label={`${m.name} options`} onPress={m.rows.length ? onMenu : onAdd} onLongPress={m.rows.length ? onMenu : onAdd} style={styles.mealHead}>
          <Text style={[styles.mealName, { color: ink.ink }]}>{m.name}</Text>
          {m.kcal.value !== null ? <Num value={m.kcal.value} prefix={m.kcal.trust === 'atLeast' ? '≥ ' : ''} suffix=" kcal" style={[styles.mealKcal, { color: ink.soft }]} /> : null}
        </Press>
        {m.rows.map((r) => (
          <Animated.View key={r.id} entering={FadeIn.duration(220)} exiting={FadeOut.duration(140)} layout={LinearTransition.springify().stiffness(springs.calm.stiffness).damping(springs.calm.damping)}>
            <SwipeRow label={r.name} danger={look.danger} onPress={() => onEdit(r.rec)} onRemove={() => onRemove(r.rec)}>
              <View style={[styles.row, { backgroundColor: 'transparent' }]}>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[styles.rowName, { color: ink.ink }]}>{r.name}</Text>
                  <Text numberOfLines={1} style={[styles.rowSub, { color: ink.soft }]}>{r.brand ? `${r.brand} · ` : ''}{r.amount}</Text>
                </View>
                <Text style={[styles.rowKcal, { color: ink.ink }]}>{r.kcal === null ? '–' : `${r.estimated ? '≈ ' : ''}${Math.round(r.kcal)}`}</Text>
              </View>
            </SwipeRow>
          </Animated.View>
        ))}
        <Press label={`Add to ${m.name}`} onPress={onAdd} style={styles.addRow}>
          <Text style={[styles.addText, { color: ink.soft }]}>+  Add to {m.name.toLowerCase()}</Text>
        </Press>
      </Card>
    </Animated.View>
  );
}

/** A meal's menu: save it to log again in one tap, copy it to today, or clear it. Grows from just below the meal. */
function MealMenu({ m, look, today, onClose, onSave, onCopyToday, onClear }: {
  m: MealView; look: FoodLook; today: boolean; onClose: () => void; onSave: (name: string) => string | undefined; onCopyToday: () => void; onClear: () => void;
}) {
  const ink = look.ink;
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(m.name);
  const [error, setError] = useState('');
  const k = useSharedValue(0);
  useEffect(() => { k.value = withSpring(1, springs.calm); }, [k]);
  // once it is closing nothing in it answers: "Clear" sits where the next tap lands
  const [closing, setClosing] = useState(false);
  const shut = useRef(false);
  const once = (f: () => void) => () => { if (!shut.current) f(); };
  const close = () => { shut.current = true; setClosing(true); Keyboard.dismiss(); k.value = withSpring(0, { ...springs.quick, overshootClamping: true }, (done) => { if (done) scheduleOnRN(onClose); }); };
  const closeRef = useRef(close);
  closeRef.current = close;
  // Android's Back closes the menu, not the page under it (registered after the app's own, so it is asked first)
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { closeRef.current(); return true; });
    return () => sub.remove();
  }, []);
  // a note already there would lie on it (nav.setCover); the one that says what was cleared comes after, so it shows
  useEffect(() => { setCover(true); return () => setCover(false); }, []);
  const card = useAnimatedStyle(() => ({ opacity: k.value, transform: [{ scale: interpolate(k.value, [0, 1], [0.95, 1]) }, { translateY: interpolate(k.value, [0, 1], [12, 0]) }] }));
  const scrim = useAnimatedStyle(() => ({ opacity: k.value }));
  // a second quick tap on the meal is not one beside its menu
  const up = useSharedValue(false);
  const tapAway = useTapGesture({ onBegin: () => { 'worklet'; up.value = k.value > 0.9; }, onActivate: () => { 'worklet'; if (up.value) scheduleOnRN(close); } });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={closing ? 'none' : 'auto'}>
      <GestureDetector gesture={tapAway}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: look.scrim }, scrim]} />
      </GestureDetector>
      <Animated.View style={[styles.menu, card]}>
        <View style={[styles.menuCard, { backgroundColor: look.sheet, boxShadow: look.card.shadow }]}>
          <Text style={[styles.menuTitle, { color: ink.soft }]}>{m.name} · {m.rows.length} {m.rows.length === 1 ? 'food' : 'foods'}</Text>
          {naming ? (
            <View style={{ padding: 10 }}>
              <TextInput value={name} onChangeText={setName} autoFocus selectTextOnFocus style={[styles.menuInput, { color: ink.ink, borderColor: ink.track }]} />
              {error ? <Text style={{ color: look.danger, fontFamily: F.regular, marginTop: 6 }}>{error}</Text> : null}
              <Button ink={ink} label="Save meal" style={{ marginTop: 10, height: 48 }} onPress={once(() => { const e = onSave(name); if (e) setError(e); else close(); })} />
            </View>
          ) : (
            <>
              <MenuItem label="Save as a meal to log again" ink={ink} onPress={() => setNaming(true)} />
              {!today && <MenuItem label="Copy to today" ink={ink} onPress={once(() => { onCopyToday(); close(); })} />}
              <MenuItem label={`Clear ${m.name.toLowerCase()}`} ink={{ ...ink, ink: look.danger }} onPress={once(() => { onClear(); close(); })} />
            </>
          )}
        </View>
      </Animated.View>
    </View>
  );
}
function MenuItem({ label, ink, onPress }: { label: string; ink: FoodLook['ink']; onPress: () => void }) {
  return <Press label={label} onPress={onPress} style={styles.menuItem}><Text style={[styles.menuText, { color: ink.ink }]}>{label}</Text></Press>;
}

const styles = StyleSheet.create({
  // the shell's top-right slot is 56 dp wide: the pill fits it on one line at any width
  todayBtn: { height: 36, maxWidth: 56, paddingHorizontal: 9, borderRadius: 18, justifyContent: 'center' },
  todayText: { fontFamily: F.medium, fontSize: 13 },
  strip: { flexDirection: 'row', height: 66 },
  pill: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 20 },
  stripDay: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  stripLetter: { fontFamily: F.medium, fontSize: 12 },
  stripDate: { fontFamily: F.medium, fontSize: 18, marginTop: 2, fontVariant: ['tabular-nums'] },
  mark: { width: 5, height: 5, borderRadius: 3, marginTop: 4 },
  bigRow: { flexDirection: 'row', alignItems: 'baseline' },
  atLeast: { ...TYPE.number, fontSize: 34, marginRight: 6 },
  big: { ...TYPE.number, fontSize: 56, padding: 0 },
  bigUnit: { fontFamily: F.regular, fontSize: 18, marginLeft: 8 },
  line: { fontFamily: F.regular, fontSize: 14, marginTop: 2 },
  macros: { flexDirection: 'row', gap: 14, marginTop: 18 },
  macro: { flex: 1 },
  macroHead: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 6 },
  macroNum: { fontFamily: F.medium, fontSize: 17, fontVariant: ['tabular-nums'], padding: 0 },
  underBar: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  leftText: { fontFamily: F.medium, fontSize: 14 },
  goalText: { fontFamily: F.regular, fontSize: 14 },
  macroLabel: { fontFamily: F.regular, fontSize: 12, marginTop: 5 },
  complete: { marginTop: 18, height: 44, borderRadius: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  completeText: { fontFamily: F.medium, fontSize: 15 },
  mealHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 18, paddingBottom: 6 },
  mealName: { fontFamily: F.semibold, fontSize: 18 },
  mealKcal: { fontFamily: F.regular, fontSize: 15, fontVariant: ['tabular-nums'], padding: 0 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 10, minHeight: 56 },
  rowName: { fontFamily: F.medium, fontSize: 16 },
  rowSub: { fontFamily: F.regular, fontSize: 13, marginTop: 2 },
  rowKcal: { fontFamily: F.regular, fontSize: 16, fontVariant: ['tabular-nums'], marginLeft: 12 },
  addRow: { paddingHorizontal: 18, paddingVertical: 14 },
  addText: { fontFamily: F.medium, fontSize: 15 },
  credit: { fontFamily: F.regular, fontSize: 11, textAlign: 'center', marginTop: 10, paddingHorizontal: 20 },
  dock: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', height: 56, borderRadius: 28 },
  dockMain: { flex: 1, height: 56, justifyContent: 'center', paddingLeft: 22 },
  dockText: { fontFamily: F.semibold, fontSize: 17 },
  dockRule: { width: 1, height: 26 },
  dockScan: { height: 56, justifyContent: 'center', paddingHorizontal: 22 },
  menu: { position: 'absolute', left: 24, right: 24, top: '30%' },
  menuCard: { borderRadius: 24, padding: 8 },
  menuTitle: { fontFamily: F.medium, fontSize: 13, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  menuItem: { paddingHorizontal: 12, paddingVertical: 14 },
  menuText: { fontFamily: F.medium, fontSize: 16 },
  menuInput: { fontFamily: F.regular, fontSize: 17, borderBottomWidth: 1, paddingVertical: 6 },
});
