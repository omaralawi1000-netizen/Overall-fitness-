// A short sheet of choices (an exercise's or a set's), with room above them for facts (last time, best).
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Press } from '../../ui/Press';
import { F, R, useC, useStyles, type Pal } from './look';
import { TrainSheet } from './TrainSheet';

export interface Choice { label: string; onPress: () => void; tone?: 'stop'; off?: boolean }

export function Menu({ open, title, sub, children, choices, onClose }: {
  open: boolean; title: string; sub?: string; children?: ReactNode; choices: Choice[]; onClose: () => void;
}) {
  const C = useC();
  const s = useStyles(mk, C);
  return (
    <TrainSheet visible={open} onClose={onClose}>
      <View style={s.wrap}>
        <Text style={s.title} numberOfLines={2}>{title}</Text>
        {!!sub && <Text style={s.sub}>{sub}</Text>}
        {children}
        <View style={s.list}>
          {choices.filter((c) => !c.off).map((c, i) => (
            <Press on="fixed" key={c.label} label={c.label} onPress={c.onPress} style={[s.item, i > 0 && s.line]}>
              <Text style={[s.itemText, c.tone === 'stop' && { color: C.stop }]}>{c.label}</Text>
            </Press>
          ))}
        </View>
      </View>
    </TrainSheet>
  );
}

const mk = (C: Pal) => StyleSheet.create({
  wrap: { paddingHorizontal: 20, paddingTop: 4 },
  title: { fontFamily: F.semibold, fontSize: 20, color: C.ink, letterSpacing: -0.2 },
  sub: { fontFamily: F.regular, fontSize: 14, color: C.soft, marginTop: 4 },
  list: { marginTop: 14, borderRadius: R.row, backgroundColor: C.well, overflow: 'hidden' },
  item: { height: 54, justifyContent: 'center', paddingHorizontal: 16 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  itemText: { fontFamily: F.medium, fontSize: 16, color: C.ink },
});
