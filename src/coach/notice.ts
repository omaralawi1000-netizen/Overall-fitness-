/**
 * What the Coach brings up by itself when they open the talk: the one thing a coach who had looked at the log would start
 * with. Worked out on the phone, without the AI and without a notification (docs/coach/IN-APP.md "Speaking first").
 * Old Aven's notes on Today (lib/nudges.ts there), minus the ones about safety, and with a button that does it where the
 * app can. `chat.ts` decides when; this file only what, best first.
 */
import type { AnyRecord, Plan, Trial } from '../engine/model';
import { addDays, diffDays, dayKeyAt, weekdayOf } from '../engine/time';
import { AWAY_DAYS, exerciseInfo, exerciseName } from '../engine/training';
import { addFor, planCheck } from '../engine/stand-ins';
import { LEG_SPORTS } from '../engine/starter';
import { SPORT_WORDS, sportText } from '../engine/week-words';
import { baseId, dayPlan, notLogged, pauseOn, weekOn, whichOne } from '../engine/week';
import { forgotten, openDrafts, sessionDay, setsOf } from '../engine/workout';
import { amountLabel } from '../food/day';
import { loggedName } from '../food/library';
import { average, foodByDay } from '../food/totals';
import { inText, kilos, nextSession, num, onDay, readDay, shortDate, type Day } from '../home/today';
import { goalCards, goalView, type GoalView } from '../progress/goals';
import { liftSessions, liftStatus, nextTarget, recordsBetween, strength } from '../progress/lifts';
import { planned } from '../progress/planned';
import { type Muscle, weekEnd } from '../progress/read';
import { didItHappen, priorities, reviewDue } from '../progress/review';
import { focusLine, muscleName, setWords } from '../progress/words';
import { week } from '../progress/week';
import { quietCheckInTopics } from './check-in';
import { clashes } from './day-clash';
import type { Topic } from './first-questions';
import { isEmpty, type Met, nextQuestion, toAsk } from './first-talk';
import { firstWeek } from './first-week';
import { patternNotice } from './patterns';
import { fold, type Env, type PlanStep } from './plan-words';
import { fellWords, firstWord, onTheWayDown, trials, trying, verdicts } from './worked';
import { byText } from '../engine/util';

export interface Notice {
  /** "missed:2026-12-21:r-legs": the kind, then what it is about. The same id is the same situation, brought up once. */
  id: string;
  text: string;
  /** what the button under it does */
  steps?: PlanStep[];
  /** a question of the first talk */
  ask?: Topic;
  /** what came of a change of the Coach's own (worked.ts), kept once it has been said */
  trial?: { id: string; set: Trial };
  /** what the talk remembers of it, when that is less than the words on the screen */
  told?: string;
}

/** What it brought up before. A situation comes back after a while if it is still so; a kind he left without an answer twice stays quiet for a month. */
export interface Noticed { /** the last day it spoke, and the message it spoke in */ day?: string; msg?: string; id?: string; told: Record<string, string>; cold: Record<string, { n: number; day: string }> }
const kindOf = (id: string) => id.split(':')[0];
const AGAIN: Record<string, number> = { start: 1, scale: 14, pace: 21, hurt: 28, goal: 30, muscle: 28, pattern: 84 }, QUIET_DAYS = 30;

/** The last one stood there a whole day without an answer: once more and its kind stays quiet for a while. */
export function leftAlone({ id, msg: _msg, ...was }: Noticed, today: string): Noticed {
  // whether its own advice worked, or how a test looks so far, is said once and needs no answer
  const kind = id && !['worked', 'halfway'].includes(kindOf(id)) && kindOf(id);
  return kind ? { ...was, cold: { ...was.cold, [kind]: { n: (was.cold[kind]?.n ?? 0) + 1, day: today } } } : was;
}
/** The one to bring up today, and what to keep of it. */
export function pickNotice(list: Notice[], was: Noticed, today: string): { kept: Noticed; notice?: Notice } {
  const cold = { ...was.cold }, told = Object.fromEntries(Object.entries(was.told).filter(([, day]) => diffDays(today, day) < 90));
  if (was.id) delete cold[kindOf(was.id)]; // they answered that one
  const shy = (k: string) => (cold[k]?.n ?? 0) >= 2 && diffDays(today, cold[k].day) < QUIET_DAYS;
  const notice = list.find((n) => !shy(kindOf(n.id)) && !(told[n.id] && diffDays(today, told[n.id]) < (AGAIN[kindOf(n.id)] ?? 60)));
  return notice ? { kept: { day: today, id: notice.id, told: { ...told, [notice.id]: today }, cold }, notice } : { kept: { told, cold } };
}

const step = (change: string, s: Partial<PlanStep> = {}): PlanStep => ({ change, routine: '', exercise: '', to: '', when: '', ...s });
const WEEKDAYS = { en: ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'], da: ['søndage', 'mandage', 'tirsdage', 'onsdage', 'torsdage', 'fredage', 'lørdage'] };
const EN_DAY = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const LEGS = ['quads', 'hamstrings', 'glutes', 'calves'];

/** "didnt make it to pull": they told it already, so there is nothing left to ask */
const DIDNT = /(?<!\p{L})(?:didn'?t|did not|couldn'?t|can'?t|missed|skip\w*|never made|not (?:going|making)|nåede|ikke|droppe\w*|sprang|springer)(?!\p{L})/iu, GYM = /(?<!\p{L})(?:gym|train\w*|workout|make it|træn\w*|center\w*|afsted)(?!\p{L})/iu;
/** Everything worth bringing up now, best first. `can`: whether the app can do these steps as things are (a button that would be refused is no button). `said`: their own messages of the last days. */
export function notices(records: AnyRecord[], env: Env, can: (steps: PlanStep[]) => boolean, said: { day: string; text: string }[] = [], met?: Met): Notice[] {
  const d = readDay(records, env), { t, L } = d, today = d.cal, say = { lang: env.lang, unit: d.unit }, out: Notice[] = [];
  const quiet = new Set(quietCheckInTopics(d.records));
  const add = (id: string, text: string, steps?: PlanStep[]) => { out.push({ id, text, ...(steps ? { steps } : {}) }); };
  const lift = (id: string) => exerciseName(exerciseInfo(id, d.records), env.lang), title = (id: string) => exerciseInfo(id, d.records).name;
  const plan = d.records.find((r): r is Plan => r.kind === 'plan'), paused = !!pauseOn(plan?.pauses, today), weekly = plan?.mode === 'weekly' ? plan : undefined;
  const free = (day: string) => { const p = dayPlan(d.records, day, today); return !p.pause && !p.items.some((i) => i.routine); };

  // ── never opened before ──
  if (isEmpty(d.records) && !met) return [{ id: 'hello', ask: 'goal', text: L('Hi, I’m your coach. A few questions first, so the plan fits you. What are you after?', 'Hej, jeg er din coach. Først et par spørgsmål, så planen passer til dig. Hvad vil du gerne opnå?') }];

  // ── a workout nobody finished ──
  const open = openDrafts(d.records)[0];
  if (open) {
    // in the gym he reads between two sets: nothing but his own questions
    if (!forgotten(d.records, open, env.now)) return [];
    const sets = setsOf(d.records, open.id).flatMap((g) => g.sets.filter((x) => x.type === 'working' && !x.skipped)), done = sets.filter((x) => x.done).length, day = sessionDay(open, d.dayStart), name = open.name.trim() || L('Your workout', 'Din træning');
    const since = day === today ? '' : L(` from ${onDay(d, day).replace(/^on /u, '')}`, ` fra ${onDay(d, day)}`);
    if (done) add(`open:${open.id}`, L(`${name}${since} is still open, with ${done} of ${sets.length} sets done. Should I finish it?`, `${name}${since} står stadig åben med ${done} af ${sets.length} sæt lavet. Skal jeg afslutte den?`), [step('finish')]);
    else add(`open:${open.id}`, L(`${name}${since} is still open, and nothing in it is ticked. Should I throw it away?`, `${name}${since} står stadig åben uden et eneste sæt. Skal jeg smide den væk?`), [step('discard')]);
  }

  // ── goals ──
  const goals = goalCards(t).map((c) => goalView(t, c)), byGoal = new Set(goals.flatMap((g) => (g.exerciseId ? [g.exerciseId] : [])));
  const at = (g: GoalView, v: number) => (g.unit === 'kg' ? `${kilos(d, v)} ${d.unit}` : g.unit === 'sec' ? `${num(d, v)} ${L('seconds', 'sekunder')}` : g.unit === 'm' ? `${num(d, v)} m` : `${num(d, v)} reps`);
  const aim = (g: GoalView) => `${at(g, g.target!)}${g.unit === 'kg' && g.kind === 'lift' && (g.reps ?? 1) > 1 ? ` × ${g.reps}` : ''}${g.exerciseId ? L(` in ${lift(g.exerciseId)}`, ` i ${lift(g.exerciseId)}`) : ''}`;
  for (const g of goals) {
    if (g.kind === 'weekly' || g.kind === 'words' || g.target === undefined || (g.kind === 'weight' && quiet.has('weight'))) continue;
    if (g.pace === 'reached') add(`reached:${g.id}`, L(`You did it: ${aim(g)}. That was the goal. What do we go for next?`, `Du gjorde det: ${aim(g)}. Det var målet. Hvad går vi efter nu?`), [step('goal', { exercise: g.text, to: 'done' })]);
  }

  // ── nothing for a long while ──
  const lastDay = [t.workouts.at(-1)?.day, t.practices.filter((p) => p.sport).at(-1)?.day].filter((x) => x !== undefined).sort().at(-1), gone = lastDay ? diffDays(today, lastDay) : 0, next = nextSession(d);
  if (!paused && !quiet.has('consistency') && gone >= 10 && t.workouts.length + t.practices.length >= 4) {
    const up = next ? L(` ${next.routine ? next.routine.name : SPORT_WORDS[next.sport!].en} is ${onDay(d, next.day)}.`, ` ${next.routine ? next.routine.name : SPORT_WORDS[next.sport!].da} er ${onDay(d, next.day)}.`) : '';
    const easier = gone >= AWAY_DAYS ? L(' The weights start a bit lower, and they come back fast.', ' Vægtene starter lidt lavere, og de kommer hurtigt igen.') : '';
    // somebody who weighs in every morning was never gone: it is only the training
    const here = [...t.weights.keys(), ...foodByDay(d.records, d.dayStart).keys()].some((x) => diffDays(today, x) <= 3), hi = here ? '' : L('Good to see you. ', 'Godt at se dig. ');
    add(`away:${lastDay}`, L(`${hi}There is no training in your log for ${gone} days.${up}${easier} Are you in, or should the week look different for now?`, `${hi}Der er ingen træning i din log i ${gone} dage.${up}${easier} Er du med, eller skal ugen se anderledes ud lige nu?`));
  }

  // ── something in their calendar at the time they train ──
  const clash = open || paused || !env.events ? undefined : clashes(d.records, env.events, env, 3).find((c) => c.step && c.item.routine && can([c.step]));
  if (clash) {
    const { step: way, name, day, event } = clash, when = way!.change === 'train_at' ? L(`Should I move training to ${way!.to} that day?`, `Skal jeg flytte træningen til kl. ${way!.to} den dag?`) : L(`Should I move it to ${onDay(d, way!.to).replace(/^on /u, '')}?`, `Skal jeg flytte det til ${onDay(d, way!.to).replace(/^på /u, '')}?`);
    const line = (what: [string, string]) => { const x = L(`${onDay(d, day)} you have ${what[0]} at ${event.start.slice(0, 10) === day ? event.start.slice(11) : clash.from.slice(11)}, when you usually do ${name}. ${when}`, `${onDay(d, day)} har du ${what[1]} kl. ${event.start.slice(0, 10) === day ? event.start.slice(11) : clash.from.slice(11)}, hvor du plejer at lave ${name}. ${when}`); return x[0].toUpperCase() + x.slice(1); };
    const title = event.title.replace(/\s+/gu, ' ').trim().slice(0, 60);
    out.push({ id: `clash:${day}:${event.id}`, text: line(title ? [`“${title}”`, `“${title}”`] : ['something', 'noget']), told: line(['something in your calendar', 'noget i kalenderen']), steps: [way!] });
  }

  // ── planned, and nothing logged for it ──
  const lost = paused || quiet.has('consistency') || gone >= 10 ? [] : notLogged(d.records, today, 3), madeOn = plan && [dayKeyAt(plan.createdAt, plan.tz, d.dayStart), ...(plan.earlier?.length ? [addDays(plan.earlier.at(-1)!.until, 1)] : [])].sort().at(-1);
  const toldOf = (i: { day: string; routine?: { name: string } }) => said.some((m) => m.day >= i.day && DIDNT.test(m.text) && (` ${fold(m.text)} `.includes(` ${fold(i.routine!.name)} `) || (m.day === i.day && GYM.test(m.text))));
  // the day the week was made: made in the evening, its own workout was never on
  const missed = lost.find((i) => i.routine && i.from !== 'rotation' && i.day !== madeOn && !toldOf(i));
  if (missed && !open) {
    const again = whichOne(d.records, { today, routineId: baseId(missed.routine!) }), until = again && again.day > today ? again.day : addDays(today, 5), late = d.real >= 20;
    const days = Array.from({ length: 5 }, (_, i) => addDays(today, i + (late ? 1 : 0))).filter((x) => x < until && free(x)), sports = (x: string) => dayPlan(d.records, x, today).items.length;
    const to = [...days].sort((a, b) => sports(a) - sports(b) || byText(a, b))[0], name = missed.routine!.name, steps = to ? [step('move', { routine: name, to, when: missed.day })] : [];
    if (to && can(steps)) add(`missed:${missed.day}:${missed.key}`, L(`Nothing is logged for ${name} ${onDay(d, missed.day)}. Should I move it to ${onDay(d, to).replace(/^on /u, '')}?`, `Der er ikke logget noget for ${name} ${onDay(d, missed.day)}. Skal jeg flytte det til ${onDay(d, to).replace(/^på /u, '')}?`), steps);
    else add(`missed:${missed.day}:${missed.key}`, L(`Nothing is logged for ${name} ${onDay(d, missed.day)}. Did you do it? Then tell me what you lifted.`, `Der er ikke logget noget for ${name} ${onDay(d, missed.day)}. Fik du det lavet? Så sig, hvad du løftede.`));
  }

  // ── a change made for a reason, some weeks ago ──
  const about: Partial<Record<Trial['aim'], string>> = { weight: 'weight', protein: 'food', sleep: 'sleep', done: 'consistency' };
  if (!paused) for (const v of verdicts(t, env)) if (!quiet.has(about[v.set.aim] as 'weight')) out.push({ id: v.id, text: v.text, trial: { id: v.id.slice(7), set: v.set }, ...(v.steps && can(v.steps) ? { steps: v.steps } : {}) });
  // ── something in their own log they may not have seen ──
  if (!paused) { const p = patternNotice(t, env); if (p && can(p.steps)) add(p.id, p.text, p.steps); const w = firstWord(t, env); if (w) add(w.id, w.text); }
  // and what is being tried right now is left alone until then
  const tried = trying(d.records, today), onTrial = (exerciseId?: string) => !!exerciseId && tried.some((x) => x.aim === 'stronger' && x.exerciseId === exerciseId);

  // ── the week that is over, or as good as ──
  const from = reviewDue(t);
  if (from && !quiet.has('consistency')) {
    const w = week(t, from), p = planned(t, from), n = w.workouts.length + w.practices.length, best = recordsBetween(t, from, weekEnd(from)).length, top = priorities(t, from)[0];
    if (n && top) {
      const kept = d.records.flatMap((r) => (r.kind === 'memory' && r.focus?.week === from && didItHappen(t, r.focus).outcome === 'yes' ? [r.focus] : []))[0], this_ = today <= weekEnd(from);
      const head = p?.planned ? L(`${p.done} of ${p.planned} planned sessions ${this_ ? 'this' : 'last'} week`, `${p.done} af ${p.planned} planlagte pas ${this_ ? 'i denne' : 'i sidste'} uge`) : L(`${n} ${n === 1 ? 'session' : 'sessions'} ${this_ ? 'this' : 'last'} week`, `${n} pas ${this_ ? 'i denne' : 'i sidste'} uge`);
      const more = best ? L(` and ${best} new ${best === 1 ? 'best' : 'bests'}`, ` og ${best} ${best === 1 ? 'ny rekord' : 'nye rekorder'}`) : '', line = focusLine(t, top.focus, say);
      const steps = [step('promise', { ...promiseWords(top.focus, title), when: this_ ? addDays(today, 7) : today })];
      add(`week:${from}`, `${head}${more}.${kept ? L(' You kept your promise too.', ' Du holdt også dit løfte.') : ''} ${L(`One thing for ${this_ ? 'next' : 'this'} week: ${line[0].toLowerCase()}${line.slice(1)}. Should I hold you to it?`, `Én ting til ${this_ ? 'næste' : 'denne'} uge: ${line[0].toLowerCase()}${line.slice(1)}. Skal jeg holde dig op på det?`)}`, can(steps) ? steps : undefined);
    }
  }

  // ── a practice without a word about it ──
  const sport = lost.find((i) => i.sport && i.day === addDays(today, -1));
  if (sport) add(`sport:${sport.day}:${sport.sport}`, L(`How was ${inText(d, sport)} yesterday? It isn't logged yet.`, `Hvordan gik det til ${inText(d, sport)} i går? Det er ikke logget endnu.`));

  // ── new here, and the first talk stopped halfway ──
  const talk = toAsk(d.records, met), ask = nextQuestion(d.records, met, env.lang);
  if (ask) out.push({ id: `start:${ask.topic}`, text: `${talk?.going ? L('We got this far.', 'Vi nåede hertil.') : L('One more thing I’d like to know.', 'Der er én ting mere, jeg gerne vil vide.')} ${ask.text}`, ask: ask.topic });
  else if (talk && !talk.week && !ask && met?.said) add('start:week', L('Your first week isn’t in yet. Here it is, made from what you told me.', 'Din første uge er ikke lagt ind endnu. Her er den, lavet ud fra det, du har fortalt mig.'), firstWeek(d.records, met, env.lang, today));
  else if (talk && !talk.week && !ask) add('start:week', L('Your first week isn’t made yet. Should I make it from what you’ve told me?', 'Din første uge er ikke lavet endnu. Skal jeg lave den ud fra det, du har fortalt mig?'));

  // ── nothing to steer by ──
  if (!goalCards(t, { all: true }).length && (t.workouts.length >= 5 || d.foods.length >= 30)) add('goal', L('What are you training for right now: stronger, leaner, or a date you want to be ready for? Then I can steer your weeks by it.', 'Hvad træner du efter lige nu: stærkere, lettere eller en dato, du vil være klar til? Så kan jeg styre dine uger efter det.'));

  // ── a workout that keeps landing on another day ──
  if (weekly && !paused) for (const [wd, id] of Object.entries(weekly.weekly)) {
    if (!id || Object.values(weekly.weekly).filter((x) => x === id).length > 1) continue;
    const three = t.workouts.filter((w) => w.routineId && baseIdOf(d, w.routineId) === id && diffDays(today, w.day) <= 35).slice(-3), on = three.length === 3 ? weekdayOf(three[0].day) : -1;
    if (on < 0 || on === Number(wd) || weekly.weekly[on] || !three.every((w) => weekdayOf(w.day) === on && weekOn(weekly, w.day).weekly[Number(wd)] === id)) continue;
    const name = d.records.find((r) => r.id === id && r.kind === 'routine') as { name: string } | undefined, steps = name ? [step('move', { routine: name.name, to: EN_DAY[on], when: 'every week', why: L('done: it kept landing on that day', 'done: den landede alligevel på den dag') })] : [];
    if (name && can(steps)) add(`habit:${id}:${on}`, L(`${name.name} has landed on a ${WEEKDAYS.en[on].slice(0, -1)} three times in a row. Should I make that its day?`, `${name.name} er endt på en ${WEEKDAYS.da[on].slice(0, -1)} tre gange i træk. Skal jeg gøre det til dens dag?`), steps);
  }

  // ── the weight goes down, and the big lifts with it ──
  const big = quiet.has('weight') ? undefined : onTheWayDown(t);
  // (not when it was just said with the new calories)
  if (big?.falling.length && !trials(d.records).some((x) => x.trial.aim === 'weight' && x.trial.outcome && diffDays(today, x.trial.outcome.day) < 28)) {
    const rate = `${num(d, Math.abs(d.unit === 'lb' ? big.perWeek / 0.45359237 : big.perWeek), 1)} ${d.unit}`;
    add(`muscle:${big.falling.join('-')}`, L(`You're losing ${rate} a week, and ${fellWords(d.records, big.falling, 'en')} have gone down with it. That can be muscle going too. Want to go through what to change?`, `Du taber ${rate} om ugen, og ${fellWords(d.records, big.falling, 'da')} er gået ned med. Det kan også være muskler, der ryger. Skal vi se på, hvad vi ændrer?`));
  }

  // ── goals that need a word ──
  for (const g of goals) {
    if (g.kind === 'weekly' || g.kind === 'words' || g.target === undefined || (g.kind === 'weight' && (quiet.has('weight') || (g.pace === 'behind' && tried.some((x) => x.aim === 'weight')))) || onTrial(g.exerciseId)) continue;
    const id = `pace:${g.id}:${g.pace}`, by = g.by ? L(` by ${shortDate(d, g.by)}`, ` inden ${shortDate(d, g.by)}`) : '', now = g.now !== undefined ? at(g, g.now) : '';
    if (g.pace === 'ready') add(id, L(`Your last sets say ${aim(g)} is in you. Go for it next time?`, `Dine sidste sæt siger, at du har ${aim(g)} i dig. Går du efter det næste gang?`));
    else if (g.pace === 'datePassed') add(id, L(`The date for ${aim(g)} has passed${now ? `, and you are at ${now}` : ''}. A new date, or a new goal?`, `Datoen for ${aim(g)} er passeret${now ? `, og du er på ${now}` : ''}. En ny dato eller et nyt mål?`));
    else if (g.pace === 'behind' && now && g.neededPerWeek !== undefined && g.perWeek !== undefined) {
      const a = (v: number) => `${num(d, Math.abs(g.unit === 'kg' && d.unit === 'lb' ? v / 0.45359237 : v), 1)} ${g.unit === 'kg' ? d.unit : g.unit}`, wrong = Math.sign(g.perWeek) !== Math.sign(g.neededPerWeek) || Math.abs(g.perWeek) < 0.05;
      add(id, L(`${aim(g)}${by} takes ${a(g.neededPerWeek)} a week from here, and lately ${wrong ? 'it stands still' : `it is ${a(g.perWeek)}`}. Want to go through what to change?`, `${aim(g)}${by} kræver ${a(g.neededPerWeek)} om ugen herfra, og på det sidste ${wrong ? 'står det stille' : `er det ${a(g.perWeek)}`}. Skal vi se på, hvad vi ændrer?`));
    } else if (g.exerciseId && (g.pace === 'stuck' || g.pace === 'down')) add(id, L(`${lift(g.exerciseId)} ${g.pace === 'down' ? 'has gone down lately' : 'stands still'}, and you want ${at(g, g.target)}${by}. Want to find out why?`, `${lift(g.exerciseId)} ${g.pace === 'down' ? 'er gået ned på det sidste' : 'står stille'}, og du vil have ${at(g, g.target)}${by}. Skal vi finde ud af hvorfor?`));
  }

  // ── legs in the way of the sport ──
  if (weekly && !paused) for (const [wd, id] of Object.entries(weekly.weekly)) {
    const r = d.records.find((x) => x.id === id && x.kind === 'routine'), n = Number(wd);
    if (r?.kind !== 'routine' || r.items.reduce((s, i) => s + (LEGS.includes(exerciseInfo(i.exerciseId, d.records).muscles[0]) ? i.workingSets ?? 3 : 0), 0) < 6) continue;
    const hard = (x: number) => (weekly.activities[x % 7] ?? []).find((a) => LEG_SPORTS.has(a)), same = hard(n), before = hard(n + 1), clash = same ?? before;
    const to = clash && [1, 2, 3, 4, 5, 6].map((k) => (n + k) % 7).filter((x) => !weekly.weekly[x] && !hard(x) && !hard(x + 1)).sort((a, b) => gap(a, n) - gap(b, n))[0];
    if (!clash || to === undefined) continue;
    const steps = [step('move', { routine: r.name, to: EN_DAY[to], when: 'every week', why: L(`feel: fresh legs for ${r.name} and ${sportText(clash, 'en')}`, `feel: friske ben til ${r.name} og ${sportText(clash, 'da')}`) })];
    if (can(steps)) add(`legs:${r.id}:${wd}`, L(`${r.name} is on ${WEEKDAYS.en[n]}, ${same ? 'the same day as' : 'the day before'} ${sportText(clash, 'en')}. ${WEEKDAYS.en[to]} are free, so your legs would be fresh for both. Should I move it there for good?`, `${r.name} ligger om ${WEEKDAYS.da[n].slice(0, -1)}en, ${same ? 'samme dag som' : 'dagen før'} ${sportText(clash, 'da')}. ${WEEKDAYS.da[to][0].toUpperCase()}${WEEKDAYS.da[to].slice(1, -1)}en er fri, så benene er friske til begge dele. Skal jeg flytte det dertil fast?`), steps);
  }

  // ── a lift that stands still ──
  const inPlan = new Set(d.records.flatMap((r) => (r.kind === 'routine' && !r.oneOff ? r.items.map((i) => i.exerciseId) : [])));
  const stuck = strength(t).lifts.find((l) => l.status.trend === 'stuck' && !byGoal.has(l.exerciseId) && !onTrial(l.exerciseId) && inPlan.has(l.exerciseId) && l.status.best && diffDays(today, l.status.sessions.at(-1)!.day) < 14);
  if (stuck) {
    const best = liftStatus(t, stuck.exerciseId).best!, since = liftSessions(t, stuck.exerciseId).find((x) => x.best?.kg === best.best!.kg && x.best?.reps === best.best!.reps) ?? best, weeks = Math.floor(diffDays(today, since.day) / 7), now = nextTarget(t, stuck.exerciseId), set = now.sets[0], top = setWords(t.info(stuck.exerciseId), best.best, { ...say, far: 'km' }), name = lift(stuck.exerciseId);
    const still = weeks >= 3 ? L(`${name} has stood still for ${weeks} weeks at ${top}.`, `${name} har stået stille på ${top} i ${weeks} uger.`) : L(`${name} stands still at ${top}.`, `${name} står stille på ${top}.`);
    if (now.kind === 'push' && set.kg && set.reps) add(`stuck:${stuck.exerciseId}:${best.best!.kg ?? ''}x${best.best!.reps ?? ''}`, `${still} ${L(`Next time I'm putting you on ${kilos(d, set.kg)} ${d.unit} for ${set.reps}: a step heavier, fewer reps.`, `Næste gang sætter jeg dig på ${kilos(d, set.kg)} ${d.unit} til ${set.reps}: et trin tungere, færre gentagelser.`)}`);
    else add(`stuck:${stuck.exerciseId}:${best.best!.kg ?? ''}x${best.best!.reps ?? ''}`, `${still} ${L('Want to find out why?', 'Skal vi finde ud af hvorfor?')}`);
  }

  // ── what the week leaves out ──
  // someone in their first weeks has other things to get right
  const none = weekly && !paused && t.workouts.length >= 8 && Object.values(weekly.weekly).filter(Boolean).length > 1 ? planCheck(d.records).none.filter((m) => m !== 'core') : [], muscle = (m: string) => muscleName(m as Muscle, env.lang).toLowerCase();
  if (none.length === 1) {
    const x = addFor(d.records, none[0]), steps = x ? [step('add', { routine: x.routine.name, exercise: title(x.exerciseId), when: 'every time', why: L(`stronger: nothing for ${muscle(none[0])} in the week`, `stronger: intet til ${muscle(none[0])} i ugen`) })] : [];
    if (x && can(steps)) add(`gap:${none[0]}`, L(`Your week has nothing for ${muscle(none[0])}. Should I add ${lift(x.exerciseId)} to ${x.routine.name}?`, `Din uge har ikke noget til ${muscle(none[0])}. Skal jeg lægge ${lift(x.exerciseId)} ind i ${x.routine.name}?`), steps);
  } else if (none.length) {
    const two = none.slice(0, 3).map(muscle), list = `${two.slice(0, -1).join(', ')} ${L('or', 'eller')} ${two.at(-1)}`;
    add(`gap:${none.join('-')}`, L(`Your week has nothing for ${list}. Is that on purpose?`, `Din uge har ikke noget til ${list}. Er det med vilje?`));
  }

  // ── protein, from the days that hold all of it ──
  if (d.goal && !quiet.has('food') && !tried.some((x) => x.aim === 'protein')) {
    const by = foodByDay(d.records, d.dayStart), days = Array.from({ length: 5 }, (_, i) => by.get(addDays(today, -1 - i))).filter((x) => x !== undefined), had = average(days, 'protein');
    if (had?.basis === 'complete' && had.days >= 3 && had.value < d.goal * 0.85) {
      const since = addDays(today, -45), seen = new Map<string, { n: number; p: number; says: string; kcal: number }>();
      for (const f of d.foods) if (f.day > since && (f.food.nutrients.protein ?? 0) >= 12) { const k = loggedName(f.food, env.lang), was = seen.get(k); seen.set(k, { n: (was?.n ?? 0) + 1, p: f.food.nutrients.protein!, kcal: f.food.nutrients.kcal ?? 0, says: `${amountLabel(f.food, env.lang)} ${k}` }); }
      const idea = [...seen.values()].filter((x) => x.n >= 3 && x.kcal).sort((a, b) => b.p / b.kcal - a.p / a.kcal)[0];
      add(`protein:${t.weekOf(today)}`, L(`Your protein has been about ${num(d, had.value)} g a day lately, and you aim for ${num(d, d.goal)}.${idea ? ` One more ${idea.says} a day is ${num(d, idea.p)} g of it.` : ' Want an idea for how to close it?'}`, `Dit protein har ligget på omkring ${num(d, had.value)} g om dagen på det sidste, og du går efter ${num(d, d.goal)}.${idea ? ` En ekstra ${idea.says} om dagen giver ${num(d, idea.p)} g af det.` : ' Vil du have en idé til at nå det?'}`));
    }
  }

  // ── a weight goal without the scale ──
  const heavy = goals.find((g) => g.kind === 'weight' && g.pace !== 'reached' && g.target !== undefined);
  if (heavy && !quiet.has('weight')) {
    const last = t.weight?.day, ago = last ? diffDays(today, last) : undefined;
    if (ago === undefined) add(`scale:${heavy.id}`, L(`You want to weigh ${aim(heavy)}, and I don't know where you start. What do you weigh?`, `Du vil veje ${aim(heavy)}, og jeg ved ikke, hvor du starter. Hvad vejer du?`));
    else if (ago >= 8) add(`scale:${last}`, L(`You last weighed in ${ago} days ago, so I can't see how ${aim(heavy)} is going. What does the scale say?`, `Du vejede dig sidst for ${ago} dage siden, så jeg kan ikke se, hvordan det går med ${aim(heavy)}. Hvad siger vægten?`));
  }

  // ── something that hurt a month ago ──
  for (const r of d.records) if (r.kind === 'memory' && r.topic === 'health' && !r.validUntil && HURT.test(r.text)) {
    const ago = diffDays(today, dayKeyAt(r.lastSeen, env.tz, d.dayStart));
    if (ago >= 28 && ago < 200) { add(`hurt:${r.id}`, L(`A while ago you told me: “${r.text.replace(/[.\s]+$/u, '')}”. How is that now?`, `For et stykke tid siden fortalte du mig: “${r.text.replace(/[.\s]+$/u, '')}”. Hvordan er det nu?`)); break; }
  }
  return out;
}
const HURT = /(?<!\p{L})(?:hurts?|pain\w*|sore|sprain\w*|strain\w*|tweak\w*|injur\w*|ondt|smerter?|skade\w*|forstuv\w*|øm\w*)(?!\p{L})/iu;
const gap = (a: number, b: number) => Math.min((a - b + 7) % 7, (b - a + 7) % 7);
const baseIdOf = (d: Day, id: string) => { const r = d.records.find((x) => x.id === id); return r?.kind === 'routine' ? baseId(r) : id; };
/** The weekly review's one thing, in the words the promise step reads (promise.ts). */
const promiseWords = (f: { kind: string; target: number; exerciseId?: string; muscle?: string }, title: (id: string) => string): Pick<PlanStep, 'exercise' | 'to'> => ({
  sessions: { exercise: 'sessions', to: String(f.target) }, keep: { exercise: 'sessions', to: String(f.target) }, finishSets: { exercise: 'finish my sets', to: '' }, protein: { exercise: 'protein', to: String(f.target) }, logFood: { exercise: 'log food', to: String(f.target) },
  muscle: { exercise: `${f.muscle ?? ''} sets`, to: String(f.target) }, beat: { exercise: f.exerciseId ? `beat ${title(f.exerciseId)}` : '', to: '' },
}[f.kind] ?? { exercise: '', to: '' });
