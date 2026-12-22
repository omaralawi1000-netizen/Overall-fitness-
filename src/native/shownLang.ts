import { useSyncExternalStore } from 'react';
import { APP_LANG, type Lang } from './lang';

let shown: Lang = APP_LANG;
const subs = new Set<() => void>();
/**
 * The language the home and its bar show. Until the app has its switch, only the home's feel test changes it (a long
 * press on You), so the bar under the home never speaks another language than the home above it.
 */
export function setShownLang(l: Lang) { if (l !== shown) { shown = l; subs.forEach((f) => f()); } }
export const useShownLang = (): Lang => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => shown);
