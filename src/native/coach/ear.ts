/**
 * The mic: one thing said to the Coach, heard by the phone's own speech recognition (modules/aven-core, AvenEarModule.kt) and
 * turned into a line by src/coach/hear.ts. Free, and nothing is kept. The live voice is something else.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, PermissionsAndroid } from 'react-native';
import { useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { Engine } from '../../engine/engine';
import { hearing, likelyWords, spokenIn, type HeardNow, type Hearing, type NotSent } from '../../coach/hear';
import { haptic } from '../ui/haptics';
import type { Lang } from '../lang';

const native = requireOptionalNativeModule<{
  available(): boolean; listen(language: string, words: string[], turn: number): void; stop(): void; cancel(): void; close(): void;
  addListener(event: 'heard', listener: (x: HeardNow | { what: 'away'; text: string }) => void): { remove(): void };
}>('AvenEar');

export interface Mic {
  /** no button at all on a phone without speech recognition */
  can: boolean; state: Hearing;
  /** the phone's ordinary hearing listens: that one may send the sound over the internet */
  away: boolean;
  /** how loud he is, 0 to 1 */
  level: SharedValue<number>;
  start: () => void;
  /** that was the whole line */
  stop: () => void;
  /** nothing is sent; the words heard so far stay where the screen put them */
  cancel: () => void;
}

/** `permission`: he said no just now; `blocked`: Android doesn't ask him any more. */
export function useMic(o: { engine: Engine; lang: Lang; words: (text: string) => void; line: (text: string) => void; logs: (line: string) => boolean; ended: (why: NotSent | 'permission' | 'blocked', words: string) => void }): Mic {
  const [state, setState] = useState<Hearing>('off'), [away, setAway] = useState(false);
  const [can] = useState(() => { try { return !!native?.available(); } catch { return false; } });
  const level = useSharedValue(0), latest = useRef(o), asking = useRef(false), here = useRef(false);
  latest.current = o;
  const h = useMemo(() => {
    let names: string[] | undefined;
    const known = () => (names ??= likelyWords(o.engine.allRecords(), Date.now(), o.lang)), lang = spokenIn(o.lang, Intl.DateTimeFormat().resolvedOptions().locale);
    const it = hearing({
      ear: { listen: (turn) => native?.listen(lang, known(), turn), stop: () => native?.stop(), cancel: () => native?.cancel() },
      words: (x) => latest.current.words(x), line: (x) => latest.current.line(x), ended: (x, words) => latest.current.ended(x, words), logs: (x) => latest.current.logs(x),
      state: (x) => { setState(x); if (x === 'on') haptic.select(); else level.value = withTiming(0, { duration: 160 }); if (x === 'starting') setAway(false); },
    });
    return { ...it, known };
  }, [o.engine, o.lang, level]);
  useEffect(() => {
    if (!native || !can) return;
    here.current = true;
    // his foods and lifts are looked up once the Coach has slid in, so a tap on the mic doesn't wait for them
    const soon = setTimeout(h.known, 800);
    const heard = native.addListener('heard', (x) => { if (x.what === 'away') { setAway(true); return; } if (x.what === 'level') level.value = withTiming(Number(x.text) || 0, { duration: 110 }); h.heard(x); });
    const left = AppState.addEventListener('change', (a) => { if (a === 'background') h.cancel(); });
    return () => { here.current = false; clearTimeout(soon); heard.remove(); left.remove(); h.cancel(); native.close(); };
  }, [h, can, level]);
  const start = async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      const mic = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
      const may = (await PermissionsAndroid.check(mic)) ? PermissionsAndroid.RESULTS.GRANTED : await PermissionsAndroid.request(mic);
      if (may !== PermissionsAndroid.RESULTS.GRANTED) latest.current.ended(may === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN ? 'blocked' : 'permission', '');
      else if (here.current) h.start(); // not when he closed the Coach meanwhile
    } finally { asking.current = false; }
  };
  return { can, state, away: away && state !== 'off', level, start: () => void start(), stop: h.stop, cancel: h.cancel };
}
