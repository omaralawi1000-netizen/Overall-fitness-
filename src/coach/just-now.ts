import type { Engine } from '../engine/engine';
import type { Action, FoodLog } from '../engine/model';
import { wallClock } from '../engine/time';
import type { Talk } from './send';

/** not something the person or the Coach did to the log or the plan just now */
export const BACKGROUND = /^(?:undo|coach\.checkInClaim|import\.|restore\.|rest\.)/u;
const HOURS = 3, LINES = 8, ENTRIES = new Set(['food', 'water', 'bodyweight', 'activity']);

/** What is remembered about them is left out: a note they changed or took back must not come along in a label.
 * The changes "that", "the last one" and "undo" can be about, newest first: what was put in with a finger as well as what the Coach did. */
export const justDone = (e: Engine, now: number): Action[] =>
  e.actions().filter((a) => a.source !== 'system' && a.source !== 'import' && !BACKGROUND.test(a.type) && !a.changes.some((x) => x.kind === 'memory') && a.at <= now && now - a.at < HOURS * 3_600_000).sort((a, b) => b.at - a.at).slice(0, LINES);

/**
 * What the AI needs to work out "that", "it" and "the other one" (Omar, 29 Dec: "I want it to get what I'm saying"): the last things
 * that went into the app, by whom and when, and the page behind the talk. FACTS say what is there, not what happened last.
 */
export function justNow(e: Engine, talk: Pick<Talk, 'lastActions'>, now: number, tz: string, screen?: string): string {
  const clock = (at: number) => { const w = wallClock(at, tz); return `${String(w.h).padStart(2, '0')}:${String(w.min).padStart(2, '0')}`; };
  const lines = justDone(e, now).map((a) => {
    const now = a.changes.flatMap((x) => (ENTRIES.has(x.kind) && !e.get(x.id)?.deleted ? [e.get(x.id)!] : []));
    const ids = now.map((r) => `${r.kind === 'food' && a.changes.length > 1 ? `${(r as FoodLog).name} ` : ''}${r.id}`);
    return `- ${clock(a.at)} ${a.label}, ${a.source === 'coach' ? (talk.lastActions?.includes(a.id) ? 'by you, in your last answer' : 'by you') : 'by them, in the app'}${a.undoneBy ? ' (UNDONE since: not there any more)' : `; undo_last id ${a.id}`}${ids.length && !a.undoneBy ? `; entry ${ids.join(', ')}` : ''}`;
  });
  return [
    ...(lines.length ? [`JUST NOW (the last things put in, newest first; it is ${clock(now)}). "That", "it", "the last one", "the other one" mean one of these, or what you two just talked about: the newest one that fits their words; "the one before" is the last set they did, when the next one hasn't been done. When several of them fit just as well ("take that one away" after three foods), change nothing and ask which one, in one short question. When they tell with joy or a sigh about one of these ("finally hit 90 for five"), it is in already: don't log it again.`, ...lines] : []),
    ...(screen ? [`ON THEIR SCREEN behind this talk: ${screen}.`] : []),
  ].join('\n');
}
