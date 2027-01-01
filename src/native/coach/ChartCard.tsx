// Verified inline chart for Coach answers (`a.show`): renders bars strictly from computed
// engine records (src/coach/chart-data.ts), never model-supplied numbers. Zero extra native deps.
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Chart } from '../../coach/coach';
import { buildChartData } from '../../coach/chart-data';
import type { Engine } from '../../engine/engine';
import { deviceTz } from '../../engine/time';
import { DATA, F, type Ink } from '../home/look';

// Memoised: the Coach screen re-renders on every keystroke in the message field, and this reads every record. The chart
// belongs to its answer, so it shows the data as it was when drawn, like the answer's own text.
export const ChartCard = memo(function ChartCard({
  kind, engine, lang, question, ink,
}: {
  kind: Chart; engine: Engine; lang: 'en' | 'da'; question?: string; ink: Ink;
}) {
  const data = buildChartData(kind, engine.allRecords(), { now: Date.now(), tz: deviceTz(), lang, question });
  if (!data) {
    return (
      <View style={[st.box, { borderColor: ink.track, backgroundColor: ink.track }]}>
        <Text style={[st.empty, { color: ink.soft }]}>
          {lang === 'da' ? 'Ikke nok registreret historik til en graf endnu.' : 'Not enough logged history for a chart yet.'}
        </Text>
      </View>
    );
  }
  const values = data.points.map((p) => p.value);
  const rawMax = Math.max(...values, data.target ?? 0);
  const rawMin = kind === 'weight-trend' || kind === 'lift-progress' ? Math.max(0, Math.min(...values) * 0.85) : 0;
  const span = Math.max(1, rawMax - rawMin);
  const accent = (kind === 'protein-days' ? DATA.protein : kind !== 'kcal-days' && kind !== 'weight-trend' ? DATA.train : DATA.water).fill;

  return (
    <View style={[st.box, { borderColor: ink.track }]}>
      <View style={st.head}>
        <Text style={[st.title, { color: ink.ink }]} numberOfLines={1}>{data.title}</Text>
        <Text style={[st.sub, { color: ink.soft }]} numberOfLines={1}>{data.subtitle}</Text>
      </View>
      <View style={st.bars}>
        {data.points.map((p, idx) => {
          const pct = p.value ? Math.max(12, Math.min(100, Math.round(((p.value - rawMin) / span) * 100))) : 0;
          const latest = idx === data.points.length - 1;
          return (
            <View key={`${p.label}-${idx}`} style={st.col}>
              <Text style={[st.val, { color: latest ? ink.ink : ink.soft }]} numberOfLines={1}>{p.detail}</Text>
              <View style={st.track}>
                <View style={[st.bar, { height: `${pct}%`, backgroundColor: accent, opacity: latest ? 1 : 0.55 }]} />
              </View>
              <Text style={[st.lbl, { color: ink.soft }]} numberOfLines={1}>{p.label}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
});

const st = StyleSheet.create({
  box: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 12 },
  head: { gap: 2 },
  title: { fontFamily: F.semibold, fontSize: 15, letterSpacing: -0.2 },
  sub: { fontFamily: F.regular, fontSize: 13 },
  empty: { fontFamily: F.regular, fontSize: 13.5 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 112 },
  col: { flex: 1, alignItems: 'center', gap: 4, height: '100%' },
  val: { fontFamily: F.medium, fontSize: 10.5, fontVariant: ['tabular-nums'] },
  track: { flex: 1, width: '100%', maxWidth: 28, justifyContent: 'flex-end', borderRadius: 6, overflow: 'hidden' },
  bar: { width: '100%', borderRadius: 6 },
  lbl: { fontFamily: F.regular, fontSize: 10.5, fontVariant: ['tabular-nums'] },
});
