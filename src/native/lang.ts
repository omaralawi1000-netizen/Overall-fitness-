/**
 * The app's one language. Every page is in English for now (the app has no language switch yet), so the workout and the
 * Coach are too, and one build never mixes the two. Every word has its Danish beside it (BRIEF: both languages for every
 * string); when the app gets its switch, this is the one place that reads it.
 */
export type Lang = 'en' | 'da';
export const APP_LANG: Lang = 'en';

import { useSyncExternalStore } from 'react';
let shown: Lang = APP_LANG;
const subs = new Set<() => void>();
/**
 * The language the home and its bar show. Until the app has its switch, only the home's feel test changes it (a long
 * press on You), so the bar under the home never speaks another language than the home above it.
 */
export function setShownLang(l: Lang) { if (l !== shown) { shown = l; subs.forEach((f) => f()); } }
export const useShownLang = (): Lang => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => shown);
