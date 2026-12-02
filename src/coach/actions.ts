/**
 * What the Coach can change, and how (docs/COACH.md §3, Answer Bar rule 7). The AI only PROPOSES an action. Code then:
 * 1. validates the parameters (types, ranges, hard safety limits),
 * 2. checks the current state (the record exists, the value really changes),
 * 3. applies it through the engine's action log (one action, Undo-able),
 * 4. verifies it by reading the record back.
 * Only a verified result becomes a "Did in the app" line. A proposal that is consequential (a target, forgetting a card)
 * is shown as a preview first unless the person gave a direct command.
 *
 * The catalog: targets, memory, water, weight, moving a planned session, and logging or correcting a food. More join one by one,
 * each with the same four steps and its own tests.
 */
import type { Engine } from '../engine/engine';
import { readPlannedMeal } from '../engine/planned-meals';
import type { AnyRecord, FoodLog, MemoryCard, MemoryTopic, Plan, Portion, QuietCheckInTopic, Routine, Settings } from '../engine/model';
import { routineOn } from './training-facts';
import type { NewRecord, Op } from '../engine/plan';
import { addDays, dayKeyAt, diffDays, isDayKey } from '../engine/time';
import { CHECK_IN_WINDOW, dismissibleCheckIns, openCheckIns, quietId, quietPermission } from './check-in';
import { workoutFinish } from './short-workout';
import { deepEqual, newId } from '../engine/util';

export type TargetKey = 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre' | 'waterMl';
const TARGET_UNIT: Record<TargetKey, string> = { kcal: 'kcal', protein: 'g', carbs: 'g', fat: 'g', fibre: 'g', waterMl: 'ml' };
/** sane ranges; kcal below 1,200 is never set by the Coach (Answer Bar rule 12: very low intake gets care, not a plan) */
const TARGET_RANGE: Record<TargetKey, [number, number]> = { kcal: [1200, 6000], protein: [20, 400], carbs: [20, 900], fat: [20, 300], fibre: [5, 100], waterMl: [500, 6000] };
const TOPICS: readonly MemoryTopic[] = ['about', 'goal', 'promise', 'preference', 'health', 'life'];

export type Proposal =
  | { name: 'set_target'; key: TargetKey; value: number }
  | { name: 'remember'; text: string; topic: MemoryTopic; from?: string; until?: string; replacesId?: string }
  | { name: 'forget'; memoryId: string }
  | { name: 'shorten_workout'; sessionId: string; minutes: number }
  | { name: 'check_in'; after: 'workout' | 'wrestling'; question: string; eventDay: string; memoryId: string }
  | { name: 'close_check_in'; itemId: string }
  /** Local-only, derived from an explicit request to stop initiating a topic. */
  | { name: 'quiet_check_ins'; topic: QuietCheckInTopic }
  | { name: 'log_water'; ml: number }
  | { name: 'log_weight'; kg: number }
  /** move the session planned on one day to another (one week only; the weekly plan stays) */
  | { name: 'move_session'; from: string; to: string }
  /** skip the planned sessions from one day to another, all of them or only one routine's ("no legs for a month") */
  | { name: 'skip_sessions'; from: string; to: string; routine?: string }
  /** a food the person said they ate, with the AI's estimate, stored and shown as an estimate */
  | { name: 'log_food'; food: string; amount: number; unit: FoodUnit; kcal: number; protein: number; meal?: Meal }
  /** a correction to one of today's entries ("no, 2 eggs"): code scales its nutrients, the AI gives only the new amount */
  | { name: 'fix_food'; foodId: string; amount: number };

export type FoodUnit = Portion['unit'];
const FOOD_UNITS: readonly FoodUnit[] = ['g', 'ml', 'piece', 'portion'];
export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';
const MEALS: readonly Meal[] = ['breakfast', 'lunch', 'dinner', 'snack'];

function foodLimits(amount: number, unit: FoodUnit, kcal?: number, protein?: number): string | undefined {
  const measured = unit === 'g' || unit === 'ml';
  if (!Number.isFinite(amount) || amount <= 0 || amount > (measured ? 3000 : 20)) return `${amount} ${unit} is not a plausible amount`;
  if ((kcal !== undefined && (!Number.isFinite(kcal) || kcal < 0 || kcal > 4000)) ||
      (protein !== undefined && (!Number.isFinite(protein) || protein < 0 || protein > 250))) return 'the estimate is out of range';
  if (kcal !== undefined && protein !== undefined && protein * 4 > kcal + 20) return 'more protein than the calories allow';
  if (measured && kcal !== undefined && kcal > amount * 9.5) return 'more calories than that weight can hold';
}

/** how the person asked: a direct command is done at once; a Coach suggestion arrives as a preview */
export type Mode = 'command' | 'proposal';

export interface PlanScope {
  planId: string;
  days: { date: string; routine: string | null; origin?: string }[];
}
export interface WorkoutScope { sessionId: string; keep: { id: string; exerciseId: string }[]; trimIds: string[] }

function planScope(plan: Plan, dates: string[]): PlanScope {
  return { planId: plan.id, days: dates.map((date) => {
    const origin = plan.overrides.find((x) => x.date === date)?.originDate;
    return { date, routine: routineOn(plan, date) ?? null, ...(origin ? { origin } : {}) };
  }) };
}

export type Checked =
  | { ok: true; proposal: Proposal; mode: Mode; preview: boolean; label: string; ops: Op[]; planScope?: PlanScope; memoryRev?: number; workoutScope?: WorkoutScope; checkInPermission?: string }
  | { ok: false; reason: string };

export interface Did { actionId: string; label: string; undo: true }

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown, max: number) => typeof v === 'string' && v.trim().length >= 2 && v.trim().length <= max ? v.trim() : null;
const fmtIn = (da: boolean) => (n: number) => n.toLocaleString(da ? 'da-DK' : 'en-GB');
/** what a target is called in a label, in the person's language (a Danish reply never shows "remembered" or "3,000") */
const TARGET_NAME: Record<TargetKey, [string, string]> = { kcal: ['kcal target', 'kaloriemål'], protein: ['protein target', 'proteinmål'], carbs: ['carbs target', 'kulhydratmål'], fat: ['fat target', 'fedtmål'], fibre: ['fibre target', 'fibermål'], waterMl: ['water target', 'vandmål'] };

/** Turn whatever the AI sent into a typed proposal, or say what's wrong with it. Never guesses a missing value. */
export function readProposal(raw: unknown): Proposal | { error: string } {
  if (!raw || typeof raw !== 'object') return { error: 'not an object' };
  const o = raw as Record<string, unknown>;
  switch (o.name) {
    case 'set_target':
      if (!Object.hasOwn(TARGET_RANGE, String(o.key))) return { error: `unknown target ${String(o.key)}` };
      if (!isNum(o.value)) return { error: 'value is not a number' };
      return { name: 'set_target', key: o.key as TargetKey, value: Math.round(o.value) };
    case 'remember': {
      const text = str(o.text, 200);
      if (!text) return { error: 'memory text must be 2–200 characters' };
      if (!TOPICS.includes(o.topic as MemoryTopic)) return { error: `unknown topic ${String(o.topic)}` };
      if (o.from !== undefined && o.from !== '' && !isDayKey(o.from)) return { error: 'from must be YYYY-MM-DD or empty' };
      if (o.until !== undefined && !isDayKey(o.until)) return { error: 'until must be YYYY-MM-DD' };
      if (o.replacesId !== undefined && typeof o.replacesId !== 'string') return { error: 'invalid memory id' };
      return { name: 'remember', text, topic: o.topic as MemoryTopic, ...(isDayKey(o.from) ? { from: o.from } : {}), ...(o.until ? { until: o.until as string } : {}), ...(o.replacesId ? { replacesId: o.replacesId } : {}) };
    }
    case 'forget':
      return typeof o.memoryId === 'string' && o.memoryId ? { name: 'forget', memoryId: o.memoryId } : { error: 'no memoryId' };
    case 'shorten_workout':
      return typeof o.sessionId === 'string' && o.sessionId && isNum(o.minutes) && Number.isSafeInteger(o.minutes) && o.minutes >= 1
        ? { name: 'shorten_workout', sessionId: o.sessionId, minutes: o.minutes } : { error: 'a live session id and whole positive minutes are required' };
    case 'check_in': {
      const question = str(o.question, 160);
      if (!question || !['workout', 'wrestling'].includes(String(o.after)) || typeof o.memoryId !== 'string' || (o.eventDay !== '' && !isDayKey(o.eventDay))) return { error: 'invalid after-session check-in' };
      return { name: 'check_in', after: o.after as 'workout' | 'wrestling', question, eventDay: o.eventDay as string, memoryId: o.memoryId };
    }
    case 'close_check_in':
      return typeof o.itemId === 'string' && o.itemId ? { name: 'close_check_in', itemId: o.itemId } : { error: 'no check-in id' };
    case 'log_water':
      return isNum(o.ml) ? { name: 'log_water', ml: Math.round(o.ml) } : { error: 'ml is not a number' };
    case 'log_weight':
      return isNum(o.kg) ? { name: 'log_weight', kg: Math.round(o.kg * 10) / 10 } : { error: 'kg is not a number' };
    case 'move_session':
      return isDayKey(o.from) && isDayKey(o.to) ? { name: 'move_session', from: o.from, to: o.to } : { error: 'from and to must be YYYY-MM-DD' };
    case 'skip_sessions': {
      if (!isDayKey(o.from) || !isDayKey(o.to)) return { error: 'from and to must be YYYY-MM-DD' };
      const routine = typeof o.routine === 'string' && !/^(all|alle|alt|everything)?$/i.test(o.routine.trim()) ? o.routine.trim().slice(0, 60) : undefined;
      return { name: 'skip_sessions', from: o.from, to: o.to, ...(routine ? { routine } : {}) };
    }
    case 'log_food': {
      const food = str(o.food, 80);
      if (!food) return { error: 'food name must be 2–80 characters' };
      if (!isNum(o.amount) || !FOOD_UNITS.includes(o.unit as FoodUnit)) return { error: 'amount and unit (g, ml, piece, portion) are needed' };
      if (!isNum(o.kcal) || !isNum(o.protein)) return { error: 'kcal and protein estimates are needed' };
      if (o.meal !== undefined && !MEALS.includes(o.meal as Meal)) return { error: `unknown meal ${String(o.meal)}` };
      return { name: 'log_food', food, amount: Math.round(o.amount * 10) / 10, unit: o.unit as FoodUnit, kcal: Math.round(o.kcal), protein: Math.round(o.protein), ...(o.meal ? { meal: o.meal as Meal } : {}) };
    }
    case 'fix_food':
      return typeof o.foodId === 'string' && o.foodId && isNum(o.amount) ? { name: 'fix_food', foodId: o.foodId, amount: Math.round(o.amount * 10) / 10 } : { error: 'foodId and amount are needed' };
    default:
      return { error: `unknown action ${String(o.name)}` };
  }
}

/** Steps 1 and 2: validate and check against the current state. Pure: nothing is written here. */
export function check(p: Proposal, mode: Mode, o: { records: AnyRecord[]; now: number; tz: string; lang?: 'en' | 'da' }): Checked {
  const settings = o.records.find((r): r is Settings => r.kind === 'settings' && !r.deleted);
  const day = dayKeyAt(o.now, o.tz, settings?.dayStartHour ?? 0);
  const da = (o.lang ?? settings?.language) === 'da';
  const fmt = fmtIn(da);
  const ok = (preview: boolean, label: string, ops: Op[], scope?: PlanScope): Checked => {
    const editsNote = p.name === 'forget' || (p.name === 'remember' && p.replacesId);
    const op = editsNote ? ops.find((write) => 'ifRev' in write) : undefined;
    const memoryRev = op && 'ifRev' in op ? op.ifRev : undefined;
    return { ok: true, proposal: p, mode, preview, label, ops, ...(scope ? { planScope: scope } : {}), ...(memoryRev !== undefined ? { memoryRev } : {}) };
  };
  switch (p.name) {
    case 'set_target': {
      const [lo, hi] = TARGET_RANGE[p.key];
      if (p.value < lo || p.value > hi) return { ok: false, reason: `${p.key} target ${p.value} is outside ${lo}–${hi}` };
      const before = settings?.targets[p.key];
      if (before === p.value) return { ok: false, reason: `${p.key} target is already ${p.value}` };
      const unit = TARGET_UNIT[p.key];
      const label = `${TARGET_NAME[p.key][da ? 1 : 0]} ${before !== undefined ? `${fmt(before)} → ` : ''}${fmt(p.value)} ${unit}`;
      // no live settings: bring back one Undo removed (an id is never created twice, even deleted: Codex, PR #73), else create
      const gone = o.records.find((r): r is Settings => r.kind === 'settings' && !!r.deleted);
      const ops: Op[] = settings
        ? [{ op: 'update', id: settings.id, set: { targets: { ...settings.targets, [p.key]: p.value } } }]
        : gone
          ? [{ op: 'update', id: gone.id, set: { deleted: null, targets: { [p.key]: p.value } } }]
          : [{ op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: { [p.key]: p.value } } as NewRecord }];
      return ok(mode === 'proposal', label, ops);
    }
    case 'shorten_workout': {
      if (!Number.isSafeInteger(p.minutes) || p.minutes < 1) return { ok: false, reason: 'invalid workout duration' };
      const finish = workoutFinish(o.records, p.sessionId, p.minutes, o.now, da);
      if (!finish || !finish.trimIds.length) return { ok: false, reason: 'no pending sets to trim in that session' };
      const pending = new Set([...finish.trimIds, ...finish.keep.map((s) => s.id)]);
      const trim = new Set(finish.trimIds);
      const ops: Op[] = [{ op: 'update', id: finish.session.id, ifRev: finish.session.rev, set: {} }];
      for (const r of o.records) if (r.kind === 'set' && pending.has(r.id)) {
        ops.push({ op: 'update', id: r.id, ifRev: r.rev, set: trim.has(r.id) ? { trimmed: true } : {} });
      }
      return { ok: true, proposal: p, mode, preview: true, label: finish.label, ops,
        workoutScope: { sessionId: p.sessionId, keep: finish.keep, trimIds: finish.trimIds } };
    }
    case 'remember': {
      const firstDay = p.from ?? (p.until && p.until < day ? p.until : day);
      if (!isDayKey(firstDay) || (p.until && p.until < firstDay)) return { ok: false, reason: 'invalid memory period' };
      if (p.until !== undefined && !isDayKey(p.until)) return { ok: false, reason: 'invalid memory end date' };
      const previous: Op[] = [];
      if (p.replacesId) {
        const old = o.records.find((r): r is MemoryCard => r.kind === 'memory' && r.id === p.replacesId && !r.deleted);
        if (!old || old.topic !== p.topic || old.goal) return { ok: false, reason: 'no matching editable note' };
        if (old.text === p.text && old.validUntil === p.until && (!p.from || old.validFrom === p.from)) return { ok: false, reason: 'already remembered' };
        const temporaryException = old.scope === 'standing' && !!p.until;
        if (!temporaryException && !(old.validFrom <= day && firstDay > day)) {
          const set = { text: p.text, validFrom: firstDay, validUntil: p.until ?? null, scope: p.until ? 'oneOff' : 'standing',
            lastSeen: o.now, origin: mode === 'command' ? 'said' : 'agreed', was: [...(old.was ?? []), { text: old.text, at: o.now }] };
          return ok(mode === 'proposal', `${da ? 'rettede noten til' : 'updated the note to'} "${p.text}"`, [{ op: 'update', id: old.id, ifRev: old.rev, set }]);
        }
        // A new standing schedule starts on the day they specified. A temporary exception leaves the usual schedule
        // available afterwards. Check the original revision in the same transaction as the new note in both cases.
        const shorten = !temporaryException && (!old.validUntil || old.validUntil >= firstDay);
        previous.push({ op: 'update', id: old.id, ifRev: old.rev, set: shorten ? { validUntil: addDays(firstDay, -1) } : {} });
      }
      // only a current card is a duplicate: "exam week" that ended in October can be remembered again for November (Codex, PR #73)
      const same = o.records.find((r): r is MemoryCard => r.kind === 'memory' && !r.deleted && r.text.toLowerCase() === p.text.toLowerCase() && (p.until === undefined || r.validUntil === p.until) && (p.from ? r.validFrom === p.from : r.validFrom <= day) && !(r.validUntil && r.validUntil < day));
      if (same) return { ok: false, reason: 'already remembered' };
      const id = newId('m');
      const record = { id, kind: 'memory', day, text: p.text, topic: p.topic, scope: p.until ? 'oneOff' : 'standing', validFrom: firstDay, lastSeen: o.now, origin: mode === 'command' ? 'said' : 'agreed', ...(p.until ? { validUntil: p.until } : {}) } as NewRecord;
      return ok(mode === 'proposal', `${da ? 'huskede' : 'remembered'} "${p.text}"`, [{ op: 'create', record }, ...previous]);
    }
    case 'forget': {
      const m = o.records.find((r): r is MemoryCard => r.id === p.memoryId && r.kind === 'memory');
      if (!m || m.deleted) return { ok: false, reason: 'no such memory' };
      return ok(mode === 'proposal', `${da ? 'glemte' : 'forgot'} "${m.text}"`, [{ op: 'delete', id: m.id, ifRev: m.rev }]);
    }
    case 'check_in': {
      if (p.eventDay && (p.eventDay < day || diffDays(p.eventDay, day) >= 14)) return { ok: false, reason: 'the check-in date is outside the next two weeks' };
      if (openCheckIns(o.records, o.now).some((i) => i.checkIn!.after === p.after && (i.checkIn!.eventDay ?? '') === p.eventDay && i.text === p.question)) return { ok: false, reason: 'that check-in is already scheduled' };
      const memory = o.records.find((r): r is MemoryCard => r.kind === 'memory' && !r.deleted && r.id === p.memoryId && r.validFrom <= day && (!r.validUntil || r.validUntil >= day));
      if (p.memoryId && !memory?.stamp) return { ok: false, reason: 'that memory is no longer current' };
      const timing = p.after === 'wrestling' ? (da ? 'brydetræning' : 'wrestling practice') : (da ? 'træningspas' : 'gym workout');
      const when = p.eventDay ? (da ? ' den ' : ' on ') + p.eventDay : '';
      const label = da ? `Spørg efter næste registrerede ${timing}${when}, når jeg åbner Coachen: ${p.question}` : `Ask when I open Coach after the next logged ${timing}${when}: ${p.question}`;
      const permission = quietPermission(p.question, o.records);
      const record: NewRecord = { id: newId('checkin'), kind: 'coachItem', stage: 'accepted', text: p.question, at: o.now, day, expiresAt: o.now + CHECK_IN_WINDOW,
        checkIn: { after: p.after, ...(permission ? { quietPermission: permission } : {}), ...(p.eventDay ? { eventDay: p.eventDay } : {}) }, ...(memory?.stamp ? { builtFrom: { [memory.id]: memory.stamp } } : {}) };
      return { ok: true, mode, proposal: p, preview: mode === 'proposal', label, ops: [{ op: 'create', record }], checkInPermission: permission, memoryRev: memory?.rev };
    }
    case 'quiet_check_ins': {
      const id = quietId(p.topic);
      const old = o.records.find((r) => r.kind === 'coachItem' && r.id === id);
      const label = da ? 'opfølgninger om emnet slået fra' : 'check-ins for that topic turned off';
      // Persist the scope only. No raw message, reason or free-text memory.
      const op: Op = old?.kind === 'coachItem'
        ? { op: 'update', id, ifRev: old.rev, set: { deleted: null, quietVersion: (old.quietVersion ?? 1) + 1 } }
        : { op: 'create', record: { id, kind: 'coachItem', quietTopic: p.topic, quietVersion: 1, stage: 'accepted', text: '' } };
      return ok(false, label, [op]);
    }
    case 'close_check_in': {
      const item = dismissibleCheckIns(o.records, o.now).find((i) => i.id === p.itemId);
      if (!item) return { ok: false, reason: 'the check-in is already closed' };
      return ok(mode === 'proposal', da ? 'afsluttede opfølgningen' : 'closed the check-in', [{ op: 'update', id: item.id, ifRev: item.rev, set: { stage: 'dismissed' } }]);
    }
    case 'log_water':
      if (p.ml < 50 || p.ml > 3000) return { ok: false, reason: `${p.ml} ml is outside 50–3,000` };
      return ok(false, da ? `loggede ${fmt(p.ml)} ml vand` : `logged ${fmt(p.ml)} ml water`, [{ op: 'create', record: { id: newId('w'), kind: 'water', day, ml: p.ml } as NewRecord }]);
    case 'log_weight':
      if (p.kg < 30 || p.kg > 300) return { ok: false, reason: `${p.kg} kg is outside 30–300` };
      return ok(false, `${da ? 'loggede' : 'logged'} ${fmt(p.kg)} kg`, [{ op: 'create', record: { id: newId('bw'), kind: 'bodyweight', day, kg: p.kg } as NewRecord }]);
    case 'move_session': {
      const plan = o.records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
      if (!plan || plan.mode !== 'weekly') return { ok: false, reason: 'no weekly plan to move a session in' };
      if (p.from < day || p.to < day) return { ok: false, reason: 'a past day cannot be moved' };
      if (diffDays(p.to, day) > 14 || diffDays(p.from, day) > 14) return { ok: false, reason: 'only the next two weeks can be moved' };
      if (p.from === p.to) return { ok: false, reason: 'the session is already on that day' };
      const moving = routineOn(plan, p.from);
      if (!moving) return { ok: false, reason: `nothing is planned on ${p.from}` };
      const routines = new Map(o.records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted).map((r) => [r.id, r.name]));
      const name = routines.get(moving) ?? moving;
      const replaced = routineOn(plan, p.to);
      const fromOverride = plan.overrides.find((x) => x.date === p.from);
      // leaving a day: an override is taken off (the day goes back to its weekly routine); a weekly day is cleared
      let overrides = plan.overrides.filter((x) => x.date !== p.from && x.date !== p.to);
      let cleared = plan.cleared.filter((d) => d !== p.to);
      // a session the Coach moved here (its origin is another day) leaves the day's own weekly routine behind; anything else
      // leaves the day empty. Origin, not routine name, tells them apart: Pull Tue and Thu stays Pull Thu (Codex, PR #82)
      if (!(fromOverride?.originDate && fromOverride.originDate !== p.from)) cleared = [...cleared, p.from];
      overrides = [...overrides, { date: p.to, routineId: moving, originDate: fromOverride?.originDate ?? p.from }];
      const label = `${da ? 'flyttede' : 'moved'} ${name} ${dayName(p.from, da)} → ${dayName(p.to, da)}${replaced ? ` (${da ? 'i stedet for' : 'instead of'} ${routines.get(replaced) ?? replaced})` : ''}`;
      return ok(mode === 'proposal' || !!replaced, label, [{ op: 'update', id: plan.id, ifRev: plan.rev, set: { overrides, cleared } }], planScope(plan, [p.from, p.to]));
    }
    case 'skip_sessions': {
      const plan = o.records.find((r): r is Plan => r.kind === 'plan' && !r.deleted);
      if (!plan || plan.mode !== 'weekly') return { ok: false, reason: 'no weekly plan to skip sessions in' };
      if (p.from < day || p.to < p.from) return { ok: false, reason: 'only today and later can be skipped' };
      if (diffDays(p.to, day) > 42) return { ok: false, reason: 'only the next six weeks can be skipped' };
      const routines = new Map(o.records.filter((r): r is Routine => r.kind === 'routine' && !r.deleted).map((r) => [r.id, r.name]));
      // an exact name or id first; a part of a name only when it points at one routine ("Pull" never also takes "Pull
      // accessories") (Codex, PR #148)
      const want = p.routine?.toLowerCase();
      const exact = want ? [...routines].filter(([id, name]) => id.toLowerCase() === want || name.toLowerCase() === want).map(([id]) => id) : [];
      const part = want && !exact.length ? [...routines].filter(([, name]) => name.toLowerCase().includes(want)).map(([id]) => id) : [];
      if (part.length > 1) return { ok: false, reason: `${p.routine} could mean ${part.map((id) => routines.get(id)).join(' or ')}` };
      const only = new Set(exact.length ? exact : part);
      const days: string[] = [];
      for (let d = p.from; d <= p.to; d = addDays(d, 1)) {
        const r = routineOn(plan, d);
        if (r && (!want || only.has(r))) days.push(d);
      }
      if (!days.length) return { ok: false, reason: p.routine ? `no ${p.routine} planned in that time` : 'nothing is planned in that time' };
      const overrides = plan.overrides.filter((x) => !days.includes(x.date));
      const cleared = [...new Set([...plan.cleared, ...days])];
      const names = [...new Set(days.map((d) => routines.get(routineOn(plan, d)!) ?? routineOn(plan, d)!))].join(', ');
      const when = days.length === 1 ? dayName(days[0], da) : `${dayName(days[0], da)} – ${dayName(days.at(-1)!, da)}`;
      const label = `${da ? 'sprang over' : 'skipped'} ${names} ×${days.length} (${when})`;
      return ok(mode === 'proposal', label, [{ op: 'update', id: plan.id, ifRev: plan.rev, set: { overrides, cleared } }], planScope(plan, days));
    }
    case 'log_food': {
      const reason = foodLimits(p.amount, p.unit, p.kcal, p.protein);
      if (reason) return { ok: false, reason };
      const portion: Portion = { amount: p.amount, unit: p.unit };
      const record = { id: newId('f'), kind: 'food', day, name: p.food, meal: p.meal ?? mealAt(o.now, o.tz), dataSource: 'estimate', portion, ...(p.unit === 'g' ? { grams: p.amount } : p.unit === 'ml' ? { ml: p.amount } : {}), estimated: true, nutrients: { kcal: p.kcal, protein: p.protein } } as NewRecord;
      return ok(false, `${da ? 'loggede' : 'logged'} ${p.food}, ${fmt(p.amount)} ${unitWord(p.unit, p.amount, da)} (${da ? 'skøn' : 'estimate'}: ${fmt(p.kcal)} kcal, ${fmt(p.protein)} g protein)`, [{ op: 'create', record }]);
    }
    case 'fix_food': {
      const entry = o.records.find((r): r is FoodLog => r.id === p.foodId && r.kind === 'food' && !r.deleted);
      if (!entry) return { ok: false, reason: 'no such food entry' };
      const f = readPlannedMeal(entry);
      if ((f.day ?? dayKeyAt(f.at, f.tz, settings?.dayStartHour ?? 0)) !== day) return { ok: false, reason: "only today's entries can be corrected here" };
      if (p.amount <= 0 || f.portion.amount <= 0) return { ok: false, reason: 'the new amount must be above 0' };
      if (p.amount === f.portion.amount) return { ok: false, reason: `that entry is already ${p.amount} ${f.portion.unit}` };
      const k = p.amount / f.portion.amount;
      const nutrients = Object.fromEntries(Object.entries(f.nutrients).map(([n, v]) => [n, Math.round((v as number) * k * 10) / 10]));
      const reason = foodLimits(p.amount, f.portion.unit, nutrients.kcal, nutrients.protein);
      if (reason) return { ok: false, reason };
      const set = { ...(f !== entry ? { name: f.name, foodRef: f.foodRef, estimated: true } : {}), portion: { ...f.portion, amount: p.amount }, nutrients, ...(f.grams !== undefined ? { grams: Math.round(f.grams * k * 10) / 10 } : {}), ...(f.ml !== undefined ? { ml: Math.round(f.ml * k * 10) / 10 } : {}) };
      return ok(false, `${da ? 'rettede' : 'changed'} ${f.name} ${fmt(f.portion.amount)} → ${fmt(p.amount)} ${unitWord(f.portion.unit, p.amount, da)}`, [{ op: 'update', id: f.id, ifRev: f.rev, set }]);
    }
  }
}

const DAY_NAMES: [string[], string[]] = [['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], ['søn', 'man', 'tir', 'ons', 'tor', 'fre', 'lør']];
const MONTHS: [string[], string[]] = [['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.']];
const weekdayOf = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
/** "Thu 5 Nov" / "tor 5. nov." */
const dayName = (d: string, da: boolean) => `${DAY_NAMES[da ? 1 : 0][weekdayOf(d)]} ${Number(d.slice(8))}${da ? '.' : ''} ${MONTHS[da ? 1 : 0][Number(d.slice(5, 7)) - 1]}`;
const unitWord = (u: FoodUnit, n: number, da: boolean) => (u === 'piece' ? (da ? 'stk.' : n === 1 ? 'piece' : 'pieces') : u === 'portion' ? (da ? (n === 1 ? 'portion' : 'portioner') : n === 1 ? 'portion' : 'portions') : u);
/** a food logged with no meal goes where the hour puts it */
function mealAt(now: number, tz: string): Meal {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).format(now));
  return h < 10 ? 'breakfast' : h < 14 ? 'lunch' : h >= 17 && h < 22 ? 'dinner' : 'snack';
}

/** Is the change really there now? Read back, never assumed. */
function verify(c: Extract<Checked, { ok: true }>, e: Engine): boolean {
  const p = c.proposal;
  const op = c.ops[0];
  const id = op.op === 'create' ? (op.record as { id: string }).id : op.op === 'put' ? op.record.id : op.id;
  const r = e.get(id) as (AnyRecord & Record<string, unknown>) | undefined;
  switch (p.name) {
    case 'set_target': return !!r && !r.deleted && (r as unknown as Settings).targets?.[p.key] === p.value;
    case 'remember': {
      if (r?.kind !== 'memory' || r.deleted || r.text !== p.text || r.validUntil !== p.until || r.topic !== p.topic || (p.from && r.validFrom !== p.from)) return false;
      const old = c.ops[1];
      return !(old?.op === 'update' && old.set.validUntil) || e.get<'memory'>(old.id)?.validUntil === old.set.validUntil;
    }
    case 'forget': return !!r && !!r.deleted;
    case 'shorten_workout': return !!c.workoutScope?.trimIds.length && c.workoutScope.trimIds.every((id) => {
      const set = e.get<'set'>(id);
      return set?.kind === 'set' && !set.deleted && set.sessionId === p.sessionId && !!set.trimmed;
    });
    case 'check_in': return r?.kind === 'coachItem' && !r.deleted && r.stage === 'accepted' && r.checkIn?.after === p.after && r.text === p.question;
    case 'quiet_check_ins': return r?.kind === 'coachItem' && !r.deleted && r.quietTopic === p.topic;
    case 'close_check_in': return r?.kind === 'coachItem' && r.stage === 'dismissed';
    case 'log_water': return !!r && !r.deleted && r.ml === p.ml;
    case 'log_weight': return !!r && !r.deleted && r.kg === p.kg;
    case 'move_session': { const plan = r as unknown as Plan | undefined; return !!plan && !plan.deleted && routineOn(plan, p.to) === (op.op === 'update' ? (op.set as Partial<Plan>).overrides?.find((x) => x.date === p.to)?.routineId : undefined) && routineOn(plan, p.from) !== routineOn(plan, p.to); }
    case 'skip_sessions': { const plan = r as unknown as Plan | undefined; const set = op.op === 'update' ? (op.set as Partial<Plan>).cleared ?? [] : []; return !!plan && !plan.deleted && set.every((d) => !routineOn(plan, d)); }
    case 'log_food': return !!r && !r.deleted && (r as unknown as FoodLog).nutrients.kcal === p.kcal;
    case 'fix_food': return !!r && !r.deleted && (r as unknown as FoodLog).portion.amount === p.amount;
  }
}

/**
 * Verify the original action and its current records in the database, including writes from another tab.
 */
export async function savedReceipt(e: Engine, actionId: string): Promise<{ did: Did } | { failed: string } | null> {
  const stored = await e.storedChange(actionId);
  if (!stored) return null;
  const a = stored.action;
  if (a.undoneBy) return { failed: 'this change was undone' };
  // every field the action wrote must still hold its value: a target changed again since is superseded, not done (Codex, PR #73)
  const there = a.changes.every((ch, index) => {
    const r = stored.records[index] as Record<string, unknown> | undefined;
    return !!r && !!r.deleted === !!ch.after.deleted && Object.entries(ch.after).every(([k, v]) => deepEqual(r[k] ?? null, v ?? null));
  });
  return there ? { did: { actionId, label: a.label, undo: true } } : { failed: 'this change was replaced by a later one' };
}

/**
 * Steps 3 and 4: apply through the action log, then verify. Returns a `Did` only when the change is really there.
 * `actionId` is made once per proposal by the caller, so a retry can never apply it twice.
 * The proposal is checked again against the records as they are NOW: a preview applied later, or two proposals checked
 * together, can never write a stale state over a newer change (Codex, PR #73).
 */
export async function apply(e: Engine, c: Extract<Checked, { ok: true }>, actionId: string, o: { now: number; tz: string; lang?: 'en' | 'da' }, offer?: { planScope?: PlanScope; memoryRev?: number; workoutScope?: WorkoutScope; checkInPermission?: string }): Promise<{ did: Did } | { failed: string }> {
  const before = await savedReceipt(e, actionId);
  if (before) return before;
  const fresh = check(c.proposal, c.mode, { records: e.allRecords(), ...o });
  if (!fresh.ok) return { failed: fresh.reason };
  // An old offer without a saved scope cannot identify the original workout. Ask for a new one.
  if (!deepEqual((offer ?? c).planScope, fresh.planScope)) return { failed: 'the scheduled sessions changed' };
  if ((offer ?? c).memoryRev !== fresh.memoryRev) return { failed: 'the note changed' };
  if ((offer ?? c).checkInPermission !== fresh.checkInPermission) return { failed: 'the check-in permission changed' };
  if (!deepEqual((offer ?? c).workoutScope, fresh.workoutScope)) return { failed: 'the remaining sets changed' };
  const res = await e.commit({ id: actionId, type: `coach.${fresh.proposal.name}`, label: fresh.label, source: 'coach', ops: fresh.ops });
  // a retry racing the first try: the action that was really written is the one to verify, not this new plan (Codex, PR #73)
  if (res.status === 'duplicate') return (await savedReceipt(e, actionId)) ?? { failed: 'saved earlier, but the change cannot be found' };
  if (res.status !== 'saved') return { failed: res.error?.message ?? res.status };
  if (!verify(fresh, e)) return { failed: 'the change is not there after saving' };
  return { did: { actionId, label: fresh.label, undo: true } };
}

/** The "Did in the app" lines, written by code from verified results only. */
export function didLines(dids: Did[], lang: 'en' | 'da' = 'en'): string {
  if (!dids.length) return '';
  return `${lang === 'da' ? 'Gjort i appen' : 'Did in the app'}: ${dids.map((d) => d.label).join('; ')} · ${lang === 'da' ? 'Fortryd' : 'Undo'}`;
}
