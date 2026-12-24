/**
 * "90 for 7, felt heavy", "that was way too heavy", "20 kilos felt easy": how the last set felt, in an open workout. The set
 * is written down, they hear what to take next, and when it was too heavy or too light the sets left get that weight, with one
 * Undo. Read on the phone: between two sets nobody waits 15 seconds, and it is no moment to talk about the plan (24 Dec, the
 * lived weeks: "90 for 7, felt heavy" took 15.6 s and offered to swap the exercise).
 */
import type { SetDone } from '../engine/model';
import { countable, epley, exerciseInfo, exerciseName, performances, stepFor } from '../engine/training';
import { fmtNum } from '../engine/units';
import { after } from '../engine/week';
import { openDrafts, setsOf } from '../engine/workout';
import { planStamp, planSteps } from './change-plan';
import type { ModelReply } from './coach';
import { say, type LocalContext } from './local-log';
import { currentSlot } from './own-log';
import { checkedSetLog, localSetReply } from './set-log';

const HOW = "(?:(way|much|far|alt|meget) |(?:a (?:bit|little)|pretty|really|so|super|very|kinda|quite|lidt|ret|virkelig|rigtig|ganske|super) )?(?:(too|for) )?(heavy|hard|tough|light|easy|tungt?|hårdt?|let|nemt)";
const FEEL = new RegExp(`(?:^|[\\s,.;]+)(?:(?:but|and|men|og) )?(?:(?:that(?: (?:one|set|weight))?|it|this|those|they|det|den|vægten) )?(?:(?:(?:it )?(?:was|is|were|felt|feels|var|er|føltes)|that[’']?s|it[’']?s) )?${HOW}(?: (?:though|today|tho|i dag))?[.!]*$`, 'iu');
/** "20 kilos felt easy": the weight of the set, said again */
const WEIGHT_ONLY = /^(\d+(?:[.,]\d+)?)\s*(?:kg|kilos?)$/iu;

/** "bench 95 for eight, the last one was a half": seven good ones */
const HALF = /[\s,.;]+(?:(?:but|and|with|though|men|og|med) )?(?:the |my |den |det )?(?:(?:last|final|sidste)(?: (?:one|rep|gentagelse))?(?: (?:was|were|var))?(?: (?:only|just|like|kun|bare))? (?:a |en )?(?:half|halv)(?: (?:one|rep))?|(?:last|final|sidste)(?: (?:one|rep|gentagelse))? (?:failed|didn[’']?t (?:go up|count|make it)|fejlede|gik ikke op|tæller ikke))[.!]*$/iu;

/** The set without its last, half rep. */
function localHalf(c: LocalContext, text: string): ModelReply | undefined {
  const m = text.length <= 100 && !/\?/u.test(text) ? HALF.exec(text.trim()) : null, records = c.e.allRecords(), da = c.lang === 'da';
  const log = m && localSetReply(records, c.talk, text.trim().slice(0, m.index), c.now, da)?.actions[0];
  if (log?.name !== 'log_set' || log.reps < 2) return;
  const clean = { ...log, reps: log.reps - 1 };
  return checkedSetLog(records, clean, c.now, da) && say(c, `${clean.reps} clean ones. The half doesn't count, so that's the one to get next time.`, `${clean.reps} rene. Den halve tæller ikke, så den tager du næste gang.`, [clean]);
}

export function localFeel(c: LocalContext, text: string): ModelReply | undefined {
  const half = localHalf(c, text);
  if (half) return half;
  const clean = text.trim(), m = clean.length <= 80 && !/\?/u.test(clean) ? FEEL.exec(clean) : null, open = m && openDrafts(c.e.allRecords())[0];
  if (!m || !open) return;
  const told = clean.slice(0, m.index).trim(), light = /^(?:light|easy|let|nemt)$/iu.test(m[3]), too = !!m[2], far = too && !!m[1];
  const weight = WEIGHT_ONLY.exec(told), logged = told && !weight ? localSetReply(c.e.allRecords(), c.talk, told, c.now, c.lang === 'da') : undefined;
  const log = logged?.actions[0]?.name === 'log_set' ? logged.actions[0] : undefined, made = log && checkedSetLog(c.e.allRecords(), log, c.now, c.lang === 'da');
  if (told && !weight && !made) return;
  // "hard" after "how was practice?" answers that
  const before = c.talk.convo.at(-1);
  if (!log && before?.role === 'coach' && /\?/u.test(before.text)) return;
  const records = made ? after(c.e.allRecords(), made, c.today) : c.e.allRecords();
  // the lift they are on: the one with the set just done, also when that was its last
  const groups = setsOf(records, open.id), at = (g: (typeof groups)[number]) => Math.max(0, ...g.sets.map((s) => (s.done && s.type === 'working' ? s.done.at : 0)));
  const latest = groups.reduce<(typeof groups)[number] | undefined>((a, g) => (at(g) && (!a || at(g) >= at(a)) ? g : a), undefined);
  const group = latest ?? groups.find((g) => g.slot.id === currentSlot(records, open.id)?.slot.id);
  if (!group) return;
  const x = exerciseInfo(group.slot.exerciseId, records), left = group.sets.filter((s) => s.type === 'working' && !s.done && !s.skipped && !s.trimmed);
  const last = group.sets.filter(countable).sort((a, b) => a.done!.at - b.done!.at).at(-1), did: Partial<SetDone> = last?.done ?? { kg: left[0]?.planned?.kg }, kg = did.kg;
  // bodyweight, a machine that helps, or no fresh set to speak of (they may be on the next lift by now): the Coach thinks about it
  if (x.logType !== 'weightReps' || !kg || (last && c.now - last.done!.at > 8 * 60_000) || (weight && Math.abs(Number(weight[1].replace(',', '.')) - kg) > 0.01)) return;
  // a bar goes to a round weight, whatever small plates they add to beat their best
  const bar = x.equipment.includes('barbell'), by = bar ? 2.5 : stepFor(x, performances(records, x.id, open.id), kg), aim = last?.planned?.reps ?? last?.planned?.repMin ?? left[0]?.planned?.reps, n = (v: number) => `${fmtNum(v, c.lang, 2)} kg`;
  const short = aim && did.reps ? aim - did.reps : 0, first = log ? [log] : [];
  if (!left.length) return !log && c.now - last!.done!.at > 3 * 60_000 ? undefined : say(c, light ? 'That was its last set, so next time goes up.' : 'That was its last set. Well fought.', light ? 'Det var det sidste sæt, så næste gang går den op.' : 'Det var det sidste sæt. Godt kæmpet.', first);
  const down = light ? 0 : Math.max(short >= 2 ? kg - epley(kg, did.reps!) / (1 + aim! / 30) : 0, too ? kg * (far ? 0.12 : 0.05) : 0), up = light ? (far ? kg * 0.1 : by) : 0;
  const round = (v: number) => (bar ? Math.round(v / by) * by : kg + Math.round((v - kg) / by) * by);
  const next = down ? Math.min(round(kg - down), kg - by) : up ? Math.max(round(kg + up), kg + by) : kg;
  if (next === kg || next <= 0) return say(c, short === 1 ? `One short is nothing. Stay at ${n(kg)}.` : `That's how a good set feels. Stay at ${n(kg)}.`, short === 1 ? `En fra målet gør ikke noget. Bliv på ${n(kg)}.` : `Sådan føles et godt sæt. Bliv på ${n(kg)}.`, first);
  const steps = [{ change: 'numbers', routine: '', exercise: exerciseName(x, 'en'), to: `${next} kg`, when: c.today }], change = planSteps(records, steps, { today: c.today, now: c.now, tz: c.tz, lang: c.lang });
  if (!('ops' in change)) return;
  return say(c, light ? `Then take ${n(next)} for the next one.` : `Then drop to ${n(next)} and get all the reps.`, light ? `Så tag ${n(next)} i det næste.` : `Så gå ned til ${n(next)} og få alle gentagelserne med.`,
    [...first, { how: 'do', name: 'change_plan', steps, stamp: planStamp(records, change.ops) }]);
}
