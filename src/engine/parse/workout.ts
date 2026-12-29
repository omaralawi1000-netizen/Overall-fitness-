/**
 * Workout words: "bench press 80 kilos for 8, 8 and 6", "squat 100 x 5 x 3", "plank 60 seconds then run 5 km in 25 minutes"
 * → an exercise name and its sets. Ported from old Aven's workoutText.ts. The exercise is looked up in the catalog; when
 * two exercises match about equally, the parser offers both instead of choosing.
 */
import { CATALOG, type CatalogExercise } from '../data/exercises';
import { KG_PER_LB, M_PER_MI } from '../units';
import { negativeAmount, validSet } from './set';
import { fold, tokens } from './words';

export interface WorkoutSet { kg?: number; reps?: number; durationSec?: number; distanceM?: number; entered?: { value: number; unit: 'lb' } }
export interface WorkoutRow { raw: string; query: string; sets: WorkoutSet[] }

/** Only the number words that cannot be ordinary words ("to", "en" and "et" are left out: "back to back"). */
const W: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, elleve: 11, tolv: 12, tretten: 13, fjorten: 14, femten: 15, seksten: 16, sytten: 17, atten: 18, nitten: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, tyve: 20, tredive: 30, fyrre: 40, halvtreds: 50, tres: 60, halvfjerds: 70, firs: 80, halvfems: 90, tre: 3, fire: 4, fem: 5, seks: 6, syv: 7, otte: 8, ni: 9, ti: 10 };

/** Number words are digits only where they are a quantity: next to a unit, a set word or a connector, or next to another number. "One-arm Dumbbell Row" keeps its "one". */
const QTY_AFTER = /^\s*(?:kg|kilos?|kilograms?|lbs?|pounds?|reps?|gange|gentagelser|sets?|saet|sæt|x|×|for|by|at|@|times|seconds?|secs?|minutes?|minutter|mins?|km|kilomet\w+|miles?|\d)/;
const QTY_BEFORE = /(?:\b(?:for|at|x|by|of|af|and|og|with|med|på|paa|then)|[,&@×]|\d)\s*$/;
const NUMBER_RE = new RegExp(`\\b(${Object.keys(W).join('|')})\\b`, 'g');
function normaliseNumbers(s: string): string {
  let out = s.toLowerCase().replace(/(\d),(\d)/g, '$1.$2').replace(/×/g, ' x ');
  out = out.replace(/(^|[^\d])\.(\d)/g, '$10.$2'); // ".5" is 0.5, not a 5 behind a stray full stop
  // "twenty five" is 25: tens and ones are one number
  out = out.replace(/\b(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)[ -](one|two|three|four|five|six|seven|eight|nine)\b/g, (_, t: string, o: string) => String(W[t] + W[o]));
  for (let pass = 0; pass < 6; pass++) {
    const next = out.replace(NUMBER_RE, (m, w: string, at: number) => (QTY_AFTER.test(out.slice(at + m.length)) || QTY_BEFORE.test(out.slice(0, at)) ? String(W[w]) : m));
    if (next === out) break;
    out = next;
  }
  return out;
}

/**
 * Sets that carry on an exercise. A lone time after a lone distance (or the other way round) is the same set:
 * "run 5 km, and 25 minutes" is one run of 5 km in 25 minutes, however the two halves were split.
 */
function addSets(to: WorkoutSet[], more: WorkoutSet[]): void {
  const last = to[to.length - 1];
  const only = (x: WorkoutSet, k: keyof WorkoutSet) => Object.keys(x).length === 1 && x[k] !== undefined;
  if (last && more.length === 1 && ((only(last, 'distanceM') && only(more[0], 'durationSec')) || (only(last, 'durationSec') && only(more[0], 'distanceM')))) {
    Object.assign(last, more[0]);
    return;
  }
  to.push(...more);
}

export function splitExerciseSegments(text: string): string[] {
  return text
    // "squat 100 for 5 and front squat 80 for 5": an "and" (or comma) followed by a name and a number starts a new exercise;
    // no word of that name may be a connector ("run 5 km, and in 25 minutes" is one run)
    .split(/\s*(?:;|\.\s+|\bthen\b|\bnext\b|\bderefter\b|\bdernaest\b|\bdernæst\b|(?:,|\band\b|\bog\b)\s+(?=(?:(?!(?:in|on|at|for|with|of|by|to|then|and|og|x|i|på|paa|til|med|af|over|under|about|around|omkring|cirka|ca|just|kun|bare|also|også)\s)[a-zæøå][\p{L}-]*\s+){1,4}\d))\s*/iu)
    .map((s) => s.trim().replace(/[!?…]+$/u, '').trim()) // "… 60 for 10!": the end of a sentence is not part of a set
    .filter(Boolean);
}

const UNIT = '(?:kilograms?|kilos?|kg|lbs?|pounds?)\\b';
const MAX_SETS = 12;
const load = (v: number, u?: string): { kg: number; entered?: { value: number; unit: 'lb' } } =>
  u && /^(lb|pound)/.test(u) ? { kg: Math.round(v * KG_PER_LB * 100) / 100, entered: { value: v, unit: 'lb' } } : { kg: v };

/** One spoken segment as an exercise query and sets. Conservative: anything unclear stays unset. */
function workoutSegment(seg: string): WorkoutRow | 'range' | null {
  if (negativeAmount.test(seg)) return 'range';
  const s = normaliseNumbers(seg);
  let rest = s;
  const sets: WorkoutSet[] = [];
  // "3 sets of 8 at 80 kg"
  let m = rest.match(new RegExp(`(\\d+)\\s*(?:sets?|saet|sæt)\\s*(?:of|a|af)?\\s*(\\d+)\\s*(?:reps?|gange|gentagelser)?\\s*(?:at|with|@|med|paa|på)\\s*(\\d+(?:\\.\\d+)?)\\s*(${UNIT})?`));
  if (m) {
    const times = Number(m[1]);
    if (times < 1 || times > MAX_SETS) return 'range';
    for (let i = 0; i < times; i++) sets.push({ ...load(Number(m[3]), m[4]), reps: Number(m[2]) });
    rest = rest.replace(m[0], ' ');
  }
  // "80 kg 8 reps" / "80 kg and 8 reps" / "8 reps of 80 kg": both labelled, so nothing is ambiguous
  if (!sets.length) {
    m = rest.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT})\\s*(?:and|og|with|med|for|,)?\\s*(\\d+)\\s*(?:reps?|gange|gentagelser)\\b`))
      ?? null;
    if (m) { sets.push({ ...load(Number(m[1]), m[2]), reps: Number(m[3]) }); rest = rest.replace(m[0], ' '); }
  }
  // "80 kg x 8 x 3" / "80 for 8, 8 and 6"
  if (!sets.length) {
    m = rest.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT})?\\s*(?:x|for|by|gange)\\s*(\\d+)(?:\\s*x\\s*(\\d+))?(?!\\s*(?:min|sec|s\\b))`));
    // "80 x 8" with no unit cannot say which is the weight (3-term "80 x 8 x 3" is weight x reps x sets)
    if (m && !m[2] && !m[4] && /\d\s*(?:x|by)\s*\d/.test(m[0])) m = null;
    if (m) {
      const times = m[4] ? Number(m[4]) : 1;
      if (times < 1 || times > MAX_SETS) return 'range';
      for (let i = 0; i < times; i++) sets.push({ ...load(Number(m[1]), m[2]), reps: Number(m[3]) });
      rest = rest.replace(m[0], ' ');
      // "80 for 8, 8 and 6": bare numbers are more reps, unless a new set starts ("and 60 for 10")
      const more = m.index !== undefined ? s.slice(m.index + m[0].length).match(/^\s*(?:(?:,|&|and|og)\s*\d+(?!\.?\d*\s*(?:kg|kilos?|lbs?|pounds?|x|for|by|at|@|sets?))\s*)+/) : null;
      if (more) {
        for (const r of more[0].match(/\d+/g) ?? []) sets.push({ ...sets[0], reps: Number(r) });
        rest = rest.replace(more[0], ' ');
      }
      // "80 for 8, 80 for 7, 75 for 6": every further "weight for reps" is its own set
      for (;;) {
        const nx = rest.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT})?\\s*(?:for|gange)\\s*(\\d+)\\b(?!\\s*(?:min|sec|s\\b))`));
        if (!nx) break;
        sets.push({ ...load(Number(nx[1]), nx[2]), reps: Number(nx[3]) });
        rest = rest.replace(nx[0], ' ');
      }
    }
  }
  // "8, 8 and 6 reps at 80 kg"
  if (!sets.length) {
    m = rest.match(new RegExp(`(\\d+(?:(?:\\s*(?:,|&|and|og)\\s*|\\s+)\\d+)*)\\s*(?:reps?|gange|gentagelser)\\s*(?:at|of|af|with|@|med|paa|på)\\s*(\\d+(?:\\.\\d+)?)\\s*(${UNIT})?`));
    if (m) {
      for (const r of m[1].match(/\d+/g) ?? []) sets.push({ ...load(Number(m[2]), m[3]), reps: Number(r) });
      rest = rest.replace(m[0], ' ');
    }
  }
  // time and distance: "plank 60 seconds", "run 5 km in 25 minutes"
  if (!sets.length) {
    const dist = rest.match(/(\d+(?:\.\d+)?)\s*(km|kilometers?|kilometres?|miles?|mi|meters?|metres?|m)\b/);
    const dur = rest.match(/(\d+(?:\.\d+)?)\s*(seconds?|secs?|sek|sekunder|minutes?|minutter|minut|mins?|min|hours?|timer?|h\b)/);
    if (dist || dur) {
      const set: WorkoutSet = {};
      if (dist) {
        const v = Number(dist[1]);
        set.distanceM = /^km|kilo/.test(dist[2]) ? v * 1000 : /^mi/.test(dist[2]) ? v * M_PER_MI : v;
        rest = rest.replace(dist[0], ' ');
      }
      const d2 = rest.match(/(\d+(?:\.\d+)?)\s*(seconds?|secs?|sek|sekunder|minutes?|minutter|minut|mins?|min|hours?|timer?|h\b)/);
      if (d2) {
        const v = Number(d2[1]);
        set.durationSec = /^(sec|sek)/.test(d2[2]) ? v : /^(h|hour|time)/.test(d2[2]) ? v * 3600 : v * 60;
        rest = rest.replace(d2[0], ' ');
      }
      sets.push(set);
    }
  }
  // "10 reps" alone (bodyweight)
  if (!sets.length) {
    m = rest.match(/(\d+)\s*(?:reps?|gange|gentagelser)/);
    if (m) { sets.push({ reps: Number(m[1]) }); rest = rest.replace(m[0], ' '); }
  }
  const words = rest.replace(/\b(at|with|for|of|did|i did|log|add|a|an|the|reps?|sets?|in|i|og|and|på|paa|x)\b/g, ' ').replace(/[,&@]+/g, ' ').replace(/\s+/g, ' ').trim();
  // a number left over was not understood (a second set, a stray amount): do not drop it silently
  if (/\d/.test(words)) return null;
  const query = words.replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
  if (!sets.length) return null; // an exercise with no sets is not a workout phrase
  if (sets.some((set) => !validSet(set) || set.distanceM === 0 || set.durationSec === 0)) return 'range';
  return { raw: seg, query, sets }; // sets with no exercise ("80 for 7" after "bench 80 for 8, then") belong to the one before
}

export function parseWorkoutSegment(seg: string): WorkoutRow | null {
  const result = workoutSegment(seg);
  return result === 'range' ? null : result;
}

export function parseWorkoutText(text: string): { rows: WorkoutRow[]; unread: string[]; outOfRange?: true } {
  const rows: WorkoutRow[] = [];
  const unread: string[] = [];
  let outOfRange = false;
  for (const seg of splitExerciseSegments(text)) {
    const r = workoutSegment(seg);
    if (r === 'range') { outOfRange = true; unread.push(seg); continue; }
    if (r && !r.query) {
      // sets with no exercise name carry on from the exercise just before; with none before, they are not read
      const prev = rows[rows.length - 1];
      if (prev) { addSets(prev.sets, r.sets); prev.raw = `${prev.raw}; ${r.raw}`; } else unread.push(seg);
    } else if (r) rows.push(r); else unread.push(seg);
  }
  return { rows, unread, ...(outOfRange ? { outOfRange: true as const } : {}) };
}

// What people call a lift at the gym → its name in the catalog (folded). Scored a little above a plain tie.
const LIFT_ALIASES: Record<string, string> = {
  bench: 'barbell bench press', 'bench press': 'barbell bench press', baenkpres: 'barbell bench press', baenk: 'barbell bench press', 'flat bench': 'barbell bench press',
  rdl: 'romanian deadlift', rdls: 'romanian deadlift', 'romanian deadlifts': 'romanian deadlift', 'rumaensk dodloft': 'romanian deadlift',
  'pull up': 'pull-up', 'pull ups': 'pull-up', pullup: 'pull-up', pullups: 'pull-up', 'pull-ups': 'pull-up', pullop: 'pull-up', pullops: 'pull-up', kropshaevning: 'pull-up', kropshaevninger: 'pull-up',
  'chin up': 'chin-up', 'chin ups': 'chin-up', chinup: 'chin-up', chinups: 'chin-up', 'chin-ups': 'chin-up',
  squat: 'back squat', squats: 'back squat', 'barbell squat': 'back squat', knaeboj: 'back squat',
  ohp: 'overhead press', 'military press': 'overhead press', 'shoulder press': 'overhead press', skulderpres: 'overhead press',
  row: 'barbell row', rows: 'barbell row', 'bent over row': 'barbell row', 'bent over rows': 'barbell row', roning: 'barbell row',
  curl: 'barbell curl', curls: 'barbell curl', 'bicep curl': 'barbell curl', 'bicep curls': 'barbell curl', 'biceps curl': 'barbell curl', 'biceps curls': 'barbell curl',
  'dumbbell row': 'one arm dumbbell row', 'dumbbell rows': 'one arm dumbbell row', 'dumbbell squat': 'goblet squat', 'dumbbell squats': 'goblet squat', 'dumbbell lunge': 'walking lunge', 'dumbbell lunges': 'walking lunge', 'dumbbell rdl': 'romanian deadlift', 'dumbbell rdls': 'romanian deadlift', 'dumbbell deadlift': 'romanian deadlift', 'dumbbell deadlifts': 'romanian deadlift',
  'baenkpres med handvaegte': 'dumbbell bench press', handvaegtsbaenkpres: 'dumbbell bench press', 'skulderpres med handvaegte': 'dumbbell shoulder press', 'knaeboj med handvaegte': 'goblet squat', 'roning med handvaegt': 'one arm dumbbell row', 'roning med handvaegte': 'one arm dumbbell row',
  'skull crusher': 'skullcrusher', 'skull crushers': 'skullcrusher', skullcrushers: 'skullcrusher',
  ran: 'run', running: 'run', jog: 'run', jogged: 'run', jogging: 'run', lob: 'run', walked: 'walk', gaatur: 'walk', 'went for a run': 'run',
  'hanging knee raise': 'hanging leg raise', 'hanging knee raises': 'hanging leg raise', 'knee raise': 'hanging leg raise', 'knee raises': 'hanging leg raise', 'haengende knaeloft': 'hanging leg raise', knaeloft: 'hanging leg raise',
  'push up': 'push-up', 'push ups': 'push-up', pushup: 'push-up', pushups: 'push-up', 'press ups': 'push-up', armbojning: 'push-up', armbojninger: 'push-up', armstraekning: 'push-up', armstraekninger: 'push-up',
  cycled: 'cycling', biked: 'cycling', cycling: 'cycling', 'bike ride': 'cycling', rowed: 'rowing machine', rowing: 'rowing machine',
  dodloft: 'deadlift', 'dead lift': 'deadlift', deadlifts: 'deadlift',
};
const isBarbell = (e: CatalogExercise) => e.equipment[0] === 'barbell';
/** "dumbbell Romanian deadlift": the gear is said, and the lift is one the catalog has for that gear too. Folded, as `tokens` gives them. */
const GEAR_SAID: Record<string, string> = { barbell: 'barbell', stang: 'barbell', vaegtstang: 'barbell', dumbbell: 'dumbbell', handvaegt: 'dumbbell', handvaegte: 'dumbbell', kettlebell: 'kettlebell', cable: 'cable', kabel: 'cable', machine: 'machine', maskine: 'machine', smith: 'smith', band: 'band', elastik: 'band' };

/** A name's folded form and its words, worked out once: every exercise is looked at for every line somebody writes, and on a phone
 * that was seconds of folding for one sentence (GitHub's phone, 28 Dec: a sore shoulder in the first talk). */
const NAMES = new Map<string, { folded: string; words: string[] }>();
const named = (name: string) => { let n = NAMES.get(name); if (!n) NAMES.set(name, n = { folded: fold(name), words: tokens(name) }); return n; };

export interface ExerciseMatch { exercise: CatalogExercise; score: number }

export function matchExercises(query: string, pool: CatalogExercise[] = CATALOG, limit = 5): ExerciseMatch[] {
  // the short forms people write: "db bench"
  query = query.replace(/\bdbs?\b/giu, 'dumbbell').replace(/\bbb\b/giu, 'barbell');
  const q = tokens(query);
  if (!q.length || !pool.length) return [];
  const foldedQuery = fold(query);
  const alias = LIFT_ALIASES[foldedQuery];
  const foldedAlias = alias && fold(alias);
  // "ups" is "up" ("pull-ups" said, "Pull-up" in the catalog)
  const same = (x: string, t: string) => x === t || `${x}s` === t || `${t}s` === x;
  const out: ExerciseMatch[] = [];
  for (const exercise of pool) {
    let best = foldedAlias && named(exercise.name).folded === foldedAlias ? 0.86 : 0;
    const bare = q.filter((t) => !(GEAR_SAID[t] && (exercise.equipment as string[]).includes(GEAR_SAID[t])));
    for (const n of [exercise.name, exercise.nameDa ?? '', ...(exercise.aka ?? [])]) {
      if (!n) continue;
      const { folded, words: nt } = named(n);
      if (folded === foldedQuery) best = Math.max(best, 1);
      else if (q.every((t) => nt.some((x) => same(x, t)))) best = Math.max(best, 0.85 - Math.min(0.3, (nt.length - q.length) * 0.05));
      // the whole name beside its gear is that lift; a part of it ("dumbbell lunge": walking, reverse or lateral) is only close
      else if (bare.length && bare.length < q.length && bare.every((t) => nt.some((x) => same(x, t)))) best = Math.max(best, bare.length === nt.length ? 0.6 : 0.5);
      else {
        const hit = q.filter((t) => nt.some((x) => x.startsWith(t) || (x.length > 2 && t.startsWith(x)))).length;
        if (hit) best = Math.max(best, (hit / q.length) * 0.55);
      }
    }
    if (best >= 0.3) out.push({ exercise, score: best });
  }
  // a tie goes to the barbell lift (the one people mean by "bench" or "squat"), then the shorter name
  return out.sort((a, b) => b.score - a.score || Number(isBarbell(b.exercise)) - Number(isBarbell(a.exercise)) || a.exercise.name.length - b.exercise.name.length).slice(0, limit);
}

/** Sure enough to use without asking: a good match that clearly beats the next one. */
export const SURE = 0.55;
export const TIE = 0.06;
