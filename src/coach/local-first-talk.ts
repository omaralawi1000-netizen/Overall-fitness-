/**
 * The first talk without the AI (docs/coach/IN-APP.md "The first talk"): no key yet, or no connection. The same questions in
 * their fixed words; the phone reads the taps and simple answers (first-heard.ts), makes the week from the app's own starter
 * rules (first-week.ts), and keeps what it can't use itself as a note, so the Coach has it from its first real answer.
 */
import type { ActivityType, Plan } from '../engine/model';
import { WEEKDAY } from '../engine/mergeOld';
import { after } from '../engine/week';
import { onDays, sportNamed, sportText } from '../engine/week-words';
import { planStamp, planSteps } from './change-plan';
import type { ModelReply } from './coach';
import { comesIn, clock, dayKind, daysOf, goalIn, goalMeans, is, levelTold, LIFTS, minutesIn, nameIn, NO, onlyNo, onlyYes, otherDays, painsIn, placeIn, saysAim, SKIPS, sportSaid, sportsIn, UNSURE, untilIn, weekdays, weightIn } from './first-heard';
import { forWeek, type Mark, QUESTIONS, TOPICS, type Topic } from './first-questions';
import { askText, knowsWeight, metAfter, ownProgram, toAsk, type Met } from './first-talk';
import { became, closing, firstWeek, foodAim, plain, weekDays, whyThis } from './first-week';
import type { LocalContext } from './local-log';
import type { Env, PlanStep } from './plan-words';

/** the tap, or "just start" in their own words */
const STARTS = /^\P{L}*(?:(?:can we |let['’]?s )?just start|start now|bare gå i gang|bare start|lad os (?:bare )?(?:starte|komme i gang))(?!\p{L})/iu;
const up = (x: string) => x.replace(/^\p{L}/u, (c) => c.toUpperCase());
const DAYS = QUESTIONS.days.picks!;
/** "Tuesday and Thursday" */
const listed = (days: number[], lang: 'en' | 'da') => days.map((d) => (lang === 'da' ? DAYS.da[(d + 6) % 7].toLowerCase() : DAYS.en[(d + 6) % 7])).join(lang === 'da' ? ' og ' : ' and ');
type Act = ModelReply['actions'][number];
/** a question to the Coach, not an answer with a question mark after it ("monday?") */
const ASKS = /^\P{L}*(?:what|why|how|when|where|which|who|can|could|do|does|is|are|should|will|would|hvad|hvorfor|hvordan|hvornår|hvor|hvilke[nt]?|hvem|kan|kunne|skal|er|må|vil|gør)(?!\p{L})/iu;
/** the same without the question mark, for words no answer begins with */
const WONDERS = /^\P{L}*(?:what (?:is|are|does|do|should|about)|how (?:do|does|much|should|can)|why (?:is|are|do|does|should)|hvad (?:er|betyder|gør|skal)|hvordan (?:gør|skal|kan)|hvorfor (?:er|skal|gør))(?!\p{L})/iu;
/** nothing at all, in a sentence */
const IDLE = /^\P{L}*(?:(?:i |jeg )?(?:do not|don['’]?t|træner ikke)(?: really| rigtig)?(?: train| work ?out| exercise| do anything)?(?: (?:at all|anymore|now|right now|yet|lige nu|endnu|mere))?)\P{L}*$/iu;
/** what they are away or busy for, so a break makes sense; a match is a day to train towards */
const AWAY = /trip|travel|holiday|vacation|away|abroad|exam|surgery|operat|moving|wedding|rejse|ferie|eksamen|flytter|bryllup|væk/iu;
/** what they did once is no plan for the week */
const ONCE = /used to|(?<!\p{L})(?:stopped|quit|gave up|holdt op|back then|plejede|stoppede|dengang|førhen)(?!\p{L})/iu;

/** The phone's answer to the question of the first talk that stands open; nothing when none does, or when the Coach heard the earlier answers and the phone didn't. */
export function localFirstTalk(c: LocalContext, text: string): ModelReply | undefined {
  const met = c.talk.met, topic = met?.open, records = c.e.allRecords(), x = toAsk(records, met), said = text.trim();
  if (!met || !topic || !x || !said) return;
  const L = (en: string, da: string) => (c.lang === 'da' ? da : en), env: Env = { today: c.today, now: c.now, tz: c.tz, lang: c.lang, ...(c.mute ? { mute: true } : {}) };
  if (!x.week && met.asked.some((t) => t !== topic && ['days', 'long', 'place', 'level', 'hurt'].includes(t) && met.said?.[t] === undefined) && !met.later) return;
  if ((said.includes('?') && ASKS.test(said)) || WONDERS.test(said)) return;
  const skip = SKIPS.test(said), start = STARTS.test(said), none = skip || start;
  const steps: PlanStep[] = [], notes: Act[] = [], step = (change: string, thing = '', to = '', when = '') => { const s = { change, routine: '', exercise: thing, to, when }; if ('ops' in planSteps(records, [...steps, s], env)) { steps.push(s); return true; } return false; };
  const note = (kind: 'about' | 'preference' | 'health' | 'life', en: string, da: string, what = said) => {
    // a long answer is kept whole, in a few notes
    const parts = what.split(/(?<=[.!])\s+/u).reduce<string[]>((out, y) => (out.length && `${out.at(-1)} ${y}`.length <= 160 ? [...out.slice(0, -1), `${out.at(-1)} ${y}`] : [...out, y]), []);
    for (const part of parts.slice(0, 5)) notes.push({ how: 'do', name: 'remember', topic: kind, text: `${L(en, da)}: ${part}`.slice(0, 200) });
  };
  const taps = QUESTIONS[topic].picks, tapped = said.split(', ').flatMap((y) => { const i = Math.max(taps?.en.indexOf(y) ?? -1, taps?.da.indexOf(y) ?? -1); return i < 0 ? [] : [i]; }), picked = (i: number) => tapped.includes(i), byTap = tapped.length > 0 && tapped.length === said.split(', ').length;
  /** what they have told by now, this answer with it */
  const told: NonNullable<Met['said']> = { ...met.said }, settled: Topic[] = [], lines: string[] = [];
  const reply = (say: string, next: Met, ask?: Mark, offer?: PlanStep[]): ModelReply => {
    const all = offer ?? steps, made = all.length ? planSteps(records, all, env) : undefined;
    return { say, actions: [...(made && 'ops' in made ? [{ how: offer ? 'offer' as const : 'do' as const, name: 'change_plan' as const, steps: all, stamp: planStamp(records, made.ops) }] : []), ...notes], met: next, ...(ask ? { ask } : {}) };
  };
  /** the same question once more, for what is still missing; what they said so far counts */
  const again = (say: string, so: string | undefined = said): ModelReply => reply([...lines, say].join(' '), { ...met, asked: [...new Set([...met.asked, ...settled])], said: { ...told, ...(so === undefined ? {} : { [topic]: so }) } }, topic);
  const first = met.said?.[topic] === undefined;
  let effect = '', open: ModelReply['open'];

  // ── whatever they were asked: a sport with its days, what hurts, their days, how long, where, how long they have lifted, their weight ──
  // "tuesday at 19", when the question was which days they play
  const sport = topic === 'now' && !sportNamed(said) && weekdays(said).length ? sportNamed(met.said?.now ?? '') : undefined, words = sport ? `${sportText(sport, 'en')} ${said}${clock(said) ? '' : ` ${clock(met.said?.now ?? '') ?? ''}`}`.trim() : said;
  const hours: { sport: ActivityType; at: string; until?: string }[] = [], plan = records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
  const named = none || byTap || ONCE.test(said) || ['before', 'dates', 'eating'].includes(topic) ? [] : sportsIn(words).flatMap((s) => {
    if (s.days.length) return [s];
    // "wrestling is 18.30 to 20", said of one that stands in the week: its hours, on the days it has
    const has = Object.entries(plan?.activities ?? {}).flatMap(([d, all]) => (all.includes(s.sport as ActivityType) ? [Number(d)] : []));
    if (!s.time || !has.length) return [];
    const part = said.split(/[,;\n]|\.(?!\d)/u).find((y) => sportNamed(y) === s.sport) ?? '', until = untilIn(part);
    hours.push({ sport: s.sport as ActivityType, at: s.time, ...(until ? { until } : {}) });
    return [{ ...s, days: has }];
  }), put = named.filter((s) => s.days.map((d) => step('also', '', sportText(s.sport as ActivityType, 'en'), `every ${WEEKDAY[d].toLowerCase()}${s.time ? ` ${s.time}` : ''} both`)).some(Boolean));
  const timed = hours.map((h) => L(`${up(sportSaid(h.sport, 'en'))} is ${h.at}${h.until ? ` to ${h.until}` : ''}, and I plan around that.`, `${up(sportSaid(h.sport, 'da'))} er ${h.at}${h.until ? ` til ${h.until}` : ''}, og det planlægger jeg uden om.`)).join(' ');
  const sports = [...new Set(named.filter((s) => !hours.some((h) => h.sport === s.sport)).map((s) => sportSaid(s.sport as ActivityType, c.lang)))].join(L(' and ', ' og ')), sportIn = [sports && L(`${up(sports)} ${sports.includes(' and ') ? 'are' : 'is'} in your week.`, `${up(sports)} står i din uge.`), timed].filter(Boolean).join(' ');
  // the week holds when a sport starts; when it ends is kept for the Coach
  for (const h of hours) note('about', `${up(sportText(h.sport, 'en'))}, hours`, `${up(sportText(h.sport, 'da'))}, tid`, `${h.at}${h.until ? `–${h.until}` : ''}`);
  let heard = named.length > 0;
  if (!none && !byTap) {
    const hurts = topic === 'hurt' ? [] : painsIn(said);
    if (hurts.length) {
      heard = true;
      const about = said.split(/(?<=[,.!?;\n])/u).filter((y) => painsIn(y).length).join(' ').replace(/[,;\s]+$/u, '').trim() || said;
      told.hurt = [told.hurt, about].filter(Boolean).join('. ');
      note('health', 'Pain', 'Smerter', about); const what = hurts.map((p) => L(p.en, p.da)).join(L(' and ', ' og '));
      lines.push(x.week ? L(`I’ve noted ${what}.`, `Jeg har skrevet ${what} ned.`) : L(`I’ll go easy on ${what}.`, `Jeg tager hensyn til ${what}.`));
    }
    const kg = topic === 'body' ? undefined : weightIn(said);
    if (kg && !told.body) { told.body = `${kg} kg`; heard = true; }
    // the match told beside something else: it was asked about all the same (OnePlus, 27 Dec)
    const soon = topic === 'dates' ? undefined : comesIn(said);
    if (soon && !told.dates && !met.asked.includes('dates')) { told.dates = soon; settled.push('dates'); heard = true; note('life', 'Coming up', 'Kommer snart', soon); }
    if (!x.week) {
      const days = topic === 'days' || topic === 'now' || topic === 'hurt' ? undefined : said.split(/[.!?;\n]/u).filter((y) => LIFTS.test(y) || /(?<!\p{L})(?:train|free|have time|træne|fri|har tid)(?!\p{L})/iu.test(y)).map(daysOf).find(Array.isArray);
      if (days && !told.days) { told.days = days.map((d) => WEEKDAY[d].toLowerCase()).join(', '); settled.push('days'); heard = true; }
      const long = topic === 'long' || topic === 'hurt' ? undefined : minutesIn(said);
      if (long && long >= 20 && !told.long) { told.long = `${long} min`; settled.push('long'); heard = true; }
      if (topic !== 'place' && topic !== 'hurt' && !told.place && placeIn(said)?.access === 'fullGym') { told.place = L('In a gym', 'I et center'); settled.push('place'); heard = true; }
      const level = topic === 'level' || topic === 'hurt' ? undefined : levelTold(said);
      if (level && !told.level) { told.level = level; settled.push('level'); heard = true; }
    }
  }
  if (sportIn && topic !== 'now') lines.unshift(sportIn);
  /** they told something else instead: that is kept, and the question stands there again, once */
  const missed = (answered: boolean) => !none && !byTap && !answered && heard && first;

  if (!none) switch (topic) {
    case 'goal':
      if (missed(saysAim(said))) return again(askText(topic, records, met, c.lang), undefined);
      if (UNSURE.test(said) || onlyNo(said)) { effect = L('That’s fine, we start with a bit of everything. Tell me when you know.', 'Det er helt fint, vi starter med lidt af det hele. Sig til, når du ved det.'); break; }
      // the second try told of something else as well: the talk goes on without a goal
      if (!saysAim(said) && !byTap && (heard || weekdays(said).length)) break;
      step('goal', goalIn(said, c.lang)); effect = L(...goalMeans(said, picked));
      // a sport told beside the goal, on no days yet: it is heard, and nothing in the plan forgets it. One they stopped with is no training
      const plays = sportNamed(said.split(/[,;\n]|\.(?!\d)|(?<!\p{L})(?:and|but|og|men)(?!\p{L})/u).filter((x) => !ONCE.test(x)).join(', '));
      if (!byTap && !sports && plays && !/around your sport/u.test(goalMeans(said, picked)[0])) { const it = sportSaid(plays, c.lang); effect = `${effect} ${L(`${up(it)} counts as training too, so the workouts go around it.`, `${up(it)} tæller også som træning, så styrketræningen bliver lagt uden om.`)}`; }
      break;
    case 'name': {
      if (UNSURE.test(said) || onlyNo(said)) break;
      const name = nameIn(said);
      if (!name && first) return again(L('And your name? Just the name is enough.', 'Og dit navn? Bare navnet er nok.'));
      if (name) { step('setting', 'name', name); effect = L(`Hi ${name}.`, `Hej ${name}.`); } break;
    }
    case 'now': {
      const some = byTap ? picked(2) || picked(3) : !named.length && !!sportNamed(said) && !ONCE.test(said);
      // "wrestling is 18.30 to 20", when the question was which sport: its days are still missing
      if (some && (first || !(sportNamed(met.said?.now ?? '') || /vari|whenever|differ|fixed|forskel|skifte|faste/iu.test(said)))) {
        const it = !byTap && sportNamed(said) ? sportSaid(sportNamed(said)!, c.lang) : '';
        return again(it && clock(said) ? L(`${up(it)}, good. On which days? “Tuesday and Thursday” is enough.`, `${up(it)}, godt. Hvilke dage? “Tirsdag og torsdag” er nok.`)
          : it ? L(`${up(it)}, good. On which days, and when? “Tuesday and Thursday at 19” is enough.`, `${up(it)}, godt. Hvilke dage, og hvornår? “Tirsdag og torsdag kl. 19” er nok.`)
          : picked(2) ? L('Which sport, and on which days? “Football Tuesday at 19” is enough.', 'Hvilken sport, og hvilke dage? “Fodbold tirsdag kl. 19” er nok.') : L('Which one, and on which days? “Run Tuesday and Saturday” is enough.', 'Hvad af det, og hvilke dage? “Løb tirsdag og lørdag” er nok.'));
      }
      const free = LIFTS.test(said) && !byTap && !ownProgram(said) ? daysOf(said) : undefined, own = ownProgram(said);
      if (Array.isArray(free)) { told.days = free.map((d) => WEEKDAY[d].toLowerCase()).join(', '); settled.push('days'); effect = L(`Then I put the workouts ${onDays(free, 'en')}.`, `Så lægger jeg træningen ${onDays(free, 'da')}.`); }
      if (!onlyNo(said) && !IDLE.test(said) && !put.length && !(byTap && picked(0))) note('about', 'Training now', 'Træning nu', [first || byTap ? '' : met.said?.now, UNSURE.test(said) ? '' : said].filter(Boolean).join('. ') || said);
      if (named.length) effect = `${sportIn} ${effect || L('The workouts go around it.', 'Træningen bliver lagt uden om.')}`;
      else if (own) effect = L('You can type it in under Train, Routines. The Coach can read it from a photo once it is connected.', 'Du kan skrive det ind under Træn, Programmer. Coachen kan læse det fra et billede, når den er forbundet.');
      else if (!first && !byTap && weekdays(said).length) { const days = otherDays(said); effect = L(`I can’t put that one in the week by name yet, but ${listed(days, 'en')} ${days.length > 1 ? 'stay' : 'stays'} free for it.`, `Den kan jeg ikke sætte i ugen med navn endnu, men ${listed(days, 'da')} bliver holdt fri til den.`); }
      else if (!first && !byTap && !onlyNo(said)) effect = L('Good to know. No fixed days, so nothing goes in the week for it.', 'Godt at vide. Ingen faste dage, så det kommer ikke i ugen.');
      if (!first) told.now = [met.said!.now, said].join('; ');
      break;
    }
    // it varies: asked once more, then the phone picks two and says so
    case 'days': if (!daysOf(said) && first) return again(L('Which weekdays, or how many? “Monday and Thursday” or “two” is enough. You can move them later.', 'Hvilke ugedage, eller hvor mange? “Mandag og torsdag” eller “to” er nok. Du kan flytte dem senere.')); break;
    case 'long': { const min = minutesIn(said, true); if (missed(!!min || /as long|så lang/iu.test(said))) return again(askText(topic, records, met, c.lang)); effect = min ? L(`Then each workout fits in ${min} minutes.`, `Så er der plads til hver træning på ${min} minutter.`) : L('Then each one takes the time it needs.', 'Så tager hver træning den tid, den skal.'); break; }
    case 'place': if (missed(!!placeIn(said, true))) return again(askText(topic, records, met, c.lang)); effect = placeIn(said, true)?.access === 'fullGym' ? L('Then we can use everything a gym has.', 'Så kan vi bruge alt, hvad et center har.') : L('Then you only get exercises you can do there.', 'Så får du kun øvelser, du kan lave der.'); break;
    case 'level': if (missed(!!levelTold(said) || /\d|year|month|år|måned|never|aldrig/iu.test(said))) return again(askText(topic, records, met, c.lang)); if (!picked(0) && !onlyNo(said)) note('about', 'Lifting experience', 'Erfaring med styrketræning'); effect = picked(0) || onlyNo(said) ? L('Then we start with few sets, so you can learn the lifts.', 'Så starter vi med få sæt, så du kan lære øvelserne.') : L('That sets how much you start with.', 'Det bestemmer, hvor meget du starter med.'); break;
    case 'hurt': if (!onlyNo(said)) { note('health', 'Pain, or exercises to leave out', 'Smerter, eller øvelser at holde ude'); effect = x.week ? L('An exercise that bothers it can be swapped where you see it, in the workout or under Train.', 'En øvelse, der generer det, kan byttes dér, hvor du ser den, i træningen eller under Træn.') : ''; } break;
    case 'remind': {
      if (NO.test(said) || picked(3) || /(?<!\p{L})(?:ikke|ingen|uden|no|not|without|don['’]?t)(?!\p{L}).*(?:påmind|minde|remind)/iu.test(said)) break;
      // the hour of a sport is not when they lift
      const time = named.length ? undefined : clock(said) ?? (is('mornings?|morgen\\p{L}*').test(said) ? '07:00' : is('afternoons?|eftermiddag\\p{L}*').test(said) ? '16:00' : is('evenings?|aften\\p{L}*').test(said) ? '18:00' : undefined);
      if (!time && /(?<!\p{L})(?:ikke|not|don['’]?t)(?!\p{L})/iu.test(said)) break;
      if (!time && first) return again(L('What time should I remind you? “17:30” is enough.', 'Hvornår skal jeg minde dig om det? “17:30” er nok.'));
      if (time && step('setting', 'trainAt', time)) effect = c.mute ? L(`${time} it is, on the days you train. But your phone doesn’t let Aven send notifications yet, so it can’t remind you until you turn them on.`, `Så er det kl. ${time} de dage, du træner. Men din telefon lader ikke Aven sende notifikationer endnu, så den kan først minde dig om det, når du slår dem til.`)
        : L(`The phone reminds you at ${time} on the days you train.`, `Telefonen minder dig om det kl. ${time} de dage, du træner.`); break;
    }
    case 'before': {
      if (picked(5) || onlyNo(said) || /never (?:really )?(?:stop|quit)|(?:n['’]t|not) (?:really )?(?:stop|quit)|(?:aldrig|ikke) (?:rigtig )?(?:stoppet|holdt op)/iu.test(said)) break;
      note('about', 'What got in the way before', 'Det kom i vejen før');
      const n = Object.values(plan?.weekly ?? {}).filter(Boolean).length, why: [string, string][] = [
        // said right after they gave four days or more, "a small week" was about somebody else (OnePlus, 27 Dec)
        n > 3 ? [`${n} workouts a week is a lot when time is short. In a busy week you do the ones you can: one you skip doesn’t move the others.`, `${n} træninger om ugen er meget, når tiden er knap. I en travl uge tager du dem, du kan nå: en, du springer over, flytter ikke de andre.`] : ['Then short and steady wins: a small week you keep beats a full one you don’t.', 'Så hellere kort og fast: en lille uge, du holder, slår en fuld, du ikke gør.'],
        ['Any exercise can be swapped for one that trains the same, so it stays fresh.', 'Alle øvelser kan byttes til en, der træner det samme, så det bliver ved med at være sjovt.'],
        ['Then I show you what has moved since last time, every workout.', 'Så viser jeg dig, hvad der er rykket siden sidst, hver træning.'],
        ['That is what the reminder is for. You can turn it on or off in Settings.', 'Det er det, påmindelsen er til. Du kan slå den til og fra i Indstillinger.'],
        ['If an exercise feels wrong, swap it right there in the workout.', 'Føles en øvelse forkert, så byt den lige der i træningen.'],
      ];
      const i = tapped[0] ?? [/time|busy|tid|travl/iu, /bored|boring|kedelig/iu, /result|progress|resultat|fremgang/iu, /forg[eo]t|glemte/iu, /hurt|injur|pain|skade|ondt/iu].findIndex((re) => re.test(said));
      effect = why[i] ? L(...why[i]) : L('Good to know, I’ll keep it in mind.', 'Godt at vide, det husker jeg.'); break;
    }
    case 'count': {
      if (NO.test(said) && !/protein/iu.test(said)) { step('quiet', 'food', 'yes'); effect = L('Then I leave food alone.', 'Så lader jeg maden ligge.'); break; }
      // their weight is all that takes, and it is known
      if (/protein/iu.test(said) && knowsWeight(records, { ...met, said: told }) && step('food_targets', `${foodAim(records)}, only protein`, told.body ?? '')) { settled.push('body'); effect = L('Then I have worked out your protein from your weight.', 'Så har jeg regnet dit protein ud fra din vægt.'); }
      break;
    }
    case 'body': {
      const aim = `${foodAim(records)}${/protein/iu.test(told.count ?? '') ? ', only protein' : ''}`, has = knowsWeight(records, { ...met, said: told }),
        // "180 cm, 24, male": the number with nothing after it is their age; "82, 181, 24": the first is the weight, the one like a height a height
        mine = has || /(?:kg|kilo|lbs?|pound|pund)(?!\p{L})/iu.test(said) ? said : said.replace(/^(\P{N}{0,20}?)((?:[4-9]\d|1\d\d)(?:[.,]\d)?)(?=\s*(?:[,;.]|$|\s\d))/u, '$1$2 kg'),
        body = [met.said?.body, mine].filter(Boolean).join(', ').replace(/(?<![\d.,])(1[4-9]\d|20\d)(?!\d|[.,]\d|\s*(?:cm|kg|kilo|lbs?|pound|pund|høj|tall))/iu, '$1 cm').replace(/(?<!\p{L})(i['’]?m|i am|jeg er) ([1-9]\d)(?!\d|[.,]\d|\s*(?:kg|kilo|cm|years?|år))/iu, '$1 $2 years').replace(/(?<![\d.,])([1-9]\d)(?=\s*(?:,|;|$|\p{L}*male|man|woman|mand|kvinde))(?!\s*(?:kg|cm))/iu, '$1 years');
      if (!step('food_targets', aim, body)) {
        const made = planSteps(records, [{ change: 'food_targets', routine: '', exercise: aim, to: body, when: '' }], env), missing = 'why' in made ? /needs their ([a-z, ]+):/u.exec(made.why)?.[1].split(', ') : undefined;
        if (!missing) break;
        if (onlyYes(said) && first) return again(L('Good. What are they? “82 kg, 181 cm, 22 years, male” is enough.', 'Godt. Hvad er de? “82 kg, 181 cm, 22 år, mand” er nok.'), undefined);
        if (!/\d/u.test(said) || /\d.*\d.*\d/u.test(met.said?.body ?? '')) { effect = L('I’ll leave how much for now. You can set it in Settings.', 'Så lader jeg det ligge for nu. Du kan sætte det i Indstillinger.'); break; }
        const da: Record<string, string> = { weight: 'vægt', height: 'højde', age: 'alder' }, like: Record<string, [string, string]> = { weight: ['82 kg', '82 kg'], height: ['181 cm', '181 cm'], age: ['22 years', '22 år'] };
        return again(L(`And your ${missing.join(' and ')}? “${missing.map((m) => like[m][0]).join(', ')}” is enough.`, `Og din ${missing.map((m) => da[m]).join(' og ')}? “${missing.map((m) => like[m][1]).join(', ')}” er nok.`), body);
      }
      effect = L('That is a start. Your own log makes it more exact in a few weeks.', 'Det er en start. Din egen log gør det mere præcist om et par uger.'); break;
    }
    case 'eating': note('preference', 'What I eat', 'Det spiser jeg'); break;
    case 'life': {
      if (onlyNo(said) || UNSURE.test(said)) break;
      note('life', 'Everyday life', 'Hverdag');
      const day = dayKind(said), counts = told.count ?? '', food = !NO.test(counts) && !/protein/iu.test(counts) && !records.some((r) => r.kind === 'coachItem' && !r.deleted && r.quietTopic === 'food');
      // the food was worked out in this talk before they said it (an older order of the questions): it is worked out again
      const again = day && food && !!met.said?.body && step('food_targets', foodAim(records), day === 'sits' ? 'sits most of the day' : 'on their feet all day');
      effect = [
        again ? L('Then your food for the day changes a little with it.', 'Så ændrer din mad om dagen sig lidt med det.')
          : day === 'sits' ? food ? L('Then the workouts are most of what moves you, and your food has to fit that.', 'Så er træningen det meste af det, der rører dig, og det skal din mad passe til.') : L('Then the workouts are most of what moves you. A walk on the other days helps too.', 'Så er træningen det meste af det, der rører dig. En gåtur de andre dage hjælper også.')
          : day === 'stands' ? food ? L('That burns a good deal, so there is more food in your day.', 'Det forbrænder en del, så der er mere mad i din dag.') : L('Then your legs have worked before you even train. Go easy on a day they feel heavy.', 'Så har dine ben arbejdet, før du overhovedet træner. Tag den med ro en dag, de føles tunge.') : '',
        picked(2) || picked(3) || /shift|vagt|varie|different|forskellig/iu.test(said) ? L('When a day doesn’t fit, move its workout under Train.', 'Når en dag ikke passer, så flyt træningen under Træn.') : '',
      ].filter(Boolean).join(' ') || L('Good to know, I’ll keep it in mind.', 'Godt at vide, det husker jeg.');
      break;
    }
    case 'coached': if (picked(3)) { step('setting', 'coachFirst', 'off'); effect = L('Then I only speak when you do.', 'Så siger jeg kun noget, når du gør.'); } else note('preference', 'How to talk to me', 'Sådan skal du tale til mig'); break;
    case 'watch': if (!NO.test(said)) { open = 'health'; effect = L('Under Health, Watch you connect it with one tap. Then sleep, steps and workouts come in by themselves.', 'Under Helbred, Ur forbinder du det med ét tryk. Så kommer søvn, skridt og træning ind af sig selv.'); } break;
    case 'dates': if (!onlyNo(said) && !picked(0)) { note('life', 'Coming up', 'Kommer snart'); effect = AWAY.test(said) ? L('Under Train you can plan a break for it.', 'Under Træn kan du lægge en pause ind til det.') : L('Good to know, I’ll keep it in mind.', 'Godt at vide, det husker jeg.'); } break;
  }
  // what else a long answer held is there for the Coach
  if (!none && !byTap && said.length > 60 && !notes.some((n) => 'text' in n && !/^(?:Pain|Smerter|.{1,30}, (?:hours|tid)): /u.test(n.text))) note('about', 'In my own words', 'Med mine egne ord');
  effect = [...lines, effect].filter(Boolean).join(' ');
  const now: Met = { ...met, asked: [...new Set([...met.asked, ...settled, topic])], said: { ...told, ...(start ? {} : { [topic]: skip ? met.said?.[topic] ?? '' : topic === 'now' && !first ? told.now! : topic === 'body' ? [met.said?.body, said].filter(Boolean).join(', ') : topic === 'hurt' ? [met.said?.hurt, said].filter(Boolean).join('. ') : said }) }, ...(start ? { later: true as const, day: c.today } : {}) };
  delete now.open;
  // what follows from how they want to eat
  const noFood = (NO.test(now.said?.count ?? '') && !/protein/iu.test(now.said?.count ?? '')) || records.some((r) => r.kind === 'coachItem' && !r.deleted && r.quietTopic === 'food'), own = ownProgram(now.said?.now);
  if (noFood) now.asked = [...new Set([...now.asked, 'body' as const, 'eating' as const])];
  if (own) now.asked = [...new Set([...now.asked, ...TOPICS.filter(forWeek)])];
  // what this answer saved counts already
  const made = steps.length ? planSteps(records, steps, env) : undefined, saved = made && 'ops' in made ? after(records, made, c.today) : records;
  const then = (line: string, ask: Topic): ModelReply => ({ ...reply([line, askText(ask, saved, now, c.lang)].filter(Boolean).join(' '), metAfter(records, now, { ask, wrote: false }, c.today)!, ask), ...(open ? { open } : {}) });
  const left = toAsk(saved, now)?.left.filter((t) => !now.asked.includes(t)) ?? [], next = left[0];
  // where they train decides every exercise: the one thing worth asking first when they want to start
  if (start && !x.week && !own && !now.said?.place) return then(L('One thing first, then your week is here.', 'Én ting først, så er din uge her.'), 'place');
  if (!x.week && !own && (now.later || !next || !forWeek(next))) {
    const week = firstWeek(saved, now, c.lang, c.today), all = [...steps, ...week], look = planSteps(records, all, env), days = 'ops' in look ? weekDays(after(records, look, c.today), c.lang, true) : undefined;
    return reply([[effect, L('Here is your first week, made from what you told me.', 'Her er din første uge, lavet ud fra det, du har fortalt mig.')].filter(Boolean).join(' '), plain({ week: days, why: whyThis(saved, now, c.lang) })].join('\n\n'), metAfter(records, now, { wrote: true, ...(now.later ? { ask: 'later' as const } : {}) }, c.today)!, undefined, all);
  }
  if (now.later || !next) {
    if (now.later) return { ...reply(effect || L('Good to know, thanks.', 'Godt at vide, tak.'), now), ...(open ? { open } : {}) };
    return { ...reply([[effect, closing(saved, c.lang)].filter(Boolean).join(' '), plain(became(saved, now, env))].join('\n\n'), metAfter(saved, now, { ask: 'done', wrote: false }, c.today)!, 'done'), ...(open ? { open } : {}) };
  }
  return then(effect, next);
}
