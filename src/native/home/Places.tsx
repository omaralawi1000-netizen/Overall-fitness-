// Omar's "Places" wallpaper (handed over 3 Dec, v10): 13 photo places with sky, weather, sun, moon and motion drawn
// live in WebGL2, running in a WebView behind the home. The page and its pictures are copied into the app at build time
// by plugins/withPlaces.js, which also adds what the home needs from it (plugins/placesHome.js): the home's number
// standing in the place behind the skyline, the frost under the horizon, and a way to pick the place and the hour.
//
// The page's own overlay (date, coach text, ask bar, tabs, demo panel) is hidden: the app draws its own. What comes back
// from the page: "ready" once the picture is on screen, its ink (dark or light text, from the real contrast under the
// text rows, window.__ink), which place shows, and where the number stands on screen (so the app can make it a button)
// with the ink the number took.
import { forwardRef, useImperativeHandle, useRef, useSyncExternalStore, type ComponentType, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { AndroidWebViewProps } from 'react-native-webview/lib/WebViewTypes';
import type { Tone } from './look';

// WebView's own props type joins the iOS, Android and Windows props, and under React Native 0.88's types that join
// collapses to `never` (14.0.1). This app is Android only, so it is typed with the Android props alone.
const AndroidWebView = WebView as unknown as ComponentType<AndroidWebViewProps & { ref?: Ref<WebView> }>;

/** One part of the number: digits (`t`) or a unit (`u`), so "5 h 50" is [5][h][50]. */
export type NumPart = { t: string } | { u: string };
export interface NumSpec { parts: NumPart[]; label: string; px: number; left: number; fs?: number }
export interface NumRect { x: number; y: number; w: number; h: number }
/** The melt to the next place after a workout (DESIGN.md 9.4). */
export const MELT_MS = 1500;
/** The longest the melt may wait for the next place to load and compile before it starts. */
export const FLY_WAIT_MS = 3000;

export interface PlacesHandle {
  /** The home's number: rises from behind the skyline; a new one makes the old one sink first; changed digits roll.
   * null sinks it. */
  num: (n: NumSpec | null) => void;
  /** The frost under the horizon, from `y` (0 top .. 1 bottom) down, on the calm spring; null takes it away. */
  frost: (y: number | null) => void;
  /** Which place (by its prefix, e.g. 'ba', 'ci'), which hour to draw (decimal hours; null = the real clock), and where
   *  on Earth its sun stands (latitude and longitude). */
  scene: (s: { place?: string; hour?: number | null; lat?: number; lon?: number }) => void;
  /** Melt to the journey's next place in MELT_MS, as finishing a workout does, once it has loaded, if that is by `by`
   *  (ms since 1970). The page answers with onMelted or onStay. */
  fly: (by: number) => void;
  /** One place on or back. */
  step: (by: 1 | -1) => void;
  /** Stop or restart the page's drawing (stopped while a tab covers the home). */
  pause: (paused: boolean) => void;
  /** Hold the picture still for `ms` while something on top of it moves or is touched (0: let it go now). A change to
   *  the picture itself (scene, number, frost, melt) draws anyway. */
  hold: (ms: number) => void;
  /** Keep the journey's next place loaded (while a workout is on: only finishing one flies there). */
  next: (on: boolean) => void;
}

// The page has no viewport tag (the artifact host adds one), so a WebView lays it out 980 px wide and the page shows its
// desktop phone frame. Give it the phone's width, and keep the stage full-screen at its own size (the number and the
// frost are laid out in the page's own screen coordinates, so nothing scales it).
//
// It can also be paused: while paused, its animation frames wait in a queue and run again when it resumes; the last
// picture stays on its canvas.
//
// And it draws at 2.5 pixels per point at most, not the S26 Ultra's 3.75: drawn into the app (the WebView's drawing is
// part of the app's own frames), full sharpness made the home's scroll choppy (measured on his phone, 3 Dec evening:
// 31 ms frames at the page's 3, 19 ms at 2.5).
/** The picture's rate at rest, frames a second (its drift is slow; measured on the OnePlus, 14 Dec). */
const REST_FPS = 20;
/** How long the picture draws at full rate after the home changes it: the number's rise and roll, the frost's spring. */
const BUSY_MS = 2500;

const HIDE_UI = `(function () {
  var dpr = window.devicePixelRatio || 1;
  try { Object.defineProperty(window, 'devicePixelRatio', { get: function () { return Math.min(dpr, 2.5); } }); } catch (e) {}
  var raf = window.requestAnimationFrame.bind(window), held = [], waiting = [];
  // the page's clock stands still while its frames are held back, so nothing in the picture (a cloud, the train) jumps
  // when it moves again: the page reads its time less what it spent stopped
  var pn = performance.now.bind(performance), off = 0, heldSince = -1;
  performance.now = function () { return pn() - off; };
  var hold = function (cb) { held.push(cb); if (heldSince < 0) heldSince = pn(); };
  var rest = 1000 / ${REST_FPS}, busyUntil = ${BUSY_MS}, holdUntil = 0, last = 0;
  window.__avenPaused = false;
  // a frame already asked of the browser looks again when it comes: a hold or a pause started since still stops it
  // \`blank\`: the canvas was cleared (resized) and not drawn since: a hold never keeps it that way
  var blank = false;
  var stopped = function (now) { return window.__avenPaused || (now < holdUntil && now >= busyUntil && !blank); };
  // \`late\`: this frame was kept back here (the rest rate, a hold, a pause), so the gap before it is chosen, not the phone
  // falling behind: the page leaves it out of its sharpness measure (__avenSlow)
  var run = function (cb, late) {
    return raf(function (t) {
      if (stopped(pn())) { hold(cb); return; }
      last = pn(); window.__avenSlow = late;
      // the page may resize its canvas after drawing (its sharpness), which clears it: the next frame comes regardless
      var c = document.getElementById('c'), size = c && c.width + 'x' + c.height, drawn = window.__avenDrawn;
      cb(t - off);
      // (the page counts the frames it really drew: it skips one under 15 ms after the last, or while a shader compiles)
      if (window.__avenDrawn !== drawn) blank = false;
      if (c && c.width + 'x' + c.height !== size) { blank = true; wake(); }
    });
  };
  var wake = function () {
    if (heldSince >= 0 && !stopped(pn())) { off += pn() - heldSince; heldSince = -1; }
    var w = held.concat(waiting.map(function (x) { clearTimeout(x.id); return x.cb; })); held = []; waiting = [];
    w.forEach(function (cb) { ask(cb, true); });
  };
  var ask = function (cb, late) {
    var now = pn();
    if (stopped(now)) { hold(cb); return 0; }
    if (now < busyUntil) return run(cb, late);
    var wait = last + rest - now - 4;
    if (wait <= 0) return run(cb, true);
    var x = { cb: cb, id: 0 };
    x.id = setTimeout(function () { waiting.splice(waiting.indexOf(x), 1); ask(cb, true); }, wait);
    waiting.push(x);
    return 0;
  };
  window.requestAnimationFrame = function (cb) { return ask(cb, false); };
  // a change made while the picture was stopped gets its full-rate time when it starts again
  var owed = 0;
  window.__avenPause = function (p) {
    if (p && !window.__avenPaused) owed = Math.max(owed, busyUntil - pn());   // the change it was drawing
    if (p && heldSince < 0) heldSince = pn();   // the page's clock stops now, whether or not a frame was asked for
    window.__avenPaused = p;
    if (!p && owed) { busyUntil = Math.max(busyUntil, pn() + owed); owed = 0; }
    if (!p) wake();
  };
  // the picture changes (a new place or hour, the number, the frost, a melt): drawn at full rate for \`ms\`, over any hold
  window.__avenBusy = function (ms) {
    if (window.__avenPaused) { owed = Math.max(owed, ms); return; }
    busyUntil = Math.max(busyUntil, pn() + ms); wake();
  };
  // something on top moves or is touched: the picture holds still for \`ms\` (it ends by itself, so a lost touch can't
  // leave it stopped); 0 lets it go now
  window.__avenHold = function (ms) {
    holdUntil = ms > 0 ? pn() + ms : 0;
    if (ms > 0) setTimeout(wake, ms + 5); else wake();
  };
  window.__avenRest = function (fps) { rest = 1000 / fps; };
  // the page resizes its canvas when the view does, which clears it: drawn again at once, over any hold
  window.addEventListener('resize', function () {
    blank = true;
    if (!window.__avenPaused) wake();
  });
  var apply = function () {
    var m = document.createElement('meta');
    m.name = 'viewport'; m.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
    (document.head || document.documentElement).appendChild(m);
    var s = document.createElement('style');
    s.textContent = '#ui { visibility: hidden !important; }'
      + ' #stage { inset: 0 !important; left: 0 !important; top: 0 !important; width: auto !important; height: auto !important; transform: none !important; border-radius: 0 !important; }';
    document.documentElement.appendChild(s);
  };
  if (document.documentElement) apply(); else document.addEventListener('DOMContentLoaded', apply);
})(); true;`;

// Tell the app when the picture is lit, whenever the page's ink flips, and which place is on screen.
const WATCH = `(function () {
  var post = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  var ready = false, ink = null, place = null;
  setInterval(function () {
    var c = document.getElementById('c');
    if (!ready && c && c.classList.contains('lit')) { ready = true; post({ ready: true }); }
    if (!ready) return;
    var i = window.__ink;
    if (i && i.dark !== ink) { ink = i.dark; post({ ink: i.dark ? 'light' : 'dark' }); }
    var info = window.__info;
    if (info && info.place && info.place !== place) { place = info.place; post({ place: place }); }
  }, 250);
})(); true;`;

/** Layers drawn over the whole home (the Coach, the open workout): while any is up, the picture is stopped. */
const covers = new Set<string>();
const coverSeen = new Set<() => void>();
export const pictureCover = (name: string, on: boolean) => {
  if (covers.has(name) === on) return;
  if (on) covers.add(name); else covers.delete(name);
  coverSeen.forEach((l) => l());
};
export const usePictureCovered = () => useSyncExternalStore((l) => { coverSeen.add(l); return () => coverSeen.delete(l); }, () => covers.size > 0);
/** A finger anywhere on the app (App.tsx) or dragging the tab bar: the home holds its picture still while any is down
 *  (the drag is told apart, since the gesture taking over cancels the app's own touch while the finger stays down). */
let onTouch: ((down: boolean) => void) | null = null;
const fingers = new Set<string>();
export const pictureTouch = (from: 'app' | 'tabs' | 'workout', down: boolean) => {
  if (down) fingers.add(from); else fingers.delete(from);
  onTouch?.(fingers.size > 0);
};
export const listenPictureTouch = (f: ((down: boolean) => void) | null) => { onTouch = f; f?.(fingers.size > 0); };
export const fingerDown = () => fingers.size > 0;

const busy = (ms: number) => `window.__avenBusy && window.__avenBusy(${ms});`;
const call = (js: string) => `(function () { try { ${js} } catch (e) {} })(); true;`;

export const Places = forwardRef<PlacesHandle, {
  onReady: () => void; onTone: (t: Tone) => void; onPlace: (name: string) => void; onMelted: (to: string) => void; onStay: () => void; onFail: () => void;
  onNum: (rect: NumRect | null) => void; onNumTone: (t: Tone) => void;
}>(
  function Places({ onReady, onTone, onPlace, onMelted, onStay, onFail, onNum, onNumTone }, ref) {
    const web = useRef<WebView>(null);
    const run = (js: string) => web.current?.injectJavaScript(call(js));
    // a change to the picture made while it is stopped waits for it to start again (its animations run on the page's
    // clock, so started while stopped they would be over before the first frame); the newest of each kind is kept
    const paused = useRef(false);
    const later = useRef(new Map<string, string>());
    const change = (kind: string, js: string) => {
      if (paused.current) { later.current.delete(kind); later.current.set(kind, js); } else run(`${busy(BUSY_MS)} ${js}`);
    };
    useImperativeHandle(ref, () => ({
      num: (n) => change('num', `window.__num && window.__num(${JSON.stringify(n)});`),
      frost: (y) => change('frost', `window.__frost && window.__frost(${y == null ? 'null' : y});`),
      scene: (s) => change(`scene:${Object.keys(s).sort().join()}`, `window.__scene && window.__scene(${JSON.stringify(s)});`),
      // the page draws the melt at full rate once the next place is ready (it calls __avenBusy itself)
      // one injection: the melt names its place before the next one stops being wanted, so no frame between frees it.
      // \`by\`: the time (ms since 1970) the melt must start by, counted on the page, which may run this late
      fly: (by) => run(`var post = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
        var w = ${Math.round(by)} - Date.now();
        if (w > 0 && window.__melt) window.__melt(${MELT_MS}, w).then(function (to) { post(to ? { melted: to } : { stay: true }); });
        else post({ stay: true });
        window.__avenNext = false;`),
      step: (by) => run(`${busy(BUSY_MS)} window.__step && window.__step(${by});`),
      pause: (p) => {
        paused.current = p;
        run(`window.__avenPause && window.__avenPause(${p});`);
        if (!p) { later.current.forEach((js) => run(`${busy(BUSY_MS)} ${js}`)); later.current.clear(); }
      },
      hold: (ms) => run(`window.__avenHold && window.__avenHold(${ms});`),
      next: (on) => run(`window.__avenNext = ${on};`),
    }));
    return (
      <AndroidWebView
        ref={web}
        source={{ uri: 'file:///android_asset/places/index.html' }}
        originWhitelist={['*']}
        allowFileAccess
        allowFileAccessFromFileURLs
        allowUniversalAccessFromFileURLs
        domStorageEnabled
        injectedJavaScriptBeforeContentLoaded={HIDE_UI}
        injectedJavaScript={WATCH}
        onMessage={(e: WebViewMessageEvent) => {
          try {
            const m = JSON.parse(e.nativeEvent.data) as { ready?: boolean; ink?: Tone; place?: string; melted?: string; stay?: boolean; numRect?: NumRect | null; numInk?: 'dark' | 'light' };
            if (m.ready) onReady();
            if (m.place) onPlace(m.place);
            if (m.melted) onMelted(m.melted);
            if (m.stay) onStay();
            if (m.ink) onTone(m.ink);
            if ('numRect' in m) onNum(m.numRect ?? null);
            // the number's own ink: 'dark' text when the sky behind it is bright
            if (m.numInk) onNumTone(m.numInk === 'dark' ? 'light' : 'dark');
          } catch { /* not ours */ }
        }}
        onError={onFail}
        onHttpError={onFail}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        setSupportMultipleWindows={false}
        webviewDebuggingEnabled
        style={[StyleSheet.absoluteFill, { backgroundColor: 'transparent' }]}
      />
    );
  },
);
