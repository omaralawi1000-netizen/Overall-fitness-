/**
 * The first talk without the AI (docs/coach/IN-APP.md "The first talk"): no key yet, or no connection. The same questions in
 * their fixed words; the phone reads the taps and simple answers, makes the week from the app's own starter rules, and keeps
 * what it can't use itself as a note, so the Coach has it from its first real answer.
 */
import { settingsIn } from '../engine/log';
import type { ActivityType, AnyRecord, Plan } from '../engine/model';
import { buildStarter, type Access, type StarterAnswers } from '../engine/starter';
import { WEEKDAY } from '../engine/mergeOld';
import { exerciseInfo, exerciseName } from '../engine/training';
import { after, weekPlan } from '../engine/week';
import { dayWord, onDays, sportNamed, sportText } from '../engine/week-words';
import { planStamp, planSteps } from './change-plan';
import type { ModelReply } from './coach';
import { forWeek, QUESTIONS, TOPICS, type Topic } from './first-questions';
import { metAfter, ownProgram, toAsk, type Met } from './first-talk';
import type { LocalContext } from './local-log';
import { timeIn, type Env, type PlanStep } from './plan-words';
import { CHAT_WORDS } from './words';

const is = (words: string) => new RegExp(`(?<!\\p{L})(?:${words})(?!\\p{L})`, 'iu');
const DAY_WORDS = ['sun(?:day)?s?|søn(?:dag(?:en?|ene)?)?', 'mon(?:day)?s?|man(?:dag(?:en?|ene)?)?', 'tue(?:s|sday)?s?|tir(?:sdag(?:en?|ene)?)?', 'wed(?:nesday)?s?|ons(?:dag(?:en?|ene)?)?', 'thu(?:rs|rsday)?s?|tor(?:sdag(?:en?|ene)?)?', 'fri(?:day)?s?|fre(?:dag(?:en?|ene)?)?', 'sat(?:urday)?s?|lør(?:dag(?:en?|ene)?)?'].map(is);
const weekdays = (text: string) => DAY_WORDS.flatMap((re, d) => (re.test(text) ? [d] : []));
const A_DAY = `(?:${DAY_WORDS.map((re) => re.source).join('|')})`;
/** "not wednesday", "any day but friday", "ikke om onsdagen" */
const NOT_ON = new RegExp(`(?:(?<!\\p{L})(?:not|except|excluding|day but|ikke|undtagen|pånær|bortset fra)|n['’]t)\\s+(?:(?:on|om|for|do|a|i)\\s+)*${A_DAY}(?:\\s+(?:or|and|og|eller)\\s+${A_DAY})*`, 'giu');
const daysOff = (text: string) => weekdays((text.match(NOT_ON) ?? []).join(' '));
const ANY_DAY = /(?<!\p{L})(?:every ?day|any ?day|all days|hver dag|alle dage)(?!\p{L})/iu;
const LIFTS = is('lift\\p{L}*|gym|weights|strength|styrke\\p{L}*|vægte|center|fitness|workouts?');
const UNSURE = /^\P{L}*(?:i (?:don['’]?t|do not) (?:know|care)|not sure|idk|no idea|(?:it )?doesn['’]?t matter|whatever|(?:det )?ved (?:det |jeg )?ikke|(?:det er )?lige ?meget)(?!\p{L})/iu;
const NO = /^\W*(?:no|nope|none|nothing|never|nah|nej|ingen(?:ting)?|intet|aldrig|der sker ikke noget)(?!\p{L})/iu;
/** "no, nothing at all", and not "no squats" or "no, but exams in january" */
const onlyNo = (text: string) => NO.test(text) && /^(?:(?:no|nope|none|nothing|never|nah|not|at|all|really|right|now|thanks|hurts|coming|up|reminder|nej|ingen(?:ting)?|intet|aldrig|slet|ikke|tak|noget|der|sker|gør|ondt|lige|nu|påmindelse)(?!\p{L})\P{L}*)+$/iu.test(text.replace(/^\P{L}+/u, ''));
/** "at 19", "kl. 18.30", "7 pm" */
const clock = (text: string) => { const m = /(?<!\p{L})(?:at|kl\.?|around|ved)\s*(\d{1,2})(?![\d:.]\d)\s*(pm)?|(?<!\d)(\d{1,2})\s*(am|pm)(?!\p{L})/iu.exec(text), h = m && Number(m[1] ?? m[3]) + (/pm/iu.test(m[2] ?? m[4] ?? '') && Number(m[1] ?? m[3]) < 12 ? 12 : 0); return timeIn(text) ?? (h && h < 24 ? `${String(h).padStart(2, '0')}:00` : undefined); };

/** The sports in "football tuesdays at 19 and swimming on friday", each with its days. */
const sportsIn = (text: string) => text.split(/[,;.\n](?!\d)|(?<!\p{L})(?:and|og)(?!\p{L})/u).reduce<{ sport: string; days: number[]; time?: string }[]>((out, part) => {
  const sport = sportNamed(part), days = weekdays(part), bare = /(?<![\d:.])([6-9]|1\d|2[0-2])(?![\d:.]|\s*(?:min|km|h))/u.exec(part)?.[1], time = clock(part) ?? (bare && days.length ? `${bare.padStart(2, '0')}:00` : undefined);
  if (sport) out.push({ sport, days, ...(time ? { time } : {}) });
  // the match is on a day and at a time of its own
  else if (out.length && days.length && is('match(?:es)?|games?|kamp(?:e|en)?').test(part)) out.push({ sport: out.at(-1)!.sport, days, ...(time ? { time } : {}) });
  // "wrestling monday, gym wednesday": the days after that are not the sport's
  else if (LIFTS.test(part)) out.push({ sport: '', days: [] });
  else if (out.length) { const last = out.at(-1)!; last.days.push(...days); if (time) last.time ??= time; }
  return out;
}, []).filter((x) => x.sport);
/** "every day", "three times a week": which weekdays, or how many when they don't say which. A sport's own days are not for lifting. */
function daysOf(text: string): number[] | number | undefined {
  const off = daysOff(text), busy = new Set(sportsIn(text).flatMap((x) => x.days)), named = weekdays(text.replace(NOT_ON, ' ')).filter((d) => !busy.has(d));
  if (named.length) return named;
  // free every day is no wish to lift every day
  if (ANY_DAY.test(text)) return off.length ? [1, 3, 5, 6, 2, 4].filter((d) => !off.includes(d)).slice(0, 3) : 3;
  if (is('weekends?|weekenden?').test(text)) return [6, 0];
  if (is('weekdays?|hverdagen?|hverdage').test(text)) return [1, 2, 3, 4, 5];
  return Number(/(?<![\d:.])([1-6])(?![\d:.])/u.exec(text)?.[1] ?? ['one|once|én|en gang|en dag', 'two|twice|to gange|to dage|^to$', 'three|tre', 'four|fire', 'five|fem', 'six|seks'].findIndex((w) => is(w).test(text)) + 1) || undefined;
}
/** How long they have lifted: "a year, maybe a bit more" is some, not a lot. */
function experienceIn(level: string): StarterAnswers['experience'] {
  const years = Number(/(\d+)/u.exec(level)?.[1] ?? NaN) || ['a year|one|et år|et års|et', 'two|to', 'three|tre', 'four|fire', 'five|fem', 'many years|mange år|ten|ti'].findIndex((w) => is(w).test(level)) + 1;
  if (/less|under|month|måned/iu.test(level) || !years) return !level || /less|under|month|måned|never|aldrig/iu.test(level) ? 'new' : 'some';
  return years > 3 || (years === 3 && /more|mere|over/iu.test(level)) ? 'experienced' : 'some';
}

function answersFrom(records: AnyRecord[], said: Met['said'] = {}): StarterAnswers {
  const goal = records.flatMap((r) => (r.kind === 'memory' && !r.deleted && r.topic === 'goal' ? [r.text] : [])).join(' '), long = said.long ?? '', level = said.level ?? '', place = said.place ?? '', hurt = said.hurt ?? '';
  const plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted), sports = Object.entries(plan?.activities ?? {}).flatMap(([d, list]) => (list as ActivityType[]).map((sport) => ({ weekday: Number(d), sport })));
  const minutes = /half|halv/iu.test(long) ? 30 : Number(/(\d{2,3})/u.exec(long)?.[1]) || (is('hour|time').test(long) ? 60 : undefined), off = Object.values(said).flatMap(daysOff), asked = daysOf(said.days ?? ''), experience = experienceIn(level);
  const days = Array.isArray(asked) ? asked.filter((d) => !off.includes(d)) : asked && ANY_DAY.test(said.days ?? '') && experience === 'experienced' ? 4 : asked;
  // told in passing counts too: "I did deadlifts once, but they hurt my back"
  const pains = [hurt, ...Object.entries(said).flatMap(([t, x]) => (t === 'hurt' ? [] : x.split(/[.!?\n]/u).filter((y) => /ondt|skade|hurt|pain|injur/iu.test(y))))].join(' ');
  const access: Access = is('gym|center|centeret|fitness\\p{L}*').test(place) ? 'fullGym' : is('barbell|vægtstang|stang').test(place) ? 'barbellHome' : /without|uden|outside|nothing|intet/iu.test(place) ? 'bodyweight' : is('weights?|vægte|dumbbells?|håndvægte?|kettlebells?').test(place) ? 'homeDumbbells' : /home|hjemme/iu.test(place) ? 'bodyweight' : 'fullGym';
  const hurts = ([['shoulder', 'shoulders?|skulder|skuldre\\p{L}*'], ['back', 'back|ryg\\p{L}*|lænd\\p{L}*|deadlifts?|dødløft'], ['knee', 'knees?|knæ\\p{L}*|squats?|lunges?']] as const).flatMap(([k, re]) => (is(re).test(pains) ? [k] : []));
  return {
    goal: /musc|musk|bigger|større/iu.test(goal) ? 'muscle' : /strong|stærk/iu.test(goal) ? 'strength' : /fat|fedt|lose|tabe/iu.test(goal) ? 'fatloss' : 'general',
    days: Array.isArray(days) && !days.length ? 2 : days ?? 2, access, sports, hurts, experience,
    // weights at home are no bar to hang from, unless they say so
    bare: access === 'bodyweight' || (access === 'homeDumbbells' && !/pull|chin|bar(?!\p{L})|stang/iu.test(place)), ...(minutes ? { minutes } : {}),
  };
}

/** Their first week from what they told the phone, as the Coach would prepare it. */
export function firstWeek(records: AnyRecord[], met: Met | undefined, lang: Env['lang']): PlanStep[] {
  const made = buildStarter(answersFrom(records, met?.said)), step = (change: string, routine: string, to: string): PlanStep => ({ change, routine, exercise: '', to, when: '' });
  const named = (name: string) => { const own = made.routines.length === 1 ? name.replace(/ A$/u, '') : name; return lang === 'da' ? own.replace('Full body', 'Hele kroppen').replace('Upper', 'Overkrop').replace('Lower', 'Underkrop').replace('Legs', 'Ben') : own; };
  const s = { ...made, routines: made.routines.map((r) => ({ ...r, name: named(r.name) })) };
  const items = (r: (typeof s.routines)[number]) => r.items.map((i) => `${exerciseName(exerciseInfo(i.exerciseId, records), 'en')} ${i.targetDurationSec ? `${i.workingSets}x${i.targetDurationSec}s` : `${i.workingSets}x${i.repMin}-${i.repMax}`} rest ${i.restSec}`).join(', ');
  const used = s.routines.map((r, i) => ({ r, days: Object.entries(s.weekly).flatMap(([d, n]) => (n === i ? [Number(d)] : [])) })).filter((x) => x.days.length);
  return [...used.map(({ r }) => step('new', r.name, items(r))), step('week', '', used.flatMap(({ r, days }) => days.map((d) => `${WEEKDAY[d].toLowerCase()} ${r.name}`)).join(', '))];
}

/** The last words of the first talk: what their answers led to, from what is saved, and what comes first. */
export function summary(records: AnyRecord[], env: Env): string {
  const da = env.lang === 'da', s = settingsIn(records), { kcal, protein } = s?.targets ?? {}, days = weekPlan(records, env.today, env.today, 7), first = days.find((d) => d.items.some((i) => i.routine));
  const quiet = records.some((r) => r.kind === 'coachItem' && !r.deleted && r.quietTopic === 'food'), list = days.flatMap((d) => d.items.map((i) => `${dayWord(d.day, env.today, env.lang)} ${i.routine?.name ?? sportText(i.sport!, env.lang)}`));
  return [
    da ? 'Det var det hele. Her er, hvad det blev til:' : 'That was all of it. Here is what it became:',
    list.length ? `${da ? 'Din uge' : 'Your week'}: ${list.join(', ')}.` : da ? 'Din uge: tom endnu. Læg dit program ind under Træn, Programmer.' : 'Your week: still empty. Put your program in under Train, Routines.',
    ...(kcal || protein ? [`${da ? 'Mad' : 'Food'}: ${[kcal ? `${kcal} kcal` : '', protein ? `${protein} g protein` : ''].filter(Boolean).join(da ? ' og ' : ' and ')} ${da ? 'om dagen' : 'a day'}.`] : quiet ? [da ? 'Mad: den lader jeg ligge.' : 'Food: I leave it alone.'] : []),
    ...(s?.trainAt ? [`${da ? 'Påmindelse' : 'Reminder'}: ${s.trainAt}${da ? ' de dage, du træner' : ' on the days you train'}.`] : []),
    ...(first ? [da ? `Først: ${first.items.find((i) => i.routine)!.routine!.name}, ${dayWord(first.day, env.today, 'da')}. Tryk Start på forsiden.` : `First: ${first.items.find((i) => i.routine)!.routine!.name}, ${dayWord(first.day, env.today, 'en')}. Tap Start on Home.`] : []),
  ].join('\n');
}

const wordsOf = (key: 'skipIt' | 'justStart') => [CHAT_WORDS.en[key], CHAT_WORDS.da[key]];
type Act = ModelReply['actions'][number];

/** The phone's answer to the question of the first talk that stands open; nothing when none does, or when the Coach heard the earlier answers and the phone didn't. */
export function localFirstTalk(c: LocalContext, text: string): ModelReply | undefined {
  const met = c.talk.met, topic = met?.open, records = c.e.allRecords(), x = toAsk(records, met), said = text.trim();
  if (!met || !topic || !x || !said || said.includes('?')) return;
  const L = (en: string, da: string) => (c.lang === 'da' ? da : en), env: Env = { today: c.today, now: c.now, tz: c.tz, lang: c.lang };
  if (!x.week && met.asked.some((t) => t !== topic && ['days', 'long', 'place', 'level', 'hurt'].includes(t) && met.said?.[t] === undefined) && !met.later) return;
  const skip = wordsOf('skipIt').includes(said), start = wordsOf('justStart').includes(said), none = skip || start;
  const steps: PlanStep[] = [], notes: Act[] = [], step = (change: string, thing = '', to = '', when = '') => { const s = { change, routine: '', exercise: thing, to, when }; if ('ops' in planSteps(records, [...steps, s], env)) { steps.push(s); return true; } return false; };
  const note = (kind: 'about' | 'preference' | 'health' | 'life', en: string, da: string) => { 
    // a long answer is kept whole, in a few notes
    const parts = said.split(/(?<=[.!])\s+/u).reduce<string[]>((out, x) => (out.length && `${out.at(-1)} ${x}`.length <= 160 ? [...out.slice(0, -1), `${out.at(-1)} ${x}`] : [...out, x]), []);
    for (const part of parts.slice(0, 5)) notes.push({ how: 'do', name: 'remember', topic: kind, text: `${L(en, da)}: ${part}`.slice(0, 200) });
  };
  const picked = (i: number) => QUESTIONS[topic].picks?.en[i] === said || QUESTIONS[topic].picks?.da[i] === said;
  const reply = (say: string, next: Met, ask?: Topic, offer?: PlanStep[]): ModelReply => {
    const all = offer ?? steps, made = all.length ? planSteps(records, all, env) : undefined;
    return { say, actions: [...(made && 'ops' in made ? [{ how: offer ? 'offer' as const : 'do' as const, name: 'change_plan' as const, steps: all, stamp: planStamp(records, made.ops) }] : []), ...notes], met: next, ...(ask ? { ask } : {}) };
  };
  /** the same question once more, for what is still missing */
  const again = (say: string): ModelReply => reply(say, met, topic);
  let effect = '', open: ModelReply['open'];
  /** the sports they name with their days, put in the week */
  const putSports = () => sportsIn(said).filter((s) => s.days.length && s.days.every((d) => step('also', '', sportText(s.sport as ActivityType, 'en'), `every ${WEEKDAY[d].toLowerCase()}${s.time ? ` ${s.time}` : ''}`)));
  const free = topic === 'now' && LIFTS.test(said) && !ownProgram(said) ? daysOf(said) : undefined, lifting = Array.isArray(free) ? free : undefined;

  if (!none) switch (topic) {
    case 'goal': step('goal', said); effect = L('That decides the plan, and the food.', 'Det bestemmer planen, og maden.'); break;
    case 'name': {
      if (UNSURE.test(said) || onlyNo(said)) break;
      // "Sofie, and I'm 31": the name is what comes first
      const name = said.replace(/^(?:hi|hey|hej)[\s,]+/iu, '').replace(/^(?:my name is|my name'?s|i[’']?m|i am|it[’']?s|call me|jeg hedder|mit navn er|jeg er|kald mig|det er)\s+/iu, '').split(/[,.!;:\n]|\s(?:and|but|it|so|og|men|så|jeg|i)\s/iu)[0].trim();
      if (name.split(/\s+/u).length > 3 || !/^[\p{L}\s'’-]+$/u.test(name)) return again(L('What’s your name? Just the name is enough.', 'Hvad hedder du? Bare navnet er nok.'));
      step('setting', 'name', name); effect = L(`Hi ${name}.`, `Hej ${name}.`); break;
    }
    case 'now': {
      if (picked(2) || picked(3)) return again(L('Which one, and on which days? “Football tuesday at 19” is enough.', 'Hvilken, og hvilke dage? “Fodbold tirsdag kl. 19” er nok.'));
      const put = putSports();
      if (lifting) effect = L(`Then I put the workouts ${onDays(lifting, 'en')}.`, `Så lægger jeg træningen ${onDays(lifting, 'da')}.`);
      if (!onlyNo(said) && !put.length) note('about', 'Trains now', 'Træner nu');
      if (put.length || !effect) effect = put.length ? L('That is in your week now, and the workouts are placed around it.', 'Det står i din uge nu, og træningen bliver lagt uden om.') : ownProgram(said) ? L('You can type it in under Train, Routines. The Coach can read it from a photo once it is connected.', 'Du kan skrive det ind under Træn, Programmer. Coachen kan læse det fra et billede, når den er forbundet.') : ''; break;
    }
    // it varies: asked once more, then the phone picks two and says so
    case 'days': if (putSports().length) effect = L('The sport is in your week now.', 'Sporten står i din uge nu.'); if (!daysOf(said) && !met.said?.days) { const r = again(`${effect} ${L('Which weekdays, or how many? “Monday and Thursday” or “two” is enough. You can move them later.', 'Hvilke ugedage, eller hvor mange? “Mandag og torsdag” eller “to” er nok. Du kan flytte dem senere.')}`.trim()); return { ...r, met: { ...met, said: { ...met.said, days: said } } }; } break;
    case 'long': effect = L('Then I only put in what fits in that.', 'Så lægger jeg kun ind, hvad der er plads til.'); break;
    case 'place': effect = L('Then you only get exercises you can do there.', 'Så får du kun øvelser, du kan lave der.'); break;
    case 'level': if (!picked(0)) note('about', 'Has lifted', 'Har styrketrænet'); effect = picked(0) ? L('Then we start with few sets, so you can learn the lifts.', 'Så starter vi med få sæt, så du kan lære øvelserne.') : L('That sets how much you start with.', 'Det bestemmer, hvor meget du starter med.'); break;
    case 'hurt': if (!onlyNo(said)) { note('health', 'Hurts, or can’t stand', 'Gør ondt, eller kan ikke fordrage'); effect = x.week ? L('An exercise that bothers it can be swapped where you see it, in the workout or under Train.', 'En øvelse, der generer det, kan byttes dér, hvor du ser den, i træningen eller under Træn.') : ''; } break;
    case 'remind': {
      if (NO.test(said) || picked(3) || /(?<!\p{L})(?:ikke|ingen|uden|no|not|without|don['’]?t)(?!\p{L}).*(?:påmind|minde|remind)/iu.test(said)) break;
      const time = clock(said) ?? (is('mornings?|morgen\\p{L}*').test(said) ? '07:00' : is('afternoons?|eftermiddag\\p{L}*').test(said) ? '16:00' : is('evenings?|aften\\p{L}*').test(said) ? '18:00' : undefined);
      if (!time && /(?<!\p{L})(?:ikke|not|don['’]?t)(?!\p{L})/iu.test(said)) break;
      if (!time) return again(L('What time? “17:30” is enough.', 'Hvad tid? “17:30” er nok.'));
      if (step('setting', 'trainAt', time)) effect = L(`The phone reminds you at ${time} on the days you train.`, `Telefonen minder dig om det kl. ${time} de dage, du træner.`); break;
    }
    case 'before': if (!picked(5)) { note('about', 'Stopped training before', 'Stoppede med at træne før'); effect = L('Good to know. A shorter week you keep to beats a full one you don’t.', 'Godt at vide. En kort uge, du holder, er bedre end en fuld, du ikke gør.'); } break;
    case 'count': if (NO.test(said) && !/protein/iu.test(said)) { step('quiet', 'food', 'yes'); effect = L('Then I leave food alone.', 'Så lader jeg maden ligge.'); } break;
    case 'body': {
      const aim = `${answersFrom(records).goal === 'fatloss' ? 'lose' : answersFrom(records).goal === 'muscle' ? 'gain' : 'keep'}${/protein/iu.test(met.said?.count ?? '') ? ', only protein' : ''}`,
        // "180 cm, 24, male": the number with nothing after it is their age
        told = [met.said?.body, /(?:kg|kilo|lbs?|pound|pund)(?!\p{L})/iu.test(`${met.said?.body ?? ''} ${said}`) ? said : said.replace(/^\P{N}{0,20}?((?:[4-9]\d|1\d\d)(?:[.,]\d)?)(?=\s*(?:[,;.]|$))/u, '$1 kg')].filter(Boolean).join(', ').replace(/(?<!\p{L})(i['’]?m|i am|jeg er) ([1-9]\d)(?!\d|[.,]\d|\s*(?:kg|kilo|cm|years?|år))/iu, '$1 $2 years').replace(/(?<![\d.,])([1-9]\d)(?=\s*(?:,|;|$|\p{L}*male|mand|kvinde))(?!\s*(?:kg|cm))/iu, '$1 years');
      if (!step('food_targets', aim, told)) {
        const made = planSteps(records, [{ change: 'food_targets', routine: '', exercise: aim, to: told, when: '' }], env), missing = 'why' in made ? /needs their ([a-z, ]+):/u.exec(made.why)?.[1].split(', ') : undefined;
        if (!missing) break;
        if (met.said?.body) { effect = L('I’ll leave how much for now. You can set it in Settings.', 'Så lader jeg det ligge for nu. Du kan sætte det i Indstillinger.'); break; }
        const da: Record<string, string> = { weight: 'vægt', height: 'højde', age: 'alder' };
        return { ...again(L(`I still need your ${missing.join(' and ')}, like “82 kg, 181 cm, 22 years”.`, `Jeg mangler din ${missing.map((m) => da[m]).join(' og ')}, f.eks. “82 kg, 181 cm, 22 år”.`)), met: { ...met, said: { ...met.said, body: said } } };
      }
      effect = L('That is a start. Your own log makes it more exact in a few weeks.', 'Det er en start. Din egen log gør det mere præcist om et par uger.'); break;
    }
    case 'eating': note('preference', 'Eats, and doesn’t eat', 'Spiser, og spiser ikke'); break;
    case 'life': note('life', 'Their days', 'Hverdagen'); break;
    case 'coached': if (picked(3)) { step('setting', 'coachFirst', 'off'); effect = L('Then I only speak when you do.', 'Så siger jeg kun noget, når du gør.'); } else note('preference', 'How to talk to them', 'Sådan skal der tales til dem'); break;
    case 'watch': if (!NO.test(said)) { open = 'health'; effect = L('Under Health, Watch you connect it with one tap. Then sleep, steps and workouts come in by themselves.', 'Under Helbred, Ur forbinder du det med ét tryk. Så kommer søvn, skridt og træning ind af sig selv.'); } break;
    case 'dates': if (!onlyNo(said) && !picked(0)) { note('life', 'Coming up', 'Kommer snart'); effect = L('Under Train you can plan a break for it.', 'Under Træn kan du lægge en pause ind til det.'); } break;
  }
  // what else a long answer held is there for the Coach
  if (!none && !notes.length && topic !== 'goal' && said.length > 60) note('about', 'Also said', 'Sagde også');
  const heard: Met = { ...met, asked: [...new Set([...met.asked, topic])], said: { ...met.said, ...(start ? {} : { [topic]: skip ? '' : said }) }, ...(start ? { later: true as const, day: c.today } : {}) };
  delete heard.open;
  // what follows from how they want to eat
  const noFood = (NO.test(heard.said?.count ?? '') && !/protein/iu.test(heard.said?.count ?? '')) || records.some((r) => r.kind === 'coachItem' && !r.deleted && r.quietTopic === 'food'), own = ownProgram(heard.said?.now);
  if (noFood) heard.asked = [...new Set([...heard.asked, 'body' as const, 'eating' as const])];
  // they lift already, and said on which days
  if (topic === 'now' && lifting) { heard.said = { ...heard.said, days: said }; heard.asked = [...new Set([...heard.asked, 'days' as const])]; }
  if (own) heard.asked = [...new Set([...heard.asked, ...TOPICS.filter(forWeek)])];
  const then = (line: string, ask: Topic): ModelReply => ({ ...reply([line, ask === 'body' && /protein/iu.test(heard.said?.count ?? '') ? L('What do you weigh? Then I can work out your protein.', 'Hvad vejer du? Så kan jeg regne dit protein ud.') : QUESTIONS[ask].ask[c.lang]].filter(Boolean).join(' '), metAfter(records, heard, { ask, wrote: false }, c.today)!, ask), ...(open ? { open } : {}) });
  const left = toAsk(records, heard)?.left.filter((t) => !heard.asked.includes(t)) ?? [], next = left[0];
  // where they train decides every exercise: the one thing worth asking first when they want to start
  if (start && !x.week && !own && !heard.said?.place) return then(L('One thing first, then your week is here.', 'Én ting først, så er din uge her.'), 'place');
  if (!x.week && !own && (heard.later || !next || !forWeek(next))) {
    const week = firstWeek(records, heard, c.lang), guessed = !Array.isArray(daysOf(heard.said?.days ?? ''));
    return reply([effect, L('Here is your first week, made from what you told me.', 'Her er din første uge, lavet ud fra det, du har fortalt mig.'), guessed ? L('The days are my guess; you can move them under Train.', 'Dagene er mit gæt; du kan flytte dem under Træn.') : '', L('Tap the button to put it in.', 'Tryk på knappen for at lægge den ind.')].filter(Boolean).join(' '), metAfter(records, heard, { wrote: true, ...(heard.later ? { ask: 'later' as const } : {}) }, c.today)!, undefined, [...steps, ...week]);
  }
  if (heard.later || !next) {
    // the summary counts what this answer saved too
    const made = steps.length ? planSteps(records, steps, env) : undefined, saved = made && 'ops' in made ? after(records, made, c.today) : records;
    return { ...reply(heard.later ? effect || L('Good to know, thanks.', 'Godt at vide, tak.') : [effect, summary(saved, env)].filter(Boolean).join('\n\n'), heard.later ? heard : metAfter(saved, heard, { ask: 'done', wrote: false }, c.today)!), ...(open ? { open } : {}) };
  }
  return then(effect, next);
}
