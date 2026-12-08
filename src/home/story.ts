/**
 * What the home shows right now: one story, told by at most three slots (the line at the top left, the number standing
 * in the place, and the pill at the bottom). The rules are docs/DESIGN.md section 9; this file is those rules in code,
 * so the app decides in code and never by an AI. The Coach model may only reword `line` within its limits.
 *
 * Pure and offline: give it the facts, get the home. Times are local wall-clock minutes counted from a Monday 00:00
 * (day = floor(t / 1440), weekday = day % 7), so the rules never depend on a time zone. The caller keeps `seen`
 * (stories shown once) and records `seenKey` after the home has been in the foreground for 1.5 s.
 */

export type Lang = 'en' | 'da';
type Words = Record<Lang, string>;
type Slot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

interface Meal { name: Words; portion: Words; protein: number }
/** A meal he usually eats at this time: confirmed by him, or logged at least 4 times in this window in 14 days. */
interface UsualMeal { slot: Slot; at: number; meal: Meal; confirmed?: boolean; timesIn14Days: number }
interface FixedPoint { start: number; end?: number; label: Words }
interface KeyLift { lift: Words; kg: number; reps: number; why?: Words }
interface Session {
  id: string; name: Words; at: number; minutes: number; exercises?: number;
  /** The lift whose target the home may show; none for wrestling or anything without a target. */
  key?: KeyLift;
  /** A committed plan change for this session and its reason, written by the training engine. */
  change?: Words;
  done?: boolean; cancelled?: boolean;
}
interface Running {
  id: string; name: Words; phase: 'work' | 'rest';
  next: { lift: Words; kg: number; reps: number; set: number; of: number };
  restLeftS?: number; lastActivity: number;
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
    /** Today's slots that are logged, or that he answered ("other", "skipped"). */
    logged: Slot[];
    answered: Slot[];
  };
  sleep: {
    /** The most recent wake event (first unlock after 05:00), and the bedtime promise of this waking day. */
    lastWake?: number; bedtime?: number;
    lastNightMin?: number; usualMin?: number; nights?: number;
    /** Android's next alarm, if one is set. */
    alarmAt?: number;
  };
  notice?: { id: string; line: Words; num?: Num };
  /** Stories already shown once: key -> the visit that showed them. */
  seen: Record<string, string>;
  visit: string;
}
type Tab = 'train' | 'food' | 'health';
interface Num { value: string; unit?: string; label: Words; tab: Tab }
interface Pill {
  title: string; detail: string; button: string;
  action: 'log' | 'start' | 'done' | 'skip' | 'open';
  /** What the button changes, so a test (and Undo) can name it. */
  writes: string;
}
type StoryId =
  | 'first' | 'running' | 'trained' | 'start' | 'morning' | 'mealMissed' | 'behind' | 'mealNow'
  | 'before' | 'missed' | 'closed' | 'bedtime' | 'asleep' | 'notice' | 'quiet' | 'empty';
export interface Home { story: StoryId; line?: string; num?: { value: string; unit?: string; label: string; tab: Tab }; pill?: Pill; seenKey?: string }

const SLOT: Record<Slot, Words> = {
  breakfast: { en: 'breakfast', da: 'morgenmad' }, lunch: { en: 'lunch', da: 'frokost' },
  dinner: { en: 'dinner', da: 'aftensmad' }, snack: { en: 'snack', da: 'mellemmåltid' },
};
const WEEKDAY: Words[] = [
  { en: 'Monday', da: 'mandag' }, { en: 'Tuesday', da: 'tirsdag' }, { en: 'Wednesday', da: 'onsdag' },
  { en: 'Thursday', da: 'torsdag' }, { en: 'Friday', da: 'fredag' }, { en: 'Saturday', da: 'lørdag' }, { en: 'Sunday', da: 'søndag' },
];
const NB = ' ';
const day = (t: number) => Math.floor(t / 1440);
const hhmm = (t: number) => {
  const m = ((t % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const at = (t: number, l: Lang) => (l === 'en' ? `at ${hhmm(t)}` : `kl. ${hhmm(t)}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fmt = (n: number, l: Lang) => Math.round(n).toLocaleString(l === 'en' ? 'en-GB' : 'da-DK');
const dur = (min: number, l: Lang) => `${Math.floor(min / 60)}${NB}${l === 'en' ? 'h' : 't'} ${String(Math.round(min % 60)).padStart(2, '0')}`;
/** Two sentences become two lines; the app may break one sentence where the template puts " | ". */
const lines = (...s: string[]) => s.filter(Boolean).join(' ');

/** Is this meal "usual" enough to offer in one tap? */
const trusted = (u: UsualMeal) => u.confirmed === true || u.timesIn14Days >= 4;

export function home(f: Facts, l: Lang = 'en'): Home {
  const now = f.now;
  const today = day(now);
  const bed = f.sleep.bedtime;
  const asleep = bed !== undefined && now >= bed && (f.sleep.lastWake === undefined || f.sleep.lastWake < bed);
  const shown = (key: string) => f.seen[key] !== undefined && f.seen[key] !== f.visit;
  const w = (x: Words) => x[l];

  // 0. Nothing known yet.
  if (f.dataDays === 0) {
    return { story: 'first', line: l === 'en' ? 'What did you eat | or train today?' : 'Hvad har du spist | eller trænet i dag?' };
  }

  // 1. A workout is running: the pill is the workout, nothing else.
  if (f.running) {
    const r = f.running;
    const set = `${w(r.next.lift)}${NB}·${NB}${fmt(r.next.kg, l)}${NB}kg × ${r.next.reps}`;
    if (now - r.lastActivity > 45) {
      return { story: 'running', pill: {
        title: l === 'en' ? `${w(r.name)} is paused` : `${w(r.name)} er sat på pause`,
        detail: l === 'en' ? `Last set ${now - r.lastActivity} min ago` : `Sidste sæt for ${now - r.lastActivity} min siden`,
        button: l === 'en' ? 'Open' : 'Åbn', action: 'open', writes: 'nothing: opens the workout to resume or end it' } };
    }
    if (r.phase === 'rest') {
      const s = Math.max(0, r.restLeftS ?? 0);
      return { story: 'running', pill: {
        title: `${l === 'en' ? 'Rest' : 'Pause'} ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`,
        detail: `${l === 'en' ? 'Next' : 'Næste'}: ${set}`,
        button: l === 'en' ? 'Skip' : 'Spring over', action: 'skip', writes: 'ends this rest early; logs nothing' } };
    }
    return { story: 'running', pill: {
      title: set, detail: l === 'en' ? `Set ${r.next.set} of ${r.next.of}` : `Sæt ${r.next.set} af ${r.next.of}`,
      button: l === 'en' ? 'Done' : 'Færdig', action: 'done',
      writes: `logs set ${r.next.set}: ${r.next.lift.en} ${r.next.kg} kg × ${r.next.reps}, then starts the rest` } };
  }

  // 2. Just trained: the result, once, for 90 minutes.
  const fin = f.finished;
  if (fin && now - fin.endedAt >= 0 && now - fin.endedAt < 90 && !shown(`result:${fin.id}`)) {
    const k = fin.key;
    return {
      story: 'trained', seenKey: `result:${fin.id}`,
      line: fin.newPlace ? (l === 'en' ? `You made it to ${fin.newPlace}.` : `Du nåede til ${fin.newPlace}.`) : undefined,
      num: k ? { value: fmt(k.kg, l), unit: 'kg', tab: 'train',
        label: `${w(k.lift).toLowerCase()} · ${k.reps} reps, ${k.best ? (l === 'en' ? 'new best' : 'ny rekord')
          : k.targetKg !== undefined ? `${l === 'en' ? 'target' : 'mål'} ${fmt(k.targetKg, l)}${NB}kg` : (l === 'en' ? 'today' : 'i dag')}` } : undefined,
    };
  }

  // Today's next session that isn't done or cancelled, and its windows.
  const session = f.sessions
    .filter((s) => day(s.at) === today && !s.done && !s.cancelled)
    .sort((a, b) => a.at - b.at)[0];
  const startWindow = session && now >= session.at - 30 && now < session.at + 120 && !asleep;

  // 7 (start window). The session is due now: it beats meal prompts and routine.
  if (session && startWindow) return before(session, l, 'start');

  // After bedtime: the next fixed point, and the time to the alarm.
  if (asleep) {
    const next = nextFixedPoint(f, now);
    return asleepHome(f, l, next);
  }

  // 3. Morning: from waking until the day's first fixed point (at most 3 hours).
  const wake = f.sleep.lastWake;
  if (wake !== undefined && day(wake) === today && now >= wake) {
    const first = f.fixed.filter((p) => p.start > wake).sort((a, b) => a.start - b.start)[0];
    const end = Math.min(first ? first.start : Infinity, wake + 180);
    if (now < end) {
      const parts: string[] = [];
      const change = session?.change;
      if (change) parts.push(w(change));
      else {
        if (first && day(first.start) === today) {
          const mins = first.start - now;
          parts.push(mins <= 60 ? `${w(first.label)} ${l === 'en' ? 'in' : 'om'} ${mins}${NB}min.` : `${w(first.label)} ${at(first.start, l)}.`);
        }
        parts.push(session ? `${w(session.name)} ${at(session.at, l)}.` : (l === 'en' ? 'Rest day.' : 'Hviledag.'));
      }
      const s = f.sleep;
      const short = s.lastNightMin !== undefined && s.usualMin !== undefined && (s.nights ?? 0) >= 7 && s.lastNightMin <= s.usualMin - 60;
      const meal = mealDue(f, 'now');
      return {
        story: 'morning', line: lines(...parts),
        num: short ? { value: dur(s.lastNightMin!, l), tab: 'health',
          label: `${l === 'en' ? 'sleep last night · usual' : 'søvn i nat · normalt'} ${dur(s.usualMin!, l)}` } : undefined,
        pill: meal ? logPill(meal, l) : undefined,
      };
    }
  }

  // 4. A usual meal's window passed with nothing logged: ask, never count it as zero.
  const missed = mealDue(f, 'late');
  if (missed) {
    const soon = session && session.at > now && session.at - now <= 180;
    return {
      story: 'mealMissed',
      line: lines(l === 'en' ? `Did you eat ${SLOT[missed.slot].en}?` : `Spiste du ${SLOT[missed.slot].da}?`,
        soon ? `${w(session!.name)} ${l === 'en' ? 'is' : 'er'} ${at(session!.at, l)}.` : ''),
      pill: logPill(missed, l),
    };
  }

  // 5. Behind on the goal: after 18:00, earlier meals settled, and the usual meals still to come won't reach it.
  const goal = f.food.proteinGoal;
  const minute = ((now % 1440) + 1440) % 1440;
  const settled = (u: UsualMeal) => f.food.logged.includes(u.slot) || f.food.answered.includes(u.slot);
  const usual = f.food.usual.filter(trusted).sort((a, b) => a.at - b.at);
  const toCome = usual.filter((u) => !settled(u) && (bed === undefined || dayAt(today, u.at) < bed));
  const earlierSettled = usual.filter((u) => dayAt(today, u.at) + 45 < now).every(settled);
  if (goal !== undefined && minute >= 18 * 60 && earlierSettled) {
    const projected = f.food.proteinLogged + toCome.reduce((a, u) => a + u.meal.protein, 0);
    const left = goal - f.food.proteinLogged;
    if (projected < goal - 5 && left > 0) {
      const short = goal - projected;
      const extra = f.food.extras.filter((e) => e.protein >= short).sort((a, b) => a.protein - b.protein)[0];
      const next = toCome[0];
      const num: Num = { value: fmt(left, l), unit: 'g', tab: 'food', label: { en: `protein left · goal ${fmt(goal, 'en')}${NB}g`, da: `protein tilbage · mål ${fmt(goal, 'da')}${NB}g` } };
      let line: string; let pill: Pill | undefined;
      if (next && extra) {
        line = l === 'en' ? `${cap(SLOT[next.slot].en)} and a ${w(extra.name).toLowerCase()} | get you there.` : `${cap(SLOT[next.slot].da)} og en ${w(extra.name).toLowerCase()} | får dig i mål.`;
        pill = logPill(next, l);
      } else if (!next && extra) {
        line = l === 'en' ? `A ${w(extra.name).toLowerCase()} gets you there.` : `En ${w(extra.name).toLowerCase()} får dig i mål.`;
        pill = mealPill(extra, l, 'extra');
      } else if (next) {
        line = l === 'en' ? `${cap(SLOT[next.slot].en)} still leaves you | ${fmt(short, l)}${NB}g short.` : `Efter ${SLOT[next.slot].da} mangler | du stadig ${fmt(short, l)}${NB}g.`;
        pill = logPill(next, l);
      } else {
        line = l === 'en' ? `Today ends ${fmt(short, l)}${NB}g short.` : `I dag ender ${fmt(short, l)}${NB}g under.`;
      }
      return { story: 'behind', line, num: { ...num, label: w(num.label) }, pill };
    }
  }

  // 6. A usual meal is due now.
  const meal = mealDue(f, 'now');
  if (meal) {
    let line: string | undefined;
    if (session && session.at > now && session.at - now >= 60 && session.at - now <= 240) {
      const h = Math.round((session.at - now) / 60);
      line = l === 'en' ? `${w(session.name)} is in ${h} hours. | Good time for ${SLOT[meal.slot].en}.` : `${w(session.name)} er om ${h} timer. | God tid til ${SLOT[meal.slot].da}.`;
    } else if (goal !== undefined && f.food.proteinLogged < goal && f.food.proteinLogged + meal.meal.protein >= goal) {
      line = l === 'en' ? `This ${SLOT[meal.slot].en} gets you | to your protein goal.` : `Denne ${SLOT[meal.slot].da} når | dit proteinmål.`;
    }
    return { story: 'mealNow', line, pill: logPill(meal, l) };
  }

  // 7. Before training: up to 3 hours ahead, but not while he's at work or in class.
  if (session && now < session.at - 30) {
    let lead = session.at - 180;
    for (const p of f.fixed) if (p.end !== undefined && p.start < session.at && p.end > lead) lead = Math.max(lead, p.end);
    if (now >= lead) return before(session, l, 'before');
  }

  // 8. A session that didn't happen.
  const open = f.sessions.filter((s) => day(s.at) === today && !s.done && !s.cancelled && now >= s.at + 120).sort((a, b) => a.at - b.at)[0];
  if (open) {
    const late = minute >= 21 * 60;
    return {
      story: 'missed',
      line: late ? (l === 'en' ? `${w(open.name)} didn't happen today.` : `${w(open.name)} blev ikke til noget i dag.`)
        : (l === 'en' ? `${w(open.name)} is still open today.` : `${w(open.name)} er stadig åben i dag.`),
      pill: late ? undefined : startPill(open, l),
    };
  }

  // 9 and 10. The evening: the day's result once, then bed and why.
  if (bed !== undefined && now >= bed - 90 && now < bed) {
    const tomorrow = nextFixedPoint(f, bed);
    const line = lines(l === 'en' ? `Bed by ${hhmm(bed)}.` : `Seng kl. ${hhmm(bed)}.`, tomorrow ? `${w(tomorrow.label)} ${at(tomorrow.start, l)}.` : '');
    const allSettled = usual.filter((u) => day(dayAt(today, u.at)) === today).every(settled);
    const key = `close:${today}`;
    if (goal !== undefined && allSettled && usual.length > 0 && !shown(key)) {
      return { story: 'closed', line, seenKey: key,
        num: { value: fmt(f.food.proteinLogged, l), unit: 'g', tab: 'food', label: l === 'en' ? `protein today · goal ${fmt(goal, l)}${NB}g` : `protein i dag · mål ${fmt(goal, l)}${NB}g` } };
    }
    return { story: 'bedtime', line };
  }

  // 12. One Coach notice a day, in a quiet moment.
  if (f.notice && !shown(`notice:${f.notice.id}`)) {
    const n = f.notice.num;
    return { story: 'notice', line: w(f.notice.line), seenKey: `notice:${f.notice.id}`, num: n ? { value: n.value, unit: n.unit, tab: n.tab, label: w(n.label) } : undefined };
  }

  // 13. Quiet: the next fixed point, or ask once what's on, then the place alone.
  const next = nextSessionLine(f, now, l);
  if (next) {
    const rest = !session && f.sessions.some((s) => s.at > now);
    return { story: 'quiet', line: rest ? lines(l === 'en' ? 'Rest day.' : 'Hviledag.', next) : next };
  }
  const ask = `ask:${today}`;
  if (!shown(ask)) return { story: 'quiet', seenKey: ask, line: l === 'en' ? 'Anything planned today?' : 'Noget planlagt i dag?' };
  return { story: 'empty' };
}

function asleepHome(f: Facts, l: Lang, next: FixedPoint | undefined): Home {
  const w = (x: Words) => x[l];
  const alarm = f.sleep.alarmAt;
  return {
    story: 'asleep',
    line: next ? `${w(next.label)} ${at(next.start, l)}.` : nextSessionLine(f, f.now, l) ?? (l === 'en' ? 'Tomorrow is free.' : 'I morgen er fri.'),
    num: alarm !== undefined && alarm > f.now
      ? { value: dur(alarm - f.now, l), tab: 'health', label: l === 'en' ? `until your alarm · ${hhmm(alarm)}` : `til dit vækkeur · ${hhmm(alarm)}` }
      : undefined,
  };
}

function before(s: Session, l: Lang, story: 'start' | 'before'): Home {
  const k = s.key;
  return {
    story,
    line: k?.why?.[l],
    num: k ? { value: fmt(k.kg, l), unit: 'kg', tab: 'train', label: `${k.lift[l].toLowerCase()} · ${l === 'en' ? 'target for' : 'mål for'} ${k.reps} reps` } : undefined,
    pill: startPill(s, l),
  };
}

function startPill(s: Session, l: Lang): Pill {
  const bits = [s.exercises ? (l === 'en' ? `${s.exercises} exercises` : `${s.exercises} øvelser`) : '', `${s.minutes}${NB}min`].filter(Boolean);
  return { title: s.name[l], detail: bits.join(' · '), button: 'Start', action: 'start', writes: `starts ${s.name.en} (${s.id})` };
}

function logPill(u: UsualMeal, l: Lang): Pill { return mealPill(u.meal, l, u.slot); }
function mealPill(m: Meal, l: Lang, slot: Slot | 'extra'): Pill {
  return {
    title: m.name[l], detail: `${m.portion[l]} · ${m.protein}${NB}g protein`, button: 'Log', action: 'log',
    writes: `logs ${m.name.en}, ${m.portion.en}, ${m.protein} g protein, as ${slot}`,
  };
}

const dayAt = (d: number, minuteOfDay: number) => d * 1440 + minuteOfDay;

/** The usual meal whose window is now ('now': its time ±45 min) or just passed unanswered ('late': from 45 min after
 * its time until the next meal's window or 3 hours after it). Food prompts end at bedtime. */
function mealDue(f: Facts, kind: 'now' | 'late'): UsualMeal | undefined {
  const today = day(f.now);
  if (f.sleep.bedtime !== undefined && f.now >= f.sleep.bedtime) return undefined;
  const usual = f.food.usual.filter(trusted).sort((a, b) => a.at - b.at);
  const open = usual.filter((u) => !f.food.logged.includes(u.slot) && !f.food.answered.includes(u.slot));
  for (const u of kind === 'now' ? open : [...open].reverse()) {
    const t = dayAt(today, u.at);
    if (kind === 'now' && f.now >= t - 45 && f.now <= t + 45) return u;
    if (kind === 'late') {
      const nextMeal = usual.find((v) => v.at > u.at);
      const end = Math.min(t + 180, nextMeal ? dayAt(today, nextMeal.at) - 45 : Infinity);
      if (f.now > t + 45 && f.now < end) return u;
    }
  }
  return undefined;
}

function nextFixedPoint(f: Facts, after: number): FixedPoint | undefined {
  return f.fixed.filter((p) => p.start > after).sort((a, b) => a.start - b.start)[0];
}

function nextSessionLine(f: Facts, now: number, l: Lang): string | undefined {
  const s = f.sessions.filter((x) => x.at > now && !x.done && !x.cancelled).sort((a, b) => a.at - b.at)[0];
  if (!s) return undefined;
  const d = day(s.at) - day(now);
  const when = d === 0 ? at(s.at, l) : d === 1 ? `${l === 'en' ? 'tomorrow' : 'i morgen'} ${at(s.at, l)}`
    : `${l === 'en' ? 'on ' : ''}${WEEKDAY[day(s.at) % 7][l]} ${at(s.at, l)}`;
  return `${s.name[l]} ${when}.`;
}
