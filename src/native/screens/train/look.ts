// The workout's colours, taken from the app's look (ui/theme.ts) so it follows the day and night wallpaper like every
// other screen and changes when the shared look changes. The live workout sits on the day's picture (his picks of
// 6 Dec refused every plain ground), its cards the page's frosted cards. Nothing here is approved by Omar.
import { withDelay, withSpring, withTiming, type EntryExitAnimationFunction } from 'react-native-reanimated';
import { appleSpring } from '../../../motion/physics';
import { springs } from '../../../motion/tokens';
import { DATA, F, SIZE, useLook, type Look, type Tone } from '../../ui/theme';

export { F };

export interface Pal {
  tone: Tone;
  /** the sheet the workout sits on, and its top strip */
  bg: string; bgTop: string;
  card: string; cardEdge: string; shadow: string;
  ink: string; soft: string; faint: string; line: string; well: string; wellClear: string;
  /** the one colour that means "you did it": the tick, the current set, the rest. It is the app's colour for training
   *  (DATA.train, the same green the home shows for it). `go` fills, `goText` is the same colour as words, `goInk` is
   *  what sits on a fill, `goDeep` a fill that carries white (the bar when rest is over) and the hold's fill. */
  go: string; goText: string; goSoft: string; goDeep: string; goEdge: string; goInk: string;
  /** a new best */
  best: string; bestSoft: string; bestCard: string; bestInk: string; bestInkSoft: string;
  /** taking something away */
  stop: string; stopSoft: string; stopFill: string;
  /** the bar at the bottom (next set, rest) */
  bar: string; barInk: string; barSoft: string; barButton: string; barShadow: string;
  scrim: string;
  /** a sheet inside the workout (pad, picker, menus): the tint over its frosted picture */
  sheet: string; sheetShadow: string; grab: string;
}

const T = DATA.train;
/** words and marks on the green: a green so deep it reads as black, so they stay sharp on the bright fill */
const GO_INK = '#052A1C';

function build(look: Look): Pal {
  const light = look.tone === 'light';
  const i = look.ink;
  // the sheet is clear: the workout sits on the day's picture like every page, its cards the page's frosted cards
  return light ? {
    tone: 'light', bg: 'transparent', bgTop: 'rgba(250,251,254,0.78)', card: look.card.fill, cardEdge: 'rgba(255,255,255,0.7)',
    shadow: look.card.shadow,
    ink: i.ink, soft: i.soft, faint: 'rgba(18,26,46,0.40)', line: 'rgba(18,26,46,0.08)', well: 'rgba(18,26,46,0.05)', wellClear: 'rgba(18,26,46,0)',
    go: T.fill, goText: T.on.light, goSoft: 'rgba(47,191,138,0.13)', goDeep: T.on.light, goEdge: 'rgba(20,133,92,0.40)', goInk: GO_INK,
    best: '#D9921C', bestSoft: 'rgba(217,146,28,0.14)', bestCard: '#FBE7C2', bestInk: '#5A3B06', bestInkSoft: '#8A5A08',
    stop: '#D2453A', stopSoft: 'rgba(210,69,58,0.10)', stopFill: 'rgba(210,69,58,0.30)',
    bar: i.button, barInk: i.buttonInk, barSoft: 'rgba(255,255,255,0.62)', barButton: 'rgba(255,255,255,0.16)', barShadow: '0px 14px 34px -10px rgba(10,14,28,0.45)',
    scrim: look.scrim, sheet: 'rgba(250,251,254,0.72)', sheetShadow: '0px -8px 40px rgba(10,14,28,0.18)', grab: 'rgba(18,26,46,0.16)',
  } : {
    tone: 'dark', bg: 'transparent', bgTop: 'rgba(30,24,70,0.78)', card: look.card.fill, cardEdge: 'rgba(255,255,255,0.12)',
    shadow: look.card.shadow,
    ink: i.ink, soft: i.soft, faint: 'rgba(255,255,255,0.42)', line: 'rgba(255,255,255,0.10)', well: 'rgba(255,255,255,0.07)', wellClear: 'rgba(255,255,255,0)',
    go: T.fill, goText: T.on.dark, goSoft: 'rgba(47,191,138,0.20)', goDeep: T.on.light, goEdge: 'rgba(111,226,182,0.45)', goInk: GO_INK,
    best: '#F0B14A', bestSoft: 'rgba(240,177,74,0.20)', bestCard: 'rgba(240,177,74,0.18)', bestInk: '#FFE2AE', bestInkSoft: 'rgba(255,226,174,0.74)',
    stop: '#FF6B5E', stopSoft: 'rgba(255,107,94,0.14)', stopFill: 'rgba(255,107,94,0.34)',
    bar: '#0E0B26', barInk: '#FFFFFF', barSoft: 'rgba(255,255,255,0.62)', barButton: 'rgba(255,255,255,0.14)', barShadow: '0px 14px 34px -10px rgba(0,0,0,0.6)',
    scrim: look.scrim, sheet: 'rgba(30,24,70,0.58)', sheetShadow: '0px -8px 40px rgba(0,0,0,0.4)', grab: 'rgba(255,255,255,0.22)',
  };
}

const pals: Partial<Record<Tone, Pal>> = {};
/** The workout's colours for this hour's look. The same object while the look's tone stays the same. */
export function useC(): Pal {
  const look = useLook();
  return (pals[look.tone] ??= build(look));
}
const sheets = new WeakMap<(C: Pal) => object, WeakMap<Pal, object>>();
/** A file's styles made with these colours, made once per tone. */
export function useStyles<T extends object>(mk: (C: Pal) => T, C: Pal): T {
  let byPal = sheets.get(mk);
  if (!byPal) sheets.set(mk, (byPal = new WeakMap()));
  const had = byPal.get(C) as T | undefined;
  if (had) return had;
  const made = mk(C);
  byPal.set(C, made);
  return made;
}

export const R = { card: 22, row: 14, pill: SIZE.pill, sheet: SIZE.sheet, cell: 12 } as const;

/** Tabular figures so numbers never jump sideways as they change. */
export const NUM = { fontVariant: ['tabular-nums' as const] };

export const M = {
  ...springs,
  /** a tick landing and digits rolling: fast, a hair of settle so it feels like a weight set down */
  tick: appleSpring(0.28, 0.12),
  /** the workout pulled down or up: the sheet's spring, started at the finger's speed */
  layer: appleSpring(0.42, 0),
};

/** A reward arriving (a new best): it grows from 70 % on the reward spring while it fades in, never from nothing. */
export function pop(delay = 0): EntryExitAnimationFunction {
  const spring = M.reward;
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 0, transform: [{ scale: 0.7 }] },
      animations: { opacity: withDelay(delay, withTiming(1, { duration: 160 })), transform: [{ scale: withDelay(delay, withSpring(1, spring)) }] },
    };
  };
}
