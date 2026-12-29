// The app's look in one place: every screen outside the home takes its colours, type, glass and spacing from here, so a
// new look drops in by changing this file alone. It points at the home's look (home/look.ts, redesigned 6 Dec after
// "Just do it the way you think would be beautiful"; not approved yet): the same white frost with a lit rim, the same
// shadow, one colour per part of the day (DATA) and thin big numbers. Motion lives in ../../motion/tokens.ts.
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { DATA, F, INK, WALLPAPERS, type Ink, type Part, type Tone } from '../home/look';
import { skyAt, type Sky } from '../home/brief';
import { useNav } from '../nav';

export { DATA, F };
export type { Ink, Part, Tone };

/** Sizes in dp. */
export const SIZE = {
  /** the floating tab bar: its height, its gap above the phone's own bottom inset and at the sides. The home's page draws
   * the same bar in the same place (home/page/home.js, `layout`), so change both */
  tabBar: 60, tabGap: 14, barSide: 14,
  /** side margin of every page */
  side: 16,
  /** the page title before it shrinks into the bar at the top */
  largeTitle: 36,
  /** the bar at the top of a page once it has scrolled */
  topBar: 52,
  /** corners */
  card: 28, sheet: 34, pill: 999,
  /** the smallest thing a thumb is asked to hit */
  touch: 48,
} as const;

export const TYPE = {
  largeTitle: { fontFamily: F.semibold, fontSize: SIZE.largeTitle, letterSpacing: -1.1, lineHeight: 42 },
  title: { fontFamily: F.semibold, fontSize: 17, letterSpacing: -0.3 },
  heading: { fontFamily: F.medium, fontSize: 20, letterSpacing: -0.4 },
  body: { fontFamily: F.regular, fontSize: 16, lineHeight: 22 },
  label: { fontFamily: F.medium, fontSize: 14, letterSpacing: -0.1 },
  small: { fontFamily: F.regular, fontSize: 13, lineHeight: 18 },
  tab: { fontFamily: F.medium, fontSize: 11, lineHeight: 13 },
  /** big numbers (40 and up) are thin; smaller ones use `body` with tabular-nums */
  number: { fontFamily: F.thin, fontVariant: ['tabular-nums' as const] },
} as const;

export interface Look {
  sky: Sky;
  tone: Tone;
  ink: Ink;
  /** the blurred wallpaper every page sits on, and the colour under it */
  backdrop: number;
  base: string;
  /** a wash over the backdrop so text on cards reads on any picture */
  veil: string;
  /** a card on the page: the backdrop is already blurred and still, so a card is a tinted fill, never a live blur */
  card: { fill: string; edge: string; shadow: string };
  /** the floating bars (tab bar, toast, mini player): nearly full, since words scroll under them; `clear` over a still picture */
  bar: { fill: string; clear: string; edge: string; shadow: string; active: string };
  /** what dims the app behind an open sheet */
  scrim: string;
  /** a sheet's own fill */
  sheet: string;
  /** a word that takes something away, or says what went wrong: readable on this tone's cards and sheets */
  danger: string;
}

/**
 * The floating bars' glass, by tone: the home's cool white by day, its smoked glass by night (6 Dec, so the tab bar
 * and the home's panes read as one material). Nearly full: nothing is blurred behind them, and at 80 to 86 % a page's words
 * read through and mixed with the bar's own (OnePlus, 23 Dec). A real blur under them comes with the shared glass.
 */
const BAR: Record<Tone, Look['bar']> = {
  light: { fill: 'rgba(246,248,255,0.96)', clear: 'rgba(246,248,255,0.86)', edge: 'inset 0px 1px 0px rgba(255,255,255,1), inset 0px 0px 0px 1px rgba(255,255,255,0.5)', shadow: '0px 18px 40px -10px rgba(18,26,56,0.32), 0px 2px 8px rgba(18,26,56,0.08)', active: 'rgba(18,26,46,0.08)' },
  dark: { fill: 'rgba(16,18,28,0.96)', clear: 'rgba(16,18,28,0.80)', edge: 'inset 0px 1px 0px rgba(255,255,255,0.30), inset 0px 0px 0px 1px rgba(255,255,255,0.10)', shadow: '0px 18px 40px -10px rgba(2,2,14,0.6), 0px 2px 8px rgba(2,2,14,0.2)', active: 'rgba(255,255,255,0.14)' },
};

// The home decides its glass from what is behind it (his Places picture can be dark at dusk while the hour says day),
// and says so here, so the tab bar and the note over the home take the same glass.
let homeGlass: Tone | null = null;
const glassListeners = new Set<() => void>();
export function setHomeGlass(tone: Tone | null) {
  if (homeGlass === tone) return;
  homeGlass = tone;
  glassListeners.forEach((l) => l());
}
const subscribeGlass = (l: () => void) => { glassListeners.add(l); return () => { glassListeners.delete(l); }; };

/**
 * The glass of docs/DESIGN.md section 3 over the home's live place: light frost with dark ink by day, smoked with white
 * ink after dusk. The bar and the Coach button are one step quieter than the pill. Over the home they sit on the place's
 * own frost (the page blurs the picture under the horizon), so they are a fill, an edge and a shadow, never a second blur.
 */
export const HOME_GLASS = {
  light: {
    pill: 'rgba(250,251,253,0.66)', bar: 'rgba(250,251,253,0.58)', on: 'rgba(13,26,44,0.12)',
    ink: '#0d1a2c', soft: 'rgba(13,26,44,0.82)', button: '#0d1a2c', buttonInk: '#ffffff',
    edge: 'inset 0px 1px 0px rgba(255,255,255,0.85), inset 0px 0px 0px 0.5px rgba(255,255,255,0.42)',
    shadow: '0px 1px 2px rgba(20,40,60,0.06), 0px 12px 30px -8px rgba(20,40,60,0.20)',
    lift: '0px 2px 4px rgba(0,4,16,0.12), 0px 20px 40px -12px rgba(0,4,16,0.42)',
  },
  dark: {
    pill: 'rgba(16,20,42,0.44)', bar: 'rgba(16,20,42,0.34)', on: 'rgba(255,255,255,0.14)',
    ink: '#ffffff', soft: 'rgba(255,255,255,0.80)', button: '#ffffff', buttonInk: '#0d1a2c',
    edge: 'inset 0px 1px 0px rgba(255,255,255,0.24), inset 0px 0px 0px 0.5px rgba(255,255,255,0.08)',
    shadow: '0px 1px 2px rgba(0,4,16,0.10), 0px 14px 34px -10px rgba(0,4,16,0.46)',
    lift: '0px 2px 4px rgba(0,4,16,0.12), 0px 20px 40px -12px rgba(0,4,16,0.42)',
  },
} as const;
export type HomeGlass = (typeof HOME_GLASS)[Tone];

/** The tab bar's and the note's glass and ink: the home's glass while the home shows, the page's otherwise. */
export function useBarLook(): { bar: Look['bar']; ink: Ink; home: HomeGlass | null } {
  const look = useLook();
  const { tab, stack } = useNav();
  const glass = useSyncExternalStore(subscribeGlass, () => homeGlass);
  const onHome = tab === 'home' && !stack.length && glass != null;
  const tone = onHome ? glass : look.tone;
  return { bar: BAR[tone], ink: INK[tone], home: onHome ? HOME_GLASS[glass] : null };
}

function lookFor(sky: Sky): Look {
  const w = WALLPAPERS[sky];
  const ink = INK[w.tone];
  const light = w.tone === 'light';
  return {
    sky, tone: w.tone, ink, backdrop: w.blur, base: w.base,
    veil: light ? 'rgba(255,255,255,0.22)' : 'rgba(8,6,28,0.32)',
    card: light
      ? { fill: 'rgba(255,255,255,0.62)', edge: ink.edge, shadow: ink.shadow }
      : { fill: 'rgba(36,28,82,0.55)', edge: ink.edge, shadow: ink.shadow },
    bar: BAR[w.tone],
    scrim: light ? 'rgba(10,14,30,0.32)' : 'rgba(0,0,0,0.5)',
    sheet: light ? '#F4F6FC' : '#211B4E',
    danger: light ? '#C2372E' : '#FF9A94',
  };
}

// One hour for the whole app. Each piece asked its own clock when it appeared, so a workout begun at 17:00 had the evening's
// white numbers on the day's pale picture, which was drawn a few minutes before (OnePlus, 23 Dec). Now everything turns in one go.
let sky: Sky = skyAt(new Date().getHours());
const skyListeners = new Set<() => void>();
let turn: ReturnType<typeof setTimeout> | undefined;
function readSky() {
  const now = new Date(), next = skyAt(now.getHours());
  clearTimeout(turn);
  turn = skyListeners.size ? setTimeout(readSky, 3_600_050 - (now.getMinutes() * 60 + now.getSeconds()) * 1000) : undefined;
  if (next === sky) return;
  sky = next;
  skyListeners.forEach((l) => l());
}
// the phone may have slept past the hour, or its clock was set
AppState.addEventListener('change', (state) => { if (state === 'active') readSky(); });
function subscribeSky(l: () => void) {
  skyListeners.add(l);
  if (skyListeners.size === 1) readSky();
  return () => { skyListeners.delete(l); };
}

/** The look of this hour (the wallpaper follows the time of day), the same for every part of the app at every moment. */
export function useLook(): Look {
  return lookFor(useSyncExternalStore(subscribeSky, () => sky));
}
