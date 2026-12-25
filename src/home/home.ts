/**
 * The day the home's page draws (src/native/home/page/home.js), as plain data that goes over as JSON: the five moments,
 * the week and the widgets, the workout that is running and the one just finished. The page knows no records and no
 * rules; it shows what stands here and sends back what was pressed.
 */
import type { AnyRecord } from '../engine/model';
import { dayKeyAt } from '../engine/time';
import { restNow, tally } from '../engine/training';
import { elapsedMs, forgotten, openDrafts, restLeftMs } from '../engine/workout';
import { cards, week, type Card, type CardKey, type Week } from './cards';
import { moments, type Moment } from './moments';
import { HOUR, longDate, readDay, type Clock, type Day, type Lang } from './today';

/** The open workout in the pill. Its clocks run on the page: `from` is when it began, less its pauses. */
export interface Running { id: string; name: string; sets: string; from: number; /** a paused one stands still at this many ms */ stands?: number; restEnds?: number }
export interface HomeDay {
  lang: Lang;
  /** the day it is about, and the date in the corner */
  key: string; date: string;
  /** ms: midnight of that day, on a clock where every hour is an hour */
  base: number;
  moments: Moment[]; now: number;
  week: Week; cards: Record<CardKey, Card>;
  running?: Running;
  /** the last workout that ended today: the place moves on to the next one, once */
  finished?: { id: string; at: number };
}

function running(d: Day): Running | undefined {
  const s = openDrafts(d.records).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0];
  if (!s || forgotten(d.records, s, d.now)) return undefined; // left open: the day goes on, with a word about it (moments.ts)
  const { done, total } = tally(d.records, s.id), spent = elapsedMs(s, d.now), rest = s.state === 'paused' ? null : restLeftMs(restNow(d.records, s), d.now);
  return { id: s.id, name: s.name.trim() || d.L('Workout', 'Træning'), sets: total ? d.L(`${done} of ${total} sets`, `${done} af ${total} sæt`) : '', from: d.now - spent,
    ...(s.state === 'paused' ? { stands: spent } : {}), ...(rest !== null && rest > 0 ? { restEnds: d.now + rest } : {}) };
}

export const homeDay = (records: AnyRecord[], clock: Clock): HomeDay => homeOf(readDay(records, clock));
export function homeOf(d: Day): HomeDay {
  const m = moments(d), open = running(d);
  const last = d.records.flatMap((r) => (r.kind === 'session' && r.state === 'finished' && r.endedAt !== undefined && r.endedAt <= d.now && dayKeyAt(r.endedAt, d.tz) >= d.key ? [{ id: r.id, at: r.endedAt }] : [])).sort((a, b) => b.at - a.at)[0];
  return { lang: d.lang, key: d.key, date: longDate(d, d.cal), base: d.now - d.real * HOUR, moments: m.list, now: m.now, week: week(d), cards: cards(d), ...(open ? { running: open } : {}), ...(last ? { finished: last } : {}) };
}
