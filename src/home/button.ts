/**
 * The one button on the new home (Omar, 30 Dec: "is it always permanent there?"): it is there when one thing is clearly
 * theirs to do now, and otherwise the bottom of the screen is calm (docs/adaptive.md, "The button"). It is chosen when they
 * open Home and stays while they look: it never comes or goes under their eyes, but for their own tap, which leaves a tick.
 */
import { diffDays } from '../engine/time';
import { occurrenceId } from '../engine/week';
import type { HomeDay } from './home';
import { alarmRow, mealAsk, nightOf, sessionRow, weighRow, type Pill, type Press } from './moments';
import { isToday, mealFirst, stillTime } from './say';
import { LATE, sessionsOf, type Day, type Session } from './today';
import { slotOf, usualStart, type Slot } from './usual';

const MEALS = ['breakfast', 'lunch', 'dinner'] as const;
/** When a meal is, in hours, for somebody whose own times nobody knows yet. */
const COMMON = { breakfast: 7.5, lunch: 12, dinner: 18.5 };
/** So long, in hours, may a practice that is over still be asked about; so early and so late does a workout with a time wait for its start. */
const ASKED = 3, EARLY = 1.25, LATER = 1.5;
/** A workout without a time: from so long before they usually train, or from this hour when nobody knows when that is. */
const BEFORE = 3, FROM = 10;

const eaten = (d: Day, s: Slot) => d.foods.some((f) => f.day === d.key && slotOf(f.food) === s);
/** The meal it is time for by their own times. Known for a while without ever logging food, they aren't asked to. */
function mealDue(d: Day): Slot | undefined {
  if (d.fed || d.real >= 24) return undefined;
  const known = Object.keys(d.mealTimes).length > 0 || Object.keys(d.meals).length > 0;
  if (!known && !d.logsFood && d.records.some((r) => r.kind !== 'settings' && diffDays(d.key, r.day ?? d.key) >= 14)) return undefined;
  return MEALS.find((s, i) => {
    const own = d.mealTimes[s] ?? d.meals[s]?.at;
    if ((known && own === undefined) || MEALS.slice(i).some((x) => eaten(d, x))) return false;
    const at = own === undefined ? COMMON[s] : own / 60, [lead, stays] = own === undefined ? [0.5, 1] : s === 'breakfast' ? [1.5, 2] : [0.75, 2];
    return d.real >= at - lead && d.real < at + stays;
  });
}
/** By their own rhythm on the scale it is time again: every day for one, once a week for another. */
function scaleDue(d: Day): boolean {
  const days = [...d.t.weights.keys()].filter((x) => x <= d.key).sort().slice(-6);
  return d.real < 11 && days.length > 2 && days.at(-1) !== d.key && diffDays(d.key, days.at(-1)!) >= Math.round(diffDays(days.at(-1)!, days[0]) / (days.length - 1));
}

/** What is theirs to do now, or null. */
export function buttonNow(h: HomeDay, d: Day): Pill | null {
  const app = h.moments[h.now]?.pill ?? null, act = app?.b?.act;
  // a workout under way or left open, the first talk, back from a break, and a week without a program: the words of that moment ask for it
  if (h.running || act === 'coach' || act === 'workout' || act === 'resume' || (app?.b?.act === 'open' && !app.b.quiet)) return app;
  const all = sessionsOf(d).filter((s) => !s.done && s.item), lifts = (s: Session) => !!s.item!.routine;
  // at practice there is nothing to press
  if (all.some((s) => !lifts(s) && s.timed && d.real >= s.at && d.real < s.end)) return null;
  const over = all.find((s) => !lifts(s) && d.real >= s.end && d.real < s.end + ASKED);
  if (over) return sessionRow(d, over);
  const due = all.find((s) => lifts(s) && s.timed && d.real >= s.at - EARLY && d.real < s.at + LATER), meal = mealDue(d);
  if (due && (!meal || d.real >= due.at - 0.5)) return sessionRow(d, due);
  if (meal) return mealAsk(d, meal);
  if (scaleDue(d)) return weighRow(d)!;
  const free = all.find((s) => lifts(s) && !s.timed && d.real >= (usualStart(d.t) === undefined ? FROM : s.at - BEFORE) && d.real < LATE);
  const { by } = nightOf(d), ring = by !== undefined && d.real >= Math.max(19.5, by - 2.5) && alarmRow(d);
  if (free && !(ring && d.real >= 21)) return sessionRow(d, free);
  if (ring && ring.b?.act === 'alarm') return ring;
  // a dinner they always log, forgotten: once nothing else is left of the day
  return d.real >= 20 && d.real < 24 && !d.fed && d.mealTimes.dinner !== undefined && d.real >= d.mealTimes.dinner / 60 && !eaten(d, 'dinner') ? mealAsk(d, 'dinner') : null;
}
const session = (b: Press | undefined, d: Day) => (b?.act === 'start' ? sessionsOf(d).find((s) => !s.done && s.item?.routine?.id === b.routine) : undefined);
/**
 * The words say the same as the button about what comes next (Omar's test phone, 30 Dec 11:21: "Have lunch and you're ready
 * for Pull" over a button that said Start). The button has the last word: it goes by his own hours, and it stands still while
 * he looks. What the Coach wrote is left as it is.
 */
function agree(h: HomeDay, d: Day): HomeDay {
  const m = h.moments[h.now], b = m?.pill?.b;
  if (!b || m.coach || h.running) return h;
  const starts = session(b, d), waits = m.key === 'training' && (b.act === 'log' || b.act === 'food') && b.day === d.key ? sessionsOf(d).find((s) => !s.done && s.item?.routine) : undefined;
  const say = starts && (m.key === 'lunch' || m.key === 'dinner') && !eaten(d, m.key) ? [d.real > (starts.timed ? starts.at : starts.end) ? stillTime(d, starts) : isToday(d, starts)]
    : waits && (b.act === 'log' || b.act === 'food') ? mealFirst(d, b.slot, waits).filter(Boolean) : undefined;
  return say ? { ...h, moments: h.moments.map((x, i) => (i === h.now ? { ...x, say } : x)) } : h;
}
/** The day as the new home shows it: now's button is that one, or none. */
export const withButton = (h: HomeDay, d: Day): HomeDay => put(h, buttonNow(h, d));
const put = (h: HomeDay, pill: Pill | null): HomeDay => ({ ...h, moments: h.moments.map((m, i) => (i === h.now ? { ...m, pill } : m)) });

// ── it stays while they look ───────────────────────────────

/** What a button is about. */
const about = (b?: Press): string => {
  switch (b?.act) {
    case 'log': case 'food': return `meal ${b.slot} ${b.day}`;
    case 'start': return `session ${b.routine}`;
    case 'sport': return `session ${b.id}`;
    case 'alarm': case 'clock': return 'alarm';
    default: return b?.act ?? '';
  }
};
/** What stood there when they opened Home. */
export interface Stood { day: string; pill: Pill | null }
/** Its words now: what they are while it is still to be done, with a tick once it is, null when it can't be any more. */
function nowOf(p: Pill, h: HomeDay, d: Day): Pill | null {
  const b = p.b!;
  switch (b.act) {
    case 'log': case 'food': return eaten(d, b.slot) ? { t1: p.t1, t2: p.t2, done: true } : d.fed ? null : mealAsk(d, b.slot);
    case 'start': case 'sport': { const id = b.act === 'start' ? b.routine : b.id, s = sessionsOf(d).find((x) => x.item && (x.item.routine?.id === id || (x.item.sport && occurrenceId(x.item) === id))); return s ? sessionRow(d, s) : null; }
    case 'weigh': return weighRow(d) ?? p;
    case 'alarm': case 'clock': return alarmRow(d) ?? null;
    case 'coach': case 'workout': case 'resume': return about(h.moments[h.now]?.pill?.b) === about(b) ? h.moments[h.now].pill : null;
    default: return p;
  }
}
/**
 * `h`: the day with the button it would have if they opened Home this minute. `fresh`: they do. `may`: the Coach's page may
 * still come in for this opening, and a button of its own with it, where none stood.
 */
export function holdButton(h: HomeDay, d: Day, was: Stood | undefined, o: { fresh: boolean; may: boolean }): { day: HomeDay; stood: Stood } {
  const pill = h.moments[h.now]?.pill ?? null;
  if (o.fresh || h.running || !was || was.day !== d.key || (!was.pill && o.may && pill && h.moments[h.now].coach)) return { day: agree(h, d), stood: { day: d.key, pill } };
  return { day: agree(put(h, was.pill && (was.pill.b ? nowOf(was.pill, h, d) : was.pill)), d), stood: was };
}
