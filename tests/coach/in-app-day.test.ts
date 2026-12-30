// Reminders, alarms and the calendar in the Coach's hands (src/coach/in-app-day.ts), and what is really on the phone after it.
import { afterEach, describe, expect, it } from 'vitest';
import { planDesk, planSteps } from '../../src/coach/change-plan';
import { coachChat, type Kept } from '../../src/coach/chat';
import type { ModelReply } from '../../src/coach/coach';
import { dayNote, readyFor } from '../../src/coach/in-app-day';
import type { Env } from '../../src/coach/plan-words';
import type { Ask } from '../../src/coach/send';
import type { Engine } from '../../src/engine/engine';
import type { NewRecord } from '../../src/engine/plan';
import { trainReminders } from '../../src/engine/reminder';
import { reminders } from '../../src/engine/reminders';
import { clock, fresh, TZ } from '../engine/helpers';
import { fakePhone } from './fake-phone';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
// Tuesday 22 December 2026, 14:00
const TUE = '2026-12-22', WED = '2026-12-23', THU = '2026-12-24', FRI = '2026-12-25';
const at = (day: string, time = '14:00') => Date.parse(`${day}T${time}:00+01:00`);
const ev = (id: string, title: string, day: string, from: string, to: string, more = {}) => ({ id, title, begin: at(day, from), end: at(day, to), ...more });

/** Push Monday, Pull Wednesday, Legs Friday, at 17:00; wrestling Monday 18:30 and Thursday 16:00. */
async function person(p?: ReturnType<typeof fakePhone>, now = at(TUE)) {
  const c = clock(at('2026-12-01', '10:00')), { e } = await fresh({ c });
  open.push(e);
  const item = (exerciseId: string) => ({ id: `i-${exerciseId}`, exerciseId, warmupSets: 0, workingSets: 3, repMin: 6, repMax: 10, restSec: 120 });
  await e.commit({ type: 't', label: 't', ops: [
    { op: 'create', record: { id: 'settings', kind: 'settings', language: 'en', dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {}, trainAt: '17:00' } as unknown as NewRecord },
    ...[['push', 'bench-press'], ['pull', 'barbell-row'], ['legs', 'squat']].map(([id, x]) => ({ op: 'create' as const, record: { id, kind: 'routine', name: id[0].toUpperCase() + id.slice(1), items: [item(x)] } as NewRecord })),
    { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 1: 'push', 3: 'pull', 5: 'legs' }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 1: ['wrestling'], 4: ['wrestling'] }, sportTimes: { 1: { wrestling: '18:30' }, 4: { wrestling: '16:00' } } } as NewRecord },
  ] });
  c.set(now);
  if (p) e.phone = p.phone;
  return { e, c };
}
const call = (change: string, thing = '', to = '', when = '', told = 'yes') => ({ change, thing, to, when, told });
async function desk(p?: ReturnType<typeof fakePhone>, o: { now?: number; lang?: 'en' | 'da'; mute?: boolean } = {}) {
  const { e, c } = await person(p, o.now), env: Env = { today: TUE, now: o.now ?? at(TUE), tz: TZ, lang: o.lang ?? 'en', phone: !!p, ...(o.mute ? { mute: true } : {}) };
  let d = planDesk(e.allRecords(), env);
  const run = async (...x: Parameters<typeof call>) => { await readyFor(call(...x), env, p?.phone); return d.run(call(...x)); };
  const save = async () => { const steps = d.steps(), x = planSteps(e.allRecords(), steps, { ...env, events: undefined }); if (!('ops' in x)) throw new Error(x.why); await e.commit({ type: 'coach.change_plan', label: x.label, ops: x.ops }); d = planDesk(e.allRecords(), env); return x.label; };
  return { e, c, env, run, save, desk: () => d, said: () => reminders(e.allRecords(), { now: env.now, tz: TZ }) };
}

describe('reminders', () => {
  it.each([
    ['buy skyr', '5', '', `Reminder: buy skyr, today at 17:00`],
    ['buy skyr', '20:30', 'tomorrow', 'Reminder: buy skyr, tomorrow at 20:30'],
    ['to call mum', 'in 20 minutes', '', 'Reminder: call mum, today at 14:20'],
    ['creatine', '9 in the morning', 'every day', 'Reminder: creatine, every day at 09:00'],
    ['bins', '20:00', 'every monday', 'Reminder: bins, every Monday at 20:00'],
    ['pack the bag', '7 am', 'weekdays', 'Reminder: pack the bag, every weekday at 07:00'],
    ['stretch', 'after wrestling', '', 'Reminder: stretch, after wrestling, Thursday at 17:30'],
    ['shake', '10 min after my workout', '', 'Reminder: shake, 10 min after your next workout'],
    ['shake', 'after my workout', 'every time', 'Reminder: shake, after every workout'],
  ])('%s, %s, %s', async (thing, to, when, label) => {
    const d = await desk();
    expect(await d.run('remind', thing, to, when)).toContain(`READY: ${label}.`);
    expect(await d.save()).toBe(label);
    expect(d.said().length).toBeGreaterThan(0);
  });
  it('a time with two meanings is asked about, one that has passed too, and none', async () => {
    const d = await desk(undefined, { now: at(TUE, '06:00') });
    expect(await d.run('remind', 'call the bank', '8', 'tomorrow')).toMatch(/NOT POSSIBLE: that can be tomorrow at 08:00 or tomorrow at 20:00/u);
    expect(await d.run('remind', 'call the bank', '05:00', 'today')).toMatch(/passed/u);
    expect(await d.run('remind', 'call the bank', '', 'tomorrow')).toMatch(/said no time/u);
    expect(d.desk().steps()).toHaveLength(0);
  });
  it('"make it 6", "no, on Friday", "not that one", "delete it"', async () => {
    const d = await desk();
    await d.run('remind', 'buy skyr', '5'); await d.save();
    expect(await d.run('reminder', 'it', '6')).toContain('READY: Reminder: buy skyr, today at 18:00');
    await d.save();
    expect(await d.run('reminder', 'skyr', '', 'friday')).toContain('Friday at 18:00');
    await d.save();
    await d.run('remind', 'call mum', '20:00'); await d.save();
    expect(await d.run('reminder', 'skyr', 'off')).toContain('Reminder off: buy skyr');
    await d.save();
    expect(d.said().map((x) => x.title)).toEqual(['Call mum']);
    expect(await d.run('reminder', 'the milk', 'off')).toMatch(/no reminder fits.*call mum/u);
    expect(await d.run('reminder', 'it', 'text call dad')).toContain('call dad, today at 20:00');
  });
  it('two in one message, and one said twice', async () => {
    const d = await desk();
    await d.run('remind', 'creatine', '18:00'); await d.run('remind', 'creatine', '21:00');
    expect(await d.run('remind', 'creatine', '21:00')).toMatch(/NOTHING NEW/u);
    await d.save();
    expect(d.said().map((x) => x.at)).toEqual([`${TUE}T18:00`, `${TUE}T21:00`]);
  });
  it('a button tapped later still means the moment it was made for', async () => {
    const d = await desk(undefined, { lang: 'da' });
    expect(await d.run('remind', 'købe skyr', 'halv seks', '', 'no')).toContain('Påmindelse: købe skyr, i dag kl. 17:30');
    const steps = d.desk().steps(), later = planSteps(d.e.allRecords(), steps, { ...d.env, today: WED, now: at(WED) });
    expect(later).toMatchObject({ why: expect.stringMatching(/passed/u) });
  });
  it('says so when the phone lets nothing through, and lists what stands', async () => {
    const d = await desk(undefined, { mute: true });
    expect(await d.run('remind', 'bins', '20:00', 'every monday')).toMatch(/does not let Aven send notifications/u);
    await d.save();
    expect(dayNote(d.e.allRecords(), d.env).join('\n')).toContain('"bins" every Monday at 20:00');
  });
  it('after wrestling without a time in the week: asks when it ends, and takes the end', async () => {
    const d = await desk();
    expect(await d.run('remind', 'stretch', 'after football')).toMatch(/not in their week/u);
    expect(await d.run('remind', 'stretch', 'after wrestling ends 20:00')).toContain('Thursday at 20:00');
  });
});

describe('an alarm in the phone’s clock', () => {
  it.each([['wake', '7', 'tomorrow', 'tomorrow at 07:00'], ['', '6:30', 'weekdays', 'every weekday at 06:30'], ['', 'half past six', '', 'tomorrow at 06:30']])('%s %s %s', async (thing, to, when, words) => {
    const d = await desk(fakePhone());
    expect(await d.run('wake', thing, to, when)).toContain(`READY: Alarm in the phone’s clock: ${words}`);
  });
  it('asked for again it is set again; another one beside it is told', async () => {
    const p = fakePhone(), t = await talk(p);
    for (let i = 0; i < 2; i++) await t.say('wake me at 7 tomorrow', 'Done.', call('wake', '', '7', 'tomorrow'));
    expect(p.alarms).toEqual(['7:00 Aven', '7:00 Aven']);
  });
  it('not for a date, and not without a phone', async () => {
    expect(await (await desk(fakePhone())).run('wake', '', '7', 'friday')).toMatch(/takes no date/u);
    expect(await (await desk()).run('wake', '', '7')).toMatch(/only in the app on the phone/u);
  });
});

describe('the calendar', () => {
  const busy = () => fakePhone([ev('x', 'Exam', WED, '16:00', '19:00'), ev('d', 'Dinner with Sofie', THU, '19:00', '21:00', { guests: true }), ev('s', 'Standup', FRI, '09:00', '09:30', { repeats: true }), ev('o', 'Dentist', FRI, '10:00', '11:00')]);
  it('asks Android only the first time it is needed, and says so on a no', async () => {
    const no = fakePhone([], { may: false, yes: false }), d = await desk(no);
    await d.run('remind', 'x', '18:00'); expect(no.log.asked).toBe(0);
    await d.run('train_at', '', '09:00', 'tomorrow'); expect(no.log.asked).toBe(0);
    expect(await d.run('calendar', '', '', 'tomorrow')).toMatch(/may not use the calendar/u);
    expect(no.log.asked).toBe(1);
  });
  it('tells only the days that were asked for, and the clash with a way out', async () => {
    const d = await desk(busy()), says = await d.run('calendar', '', '', 'tomorrow');
    expect(says).toContain('Tomorrow: 16:00–19:00 "Exam". Training: Pull about 17:00.');
    expect(says).toMatch(/way out: train at 09:00 that day/u);
    expect(says).not.toMatch(/Sofie|Dentist/u);
  });
  it('adds, moves and takes out what Aven put there, with the phone in step', async () => {
    const p = busy(), d = await desk(p);
    expect(await d.run('event', 'Wrestling camp', '18:30 to 20:00, Sparta Hall', 'saturday')).toContain('In your calendar: Wrestling camp, Saturday 18:30–20:00, Sparta Hall');
    expect(await d.run('event', 'Exam', '16:00', 'tomorrow')).toMatch(/in their calendar already/u);
    expect(await d.run('event', 'Haircut', '10:30', 'friday')).toMatch(/said no end.*"Dentist"/u);
    expect(await d.run('event', 'Holiday', 'all day', '2027-01-04 to 2027-01-06')).toContain('all day');
  });
  it('one Aven didn’t make is only ever a button; with guests or every week it is left alone', async () => {
    const d = await desk(busy());
    expect(await d.run('event_change', 'dentist', '12:00', 'friday')).toContain('Dentist: Friday 10:00–11:00 → Friday 12:00–13:00');
    expect(d.desk().told()).toBe(false);
    expect(await d.run('event_off', 'dinner', '', 'thursday')).toMatch(/other people in it/u);
    expect(await d.run('event_off', 'standup', '', 'friday')).toMatch(/comes back every time/u);
    expect(await d.run('event_off', 'party', '', 'friday')).toMatch(/nothing in their calendar fits.*"Dentist"/u);
  });
  it('an event at training time is asked about in the answer, never moved', async () => {
    const d = await desk(fakePhone());
    expect(await d.run('event', 'Exam', '16:00 to 19:00', 'tomorrow')).toMatch(/same time as Pull.*train at 09:00.*make no call for it before they say yes/u);
    expect(await d.run('train_at', '', '09:00', 'tomorrow')).toContain('Tomorrow: training at 09:00');
    expect(d.desk().steps().map((s) => s.change)).toEqual(['event', 'train_at']);
  });
  it('training at another time that day moves its reminder, and "usual" brings it back', async () => {
    const d = await desk();
    await d.run('train_at', '', '10:00', 'tomorrow'); await d.save();
    const times = () => trainReminders(d.e.allRecords(), { now: d.env.now, tz: TZ, lang: 'en' }).map((x) => x.at).filter((x) => x.startsWith(WED));
    expect(times()).toEqual([`${WED}T09:00`]);
    await d.run('train_at', '', 'usual', 'tomorrow'); await d.save();
    expect(times()).toEqual([`${WED}T17:00`]);
    expect(await d.run('train_at', '', '10:00', 'thursday')).toMatch(/no workout is planned Thursday/u);
  });
});

// ── through the whole talk ───────────────────────────────

type Hands = NonNullable<NonNullable<Parameters<Ask>[3]>['plan']>;
async function talk(p: ReturnType<typeof fakePhone> | undefined, notify?: { may: () => Promise<boolean>; ask: () => Promise<boolean> }) {
  const { e } = await person(p), heard: string[] = [], sent: string[] = [], map = new Map<string, string>();
  const kept: Kept = { get: (k, x) => (map.has(k) ? JSON.parse(map.get(k)!) : x), put: (k, v) => { map.set(k, JSON.stringify(v)); return true; } };
  let calls: ReturnType<typeof call>[] = [], words = 'Okay.';
  const ask: Ask = async (_m, req, _e, turn) => { sent.push(JSON.stringify(req)); const plan = turn!.plan as Hands; for (const c of calls) { await plan.ready?.(c); heard.push(plan.run('do_in_app', c)); } return { reply: { say: words, actions: [] } as unknown as ModelReply, usd: 0, ms: 0 }; };
  const chat = coachChat({ engine: () => e, hasKey: () => true, kept, lang: () => 'en', tz: () => TZ, now: () => at(TUE), ask, ...(notify ? { notify } : {}) });
  const say = async (text: string, w: string, ...c: ReturnType<typeof call>[]) => { calls = c; words = w; chat.mine(text); const r = await chat.answer(text); if (!r.ok) throw new Error(r.error); return r.msg; };
  return { e, chat, say, heard, sent, kept: () => JSON.stringify([...map]) };
}

describe('in the talk', () => {
  it('an event is really in the calendar, Undo takes it out, and one changed by hand since stays', async () => {
    const p = fakePhone(), t = await talk(p), m = await t.say('put wrestling in my calendar on friday 18 to 20', 'It’s at 18:00.', call('event', 'Wrestling', '18:00 to 20:00', 'friday'));
    expect(p.titles()).toEqual(['Wrestling']);
    expect(m.a!.did[0].label).toBe('In your calendar: Wrestling, Friday 18:00–20:00');
    expect(await t.chat.undoDetailed(m.id, m.a!.did[0].actionId)).toBe('undone');
    expect(p.titles()).toEqual([]);
    const again = await t.say('put wrestling in my calendar friday 18 to 20 after all', 'There.', call('event', 'Wrestling', '18:00 to 20:00', 'friday'));
    const [id, x] = [...p.has][0]; p.has.set(id, { ...x, title: 'Wrestling with Ali' });
    expect(await t.chat.undoDetailed(again.id, again.a!.did[0].actionId)).toBe('changed');
    expect(p.titles()).toEqual(['Wrestling with Ali']);
  });
  it('a calendar that doesn’t take it: nothing is said to be done', async () => {
    const t = await talk(fakePhone([], { writes: false })), m = await t.say('add a dentist appointment friday at 10', 'Added to your calendar.', call('event', 'Dentist', '10:00', 'friday'));
    expect(m.a!.did).toHaveLength(0);
    expect(m.text).toMatch(/didn’t happen: the phone has no calendar/u);
    expect(t.e.allRecords().filter((r) => r.kind === 'onPhone' && !r.deleted)).toHaveLength(0);
  });
  it('an alarm: in the clock, no Undo, a button to the clock; and "undo" says why not', async () => {
    const p = fakePhone(), t = await talk(p), m = await t.say('wake me at 7 tomorrow and remind me to pack my bag at 21', '7:00 it is.', call('wake', '', '7', 'tomorrow'), call('remind', 'pack my bag', '21:00'));
    expect(p.alarms).toEqual(['7:00 Aven']);
    expect(m.a!.did.map((d) => [d.label, !!d.gone])).toEqual([['Reminder: pack my bag, today at 21:00', false], ['Alarm in the phone’s clock: tomorrow at 07:00', true]]);
    expect(m.a!.open).toBe('clock');
    const alone = await talk(fakePhone()); await alone.say('wake me at 7 tomorrow', 'Done.', call('wake', '', '7', 'tomorrow'));
    expect((await alone.say('undo', '')).text).toMatch(/only be turned off there/u);
    const off = await talk(fakePhone([], { clock: 'unsure' })), u = await off.say('wake me at 7 tomorrow', 'Alarm set.', call('wake', '', '7', 'tomorrow'));
    expect(u.text).toMatch(/^I asked your phone’s clock/u);
    expect(u.a!.did).toHaveLength(0);
  });
  it('changing somebody else’s event waits for a tap, then it is so, and Undo puts it back as it was', async () => {
    const p = fakePhone([ev('o', 'Dentist', FRI, '10:00', '11:00')]), t = await talk(p), m = await t.say('move the dentist on friday to 12', 'Shall I?', call('event_change', 'dentist', '12:00', 'friday'));
    expect(p.has.get('o')!.begin).toBe(at(FRI, '10:00'));
    expect(m.a!.offer?.label).toContain('→ Friday 12:00–13:00');
    expect(await t.chat.applyDetailed(m.id)).toEqual({ ok: true });
    expect(p.has.get('o')!.begin).toBe(at(FRI, '12:00'));
    await t.chat.undoDetailed(m.id, m.a!.did[0].actionId);
    expect(p.has.get('o')!.begin).toBe(at(FRI, '10:00'));
    const off = await t.say('delete the dentist on friday', 'Shall I?', call('event_off', 'dentist', '', 'friday'));
    expect(p.titles()).toEqual(['Dentist']);
    await t.chat.applyDetailed(off.id); expect(p.titles()).toEqual([]);
    await t.chat.undoDetailed(off.id, off.a!.did[0].actionId); expect(p.titles()).toEqual(['Dentist']);
  });
  it('what is in the calendar is not kept with the talk, nor sent before it is asked for', async () => {
    const t = await talk(fakePhone([ev('x', 'Clinic visit', WED, '16:00', '17:00')]));
    await t.say('what should I train tomorrow', 'Pull.');
    await t.say('what have I got tomorrow and does it fit with the gym', 'You are busy from 16:00 to 17:00.', call('calendar', '', '', 'tomorrow'));
    await t.say('thanks', 'Any time.');
    expect(t.heard[0]).toContain('Clinic visit');
    expect(t.sent.join()).not.toContain('Clinic visit');
    expect(t.kept()).not.toContain('Clinic visit');
  });
  it('Android’s question comes before the answer, and a no is said', async () => {
    let may = false, asked = 0; const t = await talk(undefined, { may: async () => may, ask: async () => { asked++; return may; } });
    const m = await t.say('so yeah I keep forgetting the skyr, can you say something around 5', 'You need notifications on.', call('remind', 'buy skyr', '5'));
    expect(asked).toBe(1); expect(t.heard[0]).toMatch(/does not let Aven/u); expect(m.a!.open).toBe('phone'); expect(m.a!.did[0].label).toMatch(/once notifications are on/u);
    may = true; expect((await t.say('and I should really call mum, say it at 6', 'Okay.', call('remind', 'call mum', '6'))).a!.did[0].label).toBe('Reminder: call mum, today at 18:00');
  });
  it('a clash is brought up once, with a button; the talk keeps no title', async () => {
    const p = fakePhone([ev('x', 'Exam', WED, '16:00', '19:00')]), t = await talk(p), m = await t.chat.checkInOnOpen();
    expect(m?.text).toBe('Tomorrow you have “Exam” at 16:00, when you usually do Pull. Should I move training to 09:00 that day?');
    expect(t.kept()).toContain('something in your calendar');
    expect(await t.chat.applyDetailed(m!.id)).toEqual({ ok: true });
    expect(trainReminders(t.e.allRecords(), { now: at(TUE), tz: TZ, lang: 'en' })[0].at).toBe(`${WED}T08:00`);
    const shy = fakePhone([ev('x', 'Exam', WED, '16:00', '19:00')], { may: false }), quiet = await talk(shy);
    expect((await quiet.chat.checkInOnOpen())?.text ?? '').not.toContain('Exam');
    expect(shy.log.asked).toBe(0);
  });
});
