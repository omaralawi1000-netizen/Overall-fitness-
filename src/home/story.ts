/**
 * What the home shows right now: one story, told by at most three slots (the line at the top left, the number standing
 * in the place, and the pill at the bottom). The rules are docs/DESIGN.md section 9; this file is those rules in code,
 * so the app decides in code and never by an AI. The Coach model may only reword `line` within its limits.
 *
 * Pure and offline: give it the facts, get the home. Schedule times are local wall-clock minutes counted from a Monday
 * 00:00 (day = floor(t / 1440), weekday = day % 7). Running timers (rest, inactivity) come from the workout core, which
 * counts them on an elapsed clock, so a clock change never bends them. The caller keeps `seen` (stories shown once):
 * it records `seenKey` with the visit after the home has been in the foreground for 1.5 s, and keeps the story it drew
 * for the rest of that visit even if its window passes while he looks (no flicker), until he acts or a workout starts.
 */

export type Lang = 'en' | 'da';
type Words = Record<Lang, string>;
type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

interface Meal { name: Words; portion: Words; protein: number }
/** A meal he usually eats at this time: confirmed by him, or logged at least 4 times in this window in 14 days. */
interface UsualMeal {
  slot: Slot; at: number; meal: Meal; confirmed?: boolean; timesIn14Days: number;
  /** On his data: the logged food the one-tap Log copies, exactly as he last ate it. */
  ref?: string;
}
/** Something fixed in his day. `busy`: work or class, when he can't act on training. */
interface FixedPoint { start: number; end?: number; label: Words; busy?: boolean }
interface KeyLift { lift: Words; kg: number; reps: number; why?: Words }
interface Session {
  id: string; name: Words; at: number; minutes?: number; exercises?: number;
  /** Planned for that day with no time saved (his plan has days, not hours): `at` is the day's 00:00. Never "due" by the
   * clock; today it offers Start from 05:00 to 21:00, then says once that none was logged. */
  anytime?: boolean;
  /** The lift whose target the home may show; none for wrestling or anything without a target. */
  key?: KeyLift;
  /** A plan change for this session and its reason, written by the training engine once the change is saved. */
  change?: Words;
  done?: boolean; cancelled?: boolean;
}
interface Running {
  id: string; name: Words;
  /** 'practice': a timed session with no sets (wrestling); 'work' / 'rest': a lifting session. */
  phase: 'work' | 'rest' | 'practice';
  /** kg is absent for a set without a load (pull-ups at bodyweight). */
  next?: { setId: string; lift: Words; kg?: number; reps: number; set: number; of: number };
  restLeftS?: number;
  /** The set that started this rest, as the workout core records it (session.rest.afterSetId). */
  restAfterSetId?: string;
  /** Elapsed minutes since the last tick (lifting) and since the start (practice), from the workout core. */
  idleMin: number; elapsedMin: number;
}
interface Finished {
  id: string; name: Words; endedAt: number;
  key?: { lift: Words; kg: number; reps: number; targetKg?: number; best?: boolean };
  /** Set when this workout flew him to a new place. */
  newPlace?: string;
}
export interface Facts {
  now: number;
  /** Days with any data. 0 = the very first open. */
  dataDays: number;
  fixed: FixedPoint[];
  sessions: Session[];
  running?: Running;
  finished?: Finished;
  food: {
    proteinGoal?: number;
    proteinLogged: number;
    usual: UsualMeal[];
    /** Saved portions he eats as extras (skyr), offered only when one closes a gap. */
    extras: Meal[];
    /** Today's slots: logged with a known amount, skipped, or eaten with an unknown amount. All three settle the slot;
     * only `unknown` stops the home from claiming a total or a gap. */
    logged: Slot[]; skipped: Slot[]; unknown: Slot[];
    /** Tomorrow's slots already settled in any of those three ways (a meal just after midnight, answered before it). */
    tomorrowSettled?: Slot[];
    /** Usual meals just after midnight that still count on today's food day (before his day-start hour) and are not yet
     *  settled: tonight's protein includes them. */
    tonightToCome?: Slot[];
  };
  sleep: {
    /** The most recent wake event (first unlock after a night's sleep), and the bedtime promise of this waking day. */
    lastWake?: number; bedtime?: number;
    lastNightMin?: number; usualMin?: number; nights?: number;
    /** Android's next alarm, if one is set: its wall-clock time for display and the minutes left on an elapsed clock. */
    alarm?: { at: number; inMin: number };
  };
  notice?: { id: string; line: Words; num?: Num };
  /** His most recent finished workout, any day: the home's last true thing to say when nothing is planned. */
  lastWorkout?: { name: Words; endedAt: number };
  /** Stories already shown once: key -> the visit that showed them. */
  seen: Record<string, string>;
  visit: string;
}
type Tab = 'train' | 'food' | 'health';
interface Num { value: string; unit?: string; label: Words; tab: Tab; spoken?: Words }
/** What a button does, bound to the exact thing it showed, so pressing it (and Undo) never looks the story up again. */
type Command =
  | { kind: 'logMeal'; day: number; slot: Slot | 'extra'; meal: string; portion: string; protein: number; ref?: string }
  | { kind: 'start'; sessionId: string }
  | { kind: 'doneSet'; workoutId: string; setId: string; set: number; lift: string; kg?: number; reps: number }
  | { kind: 'skipRest'; workoutId: string; afterSetId: string }
  | { kind: 'open' | 'end'; workoutId: string };
interface Pill {
  /** `detail` is left out when there is nothing true to say: the pill then shows its title alone. */
  title: string; detail?: string; button: string; cmd: Command;
  /** Meal pills: tapping the title opens a small sheet (something else, skipped, not sure how much). */
  titleOpens?: 'mealSheet';
}
type StoryId =
  | 'first' | 'running' | 'trained' | 'start' | 'morning' | 'mealMissed' | 'behind' | 'mealNow'
  | 'before' | 'missed' | 'closed' | 'bedtime' | 'asleep' | 'notice' | 'quiet' | 'empty';
export interface Home {
  story: StoryId; line?: string;
  num?: { value: string; unit?: string; label: string; tab: Tab; spoken: string };
  pill?: Pill; seenKey?: string;
}

const SLOT: Record<Slot, Words> = {
  breakfast: { en: 'breakfast', da: 'morgenmad' }, lunch: { en: 'lunch', da: 'frokost' },
  dinner: { en: 'dinner', da: 'aftensmad' }, snack: { en: 'snack', da: 'mellemmåltid' },
};
/** Danish "the dinner": the definite form each slot takes. */
const SLOT_DA_DEF: Record<Slot, string> = { breakfast: 'morgenmaden', lunch: 'frokosten', dinner: 'aftensmaden', snack: 'mellemmåltidet' };
const WEEKDAY: Words[] = [
  { en: 'Monday', da: 'mandag' }, { en: 'Tuesday', da: 'tirsdag' }, { en: 'Wednesday', da: 'onsdag' },
  { en: 'Thursday', da: 'torsdag' }, { en: 'Friday', da: 'fredag' }, { en: 'Saturday', da: 'lørdag' }, { en: 'Sunday', da: 'søndag' },
];
const NB = ' ';
const day = (t: number) => Math.floor(t / 1440);
/** A session with no time saved offers Start in these waking hours of its day (minutes of the day). */
const ANYTIME = { from: 5 * 60, until: 21 * 60 } as const;
const hhmm = (t: number) => {
  const m = ((t % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const at = (t: number, l: Lang) => (l === 'en' ? `at ${hhmm(t)}` : `kl. ${hhmm(t)}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Numbers as he reads them: "1,460" / "1.460", and a 62.5 kg load stays 62.5 (never rounded to what he didn't lift). */
const fmt = (n: number, l: Lang) => n.toLocaleString(l === 'en' ? 'en-GB' : 'da-DK', { maximumFractionDigits: 1 });
const dur = (min: number, l: Lang) => `${Math.floor(min / 60)}${NB}${l === 'en' ? 'h' : 't'} ${String(Math.round(min % 60)).padStart(2, '0')}`;
const spokenDur = (min: number, l: Lang) => {
  const h = Math.floor(min / 60); const m = Math.round(min % 60);
  return l === 'en' ? `${h} hours ${m} minutes` : `${h} timer ${m} minutter`;
};
/** Sentences become lines; " | " marks where one sentence breaks into two lines. */
const lines = (...s: string[]) => s.filter(Boolean).join(' ');
const num = (n: Omit<NonNullable<Home['num']>, 'spoken'>, spoken?: string): Home['num'] =>
  ({ ...n, spoken: spoken ?? `${n.label}: ${n.value}${n.unit ? ` ${n.unit}` : ''}` });

/** Is this meal "usual" enough to offer in one tap? */
const trusted = (u: UsualMeal) => u.confirmed === true || u.timesIn14Days >= 4;

export function home(f: Facts, l: Lang = 'en'): Home {
  const now = f.now;
  const today = day(now);
  const minute = ((now % 1440) + 1440) % 1440;
  const bed = bedOf(f);
  const asleep = bed !== undefined && now >= bed;
  const shown = (key: string) => f.seen[key] !== undefined && f.seen[key] !== f.visit;
  const w = (x: Words) => x[l];
  const todays = f.sessions.filter((s) => day(s.at) === today);
  const open = todays.filter((s) => !s.done && !s.cancelled).sort((a, b) => a.at - b.at);
  const food = f.food;
  const settled = (s: Slot) => food.logged.includes(s) || food.skipped.includes(s) || food.unknown.includes(s);
  const usual = food.usual.filter(trusted).sort((a, b) => a.at - b.at);
  const goal = food.proteinGoal;

  // 0. Nothing known yet: the one habit that matters. Leaves at the first log.
  if (f.dataDays === 0) {
    return { story: 'first', line: l === 'en' ? 'Tell the Coach what you | ate or trained today.' : 'Fortæl Coachen, hvad du | har spist eller trænet i dag.' };
  }

  // A session due now (30 min before to 2 h after its time, across midnight). With two due, the one closest to its start wins.
  const due = f.sessions.filter((s) => !s.anytime && !s.done && !s.cancelled && s.id !== f.running?.id && now >= s.at - 30 && now < s.at + 120).sort((a, b) => Math.abs(a.at - now) - Math.abs(b.at - now))[0];

  // 1. A workout is running: the pill is the workout, nothing else. A lift left idle 45+ min yields to the night and to
  // a session that is due now (it waits in Train).
  const r = f.running;
  const stale = r !== undefined && r.phase !== 'practice' && r.idleMin > 45;
  if (r && (r.phase === 'practice' || !(stale && (asleep || due)))) {
    if (r.phase === 'practice') {
      return { story: 'running', pill: {
        title: w(r.name), detail: l === 'en' ? `In progress · ${r.elapsedMin}${NB}min` : `I gang · ${r.elapsedMin}${NB}min`,
        button: l === 'en' ? 'End' : 'Slut', cmd: { kind: 'end', workoutId: r.id } } };
    }
    if (r.idleMin > 45 || !r.next) {
      return { story: 'running', pill: {
        title: l === 'en' ? `${w(r.name)} is paused` : `${w(r.name)} er sat på pause`,
        detail: l === 'en' ? `Last set ${r.idleMin}${NB}min ago` : `Sidste sæt for ${r.idleMin}${NB}min siden`,
        button: l === 'en' ? 'Open' : 'Åbn', cmd: { kind: 'open', workoutId: r.id } } };
    }
    const n = r.next;
    const set = n.kg !== undefined ? `${w(n.lift)}${NB}·${NB}${fmt(n.kg, l)}${NB}kg × ${n.reps}` : `${w(n.lift)} × ${n.reps}`;
    if (r.phase === 'rest' && r.restAfterSetId) {
      const s = Math.max(0, r.restLeftS ?? 0);
      return { story: 'running', pill: {
        title: `${l === 'en' ? 'Rest' : 'Pause'} ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`,
        detail: `${l === 'en' ? 'Next' : 'Næste'}: ${set}`,
        button: l === 'en' ? 'Skip' : 'Spring over', cmd: { kind: 'skipRest', workoutId: r.id, afterSetId: r.restAfterSetId } } };
    }
    return { story: 'running', pill: {
      title: set, detail: l === 'en' ? `Set ${n.set} of ${n.of}` : `Sæt ${n.set} af ${n.of}`,
      button: l === 'en' ? 'Done' : 'Færdig',
      cmd: { kind: 'doneSet', workoutId: r.id, setId: n.setId, set: n.set, lift: n.lift.en, kg: n.kg, reps: n.reps } } };
  }

  // 2. Just trained: the result, once, for 90 minutes. Only when there is something to say, and not over a session
  // that is due now.
  const fin = f.finished;
  if (fin && (fin.newPlace || fin.key) && !due && now - fin.endedAt >= 0 && now - fin.endedAt < 90 && !shown(`result:${fin.id}`)) {
    const k = fin.key;
    const verdict = k && (k.best ? (l === 'en' ? 'new best' : 'ny rekord')
      : k.targetKg !== undefined ? `${l === 'en' ? 'target' : 'mål'} ${fmt(k.targetKg, l)}${NB}kg` : (l === 'en' ? 'today' : 'i dag'));
    return {
      story: 'trained', seenKey: `result:${fin.id}`,
      line: fin.newPlace ? (l === 'en' ? `You made it to ${fin.newPlace}.` : `Du nåede til ${fin.newPlace}.`) : undefined,
      num: k ? num({ value: fmt(k.kg, l), unit: 'kg', tab: 'train',
        label: `${w(k.lift).toLowerCase()} · ${k.reps} ${l === 'en' ? 'reps' : 'gentagelser'}, ${verdict}` }) : undefined,
    };
  }

  // 3. A session is due now: it beats meal prompts and routine.
  if (due && !asleep) return before(due, l, 'start');

  // 4. After bedtime: the next fixed point, and the time to the alarm.
  if (asleep) return asleepHome(f, l);

  // 5. Morning: from waking until the day's first fixed point (at most 3 hours).
  const wake = f.sleep.lastWake;
  if (wake !== undefined && now >= wake && now - wake < 180) {
    const first = f.fixed.filter((p) => p.start > wake).sort((a, b) => a.start - b.start)[0];
    const end = Math.min(first ? first.start : Infinity, wake + 180);
    if (now < end) {
      const parts: string[] = [];
      const change = open.find((s) => s.change)?.change;
      if (change) parts.push(w(change));
      else {
        if (first && first.start - wake < 18 * 60) {
          const mins = first.start - now;
          parts.push(mins <= 60 ? `${w(first.label)} ${l === 'en' ? 'in' : 'om'} ${mins}${NB}min.` : `${w(first.label)} ${at(first.start, l)}.`);
        }
        if (open[0]) parts.push(`${w(open[0].name)} ${open[0].anytime ? (l === 'en' ? 'today' : 'i dag') : at(open[0].at, l)}.`);
        else if (todays.length === 0 && f.sessions.some((x) => x.at > now)) parts.push(l === 'en' ? 'Rest day.' : 'Hviledag.');
      }
      const s = f.sleep;
      const short = s.lastNightMin !== undefined && s.usualMin !== undefined && (s.nights ?? 0) >= 7 && s.lastNightMin <= s.usualMin - 60;
      const meal = mealDue(f, 'now');
      if (parts.length || short || meal?.u.slot === 'breakfast') return {
        story: 'morning', line: parts.length ? lines(...parts) : undefined,
        num: short ? num({ value: dur(s.lastNightMin!, l), tab: 'health',
          label: `${l === 'en' ? 'sleep last night · usual' : 'søvn i nat · normalt'} ${dur(s.usualMin!, l)}` },
          `${l === 'en' ? 'Sleep last night' : 'Søvn i nat'}: ${spokenDur(s.lastNightMin!, l)}`) : undefined,
        pill: meal?.u.slot === 'breakfast' ? logPill(meal.u, l, meal.d) : undefined,
      };
    }
  }

  // The session that gives a meal its reason: the next one today, within 4 hours.
  const soon = open.find((s) => !s.anytime && s.at > now && s.at - now <= 240);

  // 6. A usual meal's window passed with nothing logged: ask, never count it as zero.
  const missed = mealDue(f, 'late');
  if (missed) {
    const reason = soon && soon.at - now <= 180 ? `${w(soon.name)} ${l === 'en' ? 'is' : 'er'} ${at(soon.at, l)}.` : '';
    return {
      story: 'mealMissed',
      line: lines(l === 'en' ? `Did you eat ${SLOT[missed.u.slot].en}?` : `Spiste du ${SLOT[missed.u.slot].da}?`, reason),
      pill: logPill(missed.u, l, missed.d),
    };
  }

  // 7. Behind on the goal: after 18:00, every earlier meal settled with a known amount, and the usual meals still to
  // come miss the goal by 5 g or more. Only once his usual meals are known: without them a meal he didn't log can't be
  // told from one he didn't eat, and the gap would count it as zero.
  const tonight = food.tonightToCome ?? [];
  const when = (u: UsualMeal) => dayAt(tonight.includes(u.slot) ? today + 1 : today, u.at);
  const toCome = usual.filter((u) => (tonight.includes(u.slot) || !settled(u.slot)) && (bed === undefined || when(u) < bed))
    .sort((a, b) => when(a) - when(b));
  const earlier = usual.filter((u) => dayAt(today, u.at) + 45 < now);
  const known = food.unknown.length === 0;
  if (goal !== undefined && usual.length > 0 && minute >= 18 * 60 && known && food.logged.length > 0 && earlier.every((u) => settled(u.slot))) {
    const projected = food.proteinLogged + toCome.reduce((a, u) => a + u.meal.protein, 0);
    const left = goal - food.proteinLogged;
    const key = `behind:${today}`;
    if (projected <= goal - 5 && left > 0) {
      const gap = goal - projected;
      const extra = food.extras.filter((e) => e.protein >= gap).sort((a, b) => a.protein - b.protein)[0];
      const next = toCome[0];
      const nowMeal = mealDue(f, 'now'), nextDue = next && nowMeal?.u === next && nowMeal.d === today;
      const n = num({ value: fmt(left, l), unit: 'g', tab: 'food',
        label: l === 'en' ? `protein left · goal ${fmt(goal, l)}${NB}g` : `protein tilbage · mål ${fmt(goal, l)}${NB}g` });
      const meal = next ? SLOT[next.slot] : undefined;
      if (next && extra && toCome.length === 1) {
        return { story: 'behind', num: n, pill: nextDue ? logPill(next, l, today) : undefined,
          line: l === 'en' ? `${cap(meal!.en)} and a ${w(extra.name).toLowerCase()} | get you there.` : `${cap(meal!.da)} og en ${w(extra.name).toLowerCase()} | får dig i mål.` };
      }
      if (!next && extra) {
        return { story: 'behind', num: n, pill: mealPill(extra, l, 'extra', today),
          line: l === 'en' ? `A ${w(extra.name).toLowerCase()} gets you there.` : `En ${w(extra.name).toLowerCase()} får dig i mål.` };
      }
      // Nothing closes it: say it once, then let the evening go on.
      if (!shown(key)) {
        return { story: 'behind', num: n, seenKey: key, pill: nextDue ? logPill(next!, l, today) : undefined,
          line: next && toCome.length === 1 ? (l === 'en' ? `${cap(meal!.en)} alone won't | close it today.` : `${cap(meal!.da)} alene | når det ikke i dag.`) : undefined };
      }
    }
  }

  // 8. A usual meal is due now.
  const dueMeal = mealDue(f, 'now');
  if (dueMeal) {
    const meal = dueMeal.u;
    let line: string | undefined;
    if (soon && soon.at - now >= 60) {
      const h = Math.round((soon.at - now) / 60);
      const hrs = l === 'en' ? `${h} ${h === 1 ? 'hour' : 'hours'}` : `${h} ${h === 1 ? 'time' : 'timer'}`;
      line = l === 'en' ? `${w(soon.name)} is in ${hrs}. | Good time for ${SLOT[meal.slot].en}.` : `${w(soon.name)} er om ${hrs}. | God tid til ${SLOT[meal.slot].da}.`;
    } else if (dueMeal.d === today && goal !== undefined && known && food.proteinLogged < goal && food.proteinLogged + meal.meal.protein >= goal
      && toCome.length === 1) {
      line = l === 'en' ? `This ${SLOT[meal.slot].en} gets you | to your protein goal.` : `Med ${SLOT_DA_DEF[meal.slot]} når du | dit proteinmål.`;
    }
    return { story: 'mealNow', line, pill: logPill(meal, l, dueMeal.d) };
  }

  // 9. Before training: up to 3 hours ahead, but only once work or class is over.
  // Across midnight too: a lift at 00:15 is prepared for from 21:15.
  const upcoming = f.sessions.filter((s) => !s.anytime && !s.done && !s.cancelled && s.id !== f.running?.id && now < s.at - 30)
    .sort((a, b) => a.at - b.at)[0];
  if (upcoming) {
    let lead = upcoming.at - 180;
    for (const p of f.fixed) if (p.busy && p.end !== undefined && p.start < upcoming.at && p.end > lead) lead = Math.max(lead, p.end);
    if (now >= lead) return before(upcoming, l, 'before');
  }

  // 9b. Today's session with no time saved: Start through the waking day (meals and timed sessions come first).
  const anyToday = open.find((s) => s.anytime && s.id !== f.running?.id);
  if (anyToday && minute >= ANYTIME.from && minute < ANYTIME.until) return before(anyToday, l, 'before');

  // 10. A session that didn't happen: still possible before 21:00; after, said once and let go. One with no time saved
  // is only "not logged" once its day is over (21:00).
  const gone = open.filter((s) => (s.anytime ? minute >= ANYTIME.until : now >= s.at + 120)).sort((a, b) => b.at - a.at)[0];
  if (gone) {
    if (minute < 21 * 60) {
      return { story: 'missed', line: l === 'en' ? `No ${w(gone.name)} logged yet.` : `Ingen ${w(gone.name)} logget endnu.`, pill: startPill(gone, l) };
    }
    if (!shown(`missed:${gone.id}`)) {
      return { story: 'missed', seenKey: `missed:${gone.id}`,
        line: l === 'en' ? `No ${w(gone.name)} logged today.` : `Ingen ${w(gone.name)} logget i dag.` };
    }
  }

  // 11. The evening: bed and why; the day's total once, only for a day with no gaps in it.
  if (bed !== undefined && now >= bed - 90 && now < bed) {
    const tomorrow = nextFixedPoint(f, bed);
    const wakeDay = day(bed) + (((bed % 1440) + 1440) % 1440 < 12 * 60 ? 0 : 1);
    const line = lines(l === 'en' ? `Bed by ${hhmm(bed)}.` : `Seng kl. ${hhmm(bed)}.`, tomorrow ? pointLine(tomorrow, wakeDay, l) : '');
    const key = `close:${today}`;
    const complete = usual.length > 0 && usual.every((u) => food.logged.includes(u.slot) || food.skipped.includes(u.slot));
    if (goal !== undefined && known && complete && !shown(key)) {
      return { story: 'closed', line, seenKey: key,
        num: num({ value: fmt(food.proteinLogged, l), unit: 'g', tab: 'food', label: l === 'en' ? `protein today · goal ${fmt(goal, l)}${NB}g` : `protein i dag · mål ${fmt(goal, l)}${NB}g` }) };
    }
    return { story: 'bedtime', line };
  }

  // 12. At most one Coach notice a day, in a quiet moment.
  // Two facts: this notice was delivered (any day), and today's one notice is used (by any notice).
  const delivered = (id: string) => Object.entries(f.seen).some(([k, v]) => k.startsWith('notice@') && k.endsWith(`:${id}`) && v !== f.visit);
  const usedToday = Object.entries(f.seen).some(([k, v]) => k.startsWith(`notice@${today}:`) && (v !== f.visit || !k.endsWith(`:${f.notice?.id}`)));
  if (f.notice && !delivered(f.notice.id) && !usedToday) {
    const n = f.notice.num;
    return { story: 'notice', line: w(f.notice.line), seenKey: `notice@${today}:${f.notice.id}`,
      num: n ? num({ value: n.value, unit: n.unit, tab: n.tab, label: w(n.label) }, n.spoken?.[l]) : undefined };
  }

  // 13. Quiet: the nearest thing still ahead, or ask once what's on, then the place alone.
  const fixedToday = f.fixed.filter((p) => p.start > now && day(p.start) === today).sort((a, b) => a.start - b.start)[0];
  const nextS = f.sessions.filter((x) => x.at > now && !x.done && !x.cancelled).sort((a, b) => a.at - b.at)[0];
  if (fixedToday && (!nextS || fixedToday.start < nextS.at)) return { story: 'quiet', line: `${w(fixedToday.label)} ${at(fixedToday.start, l)}.` };
  if (anyToday && minute < ANYTIME.from) return { story: 'quiet', line: sessionLine(anyToday, now, l) };
  if (nextS) {
    const rest = todays.length === 0;
    return { story: 'quiet', line: lines(rest ? (l === 'en' ? 'Rest day.' : 'Hviledag.') : '', sessionLine(nextS, now, l)) };
  }
  const ask = `ask:${today}`;
  if (!shown(ask)) return { story: 'quiet', seenKey: ask, line: l === 'en' ? 'Anything planned today?' : 'Noget planlagt i dag?' };
  return lastThing(f, l);
}

/**
 * Never empty (his 6 Dec rule): with nothing planned and the question asked, one true thing from what is known. Today's
 * food first (only what he logged, and only with every amount known), then his last workout and how long ago, else the
 * one habit that fills the home: telling the Coach.
 */
function lastThing(f: Facts, l: Lang): Home {
  const fd = f.food;
  if (fd.logged.length > 0 && fd.unknown.length === 0 && fd.proteinLogged > 0) {
    const goal = fd.proteinGoal;
    return { story: 'quiet', num: num({ value: fmt(fd.proteinLogged, l), unit: 'g', tab: 'food',
      label: l === 'en' ? `protein logged today${goal !== undefined ? ` · goal ${fmt(goal, l)}${NB}g` : ''}`
        : `protein logget i dag${goal !== undefined ? ` · mål ${fmt(goal, l)}${NB}g` : ''}` }) };
  }
  const w = f.lastWorkout;
  if (w && w.endedAt <= f.now) {
    const d = day(f.now) - day(w.endedAt);
    const ago = d === 0 ? (l === 'en' ? 'today' : 'i dag') : d === 1 ? (l === 'en' ? 'yesterday' : 'i går')
      : l === 'en' ? `${d} days ago` : `for ${d} dage siden`;
    return { story: 'quiet', line: l === 'en' ? `Last workout: | ${w.name.en}, ${ago}.` : `Seneste træning: | ${w.name.da}, ${ago}.` };
  }
  return { story: 'quiet', line: l === 'en' ? 'Tell the Coach what you | ate or trained today.' : 'Fortæl Coachen, hvad du | har spist eller trænet i dag.' };
}

function asleepHome(f: Facts, l: Lang): Home {
  const now = f.now;
  const alarm = f.sleep.alarm;
  // The day he wakes into: the alarm's day when one is set, else today after midnight or tomorrow before it.
  const wakeDay = alarm ? day(alarm.at) : day(now) + (((now % 1440) + 1440) % 1440 < 12 * 60 ? 0 : 1);
  const next = nextFixedPoint(f, now);
  const nextS = f.sessions.filter((x) => x.at > now && !x.done && !x.cancelled).sort((a, b) => a.at - b.at)[0];
  let line: string;
  if (next) line = pointLine(next, wakeDay, l);
  else if (nextS) line = sessionLine(nextS, now, l);
  else line = l === 'en' ? `No plans saved for ${WEEKDAY[wakeDay % 7].en}.` : `Ingen planer gemt for ${WEEKDAY[wakeDay % 7].da}.`;
  return {
    story: 'asleep', line,
    num: alarm && alarm.inMin > 0
      ? num({ value: dur(alarm.inMin, l), tab: 'health', label: l === 'en' ? `until your alarm · ${hhmm(alarm.at)}` : `til dit vækkeur · ${hhmm(alarm.at)}` },
        `${spokenDur(alarm.inMin, l)} ${l === 'en' ? 'until your alarm at' : 'til dit vækkeur kl.'} ${hhmm(alarm.at)}`)
      : undefined,
  };
}

function before(s: Session, l: Lang, story: 'start' | 'before'): Home {
  const k = s.key;
  return {
    story,
    line: k?.why?.[l],
    num: k ? num({ value: fmt(k.kg, l), unit: 'kg', tab: 'train',
      label: `${k.lift[l].toLowerCase()} · ${l === 'en' ? 'target for' : 'mål for'} ${k.reps} ${l === 'en' ? 'reps' : 'gentagelser'}` }) : undefined,
    pill: startPill(s, l),
  };
}

function startPill(s: Session, l: Lang): Pill {
  const bits = [s.exercises ? (l === 'en' ? `${s.exercises} ${s.exercises === 1 ? 'exercise' : 'exercises'}` : `${s.exercises} ${s.exercises === 1 ? 'øvelse' : 'øvelser'}`) : '', s.minutes ? `${s.minutes}${NB}min` : ''].filter(Boolean);
  return { title: s.name[l], detail: bits.join(' · ') || undefined, button: 'Start', cmd: { kind: 'start', sessionId: s.id } };
}

function logPill(u: UsualMeal, l: Lang, d: number): Pill {
  const p = mealPill(u.meal, l, u.slot, d);
  return u.ref && p.cmd.kind === 'logMeal' ? { ...p, cmd: { ...p.cmd, ref: u.ref } } : p;
}
function mealPill(m: Meal, l: Lang, slot: Slot | 'extra', d: number): Pill {
  return {
    title: m.name[l], detail: [m.portion[l], `${m.protein}${NB}g protein`].filter(Boolean).join(' · '), button: 'Log', titleOpens: 'mealSheet',
    cmd: { kind: 'logMeal', day: d, slot, meal: m.name.en, portion: m.portion.en, protein: m.protein },
  };
}

/** The bedtime promise, while it still belongs to this waking day: one that lies before his last wake is last night's
 * (an early shift woke him after it), so it no longer ends anything. */
function bedOf(f: Facts): number | undefined {
  const b = f.sleep.bedtime, w = f.sleep.lastWake;
  return b !== undefined && (w === undefined || w < b) ? b : undefined;
}

const dayAt = (d: number, minuteOfDay: number) => d * 1440 + minuteOfDay;

/** The usual meal whose window is now ('now': its time ±45 min) or just passed unsettled ('late': from 45 min after
 * its time until the next meal's window or 3 hours after it), with the day it belongs to. Food prompts end at bedtime.
 * A window can open before midnight for a meal just after it (a 00:15 snack is due from 23:30); that meal belongs to
 * tomorrow, where nothing is settled yet. A window still open after midnight for yesterday's meal is left alone: the
 * food facts are today's, so whether it was settled is not known. */
function mealDue(f: Facts, kind: 'now' | 'late'): { u: UsualMeal; d: number } | undefined {
  const today = day(f.now);
  const bed = bedOf(f);
  if (bed !== undefined && f.now >= bed) return undefined;
  const fd = f.food;
  const usual = fd.usual.filter(trusted).sort((a, b) => a.at - b.at);
  const open = usual.filter((u) => !fd.logged.includes(u.slot) && !fd.skipped.includes(u.slot) && !fd.unknown.includes(u.slot));
  for (const u of kind === 'now' ? open : [...open].reverse()) {
    const t = dayAt(today, u.at);
    if (kind === 'now' && f.now >= t - 45 && f.now <= t + 45) return { u, d: today };
    if (kind === 'late') {
      const nextMeal = usual.find((v) => v.at > u.at);
      const nextAt = nextMeal ? dayAt(today, nextMeal.at) : dayAt(today + 1, usual[0].at);   // after the last: tomorrow's first
      const end = Math.min(t + 180, nextAt - 45);
      if (f.now > t + 45 && f.now < end) return { u, d: today };
    }
  }
  if (kind === 'now') {
    const u = usual.find((v) => f.now >= dayAt(today + 1, v.at) - 45 && !(fd.tomorrowSettled ?? []).includes(v.slot));
    if (u) return { u, d: today + 1 };
  }
  return undefined;
}

/** "Work at 07:00." on the day he wakes into; "Work on Monday at 07:00." for anything later. */
function pointLine(p: FixedPoint, wakeDay: number, l: Lang): string {
  if (day(p.start) === wakeDay) return `${p.label[l]} ${at(p.start, l)}.`;
  const wd = WEEKDAY[day(p.start) % 7][l];
  return l === 'en' ? `${p.label.en} on ${wd} ${at(p.start, l)}.` : `${p.label.da} ${wd} ${at(p.start, l)}.`;
}

function nextFixedPoint(f: Facts, after: number): FixedPoint | undefined {
  return f.fixed.filter((p) => p.start > after).sort((a, b) => a.start - b.start)[0];
}

function sessionLine(s: Session, now: number, l: Lang): string {
  const d = day(s.at) - day(now);
  if (s.anytime) {
    const on = d === 0 ? (l === 'en' ? 'today' : 'i dag') : d === 1 ? (l === 'en' ? 'tomorrow' : 'i morgen') : `${l === 'en' ? 'on ' : ''}${WEEKDAY[day(s.at) % 7][l]}`;
    return `${s.name[l]} ${on}.`;
  }
  const when = d === 0 ? at(s.at, l) : d === 1 ? `${l === 'en' ? 'tomorrow' : 'i morgen'} ${at(s.at, l)}`
    : `${l === 'en' ? 'on ' : ''}${WEEKDAY[day(s.at) % 7][l]} ${at(s.at, l)}`;
  return `${s.name[l]} ${when}.`;
}
