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
import type { Tone } from './look';

// WebView's own props type joins the iOS, Android and Windows props, and under React Native 0.88's types that join
// collapses to `never` (14.0.1). This app is Android only, so it is typed with the Android props alone.
const AndroidWebView = WebView as unknown as ComponentType<AndroidWebViewProps & { ref?: Ref<WebView> }>;

export interface PlacesHandle {
  /** Fly to the next place, as finishing a workout will (the page's own demo button for now). */
  finishWorkout: () => void;
}

// The page has no viewport tag (the artifact host adds one), so a WebView lays it out 980 px wide and the page shows its
// desktop phone frame, a small rounded card on navy (seen on his phone, 3 Dec). Give it the phone's width, and keep the
// stage full-screen whatever the width.
const HIDE_UI = `(function () {
  var apply = function () {
    var m = document.createElement('meta');
    m.name = 'viewport'; m.content = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
    (document.head || document.documentElement).appendChild(m);
    var s = document.createElement('style');
    s.textContent = '#ui { visibility: hidden !important; }'
      + ' #stage { inset: 0 !important; left: 0 !important; top: 0 !important; width: auto !important; height: auto !important; transform: none !important; border-radius: 0 !important; }';
    document.documentElement.appendChild(s);
  };
  // Runs before the page; if the document isn't there yet, as soon as it is.
  if (document.documentElement) apply(); else document.addEventListener('DOMContentLoaded', apply);
})(); true;`;

// Tell the app when the picture is lit, whenever the page's ink flips between dark and light, and every two seconds a
// small still of the picture (540 px wide): the app's glass blurs that still, since it can't blur the page itself.
const WATCH = `(function () {
  var post = function (m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
  var ready = false, ink = null, snapAt = 0, sc = document.createElement('canvas');
  setInterval(function () {
    var c = document.getElementById('c');
    if (!ready && c && c.classList.contains('lit')) { ready = true; post({ ready: true }); }
    var i = window.__ink;
    if (i && i.dark !== ink) { ink = i.dark; post({ ink: i.dark ? 'light' : 'dark' }); }
    var now = Date.now();
    if (ready && c.width > 0 && now - snapAt > 2000) {
      snapAt = now;
      sc.width = 540; sc.height = Math.round(540 * c.height / c.width);
      sc.getContext('2d').drawImage(c, 0, 0, sc.width, sc.height);
      post({ snap: sc.toDataURL('image/jpeg', 0.82) });
    }
  }, 300);
})(); true;`;

export const Places = forwardRef<PlacesHandle, { onReady: () => void; onTone: (t: Tone) => void; onSnap: (uri: string) => void; onFail: () => void }>(
  function Places({ onReady, onTone, onSnap, onFail }, ref) {
    const web = useRef<WebView>(null);
    useImperativeHandle(ref, () => ({
      finishWorkout: () => web.current?.injectJavaScript(`document.getElementById('fin').click(); true;`),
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
            const m = JSON.parse(e.nativeEvent.data) as { ready?: boolean; ink?: Tone; snap?: string };
            if (m.ready) onReady();
            if (m.ink) onTone(m.ink);
            if (m.snap) onSnap(m.snap);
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
