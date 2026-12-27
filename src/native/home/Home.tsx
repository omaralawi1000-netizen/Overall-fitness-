// The home: his day, out of his own records. What it says is decided in src/home (homeDay), drawn by the page
// (Places.tsx, page/), and what a press writes in src/home/press.ts. This file keeps the two together: it sends the day
// when something changed, each minute and on every return, does what was pressed, and knows when the page can't be seen.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CHAT_KEYS } from '../../coach/chat';
import { leftOff, type Met } from '../../coach/first-talk';
import { homeOf, type HomeDay } from '../../home/home';
import type { MomentKey } from '../../home/moments';
import { pressed, UNDO_MS, withUndo, writes, type Pressed as Kept } from '../../home/press';
import { clockAt, readDay, type Clock } from '../../home/today';
import { dayKeyAt } from '../../engine/time';
import { kept } from '../coach/kept';
import { sayIfNotSaved } from '../data/db';
import { nextAlarm, setAlarm, showAlarms } from '../data/phoneClock';
import { note as stands } from '../../motion/tokens';
import { back, go, openCoach, openFood, openYou, setDock, toast, useNav, weighIn } from '../nav';
import type { Say } from '../screens/plain/kit';
import { didIt, openPractice, sleptFor, weighed } from '../screens/plain/Log';
import { beginWorkout, expandWorkout, useTrain } from '../screens/train/data';
import { useShownLang } from '../shownLang';
import { haptic } from '../ui/haptics';
import { SystemBars } from '../ui/SystemBars';
import { setHomeGlass, type Tone } from '../ui/theme';
import { WALLPAPERS } from './look';
import type { Read } from '../modules/aven-home';
import { homeFor, useNewHome } from './NativePlaces';
import { setPageDraws, usePictureCovered, usePictureTouched, type PageLayer, type PlacesHandle, type Said } from './Places';
import { PILL, Spoken, type Pressed } from './Spoken';

/** After something of the app has moved off it, the page holds still this long, so that movement gets the whole phone. */
const HOLD_MS = 600;
/** So long after a workout began or ended out of its sight does Home take it in. */
const AFTER_MS = 900;
/** A page that has not lit its place after this long in sight is not going to. (Until then it stands on a still of it, with its words and buttons.) */
const LIT_MS = 25_000;
/** when to look, after Set, whether the phone has the alarm */
const ALARM_LOOKS = [400, 700, 1000, 1800];

/** What the line over the new home's bar says, and what the button on it does. */
interface Line { id: string; text: string; button?: string; act?: () => void; until: number }

/** The app is in front. */
function useAwake() {
  const [on, setOn] = useState(AppState.currentState !== 'background');
  useEffect(() => { const sub = AppState.addEventListener('change', (s) => setOn(s !== 'background')); return () => sub.remove(); }, []);
  return on;
}

/** The old Home or the new one; turning the other on starts it afresh, with nothing left of what the first had lit or open. */
export function Home() {
  const [isNew] = useNewHome();
  return <HomeOf key={isNew ? 'new' : 'old'} isNew={isNew} />;
}

function HomeOf({ isNew }: { isNew: boolean }) {
  const lang = useShownLang(), data = useTrain(), insets = useSafeAreaInsets(), awake = useAwake();
  const { width, height } = useWindowDimensions();
  const { tab, stack, sheet } = useNav();
  const covered = usePictureCovered(), touched = usePictureTouched();
  const onHome = tab === 'home' && !stack.length, inSight = onHome && !covered, seen = inSight && awake;

  const Page = homeFor(isNew);
  const page = useRef<PlacesHandle>(null);
  const [up, setUp] = useState(false);
  const [failed, setFailed] = useState(false);
  const [dark, setDark] = useState<boolean | null>(null);
  const [layer, setLayer] = useState<PageLayer>(null);
  const [read, setRead] = useState<Read[]>();
  const act = useCallback((id: string, by: number) => page.current?.act?.(id, by), []);
  const [day, setDay] = useState<HomeDay | null>(null);
  const [at, setAt] = useState(0);
  const undo = useRef<Kept | undefined>(undefined);
  const alarmLook = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(alarmLook.current), []);

  // ── the day goes over ─────────────────────────────────
  /** the alarm he has just asked for, until the phone says it has it */
  const asked = useRef<number>(undefined);
  const clock = (): Clock => ({ now: Date.now(), tz: data.tz, lang, alarm: nextAlarm(), asked: asked.current, talk: data.e ? leftOff(data.e.allRecords(), kept.get<{ met?: Met }>(CHAT_KEYS.talk, {}).met, dayKeyAt(Date.now(), data.tz, data.e.get<'settings'>('settings')?.dayStartHour ?? 0)) : undefined });
  const send = () => {
    if (!data.e) return;
    const c = clock(), d = readDay(data.e.allRecords(), c), next = withUndo(homeOf(d), undo.current, c.now);
    setDay(next);
    page.current?.day(next, d);
    return next;
  };
  const latest = useRef(send);
  latest.current = send;
  // when his records change, when he comes back to it, and as each minute begins: only while it can be seen
  useEffect(() => {
    if (!seen) return;
    latest.current();
    let t: ReturnType<typeof setTimeout>;
    const minute = () => { t = setTimeout(() => { latest.current(); minute(); }, 60_050 - (Date.now() % 60_000)); };
    minute();
    return () => clearTimeout(t);
  }, [seen, data, lang]);

  // a workout begun or over while something of the app lies on it: the picture under that is right before it is uncovered, once that has stopped moving
  const openId = data.open?.id, toldOpen = useRef(openId);
  useEffect(() => {
    if (inSight) { toldOpen.current = openId; return; }
    if (!awake || !data.e || toldOpen.current === openId) return;
    const t = setTimeout(() => { toldOpen.current = openId; latest.current(); }, AFTER_MS);
    return () => clearTimeout(t);
  }, [openId, inSight, awake, !data.e]);

  // ── out of sight, it stands still ─────────────────────
  // (after the day above, so it opens on now and never on what it was)
  const wasInSight = useRef(inSight);
  useEffect(() => {
    const p = page.current;
    p?.pause(!seen, !inSight);
    // back from under another screen of the app, which is still moving away
    if (seen && !wasInSight.current) p?.hold(HOLD_MS);
    wasInSight.current = inSight;
  }, [seen, inSight]);
  // under a sheet, or the workout being dragged over it, it is one still picture
  const still = !!sheet || touched, wasStill = useRef(still);
  useEffect(() => {
    if (still !== wasStill.current) page.current?.hold(still ? 3_600_000 : HOLD_MS / 2);
    wasStill.current = still;
  }, [still]);
  const edges = { top: insets.top, bottom: insets.bottom };
  useEffect(() => { page.current?.insets(edges); }, [insets.top, insets.bottom]); // eslint-disable-line react-hooks/exhaustive-deps

  // a page that never lights gives way to a still picture with the same words; the next time he comes home it may try again
  useEffect(() => {
    if (up || failed || !seen) return;
    const t = setTimeout(() => setFailed(true), isNew && process.env.EXPO_PUBLIC_AVEN_PROOF === '1' ? 10 * 60_000 : LIT_MS);   // a pretend phone without a graphics chip takes minutes over the new one
    return () => clearTimeout(t);
  }, [up, failed, seen, isNew]);
  const fail = useCallback(() => { setFailed(true); setUp(false); setLayer(null); setAt((i) => i); }, []);
  useEffect(() => { if (failed && !onHome) setFailed(false); }, [failed, onHome]);
  useEffect(() => { setPageDraws(!failed); }, [failed]);

  // ── what was pressed ──────────────────────────────────
  const say = (en: string, da: string) => (lang === 'da' ? da : en);
  const takeBack = (id: string) => {
    const e = data.e;
    if (!e) return;
    void e.undo(id).then((r) => {
      if (undo.current?.id === id) undo.current = undefined;
      if (r.status === 'failed' || r.status === 'conflict') tell(say('Couldn’t undo that.', 'Det kunne ikke fortrydes.'));
      latest.current();
    });
  };
  // ── what was done, in one line of the home's own ──────
  // (the new home has a place for it over its bar; on the old one, and as soon as he is somewhere else, it is the app's note)
  const [line, setLine] = useState<Line | null>(null);
  const here = useRef(false);
  const clear = inSight && !sheet;   // nothing of the app lies over it
  here.current = isNew && clear && up && !failed;
  const put = (l: Omit<Line, 'until'>, ms: number, what: { press: Pressed } | { title: string; sub?: string; done?: true }) => {
    setLine({ ...l, until: Date.now() + ms });
    page.current?.note?.({ id: l.id, button: l.button, ms, ...what });
  };
  /** Something he wrote down in a small pop-up. */
  const wrote = (p: Pressed): Say => (id, text, act) => {
    const button = say('Undo', 'Fortryd');
    if (!here.current) { toast(text, act, button, { key: id }); return; }
    latest.current();   // the widget has it before the line says so
    put({ id, text, button, act }, stands.buttonMs, { press: p });
  };
  const tell = (title: string, { sub, act, button, done }: { sub?: string; act?: () => void; button?: string; done?: true } = {}) => {
    const text = sub ? `${title}. ${sub}` : title, ms = act ? stands.buttonMs : stands.plainMs;
    if (here.current) put({ id: `say.${Date.now()}`, text, button, act }, ms, { title, sub, done }); else toast(text, act, button);
  };
  useEffect(() => {
    if (!line) return;
    const t = setTimeout(() => setLine(null), line.until - Date.now());
    return () => clearTimeout(t);
  }, [line]);
  // he goes somewhere else while it still stands: its button comes along
  useEffect(() => {
    if (clear || !line) return;
    setLine(null); page.current?.note?.(null);
    const left = line.until - Date.now();
    if (line.act && left > 500) toast(line.text, line.act, line.button, { key: line.id, ms: left });
  }, [clear]); // eslint-disable-line react-hooks/exhaustive-deps

  const noClock = () => tell(say('Couldn’t reach the phone’s clock.', 'Kunne ikke få fat i telefonens ur.'));
  /** The pill says "set" when the phone itself says so, never because it was asked to. Clock apps take a moment. */
  const confirmAlarm = (before: number | undefined, look = 0) => {
    alarmLook.current = setTimeout(() => {
      alarmLook.current = undefined;
      const now = nextAlarm(), there = now !== undefined && now !== before, last = look === ALARM_LOOKS.length - 1;
      if (there || last) asked.current = undefined;
      const pill = latest.current()?.moments.at(-1)?.pill;
      // the night's pill says it itself, unless it has something else to say first
      if (there) { if (pill?.b?.act !== 'clock') { const t = new Date(now), at = clockAt(t.getHours() + t.getMinutes() / 60); tell(say(`Alarm set for ${at}`, `Alarm sat til ${at}`), { done: true }); } return; }
      if (!last) confirmAlarm(before, look + 1);
      else tell(say('Check your alarm', 'Tjek din alarm'), { sub: say('Is it in your clock?', 'Står den i dit ur?'), act: () => { if (!showAlarms()) noClock(); }, button: say('Open', 'Åbn') });
    }, ALARM_LOOKS[look]);
  };
  const press = (p: Pressed, key: MomentKey) => {
    const e = data.e, now = Date.now();
    if (!e) return;
    switch (p.act) {
      case 'workout': expandWorkout(); return;
      case 'start':
        void beginWorkout(p.routine).then((w) => {
          // the workout comes up over the home; its Undo goes with it, in the note above everything
          if (w) toast(say(`Started ${w.name}`, `${w.name} er startet`), () => takeBack(w.id), say('Undo', 'Fortryd'), { key: w.id });
        });
        return;
      case 'sport': void openPractice(p.id); return;
      case 'weigh': if (p.value === undefined) weighIn(); else weighed(p.value, wrote(p)); return;
      case 'open': go(p.tab); return;
      case 'coach': openCoach(); return;
      case 'undo': if (line?.id === p.id) { setLine(null); line.act?.(); } else takeBack(p.id); return;
      case 'alarm':
        if (alarmLook.current) return; // a second tap while the clock is at it would make a second alarm
        { const before = nextAlarm();
          if (!setAlarm(p.h, p.min)) { noClock(); return; }
          const rings = new Date(now); rings.setHours(p.h, p.min, 0, 0); if (rings.getTime() <= now) rings.setDate(rings.getDate() + 1);
          asked.current = rings.getTime(); send(); confirmAlarm(before); }
        return;
      case 'clock': if (!showAlarms()) noClock(); return;
      case 'night': sleptFor(p.day, p.minutes, p.from, wrote(p)); return;
      case 'did': didIt(p.id, p.day, p.minutes, wrote(p)); return;
      case 'food': openFood(p.slot, p.day === dayKeyAt(now, data.tz, data.dayStart) ? undefined : p.day); return;
      case 'log': case 'resume': {
        const w = writes(p, e.allRecords(), clock());
        if (w === 'gone' && p.act === 'log') { press({ act: 'food', slot: p.slot, day: p.day }, key); return; }
        if (typeof w === 'string') { send(); return; }
        const { id, result } = e.run({ ...w, source: 'tap' });
        undo.current = day ? pressed(day, key, p, id, now) : undefined;
        sayIfNotSaved(e, id, result, w.label);
        void result.then((r) => { if (r.status === 'failed' && undo.current?.id === id) { undo.current = undefined; latest.current(); } });
        send();
        setTimeout(() => latest.current(), UNDO_MS + 50);
      }
    }
  };
  const onSay = (m: Said) => {
    switch (m.type) {
      // (also when the phone ended it and it starts again: nothing is lit or open then)
      case 'hello': setUp(false); setLayer(null); setRead(undefined); page.current?.insets(edges); if (seen) send(); else page.current?.pause(true, !inSight); return;
      case 'ready': setUp(true); return;
      case 'ink': setDark(m.dark); return;
      case 'at': setAt(m.i); return;
      case 'layer': setLayer(m.layer); return;
      case 'read': setRead(m.all); return;
      case 'press': press(m.press, m.at); return;
      case 'tab': go(m.tab); return;
      case 'coach': openCoach(); return;
      case 'you': openYou(); return;
      case 'heard': setLine(null); return;
      case 'haptic': if (m.ms >= 12) haptic.tap(); else haptic.select();
    }
  };

  // Android's Back closes what lies over the place before it leaves the app
  useEffect(() => {
    back.home = layer ? () => page.current?.back() : null;
    return () => { back.home = null; };
  }, [layer]);

  // ── what the app draws round it ───────────────────────
  const h = new Date().getHours(), tone: Tone = failed || dark === null ? (h >= 7 && h < 18 ? 'light' : 'dark') : dark ? 'light' : 'dark';
  useEffect(() => { setHomeGlass(onHome ? tone : null); }, [tone, onHome]);
  // a note stands 8 above the pill, never on it (ui/Toast stands 22 above the bar with a dock)
  useEffect(() => { setDock('home', PILL.above + PILL.height + 8 - 22); return () => { setDock('home', 0); setHomeGlass(null); }; }, []);

  return (
    <View style={{ flex: 1, backgroundColor: '#0f1d45' }}>
      {onHome && <SystemBars ink={tone === 'light' ? 'dark' : 'light'} />}
      {failed
        ? <Image source={WALLPAPERS[tone === 'light' ? 'day' : 'evening'].sharp} resizeMode="cover" style={[StyleSheet.absoluteFill, { width, height }]} />
        : <Page ref={page} onSay={onSay} onFail={fail} />}
      <Spoken day={day} at={failed ? day?.now ?? 0 : at} layer={failed ? null : layer} plain={failed} tone={tone} line={line} read={failed ? undefined : read} onAct={act} onPress={press} onYou={openYou} />
    </View>
  );
}
