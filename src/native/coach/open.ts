/**
 * Whether the Coach is open, and which: the real one, or the preview with made-up answers (no key, a throwaway database).
 * Any screen can open it (the Lab now, the home once it has a Coach entry): `openCoach()`. App.tsx draws it over everything.
 */
import { useSyncExternalStore } from 'react';

type Open = false | 'real' | 'demo';
let open: Open = false;
const listeners = new Set<() => void>();
const set = (v: Open) => { if (open !== v) { open = v; listeners.forEach((l) => l()); } };

export const openCoach = (demo?: boolean) => set(demo === true ? 'demo' : 'real');
export const closeCoach = () => set(false);
export const useCoachOpen = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => open);
