// A page that moves. What is pressed on it has to know when it last moved: a finger that lands on a gliding page is there
// to stop it, not to press what happens to be under it (Press.tsx). Put every scrolling list and page in one of these.
import { createContext, useCallback, useContext, type ComponentRef, type ReactNode, type RefObject } from 'react';
import type { View } from 'react-native';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';

/** When the page around you last moved (the clock, in ms). Nothing outside a scrolling page. */
export const Moved = createContext<SharedValue<number> | null>(null);

/** How far (dp) the sheet around you still stands under its place while it comes up (0 = up). Nothing outside a sheet. */
export const Rises = createContext<SharedValue<number> | null>(null);
/** Nearer its place than this, what a finger lands on is what it aimed at. */
export const NEAR = 24;

/** Something on the page has just grown (a card unfolded): scroll it clear of the bar at the bottom, if part of it is under there. */
export const Reveal = createContext<((what: RefObject<ComponentRef<typeof View> | null>) => void) | null>(null);

/** A page that moved this short a time ago (ms) is still gliding. */
const GLIDING = 80;

/** Asked on the UI thread as a finger lands: is it there for something other than this button? To stop the page around it, or
 *  aimed at what comes to stand there while the sheet is still rising: Weight opened under a tap where Sleep ends up (OnePlus,
 *  29 Dec). A page that moved "later than
 *  now" moved before the phone's clock was set back: every button on it was dead until the clock caught up (OnePlus, 23 Dec). */
export function useStopsPage(): () => boolean {
  const moved = useContext(Moved);
  const rises = useContext(Rises);
  return () => { 'worklet'; if (rises && rises.value >= NEAR) return true; const ago = moved ? Date.now() - moved.value : GLIDING; return ago >= 0 && ago < GLIDING; };
}

/** `<Scrolls>{(moves) => <ScrollView {...moves}>…</ScrollView>}</Scrolls>` */
export function Scrolls({ children }: { children: (moves: { onScroll: () => void; scrollEventThrottle: number }) => ReactNode }) {
  const at = useSharedValue(0);
  const onScroll = useCallback(() => { at.value = Date.now(); }, [at]);
  return <Moved.Provider value={at}>{children({ onScroll, scrollEventThrottle: 16 })}</Moved.Provider>;
}
