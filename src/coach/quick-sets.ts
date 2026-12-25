/**
 * "same again", "6 reps", "92.5 x 6", "same weight, 5 reps", "3 sets of 92.5 for 6": said between two sets, with the rest
 * already running. The workout knows the numbers that weren't said, so the phone fills them in and set-log.ts saves it.
 */
import type { AnyRecord, SetDone } from '../engine/model';
import { understand } from '../engine/parse';
import { restLeftMs } from '../engine/workout';
import { nextUp } from '../home/running';
import type { ModelReply } from './coach';
import { currentSlot } from './own-log';
import type { SetContext } from './set-log';
import { currentWorkouts } from './short-workout';

const GOT = /^(?:(?:and|og|ok|okay|yeah|ja|then|så|i|jeg|just|lige|only|kun)[\s,]+)*(?:(?:did|got|hit|made|managed|had|fik|tog|lavede|klarede)\s+)?(?:only\s+|kun\s+)?/iu;
const words = (d: Pick<SetDone, 'kg' | 'reps' | 'entered'>, reps = d.reps) => `${d.entered ? `${d.entered.value} lb` : d.kg !== undefined ? `${d.kg} kg` : ''}${d.kg !== undefined ? ' for ' : ''}${reps} reps`;

/** The same line with every number in it, several sets at once, or nothing when it isn't one of these. */
export function fullSet(records: AnyRecord[], context: SetContext, text: string, now: number, today: string): string | ModelReply['actions'] | undefined {
  const open = currentWorkouts(records, now).filter((s) => s.state === 'active');
  if (open.length !== 1 || text.length > 60 || /\?/u.test(text)) return;
  const slot = currentSlot(records, open[0].id), up = nextUp(records, open[0]);
  const last = slot?.sets.filter((s) => s.done && s.type === 'working').sort((a, b) => b.done!.at - a.done!.at || b.order - a.order)[0]?.done;
  const said = text.trim().replace(/[.!]+$/u, '');
  // straight after a set was saved: "no, 5 reps" puts that one right
  const wrong = context.lastLoggedSet && context.lastDid?.length === 1 && context.lastDid[0] === 'log_set' && /^(?:no|nej|nope|sorry|undskyld|actually|faktisk|make that|it was|det var)[\s,]+(?=.*\d)/iu.exec(said);
  if (wrong) return `correction: ${said.slice(wrong[0].length).replace(/^(?:only|kun|it was|det var|i mean)\s+/iu, '')}`;
  // while he rests, the last set is the one he just did
  const was = (restLeftMs(open[0].rest, now) ?? 0) > 0 && /^(?:the |my |det |mit )?(?:last|sidste) (?:set|one|sæt) (?:was|var)\s+(?=\d)/iu.exec(said);
  if (was && context.lastLoggedSet) return `correction: ${said.slice(was[0].length)}`;
  const body = said.replace(GOT, '').replace(/^(?:the|det) (?=same|samme)/iu, '');
  const weight = /^(?:the )?(?:same weight|samme vægt)[\s,]*(?:(?:for|and|og|but|men|med)\s+)?(?:only\s+|kun\s+)?(\d{1,3})(?:\s*(?:reps?|gange|gentagelser))?$/iu.exec(body);
  if (weight) return last && words(last, Number(weight[1]));
  const many = /^(\d)\s*(?:sets?|sæt)\s*(?:of|af|at|x|med|:)?\s*(.+)$/iu.exec(body), row = /^(.+?(?:for|x|×|times|gange)\s*\d{1,2})((?:(?:\s*,\s*|\s+)(?:(?:and|og|then|så)\s+)?\d{1,2})+)(?:\s*reps?)?$/iu.exec(body);
  const read = understand((many?.[2] ?? row?.[1] ?? body).replace(/(\d)\s*[x×]\s*(\d)/iu, '$1 x $2'), { workoutOpen: true });
  const near = (kg?: number) => kg !== undefined && up?.kg !== undefined && Math.abs(kg - up.kg) <= 0.4 * up.kg;
  // "92.5 x 6" doesn't say which is the weight; the workout does
  const which = read.kind === 'ask' && read.why === 'which' ? (read.options ?? []).flatMap((o) => (o.kind === 'command' && o.cmd.kind === 'set' && near(o.cmd.kg) ? [o.cmd] : [])) : [];
  const cmd = read.kind === 'command' ? read.cmd : which.length === 1 ? which[0] : undefined;
  if (!cmd) return;
  if ((many || row) && slot && cmd.kind === 'set' && cmd.reps && (cmd.kg ?? up?.kg) && near(cmd.kg ?? up?.kg)) {
    const kg = cmd.kg ?? up!.kg!, reps = many ? undefined : [cmd.reps, ...(row![2].match(/\d+/gu) ?? []).map(Number)];
    const one = (n: number, sets: number) => ({ how: 'do' as const, name: 'log_sets' as const, exercise: slot.slot.exerciseId, sets, reps: n, kg, day: today });
    return reps ? reps.map((n) => one(n, 1)) : [one(cmd.reps, Number(many![1]))];
  }
  if (many || row) return;
  if (cmd.kind === 'same') return last && words(last);
  // done with this set, as the screen shows it. In the rest it can mean the whole workout, so the Coach reads that
  if (cmd.kind === 'done') return up && !((restLeftMs(open[0].rest, now) ?? 0) > 0) && /^(?:set )?(?:done|klaret|færdig med sættet)$/iu.test(said) ? words(up) : undefined;
  if (cmd.kind !== 'set' || cmd.reps === undefined) return;
  if (cmd.kg === undefined) return up && (up.kg !== undefined || up.x.logType === 'bodyweightReps') && cmd.reps <= 50 ? words({ ...up, reps: cmd.reps }) : undefined;
  return which.length ? words(cmd) : undefined;
}
