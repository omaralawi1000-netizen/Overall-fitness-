/**
 * "Remind me to buy skyr at 5", "væk mig kl. 7", "what have I got tomorrow": read on the phone when the whole line says just
 * that, so it is there at once, works without a key, and the calendar goes nowhere (docs/coach/IN-APP.md "Reminders, alarms
 * and the calendar"). Rambling, or anything beside it, goes to the Coach, who has the same hands (in-app-day.ts).
 */
import type { EventData } from '../engine/model';
import type { DayEvent } from '../engine/phone';
import { alive } from '../engine/reminders';
import { diffDays } from '../engine/time';
import { dayWord, sportNamed } from '../engine/week-words';
import { planStamp, planSteps } from './change-plan';
import type { ModelReply } from './coach';
import { clashes } from './day-clash';
import { calendarSays, dayStep, needsYes, whenWords } from './in-app-day';
import { say, type LocalContext } from './local-log';
import type { Env, PlanStep } from './plan-words';
import { readWhen, timesIn } from './when-words';

const PLEASE = "(?:(?:ok|okay|hey|hi|hej|coach|please|and|og|så|also|også)[\\s,]+)*(?:(?:can|could|will|would) you |(?:kan|vil|gider) du (?:lige |ikke lige )?)?(?:please |lige )?";
const line = (body: string) => new RegExp(`^${PLEASE}(?:${body})(?:[\\s,]+(?:please|tak|thanks))*[\\s.!?]*$`, 'iu');
const DAYS = 'today|tonight|tomorrow|day after tomorrow|i dag|i aften|i morgen|i overmorgen|(?:sun|mon|tues|wednes|thurs|fri|satur)days?|(?:søn|man|tirs|ons|tors|fre|lør)dage?';
const WORD = `\\d{1,2}(?:[:.]\\d{2})?(?:\\s?[ap]\\.?m\\.?|h|min|st|nd|rd|th)?|at|kl\\.?|klokken|in|om|on|på|from|fra|til|until|till|between|mellem|for|i|the|every|each|hver|next|næste|this|den|d\\.|${DAYS}|day|dag|weekdays?|hverdage?|weekend|mornings?|afternoons?|evenings?|night|morgen(?:en)?|formiddag(?:en)?|eftermiddag(?:en)?|aften(?:en)?|i|noon|midnight|middag|midnat|min(?:ute)?s?|minut(?:ter)?|hours?|timer?|half|quarter|past|to|halv|kvart|over|an?|en|et|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|tre|fire|fem|seks|syv|otte|ni|ti|elleve|tolv|tyve|and|og|days?|dage?|weeks?|uger?|january|february|march|april|may|june|july|august|september|october|november|december|januar|februar|marts|maj|juni|juli|oktober`;
const TIMES = new RegExp(`^(?:(?:${WORD})(?:[\\s,]+|$))+$`, 'iu');
/** what a time or a day starts with, in the middle of a line */
const START = new RegExp(`(?<=^|[\\s,])(?:at|kl\\.?|klokken|in|om|on|på|every|each|hver|next|this|the day after|${DAYS}|\\d{1,2}[:.]\\d{2}|\\d+ ?(?:min\\p{L}*|hours?|timer?)|from|fra|after|efter|når jeg er færdig med)(?=[\\s.])`, 'giu');
const AFTER = /^(.*?)(?:after|efter|når jeg er færdig med)\s+(?:my |min |the |every |hver |each )?(\p{L}+(?: \p{L}+)?)$/iu;
const isTime = (s: string) => { const x = s.trim(), [, before, after] = AFTER.exec(x) ?? []; return after ? (!before.trim() || TIMES.test(before.trim())) && (/^(?:workout|training|the gym|gym|træning|træningen|passet)$/iu.test(after) || !!sportNamed(after)) : TIMES.test(x) && (timesIn(x, 'en').length > 0 || new RegExp(DAYS, 'iu').test(x) || /\d/u.test(x)); };
/** "buy skyr at 5", "at 5 to buy skyr", "om at købe skyr kl. 17" → what, and when */
function split(rest: string): { thing: string; time: string } | undefined {
  const s = rest.trim().replace(/[.!?]+$/u, '');
  // the time first: as much of the line as is still a time ("tomorrow at 9 am | to call mum")
  for (const m of [...s.matchAll(/[\s,]+(?:to|about|that|om at|om|på at|at)\s+/giu)].reverse()) { const time = s.slice(0, m.index), thing = s.slice(m.index + m[0].length); if (isTime(time) && !isTime(thing)) return { time, thing }; }
  for (const m of s.matchAll(START)) { const thing = s.slice(0, m.index).trim().replace(/,$/u, ''), time = s.slice(m.index); if (thing && isTime(time)) return { thing, time }; }
  return undefined;
}
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const REMIND = line('(?:remind me|set (?:me )?a reminder|make a reminder|mind(?:e)? mig(?: lige)?|husk mig|lav en påmindelse|sæt en påmindelse)\\s+(?<rest>.+?)');
/** the reminder of the days with a plan has its own setting (local-in-app.ts) */
const TRAIN = /^(?:train|training|work ?out|lift|(?:go to|hit) the gym|(?:my |the )?(?:workouts?|gym)|træne|træning|træningen|styrketræne|gå i (?:gym|træningscenter)(?:met)?)$/iu;
const WAKE = line('(?:wake me(?: up)?|(?:set|make) (?:an|the|my) alarm(?: clock)?|væk(?:ke)? mig|sæt (?:en |min )?(?:alarm(?:en)?|vækkeur(?:et)?)|lav en alarm)\\s*(?:for |til )?(?<rest>.+?)');
const LOOK = line(`(?:what(?:[’']?s| is| have i got| do i have)(?: on| going on| planned)?(?: in (?:my |the )?calendar)?|what[’']?s my (?:day|calendar|schedule) (?:like|look like)?|hvad (?:har jeg|skal jeg|sker der|står der)(?: på programmet)?(?: i (?:min )?kalender(?:en)?)?)\\s*(?:on |på )?(?<rest>(?:${DAYS}|this week|next week|i denne uge|i den her uge|næste uge|(?:this |i )?weekend(?:en)?))(?: in my calendar| i (?:min )?kalender(?:en)?)?`);
const LIST = line('(?:what|which|show(?: me)?|list|do i have(?: any)?|hvilke|hvad (?:har jeg af|for)|vis(?: mig)?|har jeg(?: nogen)?)(?: are)?(?: all)?(?: my| mine)? (?:reminders?|påmindelser)(?: (?:do i have|have i got|are (?:there|set|on)|har jeg|er der|kører))?(?: (?:kørende|running|right now|lige nu))?');
const CAL = '(?:in|to|on|into|ind i|i|til|på)\\s+(?:my |the |min )?(?:calendar|kalender(?:en)?)';
const ADD = line(`(?:add|put|sæt|læg|skriv|tilføj)\\s+(?<a>.+?)\\s+${CAL}(?<b>\\s+.+?)?`);
const AGAIN = /^(?:(?:no|nej|nah|actually|faktisk|wait|vent|sorry)[\s,]+)*(?:(?:can you |kan du )?(?:make|change|set|move) (?:it|that)(?: to| at)?|(?:gør|lav|sæt|ret|flyt|skift) (?:det|den)(?: om)?(?: til)?|(?:rather|better|hellere|make that|i meant|jeg mente))\s+(.+?)(?:[\s,]+(?:instead|i stedet|please|tak))*[\s.!]*$/iu;
const NO = /^(?:no|nej)[\s,]+(.+?)[\s.!]*$/iu, GONE = line("(?:delete|remove|cancel|drop|slet|fjern|annull?er|drop) (?:it|that|that one|the reminder|den|det|den der|påmindelsen)(?: again| igen)?|(?:never mind|glem det|drop det)");
const ASKED = /(?:Do you mean .+ or .+\?|Mener du .+ eller .+\?)$/u;

/** the line needs the calendar read before it can be answered */
export const asksDay = (text: string): boolean => text.length <= 120 && (LOOK.test(text.trim()) || ADD.test(text.trim()));

export function localDay(c: LocalContext, said: string): ModelReply | undefined {
  const text = said.trim(), coach = c.talk.convo.at(-1);
  if (text.length > 120 || /\n/u.test(text)) return;
  const records = c.e.allRecords(), env: Env = { today: c.today, now: c.now, tz: c.tz, lang: c.lang, ...(c.mute ? { mute: true } : {}), phone: !!c.e.phone, ...c.day };
  const step = (change: string, exercise: string, to: string, when = ''): PlanStep => ({ change, routine: '', exercise, to, when });
  /** it stands at the time of their training: one way out, on a button */
  const clashAsk = (events: DayEvent[], days?: string[]) => {
    const x = clashes(records, events, env, days ? Math.min(28, diffDays(days.at(-1)!, c.today) + 1) : 28).find((y) => y.step && (!days || days.includes(y.day)));
    if (!x) return undefined;
    const made = planSteps(records, [x.step!], env), w = (l: 'en' | 'da') => dayWord(x.day, c.today, l), { change, to } = x.step!;
    if (!('ops' in made)) return undefined;
    return { en: `It’s at the same time as ${x.name} ${w('en')}. ${change === 'train_at' ? `Shall I move training to ${to}?` : change === 'move' ? `Shall I move it to ${dayWord(to, c.today, 'en')}?` : 'Shall I take it off that day?'}`,
      da: `Det er samtidig med ${x.name} ${w('da')}. ${change === 'train_at' ? `Skal jeg flytte træningen til kl. ${to}?` : change === 'move' ? `Skal jeg flytte det til ${dayWord(to, c.today, 'da')}?` : 'Skal jeg tage det af den dag?'}`,
      offer: [{ how: 'offer' as const, name: 'change_plan' as const, steps: [x.step!], stamp: planStamp(records, made.ops) }] };
  };
  const act = (s: PlanStep, more?: [string, string]): ModelReply | undefined => {
    // the time stands in the receipt under it; one that can mean two things is asked, by the Coach when there is one
    if (s.change === 'remind' || s.change === 'wake') { const r = readWhen(s.to, s.when, env, s.change === 'wake' ? { wake: true, exact: true } : {}); if ('either' in r && !AFTER.test(s.to)) { const [a, b] = r.either.map((x) => x.slice(11)); return c.noKey ? say(c, `Do you mean ${a} or ${b}?`, `Mener du ${a} eller ${b}?`) : undefined; } }
    const made = planSteps(records, [s], env);
    if (!('ops' in made)) return;
    // what it settled on goes along: which event, which moment
    const t = dayStep(records, s, env), kept = { ...s, ...('made' in t ? t.made : {}) };
    if (needsYes(kept)) return say(c, 'Aven didn’t put that one there. Shall I?', 'Den har Aven ikke lagt ind. Skal jeg?', [{ how: 'offer', name: 'change_plan', steps: [kept], stamp: planStamp(records, made.ops) }]);
    if (s.change === 'event') { const e = JSON.parse(kept.routine) as EventData, x = clashAsk([{ id: 'new', ...e }]); return say(c, x?.en ?? 'It’s in.', x?.da ?? 'Den er lagt ind.', [{ how: 'do', name: 'change_plan', steps: [kept], stamp: planStamp(records, made.ops) }, ...(x?.offer ?? [])]); }
    const [en, da] = more ?? (c.mute && s.change !== 'wake' ? ['Your phone doesn’t let Aven send notifications yet, so it can’t come until you turn them on.', 'Din telefon lader ikke Aven sende notifikationer endnu, så den kan først komme, når du slår dem til.'] : ['Okay.', 'Okay.']);
    return say(c, en, da, [{ how: 'do', name: 'change_plan', steps: [kept], stamp: planStamp(records, made.ops) }]);
  };
  const remind = (rest: string, time?: string) => { const x = split(rest); if (!x || !x.thing) return; const thing = x.thing.replace(/^(?:to|about|that|om at|om|på at|på)\s+/iu, ''); return TRAIN.test(thing) || /[.!?]\s|(?<!\p{L})(?:remind|mind mig|wake me|væk mig)(?!\p{L})/iu.test(thing) ? undefined : act(step('remind', thing, time ?? x.time)); };

  // "20" to "Do you mean 08:00 or 20:00?": that line once more, with the time it is
  const before = c.talk.convo.filter((t) => t.role === 'person').at(-1)?.text.trim();
  if (coach?.role === 'coach' && ASKED.test(coach.text.trim()) && before && timesIn(text, c.lang).length && isTime(text)) {
    const clock = /(\d\d:\d\d) (?:or|eller) (\d\d:\d\d)\?$/u.exec(coach.text.trim()), t = timesIn(text, c.lang)[0], pick = clock?.slice(1).find((x) => { const m = Number(x.slice(0, 2)) * 60 + Number(x.slice(3)); return m === t.min || (!t.sure && t.min > 0 && m === t.min + 720 && !clock.slice(1).some((y) => Number(y.slice(0, 2)) * 60 + Number(y.slice(3)) === t.min)); });
    const r = REMIND.exec(before)?.groups?.rest, w = WAKE.exec(before)?.groups?.rest;
    if (pick && r) { const day = split(r)?.time.match(new RegExp(DAYS, 'iu'))?.[0] ?? ''; return remind(r, `${pick} ${day}`); }
    if (pick && w) return act(step('wake', '', pick));
  }
  if (LIST.test(text)) {
    const all = alive(records, env).sort((a, b) => a.createdAt - b.createdAt), rows = (l: 'en' | 'da') => all.map((r) => `${upper(r.text)}: ${whenWords(records, r, env, l)}`).join('\n');
    return all.length ? say(c, rows('en'), rows('da')) : say(c, 'None right now. Say what and when, and I’ll remind you.', 'Ingen lige nu. Sig hvad og hvornår, så minder jeg dig om det.');
  }
  const look = LOOK.exec(text)?.groups?.rest;
  if (look) {
    const x = c.day && calendarSays(records, look, env, c.lang);
    if (!x || !('text' in x)) return undefined;
    const y = clashAsk(env.events!, x.days), text = `${x.text}${y ? `\n\n${c.lang === 'da' ? y.da : y.en}` : ''}`;
    return say(c, text, text, y?.offer);
  }
  const add = ADD.exec(text)?.groups;
  if (add) {
    if (!c.day) return;
    const x = add.b && isTime(add.b) ? { thing: add.a, time: add.b } : split(add.a);
    return x?.thing ? act(step('event', upper(x.thing.replace(/^(?:an? |en |et |the |my |min )/iu, '')), x.time, x.time)) : undefined;
  }
  const rest = REMIND.exec(text)?.groups?.rest;
  if (rest) return remind(rest);
  const wake = WAKE.exec(text)?.groups?.rest;
  if (wake && isTime(wake)) return act(step('wake', '', wake));

  // about the one just made: "make it 6", "no, on Friday", "delete it"
  const last = c.e.actions().find((a) => a.id === c.talk.lastActions?.at(-1) && !a.undoneBy)?.changes[0], what = last && records.find((r) => r.id === last.id && !r.deleted);
  if (!what || (what.kind !== 'reminder' && what.kind !== 'onPhone') || (what.kind === 'reminder' && what.train)) return;
  const to = AGAIN.exec(text)?.[1] ?? NO.exec(text)?.[1], alarm = what.kind === 'onPhone' && what.what === 'alarm';
  if (GONE.test(text) || (to && isTime(to))) {
    if (alarm) return say(c, 'That alarm is in the phone’s clock now, so it is changed or turned off there.', 'Den alarm står i telefonens ur nu, så den ændres eller slås fra dér.');
    if (what.kind === 'onPhone') return; // the Coach reads the calendar first
    return act(GONE.test(text) ? step('reminder', 'it', 'off') : step('reminder', 'it', to!));
  }
}
