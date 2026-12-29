/**
 * The home's brief: a few plain sentences on what's going on right now, and the next thing to do (the card at the
 * bottom; his pick on 3 Dec: "start today's workout, log a meal, weigh in. One tap does it"). Both follow the
 * moment (time of day, training or rest, how far food and water are), obeying the 2 Dec logging-gap rule:
 * missing food logs are unknown, never 0 eaten, and unconfigured targets are never invented.
 */
import { EXAMPLE, type HomeNumbers } from './numbers';

export type Sky = 'morning' | 'day' | 'evening';

export interface Moment {
  /** Shown small above the brief, e.g. "Wednesday, 08:10". */
  when: string;
  sky: Sky;
  /** The brief: a short headline, then one or two plain sentences under it. */
  title: string;
  body: string;
  next: { label: string; title: string; detail: string; action: string };
  /** The numbers this moment is about, so the widgets under it tell the same story. */
  d: HomeNumbers;
}

export interface MomentInput { d: HomeNumbers; hour: number; when: string }

const n = (v: number) => Math.round(v).toLocaleString('en-GB');
const litres = (ml: number) => (ml / 1000).toLocaleString('en-GB', { maximumFractionDigits: 2 });

export const skyAt = (hour: number): Sky => (hour < 11 ? 'morning' : hour < 17 ? 'day' : 'evening');

/** A number keeps its unit on the same line ("300 kcal" never leaves "kcal" alone on the next one; review, 6 Dec). */
const keep = (t: string) => t.replace(/(\d) (kcal|g|ml|L|litres|kg|min|h)\b/g, '$1\u00A0$2');

export function moment(i: MomentInput): Moment {
  const m = draft(i);
  return { ...m, title: keep(m.title), body: keep(m.body), next: { ...m.next, title: keep(m.next.title), detail: keep(m.next.detail) } };
}

function draft({ d, hour, when }: MomentInput): Moment {
  const trainedToday = d.trainedToday;
  const sky = skyAt(hour);
  const hasFood = d.foodEntriesToday > 0;
  const hasKcalGoal = d.kcalGoal != null && d.kcalLeft != null;
  const proteinLeft = d.proteinGoal != null ? Math.max(0, d.proteinGoal - d.protein) : null;
  const waterBehind = d.waterGoalMl != null && d.waterMl > 0
    && d.waterMl < d.waterGoalMl * Math.min(1, Math.max(0, (hour - 7) / 13)) - 500;
  const w = d.workout;

  // A workout is open (Train shows it, and it comes back after a restart): it is under way, whatever the plan says.
  if (d.trainingNow) {
    return {
      when, sky, d,
      title: `${d.trainingNow} under way.`,
      body: 'Your workout is still open. Pick it up where you left off, and finish it when you are done.',
      next: { label: 'Next', title: d.trainingNow, detail: 'Still open', action: 'Resume' },
    };
  }

  if (w && !trainedToday) {
    if (hour < 11) {
      const morningBody = hasFood && hasKcalGoal && proteinLeft != null
        ? `Good morning. You've got ${n(Math.max(0, d.kcalLeft!))} kcal and ${n(proteinLeft)} g of protein left on your targets today.`
        : d.kcalGoal != null && d.proteinGoal != null
          ? `Good morning. Aim for ${n(d.kcalGoal)} kcal and ${n(d.proteinGoal)} g of protein today, starting with a proper breakfast.`
          : `Good morning. Start with a proper breakfast so you're fuelled for ${w.name}.`;
      return {
        when, sky, d,
        title: `${w.name} today.`,
        body: morningBody,
        next: d.weighedToday
          ? { label: 'Next', title: 'Breakfast', detail: 'Start the day with protein and carbs', action: 'Log food' }
          : { label: 'Next', title: 'Weigh in', detail: d.weightKg != null ? `Before breakfast · last ${d.weightKg.toLocaleString('en-GB')} kg` : 'Before breakfast', action: 'Weigh in' },
      };
    }
    // Logging-gap rule: when no food is logged today, never assume 0 eaten or invent targets.
    if (!hasFood) {
      return {
        when, sky, d,
        title: `${w.name} is still ahead.`,
        body: `No food logged yet today. If you haven't eaten recently, grab a quick snack before you train; ${w.detail}.`,
        next: { label: 'Next', title: `Start ${w.name}`, detail: w.detail, action: 'Start' },
      };
    }
    const behind = hasKcalGoal && d.kcalLeft! > d.kcalGoal! * 0.6;
    return {
      when, sky, d,
      title: `${w.name} is still ahead.`,
      body: behind
        ? `Logged so far leaves ${n(d.kcalLeft!)} kcal${d.proteinGoal != null ? ` and ${n(proteinLeft!)} g protein` : ''} on your target. Eat something before you train if that's all you've had.`
        : `You're fuelled and ready for it. ${w.detail}.`,
      next: behind
        ? { label: 'Next', title: `A snack before ${w.name}`, detail: 'Yoghurt and a banana, about 300 kcal', action: 'Log food' }
        : { label: 'Next', title: `Start ${w.name}`, detail: w.detail, action: 'Start' },
    };
  }

  if (trainedToday) {
    const postBody = hasFood && hasKcalGoal && proteinLeft != null
      ? `${n(Math.max(0, d.kcalLeft!))} kcal and ${n(proteinLeft)} g of protein left on your targets: a proper dinner closes the day.`
      : `Good work getting ${w?.name ?? 'training'} in. Eat a proper meal with protein and recover well.`;
    const postDetail = hasFood && hasKcalGoal
      ? `About ${n(Math.max(0, d.kcalLeft!))} kcal left on target`
      : 'Protein and carbs to recover';
    return {
      when, sky, d,
      title: `${w?.name ?? 'Training'} done.`,
      body: postBody,
      next: { label: 'Next', title: 'Dinner', detail: postDetail, action: 'Log food' },
    };
  }

  // Rest day (or a sport day without a gym routine). Missing logs are never treated as 0 eaten.
  if (!hasFood && d.waterMl === 0) {
    return {
      when, sky, d,
      title: d.sport ? `${d.sport} today, no gym.` : 'Rest day.',
      body: hour < 17
        ? 'Nothing logged yet today. Eat well, drink plenty and let your body recover.'
        : 'Nothing logged today. If you ate, add it now while you remember; then rest well.',
      next: {
        label: 'Next',
        title: hour < 11 ? 'Breakfast' : hour < 17 ? 'Your next meal' : "Today's meals",
        detail: d.kcalGoal != null && d.proteinGoal != null
          ? `${n(d.kcalGoal)} kcal and ${n(d.proteinGoal)} g of protein to aim for`
          : 'Log a meal when you want to track today',
        action: 'Log food',
      },
    };
  }
  if (!hasFood) {
    return {
      when, sky, d,
      title: d.sport ? `${d.sport} today, no gym.` : 'Rest day.',
      body: waterBehind
        ? `Water is at ${litres(d.waterMl)} of ${litres(d.waterGoalMl!)} litres, and no food is logged yet today. Drink up and recover well.`
        : 'No food logged yet today. Eat well, stay hydrated and let your body recover.',
      next: waterBehind
        ? { label: 'Next', title: 'A glass of water', detail: `${litres(Math.max(0, d.waterGoalMl! - d.waterMl))} litres to go today`, action: 'Add water' }
        : { label: 'Next', title: 'Ask Coach', detail: 'Check recovery or adjust your week', action: 'Coach' },
    };
  }
  return {
    when, sky, d,
    title: d.sport ? `${d.sport} today, no gym.` : 'Rest day.',
    body: waterBehind
      ? `Water is behind, ${litres(d.waterMl)} of ${litres(d.waterGoalMl!)} litres, so drink up, eat well and let your legs recover.`
      : hasKcalGoal
        ? `Eat well, walk a little and let your body recover. ${n(Math.max(0, d.kcalLeft!))} kcal left on target today.`
        : `Eat well, walk a little and let your body recover. ${n(d.kcalLogged)} kcal logged so far.`,
    next: waterBehind
      ? { label: 'Next', title: 'A glass of water', detail: `${litres(Math.max(0, d.waterGoalMl! - d.waterMl))} litres to go today`, action: 'Add water' }
      : { label: 'Next', title: 'Your next meal', detail: hasKcalGoal ? `${n(Math.max(0, d.kcalLeft!))} kcal left` : `${n(d.kcalLogged)} kcal logged`, action: 'Log food' },
  };
}

/**
 * Example moments Omar can tap through, so he can see the brief change through a day without waiting for it. Each is a
 * day with something in it (a share of his own goals eaten and drunk), so the widgets under it have something to draw;
 * with nothing logged they all read 0 (his phone, 6 Dec). His own weigh-ins and goals are kept when there are any.
 */
export function exampleMoments(d: HomeNumbers): Moment[] {
  const pull = d.workout ?? { name: 'Pull', detail: '5 exercises · about 25 min' };
  const kcalGoal = d.kcalGoal ?? 2500;
  const proteinGoal = d.proteinGoal ?? 160;
  const waterGoalMl = d.waterGoalMl ?? 3000;
  const body = d.weights.length >= 2 ? {} : { weightKg: EXAMPLE.weightKg, weights: EXAMPLE.weights };
  // His watch's numbers when it has synced, else example ones; steps grow through the day.
  const watch = d.health.sleepMin != null || d.health.steps != null;
  const day = (entries: number, eaten: number, protein: number, water: number, steps: number) => {
    const kcalLogged = Math.round(kcalGoal * eaten);
    return {
      foodEntriesToday: entries, kcalLogged, kcalLeft: kcalGoal - kcalLogged, kcalGoal,
      protein: Math.round(proteinGoal * protein), proteinGoal,
      waterMl: Math.round((waterGoalMl * water) / 250) * 250, waterGoalMl,
      health: watch ? d.health : { ...EXAMPLE.health, steps },
    };
  };
  return [
    moment({ d: { ...d, trainingNow: null, ...body, workout: pull, ...day(0, 0, 0, 0, 840), trainedToday: false, weighedToday: false }, hour: 8, when: 'Example · 08:10' }),
    moment({ d: { ...d, trainingNow: null, ...body, workout: pull, ...day(2, 0.3, 0.35, 0.4, 6420), trainedToday: false, weighedToday: true }, hour: 15, when: 'Example · 15:30' }),
    moment({ d: { ...d, trainingNow: null, ...body, workout: pull, ...day(3, 0.75, 0.75, 0.8, 11250), trainedToday: true, weighedToday: true }, hour: 20, when: 'Example · 20:15' }),
    moment({ d: { ...d, trainingNow: null, ...body, workout: null, sport: null, ...day(1, 0.45, 0.4, 0.45, 4310), trainedToday: false, weighedToday: true }, hour: 13, when: 'Example · rest day, 13:00' }),
  ];
}
