// What stands on the home, as the app itself says it. The page is a drawing: neither Android's screen reader nor the
// emulator's rehearsals can read it, so its words and buttons are repeated here, over the same places, with nothing to see.
// A tap goes through to the page. When the page can't run (`plain`) the same words are drawn, and the buttons work here.
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { HomeDay, Running } from '../../home/home';
import type { MomentKey, Press as Action } from '../../home/moments';
import { useNow } from '../screens/train/data';
import { clock, t } from '../screens/train/words';
import { Icon } from '../ui/Icon';
import { Press } from '../ui/Press';
import { HOME_GLASS, SIZE, type Tone } from '../ui/theme';
import { F } from './look';
import type { PageLayer } from './Places';

export type Pressed = Action;
/** The pill: 64 high, 12 above the bar. */
export const PILL = { height: 64, above: 12 };
const YOU = { en: 'You and settings', da: 'Dig og indstillinger' };
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

export function Spoken({ day, at, layer, plain, tone, line, onPress, onYou }: {
  day: HomeDay | null; at: number; layer: PageLayer; plain: boolean; tone: Tone; /** what was just done, said over the bar */ line: { id: string; text: string; button?: string } | null; onPress: (p: Pressed, at: MomentKey) => void; onYou: () => void;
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
  // the widgets lie over the moment, and are read instead of it
  if (layer && layer !== 'past') return <>{done}{[flat(`${day.week.t}. ${day.week.say[0] ?? day.week.none}`), ...Object.values(day.cards).map((c) => flat(`${c.t}. ${c.v} ${c.s}`))].map((x, i) => say(`w${i}`, x, box(14, top + 60 + i * 56, W - 28, 52)))}</>;
  const pill = m.pill, b = pill?.b;
  return (
    <>
      {say('date', day.date, box(24, top, W - 100, 34), s.small)}
      {say('say', m.say[0] ?? '', box(24, top + 35, W - 86, 58), s.say)}
      {say('num', flat(`${m.n} ${m.u} ${m.l}`), box(24, insets.top + 140, W - 48, H * 0.26), s.num)}
      {you}
      {done ? done : live && at === day.now ? <Live day={day} style={{ ...box(14, pillY, W - 28, PILL.height), justifyContent: 'center' }} plain={plain} ink={g.ink} onPress={() => onPress({ act: 'workout' }, m.key)} />
        : pill && say('pill', flat(`${pill.t1}. ${pill.t2}${pill.right ? `. ${pill.right}` : ''}`), box(28, pillY + 12, W - 140, 40))}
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
