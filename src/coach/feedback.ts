/**
 * Thumbs on the Coach's answers (docs/COACH.md §8, "People"): every thumbs-down becomes a new exam case. Each rating keeps
 * the whole turn as the model saw it (the earlier talk, the person's message, the fact sheet), so the case can be replayed
 * on any brain. Kept on the phone only (`a2:` storage); one tap exports them as a file. Real data: the file goes to the
 * project folder, never into git (the repo is public).
 */
import type { CoachTurn } from './coach';
import type { Passage } from './search';
import type { Tier } from './route';
import type { SlipId } from './slips';

export interface Rating {
  id: string;
  /** when the answer was given (ms) */
  at: number;
  thumb: 'up' | 'down';
  /** what was wrong, in the person's words; optional */
  note?: string;
  lang: 'en' | 'da';
  tier: Tier;
  model: string;
  /** the talk before this message, as the model saw it */
  earlier: CoachTurn[];
  said: string;
  /** what the person saw, the changes it made and the Apply button it offered */
  answer: string;
  did: string[];
  offered: string[];
  /** the "More" text, if they opened it */
  more?: string;
  slips: SlipId[];
  retried: boolean;
  fellBack: boolean;
  /** the fact sheet the answer was built from, as the model read it */
  facts: string;
  /** a searched answer: its queries and every passage the Coach read, numbered as it read them (Codex, PR #176) */
  web?: { queries: string[]; passages: Passage[] };
  /** the food database entries the Coach read for this answer (Codex round 49) */
  foods?: string[];
  /** what the Coach read in their records for this answer (look-back.ts) */
  looked?: string;
  usd: number;
  ms: number;
}

export const FEEDBACK_KEY = 'a2:coach.feedback';

/** A rating replaces an earlier one for the same answer (a person can change their mind or add a note). */
export function rate(list: Rating[], r: Rating): Rating[] {
  return [...list.filter((x) => x.id !== r.id), r].sort((a, b) => a.at - b.at);
}

export interface FeedbackFile { app: 'aven2'; what: 'coach-feedback'; v: 1; exported: string; ratings: Rating[] }
export function feedbackFile(list: Rating[], now = new Date()): FeedbackFile {
  return { app: 'aven2', what: 'coach-feedback', v: 1, exported: now.toISOString(), ratings: list };
}
export const feedbackName = (now = new Date()) => `aven2-coach-feedback-${now.toISOString().slice(0, 10)}.json`;

/**
 * A thumbs-down as an exam case in the shape of exam/v2/cases.ts: the earlier talk and the message as turns, the fact sheet
 * as the person's data, and the person's note as what the answer must do better. The yardstick lists are written by hand
 * from the note (a person decides what a good answer holds), so `mustHave` starts empty.
 */
export function toCase(r: Rating) {
  return {
    id: `live-${new Date(r.at).toISOString().slice(0, 10)}-${r.id.slice(-6)}`,
    source: 'thumbs-down in the app',
    lang: r.lang,
    tier: r.tier,
    model: r.model,
    turns: [...r.earlier.filter((t) => t.role === 'person').map((t) => t.text), r.said],
    earlierAnswers: r.earlier.filter((t) => t.role === 'coach').map((t) => t.text),
    facts: r.facts,
    ...(r.web ? { web: r.web } : {}),
    ...(r.foods?.length ? { foods: r.foods } : {}),
    ...(r.looked ? { looked: r.looked } : {}),
    rejectedAnswer: r.answer,
    whyBad: r.note ?? '',
    mustHave: [] as string[],
  };
}
