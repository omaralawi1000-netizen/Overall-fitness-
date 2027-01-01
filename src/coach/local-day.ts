/**
 * "Remind me to buy skyr at 5", "væk mig kl. 7", "what have I got tomorrow": read on the phone when the whole line says just
 * that, so it is there at once, works without a key, and the calendar goes nowhere (docs/coach/IN-APP.md "Reminders, alarms
 * and the calendar"). Rambling, or anything beside it, goes to the Coach, who has the same hands (in-app-day.ts).
 */
import type { Action, EventData, OnPhone, Reminder } from '../engine/model';
import type { DayEvent } from '../engine/phone';
import { alive, nextOf } from '../engine/reminders';
import { diffDays } from '../engine/time';
import { dayWord, sportNamed } from '../engine/week-words';
import { planStamp, planSteps } from './change-plan';
import type { ModelReply } from './coach';
import { clashes } from './day-clash';
import { alarmsWords, calendarSays, dayStep, daysWords, needsYes, otherAlarms, phoneSays, refused, standsAlready, whenWords } from './in-app-day';
import { justDone } from './just-now';
import { say, type LocalContext } from './local-log';
import { type Env, fold, type PlanStep } from './plan-words';
import { sameWord } from './short-answer';
import { readSpan, readWhen, saysIn, timesIn, wallOf } from './when-words';

const PLEASE = "(?:(?:ok|okay|hey|hi|hej|coach|please|and|og|så|also|også)[\\s,]+)*(?:(?:can|could|will|would) you |(?:kan|vil|gider) du (?:lige |ikke lige )?)?(?:please |lige )?";
const line = (body: string) => new RegExp(`^${PLEASE}(?:${body})(?:[\\s,]+(?:please|tak|thanks))*[\\s.!?]*$`, 'iu');
const DAYS = 'today|tonight|tomorrow|day after tomorrow|i dag|i aften|i morgen|i overmorgen|(?:sun|mon|tues|wednes|thurs|fri|satur)days?|(?:søn|man|tirs|ons|tors|fre|lør)dage?';
const WORD = `\\d{1,2}(?:[:.]\\d{2})?(?:\\s?[ap]\\.?m\\.?|h|min|st|nd|rd|th)?|at|kl\\.?|klokken|in|om|on|på|from|fra|til|until|till|between|mellem|for|i|the|every|each|hver|next|næste|this|den|d\\.|${DAYS}|day|dag|weekdays?|hverdage?|weekend|mornings?|afternoons?|evenings?|night|morgen(?:en)?|formiddag(?:en)?|eftermiddag(?:en)?|aften(?:en)?|i|noon|midnight|middag|midnat|min(?:ute)?s?|minut(?:ter)?|hours?|timer?|half|quarter|past|to|halv|kvart|over|an?|en|et|halvanden|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|tre|fire|fem|seks|syv|otte|ni|ti|elleve|tolv|tyve|and|og|days?|dage?|weeks?|uger?|january|february|march|april|may|june|july|august|september|october|november|december|januar|februar|marts|maj|juni|juli|oktober`;
const TIMES = new RegExp(`^(?:(?:${WORD})(?:[\\s,]+|$))+$`, 'iu');
/** what a time or a day starts with, in the middle of a line */
const START = new RegExp(`(?<=^|[\\s,])(?:at|kl\\.?|klokken|in|om|on|på|every|each|hver|next|this|the day after|${DAYS}|\\d{1,2}[:.]\\d{2}|\\d+ ?(?:min\\p{L}*|hours?|timer?)|from|fra|after|efter|når jeg er færdig med)(?=[\\s.])`, 'giu');
const AFTER = /^(.*?)(?:after|efter|når jeg er færdig med)\s+(?:my |min |the |every |hver |each )?(\p{L}+(?: \p{L}+)?)$/iu;
const isTime = (s: string) => { const x = s.trim(), [, before, after] = AFTER.exec(x) ?? []; return after ? (!before.trim() || TIMES.test(before.trim())) && (/^(?:workout|training|the gym|gym|træning|træningen|passet)$/iu.test(after) || !!sportNamed(after)) : TIMES.test(x) && (timesIn(x, 'en').length > 0 || new RegExp(DAYS, 'iu').test(x) || /\d/u.test(x) || saysIn(x)); };
/** "buy skyr at 5", "at 5 to buy skyr", "om at købe skyr kl. 17" → what, and when */
function split(rest: string): { thing: string; time: string } | undefined {
  const s = rest.trim().replace(/[.!?]+$/u, '');
  // the time first: as much of the line as is still a time ("tomorrow at 9 am | to call mum")
  for (const m of [...s.matchAll(/[\s,]+(?:to|about|that|om at|om|på at|at)\s+/giu)].reverse()) { const time = s.slice(0, m.index), thing = s.slice(m.index + m[0].length); if (isTime(time) && !isTime(thing) && !/^\d{1,2}[:.]\d\d/u.test(thing)) return { time, thing }; }
  for (const m of s.matchAll(START)) { const thing = s.slice(0, m.index).trim().replace(/,$/u, ''), time = s.slice(m.index); if (thing && isTime(time)) return { thing, time }; }
  return undefined;
}
/** "friday 18:30 to 20:00 wrestling": as much of it as is a time, and what is left */
const timeFirst = (s: string) => [...s.matchAll(/\s+/gu)].reverse().map((m) => ({ time: s.slice(0, m.index), thing: s.slice(m.index + m[0].length) })).find((x) => isTime(x.time) && !isTime(x.thing));
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const REMIND = line('(?:remind me|set (?:me )?a reminder|make a reminder|mind(?:e)? mig(?: lige)?|husk mig|lav en påmindelse|sæt en påmindelse)\\s+(?<rest>.+?)');
/** the reminder of the days with a plan has its own setting (local-in-app.ts) */
const TRAIN = /^(?:train|training|work ?out|lift|(?:go to|hit) the gym|(?:my |the )?(?:workouts?|gym)|træne|træning|træningen|styrketræne|gå i (?:gym|træningscenter)(?:met)?)$/iu;
const WAKE = line('(?:wake me(?: up)?|(?:set|make) (?:(?:an(?:other)?|the|my|a new|one more) )?alarm(?: clock)?|væk(?:ke)? mig|sæt (?:en |min |en ny |endnu en )?(?:alarm(?:en)?|vækkeur(?:et)?)|lav en (?:ny )?alarm)\\s*(?:for |til )?(?<rest>.+?)(?:[\\s,]+(?:again|igen|too|as well|også))?');
const LOOK = line(`(?:what(?:[’']?s| is| have i got| do i have)(?: on| going on| planned)?(?: in (?:my |the )?calendar)?|what[’']?s my (?:day|calendar|schedule) (?:like|look like)?|hvad (?:har jeg|skal jeg|sker der|står der)(?: på programmet)?(?: i (?:min )?kalender(?:en)?)?)\\s*(?:on |på )?(?<rest>(?:${DAYS}|this week|next week|i denne uge|i den her uge|næste uge|(?:this |i )?weekend(?:en)?))(?: in my calendar| i (?:min )?kalender(?:en)?)?`);
const LIST = line('(?:what|which|show(?: me)?|list|do i have(?: any)?|hvilke|hvad (?:har jeg af|for)|vis(?: mig)?|har jeg(?: nogen)?)(?: are)?(?: all)?(?: my| mine)? (?:reminders?|påmindelser)(?: (?:do i have|have i got|are (?:there|set|on)|har jeg|er der|kører))?(?: (?:kørende|running|right now|lige nu))?');
const CAL = '(?:in|to|on|into|ind i|i|til|på)\\s+(?:my |the |min )?(?:calendar|kalender(?:en)?)';
const ADD = line(`(?:add|put|sæt|læg|skriv|tilføj)\\s+(?<a>.+?)\\s+${CAL}(?<b>\\s+.+?)?`);
/** "put in my calendar that I have wrestling friday 18:30", "friday 18:30 wrestling, put it in my calendar": the same line the other way round */
const ADD2 = line(`(?:(?:add|put|sæt|læg|skriv|tilføj)(?: it| det)?\\s+${CAL}\\s*[,:]?\\s*(?:(?:that|at)\\s+)?(?:(?:i have|i[’']?ve got|jeg har|jeg skal til)\\s+)?(?<a>.+?)|(?<b>.+?)\\s*[,.]\\s*(?:add|put|sæt|læg|skriv|tilføj)\\s+(?:it|that|det|den)\\s+${CAL})`);
const adds = (text: string) => { const g = ADD.exec(text)?.groups; if (g && !/^(?:it|that|det|den)$/iu.test(g.a)) return g as Record<string, string>; const x = ADD2.exec(text)?.groups, a = x?.a ?? x?.b; return a ? { a } as Record<string, string> : undefined; };
const AGAIN = /^(?:(?:no|nej|nah|actually|faktisk|wait|vent|sorry)[\s,]+)*(?:(?:can you |kan du )?(?:make|change|set|move) (?:it|that)(?: to| at)?|(?:gør|lav|sæt|ret|flyt|skift) (?:det|den)(?: om)?(?: til)?|(?:rather|better|hellere|make that|i meant|jeg mente))\s+(.+?)(?:[\s,]+(?:instead|i stedet|please|tak))*[\s.!]*$/iu;
const NO = /^(?:no|nej)[\s,]+(.+?)[\s.!]*$/iu, GONE = line("(?:delete|remove|cancel|drop|slet|fjern|annull?er|drop) (?:it|that|that one|the reminder|den|det|den der|påmindelsen)(?: again| igen)?|(?:never mind|glem det|drop det)"), NEVER = line('never mind|glem det|drop det');
/** one that stands, by what it is about: "delete the skyr reminder", "flyt påmindelsen om skyr til kl. 22" */
const ONE = '(?:reminders?|påmindelse(?:n|r|rne)?)', TAKE = '(?:delete|remove|cancel|stop|drop|turn off|switch off|clear|slet|fjern|annull?er|slå|sluk)', PUT = '(?:move|change|set|make|push|flyt|ret|ændr|skift|sæt|gør)';
const OFF = line(`${TAKE}\\s+(?<rest>(?:.*[\\s])?${ONE}(?:\\s.*?)?)(?:\\s+fra)?`), TO = line(`${PUT}\\s+(?<rest>(?:.*[\\s])?${ONE}\\s.+?)`);
const SMALL = /^(?:reminders?|påmindelse(?:n|r|rne)?|my|the|that|this|a|an|one|for|about|to|of|on|at|with|please|again|all|every|both|min|mit|mine|den|det|de|der|en|om|på|til|med|jeg|har|i|have|set|alle|begge|kl|clock|o)$/u;
/** out of the calendar, by its title */
const UNCAL = line(`${TAKE}\\s+(?:the |my |min |mit |den |det )?(?<a>.+?)\\s+(?:from|out of|off|in|on|fra|i|ud af|af)\\s+(?:my |the |min )?(?:calendar|kalender(?:en)?)`);
const WHEN = ['When?', 'Hvornår?'], TOLD = /^(?:to|about|om at|om|på at|på)\s/iu;
const WHICH: [string, string] = ['Which one?', 'Hvilken?'];
const ASKED = /(?:Do you mean .+ or .+\?|Mener du .+ eller .+\?)$/u;

/** its answer says what stands in the calendar */
export const looksIn = (text: string): boolean => LOOK.test(text.trim());
/** the line needs the calendar read before it can be answered */
export function asksDay(text: string, convo: LocalContext['talk']['convo'] = []): boolean {
  if (text.length > 120) return false;
  if ([LOOK, UNCAL].some((x) => x.test(text.trim())) || adds(text.trim())) return true;
  // the time it was asked for, for something that goes in it
  const asked = convo.at(-1);
  return asked?.role === 'coach' && (WHEN.includes(asked.text.trim()) || ASKED.test(asked.text.trim())) && !!adds(convo.filter((t) => t.role === 'person').at(-1)?.text.trim() ?? '') && isTime(text);
}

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
    if (s.change === 'remind' || s.change === 'wake' || (s.change === 'event' && !/all day|hele dagen/iu.test(s.to))) { const r = s.change === 'event' ? readSpan(s.to, s.when, env) : readWhen(s.to, s.when, env, s.change === 'wake' ? { wake: true, exact: true } : {}); if ('either' in r && !AFTER.test(s.to)) { const [a, b] = r.either.map((x) => x.slice(11)); return c.noKey ? say(c, `Do you mean ${a} or ${b}?`, `Mener du ${a} eller ${b}?`) : undefined; } }
    const made = planSteps(records, [s], env);
    // refused: the reason, not the next reader's guess at the line ("wake me at 7" was asked which exercise it was)
    if (!('ops' in made)) { const no = dayStep(records, s, env), why = 'why' in no ? no.why : '', w = standsAlready(why) ?? (c.noKey ? refused(why) : undefined); return w && say(c, w[0], w[1]); }
    // what it settled on goes along: which event, which moment
    const t = dayStep(records, s, env), kept = { ...s, ...('made' in t ? t.made : {}) };
    if (needsYes(kept)) return say(c, 'Aven didn’t put that one there. Shall I?', 'Den har Aven ikke lagt ind. Skal jeg?', [{ how: 'offer', name: 'change_plan', steps: [kept], stamp: planStamp(records, made.ops) }]);
    if (s.change === 'event' || s.change === 'event_change') { const { set, ...e } = JSON.parse(kept.routine) as EventData & { set?: EventData }, x = clashAsk([{ id: 'new', ...(set ?? e) }]); return say(c, x?.en ?? (set ? 'Okay.' : 'It’s in.'), x?.da ?? (set ? 'Okay.' : 'Den er lagt ind.'), [{ how: 'do', name: 'change_plan', steps: [kept], stamp: planStamp(records, made.ops) }, ...(x?.offer ?? [])]); }
    if (s.change === 'wake') {
      const old = otherAlarms(records, JSON.parse(kept.routine) as { when: string; days?: number[] }, wallOf(c.now, c.tz)), many = old.length > 1;
      return say(c, old.length ? `Okay. The ${many ? 'ones' : 'one'} for ${alarmsWords(old, 'en')} ${many ? 'ring' : 'rings'} too, unless you turned ${many ? 'them' : 'it'} off in the clock.` : 'Okay.', old.length ? `Okay. ${many ? 'Dem' : 'Den'} kl. ${alarmsWords(old, 'da')} ringer også, medmindre du har slået ${many ? 'dem' : 'den'} fra i uret.` : 'Okay.', [{ how: 'do', name: 'change_plan', steps: [kept], stamp: planStamp(records, made.ops) }]);
    }
    const [en, da] = more ?? (c.mute ? ['Your phone doesn’t let Aven send notifications yet, so it can’t come until you turn them on.', 'Din telefon lader ikke Aven sende notifikationer endnu, så den kan først komme, når du slår dem til.'] : ['Okay.', 'Okay.']);
    return say(c, en, da, [{ how: 'do', name: 'change_plan', steps: [kept], stamp: planStamp(records, made.ops) }]);
  };
  const remind = (rest: string, time?: string, day?: string) => { const x = split(rest); if (!x || !x.thing) return; const thing = x.thing.replace(/^(?:to|about|that|om at|om|på at|på)\s+/iu, ''); return TRAIN.test(thing) || /[.!?]\s|(?<!\p{L})(?:remind|mind mig|wake me|væk mig)(?!\p{L})/iu.test(thing) ? undefined : act(step('remind', thing, time ?? x.time, day)); };

  /** "add dentist to my calendar friday at 10": what, and when */
  const added = (g: Record<string, string>) => { const x = g.b && isTime(g.b) ? { thing: g.a, time: g.b } : split(g.a) ?? timeFirst(g.a); return x?.thing ? { thing: upper(x.thing.replace(/^(?:an? |en |et |the |my |min )/iu, '')), time: x.time } : undefined; };
  /** nobody else to ask for the time */
  const when = () => (c.noKey ? say(c, WHEN[0], WHEN[1]) : undefined);

  // "20" to "Do you mean 08:00 or 20:00?": that line once more, with the time it is
  const before = c.talk.convo.filter((t) => t.role === 'person').at(-1)?.text.trim();
  if (coach?.role === 'coach' && ASKED.test(coach.text.trim()) && before && timesIn(text, c.lang).length && isTime(text)) {
    const clock = /(\d\d:\d\d) (?:or|eller) (\d\d:\d\d)\?$/u.exec(coach.text.trim()), t = timesIn(text, c.lang)[0], pick = clock?.slice(1).find((x) => { const m = Number(x.slice(0, 2)) * 60 + Number(x.slice(3)); return m === t.min || (!t.sure && t.min > 0 && m === t.min + 720 && !clock.slice(1).some((y) => Number(y.slice(0, 2)) * 60 + Number(y.slice(3)) === t.min)); });
    const r = REMIND.exec(before)?.groups?.rest, w = WAKE.exec(before)?.groups?.rest, a = adds(before);
    if (pick && a) { const x = added(a); return x && act(step('event', x.thing, pick, x.time)); }
    if (pick && r) return remind(r, pick, split(r)?.time);
    if (pick && w) return act(step('wake', '', pick, w));
  }
  // "friday at 10" to "When?"
  if (before && coach && WHEN.includes(coach.text.trim()) && isTime(text)) {
    const r = REMIND.exec(before)?.groups?.rest, a = adds(before)?.a;
    const done = r ? act(step('remind', r.replace(/^(?:to|about|that|om at|om|på at|på)\s+/iu, ''), text)) : a ? act(step('event', upper(a.replace(/^(?:an? |en |et |the |my |min )/iu, '')), text, text)) : undefined;
    if (done) return done;
  }
  const stand = alive(records, env).map((r) => ({ r, at: nextOf(records, r, env) ?? '~' })).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.r.createdAt - b.r.createdAt)).map((x) => x.r);
  const rows = (l: 'en' | 'da', of = stand) => of.map((r) => `${upper(r.text)}: ${whenWords(records, r, env, l)}`).join('\n');
  const none = () => say(c, 'None right now. Say what and when, and I’ll remind you.', 'Ingen lige nu. Sig hvad og hvornår, så minder jeg dig om det.');
  if (LIST.test(text)) return stand.length ? say(c, rows('en'), rows('da')) : none();

  const about = justMade(c, !!before && (LIST.test(before) || LOOK.test(before))), it = about && records.find((r) => r.id === about.changes[0]?.id && !r.deleted);
  const off = (all: Reminder[]): ModelReply | undefined => {
    const steps = all.map((r) => ({ ...step('reminder', r.text, 'off'), routine: JSON.stringify({ id: r.id }) })), made = planSteps(records, steps, env);
    return 'ops' in made ? say(c, 'Okay.', 'Okay.', [{ how: 'do', name: 'change_plan', steps, stamp: planStamp(records, made.ops) }]) : undefined;
  };
  /** "the skyr reminder", "my 9 o'clock reminder", "all my reminders": taken off, or put at another time */
  const byName = (name: string, to?: string): ModelReply | undefined => {
    const words = name.toLowerCase().replace(/(\d{1,2})(?:[:.](\d\d))?\s?([ap])\.?m\b\.?/gu, (_, h: string, m: string | undefined, half: string) => `${String((Number(h) % 12) + (half === 'p' ? 12 : 0)).padStart(2, '0')}:${m ?? '00'}`).split(/[^\p{L}\p{N}:.]+/u).filter((w) => w && !SMALL.test(w)), many = /(?<!\p{L})(?:all|every|both|alle|begge|mine)(?!\p{L})|reminders|påmindelser/iu.test(name);
    if (!stand.length) return c.noKey ? say(c, 'There are no reminders right now.', 'Der er ingen påmindelser lige nu.') : undefined;
    const fits = stand.filter((r) => { const said = `${r.text} ${whenWords(records, r, env, 'en')} ${whenWords(records, r, env, 'da')}`.toLowerCase().split(/[^\p{L}\p{N}:]+/u); return words.every((w) => said.some((x) => (/^\d/u.test(w) ? x === w.replace('.', ':') || (/^\d\d:/u.test(x) && Number(x.slice(0, 2)) % 12 === Number(w) % 12 && x.endsWith(':00')) : sameWord(x, w)))); });
    const one = fits.length === 1 ? fits[0] : !words.length && !many && it?.kind === 'reminder' ? fits.find((r) => r.id === it.id) : undefined;
    if (many && fits.length && !to) return off(fits);
    if (one) return to ? act({ ...step('reminder', one.text, to), routine: JSON.stringify({ id: one.id }) }) : off([one]);
    if (!c.noKey) return;
    return fits.length ? say(c, `${WHICH[0]}\n${rows('en', fits)}`, `${WHICH[1]}\n${rows('da', fits)}`) : say(c, `No reminder like that. These stand:\n${rows('en')}`, `Der er ingen påmindelse som den. De her står:\n${rows('da')}`);
  };
  /** what of it is the name, and what is the time it goes to */
  const moved = (rest: string) => [...rest.matchAll(/\s+(?:to|til|at|for)\s+/giu)].map((m) => ({ name: rest.slice(0, m.index), to: rest.slice(m.index + m[0].length) })).find((x) => isTime(x.to) && new RegExp(`(?<!\\p{L})${ONE}(?!\\p{L})`, 'iu').test(x.name));
  const named = (l: string, name?: string) => { const m = TO.exec(l)?.groups?.rest, x = m ? moved(m) : undefined, gone = x ? undefined : OFF.exec(l)?.groups?.rest; return x ? byName(name ?? x.name, x.to) : gone ? byName(name ?? gone) : undefined; };
  // "the skyr one" to "Which one?"
  if (before && WHICH.some((w) => coach?.text.startsWith(`${w}\n`)) && text.length < 40 && !OFF.test(text) && !TO.test(text)) { const r = named(before, text.replace(/[.!?]+$/u, '')); if (r) return r; }
  const r = named(text);
  if (r) return r;

  const look = LOOK.exec(text)?.groups?.rest;
  if (look) {
    if (!c.day) return undefined;
    const x = calendarSays(records, look, env, c.lang, false, true);
    if (!('text' in x)) return undefined;
    const y = env.events ? clashAsk(env.events, x.days) : undefined, text = `${x.text}${y ? `\n\n${c.lang === 'da' ? y.da : y.en}` : ''}`;
    return say(c, text, text, y?.offer);
  }
  /** no way in to the calendar: said, in the words any other change that didn't happen gets */
  const shut = () => (c.day && (c.day.noCalendar || !c.day.events) ? say(c, phoneSays('phone: notAllowed', 'en')!, phoneSays('phone: notAllowed', 'da')!) : undefined);
  const uncal = UNCAL.exec(text)?.groups?.a;
  if (uncal) {
    if (!c.day) return;
    return shut() ?? act(step('event_off', uncal, 'off')) ?? (c.noKey ? say(c, `I can’t find one “${uncal}” in your calendar.`, `Jeg kan ikke finde én “${uncal}” i din kalender.`) : undefined);
  }
  const add = adds(text);
  if (add) {
    if (!c.day) return;
    const x = added(add);
    return shut() ?? (x ? act(step('event', x.thing, x.time, x.time)) : undefined) ?? when();
  }
  const rest = REMIND.exec(text)?.groups?.rest;
  if (rest) return remind(rest) ?? (TOLD.test(rest) && !split(rest) ? when() : undefined);
  const wake = WAKE.exec(text)?.groups?.rest;
  if (wake && isTime(wake)) return act(step('wake', '', wake));

  // "the dentist", which Aven put in the calendar: a food or a sport with that name comes first
  const placed = c.noKey ? records.filter((r): r is OnPhone => r.kind === 'onPhone' && !r.deleted && r.what === 'event' && !r.off && r.end >= wallOf(c.now, c.tz).slice(0, r.end.length)) : [];
  const event = (r: OnPhone, to?: string) => { const { title, start, end, place } = r, was: EventData = { title, start, end, ...(place ? { place } : {}) }; return act({ ...step(to ? 'event_change' : 'event_off', title, to ?? 'off'), routine: JSON.stringify({ was, id: r.id, ...(to ? {} : { set: was }) }) }); };
  if (placed.length) {
    const m = new RegExp(`^${PLEASE}(?:(?<off>${TAKE})|${PUT})\\s+(?:the |my |min |mit |den |det )?(?<rest>.+?)[\\s.!]*$`, 'iu').exec(text)?.groups;
    const x = m && (m.off ? { name: m.rest, to: undefined } : [...m.rest.matchAll(/\s+(?:to|til)\s+/giu)].map((k) => ({ name: m.rest.slice(0, k.index), to: m.rest.slice(k.index + k[0].length) })).find((k) => isTime(k.to)));
    const name = x ? fold(x.name).replace(/ (?:appointment|event|aftale|aftalen)$/u, '') : '', hits = name && !sportNamed(name) && !TRAIN.test(name) ? placed.filter((r) => fold(r.title) === name) : [];
    if (hits.length === 1 && !records.some((r) => r.kind === 'food' && !r.deleted && fold(r.name).includes(name))) return event(hits[0], x!.to);
  }

  // about the one just made or changed: "make it 6", "no, on Friday", "delete it"
  if (!it || (it.kind !== 'reminder' && it.kind !== 'onPhone')) return;
  const to = AGAIN.exec(text)?.[1] ?? NO.exec(text)?.[1], gone = GONE.test(text);
  if (!gone && !(to && isTime(to))) return;
  // another time is one more alarm: the first can't be moved from here
  if (it.kind === 'onPhone' && it.what === 'alarm') return !gone ? act(step('wake', '', to!, it.days ? daysWords(it.days, 'en') : '')) : say(c, 'That alarm is in the phone’s clock now, so it is turned off there.', 'Den alarm står i telefonens ur nu, så den slås fra dér.');
  // never mind the change: it stands as it did before
  if (NEVER.test(text) && about!.changes[0].before) return say(c, 'Undone.', 'Fortrudt.', [{ how: 'do', name: 'undo_last', actionId: about!.id, what: about!.label }]);
  if (it.kind === 'onPhone') return event(it, gone ? undefined : to);
  if (it.train) return act(step('train_at', '', gone ? 'usual' : to!, it.when!.slice(0, 10)));
  return gone ? off([it]) : act({ ...step('reminder', it.text, to!), routine: JSON.stringify({ id: it.id }) });
}
/** The change "it" is about: the last answer's, or with only a look at what stands in between, the newest there is. With a key the Coach knows what they talked of since. */
function justMade(c: LocalContext, looked: boolean): Action | undefined {
  const said = c.talk.lastActions?.at(-1), a = said ? c.e.actions().find((x) => x.id === said) : c.noKey || looked ? justDone(c.e, c.now)[0] : undefined;
  return a?.undoneBy ? undefined : a;
}
