import { describe, expect, it } from 'vitest';
import { apply, check } from '../../src/coach/actions';
import { finishTurn, type ModelReply } from '../../src/coach/coach';
import { mealDay } from '../../src/coach/command-scope';
import { buildFacts } from '../../src/coach/facts';
import { newTalk, send } from '../../src/coach/send';
import { fresh, TZ } from '../engine/helpers';

const today = '2026-12-03';
const clock = () => Date.parse('2026-12-03T11:00:00+01:00');
const noProvider = async (): Promise<never> => { throw Error('This measurement should work offline'); };
describe('the date of a food, water or scale entry', () => {
  it('distinguishes calendar days and ambiguous dates from food portions in English and Danish', () => {
    for (const [phrase, day] of [
      ['the day before yesterday', '2026-12-01'], ['i forgårs', '2026-12-01'], ['two days ago', '2026-12-01'],
      ['for tre dage siden', '2026-11-30'], ['2 December', '2026-12-02'], ['den 1. december', '2026-12-01'],
      ['November 30th, 2026', '2026-11-30'], ['2nd of December', '2026-12-02'], ['last Thursday', '2026-11-26'], ['1/2 cup of rice', today],
      ['leftover lasagna from yesterday for lunch', today], ['rester fra i går, 300 g ris', today], ['leftovers yesterday', '2026-12-02'], ['300 g rice from yesterday', '2026-12-02'],
    ]) expect(mealDay(phrase, today), phrase).toBe(day);
    for (const phrase of ['in 2 days', 'om to dage', 'two days from today', 'next Monday', 'i morgen',
      'December 10', 'February 31, 2026', 'on 2/6', 'yesterday or today', 'last week', 'later today', 'in three weeks', 'in November', 'at Christmas']) expect(mealDay(phrase, today), phrase).toBeUndefined();
  });

  it('keeps past water out of today, and an earlier scale entry out of the latest timed measurement', async () => {
    const { e } = await fresh();
    try {
      const o = { now: clock(), tz: TZ, lang: 'en' as const, ask: noProvider };
      const msg = (text: string) => send(e, newTalk(), text, o);
      const measured = await msg('Log my weight 80 kg');
      expect(measured.ok && measured.answer.shown.did).toHaveLength(1);
      const drank = await msg('Log 500 ml water the day before yesterday');
      expect(drank.ok && drank.answer.shown.did).toHaveLength(1);
      expect(e.all('water')[0]).toMatchObject({ ml: 500, day: '2026-12-01' });
      const past = await msg('Log my weight 79 kg on November 30');
      expect(past.ok && past.answer.shown.did).toHaveLength(1);
      expect(e.all('bodyweight').find(w => w.kg === 79)).toMatchObject({ day: '2026-11-30', dateOnly: true });
      const facts = buildFacts(e.allRecords(), o);
      expect(facts.today.water).toBeUndefined();
      expect(facts.weight.latest?.value).toBe(80);
      for (const text of ['Log 700 ml water in 2 days', 'Log my weight 85 kg next Monday', 'Log 2 eggs in 2 days']) {
        const refused = await msg(text);
        expect(refused.ok && refused.answer.shown.did, text).toEqual([]);
        expect(refused.ok && refused.answer.shown.text, text).toContain('Which date');
      }
      if (!drank.ok) throw Error(drank.error);
      expect((await e.undo(drank.answer.shown.did[0].actionId)).status).toBe('saved');
      expect(e.all('water')).toEqual([]);
    } finally { e.close(); }
  });

  it('keeps a different day on each explicit measurement command and ignores the date in a follow-up question', async () => {
    const { e } = await fresh();
    try {
      const o = { now: clock(), tz: TZ, lang: 'en' as const };
      const turn = (personText: string, actions: ModelReply['actions']) => finishTurn(e, { say: 'Done.', actions }, {
        ...o, personText, untrusted: false, sheet: buildFacts(e.allRecords(), o) });
      const both = await turn('Log 500 ml water yesterday and log my weight 80 kg today.', [
        { how: 'do', name: 'log_water', ml: 500 }, { how: 'do', name: 'log_weight', kg: 80 }]);
      expect(both.did).toHaveLength(2);
      expect(e.all('water')[0].day).toBe('2026-12-02');
      expect(e.all('bodyweight')[0].day).toBe(today);
      await turn('Log 250 ml water and how much did I drink yesterday?', [{ how: 'do', name: 'log_water', ml: 250 }]);
      expect(e.all('water').find(w => w.ml === 250)?.day).toBe(today);
    } finally { e.close(); }
  });

  it('keeps a meal and two measured offers on the day originally requested across midnight', async () => {
    const { e } = await fresh();
    try {
      const late = Date.parse('2026-12-03T23:59:00+01:00'), next = late + 120_000;
      const proposals = [
        { name: 'log_water', ml: 500 }, { name: 'log_weight', kg: 80 },
        { name: 'log_food', food: 'eggs', amount: 2, unit: 'piece', kcal: 140, protein: 12 },
      ] as const;
      for (const p of proposals) {
        const sheet = buildFacts(e.allRecords(), { now: late, tz: TZ });
        const preview = await finishTurn(e, { say: 'Save the entry?', actions: [{ how: 'offer', ...p }] }, {
          personText: 'I might log this today', untrusted: false, sheet, now: late, tz: TZ, lang: 'en' });
        const held = preview.offers[0];
        expect(held?.proposal).toMatchObject({ day: today });
        const c = check(held.proposal, 'command', { records: e.allRecords(), now: next, tz: TZ });
        if (!c.ok) throw Error(c.reason);
        expect(await apply(e, c, held.id, { now: next, tz: TZ }, held)).toHaveProperty('did');
      }
      for (const kind of ['food', 'water', 'bodyweight'] as const) expect(e.all(kind)[0]?.day).toBe(today);
      expect(e.all('bodyweight')[0].dateOnly).toBe(true);
      const reply: ModelReply = { say: 'Logged.', actions: [{ how: 'do', ...proposals[2] }] };
      const saved = await finishTurn(e, reply, { personText: 'Log 2 eggs on 2 December', untrusted: false,
        sheet: buildFacts(e.allRecords(), { now: next, tz: TZ }), now: next, tz: TZ, lang: 'en' });
      expect(saved.did).toHaveLength(1);
      expect(e.all('food').some(f => f.day === '2026-12-02')).toBe(true);
    } finally { e.close(); }
  });
});
