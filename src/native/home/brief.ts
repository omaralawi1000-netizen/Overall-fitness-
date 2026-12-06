/**
 * The home's brief: a few plain sentences on what's going on right now, and the next thing to do (the card at the
 * bottom; his pick on 3 Dec: "start today's workout, log a meal, weigh in. One tap does it"). Both follow the
 * moment (time of day, training or rest, how far food and water are), as Omar asked on 3 Dec: "the brief is dynamic,
 * you know, based on what's going on". Written by rules for now; the Coach writes it once it is in the app.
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
  const proteinLeft = Math.max(0, d.proteinGoal - d.protein);
  const waterBehind = d.waterMl < d.waterGoalMl * Math.min(1, Math.max(0, (hour - 7) / 13)) - 500;
  const w = d.workout;

  if (w && !trainedToday) {
    if (hour < 11) {
      return {
        when, sky, d,
        title: `${w.name} today.`,
        body: `Good morning. You've got ${n(d.kcalLeft)} kcal and ${n(proteinLeft)} g of protein to fit in, so start with a proper breakfast.`,
        next: d.weighedToday
          ? { label: 'Next', title: 'Breakfast', detail: 'About 600 kcal and 40 g of protein', action: 'Log food' }
          : { label: 'Next', title: 'Weigh in', detail: d.weightKg != null ? `Before breakfast · last ${d.weightKg.toLocaleString('en-GB')} kg` : 'Before breakfast', action: 'Weigh in' },
      };
    }
    const behind = d.kcalLeft > d.kcalGoal * 0.6;
    return {
      when, sky, d,
      title: `${w.name} is still ahead.`,
      body: behind
        ? `You have ${n(d.kcalLeft)} kcal to eat and ${d.protein > 0 ? `you're only ${n(d.protein)} g into your protein` : 'no protein in yet'}, so eat something before you train.`
        : `You've eaten well, so you're ready for it. ${w.detail}.`,
      next: behind
        ? { label: 'Next', title: `A snack before ${w.name}`, detail: 'Yoghurt and a banana, about 300 kcal', action: 'Log food' }
        : { label: 'Next', title: `Start ${w.name}`, detail: w.detail, action: 'Start' },
    };
  }

  if (trainedToday) {
    return {
      when, sky, d,
      title: `${w?.name ?? 'Training'} done.`,
      body: `${n(Math.max(0, d.kcalLeft))} kcal and ${n(proteinLeft)} g of protein left: a proper dinner closes the day.`,
      next: { label: 'Next', title: 'Dinner', detail: `About ${n(Math.max(0, d.kcalLeft))} kcal`, action: 'Log food' },
    };
  }

  // Rest day (or a sport day without a gym routine). With nothing logged yet today it says so plainly, instead of
  // calling every number "behind" (it read as nagging at 20:00 on his phone, 3 Dec, when he simply hadn't logged).
  const nothingLogged = d.kcalLeft >= d.kcalGoal && d.protein === 0 && d.waterMl === 0;
  if (nothingLogged) {
    return {
      when, sky, d,
      title: d.sport ? `${d.sport} today, no gym.` : 'Rest day.',
      body: hour < 17
        ? 'Nothing logged yet today. Eat well, drink plenty and let your body recover.'
        : 'Nothing logged today. If you ate, add it now while you remember; then rest well.',
      next: { label: 'Next', title: hour < 11 ? 'Breakfast' : hour < 17 ? 'Your next meal' : "Today's meals", detail: `${n(d.kcalGoal)} kcal and ${n(d.proteinGoal)} g of protein to aim for`, action: 'Log food' },
    };
  }
  return {
    when, sky, d,
    title: d.sport ? `${d.sport} today, no gym.` : 'Rest day.',
    body: waterBehind
      ? `Water is behind, ${litres(d.waterMl)} of ${litres(d.waterGoalMl)} litres, so drink up, eat well and let your legs recover.`
      : `Eat well, walk a little and let your body recover. ${n(d.kcalLeft)} kcal left today.`,
    next: waterBehind
      ? { label: 'Next', title: 'A glass of water', detail: `${litres(Math.max(0, d.waterGoalMl - d.waterMl))} litres to go today`, action: 'Add water' }
      : { label: 'Next', title: 'Your next meal', detail: `${n(d.kcalLeft)} kcal left`, action: 'Log food' },
  };
}

/**
 * Example moments Omar can tap through, so he can see the brief change through a day without waiting for it. Each is a
 * day with something in it (a share of his own goals eaten and drunk), so the widgets under it have something to draw;
 * with nothing logged they all read 0 (his phone, 6 Dec). His own weigh-ins are kept when there are any.
 */
export function exampleMoments(d: HomeNumbers): Moment[] {
  const pull = d.workout ?? { name: 'Pull', detail: '5 exercises · about 25 min' };
  const body = d.weights.length >= 2 ? {} : { weightKg: EXAMPLE.weightKg, weights: EXAMPLE.weights };
  // His watch's numbers when it has synced, else example ones; steps grow through the day.
  const watch = d.health.sleepMin != null || d.health.steps != null;
  const day = (eaten: number, protein: number, water: number, steps: number) => ({
    kcalLeft: Math.round(d.kcalGoal * (1 - eaten)), protein: Math.round(d.proteinGoal * protein),
    waterMl: Math.round((d.waterGoalMl * water) / 250) * 250,
    health: watch ? d.health : { ...EXAMPLE.health, steps },
  });
  return [
    moment({ d: { ...d, ...body, workout: pull, ...day(0, 0, 0, 840), trainedToday: false, weighedToday: false }, hour: 8, when: 'Example · 08:10' }),
    moment({ d: { ...d, ...body, workout: pull, ...day(0.3, 0.35, 0.4, 6420), trainedToday: false, weighedToday: true }, hour: 15, when: 'Example · 15:30' }),
    moment({ d: { ...d, ...body, workout: pull, ...day(0.75, 0.75, 0.8, 11250), trainedToday: true, weighedToday: true }, hour: 20, when: 'Example · 20:15' }),
    moment({ d: { ...d, ...body, workout: null, sport: null, ...day(0.45, 0.4, 0.45, 4310), trainedToday: false, weighedToday: true }, hour: 13, when: 'Example · rest day, 13:00' }),
  ];
}
