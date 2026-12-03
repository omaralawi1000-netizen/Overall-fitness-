// LAYOUT GUESSES, NOT A DESIGN. Three ways to arrange the home screen, as plain grey boxes with real content names:
// what sits where, what is big, where the thumb lands. No colour, type or style is decided here (docs/native-app.md,
// "Home layout guesses"). Omar picks by feel on his phone; the winner gets a real look later.
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Press } from '../ui/Press';
import type { HomeNumbers } from './numbers';

export const G = { page: '#E6E6E6', box: '#FFFFFF', boxDim: '#D6D6D6', ink: '#1A1A1A', soft: '#6B6B6B' };

const n = (v: number) => v.toLocaleString('en-GB');
const litres = (ml: number) => (ml / 1000).toLocaleString('en-GB', { maximumFractionDigits: 2 });

export interface LayoutProps { d: HomeNumbers; onAction: (what: string) => void }

function Box({ children, style, dim }: { children?: ReactNode; style?: StyleProp<ViewStyle>; dim?: boolean }) {
  return <View style={[s.box, dim && { backgroundColor: G.boxDim }, style]}>{children}</View>;
}
function Btn({ label, onAction, big, style }: { label: string; onAction: (w: string) => void; big?: boolean; style?: StyleProp<ViewStyle> }) {
  return (
    <Press label={label} onPress={() => onAction(label)} style={[s.btn, big && { height: 64, borderRadius: 32 }, style]}>
      <Text style={[s.btnText, big && { fontSize: 18 }]}>{label}</Text>
    </Press>
  );
}
function Stat({ value, label, big }: { value: string; label: string; big?: boolean }) {
  return (
    <View style={{ alignItems: big ? 'center' : 'flex-start' }}>
      <Text style={big ? s.hero : s.stat}>{value}</Text>
      <Text style={s.label}>{label}</Text>
    </View>
  );
}
function CoachDot() { return <View style={s.dot} accessibilityLabel="Coach" />; }
function AskBar({ onAction }: { onAction: (w: string) => void }) {
  return (
    <Press label="Ask the Coach" onPress={() => onAction('Ask the Coach')} style={s.ask}>
      <CoachDot /><Text style={s.askText}>Ask the Coach…</Text>
    </Press>
  );
}
function Workout({ d, onAction, tall }: LayoutProps & { tall?: boolean }) {
  const w = d.workout;
  return (
    <Box style={[{ padding: 20, gap: 6 }, tall && { flex: 1, justifyContent: 'flex-end' }]}>
      {tall && <Text style={[s.coachBig, { flex: 1 }]}>{d.coachLine}</Text>}
      <Text style={s.label}>{w ? 'Today’s workout' : d.sport ? 'Today' : 'Rest day'}</Text>
      <Text style={tall ? s.title : s.h}>{w?.name ?? d.sport ?? 'Nothing planned'}</Text>
      <Text style={s.small}>{w?.detail ?? (d.sport ? 'Sport day' : 'Recovery and food')}</Text>
      {w && <Btn label={`Start ${w.name}`} onAction={onAction} big={tall} style={{ marginTop: 14 }} />}
    </Box>
  );
}

/** A: one big number. Calm hero up top (the Oura and MacroFactor idea), the day's plan and the ask bar down by the thumb. */
export function LayoutA({ d, onAction }: LayoutProps) {
  return (
    <View style={s.fill}>
      <View style={s.top}><Text style={s.small}>{d.dateLine}</Text><CoachDot /></View>
      <View style={{ alignItems: 'center', marginTop: 40 }}>
        <Stat big value={n(d.kcalLeft)} label="kcal left today" />
        <Text style={[s.small, { textAlign: 'center', marginTop: 16, paddingHorizontal: 24 }]}>{d.coachLine}</Text>
        <View style={{ flexDirection: 'row', gap: 40, marginTop: 24 }}>
          <Stat value={`${n(d.protein)} / ${n(d.proteinGoal)} g`} label="protein" />
          <Stat value={`${litres(d.waterMl)} / ${litres(d.waterGoalMl)} l`} label="water" />
        </View>
      </View>
      <View style={{ flex: 1 }} />
      <Workout d={d} onAction={onAction} />
      <AskBar onAction={onAction} />
    </View>
  );
}

/** B: the next thing first. What to do now is the hero (the gap no big app fills); the numbers shrink to one strip. */
export function LayoutB({ d, onAction }: LayoutProps) {
  return (
    <View style={s.fill}>
      <View style={s.top}><Text style={s.small}>{d.dateLine}</Text><CoachDot /></View>
      <Box dim style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 16, marginTop: 12 }}>
        <Stat value={n(d.kcalLeft)} label="kcal left" />
        <Stat value={`${n(d.protein)} g`} label={`protein of ${d.proteinGoal}`} />
        <Stat value={`${litres(d.waterMl)} l`} label={`water of ${litres(d.waterGoalMl)}`} />
      </Box>
      <View style={{ height: 12 }} />
      <Workout d={d} onAction={onAction} tall />
      <AskBar onAction={onAction} />
    </View>
  );
}

/** C: thumb deck. A glance at the top, then the four things done most, as big tiles in the thumb's half of the screen. */
export function LayoutC({ d, onAction }: LayoutProps) {
  const tiles = [
    { label: 'Add food', sub: `${n(d.kcalLeft)} kcal left` },
    { label: 'Add water', sub: `${litres(d.waterMl)} of ${litres(d.waterGoalMl)} l` },
    { label: d.workout ? `Start ${d.workout.name}` : 'Log a workout', sub: d.workout?.detail ?? (d.sport ?? 'Rest day') },
    { label: 'Weigh in', sub: d.weightKg ? `last ${d.weightKg.toLocaleString('en-GB')} kg` : 'no weigh-in yet' },
  ];
  return (
    <View style={s.fill}>
      <View style={s.top}><Text style={s.small}>{d.dateLine}</Text><CoachDot /></View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 28 }}>
        <Stat big value={n(d.kcalLeft)} label="kcal left" />
        <View style={{ gap: 10 }}>
          <Stat value={`${n(d.protein)} / ${n(d.proteinGoal)} g`} label="protein" />
          <Stat value={`${litres(d.waterMl)} / ${litres(d.waterGoalMl)} l`} label="water" />
        </View>
      </View>
      <View style={{ flex: 1 }} />
      <Box dim style={{ padding: 14, marginBottom: 10 }}><Text style={s.small}>{d.coachLine}</Text></Box>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {tiles.map((t) => (
          <Press key={t.label} label={t.label} onPress={() => onAction(t.label)} style={s.tile}>
            <Text style={s.h}>{t.label}</Text>
            <Text style={s.small} numberOfLines={1}>{t.sub}</Text>
          </Press>
        ))}
      </View>
      <AskBar onAction={onAction} />
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, paddingHorizontal: 16, paddingBottom: 8 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', height: 32 },
  box: { backgroundColor: G.box, borderRadius: 24 },
  hero: { color: G.ink, fontSize: 88, fontWeight: '200', letterSpacing: -2, includeFontPadding: false },
  stat: { color: G.ink, fontSize: 20, fontWeight: '500' },
  title: { color: G.ink, fontSize: 64, fontWeight: '200', letterSpacing: -1 },
  coachBig: { color: G.ink, fontSize: 22, lineHeight: 30, fontWeight: '300' },
  h: { color: G.ink, fontSize: 18, fontWeight: '600' },
  label: { color: G.soft, fontSize: 12, letterSpacing: 0.6, textTransform: 'uppercase' },
  small: { color: G.soft, fontSize: 14, lineHeight: 20 },
  dot: { width: 14, height: 14, borderRadius: 7, backgroundColor: G.ink },
  btn: { height: 52, borderRadius: 26, backgroundColor: G.ink, alignItems: 'center', justifyContent: 'center' },
  btnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  ask: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 56, borderRadius: 28, backgroundColor: G.box, paddingHorizontal: 18, marginTop: 10 },
  askText: { color: G.soft, fontSize: 16 },
  tile: { width: '48.5%', height: 104, borderRadius: 24, backgroundColor: G.box, padding: 16, justifyContent: 'flex-end', gap: 2 },
});
