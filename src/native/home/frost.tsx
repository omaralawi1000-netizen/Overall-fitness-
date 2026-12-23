// The home's frosted glass, painted instead of blurred live. Each pane shows an already-blurred copy of the wallpaper,
// placed exactly where the wallpaper sits behind it and moving with it, so it reads as frost. On his phone the live
// blur of five or six panes was what made the scroll choppy: about 1 frame in 5 late with it, 1 in 33 without (3 Dec
// evening, adb gfxinfo). The wallpaper only moves by transform (sinking back as you scroll), and with Places the glass
// already blurred a still of it, so the painted frost shows the same thing for a fraction of the cost.
import { createContext, useContext, type ComponentRef, type ReactNode, type RefObject } from 'react';
import type { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

export interface FrostSource {
  /** The blurred wallpaper, drawn full-screen at the screen's origin. */
  picture: ReactNode;
  /** What is under the picture (the screen's background colour). */
  base: string;
  /** The page's scroll position. */
  y: SharedValue<number>;
  /** The scrolling page's content, which panes measure themselves against; null for panes fixed on the screen. */
  content: RefObject<ComponentRef<typeof View> | null> | null;
  /** Changes whenever the page's content is laid out again, so panes measure where they are again. */
  stamp: number;
}

export const Frost = createContext<FrostSource | null>(null);
export const useFrost = () => useContext(Frost);

/** How far a widget is moved down while it rises into place (see Rise in Home), so its frost moves with it. */
export const RiseShift = createContext<SharedValue<number> | null>(null);
export const useRiseShift = () => useContext(RiseShift);

/** How far the widget around it has risen into place, 0 to 1 (Rise in Home), so what is inside can draw in with it. */
export const Arrived = createContext<SharedValue<number> | null>(null);
export const useArrived = () => useContext(Arrived);
