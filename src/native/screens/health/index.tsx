// The Health tab (docs/DESIGN.md 7 and 10): his watch's numbers for today, each a word until there is one. Only the
// shell for now: the section is built in its own thread (sleep, steps, heart, weight, and the evening pill).
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import type { Engine } from '../../../engine/engine';
import { appEngine } from '../../data/db';
import { homeNumbers } from '../../home/numbers';
import { push } from '../../nav';
import { Card, Screen } from '../../ui/Screen';
import { TYPE, useLook } from '../../ui/theme';
import { BodyPage } from '../plain/Body';
import { Rows } from '../plain/kit';
import { L } from '../plain/say';
import { WatchPage } from '../plain/Watch';

const hm = (min: number) => `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`;

export function HealthScreen() {
  const look = useLook();
  const [e, setE] = useState<Engine | null>(null);
  const [, bump] = useState(0);
  useEffect(() => {
    let off = () => {};
    let alive = true;
    void appEngine().then((eng) => { if (!alive) return; setE(eng); off = eng.subscribe(() => bump((x) => x + 1)); }, () => {});
    return () => { alive = false; off(); };
  }, []);
  // only his own numbers: before his data opens, or without a watch, each row says so in a word
  const d = homeNumbers(e);
  const h = d.real ? d.health : { sleepMin: null, steps: null, restHr: null };
  const rows: [string, string][] = [
    ['Sleep last night', h.sleepMin == null ? 'Not synced yet' : hm(h.sleepMin)],
    ['Steps today', h.steps == null ? 'Not synced yet' : h.steps.toLocaleString('en-GB')],
    ['Resting heart rate', h.restHr == null ? 'Not synced yet' : `${h.restHr} bpm`],
  ];
  return (
    <Screen title="Health">
      <Card pad={0}>
        {rows.map(([k, v], i) => (
          <View key={k} style={{ minHeight: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, borderTopWidth: i ? 1 : 0, borderTopColor: look.tone === 'light' ? 'rgba(13,26,44,0.08)' : 'rgba(255,255,255,0.10)' }}>
            <Text style={[TYPE.body, { color: look.ink.ink, flex: 1 }]}>{k}</Text>
            <Text style={[TYPE.body, { color: look.ink.soft, fontVariant: ['tabular-nums'] }]}>{v}</Text>
          </View>
        ))}
      </Card>
      <Rows items={[{ key: 'body', label: L('Sleep and recovery', 'Søvn og restitution'), onPress: () => push(() => <BodyPage />) },
        { key: 'watch', label: L('Watch', 'Ur'), onPress: () => push(() => <WatchPage />) }]} />
    </Screen>
  );
}
