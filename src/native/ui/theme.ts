// The app's look in one place: every screen outside the home takes its colours, type, glass and spacing from here, so a
// new look drops in by changing this file alone. Today it points at the home's first finish (home/look.ts), which Omar
// has not approved; the home thread owns the look and redoes it (6 Dec: "Just do it the way you think would be
// beautiful"). Motion lives in ../../motion/tokens.ts.
import { useEffect, useState } from 'react';
import { F, INK, WALLPAPERS, type Ink, type Tone } from '../home/look';
import { skyAt, type Sky } from '../home/brief';

export { F };
export type { Ink, Tone };

/** Sizes in dp. */
export const SIZE = {
  /** the floating tab bar: its height and its gap above the phone's own bottom inset */
  tabBar: 64, tabGap: 10,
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
  tab: { fontFamily: F.medium, fontSize: 11, letterSpacing: 0.1 },
  number: { fontFamily: F.light, fontVariant: ['tabular-nums' as const] },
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
  /** the floating bars (tab bar, toast, mini player): fuller than a card, since content scrolls under them */
  bar: { fill: string; edge: string; shadow: string; active: string };
  /** what dims the app behind an open sheet */
  scrim: string;
  /** a sheet's own fill */
  sheet: string;
}

function lookFor(sky: Sky): Look {
  const w = WALLPAPERS[sky];
  const ink = INK[w.tone];
  const light = w.tone === 'light';
  return {
    sky, tone: w.tone, ink, backdrop: w.blur, base: w.base,
    veil: light ? 'rgba(255,255,255,0.22)' : 'rgba(8,6,28,0.32)',
    card: light
      ? { fill: 'rgba(255,255,255,0.62)', edge: 'inset 0px 1px 0px rgba(255,255,255,0.9), inset 0px 0px 0px 1px rgba(255,255,255,0.35)', shadow: '0px 14px 34px -12px rgba(18,26,56,0.22)' }
      : { fill: 'rgba(36,28,82,0.55)', edge: 'inset 0px 1px 0px rgba(255,255,255,0.22), inset 0px 0px 0px 1px rgba(255,255,255,0.08)', shadow: '0px 14px 34px -12px rgba(2,0,14,0.5)' },
    bar: light
      ? { fill: 'rgba(246,248,255,0.86)', edge: 'inset 0px 1px 0px rgba(255,255,255,1), inset 0px 0px 0px 1px rgba(255,255,255,0.5)', shadow: '0px 18px 40px -10px rgba(18,26,56,0.32), 0px 2px 8px rgba(18,26,56,0.08)', active: 'rgba(18,26,46,0.08)' }
      : { fill: 'rgba(30,24,70,0.86)', edge: 'inset 0px 1px 0px rgba(255,255,255,0.26), inset 0px 0px 0px 1px rgba(255,255,255,0.10)', shadow: '0px 18px 40px -10px rgba(2,0,14,0.6), 0px 2px 8px rgba(2,0,14,0.2)', active: 'rgba(255,255,255,0.14)' },
    scrim: light ? 'rgba(10,14,30,0.32)' : 'rgba(0,0,0,0.5)',
    sheet: light ? '#F4F6FC' : '#211B4E',
  };
}

/** The look of this hour (the wallpaper follows the time of day), checked again every few minutes. */
export function useLook(): Look {
  const [sky, setSky] = useState<Sky>(() => skyAt(new Date().getHours()));
  useEffect(() => {
    const t = setInterval(() => setSky(skyAt(new Date().getHours())), 5 * 60_000);
    return () => clearInterval(t);
  }, []);
  return lookFor(sky);
}
