// Home's page (src/native/home/page/): the place, its light, the number, the pill, the widgets and the bar, all drawn by
// one web page in a WebView, since the glass bends and blurs the live place under it. The page knows no records and no
// rules: the app sends it the day as data (src/home/home.ts) and gets back what was pressed. The page and its pictures
// are copied into the app at build time (plugins/withPlaces.js).
//
// Nothing may fade, clip or blur a view the WebView is in: on his S26 that kills the app's drawing (3 Dec,
// docs/native-app.md). What covers it is drawn over it.
import { forwardRef, useImperativeHandle, useRef, useState, useSyncExternalStore, type ComponentType, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { AndroidWebViewProps } from 'react-native-webview/lib/WebViewTypes';
import type { HomeDay } from '../../home/home';
import type { MomentKey, Press } from '../../home/moments';
import type { Day } from '../../home/today';
import type { Read } from '../modules/aven-home';

// WebView's own props type joins the iOS, Android and Windows props, and under React Native 0.88's types that join
// collapses to `never` (14.0.1). This app is Android only, so it is typed with the Android props alone.
const AndroidWebView = WebView as unknown as ComponentType<AndroidWebViewProps & { ref?: Ref<WebView> }>;

/** What lies over the place on the page itself; Android's Back closes it first. */
export type PageLayer = 'widgets' | 'page' | 'edit' | 'past' | null;
/** What the page says. */
export type Said =
  /** it has started: it needs the screen's edges and the day */
  | { type: 'hello' }
  /** the place is lit */
  | { type: 'ready' }
  /** its words are dark now (a bright place) or white */
  | { type: 'ink'; dark: boolean }
  /** the moment of the day its words are about */
  | { type: 'at'; i: number }
  | { type: 'layer'; layer: PageLayer }
  | { type: 'press'; press: Press; at: MomentKey }
  | { type: 'tab'; tab: 'home' | 'train' | 'food' | 'health' }
  | { type: 'coach' } | { type: 'you' }
  /** he touched the sentence the Coach wrote; the new home only */
  | { type: 'said' }
  /** the sentences that stand after the Coach's line, as far as there was room */
  | { type: 'stood'; text: string }
  /** a widget's page, or the number's, has opened; the new home only */
  | { type: 'open'; page: string }
  | { type: 'haptic'; ms: number }
  /** what there is to hear and to choose on it; only the new home says so */
  | { type: 'read'; all: Read[] }
  /** he has sent the line away that says what was done */
  | { type: 'heard' };

export interface PlacesHandle {
  /** what it says of his day, and the day itself, for whoever shows more of it */
  day: (h: HomeDay, d: Day) => void;
  /** the status bar's and the navigation bar's room, in dp */
  insets: (e: { top: number; bottom: number }) => void;
  /** Something of the app is over it, or the app is away: its clock stands still, nothing is drawn, and it opens calm. */
  /** covered: another screen of the app lies over it, so it opens anew; else he is out of the app and comes back to where he was */
  pause: (on: boolean, covered: boolean) => void;
  /** One picture, then still for `ms`: something of the app moves over it and needs the phone for that. */
  hold: (ms: number) => void;
  /** Android's Back: closes what lies over the place. */
  back: () => void;
  /** What was just done, in one line of its own over the bar: something he wrote down in a small pop-up, or a sentence. Only the new home has one. */
  note?: (n: Note | null) => void;
  /** One of the things it told to read was chosen, without a finger on it. */
  act?: (id: string, by: number) => void;
}
/** id and button: a press on it comes back as `undo` with that id; ms: how long it stays. */
export type Note = { id: string; button?: string; ms: number } & ({ press: Press; /** what the app itself calls it, for when Home has no words of its own for it: never nothing */ title: string } | { title: string; sub?: string; done?: true });

export interface PlacesProps { onSay: (m: Said) => void; onFail: () => void }
export const Places = forwardRef<PlacesHandle, PlacesProps>(function Places({ onSay, onFail }, ref) {
  const web = useRef<WebView>(null);
  // the phone may end the page's process to free memory, and an update of Android's WebView does too: it starts again
  const [life, setLife] = useState(0);
  const ends = useRef<number[]>([]);
  const call = (js: string) => web.current?.injectJavaScript(`if (window.AVEN) window.AVEN.${js}; true;`);
  useImperativeHandle(ref, () => ({
    day: (d) => call(`day(${JSON.stringify(d)})`),
    insets: (e) => call(`insets(${JSON.stringify(e)})`),
    pause: (on) => call(`pause(${on})`),
    hold: (ms) => call(`hold(${ms})`),
    back: () => call('back()'),
  }), []);
  return (
    <AndroidWebView
      key={life}
      ref={web}
      source={{ uri: 'file:///android_asset/places/index.html' }}
      originWhitelist={['file://*']}
      allowFileAccess
      allowFileAccessFromFileURLs
      allowUniversalAccessFromFileURLs
      domStorageEnabled
      textZoom={100}
      overScrollMode="never"
      setBuiltInZoomControls={false}
      setSupportMultipleWindows={false}
      webviewDebuggingEnabled
      // the app says what stands here itself (Spoken.tsx)
      importantForAccessibility="no-hide-descendants"
      onMessage={(e: WebViewMessageEvent) => { let m: Said; try { m = JSON.parse(e.nativeEvent.data) as Said; } catch { return; } onSay(m); }}
      onError={onFail}
      onRenderProcessGone={() => {
        const now = Date.now();
        ends.current = [...ends.current.filter((t) => now - t < 60_000), now];
        if (ends.current.length > 2) onFail(); else setLife((n) => n + 1);
      }}
      style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]}
    />
  );
});

/** A small shared value: who set it, and who wants to know. */
function shared<T>(first: T) {
  let v = first;
  const seen = new Set<() => void>();
  return {
    get: () => v,
    set: (next: T) => { if (next !== v) { v = next; seen.forEach((l) => l()); } },
    subscribe: (l: () => void) => { seen.add(l); return () => { seen.delete(l); }; },
  };
}

/** Layers drawn over the whole home (the Coach, the open workout): while any is up, the page is paused. */
const covers = new Set<string>(), covered = shared(false);
export const pictureCover = (name: string, on: boolean) => { if (on) covers.add(name); else covers.delete(name); covered.set(covers.size > 0); };
export const usePictureCovered = () => useSyncExternalStore(covered.subscribe, covered.get);

/** Of those, the ones that lie under the phone's clock right now: a workout dragged halfway down has left it, and the page shows there again. */
const tops = new Set<string>(), topped = shared(false);
export const pictureTop = (name: string, on: boolean) => { if (on) tops.add(name); else tops.delete(name); topped.set(tops.size > 0); };
export const usePictureTopped = () => useSyncExternalStore(topped.subscribe, topped.get);

/** The workout's sheet is being dragged over the home: the page holds still under it. */
const dragged = shared(false);
export const pictureTouch = dragged.set;
export const usePictureTouched = () => useSyncExternalStore(dragged.subscribe, dragged.get);

/** The page draws the bar, the pill and the open workout itself while the home shows; when it can't, the app does. */
const drawn = shared(true);
export const setPageDraws = drawn.set;
export const usePageDraws = () => useSyncExternalStore(drawn.subscribe, drawn.get);
