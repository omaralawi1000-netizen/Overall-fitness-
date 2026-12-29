/**
 * DRAFT contract (docs/contracts.md): running an engine command from the one list.
 *
 * Until each command has its own implementation, an engine command runs through the Coach's tested pipeline
 * (src/coach/actions.ts: validate, check against the data as it is, apply as one Undo-able action, verify by reading
 * back). The request id is the action id, so a retry gets the first answer instead of a second change.
 */
import { apply, check, readProposal, type Proposal } from '../coach/actions';
import { planStamp, planSteps } from '../coach/change-plan';
import type { Engine } from '../engine/engine';
import { ACTIVITY_NAMES } from '../engine/logActivity';
import { dayKeyAt } from '../engine/time';
import { readRequest, SURFACE_SOURCE, type CommandAnswer } from './commands';

/**
 * Actions the AI's reader has no branch for, because a model never proposes them: logging a set by words (the target
 * and revision come from his workout) and quieting a topic (his own ask). Their checked parameters are the proposal.
 */
export const LOCAL_ONLY: ReadonlySet<string> = new Set(['log_set', 'undo_set_log', 'quiet_check_ins', 'log_foods', 'log_activity', 'start_workout', 'move_planned', 'undo_last', 'change_plan', 'fix_sets', 'copy_foods']);

/** Optional fields a command may carry that the AI's reader never reads (a model may not set them). */
const READER_SKIPS: Readonly<Record<string, readonly string[]>> = {
  check_in: ['nextStart'], close_check_in: ['outcome'], log_water: ['day'], log_weight: ['day'], log_food: ['day', 'countWord', 'recipeYield'],
};

/** The checked parameters as the phone's own proposal, where the two are shaped differently. */
function localProposal(e: Engine, name: string, p: Record<string, unknown>, o: { now: number; tz: string }): Proposal | { error: string } {
  if (name === 'log_foods') {
    const { foodId, amount, unit, portionId, estimated, ...rest } = p;
    return { ...rest, name, items: [{ foodId, qty: { amount, unit, ...(portionId ? { portionId } : {}) }, ...(estimated ? { estimated } : {}) }] } as Proposal;
  }
  if (name === 'log_activity') {
    const { distanceM, ...rest } = p;
    if (!Object.hasOwn(ACTIVITY_NAMES, String(p.type))) return { error: `unknown sport ${String(p.type)}` };
    return { ...rest, name, ...(distanceM === undefined ? {} : { distance: { value: Number(distanceM) / 1000, unit: 'km' } }) } as Proposal;
  }
  if (name === 'fix_sets') { const { setId, setRev, ...change } = p; return { name, sets: [{ id: setId, rev: setRev, ...change }] } as Proposal; }
  if (name === 'copy_foods') { const { foodId, times, ...rest } = p; return { ...rest, name, foods: [{ id: foodId, times }] } as Proposal; }
  if (name === 'undo_last') {
    const what = e.actions().find((a) => a.id === p.actionId)?.label;
    return what ? { name, actionId: String(p.actionId), what } : { error: 'no such change' };
  }
  if (name === 'change_plan') {
    const say = (k: string) => String(p[k] ?? ''), records = e.allRecords();
    const steps = [{ change: say('change'), routine: say('routine'), exercise: say('exercise'), to: say('to'), when: say('when') }];
    const made = planSteps(records, steps, { today: dayKeyAt(o.now, o.tz, e.all('settings')[0]?.dayStartHour ?? 0), now: o.now, tz: o.tz, lang: 'en' });
    return 'why' in made ? { error: made.why } : { name, steps, stamp: planStamp(records, made.ops) };
  }
  return { ...p, name } as Proposal;
}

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
  const read = local ? localProposal(e, r.spec.coach, r.request.params, o) : readProposal({ ...r.request.params, name: r.spec.coach });
  if ('error' in read) return { status: 'refused', reason: read.error };
  // The Coach's reader leaves out a few optional fields the AI may not set (a past day, a check-in's outcome). Only
  // those are carried over from the checked parameters; a field the reader normalised away on purpose (plan.skip's
  // routine "all" means every routine) stays away.
  const proposal = { ...read } as Record<string, unknown>;
  for (const k of READER_SKIPS[r.spec.coach] ?? []) if (proposal[k] === undefined && r.request.params[k] !== undefined) proposal[k] = r.request.params[k];
  const checked = check(proposal as unknown as Proposal, 'command', { records: e.allRecords(), ...o });
  if (!checked.ok) return { status: 'refused', reason: checked.reason };
  // the action says where the tap came from (a screen entry is never the Coach's change)
  const done = await apply(e, checked, r.request.requestId, { ...o, source: SURFACE_SOURCE[r.request.source] });
  return 'did' in done ? { status: 'accepted', actionId: done.did.actionId, label: done.did.label } : { status: 'refused', reason: done.failed };
}
