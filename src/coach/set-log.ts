import { CATALOG_BY_ID } from '../engine/data/exercises';
import type { AnyRecord, Entered, SetDone, WorkSet } from '../engine/model';
import { NUMBER_WORDS } from '../engine/parse/words';
import { guardSet, understand } from '../engine/parse';
import type { Op } from '../engine/plan';
import { exerciseInfo, exerciseName } from '../engine/training';
import { fmtNum } from '../engine/units';
import { cameBack, setsOf, shownNumber } from '../engine/workout';
import type { ModelReply } from './coach';
import { currentSlot } from './own-log';
import { findExercise } from './plan-words';
import { currentWorkouts } from './short-workout';

/** Local-only. The target and revision come from the athlete's workout, never from a model. */
export interface SetLog {
  name: 'log_set'; sessionId: string; setId: string; setRev: number;
  reps: number; kg?: number; entered?: Entered; /** how hard it was, 1 to 10 ("rpe 9") */ rpe?: number; correct?: true;
}
export interface SetUndo { name: 'undo_set_log'; setId: string; setRev: number; actionId: string }
type Binding = { id: string; rev: number };
export interface SetContext { lastDid?: string[]; askedAmount?: boolean; windowSet?: Binding; lastLoggedSet?: Binding & { actionId: string } }

function exercise(records: AnyRecord[], id: string) {
  const local = records.find(r => r.kind === 'exercise' && !r.deleted && r.id === id);
  return local?.kind === 'exercise' ? local : CATALOG_BY_ID.get(id);
}

export function checkedSetLog(records: AnyRecord[], p: SetLog, now: number, da: boolean) {
  const session = currentWorkouts(records, now).find(s => s.id === p.sessionId && s.state === 'active');
  if (!session) return;
  const set = records.find(r => r.id === p.setId);
  if (set?.kind !== 'set' || set.sessionId !== session.id || set.deleted || set.rev !== p.setRev ||
      !!set.done !== !!p.correct || set.skipped || (!set.done && set.trimmed)) return;
  const slot = records.find(s => s.id === set.slotId);
  if (slot?.kind !== 'slot' || slot.deleted || slot.sessionId !== session.id) return;
  const def = exercise(records, slot.exerciseId);
  const kg = p.kg;
  if (!def || !['weightReps', 'bodyweightReps', 'assisted'].includes(def.logType) ||
      !Number.isInteger(p.reps) || p.reps < 1 || p.reps > 1000 ||
      (kg === undefined ? def.logType !== 'bodyweightReps' : !Number.isFinite(kg) || kg <= 0 || kg > 1000)) return;
  const done: SetDone = { ...set.done, reps: p.reps, at: set.done?.at ?? now };
  if (kg !== undefined) done.kg = kg;
  else delete done.kg;
  if (p.rpe) done.rpe = p.rpe;
  if (p.entered) done.entered = p.entered;
  else delete done.entered;
  const name = (da && def.nameDa) || def.name;
  const weight = kg === undefined ? '' : (def.logType === 'bodyweightReps' ? '+' : '') + kg.toLocaleString(da ? 'da-DK' : 'en-GB') + (def.logType === 'assisted' ? (da ? ' kg hjælp × ' : ' kg assistance × ') : ' kg × ');
  const label = `${name}, ${set.type === 'warmup' ? (da ? 'opvarmning' : 'warm-up') : da ? 'sæt' : 'set'} ${shownNumber(records, set)} · ${weight}${p.reps} ${da ? 'gentagelser' : 'reps'}`;
  const ops: Op[] = [{ op: 'update', id: session.id, ifRev: session.rev, set: {} }, ...(set.done ? [] : cameBack(records, session, now).ops),
    { op: 'update', id: slot.id, ifRev: slot.rev, set: {} }, { op: 'update', id: set.id, ifRev: set.rev, set: { done } }];
  return { label, ops };
}

/** "92.5 for 6 rpe 9", "92.5 x 6 @9": how hard it was, said last */
export const EFFORT = /[\s,]+(?:rpe\s*|@)(10|[5-9](?:[.,]5)?)$/iu;

/** the exercise of the open workout a name means */
export function liftIn(records: AnyRecord[], said: string, now: number): string | undefined {
  const open = currentWorkouts(records, now).filter((s) => s.state === 'active');
  const got = open.length === 1 ? findExercise(records, said, setsOf(records, open[0].id).map((g) => g.slot.exerciseId)) : undefined;
  return got && 'id' in got ? got.id : undefined;
}

/** "92.5 kg × 6", "8 reps"; `plus`: on top of their own weight, "+25 kg × 6" */
export const inWords = (d: Pick<SetDone, 'kg' | 'reps' | 'entered'>, lang: 'en' | 'da', plus = false) => {
  const weight = d.entered ? `${fmtNum(d.entered.value, lang, 1)} lb` : d.kg ? `${fmtNum(d.kg, lang, 2)} kg` : '';
  return weight ? `${plus ? '+' : ''}${weight} × ${d.reps}` : `${d.reps} reps`;
};
/** A number that is far from what he lifts is asked about with what it is compared with, and never refused: a new best is
 * the worst moment for that (OnePlus, 27 Dec: "Bench 95 x 8"). */
export function setDoubt(said: Pick<SetDone, 'kg' | 'reps' | 'entered'>, last: { kg?: number }, name: string, lang: 'en' | 'da', sets = 1, plus = false): string {
  const da = lang === 'da', what = `${sets > 1 ? `${sets} ${da ? 'sæt' : 'sets'} ` : ''}${inWords(said, lang, plus)}`;
  if (said.kg && last.kg && Math.abs(said.kg - last.kg) > 0.01) {
    const kg = (x: number) => fmtNum(x, lang, 2), more = said.kg > last.kg;
    return da ? `${kg(said.kg)} kg er meget ${more ? 'mere' : 'mindre'} end dine sidste ${kg(last.kg)} i ${name}. Skal jeg logge ${what}?` : `${kg(said.kg)} kg is a lot ${more ? 'more' : 'less'} than your last ${kg(last.kg)} on ${name}. Shall I log ${what}?`;
  }
  return da ? `${said.reps} gentagelser er mange i ${name}. Skal jeg logge ${what}?` : `${said.reps} reps is a lot for ${name}. Shall I log ${what}?`;
}

const key = (s: string) => s.toLocaleLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' ').trim();

export function localSetReply(records: AnyRecord[], context: SetContext, text: string, now: number, da: boolean, forLift?: string): ModelReply | undefined {
  const say = (en: string, dk: string): ModelReply => ({ say: da ? dk : en, actions: [] });
  const effort = EFFORT.exec(text.trim()), clean = text.trim().replace(EFFORT, '');
  if (/^(?:undo(?: (?:that|my last set|that set|the last set))?|fortryd(?: (?:det|sættet|det sidste sæt))?)[.!]?$/iu.test(clean) && context.lastLoggedSet) {
    if (context.lastDid?.length !== 1 || context.lastDid[0] !== 'log_set') {
      return say('Use Undo on the entry you want to reverse.', 'Brug Fortryd på den registrering, du vil ændre.');
    }
    const { id: setId, rev: setRev, actionId } = context.lastLoggedSet;
    return { say: da ? 'Sættet er fortrudt.' : 'Set entry undone.', actions: [{ how: 'do', name: 'undo_set_log', setId, setRev, actionId }] };
  }
  if (/^(?:don['’]?t|do not|never|lad være med at|undlad at|ikke)\s+(?:log(?:ge)?|record|registrer(?:e)?)\b/iu.test(clean) && /\b(?:set|sæt|reps|gentagelser)\b/iu.test(clean) && !/(?<!\p{L})(?:but|and|men|og)(?!\p{L})/iu.test(clean)) {
    return say('I’ve left the set as it was.', 'Jeg har ladet sættet stå uændret.');
  }
  const correct = /^(?:correct|correction|ret|rettelse)\s*[: ,]\s*/iu.exec(clean);
  const explicit = /^(?:log|record|registrer)\s+(?:(?:this|the|my|mit|dette)\s+)?(?:set|sæt)\b/iu.test(clean);
  const words = clean.slice(correct?.[0].length ?? 0).replace(/^(?:log|record|registrer)\s+/iu, '').trim();
  // An exercise + the set number the screen shows identifies a row (warm-ups are not numbered sets there).
  const match = /^(?:(.{1,80}?)\s*,?\s+)?(set|sæt)\s+(\d+|[\p{L}]+)\s*[:,–-]?\s+(.+)$/iu.exec(words);
  const number = match?.[3].toLowerCase() ?? '';
  const ordinal = NUMBER_WORDS[number] ?? Number(number);
  const selected = Number.isSafeInteger(ordinal) && ordinal > 0 && !(match?.[2].toLowerCase() === 'set' && number === 'to') ? match : null;
  // "sæt 30 gram mandler på" is food put on the log, not set number 30
  if (selected && !selected[1] && /^(?:g|gram|gr|ml|cl|dl|l|liter|kg|kcal|stk|skiver?|slices?|grams?)(?!\p{L})/iu.test(selected[4])) return;
  // "bench 95 for 8": the next set of that one, when it is in the open workout
  const lead = selected || correct ? null : /^(?:(?:did|hit|got|tog|lavede)\s+)?(\p{L}[\p{L}' -]{2,40}?)\s*[,:]?\s+(\d.*)$/iu.exec(words);
  const lift = forLift ?? (lead && !explicit && !/^(?:set|sæt|for|with|at|med|på)$/iu.test(lead[1]) ? liftIn(records, lead[1], now) : undefined);
  const phrase = selected?.[4] ?? (lift && !forLift ? lead![2] : undefined) ?? words.replace(/^(?:(?:this|the|my|mit|dette)\s+)?(?:set|sæt)\s*[:,]\s*/iu, '');
  const ask = () => say('Which set? Give the exercise, set number and what you lifted.', 'Hvilket sæt? Skriv øvelsen, sætnummeret og det, du løftede.');
  if (/[?]/u.test(clean) || /[−-]\s*\d|;|\b(?:or|eller)\b/iu.test(phrase)) return explicit || selected ? ask() : undefined;
  const reading = understand(phrase, { workoutOpen: true });
  const named = !!(selected || explicit || (correct && reading.kind === 'command' && reading.cmd.kind === 'set'));
  if (reading.kind !== 'command' || reading.cmd.kind !== 'set') {
    if (named) return ask();
    return;
  }
  const cmd = reading.cmd;
  if (!named && !lift && (!context.windowSet || context.askedAmount) && (cmd.reps === undefined || cmd.kg === undefined)) return;
  const sessions = currentWorkouts(records, now).filter(s => s.state === 'active');
  // paused: the Coach still writes the set down, the clock stays stopped
  if (!sessions.length && !named && currentWorkouts(records, now).length) return;
  if (!sessions.length) return say('Start or resume your workout before logging a set.', 'Start eller genoptag dit pas, før du logger et sæt.');
  // the set just logged is done: the next numbers are the next set, not that one again
  const open = context.windowSet && records.some((r) => r.id === context.windowSet!.id && r.kind === 'set' && !r.done) ? context.windowSet : undefined;
  // "correction: 4 reps": the set that was ticked last, by whomever, when it is newer than the one this talk logged
  const ownSet = context.lastLoggedSet && records.find((r): r is WorkSet => r.id === context.lastLoggedSet!.id && r.kind === 'set');
  const newest = correct && context.lastLoggedSet ? records.filter((r): r is WorkSet => r.kind === 'set' && !r.deleted && !!r.done && sessions.some((s) => s.id === r.sessionId)).sort((a, b) => b.done!.at - a.done!.at)[0] : undefined;
  const binding = selected || lift ? undefined : correct ? (newest && ownSet?.done && newest.done!.at > ownSet.done.at ? { id: newest.id, rev: newest.rev } : context.lastLoggedSet) : open;
  let rows = sessions.flatMap(session => setsOf(records, session.id).flatMap(({ slot, sets }) => {
    const def = exercise(records, slot.exerciseId);
    if (selected?.[1] && ![slot.exerciseId, def?.name, def?.nameDa, ...(def?.aka ?? [])].some(n => n && key(n) === key(selected[1]))) return [];
    return sets.filter(s => !s.skipped && (correct ? !!s.done : !s.done) &&
      (!selected || (s.type !== 'warmup' && shownNumber(records, s) === ordinal)) && (!binding || (s.id === binding.id && s.rev === binding.rev)));
  }));
  // "60 for 8" in the middle of a workout: the next set of the exercise he is on
  if (!binding && !selected && !correct && sessions.length === 1) {
    const next = lift ? setsOf(records, sessions[0].id).find((g) => g.slot.exerciseId === lift && g.sets.some((s) => !s.done && !s.skipped && !s.trimmed)) : currentSlot(records, sessions[0].id);
    rows = rows.filter((s) => s.slotId === next?.slot.id && (s.type !== 'warmup' || rows.every((r) => r.slotId !== next.slot.id || r.type === 'warmup'))).slice(0, 1);
  }
  if (rows.length !== 1 || (!binding && !selected && (sessions.length !== 1 || correct))) return named || correct ? ask() : undefined;
  const row = rows[0];
  const reps = cmd.reps ?? (correct ? row.done?.reps : undefined);
  const kg = cmd.kg ?? (correct ? row.done?.kg : undefined);
  const entered = cmd.entered ?? (correct && cmd.kg === undefined ? row.done?.entered : undefined);
  if (correct && context.lastLoggedSet?.id === row.id && context.lastLoggedSet.rev !== row.rev) {
    return say('That set changed. Check it in the workout before correcting it.', 'Sættet er ændret. Tjek det i passet, før du retter det.');
  }
  if (!reps || !Number.isSafeInteger(reps)) return say('How many reps was it? Say it like “92.5 for 6”.', 'Hvor mange gentagelser blev det? Sig det f.eks. som “92,5 for 6”.');
  const proposal: SetLog = { name: 'log_set', sessionId: row.sessionId, setId: row.id, setRev: row.rev,
    reps, ...(kg === undefined ? {} : { kg }), ...(entered ? { entered } : {}), ...(effort ? { rpe: Number(effort[1].replace(',', '.')) } : {}), ...(correct ? { correct: true } : {}) };
  if (!checkedSetLog(records, proposal, now, da)) return say('Give the actual weight and reps for this set, or use its workout controls.', 'Angiv den faktiske vægt og gentagelserne, eller brug sættets felter i passet.');
  // far from the plan and from what he did a moment ago: asked with a button, and a digit too many ("925") is read as the slip it is
  const mine = sessions.flatMap((s) => setsOf(records, s.id)).find((g) => g.slot.id === row.slotId)?.sets ?? [], before = mine.filter((s) => s.done && s.type === row.type && s.id !== row.id).sort((a, b) => b.done!.at - a.done!.at || b.order - a.order)[0]?.done;
  const known = [row.done, before, row.planned].filter((x) => x?.kg || x?.reps), odd = known.length ? known.map((x) => guardSet(cmd, x!)) : [guardSet(cmd, {})];
  // a leap from the set before, and past the plan too: 105 after 80, where 92.5 was meant (OnePlus, 27 Dec)
  const leap = !!kg && !!before?.kg && kg > 1.25 * before.kg && kg - before.kg > 10 && kg > 1.1 * (row.planned?.kg ?? 0);
  if (leap || odd.every(Boolean)) {
    const lang = da ? 'da' : 'en', def = exercise(records, records.flatMap((r) => (r.kind === 'slot' && r.id === row.slotId ? [r.exerciseId] : []))[0]), name = def ? exerciseName(exerciseInfo(def.id, records), lang) : '', plus = def?.logType === 'bodyweightReps';
    const last = { kg: known.find((x) => x?.kg)?.kg }, slip = kg && last.kg ? [kg / 10, kg * 10].find((x) => Math.abs(x - last.kg!) <= 0.25 * last.kg!) : undefined;
    const meant: SetLog = slip ? { ...proposal, kg: Math.round(slip * 100) / 100 } : proposal;
    if (slip) delete meant.entered;
    return { say: slip ? (da ? `Mente du ${inWords(meant, 'da', plus)}? Dine sidste i ${name} var ${fmtNum(last.kg!, 'da', 2)} kg.` : `Did you mean ${inWords(meant, 'en', plus)}? Your last on ${name} was ${fmtNum(last.kg!, 'en', 2)} kg.`) : setDoubt({ ...proposal, at: now } as SetDone, leap || odd.some((x) => x?.kg) ? last : {}, name, lang, 1, plus), actions: [{ how: 'offer', ...meant }] };
  }
  return { say: da ? 'Sættet er gemt.' : 'Set saved.', actions: [{ how: 'do', ...proposal }] };
}
