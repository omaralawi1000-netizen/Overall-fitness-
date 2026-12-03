// The home-layout guesses on the phone, switchable from a row of pills at the top. "Lab" is the earlier placeholder
// (glass sheet, data check, backups). Switching uses the calm spring and the enter token (from 0.97 and 0), so the
// change itself is also a first feel of the motion foundation.
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Engine } from '../../engine/engine';
import { enter, springs } from '../../motion/tokens';
import { appEngine } from '../data/db';
import { Press } from '../ui/Press';
import { G, LayoutA, LayoutB, LayoutC } from './Layouts';
import { homeNumbers } from './numbers';

const TABS = [
  { key: 'A', name: 'Guess A · one big number' },
  { key: 'B', name: 'Guess B · the next thing first' },
  { key: 'C', name: 'Guess C · thumb deck' },
  { key: 'Lab', name: 'Lab · sheet, data, backups' },
] as const;
type Key = (typeof TABS)[number]['key'];

export function Home({ lab }: { lab: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Key>('A');
  const [e, setE] = useState<Engine | null>(null);
  const [, bump] = useState(0);
  const [said, setSaid] = useState('');
  useEffect(() => {
    let off = () => {};
    void appEngine().then((eng) => { setE(eng); off = eng.subscribe(() => bump((x) => x + 1)); });
    return () => off();
  }, []);
  const d = homeNumbers(e);
  const onAction = (what: string) => setSaid(`"${what}" is not built yet: this is a layout guess.`);
  const name = TABS.find((t) => t.key === tab)!.name;

  return (
    <View style={{ flex: 1, backgroundColor: G.page }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 16, gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {TABS.map((t) => (
            <Press key={t.key} label={t.name} onPress={() => { setTab(t.key); setSaid(''); }} style={[st.pill, t.key === tab && st.pillOn]}>
              <Text style={[st.pillText, t.key === tab && { color: '#FFFFFF' }]}>{t.key}</Text>
            </Press>
          ))}
        </View>
        <Text style={st.note}>{name}{tab !== 'Lab' ? ` · ${d.real ? 'your numbers' : 'example numbers'} · not a design` : ''}</Text>
        {!!said && <Text style={st.note}>{said}</Text>}
      </View>
      <Enter key={tab}>
        {tab === 'Lab' ? lab : (
          <View style={{ flex: 1, paddingTop: 8, paddingBottom: insets.bottom }}>
            {tab === 'A' ? <LayoutA d={d} onAction={onAction} /> : tab === 'B' ? <LayoutB d={d} onAction={onAction} /> : <LayoutC d={d} onAction={onAction} />}
          </View>
        )}
      </Enter>
    </View>
  );
}

function Enter({ children }: { children: ReactNode }) {
  const p = useSharedValue(0);
  useEffect(() => { p.value = withSpring(1, springs.calm); }, [p]);
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ scale: enter.scale + (1 - enter.scale) * p.value }] }));
  return <Animated.View style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}

const st = StyleSheet.create({
  pill: { height: 40, minWidth: 52, paddingHorizontal: 16, borderRadius: 20, backgroundColor: G.boxDim, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: G.ink },
  pillText: { color: G.ink, fontSize: 15, fontWeight: '600' },
  note: { color: G.soft, fontSize: 12 },
});
