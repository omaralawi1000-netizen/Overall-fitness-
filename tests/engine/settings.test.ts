import { describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import type { AnyRecord, FoodLog, Settings, WorkSet } from '../../src/engine/model';
import type { NewRecord, Op } from '../../src/engine/plan';
import { changeSetting, readSetting, setWeightStep, SETTING_KEYS, undoSetting, type SettingKey } from '../../src/engine/settings';
import { dayKeyAt, startOfWeek } from '../../src/engine/time';
import { beginPlanned, sessionDay } from '../../src/engine/workout';
import type { Session } from '../../src/engine/model';
import { foodByDay } from '../../src/food/totals';
import { clock, fresh, TZ } from './helpers';

const at = (iso: string) => Date.parse(`${iso}+01:00`);
const settings = (e: Engine) => e.all('settings')[0] as Settings;
const food = (id: string, when: string, o: Partial<FoodLog> = {}): Op => ({ op: 'create', record: {
  id, kind: 'food', at: at(when), day: dayKeyAt(at(when), TZ, 0), name: id, meal: 'snack', dataSource: 'quick', estimated: false,
  portion: { amount: 1, unit: 'portion' }, nutrients: { kcal: 100 }, ...o,
} as NewRecord });
const put = (e: Engine, ...ops: Op[]) => e.commit({ type: 't', label: 't', ops });
const set = async (e: Engine, key: SettingKey, value: unknown) => {
  const r = await changeSetting(e, key, value);
  if (!r.ok) throw new Error(r.reason);
  return r;
};
/** what every food screen would show: day → calories */
const kcalByDay = (e: Engine, start = settings(e)?.dayStartHour ?? 0) =>
  Object.fromEntries([...foodByDay(e.allRecords(), start)].map(([d, x]) => [d, x.sum.kcal]));
const night = () => clock(at('2026-11-03T01:30:00'));

describe('the table', () => {
  it('reads every setting on an empty phone without writing anything', async () => {
    const { e } = await fresh();
    const got = Object.fromEntries(SETTING_KEYS.map((k) => [k, readSetting(e.allRecords(), k)]));
    expect(got).toEqual({ language: 'en', name: null, weightUnit: 'kg', distanceUnit: 'km', lengthUnit: 'cm', dayStartHour: 0, weekStart: 1,
      restSeconds: 120, coachFirst: 'on', trainAt: null, birthYear: null, sex: null, heightCm: null, goalWeightKg: null, kcal: null, protein: null, carbs: null, fat: null, fibre: null, waterMl: null });
    expect(e.allRecords()).toEqual([]);
  });

  it.each([
    ['language', 'da', 'da'], ['language', 'Dansk', 'da'], ['name', '  Jonas ', 'Jonas'], ['weightUnit', 'LB', 'lb'],
    ['distanceUnit', 'mi', 'mi'], ['lengthUnit', 'in', 'in'], ['dayStartHour', '4', 4], ['weekStart', 'søndag', 0],
    ['weekStart', 'Monday', 1], ['coachFirst', 'fra', 'off'], ['trainAt', '17:30', '17:30'], ['trainAt', '17.30', '17:30'], ['trainAt', 'kl. 17', '17:00'], ['trainAt', '5 pm', '17:00'], ['trainAt', '12:15 am', '00:15'], ['trainAt', '08', '08:00'], ['restSeconds', 92, 90], ['kcal', '2500', 2500], ['protein', 160.4, 160], ['waterMl', 3000, 3000],
    ['birthYear', '2004', 2004], ['sex', 'Kvinde', 'female'], ['heightCm', '181,4', 181], ['goalWeightKg', '82,5', 82.5],
  ] as [SettingKey, unknown, unknown][])('%s takes %o', async (key, raw, want) => {
    const { e } = await fresh();
    await changeSetting(e, key, raw);
    expect(readSetting(e.allRecords(), key)).toEqual(want);
  });

  it.each([
    ['language', 'de'], ['weightUnit', 'stone'], ['dayStartHour', 7], ['dayStartHour', -1], ['dayStartHour', 1.5], ['dayStartHour', ''],
    ['weekStart', 'tuesday'], ['trainAt', '5'], ['trainAt', '25:00'], ['trainAt', 'after work'], ['trainAt', 13.5], ['restSeconds', 5], ['restSeconds', 601], ['kcal', 900], ['protein', 'lots'], ['name', 'x'.repeat(41)], ['name', 4], ['birthYear', 1800], ['birthYear', 3000], ['sex', 'x'], ['heightCm', 20], ['goalWeightKg', 500],
  ] as [SettingKey, unknown][])('%s refuses %o and writes nothing', async (key, raw) => {
    const { e } = await fresh();
    const r = await changeSetting(e, key, raw);
    expect(r.ok).toBe(false);
    expect(e.allRecords()).toEqual([]);
  });

  it('its Undo line is in the language of the screens, whatever is chosen here (OnePlus, 24 Dec)', async () => {
    const { e } = await fresh();
    await set(e, 'language', 'da');
    await set(e, 'kcal', 2600);
    expect(await changeSetting(e, 'kcal', 2300, { lang: 'en' })).toMatchObject({ label: 'Kcal target: 2600 kcal → 2300 kcal' });
    expect(await changeSetting(e, 'kcal', 2400)).toMatchObject({ label: 'Kaloriemål: 2300 kcal → 2400 kcal' });
  });

  it('clears a name and a target', async () => {
    const { e } = await fresh();
    await set(e, 'name', 'Jonas');
    await set(e, 'kcal', 2500);
    await set(e, 'protein', 160);
    await set(e, 'name', '');
    await set(e, 'kcal', null);
    expect(settings(e).name).toBeUndefined();
    expect(settings(e).targets).toEqual({ protein: 160 });
  });

  it('says so, and logs nothing, when the value is already set', async () => {
    const { e } = await fresh();
    expect((await changeSetting(e, 'weightUnit', 'kg')).ok).toBe(false);
    await set(e, 'weightUnit', 'lb');
    const n = e.actions().length;
    expect((await changeSetting(e, 'weightUnit', 'lb')).ok).toBe(false);
    expect(e.actions().length).toBe(n);
  });

  it('labels the change in the person’s language, and records who made it', async () => {
    const { e } = await fresh();
    await set(e, 'language', 'da');
    const r = await changeSetting(e, 'weightUnit', 'lb', { source: 'coach' });
    expect(r.ok && r.label).toBe('Vægtenhed: kg → lb');
    expect(e.actions()[0].source).toBe('coach');
  });
});

describe('Undo', () => {
  it('puts back one unit without touching another changed later', async () => {
    const { e } = await fresh();
    const first = await set(e, 'weightUnit', 'lb');
    await set(e, 'distanceUnit', 'mi');
    expect((await undoSetting(e, first.actionId)).status).toBe('saved');
    expect(settings(e).units).toEqual({ weight: 'kg', distance: 'mi', length: 'cm' });
  });

  it('works for the very first change on a phone, after later changes too', async () => {
    const { e } = await fresh();
    const first = await set(e, 'weekStart', 0);
    await set(e, 'name', 'Jonas');
    expect((await undoSetting(e, first.actionId)).status).toBe('saved');
    expect(settings(e)).toMatchObject({ weekStart: 1, name: 'Jonas' });
  });

  it('stops when the same setting was changed again', async () => {
    const { e } = await fresh();
    const first = await set(e, 'restSeconds', 90);
    await set(e, 'restSeconds', 150);
    expect((await undoSetting(e, first.actionId)).status).toBe('conflict');
    expect(settings(e).restDefaultSec).toBe(150);
  });

  it('brings settings back after their record was deleted', async () => {
    const { e } = await fresh();
    await set(e, 'name', 'Jonas');
    await put(e, { op: 'delete', id: 'settings' });
    await set(e, 'weightUnit', 'lb');
    expect(settings(e).units.weight).toBe('lb');
    expect(settings(e).name).toBeUndefined();
  });
});

describe('about the person', () => {
  it('changes, clears and undoes one fact without touching another', async () => {
    const { e } = await fresh();
    const h = await set(e, 'heightCm', 181);
    await set(e, 'birthYear', 2000);
    expect((await undoSetting(e, h.actionId)).status).toBe('saved');
    expect(settings(e).body).toEqual({ birthYear: 2000 });
    await set(e, 'birthYear', null);
    expect(settings(e).body).toEqual({});
  });
});

describe('Undo after the field has gone', () => {
  it('says conflict when a restore removed the body facts', async () => {
    const { e } = await fresh();
    const r = await set(e, 'heightCm', 181);
    await put(e, { op: 'update', id: 'settings', set: { body: null } });
    expect((await undoSetting(e, r.actionId)).status).toBe('conflict');
  });
});

describe('Undo after the settings record was deleted', () => {
  it('is a conflict, and moves no meal', async () => {
    const { e } = await fresh({ c: night() });
    await put(e, food('late', '2026-11-03T00:40:00'));
    const r = await set(e, 'dayStartHour', 4);
    await put(e, { op: 'delete', id: 'settings' });
    expect((await undoSetting(e, r.actionId)).status).toBe('conflict');
    expect(e.get('late')!.day).toBe('2026-11-02');
  });
});

describe('units never change what was lifted', () => {
  it('keeps every stored number exactly, there and back', async () => {
    const { e } = await fresh();
    await put(e,
      { op: 'create', record: { id: 's1', kind: 'set', sessionId: 'w', slotId: 'x', order: 0, type: 'working', done: { kg: 82.5, reps: 5, at: 1 } } as NewRecord },
      { op: 'create', record: { id: 's2', kind: 'set', sessionId: 'w', slotId: 'x', order: 1, type: 'working', done: { kg: 81.6466266, reps: 5, at: 2, entered: { value: 180, unit: 'lb' } } } as NewRecord },
      { op: 'create', record: { id: 'bw', kind: 'bodyweight', kg: 84.2 } as NewRecord });
    const before = JSON.stringify(e.allRecords().filter((r) => r.kind !== 'settings'));
    for (const unit of ['lb', 'kg', 'lb']) await set(e, 'weightUnit', unit);
    expect(JSON.stringify(e.allRecords().filter((r) => r.kind !== 'settings'))).toBe(before);
    expect((e.get('s1') as WorkSet).done!.kg).toBe(82.5);
  });
});

describe('moving the start of the day', () => {
  const eaten: Op[] = [food('lunch', '2026-11-02T12:00:00'), food('late', '2026-11-03T00:40:00'), food('old', '2026-11-01T02:00:00')];

  it('moves tonight into the day that is now today, and leaves history alone', async () => {
    const { e } = await fresh({ c: night() });
    await put(e, ...eaten);
    await set(e, 'dayStartHour', 4);
    expect(kcalByDay(e)).toEqual({ '2026-11-01': 100, '2026-11-02': 200 });
  });

  it('never loses or doubles a meal, forwards, back, or undone', async () => {
    const { e } = await fresh({ c: night() });
    await put(e, ...eaten);
    const calendar = kcalByDay(e, 0);
    const later = await set(e, 'dayStartHour', 4);
    await set(e, 'dayStartHour', 0);
    expect(kcalByDay(e)).toEqual(calendar);
    const again = await set(e, 'dayStartHour', 4);
    expect((await undoSetting(e, again.actionId)).status).toBe('saved');
    expect(kcalByDay(e)).toEqual(calendar);
    expect((await undoSetting(e, later.actionId)).status).toBe('conflict'); // superseded: nothing moves
    expect(kcalByDay(e)).toEqual(calendar);
  });

  it('gives an undated meal the day it was shown on before the change', async () => {
    const { e } = await fresh({ c: night() });
    await put(e, food('undated', '2026-11-01T02:00:00', { day: undefined }));
    await set(e, 'dayStartHour', 4);
    expect(kcalByDay(e)).toEqual({ '2026-11-01': 100 });
  });

  it('changes nothing but the setting in the daytime', async () => {
    const { e } = await fresh({ c: clock(at('2026-11-02T14:00:00')) });
    await put(e, ...eaten);
    const r = await set(e, 'dayStartHour', 4);
    expect(e.actions().find((a) => a.id === r.actionId)!.changes.map((c) => c.kind)).toEqual(['settings']);
  });

  it('a workout or a practice written down after midnight for the day before stays there: nobody knows when it began (Codex\'s list, 33)', async () => {
    const { e } = await fresh({ c: night() });
    await set(e, 'dayStartHour', 4);
    const late = { at: at('2026-11-03T00:20:00'), day: '2026-11-02' };
    await put(e, { op: 'create', record: { id: 'push', kind: 'session', name: 'Push', state: 'finished', events: [], pausedMs: 0, ...late } as unknown as NewRecord },
      { op: 'create', record: { id: 'x', kind: 'slot', sessionId: 'push', exerciseId: 'bench-press', order: 0, ...late } as unknown as NewRecord },
      { op: 'create', record: { id: 'mat', kind: 'activity', type: 'wrestling', ...late } as NewRecord });
    await set(e, 'dayStartHour', 0);
    for (const id of ['push', 'x', 'mat']) expect(e.get(id)!.day).toBe('2026-11-02');
    // the other way it has to go along, or it would lie in the future
    await put(e, { op: 'create', record: { id: 'now', kind: 'session', name: 'Push', state: 'finished', events: [], pausedMs: 0, at: at('2026-11-03T00:40:00'), day: '2026-11-03' } as unknown as NewRecord });
    await set(e, 'dayStartHour', 4);
    expect(e.get('now')!.day).toBe('2026-11-02');
  });

  it('goes by when a practice began, not by when it was written down', async () => {
    const { e } = await fresh({ c: night() });
    await set(e, 'dayStartHour', 4);
    // wrestled in the evening, and it came in from the watch after midnight
    await put(e, { op: 'create', record: { id: 'evening', kind: 'activity', type: 'wrestling', at: at('2026-11-03T00:30:00'), startAt: at('2026-11-02T19:00:00'), day: '2026-11-02' } as NewRecord });
    await set(e, 'dayStartHour', 0);
    expect(e.get('evening')!.day).toBe('2026-11-02');
  });

  it('moves a workout from tonight whole, with its sets', async () => {
    const { e } = await fresh({ c: night() });
    const t = at('2026-11-03T00:30:00'), day = '2026-11-03';
    await put(e,
      { op: 'create', record: { id: 'w', kind: 'session', at: t, day, name: 'Push', state: 'active', events: [], pausedMs: 0 } as NewRecord },
      { op: 'create', record: { id: 'sl', kind: 'slot', at: t, day, sessionId: 'w', exerciseId: 'bench', order: 0 } as NewRecord },
      { op: 'create', record: { id: 'st', kind: 'set', at: at('2026-11-03T01:00:00'), day, sessionId: 'w', slotId: 'sl', order: 0, type: 'working' } as NewRecord });
    await set(e, 'dayStartHour', 4);
    expect(['w', 'sl', 'st'].map((id) => e.get(id)!.day)).toEqual(['2026-11-02', '2026-11-02', '2026-11-02']);
  });

  it('leaves a workout planned for a day where it was planned', async () => {
    const { e } = await fresh({ c: night() });
    await put(e, { op: 'create', record: { id: 'p', kind: 'session', at: at('2026-11-03T00:30:00'), day: '2026-11-03', plannedDay: '2026-11-03', name: 'Legs', state: 'planned', events: [], pausedMs: 0 } as NewRecord });
    await set(e, 'dayStartHour', 4);
    expect(e.get('p')!.day).toBe('2026-11-03');
  });

  it('keeps a “day complete” mark with the food it was about', async () => {
    const complete = (id: string, day: string, when: string): Op => ({ op: 'create', record: { id, kind: 'dayNote', at: at(when), day, foodComplete: true } as NewRecord });
    const days = (e: Engine) => e.all('dayNote').map((n: AnyRecord) => n.day);
    // all of the new calendar day's food was tonight's: the mark goes with it
    const a = await fresh({ c: night() });
    await put(a.e, food('late', '2026-11-03T00:40:00'), complete('n', '2026-11-03', '2026-11-03T00:50:00'));
    await set(a.e, 'dayStartHour', 4);
    expect(days(a.e)).toEqual(['2026-11-02']);
    // the day keeps its dinner: the mark stays with it
    const b = await fresh({ c: night() });
    await set(b.e, 'dayStartHour', 4);
    await put(b.e, food('dinner', '2026-11-02T19:00:00'), food('late', '2026-11-03T00:40:00', { day: '2026-11-02' }), complete('n', '2026-11-02', '2026-11-03T01:00:00'));
    await set(b.e, 'dayStartHour', 0);
    expect(days(b.e)).toEqual(['2026-11-02']);
    expect(kcalByDay(b.e)).toEqual({ '2026-11-02': 100, '2026-11-03': 100 });
  });

  it('does not merge two old planned-meal taps into one', async () => {
    const { e } = await fresh({ c: night() });
    const tap = (id: string, when: string) => food(id, when, { meal: 'breakfast',
      name: 'meal:breakfast', nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0 } });
    await put(e, tap('pm1breakfast', '2026-11-02T09:00:00'), tap('pm2breakfast', '2026-11-03T00:40:00'));
    const total = () => Object.values(kcalByDay(e, settings(e)?.dayStartHour ?? 0)).reduce((a, b) => a! + b!, 0);
    expect(total()).toBe(1040); // one breakfast on each of two days
    await set(e, 'dayStartHour', 4);
    expect(total()).toBe(1040);
  });

  it('keeps two old planned-meal taps counted once when the day start moves back', async () => {
    const { e } = await fresh({ c: night() });
    await set(e, 'dayStartHour', 4);
    const tap = (id: string, when: string) => food(id, when, { day: '2026-11-02', meal: 'breakfast',
      name: 'meal:breakfast', nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0 } });
    await put(e, tap('pm1breakfast', '2026-11-02T09:00:00'), tap('pm2breakfast', '2026-11-03T00:40:00'));
    expect(Object.values(kcalByDay(e))).toEqual([520]);
    await set(e, 'dayStartHour', 0);
    expect(Object.values(kcalByDay(e))).toEqual([520]);
  });

  it('never moves an older workout on any screen, and moves tonight’s', async () => {
    const { e } = await fresh({ c: night() });
    const w = (id: string, when: string): Op => ({ op: 'create', record: { id, kind: 'session', at: at(when), startedAt: at(when), day: dayKeyAt(at(when), TZ, 0), name: id, state: 'finished', events: [], pausedMs: 0 } as NewRecord });
    await put(e, w('old', '2026-11-01T02:00:00'), w('tonight', '2026-11-03T00:30:00'));
    const days = () => ['old', 'tonight'].map((id) => sessionDay(e.get(id) as Session, settings(e)?.dayStartHour ?? 0));
    await set(e, 'dayStartHour', 4);
    expect(days()).toEqual(['2026-11-01', '2026-11-02']);
  });

  it('counts a planned workout on the day it was really begun', async () => {
    const { e } = await fresh();
    await put(e, { op: 'create', record: { id: 'p', kind: 'session', at: at('2026-12-13T12:00:00'), day: '2026-12-13', plannedDay: '2026-12-13', name: 'Legs', state: 'planned', events: [], pausedMs: 0 } as NewRecord });
    const t = at('2026-12-14T01:30:00');
    await put(e, ...beginPlanned(e.get('p') as Session, t, dayKeyAt(t, TZ, 0)));
    expect(sessionDay(e.get('p') as Session, 0)).toBe('2026-12-14');
  });

  it('leaves a workout that has not started on the day it is planned for', async () => {
    const { e } = await fresh();
    await put(e, { op: 'create', record: { id: 'p', kind: 'session', at: at('2026-12-22T10:00:00'), day: '2026-12-24', plannedDay: '2026-12-24', name: 'Legs', state: 'planned', events: [], pausedMs: 0 } as NewRecord });
    expect(sessionDay(e.get('p') as Session)).toBe('2026-12-24');
  });

  it('moves a workout started tonight even when it was made earlier', async () => {
    const { e } = await fresh({ c: night() });
    await put(e, { op: 'create', record: { id: 'w', kind: 'session', at: at('2026-11-02T14:00:00'), startedAt: at('2026-11-03T00:30:00'), day: '2026-11-03', name: 'Push', state: 'active', events: [], pausedMs: 0 } as NewRecord });
    await set(e, 'dayStartHour', 4);
    expect(e.get('w')!.day).toBe('2026-11-02');
  });

  it('can still be undone after one of tonight’s meals was deleted', async () => {
    const { e } = await fresh({ c: night() });
    await put(e, ...eaten, food('late2', '2026-11-03T00:50:00'));
    const r = await set(e, 'dayStartHour', 4);
    await put(e, { op: 'delete', id: 'late' });
    expect((await undoSetting(e, r.actionId)).status).toBe('saved');
    expect(settings(e).dayStartHour).toBe(0);
    expect(e.get('late2')!.day).toBe('2026-11-03');
  });
});

describe('moving the start of the week', () => {
  it('changes only the setting', async () => {
    const { e } = await fresh();
    await put(e, food('a', '2026-11-01T12:00:00'));
    const r = await set(e, 'weekStart', 0);
    expect(e.actions().find((a) => a.id === r.actionId)!.changes.map((c) => c.kind)).toEqual(['settings']);
    expect(startOfWeek('2026-11-02', settings(e).weekStart)).toBe('2026-11-01');
  });
});

describe('their own weight jump for one lift', () => {
  const step = async (e: Engine, exerciseId: string, kg: number | null) => {
    const r = setWeightStep(e.allRecords(), { exerciseId, kg });
    if (!r.ok) return r.why;
    const done = await e.commit({ ...r.action, source: 'tap' });
    if (done.status !== 'saved') throw new Error(JSON.stringify(done));
    return done.action!.id;
  };
  it('is kept per lift, can be taken back, and goes back to the app’s own choice when emptied', async () => {
    const { e } = await fresh();
    await step(e, 'bench-press', 1.25);
    const id = await step(e, 'dips', 5);
    expect(settings(e)).toMatchObject({ language: 'en', weightSteps: { 'bench-press': 1.25, dips: 5 } });
    await e.undo(id);
    expect(settings(e).weightSteps).toEqual({ 'bench-press': 1.25 });
    await step(e, 'bench-press', null);
    expect(settings(e).weightSteps).toEqual({});
  });
  it('comes back after everything was deleted, without the old ones', async () => {
    const { e } = await fresh();
    await step(e, 'bench-press', 1.25);
    await put(e, { op: 'delete', id: 'settings' });
    await step(e, 'dips', 5);
    expect(settings(e).weightSteps).toEqual({ dips: 5 });
  });
  it.each([[0, 'badNumber'], [-1, 'badNumber'], [NaN, 'badNumber'], [51, 'badNumber'], [null, 'same']])('%s is refused', async (kg, why) => {
    const { e } = await fresh();
    expect(await step(e, 'dips', kg)).toBe(why);
    expect(e.allRecords()).toEqual([]);
  });
});
