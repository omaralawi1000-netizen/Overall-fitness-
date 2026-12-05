/**
 * The home's brief: a few plain sentences on what's going on right now, and the next thing to do (the card at the
 * bottom; his pick on 3 Dec: "start today's workout, log a meal, weigh in. One tap does it"). Both follow the
 * moment (time of day, training or rest, how far food and water are), obeying the 2 Dec logging-gap rule:
 * missing food logs are unknown, never 0 eaten, and unconfigured targets are never invented.
 */
import type { HomeNumbers } from './numbers';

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

export function moment({ d, hour, when }: MomentInput): Moment {
  const trainedToday = d.trainedToday;
  const sky = skyAt(hour);
  const hasFood = d.foodEntriesToday > 0;
  const hasKcalGoal = d.kcalGoal != null && d.kcalLeft != null;
  const proteinLeft = d.proteinGoal != null ? Math.max(0, d.proteinGoal - d.protein) : null;
  const waterBehind = d.waterGoalMl != null && d.waterMl > 0
    && d.waterMl < d.waterGoalMl * Math.min(1, Math.max(0, (hour - 7) / 13)) - 500;
  const w = d.workout;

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

/** Example moments Omar can tap through, so he can see the brief change through a day without waiting for it. */
export function exampleMoments(d: HomeNumbers): Moment[] {
  const pull = d.workout ?? { name: 'Pull', detail: '5 exercises · about 25 min' };
  const kcalGoal = d.kcalGoal ?? 2500;
  const proteinGoal = d.proteinGoal ?? 160;
  const waterGoalMl = d.waterGoalMl ?? 3000;
  const base: HomeNumbers = { ...d, kcalGoal, proteinGoal, waterGoalMl };
  return [
    moment({ d: { ...base, workout: pull, foodEntriesToday: 0, kcalLogged: 0, kcalLeft: kcalGoal, protein: 0, trainedToday: false, weighedToday: false }, hour: 8, when: 'Example · 08:10' }),
    moment({ d: { ...base, workout: pull, foodEntriesToday: 2, kcalLogged: 660, kcalLeft: kcalGoal - 660, protein: 64, trainedToday: false }, hour: 15, when: 'Example · 15:30' }),
    moment({ d: { ...base, workout: pull, foodEntriesToday: 3, kcalLogged: kcalGoal - 620, kcalLeft: 620, protein: 120, trainedToday: true }, hour: 20, when: 'Example · 20:15' }),
    moment({ d: { ...base, workout: null, sport: null, foodEntriesToday: 1, kcalLogged: 700, kcalLeft: kcalGoal - 700, waterMl: 750, trainedToday: false }, hour: 13, when: 'Example · rest day, 13:00' }),
  ];
}
