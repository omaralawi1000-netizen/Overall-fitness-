// The parts the plain pages are made of. These pages are here so every piece of the app's logic can be tried on a phone
// before its own screen is designed: ordinary rows, chips and boxes in the look the app has today (ui/theme.ts). They
// hold no logic and no look of their own, so each page can be thrown away the day its real screen goes in
// (docs/native-app.md, "Plain pages").
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dimensions, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewProps } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import type { ActionInput } from '../../../engine/engine';
import type { LogCtx } from '../../../engine/log';
import type { Op } from '../../../engine/plan';
import { addDays, dayKeyAt, deviceTz } from '../../../engine/time';
import { settingsIn } from '../../../engine/log';
import { appEngine, takeBack } from '../../data/db';
import { notSaved } from '../../../engine/notSaved';
import { oneByOne } from '../../../engine/oneByOne';
import { noteProblem } from '../../data/problems';
import { nextSheet, openSheet, SAME_TAP_MS, toast } from '../../nav';
import { Icon } from '../../ui/Icon';
import { SheetHeader } from '../../ui/ModalSheet';
import { Press } from '../../ui/Press';
import { Card } from '../../ui/Screen';
import { Dotted } from '../../ui/Dotted';
import { SIZE, TYPE, useLook } from '../../ui/theme';
import { dayText, L, lang, whyText } from './say';
import { Scrolls } from '../../ui/scroll';

// ── saving ───────────────────────────────────────────────

/** Says that something is saved, and how it is taken back. */
export type Say = (id: string, text: string, undo: () => void) => void;
type Answer = { ok: false; why: string } | { ok: true; action: ActionInput } | { ok: true; type: string; label: string; ops: Op[] };
/** The records at the tap, for the engine's by-hand functions. */
export async function now(): Promise<LogCtx & { today: string }> {
  const e = await appEngine(), records = e.allRecords(), at = Date.now(), tz = deviceTz();
  return { records, now: at, tz, lang, today: dayKeyAt(at, tz, settingsIn(records)?.dayStartHour ?? 0) };
}
/**
 * One change: worked out from the records as they are at the tap, saved as one action, with Undo in the app's note.
 * Gives back why not, as a sentence for the sheet, or null once it really is saved: a sheet whose save fails stays open
 * with what was typed in it (GPT, 22 Dec). after: the note waits so long, in ms, for something that still closes;
 * note: a screen that says it in a place of its own.
 */
export async function save(make: (c: LogCtx & { today: string }) => Answer | ActionInput, after = 0, note: Say = (id, text, undo) => toast(text, undo, L('Undo', 'Fortryd'), { key: id })): Promise<string | null> {
  const e = await appEngine(), r = make(await now());
  if ('ok' in r && !r.ok) return whyText(r.why);
  const a: ActionInput = !('ok' in r) ? r : 'action' in r ? r.action : { type: r.type, label: r.label, ops: r.ops };
  const { id, result } = e.run({ ...a, source: 'tap' });
  const done = await result.catch((err: unknown) => { noteProblem('saving', err); return null; });
  if (done?.status === 'failed') noteProblem('saving', done.error);
  if (!done || done.status === 'failed') return notSaved(lang, done?.error);
  if (done.status === 'conflict') return L('It changed while you had it open. Close this and open it again.', 'Den blev ændret imens. Luk, og åbn den igen.');
  const say = () => note(id, a.label, () => takeBack(e, id));
  if (done.status === 'saved') { if (after) setTimeout(say, after); else say(); }
  return null;
}
/** The same from a button on a page: what can't be done is said in the note. A second tap does nothing until the first is saved; something else (`what`) waits its turn. */
const inTurn = oneByOne();
export function saveOrSay(make: Parameters<typeof save>[0], after?: number, note?: Say, what = '') {
  inTurn(what, () => save(make, after, note).then((why) => { if (why) toast(why); }, (err: unknown) => { noteProblem('saving', err); toast(whyText('')); }));
}

// ── pieces of a page ─────────────────────────────────────

export function Note({ children }: { children: ReactNode }) {
  const look = useLook();
  const style = [TYPE.small, { color: look.ink.soft, marginHorizontal: 6 }];
  return typeof children === 'string' ? <Dotted style={style}>{children}</Dotted> : <Text style={style}>{children}</Text>;
}
export function Body({ children }: { children: ReactNode }) {
  const look = useLook();
  return <Text style={[TYPE.body, { color: look.ink.ink }]}>{children}</Text>;
}

export interface RowItem { key: string; label: string; sub?: string; value?: string; onPress?: () => void; danger?: boolean; on?: boolean; /** turned on and off by the tap itself */ toggle?: boolean }
/** A card of rows. One that can be tapped has an arrow, a tick when it is chosen (`on`), or a switch (`toggle`). */
export function Rows({ items, empty }: { items: RowItem[]; empty?: string }) {
  const look = useLook(), ink = look.ink;
  if (!items.length) return empty ? <Note>{empty}</Note> : null;
  return (
    <Card pad={0}>
      {items.map((r, i) => {
        const inner = (
          <>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPE.body, { color: r.danger ? look.danger : ink.ink }]}>{r.label}</Text>
              {r.sub ? <Dotted style={[TYPE.small, { color: ink.soft }]}>{r.sub}</Dotted> : null}
            </View>
            {r.value ? <Text style={[TYPE.body, styles.value, { color: ink.soft }]}>{r.value}</Text> : null}
            {r.toggle !== undefined ? <Switch on={r.toggle} /> : r.on !== undefined ? <Text style={[TYPE.body, { color: ink.ink, width: 18 }]}>{r.on ? '✓' : ''}</Text> : r.onPress && !r.danger ? <Icon name="back" color={ink.soft} size={18} flip /> : null}
          </>
        );
        const style = [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: ink.track }];
        return r.onPress
          ? <Press key={r.key} checked={r.toggle} label={[r.label, r.sub, r.toggle === undefined ? r.value : r.toggle ? L('On', 'Til') : L('Off', 'Fra')].filter(Boolean).join(', ')} onPress={r.onPress} style={style}>{inner}</Press>
          : <View key={r.key} style={style}>{inner}</View>;
      })}
    </Card>
  );
}
/** Drawn only: the row it stands in is what is tapped. */
function Switch({ on }: { on: boolean }) {
  const { ink } = useLook(), at = useSharedValue(on ? 1 : 0);
  useEffect(() => { at.value = withTiming(on ? 1 : 0, { duration: 180, easing: Easing.out(Easing.cubic) }); }, [on, at]);
  const full = useAnimatedStyle(() => ({ opacity: at.value })), knob = useAnimatedStyle(() => ({ transform: [{ translateX: at.value * 20 }] })), lit = useAnimatedStyle(() => ({ opacity: at.value }));
  return (
    <View style={[styles.track, { backgroundColor: ink.track }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink.button, borderRadius: 14 }, full]} />
      <Animated.View style={[styles.knob, { backgroundColor: ink.soft }, knob]}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: ink.buttonInk, borderRadius: 11 }, lit]} />
      </Animated.View>
    </View>
  );
}
export function Button({ label, onPress, quiet }: { label: string; onPress: () => void; quiet?: boolean }) {
  const { ink } = useLook();
  return (
    <Press label={label} onPress={onPress} style={[styles.button, { backgroundColor: quiet ? ink.track : ink.button }]}>
      <Text style={[TYPE.title, { color: quiet ? ink.ink : ink.buttonInk }]}>{label}</Text>
    </Press>
  );
}
export function Chips<T extends string | number>({ options, value, onChange }: { options: [T, string][]; value: T | undefined; onChange: (v: T) => void }) {
  const { ink } = useLook();
  return (
    <View style={styles.chips}>
      {options.map(([v, label]) => (
        <Press key={String(v)} label={label} onPress={() => onChange(v)} style={[styles.chip, { backgroundColor: v === value ? ink.button : ink.track }]}>
          <Text style={[TYPE.label, { color: v === value ? ink.buttonInk : ink.ink }]}>{label}</Text>
        </Press>
      ))}
    </View>
  );
}
/** ‹ a day or a week › */
export function Stepper({ text, onBack, onNext }: { text: string; onBack?: () => void; onNext?: () => void }) {
  const { ink } = useLook();
  const arrow = (label: string, go: (() => void) | undefined, flip: boolean) => (go
    ? <Press label={label} onPress={go} style={[styles.arrow, { backgroundColor: ink.track }]}><Icon name="back" color={ink.ink} size={20} flip={flip} /></Press>
    : <View style={styles.arrow} />);
  return (
    <View style={styles.stepper}>
      {arrow(L('Earlier', 'Tidligere'), onBack, false)}
      <Text style={[TYPE.title, { color: ink.ink, flex: 1, textAlign: 'center' }]}>{text}</Text>
      {arrow(L('Later', 'Senere'), onNext, true)}
    </View>
  );
}

// ── a sheet to fill in, and a sheet to choose from ───────

type Values = Record<string, string>;
export type FieldSpec = { key: string; label: string; hint?: string; value?: string } & (
  | { kind: 'number' | 'text' | 'time'; /** stands beside the field before it: hours and minutes are one line */ beside?: boolean }
  | { kind: 'choice'; options: [string, string][]; /** choosing the chosen one again takes it away */ optional?: boolean }
  | { kind: 'day'; today: string; min?: string; max?: string });

/** A number or two and the day: the sheet is as tall as they are, and opens with the keyboard on the first (Weight filled the
 *  whole screen for one field; OnePlus, 25 Dec). A long list to choose from, more of them, or a phone with no room for it all over the keyboard, takes the height. */
const inLines = (fields: FieldSpec[]) => fields.reduce<FieldSpec[][]>((all, f) => { if ('beside' in f && f.beside && all.length) all.at(-1)!.push(f); else all.push([f]); return all; }, []);
const typed = (f: FieldSpec) => f.kind !== 'day' && f.kind !== 'choice';
const isShort = ({ fields, more = [], note }: { fields: FieldSpec[]; more?: unknown[]; note?: string }) => inLines(fields).length <= 3 && more.length <= 2 && fields.every((f) => f.kind !== 'choice' || f.options.length <= 3) && fields.some(typed)
  && 150 + inLines(fields).length * 84 + more.length * 56 + (note ? 60 : 0) < Dimensions.get('window').height - 360;

/** A form in a sheet. Everything is text until it is saved; `save` gives back why not, or null. */
export function openForm(o: {
  title: string; note?: string; fields: FieldSpec[]; button?: string;
  save: (v: Values) => Promise<string | null> | string | null;
  more?: { label: string; danger?: boolean; onPress: () => Promise<string | null> | string | null }[];
}) {
  openSheet((close) => <Form {...o} close={close} />, { tall: !isShort(o) });
}
function Form({ title, note, fields, button, save: onSave, more, close }: Parameters<typeof openForm>[0] & { close: () => void }) {
  const look = useLook(), ink = look.ink;
  const [v, setV] = useState<Values>(() => Object.fromEntries(fields.map((f) => [f.key, f.value ?? (f.kind === 'day' ? f.today : '')])));
  const [why, setWhy] = useState('');
  const short = isShort({ fields, more, note }), first = short ? fields.find(typed)?.key : undefined;
  // from the tap until it is known not to be saved: a second tap, also one while the sheet slides away, never saves twice
  const busy = useRef(false);
  const set = (k: string) => (s: string) => setV((x) => ({ ...x, [k]: s }));
  const act = async (f: () => Promise<string | null> | string | null) => {
    if (busy.current) return;
    busy.current = true;
    let no: string | null;
    try { no = await f(); } catch (err) { noteProblem('saving', err); no = whyText(''); }
    if (no) { setWhy(no); busy.current = false; } else close();
  };
  return (
    <View style={short ? { flexShrink: 1 } : { flex: 1 }}>
      <SheetHeader title={title} onClose={close} />
      <Scrolls>{(moves) => <Fields {...moves} short={short}>
        {note ? <Note>{note}</Note> : null}
        {inLines(fields).map((line) => <View key={line[0].key} style={{ flexDirection: 'row', gap: 12 }}>{line.map((f) => (
          <View key={f.key} style={{ flex: 1, gap: 6 }}>
            <Text style={[TYPE.label, { color: ink.soft }]}>{f.label}</Text>
            {f.kind === 'choice' ? <Chips options={f.options} value={v[f.key]} onChange={(x) => set(f.key)(f.optional && x === v[f.key] ? '' : x)} />
              : f.kind === 'day' ? <Stepper text={dayText(v[f.key], f.today)}
                onBack={!f.min || v[f.key] > f.min ? () => set(f.key)(addDays(v[f.key], -1)) : undefined}
                onNext={!f.max || v[f.key] < f.max ? () => set(f.key)(addDays(v[f.key], 1)) : undefined} />
              : <TextInput autoFocus={f.key === first} selectTextOnFocus={f.kind === 'number'} accessibilityLabel={f.label} value={v[f.key]} onChangeText={set(f.key)} placeholder={f.hint ?? (f.kind === 'time' ? '17:30' : undefined)} placeholderTextColor={ink.soft}
                keyboardType={f.kind === 'number' ? 'decimal-pad' : 'default'} style={[styles.input, { color: ink.ink, backgroundColor: ink.track }]} />}
          </View>
        ))}</View>)}
        {why ? <Text accessibilityLiveRegion="polite" style={[TYPE.body, { color: look.danger }]}>{why}</Text> : null}
        <Button label={button ?? L('Save', 'Gem')} onPress={() => void act(() => onSave(v))} />
        {more?.map((m) => (
          <Press key={m.label} label={m.label} onPress={() => void act(m.onPress)} style={styles.more}>
            <Text style={[TYPE.title, { color: m.danger ? look.danger : ink.ink }]}>{m.label}</Text>
          </Press>
        ))}
      </Fields>}</Scrolls>
    </View>
  );
}
/** A short sheet rides above the keyboard whole; in a tall one the field that is typed in scrolls clear of it. */
function Fields({ short, ...moves }: ScrollViewProps & { short: boolean }) {
  return short
    ? <ScrollView {...moves} keyboardShouldPersistTaps="handled" style={{ flexShrink: 1 }} contentContainerStyle={[styles.form, { paddingBottom: 20 }]} />
    : <KeyboardAwareScrollView {...moves} bottomOffset={24} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form} />;
}
/** A list of things to do in a sheet: a tap does it and closes, or opens the next sheet in its place. */
export function openMenu(o: { title: string; note?: string; items: (Omit<RowItem, 'key'> & { /** opens another sheet itself */ stays?: boolean })[] }) {
  let done = false, tapped = 0; // one tap does one thing, also while the sheet slides away
  openSheet((close) => (
    <View style={{ flexShrink: 1 }}>
      <SheetHeader title={o.title} onClose={close} />
      <Scrolls>{(moves) => <ScrollView {...moves} style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 20, gap: 10 }}>
        {o.note ? <Note>{o.note}</Note> : null}
        <Rows items={o.items.map(({ stays, onPress, ...r }) => ({ ...r, key: r.label, ...(onPress ? { onPress: () => {
          if (done || (stays && Date.now() - tapped < SAME_TAP_MS)) return;
          tapped = Date.now();
          if (stays) nextSheet(); else { done = true; close(); }
          onPress();
        } } : {}) }))} />
      </ScrollView>}</Scrolls>
    </View>
  ));
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingHorizontal: 20, paddingVertical: 12 },
  track: { width: 48, height: 28, borderRadius: 14, justifyContent: 'center', paddingHorizontal: 3 },
  knob: { width: 22, height: 22, borderRadius: 11 },
  value: { fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right', maxWidth: '55%' },
  button: { minHeight: 54, borderRadius: SIZE.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, borderRadius: 22, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  arrow: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  form: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 48, gap: 16 },
  input: { ...TYPE.body, minHeight: 52, borderRadius: 16, paddingHorizontal: 16 },
  more: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});
