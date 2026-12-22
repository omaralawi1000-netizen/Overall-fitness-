/**
 * "Start push", "flyt ben til i morgen": starting a workout and moving one planned day, read on the phone without an AI.
 * It acts only when the workout and the day are certain and nothing else would be pushed aside; otherwise it asks, or
 * leaves the sentence to the Coach. Notes: docs/coach/IN-APP.md "Without a key".
 */
import type { ActivityType, AnyRecord, Routine } from '../engine/model';
import { diffDays, startOfWeek, weekdayOf } from '../engine/time';
import { routineList } from '../engine/training';
import { baseId, dayPlan, move, notLogged, weekPlan, type PlannedItem } from '../engine/week';
import { SPORT_WORDS } from '../engine/week-words';
import { openDrafts } from '../engine/workout';
import { check, type Proposal } from './actions';
import type { ModelReply } from './coach';
import { comingDays } from './command-scope';
import { dayInDoubt, dayText, say, type LocalContext } from './local-log';

const LEAD = "(?:(?:hey|hi|hej|ok|okay|alright|coach|please|venligst|lige|can you|could you|kan du|vil du)[\\s,]+)*";
const START = new RegExp(`^${LEAD}(?:start|begin|begynd|fire up|kick off|(?:i['’]m |i am )?starting|jeg starter)(?:\\s+(.+?))?[.!?\\s]*$`, 'iu');
const MOVE = new RegExp(`^${LEAD}(?:move|reschedule|shift|bump|flyt|ryk|skub)\\s+(.+?)[.!?\\s]*$`, 'iu');
/** Words around the name of a workout. "a" only in front: at the end it is Push A. */
const AROUND = /(?<![\p{L}\p{N}])(?:my|the|min|mit|den|det|dagens|workout|routine|rutine|rutinen|right|for me|session|training|træning|træningen|pas|passet|day|dag|now|nu|please|tak|denne uge|i denne uge|this week|thanks|cheers|with|med|på|on|['’]?s|to|til|from|fra|over)(?![\p{L}\p{N}])/giu;
/** The same workout in the other language, or as people say it. */
const SAME = ['legs leg ben bendag', 'push pres', 'pull træk', 'chest bryst', 'back ryg', 'shoulders shoulder skuldre skulder', 'arms arm arme', 'upper overkrop', 'lower underkrop', 'full fuld hel', 'body krop'].map((x) => x.split(' '));
const one = (w: string) => SAME.find((s) => s.includes(w))?.[0] ?? w;
const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const nameWords = (s: string) => words(s.replace(/^\s*(?:an?|en|et)\s+(?=\S)/iu, '').replace(AROUND, ' ').replace(/helkrop/giu, 'full body')).map(one);

const todays = (records: AnyRecord[], today: string): Routine[] => dayPlan(records, today, today).items.flatMap((i) => i.routine ?? []);
/** The workouts a name can mean: the whole name first, else every one that contains it ("push" is Push A or Push B). */
function named(records: AnyRecord[], said: string[], today: string): Routine[] {
  // today's own version of a workout ("Push, without the shoulder press") stands in for it
  const own = todays(records, today), all = routineList(records).map((r) => own.find((x) => baseId(x) === r.id) ?? r);
  all.push(...own.filter((r) => !all.includes(r)));
  const exact = all.filter((r) => nameWords(r.name).join(' ') === said.join(' '));
  return exact.length ? exact : all.filter((r) => { const own = nameWords(r.name); return said.every((w) => own.includes(w)); });
}
const names = (list: Routine[], or: string) => list.map((r) => r.name).join(', ').replace(/, ([^,]*)$/u, ` ${or} $1`);

const ANY_WORKOUT = /(?<![\p{L}])(?:workout|session|træning|træningen|pas|passet)(?![\p{L}])/iu;

function start(c: LocalContext, records: AnyRecord[], what: string): ModelReply | undefined {
  const text = what.replace(/(?<![\p{L}])(?:today['’]?s?|i dag)(?![\p{L}])/giu, ' ');
  const said = nameWords(text);
  if (dayInDoubt(c, what) || /[^\p{L}\p{N}\s&+'’-]/u.test(text) || said.length > 4) return;
  if (/(?<!\p{L})(?:over|from|fra|to|til)(?!\p{L})/iu.test(what)) return; // "start over", "start fra bunden"
  const planned = todays(records, c.today)[0];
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
    ? say(c, `You already trained today. Start ${routine.name} as well?`, `Du har allerede trænet i dag. Skal ${routine.name} også startes?`, [{ how: 'offer', ...p, rev: routine.rev, day: c.today }])
    : say(c, `${routine.name} is running. It’s open in Train.`, `${routine.name} er i gang. Den er åben under Træn.`, [{ how: 'do', ...p }]);
}

/** "wrestling", "brydning", "brydetræning" → the sport, when that is all that was said. */
const sportOf = (said: string[]) => (Object.keys(SPORT_WORDS) as ActivityType[]).find((t) => [...words(`${SPORT_WORDS[t].en} ${SPORT_WORDS[t].da}`), ...(t === 'wrestling' ? ['brydetræning'] : t === 'run' ? ['running', 'løbetur'] : [])].includes(said.join(' ')));

/** "the push I missed on Monday", "mit missede pas" */
const MISSED = /(?<!\p{L})(?:(?:i|jeg) )?(?:missed|skipped|missede|sprang over)(?!\p{L})/iu;

function moveDay(c: LocalContext, records: AnyRecord[], what: string): ModelReply | undefined {
  // "onsdagens pull til på torsdag" is "pull fra onsdag til torsdag"
  const plain = what.replace(/(?<!\p{L})(?:that |den |det )?(\p{L}+dag)ens\s+(.+?)(?=\s+til(?!\p{L}))/iu, '$2 fra $1').replace(/(?<!\p{L})til på(?!\p{L})/giu, 'til')
    .replace(MISSED, ' ');
  const when = comingDays(plain, c.today);
  if (!when || !when.days.length || when.days.length > 2 || !/(?:^|\s)(?:to|til)\s/iu.test(when.rest + ' ')) return;
  // "to Tuesday from Thursday": the days are read in the order from, to
  if (when.days.length === 2 && /(?<!\p{L})(?:to|til)\s.*(?<!\p{L})(?:from|fra)\s/iu.test(plain)) return;
  const missed = MISSED.test(what);
  // the new day is read by itself after a missed one, which lies behind today
  const to = missed ? comingDays(/.*(?:^|\s)(?:to|til)\s+(.+)$/iu.exec(plain)?.[1] ?? '', c.today)?.days[0] : when.days.at(-1);
  if (!to || dayInDoubt(c, what)) return;
  const said = nameWords(when.rest);
  if (said.length > 4 || /\d/u.test(said.join(''))) return;
  const sport = said.length ? sportOf(said) : undefined;
  const fits = said.length && !sport ? named(records, said, c.today) : [];
  if (said.length && !sport && !fits.length) return;
  const is = (i: PlannedItem) => (sport ? i.sport === sport : !!i.routine && (!said.length || fits.some((r) => baseId(r) === baseId(i.routine!))));
  const weekStart = c.e.all('settings')[0]?.weekStart ?? 1;
  const open = (i: PlannedItem) => i.state === 'planned' || i.state === 'notLogged';
  // the days it is on: a week back when nothing is logged for it, and the next two weeks
  const all = [...notLogged(records, c.today), ...weekPlan(records, c.today, c.today, 15).flatMap((d) => d.items)].filter((i) => is(i) && open(i))
    // "this week's push" is not last Sunday's
    .filter((i) => !/(?<!\p{L})(?:this week|denne uge)/iu.test(what) || startOfWeek(i.day, weekStart) === startOfWeek(c.today, weekStart));
  const near = all.filter((i) => i.day !== to);
  const from = missed ? near.filter((i) => i.state === 'notLogged' && (when.days.length < 2 || weekdayOf(i.day) === weekdayOf(when.days[0]))) : when.days.length === 2 ? near.filter((i) => i.day === when.days[0]) : [];
  if (from.length > 1 || (missed && !from.length)) return;
  const item = missed || when.days.length === 2 ? from[0] : said.length
    ? near.map((i) => ({ i, away: Math.abs(diffDays(i.day, c.today)) })).sort((a, b) => a.away - b.away || (a.i.day < b.i.day ? -1 : 1))[0]?.i
    : near.find((i) => i.day === c.today);
  const da = c.lang === 'da';
  const title = item?.routine?.name ?? (sport ? SPORT_WORDS[sport][c.lang] : fits[0]?.name);
  if (title && when.days.length < 2 && all.some((i) => i.day === to && (!item?.routine || (!!i.routine && baseId(i.routine) === baseId(item.routine))))) return say(c, `${title} is already on ${dayText(to, 'en')}.`, `${title} ligger allerede ${dayText(to, 'da')}.`);
  if (!item || !title) {
    if (!c.noKey) return;
    const then = when.days.length === 2 ? when.days[0] : c.today;
    return title && when.days.length < 2
      ? say(c, `${title} isn’t planned in the next two weeks, so there is nothing to move.`, `${title} er ikke planlagt de næste to uger, så der er ikke noget at flytte.`)
      : say(c, `${title ?? 'No workout'} ${title ? 'isn’t' : 'is'} planned on ${dayText(then, 'en')}, so there is nothing to move.`, `Der er ikke planlagt ${title ?? 'nogen træning'} ${dayText(then, 'da')}, så der er ikke noget at flytte.`);
  }
  const edit = move(records, { today: c.today, day: item.day, key: item.key, to, scope: 'once' });
  if (!edit.ok && edit.why === 'taken') {
    const there = edit.by?.routine?.name ?? (da ? 'En anden træning' : 'Another workout');
    if (!edit.choices?.includes('swap')) return say(c, `${there} is already on ${dayText(to, 'en')}, so nothing was moved. Pick a free day.`, `${there} ligger allerede ${dayText(to, 'da')}, så der er ikke flyttet noget. Vælg en fri dag.`);
    return say(c, `${there} is already on ${dayText(to, 'en')}. Shall they trade days?`, `${there} ligger allerede ${dayText(to, 'da')}. Skal de bytte dag?`, [{ how: 'offer', name: 'move_planned', day: item.day, key: item.key, to, clash: 'swap' }]);
  }
  if (!edit.ok) return;
  // `move_session` knows only a plan by weekday, and a day with a workout on it (today's, already done) keeps it: both go
  // the week's way (Codex, PR #199)
  const free = !dayPlan(records, to, c.today).items.some((i) => i.routine);
  const ways: Proposal[] = [...(item.key === 'main' && item.day >= c.today && free ? [{ name: 'move_session' as const, from: item.day, to }] : []), { name: 'move_planned', day: item.day, key: item.key, to }];
  const p = ways.find((x) => check(x, 'command', { records, now: c.now, tz: c.tz, lang: c.lang }).ok);
  if (!p) return;
  // another one is just as near the new day, and no word about which: it shows the days before it moves anything
  const away = (i: PlannedItem) => Math.abs(diffDays(i.day, to));
  if (!missed && when.days.length < 2 && near.some((i) => i !== item && away(i) <= away(item))) {
    return say(c, `Move ${title} from ${dayText(item.day, 'en')} to ${dayText(to, 'en')}?`, `Skal ${title} flyttes fra ${dayText(item.day, 'da')} til ${dayText(to, 'da')}?`, [{ how: 'offer', ...p }]);
  }
  return say(c, 'Moved.', 'Flyttet.', [{ how: 'do', ...p }]);
}

/** A workout to start or one planned day to move, or nothing (the Coach answers). */
export function localPlan(c: LocalContext, text: string): ModelReply | undefined {
  const t = text.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (t.length > 120) return;
  const s = START.exec(t.replace(/^(.*?)sæt\s+(.+?)\s+i gang(?!\p{L})/iu, '$1start $2'));
  if (s) return start(c, c.e.allRecords(), s[1] ?? '');
  const m = MOVE.exec(t);
  return m ? moveDay(c, c.e.allRecords(), m[1]) : undefined;
}
