/**
 * The small pop-ups of the native home (src/native/modules/aven-home, ui/SmallPiece.kt): one thing he sets or writes down
 * himself, in one little glass. The alarm, out of the night's own number; a night nobody measured, from the page about his
 * sleep; something he did without the app, from the page about his week, or the planned sport on the pill. Every line of every wheel and what it comes to is
 * written here, so the home knows no rules; what he chose comes back in minutes (`pressOf`).
 */
import { addDays, wallClock } from '../engine/time';
import type { ActivityType } from '../engine/model';
import { routineList } from '../engine/training';
import { occurrenceId } from '../engine/week';
import type { HomeDay } from './home';
import { asleepBy, nightOf, type Press } from './moments';
import { cap, clamp, clockAt, dayName, itemName, lengthOf, minutesTo, planOn, sessionsOf, shortDate, sportWord, weekCount, weekday, type Day } from './today';
import { usualMinutes, usualPractice } from './usual';

/** least: the minutes of its first line; step: from one line to the next; at: the line it stands on. */
export interface WheelTold { name: string; least: number; step: number; rows: string[]; at: number; /** after its last line comes its first */ turns?: true }
export type Line = [name: string, is: string];
export interface SmallTold {
  /** comes back in front of what he chose */
  what: string;
  title: string; sub: string; ok: string;
  /** What helps him answer: a name and what it is. Those of what he has picked stand first. */
  lines?: Line[];
  /** one of these, and where the wheel stands for it until he turns it himself; as many lines for each */
  chips?: { id: string; name: string; at: number; lines: Line[] }[]; pick?: number;
  wheels: WheelTold[];
  /** What it comes to: the strong part and the rest. For one wheel by its line; for two by how many lines the second is ahead of the first. Empty: that can't be. */
  sums?: [string, string][];
}
export type SmallKey = 'alarm' | 'night' | 'did' | 'sport';

const pad = (n: number) => String(n).padStart(2, '0');
/** So many of the week's sessions are done. */
const thisWeek = (d: Day): Line => { const { n, l } = weekCount(d), of = l.split('\n')[0]; return [d.L('This week', 'I denne uge'), /^(of|af) /.test(of) ? `${n} ${of}` : `${n} ${d.L(n === '1' ? 'session' : 'sessions', 'pas')}`]; };
/** When he last did it and how long that took. */
const lastTime = (d: Day, last?: { day: string; minutes: { value: number | null } }): Line => [d.L('Last time', 'Sidst'), last ? [cap(dayName(d, last.day)), ...(last.minutes.value !== null ? [lengthOf(d, last.minutes.value)] : [])].join(', ') : d.L('Not yet', 'Ikke endnu')];
const lastSport = (d: Day, type: string) => lastTime(d, d.t.practices.filter((p) => p.type === type).at(-1));
const FIVE = 1 / 12, QUARTERS = Array.from({ length: 96 }, (_, i) => i * 15);

/** The night to come, where its number says how much sleep is planned: the hours he can still get up at, each with the sleep it leaves. Once the phone has an alarm, or may have one that can't be seen, only its own clock can change it. */
function alarm(d: Day, h: HomeDay): SmallTold | undefined {
  const { alarm: set, asked, ring, unseen } = nightOf(d), night = h.moments.at(-1)!, L = d.L;
  if (set !== undefined || unseen || asked !== undefined || ring === undefined || night.key !== 'night' || night.u !== 'min' || d.real <= ring - 24) return undefined;
  // the phone's clock rings the next time an hour comes: never one that is still ahead today
  const least = Math.max(Math.min(28, ring - 1), Math.ceil((d.real + 0.25) * 12) / 12), most = Math.min(Math.max(36, ring + 2), Math.ceil((d.real + 24) * 12) / 12 - FIVE), n = Math.round((most - least) * 12) + 1;
  if (n < 2 || ring < least - 1e-6 || ring > most + 1e-6) return undefined;
  const hours = Array.from({ length: n }, (_, i) => Math.round((least + i * FIVE) * 60) / 60), now = h.moments[h.now].key === 'night';
  return {
    what: 'alarm', title: L('Alarm', 'Alarm'), sub: L(`${weekday(d, addDays(d.key, 1))} morning`, `${weekday(d, addDays(d.key, 1))} morgen`), ok: L('Set', 'Sæt'),
    wheels: [{ name: L('Wake up', 'Stå op'), least: Math.round(least * 60), step: 5, rows: hours.map((x) => clockAt(x)), at: Math.round((ring - least) * 12) }],
    lines: beforeAlarm(d),
    sums: hours.map((x) => { const by = asleepBy(d, x), late = now && d.real > by, m = minutesTo(x, late ? d.real : by); return [`${Math.floor(m / 60)} ${L('h', 't')} ${pad(m % 60)}`, late ? L(' of sleep if you sleep now', ' søvn, hvis du sover nu') : L(` of sleep from ${clockAt(by)}`, ` søvn fra kl. ${clockAt(by)}`)]; }),
  };
}

/** What the hour he gets up at hangs on: when he usually does, how much he slept, what the day holds. */
function beforeAlarm(d: Day): Line[] {
  const L = d.L, n = d.sleep.normal, last = d.nights.find((x) => x.day === d.night), next = addDays(d.key, 1);
  const does = planOn(d, next).items.filter((i) => i.state === 'planned').map((i) => [itemName(d, i), i.time].filter(Boolean).join(' '));
  return [...(n?.wake !== undefined ? [[L('Usually up', 'Normalt oppe'), clockAt(n.wake / 60)] as Line] : []), ...(last ? [[L('Last night', 'I nat'), lengthOf(d, last.minutes)] as Line] : []), ...(does.length ? [[weekday(d, next), does.join(', ')] as Line] : [])];
}

/** What helps him remember a night: when he usually sleeps, and the nights on either side of it. */
function besideNight(d: Day, day: string): Line[] {
  const L = d.L, n = d.sleep.normal, by = new Map(d.nights.map((x) => [x.day, x])), from = (a: string, b: string) => L(`${a} to ${b}`, `${a} til ${b}`);
  const one = (at: string, name: string): Line[] => {
    const x = by.get(at); if (!x) return [];
    const say = (ms: number) => { const c = wallClock(ms, x.tz); return clockAt(c.h + c.min / 60); };
    return [[name, x.start !== undefined && x.end !== undefined && !x.napsInside ? from(say(x.start), say(x.end)) : lengthOf(d, x.minutes)]];
  };
  return [...(n?.bed !== undefined && n.wake !== undefined ? [[L('Usually', 'Normalt'), from(clockAt(n.bed / 60), clockAt(n.wake / 60))] as Line] : []), ...one(addDays(day, -1), L('The night before', 'Natten før')), ...one(addDays(day, 1), L('The night after', 'Natten efter'))];
}

/** The nights of the last two weeks that nobody measured, since the first one there is (without any: last night's), the newest first: which it is (`what`), and how it is said. */
export function missedNights(d: Day): { day: string; what: string; sub: string; lines: Line[] }[] {
  // before five nobody is asked for a night that may still be going on, unless there is a piece of it
  const from = d.night > d.key && !['partial', 'conflict'].includes(d.sleep.lastNight.state) ? d.key : d.night;
  const first = d.nights.at(-1)?.day, has = new Set(d.nights.map((x) => x.day));
  return Array.from({ length: first === undefined ? 1 : 14 }, (_, i) => addDays(from, -i)).filter((x) => (first === undefined || x > first) && !has.has(x)).map((day) => {
    const date = `${weekday(d, day)} ${shortDate(d, day)}`; return { day, what: `night:${day}`, sub: day === d.night ? d.L('Last night', 'I nat') : d.L(`Night before ${date}`, `Natten til ${date.toLowerCase()}`), lines: besideNight(d, day) };
  });
}

/** The newest of them. */
function night(d: Day): SmallTold | undefined {
  const it = missedNights(d)[0], L = d.L; if (!it) return undefined;
  const { bed = 23 * 60, wake = 7 * 60 } = d.sleep.normal ?? {}, near = (m: number) => Math.round(m / 15) % 96, rows = QUARTERS.map((m) => clockAt(m / 60));
  return {
    what: it.what, title: L('A missed night', 'En nat, der mangler'), sub: it.sub, ok: L('Save', 'Gem'), lines: it.lines,
    wheels: [{ name: L('Asleep', 'Sov fra'), least: 0, step: 15, rows, at: near(bed), turns: true }, { name: L('Awake', 'Vågnede'), least: 0, step: 15, rows, at: near(wake), turns: true }],
    sums: QUARTERS.map((m) => (m < 15 || m > 18 * 60 ? ['', ''] : [lengthOf(d, m), L(' asleep', ' søvn')])),
  };
}

const LEAST = 10, STEP = 5, LONG = 35;
/** From ten minutes to three hours, on what it usually takes: an hour when nobody knows. */
const howLong = (d: Day, min = 60): WheelTold => ({ name: d.L('How long', 'Hvor længe'), least: LEAST, step: STEP, rows: Array.from({ length: LONG }, (_, i) => lengthOf(d, LEAST + i * STEP)), at: clamp(Math.round((min - LEAST) / STEP), 0, LONG - 1) });

/** What he does most: his routines and his sports, today's own first. */
function did(d: Day): SmallTold | undefined {
  const L = d.L, plans = sessionsOf(d).filter((s) => !s.done && s.item).map((s) => s.item!), line = (min: number | undefined) => howLong(d, min).at;
  const routines = routineList(d.records).filter((r) => r.name.trim()).sort((a, b) => Number(plans.some((p) => p.routine?.id === b.id)) - Number(plans.some((p) => p.routine?.id === a.id))).map((r) => ({ id: `r:${r.id}`, name: r.name.trim(), at: line(usualMinutes(d.t, r.id)), lines: [lastTime(d, d.t.workouts.filter((w) => w.routineId === r.id).at(-1))] }));
  const often = new Map<ActivityType, number>(); for (const p of d.t.practices) if (p.sport && !p.partOf && p.type !== 'other' && p.day > addDays(d.key, -56)) often.set(p.type, (often.get(p.type) ?? 0) + 1);
  for (const p of plans) if (p.sport) often.set(p.sport, 1000);
  // a practice that stands in his plan is logged as that one, so the plan knows it is done
  const sports = [...often].sort((a, b) => b[1] - a[1]).map(([type]) => { const p = plans.find((x) => x.sport === type); return { id: p ? `p:${occurrenceId(p)}` : `s:${type}`, name: sportWord(d, type), at: line(usualPractice(d.t, type)), lines: [lastSport(d, type)] }; });
  const chips = [...routines.slice(0, Math.max(3, 5 - sports.length)), ...sports.slice(0, Math.max(2, 5 - routines.length))];
  if (!chips.length) return undefined;
  const own = chips.findIndex((c) => plans.some((p) => c.id === (p.routine ? `r:${p.routine.id}` : `p:${occurrenceId(p)}`))), pick = Math.max(0, own);
  return { what: `did:${d.key}`, title: L('Workout', 'Træning'), sub: cap(dayName(d, d.key)), ok: L('Save', 'Gem'), lines: [thisWeek(d)], chips, pick, wheels: [{ ...howLong(d), at: chips[pick].at }] };
}

/** The planned sport the pill asks about: only how long it was. */
function sport(d: Day, h: HomeDay): SmallTold | undefined {
  const L = d.L, asks = h.moments.flatMap((m) => (m.pill?.b?.act === 'sport' ? [m.pill.b.id] : []))[0], item = asks ? sessionsOf(d).find((s) => s.item?.sport && occurrenceId(s.item) === asks)?.item : undefined;
  if (!item) return undefined;
  return { what: `sport:${item.day}:${asks}`, title: itemName(d, item), sub: [cap(dayName(d, item.day)), item.time].filter(Boolean).join(', '), ok: L('Save', 'Gem'), lines: [lastSport(d, item.sport!), thisWeek(d)], wheels: [howLong(d, usualPractice(d.t, item.sport!))] };
}

export function smallOf(d: Day, h: HomeDay): Partial<Record<SmallKey, SmallTold>> {
  const all = { alarm: alarm(d, h), night: night(d), did: did(d), sport: sport(d, h) };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v));
}

/** What he chose, as the home says it: "alarm:390", "night:2026-12-16:1410:405", "did:2026-12-17:60:r:<id>", "sport:2026-12-17:<which one in his plan>:60". */
export function pressOf(what: string): Press | undefined {
  const [how, day = '', a = '', ...rest] = what.split(':');
  if (how === 'alarm') { const m = Number(day) % 1440; return { act: 'alarm', h: Math.floor(m / 60), min: m % 60 }; }
  if (how === 'night') { const from = { asleep: Number(a) % 1440, up: Number(rest[0]) % 1440 }; return { act: 'night', day, minutes: (from.up - from.asleep + 1440) % 1440, from }; }
  if (how === 'sport') { const all = [a, ...rest], minutes = Number(all.pop()); return { act: 'did', id: `p:${all.join(':')}`, day, minutes }; }
  return how === 'did' ? { act: 'did', id: rest.join(':'), day, minutes: Number(a) } : undefined;
}
