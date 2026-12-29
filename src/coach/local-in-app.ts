/**
 * "That's it, I'm done", "my usual breakfast", "that's all I ate today": things the Coach does with `do_in_app` (in-app.ts),
 * read on the phone when the whole message says exactly that. The same change with the same Undo, at once instead of after
 * the 16 to 18 seconds the AI took over them (24 Dec, twelve lived weeks). Anything beyond those words goes to the Coach.
 */
import { settingsIn } from '../engine/log';
import type { FoodLog } from '../engine/model';
import type { Quantity } from '../engine/parse/food';
import { NUMBER_WORDS } from '../engine/parse/words';
import { addDays } from '../engine/time';
import { exerciseInfo, exerciseName } from '../engine/training';
import { fmtNum } from '../engine/units';
import { after } from '../engine/week';
import { dayWord } from '../engine/week-words';
import { openDrafts, setsOf } from '../engine/workout';
import { foodAnywhere } from '../food/sure';
import { dayFood } from '../food/totals';
import { recordsBetween } from '../progress/lifts';
import { readTraining } from '../progress/read';
import { bestText } from '../progress/words';
import { planStamp, planSteps } from './change-plan';
import type { ModelReply } from './coach';
import type { Slot } from '../home/usual';
import { nextReminder } from './in-app';
import { loggedAlready, usualOf } from './in-app-food';
import { dayInDoubt, localYesNo, say, type LocalContext } from './local-log';
import { currentSlot } from './own-log';
import { anotherOne } from './short-answer';
import type { PlanStep } from './plan-words';

const phrase = (body: string) => new RegExp(`^(?:(?:ok|okay|alright|hey|coach|så|and|og|yeah|yep|please)[\\s,]+)*(?:${body})(?:[\\s,]+(?:now|nu|today|for today|i dag|for i dag|please|tak|thanks|coach))*[\\s.!]*$`, 'iu');
const MEAL = '(breakfast|lunch|dinner|snack|morgenmad|frokost|aftensmad|mellemmåltid)';
const OVER = "(?:(?:i[’' ]?m|i am|we[’' ]?re|that[’' ]?s me|jeg er|er jeg|er) (?:all )?(?:done|finished|færdig)|that[’' ]?s me(?= for))(?: (?:training|working out|with (?:the |my )?(?:workout|training)|med (?:træningen|at træne|passet)))?";
const THATS = "that[’' ]?s (?:it|all)|thats? (?:it|all)|det var det";
const FINISH = phrase(`(?:${THATS})[\\s,]+(?:${OVER})|${OVER}|(?:finish|end|afslut|stop) (?:my |the |min )?(?:workout|session|training|træning|træningen|passet)|(?:done|finished|færdig) (?:(?:with |med )?(?:the |my |min )?(?:workout|session|training|træning|træningen|passet)|working out|(?:med )?at træne)|(?:workout|session|training|træningen er|passet er|træning) (?:is )?(?:done|finished|over|færdig|slut)`);
/** "60 for 8. that's me done for today": the day in the gym is over, whatever else the line says. On its own "I'm done" can be the set. */
const DAY_OVER = new RegExp(`(?<!\\p{L})(?:${OVER}|${THATS})(?: (?:me|for me|for mig))?(?: with (?:the |my )?(?:workout|session|training))?[\\s,]+(?:for today|for the day|today|for i dag|i dag)(?!\\p{L})`, 'iu');
export const doneForToday = (text: string): string | undefined => (DAY_OVER.test(text) ? text.replace(DAY_OVER, ' ') : undefined);
/** "finished the workout", and not the set he is on. */
export const workoutOver = (text: string): boolean => FINISH.test(text.trim()) && /workout|working out|session|træn|pass/iu.test(text);
const CANCEL = phrase("(?:(?:i )?(?:want to|wanna|need to)|(?:jeg vil(?: gerne)?)|let[’' ]?s|lad os)?\\s*(?:cancel|discard|scrap|throw away|delete|annull?er|aflys|slet|drop|smid)e? (?:the |my |this |min |mit |den her |det her )?(?:whole |hele )?(?:workout|session|training|træning|træningen|pas|passet)(?: (?:away|væk|ud))?");
/** The same thing once more, after a food or a glass of water. After a set it is quick-sets.ts that reads it. */
const SAME = phrase("(?:the |det )?(?:same|samme)(?: (?:thing|one|ting))?(?: (?:again|igen))?|again|igen|(?:en|én) (?:til|gang til)"), same = (text: string) => SAME.test(text) || anotherOne(text);
const USUAL = phrase(`(?:(?:i )?(?:had|ate|got|having|log|add)|(?:jeg )?(?:fik|spiste|har (?:lige )?(?:spist|fået))|log)?\\s*(?:my |the |min |mit |det |den )?(?:usual|normal|sædvanlige?|normale)(?: (?:for|til))? ${MEAL}|(?:the usual|det sædvanlige) (?:for|til) ${MEAL}`);
const AGAIN = phrase(`(?:(?:i )?(?:had|ate|log)|(?:jeg )?(?:fik|spiste|har (?:lige )?(?:spist|fået))|log)?\\s*(?:the |my |den )?(?:same|samme) ${MEAL} (?:as|som) (?:yesterday|i går)|(?:the same|same|det samme) (?:for|til) ${MEAL} (?:as|som) (?:yesterday|i går)|(?:the same|same|det samme) (?:as|som) (?:yesterday|i går) (?:for|til) ${MEAL}`);
const EATEN = phrase("(?:that[’' ]?s|that is|det var|det er) (?:all|alt|everything)(?: the food)?(?: (?:that )?(?:i|jeg)(?:[’']?(?:ve|ll)| have| had| har)? ?(?:ate|eaten|eating|eat|had|spiste|spist|spiser))|(?:i[’' ]?m|i am|jeg er) (?:done|finished|færdig) (?:eating|with food|med at spise)|(?:close|luk) (?:the day|dagen)");
const REST = phrase('skip (?:the |my )?rest|(?:spring|skip) pausen(?: over)?');
const NEXT = phrase("(?:what[’' ]?s |hvad er )?(?:the |my |den )?(?:next|næste) (?:exercise|one|lift|øvelse)(?: up)?[?]?");
// "at 5" alone could be the morning: the Coach reads that one
const TIME = '(?:at |(?:kl\\.?|klokken) ?)?(\\d{1,2}[:.][0-5]\\d(?: ?[ap]m)?|\\d{1,2} ?[ap]m|1[2-9]|2[0-3])', TO_TRAIN = '(?:to |about |om at |om |på at )(?:train|training|work ?out|lift|go to the gym|træne|træning|styrketræne)';
const REMIND = phrase(`(?:(?:can|could|will) you |(?:kan|vil) du )?(?:remind me|mind mig|mind(?:e)? mig)(?: ${TIME})? ${TO_TRAIN}(?: ${TIME})?[?]?`);
const NO_REMIND = phrase('(?:no (?:more )?reminders?|ingen (?:flere )?påmindelser?|stop reminding me|(?:please )?(?:don[’\']?t|do not) remind me(?: any ?more)?|stop med at minde mig|mind mig ikke(?: mere)?)(?: (?:to |about |om at |om |på )(?:train|training|work ?out|træne|træning))?(?: any ?more| mere)?');

const EN: Record<string, string> = { morgenmad: 'breakfast', frokost: 'lunch', aftensmad: 'dinner', mellemmåltid: 'snack' };
const mealIn = (m: RegExpExecArray | null) => { const w = m?.slice(1).find(Boolean)?.toLowerCase(); return w && (EN[w] ?? w); };

/** "Cancel the workout": at once when nothing is ticked, asked first when sets would go with it. Never without an Undo. */
export function localCancel(c: LocalContext, text: string): ModelReply | undefined {
  if (text.length > 80 || !CANCEL.test(text)) return;
  const records = c.e.allRecords(), open = openDrafts(records)[0];
  if (!open) return c.noKey ? say(c, 'No workout is running.', 'Der er ingen træning i gang.') : undefined;
  return throwAway(c, open.id, open.name);
}
function throwAway(c: LocalContext, id: string, name: string, ask = false): ModelReply | undefined {
  const records = c.e.allRecords(), done = setsOf(records, id).flatMap((g) => g.sets).filter((s) => s.done).length;
  const steps: PlanStep[] = [{ change: 'discard', routine: '', exercise: '', to: '', when: c.today }], made = planSteps(records, steps, { today: c.today, now: c.now, tz: c.tz, lang: c.lang });
  if (!('ops' in made)) return;
  const act = { name: 'change_plan' as const, steps, stamp: planStamp(records, made.ops) };
  if (!done && !ask) return say(c, 'Cancelled.', 'Annulleret.', [{ how: 'do', ...act }]);
  return done ? say(c, `${done === 1 ? '1 set is' : `${done} sets are`} done in ${name}. Shall I throw ${done === 1 ? 'it' : 'them'} away with the workout? To keep ${done === 1 ? 'it' : 'them'}, say “finish the workout”.`,
    `${done} sæt er taget i ${name}. Skal jeg smide ${done === 1 ? 'det' : 'dem'} væk sammen med træningen? Vil du beholde ${done === 1 ? 'det' : 'dem'}, så sig “afslut træningen”.`, [{ how: 'offer', ...act }])
    : say(c, `Nothing is ticked in ${name}. Shall I throw the workout away?`, `Der er ikke krydset noget af i ${name}. Skal jeg smide træningen væk?`, [{ how: 'offer', ...act }]);
}

/** "Same again" while the phone's own "Again?" stands there is a yes to it, and right after a food or a glass of water in the
 *  middle of a workout it is about that: before quick-sets.ts reads it as the next set. */
export function localSame(c: LocalContext, text: string): ModelReply | undefined {
  if (!same(text)) return;
  const offer = c.talk.pending.length === 1 ? c.talk.pending[0].proposal.name : undefined;
  if (offer === 'log_foods' || offer === 'log_water') return localYesNo(c, 'yes');
  const records = c.e.allRecords(), open = openDrafts(records)[0], last = c.e.actions().find((a) => a.id === c.talk.lastActions?.at(-1) && !a.undoneBy);
  // a set ticked on the screen since: that is the last thing
  if (!open || !last || setsOf(records, open.id).some((g) => g.sets.some((s) => s.done && s.done.at > last.at))) return;
  const again = localAgain(c, text, [' If you mean the set, say “same set”.', ' Mener du sættet, så sig “samme sæt”.']);
  return again?.actions.length ? again : undefined;
}

/** "Same again" after a food or a drink: asked with the thing itself on the button, since it is as often about something else. */
export function localAgain(c: LocalContext, text: string, set?: [string, string]): ModelReply | undefined {
  if (!same(text)) return;
  const records = c.e.allRecords(), actions = c.e.actions().filter((a) => c.talk.lastActions?.includes(a.id) && !a.undoneBy);
  const made = actions.flatMap((a) => a.changes.filter((x) => !x.before).flatMap((x) => records.find((r) => r.id === x.id && !r.deleted) ?? []));
  const foods = made.filter((r): r is FoodLog => r.kind === 'food'), drunk = made.flatMap((r) => (r.kind === 'water' ? [r.ml] : []))[0];
  // "another one" after "2 eggs" or "2 glasses of water" is one of them
  const one = anotherOne(text), glasses = one ? /^(?:i (?:had|drank) |jeg (?:fik|drak) )?(\d|two|three|four|to|tre|fire) (?:glass|bottle|cup|glas|flaske|kop)/iu.exec(c.talk.convo.filter((x) => x.role === 'person').at(-1)?.text.trim() ?? '')?.[1].toLowerCase() : undefined;
  const water = drunk && glasses ? Math.round(drunk / (NUMBER_WORDS[glasses] ?? Number(glasses))) : drunk;
  const items = foods.flatMap((r) => {
    const { unit, amount, label } = r.portion, food = r.foodRef ? foodAnywhere(r.foodRef, records, c.now) : undefined, portion = food?.portions.find((p) => (p.labelDa ?? p.label) === label);
    const qty: Quantity | undefined = unit === 'g' || unit === 'ml' ? { amount, unit } : portion ? { amount: one && foods.length === 1 && Number.isInteger(amount) ? 1 : amount, unit: 'portion', portionId: portion.id } : r.grams ? { amount: r.grams, unit: 'g' } : undefined;
    return food && qty ? [{ foodId: food.id, qty, ...(r.estimated ? { estimated: true as const } : {}) }] : [];
  });
  if (items.length && items.length === foods.length) return say(c, `Shall I log the same food once more?${set?.[0] ?? ''}`, `Skal jeg logge den samme mad en gang til?${set?.[1] ?? ''}`, [{ how: 'offer', name: 'log_foods', items, day: c.today }]);
  if (water) return say(c, `Shall I log another ${fmtNum(water, 'en')} ml of water?${set?.[0] ?? ''}`, `Skal jeg logge ${fmtNum(water, 'da')} ml vand mere?${set?.[1] ?? ''}`, [{ how: 'offer', name: 'log_water', ml: water, day: c.today }]);
  return c.noKey ? say(c, 'The same as what? Say it with the numbers, like “92.5 for 6” or “200 g skyr”.', 'Det samme som hvad? Sig det med tallene, f.eks. “92,5 for 6” eller “200 g skyr”.') : undefined;
}

export function localInApp(c: LocalContext, text: string): ModelReply | undefined {
  if (text.length > 80 || dayInDoubt(c, text)) return;
  const records = c.e.allRecords(), open = openDrafts(records)[0], env = { today: c.today, now: c.now, tz: c.tz, lang: c.lang };
  const step = (change: string, thing = '', to = '', when = c.today): PlanStep => ({ change, routine: '', exercise: thing, to, when });
  /** nothing is said, and the Coach answers, when the app can't do it just like that */
  const act = (s: PlanStep, words: (then: ReturnType<typeof after>) => [string, string], how: 'do' | 'offer' = 'do'): ModelReply | undefined => {
    const made = planSteps(records, [s], env);
    return 'ops' in made ? say(c, ...words(after(records, made, c.today)), [{ how, name: 'change_plan', steps: [s], stamp: planStamp(records, made.ops) }]) : undefined;
  };
  // their protein, when it is known and a meal is still missing: the one thing to do after training
  const left = () => { const goal = settingsIn(records)?.targets?.protein, had = dayFood(records, c.today, settingsIn(records)?.dayStartHour ?? 0).sum.protein; return goal && had && goal - had >= 20 ? Math.round(goal - had) : undefined; };

  if (open && FINISH.test(text)) {
    const sets = setsOf(records, open.id).flatMap((g) => g.sets.filter((x) => x.type === 'working' && !x.skipped)), ticked = sets.filter((x) => x.done).length;
    // nothing ticked is no workout to be proud of: the Coach asks what happened
    if (!ticked) return c.noKey ? throwAway(c, open.id, open.name, true) : undefined;
    return act(step('finish'), (then) => {
      const t = readTraining(then, { now: c.now, tz: c.tz }), best = recordsBetween(t, c.today, c.today).filter((x) => x.workoutId === open.id).slice(0, 2), unit = settingsIn(records)?.units.weight ?? 'kg';
      const line = (da: boolean) => best.map((x) => `${exerciseName(exerciseInfo(x.exerciseId, records), da ? 'da' : 'en')} ${bestText(t, x, { lang: da ? 'da' : 'en', unit })}`).join(da ? ' og ' : ' and '), g = left();
      return [
        [ticked === sets.length ? 'Good work, every set done.' : `Good work, ${ticked} of ${sets.length} sets done.`, best.length ? `New best: ${line(false)}.` : '', g ? `You still have ${g} g protein to go today.` : ''].filter(Boolean).join(' '),
        [ticked === sets.length ? 'Godt gået, alle sæt er taget.' : `Godt gået, ${ticked} af ${sets.length} sæt er taget.`, best.length ? `Ny rekord: ${line(true)}.` : '', g ? `Du mangler stadig ${g} g protein i dag.` : ''].filter(Boolean).join(' '),
      ];
    });
  }
  if (open && REST.test(text)) return open.rest ? act(step('rest', '', 'skip'), () => ['Next set, go.', 'Næste sæt, kom så.']) : say(c, 'No rest is running. Go when you’re ready.', 'Der kører ingen pause. Gå i gang, når du er klar.');
  if (open && NEXT.test(text)) {
    const groups = setsOf(records, open.id), left = (g: (typeof groups)[number]) => g.sets.some((s) => !s.done && !s.skipped && !s.trimmed), at = currentSlot(records, open.id)?.slot.id;
    const then = groups.slice(groups.findIndex((g) => g.slot.id === at) + 1).find(left), name = (l: 'en' | 'da') => exerciseName(exerciseInfo(then!.slot.exerciseId, records), l), p = then?.sets.find((s) => !s.done && s.type === 'working')?.planned;
    const how = p?.reps ? `: ${p.kg ? `${fmtNum(p.kg, c.lang, 2)} kg × ` : ''}${p.reps}` : '';
    return then ? say(c, `Next is ${name('en')}${how}.`, `Næste er ${name('da')}${how}.`) : say(c, 'This is the last one.', 'Det her er den sidste.');
  }
  const remind = REMIND.exec(text), one = /\b(?:today|now|i dag|nu)\b/iu.test(text);
  if (remind && !one && !(remind[1] && remind[2])) return act(step('setting', 'trainAt', remind[1] ?? remind[2] ?? 'on'), (then) => {
    const first = nextReminder(then, env), line = (l: 'en' | 'da') => (first ? `${dayWord(first.at.slice(0, 10), c.today, l)}, ${first.title}` : '');
    if (first && c.mute) return ['Your phone doesn’t let Aven send notifications yet, so none can come until you turn them on. After that it comes on days with something planned.', 'Din telefon lader ikke Aven sende notifikationer endnu, så der kan først komme en, når du slår dem til. Derefter kommer den de dage, du har noget planlagt.'];
    return first ? [`Only on days with something planned. The first one: ${line('en')}.`, `Kun de dage, du har noget planlagt. Den første: ${line('da')}.`]
      : ['It comes on days with something planned, and nothing is yet. Shall we make your week?', 'Den kommer de dage, du har noget planlagt, og det er der ikke endnu. Skal vi lægge din uge?'];
  });
  if (NO_REMIND.test(text) && settingsIn(records)?.trainAt) return act(step('setting', 'trainAt'), () => ['No more reminders.', 'Ingen flere påmindelser.']);
  const usual = mealIn(USUAL.exec(text)), again = mealIn(AGAIN.exec(text));
  // tapped on Home a minute ago and now said as well: asked, not logged a second time
  const eat = (s: PlanStep, foods: FoodLog[], en: string, da: string) => (foods.length && loggedAlready(records, foods, c.today) ? act(s, () => ['That one is in your day already. Did you have it twice?', 'Den står der allerede i dag. Spiste du det to gange?'], 'offer') : act(s, () => [en, da]));
  const logged = records.filter((r): r is FoodLog => r.kind === 'food' && !r.deleted);
  if (usual) return eat(step('copy_food', `usual ${usual}`, c.today), usualOf(records, env)[usual as Slot]?.refs.flatMap((id) => logged.find((f) => f.id === id) ?? []) ?? [], 'Your usual.', 'Det sædvanlige.');
  if (again) return eat(step('copy_food', again, c.today, addDays(c.today, -1)), logged.filter((f) => f.day === addDays(c.today, -1) && f.meal === again), 'Same as yesterday.', 'Det samme som i går.');
  // with nothing logged it may be last night's day he means, just after midnight: the Coach asks
  if (EATEN.test(text) && logged.some((f) => f.day === c.today)) return act(step('day_eaten'), () => {
    const { sum } = dayFood(records, c.today, settingsIn(records)?.dayStartHour ?? 0), n = (v = 0) => fmtNum(Math.round(v), c.lang), both = `${n(sum.kcal)} kcal, ${n(sum.protein)} g protein`;
    return [`That makes ${both} today.`, `Det blev ${both} i dag.`];
  });
  return undefined;
}
