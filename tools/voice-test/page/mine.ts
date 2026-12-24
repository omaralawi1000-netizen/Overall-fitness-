/**
 * Omar's own log from old Aven for the voice test (his yes, 24 Dec 18:30: "Yes, it's okay"). The files stay where they are on
 * the PC and are only read; what a talk changes is in this page's own copy, which is made anew each time the page opens.
 */
import { bringIn, readBackupFile } from '../../../src/engine/backupFile';
import type { Engine } from '../../../src/engine/engine';
import type { AnyRecord } from '../../../src/engine/model';
import { dayKeyAt, diffDays } from '../../../src/engine/time';
import { buildFacts, renderFacts } from '../../../src/coach/facts';
import { dated } from '../../../src/coach/look-back';

export interface Backup { at: number; text: string }

/** Brings the backups in, oldest first, and gives the last day they know. */
export async function bringMine(e: Engine, files: Backup[]): Promise<string | undefined> {
  const { now, tz } = e.moment(), today = dayKeyAt(now, tz), ago = (d: string) => { const n = diffDays(today, d); return n === 1 ? 'yesterday' : `${n} days ago`; };
  let until: string | undefined;
  for (const f of [...files].sort((a, b) => a.at - b.at)) {
    const plan = await readBackupFile(e, f.text, { now, tz });
    if (!plan.ok) throw new Error(plan.lines[0]);
    const { status } = await bringIn(e, plan);
    if (status !== 'saved' && status !== 'noop') throw new Error('Your old Aven backup could not be read in.');
    until = dayKeyAt(f.at, tz);
  }
  if (!until || until >= today) return until;
  // the voice and the thinking behind it both read what is remembered about them
  await e.commit({ type: 'import', label: 'how old the log is', source: 'import', ops: [{ op: 'create', record: {
    id: 'm-copy', kind: 'memory', topic: 'about', scope: 'standing', validFrom: until, lastSeen: now, origin: 'said',
    text: `ABOUT THIS LOG: it is a copy of my old app, and the copy ends on ${dated(until)}, ${ago(until)}. What I trained, ate, slept and weighed after that day is not in it: unknown, not missed, so don't treat it as a break: "lighter, back after a break" on this sheet only comes from the copy ending, so ask me what I lifted last before you use such a weight. The plan and targets are from then too. When you use a number from it, say it is from back then ("late October you did...") and never as this week or my last workout. When it matters what I do now, ask me.`,
  } as never }] });
  return until;
}

/** the parts of the sheet that say how things were going; the rest stands on today's sheet */
const THEN = /^(?:FINDINGS|LAST 28 DAYS|FINISHED SESSIONS|LIFTS|LATEST LOGGED SLEEP|SLEEP|WEIGHT)/u;
const ROOM = 12_000;

/** How things stood on the last day of an old copy, counted by the app itself: today's sheet has only empty weeks. */
export function asItStood(records: AnyRecord[], until: string | undefined, now: number, tz: string): string {
  if (!until || diffDays(dayKeyAt(now, tz), until) < 7) return '';
  const then = Date.parse(`${until}T20:00:00Z`), kept = records.filter((r) => r.kind !== 'memory' && r.kind !== 'plan');
  const blocks: string[] = [];
  let keep = false;
  for (const line of renderFacts(buildFacts(kept, { now: then, tz })).split('\n')) {
    if (/^[A-Z]{3}/u.test(line)) keep = THEN.test(line);
    if (keep) blocks.push(line);
  }
  return `\n\nAS IT STOOD ON ${dated(until)}, the last day of the copy. "Last 7 days", "this week" and "next" below mean that week, not now: say "back then" or name the month.\n${blocks.join('\n')}`.slice(0, ROOM);
}
