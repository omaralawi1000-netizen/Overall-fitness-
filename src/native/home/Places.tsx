// Omar's "Places" wallpaper (handed over 3 Dec, v10): 13 photo places with sky, weather, sun, moon and motion drawn
// live in WebGL2. First step into the app: the page itself, running in a WebView behind the home, so it can be felt
// and measured on his phone before deciding whether to rebuild its drawing natively. The page and its pictures are
// copied into the app at build time by plugins/withPlaces.js; if they are missing the home keeps the stand-in sky.
//
// The page's own overlay (date, coach text, ask bar, tabs, demo panel) is hidden: the app draws its own. Two things
// come back from the page: "ready" once the picture is on screen, and its ink (dark or light text), which the page
// picks every frame from the real contrast under the text rows (window.__ink).
import { forwardRef, useImperativeHandle, useRef, type ComponentType, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { AndroidWebViewProps } from 'react-native-webview/lib/WebViewTypes';
import { PUSH, type Tone } from './look';

// WebView's own props type joins the iOS, Android and Windows props, and under React Native 0.88's types that join
// collapses to `never` (14.0.1). This app is Android only, so it is typed with the Android props alone.
const AndroidWebView = WebView as unknown as ComponentType<AndroidWebViewProps & { ref?: Ref<WebView> }>;

export interface PlacesHandle {
  /** Fly to the next place, as finishing a workout will (the page's own demo button for now). */
  finishWorkout: () => void;
  /** Stop or restart the page's drawing (stopped while the widgets cover it). */
  pause: (paused: boolean) => void;
  /** Go to the next (1) or the previous (-1) of his places, for a sideways swipe on the home (6 Dec, his "it's only
   * one place"). The page loads it, keeps the last place on screen until it is ready, then shows it; the choice is
   * kept for the next start, in the page's own storage. */
  step: (by: 1 | -1) => void;
}

// The page has no viewport tag (the artifact host adds one), so a WebView lays it out 980 px wide and the page shows its
// desktop phone frame, a small rounded card on navy (seen on his phone, 3 Dec). Give it the phone's width, and keep the
// stage full-screen whatever the width.
//
// It can also be paused: the page draws the whole screen at full resolution 60 times a second, and kept doing so while
// hidden behind the widgets, which halved the home's scroll smoothness on his phone (about 30 fps, 3 Dec evening). While
// paused, its animation frames wait in a queue and run again when it resumes; the last picture stays on its canvas.
//
// And it draws at 2.5 pixels per point at most, not the S26 Ultra's 3.75: drawn into the app (the WebView's drawing is
// part of the app's own frames), full sharpness made the home's scroll choppy; at 2.5 it scrolled as smoothly as without
// Places (measured on his phone, 3 Dec evening: 31 ms frames at the page's 3, 19 ms at 2.5, 17 ms with Places off).
// Watch for "soft": he called a cap of 2 "low quality" in the browser.
const HIDE_UI = `(function () {
  var dpr = window.devicePixelRatio || 1;
  try { Object.defineProperty(window, 'devicePixelRatio', { get: function () { return Math.min(dpr, 2.5); } }); } catch (e) {}
  var raf = window.requestAnimationFrame.bind(window), held = [];
  window.__avenPaused = false;
  window.requestAnimationFrame = function (cb) { if (window.__avenPaused) { held.push(cb); return 0; } return raf(cb); };
  window.__avenPause = function (p) {
    window.__avenPaused = p;
    if (!p) { var w = held; held = []; w.forEach(function (cb) { raf(cb); }); }
  };
  var apply = function () {
    var m = document.createElement('meta');
    m.name = 'viewport'; m.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
    (document.head || document.documentElement).appendChild(m);
    var s = document.createElement('style');
    s.textContent = '#ui { visibility: hidden !important; }'
      + ' #stage { inset: 0 !important; left: 0 !important; top: 0 !important; width: auto !important; height: auto !important; transform: scale(${PUSH.zoom}) !important; border-radius: 0 !important; }';
    document.documentElement.appendChild(s);
  };
  // Runs before the page; if the document isn't there yet, as soon as it is.
  if (document.documentElement) apply(); else document.addEventListener('DOMContentLoaded', apply);
})(); true;`;

// Tell the app when the picture is lit, whenever the page's ink flips between dark and light, which place is on screen
// (when it changes, with a fresh still), how bright the ground behind the widgets is (the lower 85 % of the picture, 0 to
// 1, measured on a tiny copy of each still; the glass takes its tone from it), and a small still of the
// picture (540 px wide) every two seconds and as soon as a flight to the next place ends or the ink flips: the app's
// glass blurs that still, since it can't blur the page itself. The still is scaled and encoded off the main thread
// where the WebView allows it (createImageBitmap + OffscreenCanvas), so the page's own frames don't hitch; how long
// each still took is posted too, to read on the phone. (Advice from the wallpaper's own session, 3 Dec.)
const WATCH = `(function () {
  var post = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  var ready = false, ink = null, snapAt = 0, busy = false, flying = false, at = -1, place = null;
  var sc = document.createElement('canvas');
  var send = function (blob, t0, ground) {
    var r = new FileReader();
    r.onload = function () { busy = false; post({ snap: r.result, ms: Math.round(performance.now() - t0), ground: ground }); };
    r.readAsDataURL(blob);
  };
  var tiny = document.createElement('canvas'); tiny.width = 12; tiny.height = 26;
  var groundOf = function (src) {
    try {
      var g = tiny.getContext('2d', { willReadFrequently: true });
      g.drawImage(src, 0, 0, 12, 26);
      var px = g.getImageData(0, 4, 12, 22).data, s = 0;
      for (var k = 0; k < px.length; k += 4) s += (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 255;
      return Math.round((s / (px.length / 4)) * 100) / 100;
    } catch (e) { return null; }
  };
  var snap = function (c) {
    busy = true; snapAt = Date.now();
    var t0 = performance.now(), w = 540, h = Math.round(540 * c.height / c.width);
    if (window.createImageBitmap && window.OffscreenCanvas) {
      var ground = null;
      createImageBitmap(c, { resizeWidth: w, resizeHeight: h, resizeQuality: 'medium' }).then(function (b) {
        var oc = new OffscreenCanvas(w, h); oc.getContext('2d').drawImage(b, 0, 0); ground = groundOf(b); b.close();
        return oc.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
      }).then(function (blob) { send(blob, t0, ground); }, function () { busy = false; });
    } else {
      sc.width = w; sc.height = h; sc.getContext('2d').drawImage(c, 0, 0, w, h);
      busy = false; post({ snap: sc.toDataURL('image/jpeg', 0.8), ms: Math.round(performance.now() - t0), ground: groundOf(sc) });
    }
  };
  setInterval(function () {
    var c = document.getElementById('c');
    if (!ready && c && c.classList.contains('lit')) { ready = true; post({ ready: true }); }
    if (!ready || busy || window.__avenPaused || !(c.width > 0)) return;
    var due = Date.now() - snapAt > 2000;
    var i = window.__ink;
    if (i && i.dark !== ink) { ink = i.dark; post({ ink: i.dark ? 'light' : 'dark' }); due = true; }
    var info = window.__info;
    if (info && info.place && info.place !== place) { place = info.place; post({ place: place }); due = true; }
    var st = typeof state !== 'undefined' ? state : null;
    if (st) {
      var f = !!st.fly;
      if (flying && !f) due = true;
      if (st.at !== at) { if (at !== -1 && !f) due = true; at = st.at; }
      flying = f;
    }
    if (due) snap(c);
  }, 250);
})(); true;`;

// One place on or back. Not during a flight (finishing a workout); the page's own place buttons do the same.
const STEP = (by: 1 | -1) => `(function () {
  if (typeof state === 'undefined' || typeof PLACES === 'undefined' || state.fly) return;
  var n = PLACES.length, i = (((state.at || 0) + ${by}) % n + n) % n;
  state.at = i;
  try { localStorage.setItem('aven-journey3', JSON.stringify({ sessions: state.sessions, week: state.week, at: i })); } catch (e) {}
})(); true;`;

export const Places = forwardRef<PlacesHandle, {
  onReady: () => void; onTone: (t: Tone) => void; onGround: (l: number) => void; onSnap: (uri: string) => void;
  onPlace: (name: string) => void; onFail: () => void;
}>(
  function Places({ onReady, onTone, onGround, onSnap, onPlace, onFail }, ref) {
    const web = useRef<WebView>(null);
    useImperativeHandle(ref, () => ({
      finishWorkout: () => web.current?.injectJavaScript(`document.getElementById('fin').click(); true;`),
      pause: (p) => web.current?.injectJavaScript(`window.__avenPause && window.__avenPause(${p}); true;`),
      step: (by) => web.current?.injectJavaScript(STEP(by)),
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
            const m = JSON.parse(e.nativeEvent.data) as { ready?: boolean; ink?: Tone; snap?: string; ms?: number; place?: string; ground?: number | null };
            if (m.ground != null) onGround(m.ground);
            if (m.ready) onReady();
            if (m.place) onPlace(m.place);
            if (m.ink) onTone(m.ink);
            if (m.snap) { onSnap(m.snap); console.log(`places still: ${m.ms} ms`); }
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
