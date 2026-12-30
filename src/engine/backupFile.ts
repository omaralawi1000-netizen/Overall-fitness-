/**
 * One "Bring in a backup" for any file Omar picks: an old Aven backup or an Aven 2 backup. Reads it, says in plain words
 * what would come over, and writes nothing until `bringIn` is called (one action, one Undo, a last-known-good copy first).
 * An Aven 2 backup is merged (newer wins, deletes on this phone stay deleted), never a replace: replace stays a separate,
 * deliberate choice. Used by the phone app (src/native/data/backups.ts).
 */
import type { Engine, Result } from './engine';
import type { Action, AnyRecord } from './model';
import { capped, countLines, nameList, wayList } from './import-words';
import { onlyTalk } from './mergeOld';
import { holds, parseBackup, previewRestore, restore, type BackupFile } from './backup';
import { dryRun, mapOld, readOldBackup, runImport, type Report } from './importOld';
import { dateWords, dayKeyAt, momentWords } from './time';
import { countOf, heldWords } from './units';
import { readLine, type JournalLine } from '../contracts/journal';
import { notRecorded, recordJournal, type Recorded } from '../contracts/record';

/** When a backup was made, on this phone's clock (the file keeps UTC) and in the words the list of copies uses. */
function madeAt(iso: unknown, o: { now: number; tz: string }): string {
  const ms = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isFinite(ms) ? momentWords(ms, o.now, o.tz) : 'an unknown time';
}

export type BackupPlan =
  | { ok: true; kind: 'oldAven'; lines: string[]; writes: number; report: Report; /** when it was saved, if the file says */ at?: number }
  | { ok: true; kind: 'aven2'; lines: string[]; writes: number; backup: BackupFile; journal?: { lines: JournalLine[]; after: Record<string, number>; tz: string } }
  | { ok: false; lines: string[] };

export async function readBackupFile(e: Engine, text: string, o: { now: number; tz: string; /** the Coach's conversation here is only its first questions, or none */ firstTalk?: boolean }): Promise<BackupPlan> {
  const old = readOldBackup(text);
  if (old.ok) {
    const r = await dryRun(e, mapOld(old.data, { now: o.now, tz: o.tz, asOf: old.asOf, photos: old.photos, chat: old.chat }), { revive: true });
    const lines = [
      `An old Aven backup with ${r.summary}. Saved ${old.asOf ? momentWords(old.asOf, o.now, o.tz) : 'at an unknown time'}.`,
      ...countLines({ add: r.toAdd, change: r.toUpdate, away: r.toRemove, same: r.already, gone: r.deletedHere }),
      ...r.said,
    ];
    for (const s of r.skipped) lines.push(`Not brought over: ${s.count} × ${s.what}. ${s.why}`);
    return { ok: true, kind: 'oldAven', lines, writes: r.writes, report: r, ...(old.asOf ? { at: old.asOf } : {}) };
  }
  const p = await parseBackup(text);
  if (!p.ok) {
    // the old-Aven reader only knows "not old Aven"; an Aven 2 reader's reason is the useful one, unless the file is old Aven's in a newer format
    const detail = p.problem === 'oldAven' ? old.detail : p.detail;
    return { ok: false, lines: [`${detail} Nothing was changed.`] };
  }
  const actions = await e.allActions(), v = previewRestore(e, p.backup, actions), first = o.firstTalk && !!onlyTalk(e.allRecords(), actions);
  const { writes } = v;
  // a recovery file: the live workout's lines its history didn't hold yet, recorded once the file is in
  const raw = p.backup.extras?.journal;
  const read = (raw?.lines ?? []).map(readLine);
  const known = read.filter((x) => x.ok).map((x) => x.value);
  const journal = await notRecorded(e, known, { ...raw?.after });
  return {
    ok: true, kind: 'aven2', writes: writes + journal.length, backup: p.backup,
    lines: [
      `An Aven 2 backup from ${madeAt(v.exportedAt, o)} with ${v.summary}.`,
      ...countLines({ add: v.newHere, change: v.newerInFile, away: v.removed.length + v.way.length, same: v.same, kept: v.newerOnPhone, gone: v.deletedOnPhone }),
      ...(v.removed.length ? [`Deleted in the backup, so it goes here too: ${nameList(v.removed, new Map(e.allRecords().map((r) => [r.id, r])))}.`] : []),
      ...(v.back.length ? [`Deleted here, but back because something that comes in uses it: ${nameList(v.back, new Map())}.`] : []),
      ...(v.both.length ? [`Changed on both phones, so the later change counts: ${nameList(v.both, new Map(e.allRecords().map((r) => [r.id, r])))}.`] : []),
      ...(v.way.length ? [`The Coach made these here, and they go for what the backup has: ${wayList(v.way, new Map(e.allRecords().map((r) => [r.id, r])))}.`] : []),
      ...(v.week ? ['Your week: the one in the backup comes in for the one you have here.'] : []),
      ...(v.settings.took.length ? [`Your settings: ${capped(v.settings.took, 8).join(', ').replace(/(?<=^|, )\p{Lu}(?=\p{Ll})/gu, (x) => x.toLowerCase())}.`] : []), ...v.settings.kept.map((t) => `Kept yours: ${t}`),
      ...(p.backup.extras?.coach && Object.keys(p.backup.extras.coach).length ? [first ? 'It also holds your Coach conversation, which comes back too.' : 'It also holds the Coach conversation, which comes back only if this phone has none yet.'] : []),
      ...(journal.length ? [`It also holds ${journal.length} step${journal.length === 1 ? '' : 's'} of a workout not yet in history; they go in after the file.`] : []),
      ...(read.length > known.length ? [`${read.length - known.length} workout step${read.length - known.length === 1 ? '' : 's'} in the file need a newer Aven 2 and stay out.`] : []),
    ],
    ...(journal.length && raw ? { journal: { lines: known, after: { ...raw.after }, tz: o.tz } } : {}),
  };
}

/** The same for the Coach, in a breath: what they get back. The lines above are the details. */
export function inShort(p: Extract<BackupPlan, { ok: true }>, o: { now: number; tz: string; lang: 'en' | 'da' }): string {
  const old = p.kind === 'oldAven', da = o.lang === 'da', at = old ? p.at : Date.parse(p.backup.exportedAt), held = heldWords(old ? p.report.mapped.records : p.backup.records, o.lang);
  const from = at && Number.isFinite(at) ? `${da ? ' fra' : ' from'} ${dateWords(dayKeyAt(at, o.tz), dayKeyAt(o.now, o.tz), o.lang)}` : '', left = old && p.report.skipped.length > 0;
  return `${da ? 'Din backup' : 'Your backup'}${from}${held ? `: ${held}.` : '.'}${left ? (da ? ' Lidt småting kan ikke komme med. Det ligger stadig i din gamle Aven.' : ' A few small things can’t come along. They are still in your old Aven.') : ''}`;
}

/**
 * Write what `readBackupFile` showed. Re-decided inside the write, so anything that changed meanwhile is respected. A
 * recovery file's workout lines are then recorded from where the file's history stood (`journal`: how far each got).
 */
export async function bringIn(e: Engine, plan: Extract<BackupPlan, { ok: true }>): Promise<Result & { journal?: Recorded; /** how many of the workout's waiting steps went in */ steps?: number; said?: string[] }> {
  if (plan.kind === 'oldAven') return runImport(e, plan.report);
  const r = await restore(e, plan.backup, 'merge');
  if (!plan.journal || (r.status !== 'saved' && r.status !== 'noop')) return r;
  const { lines, tz, after } = plan.journal, waiting = await notRecorded(e, lines, after), journal = await recordJournal(e, lines, { tz, after });
  const steps = waiting.filter((l) => l.seq <= journal[l.workoutId].through).length;
  // a set that couldn't be written is never passed over in silence (Codex, 29 Dec: the phone filled up right after the records)
  const left = waiting.length - steps, why = Object.values(journal).find((j) => j.parked)?.parked?.why;
  const said = [...(steps ? [`${steps} step${steps === 1 ? '' : 's'} of the workout went in.`] : []),
    ...(left ? [`${left} step${left === 1 ? '' : 's'} of the workout did not go in${why ? ` (${why.replace(/[.]$/u, '')})` : ''}. Bring the same file in again to finish it.`] : [])];
  return { ...r, journal, ...(steps ? { steps } : {}), ...(said.length ? { said } : {}) };
}

/**
 * The newest file the person brought in that is still in, out of the latest changes (newest first). What a screen says about
 * it comes from here when it opens, so it is true however the last one went: finished with the page closed, or never written
 * because the phone ended the app. An import that ran by itself is not theirs to be told about.
 */
export const lastBroughtIn = (actions: readonly Action[], since: number): Action | undefined =>
  actions.find((a) => aFile(a) && !a.undoneBy && a.at >= since);
const aFile = (a: Action) => (a.type === 'import.oldAven' || a.type.startsWith('restore.')) && !a.auto && a.changes.length > 0;

/**
 * The last Undo of one of those files, while it can still be put back: nothing else was brought in since,
 * and it wasn't put back already. `file`: the change it took back.
 */
export function lastTakenBack(actions: readonly Action[], since: number): { file: Action; undo: Action } | undefined {
  if (!actions.find(aFile)?.undoneBy) return undefined;
  const files = new Map(actions.filter(aFile).map((a) => [a.id, a])), undo = actions.find((a) => a.type === 'undo' && !a.undoneBy && files.has(a.undoes!));
  return undo && undo.at >= since ? { file: files.get(undo.undoes!)!, undo } : undefined;
}

/** What the Undo of `actionId` does: records that leave, come back, and go back to what they were. The question and the answer both
 * count from here: it asked about 1,642 records and then said 1,649 (OnePlus, 27 Dec). */
async function whatMoves(e: Engine, actionId: string) {
  const look = await e.lookAtUndo(actionId);
  if (!look?.planned.changes.length) return undefined;
  const records = new Map(e.allRecords().map((x) => [x.id, x])), live = (id: string) => { const r = records.get(id); return !!r && !r.deleted; };
  const next = [...look.planned.next.values()], goes = next.filter((r) => r.deleted && live(r.id)).length, back = next.filter((r) => !r.deleted && !live(r.id)).length;
  return { look, records, goes, back, as: next.length - goes - back, what: holds(next.flatMap((r) => { const x = r.deleted && live(r.id) ? records.get(r.id) : undefined; return x ? [x] : []; })) };
}

/** What taking a file back would do now, asked before it: `title` is the question, `lines` what goes and what stays. */
export async function askTakeBack(e: Engine, actionId: string): Promise<{ title: string; lines: string[] } | undefined> {
  const moves = await whatMoves(e, actionId);
  if (!moves) return undefined;
  const { look, records, goes, back, as, what } = moves;
  const stay = stays(look.conflicts, records);
  return {
    title: goes ? `Take back ${countOf(goes, 'record')}?` : `Take back ${countOf(back + as, 'change')}?`,
    lines: [
      goes ? `${goes === 1 ? 'It came in with this backup and leaves' : 'They came in with this backup and leave'} this phone${what ? `: ${what}` : ''}. Everything you logged yourself stays.` : 'Everything you logged yourself stays.',
      ...(as || back ? [`${[...(as ? [`${countOf(as, 'record')} ${as === 1 ? 'goes' : 'go'} back to what ${as === 1 ? 'it was' : 'they were'}`] : []), ...(back ? [`${countOf(back, 'record')} the backup took away ${back === 1 ? 'comes' : 'come'} back`] : [])].join(', and ')}.`.replace(/^./, (x) => x.toUpperCase())] : []),
      ...(stay ? [`These stay, because you changed or used them since: ${stay}.`] : []),
    ],
  };
}
const stays = (conflicts: readonly { id: string }[] | undefined, records: Map<string, AnyRecord>) => {
  const left = [...new Set((conflicts ?? []).map((c) => c.id))].flatMap((id) => { const x = records.get(id); return x && !x.deleted ? [x] : []; });
  return left.length ? nameList(left, records) : '';
};

/**
 * Take an import or a restore back, as far as it can go without losing anything made since: what the person changed, and
 * whatever that hangs on (the whole workout of a set they added, the exercise of a routine they made), stays, and the
 * lines name it. The plain `engine.undo` stops instead when there is anything like that.
 */
export async function undoBringIn(e: Engine, actionId: string): Promise<{ r: Result; lines: string[] }> {
  const m = await whatMoves(e, actionId), r = await e.undo(actionId, { skipConflicts: true });
  if (r.status === 'failed') return { r, lines: [r.error!.message] };
  const stayed = stays(r.conflicts, new Map(e.allRecords().map((x) => [x.id, x])));
  return { r, lines: [r.status === 'saved' ? `Taken back: ${m?.goes ? countOf(m.goes, 'record') : countOf(r.action!.changes.length, 'change')}.` : 'There was nothing to take back.', ...(stayed ? [`These stayed, because you changed or used them since: ${stayed}.`] : [])] };
}

/** A file that was taken back, in again just as it was: what the person changed meanwhile stays, and the lines name it. */
export async function putBackIn(e: Engine, undoId: string): Promise<{ r: Result; lines: string[] }> {
  const m = await whatMoves(e, undoId), r = await e.undo(undoId, { skipConflicts: true });
  if (r.status === 'failed') return { r, lines: [r.error!.message] };
  const stayed = stays(r.conflicts, new Map(e.allRecords().map((x) => [x.id, x])));
  return { r, lines: [r.status === 'saved' ? `Put back: ${m?.back ? countOf(m.back, 'record') : countOf(r.action!.changes.length, 'change')}.` : 'There was nothing to put back.', ...(stayed ? [`These are as you left them: ${stayed}.`] : [])] };
}
