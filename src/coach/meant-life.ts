/**
 * The rest of what people say between two logs, in their own words: "put it back", "legs tomorrow won't work, move it to Saturday",
 * "hmm, no, Sunday", "swap legs and push", "point four" after a weight, "make that six and a half" after a night, "did you log
 * that?", "thanks" (Omar, 29 Dec: talking has to feel natural). Sets are in meant-sets.ts and meant-workout.ts, food in
 * meant-food.ts. Like there: clear is done at once with Undo, and a question or a plan in the air changes nothing.
 */
import type { Action, AnyRecord, Plan, Routine } from '../engine/model';
import { addDays } from '../engine/time';
import { dayPlan } from '../engine/week';
import type { ModelReply } from './coach';
import { planStamp, planSteps } from './change-plan';
import { correctionReply, justLogged } from './corrections';
import { lastWeight, localSleep, say, weightQuestion, type LocalContext } from './local-log';
import { onlyTalk } from './meant-sets';
import { tidy } from './meant-food';
import { daysIn, findRoutine, type PlanStep } from './plan-words';

const L = '(?<![\\p{L}\\p{N}])', R = '(?![\\p{L}\\p{N}])';
const re = (body: string, flags = 'iu') => new RegExp(`${L}(?:${body})${R}`, flags);
type Act = ModelReply['actions'][number];

/** what the last answer changed, or the newest change of this hour when only words came after it */
function lastDone(c: LocalContext): Action[] {
  const all = c.e.actions(), ids = c.talk.lastActions ?? [], now = all.filter((a) => ids.includes(a.id));
  if (now.length) return now;
  const newest = all.filter((a) => a.source !== 'system').sort((x, y) => y.at - x.at)[0];
  return newest && newest.source === 'coach' && c.now - newest.at < 3_600_000 ? [newest] : [];
}
const back = (a: Action, da: boolean): Act => ({ how: 'do', name: 'undo_last', actionId: a.id, what: a.undoes ? a.label.replace(/^[^:]+: (.+)$/u, da ? 'fortrydelsen af “$1”' : 'the undo of “$1”') : a.label });

const PUT_BACK = /^(?:(?:no|nej|wait|vent|and|og|now|jeg drak den|jeg spiste den|i did (?:have|eat|drink) it)[ ,]+)*(?:it was (?:right )?|det var rigtigt )?(?:put (?:it|that|them) (?:back|in again)(?: in)?|bring (?:it|that) back|redo(?: (?:it|that))?|undo the undo|(?:læg|sæt|skriv) (?:den|det|dem) (?:ind igen|tilbage(?: igen)?|på igen)|i want (?:it|that) back|leave it (?:where|as|how) it was|(?:lad|behold) (?:den|det) (?:stå |blive )?(?:hvor|som) (?:den|det) var|forget (?:it|that) leave it|keep it (?:where|as) it was)(?: (?:again|igen|then|så))?$/u;

/** "put it back", "leave it where it was": the last change is taken back, whether that was an undo, a deletion or a move. */
function putBack(c: LocalContext, t: string): ModelReply | undefined {
  if (!PUT_BACK.test(t.replace(/ ,/gu, '').replace(/^(?:screw it|never ?mind|glem det|pyt) /u, ''))) return;
  let done = lastDone(c).filter((a) => !a.undoneBy);
  // moved to Saturday, then to Sunday, and "leave it where it was" is where it stood at first
  if (done[0]?.type === 'coach.change_plan' && /where|hvor/u.test(t)) {
    const touched = new Set(done.flatMap((a) => a.changes.map((x) => x.id)));
    done = c.e.actions().filter((a) => a.type === 'coach.change_plan' && !a.undoneBy && c.now - a.at < 900_000 && a.changes.every((x) => touched.has(x.id))).sort((x, y) => y.at - x.at);
  }
  return done.length ? say(c, 'It’s back.', 'Den er tilbage.', done.map((a) => back(a, c.lang === 'da'))) : undefined;
}

// ── the week ────────────────────────────────────────────

const DAYW = 'monday|tuesday|wednesday|thursday|friday|saturday|sunday|mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|tomorrow|today|i morgen|i dag|day after tomorrow|i overmorgen';
const MOVE = re('move|push|shift|put|do (?:it|them|that)|take it|reschedule|flyt|ryk|rykke|flytte|skub|læg|tag (?:den|det)|tage (?:den|det)'), CANT = re('cant|cannot|can not|wont work|no time|not possible|kan ikke|kan (?:jeg|vi) ikke|når ikke|har ikke tid');
const OFF = re('skip|drop|cancel|no|leave out|take out|spring|dropper?|aflys|ingen'), SWAP = re('swap|switch|trade|byt|bytte|skift');

function week(c: LocalContext, t: string): ModelReply | undefined {
  const records = c.e.allRecords(), env = { today: c.today, now: c.now, tz: c.tz, lang: c.lang };
  if (!records.some((r): r is Plan => r.kind === 'plan' && !r.deleted)) return;
  const routines = records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted);
  const named = t.split(' ').flatMap((w) => { const bare = w.replace(/(?:dagen|dag|day|passet)$/u, ''), x = bare.length > 2 ? routines.find((r) => findRoutine(routines, bare)?.id === r.id || (/^ben/u.test(bare) && /legs?|ben/iu.test(r.name))) : undefined; return x ? [x] : []; }).filter((r, i, a) => a.indexOf(r) === i);
  const next = (r: Routine) => Array.from({ length: 8 }, (_, k) => addDays(c.today, k)).find((d) => dayPlan(records, d, c.today).items.some((i) => i.routine?.id === r.id && !(i as { done?: unknown }).done));
  const act = (rs: AnyRecord[], steps: PlanStep[], first: Act[], en: string, da: string): ModelReply | undefined => {
    const made = planSteps(rs, steps, env);
    return 'ops' in made ? say(c, en, da, [...first, { how: 'do', name: 'change_plan', steps, stamp: planStamp(rs, made.ops) }]) : undefined;
  };
  // a day called "Push" is no "push it to Friday"
  const names = named.map((r) => r.name.toLowerCase()), verbs = t.split(' ').filter((w) => !names.includes(w)).join(' ');
  const dates = [...t.matchAll(re(DAYW, 'giu'))].map((m) => ({ day: daysIn(m[0], c.today)?.[0], at: m.index, prep: /(?:to|til|på|on|til på) $/u.test(t.slice(0, m.index)) })).filter((x): x is { day: string; at: number; prep: boolean } => !!x.day);
  // "swap legs and push", "swap wednesday and friday"
  if (SWAP.test(verbs) && !re('for|exercise|øvelse').test(t)) {
    const [a, b] = named.length === 2 ? named.map(next) : dates.length === 2 ? dates.map((d) => d.day) : [];
    if (a && b && a !== b) return act(records, [{ change: 'swap_days', routine: '', exercise: '', when: a, to: b }], [], 'Swapped.', 'Byttet.');
  }
  const one = named.length === 1 ? named[0] : undefined;
  if (one && OFF.test(verbs) && !MOVE.test(verbs) && !dates.some((d) => d.prep) && !re('but|men|set|sæt|\\d+').test(t)) {
    const day = dates[0]?.day ?? next(one);
    if (day) return act(records, [{ change: 'off', routine: one.name, exercise: '', when: day, to: '' }], [], 'Skipped this week.', 'Sprunget over i denne uge.');
  }
  if (one && (MOVE.test(verbs) || CANT.test(verbs)) && dates.length) {
    const to = (dates.filter((d) => d.prep).at(-1) ?? (dates.length > 1 ? dates.at(-1) : MOVE.test(verbs) && !CANT.test(verbs) ? dates[0] : undefined))?.day, from = next(one);
    if (!to) return c.noKey ? say(c, `Which day shall ${one.name} be instead?`, `Hvilken dag skal ${one.name} være i stedet?`) : undefined;
    if (from && to !== from) return act(records, [{ change: 'move', routine: one.name, exercise: '', when: from, to }], [], 'Moved.', 'Flyttet.');
  }
  // "hmm, no, Sunday" right after a move: the same one, there instead
  const moved = lastDone(c).find((a) => a.type === 'coach.change_plan' && !a.undoneBy), last = c.talk.convo.at(-1), asked = last?.role === 'coach' ? /^(?:Which day shall (.+) be instead|Hvilken dag skal (.+) være i stedet)\?/u.exec(last.text) : undefined;
  if (dates.length === 1 && !one && (moved || asked) && t.split(' ').length <= 10) {
    if (asked) { const r = findRoutine(records, asked[1] ?? asked[2]), from = r && next(r); return r && from ? act(records, [{ change: 'move', routine: r.name, exercise: '', when: from, to: dates[0].day }], [], 'Moved.', 'Flyttet.') : undefined; }
    const short = t.replace(re(`${DAYW}|no|nej|wait|vent|or|eller|rather|hellere|then|så|make it|make that|do|on|to|til|på|tag|instead|i stedet|better|bedre|hmm|and|og|its|lets`, 'giu'), '').replace(/[ ,]+/gu, ' ').trim();
    if (short && !/^(?:no|nej|eller|or|make|wait|vent)(?!\p{L})/u.test(t)) return;
    // as it stood before that move
    const undone = new Map(moved!.changes.flatMap((ch) => (ch.before ? [[ch.id, ch.before] as const] : []))), before = records.map((r) => (undone.has(r.id) ? ({ ...r, ...undone.get(r.id) } as AnyRecord) : r));
    const plan0 = (d: string, rs: AnyRecord[]) => new Set(dayPlan(rs, d, c.today).items.flatMap((i) => (i.routine ? [i.routine.id] : [])));
    const days = Array.from({ length: 8 }, (_, k) => addDays(c.today, k)), r = routines.find((x) => days.some((d) => plan0(d, records).has(x.id) && !plan0(d, before).has(x.id))), at = r && days.find((d) => plan0(d, records).has(r.id) && !plan0(d, before).has(r.id));
    if (r && at && at !== dates[0].day) return act(records, [{ change: 'move', routine: r.name, exercise: '', when: at, to: dates[0].day }], [], 'Moved.', 'Flyttet.');
  }
  return undefined;
}

// ── weight, a night, a run ──────────────────────────────

const AROUND0 = /^(?:(?:oh|and|so|ok|okay|um|uh|also|åh|og|ja|øh) )+/u;
const NUM = '(\\d{2,3}(?:\\.\\d+)?)';
function numbers(c: LocalContext, text: string, t: string): ModelReply | undefined {
  const records = c.e.allRecords(), front = justLogged(c.e, c.talk.lastActions), last = c.talk.convo.at(-1);
  // "28" for 82: the figures the other way round, asked with the number it looks like
  const weigh = re(`(?:i )?weigh(?:ed)?(?: in at)?|weight(?: is| was)?|jeg (?:vejer|vejede)|vægten (?:er|var|sagde)`).test(t), said = new RegExp(`${L}${NUM}${R}`, 'u').exec(t), known = lastWeight(records, c.today);
  if (weigh && said && known && !/\?/u.test(text)) {
    const kg = Number(said[1]), turned = /^\d\d$/u.test(said[1]) ? Number([...said[1]].reverse().join('')) : 0;
    if (Math.abs(known.kg - kg) > 15 && turned && Math.abs(known.kg - turned) <= 3) return say(c, `${kg} kg can’t be right. Was it ${turned} kg?`, `${kg} kg kan ikke passe. Var det ${turned} kg?`, [{ how: 'offer', name: 'log_weight', kg: turned, day: c.today }]);
  }
  if (last?.role === 'coach' && /(?:Was it|Var det) \d+(?:[.,]\d)? kg\?(?:\n|$)/u.test(last.text)) {
    const kg = said && Number(said[1]);
    if (kg && known && Math.abs(known.kg - kg) <= 5) return weightQuestion(records, kg, c.today, c.lang) ?? say(c, 'Logged.', 'Logget.', [{ how: 'do', name: 'log_weight', kg, day: c.today }]);
  }
  const scale = /^(?:i |jeg )?(?:weighed(?: (?:myself|in))?|(?:vejer|vejede)(?: mig)?)(?: (?:at|in at|på|til))? (\d{2,3}(?:\.\d+)?)(?: ?(?:kg|kilos?))?(?: (?:this morning|today|i morges|i dag|her til morgen))?$/u.exec(t);
  if (scale) return weightQuestion(records, Number(scale[1]), c.today, c.lang) ?? say(c, 'Logged.', 'Logget.', [{ how: 'do', name: 'log_weight', kg: Number(scale[1]), day: c.today }]);
  const it = front.length === 1 ? front[0] : undefined;
  // "I drank like a third of a litre", and nothing else in the glass was named
  const drunk = /^(?:and )?(?:i |jeg )?(?:just )?(?:drank|drunk|drak)(?: (?:like|about|around|cirka|ca))? (.+)$/u.exec(text.toLowerCase().replace(/[.,!]+/gu, ' ').replace(/\s+/gu, ' ').replace(AROUND0, '').trim())?.[1], part = drunk && /^(?:an? |en |et )?(third|quarter|half|three quarters?|tredjedel|kvart|halv)(?: (?:of|af))?(?: (?:an?|en))? (?:l|liters?|litres?)(?: (?:just now|lige nu))?$/u.exec(drunk)?.[1];
  if (part && !(it?.kind === 'food' && it.ml)) return say(c, 'Logged.', 'Logget.', [{ how: 'do', name: 'log_water', ml: /third|tredjedel/u.test(part) ? 330 : /three/u.test(part) ? 750 : /half|halv/u.test(part) ? 500 : 250, day: c.today }]);
  // "point four" after 82
  const dot = /^(?:and |og |actually )?(?:point|komma|comma) (\d|one|two|three|four|five|six|seven|eight|nine|en|to|tre|fire|fem|seks|syv|otte|ni)$/u.exec(t);
  if (it?.kind === 'bodyweight' && dot) { const n = /^\d$/u.test(dot[1]) ? Number(dot[1]) : Number(tidy(`${dot[1]} g`).split(' ')[0]) || ({ one: 1, en: 1, to: 2, fire: 4 } as Record<string, number>)[dot[1]]; if (n) return say(c, 'Fixed.', 'Rettet.', [{ how: 'do', name: 'fix_log', entryId: it.id, amount: Math.floor(it.kg) + n / 10 }]); }
  const more = /^(?:ej|eh|nej|no)[ ,]+(\d{2,3}(?:\.\d+)?)(?: ?kg)?$/u.exec(t);
  if (it?.kind === 'bodyweight' && more && Math.abs(it.kg - Number(more[1])) <= 15) return say(c, 'Fixed.', 'Rettet.', [{ how: 'do', name: 'fix_log', entryId: it.id, amount: Number(more[1]) }]);
  if (it?.kind === 'activity') { const k = /^(?:it was |det var |about |cirka |like )?(\d+(?:\.\d+)?) ?(?:k|km|ks|kilometers?|kilometres?|kilometer)$/u.exec(t); if (k) return correctionReply(c.e, c.talk.lastActions, [], `no, ${k[1]} km`, c.today, c.lang); }
  // a night: the last number said is the one
  const slept = lastDone(c).some((a) => a.type === 'coach.log_sleep' && !a.undoneBy), hours = [...t.replace(re('(\\d+) (?:og )?en halv', 'gu'), '$1.5').matchAll(/(?<![\d.])(\d{1,2}(?:\.\d+)?)(?= ?(?:h|hours?|hrs?|timer|time|t)(?!\p{L})|$)/gu)].map((m) => Number(m[1])).filter((v) => v >= 1 && v <= 14);
  if (hours.length && !/\?/u.test(text) && !re('nap|lur|between|mellem|(?:woke|vågnede)(?: up)?(?: (?:at|around|by|kl))? \\d+').test(t) && !/\d (?:to|til) \d/u.test(t)) {
    if (re('slept|sleep|sov|sovet|søvn').test(t) || (slept && t.split(' ').length <= 6 && /^(?:(?:no|nej|or|eller|make that|its|it was|det var|more like|nærmere|only|kun|og|and) )*\d/u.test(t))) return localSleep(c, c.lang === 'da' ? `jeg sov ${String(hours.at(-1)).replace('.', ',')} timer i nat` : `slept ${hours.at(-1)} hours last night`);
  }
  return undefined;
}

/** An answer that only says the line wasn't understood, or not all of it. */
const LOST = /can’t find|can’t skip a set|The same as what\?|Det samme som hvad\?|kan ikke springe et sæt over|isn’t in the app’s food list|isn’t in this workout|can’t tell what|What was in it\?|Which meal\?|What did you do\?|What did you lift\?|Which exercise was that\?|Which number is the weight\?|Which set is that\?|exact number on the scale|How many hours|^Nothing is waiting|kan ikke finde|er ikke i appens madliste|er ikke med i den her træning|kan ikke se, hvad|Hvad var der i\?|Hvilket måltid\?|Hvad lavede du\?|Hvad løftede du\?|Hvilken øvelse var det\?|Hvilket tal er vægten\?|Hvilket sæt er det\?|det præcise tal på vægten|Hvor mange timer|^Der er ikke noget, der venter/u;
/** "one more at 80" lacks the reps, and asking is right; "log that" lacks nothing. */
const NO_REPS = /How many reps was that on|Hvor mange gentagelser blev det/u;
const THIS_SET = /(?<!\p{L})(?:log|save|add|gem|skriv) (?:it|that|this|my|the|den|det|mit)(?!\p{L})|(?<!\p{L})(?:\d|two|three|to|tre) (?:sets|sæt)(?!\p{L})/iu, FEW_KG = /(?:with|med) (\d{1,2}) kg\?/u;
export const isLost = (r: ModelReply, text: string): boolean => !r.actions.some((a) => a.how === 'do')
  && (LOST.test(r.say) || (NO_REPS.test(r.say) && (!/\d/u.test(text) || THIS_SET.test(text) || (Number(FEW_KG.exec(r.say)?.[1] ?? 99) <= 15 && !/\d ?k/iu.test(text)))));

// ── a word in between ───────────────────────────────────

const DID_YOU = /^(?:and )?(?:did (?:you|it|that) (?:log|save|get|count|write)(?: (?:that|it|this))?(?: down)?|did (?:it|that) (?:get )?(?:logged|saved|count|work)|what did you (?:just )?(?:log|save|write)(?: down)?(?: (?:just now|now))?|is (?:it|that) (?:logged|saved)|(?:fik|har) du (?:logget|skrevet|gemt|fik) (?:den|det)(?: ned)?|hvad (?:loggede|skrev|gemte) du(?: (?:lige|nu|ned))*|blev (?:den|det) (?:logget|gemt)|er (?:den|det) (?:logget|gemt))$/u;
const THANKS = /^(?:(?:ok|perfect|great|nice|cool|super|fedt|perfekt|haha|awesome)[ ,]+)*(?:thanks|thank you|thx|ty|cheers|tak|tusind tak|mange tak|legend|youre a legend|appreciate it)(?!\p{L})(?:[ ,]+(?:man|bro|coach|mate|a lot|so much|youre a legend|youre the best|legend|love it|for hjælpen|skal du have|du er en legende))*$/u;
const HELLO = /^(?:hey|hi|hello|yo|hej|heya|sup|whats up|godmorgen|good morning|morning|goddag)(?: (?:coach|there|man|bro|aven|du|med dig))*$/u;
const FINE = /^(?:(?:ok|okay|okey|good|great|nice|cool|perfect|haha+|lol|awesome|sweet|got it|alright|fine|sounds good|yes good|fedt|fint|super|perfekt|godt|sejt|okay godt|nice one|love it|nice that burned|that burned|that was hard|that was easy|det brændte|den var hård|phew|puh)[ ,.]*)+$/u;

function between(c: LocalContext, raw: string): ModelReply | undefined {
  if (!c.noKey) return;
  const t = raw.toLowerCase().normalize('NFKC').replace(/['’]/gu, '').replace(/[.!?]+$/gu, '').replace(/\s+/gu, ' ').trim();
  if (DID_YOU.test(t)) {
    const a = lastDone(c).filter((x) => !x.undoneBy && !x.undoes), what = a.map((x) => x.label).join('; ');
    return what ? say(c, `Yes: ${what}.`, `Ja: ${what}.`) : say(c, 'Nothing is logged just now. Say what you did, and I’ll log it.', 'Der er ikke logget noget lige nu. Sig, hvad du lavede, så logger jeg det.');
  }
  const last = c.talk.convo.at(-1);
  // an open question isn't answered with "okay"
  if (last?.role === 'coach' && /\?/u.test(last.text)) return;
  if (THANKS.test(t)) return say(c, 'Any time.', 'Det var så lidt.');
  if (HELLO.test(t)) return say(c, 'Hey. What did you eat or lift?', 'Hej. Hvad har du spist eller løftet?');
  return FINE.test(t) && last ? say(c, 'Good.', 'Godt.') : undefined;
}

/** What is said between two logs, or nothing: the readers after this one take it. */
export function lifeTalk(c: LocalContext, text: string): ModelReply | undefined {
  if (text.length > 160) return;
  // with a key the Coach itself talks and plans; only what is plain stays here
  if (!c.noKey) return putBack(c, tidy(text));
  const word = between(c, text);
  if (word) return word;
  const t = tidy(text);
  if (!t) return;
  const kept = putBack(c, t) ?? numbers(c, text, t);
  if (kept) return kept;
  // a day is what a plan is about, so "tomorrow" is no reason to wait here; a wish or a question is
  return /\?/u.test(text) || onlyTalk(text.replace(re(`${DAYW}|next week|this week|(?:i )?(?:cant|can not|cannot)(?: do)?|lets|ill|kan vi ikke|kan jeg ikke|kan vi|skal`, 'giu'), ' ')) ? undefined : week(c, t);
}
