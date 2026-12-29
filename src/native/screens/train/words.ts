// Every word the workout shows, in English and Danish.
import type { SetDone, WorkSet } from '../../../engine/model';
import { exerciseName, type ExerciseInfo } from '../../../engine/training';
import { fmtNum, kgToDisplay, type WeightUnit } from '../../../engine/units';

export type Lang = 'en' | 'da';

const W = {
  train: ['Train', 'Træning'],
  today: ['Today', 'I dag'],
  restDay: ['Rest day', 'Hviledag'],
  doneToday: ['{x} done', '{x} klaret'],
  doneTodayBody: ['Rest now, or start another below.', 'Hvil nu, eller start en til nedenfor.'],
  restDayBody: ['Nothing planned today. Start one anyway, or pick a routine below.', 'Intet planlagt i dag. Start en alligevel, eller vælg en rutine nedenfor.'],
  sportLeft: ['{x} is still on today. Rest until then, or start another below.', '{x} er stadig på i dag. Hvil indtil da, eller start en til nedenfor.'],
  sportToday: ['{x} today', '{x} i dag'],
  sportDone: ['{x} done', '{x} klaret'],
  sportTodayBody: ['No gym workout planned. Start one anyway, or pick a routine below.', 'Ingen styrketræning planlagt. Start en alligevel, eller vælg en rutine nedenfor.'],
  start: ['Start', 'Start'],
  startEmpty: ['Empty workout', 'Tom træning'],
  emptyName: ['Workout', 'Træning'],
  routines: ['Routines', 'Rutiner'],
  noRoutines: ['No routines yet. Start an empty workout and add exercises as you go.', 'Ingen rutiner endnu. Start en tom træning og tilføj øvelser undervejs.'],
  history: ['Recent', 'Seneste'],
  noHistory: ['Your finished workouts show up here.', 'Dine færdige træninger vises her.'],
  exercises: ['exercises', 'øvelser'],
  exercise1: ['exercise', 'øvelse'],
  never: ['Not done yet', 'Ikke lavet endnu'],
  daysAgo: ['{n} days ago', 'for {n} dage siden'],
  yesterday: ['Yesterday', 'I går'],
  todayDone: ['Today', 'I dag'],
  set: ['Set', 'Sæt'],
  warm: ['W', 'O'],
  warmup: ['Warm-up', 'Opvarmning'],
  working: ['Working set', 'Arbejdssæt'],
  last: ['Last', 'Sidst'],
  lastTime: ['Last time', 'Sidste gang'],
  kg: ['kg', 'kg'],
  lb: ['lb', 'lb'],
  reps: ['reps', 'gent.'],
  sec: ['sec', 'sek'],
  km: ['km', 'km'],
  addSet: ['Add set', 'Tilføj sæt'],
  addExercise: ['Add exercise', 'Tilføj øvelse'],
  swap: ['Swap exercise', 'Skift øvelse'],
  remove: ['Remove exercise', 'Fjern øvelse'],
  moveUp: ['Move up', 'Flyt op'],
  moveDown: ['Move down', 'Flyt ned'],
  restTime: ['Rest', 'Pause'],
  deleteSet: ['Delete set', 'Slet sæt'],
  makeWarm: ['Make it a warm-up', 'Gør det til opvarmning'],
  makeWork: ['Make it a working set', 'Gør det til arbejdssæt'],
  search: ['Search exercises', 'Søg øvelser'],
  noMatch: ['No exercise called “{q}”. Try a shorter word.', 'Ingen øvelse hedder “{q}”. Prøv et kortere ord.'],
  noMatchMuscle: ['No exercise called “{q}” under {m}.', 'Ingen øvelse hedder “{q}” under {m}.'],
  sameMuscles: ['Works the same muscles', 'Træner de samme muskler'],
  all: ['All exercises', 'Alle øvelser'],
  next: ['Next', 'Næste'],
  allDone: ['Every set is done', 'Alle sæt er lavet'],
  finishHint: ['Hold Finish to end the workout', 'Hold Afslut for at slutte'],
  discardHint: ['Hold it down to throw the workout away', 'Hold knappen nede for at smide træningen væk'],
  rest: ['Rest', 'Pause'],
  go: ['Go', 'Kør'],
  restOver: ['Rest over', 'Pausen er slut'],
  alertsOff: ['Rest alerts are off. A locked phone only buzzes.', 'Pausebeskeder er slået fra. En låst telefon vibrerer kun.'],
  reminderOff: ['Notifications are off, so the reminder to train can\'t come.', 'Notifikationer er slået fra, så påmindelsen om træning kan ikke komme.'],
  liveBar: ['See your rest in every app. Turn on the second switch.', 'Se din pause i alle apps. Slå den anden kontakt til.'],
  turnOn: ['Turn on', 'Slå til'],
  skip: ['Skip', 'Spring over'],
  finish: ['Finish', 'Afslut'],
  holdFinish: ['Hold to finish', 'Hold for at afslutte'],
  discard: ['Hold to throw this workout away', 'Hold for at smide træningen væk'],
  pause: ['Pause', 'Pause'],
  paused: ['Paused', 'På pause'],
  resumeIt: ['Resume', 'Fortsæt'],
  minimise: ['Make the workout small', 'Gør træningen lille'],
  open: ['Open the workout', 'Åbn træningen'],
  undo: ['Undo', 'Fortryd'],
  done: ['Done', 'Færdig'],
  newBest: ['New best', 'Ny rekord'],
  rowBest: ['Best', 'Rekord'], // in a set's row, where "New best" had no room beside "12 reps, +12.5 kg"
  removed: ['Removed {x}', 'Fjernede {x}'],
  swapped: ['Swapped to {x}', 'Skiftede til {x}'],
  deleted: ['Set deleted', 'Sæt slettet'],
  thrownAway: ['Workout thrown away', 'Træning smidt væk'],
  notSaved: ["Couldn't save the workout. It is still open.", 'Træningen blev ikke gemt. Den er stadig åben.'],
  emptyWorkout: ['Add your first exercise', 'Tilføj din første øvelse'],
  // the summary
  recordKg: ['Heaviest {x} yet', 'Tungeste {x} nogensinde'],
  recordE1rm: ['Strongest {x} yet', 'Stærkeste {x} nogensinde'],
  est1rm: ['Est. 1 rep max', 'Anslået max for 1 gentagelse'],
  recordReps: ['Most reps yet on {x}', 'Flest gentagelser på {x}'],
  recordAt: ['Most reps yet on {x} with {w}', 'Flest gentagelser på {x} med {w}'],
  recordLong: ['Longest {x} yet', 'Længste {x} nogensinde'],
  biggest: ['Your biggest {x} yet', 'Din største {x} nogensinde'],
  more: ['{n} more than last {x}', '{n} mere end sidste {x}'],
  nthFirst: ['Your first workout in Aven', 'Din første træning i Aven'],
  nth1: ['First workout this month', 'Første træning denne måned'],
  nth: ['Workout {n} this month', 'Træning nr. {n} denne måned'],
  time: ['Time', 'Tid'],
  sets: ['Sets', 'Sæt'],
  lifted: ['Lifted', 'Løftet'],
  best: ['New best', 'Ny rekord'],
  allEx: ['All exercises', 'Alle øvelser'],
  setOf: ['Set {a} of {b}', 'Sæt {a} af {b}'],
  inTurn: ['In turn with {x}', 'På skift med {x}'], // two lifts done back and forth: else "next" looks wrong
  warmOf: ['Warm-up {a} of {b}', 'Opvarmning {a} af {b}'],
  logSet: ['Log set', 'Gem sæt'],
  untick: ['Untick set', 'Fortryd sæt'],
  editSet: ['Change the numbers', 'Ret tallene'],
  bests: ['New bests', 'Nye rekorder'],
  bestHead1: ['New best.', 'Ny rekord.'],
  bestHeadN: ['{n} new bests.', '{n} nye rekorder.'],
  was: ['was {x}', 'før {x}'],
  noExtra: ['no extra weight', 'uden ekstra vægt'],
  close: ['Done', 'Færdig'],
  firstTime: ['First time: pick a weight you can do {a}–{b} reps with', 'Første gang: vælg en vægt du kan tage {a}–{b} gange'],
  sugAddWeight: ['+{x} on every set: set 1 hit {b} {was}', '+{x} på alle sæt: sæt 1 nåede {b} {was}'],
  // where that set 1 stood: last time, or on the last day of this kind (heavy and light days in turn)
  sugLast: ['last time', 'sidst'],
  sugAt: ['at {x}', 'med {x}'],
  sugAddReps: ['Same weight, one more rep each', 'Samme vægt, én gentagelse mere'],
  sugLessHelp: ['{x} less help on every set: set 1 hit {b} {was}', '{x} mindre hjælp på alle sæt: sæt 1 nåede {b} {was}'],
  sugCutShort: ['Last time was cut short, so this follows the time before', 'Sidst blev afbrudt, så det her følger gangen før'],
  sugHold: ['Hold the weight and build set 1 back up', 'Hold vægten og byg sæt 1 op igen'],
  sugUsual: ['Last time was a bit low: one more than your usual', 'Sidst var lidt under: én mere end normalt'],
  sugPush: ['Stuck for 3 workouts: a bit heavier, fewer reps', 'Stået stille i 3 træninger: lidt tungere, færre gentagelser'],
  sugBack: ['Stuck for 3 workouts: a bit lighter, more reps', 'Stået stille i 3 træninger: lidt lettere, flere gentagelser'],
  sugStalled: ['Stuck at this weight for 3 workouts', 'Stået stille på denne vægt i 3 træninger'],
  save: ['Save', 'Gem'],
} as const satisfies Record<string, readonly [string, string]>;

export type Key = keyof typeof W;

export function t(lang: Lang, key: Key, vars: Record<string, string | number> = {}): string {
  let s: string = W[key][lang === 'da' ? 1 : 0];
  for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}

/** A weight in the person's unit, without the unit ("82.5", Danish "82,5"). */
/** "1 set", "3 sets" (Danish "sæt" either way). */
export const nSets = (n: number, lang: Lang) => `${n} ${t(lang, n === 1 ? 'set' : 'sets').toLowerCase()}`;
export const w = (kg: number | undefined, unit: WeightUnit, lang: Lang) => (kg === undefined ? '–' : fmtNum(kgToDisplay(kg, unit), lang, unit === 'lb' ? 0 : 2));

/** Your own body with weight hung on: the reps first and the weight with its plus, on every line that says such a set.
 *  "6 reps, +20 kg"; `short` where there is little room: "6, +20". */
export const hung = (v: { reps?: number; kg?: number }, unit: WeightUnit, lang: Lang, short = false) =>
  `${v.reps ?? '–'}${short ? '' : ` ${t(lang, 'reps')}`}, +${w(v.kg, unit, lang)}${short ? '' : ` ${unit}`}`;

/** "12:05" or "1:02:05". */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
}

/** 12,480 kg → "12.5 t" past ten tonnes, else the kilos with a thousands mark. */
export function tonnage(kg: number, unit: WeightUnit, lang: Lang): string {
  const v = kgToDisplay(kg, unit);
  if (unit === 'kg' && v >= 10000) return `${fmtNum(v / 1000, lang, 1)} t`;
  return `${Math.round(v).toLocaleString(lang === 'da' ? 'da-DK' : 'en-GB')} ${unit}`;
}

/** The set to do next in words, the same on the workout screen and in the phone's own rest alert: "Barbell Bench Press", "Set 3",
 *  "80 kg × 8", "6 reps, +20 kg". */
export function nextLine(x: ExerciseInfo, set: WorkSet, label: string, v: Omit<SetDone, 'at'>, unit: WeightUnit, lang: Lang): { name: string; set: string; numbers: string } {
  return {
    name: exerciseName(x, lang),
    set: set.type === 'warmup' ? t(lang, 'warmup') : `${t(lang, 'set')} ${label}`,
    numbers: x.logType === 'duration' ? `${v.durationSec ?? '–'} s`
      : x.logType === 'distance' ? (v.distanceM !== undefined ? `${fmtNum(v.distanceM / 1000, lang, 2)} km` : '–')
      : x.logType === 'bodyweightReps' && v.kg ? hung(v, unit, lang)
      : v.kg !== undefined && x.logType !== 'bodyweightReps' ? `${w(v.kg, unit, lang)} ${unit} × ${v.reps ?? '–'}` : `${v.reps ?? '–'} ${t(lang, 'reps')}`,
  };
}
