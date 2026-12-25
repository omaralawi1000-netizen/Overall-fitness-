/**
 * The one line over the native home's bar that says what was just done, with Undo (src/native/modules/aven-home,
 * stage/Note.kt). The words are made here, out of the day as it is with the new thing in it.
 */
import { routineList } from '../engine/training';
import type { Press } from './moments';
import { lengthOf, scales, shortDate, sportWord, type Day } from './today';
import type { Told, WidgetKey } from './told';

export interface NoteTold {
  /** comes back with a press on its button; none: it only says something */
  id: string; title: string; sub?: string; button?: string;
  /** the widget it is about: the line keeps off it */
  about?: WidgetKey;
  /** it is so now, which its tick says; without it the line only tells or asks */
  done?: true;
  ms: number;
}

/** His weight today, held up against a week ago in the words of the pop-up it was scrolled to in. */
function against(w: Told['widgets']['weight'], d: Day): string {
  const g = 'none' in w ? undefined : w.weigh, a = g?.against[0]; if (!g || !a) return '';
  const by = g.was.at(-1)! - g.was[a.i]!, n = Math.abs(Math.round(by * 10) / 10);
  return n === 0 ? a.same : (by < 0 ? a.down : a.up).replace('%', n.toFixed(1).replace('.', d.L('.', ',')));
}

/** What he has just written down in a small pop-up on the home: what it is, and what it means or which day it was. */
export function noteOf(p: Press, d: Day, w: Told['widgets']): Pick<NoteTold, 'title' | 'sub' | 'about' | 'done'> | undefined {
  const { L } = d, on = (day: string) => (day === d.cal || day === d.key ? undefined : shortDate(d, day));
  if (p.act === 'weigh') {
    const kg = d.t.weights.get(d.key)?.kg;
    return kg === undefined ? undefined : { title: L(`${scales(d, kg)} ${d.unit} logged`, `${scales(d, kg)} ${d.unit} logget`), sub: against(w.weight, d), about: 'weight', done: true };
  }
  if (p.act === 'night') return { title: L(`${lengthOf(d, p.minutes)} asleep`, `${lengthOf(d, p.minutes)} søvn`), sub: p.day === d.cal ? L('Last night', 'I nat') : L(`Night before ${shortDate(d, p.day)}`, `Natten til ${shortDate(d, p.day)}`), about: 'sleep', done: true };
  if (p.act !== 'did') return undefined;
  const id = p.id.slice(2), name = p.id.startsWith('r:') ? routineList(d.records).find((r) => r.id === id)?.name.trim() : sportWord(d, p.id.startsWith('p:') ? id.split(':')[2]! : id);
  return name ? { title: L(`${name} logged`, `${name} logget`), sub: [lengthOf(d, p.minutes), on(p.day)].filter(Boolean).join(', '), about: 'week', done: true } : undefined;
}
