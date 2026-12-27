/**
 * Someone who has just installed the app: what the Coach wants to know from them, for the prompt, and their first
 * calorie and protein targets worked out by the app (docs/coach/IN-APP.md "The first talk", docs/COACH.md §6).
 * No form and no step counter: what is known is read from the records and what was asked is kept with the talk (`Met`), so
 * it can stop and go on on any day. The questions themselves: first-questions.ts.
 */
import type { AnyRecord, Plan, Settings } from '../engine/model';
import type { NewRecord, Op } from '../engine/plan';
import { defaultSettings, TARGET_RANGE } from '../engine/settings';
import { diffDays } from '../engine/time';
import { fmtNum } from '../engine/units';
import { newId } from '../engine/util';
import { sportText } from '../engine/week-words';
import { weekPlan } from '../engine/week';
import { buildFacts } from './facts';
import { dayKind } from './first-heard';
import { forWeek, QUESTIONS, TOPICS, type Mark, type Topic } from './first-questions';
import type { Env, Tried } from './plan-words';

const live = (records: AnyRecord[]) => records.filter((r) => !r.deleted);
/** Nothing trained yet, or barely: a few workouts in, the Coach knows them from their log. */
const isNew = (records: AnyRecord[]) => live(records).filter((r) => (r.kind === 'session' && r.state === 'finished') || r.kind === 'activity').length < 3 && live(records).filter((r) => r.kind === 'food').length < 20;
/** Never opened before: nothing in it at all but the settings. */
export const isEmpty = (records: AnyRecord[]) => live(records).every((r) => r.kind === 'settings');

/** What the first talk has got to, kept with the talk. `asked` also holds what was passed over: it is never asked again. */
export interface Met { asked: Topic[]; /** they wanted to start: the rest comes one a day */ later?: true; /** nothing left to ask, and it was summed up */ done?: true; /** the last day one was asked */ day?: string; /** the question standing open now */ open?: Topic; /** answers the phone took by itself, without the Coach (local-first-talk.ts) */ said?: Partial<Record<Topic, string>> }

/** "I follow a program", and not "I lift, but without a program" */
export const ownProgram = (said = ''): boolean => /program/iu.test(said) && !/(?<!\p{L})(?:no|not|without|any|never|ikke|intet|ingen|uden|noget)(?!\p{L})[^.,;]*program|n['’]t[^.,;]*program/iu.test(said);

/** What is still to ask, first one first: neither asked nor in their records. `going`: the talk itself, else one now and then. Undefined for everyone who never had one. */
export function toAsk(records: AnyRecord[], met?: Met): { left: Topic[]; going: boolean; week: boolean; sports: string[] } | undefined {
  const fresh = isNew(records);
  if (met?.done || (!fresh && !met)) return;
  const rs = live(records), plan = rs.find((r): r is Plan => r.kind === 'plan'), settings = rs.find((r): r is Settings => r.kind === 'settings');
  // workouts of their own without fixed days (shifts) are a plan too, and so is a program they follow and told the phone of
  const week = (!!plan && (Object.values(plan.weekly).some(Boolean) || plan.rotation.order.length > 0)) || rs.some((r) => r.kind === 'routine' && !r.oneOff) || ownProgram(met?.said?.now), noFood = rs.some((r) => r.kind === 'coachItem' && r.quietTopic === 'food'), sports = [...new Set(Object.values(plan?.activities ?? {}).flat())];
  const known: Partial<Record<Topic, boolean>> = {
    goal: rs.some((r) => r.kind === 'memory' && r.topic === 'goal' && !r.validUntil), name: !!settings?.name, now: week || sports.length > 0, days: week, long: week, place: week,
    remind: !!settings?.trainAt, count: noFood, body: noFood || !!(settings?.targets.kcal ?? settings?.targets.protein), eating: noFood,
  };
  const going = fresh && !met?.later;
  return { left: TOPICS.filter((t) => !known[t] && !met?.asked.includes(t) && !(going && QUESTIONS[t].wait)), going, week, sports: sports.map((s) => sportText(s, 'en')) };
}

/** Where somebody new left the talk, for Home to invite them back: before their week was made, with the week waiting behind its button, or with questions left that make it theirs. */
export function leftOff(records: AnyRecord[], met: Met | undefined, today: string): 'questions' | 'week' | 'rest' | undefined {
  const x = toAsk(records, met), told = met && (met.asked.length > 1 || Object.keys(met.said ?? {}).length > 0), ago = met?.day ? diffDays(today, met.day) : 0;
  if (!x || !told || !isNew(records)) return;
  // not for ever: somebody who only wants to log food is left alone after a week
  if (!x.week) return ago > 6 ? undefined : met.later || !x.left.some(forWeek) ? 'week' : 'questions';
  return x.going && x.left.length && ago <= 2 ? 'rest' : undefined;
}

/** What a mark says about how far the talk is. Asked in order, so what stands before the question is settled too: told in passing, or not worth asking this person. */
function marked(records: AnyRecord[], met: Met | undefined, mark: Mark, day: string): Met {
  const was = met ?? { asked: [] };
  if (mark === 'later') return { ...was, later: true, day };
  if (mark === 'done') {
    // summed up: what waits for a day of its own still comes, what was passed over doesn't
    const over = { ...was, asked: [...new Set([...was.asked, ...TOPICS.filter((t) => !QUESTIONS[t].wait)])], later: true as const, day };
    return toAsk(records, over)?.left.length ? over : { ...was, done: true };
  }
  const left = toAsk(records, was)?.left ?? [], settled = left.slice(0, left.indexOf(mark) + 1);
  // a jump to what makes it theirs never settles the week that isn't made
  return { ...was, asked: [...new Set([...was.asked, ...(forWeek(mark) ? settled : settled.filter((t) => !forWeek(t))), mark])], day, open: mark };
}

/** After an answer of the Coach's: what it asked counts as asked, and a week it wrote as the end of the questions for one; made in a hurry, how long they have lifted and what hurts are still worth asking. */
export function metAfter(records: AnyRecord[], met: Met | undefined, reply: { ask?: Mark; wrote: boolean }, day: string): Met | undefined {
  const hurry = met?.later || reply.ask === 'later', over = TOPICS.filter((t) => forWeek(t) && !(hurry && (t === 'level' || t === 'hurt')));
  const now = reply.wrote ? { ...met, asked: [...new Set([...(met?.asked ?? []), ...over])] } : met;
  const next = reply.ask ? marked(records, now, reply.ask, day) : now && { ...now };
  if (next && (!reply.ask || reply.ask === 'later' || reply.ask === 'done')) delete next.open;
  return next;
}

/** The body they told in the talk or have in the log already: asked for what is missing, never for their weight again. */
export const knowsWeight = (records: AnyRecord[], met: Met | undefined) => /\d\s*(?:kg|kilo|lb|pund)/iu.test(met?.said?.body ?? '') || live(records).some((r) => r.kind === 'bodyweight');
/** A question in its fixed words, without what they have told already. */
export function askText(topic: Topic, records: AnyRecord[], met: Met | undefined, lang: 'en' | 'da'): string {
  const L = (en: string, da: string) => (lang === 'da' ? da : en), known = topic === 'body' && knowsWeight(records, met);
  if (topic === 'body' && /protein/iu.test(met?.said?.count ?? '')) return L('What do you weigh? Then I can work out your protein.', 'Hvad vejer du? Så kan jeg regne dit protein ud.');
  if (topic === 'days' && live(records).some((r) => r.kind === 'plan' && Object.values(r.activities).some((x) => x?.length))) return L('Which other days can you train?', 'Hvilke andre dage kan du træne?');
  if (topic === 'hurt' && met?.said?.hurt) return L('Anything else that hurts, or an exercise you can’t stand?', 'Er der andet, der gør ondt, eller en øvelse, du ikke kan fordrage?');
  return known ? L('Your weight I have. How tall are you, how old, and are you a man or a woman? Like “181 cm, 22 years, male”. Then I can work out how much you should eat.', 'Din vægt har jeg. Hvor høj er du, hvor gammel, og er du mand eller kvinde? For eksempel “181 cm, 22 år, mand”. Så kan jeg regne ud, hvor meget du skal spise.') : QUESTIONS[topic].ask[lang];
}

/** The next question in fixed words, for the app to ask by itself. */
export function nextQuestion(records: AnyRecord[], met: Met | undefined, lang: 'en' | 'da'): { topic: Topic; text: string } | undefined {
  const x = toAsk(records, met), topic = x?.left.find((t) => x.week || forWeek(t));
  return topic && { topic, text: askText(topic, records, met, lang) };
}

/** For the prompt: what is still to learn and what it is for, in the order a coach asks. */
export function firstTalkNote(records: AnyRecord[], met: Met | undefined, today: string): string {
  const x = toAsk(records, met);
  if (!x) return '';
  const { left, going, week, sports } = x, tap = (t: Topic) => (t === 'days' ? ['the weekdays'] : QUESTIONS[t].picks?.en ?? []).join(' / ');
  const line = (t: Topic) => `- ask-${t}: ${QUESTIONS[t].learn}${t === 'now' && sports.length ? ` (saved: ${sports.join(', ')})` : ''}${tap(t) ? ` [${tap(t)}]` : ''}`;
  // what to do with an answer has to stand there when the answer comes, not only while the question is still to be asked
  const last = met?.open ?? (going ? met?.asked.at(-1) : undefined), answering = last && `The last one you asked was ask-${last}, so a bare answer is about that. What it is for: ${QUESTIONS[last].learn}.`;
  if (!going) return answering || (left.length && met?.day !== today ? `STILL TO LEARN about them, from your first talk. If it fits, end your answer with this one question, with its name in "show"; if not, leave it for another day:\n${line(left[0])}` : '');
  const first = left.filter(forWeek), then = left.filter((t) => !forWeek(t));
  return [
    `FIRST TALK: they are new, and this is you getting to know them, about seven minutes if they have them. You lead, one short question a message, answerable in one sentence, never two at once. Start with a few words on what their last answer changes for them, never praise for answering, then ask. Put the question's name in "show": the app draws the answers in [brackets] under it, so ask what those answer and don't list them. A follow-up on the same thing, or what they left open, is a message of its own with "show" none, and one is enough. What is saved stands above, so a question needs no look, ideas or how first.`,
    ...(met?.asked.length ? [`Asked already, and not again unless the answer left it open: ${met.asked.join(', ')}. ${answering}`] : []),
    ...(!week && met?.said ? [`They told the app before you were there: ${Object.entries(met.said).flatMap(([t, said]) => (said ? [`${t}: ${said}`] : [])).join('; ')}.`] : []),
    'Ask in this order. Pass over what MEMORY or this talk already answers and what makes no sense for this person; what you pass over is not asked later.',
    ...(week ? [] : ['For their first week:', ...first.map(line),
      `- then make the week with change_plan (new for each workout, then week, on days they named), told no: it waits behind a button. Say in two lines what it is and which of their answers made it so, and end with whether it should go in; no other question. A program of their own is that week, as they wrote it. Never trained before: two or three times the same kind of full body, five exercises at most.`]),
    ...(week ? [...first.map(line)] : then.length ? ['Once the week is in, what makes it theirs:'] : []), ...then.map(line),
    'Not today, each comes on a day of its own: what they eat on a normal day, and whether they wear a watch. Save it if they bring it up.',
    `- ask-done: when nothing above is left, always. No question: in at most six short lines what they told you led to, the week, the food, the reminder, how you will talk to them, only what is really saved (a program they haven't given you yet is not in: say so), and then what they do first and on which day.`,
    'Save each thing the moment you hear it, all of it when one message holds several: how they live, train, eat and want to be coached with remember, a new note for each subject.',
    `Follow their pace. Few words from them: few from you. A lot from them: take it all in, and pass over what it answered. "Just start", tired of questions or in a hurry: ${week ? 'say what comes first and when' : 'make the week now from what you know, and say in one line what you assumed'}, with "show" ask-later; the rest comes another day.${week ? '' : ' Only when you have no idea where they train, ask that first and nothing else (ask-place), and make the week on the answer.'}`,
    'A question of theirs, food they ate or a workout right now always goes first; then go on where you were.',
  ].join('\n');
}

/** What is about right to eat, from their own log when it can tell, else from their body: an estimate either way. */
export function foodTargets(records: AnyRecord[], aim: string, said: string, env: Env): Tried {
  const da = env.lang === 'da', rs = live(records), settings = rs.find((r): r is Settings => r.kind === 'settings'), text = `${said} ${aim}`.toLowerCase();
  const n = (re: RegExp) => { const m = re.exec(text)?.[1]; return m ? Number(m.replace(',', '.')) : undefined; };
  const lb = n(/(\d{2,3}(?:[.,]\d)?)\s*(?:lbs?|pounds?|pund)(?!\p{L})/u), told = n(/(\d{2,3}(?:[.,]\d)?)\s*(?:kg|kilos?)(?!\p{L})/u) ?? (lb ? Math.round(lb * 4.5359237) / 10 : undefined);
  const metres = n(/(?<!\d)([12][.,]\d{2})(?!\d)/u), cm = n(/(?<!\d)(1\d{2}|2[0-3]\d)\s*(?:cm|centimet|høj|tall)/u) ?? (metres ? Math.round(metres * 100) : undefined) ?? settings?.body?.heightCm;
  const year = Number(env.today.slice(0, 4)), age = n(/(?<!\d)(\d{2})\s*(?:years?|yrs?|yo|y\/o|år)(?!\p{L})/u), born = n(/(?:born|født)\D{0,8}((?:19|20)\d{2})/u) ?? (age ? year - age : undefined) ?? settings?.body?.birthYear;
  const sex = /(?<!\p{L})(?:female|woman|girl|kvinde|pige)(?!\p{L})/u.test(text) ? 'female' as const : /(?<!\p{L})(?:male|man|boy|guy|mand|dreng|fyr)(?!\p{L})/u.test(text) ? 'male' as const : settings?.body?.sex;
  const last = rs.flatMap((r) => (r.kind === 'bodyweight' ? [r] : [])).sort((a, b) => ((a.day ?? '') < (b.day ?? '') || (a.day === b.day && a.at < b.at) ? -1 : 1)).at(-1), kg = told ?? last?.kg;
  const way = /(?<!\p{L})(?:los|cut|lean|fat|down|tab|slank|ned|fedt|vægttab)/u.test(aim.toLowerCase()) ? 'lose' : /(?<!\p{L})(?:gain|bulk|up|bigger|muscle|mass|tag|op(?!\p{L})|større|muskl|masse)/u.test(aim.toLowerCase()) ? 'gain' : 'keep';
  // two to three weeks of their own food and scale say more than any formula
  const own = buildFacts(records, { now: env.now, tz: env.tz }).food28.facts.find((f) => f.id === 'food28.maintenanceKcal')?.value;
  const only = /(?:only|just|kun|bare)\s+protein/u.test(text), missing = [...(kg ? [] : ['weight']), ...(cm || own || only ? [] : ['height']), ...(born || own || only ? [] : ['age'])];
  if (missing.length) return { why: `it needs their ${missing.join(', ')}: ask for ${missing.length === 1 ? 'that' : 'those'} in one question, then call again with the answer in to` };
  const week = weekPlan(records, env.today, env.today, 7).filter((d) => d.items.some((i) => i.routine || i.sport)).length, day = dayKind(text) ?? rs.flatMap((r) => (r.kind === 'memory' && r.topic === 'life' && !r.validUntil && !/^(?:coming up|kommer snart)/iu.test(r.text) ? [r.text] : [])).reverse().map(dayKind).find(Boolean),
    // what they do all day moves it as much as a workout or two a week
    times = (week >= 6 ? 1.7 : week >= 4 ? 1.6 : week >= 2 ? 1.5 : 1.4) + (day === 'sits' ? -0.1 : day === 'stands' ? 0.15 : 0);
  const rest = own || only ? 0 : 10 * kg! + 6.25 * cm! - 5 * (year - born!) + (sex === 'male' ? 5 : sex === 'female' ? -161 : -78), hold = typeof own === 'number' ? own : rest * times;
  const was = settings?.targets;
  const [lo, hi] = TARGET_RANGE.kcal, kcal = only ? was?.kcal : Math.min(hi, Math.max(lo, Math.round((hold + (way === 'lose' ? -Math.min(500, hold * 0.17) : way === 'gain' ? Math.min(300, hold * 0.1) : 0)) / 50) * 50));
  // by the weight that needs feeding: a lot of body fat doesn't
  const lean = cm ? Math.min(kg!, 27 * (cm / 100) ** 2) : kg!, protein = Math.round((lean * (way === 'lose' ? 2 : 1.8)) / 5) * 5;
  const body = { ...settings?.body, ...(cm ? { heightCm: cm } : {}), ...(born ? { birthYear: born } : {}), ...(sex ? { sex } : {}) };
  const sameBody = JSON.stringify(Object.entries(body).sort()) === JSON.stringify(Object.entries(settings?.body ?? {}).sort());
  const weighed: Op[] = told && last?.kg !== told ? [{ op: 'create', record: { id: newId('bw'), kind: 'bodyweight', day: env.today, kg: told } as NewRecord }] : [];
  const sum = (danish: boolean) => `${only ? '' : `${kcal} kcal ${danish ? 'og' : 'and'} `}${protein} g protein`;
  if (was?.kcal === kcal && was?.protein === protein && sameBody) return weighed.length ? { ops: weighed, label: `${da ? 'Vejning' : 'Weigh-in'}: ${fmtNum(told!, env.lang, 1)} kg`, says: ` Their target of ${sum(false)} still fits that weight, so it stays.` } : { why: `their target is ${sum(false)} already, and that fits` };
  const ops: Op[] = settings ? [{ op: 'update', id: settings.id, set: sameBody ? {} : { body }, ...(only ? {} : { target: { key: 'kcal' as const, before: was?.kcal, value: kcal! } }) }, { op: 'update', id: settings.id, set: {}, target: { key: 'protein', before: was?.protein, value: protein } }]
    : [{ op: 'create', record: { id: 'settings', kind: 'settings', ...defaultSettings(), body, targets: { ...(only ? {} : { kcal }), protein } } as NewRecord }];
  ops.push(...weighed);
  const pace = way === 'lose' ? ', less to lose fat' : way === 'gain' ? ', more to gain' : '';
  return { ops, label: da ? `Dagens mål: ${sum(true)}` : only ? `Daily target: ${sum(false)}` : `Daily targets: ${sum(false)}`,
    says: ` ${only ? 'Worked out from their weight, and the calories stay as they are' : own ? `From their own log: about ${own} kcal holds their weight` : `An estimate from their body and ${week} training ${week === 1 ? 'day' : 'days'} a week${day === 'sits' ? ', sitting most of the day' : day === 'stands' ? ', on their feet all day' : ''}: about ${Math.round(hold / 50) * 50} kcal holds their weight`}${pace}. ${only ? '' : 'Say it is a start: after two or three weeks of logged food and a few weigh-ins it is worked out from their own numbers.'}${told && last?.kg !== told ? ` Their weight, ${told} kg, is logged with it.` : ''}` };
}
