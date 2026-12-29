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
    case 'coachItem': return r.quietTopic ? `leaving ${{ food: 'food', weight: 'weight', sleep: 'sleep', consistency: 'missed workouts' }[r.quietTopic]} alone` : r.trial ? `the Coach’s next look at ${r.trial.change === 'targets' ? 'your calories' : 'your week'}` : 'a question of the Coach’s';
    case 'reminder': return r.train ? 'a time to train' : `the reminder "${short(r.text)}"`;
    case 'onPhone': return r.what === 'alarm' ? `an alarm at ${r.start.slice(11)}` : `"${short(r.title)}" in the calendar`;
    case 'lesson': return `not suggesting ${short(r.name)}`;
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

/** What the first talk made and what goes for a file: every one is named or counted, the Coach's own too, so the number before the tap is the number that goes (OnePlus, 27 Dec). */
export const wayList = (rs: AnyRecord[], records: ReadonlyMap<string, AnyRecord>): string =>
  [nameList(rs.filter((r) => r.kind !== 'coachItem'), records), ...rs.filter((r) => r.kind === 'coachItem').map((r) => nameRecord(r, records))].filter(Boolean).join(', ');

/** What a file does here, in one sentence and without its noughts; then what it leaves alone. */
export function countLines(n: { add: number; change: number; away: number; same: number; kept?: number; gone: number }): string[] {
  const N = (x: number) => x.toLocaleString('en-GB'), does = [n.add && `adds ${N(n.add)}`, n.change && `changes ${N(n.change)}`, n.away && `takes away ${N(n.away)}`].filter(Boolean) as string[];
  const rest = [n.same && `${N(n.same)} ${n.same === 1 ? 'is' : 'are'} here already`, n.kept && `${N(n.kept)} ${n.kept === 1 ? 'stays as you have it' : 'stay as you have them'}`, n.gone && `${N(n.gone)} you deleted here ${n.gone === 1 ? 'stays' : 'stay'} deleted`].filter(Boolean) as string[];
  const up = (t: string) => `${t[0].toUpperCase()}${t.slice(1)}.`, and = (l: string[]) => l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0];
  return [does.length ? up(and(does)) : 'Nothing in it is new here.', ...(rest.length ? [up(rest.join(', '))] : [])];
}

/** Sets and exercises of workouts that are there without them: "1 exercise and 3 sets in Push (30 Oct)". */
export function partList(rs: AnyRecord[], records: ReadonlyMap<string, AnyRecord>, word: 'in' | 'from'): string[] {
  const by = new Map<string, { slot: number; set: number }>();
  for (const r of rs) if (r.kind === 'slot' || r.kind === 'set') { const n = by.get(r.sessionId) ?? { slot: 0, set: 0 }; n[r.kind]++; by.set(r.sessionId, n); }
  const many = (n: number, one: string) => (n ? [countOf(n, one)] : []);
  return capped([...by].map(([id, n]) => { const w = records.get(id); return `${[...many(n.slot, 'exercise'), ...many(n.set, 'set')].join(' and ')} ${word} ${w ? nameRecord(w, records) : 'a workout'}`; }), 4);
}
