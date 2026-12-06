/**
 * DRAFT contract (docs/contracts.md): running an engine command from the one list.
 *
 * Until each command has its own implementation, an engine command runs through the Coach's tested pipeline
 * (src/coach/actions.ts: validate, check against the data as it is, apply as one Undo-able action, verify by reading
 * back). The request id is the action id, so a retry gets the first answer instead of a second change.
 */
import { apply, check, readProposal } from '../coach/actions';
import type { Engine } from '../engine/engine';
import { readRequest, type CommandAnswer } from './commands';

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
  const proposal = readProposal({ ...r.request.params, name: r.spec.coach });
  if ('error' in proposal) return { status: 'refused', reason: proposal.error };
  const checked = check(proposal, 'command', { records: e.allRecords(), ...o });
  if (!checked.ok) return { status: 'refused', reason: checked.reason };
  const done = await apply(e, checked, r.request.requestId, o);
  return 'did' in done ? { status: 'accepted', actionId: done.did.actionId, label: done.did.label } : { status: 'refused', reason: done.failed };
}
