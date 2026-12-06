/**
 * DRAFT contract (docs/contracts.md): running an engine command from the one list.
 *
 * Until each command has its own implementation, an engine command runs through the Coach's tested pipeline
 * (src/coach/actions.ts: validate, check against the data as it is, apply as one Undo-able action, verify by reading
 * back). The request id is the action id, so a retry gets the first answer instead of a second change.
 */
import { apply, check, readProposal, type Proposal } from '../coach/actions';
import type { Engine } from '../engine/engine';
import { readRequest, SURFACE_SOURCE, type CommandAnswer } from './commands';

/**
 * Actions the AI's reader has no branch for, because a model never proposes them: logging a set by words (the target
 * and revision come from his workout) and quieting a topic (his own ask). Their checked parameters are the proposal.
 */
export const LOCAL_ONLY: ReadonlySet<string> = new Set(['log_set', 'undo_set_log', 'quiet_check_ins']);

export async function runEngineCommand(e: Engine, raw: unknown, o: { now: number; tz: string }): Promise<CommandAnswer> {
  const r = readRequest(raw);
  if (!r.ok) return { status: 'refused', reason: r.error };
  if (r.spec.owner !== 'engine') return { status: 'refused', reason: `${r.spec.name} is decided by the workout core` };
  if (!r.spec.coach) return { status: 'refused', reason: `${r.spec.name} has no implementation yet` };
  // Answered before (a retry, a double tap): the first answer, before any check of the data as it is now, which the
  // first answer itself may have changed ("the kcal target is already 2,400"). A refusal changed nothing, so it is
  // simply checked again.
  const first = await e.storedChange(r.request.requestId);
  if (first) return { status: 'accepted', actionId: first.action.id, label: first.action.label };
  const local = LOCAL_ONLY.has(r.spec.coach);
  const read = local ? { ...r.request.params, name: r.spec.coach } as Proposal : readProposal({ ...r.request.params, name: r.spec.coach });
  if ('error' in read) return { status: 'refused', reason: read.error };
  // The Coach's reader leaves out a few optional fields the AI may not set (a past day, a check-in's outcome). A
  // command's parameters are already checked against its spec, so every one the reader left out is carried over.
  const proposal = { ...read } as Record<string, unknown>;
  for (const [k, v] of Object.entries(r.request.params)) if (proposal[k] === undefined && v !== undefined) proposal[k] = v;
  const checked = check(proposal as unknown as Proposal, 'command', { records: e.allRecords(), ...o });
  if (!checked.ok) return { status: 'refused', reason: checked.reason };
  // the action says where the tap came from (a screen entry is never the Coach's change)
  const done = await apply(e, checked, r.request.requestId, { ...o, source: SURFACE_SOURCE[r.request.source] });
  return 'did' in done ? { status: 'accepted', actionId: done.did.actionId, label: done.did.label } : { status: 'refused', reason: done.failed };
}
