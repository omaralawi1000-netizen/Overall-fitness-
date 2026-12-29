// Every move between screens goes through here: which tab is showing, the screens pushed on top of it, the sheet that
// is open, and the short note with Undo at the bottom. Screens never hold another screen's state; they call these.
// App.tsx draws what this says (ui/Tabs, ui/Stack, ui/ModalSheet, ui/Toast). The Coach keeps its own switch
// (coach/open.ts) and opens over everything.
import { useSyncExternalStore, type ReactNode } from 'react';
import { openCoach as coach } from './coach/open';
import type { Lang } from './lang';

// The four tabs of docs/DESIGN.md section 7: Home, Train, Food, Health (his Health section, 6 Dec). You (profile, goals,
// units, backup, settings) is a page pushed from the glyph at the top right, not a tab. The tab bar sizes itself to how
// many there are, App.tsx gives each one its screen, and ui/Icon.tsx draws an icon with the same name.
export const TABS = ['home', 'train', 'food', 'health'] as const;
export type Tab = (typeof TABS)[number];
export const TAB_NAMES: Record<Lang, Record<Tab | 'coach', string>> = {
  en: { home: 'Home', train: 'Train', food: 'Food', health: 'Health', coach: 'Coach' },
  da: { home: 'Hjem', train: 'Træning', food: 'Mad', health: 'Sundhed', coach: 'Coach' },
};

/** A screen pushed on top of the tabs. It slides in from the right and goes back with a swipe from the left. */
export interface Pushed { id: number; render: () => ReactNode }
/**
 * A sheet from the bottom. `render` gets `close` so its own buttons can shut it. A `tall` sheet takes the whole height
 * at once and stays put when the keyboard opens (the keyboard covers its lower part), for a page that types and scrolls.
 */
export interface SheetEntry { id: number; render: (close: () => void) => ReactNode; tall?: boolean }
export interface Note { id: number; text: string; undo?: () => void; action?: string; sticky?: boolean; ms?: number; key?: string }

interface State { tab: Tab; stack: Pushed[]; sheet: SheetEntry | null; note: Note | null; dock: Partial<Record<Tab, number>>; mini: number; foot: number; cover: number }
let state: State = { tab: 'home', stack: [], sheet: null, note: null, dock: {}, mini: 0, foot: 0, cover: 0 };
let seq = 0;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
/** Nothing lies over the screens and nothing is being said: the moment for a note that can wait. */
export const calm = () => !state.sheet && !state.cover && !state.note;
/** hears of every move, sheet and note */
export const onNav = subscribe;
export const useNav = () => useSyncExternalStore(subscribe, () => state);

/** Show a tab. Screens pushed on the old tab go (a tab always opens at its own top). */
export function go(tab: Tab) {
  if (tab === state.tab && !state.stack.length) return;
  set({ tab, stack: [] });
}
/** The page he sees behind the Coach, in the words the Coach reads ("this day" is the one Food shows). */
let foodDay: string | null = null;
export const showsFoodDay = (day: string | null) => { foodDay = day; };
export const onScreen = () => (state.stack.length ? 'a page opened from ' : '') + TAB_NAMES.en[state.tab] + (state.tab === 'food' && foodDay && !state.stack.length ? `, showing ${foodDay}` : '');
/** Two taps this close are one: he tapped again because the phone was busy, and both arrive together. */
export const SAME_TAP_MS = 350;
let pushed = 0, sheetAt = 0;
export function push(render: () => ReactNode): number {
  const now = Date.now(), last = state.stack.at(-1);
  if (last && now >= pushed && now - pushed < SAME_TAP_MS) return last.id;
  pushed = now;
  const id = ++seq;
  set({ stack: [...state.stack, { id, render }] });
  return id;
}
/** Take a screen off after its slide-out has finished (ui/Stack calls this with its id): only that one, however late it comes. */
export function pop(id = state.stack.at(-1)?.id) { if (state.stack.some((p) => p.id === id)) set({ stack: state.stack.filter((p) => p.id !== id) }); }
export function openSheet(render: SheetEntry['render'], o: { tall?: boolean } = {}): number {
  const now = Date.now();
  if (state.sheet && now >= sheetAt && now - sheetAt < SAME_TAP_MS) return state.sheet.id;
  sheetAt = now;
  const id = ++seq;
  set({ sheet: { id, render, tall: o.tall } });
  return id;
}
/** A tap inside the sheet that is up opens the next one in its place: never the opener's second tap, however soon it comes. */
export const nextSheet = () => { sheetAt = 0; };
/** Removes the sheet at once; for the slide-down, call the `close` a sheet's render gets. */
export function dropSheet(id?: number) { if (state.sheet && (id === undefined || state.sheet.id === id)) set({ sheet: null }); }
/**
 * A short note above the tab bar, with Undo when it is given (or another word for its button). A new one replaces the old,
 * except over a `sticky` one (a save that failed): an ordinary note waits until it has gone, so a later tap's note never
 * hides that something wasn't saved (Codex, 13 Dec). `ms` is how long it stands; a sticky one with a button and no `ms`
 * stays until he taps it or swipes it away. Only the newest waiting ordinary note is kept; a second failure
 * waits behind the first, and every failure shows before it. `key` names the action a note
 * is about, so `forgetNote` can take back its "Added…" when that very save fails.
 */
let waiting: Note | null = null;
/** failure notes behind the one shown: each one is kept, in order, so no Try again is lost (Codex, 13 Dec) */
const failures: Note[] = [];
export function toast(text: string, undo?: () => void, action = 'Undo', o: { sticky?: boolean; ms?: number; key?: string } = {}) {
  const note = { id: ++seq, text, undo, action, sticky: !!o.sticky, ms: o.ms, key: o.key };
  // the same failure again (he tapped twice), with nothing to tap on it: said once
  if (note.sticky && !undo && [state.note, ...failures].some((x) => x?.sticky && !x.undo && x.text === text)) return;
  if (state.note?.sticky) {
    if (note.sticky) failures.push(note); else waiting = note;
    return;
  }
  set({ note });
}
/** Takes back the notes about one action (its save failed, so its "Added…" and Undo are wrong). */
export function forgetNote(key: string) {
  if (waiting?.key === key) waiting = null;
  if (state.note?.key === key) set({ note: null });
}
export function dropToast(id: number) {
  if (state.note?.id !== id) return;
  let next = failures.shift() ?? null;
  if (!next) { next = waiting; waiting = null; }
  set({ note: next });
}
/**
 * A tab with its own bar above the tab bar (the Food tab's "Add food · Scan") says how tall it is, so the note rises
 * above it instead of covering it. 0 takes it away. Only counts while that tab shows with nothing pushed on it.
 */
/**
 * A bar that rests on the tab bar on every tab (the live workout, small) says how tall it is, so every page keeps
 * clear of it (ui/Screen.tsx useBottomRoom) and the note rises above it. 0 when it goes.
 */
export function setMini(height: number) { if (state.mini !== height) set({ mini: height }); }
/** What covers the tabs (the live workout, full) says how far up its own buttons reach, and the note stands above those. 0 when it goes. */
export function setFoot(height: number) { if (state.foot !== height) set({ foot: height }); }
/**
 * A screen's own sheet (the workout's number pad, its menus) opened or closed. A note already showing waits out of the way
 * until it has gone, as it does for `openSheet`: it would lie on the sheet's own buttons (ui/Toast.tsx).
 */
export function setCover(on: boolean) { if (on !== !!state.cover) set({ cover: on ? ++seq : 0 }); }
export function setDock(tab: Tab, height: number) {
  if ((state.dock[tab] ?? 0) !== height) set({ dock: { ...state.dock, [tab]: height } });
}

/**
 * The Android back button, innermost first: the sheet, then a pushed screen, then back to the home tab, then what lies
 * over the home's place (its widgets, an earlier day). False when
 * there is nothing left to go back from (Android then leaves the app). The Coach and a live workout handle their own.
 */
export const back: { closeSheet: (() => void) | null; popTop: (() => void) | null; /** what lies over the home's place */ home: (() => void) | null } = { closeSheet: null, popTop: null, home: null };
export function goBack(): boolean {
  if (state.sheet) { (back.closeSheet ?? (() => dropSheet()))(); return true; }
  if (state.stack.length) { (back.popTop ?? pop)(); return true; }
  if (state.tab !== 'home') { go('home'); return true; }
  if (back.home) { back.home(); return true; }
  return false;
}

/** The pushed screen that shows goes, whatever sheet is still open over it: what it was about has been deleted. */
export const leaveScreen = () => { if (state.stack.length) (back.popTop ?? pop)(); };

// ── What other parts do, by name ──────────────────────────────
// The part that owns a job registers it (the workout screen registers startWorkout, the food screen openFood ...), so the
// home and the Coach can ask for it without knowing where it lives. Until a part registers, its tab opens.

export interface Jobs {
  /** start a workout: from a routine, or an empty one */
  startWorkout: (routineId?: string) => void;
  /** open food logging, into a meal when one is given */
  openFood: (meal?: string, day?: string) => void;
  /** the sheet that asks for today's weight */
  weighIn: () => void;
  /** open You (profile, goals, units, backup, settings) on top of the tab that shows */
  openYou: () => void;
}
const jobs: Partial<Jobs> = {};
let pendingFood: Parameters<Jobs['openFood']> | undefined;
/** A part says which jobs it does. Returns the call that takes them back (for a screen that unmounts). */
export function provide(j: Partial<Jobs>): () => void {
  Object.assign(jobs, j);
  // a food request made before Food first mounted (its tab mounts on first visit) runs once Food is there (Codex)
  if (j.openFood && pendingFood) { const p = pendingFood; pendingFood = undefined; j.openFood(...p); }
  return () => { for (const k of Object.keys(j) as (keyof Jobs)[]) if (jobs[k] === j[k]) delete jobs[k]; };
}
export const startWorkout = (routineId?: string) => { if (jobs.startWorkout) jobs.startWorkout(routineId); else go('train'); };
export const openFood = (meal?: string, day?: string) => {
  go('food');
  if (jobs.openFood) jobs.openFood(meal, day); else pendingFood = [meal, day];
};
export const openYou = () => jobs.openYou?.();
export const weighIn = () => { if (jobs.weighIn) jobs.weighIn(); else openYou(); };
/** The Coach over everything; `line` (the home's line he tapped) opens the talk in the Coach's words. */
export const openCoach = (line?: unknown) => coach(false, typeof line === 'string' ? line : undefined);
