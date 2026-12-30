/**
 * Aven 2's data model. Plain-words version: docs/engine/DATA-MODEL.md (keep the two in step).
 *
 * Fixed units: kg, g, ml, kcal, seconds, metres, cm. An absent field means "not known", never zero.
 */

/** The schema version this code writes. Raise it only together with a migration (migrations.ts). */
export const SCHEMA = 1;

export type Source = 'tap' | 'voice' | 'coach' | 'import' | 'watch' | 'system';
export const SOURCES: readonly Source[] = ['tap', 'voice', 'coach', 'import', 'watch', 'system'];

/** What every record carries. */
export interface Envelope {
  id: string;
  kind: Kind;
  /** schema version it was written with */
  v: number;
  /** when it happened (ms, UTC) */
  at: number;
  /** the phone's time zone then */
  tz: string;
  /** the day it belongs to (YYYY-MM-DD), decided when it was made */
  day?: string;
  source: Source;
  createdAt: number;
  updatedAt: number;
  rev: number;
  /**
   * Which write made this state: the action id, unique on every phone. A copy (restore, import) keeps the stamp of the
   * state it copies. Derived things record the stamps they were built from (`derived.ts`).
   */
  stamp?: string;
  /** Identifies an unchanged copy from an explicitly connected legacy source. */
  legacyImport?: { source: string; stamp: string };
  /** soft delete: hidden, kept */
  deleted?: { at: number; by: string };
  /** derived things: the stamp of each fact they were built from (`derived.ts` works out whether they are stale) */
  builtFrom?: Record<string, string>;
}

/** What someone typed, when it wasn't the stored unit ("180 lb", "2 dl"). */
export interface Entered { value: number; unit: string }

// ── Training ──────────────────────────────────────────────

export type SessionState = 'planned' | 'active' | 'paused' | 'finished' | 'abandoned' | 'discarded';
export type SessionEvent = 'plan' | 'start' | 'pause' | 'resume' | 'finish' | 'abandon' | 'discard';
export interface Rest { startedAt: number; endsAt: number; totalSec: number; afterSetId?: string; pausedLeftMs?: number }

export interface Session extends Envelope {
  kind: 'session';
  name: string;
  state: SessionState;
  events: { type: SessionEvent; at: number }[];
  routineId?: string;
  plannedDay?: string;
  startedAt?: number;
  endedAt?: number;
  pausedMs: number;
  pausedAt?: number;
  /** how long it took, for one logged afterwards without a start time; with a start, the times say it */
  durationSec?: number;
  rest?: Rest;
  note?: string;
}

export interface Slot extends Envelope {
  kind: 'slot';
  sessionId: string;
  exerciseId: string;
  order: number;
  note?: string;
  restSec?: number;
  /** done in turn with the exercises right before or after it that share it (workout.ts `turns`) */
  supersetGroup?: string;
  /** swapped in halfway a superset: the slot whose turns it took over */
  insteadOf?: string;
}

/** `asked`: the reps it asked for before a set that got fewer lowered it (liveWorkout.ts `changeSet`) */
export interface SetPlan { reps?: number; asked?: number; repMin?: number; repMax?: number; kg?: number; durationSec?: number; distanceM?: number }
export interface SetDone { reps?: number; kg?: number; durationSec?: number; distanceM?: number; rpe?: number; rir?: number; at: number; entered?: Entered }
export interface WorkSet extends Envelope {
  kind: 'set';
  sessionId: string;
  slotId: string;
  order: number;
  type: 'warmup' | 'working';
  planned?: SetPlan;
  done?: SetDone;
  /** Removed from the remaining plan. A performed set stays visible even if a stale plan was shortened. */
  trimmed?: boolean;
  skipped?: boolean;
  /** The rest he really took after this set (workout.ts `restTaken`). */
  restAfter?: RestTaken;
}
/** `sec`: how long, pauses left out; `planSec`: what the clock was set to, +15 s and the like with it. `started`: he pressed Start, so it is
 * the rest alone; without it, it ran to the next Done, and that set's own lifting is in it. */
export interface RestTaken { sec: number; planSec: number; started?: true }

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'smith' | 'cable' | 'bodyweight' | 'kettlebell' | 'band' | 'bench' | 'other';
export type LogType = 'weightReps' | 'bodyweightReps' | 'assisted' | 'duration' | 'distance';
export interface ExerciseDef {
  id: string;
  name: string;
  nameDa?: string;
  /** the movement it belongs to ("bench-press"): for grouping and "swap for", never for comparing records */
  family: string;
  /** what makes it its own exercise: equipment, grip, angle, range of motion */
  variant?: { equipment?: Equipment; grip?: string; angle?: string; rom?: string };
  muscles: string[];
  equipment: Equipment[];
  logType: LogType;
  aka?: string[];
}
export interface CustomExercise extends Envelope, Omit<ExerciseDef, 'id'> { kind: 'exercise' }

/** Sports that have a place in the week and go into the log as an "other" with their name, as the watch and the old app write
 *  them (`kindOf` in parse/sport.ts reads both) */
export type NamedSport = 'football' | 'handball' | 'basketball' | 'volleyball' | 'badminton' | 'tennis' | 'padel' | 'boxing' | 'mma' | 'bjj' | 'judo' | 'climbing' | 'dance' | 'gymnastics' | 'crossfit' | 'yoga' | 'pilates';
export type ActivityType = 'wrestling' | 'run' | 'walk' | 'cycle' | 'swim' | 'row' | 'hike' | 'mobility' | 'stairs' | 'warmup' | 'recovery' | NamedSport | 'other';
export interface Activity extends Envelope {
  kind: 'activity';
  type: ActivityType;
  /** absent = not known ("I wrestled today") */
  durationSec?: number;
  startAt?: number;
  distanceM?: number;
  rounds?: number;
  intensity?: 1 | 2 | 3;
  kcal?: number;
  avgHr?: number;
  maxHr?: number;
  note?: string;
  name?: string;
  /** Health Connect's own id for a watch activity: it stays the same when old Aven re-syncs and gives the activity a new id. */
  hcId?: string;
  /** the planned practice this was logged as (week.ts `occurrenceId`): of two runs planned that day, the one they tapped */
  plannedAs?: string;
  /** which app wrote it into Health Connect (`com.sec.android.app.shealth` is Samsung Health) */
  app?: string;
  /** one from the watch that the person changed: the sync leaves their words alone (src/health/watch.ts) */
  changedByHand?: true;
  /** records the person said are another practice than this one, though they look the same (log.ts `practicesOf`) */
  notSame?: string[];
}

export interface RoutineItem { id: string; exerciseId: string; warmupSets: number; workingSets: number; repMin: number; repMax: number; restSec: number; supersetGroup?: string; note?: string; targetDurationSec?: number; targetDistanceM?: number }
export interface Routine extends Envelope {
  kind: 'routine'; name: string; items: RoutineItem[]; note?: string;
  /** made for this one day only (YYYY-MM-DD): never listed, gone from the plan after it */
  oneOff?: string;
  /** a one-day copy of this routine ("only today"): a workout from it counts as that routine's */
  basedOn?: string;
}
/** A session on one date beside the planned one, or a sport moved there: exactly one of `routineId` and `activity`. */
export interface PlanExtra { id: string; date: string; routineId?: string; activity?: ActivityType; time?: string; originDate?: string }
export type PauseReason = 'sick' | 'holiday' | 'injury' | 'other';
/** A break from the plan, first and last day included; no `to` = until they are back. What was planned in it is hidden, not deleted. */
export interface Pause { id: string; from: string; to?: string; reason?: PauseReason }
/** The repeating week as it was up to and including `until`, so changing the week never rewrites what was planned before. */
export interface EarlierWeek { until: string; mode: 'weekly' | 'rotation'; weekly: Record<number, string | null>; activities: Record<number, ActivityType[]>; sportTimes?: Plan['sportTimes'] }
export interface Plan extends Envelope {
  kind: 'plan';
  mode: 'weekly' | 'rotation';
  /** 0 = Sunday … 6 = Saturday → routine id */
  weekly: Record<number, string | null>;
  /** `pointer` is the next one as of `since` (ms; absent: the plan's own `at`); workouts finished after it move it on (week.ts). A routine deleted since keeps its place and is passed over */
  rotation: { order: string[]; pointer: number; perWeek: number; since?: number };
  overrides: { date: string; routineId: string; originDate?: string }[];
  cleared: string[];
  /** sport days: weekday → activity types */
  activities: Record<number, ActivityType[]>;
  /** usual start of a weekday's sport, "17:00" on the phone's clock */
  sportTimes?: Record<number, Partial<Record<ActivityType, string>>>;
  extras?: PlanExtra[];
  /** a weekday's sport that is off on one date */
  sportOff?: { date: string; type: ActivityType }[];
  pauses?: Pause[];
  /** days they said they didn't train: answered, where a day with nothing logged is only unknown */
  notTrained?: string[];
  /** workouts and sports done before something else was planned for that same day: they don't settle it */
  apart?: string[];
  /** oldest first */
  earlier?: EarlierWeek[];
}

// ── Food and body ─────────────────────────────────────────

export type NutrientKey = 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre' | 'sugar' | 'satFat' | 'sodium';
export type Nutrients = Partial<Record<NutrientKey, number>>;
export type FoodDataSource = 'reference' | 'off' | 'custom' | 'recipe' | 'quick' | 'estimate';
export interface Portion { amount: number; unit: 'g' | 'ml' | 'piece' | 'portion'; label?: string; countWord?: string; recipeYield?: number }
export interface FoodLog extends Envelope {
  kind: 'food';
  name: string;
  meal: string;
  foodRef?: string;
  dataSource: FoodDataSource;
  portion: Portion;
  grams?: number;
  ml?: number;
  state?: 'raw' | 'cooked' | 'dry';
  estimated: boolean;
  nutrients: Nutrients;
  brand?: string;
  note?: string;
  /** logged by taking the app's offer: one of the three to pick from, or the meal Home named. It can't be told afterwards */
  picked?: 'three' | 'named';
}
/** One food inside a recipe or a saved meal, like a logged food: its numbers for this amount are copied in. */
export interface FoodPart {
  name: string;
  foodRef?: string;
  dataSource: FoodDataSource;
  brand?: string;
  portion: Portion;
  grams?: number;
  ml?: number;
  estimated?: boolean;
  nutrients: Nutrients;
}
/**
 * A food of your own: `own` is a food you added (numbers per 100 g or ml), `recipe` a dish made of ingredients (`parts`,
 * cooked into `servings`, weighing `cookedGrams` when weighed), `meal` foods you often eat together, logged in one go.
 */
export interface FoodItem extends Envelope {
  kind: 'foodItem';
  type: 'own' | 'recipe' | 'meal';
  name: string;
  brand?: string;
  barcode?: string;
  basis?: 'g' | 'ml';
  per100?: Nutrients;
  /** grams per ml, only when known */
  density?: number;
  portions?: { label: string; amount: number }[];
  parts?: FoodPart[];
  servings?: number;
  cookedGrams?: number;
  /** other names it goes by */
  words?: string[];
  note?: string;
}
export interface DayNote extends Envelope { kind: 'dayNote'; foodComplete?: boolean; note?: string }
export interface Water extends Envelope { kind: 'water'; ml: number; dateOnly?: true }
export interface Bodyweight extends Envelope {
  kind: 'bodyweight'; kg: number; entered?: Entered; dateOnly?: true; dateOnlyOrder?: number;
  /** one that came in through Health Connect: its own id there, and the app that wrote it */
  hcId?: string; app?: string;
}
export interface Measurement extends Envelope { kind: 'measurement'; part: 'waist' | 'chest' | 'hips' | 'arm' | 'thigh' | 'neck'; cm: number; entered?: Entered; dateOnly?: true }

// ── Health ────────────────────────────────────────────────

/** One stretch of a night. `asleep` = the source didn't say which stage. */
export interface SleepStage { stage: 'awake' | 'light' | 'deep' | 'rem' | 'asleep'; at: number; min: number }
export interface Sleep extends Envelope {
  kind: 'sleep'; start: number; end: number; minutes?: number; deepMin?: number; remMin?: number; lightMin?: number; awakeMin?: number;
  /** the stages in order, when the source gives them; the minutes above are their sums */
  stageList?: SleepStage[];
  /** average heart rate while asleep, only from enough readings (`asleepAverage` in src/health/heart.ts) */
  avgHr?: number;
  /** the night's heart rate: the average of every 5 minutes from `start` on, null where the watch had no reading */
  heart?: (number | null)[];
  /** Health Connect's own id for this sleep, the app that wrote it, and when it last changed there: when the phone had it */
  hcId?: string; app?: string; arrivedAt?: number;
}
export interface HealthDay extends Envelope {
  kind: 'healthDay';
  steps?: number; activeKcal?: number; totalKcal?: number; distanceM?: number; floors?: number;
  restHr?: number; hrv?: number; spo2?: number; respRate?: number; vo2max?: number;
  weightKg?: number; bodyFat?: number; leanKg?: number; bmr?: number;
  sleepMin?: number; deepMin?: number; remMin?: number; lightMin?: number; awakeMin?: number; sleepStart?: number; sleepEnd?: number;
  /** `sleepMin` is what the person said this night was (`logSleep`): nothing measured takes its place (src/health/sleep.ts) */
  sleepSaid?: true;
  /** what old Aven had for the night before the person said how long it was: back again when they take that away */
  sleepWas?: { sleepMin: number; sleepStart?: number; sleepEnd?: number };
  /** minutes of nap they said they took on this day, on top of the night */
  napOwnMin?: number;
  /** the day's step count at each time it was read: [minutes after midnight, steps]. Samsung gives no steps by the hour */
  stepsAt?: [number, number][];
}

// ── The Coach ─────────────────────────────────────────────

export type MemoryTopic = 'about' | 'goal' | 'promise' | 'preference' | 'health' | 'life';
export interface GoalPlan { metric: 'weight' | 'lift' | 'other'; target?: number; reps?: number; by?: string; startDate: string; start?: number; status?: 'done' | 'dropped'; endedOn?: string; plan?: string;
  /** a number of sessions every week (`target`), and which kind counts; the metric stays 'other', which older builds know */
  weekly?: 'lifting' | 'sport' | 'any' }
export type FocusKind = 'sessions' | 'finishSets' | 'beat' | 'muscle' | 'protein' | 'logFood' | 'keep';
/** What to do and the number that says whether it happened: sessions, share of planned sets, sets for a muscle, grams, days. */
export interface WeekFocus { week: string; kind: FocusKind; target: number; exerciseId?: string; muscle?: string; goalId?: string }
export interface MemoryCard extends Envelope {
  kind: 'memory';
  text: string;
  topic: MemoryTopic;
  scope: 'standing' | 'oneOff';
  validFrom: string;
  validUntil?: string;
  lastSeen: number;
  reviewAt?: string;
  origin: 'said' | 'agreed' | 'learned';
  exerciseIds?: string[];
  goal?: GoalPlan;
  /** One thing picked in the weekly review to work on in the week that starts on `week` (src/progress/review.ts). */
  focus?: WeekFocus;
  /** Earlier standing schedule whose end date follows this scheduled replacement. */
  previousScheduleId?: string;
  was?: { text: string; at: number }[];
}
export type LadderStage = 'observation' | 'recommendation' | 'proposal' | 'accepted' | 'undone' | 'dismissed' | 'expired';
export type QuietCheckInTopic = 'consistency' | 'food' | 'sleep' | 'weight';
export type CheckInEvent = 'workout' | 'wrestling';
/** What a change was for: a lift that moves again, something that gets done, how it feels, a shorter workout, the scale, protein, sleep, or only their own word for it. */
export type TrialAim = 'stronger' | 'done' | 'feel' | 'shorter' | 'weight' | 'protein' | 'sleep' | 'say';
/** A change made for a reason, or something they agreed to try, looked at again weeks later (src/coach/worked.ts). The item's `text` is the reason. */
export interface Trial {
  aim: TrialAim;
  from: string;
  /** the day it is looked at */
  look: string;
  /** what was changed (`change` of the Coach's step), as it stood on the receipt */
  change: string;
  label: string;
  exerciseId?: string;
  /** the exercise it took the place of */
  was?: string;
  routineId?: string;
  /** kcal, grams of protein or minutes of sleep it aims at; the weekday a workout was moved to */
  to?: number;
  /** the weight: down, up or steady */
  way?: 'lose' | 'gain' | 'keep';
  /** a pattern from their own log being tested (progress/patterns.ts `askKey`): `gain` when the days with it were the better ones, else `lose` */
  pattern?: string;
  /** the Coach asked them, on this day */
  asked?: string;
  outcome?: { how: 'worked' | 'not' | 'untried' | 'unclear' | 'dropped'; text: string; day: string };
}
export interface CoachItem extends Envelope {
  kind: 'coachItem'; stage: LadderStage; text: string; expiresAt?: number; actionId?: string;
  /** A question the person explicitly requested after a completed event, optionally on a specific date. */
  checkIn?: { after: CheckInEvent; eventDay?: string; askedAfterId?: string; claimUntil?: number; quietPermission?: string; nextStart?: boolean; excludeSessions?: string[]; outcome?: { text: string; at: number } };
  /** A request to stop initiating a topic. It carries a category, never the reason the person gave. */
  quietTopic?: QuietCheckInTopic;
  quietVersion?: number;
  trial?: Trial;
}

/** Their no to something the app learned by itself (docs/learning.md): to a meal it offers. `now`: until they had it twice again. */
export interface Lesson extends Envelope { kind: 'lesson'; about: 'meal'; meal: 'breakfast' | 'lunch' | 'dinner' | 'snack'; /** what the foods are called by (food/recent.ts `keyOf`) */ foods: string[]; name: string; no: 'now' | 'ever' }

// ── The day around the training ───────────────────────────

/** Something they asked the phone to remind them of (reminders.ts). Times are the phone's own clock, "2026-12-30T17:00". */
export interface Reminder extends Envelope {
  kind: 'reminder';
  text: string;
  /** when it comes; with `days` every week from there on, at that time of day */
  when?: string;
  /** 0 = Sunday */
  days?: number[];
  /** instead of a time: so long after a workout is finished, or after a sport that stands in the week */
  after?: { what: 'workout' | ActivityType; min: number; /** each time, not only the next */ every?: true; /** a sport without a time in the week: when it usually ends */ ends?: string };
  /** no reminder of its own: they train at `when` that day, so "time to train" comes for that */
  train?: true;
}
/** A calendar event as the phone has it. All day: `start` and `end` are days, the last one included. */
export interface EventData { title: string; start: string; end: string; place?: string }
/** What the Coach put in the phone's calendar or clock, or changed there (phone.ts keeps the two in step). */
export interface OnPhone extends Envelope, EventData {
  kind: 'onPhone';
  what: 'event' | 'alarm';
  /** an alarm on these weekdays */
  days?: number[];
  /** an event Aven didn't make: its id on that phone, and how it was, so Undo can put it back */
  eventId?: string;
  was?: EventData;
  /** taken out of the calendar */
  off?: true;
}

// ── Settings ──────────────────────────────────────────────

export interface Settings extends Envelope {
  kind: 'settings';
  language: 'en' | 'da';
  dayStartHour: number;
  weekStart: 0 | 1;
  units: { weight: 'kg' | 'lb'; distance: 'km' | 'mi'; length: 'cm' | 'in' };
  restDefaultSec: number;
  targets: { kcal?: number; protein?: number; carbs?: number; fat?: number; fibre?: number; waterMl?: number };
  /** the goals before those: per goal, up to and including which day it was what (null: none). Read with `targetsOn` (target-days.ts) */
  targetsWas?: { [K in keyof Settings['targets']]?: { to: string; value: number | null }[] };
  /** their own weight jump per exercise id, in kg; without one the standard step counts (`incrementFor`) */
  weightSteps?: Record<string, number>;
  name?: string;
  /** 'off': the Coach doesn't bring anything up by itself when they open the talk (src/coach/notice.ts) */
  coachFirst?: 'off';
  /** "17:30": when the phone says it is time to train, on days with something planned (reminder.ts). Without one it says nothing. */
  trainAt?: string;
  /** About the person, all optional. Stored in cm and kg, whatever the display units. */
  body?: { birthYear?: number; sex?: 'male' | 'female'; heightCm?: number; goalWeightKg?: number };
}

export type AnyRecord = Session | Slot | WorkSet | CustomExercise | Activity | Routine | Plan | FoodLog | DayNote | Water | Bodyweight
  | Measurement | Sleep | HealthDay | MemoryCard | CoachItem | Settings | FoodItem | Reminder | OnPhone | Lesson;
export type Kind = AnyRecord['kind'];
export const KINDS: readonly Kind[] = ['session', 'slot', 'set', 'exercise', 'activity', 'routine', 'plan', 'food', 'dayNote', 'water',
  'bodyweight', 'measurement', 'sleep', 'healthDay', 'memory', 'coachItem', 'settings', 'foodItem', 'reminder', 'onPhone', 'lesson'];
export type RecordOf<K extends Kind> = Extract<AnyRecord, { kind: K }>;

// ── The action log ────────────────────────────────────────

/** One record touched by an action: only the fields that changed. No `before` = it was created by this action. */
export interface Change { id: string; kind: Kind; before?: Record<string, unknown>; after: Record<string, unknown> }
/** Undo state of a receipt that already existed on the destination of a restore. */
export interface ReceiptState { id: string; before: string | null; after: string | null }
export interface Action {
  id: string;
  at: number;
  tz: string;
  source: Source;
  /** e.g. "set.tick", "food.log", "import.oldAven", "undo" */
  type: string;
  /** plain words for the history ("Ticked set 2 of Bench press: 8 × 80 kg") */
  label: string;
  changes: Change[];
  receiptStates?: ReceiptState[];
  /** an import from old Aven, or a restore that carries one along: when that data was saved over there (mergeOld.ts `SavedAt`) */
  saved?: { from: number; to: number; local?: true };
  /** an import that only added what was missing (an older file, or one that can't be dated): it says nothing about what is newest */
  addsOnly?: true;
  /**
   * What old Aven said about a record where that isn't what the record says after this action: the person's own change was
   * kept, or old Aven had deleted it (`deleted: true`). null: not known. The next import compares with it (mergeOld.ts).
   */
  old?: Record<string, Record<string, unknown> | null>;
  /** the import ran by itself, not started by the person, and `old` says something */
  auto?: true;
  /** a restore: when the settings it brought were picked by the person on the phone the file is from, by flat key ("targets.kcal") */
  picked?: Record<string, number>;
  /** a restore: when the settings it brought last changed over there, picked or not, by flat key */
  dated?: Record<string, number>;
  /** this action is the Undo of that one */
  undoes?: string;
  /** that action undid this one */
  undoneBy?: string;
  /**
   * Counts up with every action this database saves, so two saved in the same millisecond keep their order (history,
   * "undo the last one"). Actions saved before 3 Dec 2026 have none and sort first within their millisecond.
   */
  seq?: number;
}

/** The type of the entry an import leaves when it changed nothing here but learned something (`saved`, `old`). The history doesn't show it. */
export const CHECKED = 'import.checked';
/** What came in from the watch (src/health/watch.ts). */
export const WATCHED = 'watch.sync';

/** Fields of the envelope the engine owns: callers never set them in a patch. */
export const ENGINE_FIELDS = ['id', 'kind', 'v', 'createdAt', 'updatedAt', 'rev', 'stamp'] as const;
