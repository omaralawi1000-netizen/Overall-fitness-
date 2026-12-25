/**
 * Verified chart series computed purely from engine records for the Coach's `show` field
 * (`CHARTS` in src/coach/coach.ts). Code computes every point directly from saved records so
 * the model only chooses which chart to show and never supplies chart numbers.
 */
import type { AnyRecord, Bodyweight, FoodLog, Settings } from '../engine/model';
import { recordedWeighIns } from '../engine/bodyweight';
import { dailyFoods } from '../engine/planned-meals';
import { addDays, dayKeyAt, diffDays } from '../engine/time';
import { fmtNum, kgToDisplay, type WeightUnit } from '../engine/units';
import { SPORT_WORDS } from '../engine/week-words';
import { sumFoods } from '../food/totals';
import { addUp, readTraining, type Practice } from '../progress/read';
import type { Chart } from './coach';
import { trainingFacts, type LiftFact } from './training-facts';
import { byText } from '../engine/util';

export interface ChartPoint {
  label: string;
  value: number;
  detail: string;
}

export interface ChartData {
  kind: Chart;
  title: string;
  subtitle: string;
  unit: string;
  points: ChartPoint[];
  /** Optional reference target line (e.g. protein target or calorie target). */
  target?: number;
}

/** as many bars as a card on a phone has room for */
const CHART_WEEKS = 8;
const dayOf = (r: AnyRecord, dayStart: number) => r.day ?? dayKeyAt(r.at, r.tz, dayStart);
const shortDay = (day: string) => `${Number(day.slice(8))}/${Number(day.slice(5, 7))}`;

function pickLift(lifts: LiftFact[], question?: string): LiftFact | undefined {
  if (!lifts.length) return undefined;
  const q = question?.toLowerCase() ?? '';
  if (q) {
    const named = lifts.find((l) => q.includes(l.exercise.toLowerCase()) || l.exercise.toLowerCase().split(/\s+/).some((w) => w.length >= 4 && q.includes(w)));
    if (named && named.best.length >= 2) return named;
  }
  return [...lifts].filter((l) => l.best.length >= 2).sort((a, b) => b.best.length - a.best.length)[0];
}

/** Build verified chart data for `kind`, or `null` when there is not enough recorded history yet. */
export function buildChartData(
  kind: Chart,
  records: AnyRecord[],
  o: { now: number; tz: string; lang?: 'en' | 'da'; question?: string },
): ChartData | null {
  const da = o.lang === 'da';
  const settings = records.find((r): r is Settings => r.kind === 'settings' && !r.deleted);
  const dayStart = settings?.dayStartHour ?? 0;
  const today = dayKeyAt(o.now, o.tz, dayStart);

  if (kind === 'lift-progress') {
    const tf = trainingFacts(records, { today, dayStart, now: o.now, tz: o.tz });
    const lift = pickLift(tf.lifts, o.question);
    if (!lift || lift.best.length < 2) return null;
    const recent = lift.best.slice(-8);
    const points: ChartPoint[] = recent.map((b) => ({
      label: shortDay(b.day),
      value: Math.round(b.kg * (1 + b.reps / 30) * 10) / 10,
      detail: `${b.kg} kg × ${b.reps}`,
    }));
    const first = recent[0];
    const last = recent.at(-1)!;
    const statusLabel = lift.status === 'up'
      ? (da ? 'stiger' : 'trending up')
      : lift.status === 'down'
        ? (da ? 'falder' : 'dipping')
        : lift.status === 'stalled'
          ? (da ? 'fladet ud' : 'plateaued')
          : (da ? 'stabil' : 'steady');
    return {
      kind,
      title: lift.exercise,
      subtitle: `${first.kg}×${first.reps} → ${last.kg}×${last.reps} · ${statusLabel}`,
      unit: 'kg e1RM',
      points,
    };
  }

  if (kind === 'sessions-weeks') {
    const tf = trainingFacts(records, { today, dayStart, now: o.now, tz: o.tz });
    const total = tf.weeks.reduce((a, b) => a + b, 0);
    if (total === 0) return null;
    const labels = da ? ['3 uger', '2 uger', 'Sidste uge', 'Denne uge'] : ['3w ago', '2w ago', 'Last wk', 'This wk'];
    return {
      kind,
      title: da ? 'Afsluttede pas pr. uge' : 'Finished sessions / week',
      subtitle: da ? `${total} pas over de seneste 4 uger` : `${total} sessions over the last 4 weeks`,
      unit: da ? 'pas' : 'sessions',
      points: tf.weeks.map((n, i) => ({ label: labels[i], value: n, detail: `${n}` })),
    };
  }

  if (kind === 'volume-weeks' || kind === 'sport-weeks') {
    const t = readTraining(records, o), unit = kind === 'volume-weeks' ? settings?.units?.weight ?? 'kg' : 'min', lang = da ? 'da' : 'en';
    const nameOf = (p: Practice) => p.name ?? SPORT_WORDS[p.type][lang];
    // the sport they ask about, or the one they do most
    const sports = new Map<string, number>();
    for (const p of t.practices) if (p.sport && !p.partOf) sports.set(nameOf(p), (sports.get(nameOf(p)) ?? 0) + 1);
    const q = o.question?.toLowerCase() ?? '', most = [...sports].sort((a, b) => b[1] - a[1]).map(([n]) => n), sport = most.find((n) => q.includes(n.toLowerCase())) ?? most[0];
    const from = t.weekOf(t.today);
    const weeks = Array.from({ length: CHART_WEEKS }, (_, i) => addDays(from, (i - CHART_WEEKS + 1) * 7)).map((w) => {
      const mine = <T extends { day: string }>(xs: T[]) => xs.filter((x) => t.weekOf(x.day) === w);
      const c = addUp(kind === 'volume-weeks' ? mine(t.workouts).map((x) => x.kilos) : mine(t.practices).filter((p) => nameOf(p) === sport).map((p) => p.minutes));
      return { w, value: c.value === null ? 0 : Math.round(kind === 'volume-weeks' ? kgToDisplay(c.value, unit as WeightUnit) : c.value) };
    });
    const started = weeks.slice(weeks.findIndex((x) => x.value > 0)), over = started.slice(0, -1).filter((x) => x.value > 0);
    if (!over.length || started.filter((x) => x.value > 0).length < 2) return null;
    const n = (v: number) => fmtNum(v, lang, 0), avg = n(over.reduce((s, x) => s + x.value, 0) / over.length);
    return {
      kind,
      title: kind === 'volume-weeks' ? (da ? 'Løftet pr. uge' : 'Lifted per week') : `${sport![0].toUpperCase()}${sport!.slice(1)} ${da ? 'pr. uge' : 'per week'}`,
      subtitle: da ? `snit ${avg} ${unit} i de uger, der er slut` : `average ${avg} ${unit} in the weeks that are over`,
      unit,
      points: started.map((x) => ({ label: shortDay(x.w), value: x.value, detail: x.value ? n(x.value) : '–' })),
    };
  }

  if (kind === 'weight-trend') {
    const ws = recordedWeighIns(
      records.filter((r): r is Bodyweight => r.kind === 'bodyweight' && !r.deleted),
      o.now, today, dayStart,
    );
    const byDay = new Map<string, Bodyweight>();
    for (const w of ws) byDay.set(w.day, w);
    const recent = [...byDay.entries()]
      .filter(([d]) => diffDays(today, d) < 28)
      .sort(([a], [b]) => byText(a, b))
      .slice(-10);
    if (recent.length < 2) return null;
    const first = recent[0][1].kg;
    const last = recent.at(-1)![1].kg;
    const delta = Math.round((last - first) * 10) / 10;
    const sign = delta > 0 ? '+' : '';
    return {
      kind,
      title: da ? 'Vægtudvikling' : 'Bodyweight',
      subtitle: `${first} → ${last} kg (${sign}${delta} kg)`,
      unit: 'kg',
      points: recent.map(([d, w]) => ({ label: shortDay(d), value: w.kg, detail: `${w.kg} kg` })),
    };
  }

  // kcal-days or protein-days: logged days only (missing days are never plotted as 0)
  const metric = kind === 'kcal-days' ? 'kcal' : 'protein';
  const foods = dailyFoods(records.filter((r): r is FoodLog => r.kind === 'food' && !r.deleted), (f) => dayOf(f, dayStart));
  const byDay = new Map<string, FoodLog[]>();
  for (const f of foods) {
    const d = dayOf(f, dayStart);
    if (d <= today && diffDays(today, d) < 14) {
      const list = byDay.get(d);
      if (list) list.push(f); else byDay.set(d, [f]);
    }
  }
  const days = [...byDay.keys()].sort().slice(-7);
  const points: ChartPoint[] = [];
  for (const d of days) {
    const sum = sumFoods(byDay.get(d)!).sum[metric];
    if (typeof sum === 'number') {
      const rounded = Math.round(sum);
      points.push({ label: shortDay(d), value: rounded, detail: `${rounded} ${metric === 'kcal' ? 'kcal' : 'g'}` });
    }
  }
  if (points.length < 2) return null;
  const target = settings?.targets?.[metric];
  const avg = Math.round(points.reduce((s, p) => s + p.value, 0) / points.length);
  return {
    kind,
    title: metric === 'kcal'
      ? (da ? 'Loggede kalorier' : 'Logged calories')
      : (da ? 'Logget protein' : 'Logged protein'),
    subtitle: da
      ? `${points.length} loggede dage · snit ${avg} ${metric === 'kcal' ? 'kcal' : 'g'} (kun logget)`
      : `${points.length} logged days · avg ${avg} ${metric === 'kcal' ? 'kcal' : 'g'} (logged only)`,
    unit: metric === 'kcal' ? 'kcal' : 'g',
    points,
    ...(typeof target === 'number' ? { target } : {}),
  };
}
