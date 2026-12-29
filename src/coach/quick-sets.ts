/**
 * "same again", "6 reps", "92.5 x 6", "3x8 90 kg", "8, 8, 7", "bench 95 x 8": said between two sets, with the rest already
 * running. The workout knows the numbers that weren't said, and which of two numbers is the weight: the one near what is
 * planned. So the phone fills them in and set-log.ts saves it.
 */
import type { AnyRecord, SetDone, WorkSet } from '../engine/model';
import { understand } from '../engine/parse';
import { blockOf, exerciseInfo, exerciseName, lastTime, nextSet } from '../engine/training';
import { fmtNum } from '../engine/units';
import { restLeftMs, setsOf } from '../engine/workout';
import { nextUp } from '../home/running';
import type { ModelReply } from './coach';
import { currentSlot } from './own-log';
import { EFFORT, inWords, liftIn, setDoubt, type SetContext } from './set-log';
import { currentWorkouts } from './short-workout';

const GOT = /^(?:(?:and|og|ok|okay|yeah|ja|then|så|i|jeg|just|lige|only|kun|done|færdig|all|alle)[\s,]+)*(?:(?:did|got|hit|made|managed|had|fik|tog|lavede|klarede)\s+)?(?:only\s+|kun\s+)?/iu;
const THIS_TIME = /[\s,]+(?:this time|denne gang|den her gang)$/iu;
/** "I only got 5 on that one": the set he just did */
const THAT_ONE = /[\s,]+(?:(?:on|in|for) (?:this|that) (?:one|set)|i det sæt|på den)$/iu;
const WARM = /^(?:warm(?:ed|ing)?[\s-]?up|opvarmning)[\s,:]+(?=\d)|(?<=\p{L})\s+(?:warm(?:ed|ing)?[\s-]?up|opvarmning)[\s,:]+(?=\d)|[\s,(]+(?:warm(?:ed|ing)?[\s-]?up|opvarmning)\)?$/iu;
const words = (d: Pick<SetDone, 'kg' | 'reps' | 'entered'>, reps = d.reps) => `${d.entered ? `${d.entered.value} lb` : d.kg !== undefined ? `${d.kg} kg` : ''}${d.kg !== undefined ? ' for ' : ''}${reps} reps`;
const PAIR = /^(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)$/iu;
/** "3x8 90 kg", "90 kg 3x8", "3x8" as "3 sets of 90 kg for 8" */
const setsByReps = (body: string, weight: (n: number) => boolean): string => {
  const x = body.replace(/(\d)\s*(?:[x×*]|gange|times)\s*(?=\d)/giu, '$1x');
  const after = /^([1-6])x(\d{1,2})(?:\s*reps?)?(?:[\s,]*(?:at|@|with|of|på|med|af)?\s*(\d[\d.,]*\s*(?:kg|kilos?|lbs?|pounds?)?))?$/iu.exec(x), before = after ? null : /^(\d[\d.,]*\s*(?:kg|kilos?|lbs?|pounds?)?)[\s,]+(?:for\s+)?([1-6])x(\d{1,2})$/iu.exec(x);
  if (before) return `${before[2]} sets of ${before[1]} for ${before[3]}`;
  if (!after || (!after[3] && [after[1], after[2]].some((n) => weight(Number(n))))) return body;
  return `${after[1]} sets of ${after[3] ? `${after[3]} for ` : ''}${after[2]}`;
};

/** The same line with every number in it (and the lift it is for, when that isn't the next one), an answer of its own, or
 * nothing when it isn't one of these. */
export function fullSet(records: AnyRecord[], context: SetContext, text: string, now: number, today: string, { da, noKey, lift: forLift }: { da?: boolean; noKey?: boolean; /** the exercise, when it is known already: the line is only numbers */ lift?: string } = {}): { text: string; lift?: string } | ModelReply | undefined {
  const open = currentWorkouts(records, now).filter((s) => s.state === 'active');
  if (open.length !== 1 || text.length > 60 || /\?/u.test(text)) return;
  // "82,5 x 8": the comma belongs to the weight, and is no list of two
  const said = text.trim().replace(/(?<![\d.,])(\d{2,3}),(5|25|75)(?=\s*(?:kg|kilos?|lbs?|[x×*]|for|gange))/iu, '$1.$2').replace(/[.!]+$/u, '').replace(THIS_TIME, '');
  // straight after a set was saved: "no, 5 reps" puts that one right
  const wrong = context.lastLoggedSet && context.lastDid?.length === 1 && context.lastDid[0] === 'log_set' && /^(?:no|nej|nope|sorry|undskyld|wait|vent|actually|faktisk|make that|it was|det var|that was|(?:the |my )?last (?:one|set) was|(?:det |mit )?sidste (?:sæt )?var)[\s,]+(?=.*\d)/iu.exec(said);
  if (wrong) {
    const right = said.slice(wrong[0].length).replace(/^(?:(?:no|nej|wait|vent|sorry|undskyld|only|kun|it was|that was|det var|i mean|make that)[\s,]+)+/iu, '').replace(/[\s,]+(?:not|ikke)\s+\d.*$/iu, '');
    // "no, 82.5" is no number of reps, so it is the weight
    const kilos = /^\d+(?:[.,]\d+)?$/u.test(right) && (/[.,]/u.test(right) || Number(right) > 30), before = kilos || PAIR.test(right) ? records.find((r): r is WorkSet => r.id === context.lastLoggedSet!.id && r.kind === 'set')?.done : undefined;
    // "85 x 6": the heavier number is the weight
    const [, a, b] = PAIR.exec(right) ?? [], unit = before?.entered ? 'lb' : 'kg';
    return { text: `correction: ${!before?.kg ? right : a ? `${Math.max(Number(a), Number(b))} ${unit} for ${Math.min(Number(a), Number(b))}` : `${right} ${unit}`}` };
  }
  // while he rests, the last set is the one he just did
  const resting = (restLeftMs(open[0].rest, now) ?? 0) > 0, was = resting && /^(?:the |my |det |mit )?(?:last|sidste) (?:set|one|sæt) (?:was|var)\s+(?=\d)/iu.exec(said);
  if (was && context.lastLoggedSet) return { text: `correction: ${said.slice(was[0].length)}` };
  const effort = EFFORT.exec(said)?.[0] ?? '', warm = WARM.test(said);
  const told = said.slice(0, said.length - effort.length).replace(THAT_ONE, '').replace(WARM, ' ').trim().replace(GOT, '').replace(/^(?:the|det) (?=same|samme)/iu, '').replace(/\+\s*(?=\d)/u, '');
  // "bench 95 x 8", "85x10 bench", "12 pull ups": that lift, else the one he is on
  const lead = /^(\p{L}[\p{L}' -]{2,40}?)\s*[,:]?\s+(\d.*)$/iu.exec(told), tail = /^(\d.*?)\s+(\p{L}[\p{L}' -]{3,40})$/iu.exec(told), name = lead?.[1] ?? tail?.[2] ?? '';
  const lift = forLift ?? (name && !/^(?:same weight|samme vægt)/iu.test(name) ? liftIn(records, name, now) : undefined), body = lift && !forLift ? lead?.[2] ?? (/^\d{1,2}$/u.test(tail![1]) ? `${tail![1]} reps` : tail![1]) : told;
  const mine = lift ? setsOf(records, open[0].id).find((g) => g.slot.exerciseId === lift) : undefined, set = mine?.sets.find((s) => !s.done && !s.skipped && !s.trimmed);
  const slot = lift ? mine : currentSlot(records, open[0].id), up = lift ? (set ? nextUp(records, open[0], { slot: mine!.slot, set }) : undefined) : nextUp(records, open[0], nextSet(records, open[0].id));
  const lang = da ? 'da' : 'en', nameOf = (id: string) => exerciseName(exerciseInfo(id, records), lang), reply = (en: string, dk: string, actions: ModelReply['actions'] = []): ModelReply => ({ say: da ? dk : en, actions });
  type Group = NonNullable<typeof slot>;
  const groups: Group[] = setsOf(records, open[0].id).map((g) => ({ ...g, left: g.sets.filter((s) => !s.done && !s.skipped && !s.trimmed) }));
  const left = (g?: Group) => !!g?.sets.some((s) => !s.done && !s.skipped && !s.trimmed && s.type === 'working');
  const newest = (g: Group) => g.sets.filter((s) => s.done && s.type === 'working').sort((a, b) => b.done!.at - a.done!.at || b.order - a.order)[0] as (WorkSet & { done: SetDone }) | undefined;
  const last = slot && newest(slot)?.done;
  // the set he just did, wherever in the workout: in a pair the next set is another lift, and "same again" is about this one
  const just = groups.flatMap((g) => { const s = newest(g); return s ? [{ g, done: s.done }] : []; }).sort((a, b) => b.done.at - a.done.at || b.g.slot.order - a.g.slot.order)[0];
  // a moment after a set was saved, "that one" is that set and not the next: the Coach's to read
  if (THAT_ONE.test(said) && last && now - last.at < 90_000) return;
  const planned = [up?.kg, last?.kg, ...(slot?.sets.map((s) => s.planned?.kg) ?? [])].filter((x): x is number => !!x), near = (kg: number) => planned.some((x) => Math.abs(kg - x) <= 0.4 * x);
  const free = up?.x.logType === 'bodyweightReps';
  const one = (d: Pick<SetDone, 'kg' | 'reps' | 'entered'>, id = lift) => ({ text: `${d.kg === undefined && !id ? 'log this set: ' : ''}${words(d)}${effort}`, ...(id ? { lift: id } : {}) });
  const row = (id: string, sets: number, reps: number, kg = 0) => ({ name: 'log_sets' as const, exercise: id, sets, reps, kg, day: today });
  /** the heaviest working set a lift has had, today or last time or in the plan: a warm-up lies under it */
  const top = (g: Group) => Math.max(0, ...g.sets.filter((s) => s.type === 'working').flatMap((s) => [s.planned?.kg ?? 0, s.done?.kg ?? 0]), ...lastTime(records, g.slot.exerciseId, open[0].id, blockOf(records, g.slot)).map((s) => s.kg ?? 0));
  const bodily = (g: Group) => exerciseInfo(g.slot.exerciseId, records).logType === 'bodyweightReps';
  /** nothing left of that lift: one more is asked about, by its name and with what comes next */
  const extra = (g: Group, d: Pick<SetDone, 'kg' | 'reps' | 'entered'>): ModelReply => {
    const after = groups.find((x) => x.slot.id === slot?.slot.id && x.slot.id !== g.slot.id && left(x)), name = nameOf(g.slot.exerciseId);
    return reply(`Every ${name} set is done${after ? `, next is ${nameOf(after.slot.exerciseId)}` : ''}. Shall I log one more ${name}, ${inWords(d, 'en', bodily(g))}?`,
      `Alle sæt i ${name} er taget${after ? `, næste er ${nameOf(after.slot.exerciseId)}` : ''}. Skal jeg logge et mere i ${name}, ${inWords(d, 'da', bodily(g))}?`, [{ how: 'offer', ...row(g.slot.exerciseId, 1, d.reps!, d.kg) }]);
  };
  const again = (d: Pick<SetDone, 'kg' | 'reps' | 'entered'>) => (!just ? undefined : left(just.g) ? one(d, just.g.slot.exerciseId) : d.reps ? extra(just.g, d) : undefined);
  /** reps alone, on a lift nobody knows a weight for yet (OnePlus, 27 Dec: "8 reps" on a new exercise): the weight is all that is missing */
  const noWeight = (reps: string): ModelReply | undefined => (!noKey || !slot || !left(slot) || !['weightReps', 'assisted'].includes(exerciseInfo(slot.slot.exerciseId, records).logType) ? undefined
    : reply(`What weight was that on ${nameOf(slot.slot.exerciseId)}? Say it with the reps, like “20 kg for ${reps}”.`, `Hvilken vægt var det i ${nameOf(slot.slot.exerciseId)}? Sig den med gentagelserne, f.eks. “20 kg for ${reps}”.`));
  /** each number of reps, and how many sets of it */
  const several = (reps: [reps: number, sets: number][], kg = up?.kg): ModelReply | undefined => {
    if (!slot || effort) return;
    if (kg === undefined && !free) return noWeight(reps.flatMap(([n, sets]) => Array<number>(sets).fill(n)).join(', '));
    const id = slot.slot.exerciseId, acts = reps.map(([n, sets]) => row(id, sets, n, kg));
    if (kg === undefined || near(kg) || (!planned.length && !free)) return reply('Sets saved.', 'Sættene er gemt.', acts.map((a) => ({ how: 'do', ...a })));
    // far from what he lifts: the Coach finds out what it was, and without one it's asked here
    return noKey && acts.length === 1 ? reply(setDoubt({ kg, reps: reps[0][0] }, last ?? { kg: planned[0] }, nameOf(id), 'en', reps[0][1], free), setDoubt({ kg, reps: reps[0][0] }, last ?? { kg: planned[0] }, nameOf(id), 'da', reps[0][1], free), [{ how: 'offer', ...acts[0] }]) : undefined;
  };
  /** a warm-up is for the lift he is at, or was just at: one with weight on it, and more than this */
  const warmUp = (reps: number, kg: number): ModelReply => {
    const under = (g?: Group): g is Group => !!g && ['weightReps', 'bodyweightReps'].includes(exerciseInfo(g.slot.exerciseId, records).logType) && (top(g) ? kg <= top(g) : exerciseInfo(g.slot.exerciseId, records).logType === 'weightReps');
    const g = lift ? slot : [left(just?.g) ? just?.g : undefined, slot, just?.g, ...groups.filter(left)].find(under);
    return g ? reply('Warm-up saved.', 'Opvarmningen er gemt.', [{ how: 'do', ...row(`${g.slot.exerciseId} warm-up`, 1, reps, kg) }])
      : reply(`Which exercise was that warm-up for? Say it with the name, like “bench warm-up ${fmtNum(kg, 'en', 2)} for ${reps}”.`, `Hvilken øvelse var den opvarmning til? Sig den med navnet, f.eks. “bænk opvarmning ${fmtNum(kg, 'da', 2)} for ${reps}”.`);
  };
  const weight = /^(?:the )?(?:same weight|samme vægt)[\s,]*(?:(?:for|and|og|but|men|med)\s+)?(?:only\s+|kun\s+)?(\d{1,3})(?:\s*(?:reps?|gange|gentagelser))?$/iu.exec(body);
  if (weight) return lift ? last && one({ ...last, reps: Number(weight[1]) }) : just && again({ ...just.done, reps: Number(weight[1]) });
  // "8, 8, 7": the weight shown, set after set
  const list = /^\d{1,2}(?:\s*(?:,|,?\s(?:and|og|then|så)\s)\s*\d{1,2})+(?:\s*reps?)?$/iu.test(body) ? body.match(/\d+/gu)!.map(Number) : [];
  if (list.length > 2 || (list.length && !list.some(near))) return several(list.map((n) => [n, 1]));
  const full = setsByReps(body, near);
  const many = /^(\d)\s*(?:sets?|sæt)\s*(?:of|af|at|x|med|:)?\s*(.+)$/iu.exec(full), listed = /^(.+?(?:for|x|×|times|gange)\s*\d{1,2})((?:(?:\s*,\s*|\s+)(?:(?:and|og|then|så)\s+)?\d{1,2})+)(?:\s*reps?)?$/iu.exec(full);
  const read = understand((many?.[2] ?? listed?.[1] ?? full).replace(/(\d\s*(?:kg|lbs?)?)\s*(?:[x×]|gange)\s*(\d)/iu, '$1 x $2'), { workoutOpen: true });
  // "92.5 x 6" doesn't say which is the weight; the workout does
  const which = read.kind === 'ask' && read.why === 'which' ? (read.options ?? []).flatMap((o) => (o.kind === 'command' && o.cmd.kind === 'set' && o.cmd.kg !== undefined && near(o.cmd.kg) ? [o.cmd] : [])) : [];
  const cmd = read.kind === 'command' ? read.cmd : which.length === 1 ? which[0] : undefined;
  if (!cmd) return;
  if (many || listed) return cmd.kind === 'set' && cmd.reps ? several(many ? [[cmd.reps, Number(many[1])]] : [cmd.reps, ...(listed![2].match(/\d+/gu) ?? []).map(Number)].map((n) => [n, 1]), cmd.kg) : undefined;
  if (cmd.kind === 'same') return lift ? last && one(last) : just && again(just.done);
  // done with this set, as the screen shows it. In the rest it can mean the whole workout, so the Coach reads that
  if (cmd.kind === 'done') return up && !resting && /^(?:set )?(?:done|klaret|færdig med sættet)$/iu.test(said) ? one(up) : undefined;
  if (cmd.kind !== 'set' || cmd.reps === undefined) return;
  if (warm) return cmd.kg === undefined ? undefined : warmUp(cmd.reps, cmd.kg);
  // every set of it is done, and he did one more: with its name that is clear, without it's asked
  if (slot && !effort && cmd.kg !== undefined && !left(slot) && !slot.sets.some((s) => !s.done && !s.skipped && !s.trimmed)) return lift ? several([[cmd.reps, 1]], cmd.kg) : near(cmd.kg) ? extra(slot, cmd) : undefined;
  // a weight on something done without any is more likely another lift
  if (free && !lift && !said.includes('+') && cmd.kg !== undefined && slot && !top(slot)) return reply(`${nameOf(slot.slot.exerciseId)} is next, and that one has no weight. Shall I log it with ${inWords(cmd, 'en', true)}? For another exercise, say its name too.`, `${nameOf(slot.slot.exerciseId)} er den næste, og den er uden vægt. Skal jeg logge den med ${inWords(cmd, 'da', true)}? Var det en anden øvelse, så sig navnet med.`, [{ how: 'offer', ...row(slot.slot.exerciseId, 1, cmd.reps, cmd.kg) }]);
  if (cmd.kg === undefined && slot && last && !effort && cmd.reps <= 50 && !slot.sets.some((s) => !s.done && !s.skipped && !s.trimmed)) return lift ? several([[cmd.reps, 1]], last.kg) : extra(slot, { ...last, reps: cmd.reps });
  if (cmd.kg === undefined) {
    if (cmd.reps > 50) return;
    // "12 pull ups", by its name: with the belt only when it is on today, and for about as many as it was meant for
    const belt = free && lift ? last ?? set?.planned : undefined;
    if (free && lift && up?.kg && !(belt?.kg && cmd.reps <= (belt.reps ?? 0) + 2)) return { text: `${words({ reps: cmd.reps })}${effort}`, lift };
    if (up?.kg === 0) return several([[cmd.reps, 1]]);
    return up && (up.kg !== undefined || free) ? one({ ...up, reps: cmd.reps }) : noWeight(String(cmd.reps));
  }
  return one(cmd);
}
