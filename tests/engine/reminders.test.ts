// The reminders he asked for, as a list of moments, and what stands on the phone (src/engine/reminders.ts, phone.ts).
import { afterEach, describe, expect, it } from 'vitest';
import type { Engine } from '../../src/engine/engine';
import { follow, settled } from '../../src/engine/phone';
import type { NewRecord } from '../../src/engine/plan';
import { reminders } from '../../src/engine/reminders';
import { fakePhone } from '../coach/fake-phone';
import { clock, fresh, TZ } from './helpers';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
const at = (w: string) => Date.parse(`${w}:00+01:00`), NOW = at('2026-12-22T14:00');
async function eng(...records: object[]) {
  const c = clock(at('2026-12-01T10:00')), { e } = await fresh({ c }); open.push(e);
  await e.commit({ type: 't', label: 't', ops: [
    { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: {}, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 4: ['wrestling'] }, sportTimes: { 4: { wrestling: '18:30' } } } as NewRecord },
    ...records.map((r) => ({ op: 'create' as const, record: { kind: 'reminder', ...r } as unknown as NewRecord }))] });
  c.set(NOW); return { e, c };
}
const list = (e: Engine, now = NOW) => reminders(e.allRecords(), { now, tz: TZ });

describe('the list the phone is handed', () => {
  it('one time, every Monday, and last night’s too, in case the phone was off', async () => {
    const { e } = await eng({ id: 'a', text: 'buy skyr', when: '2026-12-22T17:00' }, { id: 'b', text: 'bins', when: '2026-12-21T20:00', days: [1] });
    const l = list(e);
    expect(l.filter((x) => x.id.startsWith('a')).map((x) => x.at)).toEqual(['2026-12-22T17:00']);
    expect(l.filter((x) => x.id.startsWith('b')).map((x) => x.at).slice(0, 2)).toEqual(['2026-12-21T20:00', '2026-12-28T20:00']);
  });
  it('one from more than a day ago is not in it, and a deleted one neither', async () => {
    const { e } = await eng({ id: 'a', text: 'x', when: '2026-12-21T13:00' }, { id: 'b', text: 'y', when: '2026-12-22T18:00' });
    await e.commit({ type: 't', label: 't', ops: [{ op: 'delete', id: 'b' }] });
    expect(list(e)).toEqual([]);
  });
  it('after a workout has no time until one is finished', async () => {
    const { e } = await eng({ id: 'a', text: 'shake', after: { what: 'workout', min: 10 } });
    expect(list(e)).toMatchObject([{ id: 'a', after: { min: 10 }, title: 'Shake' }]);
  });
  it('after every wrestling follows the week', async () => {
    const { e } = await eng({ id: 'a', text: 'stretch', after: { what: 'wrestling', min: 0, every: true } });
    expect(list(e)[0].at).toMatch(/^2026-12-24T20:/u);
  });
});
describe('what stands in the calendar', () => {
  const event = { op: 'create' as const, record: { id: 'ev', kind: 'onPhone', what: 'event', title: 'Dentist', start: '2026-12-23T10:00', end: '2026-12-23T11:00' } as unknown as NewRecord };
  it('goes in with the change, out with Undo', async () => {
    const { e } = await eng(), p = fakePhone(); e.phone = p.phone;
    const r = await e.commit({ type: 't', label: 't', ops: [event] }); expect(r.status).toBe('saved');
    expect(await settled(e, e.actions()[0].id)).toBeUndefined(); expect(p.titles()).toEqual(['Dentist']);
    await e.undo(e.actions()[0].id); await follow(e); expect(p.titles()).toEqual([]);
  });
  it('a change on a phone that says no is taken back, with the reason', async () => {
    const { e } = await eng(), p = fakePhone([], { may: false }); e.phone = p.phone;
    await e.commit({ type: 't', label: 't', ops: [event] });
    expect(await settled(e, e.actions()[0].id)).toBe('notAllowed');
    expect(e.allRecords().filter((r) => r.kind === 'onPhone' && !r.deleted)).toEqual([]);
  });
});
