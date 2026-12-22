import type { Engine } from '../engine/engine';
import type { ModelReply } from './coach';
import { privateTurn } from './privacy';
import type { AnyRecord, CoachItem, QuietCheckInTopic } from '../engine/model';
import { isStale } from '../engine/derived';
import type { Op } from '../engine/plan';
import { addDays, dayKeyAt } from '../engine/time';

const DAY_MS = 86_400_000;
/** An invitation stays relevant for up to two weeks. Once the event happens, give it until the next day. */
export const CHECK_IN_WINDOW = 14 * DAY_MS;

const subjects: Record<QuietCheckInTopic, RegExp> = {
  consistency: /consisten|konsistens|kontinuitet|regularity|regelmæssig|stabilitet|stabilt fremmøde|holde (?:fast|rutinen)|show(?:ing)? up|sticking to (?:the |your )?routine/iu,
  food: /snack|mellemmåltid|food|meal|lunch|mad(?:en|log)?\b|frokost|morgenmad|aftensmad/iu,
  sleep: /sleep|bedtime|søvn|sengetid/iu,
  weight: /body ?weight|(?:my|your|weekly|current) weight|^weight$|weigh[- ]?ins?|weight goal|kropsvægt|vejning|vægt(?:en)?/iu,
};
function topicsOf(text: string): QuietCheckInTopic[] {
  return (Object.keys(subjects) as QuietCheckInTopic[]).filter((topic) => subjects[topic].test(text));
}
export function quietCheckInTopics(records: AnyRecord[]): QuietCheckInTopic[] {
  return records.flatMap((r) => r.kind === 'coachItem' && r.quietTopic && !r.deleted ? [r.quietTopic] : []);
}
export const quietId = (topic: QuietCheckInTopic) => 'checkin.quiet.' + topic;
/** A model may phrase an invited question, but cannot reintroduce a muted subject the athlete didn't name. */
function subjectOf(question: string, records: AnyRecord[], memoryId?: string): string {
  const note = memoryId && records.find((r) => r.kind === 'memory' && r.id === memoryId && !r.deleted);
  return note && note.kind === 'memory' ? question + ' ' + note.text : question;
}

export function invitesQuietTopics(question: string, personText: string, records: AnyRecord[], memoryId?: string): boolean {
  const muted = quietCheckInTopics(records);
  const named = topicsOf(personText);
  return topicsOf(subjectOf(question, records, memoryId)).every((topic) => !muted.includes(topic) || named.includes(topic));
}
export function quietPermission(question: string, records: AnyRecord[], memoryId?: string): string | undefined {
  const versions = topicsOf(subjectOf(question, records, memoryId)).flatMap((t) => {
    const rule = records.find((r) => r.id === quietId(t) && !r.deleted);
    return rule ? [rule.stamp ?? String(rule.rev)] : [];
  });
  return versions.length ? versions.join('/') : undefined;
}

const standingBoundary = /^(?:please )?(?:don['’]t ask me about|do not ask me about|stop asking me about|never ask me about|spørg mig (?:ikke|aldrig) (?:mere )?(?:om|til)|lad være med at spørge mig (?:om|til)) (.+?)(?: again| anymore| any more| fremover| igen| mere)?[.!]?$/iu;
const endExperiment = /^(?:(?:practice is (?:done|over)|training is over|træningen er (?:slut|færdig))[,!.]?\s*(?:(?:but|men) )?)?(?:please )?(?:leave (?:the |that |this )?(.+?) (?:experiment|trial|check-in) there|(?:stop|cancel|drop) (?:the |that |this )?(.+?) (?:experiment|trial|check-in)|lad (?:os )?(?:lade )?(?:forsøget|eksperimentet|opfølgningen) med (.+?) ligge|(?:stop|afslut) (?:forsøget|eksperimentet|opfølgningen) med (.+?))[.!]?$/iu;

const noStorage = /(?:do not|don['’]t|never) (?:save|store|remember)|(?:gem|husk) (?:det |dette )?ikke|ikke gem/iu;
function parseWithdrawal(text: string) {
  // A second independent instruction goes through normal chat, rather than silently discarding it.
  const [sentence, ...rest] = text.trim().split(/(?<=[.!?;])\s+/u);
  const privateReason = /(?:save|store|remember) (?:my |the )?(?:reason|details|explanation)|(?:gem|husk) ikke (?:min )?(?:grund|forklaring|detaljerne)/iu;
  let request = text.trim();
  const storageOnly = rest.length === 1 && noStorage.test(rest[0]) && !/(?: and | og )(?:also |please |log |registrer |kan du |can you )/iu.test(rest[0]);
  const refusesStorage = noStorage.test(text) && !privateReason.test(text);
  if (storageOnly) request = sentence.replace(/[;]$/, '');
  else if ((rest.length && !endExperiment.test(request)) || /(?: and | og )(?:also |please |log |registrer |kan du |can you )/iu.test(request)) return;
  const boundary = request.match(standingBoundary);
  const experiment = request.match(endExperiment);
  if (!boundary && !experiment) return;
  const da = /spørg|forsøget|eksperimentet|opfølgningen|træningen|lad være/iu.test(request);
  const subject = (boundary?.[1] ?? experiment?.slice(1).find(Boolean) ?? '').trim();
  return { subject, boundary: !!boundary, da, refusesStorage };
}
export const requestsCheckInWithdrawal = (text: string): boolean => !!parseWithdrawal(text);

/** When the person explicitly withholds their words, keep only a receipt placeholder in chat and feedback history. */
export function retainedWithdrawalText(text: string): string {
  const withdrawal = noStorage.test(text) && parseWithdrawal(text);
  if (withdrawal) return withdrawal.da ? 'Privat anmodning om opfølgning' : 'Private check-in request';
  return privateTurn(text) ? 'Private message' : text;
}

/** The person explicitly withdraws permission. Derive only the requested change from their words. */
export function withdrawalReply(records: AnyRecord[], text: string, now: number): ModelReply | undefined {
  const request = parseWithdrawal(text);
  if (!request) return;
  const { subject, boundary, da, refusesStorage } = request;
  const topics = topicsOf(subject);
  // Only a named category can be silenced as a whole. A specific meal or bedtime experiment is a narrower request.
  const category = /^(?:(?:my|the|our|min|mit|mine) )?(?:consistency|regularity|regelmæssighed(?:en)?|kontinuitet(?:en)?|konsistens(?:en)?|stabilitet(?:en)?|food|meals|mad(?:en)?|måltider|sleep|søvn(?:en)?|weight|body ?weight|weigh[- ]?ins?|kropsvægt(?:en)?|vejning(?:er)?|vægten)$/iu;
  if (boundary && topics.length === 1 && !refusesStorage && category.test(subject)) {
    const topic = topics[0];
    const activeOverride = dismissibleCheckIns(records, now).some((item) => topicsOf(subjectOf(item.text, records, Object.keys(item.builtFrom ?? {})[0])).includes(topic));
    return { say: da ? 'Det lader jeg ligge.' : 'I’ll leave that topic alone.', actions: quietCheckInTopics(records).includes(topic) && !activeOverride ? [] : [{ how: 'do', name: 'quiet_check_ins', topic }] };
  }
  const normalized = subject.toLocaleLowerCase();
  const pending = dismissibleCheckIns(records, now);
  const exact = pending.filter((item) => item.text.toLocaleLowerCase().includes(normalized));
  const matches = /^(that|this|the|det|den)$/iu.test(subject) ? pending
    : exact.length ? exact : pending.filter((item) =>
      (category.test(subject) && topics.some((t) => subjects[t].test(subjectOf(item.text, records, Object.keys(item.builtFrom ?? {})[0])))) ||
      Object.keys(item.builtFrom ?? {}).some((id) => {
        const note = records.find((r) => r.id === id);
        return note?.kind === 'memory' && note.text.toLocaleLowerCase().includes(normalized);
      }));
  if (matches.length > 1) return { say: da ? 'Hvilken af opfølgningerne mener du?' : 'Which of those check-ins do you mean?', actions: [] };
  if (matches.length === 1) return { say: da ? 'Det lader vi ligge.' : 'We can leave it there.', actions: [{ how: 'do', name: 'close_check_in', itemId: matches[0].id }] };
  if (pending.some((item) => topics.some((topic) => subjects[topic].test(item.text)))) {
    return { say: da ? 'Hvilken opfølgning vil du afslutte?' : 'Which check-in would you like to close?', actions: [] };
  }
  // No new personal note or broad notification ban for a private or unrecognised subject.
  return { say: da ? 'Der er ingen åben opfølgning om det.' : 'There’s no open check-in about that.', actions: [] };
}

/** Used both for delivery and for historical check-in bubbles after a correction or a deletion. */
export function hasCheckInPermission(item: CoachItem, records: AnyRecord[], now: number): boolean {
  if (!item.checkIn || item.deleted || item.stage !== 'accepted') return false;
  const permission = quietPermission(item.text, records, Object.keys(item.builtFrom ?? {})[0]);
  if (permission && item.checkIn.quietPermission !== permission) return false;
  const get = (id: string) => records.find((r) => r.id === id);
  if (isStale(item, get)) return false;
  const day = dayKeyAt(now, item.tz);
  return Object.keys(item.builtFrom ?? {}).every((id) => {
    const m = get(id);
    return m?.kind !== 'memory' || !m.validUntil || m.validUntil >= day;
  });
}

export function recentCheckInOutcomes(records: AnyRecord[], now: number) {
  return records.flatMap((r) => {
    if (r.kind !== 'coachItem' || r.deleted || r.stage !== 'dismissed' || !r.checkIn?.outcome) return [];
    const outcome = r.checkIn.outcome;
    if (outcome.at > now || now - outcome.at > 28 * DAY_MS || !hasCheckInPermission({ ...r, stage: 'accepted' }, records, now)) return [];
    return [{ question: r.text, text: outcome.text, day: dayKeyAt(outcome.at, r.tz), at: outcome.at }];
  }).sort((a, b) => b.at - a.at).slice(0, 5).map(({ question, text, day }) => ({ question, text, day }));
}

/** A recent question can be dismissed before or after it first appears in the chat. */
export function dismissibleCheckIns(records: AnyRecord[], now: number): CoachItem[] {
  return records.filter((r): r is CoachItem => {
    if (r.kind !== 'coachItem' || !r.checkIn || (r.expiresAt ?? 0) <= now || !hasCheckInPermission(r, records, now)) return false;
    if (r.checkIn.eventDay && addDays(r.checkIn.eventDay, 1) < dayKeyAt(now, r.tz)) return false;
    const event = nextCompleted(records, r, now);
    return !event || now - event.end <= DAY_MS;
  });
}
export function openCheckIns(records: AnyRecord[], now: number): CoachItem[] {
  return dismissibleCheckIns(records, now).filter((r) => !r.checkIn!.askedAfterId);
}

/** Logged as it was over: its moment is the tap itself, not a place in the order of a past day. */
const onTheSpot = (r: AnyRecord) => Math.abs(r.createdAt - r.at) < 60_000;
/** "After my next one": neither when it began nor how long it took is known, so it may be the one he was already in. */
const mayHaveBegun = (r: AnyRecord & { durationSec?: number }, start: number | undefined, item: CoachItem) =>
  !!item.checkIn!.nextStart && start === undefined && r.durationSec === undefined && dayKeyAt(item.at, r.tz) === dayKeyAt(r.at, r.tz);
/** Read the first qualifying completion after the invitation. A schedule or an empty log cannot trigger a check-in. */
function nextCompleted(records: AnyRecord[], item: CoachItem, now: number): { id: string; end: number } | undefined {
  if (!item.checkIn) return;
  const events: { id: string; end: number }[] = [];
  for (const r of records) {
    if (r.deleted) continue;
    let end: number;
    let day: string;
    if (item.checkIn!.after === 'workout' && r.kind === 'session' && r.state === 'finished') {
      // without an end time it counts only when he logged it on the spot: a day alone doesn't say it came after
      if (r.endedAt === undefined && r.startedAt === undefined && (!onTheSpot(r) || mayHaveBegun(r, r.startedAt, item))) continue;
      if (item.checkIn.excludeSessions?.includes(r.id) || (item.checkIn.nextStart && (r.startedAt ?? r.at - (r.durationSec ?? 0) * 1000) < item.at)) continue;
      end = r.endedAt ?? r.startedAt ?? r.at;
      day = r.day ?? dayKeyAt(r.startedAt ?? end, r.tz);
    } else if (item.checkIn!.after === 'wrestling' && r.kind === 'activity' && r.type === 'wrestling' && r.durationSec !== 0) {
      const long = (r.durationSec ?? 0) * 1000;
      if (mayHaveBegun(r, r.startAt, item)) continue;
      if (item.checkIn.nextStart && (r.startAt ?? r.at - long) < item.at) continue;
      end = r.startAt !== undefined ? r.startAt + long : r.at;
      day = r.day ?? dayKeyAt(r.startAt ?? end, r.tz);
      // A late import/log of an older practice is not the athlete's next practice.
      if (r.startAt === undefined && !onTheSpot(r) && (r.durationSec === undefined || r.source === 'tap' || r.source === 'coach' || day !== dayKeyAt(end, r.tz))) continue;
    } else continue;
    if (end > item.at && end <= now && (!item.checkIn!.eventDay || day === item.checkIn!.eventDay)) events.push({ id: r.id, end });
  }
  events.sort((a, b) => a.end - b.end);
  return events[0];
}

/** Reserve the question across tabs, and consume it only after the caller actually displays it.
 * A tab that closes in the middle leaves a short lease. Its next ordinary visit can retry.
 */
export async function takeDueCheckIn(e: Engine, now: number, show: (item: CoachItem) => boolean = () => true): Promise<CoachItem | undefined> {
  const records = e.allRecords();
  for (const item of openCheckIns(records, now)) {
    if ((item.checkIn!.claimUntil ?? 0) > now) continue;
    const event = nextCompleted(records, item, now);
    if (!event) continue;
    const guards: Op[] = [event.id, ...Object.keys(item.builtFrom ?? {})].map((id) => ({
      op: 'update', id, ifRev: e.get(id)!.rev, set: {},
    }));
    const claimed = await e.commit({
      type: 'coach.checkInClaim', label: 'Opened the agreed check-in', source: 'system',
      ops: [...guards, { op: 'update', id: item.id, ifRev: item.rev, set: { checkIn: { ...item.checkIn, claimUntil: now + 15_000 } } }],
    });
    if (claimed.status !== 'saved') continue;
    await e.refresh();
    const current = e.get<'coachItem'>(item.id);
    // A concurrent cancellation, edit, or Undo can arrive while the page is opening.
    if (!current || current.stamp !== claimed.action?.id) continue;
    const freshRecords = e.allRecords();
    const relevant = openCheckIns(freshRecords, now).some((i) => i.id === current.id) && nextCompleted(freshRecords, current, now)?.id === event.id;
    const shown = relevant && show(current);
    // Dropping the reservation makes a deferred question immediately available on the next visit.
    const checkIn = { ...item.checkIn!, ...(shown ? { askedAfterId: event.id } : {}) };
    delete checkIn.claimUntil;
    await e.commit({
      type: shown ? 'coach.checkInAsked' : 'coach.checkInDeferred', label: shown ? 'Asked the agreed check-in' : 'Deferred the check-in', source: 'system',
      ops: [{ op: 'update', id: item.id, ifRev: current.rev, set: { checkIn } }],
    });
    if (shown) return current;
    return undefined;
  }
}
