/**
 * What a change to the plan or a routine will do, as one short sentence to show before the tap (English and Danish). Worked out by
 * comparing the week before and after it, so the sentence is always what really happens.
 */
import type { ActivityType, AnyRecord, Plan } from './model';
import { addDays, diffDays, weekdayOf } from './time';
import { NAMED } from './parse/sport';
import type { Words } from './routines';
import { after, baseId, dayPlan, type Edit, pauseOn, type PlannedItem, weekOf, weekPlan } from './week';

export const SPORT_WORDS: Record<ActivityType, Words> = {
  wrestling: { en: 'Wrestling', da: 'Brydning' }, run: { en: 'Run', da: 'Løb' }, walk: { en: 'Walk', da: 'Gåtur' },
  cycle: { en: 'Cycling', da: 'Cykling' }, swim: { en: 'Swim', da: 'Svømning' }, row: { en: 'Rowing', da: 'Roning' },
  hike: { en: 'Hike', da: 'Vandretur' }, mobility: { en: 'Mobility', da: 'Mobilitet' }, stairs: { en: 'Stairs', da: 'Trapper' },
  warmup: { en: 'Warm-up', da: 'Opvarmning' }, recovery: { en: 'Recovery', da: 'Restitution' }, ...NAMED,
  other: { en: 'Activity', da: 'Aktivitet' },
};
/** The sport inside a sentence: "run", "football", "MMA". */
export const sportText = (t: ActivityType, lang: keyof Words) => { const w = SPORT_WORDS[t][lang]; return /[A-ZÆØÅ].*[A-ZÆØÅ]/u.test(w) ? w : w.toLowerCase(); };

const ALSO: Partial<Record<ActivityType, string[]>> = { wrestling: ['wrestle', 'brydetræning', 'bryde', 'bryder(?! (?:mig|sig|dig))'], run: ['running', 'løbetur', 'løbe', 'løber'], walk: ['walking'], cycle: ['bike', 'biking', 'cycle', 'cykeltur', 'cykle', 'cykler'], swim: ['swimming', 'svømme', 'svømmer'], hike: ['hiking'],
  football: ['soccer'], basketball: ['basket'], volleyball: ['volley'], padel: ['paddel'], bjj: ['(?:brazilian )?jiu[- ]?jitsu'], climbing: ['bouldering', 'climb', 'klatrer'], dance: ['dancing', 'dansetræning', 'danser'] };
/** The sport a message names, in English or Danish. */
export const sportNamed = (text: string): ActivityType | undefined => (Object.keys(SPORT_WORDS) as ActivityType[]).find((t) => t !== 'other' &&
  [SPORT_WORDS[t].en, SPORT_WORDS[t].da, ...(ALSO[t] ?? [])].some((w) => new RegExp(`(?<!\\p{L})${w}(?:en|et)?(?!\\p{L})`, 'iu').test(text)));

type L = keyof Words;
const DAY: Record<L, string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  da: ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'],
};
const MONTH: Record<L, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  da: ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'],
};
const both = (f: (l: L) => string): Words => ({ en: f('en'), da: f('da') });
const upper = (s: string) => s[0].toUpperCase() + s.slice(1);
const list = (xs: string[], l: L) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${l === 'en' ? 'and' : 'og'} ${xs.at(-1)}`);

/** "today", "Wednesday", and with its date when that is more than six days away. */
export function dayWord(day: string, today: string, l: L): string {
  const n = diffDays(day, today);
  if (n === 0) return l === 'en' ? 'today' : 'i dag';
  if (n === 1) return l === 'en' ? 'tomorrow' : 'i morgen';
  const name = DAY[l][weekdayOf(day)];
  return Math.abs(n) < 7 ? name : `${name} ${Number(day.slice(8))}${l === 'da' ? '.' : ''} ${MONTH[l][Number(day.slice(5, 7)) - 1]}`;
}
const onDay = (day: string, today: string, l: L) => { const w = dayWord(day, today, l); return l === 'en' && diffDays(day, today) !== 0 && diffDays(day, today) !== 1 ? `on ${w}` : w; };
export const onDays = (wds: number[], l: L) => (l === 'en' ? `on ${list(wds.map((wd) => `${DAY.en[wd]}s`), l)}` : `om ${list(wds.map((wd) => `${DAY.da[wd]}en`), l)}`);

const nameOf = (i: PlannedItem) => (l: L) => (i.routine ? i.routine.name : sportText(i.sport!, l));
const planOf = (records: AnyRecord[]) => records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);

type Name = (l: L) => string;
/** Who is on which weekdays, by routine id or sport. */
function repeating(records: AnyRecord[]): Map<string, { name: Name; wds: number[] }> {
  const p = planOf(records), out = new Map<string, { name: Name; wds: number[] }>();
  if (!p) return out;
  const add = (id: string, name: Name, wd: number) => (out.get(id) ?? out.set(id, { name, wds: [] }).get(id)!).wds.push(wd);
  for (const wd of [1, 2, 3, 4, 5, 6, 0]) {
    const id = p.mode === 'weekly' ? p.weekly[wd] : null;
    const r = id ? records.find((x) => x.id === id && !x.deleted) : undefined;
    if (r?.kind === 'routine') add(r.id, () => r.name, wd);
    for (const s of p.activities[wd] ?? []) add(s, (l) => sportText(s, l), wd);
  }
  return out;
}

/** The whole week as it repeats: "Push on Tuesdays, wrestling on Mondays and Wednesdays at 18:30". */
export function wholeWeek(records: AnyRecord[]): Words {
  const days = [...repeating(records)], times = planOf(records)?.sportTimes ?? {};
  // a match on a day of its own has another time than the practices: "on Tuesdays and Thursdays at 17:30 and on Sundays"
  const when = (id: string, wds: number[], l: L) => { const by = new Map<string, number[]>(); for (const wd of wds) { const t = times[wd]?.[id as ActivityType] ?? ''; by.set(t, [...(by.get(t) ?? []), wd]); } return list([...by].map(([t, on]) => `${onDays(on, l)}${t ? ` ${l === 'en' ? 'at' : 'kl.'} ${t}` : ''}`), l); };
  return days.length ? both((l) => upper(list(days.map(([id, x]) => `${x.name(l)} ${when(id, x.wds, l)}`), l))) : { en: 'The week is empty', da: 'Ugen er tom' };
}

/** Null when there is nothing to warn about (a new routine, a rename). */
export function consequence(records: AnyRecord[], edit: Edit, today: string): Words | null {
  const then = after(records, edit, today);
  const was = planOf(records), now = planOf(then);
  const first = (x: { id: string }) => (x.id === edit.displaced?.routineId ? 1 : 0);
  switch (edit.type) {
    case 'plan.pause': {
      const before = new Set(was?.pauses?.map((p) => p.id));
      const p = now!.pauses!.find((x) => !before.has(x.id))!;
      // another break may follow straight on
      let back = p.to && addDays(p.to, 1);
      for (let x = back && pauseOn(now!.pauses, back); x; x = back && pauseOn(now!.pauses, back)) back = x.to && addDays(x.to, 1);
      const start = p.from > today ? p.from : null;
      return both((l) => (l === 'en' ? `Nothing is planned${start ? ` from ${dayWord(start, today, l)}` : ''} until ${back ? dayWord(back, today, l) : 'you say you are back'}`
        : `Intet er planlagt${start ? ` fra ${dayWord(start, today, l)}` : ''}${back ? ` ${start ? 'indtil' : 'før'} ${dayWord(back, today, l)}` : ', før du siger, du er tilbage'}`));
    }
    case 'plan.resume': return { en: 'The plan counts again', da: 'Planen gælder igen' };
    case 'plan.notTrained': {
      const day = now!.notTrained!.at(-1)!;
      return both((l) => (l === 'en' ? `No training ${onDay(day, today, l)}. It won't be asked about again` : `Ingen træning ${onDay(day, today, l)}. Der bliver ikke spurgt igen`));
    }
    case 'plan.rotation': {
      const { order, pointer } = now!.rotation;
      const names = order.map((_, i) => then.find((r) => r.id === order[(pointer + i) % order.length])).flatMap((r) => (r?.kind === 'routine' ? [r.name] : []));
      return both((l) => (l === 'en' ? `${names[0]} is next${names.length > 1 ? `, then ${list(names.slice(1), l)}` : ''}, on any day` : `${names[0]} er den næste${names.length > 1 ? `, så ${list(names.slice(1), l)}` : ''}, på en dag du vælger`));
    }
    case 'plan.week': case 'plan.starter': return wholeWeek(then);
    case 'routine.editDay': return { en: 'Only that day. The routine itself stays as it is', da: 'Kun den dag. Selve programmet bliver, som det er' };
    case 'routine.resetDay': return { en: 'Back to the routine as it is', da: 'Tilbage til programmet, som det er' };
    case 'routine.edit': return { en: 'Every time from now on', da: 'Hver gang fra nu af' };
  }

  // ── every week ──
  const a = repeating(records), b = repeating(then);
  const changed = [...new Set([...a.keys(), ...b.keys()])].map((id) => ({ id, name: (b.get(id) ?? a.get(id))!.name, off: (a.get(id)?.wds ?? []).filter((d) => !b.get(id)?.wds.includes(d)), on: (b.get(id)?.wds ?? []).filter((d) => !a.get(id)?.wds.includes(d)), left: b.get(id)?.wds ?? [] }))
    .filter((x) => x.off.length || x.on.length).sort((x, y) => first(x) - first(y));
  if (changed.length) {
    const starts = edit.startsOn && diffDays(weekOf(records, edit.startsOn), weekOf(records, today));
    const from = (l: L) => (!starts ? (l === 'en' ? 'from now on' : 'fra nu af') : starts === 7 ? (l === 'en' ? 'from next week' : 'fra næste uge') : `${l === 'en' ? 'from' : 'fra'} ${dayWord(edit.startsOn!, today, l)}`);
    return both((l) => {
      const on = changed.filter((x) => x.on.length), off = changed.filter((x) => !x.on.length);
      const says = [
        ...(on.length ? [`${list(on.map((x, k) => `${x.name(l)} ${k ? '' : l === 'en' ? 'is ' : 'er '}${onDays(x.on, l)}`), l)} ${from(l)}`] : []),
        ...off.map((x) => (x.left.length ? (l === 'en' ? `${x.name(l)} is no longer ${onDays(x.off, l)}` : `${x.name(l)} er ikke længere ${onDays(x.off, l)}`) : l === 'en' ? `${x.name(l)} is out of the week` : `${x.name(l)} er ude af ugen`)),
      ];
      return says.map(upper).join('. ');
    });
  }
  for (const [wd, times] of Object.entries(now?.sportTimes ?? {})) for (const [s, time] of Object.entries(times)) if (was?.sportTimes?.[+wd]?.[s as ActivityType] !== time)
    return both((l) => `${SPORT_WORDS[s as ActivityType][l]} ${onDays([+wd], l)} ${l === 'en' ? 'at' : 'kl.'} ${time}`);

  // ── on their dates ──
  // the weeks around today, and any date further off that the change touches
  const near = [addDays(today, -7), addDays(today, 27)];
  const dates = (p: Plan | undefined) => [...(p?.overrides ?? []).flatMap((o) => [o.date, o.originDate ?? o.date]), ...(p?.extras ?? []).map((e) => e.date), ...(p?.cleared ?? []), ...(p?.sportOff ?? []).map((o) => o.date)];
  const far = [...new Set([...dates(was), ...dates(now)])].filter((d) => d < near[0] || d > near[1]).sort();
  const items = (r: AnyRecord[]) => new Map([...weekPlan(r, near[0], today, 35), ...far.map((d) => dayPlan(r, d, today))].flatMap((d) => d.items)
    .map((i) => [i.from === 'extra' ? i.key : `${i.routine ? baseId(i.routine) : i.sport}@${i.originDay ?? i.day}`, i] as const));
  const x = items(records), y = items(then);
  const id = (i: PlannedItem) => ({ id: i.routine ? baseId(i.routine) : i.sport! });
  const order = (p: PlannedItem, q: PlannedItem) => first(id(p)) - first(id(q));
  const moved = [...y].filter(([k, i]) => x.has(k) && x.get(k)!.day !== i.day).map(([, i]) => i).sort(order);
  const added = [...y].filter(([k]) => !x.has(k)).map(([, i]) => i);
  // what a rotation says is next has no day to lose: it stays next
  const gone = [...x].filter(([k, i]) => !y.has(k) && i.from !== 'rotation').map(([, i]) => i);
  const timed = [...y].filter(([k, i]) => x.has(k) && x.get(k)!.day === i.day && x.get(k)!.time !== i.time).map(([, i]) => i);
  if (!moved.length && !added.length && !gone.length && !timed.length) return null;
  return both((l) => {
    const en = l === 'en';
    // the day it lands on has something else, which stays
    const beside = (i: PlannedItem) => {
      const others = [...y.values()].filter((o) => o !== i && o.day === i.day && !moved.includes(o) && !added.includes(o)).map((o) => nameOf(o)(l));
      return others.length ? `, ${en ? 'the same day as' : 'samme dag som'} ${list(others, l)}` : '';
    };
    const says: string[] = [];
    if (moved.length) says.push(moved.map((i, k) => `${nameOf(i)(l)} ${k ? '' : en ? 'moves ' : 'rykker '}${en ? 'to' : 'til'} ${dayWord(i.day, today, l)}`).join(en ? ' and ' : ' og ') + (moved.length === 1 ? beside(moved[0]) : ''));
    for (const i of added) says.push(`${nameOf(i)(l)} ${onDay(i.day, today, l)}${i.time ? ` ${en ? 'at' : 'kl.'} ${i.time}` : ''}${beside(i)}`);
    for (const i of gone) {
      const week = weekOf(records, i.day), n = diffDays(week, weekOf(records, today));
      const again = [...y.values()].some((o) => id(o).id === id(i).id && weekOf(records, o.day) === week);
      const when = again || n < 0 || n > 7 ? onDay(i.day, today, l) : n ? (en ? 'next week' : 'i næste uge') : en ? 'this week' : 'i denne uge';
      says.push(en ? `${nameOf(i)(l)} is dropped ${when}` : `${nameOf(i)(l)} udgår ${when}`);
    }
    for (const i of timed) says.push(`${nameOf(i)(l)} ${onDay(i.day, today, l)} ${i.time ? `${en ? 'at' : 'kl.'} ${i.time}` : en ? 'with no set time' : 'uden fast tid'}`);
    return says.map(upper).join('. ');
  });
}
