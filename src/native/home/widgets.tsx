// The pieces the home's widgets are made of (6 Dec redesign). Everything that shows a number draws in as its widget
// rises into place (useArrived), tied to the scroll, so data arrives calmly with the finger instead of on a timer:
//   Roll: a number whose digits roll into place, the big ones first (his picks: "numbers have weight, they roll";
//         "a count-up whose big digits lock in first").
//   Level: a label, a value and a slim bar that fills.
//   WaterFill: the water widget is a glass of water: a liquid that rises to the day's share, moves gently and sloshes
//         when the page is scrolled ("water you can feel", his note on clip 16).
//   Trend: his weight as one smooth line that draws itself in (MacroFactor's trend curve, a still he liked).
//   WeekStrip: the week as seven marks: done, planned, a sport day, rest.
// Colour lives only in these marks, one colour per part of the day (look.ts DATA).
import { useEffect, useMemo, type ReactNode } from 'react';
import { Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle, useDerivedValue, useFrameCallback, useSharedValue, withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { Canvas, Circle, DashPathEffect, Group, LinearGradient, Path, Skia, rect, rrect, vec } from '@shopify/react-native-skia';
import { springs } from '../../motion/tokens';
import { Press } from '../ui/Press';
import { useArrived } from './frost';
import { DATA, F, type Ink, type Part, type Tone } from './look';
import type { DayMark } from './numbers';

const clamp01 = (v: number) => {
  'worklet';
  return v < 0 ? 0 : v > 1 ? 1 : v;
};
const easeOut = (v: number) => {
  'worklet';
  const c = clamp01(v);
  return 1 - (1 - c) * (1 - c) * (1 - c);
};

export const fmt = (v: number, digits = 0) => v.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** A widget's name in its own colour, with its one action as a small round glass button on the right. The row is 48
 * tall, so the button's whole touch fits inside it, and reaches 8 into the pane's padding above and below, so on the
 * page it takes 32. */
export function Header({ tone, part, label, action, color }: { tone: Tone; part: Part; label: string; action?: ReactNode; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 48, marginVertical: -8 }}>
      <Text style={{ color: color ?? DATA[part].on[tone], fontSize: 14, fontFamily: F.medium, letterSpacing: -0.1 }}>{label}</Text>
      {action}
    </View>
  );
}

/** A small round glass button holding a glyph: 38 across to the eye, 48 to the finger (theme.ts `touch`; at 34 it was
 * under the app's smallest touch, review of 6 Dec). Its right edge lines up with the pane's text. */
export function Chip({ ink, label, onPress, children }: { ink: Ink; label: string; onPress: () => void; children: ReactNode }) {
  return (
    <Press label={label} onPress={onPress} style={{ width: 48, height: 48, marginRight: -5, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: ink.chip, boxShadow: ink.chipEdge, alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </View>
    </Press>
  );
}

/** Drawn, not typed, so they sit exactly in the middle of their button. */
export function PlusGlyph({ color, size = 14 }: { color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: (size - 1.75) / 2, height: 1.75, borderRadius: 1, backgroundColor: color }} />
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: (size - 1.75) / 2, width: 1.75, borderRadius: 1, backgroundColor: color }} />
    </View>
  );
}
export function PlayGlyph({ color }: { color: string }) {
  return <View style={{ width: 0, height: 0, marginLeft: 3, borderTopWidth: 6, borderBottomWidth: 6, borderLeftWidth: 10, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: color }} />;
}

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

/**
 * A number whose digits roll into place as its widget arrives, the big digits first, and roll again (only the ones
 * that change) when the number changes. Thin Geist, tabular, so the columns line up.
 */
export function Roll({ text, size, color, style }: { text: string; size: number; color: string; style?: StyleProp<TextStyle> }) {
  const arrived = useArrived();
  const lh = Math.round(size * 1.1);
  const base: StyleProp<TextStyle> = [{ color, fontSize: size, lineHeight: lh, height: lh, fontFamily: F.thin, fontVariant: ['tabular-nums'], includeFontPadding: false }, style];
  const chars = text.split('');
  const digits = chars.filter((c) => c >= '0' && c <= '9').length;
  let order = -1;
  return (
    <View style={{ flexDirection: 'row', height: lh }} accessible accessibilityLabel={text}>
      {chars.map((c, i) => {
        const key = chars.length - i; // counted from the right, so the ones stay the same column when the number grows
        if (c < '0' || c > '9') return <Text key={`s${key}`} style={[base, { marginHorizontal: -size * 0.02 }]}>{c}</Text>;
        order += 1;
        return <Digit key={`d${key}`} d={Number(c)} at={digits > 1 ? order / (digits - 1) : 0} lh={lh} size={size} style={base} arrived={arrived} />;
      })}
    </View>
  );
}

function Digit({ d, at, lh, size, style, arrived }: { d: number; at: number; lh: number; size: number; style: StyleProp<TextStyle>; arrived: SharedValue<number> | null }) {
  const t = useSharedValue(d);
  useEffect(() => { t.value = withSpring(d, springs.calm); }, [d, t]);
  const roll = useAnimatedStyle(() => {
    const from = 0.2 + at * 0.22;
    const a = arrived ? easeOut((arrived.value - from) / 0.5) : 1;
    return { transform: [{ translateY: -lh * t.value * a }] };
  });
  return (
    <View style={{ height: lh, overflow: 'hidden', marginHorizontal: -size * 0.02 }}>
      <Animated.View style={roll}>
        {DIGITS.map((n) => <Text key={n} style={style}>{n}</Text>)}
      </Animated.View>
    </View>
  );
}

/** A label and value over a slim bar that fills as its widget arrives. */
export function Level({ ink, part, label, value, goal, unit, digits = 0 }: { ink: Ink; part: Part; label: string; value: number; goal: number | null; unit: string; digits?: number }) {
  // no goal set: the amount alone and an empty track, never a made-up target
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Text style={{ color: ink.ink, fontSize: 13, fontFamily: F.medium }}>{label}</Text>
        <Text style={{ color: ink.soft, fontSize: 13, fontFamily: F.regular, fontVariant: ['tabular-nums'] }}>
          {fmt(value, digits)}{goal != null ? <Text style={{ color: ink.faint }}> / {fmt(goal, digits)}{unit}</Text> : unit}
        </Text>
      </View>
      <Bar ink={ink} part={part} share={goal ? value / goal : 0} />
    </View>
  );
}

/** A slim bar in the part's colour that fills to `share` as its widget arrives. */
export function Bar({ ink, part, share, thick = 5 }: { ink: Ink; part: Part; share: number; thick?: number }) {
  const arrived = useArrived();
  const fill = useAnimatedStyle(() => ({ transform: [{ scaleX: arrived ? easeOut((arrived.value - 0.35) / 0.65) : 1 }] }));
  const w = Math.min(1, Math.max(0, share)) * 100;
  return (
    <View style={{ height: thick, borderRadius: thick / 2, backgroundColor: ink.track, overflow: 'hidden' }}>
      <Animated.View style={[{ width: `${w}%`, height: thick, borderRadius: thick / 2, backgroundColor: DATA[part].fill, transformOrigin: 'left center' }, fill]} />
    </View>
  );
}

/** How high the water stands in its widget (0 to 1 of the height) for a share of the day's goal: a thin film when
 * nothing is drunk yet, never quite to the brim. */
export const waterLevel = (share: number) => 0.07 + 0.83 * Math.min(1, Math.max(0, share));

/**
 * The water widget's liquid, drawn behind its text. It rises to the day's share as the widget arrives and on every new
 * glass (a soft spring), its surface moves slowly, and it sloshes when the page is scrolled and calms down after. It
 * only animates while `live` (the widgets are up), so it costs nothing in the calm view.
 */
export function WaterFill({ share, w, h, radius, y, live }: { share: number; w: number; h: number; radius: number; y: SharedValue<number>; live: boolean }) {
  const arrived = useArrived();
  const level = useSharedValue(share);
  useEffect(() => { level.value = withSpring(share, springs.calm); }, [share, level]);
  const phase = useSharedValue(0);
  const slosh = useSharedValue(0);
  const lastY = useSharedValue(0);
  const tick = useFrameCallback((f) => {
    const dt = Math.min(48, f.timeSincePreviousFrame ?? 16);
    phase.value = (phase.value + dt * 0.0017) % (Math.PI * 40); // both waves repeat after 40π, so the wrap is seamless
    const dy = y.value - lastY.value;
    lastY.value = y.value;
    slosh.value = Math.min(9, slosh.value * Math.pow(0.93, dt / 16.7) + Math.abs(dy) * 0.05);
  }, false);
  useEffect(() => { lastY.value = y.value; tick.setActive(live); }, [live, tick, lastY, y]);

  // One worklet draws the three shapes (the wave behind, the water, its lit surface). It reads every shared value it
  // uses directly, so Reanimated redraws it whenever one of them moves (a value read only inside a helper would not
  // be seen).
  const shapes = useDerivedValue(() => {
    const a = arrived ? easeOut((arrived.value - 0.25) / 0.75) : 1;
    const top = h * (1 - (0.07 + 0.83 * clamp01(level.value)) * a);
    const amp = 2.2 + slosh.value;
    const ph = phase.value;
    const back = Skia.PathBuilder.Make().moveTo(0, h).lineTo(0, top);
    const front = Skia.PathBuilder.Make().moveTo(0, h).lineTo(0, top + 3);
    const rim = Skia.PathBuilder.Make().moveTo(0, top + 3);
    for (let x = 0; x <= w + 6; x += 6) {
      const u = (x / w) * Math.PI * 2;
      const yb = top + amp * 0.8 * (Math.sin(u * 1.1 + ph + 2.4) + 0.45 * Math.sin(u * 2.3 - ph * 1.35 + 2.4));
      const yf = top + 3 + amp * (Math.sin(u * 1.1 + ph) + 0.45 * Math.sin(u * 2.3 - ph * 1.35));
      back.lineTo(x, yb);
      front.lineTo(x, yf);
      rim.lineTo(x, yf);
    }
    back.lineTo(w + 6, h).close();
    front.lineTo(w + 6, h).close();
    return { back: back.build(), front: front.build(), rim: rim.build() };
  });
  const back = useDerivedValue(() => shapes.value.back);
  const front = useDerivedValue(() => shapes.value.front);
  const rim = useDerivedValue(() => shapes.value.rim);
  return (
    <Canvas pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }}>
      <Group clip={rrect(rect(0, 0, w, h), radius, radius)}>
        <Path path={back} color="rgba(120,180,255,0.38)" />
        <Path path={front}>
          <LinearGradient start={vec(0, h * 0.15)} end={vec(0, h)} colors={['rgba(110,175,255,0.92)', 'rgba(36,104,226,0.96)']} />
        </Path>
        <Path path={rim} style="stroke" strokeWidth={1.4} color="rgba(255,255,255,0.55)" />
      </Group>
    </Canvas>
  );
}

/** Smooth curve through the points (Catmull-Rom as cubic Béziers). */
function smooth(pts: { x: number; y: number }[], close?: { bottom: number }) {
  const b = Skia.PathBuilder.Make();
  b.moveTo(pts[0].x, pts[0].y);
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    b.cubicTo(p1.x + (p2.x - p0.x) / 6, p1.y + (p2.y - p0.y) / 6, p2.x - (p3.x - p1.x) / 6, p2.y - (p3.y - p1.y) / 6, p2.x, p2.y);
  }
  if (close) {
    b.lineTo(pts[pts.length - 1].x, close.bottom);
    b.lineTo(pts[0].x, close.bottom);
    b.close();
  }
  return b.build();
}

/** His weight as one smooth line that draws itself in as the widget arrives, ending on a dot for today. With fewer
 * than two weigh-ins it is a faint dotted line where the trend will be. */
export function Trend({ ink, tone, weights, w, h }: { ink: Ink; tone: Tone; weights: number[]; w: number; h: number }) {
  const arrived = useArrived();
  const color = DATA.body.fill;
  const shape = useMemo(() => {
    if (weights.length < 2) return null;
    const lo = Math.min(...weights);
    const hi = Math.max(...weights);
    const span = Math.max(1.2, hi - lo);
    const mid = (lo + hi) / 2;
    const pad = 7;
    const pts = weights.map((kg, i) => ({
      x: pad + (i / (weights.length - 1)) * (w - pad * 2),
      y: pad + (1 - ((kg - mid) / span + 0.5)) * (h - pad * 2),
    }));
    return { line: smooth(pts), area: smooth(pts, { bottom: h }), end: pts[pts.length - 1] };
  }, [weights, w, h]);
  const drawn = useDerivedValue(() => (arrived ? easeOut((arrived.value - 0.3) / 0.7) : 1));
  const dot = useDerivedValue(() => clamp01((drawn.value - 0.85) / 0.15));
  const area = useDerivedValue(() => drawn.value * 0.9);
  if (!shape) {
    const flat = Skia.PathBuilder.Make().moveTo(4, h * 0.62).lineTo(w - 4, h * 0.62).build();
    return (
      <Canvas pointerEvents="none" style={{ width: w, height: h }}>
        <Path path={flat} style="stroke" strokeWidth={2} strokeCap="round" color={ink.faint}>
          <DashPathEffect intervals={[0.1, 7]} />
        </Path>
      </Canvas>
    );
  }
  return (
    <Canvas pointerEvents="none" style={{ width: w, height: h }}>
      <Path path={shape.area} opacity={area}>
        <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={[tone === 'light' ? 'rgba(138,123,255,0.26)' : 'rgba(170,158,255,0.30)', 'rgba(138,123,255,0)']} />
      </Path>
      <Path path={shape.line} style="stroke" strokeWidth={2.4} strokeCap="round" strokeJoin="round" start={0} end={drawn}>
        <LinearGradient start={vec(0, 0)} end={vec(w, 0)} colors={['rgba(138,123,255,0.30)', color]} />
      </Path>
      <Group opacity={dot}>
        <Circle cx={shape.end.x} cy={shape.end.y} r={8} color="rgba(138,123,255,0.22)" />
        <Circle cx={shape.end.x} cy={shape.end.y} r={4} color={color} />
      </Group>
    </Canvas>
  );
}

/** The week in seven marks under its day letters; today's mark is ringed. */
export function WeekStrip({ ink, tone, week, style }: { ink: Ink; tone: Tone; week: DayMark[]; style?: StyleProp<ViewStyle> }) {
  const arrived = useArrived();
  return (
    <View style={[{ flexDirection: 'row', justifyContent: 'space-between' }, style]}>
      {week.map((d, i) => <Mark key={i} ink={ink} tone={tone} d={d} i={i} arrived={arrived} />)}
    </View>
  );
}

function Mark({ ink, tone, d, i, arrived }: { ink: Ink; tone: Tone; d: DayMark; i: number; arrived: SharedValue<number> | null }) {
  const c = DATA.train.fill;
  const pop = useAnimatedStyle(() => {
    const a = arrived ? easeOut((arrived.value - 0.3 - i * 0.05) / 0.4) : 1;
    return { opacity: a, transform: [{ scale: 0.4 + 0.6 * a }] };
  });
  const dot: ViewStyle =
    d.state === 'done' ? { backgroundColor: c } :
    d.state === 'planned' ? { borderWidth: 1.5, borderColor: c } :
    d.state === 'sport' ? { borderWidth: 1.5, borderColor: DATA.water.fill } :
    { backgroundColor: ink.track };
  return (
    <View style={{ alignItems: 'center', gap: 5, width: 14 }}>
      <Text style={{ fontSize: 10, fontFamily: d.today ? F.semibold : F.medium, color: d.today ? ink.ink : ink.faint }}>{d.letter}</Text>
      <View style={{ width: 14, height: 14, borderRadius: 7, alignItems: 'center', justifyContent: 'center', borderWidth: d.today ? 1 : 0, borderColor: d.today ? (tone === 'light' ? 'rgba(14,21,40,0.35)' : 'rgba(255,255,255,0.45)') : 'transparent' }}>
        <Animated.View style={[{ width: 8, height: 8, borderRadius: 4 }, dot, pop]} />
      </View>
    </View>
  );
}
