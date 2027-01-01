/**
 * The numbers he types for one set: which box is open, what stands in each, and a flick that is still gliding. Pure, so
 * any pad can be drawn on it (the one there is now is src/native/screens/train/Pad.tsx).
 *
 * A glide belongs to the flick that started it. Whatever is touched next ends it: another box, a digit, + or −, the ruler
 * itself, the next set. Steps of it that come later change nothing (Codex, 24 Dec: they ran on into the reps).
 */
import type { LogType, SetDone } from './model';
import { displayToKg, kgToDisplay, parseDecimal, type WeightUnit } from './units';

export type Field = 'kg' | 'reps' | 'durationSec' | 'distanceM';
export type Values = Omit<SetDone, 'at'>;
export interface PadState {
  fields: Field[];
  field: Field;
  /** as typed: a decimal point and no thousands; the screen shows the language's own mark */
  text: Record<Field, string>;
  /** the next digit replaces the number: it was there when the box opened, or came from the ruler or + and − */
  fresh: boolean;
  /** anything changed since it opened */
  dirty: boolean;
  unit: WeightUnit;
  was: Values;
  touched: Partial<Record<Field, true>>;
  /** what the number was when the finger came down on the ruler */
  base: number;
  gliding?: true;
}

const FIELDS: Record<LogType, Field[]> = { weightReps: ['kg', 'reps'], assisted: ['kg', 'reps'], bodyweightReps: ['reps', 'kg'], duration: ['durationSec'], distance: ['distanceM', 'durationSec'] };
/** decimals a box has */
const DP: Record<Field, number> = { kg: 2, reps: 0, durationSec: 0, distanceM: 3 };
const plain = (n: number, dp: number) => String(Math.round(n * 10 ** dp) / 10 ** dp);
const stepOf = (p: PadState) => ({ kg: p.unit === 'lb' ? 5 : 2.5, reps: 1, durationSec: 5, distanceM: 0.1 })[p.field];

/** `at`: which of its numbers was tapped, in the order the screens show them (as here); the first when nothing says. */
export function open(o: { logType: LogType; values: Values; at?: number }, unit: WeightUnit): PadState {
  const v = o.values, fields = FIELDS[o.logType], text = (n: number | undefined, f: Field) => (n === undefined ? '' : plain(n, DP[f]));
  return {
    fields, field: fields[o.at ?? 0] ?? fields[0], fresh: true, dirty: false, unit, was: v, touched: {}, base: 0,
    text: { kg: text(v.kg && kgToDisplay(v.kg, unit), 'kg'), reps: text(v.reps, 'reps'), durationSec: text(v.durationSec, 'durationSec'), distanceM: text(v.distanceM && v.distanceM / 1000, 'distanceM') },
  };
}

const put = (p: PadState, text: string, more: Partial<PadState> = {}): PadState => ({ ...p, fresh: true, gliding: undefined, ...more, dirty: true, touched: { ...p.touched, [p.field]: true }, text: { ...p.text, [p.field]: text } });
const number = (p: PadState) => parseDecimal(p.text[p.field]) ?? 0;
/** so many steps from a number, on the step's own marks */
const stepped = (p: PadState, from: number, by: number) => plain(Math.max(0, Math.round((from + by * stepOf(p)) / stepOf(p)) * stepOf(p)), DP[p.field]);

export const pick = (p: PadState, field: Field): PadState => ({ ...p, field, fresh: true, gliding: undefined });
export const nudge = (p: PadState, by: number): PadState => put(p, stepped(p, number(p), by));
export function type(p: PadState, key: string): PadState {
  let cur = p.fresh ? '' : p.text[p.field];
  // a point that can't stand here changes nothing: it cleared the reps, and closing the pad then took the set back (29 Dec)
  if (key === '.' && (!DP[p.field] || cur.includes('.'))) return { ...p, gliding: undefined };
  if (key === '⌫') cur = cur.slice(0, -1);
  else if (key === '.') cur = `${cur || '0'}.`;
  else if (cur.replace('.', '').length < 5) cur = cur === '0' ? key : cur + key;
  return put(p, cur, { fresh: false });
}

/** The finger comes down on the ruler. */
export const grab = (p: PadState): PadState => ({ ...p, base: number(p), gliding: undefined });
/** It drags: so many marks from where it came down. */
export const dragTo = (p: PadState, steps: number): PadState => put(p, stepped(p, p.base, steps));
/** It lets go with speed: the number goes on by itself, one mark at a time (`glideTo`). */
export const flick = (p: PadState): PadState => ({ ...p, gliding: true });
export const glideTo = (p: PadState, steps: number): PadState => (p.gliding ? put(p, stepped(p, p.base, steps), { gliding: true }) : p);

/** The answer: every number this exercise has, a cleared one as undefined, and one he never touched exactly as it was. */
export function values(p: PadState): Values {
  const out: Values = {};
  for (const f of p.fields) {
    const n = parseDecimal(p.text[f]);
    out[f] = !p.touched[f] ? p.was[f] : n === undefined ? undefined : f === 'kg' ? Math.round(displayToKg(n, p.unit) * 1000) / 1000 : Math.round(f === 'distanceM' ? n * 1000 : n);
  }
  return out;
}
