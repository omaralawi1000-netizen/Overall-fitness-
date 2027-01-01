// What stands on the home, as the app itself says it. The page is a drawing: neither Android's screen reader nor the
// emulator's rehearsals can read it, so its words and buttons are repeated here, over the same places, with nothing to see.
// A tap goes through to the page. When the page can't run (`plain`) the same words are drawn, and the buttons work here.
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type AccessibilityActionEvent, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { HomeDay, Running } from '../../home/home';
import type { MomentKey, Press as Action } from '../../home/moments';
import { useNow } from '../screens/train/data';
import { clock, t } from '../screens/train/words';
import { Icon } from '../ui/Icon';
import { Press } from '../ui/Press';
import { HOME_GLASS, SIZE, type Tone } from '../ui/theme';
import { F } from './look';
import type { Read } from '../modules/aven-home';
import type { PageLayer } from './Places';

export type Pressed = Action;
/** The pill: 64 high, 12 above the bar. */
export const PILL = { height: 64, above: 12 };
const WORDS = { close: { en: 'Close', da: 'Luk' }, add: { en: 'Add', da: 'Tilføj' }, remove: { en: 'Remove', da: 'Fjern' }, erase: { en: 'Delete', da: 'Slet' }, more: { en: 'Opens its page', da: 'Åbner siden' }, up: { en: 'Shows your widgets', da: 'Viser dine widgets' }, widgets: { en: 'Your widgets', da: 'Dine widgets' } };
const YOU = { en: 'You and settings', da: 'Dig og indstillinger' };
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
/** The week's widget is its figures, and what is read is the same: "17 done this week" was said of a picture with two (OnePlus, 27 Dec). */
const weekSaid = ({ week, lang }: HomeDay) => week.rows.map((r) => `${r.day && `${r.day}: `}${r.name}${r.state === 'done' ? (lang === 'da' ? ', klaret' : ', done') : ''}`).join('. ') || week.none;

export function Spoken({ day, at, layer, plain, tone, line, then, read, onAct, onPress, onYou, onLine }: {
  day: HomeDay | null; at: number; layer: PageLayer; plain: boolean; tone: Tone; /** what was just done, said over the bar */ line: { id: string; text: string; button?: string } | null; /** the sentences that stand right after the first */ then: string;
  /** what the new home says of itself (modules/aven-home): the old one has nothing to say */ read?: Read[]; onAct: (id: string, by: number) => void; onPress: (p: Pressed, at: MomentKey) => void; onYou: () => void; /** the sentence is the Coach's: what is behind it */ onLine?: () => void;
}) {
  const insets = useSafeAreaInsets(), { width: W, height: H } = useWindowDimensions();
  const g = HOME_GLASS[tone], lang = day?.lang ?? 'en', m = day?.moments[at], live = day?.running;
  const barY = H - insets.bottom - SIZE.tabGap - SIZE.tabBar, pillY = barY - PILL.above - PILL.height, top = insets.top + 20;
  const box = (x: number, y: number, w: number, h: number): ViewStyle => ({ position: 'absolute', left: x, top: y, width: w, height: h });
  // something said, and drawn when the page can't
  const say = (key: string, label: string, style: ViewStyle, text?: object) => (label ? (
    <View key={key} accessible accessibilityLabel={label} collapsable={false} pointerEvents="none" style={style}>{plain && <Text style={[s.text, { color: g.ink }, text]}>{label}</Text>}</View>
  ) : null);
  const button = (key: string, label: string, style: ViewStyle, act: () => void, face: ReactNode) => (plain
    ? <Press key={key} on="fixed" label={label} onPress={act} style={style}>{face}</Press>
    : <View key={key} accessible accessibilityRole="button" accessibilityLabel={label} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={act} collapsable={false} pointerEvents="none" style={style} />);
  const you = button('you', YOU[lang], { ...box(W - 62, insets.top + 13, 48, 48), alignItems: 'center', justifyContent: 'center' }, onYou, <Icon name="you" color={g.ink} size={25} />);
  if (!day || !m) return you;
  const done = line && (
    <>
      <View key={line.id} accessible accessibilityLabel={line.text} accessibilityLiveRegion="polite" collapsable={false} pointerEvents="none" style={box(28, pillY + 12, W - 140, 40)} />
      {line.button && button('undo', line.button, box(W - 106, pillY + 8, 84, 48), () => onPress({ act: 'undo', id: line.id }, m.key), null)}
    </>
  );
  // the new home says itself what lies over the moment: each thing in its own place, chosen by a finger of its own
  const act = (r: Read) => ({ nativeEvent: { actionName: a } }: AccessibilityActionEvent) => onAct(r.id, a === 'increment' ? 1 : a === 'decrement' ? -1 : 0);
  if (read && layer && layer !== 'past') return <>{layer === 'widgets' && done}{read.map((r, i) => {
    const word = r.kind in WORDS ? WORDS[r.kind as keyof typeof WORDS][lang] : '', wheel = r.kind === 'wheel', text = r.kind === 'text', y = Math.min(Math.max(r.at[1], insets.top), H - 48);
    return <View key={r.id} accessible accessibilityLabel={flat(`${word} ${r.say}`)} accessibilityRole={text ? 'text' : wheel ? 'adjustable' : 'button'} accessibilityValue={wheel ? { text: r.now } : undefined} accessibilityState={r.on ? { selected: true } : undefined} accessibilityLiveRegion={i === 0 && text ? 'polite' : 'none'}
      accessibilityActions={text ? [] : wheel ? [{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }] : [{ name: 'activate' }]} onAccessibilityAction={act(r)} collapsable={false} pointerEvents="none" style={box(r.at[0], y, r.at[2], r.at[3])} />;
  })}</>;
  // the widgets lie over the moment, and are read instead of it
  if (layer && layer !== 'past') return <>{done}{[flat(`${day.week.t}. ${weekSaid(day)}`), ...Object.values(day.cards).map((c) => flat(`${c.t}. ${c.v} ${c.s}`))].map((x, i) => say(`w${i}`, x, box(14, top + 60 + i * 56, W - 28, 52)))}</>;
  const pill = m.pill, b = pill?.b, number = flat(`${m.n.replace(/^(\d+):0?(\d+)$/, (_, h: string, min: string) => `${h} ${lang === 'da' ? 't' : 'h'} ${min}`)} ${m.u} ${m.l}`), under = pill && flat(`${pill.t1}. ${pill.t2}${pill.right ? `. ${pill.right}` : ''}`), pillAt = box(28, pillY + 12, W - 140, 40);
  return (
    <>
      {say('date', day.date, box(24, top, W - 100, 34), s.small)}
      {onLine && m.say[0] ? button('say', flat(`${m.say[0]} ${then}`), box(24, top + 35, W - 86, then ? 85 : 58), onLine, <Text style={[s.text, { color: g.ink }, s.say]}>{m.say[0]}</Text>)
        : say('say', m.say[0] ?? '', box(24, top + 35, W - 86, 58), s.say)}
      {read && !plain
        ? <View key="num" accessible accessibilityRole="adjustable" accessibilityLabel={number} accessibilityHint={read.some((r) => r.id === 'number') ? WORDS.more[lang] : undefined} accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]} collapsable={false} pointerEvents="none" style={box(24, insets.top + 140, W - 48, H * 0.26)}
            onAccessibilityAction={({ nativeEvent: { actionName: a } }) => onAct(a === 'increment' ? 'later' : a === 'decrement' ? 'sooner' : 'number', 0)} />
        : say('num', number, box(24, insets.top + 140, W - 48, H * 0.26), s.num)}
      {you}
      {done ? done : live && at === day.now ? <Live day={day} style={{ ...box(14, pillY, W - 28, PILL.height), justifyContent: 'center' }} plain={plain} ink={g.ink} onPress={() => onPress({ act: 'workout' }, m.key)} />
        : !under && read && !plain ? <View key="up" accessible accessibilityRole="button" accessibilityLabel={WORDS.widgets[lang]} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => onAct('up', 0)} collapsable={false} pointerEvents="none" style={pillAt} />
        : under && (read && !plain ? <View key="pill" accessible accessibilityRole="button" accessibilityLabel={under} accessibilityHint={WORDS.up[lang]} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => onAct('up', 0)} collapsable={false} pointerEvents="none" style={pillAt} /> : say('pill', under, pillAt))}
      {!done && !live && b && button('go', b.text, { ...box(W - 105, pillY + 7, 84, 50), borderRadius: 25, backgroundColor: plain ? g.button : undefined, alignItems: 'center', justifyContent: 'center' }, () => onPress(b, m.key), <Text style={[s.text, { color: g.buttonInk }]}>{b.text}</Text>)}
    </>
  );
}

/** The open workout in the pill. */
function Live({ day, style, plain, ink, onPress }: { day: HomeDay; style: ViewStyle; plain: boolean; ink: string; onPress: () => void }) {
  const r = day.running!, label = t(day.lang, 'open');
  if (plain) return <Press on="fixed" label={label} onPress={onPress} style={style}><Ticking r={r} ink={ink} /></Press>;
  return <View accessible accessibilityRole="button" accessibilityLabel={label} accessibilityHint={flat(`${r.name}. ${r.sets}`)} accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={onPress} collapsable={false} pointerEvents="none" style={style} />;
}
function Ticking({ r, ink }: { r: Running; ink: string }) {
  const now = useNow(1000);
  return <Text style={[s.text, { color: ink }]}>{`${r.name}  ${clock(r.stands ?? now - r.from)}`}</Text>;
}

const s = StyleSheet.create({
  text: { fontFamily: F.medium, fontSize: 16 },
  small: { fontSize: 14 },
  say: { fontSize: 23, lineHeight: 28, letterSpacing: -0.4 },
  num: { fontFamily: F.thin, fontSize: 64, lineHeight: 72 },
});
