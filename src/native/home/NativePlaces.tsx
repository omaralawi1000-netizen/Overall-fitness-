// The new home, drawn by the phone itself (src/native/modules/aven-home; docs/native-app.md, "The new home"), in the shape
// Home.tsx already knows from the page (Places.tsx), so either can stand there. Which one does is a switch in Settings.
import { forwardRef, useCallback, useImperativeHandle, useRef, useSyncExternalStore, type ForwardRefExoticComponent, type RefAttributes } from 'react';
import { StyleSheet, type NativeSyntheticEvent } from 'react-native';
import { farOf } from '../../home/far';
import type { HomeDay } from '../../home/home';
import type { MomentKey, Press } from '../../home/moments';
import type { Day } from '../../home/today';
import { pressOf } from '../../home/small';
import { noteOf } from '../../home/note';
import { firstOf, toldOf, type Told, type WidgetKey } from '../../home/told';
import { HomeView, isOn, turn, type HomeSays, type HomeViewRef, type Read } from '../modules/aven-home';
import { SIZE } from '../ui/theme';
import { Places, type PlacesHandle, type PlacesProps } from './Places';

const TABS = { tab0: 'home', tab1: 'train', tab2: 'food', tab3: 'health' } as const;

const NativePlaces = forwardRef<PlacesHandle, PlacesProps>(function NativePlaces({ onSay, onFail }, ref) {
  const view = useRef<HomeViewRef>(null);
  // what a tap means depends on the day it was told and the moment it stands at
  const told = useRef<HomeDay>(undefined), at = useRef(0);
  // its week, month and year are worked out when a page is opened, and again when the day changes while it is
  const last = useRef<{ d: Day; w: Told['widgets'] }>(undefined), page = useRef<{ id: WidgetKey; sent: string }>(undefined);
  const far = useCallback(() => {
    const p = page.current, l = last.current; if (!p || !l) return;
    const f = farOf(p.id, l.w[p.id], l.d), text = f ? JSON.stringify(f) : '';
    if (text !== p.sent) { p.sent = text; void view.current?.far(p.id, text); }
  }, []);
  const had = useRef<{ dark?: boolean; layer?: string | null; then?: string }>({});
  useImperativeHandle(ref, () => ({
    day: (h, d) => { const t = toldOf(h, d); told.current = h; last.current = { d, w: t.widgets }; void view.current?.day(JSON.stringify(t)); far(); },
    // its bar stands 6 above what is told, the app's own bar SIZE.tabGap: the same place, so nothing jumps between two tabs
    insets: (e) => { void view.current?.insets(e.top, e.bottom + SIZE.tabGap - 6); },
    pause: (on, covered) => { void view.current?.pause(on, covered); },
    hold: (ms) => { void view.current?.hold(ms); },
    back: () => { void view.current?.back(); },
    act: (id, by) => { void view.current?.act(id, by); },
    note: (n) => {
      const l = last.current, { press: p, ...rest } = n && 'press' in n ? n : { press: undefined, ...n }, said = p && l && noteOf(p, l.d, l.w);
      void view.current?.note(n && (said || !p) ? JSON.stringify({ ...rest, ...said }) : '');
    },
  }), [far]);

  const tapped = (what: string) => {
    const h = told.current, m = h?.moments[at.current];
    if (what === 'you' || what === 'coach' || what === 'said') { onSay({ type: what }); return; }
    if (what.startsWith('heard:')) { onSay({ type: 'heard' }); return; }
    if (what in TABS) { onSay({ type: 'tab', tab: TABS[what as keyof typeof TABS] }); return; }
    if (!h || !m) return;
    const press = (p: Press | undefined, key: MomentKey) => { if (p) onSay({ type: 'press', press: p, at: key }); };
    if (what === 'go') { press(h.running && at.current === h.now ? { act: 'workout' } : m.pill?.b, m.key); return; }
    if (what === 'live') { press({ act: 'workout' }, m.key); return; }
    if (what.startsWith('undo:')) { press({ act: 'undo', id: what.slice(5) }, m.key); return; }
    const chosen = pressOf(what); if (chosen) { press(chosen, m.key); return; }
    const [how, id] = what.split(':') as [string, WidgetKey];
    press(how === 'weigh' ? { act: 'weigh', value: Number(id) } : how === 'add' ? { act: 'weigh' } : firstOf(h, id), m.key);
  };
  const say = ({ nativeEvent: e }: NativeSyntheticEvent<HomeSays>) => {
    switch (e.type) {
      case 'hello': had.current = {}; at.current = 0; onSay({ type: 'hello' }); return;
      case 'ready': onSay({ type: 'ready' }); return;
      case 'stands':
        if (e.at !== at.current) { at.current = e.at; onSay({ type: 'at', i: e.at }); }
        if (e.dark !== had.current.dark) onSay({ type: 'ink', dark: e.dark });
        if (e.layer !== had.current.layer) onSay({ type: 'layer', layer: e.layer ?? null });
        if (e.then !== had.current.then) onSay({ type: 'stood', text: e.then });
        had.current = e;
        if (e.layer !== 'page') page.current = undefined;
        return;
      case 'open': page.current = { id: e.page as WidgetKey, sent: '-' }; far(); onSay({ type: 'open', page: e.page }); return;
      case 'read': onSay({ type: 'read', all: JSON.parse(e.all) as Read[] }); return;
      case 'tap': tapped(e.what); return;
      case 'fail': console.warn(`the home can't be drawn here: ${e.why}`); onFail();
    }
  };
  // the app says what stands here itself (Spoken.tsx)
  return <HomeView ref={view} onSay={say} style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants" />;
});

const seen = new Set<() => void>();
const subscribe = (l: () => void) => { seen.add(l); return () => { seen.delete(l); }; };
/** Whether the new home is the one that shows on this phone, and the switch for it. */
export function useNewHome(): [boolean, (on: boolean) => void] {
  const set = useCallback((on: boolean) => { turn(on); seen.forEach((l) => l()); }, []);
  return [useSyncExternalStore(subscribe, isOn), set];
}
export const homeFor = (isNew: boolean): ForwardRefExoticComponent<PlacesProps & RefAttributes<PlacesHandle>> => (isNew ? NativePlaces : Places);
