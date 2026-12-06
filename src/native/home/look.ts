// The home's look in one place: the wallpapers, the type and the two glass tones. A first finish for Omar to feel on
// his phone (3 Dec), not an approved design.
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

/** Geist, embedded in the app (app.json, expo-font). On Android the family is the file's name; never set fontWeight. */
export const F = {
  light: 'Geist_300Light',
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
} as const;

export interface Ink {
  /** Text written straight on the wallpaper (the brief). */
  sky: string; skySoft: string;
  /** A soft wash behind the brief so it reads over any picture. */
  scrim: string;
  /** Glass. `sheen` runs from the top edge down, so the pane catches light like a real sheet. */
  tint: string; sheen: string; edge: string; shadow: string;
  /** Text and marks on the glass. */
  ink: string; soft: string; track: string;
  button: string; buttonInk: string;
}

export const INK: Record<Tone, Ink> = {
  light: {
    sky: '#141C33', skySoft: 'rgba(20,28,51,0.74)',
    scrim: 'linear-gradient(180deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.16) 55%, rgba(255,255,255,0) 100%)',
    tint: 'rgba(232,240,255,0.28)',
    sheen: 'linear-gradient(180deg, rgba(255,255,255,0.32) 0%, rgba(255,255,255,0.06) 45%, rgba(255,255,255,0) 100%)',
    edge: 'inset 0px 1px 0px rgba(255,255,255,0.85), inset 0px 0px 0px 1px rgba(255,255,255,0.28)',
    shadow: '0px 22px 44px -10px rgba(18,26,56,0.30), 0px 2px 8px rgba(18,26,56,0.08)',
    ink: '#121A2E', soft: 'rgba(18,26,46,0.70)', track: 'rgba(18,26,46,0.10)',
    button: '#121A2E', buttonInk: '#FFFFFF',
  },
  dark: {
    sky: '#FFFFFF', skySoft: 'rgba(255,255,255,0.74)',
    scrim: 'linear-gradient(180deg, rgba(12,10,34,0.38) 0%, rgba(12,10,34,0.16) 55%, rgba(12,10,34,0) 100%)',
    tint: 'rgba(24,16,56,0.28)',
    sheen: 'linear-gradient(180deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.03) 45%, rgba(255,255,255,0) 100%)',
    edge: 'inset 0px 1px 0px rgba(255,255,255,0.42), inset 0px 0px 0px 1px rgba(255,255,255,0.10)',
    shadow: '0px 22px 44px -10px rgba(4,2,16,0.55), 0px 2px 8px rgba(4,2,16,0.18)',
    ink: '#FFFFFF', soft: 'rgba(255,255,255,0.80)', track: 'rgba(255,255,255,0.14)',
    button: '#FFFFFF', buttonInk: '#18153A',
  },
};

/** Data colours (protein warm, water cool) and the next-thing card's dot. The same on both tones. */
export const DATA = { protein: '#F08A5D', water: '#4D9BF0', next: '#5CC8A0' } as const;

/**
 * How far the wallpaper sinks back once the widgets are up ("blurs and moves back a little"). It stays a picture you
 * can read (blur at most half way, little dimming): on his phone a fully blurred, dimmed card left only a flat grey
 * behind the glass, and frost only shows when something shaped sits behind it (3 Dec).
 *
 * zoom: the picture rests this much zoomed in and zooms out to fill the screen exactly as you scroll up. Omar, 3 Dec
 * evening: "the wallpaper should always be a little zoomed in so when I scroll up it zooms a little out". It replaced
 * a push-back that shrank the picture into a round-cornered card over a darker room.
 */
/** The colour at the top of his Places picture, light by day and dark by night: what the fade under the clock blends
 * into (a navy one sat as a dark band over the daytime sky on his phone, 6 Dec). */
export const LIVE_TOP: Record<Tone, string> = { light: '#A9C9EE', dark: '#171A3E' };

export const PUSH = { zoom: 1.08, dim: 0.12, blur: 0.5 } as const;

/** What his live Places wallpaper dims towards, and the fade under the top pill with it: a deep navy, never murk. */
export const LIVE_ROOM = '#0F1E44';
