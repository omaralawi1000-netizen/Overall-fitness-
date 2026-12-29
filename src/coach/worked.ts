/**
 * "Did it work?" A change made for a reason keeps that reason and what it should do, and weeks later the app looks: it
 * worked, it didn't, it was never really tried, or the log can't tell (docs/coach/IN-APP.md "Did it work?"). The app
 * counts, from the log; what only they can know (a shoulder, how it feels) is asked. notice.ts brings it up once, the
 * Coach sees all of them, so it doesn't suggest again what didn't work.
 */
import { weightTrend } from '../engine/bodyweight';
import { CATALOG_BY_ID } from '../engine/data/exercises';
import type { AnyRecord, Bodyweight, CoachItem, Plan, Settings, Trial, TrialAim } from '../engine/model';
import type { NewRecord, Op } from '../engine/plan';
import { addDays, diffDays } from '../engine/time';
import { exerciseInfo, exerciseName, routineList } from '../engine/training';
import { fmtNum } from '../engine/units';
import { newId } from '../engine/util';
import { baseId, pauseOn } from '../engine/week';
import { average, foodByDay } from '../food/totals';
import { knownNights } from '../health/sleep';
import { liftSessions, strength, type LiftSession } from '../progress/lifts';
import { askKey, askOf, since as sinceThen } from '../progress/patterns';
import { planned } from '../progress/planned';
import { readTraining, type Training } from '../progress/read';
import { setWords } from '../progress/words';
import { patternIn, testLabel } from './patterns';
import { daysIn, type Env, EVERY, findExercise, findRoutine, fold, type PlanStep, type Tried } from './plan-words';
import { byText } from '../engine/util';

export type TrialItem = CoachItem & { trial: Trial };
export type How = NonNullable<Trial['outcome']>['how'] | 'early' | 'ask';
/** `en`/`da`: how it stands, in figures */
export interface Standing { how: How; en: string; da: string }

/** the first four are what a change to the plan can be for */
const AIMS: TrialAim[] = ['stronger', 'done', 'feel', 'shorter', 'weight', 'protein', 'sleep', 'say'];
/** three weeks show in a lift, a week or on the scale; how something feels shows sooner */
const LOOK: Record<TrialAim, number> = { stronger: 21, done: 21, feel: 14, shorter: 14, weight: 21, protein: 14, sleep: 14, say: 14 };
/** eight weeks of every other workout: enough to tell a real pattern from chance 9 times in 10 (docs/patterns.md) */
const PATTERN_LOOK = 56, PATTERN_DAYS = 4;
/** a very clear one is over after six; from four on there is a first word, when both sides have enough days */
const CLEAR_FROM = 42, CLEAR = 0.01, FIRST_WORD = 28;
const isTrial = (r: AnyRecord): r is TrialItem => r.kind === 'coachItem' && !r.deleted && !!r.trial;
export const trials = (records: AnyRecord[]): TrialItem[] => records.filter(isTrial).sort((a, b) => byText(a.trial.from, b.trial.from) || a.at - b.at);
export const openTrials = (records: AnyRecord[]) => trials(records).filter((x) => !x.trial.outcome);

// ── keeping one ──────────────────────────────────────────

/** "stronger: stuck at 80 kg for weeks": what it should do, and why. Without a reason there is nothing to look at later. */
function reason(why: string, change: string): { aim: TrialAim; text: string } | undefined {
  const m = /^\s*(\p{L}+)\s*[:\-–—,]\s*(.*)$/su.exec(why), named = m && AIMS.slice(0, 4).find((a) => a === m[1].toLowerCase()), text = (named ? m[2] : why).trim();
  if (!text || /^(?:they|he|she|the person|user|you)\s+(?:asked|wants?|wanted|told|said|prefers?)\b|^(?:du|han|hun|de|personen|brugeren)\s+(?:bad|vil|ville|ønske\w*|spurgte|sagde|foretrækker)(?!\p{L})|^(?:asked for|wanted|bedt om|ønsket)(?!\p{L})/iu.test(text)) return;
  return { aim: named || (change === 'move' || change === 'day' || change === 'week' || change === 'new' || change === 'swap_days' ? 'done' : change === 'remove' ? 'shorter' : ['swap', 'add', 'numbers'].includes(change) ? 'stronger' : 'feel'), text };
}
const FOR_GOOD = new Set(['swap', 'add', 'remove', 'numbers', 'order', 'together']), ITS_DAY = new Set(['move', 'day', 'swap_days']);

/** What a step that was just tried leaves to look back at: only what lasts, and only with a reason. `then`: the records with it done; `whole`: a whole new week is in the same message. */
export function trialOps(records: AnyRecord[], then: AnyRecord[], s: PlanStep, t: Extract<Tried, { ops: Op[] }>, env: Env, whole: boolean): Op[] {
  if (s.change === 'food_targets') { const kcal = t.ops.flatMap((o) => (o.op === 'update' && o.target?.key === 'kcal' ? [o.target.value] : []))[0]; return kcal === undefined || kcal === null ? [] : targetTrial(records, kcal, env, t.label, /(?<!\p{L})(?:los|cut|lean|fat|down|tab|slank|ned|fedt)/iu.test(s.exercise) ? 'lose' : /gain|bulk|up|muscle|mass|tag|større|musk/iu.test(s.exercise) ? 'gain' : 'keep'); }
  const always = EVERY.test(s.when) || EVERY.test(s.to);
  // "swap it" in the gym can be about that workout alone: only what changed a routine is there next time
  const base = new Set(routineList(records).map((r) => r.id)), lasts = FOR_GOOD.has(s.change) ? (always || !daysIn(s.when, env.today)) && t.ops.some((o) => o.op === 'update' && base.has(o.id)) : ITS_DAY.has(s.change) ? always : s.change === 'week' || (s.change === 'new' && !whole);
  if (!lasts) return [];
  const lift = (said: string) => { const x = said && findExercise(records, said); return x && 'id' in x ? x.id : undefined; }, old = lift(s.exercise), made = t.ops.flatMap((o) => (o.op === 'create' && o.record.kind === 'routine' ? [o.record.id] : []))[0];
  const routine = s.change === 'new' ? made : s.change === 'day' ? findRoutine(records, s.to)?.id : s.routine ? findRoutine(records, s.routine)?.id : old && routineList(records).find((r) => r.items.some((i) => i.exerciseId === old))?.id;
  const on = ITS_DAY.has(s.change) && routine ? weekdaysOf(then, routine) : [];
  const about: Partial<Trial> = {
    ...(s.change === 'swap' ? { exerciseId: t.made?.to ?? lift(s.to), was: old } : s.change === 'remove' ? { was: old } : old ? { exerciseId: old } : {}),
    ...(routine ? { routineId: routine } : {}), ...(on.length === 1 ? { to: on[0] } : {}),
  }, why = s.why && reason(s.why, s.change);
  if (why) return keep(records, { ...about, aim: why.aim, change: s.change, label: t.label }, why.text, env);
  // more rest on a lift that is being tried changes nothing about the trial: another exercise or another day does
  return s.change === 'swap' || s.change === 'remove' || !FOR_GOOD.has(s.change) ? settled(records, { ...about, change: s.change }, env) : [];
}

const weekdaysOf = (records: AnyRecord[], id: string) => Object.entries(records.find((r): r is Plan => r.kind === 'plan' && !r.deleted)?.weekly ?? {}).flatMap(([d, r]) => (r === id ? [Number(d)] : []));

/** New calories are about the scale: which way is their goal weight's, else the way the number went. Undefined when the two disagree. */
export function targetTrial(records: AnyRecord[], kcal: number, env: Env, label: string, said?: Trial['way']): Op[] {
  const s = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted), before = s?.targets.kcal;
  const goal = records.flatMap((r) => (r.kind === 'memory' && !r.deleted && r.goal?.metric === 'weight' && r.goal.target !== undefined && !r.goal.status?.match(/done|dropped/u) ? [r.goal] : []))[0], last = records.filter((r): r is Bodyweight => r.kind === 'bodyweight' && !r.deleted).sort((a, b) => a.at - b.at).at(-1)?.kg;
  const went = before === undefined || Math.abs(kcal - before) < 100 ? undefined : kcal < before ? 'lose' as const : 'gain' as const, aims = goal && last !== undefined ? (goal.target! < last - 0.5 ? 'lose' as const : goal.target! > last + 0.5 ? 'gain' as const : undefined) : undefined;
  const way = said ?? (went && aims && went !== aims ? undefined : went);
  return way && (said ? before !== kcal : true) ? keep(records, { aim: 'weight', change: 'targets', label, to: kcal, way }, '', env) : [];
}

/** Changed again: what the one before did is settled now, so it is neither blamed for this one nor asked about when it is gone. */
function settled(records: AnyRecord[], t: Partial<Trial>, env: Env): Op[] {
  // a pattern being tested stands apart from everything else, and only another one ends it
  const over = openTrials(records).filter(({ trial: x }) => !!x.pattern === !!t.pattern).filter(({ trial: x }) => (x.exerciseId ? x.exerciseId === t.was || (x.exerciseId === t.exerciseId && x.aim === t.aim) : false) || (t.aim === 'weight' && x.aim === 'weight') || (ITS_DAY.has(x.change) && (t.change === 'week' || (ITS_DAY.has(t.change ?? '') && x.routineId === t.routineId))) || (t.change === 'week' && x.change === 'week') || (t.change === 'try' && x.change === 'try' && x.aim === t.aim && t.aim !== 'say' && t.aim !== 'feel' && x.routineId === t.routineId));
  const train = over.length ? readTraining(records, env) : undefined;
  return over.map((x): Op => { const at = standing(train!, x.trial, env), how = at.how === 'early' || at.how === 'ask' ? 'dropped' : at.how; return { op: 'update', id: x.id, set: { trial: { ...x.trial, outcome: { how, text: at.en, day: env.today } } } }; });
}
function keep(records: AnyRecord[], t: Omit<Trial, 'from' | 'look'> & { look?: string }, text: string, env: Env): Op[] {
  return [
    ...settled(records, t, env),
    { op: 'create', record: { id: newId('trial'), kind: 'coachItem', stage: 'accepted', day: env.today, text, trial: { ...t, from: env.today, look: t.look ?? addDays(env.today, LOOK[t.aim]) } } as NewRecord },
  ];
}

/** A note they had forgotten is gone from the reason of a change too. */
export function forgetReason(records: AnyRecord[], note: string): Op[] {
  const words = (s: string) => fold(s).split(' ').filter((w) => w.length > 3), gone = new Set(words(note));
  return trials(records).flatMap((x) => { const mine = words(x.text), n = mine.filter((w) => gone.has(w)).length; return n && n >= mine.length / 2 ? [{ op: 'update' as const, id: x.id, set: { text: '' } }] : []; });
}

/** "- try: a shake after training | protein 160 | when: in three weeks": agreed, with nothing in the app to change. */
export function tryStepOut(records: AnyRecord[], thing: string, to: string, when: string, env: Env): Tried {
  if (!thing) return { why: 'thing needs what they will try, in their words' };
  const pattern = patternIn(to);
  if (pattern) {
    const label = testLabel(records, pattern, env.lang), look = addDays(env.today, PATTERN_LOOK);
    if (openTrials(records).some((x) => x.trial.pattern === askKey(pattern.ask))) return { why: 'that is being tested already' };
    return { ops: keep(records, { aim: 'stronger', change: 'try', label, pattern: askKey(pattern.ask), way: pattern.up ? 'gain' : 'lose', look }, '', env), label: `${env.lang === 'da' ? 'Prøver' : 'Trying'}: ${label}`, says: ` The app compares the workouts with it and without it, says after some weeks how it looks so far, and by ${look} what came of it.` };
  }
  const m = /^\s*(\p{L}+)\s*:?\s*(.*)$/su.exec(to), aim = AIMS.find((a) => a === m?.[1].toLowerCase()) ?? 'say', rest = aim === 'say' ? to : m![2], n = Number(/\d+(?:[.,]\d+)?/u.exec(rest)?.[0].replace(',', '.'));
  const settings = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted), grams = n || settings?.targets.protein, x = aim === 'stronger' ? findExercise(records, rest) : undefined, r = aim === 'done' || aim === 'shorter' ? findRoutine(records, rest) : undefined;
  if (x && !('id' in x)) return { why: `to needs the exercise that should go up. Closest: ${x.close.join(', ') || 'nothing'}` };
  if (aim === 'protein' && !grams) return { why: 'to needs the grams of protein a day' };
  if ((aim === 'done' || aim === 'shorter') && !r) return { why: `to needs the workout it is about: ${routineList(records).map((k) => k.name).join(', ') || 'there is none'}. Anything else: write what should come of it in words` };
  const way = /(?:down|lose|less|ned|tab|mindre)/iu.test(rest) ? 'lose' as const : /(?:up|gain|more|op|tag|mere)/iu.test(rest) ? 'gain' as const : 'keep' as const;
  const look = daysIn(when, env.today)?.[0];
  const ops = keep(records, {
    aim, change: 'try', label: thing, ...(x && 'id' in x ? { exerciseId: x.id } : {}), ...(r ? { routineId: r.id } : {}), ...(aim === 'protein' ? { to: Math.round(grams!) } : aim === 'sleep' && n ? { to: Math.round(n * 60) } : {}), ...(aim === 'weight' ? { way } : {}),
    ...(look && look > env.today ? { look } : {}),
  }, aim === 'say' ? to : aim === 'feel' ? rest : '', env), created = ops.at(-1)!, day = created.op === 'create' ? (created.record as unknown as TrialItem).trial.look : '';
  return { ops, label: `${env.lang === 'da' ? 'Prøver' : 'Trying'}: ${thing}`, says: ` The app looks at it on ${day}${aim === 'say' || aim === 'feel' ? ' and asks them how it went' : ''}.` };
}

/** "- tried: the shake | worked: easy to remember": what they say came of it. */
export function triedStep(records: AnyRecord[], thing: string, to: string, env: Env): Tried {
  const want = fold(thing).split(' ').filter((w) => w.length > 2), da = env.lang === 'da';
  const fits = openTrials(records).map((x) => { const all = ` ${fold([x.text, x.trial.label, ...['en' as const, 'da' as const].map((l) => what(records, x, l))].join(' '))} `; return { x, n: want.filter((w) => all.includes(` ${w}`)).length }; }).sort((a, b) => b.n - a.n);
  const hit = fits[0]?.n && fits[0].n > (fits[1]?.n ?? 0) ? fits[0].x : fits.length === 1 ? fits[0].x : undefined;
  if (!hit) return { why: fits.length ? `thing has to name one of: ${fits.map((f) => f.x.trial.label).join('; ')}` : 'nothing is being tried' };
  const m = /^\s*(worked|didn['’]?t(?: work)?|not|no|yes|drop\w*|stop\w*|half|partly)\b[\s:,.–-]*(.*)$/isu.exec(to), w = m?.[1].toLowerCase() ?? '';
  if (!w) return { why: "to starts with worked, didn't or drop" };
  const how = /^(?:worked|yes)/u.test(w) ? 'worked' as const : /^(?:drop|stop)/u.test(w) ? 'dropped' as const : /^(?:half|partly)/u.test(w) ? 'unclear' as const : 'not' as const, own = m![2].trim();
  const says = { worked: da ? 'virkede' : 'worked', not: da ? 'virkede ikke' : "didn't work", dropped: da ? 'droppet' : 'dropped', unclear: da ? 'virkede lidt' : 'worked a little' }[how];
  return { ops: [{ op: 'update', id: hit.id, set: { trial: { ...hit.trial, outcome: { how, text: own ? `their words: ${own}` : 'they said so', day: env.today } } } }], label: `${hit.trial.label}: ${says}` };
}

// ── how it stands ────────────────────────────────────────

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const best = (xs: LiftSession[]) => xs.reduce((a, b) => (b.score >= a.score ? b : a));
/** more than 1 % by the lift's own measure: a rep more, or a step up */
const above = (a: LiftSession, b: LiftSession) => a.score > b.score * 1.01;

/** How a change stands, counted from the log. `early`: too soon to say. `ask`: only they know. */
export function standing(t: Training, x: Trial, env: Pick<Env, 'now' | 'tz'>): Standing {
  const plan = t.records.find((r): r is Plan => r.kind === 'plan' && !r.deleted), today = t.today, unit = t.records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.units.weight ?? 'kg';
  const days = Array.from({ length: Math.max(0, diffDays(today, x.from)) }, (_, i) => addDays(x.from, i)).filter((d) => !pauseOn(plan?.pauses, d)), gone = days.length, wait = Math.max(7, diffDays(x.look, x.from));
  /** a break counts for nothing; with too little to see by twice the time, the log can't tell */
  const not = (how: How) => (gone < wait ? 'early' as const : how), thin = (en: string, da: string): Standing => ({ how: gone < wait * 2 ? 'early' : 'unclear', en, da });
  const set = (id: string, s: LiftSession, lang: 'en' | 'da') => setWords(t.info(id), s.best, { lang, unit, far: 'km' }), nth = (n: number) => (n === 1 ? { en: 'once', da: 'én gang' } : { en: `${n} times`, da: `${n} gange` });
  const workouts = t.workouts.filter((w) => w.day >= x.from), ofRoutine = (w: { routineId?: string }) => { const r = t.records.find((k) => k.id === w.routineId); return !!x.routineId && (w.routineId === x.routineId || (r?.kind === 'routine' && baseId(r) === x.routineId)); };

  if (x.aim === 'feel' || x.aim === 'say') {
    const n = x.exerciseId ? workouts.filter((w) => w.lifts.some((l) => l.exerciseId === x.exerciseId)).length : undefined, says = n === undefined ? { en: '', da: '' } : { en: `They have done it ${nth(n).en}.`, da: `Du har lavet det ${nth(n).da}.` };
    return n === 0 ? { how: gone >= wait * 1.5 && workouts.length >= 3 ? 'untried' : 'early', en: "They haven't done it yet.", da: 'Du har ikke lavet det endnu.' } : { how: not('ask'), ...says };
  }

  if (x.pattern) {
    const ask = askOf(x.pattern), up = x.way !== 'lose';
    if (!ask) return { how: 'unclear', en: '', da: '' };
    const s = sinceThen(t, ask, up, x.from), [on, off] = up ? s.days : [s.days[1], s.days[0]], more = up ? s.percent : -s.percent, n = (l: 'en' | 'da') => fmtNum(Math.abs(Math.round(more)), l, 0);
    if (Math.min(on, off) < PATTERN_DAYS) return thin(`The log has ${on} days with it and ${off} without: too few to compare.`, `Loggen har ${on} dage med det og ${off} uden, og det er for få at sammenligne.`);
    return {
      how: gone >= CLEAR_FROM && s.chance <= CLEAR && more >= 1 ? 'worked' : not(s.chance <= 0.05 && more >= 1 ? 'worked' : more < 0.75 ? 'not' : 'unclear'),
      ...(Math.round(more) ? { en: `The lifts were about ${n('en')} % ${more > 0 ? 'better' : 'lower'} on the ${on} days with it than on the ${off} without.`, da: `Løftene var omkring ${n('da')} % ${more > 0 ? 'bedre' : 'lavere'} på de ${on} dage med det end på de ${off} uden.` }
        : { en: `The lifts were the same on the ${on} days with it and the ${off} without.`, da: `Løftene var ens på de ${on} dage med det og de ${off} uden.` }),
    };
  }

  if (x.aim === 'stronger') {
    const ids = x.exerciseId ? [x.exerciseId] : [...new Set(t.records.flatMap((r) => (r.kind === 'routine' && !r.deleted && !r.oneOff && (!x.routineId || r.id === x.routineId) ? r.items.map((i) => i.exerciseId) : [])))];
    const moved = ids.flatMap((id) => {
      const all = liftSessions(t, id).filter((s) => s.best), since = all.filter((s) => s.day >= x.from), fresh = x.change === 'swap' || x.change === 'add', before = fresh ? [] : all.filter((s) => s.day < x.from).slice(-4);
      const base = before.length ? best(before) : since[0], after = before.length ? since : since.slice(1);
      return after.length >= (before.length ? 2 : 1) && since.length >= 2 ? [{ id, n: since.length, base, top: best(after) }] : [];
    });
    if (x.exerciseId) {
      const n = workouts.filter((w) => w.lifts.some((l) => l.exerciseId === x.exerciseId)).length, one = moved[0];
      if (!one) return n < 2 && workouts.length >= 3 ? { how: not('untried'), en: n ? 'They have done it only once since.' : "They haven't done it since.", da: n ? 'Du har kun lavet det én gang siden.' : 'Du har ikke lavet det siden.' } : thin(`They have done it ${nth(n).en} since: too little to see.`, `Du har lavet det ${nth(n).da} siden, og det er for lidt at se noget på.`);
      const up = above(one.top, one.base), go = (l: 'en' | 'da') => [set(one.id, one.base, l), set(one.id, one.top, l)] as const;
      if (up) return { how: not('worked'), en: `It went from ${go('en').join(' to ')} in ${n} workouts.`, da: `Det er gået fra ${go('da').join(' til ')} på ${n} træninger.` };
      return n < 3 ? thin(`They have done it ${nth(n).en} since: too little to see.`, `Du har lavet det ${nth(n).da} siden, og det er for lidt at se noget på.`)
        : { how: not('not'), en: `After ${n} workouts ${go('en')[0] === go('en')[1] ? `it still stands at ${go('en')[0]}` : `the best is ${go('en')[1]}, and it was ${go('en')[0]}`}.`, da: `Efter ${n} træninger ${go('da')[0] === go('da')[1] ? `står det stadig på ${go('da')[0]}` : `er det bedste ${go('da')[1]}, og det var ${go('da')[0]}`}.` };
    }
    if (moved.length < Math.max(2, Math.ceil(ids.length / 3))) return thin(`Only ${moved.length} of ${ids.length} lifts have been done often enough to see.`, `Kun ${moved.length} af ${ids.length} øvelser er lavet ofte nok til at se noget.`);
    const up = moved.filter((m) => above(m.top, m.base)).length;
    return { how: not(up / moved.length >= 0.5 ? 'worked' : 'not'), en: `${up} of ${moved.length} lifts have gone up since.`, da: `${up} af ${moved.length} øvelser er gået op siden.` };
  }

  if (x.aim === 'done') {
    // of a workout's own exercise: in how many of those workouts. Of a workout: in how many weeks. Of the whole week: how much of what was planned
    if (x.exerciseId) {
      const ws = workouts.filter(ofRoutine), n = ws.filter((w) => w.lifts.some((l) => l.exerciseId === x.exerciseId)).length;
      return ws.length < 3 ? thin(`Done in ${n} of ${ws.length} workouts since.`, `Lavet i ${n} af ${ws.length} træninger siden.`) : { how: not(n / ws.length >= 0.7 ? 'worked' : n < 2 ? 'untried' : 'not'), en: `Done in ${n} of ${ws.length} workouts since.`, da: `Lavet i ${n} af ${ws.length} træninger siden.` };
    }
    const weeks = Math.floor(gone / 7), share = (did: number, of: number, was?: { did: number; of: number }): Standing => {
      const say = (l: 'en' | 'da') => (l === 'en' ? `Done ${did} of ${of}${was?.of ? `, and ${was.did} of ${was.of} before that` : ''}.` : `Lavet ${did} af ${of}${was?.of ? `, og ${was.did} af ${was.of} før det` : ''}.`), rate = did / of, old = was?.of ? was.did / was.of : undefined;
      return { how: not(rate >= 0.75 || (rate >= 0.5 && old !== undefined && rate >= old + 0.25) ? 'worked' : 'not'), en: say('en'), da: say('da') };
    };
    if (x.routineId && x.change !== 'week') {
      const did = (from: string) => t.workouts.some((w) => w.day >= from && w.day < addDays(from, 7) && ofRoutine(w)), first = t.workouts.find(ofRoutine)?.day, of = Math.min(weeks, 6);
      if (of < 2) return thin(`${of} full weeks so far.`, `${of} hele uger indtil nu.`);
      // the days without a break, seven by seven
      const n = Array.from({ length: of }, (_, i) => days[i * 7]).filter(did).length, past = Array.from({ length: of }, (_, i) => addDays(x.from, -7 * (i + 1))).filter((d) => first && d >= addDays(first, -6));
      return share(n, of, { did: past.filter(did).length, of: past.length });
    }
    const start = t.weekOf(x.from) === x.from ? x.from : addDays(t.weekOf(x.from), 7), full = (from: string, n: number, back: boolean) => Array.from({ length: n }, (_, i) => planned(t, addDays(from, back ? -7 * (i + 1) : 7 * i))).filter((p) => p && !p.paused && p.planned) as { planned: number; done: number }[];
    const now = full(start, Math.max(0, Math.min(6, Math.floor((diffDays(today, start)) / 7))), false), was = full(t.weekOf(x.from), Math.max(2, now.length), true), add = (ps: { planned: number; done: number }[]) => ({ did: ps.reduce((s, p) => s + p.done, 0), of: ps.reduce((s, p) => s + p.planned, 0) });
    return now.length < 2 ? thin(`${now.length} full weeks so far.`, `${now.length} hele uger indtil nu.`) : share(add(now).did, add(now).of, add(was));
  }

  if (x.aim === 'shorter') {
    const mine = (from: string, to: string) => t.workouts.filter((w) => w.day >= from && w.day < to && ofRoutine(w) && w.minutes.value).map((w) => w.minutes.value!), now = mine(x.from, '9999'), was = mine('', x.from).slice(-6);
    if (now.length < 2 || was.length < 2) return thin('Too few workouts with a length to compare.', 'For få træninger med en længde til at sammenligne.');
    const a = Math.round(median(was)), b = Math.round(median(now));
    return { how: not(a - b >= Math.max(5, a * 0.07) ? 'worked' : 'not'), en: `The workout takes about ${b} minutes, and it was ${a}.`, da: `Træningen tager omkring ${b} minutter, og den tog ${a}.` };
  }

  const foods = foodByDay(t.records, t.dayStart), eaten = days.slice(-28).flatMap((d) => (foods.has(d) ? [foods.get(d)!] : []));
  if (x.aim === 'protein') {
    const had = average(eaten.slice(-14), 'protein'), n = (l: 'en' | 'da') => fmtNum(Math.round(had?.value ?? 0), l, 0);
    if (!had || had.days < 4 || (had.basis === 'logged' && had.value < x.to! * 0.95)) return thin(had ? `The log shows ${n('en')} g a day, and too few days have all of their food.` : 'Too little food is logged to see.', had ? `Loggen viser ${n('da')} g om dagen, og for få dage har al maden med.` : 'Der er logget for lidt mad til at se det.');
    return { how: not(had.value >= x.to! * 0.95 ? 'worked' : 'not'), en: `Protein has been about ${n('en')} g a day, for ${x.to} g.`, da: `Proteinet har ligget på omkring ${n('da')} g om dagen, og det skulle være ${x.to} g.` };
  }
  if (x.aim === 'sleep') {
    const nights = knownNights(t.records, { today, now: env.now, tz: env.tz }, Math.max(28, gone + 28)).nights.filter((k) => !k.fromTimes), now = nights.filter((k) => k.day > x.from).slice(-14), was = nights.filter((k) => k.day <= x.from).slice(-14), h = (m: number, l: 'en' | 'da') => `${Math.floor(Math.round(m) / 60)} ${l === 'en' ? 'h' : 't'} ${Math.round(m) % 60} min`;
    if (now.length < 5 || (!x.to && was.length < 5)) return thin('Too few nights are known to see.', 'For få nætter er kendt til at se det.');
    const a = mean(now.map((k) => k.minutes)), b = was.length >= 5 ? mean(was.map((k) => k.minutes)) : undefined;
    return { how: not((x.to && a >= x.to - 10) || (b !== undefined && a >= b + 20) ? 'worked' : 'not'), en: `The nights are ${h(a, 'en')} on average${b !== undefined ? `, and they were ${h(b, 'en')}` : ''}.`, da: `Nætterne er på ${h(a, 'da')} i snit${b !== undefined ? `, og de var på ${h(b, 'da')}` : ''}.` };
  }

  // the scale: from a few days in, when the water has settled
  const since = new Map([...t.weights].filter(([d]) => d >= addDays(x.from, 3) || d === x.from)), on = [...since.keys()].sort();
  const rate = weightTrend(since, today)?.kgPerWeek ?? (on.length >= 3 && diffDays(on.at(-1)!, on[0]) >= 14 ? Math.round(((since.get(on.at(-1)!)!.kg - since.get(on[0])!.kg) / diffDays(on.at(-1)!, on[0])) * 70) / 10 : undefined);
  if (rate === undefined) return thin(`Only ${on.length} weigh-ins since: too few to see.`, `Kun ${on.length} vejninger siden, og det er for få til at se noget.`);
  const go = (l: 'en' | 'da') => { const v = fmtNum(Math.abs(unit === 'lb' ? rate / 0.45359237 : rate), l, 1); return Math.abs(rate) < 0.05 ? (l === 'en' ? 'The weight stands still.' : 'Vægten står stille.') : l === 'en' ? `The weight goes ${rate < 0 ? 'down' : 'up'} ${v} ${unit} a week.` : `Vægten går ${rate < 0 ? 'ned' : 'op'} med ${v} ${unit} om ugen.`; };
  const good = x.way === 'lose' ? rate <= -0.15 : x.way === 'gain' ? rate >= 0.1 : Math.abs(rate) <= 0.2;
  // never eaten that way is not the same as it didn't work
  // (what is logged is at least what was eaten: too much shows in any log, too little only in whole days)
  const had = x.to ? average(eaten, 'kcal') : undefined, off = !!had && had.days >= 5 && (x.way === 'gain' ? had.basis === 'complete' && had.value < x.to! * 0.93 : had.value > x.to! * 1.07);
  const also = (l: 'en' | 'da') => { if (!off) return ''; const [ate, aim] = [Math.round(had!.value / 10) * 10, x.to!].map((v) => fmtNum(v, l, 0)); return l === 'en' ? ` They logged about ${ate} kcal a day, and it should be ${aim}.` : ` Du har logget omkring ${ate} kcal om dagen, og det skulle være ${aim}.`; };
  return { how: not(good ? 'worked' : off ? 'untried' : 'not'), en: `${go('en')}${also('en')}`, da: `${go('da')}${also('da')}` };
}

/** The big lifts while the weight goes down: two of them falling is the early sign that muscle goes too (Omar's ask of old Aven, 26 Oct: "make sure I'm not losing muscle"). */
export function onTheWayDown(t: Training): { perWeek: number; lifts: { id: string; pct: number }[]; falling: string[] } | undefined {
  const perWeek = weightTrend(t.weights, t.today)?.kgPerWeek;
  if (perWeek === undefined || perWeek > -0.15) return;
  // the better of the last two against the usual before them: a slide shows within days, one bad day doesn't
  const lifts = strength(t).lifts.flatMap((l) => {
    const run = l.status.sessions, now = run.slice(-2), was = run.slice(-6, -2);
    return (CATALOG_BY_ID.get(l.exerciseId)?.movement ?? 'isolation') !== 'isolation' && was.length >= 2 ? [{ id: l.exerciseId, pct: Math.round((best(now).score / median(was.map((x) => x.score)) - 1) * 100) }] : [];
  });
  const down = lifts.filter((l) => l.pct <= -3).map((l) => l.id);
  return lifts.length < 2 ? undefined : { perWeek, lifts, falling: down.length >= 2 && down.length * 2 >= lifts.length ? down : [] };
}
/** "Bench Press and Back Squat", "your big lifts" when it is nearly all of them */
export const fellWords = (records: AnyRecord[], ids: string[], lang: 'en' | 'da') => {
  const names = ids.map((id) => exerciseName(exerciseInfo(id, records), lang));
  return names.length > 3 ? (lang === 'da' ? 'dine store løft' : 'your big lifts') : `${names.slice(0, -1).join(', ')} ${lang === 'da' ? 'og' : 'and'} ${names.at(-1)}`;
};

/** Still there to look at? The exercise taken out again, or the workout deleted, and it is over without a word. */
function there(records: AnyRecord[], x: Trial): boolean {
  if (x.change === 'try') return true;
  if (x.change === 'targets') return Math.abs((records.find((r): r is Settings => r.kind === 'settings' && !r.deleted)?.targets.kcal ?? 0) - x.to!) < 100;
  const rs = routineList(records);
  if (ITS_DAY.has(x.change) && x.to !== undefined && !weekdaysOf(records, x.routineId!).includes(x.to)) return false;
  return x.exerciseId ? rs.some((r) => r.items.some((i) => i.exerciseId === x.exerciseId)) : x.routineId ? rs.some((r) => r.id === x.routineId) : true;
}

// ── words ────────────────────────────────────────────────

const WEEKDAY = { en: ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'], da: ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'] };
/** What was done, as it follows on "Three weeks ago": "we swapped X for Y", "skiftede vi X ud med Y". */
function what(records: AnyRecord[], { text, trial: x }: TrialItem, lang: 'en' | 'da'): string {
  const da = lang === 'da', lift = (id?: string) => (id ? exerciseName(exerciseInfo(id, records), lang) : ''), r = routineList(records).find((k) => k.id === x.routineId)?.name ?? '';
  switch (x.change) {
    case 'swap': return da ? `skiftede vi ${lift(x.was)} ud med ${lift(x.exerciseId)}` : `we swapped ${lift(x.was)} for ${lift(x.exerciseId)}`;
    case 'add': return da ? `lagde vi ${lift(x.exerciseId)} ind i ${r}` : `we put ${lift(x.exerciseId)} in ${r}`;
    case 'remove': return da ? `tog vi ${lift(x.was)} ud af ${r}` : `we took ${lift(x.was)} out of ${r}`;
    case 'move': case 'day': case 'swap_days': return x.to !== undefined ? (da ? `flyttede vi ${r} til ${WEEKDAY.da[x.to]}` : `we moved ${r} to ${WEEKDAY.en[x.to]}`) : da ? `gav vi ${r || 'ugen'} andre dage` : `we gave ${r || 'your week'} other days`;
    case 'week': return da ? 'lavede vi din uge om' : 'we changed your week';
    case 'new': return da ? `lavede vi ${r}` : `we made ${r}`;
    case 'targets': return da ? `satte vi dine kalorier til ${fmtNum(x.to!, lang, 0)}` : `we set your calories to ${fmtNum(x.to!, lang, 0)}`;
    case 'try': return da ? `aftalte vi at prøve det her: ${x.label.replace(/[.\s]+$/u, '')}` : `we agreed to try this: ${x.label.replace(/[.\s]+$/u, '')}`;
    default: { const about = lift(x.exerciseId) || r || text; return da ? `lavede vi om på ${about}` : `we changed ${about}`; }
  }
}
const yours = (en: string) => en.replace(/\bThey (have(?:n't)?|logged)\b/gu, 'You $1');

export interface Verdict { id: string; text: string; steps?: PlanStep[]; /** what is kept once it has been said */ set: Trial }
/** The one to bring up, oldest first: what it did, in figures, and what now. */
export function verdicts(t: Training, env: Env): Verdict[] {
  const records = t.records, da = env.lang === 'da', L = (en: string, d: string) => (da ? d : en);
  return openTrials(records).flatMap((item): Verdict[] => {
    const x = item.trial;
    if (x.asked || !there(records, x) || diffDays(t.today, x.from) > 120) return [];
    const at = standing(t, x, env), n = diffDays(t.today, x.from), ago = n < 12 ? L(`${n} days ago`, `For ${n} dage siden`) : L(`${Math.round(n / 7)} weeks ago`, `For ${Math.round(n / 7)} uger siden`);
    if (at.how === 'early' || at.how === 'dropped') return [];
    const said = `${ago} ${what(records, item, env.lang)}.`, counted = da ? at.da : yours(at.en), step = (change: string, k: Partial<PlanStep>): PlanStep => ({ change, routine: '', exercise: '', to: '', when: 'every time', ...k });
    const id = `worked:${item.id}`, outcome = at.how === 'ask' ? undefined : { how: at.how, text: at.en, day: t.today }, set: Trial = { ...x, ...(outcome ? { outcome } : { asked: t.today }) };
    const why = item.text.replace(/[.\s]+$/u, '');
    if (x.pattern && (at.how === 'worked' || at.how === 'not')) return [{ id, set, text: `${said} ${counted} ${at.how === 'worked' ? L('So it holds for you: keep it whenever it fits.', 'Så det holder for dig: gør det, når det passer.') : L('So it was most likely chance, and you can forget about it.', 'Så det var nok tilfældigt, og det kan du godt glemme igen.')}` }];
    switch (at.how) {
      case 'worked': {
        const big = x.aim === 'weight' && x.way === 'lose' ? onTheWayDown(t) : undefined, fell = big?.falling.length ? fellWords(records, big.falling, env.lang) : '';
        if (fell) return [{ id, set, text: `${said} ${counted} ${L(`But ${fell} have gone down with it, and that can be muscle going too. Should we go a little slower?`, `Men ${fell} er gået ned med, og det kan også være muskler, der ryger. Skal vi tage det lidt langsommere?`)}` }];
        return [{ id, set, text: `${said} ${counted} ${big && big.lifts.every((l) => l.pct > -3) ? `${L('Your big lifts have held.', 'Dine store løft har holdt.')} ` : ''}${L('That worked, so it stays.', 'Det virkede, så det bliver.')}` }];
      }
      case 'not': return [{ id, set, text: `${said} ${counted} ${L("That didn't do it. Should we try something else?", 'Så det virkede ikke. Skal vi prøve noget andet?')}` }];
      case 'ask': return [{ id, set, text: `${said} ${x.change !== 'try' && why ? L(`The reason was “${why}”. How is that now?`, `Grunden var “${why}”. Hvordan er det nu?`) : L('How did that go?', 'Hvordan gik det?')}` }];
      case 'untried': {
        const back = x.change === 'swap' && x.was ? [step('swap', { exercise: x.exerciseId!, to: x.was })] : x.change === 'add' && x.exerciseId ? [step('remove', { exercise: x.exerciseId })] : undefined;
        return [{ id, set, ...(back ? { steps: back } : {}), text: `${said} ${counted} ${x.change === 'swap' && x.was ? L(`Do you want ${exerciseName(exerciseInfo(x.was, records), 'en')} back?`, `Vil du have ${exerciseName(exerciseInfo(x.was, records), 'da')} tilbage?`) : x.change === 'add' ? L('Should I take it out again?', 'Skal jeg tage det ud igen?') : L("So we don't know yet if it works. Another go, or drop it?", 'Så vi ved ikke endnu, om det virker. En gang til, eller skal vi droppe det?')}` }];
      }
      default: return [{ id, set, text: `${said} ${counted} ${L('Did it do anything for you?', 'Har det gjort noget for dig?')}` }];
    }
  });
}
/** A first word on a pattern being tested, once: which way it points so far, and never as an answer. */
export function firstWord(t: Training, env: Env): { id: string; text: string } | undefined {
  const item = openTrials(t.records).find((x) => x.trial.pattern), ask = item && askOf(item.trial.pattern!), gone = item ? diffDays(t.today, item.trial.from) : 0;
  if (!item || !ask || gone < FIRST_WORD || standing(t, item.trial, env).how !== 'early') return;
  const da = env.lang === 'da', L = (en: string, d: string) => (da ? d : en), up = item.trial.way !== 'lose', s = sinceThen(t, ask, up, item.trial.from), [on, off] = up ? s.days : [s.days[1], s.days[0]], more = up ? s.percent : -s.percent, n = fmtNum(Math.abs(Math.round(more)), env.lang, 0);
  const few = Math.min(on, off) < PATTERN_DAYS;
  if (few && gone < CLEAR_FROM) return;
  const text = few ? L(`I can only compare ${on} days with it and ${off} without so far, and that is too few to see anything.`, `Jeg kan kun sammenligne ${on} dage med det og ${off} uden indtil nu, og det er for få til at se noget.`)
    : more >= 1 ? L(`So far it points the same way: your lifts were about ${n} % better on the ${on} days with it than on the ${off} without. It is too early to trust, so keep going.`, `Indtil nu peger det samme vej: dine løft var omkring ${n} % bedre på de ${on} dage med det end på de ${off} uden. Det er for tidligt at stole på, så bliv ved.`)
    : more <= -1 ? L(`So far it points the other way: your lifts were about ${n} % lower on the ${on} days with it than on the ${off} without. It is too early to drop it, so keep going.`, `Indtil nu peger det den anden vej: dine løft var omkring ${n} % lavere på de ${on} dage med det end på de ${off} uden. Det er for tidligt at droppe det, så bliv ved.`)
    : L(`So far your lifts are about the same on the ${on} days with it and the ${off} without. It is too early to say, so keep going.`, `Indtil nu er dine løft omtrent ens på de ${on} dage med det og de ${off} uden. Det er for tidligt at sige noget, så bliv ved.`);
  return { id: `halfway:${item.id}`, text: `${L('A first look at the test', 'Et første kig på testen')} (${item.trial.label}). ${text}` };
}
/** The exercises something is being tried for right now: nobody asks why they stand still in the meantime. */
export const trying = (records: AnyRecord[], today: string) => openTrials(records).filter((x) => x.trial.look > today).map((x) => x.trial);

const SHOULD: Record<TrialAim, string> = { stronger: 'should make it go up', done: 'should get it done', feel: 'about how it feels', shorter: 'should make the workout shorter', weight: 'for the weight', protein: 'for the protein', sleep: 'for the sleep', say: '' };
const SAID: Record<How, string> = { early: 'too early to say', ask: 'only they can say: ask when it fits', worked: 'it works', not: "it doesn't do it", untried: 'not really tried', unclear: "the log can't tell", dropped: 'dropped' };
/** What the Coach knows of its own changes: what is being tried and how it stands, and what came of the ones before. */
export function trialNote(records: AnyRecord[], env: Env): string {
  const open = openTrials(records).filter((x) => there(records, x.trial) && diffDays(env.today, x.trial.from) < 120).slice(-8), over = trials(records).filter((x) => x.trial.outcome && x.trial.outcome.how !== 'dropped' && diffDays(env.today, x.trial.outcome.day) < 200).slice(-8);
  const t = readTraining(records, env), big = onTheWayDown(t);
  const cut = big ? [`BIG LIFTS WHILE THE WEIGHT GOES DOWN ${fmtNum(-big.perWeek, 'en', 1)} kg a week: ${big.lifts.map((l) => `${exerciseInfo(l.id, records).name} ${l.pct ? `${l.pct > 0 ? 'up' : 'down'} ${Math.abs(l.pct)} %` : 'the same'}`).join(', ')}.${big.falling.length ? ' Most of them falling is the early sign that muscle goes too: a smaller deficit, more protein or more sleep.' : ''}`] : [];
  if (!open.length && !over.length) return cut.join('');
  const one = (s: string) => s.replace(/\s+/gu, ' ').trim().slice(0, 200), why = (x: TrialItem) => (x.text ? ` Why: ${one(x.text)}.` : '');
  return [
    ...cut,
    ...(open.length ? ['TRYING (changes made for a reason; the app counts how they stand):', ...open.map((x) => { const at = standing(t, x.trial, env); return `- since ${x.trial.from}, ${one(x.trial.label)}${SHOULD[x.trial.aim] ? ` (${SHOULD[x.trial.aim]})` : ''}.${why(x)} So far: ${[at.en, x.trial.asked && at.how === 'ask' ? 'only they can say' : SAID[at.how]].filter(Boolean).join(' ')}${at.how === 'early' ? `, looked at on ${x.trial.look}` : ''}${x.trial.asked ? `. You asked on ${x.trial.asked}: when they answer, do_in_app tried` : ''}.`; })] : []),
    ...(over.length ? ['WHAT CAME OF EARLIER ONES:', ...over.map((x) => `- ${x.trial.from} to ${x.trial.outcome!.day}, ${one(x.trial.label)}.${why(x)} ${SAID[x.trial.outcome!.how]}: ${one(x.trial.outcome!.text)}`)] : []),
    "Asked what is being tried, name every one of them. Asked whether something worked, answer from this, in figures. Don't suggest again what didn't work, and don't change what is being tried before it is looked at, unless they want to.",
  ].join('\n');
}
