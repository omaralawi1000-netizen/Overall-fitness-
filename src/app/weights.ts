import { latestWeighIn, recordedWeighIns } from '../engine/bodyweight';
import type { Engine } from '../engine/engine';
import { SCHEMA, type Bodyweight } from '../engine/model';
import type { Op } from '../engine/plan';
import { dayKeyAt, deviceTz, isDayKey } from '../engine/time';

export interface Weigh { d: string; kg: number } // d = the local day, YYYY-MM-DD

export const MIN_KG = 20, MAX_KG = 400, KEEP = 730;

function legacyRows(raw: string | null): { rows: Weigh[]; valid: boolean } {
  let parsed: unknown;
  try { parsed = JSON.parse(raw ?? '[]'); } catch { return { rows: [], valid: false }; }
  if (!Array.isArray(parsed)) return { rows: [], valid: false };
  const rows: Weigh[] = [];
  for (const entry of parsed) {
    if (isDayKey(entry?.d) && typeof entry.kg === 'number' && entry.kg >= MIN_KG && entry.kg <= MAX_KG)
      rows.push({ d: entry.d, kg: entry.kg });
  }
  return { rows, valid: parsed.length === rows.length };
}

/** The weight graph has one point per recorded day. */
export function parseWeights(raw: string | null): Weigh[] {
  const by = new Map<string, number>();
  for (const row of legacyRows(raw).rows) by.set(row.d, Math.round(row.kg * 10) / 10);
  return [...by].map(([d, kg]) => ({ d, kg })).sort((p, q) => p.d.localeCompare(q.d)).slice(-KEEP);
}

const LEGACY_KEY = 'a2:weights';
const manualId = (day: string) => 'window:weight:' + day;

/** Copy all valid entries, including conflicting same-day observations. Remove the old key
 * only when every row is durable and nothing has changed underneath this tab. */
export async function migrateWindowWeights(e: Engine, storage?: Pick<Storage, 'getItem' | 'removeItem'>): Promise<void> {
  let raw: string | null;
  try { storage ??= localStorage; raw = storage.getItem(LEGACY_KEY); } catch { return; }
  if (raw === null) return;
  const { rows, valid } = legacyRows(raw);
  if (!rows.length && !valid) return;
  const now = Date.now(), records = new Map<string, Bodyweight>();
  for (const [index, { d, kg }] of rows.entries()) {
    const id = manualId(d) + ':' + kg;
    records.set(id, { id, kind: 'bodyweight', kg, day: d, dateOnly: true, dateOnlyOrder: index, at: Date.parse(d + 'T00:00:00Z'),
      source: 'import', tz: 'UTC', v: SCHEMA, createdAt: now, updatedAt: now, rev: 1 });
  }
  if (records.size) {
    const result = await e.commit({ type: 'weight.importWindow', label: 'Imported Window weigh-ins', source: 'import',
      ops: [...records.values()].map(record => ({ op: 'put', record, when: 'absent' })) });
    if (result.status !== 'saved' && result.status !== 'noop') throw result.error ?? new Error('Could not import Window weigh-ins');
    if (result.status === 'noop') await e.reload();
  }
  // Existing IDs include later corrections and tombstones. An earlier Undo remains authoritative.
  if (valid && [...records.keys()].every(id => e.get(id)?.kind === 'bodyweight')) {
    try { if (storage.getItem(LEGACY_KEY) === raw) storage.removeItem(LEGACY_KEY); } catch { /* a retry sees the same IDs */ }
  }
}

export function weightHistory(e: Engine, now = Date.now(), tz = deviceTz()) {
  const dayStart = e.all('settings')[0]?.dayStartHour ?? 0;
  const byDay = new Map<string, Bodyweight>();
  for (const w of recordedWeighIns(e.all('bodyweight'), now, dayKeyAt(now, tz, dayStart), dayStart)) byDay.set(w.day, w);
  const last = latestWeighIn(byDay.values());
  const point = (w: Bodyweight): Weigh => ({ d: w.day!, kg: w.kg });
  return { days: [...byDay.values()].slice(-KEEP).map(point), latest: last && point(last) };
}

/** Identify the Window entry the athlete is editing when the sheet opens. Other observations remain separate. */
export function manualWeight(e: Engine, day: string): Bodyweight | undefined {
  const id = manualId(day);
  return e.get<'bodyweight'>(id) ?? e.all('bodyweight').filter(w => w.day === day && w.id.startsWith(id + ':'))
    .sort((a, b) => Number(!!a.dateOnly) - Number(!!b.dateOnly) || b.at - a.at || (b.dateOnlyOrder ?? 0) - (a.dateOnlyOrder ?? 0))[0];
}

export async function saveManualWeight(e: Engine, day: string, kg: number, previous?: Bodyweight, now = Date.now(), tz = deviceTz()) {
  if (!isDayKey(day) || !Number.isFinite(kg) || kg < MIN_KG || kg > MAX_KG) throw new Error('Invalid weigh-in');
  const value = { kg: Math.round(kg * 10) / 10, at: now, tz, day };
  const op: Op = previous
    ? { op: 'update', id: previous.id, ifRev: previous.rev, set: { ...value, source: 'tap', dateOnly: null, dateOnlyOrder: null, deleted: null } }
    : { op: 'create', record: { id: manualId(day), kind: 'bodyweight', ...value } };
  return e.commit({ type: 'weight.log', label: 'Logged ' + value.kg + ' kg', ops: [op] });
}

/** Today's weigh-in replaces the one already there. Returns the new list, or null when the number is not a real weight. */
export function putWeight(list: Weigh[], day: string, kg: number): Weigh[] | null {
  if (!Number.isFinite(kg) || kg < MIN_KG || kg > MAX_KG) return null;
  const k = Math.round(kg * 10) / 10;
  return [...list.filter((w) => w.d !== day), { d: day, kg: k }].sort((p, q) => (p.d < q.d ? -1 : 1)).slice(-KEEP);
}

export const dayNum = (d: string) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5);

/** The change over the last 7 days up to the newest weigh-in (needs two weigh-ins inside that week), else null. */
export function weekChange(list: Weigh[], endDay?: string): number | null {
  const last = endDay ? list.find(w => w.d === endDay) : list.at(-1);
  if (!last) return null;
  const first = list.find((w) => w.d < last.d && dayNum(last.d) - dayNum(w.d) <= 7);
  return first ? Math.round((last.kg - first.kg) * 10) / 10 : null;
}

/** The newest `n` weigh-ins for the chart, oldest first. */
export const recent = (list: Weigh[], n = 14) => list.slice(-n);
