/**
 * "Start push", "flyt ben til i morgen": starting a workout and moving one planned day, read on the phone without an AI.
 * It acts only when the workout and the day are certain and nothing else would be pushed aside; otherwise it asks, or
 * leaves the sentence to the Coach. Notes: docs/coach/IN-APP.md "Without a key".
 */
import type { AnyRecord, Plan, Routine } from '../engine/model';
import { tokens } from '../engine/parse/words';
import { addDays } from '../engine/time';
import { routineFor, routineList } from '../engine/training';
import { openDrafts } from '../engine/workout';
import { check, type Proposal } from './actions';
import type { ModelReply } from './coach';
import { comingDays } from './command-scope';
import { dayText, say, type LocalContext } from './local-log';
import { routineOn } from './training-facts';

const LEAD = "(?:(?:hey|hi|hej|ok|okay|coach|please|venligst|lige|can you|could you|kan du|vil du)[\\s,]+)*";
const START = new RegExp(`^${LEAD}(?:start|begin|begynd|(?:i['’]m |i am )?starting|jeg starter)(?:\\s+(.+?))?[.!?\\s]*$`, 'iu');
const MOVE = new RegExp(`^${LEAD}(?:move|reschedule|flyt|ryk)\\s+(.+?)[.!?\\s]*$`, 'iu');
/** Words around the name of a workout. */
const AROUND = /(?<![\p{L}\p{N}])(?:my|the|a|an|min|mit|den|det|dagens|en|et|workout|session|training|træning|træningen|pas|passet|day|dag|now|nu|please|tak|with|med|på|on|['’]?s|to|til|from|fra|over)(?![\p{L}\p{N}])/giu;
/** The same workout in the other language, or as people say it. */
const SAME = ['legs leg ben bendag', 'push pres', 'pull træk', 'chest bryst', 'back ryg', 'shoulders shoulder skuldre skulder', 'arms arm arme', 'upper overkrop', 'lower underkrop', 'full fuld hel', 'body krop'].map((x) => x.split(' '));
const one = (w: string) => SAME.find((s) => s.includes(w))?.[0] ?? w;
const nameWords = (s: string) => tokens(s.replace(AROUND, ' ').replace(/helkrop/giu, 'full body')).map(one);

/** The workouts a name can mean: the whole name first, else every one that contains it ("push" is Push A or Push B). */
function named(records: AnyRecord[], said: string[], today: string): Routine[] {
  const oneOff = routineFor(records, today);
  const all = [...routineList(records), ...(oneOff?.oneOff ? [oneOff] : [])];
  const exact = all.filter((r) => nameWords(r.name).join(' ') === said.join(' '));
  return exact.length ? exact : all.filter((r) => { const own = nameWords(r.name); return said.every((w) => own.includes(w)); });
}
const names = (list: Routine[], or: string) => list.map((r) => r.name).join(', ').replace(/, ([^,]*)$/u, ` ${or} $1`);

const ANY_WORKOUT = /(?<![\p{L}])(?:workout|session|træning|træningen|pas|passet)(?![\p{L}])/iu;

function start(c: LocalContext, records: AnyRecord[], what: string): ModelReply | undefined {
  const text = what.replace(/(?<![\p{L}])(?:today['’]?s?|i dag)(?![\p{L}])/giu, ' ');
  const said = nameWords(text);
  if (/[^\p{L}\p{N}\s&+'’-]/u.test(text) || said.length > 4) return;
  const planned = routineFor(records, c.today);
  const fits = said.length ? named(records, said, c.today) : planned ? [planned] : [];
  const routine = fits.length === 1 ? fits[0] : fits.find((r) => r.id === planned?.id);
  if (!routine) {
    const list = fits.length ? fits : routineList(records);
    // "start a diet" is for the Coach; "start" alone, or a name two workouts share, is a question
    if (!list.length || (said.length && !fits.length && !(c.noKey && ANY_WORKOUT.test(what)))) return;
    const some = list.slice(0, 5);
    return say(c, `Which workout: ${names(some, 'or')}? Say “start ${some[0].name}”.`, `Hvilken træning: ${names(some, 'eller')}? Sig “start ${some[0].name}”.`);
  }
  const open = openDrafts(records)[0];
  if (open) return say(c, `${open.name ?? 'A workout'} is still open. Finish it in Train first, then start ${routine.name}.`, `${open.name ?? 'En træning'} er stadig i gang. Afslut den under Træn først, og start så ${routine.name}.`);
  const p: Proposal = { name: 'start_workout', routineId: routine.id };
  const checked = check(p, 'command', { records, now: c.now, tz: c.tz, lang: c.lang });
  if (!checked.ok) return;
  return checked.preview
    ? say(c, `You already trained today. Start ${routine.name} as well?`, `Du har allerede trænet i dag. Skal ${routine.name} også startes?`, [{ how: 'offer', ...p }])
    : say(c, `${routine.name} is running. It’s open in Train.`, `${routine.name} er i gang. Den er åben under Træn.`, [{ how: 'do', ...p }]);
}

function move(c: LocalContext, records: AnyRecord[], what: string): ModelReply | undefined {
  const when = comingDays(what, c.today);
  if (!when || !when.days.length || when.days.length > 2) return;
  const plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
  if (plan?.mode !== 'weekly') return;
  const to = when.days.at(-1)!;
  if (!/(?:^|\s)(?:to|til)\s/iu.test(when.rest + ' ')) return;
  const said = nameWords(when.rest.replace(/['’]s(?![\p{L}])/gu, ' '));
  if (said.length > 4 || /\d/u.test(said.join(''))) return;
  const fits = said.length ? named(records, said, c.today) : [];
  if (said.length && !fits.length) return;
  const has = (d: string) => { const r = routineOn(plan, d); return !!r && (!said.length || fits.some((f) => f.id === r)); };
  const next = Array.from({ length: 14 }, (_, i) => addDays(c.today, i)).filter((d) => has(d) && d !== to);
  const from = when.days.length === 2 ? when.days[0] : said.length ? next[0] : c.today;
  const title = said.length ? fits[0].name : c.lang === 'da' ? 'En træning' : 'A workout';
  if (!from || !has(from)) return c.noKey ? say(c, `${title} isn’t planned ${from ? 'that day' : 'in the next two weeks'}, so nothing was moved.`, `${title} er ikke planlagt ${from ? 'den dag' : 'de næste to uger'}, så der er ikke flyttet noget.`) : undefined;
  const p: Proposal = { name: 'move_session', from, to };
  const checked = check(p, 'command', { records, now: c.now, tz: c.tz, lang: c.lang });
  if (!checked.ok) return;
  const other = routineOn(plan, to), name = records.find((r): r is Routine => r.kind === 'routine' && r.id === routineOn(plan, from))?.name ?? title;
  if (other) {
    const there = records.find((r): r is Routine => r.kind === 'routine' && r.id === other)?.name ?? other;
    return say(c, `${there} is already on ${dayText(to, 'en')}. Put ${name} there instead?`, `${there} ligger allerede ${dayText(to, 'da')}. Skal ${name} ligge der i stedet?`, [{ how: 'offer', ...p }]);
  }
  // the same workout twice in the coming week, and no word about which: it shows the days before it moves anything
  if (when.days.length < 2 && said.length && next.filter((d) => d < addDays(c.today, 7)).length > 1) {
    return say(c, `Move ${name} from ${dayText(from, 'en')} to ${dayText(to, 'en')}?`, `Skal ${name} flyttes fra ${dayText(from, 'da')} til ${dayText(to, 'da')}?`, [{ how: 'offer', ...p }]);
  }
  return say(c, 'Moved.', 'Flyttet.', [{ how: 'do', ...p }]);
}

/** A workout to start or one planned day to move, or nothing (the Coach answers). */
export function localPlan(c: LocalContext, text: string): ModelReply | undefined {
  const t = text.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (t.length > 120) return;
  const s = START.exec(t);
  if (s) return start(c, c.e.allRecords(), s[1] ?? '');
  const m = MOVE.exec(t);
  return m ? move(c, c.e.allRecords(), m[1]) : undefined;
}
