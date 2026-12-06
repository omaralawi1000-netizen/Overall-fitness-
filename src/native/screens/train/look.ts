// The workout's look in one place, so adopting the app's shared style (ui/theme.ts, from the home thread) is a change to
// this file only. Nothing here is approved: a clean light working surface for Omar to feel the structure and motion on.
import { appleSpring } from '../../../motion/physics';
import { springs } from '../../../motion/tokens';

/** Geist, embedded in the app (app.json, expo-font). On Android the family is the file's name; never set fontWeight. */
export const F = {
  light: 'Geist_300Light',
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
} as const;

export const C = {
  /** the room: a soft cool paper, lighter at the top */
  bg: '#EEF1F6',
  bgTop: '#F7F8FB',
  card: '#FFFFFF',
  cardEdge: 'rgba(18,26,46,0.06)',
  shadow: '0px 10px 30px -12px rgba(18,26,56,0.18), 0px 1px 3px rgba(18,26,56,0.06)',
  ink: '#121A2E',
  soft: 'rgba(18,26,46,0.62)',
  faint: 'rgba(18,26,46,0.38)',
  line: 'rgba(18,26,46,0.08)',
  well: 'rgba(18,26,46,0.05)',
  /** the one colour that means "you did it": the tick, the current set, the rest */
  go: '#2F5BFF',
  goSoft: 'rgba(47,91,255,0.10)',
  goInk: '#FFFFFF',
  /** a new best */
  best: '#D9921C',
  bestSoft: 'rgba(217,146,28,0.14)',
  /** taking something away */
  stop: '#D2453A',
  /** the dark bar at the bottom (next set, rest) */
  bar: '#121A2E',
  barInk: '#FFFFFF',
  barSoft: 'rgba(255,255,255,0.62)',
  scrim: 'rgba(10,14,28,0.32)',
} as const;

export const R = { card: 22, row: 14, pill: 999, sheet: 28, cell: 12 } as const;

/** Tabular figures so numbers never jump sideways as they change. */
export const NUM = { fontVariant: ['tabular-nums' as const] };

export const M = {
  ...springs,
  /** a tick landing and digits rolling: fast, a hair of settle so it feels like a weight set down */
  tick: appleSpring(0.28, 0.12),
  /** the workout pulled down or up: the sheet's spring, started at the finger's speed */
  layer: appleSpring(0.42, 0),
};
