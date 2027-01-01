/**
 * Whether the Coach is open, and which: the real one, or the preview with made-up answers (no key, a throwaway database).
 * Any screen can open it (the Lab now, the home once it has a Coach entry): `openCoach()`. App.tsx draws it over everything.
 */
import { useSyncExternalStore } from 'react';

type Open = false | 'real' | 'demo';
let open: Open = false;
const listeners = new Set<() => void>();
const set = (v: Open) => { if (open !== v) { open = v; listeners.forEach((l) => l()); } };

let lead: string | null = null;
/** `lead`: the home's line he tapped; the talk opens with it as the Coach's words (DESIGN.md 9.4). */
export const openCoach = (demo?: boolean, line?: string) => {
  lead = demo !== true && typeof line === 'string' && line.trim() ? line : null;
  set(demo === true ? 'demo' : 'real');
};
/** The line the Coach was opened with, once: the screen takes it as it opens. */
export const takeLead = () => { const l = lead; lead = null; return l; };
export const closeCoach = () => set(false);
export const coachOpen = () => open !== false;
export const useCoachOpen = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => open);
