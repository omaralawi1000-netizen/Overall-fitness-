import { afterEach, describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import type { Plan } from '../../src/engine/model';
import type { NewRecord } from '../../src/engine/plan';
import { trainReminders, usualTrainAt } from '../../src/engine/reminder';
import { changeSetting } from '../../src/engine/settings';
import { didNotTrain, move, pause, resume, skip, type Edit, type Refused } from '../../src/engine/week';
import { finishSession, startSession } from '../../src/engine/workout';
import { clock, fresh, TZ } from './helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });

// Monday 21 December 2026
const MON = '2026-12-21', TUE = '2026-12-22', WED = '2026-12-23', THU = '2026-12-24', FRI = '2026-12-25';
const item = (exerciseId: string) => ({ id: `i-${exerciseId}`, exerciseId, warmupSets: 1, workingSets: 3, repMin: 6, repMax: 10, restSec: 120 });

/** Push Monday, Pull Wednesday, Legs Friday; wrestling Monday 18:30 and Thursday 16:00. */
async function phone(now: string, more: Partial<Plan> = {}, trainAt: string | null = '17:00', dayStartHour = 0) {
  const c = clock(Date.parse('2026-12-01T10:00:00+01:00')), { e } = await fresh({ c });
  open.push(e);
  await e.commit({ type: 't', label: 't', ops: [
    ...[['push', 'bench-press'], ['pull', 'barbell-row'], ['legs', 'squat']].map(([id, x]) => ({ op: 'create' as const, record: { id, kind: 'routine', name: id[0].toUpperCase() + id.slice(1), items: [item(x)] } as NewRecord })),
    { op: 'create' as const, record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 1: 'push', 3: 'pull', 5: 'legs' }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [],
      activities: { 1: ['wrestling'], 4: ['wrestling'] }, sportTimes: { 1: { wrestling: '18:30' }, 4: { wrestling: '16:00' } }, ...more } as NewRecord },
  ] });
  if (dayStartHour) await changeSetting(e, 'dayStartHour', dayStartHour);
  if (trainAt) await changeSetting(e, 'trainAt', trainAt);
  c.set(Date.parse(`${now}:00+01:00`));
  const all = () => e.allRecords();
  const list = (lang: 'en' | 'da' = 'en') => trainReminders(all(), { now: c.now(), tz: TZ, lang });
  const did = async (r: Edit | Refused) => { if (!r.ok) throw new Error(r.why); await e.commit({ type: r.type, label: r.label, ops: r.ops }); };
  const train = async (at: string, routineId: string, set = { kg: 80, reps: 6 }) => {
    const t = Date.parse(`${at}:00+01:00`), { id, ops } = startSession({ now: t, day: at.slice(0, 10), name: 'W', routineId, slots: [{ exerciseId: 'bench-press', sets: [{}, {}] }] });
    await e.commit({ type: 's', label: 's', ops: ops.map((op) => (op.op === 'create' && op.record.kind === 'set' ? { ...op, record: { ...op.record, done: { ...set, at: t } } as NewRecord } : op)) });
    await e.commit({ type: 'f', label: 'f', ops: finishSession(e.get<'session'>(id)!, t + 3_600_000) });
  };
  return { e, c, all, list, did, train, short: () => list().map((r) => `${r.at} ${r.title}`) };
}

describe('time to train', () => {
  it('says nothing until a time is set', async () => { expect((await phone(`${MON}T10:00`, {}, null)).list()).toEqual([]); });

  it('says what is planned, on the days it is planned, for two weeks', async () => {
    const p = await phone(`${MON}T10:00`);
    expect(p.short()).toEqual([
      '2026-12-21T17:00 Push and wrestling 18:30', '2026-12-23T17:00 Pull', '2026-12-24T15:00 Wrestling 16:00', '2026-12-25T17:00 Legs',
      '2026-12-28T17:00 Push and wrestling 18:30', '2026-12-30T17:00 Pull', '2026-12-31T15:00 Wrestling 16:00', '2027-01-01T17:00 Legs',
    ]);
    expect(p.list()[0]).toEqual({ at: '2026-12-21T17:00', title: 'Push and wrestling 18:30', text: 'Time to train. First: Barbell Bench Press.', lift: true });
    expect(p.list()[2]).toEqual({ at: '2026-12-24T15:00', title: 'Wrestling 16:00', text: 'Get ready.' });
    expect(p.list('da')[2]).toEqual({ at: '2026-12-24T15:00', title: 'Brydning 16:00', text: 'Gør dig klar.' });
  });

  it('names the first set as the workout will open with it, and only for the next time', async () => {
    const p = await phone(`${TUE}T10:00`);
    await p.train('2026-12-14T17:00', 'push');
    const push = p.list().filter((r) => r.title.startsWith('Push'));
    expect(push.map((r) => r.text)).toEqual(['Time to train. First: Barbell Bench Press, 80 kg × 7.', 'Time to train. First: Barbell Bench Press.']);
    await changeSetting(p.e, 'weightUnit', 'lb');
    expect(p.list().find((r) => r.title.startsWith('Push'))!.text).toBe('Time to train. First: Barbell Bench Press, 176 lb × 7.');
    p.c.set(Date.parse('2026-12-21T09:00:00+01:00'));
    expect(p.list().filter((r) => r.title.startsWith('Push')).map((r) => /×/.test(r.text))).toEqual([true, false]);
  });

  it('leaves out what is done, off, skipped, moved away or in a break', async () => {
    const p = await phone(`${MON}T12:00`);
    await p.train(`${MON}T10:00`, 'push');
    expect(p.short()[0]).toBe('2026-12-21T17:00 Wrestling 18:30');
    await p.did(didNotTrain(p.all(), { today: MON, day: MON }));
    expect(p.short()[0]).toBe('2026-12-23T17:00 Pull');
    await p.did(move(p.all(), { today: MON, day: WED, key: 'main', to: TUE, scope: 'once' }));
    await p.did(skip(p.all(), { today: MON, day: FRI, key: 'main' }));
    expect(p.short().slice(0, 3)).toEqual(['2026-12-22T17:00 Pull', '2026-12-24T15:00 Wrestling 16:00', '2026-12-28T17:00 Push and wrestling 18:30']);
    await p.did(pause(p.all(), { today: MON, from: TUE }));
    expect(p.short()).toEqual([]);
    await p.did(resume(p.all(), { today: MON, day: '2026-12-28' }));
    expect(p.short()[0]).toBe('2026-12-28T17:00 Push and wrestling 18:30');
  });

  it('does not ask for Friday\'s Legs again when they were done on Thursday', async () => {
    const p = await phone(`${THU}T20:00`);
    await p.train(`${THU}T18:00`, 'legs');
    expect(p.short()).toContain('2027-01-01T17:00 Legs');
    expect(p.short()).not.toContain('2026-12-25T17:00 Legs');
  });

  it('keeps today\'s own on the list after its time, while it is still ahead', async () => {
    const p = await phone(`${MON}T19:00`);
    expect(p.short()[0]).toBe('2026-12-21T17:00 Push and wrestling 18:30');
  });

  it('is not in the middle of the night for an early swim, but goes with somebody who trains early', async () => {
    const week = { weekly: {}, activities: { 2: ['swim' as const] }, sportTimes: { 2: { swim: '07:00' } } };
    expect((await phone(`${MON}T10:00`, week)).list()).toEqual([]);
    expect((await phone(`${MON}T10:00`, week, '05:30')).short()[0]).toBe('2026-12-22T05:30 Swim 07:00');
  });

  it('puts half past midnight on the date it is, for somebody whose day starts at four', async () => {
    const p = await phone(`${MON}T10:00`, {}, '00:30', 4);
    expect(p.short().slice(0, 3)).toEqual(['2026-12-21T17:30 Wrestling 18:30', '2026-12-22T00:30 Push', '2026-12-24T00:30 Pull']);
  });

  it('in turn: when the next one is about due, not every day', async () => {
    const p = await phone(`${MON}T10:00`, { mode: 'rotation', weekly: {}, activities: {}, sportTimes: {}, rotation: { order: ['push', 'pull', 'legs'], pointer: 0, perWeek: 3 } });
    await p.train('2026-12-20T17:00', 'push');
    expect(p.short().slice(0, 3)).toEqual(['2026-12-22T17:00 Pull', '2026-12-24T17:00 Pull', '2026-12-26T17:00 Pull']);
    p.c.set(Date.parse(`${TUE}T20:00:00+01:00`));
    await p.train(`${TUE}T18:00`, 'pull');
    expect(p.short()[0]).toBe('2026-12-24T17:00 Legs');
  });
});

describe('the time when they name none', () => {
  it('is an hour before they usually start, else five o\'clock', async () => {
    const p = await phone(`${WED}T10:00`);
    expect(usualTrainAt(p.all())).toBe('17:00');
    for (const at of ['2026-12-14T16:10', '2026-12-16T16:25', '2026-12-18T09:00']) await p.train(at, 'push');
    expect(usualTrainAt(p.all())).toBe('15:15');
  });
});
