// Clear lines about reminders, alarms and the calendar, answered on the phone with and without a key (src/coach/local-day.ts).
import { afterEach, describe, expect, it } from 'vitest';
import { coachChat, type Kept } from '../../src/coach/chat';
import type { Engine } from '../../src/engine/engine';
import type { NewRecord } from '../../src/engine/plan';
import { reminders, takeIn } from '../../src/engine/reminders';
import { clock, fresh, TZ } from '../engine/helpers';
import { fakePhone } from './fake-phone';

const open: Engine[] = [];
afterEach(() => { open.splice(0).forEach((e) => e.close()); });
// Tuesday 22 December 2026, 14:00; Pull on Wednesday at 17:00
const at = (day: string, time = '14:00') => Date.parse(`${day}T${time}:00+01:00`), NOW = at('2026-12-22');
async function talk(o: { lang?: 'en' | 'da'; key?: boolean; now?: number; phone?: ReturnType<typeof fakePhone>; notify?: { may: () => Promise<boolean>; ask: () => Promise<boolean> } } = {}) {
  const c = clock(at('2026-12-01', '10:00')), { e } = await fresh({ c }), lang = o.lang ?? 'en', map = new Map<string, string>(); let asked = 0;
  open.push(e);
  await e.commit({ type: 't', label: 't', ops: [
    { op: 'create', record: { id: 'settings', kind: 'settings', language: lang, dayStartHour: 0, weekStart: 1, units: { weight: 'kg', distance: 'km', length: 'cm' }, restDefaultSec: 120, targets: {}, trainAt: '17:00' } as unknown as NewRecord },
    { op: 'create', record: { id: 'pull', kind: 'routine', name: 'Pull', items: [{ id: 'i', exerciseId: 'barbell-row', warmupSets: 0, workingSets: 3, repMin: 6, repMax: 10, restSec: 120 }] } as NewRecord },
    { op: 'create', record: { id: 'plan', kind: 'plan', mode: 'weekly', weekly: { 3: 'pull' }, rotation: { order: [], pointer: 0, perWeek: 3 }, overrides: [], cleared: [], activities: { 4: ['wrestling'] }, sportTimes: { 4: { wrestling: '18:30' } } } as NewRecord },
  ] });
  c.set(o.now ?? NOW); if (o.phone) e.phone = o.phone.phone;
  const kept: Kept = { get: (k, x) => (map.has(k) ? JSON.parse(map.get(k)!) : x), put: (k, v) => { map.set(k, JSON.stringify(v)); return true; } };
  const chat = coachChat({ engine: () => e, hasKey: () => !!o.key, kept, lang: () => lang, tz: () => TZ, now: () => c.now(), ...(o.notify ? { notify: o.notify } : {}), ask: async () => { asked++; return { error: 'AI', usd: 0, ms: 0 }; } });
  const say = async (text: string) => { if (!o.key && !chat.canAnswerLocally(text)) return { text: 'KEY CARD', did: [] as string[], offer: undefined, id: '' }; chat.mine(text); const r = await chat.answer(text); c.set(c.now() + 1000); return r.ok ? { text: r.msg.text, did: (r.msg.a?.did ?? []).map((d) => d.label), offer: r.msg.a?.offer?.label, id: r.msg.id } : { text: 'AI', did: [], offer: undefined, id: '' }; };
  return { e, chat, say, asked: () => asked, map };
}

describe.each([[false], [true]])('key: %s', (key) => {
  it.each([
    ['Remind me to buy skyr at 5', 'Reminder: buy skyr, today at 17:00'],
    ['can you remind me at 5 to buy skyr please', 'Reminder: buy skyr, today at 17:00'],
    ['Remind me tomorrow at 9 am to call the dentist', 'Reminder: call the dentist, tomorrow at 09:00'],
    ['remind me in 20 minutes to take the chicken out', 'Reminder: take the chicken out, today at 14:20'],
    ['remind me to stretch in an hour', 'Reminder: stretch, today at 15:00'],
    ['Remind me in an hour to stretch', 'Reminder: stretch, today at 15:00'],
    ['remind me to stretch in half an hour', 'Reminder: stretch, today at 14:30'],
    ['remind me to stretch in an hour and a half', 'Reminder: stretch, today at 15:30'],
    ['remind me to stretch in two hours', 'Reminder: stretch, today at 16:00'],
    ['remind me to take 2 pills every day at 20:00', 'Reminder: take 2 pills, every day at 20:00'],
    ['remind me to stretch after wrestling', 'Reminder: stretch, after wrestling, Thursday at 20:00'],
    ['remind me to drink a shake 10 minutes after my workout', 'Reminder: drink a shake, 10 min after your next workout'],
    ['remind me about the exam on thursday at 8 am', 'Reminder: the exam, Thursday at 08:00'],
  ])('%s', async (text, label) => { const t = await talk({ key }); expect((await t.say(text)).did).toEqual([label]); expect(t.asked()).toBe(0); });
  it.each([
    ['Mind mig om at købe skyr kl. 17', 'Påmindelse: købe skyr, i dag kl. 17:00'],
    ['mind mig om at købe skyr klokken halv seks', 'Påmindelse: købe skyr, i dag kl. 17:30'],
    ['kan du lige minde mig om skraldespanden hver mandag kl. 20', 'Påmindelse: skraldespanden, hver mandag kl. 20:00'],
    ['mind mig om at strække ud om en time', 'Påmindelse: strække ud, i dag kl. 15:00'],
    ['mind mig om en halv time om at strække ud', 'Påmindelse: strække ud, i dag kl. 14:30'],
    ['mind mig om at strække ud om halvanden time', 'Påmindelse: strække ud, i dag kl. 15:30'],
    ['mind mig om 20 minutter om at tage kyllingen ud', 'Påmindelse: tage kyllingen ud, i dag kl. 14:20'],
    ['mind mig i morgen kl. 15 om at ringe til tandlægen', 'Påmindelse: ringe til tandlægen, i morgen kl. 15:00'],
    ['Husk mig på at strække ud efter brydning', 'Påmindelse: strække ud, efter brydning, torsdag kl. 20:00'],
  ])('%s', async (text, label) => { const t = await talk({ key, lang: 'da' }); expect((await t.say(text)).did).toEqual([label]); });
  it.each([['wake me at 7', 'en', 'Alarm in the phone’s clock: tomorrow at 07:00', '7:00 Aven'], ['set an alarm for 6:30', 'en', 'Alarm in the phone’s clock: tomorrow at 06:30', '6:30 Aven'], ['Væk mig kl. 6.45 i morgen', 'da', 'Alarm i telefonens ur: i morgen kl. 06:45', '6:45 Aven'], ['sæt vækkeuret til 7 på hverdage', 'da', 'Alarm i telefonens ur: hver hverdag kl. 07:00', '7:00 12345 Aven']] as const)('%s', async (text, lang, label, alarm) => {
    const phone = fakePhone(), t = await talk({ key, lang, phone }), r = await t.say(text);
    expect(r.did).toEqual([label]); expect(phone.alarms).toEqual([alarm]);
    expect((await t.say(lang === 'da' ? 'slet den' : 'delete it')).text).toMatch(/clock now|telefonens ur nu/u); expect(phone.alarms).toHaveLength(1);
  });
  // he turned the first off in the clock, or it stands: Aven can't see which, so the clock is asked every time
  it('an alarm asked for again is set again, and never answered with something else', async () => {
    const phone = fakePhone(), t = await talk({ key, phone });
    for (const line of ['wake me at 7', 'wake me at 7', 'wake me at 7 tomorrow', 'set an alarm for 7', 'set alarm for 7', 'wake me at 7 again']) expect(await t.say(line), line).toMatchObject({ text: expect.not.stringMatching(/unless|\?/u), did: ['Alarm in the phone’s clock: tomorrow at 07:00'] });
    expect(phone.alarms).toEqual(Array(6).fill('7:00 Aven'));
    expect(await t.say('set another alarm for 8')).toMatchObject({ text: expect.stringMatching(/^Okay\. The one for 07:00 rings too, unless you turned it off in the clock\./u), did: ['Alarm in the phone’s clock: tomorrow at 08:00'] });
    expect((await t.say('make it 8:30')).text).toMatch(/^Okay\. The ones for 07:00 and 08:00 ring too, unless you turned them off in the clock\./u);
    expect(phone.alarms.slice(6)).toEqual(['8:00 Aven', '8:30 Aven']); expect(t.asked()).toBe(0);
    // most of the old ones are long gone: two of them are named, never the whole list
    await t.say('set another alarm for 9'); expect((await t.say('set another alarm for 9:30')).text).toMatch(/^Okay\. The ones for 08:30, 09:00 and 2 more ring too, unless you turned them off in the clock\./u);
    const d = await talk({ key, lang: 'da', phone: fakePhone() }); await d.say('væk mig kl. 7 på hverdage'); await d.say('væk mig kl. 7 på hverdage');
    expect(await d.say('gør det 8')).toMatchObject({ text: expect.stringMatching(/^Okay\. Den kl\. 07:00 ringer også, medmindre du har slået den fra i uret\./u), did: ['Alarm i telefonens ur: hver hverdag kl. 08:00'] });
  });
  it('what stands already is said, not read as something else', async () => {
    const phone = fakePhone(), t = await talk({ key, phone }), twice = async (line: string) => { expect((await t.say(line)).did, line).toHaveLength(1); return (await t.say(line)).text; };
    expect(await twice('remind me to buy skyr at 5')).toBe('That reminder is set already.');
    expect((await t.say('move the skyr reminder to 5')).text).toBe('It’s set like that already.');
    expect(await twice('add dentist to my calendar friday at 10:00 to 11:00')).toBe('That’s in your calendar already.');
    // taken out by hand: the calendar itself is asked, not Aven's own note
    phone.has.clear(); expect((await t.say('add dentist to my calendar friday at 10:00 to 11:00')).did).toHaveLength(1); expect(phone.titles()).toEqual(['Dentist']);
    expect(await t.say('wake me at 7')).toMatchObject({ did: ['Alarm in the phone’s clock: tomorrow at 07:00'] });
  });
  it('make it 6, no on friday, delete it, undo', async () => {
    const t = await talk({ key }); await t.say('remind me to buy skyr at 5');
    expect((await t.say('make it 6')).did).toEqual(['Reminder: buy skyr, today at 18:00']);
    expect((await t.say('no, friday')).did).toEqual(['Reminder: buy skyr, Friday at 18:00']);
    expect((await t.say('delete it')).did).toEqual(['Reminder off: buy skyr']);
    expect((await t.say('undo')).text).toMatch(/undid: Reminder off/u);
    expect(t.e.allRecords().filter((r) => r.kind === 'reminder' && !r.deleted)).toMatchObject([{ when: '2026-12-25T18:00' }]);
    const d = await talk({ key, lang: 'da' }); await d.say('mind mig om at købe skyr kl. 17');
    expect((await d.say('gør det klokken 18')).did).toEqual(['Påmindelse: købe skyr, i dag kl. 18:00']);
    expect((await d.say('slet den')).text).not.toBe('AI');
  });
  it('what have I got tomorrow: at once, on the phone only', async () => {
    const phone = fakePhone([{ id: 'x', title: 'Exam', begin: at('2026-12-23', '16:00'), end: at('2026-12-23', '19:00') }]), t = await talk({ key, phone }), r = await t.say('What have I got tomorrow?');
    expect(r.text).toBe('Tomorrow: 16:00–19:00 "Exam". Training: Pull about 17:00.\n\nIt’s at the same time as Pull tomorrow. Shall I move training to 09:00?');
    expect(r.offer).toBe('Tomorrow: training at 09:00'); expect(t.asked()).toBe(0);
    expect(t.map.get('a2:coach.talk')).not.toContain('Exam');
    const d = await talk({ key, lang: 'da', phone });
    expect((await d.say('hvad har jeg i morgen')).text).toMatch(/^I morgen: 16:00–19:00 "Exam"\. Træning: Pull ca\. 17:00\./u);
    const y = await t.say('yes'); expect(y, JSON.stringify(y)).toMatchObject({ did: ['Tomorrow: training at 09:00'] });
  });
  it('add to the calendar', async () => {
    const phone = fakePhone(), t = await talk({ key, phone });
    expect(await t.say('add dentist to my calendar friday at 10:00 to 11:00')).toMatchObject({ text: expect.stringMatching(/^It’s in\./u), did: ['In your calendar: Dentist, Friday 10:00–11:00'] });
    expect((await t.say('put exam in my calendar tomorrow 16:00 to 19:00')).offer).toBe('Tomorrow: training at 09:00');
    expect(phone.titles()).toEqual(['Dentist', 'Exam']);
    const d = await talk({ key, lang: 'da', phone });
    expect((await d.say('sæt brydning i kalenderen på fredag fra 18 til 20')).did).toEqual(['I din kalender: Brydning, fredag 18:00–20:00']);
  });
  it('which ones stand', async () => {
    const t = await talk({ key }); expect((await t.say('what reminders do I have')).text).toMatch(/^None right now/u);
    await t.say('remind me to buy skyr at 5'); await t.say('remind me about the bins every monday at 20:00');
    expect((await t.say('show my reminders')).text).toBe('Buy skyr: today at 17:00\nThe bins: every Monday at 20:00');
    const d = await talk({ key, lang: 'da' }); await d.say('mind mig om at købe skyr kl. 17'); expect((await d.say('hvilke påmindelser har jeg?')).text).toBe('Købe skyr: i dag kl. 17:00');
  });
  it('what is something else goes on to who can read it', async () => {
    for (const x of ['remind me why I do this', 'remind me to buy skyr', 'add 200 g skyr', 'what have I got left today', 'I forgot to buy skyr at 5']) { const t = await talk({ key }); expect((await t.say(x)).did.filter((d) => /Reminder/u.test(d)), x).toEqual([]); }
  });
});
it('Android’s question about notifications comes before the answer', async () => {
  let may = false; const t = await talk({ notify: { may: async () => may, ask: async () => may } }), r = await t.say('remind me to buy skyr at 5');
  expect(r.text).toMatch(/doesn’t let Aven/u); expect(r.did[0]).toMatch(/once notifications are on/u);
  may = true; expect(await t.say('remind me to call mum at 6')).toMatchObject({ did: ['Reminder: call mum, today at 18:00'] });
});
it('a time that can be two things is asked about, and the answer finishes it', async () => {
  const t = await talk({ now: at('2026-12-22', '06:30') });
  expect((await t.say('remind me to call mum tomorrow at 8')).text).toBe('Do you mean 08:00 or 20:00?');
  expect((await t.say('20')).did).toEqual(['Reminder: call mum, tomorrow at 20:00']);
  const d = await talk({ lang: 'da', now: at('2026-12-22', '06:30') });
  expect((await d.say('mind mig om at ringe til mor i morgen kl. 8')).text).toBe('Mener du 08:00 eller 20:00?');
  expect((await d.say('om aftenen kl. 8')).did).toEqual(['Påmindelse: ringe til mor, i morgen kl. 20:00']);
  // with no day it is the next one that comes, and the answer says which
  const n = await talk({ now: at('2026-12-22', '22:35') });
  expect((await n.say('remind me to take creatine at 6:30')).did).toEqual(['Reminder: take creatine, tomorrow at 06:30']);
});

// The OnePlus, 29 Dec: "delete it" took back the change and not the reminder, and older ones could not be reached without a key
describe('what stands, changed and deleted', () => {
  const left = (t: Awaited<ReturnType<typeof talk>>) => t.e.allRecords().filter((r) => r.kind === 'reminder' && !r.deleted).map((r) => (r as { text: string }).text);
  it.each([[true, []], [false, []], [false, ['what reminders do I have']], [true, ['what reminders do I have']], [false, ['500 ml water', 'undo', 'show my reminders']]] as [boolean, string[]][])('key %s, "delete it" after a change, with %j in between', async (key, between) => {
    const t = await talk({ key, now: at('2026-12-22', '18:10') }); await t.say('remind me to buy skyr at 21'); await t.say('make it 22');
    for (const x of between) await t.say(x);
    if (between.length < 3) { expect((await t.say('delete it')).did).toEqual(['Reminder off: buy skyr']); expect(left(t)).toEqual([]); }
  });
  it('the one that was changed goes, not the newest', async () => {
    const t = await talk(); await t.say('remind me to buy skyr at 5'); await t.say('remind me to call mum at 6');
    expect((await t.say('move the skyr reminder to 7 pm')).did).toEqual(['Reminder: buy skyr, today at 19:00']);
    expect((await t.say('what reminders do I have')).text).toBe('Call mum: today at 18:00\nBuy skyr: today at 19:00');
    expect((await t.say('delete it')).did).toEqual(['Reminder off: buy skyr']); expect(left(t)).toEqual(['call mum']);
  });
  it('never mind the change: it stands as before', async () => { const t = await talk(); await t.say('remind me to buy skyr at 5'); await t.say('make it 6'); await t.say('never mind'); expect((await t.say('show my reminders')).text).toBe('Buy skyr: today at 17:00'); });
  it.each([
    ['delete the skyr reminder', ['call mum', 'the bins']], ['cancel the reminder to call mum', ['buy skyr', 'the bins']], ['delete my 6 pm reminder', ['buy skyr', 'the bins']], ['turn off the reminder about the bins', ['buy skyr', 'call mum']], ['delete all my reminders', []],
  ])('%s', async (text, stay) => { const t = await talk(); for (const x of ['remind me to buy skyr at 5', 'remind me to call mum at 6', 'remind me about the bins every monday at 20:00', '200 g skyr']) await t.say(x); await t.say(text); expect(left(t)).toEqual(stay); expect(t.e.allRecords().filter((r) => r.kind === 'food' && !r.deleted)).toHaveLength(1); });
  it('two that fit: asked which; none: what stands', async () => {
    const t = await talk(); await t.say('remind me to buy skyr at 5'); await t.say('remind me to buy skyr tomorrow at 12:00');
    expect((await t.say('delete the milk reminder')).text).toMatch(/^No reminder like that\. These stand:\nBuy skyr: today/u);
    expect((await t.say('delete the skyr reminder')).text).toBe('Which one?\nBuy skyr: today at 17:00\nBuy skyr: tomorrow at 12:00');
    await t.say('the one tomorrow'); expect((await t.say('show my reminders')).text).toBe('Buy skyr: today at 17:00');
    expect((await (await talk()).say('delete the reminder')).text).toBe('There are no reminders right now.');
  });
  it('dansk', async () => {
    const t = await talk({ lang: 'da' }); await t.say('mind mig om at købe skyr kl. 17'); await t.say('mind mig om at ringe til mor kl. 18');
    expect((await t.say('flyt påmindelsen om skyr til kl. 19')).did).toEqual(['Påmindelse: købe skyr, i dag kl. 19:00']);
    expect((await t.say('hvilke påmindelser har jeg')).text).toBe('Ringe til mor: i dag kl. 18:00\nKøbe skyr: i dag kl. 19:00');
    expect((await t.say('slet den')).did).toEqual(['Påmindelse slået fra: købe skyr']);
    expect((await t.say('slet påmindelsen om mor')).did).toEqual(['Påmindelse slået fra: ringe til mor']);
  });
  it.each([
    ['200 g skyr', 'make it 300', 'delete it', 'food'], ['500 ml water', 'no, 250 ml', 'delete it', 'water'], ['I weigh 82.5', 'no, 82.1', 'remove that', 'bodyweight'], ['ran 5 km', 'no, 6 km', 'delete it', 'activity'], ['slept 7 hours', 'make it 8', 'delete it', 'healthDay'],
  ])('%s, %s, %s', async (a, b, c, kind) => {
    const t = await talk(), there = () => t.e.allRecords().filter((r) => r.kind === kind && !r.deleted).length; await t.say(a); await t.say(b); expect(there()).toBe(1); await t.say(c); expect(there()).toBe(0);
    // once more never brings it back; "undo" does
    await t.say(c); expect(there()).toBe(0); await t.say('undo'); expect(there()).toBe(1);
    const u = await talk(); await u.say(a); await u.say(b); await u.say('undo'); expect(u.e.allRecords().filter((r) => r.kind === kind && !r.deleted)).toHaveLength(1);
  });
  it('in the calendar: a time that is missing or can be two, changed, looked at, deleted, back, by its name', async () => {
    const phone = fakePhone(), t = await talk({ phone }), when = () => [...phone.has.values()].map((e) => new Date(e.begin).toISOString().slice(5, 16));
    expect((await t.say('add dentist to my calendar friday at 9')).text).toBe('Do you mean 09:00 or 21:00?');
    await t.say('9'); expect(when()).toEqual(['12-25T08:00']); await t.say('make it 12'); expect(when()).toEqual(['12-25T11:00']);
    expect((await t.say('what have I got friday')).text).toMatch(/^Friday: 12:00–13:00 "Dentist"/u); await t.say('make it 13'); expect(when()).toEqual(['12-25T12:00']);
    await t.say('delete it'); expect(when()).toEqual([]); await t.say('undo'); expect(when()).toEqual(['12-25T12:00']);
    await t.say('move the dentist to 15'); expect(when()).toEqual(['12-25T14:00']); await t.say('delete the dentist appointment'); expect(when()).toEqual([]);
    expect((await t.say('add the exam to my calendar')).text).toBe('When?'); await t.say('friday at 14'); expect(when()).toEqual(['12-25T13:00']); await t.say('remove the exam from my calendar'); expect(when()).toEqual([]);
  });
  it('a clear line goes in, whichever way round it is said; ten is the morning, two the afternoon', async () => {
    for (const [text, begin, title] of [['Put wrestling in my calendar friday from 18:30 to 20:00', '12-25T17:30', 'Wrestling'], ['put in my calendar that I have wrestling friday 18:30', '12-25T17:30', 'Wrestling'], ['friday 18:30 to 20:00 wrestling, put it in my calendar', '12-25T17:30', 'Wrestling'],
      ['add dentist to my calendar friday at 10', '12-25T09:00', 'Dentist'], ['add lunch with mom to my calendar saturday at 1', '12-26T12:00', 'Lunch with mom'], ['add to my calendar dentist tomorrow at 14', '12-23T13:00', 'Dentist']] as const) {
      const phone = fakePhone(), t = await talk({ phone }); await t.say(text); expect([...phone.has.values()].map((e) => [new Date(e.begin).toISOString().slice(5, 16), e.title]), text).toEqual([[begin, title]]);
    }
  });
  it('the answer to "09:00 or 21:00?" keeps the date', async () => {
    const phone = fakePhone(), t = await talk({ phone }); await t.say('add an exam to my calendar on january 5 at 9'); await t.say('9'); expect([...phone.has.values()].map((e) => new Date(e.begin).toISOString().slice(0, 16))).toEqual(['2027-01-05T08:00']);
    await t.say('remind me on january 5 at 8 to buy pens'); const r = await t.say('8'); expect(r.did.join()).toMatch(/5 Jan/u); expect(r.did.join()).toContain('08:00');
  });
  it('somebody else’s in the calendar goes only by a button', async () => {
    const phone = fakePhone([{ id: 'x', title: 'Dentist', begin: at('2026-12-25', '10:00') }]), t = await talk({ phone }), r = await t.say('delete dentist from my calendar'); expect(r.offer).toMatch(/Dentist/u); expect(phone.has.size).toBe(1);
  });
  it('Aven may not see the calendar: the training is said, and nothing is claimed', async () => {
    for (const key of [false, true]) {
      const phone = fakePhone([], { may: false, yes: false }), t = await talk({ key, phone });
      expect((await t.say('what have I got tomorrow')).text).toBe('Tomorrow: training: Pull about 17:00.\n\nAven may not use the calendar yet: it can be allowed in the phone’s settings.');
      const r = await t.say('add dentist to my calendar friday at 14'); expect(r.did).toEqual([]); expect(r.text).toMatch(/^That didn’t happen: Aven may not use the calendar yet/u); expect(t.asked()).toBe(0);
    }
  });
  it.each([['18:10', 'wake me at 7', '7:00 Aven'], ['05:30', 'wake me at 7', '7:00 Aven'], ['12:10', 'wake me at 2', '14:00 Aven'], ['12:10', 'wake me at 8', '8:00 Aven']])('%s, %s', async (now, text, alarm) => { const phone = fakePhone(), t = await talk({ phone, now: at('2026-12-22', now) }); await t.say(text); expect(phone.alarms).toEqual([alarm]); });
  it('put off an hour on its notification: on the list, movable, deletable, and an every-day one keeps its time', async () => {
    const t = await talk(); await t.say('remind me to buy skyr at 14:30'); await t.say('remind me to take 2 pills every day at 14:30');
    const ids = t.e.allRecords().flatMap((r) => (r.kind === 'reminder' ? [r.id] : [])), waits = [{ id: `${ids[0]}@more:2026-12-22T15:31`, at: '2026-12-22T15:31', title: 'Buy skyr' }, { id: `${ids[1]}@more:2026-12-22T15:32`, at: '2026-12-22T15:32', title: '' }, { id: 'gone@more:x', at: '2026-12-22T15:32', title: '' }];
    const ops = takeIn(t.e.allRecords(), waits); expect(ops).toHaveLength(2);
    await t.e.commit({ type: 'reminder.later', label: 'Reminder put off', source: 'system', ops }); expect(takeIn(t.e.allRecords(), waits)).toEqual([]);
    expect((await t.say('what reminders do I have')).text).toBe('Take 2 pills: every day at 14:30\nBuy skyr: today at 15:31\nTake 2 pills: today at 15:32');
    expect(reminders(t.e.allRecords(), { now: at('2026-12-22', '14:35'), tz: TZ }).filter((r) => r.at?.startsWith('2026-12-22')).map((r) => r.at!.slice(11))).toEqual(['14:30', '15:31', '15:32']);
    expect((await t.say('delete the skyr reminder')).did).toEqual(['Reminder off: buy skyr']); expect((await t.say('undo')).did[0]).toMatch(/undid/u); expect((await t.say('move the skyr reminder to 5 pm')).did).toEqual(['Reminder: buy skyr, today at 17:00']);
  });
  it('a reminder without a time is asked for it', async () => { const t = await talk(); expect((await t.say('remind me to buy skyr')).text).toBe('When?'); expect((await t.say('at 9 pm')).did).toEqual(['Reminder: buy skyr, today at 21:00']); expect((await t.say('remind me why I do this')).text).not.toBe('When?'); });
});

describe('no key, and it can’t be', () => {
  it.each([['wake me on friday at 7', /next 24 hours/u], ['remind me to buy skyr today at 8 am', /has passed/u]])('%s', async (line, says) => { const r = await (await talk({ phone: fakePhone() })).say(line); expect(r.text).toMatch(says); expect(r.did).toEqual([]); });
  it('no phone, no alarm', async () => { expect((await (await talk()).say('wake me at 7')).text).toBe('That only works in the app on your phone.'); });
});
