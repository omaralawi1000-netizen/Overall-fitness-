/**
 * What a button of the home writes. The page sends a press back as it came (moments.ts, `Press`); most presses open
 * something and are the screen's to do, these two write straight away, as one engine action with its own Undo. It is
 * decided from the records at the press, never from what the page drew a minute ago.
 */
import type { ActionInput } from '../engine/engine';
import type { AnyRecord } from '../engine/model';
import { resume } from '../engine/week';
import { copyFoods } from '../food/day';
import { note } from '../motion/tokens';
import type { HomeDay } from './home';
import type { MomentKey, Press } from './moments';
import { readDay, type Clock } from './today';
import { mealName, slotOf } from './usual';

/** `done`: it already happened (a second tap, or logged in Food meanwhile). `gone`: what it would copy is no longer there. */
export function writes(p: Press, records: AnyRecord[], clock: Clock): ActionInput | 'done' | 'gone' {
  const d = readDay(records, clock);
  if (p.act === 'log') {
    if (d.foods.some((f) => f.day === p.day && slotOf(f.food) === p.slot)) return 'done';
    // all of it or nothing: half of what the button said would be a wrong meal
    const usual = p.refs.flatMap((id) => d.foods.find((f) => f.food.id === id)?.food ?? []), copy = usual.length === p.refs.length && copyFoods(usual, { day: p.day, meal: p.slot }, { at: d.now, tz: d.tz });
    return copy ? { ...copy, type: 'food.log', label: `Logged ${mealName(usual, 'en')}` } : 'gone';
  }
  if (p.act === 'resume') {
    const back = resume(records, { today: d.cal });
    return back.ok ? { type: back.type, label: back.label, ops: back.ops } : 'done';
  }
  return 'gone';
}

/** How long Undo stands in the pill after a press that wrote something: as long as in any note, from when it can be pressed
 *  (the tick is drawn first, about a second). */
export const UNDO_MS = note.buttonMs + 1000;
/** A press just written: the pill it was made in keeps its words, with a tick and Undo. */
export interface Pressed { id: string; key: MomentKey; t1: string; t2: string; until: number }
export function pressed(day: HomeDay, key: MomentKey, p: Press, id: string, now: number): Pressed | undefined {
  const pill = day.moments.find((m) => m.key === key)?.pill, da = day.lang === 'da';
  if (!pill) return undefined;
  const words = p.act === 'resume' ? { t1: da ? 'Du er tilbage' : 'You’re back', t2: da ? 'Din plan tæller igen' : 'Your plan counts again' } : { t1: pill.t1, t2: pill.t2 };
  return { id, key, ...words, until: now + UNDO_MS };
}
export function withUndo(day: HomeDay, p: Pressed | undefined, now: number): HomeDay {
  if (!p || now >= p.until) return day;
  const b = { act: 'undo' as const, id: p.id, text: day.lang === 'da' ? 'Fortryd' : 'Undo', quiet: true as const };
  return { ...day, moments: day.moments.map((m) => (m.key === p.key ? { ...m, pill: { t1: p.t1, t2: p.t2, done: true, b } } : m)) };
}
