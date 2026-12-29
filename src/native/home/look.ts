// The app's look in one place: the wallpapers, the type, the glass in its two tones, the colours of each part of the
// day and the sizes the widgets share. The home was redesigned on 6 Dec from Omar's "just do it the way you think
// would be beautiful"; every other screen takes its look from here (the Coach already does), so the app reads as one.
// Not approved until he says so.
//
// Swapping the wallpaper: drop his pictures into ../assets, point `sharp` and `blur` at them here and set `tone`
// ('light' when the top half of the picture is bright, so the brief is written in dark ink; 'dark' otherwise).
// `blur` is the same picture blurred; `tools/native-app/stand-in-sky.py` shows how the stand-ins make theirs.
import type { Sky } from './brief';

export type Tone = 'light' | 'dark';

export const WALLPAPERS: Record<Sky, { sharp: number; blur: number; tone: Tone; base: string; top: string }> = {
  morning: { sharp: require('../assets/sky-morning.jpg'), blur: require('../assets/sky-morning-blur.jpg'), tone: 'light', base: '#3E3D66', top: '#92A9D8' },
  day: { sharp: require('../assets/sky-day.jpg'), blur: require('../assets/sky-day-blur.jpg'), tone: 'light', base: '#2C4466', top: '#7FA6DE' },
  evening: { sharp: require('../assets/sky-evening.jpg'), blur: require('../assets/sky-evening-blur.jpg'), tone: 'dark', base: '#15122C', top: '#1A224F' },
};

/**
 * Geist, embedded in the app (app.json, expo-font). On Android the family is the file's name; never set fontWeight.
 * `thin` is for the big numbers only (from 40 up): thin and large reads calm, the way his liked screens show a number.
 */
export const F = {
  thin: 'Geist_200ExtraLight',
  light: 'Geist_300Light',
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
} as const;

/** Sizes every widget shares: one corner radius, one inner padding, one gap, so the page reads as a set. */
export const SIZE = { radius: 28, pad: 18, gap: 12, side: 16 } as const;

export interface Ink {
  /** Text written straight on the wallpaper (the brief). */
  sky: string; skySoft: string;
  /** A soft wash behind the brief so it reads over any picture. */
  scrim: string;
  /** Glass. `sheen` runs from the top edge down, so the pane catches light like a real sheet; `edge` is its rim.
   * `frost` is a filter on the blurred picture behind the glass: blurring a picture averages its colours to grey, and
   * the boost brings back its colour, so glass over his places reads as lit, never as mud. */
  tint: string; sheen: string; edge: string; shadow: string; frost: string;
  /** Text and marks on the glass. */
  ink: string; soft: string; faint: string; track: string;
  /** The one strong button on a screen, and the small round glass buttons. */
  button: string; buttonInk: string; chip: string; chipEdge: string;
}

export const INK: Record<Tone, Ink> = {
  light: {
    sky: '#121A30', skySoft: 'rgba(18,26,48,0.84)',
    scrim: 'linear-gradient(180deg, rgba(255,255,255,0.44) 0%, rgba(255,255,255,0.21) 55%, rgba(255,255,255,0) 100%)',
    // White frost, the same cool white as the app's tab bar, so the two read as one material: enough of it that the
    // picture behind turns to light, never to a beige or grey slab, with the picture's colour and light brought back
    // in what shows through. At 44 % his barley field turned the glass a muddy beige on his phone (6 Dec); at 56 % with
    // the colour boost it still went beige over the field in the late afternoon on the emulator (184,172,166 against
    // the tab bar's 220,219,224), so it went whiter and cooler.
    tint: 'rgba(246,248,255,0.76)', frost: 'saturate(1.5) brightness(1.14)',
    sheen: 'linear-gradient(180deg, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.10) 34%, rgba(255,255,255,0) 64%, rgba(255,255,255,0.08) 100%)',
    edge: 'inset 0px 1px 0px rgba(255,255,255,0.95), inset 0px 0px 0px 1px rgba(255,255,255,0.42), inset 0px -1px 0px rgba(255,255,255,0.20)',
    shadow: '0px 26px 50px -18px rgba(14,22,50,0.34), 0px 3px 10px -3px rgba(14,22,50,0.10)',
    ink: '#0E1528', soft: 'rgba(14,21,40,0.72)', faint: 'rgba(14,21,40,0.50)', track: 'rgba(14,21,40,0.08)',
    button: '#0E1528', buttonInk: '#FFFFFF', chip: 'rgba(255,255,255,0.9)', chipEdge: 'inset 0px 1px 0px rgba(255,255,255,1), inset 0px 0px 0px 1px rgba(14,21,40,0.05), 0px 2px 8px rgba(14,22,50,0.13)',
  },
  dark: {
    sky: '#FFFFFF', skySoft: 'rgba(255,255,255,0.84)',
    scrim: 'linear-gradient(180deg, rgba(12,10,34,0.46) 0%, rgba(12,10,34,0.21) 55%, rgba(12,10,34,0) 100%)',
    // Smoked glass by night: a neutral dark that keeps the place's own colour (the earlier ink-blue went lavender over
    // his places at night; picked over all 13 places on the PC, 6 Dec).
    tint: 'rgba(12,14,24,0.40)', frost: 'saturate(1.35)',
    sheen: 'linear-gradient(180deg, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.03) 38%, rgba(255,255,255,0) 100%)',
    edge: 'inset 0px 1px 0px rgba(255,255,255,0.40), inset 0px 0px 0px 1px rgba(255,255,255,0.10)',
    shadow: '0px 26px 50px -18px rgba(2,2,14,0.62), 0px 3px 10px -3px rgba(2,2,14,0.22)',
    ink: '#FFFFFF', soft: 'rgba(255,255,255,0.80)', faint: 'rgba(255,255,255,0.52)', track: 'rgba(255,255,255,0.12)',
    button: '#FFFFFF', buttonInk: '#141233', chip: 'rgba(255,255,255,0.16)', chipEdge: 'inset 0px 1px 0px rgba(255,255,255,0.35)',
  },
};

/**
 * Each part of the day has one colour, used only on its own label and in its own data (a level, the water, the line):
 * "colour lives in controls and follows their value, it doesn't flood the room" (his motion language, 2 Nov). `on`
 * is the label colour for each tone of glass, deep enough to read on white frost and light enough on dark. The deep
 * ones were darkened on 6 Dec after a contrast check over all 13 places (docs/native-app.md): the first ones measured
 * about 3 to 1 on white frost, below what small text needs.
 */
export const DATA = {
  food: { fill: '#FFAE45', on: { light: '#7F4309', dark: '#FFC47A' } },
  protein: { fill: '#F2715C', on: { light: '#8F2B17', dark: '#FF9C8A' } },
  water: { fill: '#3F8CF5', on: { light: '#1650A8', dark: '#86BCFF' } },
  train: { fill: '#2FBF8A', on: { light: '#0B6143', dark: '#6FE2B6' } },
  body: { fill: '#8A7BFF', on: { light: '#4636B8', dark: '#B9AFFF' } },
  // Sleep, steps and heart from his watch (6 Dec): rose, the colour of a heartbeat, apart from protein's coral.
  health: { fill: '#EC5FA0', on: { light: '#992459', dark: '#FF9CC8' } },
} as const;
export type Part = keyof typeof DATA;

/** The colour at the top of his Places picture, light by day and dark by night: what the fade under the clock blends
 * into (a navy one sat as a dark band over the daytime sky on his phone, 6 Dec). */
export const LIVE_TOP: Record<Tone, string> = { light: '#A9C9EE', dark: '#171A3E' };

/**
 * How far the wallpaper sinks back once the widgets are up ("blurs and moves back a little"). It stays a picture you
 * can read (blur at most half way, little dimming): on his phone a fully blurred, dimmed card left only a flat grey
 * behind the glass, and frost only shows when something shaped sits behind it (3 Dec).
 *
 * zoom: the picture rests this much zoomed in and zooms out to fill the screen exactly as you scroll up. Omar, 3 Dec
 * evening: "the wallpaper should always be a little zoomed in so when I scroll up it zooms a little out". It replaced
 * a push-back that shrank the picture into a round-cornered card over a darker room.
 */
export const PUSH = { zoom: 1.08, dim: 0.12, blur: 0.5 } as const;

/** What his live Places wallpaper dims towards as it sinks back: a deep navy, never murk. */
export const LIVE_ROOM = '#0F1E44';
