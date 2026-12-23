// The number pad for one set, sized for sweaty thumbs: the field you're changing as one big rolling number, a strip
// under it you drag sideways to step it (each step a detent you feel, and a flick carries on the way a scroll would),
// − and + for one step, and digits to type it. Not done yet: "Log set" ticks it with these numbers, and closing the
// pad keeps them as the plan for that set. Done: "Save" changes what was logged.
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import type { LogType, SetDone } from '../../../engine/model';
import { displayToKg, kgToDisplay, type WeightUnit } from '../../../engine/units';

/** The pad's own text: a plain decimal with a point and no thousands grouping, so "1.005" km stays 1.005 km. */
const plain = (n: number, dp: number) => String(Math.round(n * 10 ** dp) / 10 ** dp);
const padNum = (text: string): number | undefined => {
  const x = text.trim().replace(',', '.');
  return /^\d*\.?\d+$|^\d+\.$/.test(x) ? Number(x) : undefined;
};
import { projection } from '../../../motion/physics';
import { Press } from '../../ui/Press';
import { haptic } from '../../ui/haptics';
import { TYPE } from '../../ui/theme';
import { F, M, NUM, R, useC, useStyles, type Pal } from './look';
import { Rolling } from './Rolling';
import { TrainSheet } from './TrainSheet';
import { t, type Lang } from './words';

type Field = 'kg' | 'reps' | 'durationSec' | 'distanceM';
export type Values = Omit<SetDone, 'at'>;

const fieldsFor = (lt: LogType): Field[] => (lt === 'duration' ? ['durationSec'] : lt === 'distance' ? ['distanceM', 'durationSec'] : lt === 'bodyweightReps' ? ['reps', 'kg'] : ['kg', 'reps']);
const STEP_PX = 16;
/** the ruler reaches this far past each side, enough for a drag's wrap and the longest flick */
const RULER_PAD = 25 * STEP_PX;
const RULER_MARKS = 90;

export interface PadTarget { title: string; sub: string; logType: LogType; values: Values; done: boolean }

export function Pad({ target, lang, unit, onClose, onSave, onLog, closeRef }: {
  target: PadTarget | null; lang: Lang; unit: WeightUnit;
  /** set to the pad's own close, so the phone's Back keeps the typed numbers the way a drag down does */
  closeRef?: { current: (() => void) | null };
  /** closed without logging: keep these numbers (as the plan, or the logged set's new numbers) */
  onClose: (v: Values | null) => void;
  onSave: (v: Values) => void;
  onLog: (v: Values) => void;
}) {
  const C = useC();
  const s = useStyles(mk, C);
  const [shown, setShown] = useState<PadTarget | null>(target);
  useEffect(() => { if (target) setShown(target); }, [target]);
  const fields = useMemo(() => (shown ? fieldsFor(shown.logType) : []), [shown]);
  const [field, setField] = useState<Field>('kg');
  const [text, setText] = useState<Record<Field, string>>({ kg: '', reps: '', durationSec: '', distanceM: '' });
  const fresh = useRef(true); // the first digit typed replaces the number
  const dirty = useRef(false);

  useEffect(() => {
    if (!target) return;
    const v = target.values;
    setText({
      kg: v.kg === undefined ? '' : plain(kgToDisplay(v.kg, unit), 2),
      reps: v.reps === undefined ? '' : String(v.reps),
      durationSec: v.durationSec === undefined ? '' : String(v.durationSec),
      distanceM: v.distanceM === undefined ? '' : plain(v.distanceM / 1000, 3),
    });
    setField(fieldsFor(target.logType)[0]);
    fresh.current = true;
    dirty.current = false;
  }, [target, unit]);

  const step = (f: Field) => (f === 'kg' ? (unit === 'lb' ? 5 : 2.5) : f === 'reps' ? 1 : f === 'durationSec' ? 5 : 0.1);
  const values = (): Values => {
    // a field this exercise has is always in the answer, cleared ones as undefined, so clearing the added weight on a
    // pull-up really takes it away instead of the old number coming back
    const out: Values = {};
    const kg = padNum(text.kg), reps = padNum(text.reps), d = padNum(text.durationSec), km = padNum(text.distanceM);
    if (fields.includes('kg')) out.kg = kg === undefined ? undefined : Math.round(displayToKg(kg, unit) * 1000) / 1000;
    if (fields.includes('reps')) out.reps = reps === undefined ? undefined : Math.round(reps);
    if (fields.includes('durationSec')) out.durationSec = d === undefined ? undefined : Math.round(d);
    if (fields.includes('distanceM')) out.distanceM = km === undefined ? undefined : Math.round(km * 1000);
    return out;
  };
  const nudge = (f: Field, by: number) => {
    setText((x) => {
      const cur = padNum(x[f]) ?? 0;
      const st = step(f);
      const next = Math.max(0, Math.round((cur + by * st) / st) * st);
      return { ...x, [f]: plain(next, f === 'kg' ? 2 : f === 'distanceM' ? 3 : 0) };
    });
    fresh.current = false;
    dirty.current = true;
  };
  const key = (k: string) => {
    haptic.select();
    dirty.current = true;
    setText((x) => {
      let cur = fresh.current ? '' : x[field];
      fresh.current = false;
      if (k === '⌫') cur = cur.slice(0, -1);
      else if (k === '.') { if ((field === 'kg' || field === 'distanceM') && !cur.includes('.')) cur = (cur || '0') + '.'; }
      else if (cur.replace('.', '').length < 5) cur = cur === '0' ? k : cur + k;
      return { ...x, [field]: cur };
    });
  };

  // drag sideways on the number to step it
  // the gesture runs on the UI thread and calls back here: read the field and text through refs, never stale
  const base = useRef(0);
  const live = useRef({ field, text });
  live.current = { field, text };
  // a flick's carry steps the number one mark at a time as the ruler glides, slowing like it (ease-out over the spring's
  // time), instead of jumping; a new touch stops it where it is
  const carry = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stopCarry = () => { carry.current.forEach(clearTimeout); carry.current = []; };
  useEffect(() => stopCarry, []);
  const begin = () => { stopCarry(); base.current = padNum(live.current.text[live.current.field]) ?? 0; };
  const scrubTo = (steps: number) => {
    const f = live.current.field;
    const st = step(f);
    const next = Math.max(0, Math.round((base.current + steps * st) / st) * st);
    setText((x) => ({ ...x, [f]: plain(next, f === 'kg' ? 2 : f === 'distanceM' ? 3 : 0) }));
    fresh.current = false;
    dirty.current = true;
    haptic.select();
  };
  const carryOn = (from: number, extra: number) => {
    const n = Math.abs(extra), dir = Math.sign(extra), ms = 380;
    for (let i = 1; i <= n; i++) {
      const t = ms * (1 - Math.cbrt(1 - i / n)); // when an ease-out reaches step i of n
      carry.current.push(setTimeout(() => scrubTo(from + dir * i), t));
    }
  };
  const last = useSharedValue(0);
  const rulerStart = useSharedValue(0);
  const nudgeX = useSharedValue(0);
  // the ruler under the number slides with the finger, one mark per step; it repeats every 5 marks, so it wraps
  const rulerX = useSharedValue(0);
  const scrub = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-14, 14],
    onActivate: () => { 'worklet'; last.value = 0; cancelAnimation(rulerX); rulerStart.value = rulerX.value; scheduleOnRN(begin); },
    onUpdate: (e) => {
      'worklet';
      nudgeX.value = Math.max(-14, Math.min(14, e.translationX * 0.12));
      rulerX.value = (rulerStart.value + e.translationX) % (5 * STEP_PX);
      const s = Math.round(e.translationX / STEP_PX);
      if (s !== last.value) { last.value = s; scheduleOnRN(scrubTo, s); }
    },
    onDeactivate: (e) => {
      'worklet';
      // a flick carries on, the way a list would after the finger leaves (capped so one flick can't run away)
      const extra = Math.max(-12, Math.min(12, Math.round(projection(e.velocityX) / STEP_PX / 3)));
      if (extra) { scheduleOnRN(carryOn, last.value, extra); last.value += extra; }
      nudgeX.value = withSpring(0, M.quick);
      // settle on a mark, carried on by the flick's extra steps
      rulerX.value = withSpring(Math.round(rulerX.value / STEP_PX) * STEP_PX + extra * STEP_PX, { ...M.calm, velocity: e.velocityX });
    },
  });
  const lean = useAnimatedStyle(() => ({ transform: [{ translateX: nudgeX.value }] }));
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: rulerX.value }] }));

  // typed with a point inside; shown with the language's decimal mark (62,5 in Danish), like the list
  const shownNum = (x: string) => (lang === 'da' ? x.replace('.', ',') : x);
  const unitOf = (f: Field) => (f === 'kg' ? unit : f === 'reps' ? t(lang, 'reps') : f === 'durationSec' ? t(lang, 'sec') : t(lang, 'km'));
  const labelOf = (f: Field) => (f === 'kg' && shown?.logType === 'assisted' ? (lang === 'da' ? 'hjælp' : 'assist') : unitOf(f));
  const close = () => onClose(dirty.current ? values() : null);
  if (closeRef) closeRef.current = target ? close : null;

  return (
    <TrainSheet visible={!!target} onClose={close}>
      {shown && (
        <View style={s.wrap}>
          <Text style={s.title} numberOfLines={1}>{shown.title}</Text>
          <Text style={s.sub}>{shown.sub}</Text>
          <View style={s.fields}>
            {fields.map((f) => (
              <Press on="fixed" key={f} label={labelOf(f)} onPress={() => { setField(f); fresh.current = true; }} style={[s.field, f === field && s.fieldOn]}>
                <Text style={[s.fieldVal, NUM, f === field && { color: C.goText }]}>{shownNum(text[f]) || '–'}</Text>
                <Text style={s.fieldUnit}>{labelOf(f)}</Text>
              </Press>
            ))}
          </View>
          <GestureDetector gesture={scrub}>
            <View style={s.scrub} accessibilityHint={lang === 'da' ? 'Træk til siden for at ændre' : 'Drag sideways to change'}>
              <Press on="fixed" label="−" onPress={() => nudge(field, -1)} style={s.step}><Text style={s.stepText}>−</Text></Press>
              <Animated.View style={[s.big, lean]}>
                <Rolling text={shownNum(text[field]) || '0'} style={s.bigText} />
                <Text style={s.bigUnit}>{labelOf(field)}</Text>
              </Animated.View>
              <Press on="fixed" label="+" onPress={() => nudge(field, 1)} style={s.step}><Text style={s.stepText}>+</Text></Press>
            </View>
          </GestureDetector>
          <View style={s.ruler}>
            <Animated.View style={[s.ticks, slide]}>
              {Array.from({ length: RULER_MARKS }, (_, i) => <View key={i} style={s.tickCell}><View style={[s.tickMark, i % 5 === 0 && s.tickMajor]} /></View>)}
            </Animated.View>
          </View>
          <View style={s.keys}>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'].map((k) => (
              <Press on="fixed" key={k} label={k === '⌫' ? (lang === 'da' ? 'Slet' : 'Delete') : k} onPress={() => key(k)} style={s.key}>
                <Text style={[s.keyText, k === '.' && !(field === 'kg' || field === 'distanceM') && { opacity: 0.25 }]}>{k === '.' ? (lang === 'da' ? ',' : '.') : k}</Text>
              </Press>
            ))}
          </View>
          <Press on="fixed" label={shown.done ? t(lang, 'save') : t(lang, 'set')} onPress={() => (shown.done ? onSave(values()) : onLog(values()))} style={s.primary}>
            <Text style={s.primaryText}>{t(lang, shown.done ? 'save' : 'logSet')}</Text>
          </Press>
        </View>
      )}
    </TrainSheet>
  );
}

const mk = (C: Pal) => StyleSheet.create({
  wrap: { paddingHorizontal: 20 },
  title: { fontFamily: F.semibold, fontSize: 18, color: C.ink, textAlign: 'center' },
  sub: { fontFamily: F.regular, fontSize: 13, color: C.soft, textAlign: 'center', marginTop: 2 },
  fields: { flexDirection: 'row', gap: 10, justifyContent: 'center', marginTop: 14 },
  field: { minWidth: 104, paddingVertical: 10, paddingHorizontal: 14, borderRadius: R.row, backgroundColor: C.well, alignItems: 'center' },
  fieldOn: { backgroundColor: C.goSoft },
  fieldVal: { fontFamily: F.semibold, fontSize: 20, color: C.ink },
  fieldUnit: { fontFamily: F.regular, fontSize: 12, color: C.soft, marginTop: 1 },
  scrub: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, height: 84 },
  step: { width: 56, height: 56, borderRadius: 28, backgroundColor: C.well, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontFamily: F.medium, fontSize: 28, color: C.ink, marginTop: -2 },
  big: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  bigText: { ...TYPE.number, fontSize: 64, color: C.ink, letterSpacing: -1.5 },
  bigUnit: { fontFamily: F.medium, fontSize: 16, color: C.soft },
  ruler: { marginHorizontal: 64, height: 10, marginBottom: 10, overflow: 'hidden' },
  // mark 25 (a long one) sits under the middle of the number
  ticks: { position: 'absolute', top: 0, bottom: 0, left: '50%', marginLeft: -(RULER_PAD + STEP_PX / 2), flexDirection: 'row' },
  tickCell: { width: STEP_PX, height: 10, alignItems: 'center', justifyContent: 'flex-end' },
  tickMark: { width: 1.5, height: 5, borderRadius: 1, backgroundColor: C.line },
  tickMajor: { height: 10, backgroundColor: C.grab },
  keys: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  key: { width: '31.5%', height: 54, borderRadius: R.row, backgroundColor: C.well, alignItems: 'center', justifyContent: 'center' },
  keyText: { fontFamily: F.medium, fontSize: 24, color: C.ink },
  primary: { marginTop: 14, height: 56, borderRadius: R.pill, backgroundColor: C.go, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: F.semibold, fontSize: 17, color: C.goInk },
});
