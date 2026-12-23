// A page that moves. What is pressed on it has to know when it last moved: a finger that lands on a gliding page is there
// to stop it, not to press what happens to be under it (Press.tsx). Put every scrolling list and page in one of these.
import { createContext, useCallback, type ReactNode } from 'react';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';

/** When the page around you last moved (the clock, in ms). Nothing outside a scrolling page. */
export const Moved = createContext<SharedValue<number> | null>(null);

/** `<Scrolls>{(moves) => <ScrollView {...moves}>…</ScrollView>}</Scrolls>` */
export function Scrolls({ children }: { children: (moves: { onScroll: () => void; scrollEventThrottle: number }) => ReactNode }) {
  const at = useSharedValue(0);
  const onScroll = useCallback(() => { at.value = Date.now(); }, [at]);
  return <Moved.Provider value={at}>{children({ onScroll, scrollEventThrottle: 16 })}</Moved.Provider>;
}
