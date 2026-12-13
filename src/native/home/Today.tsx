// The cleaner home, to flip against the four widgets on his phone (6 Dec: "some information, but also I want to keep
// it clean"). One glass card for the day: three numbers side by side, each over its slim bar, then two quiet rows,
// today's training with the week, and his weight with its line. Made of the same pieces as the widgets (widgets.tsx),
// so the two read as one family and only the amount on screen changes. Not approved until he says so.
import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Press } from '../ui/Press';
import { DATA, F, SIZE, type Ink, type Part, type Tone } from './look';
import { HEALTH_GOALS, type HomeNumbers } from './numbers';
import { Pane } from './Pane';
import { Bar, Roll, Trend, WeekStrip, fmt } from './widgets';

const litres = (ml: number) => (ml / 1000).toLocaleString('en-GB', { maximumFractionDigits: 2 });

/** The line under today's training, in both versions of the home. */
export const trainingLine = (d: HomeNumbers) =>
  d.trainingNow ? 'Under way' : d.trainedToday ? 'Done today' : d.workout ? d.workout.detail.split(' · ')[0] : d.sport ? 'No gym today' : 'Recovery day';
/** Hours and minutes, as "7 h 24". */
export const hm = (min: number) => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`;
/** Hours and minutes for a big number, as "7:24" (with an "h" after it). */
export const clock = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
/** Before his watch has synced anything. */
export const NO_WATCH = 'Connect your watch for sleep, steps and heart';

/** The line under his weight, in both versions of the home. */
export const weightLine = (d: HomeNumbers) =>
  d.weightKg == null ? 'Before breakfast is best' : d.weighedToday ? 'Weighed in today' : 'Last weigh-in';

/**
 * The food headline, in both versions of the home. A day with nothing logged is unknown, not zero eaten, and a target he
 * never set is not made up (src/home/numbers.ts).
 */
export const kcalHeadline = (d: HomeNumbers) =>
  d.foodEntriesToday === 0 && d.kcalGoal != null ? { n: d.kcalGoal, unit: 'kcal target' }
    : d.kcalLeft != null ? { n: Math.abs(d.kcalLeft), unit: d.kcalLeft < 0 ? 'kcal over' : 'kcal left' }
    : { n: d.kcalLogged, unit: 'kcal logged' };

export function Today({ ink, tone, d, width, onAct }: {
  ink: Ink; tone: Tone; d: HomeNumbers; width: number; onAct: (what: string) => void;
}) {
  const kcal = kcalHeadline(d);
  const share = (v: number, goal: number | null) => (goal ? v / goal : 0);
  const side = Math.min(150, (width - SIZE.side * 2 - SIZE.pad * 2) * 0.48);
  const start = d.workout && !d.trainedToday;
  const h = d.health;
  return (
    <Pane ink={ink} pad={0}>
      <View style={{ flexDirection: 'row', gap: 16, paddingHorizontal: SIZE.pad, paddingTop: SIZE.pad, paddingBottom: 18 }}>
        <Stat ink={ink} tone={tone} part="food" label="Food" value={fmt(kcal.n)} sub={kcal.unit}
          share={share(d.kcalLogged, d.kcalGoal)} grow={1.25} onPress={() => onAct('Log food')} />
        <Stat ink={ink} tone={tone} part="protein" label="Protein" value={fmt(d.protein)} unit="g" sub={d.proteinGoal ? `of ${fmt(d.proteinGoal)} g` : 'today'}
          share={share(d.protein, d.proteinGoal)} onPress={() => onAct('Log food')} />
        <Stat ink={ink} tone={tone} part="water" label="Water" value={litres(d.waterMl)} unit="L" sub={d.waterGoalMl ? `of ${litres(d.waterGoalMl)} L` : 'drunk today'}
          share={share(d.waterMl, d.waterGoalMl)} onPress={() => onAct('Add water')} />
      </View>
      <Rule ink={ink} />
      <Row ink={ink} part="train" title={d.trainingNow ?? d.workout?.name ?? d.sport ?? (d.trainedToday ? 'Training' : 'Rest')} sub={trainingLine(d)}
        label={d.trainingNow ? 'Resume the workout' : start ? `Start ${d.workout?.name}` : 'Open training'} onPress={() => onAct(d.trainingNow ? 'Resume' : start ? 'Start' : 'Train')}>
        <WeekStrip ink={ink} tone={tone} week={d.week} style={{ width: side }} />
      </Row>
      <Rule ink={ink} />
      <Row ink={ink} part="body" title={d.weightKg != null ? `${fmt(d.weightKg, 1)} kg` : 'Weigh in'} sub={weightLine(d)}
        label="Weigh in" onPress={() => onAct('Weigh in')}>
        <Trend ink={ink} tone={tone} weights={d.weights} w={side} h={36} />
      </Row>
      <Rule ink={ink} />
      <Row ink={ink} part="health" title={h.sleepMin != null ? `Slept ${hm(h.sleepMin)}` : 'Health'}
        sub={h.restHr != null ? `Resting heart ${h.restHr} bpm` : h.sleepMin == null && h.steps == null ? NO_WATCH : 'From your watch'}
        label="Health">
        {h.steps != null && (
          <View style={{ width: side, gap: 7 }}>
            <Text style={{ color: ink.soft, fontSize: 13, fontFamily: F.regular, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
              {fmt(h.steps)}<Text style={{ color: ink.faint }}> steps</Text>
            </Text>
            <Bar ink={ink} part="health" share={h.steps / HEALTH_GOALS.steps} thick={4} />
          </View>
        )}
      </Row>
    </Pane>
  );
}

/** One number: its name (in its part's colour, or plain), the number rolling in, a line under it and its bar (an empty
 * space the bar's height where a number has no goal, so a row of them lines up). */
export function Stat({ ink, tone, part, label, value, unit, sub, share, plain = false, grow = 1, onPress }: {
  ink: Ink; tone: Tone; part: Part; label: string; value: string; unit?: string; sub: string; share?: number; plain?: boolean; grow?: number; onPress?: () => void;
}) {
  return (
    <Tap label={`${label}: ${value}${unit ? ` ${unit}` : ''} ${sub}`} onPress={onPress} style={{ flex: grow, gap: 2 }}>
      <Text style={{ color: plain ? ink.soft : DATA[part].on[tone], fontSize: 13, fontFamily: F.medium, letterSpacing: -0.1 }}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', marginTop: 2 }}>
        <Roll text={value} size={32} color={ink.ink} />
        {unit && <Text style={{ color: ink.soft, fontSize: 14, fontFamily: F.regular, marginLeft: 3, marginBottom: 1 }}>{unit}</Text>}
      </View>
      <Text numberOfLines={1} style={{ color: ink.soft, fontSize: 12.5, lineHeight: 16, fontFamily: F.regular, marginBottom: 10 }}>{sub}</Text>
      {share != null ? <Bar ink={ink} part={part} share={share} thick={4} /> : <View style={{ height: 4 }} />}
    </Tap>
  );
}

/** A button where there's something to do, and plain words where there isn't (the Health numbers, until the Health
 * section exists): nothing on the home answers a tap with "not built yet" (review, 6 Dec). */
function Tap({ label, onPress, style, children }: { label: string; onPress?: () => void; style: StyleProp<ViewStyle>; children: ReactNode }) {
  return onPress
    ? <Press label={label} onPress={onPress} style={style}>{children}</Press>
    : <View accessible accessibilityLabel={label} style={style}>{children}</View>;
}

/** A quiet row: a coloured dot, a title and a line under it, and something drawn on the right. */
function Row({ ink, part, title, sub, label, onPress, children }: {
  ink: Ink; part: Part; title: string; sub: string; label: string; onPress?: () => void; children: ReactNode;
}) {
  return (
    <Tap label={label} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: SIZE.pad, paddingVertical: 14 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: DATA[part].fill }} />
          <Text numberOfLines={1} style={{ color: ink.ink, fontSize: 17, fontFamily: F.medium, letterSpacing: -0.3, flexShrink: 1 }}>{title}</Text>
        </View>
        <Text numberOfLines={1} style={{ color: ink.soft, fontSize: 13, lineHeight: 17, fontFamily: F.regular, paddingLeft: 15 }}>{sub}</Text>
      </View>
      {children}
    </Tap>
  );
}

function Rule({ ink }: { ink: Ink }) {
  return <View style={{ height: StyleSheet.hairlineWidth * 2, marginHorizontal: SIZE.pad, backgroundColor: ink.track }} />;
}
