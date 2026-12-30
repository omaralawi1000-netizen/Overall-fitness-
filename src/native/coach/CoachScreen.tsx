// The Coach on the phone (docs/coach/IN-APP.md): the same conversation as the web page (src/coach/chat.ts: the same
// brain, live checks, actions with Undo, Apply, More, thumbs), drawn natively. It slides up over the app like a sheet
// and closes with the chevron or the back gesture.
//
// The look follows the home (home/look.ts) so it belongs to the same app: the wallpaper of the hour, blurred, behind
// the talk; glass only on the bar and the message field (two live blurs, the budget the phone holds at 120 Hz); answer
// cards as soft frosted fills; Geist. A first finish for Omar to feel, not an approved design.
import { Fragment, useEffect, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { BackHandler, Image, Keyboard, Linking, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardChatScrollView, KeyboardController, KeyboardEvents, KeyboardStickyView } from 'react-native-keyboard-controller';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { springs } from '../../motion/tokens';
import { type BackupPlan, inShort } from '../../engine/backupFile';
import { heldWords } from '../../engine/units';
import { cardText, mealsOf, tightCites, type Msg } from '../../coach/chat';
import { looksLikeClaudeKey } from '../../coach/claude-web';
import { phoneSays } from '../../coach/in-app-day';
import { photoText, saidWith } from '../../coach/photo';
import { dismissibleCheckIns } from '../../coach/check-in';
import { feedbackFile, feedbackName } from '../../coach/feedback';
import { unfinished } from '../../coach/quick-log';
import { looksLikeBraveKey, publicLink, siteOf } from '../../coach/search';
import { CHAT_WORDS, choicesIn, dataCounts, greeting, offerLabel, openLabel, asShown } from '../../coach/words';
import { memoryPeriod } from '../../engine/derived';
import { dayKeyAt, deviceTz } from '../../engine/time';
import { Glass, GlassBackdrop } from '../ui/Glass';
import { UNDER_SHEET, useShadeTap } from '../ui/ModalSheet';
import { Press } from '../ui/Press';
import { Pane } from '../home/Pane';
import { F, INK, WALLPAPERS, type Ink } from '../home/look';
import { useLook } from '../ui/theme';
import { bringFileIn, pickBackup, useBringing } from '../data/backups';
import { notifications } from '../data/liveWorkout';
import { ProblemWatch } from '../data/problems';
import { pictureCover, pictureTop } from '../home/Places';
import { closeCoach, takeLead, useCoachOpen } from './open';
import { openPage } from './pages';
import { lostPhoto, newPhoto, tidyPhotos } from './photo';
import { catchUp, coachSession, onCaughtUp, type Session } from './session';
import { useMic } from './ear';
import { kept, saveKey } from './kept';
import { ChartCard } from './ChartCard';
import { TalkRows } from './TalkCard';
import { MemorySheet } from './MemorySheet';
import { Dotted } from '../ui/Dotted';
import { Dots, Icon, Rise, TwoIcons, VoiceRing } from './parts';
import { Scrolls } from '../ui/scroll';
import { haptic } from '../ui/haptics';

const SKIPPED_DATA = 'a2:coach.aven';
/** a deeper green than the home's "next" so the white tick reads on it; a warm amber for a failed answer */
const DONE = '#1F7A5C', WARN = '#E09A2D';
/** a photo taken but not sent yet: closing the Coach must not cost them the picture of a plate they have eaten by now */
let unsent: string | null = null;
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/** Drawn over the whole app while the Coach is open; slides up like a sheet and back down. */
export function CoachLayer() {
  const open = useCoachOpen();
  const { height } = useWindowDimensions();
  // over everything: the home's picture underneath stops while the Coach is open
  useEffect(() => { pictureCover('coach', !!open); pictureTop('coach', !!open); }, [open]);
  const [shown, setShown] = useState(open);
  const y = useSharedValue(height);
  useEffect(() => {
    if (open) {
      setShown(open);
      y.value = withSpring(0, springs.sheet);
    } else {
      y.value = withSpring(height, { ...springs.sheet, overshootClamping: true }, (done) => {
        'worklet';
        if (done) scheduleOnRN(setShown, false);
      });
    }
  }, [open, height, y]);
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { closeCoach(); return true; });
    return () => sub.remove();
  }, [open]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  if (!shown) return null;
  return <Animated.View style={[StyleSheet.absoluteFill, move]}><CoachScreen key={String(shown)} demo={shown === 'demo'} /></Animated.View>;
}

function CoachScreen({ demo }: { demo: boolean }) {
  const [s, setS] = useState<Session | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { coachSession(demo).then(setS, () => setFailed(true)); }, [demo]);
  const { sky, ink } = useLook();
  if (!s) {
    return (
      <Backdrop sky={sky}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          {failed ? <Text style={[st.body, { color: ink.ink, textAlign: 'center' }]}>Your data couldn't be opened. Close the app and open it again.</Text> : <Dots color={ink.soft} />}
        </View>
      </Backdrop>
    );
  }
  return <Talk s={s} sky={sky} />;
}

/** The blurred wallpaper of the hour, with a soft wash so text reads over any part of it. */
function Backdrop({ sky, children, glass }: { sky: keyof typeof WALLPAPERS; children: ReactNode; glass?: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const w = WALLPAPERS[sky];
  return (
    <GlassBackdrop background={w.base} glass={glass}>
      <Image source={w.blur} resizeMode="cover" style={{ position: 'absolute', left: 0, top: 0, width, height }} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: w.tone === 'light' ? 'rgba(255,255,255,0.20)' : 'rgba(8,6,28,0.30)' }]} />
      {children}
    </GlassBackdrop>
  );
}

/**
 * What is happening to each of his lines: its answer is on the way, with the foods it named once they are known. Kept with the
 * conversation, not the screen: closing the Coach mid-answer and opening it again shows the wait still running (Codex, 13 Dec).
 * A line that failed says so itself (`Msg.failed`), so it also stands there after the app was closed; `err` is only for Think deeper.
 */
type Wait = 'quick' | 'big' | 'still';
interface Turn { wait?: Wait; foods?: string[]; err?: string; text: string; photo?: string; /** the answer is there and only waits for the keyboard to go */ came?: string }
/** Think deeper has no line of its own: its wait stands last, kept under this and the answer it goes deeper on. */
const DEEPER = 'deeper:';
const turns = new WeakMap<object, Map<string, Turn>>();
const turnSubs = new Set<() => void>();
const turnsOf = (chat: object) => { let m = turns.get(chat); if (!m) turns.set(chat, (m = new Map())); return m; };
function setTurn(chat: object, id: string, patch: Turn | Partial<Turn> | null) {
  const m = turnsOf(chat);
  if (patch) m.set(id, { ...(m.get(id) ?? { text: '' }), ...patch }); else m.delete(id);
  turnSubs.forEach((f) => f());
}
/** The Coach's words while they arrive, by the line they answer. Apart from the turns: they change many times a second, and only the card they stand in draws again. */
const words = new Map<string, string>(), wordSubs = new Set<() => void>();
const setWords = (id: string, said?: string) => { if (said) words.set(id, said); else if (!words.delete(id)) return; wordSubs.forEach((f) => f()); };
const onWords = (f: () => void) => { wordSubs.add(f); return () => { wordSubs.delete(f); }; }, useWords = (id: string) => useSyncExternalStore(onWords, () => words.get(id) ?? '');
function useTurns(chat: object): Map<string, Turn> {
  const [, bump] = useReducer((x: number) => x + 1, 0);
  useEffect(() => { const f = () => bump(); turnSubs.add(f); return () => { turnSubs.delete(f); }; }, []);
  return turnsOf(chat);
}

function Talk({ s, sky }: { s: Session; sky: keyof typeof WALLPAPERS }) {
  const { chat, engine, t } = s;
  const ink = INK[WALLPAPERS[sky].tone];
  // filled enough that the darker foot of the wallpaper never turns the lower cards grey, with a brighter top edge
  // catching the light (design judge, 3 Dec: "cards go milky lower down")
  const fill = WALLPAPERS[sky].tone === 'light'
    ? { backgroundColor: 'rgba(255,255,255,0.8)', borderColor: 'rgba(255,255,255,0.7)', borderTopColor: 'rgba(255,255,255,1)' }
    : { backgroundColor: 'rgba(34,26,78,0.68)', borderColor: 'rgba(255,255,255,0.1)', borderTopColor: 'rgba(255,255,255,0.22)' };
  // the sheets (Settings, Memory) sit over the glass message field: at the cards' 80 % its text showed through, so they
  // are solid (no extra live blur, which would break the two-blur budget; at 97 % a ghost of it still showed)
  const sheet = { ...fill, backgroundColor: WALLPAPERS[sky].tone === 'light' ? 'rgb(243,246,251)' : 'rgb(30,23,70)' };
  const insets = useSafeAreaInsets();
  const [, bump] = useReducer((x: number) => x + 1, 0);
  /** the hello or a check-in had its chance to come: until then an empty talk is only not ready, so nothing else flashes by */
  const [ready, setReady] = useState(chat.msgs.length > 0);
  const [back, setBack] = useState(false);
  /** their old data is coming in, or just did: only that card stands here, until they go Home or say something. The talk in the file
   *  used to come up under it, half way down, with the form for a key flashing by (OnePlus, 27 Dec) */
  const [moving, setMoving] = useState(false);
  const [counts, setCounts] = useState(() => dataCounts(engine, s.lang()));
  const [draft, setDraft] = useState('');
  const going = useTurns(chat);
  /** Think deeper's error goes when he says something new */
  const clearErrors = () => { for (const [id, x] of [...going]) if (x.err) setTurn(chat, id, null); };
  /** a line that ends in "and": it waits for the rest, unless he sends it again as it is */
  const [held, setHeld] = useState<string | null>(null);
  /** Android won't ask him about the mic any more: only its settings can */
  const [micOff, setMicOff] = useState(false);
  const [needKey, setNeedKey] = useState<{ then?: string; photo?: string } | null>(null);
  const [shot, setShown] = useState(unsent), setShot = (x: string | null) => { unsent = x; setShown(x); };
  const [picking, setPicking] = useState(false), [taking, setTaking] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const [moreOn, setMoreOn] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; n: number } | null>(null);
  const [composerH, setComposerH] = useState(72);
  /** messages that arrived while this screen was open: they rise in; the rest are simply there */
  const born = useRef(new Set<string>()), begun = useRef(new Set<string>());
  const list = useRef<React.ComponentRef<typeof KeyboardChatScrollView>>(null);
  const atEnd = useRef(true);

  useEffect(() => engine.subscribe(() => setCounts(dataCounts(engine, s.lang()))), [engine, s]);
  useEffect(() => {
    let active = true;
    void (async () => {
      const recovered = await chat.recoverPending();
      // opened from the home's line: it is the Coach's first words here, and a due check-in waits for another open
      const line = takeLead();
      const led = line ? chat.lead(line) : null;
      const checkIn = led ? null : await chat.checkInOnOpen();
      void catchUp(s);
      if (!active) return;
      setReady(true);
      if (recovered.length || checkIn || led) {
        if (checkIn) born.current.add(checkIn.id);
        if (led) born.current.add(led.id);
        bump();
        requestAnimationFrame(() => list.current?.scrollToEnd({ animated: true }));
      }
    })();
    const caught = onCaughtUp(bump);
    return () => { active = false; caught(); };
  }, [chat, s]);
  useEffect(() => {
    if (s.demo) return;
    tidyPhotos([...chat.msgs.map((m) => m.photo), unsent ?? undefined]);
    void lostPhoto().then((x) => { if (x) setShot(x); }).catch(() => {});
  }, [chat, s]);
  const say = (text: string) => setToast((x) => ({ text, n: (x?.n ?? 0) + 1 }));
  /** the week and the end of the first talk are read from their top when they are taller than the room */
  const tall = useRef<{ id: string; y: number; h: number } | null>(null), room = useRef(0);
  /** such a card just came and is on its way into sight: where it lies is known only once it is drawn, and until then the talk
   *  stands still. Going to the end first left the first week on its last days (OnePlus, 27 Dec) */
  const aim = useRef<string | null>(chat.msgs.at(-1)?.a?.talk ? chat.msgs.at(-1)!.id : null), settled = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** he said or tapped something and hasn't scrolled since: the end of the talk is where he looks */
  const waits = useRef(false);
  const down = (animated: boolean) => {
    const last = chat.msgs.at(-1)?.id, x = tall.current?.id === last ? tall.current : null;
    if (!x && aim.current && aim.current === last) return;
    if (x && x.h > room.current) list.current?.scrollTo({ y: x.y, animated }); else list.current?.scrollToEnd({ animated });
  };
  // what comes next belongs in sight, wherever the talk stood: the content grows a moment after this
  const toEnd = () => {
    const x = chat.msgs.at(-1);
    atEnd.current = true; waits.current = true; aim.current = x?.a?.talk ? x.id : null;
    requestAnimationFrame(() => down(true));
    settle();
  };
  /** a last look when everything has its place; from then on it is his to scroll */
  const settle = () => { clearTimeout(settled.current); if (aim.current || waits.current) settled.current = setTimeout(() => { if (!aim.current && !waits.current) return; aim.current = null; down(true); }, 500); };
  useEffect(() => { settle(); return () => clearTimeout(settled.current); }, []);
  // on a slow phone the keyboard is gone later than everything else, and until then it held the last answers behind the field (27 Dec)
  useEffect(() => { const x = KeyboardEvents.addListener('keyboardDidHide', () => { if (waits.current) requestAnimationFrame(() => down(true)); }); return () => x.remove(); }, []);

  /** `of`: a line of his that stands there already and is tried again */
  async function talkTo(text: string, photo?: string, of?: string) {
    // Local commands (set logs, short finish, water/weight, red-flag safety) run immediately with no API key.
    if (!s.hasKey() && (photo || !chat.canAnswerLocally(text))) { setMoving(false); setNeedKey({ then: text, photo }); toEnd(); return; }
    const met = chat.meeting;
    setMoving(false);
    setNeedKey(null); // he went on to something that needs no key: its answer comes last, never above a card he can't see past
    clearErrors();
    const id = of ?? chat.mine(text, photo).id;
    if (!of) born.current.add(id);
    // an older line tried again is answered where it stands: the talk stays where he is reading
    const end = id === chat.msgs.filter((m) => m.role === 'me').at(-1)?.id ? toEnd : () => {};
    setTurn(chat, id, { wait: 'quick', text, photo }); bump(); end();
    let still: ReturnType<typeof setTimeout> | undefined, at = 0;
    const r = await chat.answer(text, (tier) => {
      // a big question goes to the strong model and can take half a minute: say so, so the wait reads as work, not a hang
      if (tier === 'big') { setTurn(chat, id, { wait: 'big' }); still = setTimeout(() => setTurn(chat, id, { wait: 'still' }), 15_000); }
    }, { of: id, onFoods: (foods) => setTurn(chat, id, { foods }), onSay: (x) => { if (Date.now() - at < 50) return; at = Date.now(); setWords(id, tightCites(x)); } });
    clearTimeout(still);
    // the words he was reading stay where they are; only what comes with them rises
    if (r.ok && words.get(id) && cardText(r.msg).startsWith(words.get(id)!.slice(0, 24))) begun.current.add(r.msg.id);
    // The next question has answers to tap, or a week to look at: the keyboard gives them the room, and only then do they rise.
    // While it slides away it holds the talk where it stood, so a question that was there already ended up behind the field, 3 of
    // 3 times (OnePlus, 27 Dec). `dismiss` is done when the keyboard is really gone; React Native's own event says so when it starts to go
    // Not in sight is not gone: Android's own question about notifications hid it, and it came back over the answers when that closed
    const picks = r.ok ? chat.picks(r.msg.id) : undefined;
    if (r.ok && ((met && (r.msg.a?.offer || r.msg.a?.talk)) || picks?.picks.length)) {
      setTurn(chat, id, { came: r.msg.id });
      await Promise.race([KeyboardController.dismiss(), new Promise((done) => setTimeout(done, 700))]);
    }
    setTurn(chat, id, null); setWords(id);
    // the line itself says that it waits, or that it got no answer
    if (r.ok) { born.current.add(r.msg.id); if (r.msg.a?.did.length) haptic.tap(); } else if (r.later) void catchUp(s);
    bump(); end();
  }
  /** One line for the Coach, typed or spoken. */
  const sendLine = (v: string) => {
    if ((!v && !shot) || taking) return;
    const text = shot ? photoText(v, s.lang()) : v, photo = shot ?? undefined;
    // no key yet and not a quick on-phone command: the key card holds the words and sends them once the key is saved (they
    // vanished without a sign before: OnePlus test pass, 13 Dec). They leave the field, or the next line is typed onto them
    // (27 Dec); only beside a photo, which waits in the field too, do they stay
    if (!s.hasKey() && (photo || !chat.canAnswerLocally(v))) { setDraft(photo ? v : ''); setHeld(null); setMoving(false); setNeedKey({ then: text, photo }); toEnd(); return; }
    // said something else that needs no key: the card has had its say
    if (!s.hasKey()) setNeedKey(null);
    setDraft(''); setHeld(null); setShot(null); setPicking(false); void talkTo(text, photo);
  };
  const send = () => {
    const v = draft.trim();
    if (v && !shot && unfinished(v) && held !== v) { setHeld(v); return; }
    sendLine(v);
  };
  const mic = useMic({
    engine, lang: s.lang(), words: setDraft, line: sendLine, logs: (x) => !shot && chat.logs(x),
    ended: (w, words) => {
      if (w === 'more') setHeld(words);
      else if (w === 'blocked') setMicOff(true);
      else if (w !== 'after') say(t(w === 'nothing' ? 'heardNothing' : w === 'permission' ? 'noMic' : w === 'network' ? 'hearNet' : 'hearFailed'));
    },
  });
  // the Coach slides away: from that moment it hears nothing more
  const open = useCoachOpen(), hush = mic.cancel;
  useEffect(() => { if (!open) hush(); }, [open, hush]);
  const hears = mic.state !== 'off', speak = mic.can && !s.demo && !draft.trim() && !shot && !hears;
  const listen = () => { Keyboard.dismiss(); setPicking(false); setHeld(null); setMicOff(false); mic.start(); };
  const take = async (from: 'camera' | 'phone') => {
    if (taking) return;
    setPicking(false); setTaking(true);
    try {
      const x = await newPhoto(from);
      if (x === 'no camera') say(t('noCamera')); else if (x) setShot(x);
    } catch { say(t('photoFailed')); }
    setTaking(false);
  };
  const dropShot = () => { setShot(null); setNeedKey((k) => (k?.photo ? {} : k)); };
  /** the held words went with the saved key: the field is cleared, unless it was changed meanwhile */
  const sentHeld = (then?: string, photo?: string) => { if (then) setDraft((d) => (d.trim() === saidWith(then) ? '' : d)); if (photo && photo === shot) setShot(null); };

  const applyError = (reason: string) => {
    if (reason === 'that target changed') return t('targetChanged');
    if (reason === 'the scheduled sessions changed') return t('scheduleChanged');
    if (reason === 'the remaining sets changed') return t('setsChanged');
    if (reason === 'the food entry changed') return t('entryChanged');
    return phoneSays(reason, s.lang()) ?? t('failedApply');
  };

  const on = {
    undo: async (m: Msg, actionId?: string) => {
      const r = actionId ? await chat.undoDetailed(m.id, actionId) : await chat.undoAll(m.id);
      // the line it stood on says so by itself
      if (r === 'undone') haptic.tap(); else if (r !== 'none') say(t(r === 'changed' ? 'undoChanged' : 'undoFailed'));
      bump();
    },
    swap: async (m: Msg, actionId: string) => {
      const r = await chat.swap(m.id, actionId);
      if (r === 'swapped') haptic.tap(); else if (r !== 'none') say(t(r === 'changed' ? 'undoChanged' : 'undoFailed'));
      bump();
    },
    apply: async (m: Msg) => {
      const res = await chat.applyDetailed(m.id);
      if (!res.ok) say(applyError(res.reason));
      bump(); toEnd(); // the first talk goes on by itself after their week
    },
    eat: async (m: Msg, meal: string) => {
      const res = await chat.eat(m.id, meal);
      if (res.ok) haptic.tap(); else if (res.reason) say(applyError(res.reason));
      bump();
    },
    more: async (m: Msg) => {
      setMoreOn(m.id);
      const x = await chat.more(m.id);
      setMoreOn(null);
      if (!x.ok && x.error) say(x.error);
      bump(); toEnd();
    },
    thinkDeeper: async (m: Msg) => {
      if (chat.busy) { say(t('waitFirst')); return; }
      if (!s.hasKey()) { setNeedKey({ then: m.a?.said }); toEnd(); return; }
      clearErrors();
      const id = DEEPER + m.id;
      setTurn(chat, id, { wait: 'big', text: m.a?.said ?? '' }); bump(); toEnd();
      const still = setTimeout(() => setTurn(chat, id, { wait: 'still' }), 15_000);
      const r = await chat.thinkDeeper(m.id);
      clearTimeout(still);
      setTurn(chat, id, !r.ok && r.error ? { wait: undefined, err: r.error } : null);
      if (!r.ok) { toEnd(); return; }
      born.current.add(r.msg.id);
      bump(); toEnd();
    },
    thumb: (m: Msg, thumb: 'up' | 'down') => {
      chat.rate(m.id, thumb); bump();
      if (thumb === 'down') { setWhy(m.id); toEnd(); } else { setWhy(null); say(t('thanksUp')); }
    },
    why: (m: Msg, note: string) => { chat.rate(m.id, 'down', note.trim() || undefined); setWhy(null); say(t('thanks')); },
  };

  const coming = new Set([...going.values()].flatMap((x) => x.came ?? []));
  const msgs = moving ? [] : chat.visibleMsgs().filter((m) => !coming.has(m.id));
  // the Coach's own hello to someone new: the way to bring in old data stays under it
  const empty = !msgs.length || (msgs.length === 1 && msgs[0].a?.first === 'hello'), greeted = empty && !!msgs.length;
  const meeting = !s.demo && chat.meeting;
  // the talk that ended has said its last word: the line under the name goes back to what the Coach can read
  const lastWord = msgs.at(-1)?.a, over = lastWord?.ask === 'done' || lastWord?.first === 'start:go';
  // while they get to know each other the words around the talk are in the language they write in
  const tongue = (meeting && msgs.filter((m) => m.a).at(-1)?.a?.lang) || s.lang();
  const asks = msgs.length ? chat.picks(msgs.at(-1)!.id) : undefined;
  const noData = !s.demo && !engine.all('session').length && !engine.all('food').length && kept.get<string>(SKIPPED_DATA, '') !== 'no';
  // without a hello (a key is there, or the talk was cleared) the way to bring data in is the first thing here
  const dataCard = moving || (noData && !going.size && !needKey && (greeted ? back : empty && ready && s.hasKey()));
  // a wait whose line isn't in sight (Think deeper, a private line after closing the Coach) stands last
  const first = [...going].find(([, x]) => !x.err)?.[0], loose = [...going].filter(([id]) => !msgs.some((m) => m.id === id));
  const lastMine = msgs.filter((m) => m.role === 'me').at(-1);
  const under = ([id, x]: [string, Turn]) => x.err
    ? <Failed key={`${id}!`} text={x.err} ink={ink} fill={fill} t={t} onRetry={() => {
      setTurn(chat, id, null);
      const deeper = msgs.find((m) => m.id === id.slice(DEEPER.length));
      if (deeper) void on.thinkDeeper(deeper);
    }} />
    : <Waiting key={`${id}?`} id={id} turn={x} canStop={id === first} ink={ink} fill={fill} t={t} onStop={() => chat.abort()} />;
  // the glass header runs under the status bar like the home's, so the talk never shows sharp behind the clock
  const headH = insets.top + 8 + 44 + 12;

  return (
    <Backdrop
      sky={sky}
      glass={
        <>
          <Glass blur={30} radius={0} tint={ink.tint} style={[st.head, { height: headH, paddingTop: insets.top + 8, borderBottomColor: ink.track }]}>
            <Press on="fixed" label={t('close')} onPress={closeCoach} style={[st.round, { backgroundColor: ink.track }]}>
              <Icon name="close" color={ink.ink} />
            </Press>
            <View style={{ flex: 1 }}>
              <Text style={[st.title, { color: ink.ink }]}>{t('title')}</Text>
              <Text numberOfLines={1} style={[st.meta, { color: ink.soft }]}>{s.demo ? t('demo') : meeting && !over ? CHAT_WORDS[tongue].meeting : counts}</Text>
            </View>
            <Press on="fixed" label={t('settings')} onPress={() => setSettings(true)} style={[st.round, { backgroundColor: ink.track }]}>
              <Icon name="dots" color={ink.ink} />
            </Press>
          </Glass>

          <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
            <View onLayout={(e) => setComposerH(e.nativeEvent.layout.height)} style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 10 }}>
              <Pane ink={ink} radius={28} pad={0}>
                {picking && (
                  <Rise style={st.above}>
                    <Pill label={t('shoot')} ink={ink} onPress={() => void take('camera')} />
                    <Pill label={t('choosePhoto')} ink={ink} onPress={() => void take('phone')} />
                  </Rise>
                )}
                {shot && !picking && (
                  <Rise style={st.above}>
                    <Image source={{ uri: shot }} style={st.shot} accessibilityLabel={t('photo')} />
                    <Press on="fixed" label={t('photoOff')} onPress={dropShot} style={[st.round, { backgroundColor: ink.track }]}><Icon name="plus" turn={45} color={ink.ink} size={20} /></Press>
                  </Rise>
                )}
                {mic.away && <Rise style={[st.above, { paddingHorizontal: 18 }]}><Text style={[st.small, { color: ink.soft }]}>{t('hearAway')}</Text></Rise>}
                {micOff && !hears && !draft && !picking && !shot && (
                  <Rise style={[st.above, { paddingLeft: 18 }]}>
                    <Text style={[st.small, { color: ink.soft, flex: 1 }]}>{t('micBlocked')}</Text>
                    <Pill label={t('openSettings')} ink={ink} onPress={() => { setMicOff(false); void Linking.openSettings(); }} />
                  </Rise>
                )}
                {!!held && held === draft.trim() && <Rise style={[st.above, { paddingHorizontal: 18 }]}><Text style={[st.small, { color: ink.soft }]}>{t('moreComes')}</Text></Rise>}
                <View style={[st.composer, s.demo && { paddingLeft: 18 }]}>
                  {!s.demo && (
                    <Press on="fixed" label={t(hears ? 'micOff' : 'photo')} onPress={() => { if (hears) { mic.cancel(); setDraft(''); } else setPicking((x) => !x); }} style={st.sendB}>
                      <Icon name={picking || hears ? 'plus' : 'camera'} turn={picking || hears ? 45 : undefined} color={ink.soft} />
                    </Press>
                  )}
                  {/* a tap in the field while it listens: he goes on by hand, with the words so far */}
                  <TextInput
                    value={draft} onChangeText={setDraft} onFocus={mic.cancel} multiline placeholder={hears ? (mic.state === 'on' ? t('listening') : '…') : meeting && asks && !shot ? CHAT_WORDS[asks.lang][asks.picks.length ? 'phPick' : 'phType'] : shot ? t('photoAsk') : CHAT_WORDS[tongue].ph} placeholderTextColor={ink.soft}
                    style={[st.input, { color: ink.ink }]} accessibilityLabel={t('ph')}
                  />
                  {/* one button: it speaks while the field is empty, and sends once there is something to send */}
                  <View>
                    {hears && <VoiceRing level={mic.level} color={ink.button} />}
                    <Press on="fixed" label={t(speak ? 'mic' : 'send')} onPress={speak ? listen : hears ? mic.stop : send} style={[st.sendB, { backgroundColor: ink.button, opacity: speak || hears || ((draft.trim() || shot) && !taking) ? 1 : 0.35 }]}>
                      <TwoIcons a="mic" b="send" showB={!speak} color={ink.buttonInk} size={20} />
                    </Press>
                  </View>
                </View>
              </Pane>
            </View>
            {/* just above the message field, riding the keyboard with it, drawn after it so nothing covers it. Placed by the
                field's measured height: `bottom: '100%'` put it behind the field on Android (emulator, 3 Dec) */}
            {toast && <Toast key={toast.n} text={toast.text} ink={ink} bottom={composerH} onDone={() => setToast(null)} />}
          </KeyboardStickyView>

          {settings && <Settings s={s} ink={ink} fill={sheet} onClose={() => { setSettings(false); bump(); }} say={say}
            onKey={() => { setSettings(false); setNeedKey((k) => k ?? {}); toEnd(); }} /* a question waiting for the key stays queued (Codex, 13 Dec) */
            onMemory={() => { setSettings(false); setMemoryOpen(true); }}
            onNew={() => { going.clear(); setWhy(null); setNeedKey(null); born.current.clear(); bump(); }} />}
          {memoryOpen && <MemorySheet s={s} ink={ink} fill={sheet} onClose={() => { setMemoryOpen(false); bump(); }} say={say}
            onChanged={() => { setCounts(dataCounts(engine, s.lang())); bump(); }} />}
        </>
      }
    >
      <Scrolls>{(moves) => <KeyboardChatScrollView {...moves}
        ref={list}
        offset={insets.bottom}
        keyboardLiftBehavior="always"
        keyboardShouldPersistTaps="handled"
        onScrollBeginDrag={() => { aim.current = null; waits.current = false; }}
        onEndVisible={(v) => { atEnd.current = v; }}
        onContentSizeChange={() => { if (atEnd.current) down(born.current.size > 0); }}
        onLayout={(e) => { room.current = e.nativeEvent.layout.height - headH - composerH; }}
        contentContainerStyle={{ paddingTop: headH + 14, paddingBottom: composerH + 18, paddingHorizontal: 12, gap: 12 }}
      >
        {msgs.map((m) => <Fragment key={m.id}>{m.role === 'me'
          ? <Mine m={m} ink={ink} t={t} rise={born.current.has(m.id)} />
          : m.role === 'checkIn' || m.role === 'lead'
            ? <CheckInCard m={m} ink={ink} fill={fill} t={t} rise={born.current.has(m.id)} />
            // an answer that can't be drawn is its words alone: the talk is kept, so it would close the app at every opening
            : <ProblemWatch instead={<View style={[st.card, fill]}><Text selectable style={[st.body, { color: ink.ink }]}>{cardText(m)}</Text></View>}><Answer m={m} s={s} onTall={m.a?.talk && ((y, h) => { tall.current = { id: m.id, y: y - headH - 14, h }; if (aim.current === m.id) requestAnimationFrame(() => { if (aim.current === m.id) down(born.current.has(m.id)); }); })} ink={ink} fill={fill} t={t} rise={born.current.has(m.id)} begun={begun.current.has(m.id)}
                canMore={chat.canMore(m.id)} canThinkDeeper={chat.canThinkDeeper(m.id)} moreOn={moreOn === m.id}
                why={why === m.id} on={on} /></ProblemWatch>}
          {going.has(m.id) ? under([m.id, going.get(m.id)!]) : !m.failed ? null : m === lastMine
            ? <Failed text={m.failed} ink={ink} fill={fill} t={t} onRetry={() => void talkTo(m.text, m.photo, m.id)} />
            : <Press label={t('noAnswer')} onPress={() => void talkTo(m.text, m.photo, m.id)} style={st.later}><Text style={[st.small, { color: ink.soft }]}>{t('noAnswer')}</Text></Press>}
        </Fragment>)}

        {asks && !going.size && !needKey && !(greeted && back) && <Picks key={msgs.at(-1)!.id} q={asks} ink={ink} fill={fill} onSay={(x) => void talkTo(x)} />}

        {/* somebody new meets the first question and nothing else: no key, no file. Their data is one tap away for who has it */}
        {greeted && noData && !going.size && !needKey && !back && <View style={[st.ways, { marginTop: -12 }]}><Way label={t('usedBefore')} ink={ink} onPress={() => { setBack(true); toEnd(); }} /></View>}
        {dataCard && <DataCard s={s} ink={ink} fill={fill} say={say} onMoving={(on) => { setMoving(on); bump(); }}
          onSkip={() => { if (!greeted) kept.put(SKIPPED_DATA, 'no'); setBack(false); bump(); toEnd(); }} />}
        {empty && !greeted && ready && !needKey && !dataCard && (!s.hasKey()
          ? <KeyCard s={s} ink={ink} fill={fill} onSaved={(then) => { say(t('keySet')); bump(); if (then) void talkTo(then); }} />
          : <Hello s={s} ink={ink} fill={fill} onStart={(x) => void talkTo(x)} />)}
        {needKey && <KeyCard s={s} ink={ink} fill={fill} then={needKey.then} onSaved={(then) => { const { photo } = needKey; setNeedKey(null); say(t('keySet')); sentHeld(then, photo); if (then) void talkTo(then, photo); }} />}
        {loose.map(under)}
      </KeyboardChatScrollView>}</Scrolls>
    </Backdrop>
  );
}

/**
 * An answer on its way, under the line it answers, with the foods he named. Nothing for the first moment: what the phone reads
 * by itself is there before that, and dots that blink and vanish feel slower than none.
 */
function Waiting({ id, turn, canStop, ink, fill, t, onStop }: { id: string; turn: Turn; canStop: boolean; ink: Ink; fill: Fill; t: T; onStop: () => void }) {
  const [since, setSince] = useState(0);
  const came = !!turn.came, heard = useWords(id);
  useEffect(() => { if (came) return; const a = setTimeout(() => setSince(1), 150), b = setTimeout(() => setSince(2), 3000); return () => { clearTimeout(a); clearTimeout(b); }; }, [came]);
  if (heard) return <View style={[st.card, fill]}><Text style={[st.body, { color: ink.ink }]}>{heard}</Text></View>;
  if (!since) return null;
  const said = turn.wait === 'big' ? t('bigWait') : turn.wait === 'still' ? t('stillWait') : turn.foods?.length ? cap(turn.foods.join(', ')) : '';
  return (
    <Rise style={[st.card, fill, st.waiting]}>
      <Dots color={ink.soft} />
      <Text numberOfLines={2} style={[st.small, { color: ink.soft, flex: 1 }]}>{said}</Text>
      {canStop && (since === 2 || turn.wait !== 'quick') && <Pill label={t('stop')} ink={ink} onPress={onStop} />}
    </Rise>
  );
}

/** Marked as a problem, not an answer: a warm dot by the words and a solid button to try again. */
function Failed({ text, ink, fill, t, onRetry }: { text: string; ink: Ink; fill: Fill; t: T; onRetry: () => void }) {
  return (
    <Rise style={[st.card, fill, { gap: 14 }]}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={[st.dot, { backgroundColor: WARN }]} />
        <Text style={[st.body, { color: ink.ink, flex: 1 }]}>{text}</Text>
      </View>
      <Pill solid label={t('retry')} ink={ink} onPress={onRetry} />
    </Rise>
  );
}

type T = Session['t'];
type Fill = { backgroundColor: string; borderColor: string; borderTopColor: string };
type On = {
  undo: (m: Msg, actionId?: string) => void; swap: (m: Msg, actionId: string) => void; apply: (m: Msg) => void; eat: (m: Msg, meal: string) => void; more: (m: Msg) => void;
  thinkDeeper: (m: Msg) => void;
  thumb: (m: Msg, thumb: 'up' | 'down') => void; why: (m: Msg, note: string) => void;
};

/** a check-in, or the home's line he opened the Coach with (the same card, without the check-in's name) */
function CheckInCard({ m, ink, fill, t, rise }: { m: Msg; ink: Ink; fill: Fill; t: T; rise: boolean }) {
  return (
    <Rise on={rise} style={[st.card, fill, { gap: 6 }]}>
      {m.role === 'checkIn' && <Text style={[st.small, { color: ink.soft, fontFamily: F.medium }]}>{t('checkIn')}</Text>}
      <Text selectable style={[st.body, { color: ink.ink }]}>{m.text}</Text>
    </Rise>
  );
}

function Mine({ m, ink, t, rise }: { m: Msg; ink: Ink; t: T; rise: boolean }) {
  const [gone, setGone] = useState(false);
  const photo = gone ? undefined : m.photo, text = photo ? saidWith(m.text) : m.text;
  return (
    <>
      <Rise on={rise} style={[st.mine, { backgroundColor: ink.button }, !!photo && { paddingHorizontal: 5, paddingTop: 5, paddingBottom: text ? 11 : 5 }]}>
        {!!photo && <Image source={{ uri: photo }} onError={() => setGone(true)} style={st.sentShot} />}
        {!!text && <Text selectable style={[st.body, { color: ink.buttonInk }, !!photo && { width: 208, marginTop: 9, marginHorizontal: 11 }]}>{text}</Text>}
      </Rise>
      {m.later && <Rise style={st.later}><Text style={[st.small, { color: ink.soft }]}>{t('loggedLater')}</Text></Rise>}
    </>
  );
}

function Answer({ m, s, onTall, ink, fill, t, rise, begun, canMore, canThinkDeeper, moreOn, why, on }: {
  m: Msg; s: Session; /** where it lies in the talk, for one that is read from its top */ onTall?: (y: number, h: number) => void; ink: Ink; fill: Fill; t: T; rise: boolean; /** its words stood there already, as they came */ begun: boolean; canMore: boolean; canThinkDeeper: boolean; moreOn: boolean; why: boolean; on: On;
}) {
  const a = m.a!;
  // the card's own buttons are in the language of its words
  const w = CHAT_WORDS[a.lang ?? s.lang()];
  // a new answer arrives paragraph by paragraph; the rows and buttons come in after its last line
  // an on-device log's text is only its receipt: then the rows below are the whole answer
  // which food it was stands on buttons under this, so its list goes; it stays when the buttons can't be there
  const said = cardText(m), listed = a.model === 'on-device' && (m !== s.chat.msgs.at(-1) || !!s.chat.picks(m.id));
  const parts = asShown(listed ? choicesIn(said).text : said, a.lang ?? s.lang()).split(/\n{2,}/).filter((p) => p.trim());
  const step = (i: number) => Math.min(i, 10) * 90;
  const after = begun ? 0 : step(parts.length);
  // what they just said themselves needs no line; several changes each have their own Undo beside them, and it stays there when another is taken back
  const did = a.did.filter((d) => !d.quiet), beside = did.filter((d) => !d.gone).length > 1, many = did.filter((d) => !d.gone).length > 2;
  // what was logged stands above a question of the first talk: the question is last, right over its answers to tap
  const asks = !!a.ask && a.ask !== 'done' && a.ask !== 'later';
  const receipts = did.map((d) => (
        <View key={d.actionId} style={st.did}>
          <View style={[st.tick, { backgroundColor: d.undone ? ink.track : DONE }]}><Icon name="check" color={d.undone ? ink.soft : '#FFFFFF'} size={14} /></View>
          <Dotted style={[st.label, { color: d.undone ? ink.soft : ink.ink, flex: 1, textDecorationLine: d.undone ? 'line-through' : 'none' }]}>{cap(asShown(d.label, a.lang ?? s.lang()))}</Dotted>
          {beside && d.undone && <Undone label={w.undone} ink={ink} />}
          {beside && !d.undone && !d.gone && <Pill label={w.undo} ink={ink} onPress={() => on.undo(m, d.actionId)} />}
        </View>
      ));
  // the phone's own fixed words in the first talk are nothing to rate; without a button the row is not there, so it takes no room
  const rated = !a.transient && !(a.model === 'on-device' && (a.ask || a.talk || a.first));
  const meals = mealsOf(a);
  const tools = many || rated || canThinkDeeper || canMore || moreOn || (!!a.offer && !a.offer.applied) || meals.length > 0 || !!a.open || (!beside && did.some((d) => !d.gone)) || a.did.some((d) => d.swap && !d.gone);
  // each source under the number the text names it by
  const safeWeb = (a.web?.src ?? []).flatMap((w) => {
    const url = publicLink(w.url);
    return url ? [{ url, title: `${w.n} ${siteOf(url)}` }] : [];
  });
  return (
    <View onLayout={onTall && ((e) => onTall(e.nativeEvent.layout.y, e.nativeEvent.layout.height))} style={[st.card, fill, { gap: 10 }]}>
      {asks && did.length > 0 && <Rise on={rise} style={{ gap: 8 }}>{receipts}</Rise>}
      {parts.map((p, i) => (
        <Rise key={i} on={rise && !begun} delay={step(i)}><Text selectable style={[st.body, { color: ink.ink }]}>{p}</Text></Rise>
      ))}
      {a.talk && <Rise on={rise} delay={after}><TalkRows card={a.talk} ink={ink} lang={a.lang ?? s.lang()} /></Rise>}
      {!!a.show && (
        <Rise on={rise} delay={after}>
          <ChartCard kind={a.show} engine={s.engine} lang={a.lang ?? s.lang()} question={a.said} ink={ink} />
        </Rise>
      )}
      {((did.length > 0 && !asks) || !!a.sources?.length || safeWeb.length > 0 || !!a.more) && (
        <Rise on={rise} delay={after} style={{ gap: 8 }}>
          {!asks && receipts}
          {/* where the answer's facts come from: quiet outlined tags after a caption, so they never read as buttons */}
          {!!a.sources?.length && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <Text style={[st.small, { color: ink.soft }]}>{t('from')}</Text>
              {a.sources.map((x) => <Text key={x} style={[st.chip, { color: ink.soft, borderColor: ink.track }]}>{x}</Text>)}
            </View>
          )}
          {safeWeb.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <Text style={[st.small, { color: ink.soft }]}>{t('webSources')}</Text>
              {safeWeb.map((w) => (
                <Press key={w.url} label={w.title} onPress={() => void Linking.openURL(w.url)}>
                  <Text style={[st.chip, { color: ink.ink, borderColor: ink.track }]}>{w.title}</Text>
                </Press>
              ))}
            </View>
          )}
          {!!a.more && <Text selectable style={[st.body, { color: ink.ink, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ink.track, paddingTop: 10 }]}>{a.more}</Text>}
        </Rise>
      )}
      {tools && <Rise on={rise} delay={after + 60} style={st.tools}>
        {/* taken back, the word stands where the button was and nothing else moves: the row went away and the whole talk jumped (OnePlus, 27 Dec) */}
        {!beside && did.filter((d) => !d.gone).map((d) => d.undone ? <Undone key={d.actionId} label={w.undone} ink={ink} /> : <Pill key={d.actionId} label={w.undo} ink={ink} onPress={() => on.undo(m, d.actionId)} />)}
        {/* a day told in one go: one tap for all of it */}
        {many && (did.some((d) => !d.undone && !d.gone) ? <Pill label={w.undoAll} ink={ink} onPress={() => on.undo(m)} /> : <Undone label={w.undone} ink={ink} />)}
        {a.did.map((d) => d.swap && !d.gone && <Pill key={`${d.actionId}~`} off={d.undone} label={((w) => (d.swap!.only ? `${d.swap!.only}: ${w.toLowerCase()}` : w))(t(d.swap.to === 'raw' ? 'weighedRaw' : 'weighedCooked'))} ink={ink} onPress={() => on.swap(m, d.actionId)} />)}
        {meals.map((x) => <Pill key={x.id} solid label={asShown(x.label, a.lang ?? s.lang())} ink={ink} onPress={() => on.eat(m, x.id)} />)}
        {a.offer && !a.offer.applied && <Pill solid label={a.talk?.week ? w.putIn : asShown(offerLabel(a.offer.label, a.lang ?? s.lang(), a.offer.proposal.name), a.lang ?? s.lang())} ink={ink} onPress={() => on.apply(m)} />}
        {a.open && <Pill solid={!!a.talk?.end || a.first === 'start:go'} label={openLabel(a.open, a.lang ?? s.lang())} ink={ink} onPress={() => openPage(a.open!)} />}
        {canThinkDeeper && (
          <Pill solid={a.fellBack} label={t('thinkDeeper')} ink={ink} onPress={() => on.thinkDeeper(m)} />
        )}
        {(canMore || moreOn) && (moreOn
          ? <View style={[st.pill, { backgroundColor: ink.track }]}><Dots color={ink.soft} /></View>
          : <Pill label={t('more')} ink={ink} onPress={() => on.more(m)} />)}
        {/* the chosen thumb sits in a filled circle and the other fades back: it reads at a glance, not by colour alone.
            Pushed right as a pair, also when the buttons before them wrap onto a second line */}
        {rated && (
          <View style={{ flexDirection: 'row', marginLeft: 'auto' }}>
            {(['up', 'down'] as const).map((th) => (
              <Press key={th} label={t(th === 'up' ? 'good' : 'bad')} onPress={() => on.thumb(m, th)} style={[st.thumb, a.thumb === th && { backgroundColor: ink.track }]}>
                <Icon name="thumb" color={a.thumb && a.thumb !== th ? ink.soft : ink.ink} size={20} flip={th === 'down'} />
              </Press>
            ))}
          </View>
        )}
      </Rise>}
      {why && <Why ink={ink} t={t} onSave={(note) => on.why(m, note)} />}
    </View>
  );
}

/** The answers to a question of the first talk, or which food it was, to tap instead of type: one at once, or several and then Send. */
function Picks({ q, ink, fill, onSay }: { q: NonNullable<ReturnType<Session['chat']['picks']>>; ink: Ink; fill: Fill; onSay: (x: string) => void }) {
  // in the language of the question, which is the one they write in
  const [on, setOn] = useState<string[]>([]), w = CHAT_WORDS[q.lang];
  const tap = (x: string) => (q.many && x !== q.none ? setOn((was) => (was.includes(x) ? was.filter((y) => y !== x) : [...was, x])) : onSay(x));
  const several = q.many && q.picks.length > 0;
  // nothing comes or goes while they choose: Send stands there from the start, pale until there is something to send, and the
  // ways out are words, not one more answer (OnePlus, 27 Dec: nine equal pills, and the page jumped at every choice)
  return (
    <Rise style={{ gap: 12 }}>
      {several && <Text style={[st.small, { color: ink.ink, marginLeft: 4 }]}>{w.several}</Text>}
      {q.picks.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{q.picks.map((x) => <Pill key={x} label={x} solid={on.includes(x)} ink={ink} fill={fill} onPress={() => tap(x)} />)}</View>}
      {several && (
        <Press label={w.send} onPress={() => { if (on.length) onSay(q.picks.filter((x) => on.includes(x)).join(', ')); }}
          style={[st.pill, st.sendAll, { backgroundColor: on.length ? ink.button : ink.track }]}>
          <Text style={[st.label, { color: on.length ? ink.buttonInk : ink.soft }]}>{w.send}</Text>
          <Icon name="send" color={on.length ? ink.buttonInk : ink.soft} size={18} />
        </Press>
      )}
      <View style={st.ways}>
        {q.topic ? <Way label={w.skipIt} ink={ink} onPress={() => onSay(w.skipIt)} /> : <Way label={w.noneOf} ink={ink} onPress={() => onSay(w.noneOf)} />}
        {q.start && <Way label={w.justStart} ink={ink} onPress={() => onSay(w.justStart)} />}
      </View>
    </Rise>
  );
}

/** A way past a question: words to tap, so it never reads as one of the answers. */
function Way({ label, ink, onPress }: { label: string; ink: Ink; onPress: () => void }) {
  return <Press label={label} onPress={onPress} style={st.way}><Text style={[st.label, { color: ink.ink }]}>{label}</Text></Press>;
}

function Why({ ink, t, onSave }: { ink: Ink; t: T; onSave: (note: string) => void }) {
  const [note, setNote] = useState('');
  return (
    <Rise style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <TextInput value={note} onChangeText={setNote} maxLength={400} autoFocus placeholder={t('whyP')} placeholderTextColor={ink.soft}
        style={[st.field, { flex: 1, color: ink.ink, backgroundColor: ink.track }]} onSubmitEditing={() => onSave(note)} returnKeyType="done" />
      <Pill solid label={t('save')} ink={ink} onPress={() => onSave(note)} />
    </Rise>
  );
}

function Hello({ s, ink, fill, onStart }: { s: Session; ink: Ink; fill: Fill; onStart: (x: string) => void }) {
  const { t } = s;
  return (
    <Rise style={[st.card, fill, { gap: 14 }]}>
      <Text style={[st.h, { color: ink.ink }]}>{greeting(s.lang(), new Date().getHours(), s.engine.get<'settings'>('settings')?.name)}</Text>
      <Text style={[st.body, { color: ink.ink }]}>{t('hello')}</Text>
      <View style={{ gap: 8 }}>
        {(['s1', 's2', 's3'] as const).map((k) => <Pill key={k} label={t(k)} ink={ink} onPress={() => onStart(t(k))} wide />)}
      </View>
    </Rise>
  );
}

function KeyCard({ s, ink, fill, then, onSaved }: { s: Session; ink: Ink; fill: Fill; then?: string; onSaved: (then?: string) => void }) {
  const { t } = s;
  const [k, setK] = useState('');
  const [bad, setBad] = useState('');
  const waits = then && saidWith(then);
  const save = async () => {
    const v = k.trim();
    // the same field takes the Brave Search key that turns web search on (they start with BSA)
    const brave = v.startsWith('BSA') && looksLikeBraveKey(v);
    if (!brave && !looksLikeClaudeKey(v)) { setBad(t('keyBad')); return; }
    try { await saveKey(v, brave ? 'brave' : 'claude'); } catch { setBad(t('keyFail')); return; }
    setK('');
    if (s.hasKey()) onSaved(then); else setBad(t('keySet'));
  };
  return (
    <Rise style={[st.card, fill, { gap: 12 }]}>
      <Text style={[st.h, { color: ink.ink }]}>{t('keyT')}</Text>
      <Text style={[st.body, { color: ink.ink }]}>{t('keyP')}</Text>
      {!!waits && <Text numberOfLines={3} style={[st.small, { color: ink.soft }]}>{t('keyThen', { x: waits })}</Text>}
      <TextInput value={k} onChangeText={(x) => { setK(x); setBad(''); }} secureTextEntry autoCapitalize="none" autoCorrect={false} spellCheck={false}
        placeholder={t('keyIn')} placeholderTextColor={ink.soft} accessibilityLabel={t('keyH')} onSubmitEditing={() => void save()}
        style={[st.field, { color: ink.ink, backgroundColor: ink.track }]} />
      {!!bad && <Text style={[st.small, { color: ink.ink }]}>{bad}</Text>}
      <Pill solid label={t('save')} ink={ink} onPress={() => void save()} />
    </Rise>
  );
}

/** No training or food yet: bring old Aven's backup file in, the same steps as the Lab's "Bring in a backup". Once it is in, the card says so and leads Home. */
function DataCard({ s, ink, fill, say, onSkip, onMoving }: { s: Session; ink: Ink; fill: Fill; say: (x: string) => void; onSkip: () => void; onMoving: (on: boolean) => void }) {
  const { t, engine } = s;
  const [plan, setPlan] = useState<Extract<BackupPlan, { ok: true }> | null>(null);
  const [lines, setLines] = useState<string[]>([]), [all, setAll] = useState(false);
  const { busy } = useBringing();
  const [came, setCame] = useState<{ held: string; /** a reminder that can't come, for the reason to ask for notifications */ at?: string } | null>(null);
  const pick = async () => {
    try {
      const p = await pickBackup(engine);
      if (!p) return;
      setLines(p.lines); setAll(false);
      if (p.ok && p.writes > 0) setPlan(p); else if (p.ok) say(t('nothingNew'));
    } catch { say(t('importFailed')); }
  };
  const go = async () => {
    if (!plan) return;
    setPlan(null); setLines([]); onMoving(true);
    // the Coach's hello makes room for the talk in the file, and comes back when nothing came in
    const back = s.chat.returning(); let ok = false;
    await bringFileIn(engine, plan, (how) => { ok = how === 'in'; if (!ok) say(t(how === 'nothing' ? 'nothingNew' : 'importFailed')); });
    back(ok);
    if (!ok) { onMoving(false); return; }
    const at = engine.all('settings')[0]?.trainAt, silent = !!at && !(await notifications.may().catch(() => true));
    setCame({ held: heldWords(engine.allRecords(), s.lang()), ...(silent ? { at } : {}) });
  };
  if (came) return (
    <Rise style={[st.card, fill, { gap: 12 }]}>
      <Text style={[st.h, { color: ink.ink }]}>{t('brought')}</Text>
      <Text style={[st.body, { color: ink.ink }]}>{`${came.held ? `${came.held}. ` : ''}${t('broughtNext')}`}</Text>
      {!!came.at && <Text style={[st.small, { color: ink.soft }]}>{t('broughtRemind', { at: came.at })}</Text>}
      <View style={st.tools}>
        <Pill solid label={openLabel('home', s.lang())} ink={ink} onPress={() => openPage('home')} />
        {!!came.at && <Pill label={t('broughtOn')} ink={ink} onPress={() => void notifications.ask().then((yes) => { if (yes) setCame({ held: came.held }); else void Linking.openSettings(); }).catch(() => {})} />}
      </View>
    </Rise>
  );
  return (
    <Rise style={[st.card, fill, { gap: 12 }]}>
      <Text style={[st.h, { color: ink.ink }]}>{t('dataT')}</Text>
      {/* what the file holds in one sentence and the button right under it: the whole list stood between somebody and "Bring it in" */}
      <Text style={[st.body, { color: ink.ink }]}>{plan ? inShort(plan, { now: Date.now(), tz: deviceTz(), lang: s.lang() }) : t('dataP')}</Text>
      {busy
        ? <Text style={[st.body, { color: ink.ink }]}>{t('bringing')}</Text>
        : plan
        ? <View style={st.tools}><Pill solid label={t('bringIt')} ink={ink} onPress={() => void go()} /><Pill label={t('cancel')} ink={ink} onPress={() => { setPlan(null); setLines([]); }} />{!all && <Pill label={t('details')} ink={ink} onPress={() => setAll(true)} />}</View>
        : <View style={st.tools}><Pill solid label={t('choose')} ink={ink} onPress={() => void pick()} /><Pill label={t('skip')} ink={ink} onPress={onSkip} /></View>}
      {(all || !plan) && lines.map((l, i) => <Text key={i} style={[st.small, { color: ink.soft }]}>{l}</Text>)}
    </Rise>
  );
}

function Settings({ s, ink, fill, onClose, onKey, onMemory, onNew, say }: {
  s: Session; ink: Ink; fill: Fill; onClose: () => void; onKey: () => void; onMemory: () => void; onNew: () => void; say: (x: string) => void;
}) {
  const { chat, engine, t } = s;
  const insets = useSafeAreaInsets();
  const [, bump] = useReducer((x: number) => x + 1, 0);
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return; const id = setTimeout(() => setSure(false), 4000); return () => clearTimeout(id); }, [sure]);
  const y = useSharedValue(1);
  const closeRef = useRef(() => {});
  closeRef.current = () => { y.value = withSpring(1, { ...springs.sheet, overshootClamping: true }, (done) => { 'worklet'; if (done) scheduleOnRN(onClose); }); };
  const close = () => closeRef.current();
  const shadeTap = useShadeTap(() => y.value < 0.05, close);
  // the message field's keyboard would lie over it
  useEffect(() => { Keyboard.dismiss(); y.value = withSpring(0, springs.sheet); }, [y]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { closeRef.current(); return true; });
    return () => sub.remove();
  }, []);
  // its own height and the gap under it, measured: a taller one began half in sight and blinked away at the end
  const { height } = useWindowDimensions(), far = useSharedValue(height);
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: y.value * far.value }] }));
  const scrim = useAnimatedStyle(() => ({ opacity: 1 - y.value }));
  const sum = chat.summary();
  const n = sum.ratings.length;
  const today = dayKeyAt(Date.now(), deviceTz(), engine.all('settings')[0]?.dayStartHour ?? 0);
  const noteCount = engine.all('memory').filter((m) => memoryPeriod(m, today) !== 'ended').length;
  const checkInCount = dismissibleCheckIns(engine.allRecords(), Date.now()).length;
  const share = async () => {
    if (!n) return;
    const name = feedbackName();
    try {
      const f = new File(Paths.cache, name);
      if (f.exists) f.delete();
      f.create();
      await f.write(JSON.stringify(feedbackFile(sum.ratings), null, 1));
      await Sharing.shareAsync(f.uri, { mimeType: 'application/json', dialogTitle: name });
      chat.markSent(sum.ratings);
      say(t('exported', { n })); bump();
    } catch { /* the share sheet was closed or couldn't open: nothing was sent */ }
  };
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6,8,20,0.32)' }, scrim]}>
        <Pressable style={StyleSheet.absoluteFill} {...shadeTap} accessibilityLabel={t('close')} />
      </Animated.View>
      <Animated.View onLayout={(e) => { far.value = e.nativeEvent.layout.height + insets.bottom + 24; }} style={[{ position: 'absolute', left: 12, right: 12, bottom: insets.bottom + UNDER_SHEET }, panel]}>
        {/* Frosted fill surface (no extra live blur layer) to stay within the 120 Hz two-blur GPU budget */}
        <View style={[st.card, fill, { borderRadius: 30, padding: 22, gap: 18 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[st.h, { color: ink.ink, flex: 1 }]}>{t('settings')}</Text>
            <Press label={t('close')} onPress={close} style={[st.round, { backgroundColor: ink.track }]}><Icon name="close" color={ink.ink} /></Press>
          </View>
          <Row ink={ink} h={t('memoryH')} v={t('memoryS', { n: t(noteCount === 1 ? 'note1' : 'noteN', { n: noteCount }), c: t(checkInCount === 1 ? 'open1' : 'openN', { n: checkInCount }) })}>
            <Pill label={t('view')} ink={ink} onPress={onMemory} />
          </Row>
          <Row ink={ink} h={t('keyH')} v={s.hasKey() ? t('keySet') : t('keyNone')}><Pill label={t(s.hasKey() ? 'change' : 'add')} ink={ink} onPress={onKey} /></Row>
          <Row ink={ink} h={t('fbH')} v={n ? t('fbS', { n: n === 1 ? t('r1') : t('rN', { n }), d: sum.down, x: sum.unsent }) : t('fbNone')}>
            {n > 0 && <Pill label={t('send2')} ink={ink} onPress={() => void share()} />}
          </Row>
          <Row ink={ink} h={t('spendH')} v={t(sum.answers === 1 ? 'spend1' : 'spendS', { u: sum.usd.toFixed(2), n: sum.answers })} />
          {/* clearing the talk can't be undone, so it takes a second tap within a few seconds */}
          <Pill wide solid={sure} label={t(sure ? 'sure' : 'newChat')} ink={ink} onPress={() => {
            if (!sure) { setSure(true); return; }
            setSure(false);
            if (!chat.reset()) { say(t('waitFirst')); return; }
            onNew(); say(t('cleared')); close();
          }} />
        </View>
      </Animated.View>
    </View>
  );
}

function Row({ ink, h, v, children }: { ink: Ink; h: string; v?: string; children?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={[st.label, { color: ink.ink }]}>{h}</Text>
        {!!v && <Text style={[st.small, { color: ink.soft }]}>{v}</Text>}
      </View>
      {children}
    </View>
  );
}

/** `fill`: one that stands on the wallpaper itself, not on a card. Low on the screen the wallpaper is dark, and so were its words. */
/** Where an Undo button was, as tall as it. */
const Undone = ({ label, ink }: { label: string; ink: Ink }) => <View style={[st.pill, { paddingHorizontal: 8 }]}><Text style={[st.label, { color: ink.soft }]}>{label}</Text></View>;

function Pill({ label, ink, fill, onPress, solid, wide, off }: { label: string; ink: Ink; fill?: Fill; onPress: () => void; solid?: boolean; wide?: boolean; /** pale, and does nothing */ off?: boolean }) {
  // as many lines as it takes: what a button does is never cut short
  const word = <Dotted style={[st.label, { color: solid ? ink.buttonInk : ink.ink, textAlign: 'center' }]}>{label}</Dotted>;
  if (off) return <View style={[st.pill, { backgroundColor: ink.track, opacity: 0.35 }]}>{word}</View>;
  return (
    <Press label={label} onPress={onPress} style={[st.pill, { backgroundColor: solid ? ink.button : fill?.backgroundColor ?? ink.track }, wide && { alignSelf: 'stretch' }]}>{word}</Press>
  );
}

/** A short line just above the message field that fades in and out by itself. */
function Toast({ text, ink, bottom, onDone }: { text: string; ink: Ink; bottom: number; onDone: () => void }) {
  const o = useSharedValue(0);
  useEffect(() => {
    o.value = withSpring(1, springs.quick);
    const id = setTimeout(() => { o.value = withTiming(0, { duration: 200 }, (done) => { 'worklet'; if (done) scheduleOnRN(onDone); }); }, 2400);
    return () => clearTimeout(id);
  }, [o, onDone]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: (1 - o.value) * 8 }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', bottom, left: 24, right: 24, alignItems: 'center' }, anim]}>
      <View style={[st.toast, { backgroundColor: ink.button }]}><Text style={[st.label, { color: ink.buttonInk }]}>{text}</Text></View>
    </Animated.View>
  );
}

const st = StyleSheet.create({
  head: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.semibold, fontSize: 17, letterSpacing: -0.2 },
  meta: { fontFamily: F.regular, fontSize: 12.5, marginTop: 1 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, paddingHorizontal: 6, paddingVertical: 6 },
  above: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingTop: 10 },
  shot: { width: 72, height: 72, borderRadius: 18 },
  sentShot: { width: 230, height: 230, borderRadius: 18, borderBottomRightRadius: 5 },
  input: { flex: 1, minHeight: 44, maxHeight: 140, fontFamily: F.regular, fontSize: 16, lineHeight: 22, paddingTop: 11, paddingBottom: 11 },
  sendB: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 26, borderWidth: StyleSheet.hairlineWidth, padding: 18 },
  mine: { alignSelf: 'flex-end', maxWidth: '84%', borderRadius: 22, borderBottomRightRadius: 8, paddingHorizontal: 16, paddingVertical: 11 },
  later: { alignSelf: 'flex-end', marginTop: -6, marginRight: 6 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, paddingVertical: 14 },
  body: { fontFamily: F.regular, fontSize: 16, lineHeight: 23 },
  h: { fontFamily: F.semibold, fontSize: 19, letterSpacing: -0.3 },
  label: { fontFamily: F.medium, fontSize: 14.5 },
  small: { fontFamily: F.regular, fontSize: 13.5, lineHeight: 19 },
  did: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tick: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  chip: { fontFamily: F.medium, fontSize: 12, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 8 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  /** as wide as the answers together, with the arrow of the field's own button: it can't be taken for one of them */
  sendAll: { flexDirection: 'row', gap: 8, borderRadius: 22 },
  ways: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 },
  way: { minHeight: 44, paddingHorizontal: 4, justifyContent: 'center' },
  pill: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  field: { minHeight: 46, borderRadius: 16, paddingHorizontal: 14, fontFamily: F.regular, fontSize: 16 },
  toast: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20 },
});
