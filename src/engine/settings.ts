/**
 * Every setting a person can change, in one table: what it is called, which values it takes and where it lives. A
 * settings screen and the Coach both change settings through here (`changeSetting`, `undoSetting`), so they can never
 * disagree. Stored numbers never change with a unit: a unit is only how they are shown and typed.
 */
import type { ActionInput, Engine } from './engine';
import type { AnyRecord, DayNote, FoodLog, Settings, Source } from './model';
import { plannedMealOf, readPlannedMeal } from './planned-meals';
import type { NewRecord, Op } from './plan';
import { dayKeyAt, MAX_DAY_START } from './time';
import { parseNum } from './units';

export type TargetKey = keyof Settings['targets'];
export const TARGET_UNIT: Record<TargetKey, string> = { kcal: 'kcal', protein: 'g', carbs: 'g', fat: 'g', fibre: 'g', waterMl: 'ml' };
/** sane ranges; kcal below 1,200 is never set (Answer Bar rule 12: very low intake gets care, not a plan) */
export const TARGET_RANGE: Record<TargetKey, [number, number]> = { kcal: [1200, 6000], protein: [20, 400], carbs: [20, 900], fat: [20, 300], fibre: [5, 100], waterMl: [500, 6000] };
/** what a target is called in a label, in the person's language */
export const TARGET_NAME: Record<TargetKey, [string, string]> = { kcal: ['kcal target', 'kaloriemål'], protein: ['protein target', 'proteinmål'], carbs: ['carbs target', 'kulhydratmål'], fat: ['fat target', 'fedtmål'], fibre: ['fibre target', 'fibermål'], waterMl: ['water target', 'vandmål'] };

/** What the app uses until a person changes something. */
export const defaultSettings = () => ({
  language: 'en' as const, dayStartHour: 0, weekStart: 1 as const,
  units: { weight: 'kg' as const, distance: 'km' as const, length: 'cm' as const }, restDefaultSec: 120, targets: {},
});

/** null = not set (only a name or a target can be empty) */
export type SettingValue = string | number | null;
type Values = Pick<Settings, 'language' | 'dayStartHour' | 'weekStart' | 'units' | 'restDefaultSec' | 'targets' | 'name' | 'body' | 'coachFirst' | 'trainAt'>;
export interface SettingSpec {
  label: [en: string, da: string];
  /** the allowed values in words, for a screen or the Coach */
  values: string;
  get: (s: Values) => SettingValue;
  /** what was typed or said → the value to store; undefined when it isn't allowed */
  parse: (raw: unknown) => SettingValue | undefined;
  /** the fields of Settings to write; null removes one */
  patch: (v: SettingValue, cur: Values) => Record<string, unknown>;
  /** a goal: it counts from today on, so the days before keep theirs (`target` in plan.ts writes both) */
  goal?: TargetKey;
}

const word = (raw: unknown) => (typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim().toLowerCase() : '');
const choice = (words: Record<string, string | number>) => (raw: unknown) => (Object.hasOwn(words, word(raw)) ? words[word(raw)] : undefined);
const within = (min: number, max: number, step: number) => (raw: unknown) => {
  const n = typeof raw === 'string' || typeof raw === 'number' ? parseNum(raw) : undefined;
  return n === undefined || n < min || n > max ? undefined : Math.round(n / step) * step;
};

const unit = (k: keyof Settings['units'], label: SettingSpec['label'], a: string, b: string): SettingSpec => ({
  label, values: `${a} | ${b}`, get: (s) => s.units[k], parse: choice({ [a]: a, [b]: b }),
  patch: (v, s) => ({ units: { ...s.units, [k]: v } }),
});
const target = (k: TargetKey): SettingSpec => {
  const [lo, hi] = TARGET_RANGE[k], cap = (t: string) => t[0].toUpperCase() + t.slice(1), inRange = within(lo, hi, 1);
  return {
    label: [cap(TARGET_NAME[k][0]), cap(TARGET_NAME[k][1])], values: `${lo}–${hi} ${TARGET_UNIT[k]}, or empty`,
    get: (s) => s.targets[k] ?? null,
    parse: (raw) => (raw === null || raw === '' ? null : inRange(raw)),
    patch: () => ({}), goal: k,
  };
};

type Body = NonNullable<Settings['body']>;
const body = (k: keyof Body, label: SettingSpec['label'], values: string, parse: (raw: unknown) => SettingValue | undefined): SettingSpec => ({
  label, values: `${values}, or empty`, get: (s) => s.body?.[k] ?? null,
  parse: (raw) => (raw === null || raw === '' ? null : parse(raw)),
  patch: (v, s) => { const b: Record<string, unknown> = { ...s.body }; if (v === null) delete b[k]; else b[k] = v; return { body: b }; },
});
/** kept to one decimal */
const decimal = (min: number, max: number) => (raw: unknown) => { const n = within(min, max, 0.1)(raw); return n === undefined ? undefined : Math.round(n * 10) / 10; };

/** "17:30", "17.30", "kl. 17", "5 pm": a time of day. "5" alone could be either half of the day, so it is asked. */
const clockTime = (raw: unknown): string | undefined => {
  const m = /^(?:at |kl\.? ?)?(\d{1,2})(?:[:.]([0-5]\d))? ?(am|pm)?$/u.exec(word(raw)), h = Number(m?.[1]);
  if (!m || (m[3] ? h < 1 || h > 12 : h > 23 || (!m[2] && m[1].length < 2))) return undefined;
  return `${String(m[3] ? (h % 12) + (m[3] === 'pm' ? 12 : 0) : h).padStart(2, '0')}:${m[2] ?? '00'}`;
};

export const SETTINGS = {
  language: {
    label: ['Language', 'Sprog'], values: 'en | da', get: (s) => s.language,
    parse: choice({ en: 'en', english: 'en', engelsk: 'en', da: 'da', danish: 'da', dansk: 'da' }), patch: (v) => ({ language: v }),
  } as SettingSpec,
  name: {
    label: ['Name', 'Navn'], values: 'up to 40 letters, or empty', get: (s) => s.name ?? null,
    parse: (raw) => (raw === null ? null : typeof raw !== 'string' || raw.trim().length > 40 ? undefined : raw.trim() || null),
    patch: (v) => ({ name: v }),
  } as SettingSpec,
  weightUnit: unit('weight', ['Weight unit', 'Vægtenhed'], 'kg', 'lb'),
  distanceUnit: unit('distance', ['Distance unit', 'Afstandsenhed'], 'km', 'mi'),
  lengthUnit: unit('length', ['Length unit', 'Længdeenhed'], 'cm', 'in'),
  dayStartHour: {
    label: ['New day starts at', 'Ny dag starter kl.'], values: `whole hour 0–${MAX_DAY_START}`, get: (s) => s.dayStartHour,
    parse: (raw) => { const n = within(0, MAX_DAY_START, 1)(raw); return n !== undefined && n === parseNum(raw as string | number) ? n : undefined; },
    patch: (v) => ({ dayStartHour: v }),
  } as SettingSpec,
  weekStart: {
    label: ['Week starts on', 'Ugen starter'], values: 'monday | sunday', get: (s) => s.weekStart,
    parse: choice({ monday: 1, mandag: 1, 1: 1, sunday: 0, 'søndag': 0, 0: 0 }), patch: (v) => ({ weekStart: v }),
  } as SettingSpec,
  restSeconds: {
    label: ['Default rest', 'Standardpause'], values: '15–600 seconds, in steps of 5', get: (s) => s.restDefaultSec,
    parse: within(15, 600, 5), patch: (v) => ({ restDefaultSec: v }),
  } as SettingSpec,
  coachFirst: {
    label: ['Coach speaks first', 'Coachen taler først'], values: 'on | off', get: (s) => s.coachFirst ?? 'on',
    parse: choice({ on: 'on', yes: 'on', 'til': 'on', ja: 'on', off: 'off', no: 'off', fra: 'off', nej: 'off' }), patch: (v) => ({ coachFirst: v === 'off' ? 'off' : null }),
  } as SettingSpec,
  trainAt: {
    label: ['Reminder to train', 'Påmindelse om træning'], values: 'a time like 17:30, or empty', get: (s) => s.trainAt ?? null,
    parse: (raw) => (raw === null || ['', 'off', 'fra', 'none'].includes(word(raw)) ? null : clockTime(raw)), patch: (v) => ({ trainAt: v }),
  } as SettingSpec,
  birthYear: body('birthYear', ['Birth year', 'Fødselsår'], 'a year from 1900', (raw) => within(1900, new Date().getFullYear(), 1)(raw)),
  sex: body('sex', ['Sex', 'Køn'], 'male | female', choice({ male: 'male', man: 'male', mand: 'male', female: 'female', woman: 'female', kvinde: 'female' })),
  heightCm: body('heightCm', ['Height', 'Højde'], '100–250 cm', within(100, 250, 1)),
  goalWeightKg: body('goalWeightKg', ['Goal weight', 'Målvægt'], '30–300 kg', decimal(30, 300)),
  kcal: target('kcal'), protein: target('protein'), carbs: target('carbs'), fat: target('fat'), fibre: target('fibre'), waterMl: target('waterMl'),
};
export type SettingKey = keyof typeof SETTINGS;
export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

const liveSettings = (records: readonly AnyRecord[]) => records.find((r): r is Settings => r.kind === 'settings' && !r.deleted);

export function readSetting(records: readonly AnyRecord[], key: SettingKey): SettingValue {
  return SETTINGS[key].get(liveSettings(records) ?? defaultSettings());
}

export const shown = (key: SettingKey, v: SettingValue, da: boolean) =>
  v === null ? (key === 'trainAt' ? (da ? 'fra' : 'off') : '–') : key === 'coachFirst' ? (v === 'off' ? (da ? 'fra' : 'off') : (da ? 'til' : 'on')) : key === 'weekStart' ? (v === 1 ? (da ? 'mandag' : 'Monday') : (da ? 'søndag' : 'Sunday'))
    : key === 'heightCm' ? `${v} cm` : key === 'goalWeightKg' ? `${v} kg`
    : key === 'dayStartHour' ? `${String(v).padStart(2, '0')}:00` : key === 'restSeconds' ? `${v} s`
    : Object.hasOwn(TARGET_UNIT, key) ? `${v} ${TARGET_UNIT[key as TargetKey]}` : String(v);

const DATED = ['food', 'water', 'bodyweight', 'measurement', 'activity', 'dayNote', 'session', 'slot', 'set'];

/**
 * A later or earlier day start moves "today". What happened between midnight and the two starts goes with it, so tonight's
 * meals and workout stay on the screen they were on, and nothing is left dated in the future. Everything older keeps its
 * day; a record that had none gets the one it was shown on. Nothing is added or removed, only `day` is written.
 * `stay`: records that already have the day the new start gives them (they came in with it).
 */
export function dayMoves(records: AnyRecord[], o: { now: number; tz: string; from: number; to: number; stay?: (id: string) => boolean }): Op[] {
  const today = dayKeyAt(o.now, o.tz, o.from), next = dayKeyAt(o.now, o.tz, o.to);
  const live = records.filter((r) => !r.deleted && DATED.includes(r.kind));
  // a workout or a practice happens when it starts, however long before or after that it was written down
  const when = (r: AnyRecord) => (r.kind === 'session' ? r.startedAt ?? r.at : r.kind === 'activity' ? r.startAt ?? r.at : r.at);
  const dayOf = (r: AnyRecord) => r.day ?? dayKeyAt(when(r), r.tz, o.from);
  const tonight = (r: AnyRecord) => today !== next && !o.stay?.(r.id) && dayOf(r) === today &&
    dayKeyAt(when(r), r.tz, o.from) === today && dayKeyAt(when(r), r.tz, o.to) === next;
  const moved = new Set<string>();
  const foods = live.filter((r): r is FoodLog => r.kind === 'food');
  const marker = (f: FoodLog) => { const m = readPlannedMeal(f); return m !== f && plannedMealOf(m.foodRef) ? m.foodRef : undefined; };
  for (const r of live) {
    if (r.kind === 'dayNote' || r.kind === 'slot' || r.kind === 'set' || !tonight(r)) continue;
    if (r.kind === 'session' && r.state === 'planned') continue;
    if (r.kind === 'bodyweight' && r.dateOnly) continue;
    // a workout or practice with only a day was before the moment it was written down: it stays, unless that would be tomorrow
    if (next > today && ((r.kind === 'session' && r.startedAt === undefined) || (r.kind === 'activity' && r.startAt === undefined))) continue;
    // old planned-meal taps count once a day: never move one onto its twin or away from one, or the totals would change
    if (r.kind === 'food' && marker(r) && foods.some((f) => f !== r && marker(f) === marker(r) &&
      (dayOf(f) === next || (dayOf(f) === today && !tonight(f))))) continue;
    moved.add(r.id);
  }
  for (const r of live) if ((r.kind === 'slot' || r.kind === 'set') && moved.has(r.sessionId) && dayOf(r) === today) moved.add(r.id);
  // "that day's food is all of it" follows the food only when none of it stays behind
  const emptied = foods.some((f) => dayOf(f) === today && moved.has(f.id)) && !foods.some((f) => dayOf(f) === today && !moved.has(f.id));
  if (emptied && !live.some((r) => r.kind === 'dayNote' && dayOf(r) === next)) {
    for (const r of live as DayNote[]) if (r.kind === 'dayNote' && dayOf(r) === today) moved.add(r.id);
  }
  return live.flatMap((r): Op[] => {
    const day = moved.has(r.id) ? next : dayOf(r);
    if (o.stay?.(r.id)) return [];
    return day === r.day ? [] : [{ op: 'update', id: r.id, set: { day } }];
  });
}

/** The settings record where there is none: a new one, or the deleted one started over. */
function firstSettings(all: readonly AnyRecord[], source: Source, more: Partial<Settings> = {}): Op {
  const gone = all.find((r) => r.kind === 'settings');
  return gone ? { op: 'update', id: gone.id, set: { deleted: null, source, name: null, coachFirst: null, trainAt: null, body: null, weightSteps: null, targetsWas: null, ...defaultSettings(), ...more } }
    : { op: 'create', record: { id: 'settings', kind: 'settings', ...defaultSettings(), ...more } as NewRecord };
}

/** Their own weight jump for one lift, in kg, from which its next weights are worked out (training.ts); null: the app picks it. */
export function setWeightStep(records: readonly AnyRecord[], o: { exerciseId: string; kg: number | null }): { ok: false; why: 'badNumber' | 'same' } | { ok: true; action: ActionInput } {
  const cur = liveSettings(records), { [o.exerciseId]: was, ...rest } = cur?.weightSteps ?? {}, kg = o.kg === null ? undefined : Math.round(o.kg * 1000) / 1000;
  if (kg !== undefined && !(kg > 0 && kg <= 50)) return { ok: false, why: 'badNumber' };
  if (kg === was) return { ok: false, why: 'same' };
  const weightSteps = { ...rest, ...(kg === undefined ? {} : { [o.exerciseId]: kg }) };
  return { ok: true, action: { type: 'settings.change', label: 'Changed the weight jump', ops: [cur ? { op: 'update', id: cur.id, set: { weightSteps } } : firstSettings(records, 'tap', { weightSteps })] } };
}

/** One setting's new value on the records as they are. Without any settings yet they are made with it. */
export function settingOps(all: readonly AnyRecord[], key: SettingKey, value: SettingValue, o: { now: number; tz: string; source: Source }): Op[] {
  const cur = liveSettings(all), goal = SETTINGS[key].goal, patch = SETTINGS[key].patch(value, cur ?? defaultSettings());
  const set: Op = cur ? { op: 'update', id: cur.id, set: patch, ...(goal ? { target: { key: goal, before: cur.targets[goal], value: value as number | null } } : {}) } : firstSettings(all, o.source, patch);
  return key === 'dayStartHour' ? [set, ...dayMoves([...all], { now: o.now, tz: o.tz, from: cur?.dayStartHour ?? 0, to: value as number })] : [set];
}

export type Changed = { ok: true; actionId: string; label: string } | { ok: false; reason: string };

/**
 * Change one setting, as one Undo-able action. `value` may be what was typed or said ("lb", "søndag", "2.500"); an empty
 * name or target clears it. Says why when nothing was written. `lang`: what the screens are in, which needn't be the
 * language chosen here (the app is in English for now); left out, it is the chosen one.
 */
export async function changeSetting(e: Engine, key: SettingKey, value: unknown, o: { source?: Source; lang?: 'en' | 'da' } = {}): Promise<Changed> {
  const spec = SETTINGS[key];
  const parsed = spec.parse(value);
  if (parsed === undefined) return { ok: false, reason: `${spec.label[0]} takes ${spec.values}` };
  await e.settle();
  await e.refresh();
  const before = readSetting(e.allRecords(), key);
  if (before === parsed) return { ok: false, reason: `${spec.label[0]} is already ${shown(key, parsed, false)}` };
  const source = o.source ?? 'tap', { now, tz } = e.moment();
  // The record itself is made in an action of its own, so undoing a change never has to take the whole record away.
  const made = await e.commit({ type: 'settings.start', label: 'Settings', source, ops: [], opsFrom: (all) => (liveSettings(all) ? [] : [firstSettings(all, source)]) });
  if (made.status === 'failed') return { ok: false, reason: made.error!.message };
  const da = (o.lang ?? (key === 'language' ? parsed : readSetting(e.allRecords(), 'language'))) === 'da';
  const label = `${spec.label[da ? 1 : 0]}: ${shown(key, before, da)} → ${shown(key, parsed, da)}`;
  const res = await e.commit({ type: 'settings.change', label, source, ops: [], opsFrom: (all) => settingOps(all, key, parsed, { now, tz, source }) });
  if (res.status !== 'saved') return { ok: false, reason: res.error?.message ?? 'nothing changed' };
  return { ok: true, actionId: res.action!.id, label };
}

/**
 * Undo a change made here. A meal or set deleted since doesn't hold the setting back: the rest is put back and that one
 * is left alone. A setting changed again since is a conflict, and nothing is written.
 */
export async function undoSetting(e: Engine, actionId: string) {
  const first = await e.undo(actionId);
  // deleted records too: a settings record removed since is still a conflict on the setting itself
  const settings = new Set(e.all('settings', true).map((s) => s.id));
  if (first.status !== 'conflict' || first.conflicts!.some((c) => settings.has(c.id))) return first;
  return e.undo(actionId, { skipConflicts: true });
}
