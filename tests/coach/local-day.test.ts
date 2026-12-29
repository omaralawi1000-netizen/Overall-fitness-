// Clear lines about reminders, alarms and the calendar, answered on the phone with and without a key (src/coach/local-day.ts).
import { afterEach, describe, expect, it } from 'vitest';
import { coachChat, type Kept } from '../../src/coach/chat';
import type { Engine } from '../../src/engine/engine';
import type { NewRecord } from '../../src/engine/plan';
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
  const say = async (text: string) => { chat.mine(text); const r = await chat.answer(text); c.set(c.now() + 1000); return r.ok ? { text: r.msg.text, did: (r.msg.a?.did ?? []).map((d) => d.label), offer: r.msg.a?.offer?.label, id: r.msg.id } : { text: 'AI', did: [], offer: undefined, id: '' }; };
  return { e, chat, say, asked: () => asked, map };
}

describe.each([[false], [true]])('key: %s', (key) => {
  it.each([
    ['Remind me to buy skyr at 5', 'Reminder: buy skyr, today at 17:00'],
    ['can you remind me at 5 to buy skyr please', 'Reminder: buy skyr, today at 17:00'],
    ['Remind me tomorrow at 9 am to call the dentist', 'Reminder: call the dentist, tomorrow at 09:00'],
    ['remind me in 20 minutes to take the chicken out', 'Reminder: take the chicken out, today at 14:20'],
    ['remind me to take 2 pills every day at 20:00', 'Reminder: take 2 pills, every day at 20:00'],
    ['remind me to stretch after wrestling', 'Reminder: stretch, after wrestling, Thursday at 20:00'],
    ['remind me to drink a shake 10 minutes after my workout', 'Reminder: drink a shake, 10 min after your next workout'],
    ['remind me about the exam on thursday at 8 am', 'Reminder: the exam, Thursday at 08:00'],
  ])('%s', async (text, label) => { const t = await talk({ key }); expect((await t.say(text)).did).toEqual([label]); expect(t.asked()).toBe(0); });
  it.each([
    ['Mind mig om at købe skyr kl. 17', 'Påmindelse: købe skyr, i dag kl. 17:00'],
    ['mind mig om at købe skyr klokken halv seks', 'Påmindelse: købe skyr, i dag kl. 17:30'],
    ['kan du lige minde mig om skraldespanden hver mandag kl. 20', 'Påmindelse: skraldespanden, hver mandag kl. 20:00'],
    ['mind mig om 20 minutter om at tage kyllingen ud', 'Påmindelse: tage kyllingen ud, i dag kl. 14:20'],
    ['mind mig i morgen kl. 15 om at ringe til tandlægen', 'Påmindelse: ringe til tandlægen, i morgen kl. 15:00'],
    ['Husk mig på at strække ud efter brydning', 'Påmindelse: strække ud, efter brydning, torsdag kl. 20:00'],
  ])('%s', async (text, label) => { const t = await talk({ key, lang: 'da' }); expect((await t.say(text)).did).toEqual([label]); });
  it.each([['wake me at 7', 'en', 'Alarm in the phone’s clock: tomorrow at 07:00', '7:00 Aven'], ['set an alarm for 6:30', 'en', 'Alarm in the phone’s clock: tomorrow at 06:30', '6:30 Aven'], ['Væk mig kl. 6.45 i morgen', 'da', 'Alarm i telefonens ur: i morgen kl. 06:45', '6:45 Aven'], ['sæt vækkeuret til 7 på hverdage', 'da', 'Alarm i telefonens ur: hver hverdag kl. 07:00', '7:00 12345 Aven']] as const)('%s', async (text, lang, label, alarm) => {
    const phone = fakePhone(), t = await talk({ key, lang, phone }), r = await t.say(text);
    expect(r.did).toEqual([label]); expect(phone.alarms).toEqual([alarm]);
    expect((await t.say(lang === 'da' ? 'gør det 8' : 'make it 8')).text).toMatch(/clock now|telefonens ur nu/u); expect(phone.alarms).toHaveLength(1);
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
  expect((await t.say('remind me to call mum at 8')).text).toBe('Do you mean 08:00 or 20:00?');
  expect((await t.say('20')).did).toEqual(['Reminder: call mum, today at 20:00']);
  const d = await talk({ lang: 'da', now: at('2026-12-22', '06:30') });
  expect((await d.say('mind mig om at ringe til mor kl. 8')).text).toBe('Mener du 08:00 eller 20:00?');
  expect((await d.say('om aftenen kl. 8')).did).toEqual(['Påmindelse: ringe til mor, i dag kl. 20:00']);
});
