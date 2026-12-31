// The home: his day, out of his own records. What it says is decided in src/home (homeDay), drawn by the page
// (Places.tsx, page/), and what a press writes in src/home/press.ts. This file keeps the two together: it sends the day
// when something changed, each minute and on every return, does what was pressed, and knows when the page can't be seen.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { factsOf } from '../../coach/day/facts';
import { dayState, holds, noteOpening, opened, seen as wasSeen, stood, strike, type Held, type NoKind } from '../../coach/day/keep';
import { coached, saidNow, sentences, stoodOf } from '../../coach/day/pages';
import { holdButton, withButton, type Stood } from '../../home/button';
import { homeOf, type HomeDay } from '../../home/home';
import type { MomentKey } from '../../home/moments';
import { pressed, UNDO_MS, withUndo, writes, type Pressed as Kept } from '../../home/press';
import { clockAt, readDay, type Clock, type Day } from '../../home/today';
import { dayKeyAt } from '../../engine/time';
import { dayChanged, dayClock, dayEvents, onDayChanged } from '../coach/day';
import { kept } from '../coach/kept';
import { sayIfNotSaved } from '../data/db';
import { nextAlarm, setAlarm, showAlarms } from '../data/phoneClock';
import { note as stands } from '../../motion/tokens';
import { back, go, openCoach, openFood, openYou, setDock, toast, useNav, weighIn } from '../nav';
import { openMenu, type Say } from '../screens/plain/kit';
import { didIt, openPractice, sleptFor, weighed } from '../screens/plain/Log';
import { beginWorkout, expandWorkout, useTrain } from '../screens/train/data';
import { useShownLang } from '../shownLang';
import { haptic } from '../ui/haptics';
import { SystemBars } from '../ui/SystemBars';
import { setHomeGlass, type Tone } from '../ui/theme';
import { WALLPAPERS } from './look';
import type { Read } from '../modules/aven-home';
import { homeFor, useNewHome } from './NativePlaces';
import { setPageDraws, usePictureCovered, usePictureTopped, usePictureTouched, type PageLayer, type PlacesHandle, type Said } from './Places';
import { PILL, Spoken, type Pressed } from './Spoken';

/** After something of the app has moved off it, the page holds still this long, so that movement gets the whole phone. */
const HOLD_MS = 600;
/** So long after a workout began or ended out of its sight does Home take it in. */
const AFTER_MS = 900;
/** A page that has not lit its place after this long in sight is not going to. (Until then it stands on a still of it, with its words and buttons.) */
const LIT_MS = 25_000;
/** A line the Coach has only just written may still come in this long after he opened Home, where nothing of its stood. */
const LATE_MS = 4000;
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
  const covered = usePictureCovered(), topped = usePictureTopped(), touched = usePictureTouched();
  const onHome = tab === 'home' && !stack.length, inSight = onHome && !covered, seen = inSight && awake;

  const Page = homeFor(isNew);
  const page = useRef<PlacesHandle>(null);
  const [up, setUp] = useState(false);
  const [failed, setFailed] = useState(false);
  const [dark, setDark] = useState<boolean | null>(null);
  const [layer, setLayer] = useState<PageLayer>(null);
  const [read, setRead] = useState<Read[]>();
  /** what stands right after the Coach's line */
  const [then, setThen] = useState('');
  const act = useCallback((id: string, by: number) => page.current?.act?.(id, by), []);
  const [day, setDay] = useState<HomeDay | null>(null);
  const [at, setAt] = useState(0);
  const undo = useRef<Kept | undefined>(undefined), ofNow = useRef(false);
  const alarmLook = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(alarmLook.current), []);

  // ── the day goes over ─────────────────────────────────
  /** the alarm he has just asked for, until the phone says it has it */
  const asked = useRef<number>(undefined);
  const clock = (): Clock => dayClock(data.e!, lang, asked.current);
  /** what the Coach's part of it is while he looks, and how this look began (src/coach/day/keep.ts, `holds`) */
  const held = useRef<Held>(undefined), shown = useRef(''), button = useRef<Stood>(undefined), look = useRef({ at: 0, fresh: true, touched: false });
  const byCoach = (h: HomeDay, d: Day): HomeDay => {
    const l = look.current, s = dayState(kept), events = dayEvents();
    held.current = holds(s, d, events, held.current, { fresh: l.fresh, may: !l.touched && d.now - l.at < LATE_MS });
    // somewhere else on the phone, it stays free to change until he is back
    l.fresh = !seen;
    if (held.current === undefined) return h;
    const facts = factsOf(d, events), next = coached(h, d, held.current, facts);
    if (seen && held.current && next !== h) { wasSeen(kept, d, held.current, facts); stood(kept, held.current.id, stoodOf(saidNow(held.current, facts)?.brief, shown.current)); }
    return next;
  };
  /** The new home has a button only when there is one thing to do now, and it stays as it is while he looks (src/home/button.ts). */
  const itsButton = (d: Day): HomeDay => {
    const l = look.current, o = { fresh: l.fresh, may: !l.touched && d.now - l.at < LATE_MS }, b = holdButton(byCoach(withButton(homeOf(d), d), d), d, button.current, o);
    button.current = b.stood;
    return b.day;
  };
  const send = () => {
    if (!data.e) return;
    const c = clock(), d = readDay(data.e.allRecords(), c), h = isNew ? itsButton(d) : byCoach(homeOf(d), d), u = undo.current;
    // what he did with now's button stands there with its Undo, also when that made another moment now
    const next = withUndo(h, u && isNew && ofNow.current ? { ...u, key: h.moments[h.now].key } : u, c.now);
    setDay(next);
    page.current?.day(next, d);
    return next;
  };
  const latest = useRef(send);
  latest.current = send;
  /** something from a small pop-up is being saved: just asked for, or on the home already */
  const writing = useRef<'asked' | 'shown'>(undefined);
  // when his records change, when he comes back to it, and as each minute begins: only while it can be seen
  useEffect(() => {
    if (!seen) return;
    look.current = { at: Date.now(), fresh: true, touched: false };
    let t: ReturnType<typeof setTimeout>, after: ReturnType<typeof setTimeout> | undefined;
    // it was shown at the tap already; now it is saved, and the line that says so goes before working the same day out again
    if (writing.current === 'shown') after = setTimeout(() => latest.current(), 0); else latest.current();
    if (writing.current === 'asked') writing.current = 'shown';
    const minute = () => { t = setTimeout(() => { latest.current(); minute(); }, 60_050 - (Date.now() % 60_000)); };
    minute();
    return () => { clearTimeout(t); clearTimeout(after); };
  }, [seen, data, lang]);

  // the Coach has thought, or was told no
  useEffect(() => (seen ? onDayChanged(() => { latest.current(); }) : undefined), [seen]);

  // a workout begun or over, a set done, a meal logged while something of the app lies on it: the picture under that is right before it is uncovered, once that has stopped moving
  const told = useRef(data);
  useEffect(() => {
    if (inSight) { told.current = data; return; }
    if (!awake || told.current === data) return;
    const t = setTimeout(() => { told.current = data; latest.current(); }, AFTER_MS);
    return () => clearTimeout(t);
  }, [data, inSight, awake]);

  // the workout is over: nothing of Aven's hides the phone's alarm any more (its own alarms go a moment later)
  const lifting = useMemo(() => !!data.e?.allRecords().some((r) => r.kind === 'session' && !r.deleted && (r.state === 'active' || r.state === 'paused')), [data]);
  useEffect(() => {
    if (!seen || lifting) return;
    const t = setTimeout(() => { latest.current(); }, AFTER_MS);
    return () => clearTimeout(t);
  }, [seen, lifting]);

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

  const fail = useCallback(() => { setFailed(true); setUp(false); setLayer(null); shown.current = ''; setThen(''); setAt((i) => i); }, []);
  // a page that never lights gives way to a still picture with the same words; the next time he comes home it may try again
  useEffect(() => {
    if (up || failed || !seen) return;
    // a pretend phone without a graphics chip takes minutes over the new one; one built without the pictures (GitHub's) never lights it
    const t = setTimeout(fail, isNew && process.env.EXPO_PUBLIC_AVEN_PROOF === '1' && process.env.EXPO_PUBLIC_AVEN_PLAIN_SKY !== '1' ? 10 * 60_000 : LIT_MS);
    return () => clearTimeout(t);
  }, [up, failed, seen, isNew, fail]);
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
  const put = (l: Omit<Line, 'until'>, ms: number, what: { press: Pressed; title: string } | { title: string; sub?: string; done?: true }) => {
    setLine({ ...l, until: Date.now() + ms });
    page.current?.note?.({ id: l.id, button: l.button, ms, ...what });
  };
  /** Something he wrote down in a small pop-up. */
  const wrote = (p: Pressed): Say => (id, text, act) => {
    const button = say('Undo', 'Fortryd');
    if (!here.current) { writing.current = undefined; toast(text, act, button, { key: id }); return; }
    if (!writing.current) latest.current();   // the widget has it before the line says so
    writing.current = undefined;
    put({ id, text, button, act }, stands.buttonMs, { press: p, title: text });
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
      const now = nextAlarm(), there = now !== undefined && now !== before && now <= (asked.current ?? now), last = look === ALARM_LOOKS.length - 1;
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
      case 'night': writing.current = 'asked'; sleptFor(p.day, p.minutes, p.from, wrote(p)); return;
      case 'did': writing.current = 'asked'; didIt(p.id, p.day, p.minutes, wrote(p)); return;
      case 'food': openFood(p.slot, p.day === dayKeyAt(now, data.tz, data.dayStart) ? undefined : p.day); return;
      case 'log': case 'resume': {
        const w = writes(p, e.allRecords(), clock());
        if (w === 'gone' && p.act === 'log') { press({ act: 'food', slot: p.slot, day: p.day }, key); return; }
        if (typeof w === 'string') { send(); return; }
        const { id, result } = e.run({ ...w, source: 'tap' });
        undo.current = day ? pressed(day, key, p, id, now) : undefined; ofNow.current = day?.moments[day.now].key === key;
        sayIfNotSaved(e, id, result, w.label);
        void result.then((r) => { if (r.status === 'failed' && undo.current?.id === id) { undo.current = undefined; latest.current(); } });
        send();
        setTimeout(() => latest.current(), UNDO_MS + 50);
      }
    }
  };
  // ── the Coach's line ──────────────────────────────────
  /** What is behind it, and his say in it. */
  const openLine = () => {
    const p = held.current, e = data.e;
    if (!p || !e) return;
    const d = readDay(e.allRecords(), clock()), w = saidNow(p, factsOf(d, dayEvents()));
    if (!w) return;
    opened(kept, p.id, d.now);
    // what already stands there isn't said again
    const rest = [sentences(w.brief).slice(stoodOf(w.brief, shown.current)).join(' '), w.more].filter(Boolean);
    const no = (kind: NoKind, text: string) => () => {
      const undoIt = strike(kept, p, w.line, kind, d.key);
      dayChanged();
      toast(text, () => { undoIt(); held.current = p; dayChanged(); }, say('Undo', 'Fortryd'), { key: p.id });
    };
    openMenu({
      // where there is more, that comes first, and the reason is its last line
      title: rest.length ? say('Your Coach', 'Din Coach') : say('Why it says this', 'Derfor siger den det'),
      note: [...rest, rest.length && w.why ? `${say('Why it says this', 'Derfor siger den det')}: ${w.why}` : w.why].filter(Boolean).join('\n\n'),
      items: [
        { label: say('Talk about it', 'Tal om det'), onPress: () => openCoach(w.line) },
        { label: say('Not this again', 'Ikke det her igen'), onPress: no('again', say('It won’t say that again', 'Det siger den ikke igen')) },
        { label: say(`Nothing more about ${p.about}`, `Ikke mere om ${p.about}`), onPress: no('subject', say(`Nothing more about ${p.about}`, `Ikke mere om ${p.about}`)) },
        { label: say('That’s wrong', 'Det er forkert'), onPress: no('wrong', say('Taken away. The Coach will know', 'Fjernet. Coachen får det at vide')) },
      ],
    });
  };
  // ── what he opens first ───────────────────────────────
  // each time he comes to Aven and Home is there: the first thing he goes to from it, or that he went to nothing (only noted, src/coach/day/keep.ts)
  const came = useRef(0), inView = useRef(inSight);
  inView.current = inSight;
  useEffect(() => {
    if (!awake) return;
    if (inView.current) came.current = Date.now();
    return () => first('');
  }, [awake]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = (what: string) => { if (came.current) { noteOpening(kept, { at: came.current, first: what }); came.current = 0; } };

  const onSay = (m: Said) => {
    if (m.type === 'layer' || m.type === 'press' || m.type === 'tab' || (m.type === 'at' && m.i !== day?.now)) look.current.touched = true;
    if (m.type === 'press') first(m.press.act); else if (m.type === 'tab') first(m.tab); else if (m.type === 'open') first(m.page); else if (m.type === 'coach' || m.type === 'you') first(m.type);
    switch (m.type) {
      case 'said': if (at === day?.now) openLine(); return;
      case 'stood': {
        shown.current = m.text; setThen(m.text);
        const p = held.current, d = p && seen && data.e ? readDay(data.e.allRecords(), clock()) : undefined, w = p && d && saidNow(p, factsOf(d, dayEvents()));
        if (w) stood(kept, p.id, stoodOf(w.brief, m.text));
        return;
      }
      case 'open': return;
      // (also when the phone ended it and it starts again: nothing is lit or open then)
      case 'hello': setUp(false); setLayer(null); setRead(undefined); shown.current = ''; setThen(''); page.current?.insets(edges); if (seen) send(); else page.current?.pause(true, !inSight); return;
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
      {/* the Coach or the workout over it has the look of the hour, and so do the clock and battery then (App.tsx) */}
      {onHome && !topped && <SystemBars ink={tone === 'light' ? 'dark' : 'light'} />}
      {failed
        ? <Image source={WALLPAPERS[tone === 'light' ? 'day' : 'evening'].sharp} resizeMode="cover" style={[StyleSheet.absoluteFill, { width, height }]} />
        : <Page ref={page} onSay={onSay} onFail={fail} />}
      <Spoken day={day} at={failed ? day?.now ?? 0 : at} layer={failed ? null : layer} plain={failed} tone={tone} line={line} then={failed || at !== day?.now ? '' : then} read={failed ? undefined : read} onAct={act} onPress={press} onYou={openYou} onLine={held.current && (failed || at === day?.now) ? openLine : undefined} />
    </View>
  );
}
