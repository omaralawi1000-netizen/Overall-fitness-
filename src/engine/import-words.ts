/** Names for records in what an import, a restore or their Undo says it did ("Skyr natural (30 Oct)"). */
import { summarise, countKinds } from './backup';
import type { AnyRecord } from './model';
import { dayName } from './mergeOld';
import { countOf } from './units';
import { SPORT_WORDS } from './week-words';

const short = (t: string) => (t.length > 40 ? `${t.slice(0, 38).trimEnd()}…` : t);

export function nameRecord(r: AnyRecord, records: ReadonlyMap<string, AnyRecord>): string {
  const on = (t: string) => (r.day ? `${t} (${dayName(r.day)})` : t);
  switch (r.kind) {
    case 'slot': case 'set': { const s = records.get(r.sessionId); return s ? nameRecord(s, records) : on('a workout'); }
    case 'session': case 'food': return on(short(r.name));
    case 'routine': case 'exercise': case 'foodItem': return short(r.name);
    case 'activity': return on(r.name ?? SPORT_WORDS[r.type]?.en ?? 'an activity');
    case 'water': return on(`${r.ml} ml water`);
    case 'bodyweight': return on(`weigh-in of ${r.kg} kg`);
    case 'measurement': return on(`${r.part} ${r.cm} cm`);
    case 'memory': return `"${short(r.text)}"`;
    case 'healthDay': return on('watch day');
    case 'plan': return 'your week';
    case 'settings': return 'your settings';
    default: return on('a note');
  }
}

/** A long list of lines, cut short with the rest counted. */
export const capped = (lines: string[], most: number) => (lines.length > most + 1 ? [...lines.slice(0, most), `and ${lines.length - most} more like this`] : lines);

/** The first few by name and the rest counted: "Skyr natural (30 Oct), Push (30 Oct) and 12 foods". A workout's parts count as the workout. `more`: what to say after a name, by id. */
export function nameList(rs: AnyRecord[], records: ReadonlyMap<string, AnyRecord>, more?: ReadonlyMap<string, string>): string {
  const tops = new Map<string, AnyRecord>();
  for (const r of rs) { const top = r.kind === 'slot' || r.kind === 'set' ? records.get(r.sessionId) ?? r : r; tops.set(top.id, top); }
  const all = [...tops.values()], first = all.slice(0, all.length > 6 ? 5 : 6), rest = all.slice(first.length);
  return `${first.map((r) => nameRecord(r, records) + (more?.has(r.id) ? ` ${more.get(r.id)}` : '')).join(', ')}${rest.length ? ` and ${summarise(countKinds(rest, false))}` : ''}`;
}

/** Sets and exercises of workouts that are there without them: "1 exercise and 3 sets in Push (30 Oct)". */
export function partList(rs: AnyRecord[], records: ReadonlyMap<string, AnyRecord>, word: 'in' | 'from'): string[] {
  const by = new Map<string, { slot: number; set: number }>();
  for (const r of rs) if (r.kind === 'slot' || r.kind === 'set') { const n = by.get(r.sessionId) ?? { slot: 0, set: 0 }; n[r.kind]++; by.set(r.sessionId, n); }
  const many = (n: number, one: string) => (n ? [countOf(n, one)] : []);
  return capped([...by].map(([id, n]) => { const w = records.get(id); return `${[...many(n.slot, 'exercise'), ...many(n.set, 'set')].join(' and ')} ${word} ${w ? nameRecord(w, records) : 'a workout'}`; }), 4);
}
