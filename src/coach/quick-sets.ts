/**
 * "same again", "6 reps", "92.5 x 6", "3x8 90 kg", "8, 8, 7", "bench 95 x 8": said between two sets, with the rest already
 * running. The workout knows the numbers that weren't said, and which of two numbers is the weight: the one near what is
 * planned. So the phone fills them in and set-log.ts saves it.
 */
import type { AnyRecord, SetDone } from '../engine/model';
import { understand } from '../engine/parse';
import { nextSet } from '../engine/training';
import { restLeftMs, setsOf } from '../engine/workout';
import { nextUp } from '../home/running';
import type { ModelReply } from './coach';
import { currentSlot } from './own-log';
import { EFFORT, liftIn, type SetContext } from './set-log';
import { currentWorkouts } from './short-workout';

const GOT = /^(?:(?:and|og|ok|okay|yeah|ja|then|så|i|jeg|just|lige|only|kun|done|færdig|all|alle)[\s,]+)*(?:(?:did|got|hit|made|managed|had|fik|tog|lavede|klarede)\s+)?(?:only\s+|kun\s+)?/iu;
const THIS_TIME = /[\s,]+(?:this time|denne gang|den her gang)$/iu;
/** "I only got 5 on that one": the set he just did */
const THAT_ONE = /[\s,]+(?:(?:on|in|for) (?:this|that) (?:one|set)|i det sæt|på den)$/iu;
const WARM = /^(?:warm(?:ed|ing)?[\s-]?up|opvarmning)[\s,:]+(?=\d)|[\s,(]+(?:warm(?:ed|ing)?[\s-]?up|opvarmning)\)?$/iu;
const words = (d: Pick<SetDone, 'kg' | 'reps' | 'entered'>, reps = d.reps) => `${d.entered ? `${d.entered.value} lb` : d.kg !== undefined ? `${d.kg} kg` : ''}${d.kg !== undefined ? ' for ' : ''}${reps} reps`;
/** "3x8 90 kg", "90 kg 3x8", "3x8" as "3 sets of 90 kg for 8" */
const setsByReps = (body: string, weight: (n: number) => boolean): string => {
  const x = body.replace(/(\d)\s*(?:[x×*]|gange|times)\s*(?=\d)/giu, '$1x');
  const after = /^([1-6])x(\d{1,2})(?:\s*reps?)?(?:[\s,]*(?:at|@|with|of|på|med|af)?\s*(\d[\d.,]*\s*(?:kg|kilos?|lbs?|pounds?)?))?$/iu.exec(x), before = after ? null : /^(\d[\d.,]*\s*(?:kg|kilos?|lbs?|pounds?)?)[\s,]+(?:for\s+)?([1-6])x(\d{1,2})$/iu.exec(x);
  if (before) return `${before[2]} sets of ${before[1]} for ${before[3]}`;
  if (!after || (!after[3] && [after[1], after[2]].some((n) => weight(Number(n))))) return body;
  return `${after[1]} sets of ${after[3] ? `${after[3]} for ` : ''}${after[2]}`;
};

/** The same line with every number in it, several sets at once, or nothing when it isn't one of these. */
export function fullSet(records: AnyRecord[], context: SetContext, text: string, now: number, today: string): string | ModelReply['actions'] | undefined {
  const open = currentWorkouts(records, now).filter((s) => s.state === 'active');
  if (open.length !== 1 || text.length > 60 || /\?/u.test(text)) return;
  const said = text.trim().replace(/[.!]+$/u, '').replace(THIS_TIME, '');
  // straight after a set was saved: "no, 5 reps" puts that one right
  const wrong = context.lastLoggedSet && context.lastDid?.length === 1 && context.lastDid[0] === 'log_set' && /^(?:no|nej|nope|sorry|undskyld|actually|faktisk|make that|it was|det var)[\s,]+(?=.*\d)/iu.exec(said);
  if (wrong) return `correction: ${said.slice(wrong[0].length).replace(/^(?:only|kun|it was|det var|i mean)\s+/iu, '').replace(/[\s,]+(?:not|ikke)\s+\d.*$/iu, '')}`;
  // while he rests, the last set is the one he just did
  const resting = (restLeftMs(open[0].rest, now) ?? 0) > 0, was = resting && /^(?:the |my |det |mit )?(?:last|sidste) (?:set|one|sæt) (?:was|var)\s+(?=\d)/iu.exec(said);
  if (was && context.lastLoggedSet) return `correction: ${said.slice(was[0].length)}`;
  const effort = EFFORT.exec(said)?.[0] ?? '', warm = WARM.test(said);
  const told = said.slice(0, said.length - effort.length).replace(THAT_ONE, '').replace(WARM, '').replace(GOT, '').replace(/^(?:the|det) (?=same|samme)/iu, '').replace(/\+\s*(?=\d)/u, '');
  // "bench 95 x 8", "85x10 bench", "12 pull ups": that lift, else the one he is on
  const lead = /^(\p{L}[\p{L}' -]{2,40}?)\s*[,:]?\s+(\d.*)$/iu.exec(told), tail = /^(\d.*?)\s+(\p{L}[\p{L}' -]{3,40})$/iu.exec(told), name = lead?.[1] ?? tail?.[2] ?? '';
  const lift = name && !/^(?:same weight|samme vægt)/iu.test(name) ? liftIn(records, name, now) : undefined, body = lift ? lead?.[2] ?? (/^\d{1,2}$/u.test(tail![1]) ? `${tail![1]} reps` : tail![1]) : told;
  const mine = lift ? setsOf(records, open[0].id).find((g) => g.slot.exerciseId === lift) : undefined, set = mine?.sets.find((s) => !s.done && !s.skipped && !s.trimmed);
  const slot = lift ? mine : currentSlot(records, open[0].id), up = lift ? (set ? nextUp(records, open[0], { slot: mine!.slot, set }) : undefined) : nextUp(records, open[0], nextSet(records, open[0].id));
  const last = slot?.sets.filter((s) => s.done && s.type === 'working').sort((a, b) => b.done!.at - a.done!.at || b.order - a.order)[0]?.done;
  // a moment after a set was saved, "that one" is that set and not the next: the Coach's to read
  if (THAT_ONE.test(said) && last && now - last.at < 90_000) return;
  const planned = [up?.kg, last?.kg, ...(slot?.sets.map((s) => s.planned?.kg) ?? [])].filter((x): x is number => !!x), near = (kg: number) => planned.some((x) => Math.abs(kg - x) <= 0.4 * x);
  const free = up?.x.logType === 'bodyweightReps';
  const one = (d: Pick<SetDone, 'kg' | 'reps' | 'entered'>) => `${lift ? `${name} ` : d.kg === undefined ? 'log this set: ' : ''}${words(d)}${effort}`;
  /** each number of reps, and how many sets of it */
  const several = (reps: [reps: number, sets: number][], kg = up?.kg) => (slot && !effort && (kg !== undefined ? near(kg) || warm : free) ? reps.map(([n, sets]) => ({ how: 'do' as const, name: 'log_sets' as const, exercise: `${slot.slot.exerciseId}${warm ? ' warm-up' : ''}`, sets, reps: n, kg: kg ?? 0, day: today })) : undefined);
  const weight = /^(?:the )?(?:same weight|samme vægt)[\s,]*(?:(?:for|and|og|but|men|med)\s+)?(?:only\s+|kun\s+)?(\d{1,3})(?:\s*(?:reps?|gange|gentagelser))?$/iu.exec(body);
  if (weight) return last && one({ ...last, reps: Number(weight[1]) });
  // "8, 8, 7": the weight shown, set after set
  const list = /^\d{1,2}(?:\s*(?:,|,?\s(?:and|og|then|så)\s)\s*\d{1,2})+(?:\s*reps?)?$/iu.test(body) ? body.match(/\d+/gu)!.map(Number) : [];
  if (list.length > 2 || (list.length && !list.some(near))) return several(list.map((n) => [n, 1]));
  const full = setsByReps(body, near);
  const many = /^(\d)\s*(?:sets?|sæt)\s*(?:of|af|at|x|med|:)?\s*(.+)$/iu.exec(full), row = /^(.+?(?:for|x|×|times|gange)\s*\d{1,2})((?:(?:\s*,\s*|\s+)(?:(?:and|og|then|så)\s+)?\d{1,2})+)(?:\s*reps?)?$/iu.exec(full);
  const read = understand((many?.[2] ?? row?.[1] ?? full).replace(/(\d\s*(?:kg|lbs?)?)\s*(?:[x×]|gange)\s*(\d)/iu, '$1 x $2'), { workoutOpen: true });
  // "92.5 x 6" doesn't say which is the weight; the workout does
  const which = read.kind === 'ask' && read.why === 'which' ? (read.options ?? []).flatMap((o) => (o.kind === 'command' && o.cmd.kind === 'set' && o.cmd.kg !== undefined && near(o.cmd.kg) ? [o.cmd] : [])) : [];
  const cmd = read.kind === 'command' ? read.cmd : which.length === 1 ? which[0] : undefined;
  if (!cmd) return;
  if (many || row) return cmd.kind === 'set' && cmd.reps ? several(many ? [[cmd.reps, Number(many[1])]] : [cmd.reps, ...(row![2].match(/\d+/gu) ?? []).map(Number)].map((n) => [n, 1]), cmd.kg) : undefined;
  if (cmd.kind === 'same') return last && one(last);
  // done with this set, as the screen shows it. In the rest it can mean the whole workout, so the Coach reads that
  if (cmd.kind === 'done') return up && !resting && /^(?:set )?(?:done|klaret|færdig med sættet)$/iu.test(said) ? one(up) : undefined;
  if (cmd.kind !== 'set' || cmd.reps === undefined) return;
  if (warm) return cmd.kg === undefined ? undefined : several([[cmd.reps, 1]], cmd.kg);
  if (cmd.kg === undefined) return up && (up.kg !== undefined || free) && cmd.reps <= 50 ? one({ ...up, reps: cmd.reps }) : undefined;
  return one(cmd);
}
