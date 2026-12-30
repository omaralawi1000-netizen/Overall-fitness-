// The Health tab (docs/DESIGN.md 7 and 10): his watch's numbers for today, each a word until there is one. Only the
// shell for now: the section is built in its own thread (sleep, steps, heart, weight, and the evening pill).
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import type { Engine } from '../../../engine/engine';
import { fmtNum } from '../../../engine/units';
import { appEngine } from '../../data/db';
import { useWatchView } from '../../data/watch';
import { healthNumbers } from '../../home/numbers';
import { push, useNav } from '../../nav';
import { Card, Screen } from '../../ui/Screen';
import { TYPE, useLook } from '../../ui/theme';
import { BodyPage, noSteps } from '../plain/Body';
import { Rows } from '../plain/kit';
import { sleepSaid } from '../plain/Log';
import { L, lang } from '../plain/say';
import { WatchPage } from '../plain/Watch';

export function HealthScreen() {
  const look = useLook();
  const { tab } = useNav(), on = tab === 'health';
  const [e, setE] = useState<Engine | null>(null);
  const [n, bump] = useState(0);
  useEffect(() => { void appEngine().then(setE, () => {}); }, []);
  // it stays up behind the other tabs once opened: only while it shows does it count again
  useEffect(() => {
    if (!e || !on) return;
    bump((x) => x + 1);
    return e.subscribe(() => bump((x) => x + 1));
  }, [e, on]);
  // only his own numbers: before his data opens, or without a watch, each row says so in a word
  const h = useMemo(() => healthNumbers(e), [e, n]), { kept } = useWatchView(); // eslint-disable-line react-hooks/exhaustive-deps
  const rows: [string, string][] = [
    [L('Sleep last night', 'Søvn i nat'), sleepSaid(h?.lastNight ?? { state: 'missing' }).value],
    [L('Steps today', 'Skridt i dag'), h?.steps == null ? noSteps(!!kept.syncedAt) : fmtNum(h.steps, lang, 0)],
    // Samsung Health keeps it to itself (docs/health.md), so it only has a place when a watch has sent one today
    ...(h?.restHr == null ? [] : [[L('Resting heart rate', 'Hvilepuls'), `${h.restHr} bpm`] as [string, string]]),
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
