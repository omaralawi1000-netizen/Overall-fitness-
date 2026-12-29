/**
 * The Coach's hands for everything a person can do by hand in the app and that isn't the plan (docs/coach/IN-APP.md "In
 * the app"): the food log, the open workout and the ones that are over, goals, settings, saved foods, own exercises,
 * opening a page, how the app works. A second tool on the desk of change-plan.ts: plain text fields, tried on a copy of the
 * records, saved with the reply as one change with one Undo.
 */
import type { AnyRecord, MemoryCard } from '../engine/model';
import type { NewRecord, Op } from '../engine/plan';
import { quietId } from './check-in';
import { createExercise, deleteExercise, editExercise, MUSCLES } from '../engine/own-exercises';
import { settingsIn } from '../engine/log';
import { trainReminders, usualTrainAt } from '../engine/reminder';
import { copyRoutine } from '../engine/routines';
import { readSetting, SETTING_KEYS, SETTINGS, settingOps, setWeightStep, shown } from '../engine/settings';
import { exerciseInfo, exerciseName } from '../engine/training';
import { addDays, dayKeyAt, wallClock } from '../engine/time';
import { fmtNum } from '../engine/units';
import { after } from '../engine/week';
import { dayWord } from '../engine/week-words';
import { forgotten, openDrafts, sessionDay } from '../engine/workout';
import { savedItems } from '../food/items';
import { addGoal, changeGoal, endGoal, goalCards, goalProblem, goalView, newDay, type GoalInput } from '../progress/goals';
import { readTraining } from '../progress/read';
import { PAGES } from './app-guide';
import { goalStands } from './facts';
import { DAY_CHANGES, DAY_HELP, dayNote, dayStep } from './in-app-day';
import { FOOD_CHANGES, foodStep, spanIn, usualOf } from './in-app-food';
import { SLOTS } from '../home/usual';
import { restLine, setIn, WORKOUT_CHANGES, workoutStep } from './in-app-workout';
import type { ToolSpec } from './look-back';
import { dated, daysIn, type Env, findExercise, findRoutine, type PlanStep, type Tried } from './plan-words';
import { foodTargets } from './first-talk';
import { nextWeek, promiseStep } from './promise';
import { triedStep, tryStepOut } from './worked';

export const IN_APP_TOOL: ToolSpec = {
  name: 'do_in_app',
  description: [
    'Do something in the app for the person that is neither logging a new food, set, weight, water, sleep or sport (those are actions of your reply) nor the plan (change_plan). It answers READY with what it does, or why not. Several calls in one message become one change with one Undo. Never say that such a thing is done, or offer it, without a call that came back READY.',
    'when: the day it is about, today when empty: "yesterday", a weekday or YYYY-MM-DD (for the past the date is safest). change is one of (thing | to):',
    'FOOD',
    '- move_food: foods of that day (names, a meal such as "lunch", or all) | the meal, the day or both ("dinner yesterday"). copy_food: the same, copied; to empty = today. "Same breakfast as yesterday" is copy_food breakfast, when yesterday; "my usual breakfast" is copy_food "usual breakfast". Copied foods keep all their numbers, so use this and not log_food for something eaten before in the same amount.',
    '- remove_food: foods, a meal or all of a day. One entry of today by its id is delete_entry.',
    '- wrong_food: what is logged | the food it really was ("cooked rice"), the right amount ("200 g") or both. when a day, or "since 2026-12-05" or "every time" for all of them at once ("the rice I\'ve been logging was cooked, not dry"). One it doesn\'t know comes with its numbers: "naan 100 g = 290 kcal 9 protein".',
    '- day_eaten: "that\'s all I ate today" closes the day | empty, or "no" to open it again.',
    '- eat: a meal or snack for now | its foods, in grams where you can ("3 eggs, 50 g feta, 100 g rye bread"), "usual lunch", or a saved meal by its name; thing = a short name for it. When they ask what to eat (or are hungry, or want something sweet), come up with two to four, one call each, told: no: each becomes a button that logs it (they are not your one offer, and need no action), and the app counts it from its food list, so give no numbers of your own. Some they eat already and some of your own. What and how much is your judgement, like a good coach in the kitchen with them: the hour, what they had today, what is left and the meals still to come, how big their meals usually are, training, how hungry they sound, what they like and have at home. (2,000 kcal left at noon is the rest of a day, not a lunch.) Not right once it is counted? Call it again under the same name with other amounts, or to = "drop". told: yes when they pick one or say they ate it: that logs it.',
    '- save_meal: a name | a meal of that day ("breakfast"), or foods with amounts. log_saved: a saved meal, recipe or own food | how much ("2 servings", "300 g") and the meal.',
    '- recipe: the dish | "400 g minced beef, 100 g onion, 200 g pasta, serves 4" (cooked 900 g if weighed). One that isn\'t in the food list: "naan 120 g = 350 kcal 11 protein".',
    '- own_food: a name | the label: "per 100 g: kcal 380, protein 8, carbs 60, fat 12, fibre 5; bar 45 g". forget_saved: a saved meal, recipe or own food goes.',
    'WORKOUT',
    '- start: a workout for right now that is not in their plan ("just give me something", "a quick upper") | its exercises as in change_plan new: "lat pulldown 3x8-10, seated cable row 3x10, dumbbell curl 3x12". You choose them: what fits the day, the gear and what is rested, no more than the time they have. Weights come from their log. The word empty as thing = a blank one. Their own routine ("what do I do now?" at the gym, too) is started with start_workout.',
    '- finish: the open workout is done | the minutes if they said them. discard: it is thrown away. pause, resume. rest: | "skip", "+30", "-15", or a length to start one ("90", "2 min").',
    '- fix_set: a set already logged or ticked, of any day: "bench press set 2", "last squat set", "all rows sets" | what it was ("80x8", "82.5 kg", "7 reps", "not done", "delete", "add 80x8"). Not for logging a new one.',
    '- fix_workout: a workout by its name | "name Push B", "note shoulder felt fine", "55 minutes", "start 17:30", a date, "finished" (left open or thrown away by mistake), or "delete".',
    '- wrong_exercise: what is logged | the exercise it really was, or "remove". same_workout: a routine done as last time, logged for that day | minutes if known. not_trained: they didn\'t train that day.',
    '- exercise_note: an exercise | a note on it. when empty: it stands there in every workout ("seat 4, slow down"). when a day: how it went in that workout ("left shoulder felt tight"), shown the next time. Empty to takes it off. A fact about them goes in remember instead.',
    'GOALS',
    '- goal: their words, or the goal it is about | "weight 80 kg", "bench press 100 kg x 5", "pull-ups 12 reps", "plank 120 s", "4 lifting a week" (lifting, sport or any), "done", "drop", "plan: what you two agreed" or empty for words only. when = the date to reach it. It answers where they are now and the pace it takes: say it when that is not realistic. This is the way to save a goal, not remember.',
    '- food_targets: works out how much they should eat a day, calories and protein, and sets both | what for: lose, gain or keep | what they just told you about themselves ("82 kg, 181 cm, 22 years, male"; it is saved too, so no log_weight beside it). It says what is missing. Only protein: say so in what for ("gain, only protein"), and their weight is enough. A number they name themselves is set_target.',
    '- try: something you two agree to try that changes nothing in the app ("a shake after training", "in bed by 23"): the app looks in some weeks if it worked | what should come of it: "protein 160", "sleep 8 h", "weight down", "stronger bench press", "done Legs", "shorter Push", "feel" or their own words. when = the day to look (empty: two to three weeks). Only when they said yes to it. tried: something under TRYING, once they say how it went | "worked", "didn\'t" or "drop", and why in their words.',
    '- promise: something for this week or the next (when = "next week") that the app then counts: log food (to = days), sessions, protein (to = grams a day), finish my sets, sets for a muscle, beat an exercise. "I will log every day this week" is this, not remember.',
    DAY_HELP,
    'APP',
    `- setting: one of these | its value. trainAt is the reminder to train: the phone says it at that time, by itself, on days with something planned (an hour before a sport that comes earlier). "on" when they name no time: the app takes an hour before they usually start. Anything else to be reminded of is remind. ${SETTING_KEYS.filter((k) => k !== 'goalWeightKg' && k !== 'language').map((k) => `${k} (${SETTINGS[k].values})`).join('; ')}. Daily targets go with set_target; empty here takes a target away.`,
    '- quiet: food, weight, sleep or consistency: you bring that subject up no more by yourself, for someone who doesn\'t want it | empty, or "no" to end it.',
    '- new_exercise: the name of one the app lacks | "chest, triceps; dumbbell; reps" (muscles; gear; reps, time, distance, bodyweight or assisted). An own one that is there already gets what to says ("name Tyre flip heavy", other muscles). forget_exercise: one of their own. weight_jump: an exercise | the smallest step it can go up ("1.25 kg"; empty = the usual). copy_routine: a routine | the new name.',
    `- open: a page, as a button under your reply: ${Object.keys(PAGES).join(', ')}. Use it when they ask where something is or want to see it. how: what they ask about the app itself ("can I scan a barcode?"); answer from what it says, never from what apps usually do.`,
  ].join('\n'),
  // plain strings, all required: see look-back.ts
  input_schema: {
    type: 'object',
    properties: {
      change: { type: 'string', description: 'one word from the list' },
      thing: { type: 'string', description: 'what it is about; otherwise empty' },
      to: { type: 'string', description: 'what it becomes; otherwise empty' },
      when: { type: 'string', description: 'the day, or for a goal its date; otherwise empty' },
      told: { type: 'string', description: 'yes when the person told you to do this or said it happened, no when it is your suggestion or they only asked about it' },
    },
    required: ['change', 'thing', 'to', 'when', 'told'],
    additionalProperties: false,
  },
};

const QUIET = ['food', 'weight', 'sleep', 'consistency'] as const;
const REST = new Set(['goal', 'promise', 'try', 'tried', 'food_targets', 'setting', 'quiet', 'new_exercise', 'forget_exercise', 'weight_jump', 'copy_routine']);
/** a small thing done as told says it all by its own line in the app; the others are worth a word (what to lift first, how the goal stands) */
export const SAYS_ITSELF = new Set(['move_food', 'copy_food', 'remove_food', 'wrong_food', 'log_saved', 'forget_saved', 'fix_set', 'rest', 'pause', 'resume', 'discard', 'exercise_note', 'not_trained', 'remind', 'reminder', 'event']);
/** the changes of this tool; the plan's are change-plan.ts */
export const inApp = (change: string) => FOOD_CHANGES.has(change) || WORKOUT_CHANGES.has(change) || DAY_CHANGES.has(change) || REST.has(change);

/** the next reminder to train that is still to come */
export function nextReminder(records: AnyRecord[], env: Env) {
  const c = wallClock(env.now, env.tz), two = (n: number) => String(n).padStart(2, '0'), now = `${dayKeyAt(env.now, env.tz)}T${two(c.h)}:${two(c.min)}`;
  return trainReminders(records, env).find((r) => r.at > now);
}

/** What is open and saved now, for the prompt: the names the tool can be called with. */
export function inAppNote(records: AnyRecord[], env: Env): string {
  const names = (type: 'meal' | 'recipe' | 'own') => savedItems(records, type).slice(0, 25).map((x) => x.name).join(', '), open = openDrafts(records)[0];
  const saved = ([['meal', 'saved meals'], ['recipe', 'recipes'], ['own', 'own foods']] as const).flatMap(([k, l]) => (names(k) ? [`${l}: ${names(k)}`] : []));
  const usual = SLOTS.flatMap((s) => usualOf(records, env, s) ?? []).map((m) => `${m.slot} ${m.name.en}${m.kcal ? ` (${m.kcal} kcal, ${m.protein} g protein)` : ''}`);
  const at = settingsIn(records)?.trainAt;
  return [...dayNote(records, env), ...(at ? [`The reminder to train comes at ${at} on days with something planned.`] : []), ...(usual.length ? [`USUAL MEALS (do_in_app copy_food "usual breakfast"): ${usual.join('; ')}.`] : []), ...(open ? [`The open workout, ${open.name}: ${forgotten(records, open, env.now) ? `left open since ${sessionDay(open, settingsIn(records)?.dayStartHour ?? 0)}` : restLine(open, env.now)}.`] : []), ...(saved.length ? [`SAVED FOOD (do_in_app log_saved): ${saved.join('. ')}.`] : [])].join('\n');
}

/** "I didn't train today" at 00:20 is about the evening that just ended, not about the day that began twenty minutes ago. */
export function whichDay(s: PlanStep, env: Env): string | undefined {
  if (!['day_eaten', 'not_trained', 'same_workout'].includes(s.change) || !/^\s*(?:today|tonight|i dag|i aften)?\s*$/iu.test(s.when) || dayKeyAt(env.now, env.tz, 0) !== env.today || wallClock(env.now, env.tz).h >= 5) return;
  return `it is just past midnight, so say the date in when: ${addDays(env.today, -1)} for the day that just ended (most likely), ${env.today} for the one that has begun`;
}

/** Days in words become dates, so a button tapped tomorrow still means the day it was offered for. A weekday is the last one. */
export function frozen(s: PlanStep, today: string): PlanStep {
  // these look ahead and keep what they settled on themselves
  if (DAY_CHANGES.has(s.change)) return s;
  if (s.change === 'goal') return { ...s, when: dated(s.when, today) };
  // a suggestion is for whenever they tap it
  if (s.change === 'eat') return { ...s, when: dated(s.when, today, true) };
  if (s.change === 'try') {
    const n = /(\d+|a|one|two|three|four|six|en|et|to|tre|fire|seks)\s*(?:weeks?|uger?)/iu.exec(s.when)?.[1].toLowerCase(), weeks = n && (Number(n) || { a: 1, one: 1, en: 1, et: 1, two: 2, to: 2, three: 3, tre: 3, four: 4, fire: 4, six: 6, seks: 6 }[n]);
    return { ...s, when: weeks ? addDays(today, weeks * 7) : daysIn(s.when, today)?.[0] ?? '' };
  }
  if (s.change === 'promise') return { ...s, when: nextWeek(s) ? addDays(today, 7) : daysIn(s.when, today)?.[0] ?? today };
  const over = s.change === 'wrong_food' ? spanIn(s.when, today) : undefined;
  if (over) return { ...s, when: over.from === over.to ? over.to : `${over.from} to ${over.to}` };
  const food = FOOD_CHANGES.has(s.change), to = (food && s.change !== 'wrong_food') || s.change === 'fix_workout' ? daysIn(s.to, today, true)?.[0] ?? (s.change === 'copy_food' ? today : undefined) : undefined;
  return { ...s, when: dated(s.when || (food || s.change === 'same_workout' || s.change === 'not_trained' ? 'today' : ''), today, true), ...(to && !s.to.includes(to) ? { to: `${s.to} ${to}`.trim() } : {}) };
}

export function inAppStep(records: AnyRecord[], s: PlanStep, env: Env): Tried {
  if (DAY_CHANGES.has(s.change)) return dayStep(records, s, env);
  if (s.when && !daysIn(s.when, env.today) && s.change !== 'goal' && s.change !== 'promise') return { why: `when "${s.when}" is no day the app can read: yesterday, a weekday or YYYY-MM-DD` };
  if (FOOD_CHANGES.has(s.change)) return foodStep(records, s, env);
  if (WORKOUT_CHANGES.has(s.change)) return workoutStep(records, s, env);
  const da = env.lang === 'da', t = (en: string, d: string) => (da ? d : en), thing = s.exercise.trim(), to = s.to.trim();
  switch (s.change) {
    case 'goal': return goalStep(records, thing, to, s.when, env);
    case 'food_targets': return foodTargets(records, thing, to, env);
    case 'promise': return promiseStep(records, thing, to, s.when, env);
    case 'try': return tryStepOut(records, thing, to, s.when, env);
    case 'tried': return triedStep(records, thing, to, env);
    case 'setting': {
      const w = thing.toLowerCase().replace(/[^\p{L}]/gu, ''), key = SETTING_KEYS.find((k) => k.toLowerCase() === w || SETTINGS[k].label.some((l) => l.toLowerCase().replace(/[^\p{L}]/gu, '') === w));
      if (!key) return { why: `there is no setting called "${thing}". There is: ${SETTING_KEYS.join(', ')}` };
      if (key === 'language') return { why: 'the app has no language switch yet: its pages stay in the language they are in. You answer in the language they write' };
      if (key === 'goalWeightKg') return { why: 'a goal weight is a goal: use goal with "weight 80 kg"' };
      const value = SETTINGS[key].parse(key === 'trainAt' && /^(?:on|yes|usual|til|ja)$/iu.test(to) ? usualTrainAt(records) : /^(?:none|empty|off|ingen|tom)$/iu.test(to) && key !== 'coachFirst' ? '' : to), was = readSetting(records, key);
      if (value === undefined) return { why: `${key} takes ${SETTINGS[key].values}` };
      if (value === was) return { why: `it is ${shown(key, value, false)} already` };
      const ops = settingOps(records, key, value, { now: env.now, tz: env.tz, source: 'coach' }), name = SETTINGS[key].label[da ? 1 : 0];
      // nothing stood there before: only what stands there now
      const label = was === null || was === undefined || was === '' ? `${name}: ${shown(key, value, da)}` : `${name}: ${shown(key, was, da)} → ${shown(key, value, da)}`;
      if (key !== 'trainAt' || !value) return { ops, label };
      const first = nextReminder(after(records, { ops }, env.today), env);
      return { ops, label, says: env.mute ? ' But this phone does not let Aven send notifications yet, so no reminder can come until they turn them on in the phone\'s settings: say so.' : first ? ` The first one comes ${dayWord(first.at.slice(0, 10), env.today, 'en')} at ${first.at.slice(11)}: ${first.title}.` : ' Nothing is planned in the coming two weeks, so none will come until something is: say so.' };
    }
    case 'quiet': {
      const topic = QUIET.find((x) => thing.toLowerCase().includes(x)), on = !/^(?:no|off|end|nej|fra)$/iu.test(to), old = topic && records.find((r) => r.kind === 'coachItem' && r.id === quietId(topic));
      if (!topic) return { why: `quiet takes ${QUIET.join(', ')}` };
      if (!!(old && !old.deleted) === on) return { why: 'it is like that already' };
      return { ops: [old ? (on ? { op: 'update', id: old.id, set: { deleted: null } } : { op: 'delete', id: old.id }) : { op: 'create', record: { id: quietId(topic), kind: 'coachItem', quietTopic: topic, quietVersion: 0, stage: 'accepted', text: '' } as NewRecord }],
        label: `${on ? t('The Coach leaves alone', 'Coachen lader ligge') : t('The Coach may bring up again', 'Coachen må tage op igen')}: ${{ food: t('food', 'mad'), weight: t('weight', 'vægt'), sleep: t('sleep', 'søvn'), consistency: t('missed workouts', 'missede træninger') }[topic]}` };
    }
    case 'new_exercise': {
      const said = to.toLowerCase(), muscles = MUSCLES.filter((m) => new RegExp(`(?<!\\p{L})${m}`, 'iu').test(said)).sort((a, b) => said.indexOf(a) - said.indexOf(b));
      const gear = (['barbell', 'dumbbell', 'machine', 'smith', 'cable', 'kettlebell', 'band', 'bench', 'bodyweight'] as const).filter((g) => said.includes(g));
      const logType = /assisted/u.test(said) ? 'assisted' : /(?<!\p{L})(?:time|seconds|hold)/u.test(said) ? 'duration' : /distance|metres|km/u.test(said) ? 'distance' : /bodyweight/u.test(said) ? 'bodyweightReps' : 'weightReps';
      const mine = records.find((r) => r.kind === 'exercise' && !r.deleted && r.name.toLowerCase() === thing.toLowerCase()), called = /^(?:name|rename|call(?:ed)?)\s*:?\s*(.+)$/iu.exec(to)?.[1];
      if (mine) {
        const e = editExercise(records, { id: mine.id, set: called ? { name: called } : { ...(muscles.length ? { muscles } : {}), ...(gear.length ? { equipment: gear } : {}), ...(/reps|time|seconds|hold|distance|bodyweight|assisted/u.test(said) ? { logType } : {}) } });
        return e.ok ? { ops: e.ops, label: called ? `${thing} → ${called}` : `${t('Changed the exercise', 'Rettede øvelsen')} ${thing}` } : { why: { hasHistory: 'sets of it are logged, so how it is counted can not change', exists: 'another exercise has that name', nothing: 'it is like that already' }[e.why as string] ?? 'that could not be changed' };
      }
      const e = createExercise(records, { name: thing, muscles, equipment: gear, logType });
      return e.ok ? { ops: e.ops, label: `${t('New exercise', 'Ny øvelse')}: ${thing} (${muscles.join(', ')})`, says: ' It can go into a routine now with change_plan add.' }
        : { why: e.why === 'exists' ? `the app has it already, as ${exerciseInfo(e.id!, records).name}` : e.why === 'noName' ? 'thing needs its name' : `to needs its muscles, from: ${MUSCLES.join(', ')}` };
    }
    case 'forget_exercise': {
      const x = records.find((r) => r.kind === 'exercise' && !r.deleted && r.name.toLowerCase() === thing.toLowerCase());
      if (!x) return { why: `"${thing}" is not one of their own exercises` };
      const e = deleteExercise(records, { id: x.id });
      return e.ok ? { ops: e.ops, label: `${t('Deleted the exercise', 'Slettede øvelsen')} ${thing}`, says: ' What was logged with it stays.' } : { why: 'it is in the open workout: finish that first' };
    }
    case 'weight_jump': {
      const x = findExercise(records, thing), usual = /^(?:none|usual|default|auto\w*|the app|normal|standard|ingen)?$/iu.test(to), kg = setIn(/\p{L}/u.test(to) ? to : `${to} kg`);
      if (!('id' in x)) return { why: `"${thing}" is not an exercise in the app. Closest: ${x.close.join(', ')}` };
      if (!usual && typeof kg.kg !== 'number') return { why: 'to needs the smallest step in kg, like "1.25 kg", or empty for the usual' };
      const step = usual ? null : kg.unit === 'lb' ? kg.kg! * 0.45359237 : kg.kg!, r = setWeightStep(records, { exerciseId: x.id, kg: step }), lift = exerciseName(exerciseInfo(x.id, records), env.lang);
      return r.ok ? { ops: r.action.ops!, label: step === null ? `${lift}: ${t('the usual jump', 'det normale spring')}` : `${lift}: ${t('goes up', 'stiger')} ${fmtNum(step, env.lang, 2)} kg ${t('at a time', 'ad gangen')}` } : { why: r.why === 'same' ? 'it is like that already' : 'the step has to be up to 50 kg' };
    }
    default: {
      const r = findRoutine(records, thing);
      if (!r) return { why: `no routine is called "${thing}"` };
      const e = copyRoutine(records, { id: r.id, ...(to ? { name: to } : {}) });
      return e.ok ? { ops: e.ops, label: `${t('Copied', 'Kopierede')} ${r.name}${to ? ` → ${to}` : ''}` } : { why: 'it could not be copied' };
    }
  }
}

// ── goals ────────────────────────────────────────────────

const fold = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** "1 June", "1 June 2027" when it is another year */
const dateIs = (day: string, env: Env) => new Date(`${day}T12:00:00Z`).toLocaleDateString(env.lang === 'da' ? 'da-DK' : 'en-GB', { day: 'numeric', month: 'long', ...(day.slice(0, 4) === env.today.slice(0, 4) ? {} : { year: 'numeric' }), timeZone: 'UTC' });

function goalStep(records: AnyRecord[], thing: string, to: string, when: string, env: Env): Tried {
  const da = env.lang === 'da', t = (en: string, d: string) => (da ? d : en), tr = readTraining(records, { now: env.now, tz: env.tz }), cards = goalCards(tr);
  const words = (s: string) => fold(s).split(' ').filter((w) => (w.length > 2 || /\d/u.test(w)) && !['the', 'goal', 'target', 'mål', 'målet', 'med', 'mit'].includes(w));
  const same = (a: string, b: string) => a === b || (Math.min(a.length, b.length) > 3 && (a.startsWith(b) || b.startsWith(a))), shared = (c: MemoryCard) => { const a = words(c.text); return words(thing).filter((x) => a.some((y) => same(x, y))).length; };
  // "bench press" fits "Bench press 100 kg" and "Incline bench press 80 kg": the one with the fewest words beside it, and a tie is asked
  const fits = cards.map((c) => ({ c, n: shared(c) / Math.min(words(c.text).length || 1, words(thing).length || 1), more: words(c.text).filter((x) => !/\d/u.test(x)).length })).filter((x) => x.n >= 0.5).sort((a, b) => b.n - a.n || a.more - b.more);
  const meant = fits[1] && fits[1].n === fits[0].n && fits[1].more === fits[0].more ? undefined : fits[0]?.c;
  const list = cards.map((c) => c.text).join('; ') || 'none yet', one = meant ?? (cards.length === 1 && !thing ? cards[0] : undefined);
  const end = /^(?:done|reached|hit|nået|færdig)/iu.test(to) ? 'done' as const : /^(?:drop|stop|remove|delete|forget|give up|slet|drop|fjern)/iu.test(to) ? 'dropped' as const : undefined;
  if (end) {
    if (!one) return { why: `say which goal. There is: ${list}` };
    const label = end === 'done' ? `${t('Goal reached', 'Mål nået')}: ${one.text}` : `${t('Let the goal go', 'Droppede målet')}: ${one.text}`;
    return { ops: endGoal(tr, one, end, label).ops!, label, ...(end === 'done' ? { says: ' Mark the moment: say what it took, from their log.' } : {}) };
  }
  const plan = /^plan\s*:\s*(.+)$/isu.exec(to)?.[1].trim().slice(0, 300);
  if (plan) {
    if (!one) return { why: `say which goal the plan is for. There is: ${list}` };
    return { ops: [{ op: 'update', id: one.id, ifRev: one.rev, set: { goal: { ...(one.goal ?? { metric: 'other', startDate: one.validFrom }), plan }, lastSeen: env.now } }], label: `${t('Plan for', 'Plan for')} ${one.text}: ${plan}` };
  }
  const by = when ? daysIn(when, env.today)?.[0] : undefined;
  if (when && !by) return { why: 'when needs the date to reach it, as YYYY-MM-DD' };
  const weekly = /(\d+)\s*(?:x|times|gange)?\s*(\p{L}*).*(?:a|per|each|every|om|hver|\/)\s*(?:week|ugen|uge)/iu.exec(to), num = setIn(to), said = to.replace(/\d.*$/su, '').trim();
  let i: GoalInput, line = '';
  if (weekly) {
    const type = /lift|gym|workout|strength|weights|styrke|træn|pas/iu.test(weekly[2]) ? 'lifting' : /wrestl|sport|run|practice|bryd|løb/iu.test(weekly[2]) ? 'sport' : 'any';
    line = `${weekly[1]} ${{ lifting: t('workouts', 'styrkepas'), sport: t('sport sessions', 'sportspas'), any: t('sessions', 'pas') }[type]} ${t('a week', 'om ugen')}`;
    i = { text: line, kind: 'weekly', target: Number(weekly[1]), weekly: type };
  } else if (/^(?:body\s?)?(?:weight|weigh|vægt|veje)/iu.test(said) || (!said && typeof num.kg === 'number' && num.reps == null)) {
    if (typeof num.kg !== 'number') return { why: 'to needs the weight, like "weight 80 kg"' };
    const kg = Math.round((num.unit === 'lb' ? num.kg * 0.45359237 : num.kg) * 10) / 10;
    line = `${t('Weigh', 'Veje')} ${fmtNum(kg, env.lang, 1)} kg`; i = { text: line, kind: 'weight', target: kg };
  } else if (said && Object.keys(num).length) {
    const x = findExercise(records, said);
    if (!('id' in x)) return { why: `"${said}" is not an exercise in the app. Closest: ${x.close.join(', ') || 'nothing'}` };
    const info = exerciseInfo(x.id, records), kg = typeof num.kg === 'number' ? Math.round((num.unit === 'lb' ? num.kg * 0.45359237 : num.kg) * 100) / 100 : undefined, target = info.logType === 'duration' ? num.durationSec : info.logType === 'distance' ? num.distanceM : kg;
    line = `${exerciseName(info, env.lang)} ${[...(kg !== undefined ? [`${fmtNum(kg, env.lang, 2)} kg`] : []), ...(num.reps ? [`× ${num.reps}`] : []), ...(num.durationSec ? [`${num.durationSec} s`] : []), ...(num.distanceM ? [`${num.distanceM} m`] : [])].join(' ')}`;
    i = { text: line, kind: 'lift', exerciseId: x.id, ...(typeof target === 'number' ? { target } : {}), ...(typeof num.reps === 'number' ? { reps: num.reps } : {}) };
  } else if (to) return { why: 'to needs a number the app can follow ("weight 80 kg", "bench press 100 kg x 5", "4 lifting a week"), or empty for a goal in words' };
  else if (!thing) return { why: 'thing needs the goal in their words' };
  else i = { text: thing, kind: 'words' };
  // the same thing twice is one goal: another weight, another number for that lift
  // "wrestling, 3 a week" is a goal of its own beside "Win a wrestling tournament": a number goes on a goal it is mostly about
  const card = (meant && (i.kind === 'words' || shared(meant) * 2 >= words(meant.text).length) ? meant : undefined) ?? cards.find((c) => c.goal && c.goal.target !== undefined && (i.kind === 'weight' ? c.goal.metric === 'weight' : i.kind === 'lift' ? c.goal.metric === 'lift' && c.exerciseIds?.[0] === i.exerciseId : i.kind === 'weekly' && c.goal.weekly === i.weekly));
  if (card && i.kind === 'words' && by && card.goal?.target !== undefined) {
    const g = { ...card.goal, by }; line = newDay(card.text, card.goal.by, by, env.today);
    return standing([{ op: 'update', id: card.id, ifRev: card.rev, set: { goal: g, lastSeen: env.now, ...(line !== card.text ? { text: line, was: [{ text: card.text, at: env.now }, ...(card.was ?? [])] } : {}) } }], card.id, `${t('Goal', 'Mål')}: ${line}${line === card.text ? ` ${t('by', 'inden')} ${dateIs(by, env)}` : ''}`);
  }
  // their own words stay while they still hold: a text with an old number in it gives way to the new line
  const text = thing && (!card || fold(thing) !== fold(card.text)) && card !== meant ? thing : card && !/\d/u.test(card.text) ? (by ? newDay(card.text, card.goal?.by, by, env.today) : card.text) : line || thing;
  if (card && i.kind === 'words' && !by && text && fold(text) === fold(card.text)) return { why: `that is their goal already: ${card.text}` };
  const input: GoalInput = { ...i, text: text[0].toUpperCase() + text.slice(1), ...(by ?? card?.goal?.by ? { by: by ?? card!.goal!.by } : {}) }, wrong = text ? goalProblem(tr, input) : 'text';
  if (wrong) return { why: { text: 'thing needs the goal in their words', target: 'the number to reach is missing or can not be right', reps: 'say for how many reps', exercise: 'say which exercise', date: 'the date has to be after today' }[wrong] };
  const label = `${t('Goal', 'Mål')}: ${input.text}${line && fold(line) !== fold(input.text) ? ` (${line})` : ''}${input.by ? ` ${t('by', 'inden')} ${dateIs(input.by, env)}` : ''}`;
  const made = card ? changeGoal(tr, card, input, label) : addGoal(tr, input, label), first = made.ops![0];
  return standing(made.ops!, first.op === 'create' ? first.record.id : card!.id, label);

  function standing(ops: Op[], id: string, l: string): Tried {
    const now = readTraining(after(records, { ops }, env.today), { now: env.now, tz: env.tz }), c = goalCards(now).find((x) => x.id === id);
    return { ops, label: l, ...(c && c.goal?.target !== undefined ? { says: ` It stands like this: ${goalStands(goalView(now, c))}.` } : {}) };
  }
}
