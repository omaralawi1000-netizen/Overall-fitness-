// Every move between screens goes through here: which tab is showing, the screens pushed on top of it, the sheet that
// is open, and the short note with Undo at the bottom. Screens never hold another screen's state; they call these.
// App.tsx draws what this says (ui/Tabs, ui/Stack, ui/ModalSheet, ui/Toast). The Coach keeps its own switch
// (coach/open.ts) and opens over everything.
import { useSyncExternalStore, type ReactNode } from 'react';
import { openCoach as coach } from './coach/open';

export type Tab = 'home' | 'train' | 'food' | 'you';
export const TABS: readonly Tab[] = ['home', 'train', 'food', 'you'];

/** A screen pushed on top of the tabs. It slides in from the right and goes back with a swipe from the left. */
export interface Pushed { id: number; render: () => ReactNode }
/** A sheet from the bottom. `render` gets `close` so its own buttons can shut it. */
export interface SheetEntry { id: number; render: (close: () => void) => ReactNode }
export interface Note { id: number; text: string; undo?: () => void }

interface State { tab: Tab; stack: Pushed[]; sheet: SheetEntry | null; note: Note | null }
let state: State = { tab: 'home', stack: [], sheet: null, note: null };
let seq = 0;
const listeners = new Set<() => void>();
const set = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useNav = () => useSyncExternalStore(subscribe, () => state);

/** Show a tab. Screens pushed on the old tab go (a tab always opens at its own top). */
export function go(tab: Tab) {
  if (tab === state.tab && !state.stack.length) return;
  set({ tab, stack: [] });
}
export function push(render: () => ReactNode): number {
  const id = ++seq;
  set({ stack: [...state.stack, { id, render }] });
  return id;
}
/** Take the top screen off (after its slide-out has finished: ui/Stack calls this). */
export function pop() { if (state.stack.length) set({ stack: state.stack.slice(0, -1) }); }
export function openSheet(render: SheetEntry['render']): number {
  const id = ++seq;
  set({ sheet: { id, render } });
  return id;
}
/** Removes the sheet at once; for the slide-down, call the `close` a sheet's render gets. */
export function dropSheet(id?: number) { if (state.sheet && (id === undefined || state.sheet.id === id)) set({ sheet: null }); }
/** A short note above the tab bar, with Undo when it is given. A new one replaces the old. */
export function toast(text: string, undo?: () => void) { set({ note: { id: ++seq, text, undo } }); }
export function dropToast(id: number) { if (state.note?.id === id) set({ note: null }); }

/**
 * The Android back button, innermost first: the sheet, then a pushed screen, then back to the home tab. False when
 * there is nothing left to go back from (Android then leaves the app). The Coach and a live workout handle their own.
 */
export const back: { closeSheet: (() => void) | null; popTop: (() => void) | null } = { closeSheet: null, popTop: null };
export function goBack(): boolean {
  if (state.sheet) { (back.closeSheet ?? (() => dropSheet()))(); return true; }
  if (state.stack.length) { (back.popTop ?? pop)(); return true; }
  if (state.tab !== 'home') { go('home'); return true; }
  return false;
}

// ── What other parts do, by name ──────────────────────────────
// The part that owns a job registers it (the workout screen registers startWorkout, the food screen openFood ...), so the
// home and the Coach can ask for it without knowing where it lives. Until a part registers, its tab opens.

export interface Jobs {
  /** start a workout: from a routine, or an empty one */
  startWorkout: (routineId?: string) => void;
  /** open food logging, into a meal when one is given */
  openFood: (meal?: string) => void;
  /** log today's weight */
  weighIn: () => void;
}
const jobs: Partial<Jobs> = {};
/** A part says which jobs it does. Returns the call that takes them back (for a screen that unmounts). */
export function provide(j: Partial<Jobs>): () => void {
  Object.assign(jobs, j);
  return () => { for (const k of Object.keys(j) as (keyof Jobs)[]) if (jobs[k] === j[k]) delete jobs[k]; };
}
export const startWorkout = (routineId?: string) => { if (jobs.startWorkout) jobs.startWorkout(routineId); else go('train'); };
export const openFood = (meal?: string) => { go('food'); jobs.openFood?.(meal); };
export const weighIn = () => { if (jobs.weighIn) jobs.weighIn(); else go('you'); };
export const openCoach = () => coach();
